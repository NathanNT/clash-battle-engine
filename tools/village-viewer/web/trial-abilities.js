import {perHit} from "./trial-combat.js";
const ticks=ms=>Math.ceil(ms/50);
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);

export function preparePowers(u) {
  u.active=u.powers?.find(p=>p.active);
  u.passive=u.powers?.find(p=>!p.active);
  u.readyAt=u.born;
  u.hits=0;
  if(u.summon) u.nextSummon=u.born+ticks(u.summon);
  if(u.passive?.id==="cloak") u.invisibleUntil=u.born+ticks(u.passive.duration);
}

export function summon(game,u,actor,count) {
  const flying=actor.endsWith("Bat") || actor.endsWith("SkeletonAir");
  const levels=game.summons[actor],level=levels?.[u.level]?u.level:1;
  const stats=levels?.[level];
  // When an air transport goes down over a river, ground units need a
  // reachable bank. Search from the point of impact, not the deployment area.
  let x=u.x,y=u.y;
  if(!(stats?.flying??flying) && game.terrain && game.zone.blocked[Math.floor(y)*game.size+Math.floor(x)]) {
    let best=Infinity;
    for(let i=0;i<game.zone.blocked.length;i++) if(!game.zone.blocked[i]) {
      const a=i%game.size+.5,b=Math.floor(i/game.size)+.5;
      const d=(u.x-a)**2+(u.y-b)**2;
      if(d<best) { best=d;x=a;y=b; }
    }
  }
  for(let i=0;i<count;i++) {
    const unit={id:++game.serial,born:game.tick,type:u.type,level,actor,summoned:true,owner:u.id,space:1,
      x,y,hp:60,range:.85,flying,speed:4,color:flying?"#c899ff":"#fff2dc",...stats,
      damage:stats?perHit(stats):14,max:stats?.hp??60};
    preparePowers(unit);
    game.units.push(unit);
  }
  game.event("burst",u,flying?"#c899ff":"#fff2dc",1.3);
}

export function usePower(game,u,target) {
  const p=u.active;
  u.readyAt=p.cooldown ? game.tick+ticks(p.cooldown) : Infinity;
  game.event("burst",u,"#ffdf75",1.6);
  switch(p.id) {
    case "block": u.shieldUntil=game.tick+ticks(p.duration); break;
    case "mortar":
    case "lightning": u.alt=!u.alt; u.nextHit=game.tick+ticks(p.cooldown); break;
    case "bounce": u.bouncing=true; break;
    case "skeletons":
      game.strike(u,2.4,p.extra);
      summon(game,u,"builder:BB Drop Ship Skeleton",p.value);
      break;
    case "overcharge": game.strike(u,3.5,p.value); break;
    case "bats": summon(game,u,"builder:BB Enraged Bat",p.value); break;
    case "sneeze": {
      const d=Math.max(.01,distance(u,target));
      for(const t of game.targets) {
        const facing=((t.x-u.x)*(target.x-u.x)+(t.y-u.y)*(target.y-u.y))/d;
        if(distance(u,t)<=5+t.radius && facing>=distance(u,t)*.65) {
          game.damage(t,p.value);
          game.event("burst",t,"#ff8947",1.8);
        }
      }
      break;
    }
  }
}

export function autoPower(game,u,d) {
  if(!u.active || u.readyAt>game.tick) return;
  const id=u.active.id;
  const ready=id==="mortar" ? (u.alt ? d>8.5 || d<3 : d>4.5 && d<=8.5) :
    id==="lightning" ? !u.alt && d<=u.range : id==="block" ? d<=3 || u.hp<u.max :
    id==="bats" || d<=(id==="overcharge" || id==="skeletons" ? 2 : 4);
  if(ready) game.activateUnit(u.id);
}

export function combatStats(game,u) {
  let {range,speed,damage}=u;
  let delay=u.delay?u.delay/50:10;
  if(u.second && u.attackingSince!=null) {
    damage=perHit({...u,damage:undefined},(game.tick-u.attackingSince)*50);
  }
  const p=u.passive;
  if(p?.id==="rage" && game.tick-u.born<ticks(p.duration)) {
    speed+=(p.speed??0)/100;
    damage*=1+(p.boost??0)/100;
  } else if(p?.id==="volley" && u.hits<p.hits) {
    range=p.range/100; damage=p.attack?.damage??p.extra; delay=ticks(p.attack?.delay??350);
  } else if(p?.id==="punch" && !u.hits) {
    damage=p.attack?.damage??p.value;
  } else if(p?.id==="alone" && !game.units.some(v=>v!==u && v.flying && distance(u,v)<4)) {
    damage*=1+p.boost/100;
  }
  if(u.alt) {
    if(u.active.id==="mortar") {
      range=u.active.range/100; speed=0; damage=u.active.value; delay=ticks(u.active.attack?.delay??2500);
    } else {
      damage=u.active.attack?.dps?perHit(u.active.attack):u.active.value; delay=ticks(u.active.attack?.delay??1750);
    }
  }
  if(u.hammer) damage=u.hammerStats?perHit(u.hammerStats):damage*2;
  return {range,speed,damage,delay};
}

export function hit(game,u,t,damage) {
  u.hits++;
  if(u.passive?.id==="stun" && u.flying) {
    game.stunned.set(t.i,game.tick+ticks(u.passive.stun));
    u.flying=false; u.actor=game.project.kind==="builder"?"builder:BB Hog Rider":"capital:Hog Rider";
    const rider=game.summons[u.actor]?.[u.level];
    if(rider) Object.assign(u,rider,{max:rider.hp,damage:perHit(rider),passive:null,secondary:null});
    else { u.speed=3;u.range=1;u.secondary=null; }
    u.jumps=true;
  }
  if(u.bouncing) {
    u.bouncing=false;
    const d=Math.max(.01,distance(t,u));
    for(let i=0;i<3;i++) {
      const point={x:t.x+(t.x-u.x)*i*3/d,y:t.y+(t.y-u.y)*i*3/d};
      game.strike(point,1.6,u.active.value);
      game.event("burst",point,"#ffb566",1.6,8+i*4);
    }
  } else if(u.alt && u.active.id==="mortar") {
    game.strike(t,1.5,damage);
    game.event("burst",t,"#ffb566",1.5);
  } else if(u.splash) {
    game.strike(u.centered?u:t,u.splash,damage,u.wallFactor);
  } else {
    game.damage(t,t.group==="wall"?damage*(u.wallFactor??1):damage);
  }
  game.fire(u,t,u.color);
  if(u.hammer || u.chains || (u.alt && u.active.id==="lightning")) {
    const stats=u.hammer?u.hammerStats:u.alt?u.active.attack:u;
    const count=u.hammer ? u.chain : stats?.chains??u.active?.chains;
    const range=stats?.chainDistance??(u.hammer ? 4 : u.active?.chainRange/100);
    const used=new Set([t]);
    let from=t;
    for(let i=1;i<=count;i++) {
      const targets=game.buildings.filter(b=>game.hp[b.i] && !used.has(b) && distance(b,from)<=range+b.radius)
        .sort((a,b)=>distance(a,from)-distance(b,from)).slice(0,stats?.forks||1);
      if(!targets.length) break;
      for(const next of targets) {
        used.add(next); game.fire(from,next,"#8edfff",false);
        game.damage(next,damage*(1-(stats?.reduction??20)/100)**i);
      }
      from=targets[0];
    }
    if(u.hammer) u.hammer--;
  }
}
