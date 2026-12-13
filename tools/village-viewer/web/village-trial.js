import {profile, perHit, defend, buildingDestroyed, resolveImpacts, schedule} from "./trial-combat.js";
import {boardSize, itemAt} from "./village-model.js";
import {districtZone,districtField,districtWaypoint,edgeDistance} from "./village-terrain.js";
import {englishName} from "./village-labels.js";
import {preparePowers, usePower, combatStats, hit, summon, autoPower} from "./trial-abilities.js";

export const TROOPS = {
  guard:  {hp:440, damage:33, range:1.0, speed:2.6, count:5, color:"#ffd16a"},
  scout:  {hp:180, damage:38, range:1.2, speed:4.7, count:7, color:"#83dffa"},
  ranger: {hp:140, damage:31, range:5.0, speed:3.0, count:4, color:"#ed99ff"},
};
const frenchNames = {
  "Battle Machine":"Machine de combat", "Battle Copter":"Hélicoptère de combat",
  "Raged Barbarian":"Barbare enragé", "Sneaky Archer":"Archère furtive", "Beta Minion":"Gargouille bêta",
  "Boxer Giant":"Géant boxeur", Bomber:"Bombardier", "Power PEKKA":"P.E.K.K.A surpuissante",
  "Cannon Cart":"Charrette à canon", "Drop Ship":"Ballon livreur", "Baby Dragon":"Bébé dragon",
  "Night Witch":"Sorcière de la nuit", "Hog Glider":"Chevaucheur de planeur", "Electrofire Wizard":"Sorcier électrofeu",
  "Battle Ram":"Bélier de combat", "Flying Fortress":"Forteresse volante", "Hog Squad":"Escouade de cochons",
  InfernoDragon:"Dragon de l’enfer", "Mega Sparky":"Méga Sparky", "Minion Squad":"Horde de gargouilles",
  "Mountain Golem":"Golem de montagne", "Rocket Balloon Squad":"Ballons à roquettes",
  "Siege Cart Squad":"Escouade de siège", "Skeleton Barrel Squad":"Fûts à squelettes",
  "Sneaky Archer Squad":"Archères furtives", "Super Barbarian":"Super barbare", "Super Dragon":"Super dragon",
  "Super Giant":"Super géant", "Super Miner":"Super mineur", "Super PEKKA":"Super P.E.K.K.A", "Super Wizard":"Super sorcier",
  Frost:"Gel", Graveyard:"Cimetière", Heal:"Soin", Jump:"Saut", Lightning:"Foudre", Rage:"Rage", "Endless Haste":"Précipitation infinie",
};

export function localItems(data,kind,language) {
  const localize = items => items.map(item=>({...item, alias:item.name,summons:data.trialSummons,
    name:language==="fr" ? frenchNames[item.name] || item.name : englishName(item.name)}));
  return {units:localize(data.villageUnits[kind]), heroes:kind==="builder"?localize(data.builderHeroes):[],
    spells:kind==="capital"?localize(data.capitalSpells):[]};
}

function fighter(stats,hero,level) {
  const delay=stats.delay??1000;
  return {...stats,delay,level,damage:perHit({...stats,delay}),hero,
    range:stats.range??1,powers:stats.powers??[],color:hero?"#ffd560":stats.flying?"#83dffa":"#ed99ff"};
}

export function trialArmy(items, document) {
  const roster={};
  for(const [group, list] of Object.entries(items)) {
    for(const row of document[group] ?? []) {
      const item=list.find(entry=>entry.id===row.id);
      if(!item?.levels.includes(row.level)) throw Error("Incompatible local composition");
      const entry={type:item.id,name:item.name,level:row.level,count:row.count??1,portrait:item.images.icon};
      if(item.summons) entry.summons=item.summons;
      if(group==="spells") {
        Object.assign(entry, {spell:item.alias, ...item.stats[row.level]});
      } else {
        const members=item.members ?? [{count:1,stats:item.stats}];
        entry.members=members.flatMap(member=>Array.from({length:member.count},()=>({
          ...fighter(member.stats[row.level],group==="heroes",row.level), actor:member.actor ?? item.id
        })));
        entry.hero=group==="heroes";
      }
      roster[item.id]=entry;
    }
  }
  return roster;
}

// Public lineups are templates, separate from the user's saved armies.
// Resolve the catalogue's actual IDs and levels, including squad IDs.
const lineups={
  builder:[
    ["pekka","P.E.K.K.A et bombardiers","P.E.K.K.A & Bombers",
      {"Boxer Giant":2,"Bomber":2,"Power PEKKA":2},"Battle Machine"],
    ["witches","Sorcières et bébés dragons","Night Witches & Baby Dragons",
      {"Baby Dragon":3,"Night Witch":2,"Power PEKKA":1},"Battle Copter"],
    ["dragons","Bébés dragons et charrette","Baby Dragons & Cannon Cart",
      {"Baby Dragon":5,"Cannon Cart":1},"Battle Copter"],
    ["drop-ship","Ballon livreur et dragons","Drop Ship & Baby Dragons",
      {"Cannon Cart":1,"Drop Ship":1,"Baby Dragon":4},"Battle Copter"],
    ["wizards","Géants et sorciers électrofeu","Giants & Electrofire Wizards",
      {"Boxer Giant":2,"Bomber":1,"Electrofire Wizard":3},"Battle Machine"],
  ],
  capital:[
    ["miners","Super mineurs et gel","Super Miners & Frost",
      {"Super Miner":10},{Frost:2,Lightning:1}],
    ["golem","Golem et chevaucheurs","Mountain Golem & Hogs",
      {"Mountain Golem":1,"Hog Squad":5,"Super Barbarian":2,"Battle Ram":1},{"Endless Haste":1,Frost:1,Lightning:1}],
    ["sparky","Méga Sparky et précipitation","Mega Sparky & Haste",
      {"Mega Sparky":1,"Super Giant":3,"Battle Ram":12,"Super Barbarian":9,"Hog Squad":1},{"Endless Haste":1,Graveyard:2}],
    ["hogs","Chevaucheurs et cimetière","Hogs & Graveyard",
      {"Battle Ram":13,"Hog Squad":9,"Super Wizard":5},{Graveyard:3}],
    ["rams","Béliers et super sorciers","Battle Rams & Super Wizards",
      {"Battle Ram":24,"Super Giant":6,"Super Wizard":6},{Graveyard:3}],
  ],
};

export function featuredArmies(items,kind,language) {
  const records=[];
  for(const [key,fr,en,units,support] of lineups[kind]??[]) {
    const groups=kind==="builder"?{units,heroes:{[support]:1}}:{units,spells:support};
    const document={format_version:2,units:[],heroes:[],spells:[],sieges:[],squads:[]};
    let complete=true;
    for(const [group,selection] of Object.entries(groups)) {
      for(const [name,count] of Object.entries(selection)) {
        const item=items[group].find(entry=>entry.alias===name);
        if(!item?.levels.length) { complete=false; break; }
        const row={id:item.id,level:item.levels.at(-1)};
        if(group!=="heroes") row.count=count;
        document[group].push(row);
      }
    }
    if(complete) records.push({id:"preset-"+kind+"-"+key,village:kind,featured:true,
      name:language==="fr"?fr:en,document});
  }
  return records;
}

export function exampleArmy(items,kind) {
  const defaults=kind==="builder"
    ? {"Boxer Giant":3,"Raged Barbarian":6,"Sneaky Archer":4,"Battle Machine":1,"Battle Copter":1}
    : {"Super Giant":4,"Super Barbarian":8,"Sneaky Archer Squad":2,"Super Dragon":2,Heal:1,Lightning:2};
  return trialArmy(items,Object.fromEntries(Object.entries(items).map(([group,list])=>[group,
    list.filter(item=>defaults[item.alias]).map(item=>({id:item.id,count:defaults[item.alias],level:item.levels.at(-1)}))])));
}

const dist = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);
function nearest(origin, list) {
  let best, distance=Infinity;
  for (const t of list) {
    const d = Math.max(0,dist(origin,t)-(t.radius || 0));
    if (d<distance) { best=t; distance=d; }
  }
  return [best,distance];
}

// Rebuild from commands when seeking backwards. Never mutate the result
// used for the next district assault or the second Builder village.
export function replayTrial(create,commands,planned,end) {
  let state,cursor;
  return at=>{
    const until=Math.max(0,Math.min(end,Math.floor(at)));
    if(!state || until<state.tick) {
      state=create(); cursor=0;
      if(planned) state.setPlannedPowers(commands);
    }
    while(!state.finished) {
      while(cursor<commands.length && commands[cursor].at<=state.tick) {
        const order=commands[cursor++];
        state.applyOrder(order);
      }
      if(state.tick>=until) break;
      if(planned) state.stepPlanned();
      else state.step();
    }
    return state;
  };
}

// The first charge is available on deployment. Each charge uses the same
// cooldown from the machine's ability table, measured in 50 ms trial ticks.
export function heroRechargeTicks(hero) {
  if(hero?.charges?.length===0) return Infinity;
  return Math.ceil((hero?.charges?.[0]?.cooldown??14000)/50);
}

export function cardPower(card) {
  const unit=card?.members?.[0];
  if(!unit) return null;
  if(card.hero) return unit.charges?.length ? {id:unit.flying?"air":"ground",cooldown:unit.charges[0].cooldown} : null;
  return unit.powers.find(p=>p.active)??null;
}

// Planned powers operate on a deployed card, just like the native command.
// A later deployment of a one-use troop has its own unused ability.
export function plannedPower(card,orders) {
  const power=cardPower(card);
  if(!power) return null;
  const drop=orders.findLastIndex(o=>o.type===card.type);
  if(drop<0) return null;
  const use=orders.findLastIndex(o=>o.power && o.card===card.type);
  const readyAt=use<drop ? orders[drop].at : power.cooldown ?
    orders[use].at+Math.ceil(power.cooldown/50) : Infinity;
  return {power:card.hero?"hero":"unit",card:card.type,readyAt};
}

export class Trial {
  constructor(project, palette, index = 0, previous = null, terrain = previous?.terrain, army = previous?.army ?? TROOPS) {
    this.army=army;
    this.summons=Object.values(army)[0]?.summons??{};
    this.effects=[];
    this.serial=0;
    this.events=[];
    this.deployments=[];
    this.pending=[];
    this.stunned=new Map();
    this.hero=null;
    this.project = project;
    this.palette = palette;
    this.index = index;
    this.terrain = terrain;
    this.size = boardSize(project);
    this.items = project.boards[index].items;
    this.targets = this.items.map(({x,y,key,level},i) => {
      const d=palette[key];
      const mode=this.items[i].mode ?? d.modes?.[0];
      return {i,x:x+d.w/2,y:y+d.h/2,radius:Math.min(d.w,d.h)/2,level,group:d.group,mode,def:d,
        profile:profile(d,level,mode)};
    });
    this.max = this.items.map(({key,level}) => {
      const d=palette[key];
      return d.group==="trap" ? 1 : Math.max(1,d.hp[level-1]);
    });
    this.buildings=this.targets.filter(t=>t.group!=="wall" && t.group!=="trap");
    this.wave=1;
    this.hp=this.max.slice();
    this.units=[];
    this.shots=[];
    this.reserve={};
    for (const [k,v] of Object.entries(army)) this.reserve[k]=v.count;
    if (previous && previous.index===index) {
      this.hp=previous.hp.slice();
      this.wave=previous.wave+1;
      this.effects=previous.effects.filter(z=>!z.preview && z.waves>0)
        .map(z=>({...z,waves:z.waves-1,start:0,until:Infinity}));
    } else if (previous && project.kind==="builder") {
      for (const unit of previous.units) if (!unit.hero && !unit.summoned) this.reserve[unit.type]++;
      for (const [k,n] of Object.entries(previous.reserve)) if (!army[k].hero) this.reserve[k]+=n;
    }
    this.tick=0;
    this.finished=false;
  }
  get percent() {
    const down=this.buildings.filter(t=>!this.hp[t.i]).length;
    if(!this.buildings.length) return 0;
    return down===this.buildings.length ? 100 : Math.min(99,Math.ceil(100*down/this.buildings.length));
  }
  get won() { return this.percent===100; }
  get stars() {
    const center=this.buildings.find(t=>t.group==="hall");
    return Number(this.percent>=50)+Number(!this.hp[center.i])+Number(this.won);
  }
  advance(army=this.army) {
    if (!this.finished) return null;
    if (this.won && this.project.kind==="builder" && this.index===0 && this.project.boards.length>1)
      return new Trial(this.project,this.palette,1,this,null,this.army);
    if (!this.won && this.project.kind==="capital")
      return new Trial(this.project,this.palette,this.index,this,this.terrain,army);
    return null;
  }
  // Replay into a fresh trial when changing the time in the planner. Orders
  // at the same tick run in insertion order, before the next combat step.
  setPlannedPowers(orders) {
    this.scheduled=new Set(orders.filter(o=>o.power).map(o=>o.card));
  }
  applyOrder(order) {
    if(order.power==="hero") return this.activateHero();
    if(order.power!=="unit") return this.deploy(order.type,order.x,order.y);
    if(order.id!==undefined) return this.activateUnit(order.id);
    for(const unit of [...this.units]) if(unit.type===order.card && unit.active) this.activateUnit(unit.id);
    return true;
  }
  previewOrders(orders,at) {
    this.setPlannedPowers(orders);
    for(const order of orders) {
      if(order.at>at) break;
      while(this.tick<order.at && !this.finished) this.stepPlanned();
      if(!this.applyOrder(order) && !order.power) return false;
    }
    while(this.tick<at && !this.finished) this.stepPlanned();
    return true;
  }
  stepPlanned() {
    if(!this.scheduled?.has(this.hero?.type) && (this.heroCharge===3 || this.hero?.hp<this.hero?.max*.5)) this.activateHero();
    this.step(true);
  }
  get zone() {
    if(this.area) return this.area;
    if(this.project.kind==="capital") return this.area=districtZone(this);
    const n=this.size,reachable=new Uint8Array(n*n);
    for(let i=0;i<reachable.length;i++) {
      const x=i%n,y=Math.floor(i/n);
      if(Math.min(x,y,n-1-x,n-1-y)>=2) continue;
      const id=itemAt(this.items,this.palette,x,y);
      if(id<0 || !this.hp[id] || this.targets[id].group==="trap") reachable[i]=1;
    }
    return this.area={reachable,count:reachable.reduce((sum,value)=>sum+value,0)};
  }
  invalidateZone() {
    this.area=null;
    this.routes=null;
    for(const unit of this.units) unit.waypoint=null;
  }
  canDeploy(x,y) {
    if(!Number.isInteger(x) || !Number.isInteger(y) || x<0 || y<0 || x>=this.size || y>=this.size) return false;
    return !!this.zone.reachable[y*this.size+x];
  }
  deploy(type,x,y,previewOnly=false) {
    if (this.finished || !Object.hasOwn(this.reserve,type) || !this.reserve[type] ||
        !Number.isInteger(x) || !Number.isInteger(y) || x<0 || y<0 || x>=this.size || y>=this.size) return false;
    const entry=this.army[type];
    if(entry.spell) {
      this.deployments.push({x:x+.5,y:y+.5,at:this.tick});
      if(previewOnly) this.effects.push({...entry,x:x+.5,y:y+.5,preview:true,until:Infinity});
      else this.cast(entry,x+.5,y+.5);
      this.reserve[type]--;
      return true;
    }
    if (!this.canDeploy(x,y)) return false;
    this.deployments.push({x:x+.5,y:y+.5,at:this.tick});
    for(const member of entry.members ?? [entry]) {
      const unit={...member,id:++this.serial,type,x:x+.5,y:y+.5,max:member.hp,portrait:entry.portrait,born:this.tick};
      preparePowers(unit);
      this.units.push(unit);
      if(member.hero) {
        this.hero=unit;
        this.readyAt=member.charges?.length===0?Infinity:this.tick;
        for(const [id,other] of Object.entries(this.army)) if(other.hero && id!==type) this.reserve[id]=0;
      }
    }
    this.reserve[type]--;
    return true;
  }
  event(kind,point,color,radius=1,duration=10) {
    this.events.push({kind,x:point.x,y:point.y,color,radius,start:this.tick,until:this.tick+duration});
  }
  damage(t,amount) {
    if(!this.hp[t.i] || t.group==="trap") return;
    if(amount>0) t.hitAt=this.tick;
    this.hp[t.i]=Math.max(0,this.hp[t.i]-Math.round(amount));
    if(!this.hp[t.i]) {
      this.event("collapse",t,"#ffc97c",t.radius+1,14);
      buildingDestroyed(this,t);
      this.invalidateZone();
    }
  }
  strike(point,radius,damage,wallFactor=1) {
    for(const target of this.targets) {
      if(dist(point,target)>radius+target.radius || !this.hp[target.i]) continue;
      this.damage(target,damage*(target.group==="wall"?wallFactor:1));
    }
  }
  activateHero() {
    const hero=this.hero;
    if(this.finished || !hero || hero.hp<=0 || this.tick<this.readyAt) return false;
    const charge=this.heroCharge;
    const power=hero.charges?.[charge-1];
    this.readyAt=this.tick+heroRechargeTicks(hero);
    hero.hp=Math.min(hero.max,hero.hp+(power?.heal??Math.round(hero.max*(.18+.07*charge))));
    const [target]=nearest(hero,this.buildings.filter(t=>this.hp[t.i]));
    const center=hero.flying && target ? target : hero;
    if(hero.flying && target) {
      const scale=Math.min(1,4/Math.max(.1,dist(hero,target)));
      hero.x+=(target.x-hero.x)*scale; hero.y+=(target.y-hero.y)*scale;
      this.strike(center,power?.attack.splash??2+charge*.7,power?perHit(power.attack):hero.damage*(2+charge));
    } else {
      hero.hammer=power?.hits??3; hero.chain=power?.attack.chains??0;hero.hammerStats=power?.attack;
    }
    this.effects.push({x:center.x,y:center.y,spell:"Ability",radius:hero.flying?2+charge*.7:2,until:this.tick+12});
    this.finished=this.won;
    return true;
  }
  get heroCharge() {
    if(!this.hero || this.hero.hp<=0 || !(this.tick>=this.readyAt)) return 0;
    return Math.min(this.hero.charges?.length??3,1+Math.floor((this.tick-this.readyAt)/heroRechargeTicks(this.hero)));
  }
  activateUnit(id) {
    const unit=this.units.find(u=>u.id===id);
    if(this.finished || !unit || !unit.active || this.tick<unit.readyAt) return false;
    const [target]=nearest(unit,this.buildings.filter(t=>this.hp[t.i]));
    if(!target) return false;
    usePower(this,unit,target);
    this.finished=this.won;
    return true;
  }
  cast(entry,x,y) {
    const zone={...entry,x,y,start:this.tick,until:entry.waves?Infinity:this.tick+120+entry.level*20};
    delete zone.summons;
    if(entry.spell==="Lightning") {
      this.strike(zone,entry.radius,entry.damage);
      if(entry.freeze) for(const t of this.buildings) {
        if(dist(zone,t)<=entry.radius+t.radius) this.stunned.set(t.i,Math.max(this.stunned.get(t.i)??0,this.tick+Math.ceil(entry.freeze/50)));
      }
      this.event("lightning",zone,"#d4f5ff",entry.radius,10);
      zone.until=this.tick+10;
    } else if(entry.spell==="Endless Haste") zone.until=Infinity;
    this.effects.push(zone);
    if(["Jump","Frost"].includes(zone.spell)) this.invalidateZone();
  }
  inZone(target, spell) {
    return this.effects.find(zone=>!zone.preview && zone.spell===spell && dist(zone,target)<=zone.radius);
  }
  boost(unit,spell) {
    const zone=this.inZone(unit,spell);
    if(zone) {
      if(zone.boostDuration) {
        unit.boosts??={};
        unit.boosts[spell]={until:this.tick+Math.ceil(zone.boostDuration/50),haste:zone.haste,boost:zone.boost};
      }
      return zone;
    }
    const prior=unit.boosts?.[spell];
    return prior?.until>this.tick?prior:null;
  }
  districtRoutes(prefer="",unit={}) {
    const range=unit.range??.5, jumps=!!unit.jumps;
    const wallDamage=(unit.damage??0)*(unit.wallFactor??1);
    const breach=jumps?0:(unit.speed??1)*(unit.delay??500)/1000/Math.max(1,wallDamage);
    const key=[prefer,range,jumps,breach].join("/");
    this.routes??=new Map();
    if(!this.routes.has(key)) this.routes.set(key,districtField(this,prefer,range,jumps,breach));
    return this.routes.get(key);
  }
  waypoint(unit) {
    if(unit.waypoint && dist(unit,unit.waypoint)>.0001) return unit.waypoint;
    const cell=Math.floor(unit.y)*this.size+Math.floor(unit.x);
    let field=this.districtRoutes(unit.prefers,unit);
    if(unit.prefers && field.owner[cell]<0) field=this.districtRoutes("",unit);
    unit.waypoint=districtWaypoint(this,unit,field,cell);
    return unit.waypoint;
  }
  fire(from,to,color,recoil=true) {
    this.shots.push({from,to,color});
    this.events.push({kind:"shot",source:this.items[from.i]?.key,x:from.x,y:from.y,flying:from.flying,tx:to.x,ty:to.y,air:to.flying,
      start:this.tick,until:this.tick+6,color});
    if(recoil && from.i!==undefined) from.fired=this.tick;
  }
  defend(t) { defend(this,t); }
  release(u) {
    if(!u.secondary || u.released) return;
    u.released=true;
    summon(this,u,this.project.kind+":"+u.secondary,u.spawn??1);
  }
  // 20 simulation steps per second. Contacts use board coordinates in both camera views.
  step(automatic=false) {
    this.shots=[];
    if(this.finished) return;
    this.tick++;
    this.events=this.events.filter(e=>e.until>this.tick);
    if(this.effects.some(e=>e.until<=this.tick && ["Jump","Frost"].includes(e.spell))) this.invalidateZone();
    this.effects=this.effects.filter(zone=>zone.until>this.tick);
    if(this.won || this.tick>=3600) { this.finished=true; return; }
    resolveImpacts(this);
    for (const t of this.targets) this.defend(t);
    for(const u of this.units.filter(u=>u.hp<=0)) {
      this.release(u);
      if(u.readyAt<=this.tick && ["overcharge","skeletons","bats","sneeze"].includes(u.active?.id)) this.activateUnit(u.id);
      if(u.deathDamage) schedule(this,u,Math.ceil((u.deathDelay??0)/50),()=>{
        this.strike(u,u.deathRadius,u.deathDamage);
        this.event("burst",u,"#ffc97c",u.deathRadius);
      });
      if(!u.summoned) for(const zone of this.effects) {
        if(zone.preview || zone.spell!=="Graveyard" || zone.housing<zone.cost) continue;
        const n=Math.min(Math.ceil((u.space??1)/zone.cost),Math.floor(zone.housing/zone.cost));
        zone.housing-=n*zone.cost;
        const actor=u.flying?zone.airSummon??"SkeletonAir":zone.groundSummon??"ShieldedSkeleton";
        summon(this,zone,"capital:"+actor,n);
      }
      this.event("burst",u,u.color);
    }
    this.units=this.units.filter(u=>u.hp>0);
    for(const u of this.units.slice()) {
      u.moving=false;
      const heal=this.inZone(u,"Heal"), haste=this.boost(u,"Endless Haste"), rage=this.boost(u,"Rage");
      if(heal && (this.tick-heal.start)%Math.max(1,Math.ceil((heal.interval||500)/50))===0) u.hp=Math.min(u.max,u.hp+Math.abs(heal.damage));
      const routed=this.project.kind==="capital" && !u.flying;
      let target,d,goal;
      if(routed) {
        goal=this.waypoint(u);
        if(!goal) { u.focus=undefined;continue; }
        target=this.targets[goal.target];
        d=edgeDistance(u,target);
      } else {
        const preferred=u.prefers?this.targets.filter(t=>t.group===u.prefers && this.hp[t.i]):[];
        [target,d]=nearest(u,preferred.length?preferred:this.buildings.filter(t=>this.hp[t.i]));
        if(!target) break;
        goal=target;
      }
      if(automatic && !this.scheduled?.has(u.type)) autoPower(this,u,d);
      if(u.nextSummon<=this.tick) {
        const free=u.summonLimit?u.summonLimit-this.units.filter(v=>v.owner===u.id).length:Infinity;
        const count=Math.min(free,u.summonCount??2);
        if(count>0) summon(this,u,u.flying?"builder:BB Drop Ship Skeleton":"builder:BB Bat",count);
        u.nextSummon=this.tick+Math.ceil(u.summon/50);
      }
      if(u.focus!==target.i) { u.focus=target.i; u.focusSince=this.tick;u.attackingSince=null; }
      const {range,speed,damage,delay}=combatStats(this,u);
      u.dx=target.x-u.x; u.dy=target.y-u.y;
      if(u.alt && u.active.id==="mortar" && d<2.5) continue;
      if (d>range+1e-8) {
        if (!speed) continue;
        const a=Math.atan2(goal.y-u.y,goal.x-u.x);
        const step=Math.min((speed+((haste?.haste??0)+(rage?.haste??0))/10)/20,
          goal.contact?d-range:dist(u,goal));
        const x=u.x+Math.cos(a)*step, y=u.y+Math.sin(a)*step;
        // District paths already account for obstacles and breaches. Only
        // ground units in the Builder villages handle collisions on contact.
        const i=routed || u.flying?-1:itemAt(this.items,this.palette,x,y);
        if (i<0 || !this.hp[i] || this.targets[i].group==="trap" ||
            (this.targets[i].group==="wall" ? u.jumps || this.inZone({x,y},"Jump") : i!==target.i)) {
          u.dx=x-u.x; u.dy=y-u.y;
          u.x=x; u.y=y; u.moving=true;
          continue;
        }
        target=this.targets[i];
      }
      if (this.tick>=(u.nextHit??u.born+10)) {
        u.attackingSince??=this.tick;
        u.lastHit=this.tick;
        u.nextHit=(u.nextHit>this.tick-1?u.nextHit:this.tick)+delay;
        hit(this,u,target,damage*(1+(rage?.boost??0)/100));
        if(["capital:Battle Ram","capital:Skeleton Barrel","capital:Skeleton Glider"].includes(u.actor)) {
          this.release(u);
          u.hp=0;
        }
      }
    }
    this.units=this.units.filter(u=>u.hp>0);
    this.finished=this.won || (!this.pending.length && !this.units.length && !Object.entries(this.reserve).some(([id,n])=>
      n && (!this.army[id].spell || ["Lightning","Graveyard"].includes(this.army[id].spell))));
  }
}
