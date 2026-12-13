import {Trial, heroRechargeTicks} from "./village-trial.js";
import {trialFiringTimeline} from "./battle-actions.js";
import {battleEffects} from "./battle-fx.js";

// Keep the editor's board, camera, card inventory and deployment overlay. This
// path only displays engine frames. No local movement or damage step runs here.
export class NativeTrial extends Trial {
  constructor(project,palette,index,previous,terrain,army,request,onChange,onError,onRejected) {
    super(project,palette,index,previous,terrain,army);
    this.request=request;
    this.onChange=onChange;
    this.onError=onError;
    this.onRejected=onRejected;
    this.denied=new Set();
    this.accepted=new WeakSet();
    this.limit=project.kind==="builder"?2400:3600;
    this.log=[];
    this.frames=[];
    this.fx=battleEffects();
    this.placements=new Map(this.targets.map(({i,def,group})=>[i,{...this.items[i],kind:group,width:def.w,height:def.h}]));
    this.computed=-1;
    this.initial=this.hp.slice();
    const survivors=[];
    if(previous && project.kind==="builder" && index===1 && previous.index===0) {
      // The preview constructor includes a fresh army. A native second stage
      // starts with unused troops, survivors and the selected camp reinforcements.
      for(const entry of Object.values(army)) if(!entry.hero) this.reserve[entry.type]=previous.reserve[entry.type];
      for(const u of previous.units) {
        if(u.hero || u.summoned || u.hp<=0 || !army[u.type]) continue;
        this.reserve[u.type]++;
        survivors.push({type:u.type,hp:Math.round(100*u.hp)});
      }
      for(const key of previous.reinforcements??[]) this.reserve[key]+=army[key].members[0].campSize??1;
    }
    this.stock={...this.reserve};
    this.actorNames={};
    this.info=new Map();
    for(const entry of Object.values(army)) for(const member of entry.members??[]) {
      this.info.set(member.actor,{...member,type:entry.type,portrait:entry.portrait});
    }
    const board=project.boards[index];
    this.input={kind:project.kind,extended:project.extended,survivors,
      board:{...board,obstacles:terrain?.objects.map(({type,x,y})=>({type,x,y}))},
      army:Object.entries(this.stock).map(([type,count])=>({type,count,level:army[type].level}))};
    if(previous?.index===index) {
      this.input.remaining=this.initial;
      this.input.carry=previous.carryOver();
    }
  }
  carryOver() {
    const existing=(this.input.carry??[]).filter(s=>s.waves>1).map(s=>({...s,waves:s.waves-1}));
    for(const {at,type,x,y} of this.log) {
      const card=this.army[type];
      if(at<this.tick && card?.spell && card.waves>0)
        existing.push({type,x,y,waves:card.waves,level:card.level});
    }
    return existing;
  }
  dispose() {
    this.pendingCall?.abort();
    this.pendingCall=null;
  }
  get percent() { return this.outcome?.percent??super.percent; }
  get stars() { return this.outcome?.stars??super.stars; }
  take(order) {
    if(!order.type || this.denied.has(order)) return;
    this.reserve[order.type]--;
    if(this.army[order.type].hero)
      for(const [id,card] of Object.entries(this.army)) if(card.hero) this.reserve[id]=0;
    this.deployments.push({x:order.x+.5,y:order.y+.5,at:order.at});
  }
  deploy(type,x,y) {
    if(this.finished || !this.reserve[type] || !this.army[type].spell && !this.canDeploy(x,y)) return false;
    const order={type,x,y,at:this.tick};
    this.take(order);
    this.append(order);
    return true;
  }
  activateHero() {
    if(!this.heroCharge || this.finished) return false;
    this.append({power:"hero",at:this.tick});
    this.readyAt=this.tick+heroRechargeTicks(this.hero);
    return true;
  }
  activateUnit(id) {
    const u=this.units.find(u=>u.id===id);
    if(this.finished || !u?.active || u.hp<=0 || u.readyAt>this.tick) return false;
    this.append({power:"unit",card:u.type,at:this.tick});
    for(const same of this.units) if(same.type===u.type && same.readyAt<=this.tick) {
      same.readyAt=u.active.cooldown?this.tick+Math.ceil(u.active.cooldown/50):Infinity;
    }
    return true;
  }
  append(order) {
    this.log.push(order);
    this.log.sort((a,b)=>a.at-b.at);
    this.dispose();
    this.computed=this.tick;
    this.frames=this.frames.filter(f=>f.t<this.tick);
    this.outcome=null;
    this.terminal=null;
    this.load(this.tick);
  }
  previewOrders(orders,tick) {
    this.log=orders.slice();
    for(const o of this.log) this.take(o);
    this.tick=tick;
    if(orders.length && tick>0) this.load(Math.max(0,tick-3));
  }
  async load(from) {
    if(this.pendingCall || this.failed || from>=this.limit) return;
    const call=this.pendingCall=new AbortController();
    const until=Math.min(this.limit,from+240);
    const orders=this.log.filter(o=>o.at<until);
    try {
      const result=await this.request({...this.input,orders,from,until},call.signal);
      if(call!==this.pendingCall) return;
      if(result.engine!=="libg" || result.frames[0][0]!==from || result.frames.at(-1)[0]!==until)
        throw Error("Incomplete libg replay");
      Object.assign(this.actorNames,result.actors);
      for(const i of result.rejected) {
        const order=orders[i];
        if(!order || this.denied.has(order)) continue;
        this.denied.add(order);
        this.reserve={...this.stock};
        this.deployments=[];
        for(const row of this.log) if(row.at<=this.tick) this.take(row);
        this.onRejected?.(order);
      }
      for(const o of orders) if(o.type && !this.army[o.type]?.spell && !this.denied.has(o)) this.accepted.add(o);
      const hp=this.initial.slice();
      const last=this.frames.findLast(f=>f.t<from);
      const incoming=[];
      for(const [t,changes,actors,shots,spells,frozen=[]] of result.frames) {
        for(const [i,value] of changes) hp[i]=value;
        const prior=incoming.at(-1)??last;
        const units=actors.map(([id,data,x,y,health,max,target,team,level,flags])=>{
          const actor=this.actorNames[data], info=team===0?this.info.get(actor):null;
          const old=prior?.units.find(u=>u.id===id);
          let dx=x-(old?.x??x),dy=y-(old?.y??y);
          const moving=Math.hypot(dx,dy)>.015;
          const focus=this.targets[target-500000000];
          if(!moving && focus) { dx=focus.x-x; dy=focus.y-y; }
          else if(!moving && old) { dx=old.dx; dy=old.dy; }
          // Drop, ability and another drop can all share a timestamp. The
          // engine's actor ID tells us which drop preceded the ability.
          const deployment=old?.deployment??result.deployed?.[id]??(info?
            orders.findLastIndex(o=>o.type===info.type && o.at<=t && !this.denied.has(o)):-1);
          const born=old?.born??orders[deployment]?.at??t;
          const active=info?.powers?.find(p=>p.active);
          let readyAt=old?.readyAt??born, alt=old?.alt??false;
          if(active) for(let i=deployment+1;i<orders.length;i++) {
            const order=orders[i];
            if(order.at>t) break;
            if(order.power!=="unit" || order.card!==info.type || order.at<readyAt) continue;
            readyAt=active.cooldown?order.at+Math.ceil(active.cooldown/50):Infinity;
            if(active.id==="mortar" || active.id==="lightning") alt=!alt;
          }
          return {...info,id,actor,data,team,x,y,dx,dy,hp:health,max,active,readyAt,alt,deployment,
            level:info?.level??Math.max(1,level),flying:flags<0?info?.flying:!!(flags&1),
            color:team===1?"#ff9776":info?.color??"#fff",summoned:!info,born,moving,
            focus:target>=0?target:undefined,focusSince:old?.focus===target?old.focusSince:t};
        });
        const changed=changes.filter(([i,value])=>prior && prior.hp[i]!==value);
        incoming.push({t,hp:changes.length || !prior?hp.slice():prior.hp,units,shots,spells,frozen,changed});
      }
      if(result.fire) this.firing=trialFiringTimeline(this.firing,result.fire,this.items,this.targets);
      this.frames=this.frames.filter(f=>f.t<from).concat(incoming);
      // Trap animations may last longer than the short impact particle cache.
      this.triggers=new Map();
      for(const f of this.frames) for(const [i,hp] of f.changed)
        if(!hp && this.targets[i].group==="trap") this.triggers.set(i,f.t);
      this.observed=null;
      this.computed=until;
      this.terminal=result.score;
      if(this.tick>=from) this.display(this.tick);
      this.onChange();
    } catch(error) {
      if(call!==this.pendingCall) return;
      this.failed=true;
      this.onError(error);
    } finally {
      if(this.pendingCall===call) this.pendingCall=null;
    }
  }
  async stopAtCurrentTick() {
    // A live request precomputes future frames. Never use the end of that
    // window as the score of a battle stopped early by the player.
    const until=Math.max(1,this.tick);
    this.dispose();
    const call=this.pendingCall=new AbortController();
    const orders=this.log.filter(o=>o.at<until);
    try {
      const result=await this.request({...this.input,orders,from:until-1,until},call.signal);
      if(call!==this.pendingCall) return false;
      if(result.engine!=="libg" || result.frames.at(-1)?.[0]!==until) throw Error("Incomplete final frame");
      const hp=this.initial.slice();
      for(const [,changes] of result.frames) for(const [i,value] of changes) hp[i]=value;
      this.outcome=result.score;
      this.hp=hp;
      this.invalidateZone();
      return true;
    } catch(error) {
      if(call===this.pendingCall) this.onError(error);
      return false;
    } finally {
      if(call===this.pendingCall) this.pendingCall=null;
    }
  }
  observeEffects(frame, index) {
    if(frame===this.observed) return;
    // Replay only the lifetime of a burst after a seek, including its previous
    // health sample. Never infer a hit from the end of a projectile track.
    const reset=!this.observed || this.frames[index-1]!==this.observed;
    const start=reset?Math.max(0,index-6):index;
    if(reset) {
      this.fx.reset();
      for(const target of this.targets) {
        target.hitAt=undefined;
        if(target.group==="trap") {
          const t=this.triggers.get(target.i);
          target.fired=t<=frame.t?t:undefined;
        }
      }
    }
    const spent=[];
    for(let j=start;j<=index;j++) {
      const f=this.frames[j],tick=f.t*50/16;
      const health=[],destroyed=[];
      if(reset && j===start) {
        f.hp.forEach((hp,i)=>health.push([i,hp,this.max[i]]));
        this.fx.observe(tick,{spent:[]});
      } else for(const [i,hp] of f.changed) {
        const target=this.targets[i];
        if(target.group==="trap") {
          if(hp===0) { target.fired=f.t; spent.push(i); }
        } else {
          if(hp<this.frames[j-1].hp[i]) target.hitAt=f.t;
          health.push([i,hp,this.max[i]]);
          if(hp===0) destroyed.push([i,true]);
        }
      }
      this.fx.observe(tick,{placements:this.placements,spent,frames:[{tick,health,destroyed}],
        actors:f.units.map(u=>[u.id,u.data,u.x*512,u.y*512,u.hp,u.max])});
    }
    this.observed=frame;
  }
  display(tick) {
    const next=this.frames.findIndex(frame=>frame.t>tick);
    const a=this.frames[next<0?this.frames.length-1:next-1];
    if(!a) return;
    const b=this.frames[next];
    const k=b?(tick-a.t)/(b.t-a.t):0;
    this.tick=tick;
    if(this.hp!==a.hp) {
      this.hp=a.hp;
      this.invalidateZone();
    }
    this.units=a.units.map(u=>{
      const v=b?.units.find(v=>v.id===u.id);
      return v?{...u,x:u.x+(v.x-u.x)*k,y:u.y+(v.y-u.y)*k}:{...u};
    });
    this.hero=this.units.find(u=>u.hero && u.hp>0);
    if(this.hero) {
      const last=this.log.findLast(o=>o.power==="hero" && o.at<=tick);
      this.readyAt=this.hero.charges?.length===0?Infinity:last?last.at+heroRechargeTicks(this.hero):this.hero.born;
    }
    this.stunned=new Map(a.frozen.map(i=>[i,Infinity]));
    this.observeEffects(a,next<0?this.frames.length-1:next-1);
    this.flight=this.firing?.at(tick,this.targets);
    this.shots=this.flight?[]:a.shots.map(([id,x,y])=>{
      const to=b?.shots.find(s=>s[0]===id);
      return {from:{x,y},to:to?{x:to[1],y:to[2]}:{x,y},color:"#ffce73"};
    });
    this.effects=a.spells.map(([type,x,y,radius])=>({spell:this.army[type]?.spell,x,y,radius}));
    this.outcome=tick===this.computed?this.terminal:null;
  }
  step() {
    if(this.tick>=this.computed) {
      this.load(this.tick);
      return false;
    }
    // A shot launched on the last sample needs the next window to determine
    // its direction. Keep playback and seeking on the same trajectory.
    if(this.firing && this.pendingCall && this.tick+1===this.computed) return false;
    this.display(this.tick+1);
    const allSent=this.log.length && !this.log.some(o=>o.at>this.tick);
    if(this.tick>=this.limit || allSent && this.terminal?.finalized &&
       (this.won || !this.units.length && !this.effects.length && this.tick>this.log.at(-1).at+6 ||
        this.tick===this.computed)) {
      this.outcome=this.terminal;
      this.finished=true;
    }
    if(!this.finished && this.computed-this.tick===25 && !this.terminal?.finalized)
      this.load(this.computed);
    return true;
  }
  stepPlanned() {
    if(!this.step()) return false;
    if(this.finished || this.tick%5 || this.tick>=this.limit) return true;
    // This is a strategy decision. Only the engine applies the effects.
    if(this.hero && !this.scheduled?.has(this.hero.type) &&
       (this.heroCharge===3 || this.hero.hp<this.hero.max*.5) && this.activateHero()) return true;
    for(const u of this.units) {
      if(!u.active || u.readyAt>this.tick || this.scheduled?.has(u.type)) continue;
      const target=this.targets[u.focus-500000000];
      if(!target) continue;
      const distance=Math.hypot(u.x-target.x,u.y-target.y)-target.radius;
      const power=u.active.id;
      if(power==="mortar" ? u.alt?distance>8.5 || distance<3:distance>4.5 && distance<=8.5 :
         power==="lightning" ? !u.alt && distance<=u.range :
         power==="bats" || u.hp<u.max || distance<=2) {
        this.activateUnit(u.id);
        break;
      }
    }
    return true;
  }
  replay() {
    const clone=Object.assign(Object.create(NativeTrial.prototype),this);
    clone.targets=this.targets.map(t=>({...t}));
    clone.observed=null;
    clone.fx=battleEffects();
    clone.outro=0;
    clone.finished=false;
    clone.pendingCall=null;
    return tick=>{
      clone.reserve={...this.stock};
      clone.deployments=[];
      for(const order of this.log) if(order.at<=tick) clone.take(order);
      clone.display(tick);
      return clone;
    };
  }
}
