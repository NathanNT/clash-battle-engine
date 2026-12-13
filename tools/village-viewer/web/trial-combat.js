// The combat clock is independent of the animation switch, playback speed and available art.
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const ticks=ms=>Math.ceil(ms/50);
const size=u=>u.space??1;
const directions={se:[1,0],sw:[0,1],nw:[-1,0],ne:[0,-1]};

export function profile(def,level,mode) {
  const values=def.combat?.[level-1];
  if(!values) return null;
  if(mode==="fast" || mode==="air") return {...values,...values.alternate};
  return values;
}

export function perHit(stats,elapsed=0) {
  if(stats.damage!=null) return stats.damage;
  const dps=elapsed>=stats.thirdAt ? stats.third : elapsed>=stats.secondAt ? stats.second : stats.dps;
  return (dps??0)*(stats.delay??1000)/1000;
}

function hurt(game,unit,amount) {
  if(unit.hp<=0 || unit.shieldUntil>game.tick) return;
  unit.hp=Math.max(0,unit.hp-Math.round(amount));
}

function eligible(t,u) {
  if(t.mode==="ground" || t.mode==="air") return !!u.flying===(t.mode==="air");
  const rules=t.profile??t.def.weapon??t.def;
  return u.flying ? (rules.air??t.def.air??t.group!=="trap") : (rules.ground??t.def.ground??true);
}

function line(t,u,dx,dy,width,length) {
  const x=u.x-t.x,y=u.y-t.y,along=x*dx+y*dy;
  return along>=-width && along<=length && Math.abs(x*dy-y*dx)<=width;
}

export function schedule(game,t,delay,run) {
  if(delay<=0) { run();return; }
  game.pending.push({at:game.tick+delay,source:t,run});
}
export function resolveImpacts(game) {
  const due=game.pending.filter(p=>p.at<=game.tick);
  game.pending=game.pending.filter(p=>p.at>game.tick);
  for(const p of due) p.run();
}

export function buildingDestroyed(game,t) {
  const p=t.profile;
  if(!p?.deathDamage) return;
  const at=ticks(p.deathDelay??0);
  game.event("fuse",t,"#ff9b43",p.deathRadius,Math.max(1,at));
  schedule(game,t,at,()=>{
    game.event("burst",t,"#ff9b43",p.deathRadius);
    for(const u of game.units) if(eligible(t,u) && distance(t,u)<=p.deathRadius) hurt(game,u,p.deathDamage);
  });
}

function trap(game,t) {
  const p=t.profile??{trigger:1.5,splash:3,damage:0,minimum:0};
  const key=game.items[t.i].key,dir=directions[t.mode];
  const within=(u,r)=>dir && p.pierce ? line(t,u,...dir,p.pierce,r) : distance(t,u)<=r;
  const valid=u=>u.hp>0 && eligible(t,u) && !u.burrowed;
  const trigger=game.units.filter(u=>valid(u) && u.triggers!==false && !(u.invisibleUntil>game.tick) && within(u,p.trigger));
  if(!trigger.length || trigger.reduce((sum,u)=>sum+size(u),0)<p.minimum) return;
  t.fired=game.tick;
  game.hp[t.i]=0;
  // The supplied Builder mines and push traps run at 30 fps. The other triggers use 24.
  const fps=game.project.kind==="builder" && key!=="Spring Trap"?30:24;
  const delay=Math.ceil((p.actionFrame??0)*20/fps);
  schedule(game,t,delay,()=>{
    const units=game.units.filter(valid);
    if(key==="Log Trap" && dir) {
      const length=p.extraRange??p.trigger;
      game.events.push({kind:"log",x:t.x,y:t.y,dx:dir[0],dy:dir[1],length,
        start:game.tick,until:game.tick+20});
      for(const u of units) if(within(u,length)) hurt(game,u,p.damage);
      return;
    }
    const victims=units.filter(u=>distance(t,u)<=(p.splash||p.reach||p.radial||p.trigger));
    victims.sort((a,b)=>(p.highest && size(b)-size(a)) || distance(t,a)-distance(t,b));
    if(key==="Push Trap" && dir) {
      let left=p.limit;
      for(const u of victims) {
        if(size(u)>left || u.shieldUntil>game.tick) continue;
        left-=size(u);
        const clamp=v=>Math.max(.5,Math.min(game.size-.5,v));
        u.x=clamp(t.x+dir[0]*p.distance);u.y=clamp(t.y+dir[1]*p.distance);
        u.waypoint=null;
        hurt(game,u,p.damage);
      }
    } else if(key==="Spring Trap") {
      let left=p.limit;
      for(const u of victims) {
        if(size(u)<=left && !u.hero && !(u.shieldUntil>game.tick)) { left-=size(u);u.hp=0; }
        else hurt(game,u,p.damage*(u.hero?1-p.heroReduction/100:1));
      }
    } else if(p.reach) {
      for(const u of victims.slice(0,p.targets)) {
        game.fire(t,u,"#b2e8ff",false);
        hurt(game,u,p.damage);
      }
    } else {
      for(const u of victims) hurt(game,u,p.damage);
    }
    game.event("burst",t,"#ff9a54",p.splash||1.25);
  });
}

function shot(game,t,u,p,amount) {
  game.fire(t,u,"#ff8259");
  const candidates=game.units.filter(v=>v.hp>0 && eligible(t,v) && !v.burrowed);
  if(p.pierce) {
    const d=Math.max(.001,distance(t,u));
    for(const v of candidates) if(line(t,v,(u.x-t.x)/d,(u.y-t.y)/d,p.pierce,d+p.extraRange)) hurt(game,v,amount);
  } else if(p.splash) {
    const point=p.centered || game.items[t.i].key==="Crusher"?t:u;
    for(const v of candidates) if(distance(v,point)<=p.splash) hurt(game,v,amount);
    game.event("burst",point,"#ffc669",p.splash,7);
  } else {
    hurt(game,u,amount);
    const used=new Set([u]);
    let from=u;
    for(let i=1;i<=(p.chains??0);i++) {
      const targets=candidates.filter(v=>!used.has(v) && distance(from,v)<=p.chainDistance)
        .sort((a,b)=>distance(from,a)-distance(from,b)).slice(0,p.forks||1);
      if(!targets.length) break;
      for(const to of targets) {
        used.add(to); game.fire(from,to,"#8edfff");
        hurt(game,to,amount*(1-(p.reduction??0)/100)**i);
      }
      from=targets[0];
    }
  }
}

export function defend(game,t) {
  if(!game.hp[t.i] || game.stunned.get(t.i)>game.tick) return;
  if(t.group==="trap") return trap(game,t);
  if(!t.profile && !t.def.weapon && t.group!=="defense") return;
  // Keep the remaining cooldown when a spell starts or expires mid-burst.
  const frost=game.inZone(t,"Frost");
  const rate=frost?Math.max(0,1-(frost.slow??50)/100):1;
  if(!rate) return;
  const now=t.fireClock=(t.fireClock??0)+rate;
  const p=t.profile??t.def.weapon??{};
  const range=p.range??7;
  let unit,d=Infinity;
  for(const u of game.units) {
    if(u.hp<=0 || u.invisibleUntil>game.tick || u.burrowed || !eligible(t,u)) continue;
    const dist=distance(t,u);
    if(dist<(p.min??0) || dist>range) continue;
    if(u===t.lock) {unit=u;break;}
    if(dist<d) {unit=u;d=dist;}
  }
  if(!unit) { t.aim=null;t.lock=null;t.burstLeft=0;return; }
  t.aim=Math.atan2(unit.y-t.y,unit.x-t.x);
  t.awake??=game.tick;
  t.nextShot??=now+ticks(p.wake??0);
  if(unit!==t.lock) { t.lock=unit;t.lockedAt=now; }
  if(now<t.nextShot) return;
  const delay=p.delay??p.speed??800;
  const amount=t.profile?perHit(p,(now-t.lockedAt)*50):(17+3*t.level)*delay/800;
  if(amount<=0) return;
  shot(game,t,unit,p,amount);
  if(!t.burstLeft) {
    t.burstLeft=p.burst??1;
    // Keep fractional ticks for 128 ms and 192 ms cycles. Rounding each
    // shot up would systematically reduce the sustained damage.
    t.burstAt=t.nextShot>now-rate?t.nextShot:now;
  }
  t.burstLeft--;
  t.nextShot=t.burstLeft ? t.burstAt+(p.burst-t.burstLeft)*p.spacing/50 :
    Math.max(now+rate,t.burstAt+delay/50);
}
