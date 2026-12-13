import test from "node:test";
import assert from "node:assert/strict";
import {Trial,replayTrial} from "./web/village-trial.js";

function fixture(kind,key,stats,mode="ground",group="trap") {
  const h={group:"hall",hp:[5000],w:4,h:4}, w=key==="Mine"?1:2;
  const palette={hall:h,[key]:{group,w,h:w,hp:[1,1,1,1000],combat:[null,null,null,stats]}};
  const items=[{key:"hall",level:1,x:17,y:17},{key,level:4,x:5,y:5,mode}];
  const game=new Trial({kind,boards:[{items}]},palette);
  const target=game.targets[1];
  function add(dx,space=5,flying=false) {
    const unit={hp:2000,max:2000,id:++game.serial,space,flying,x:target.x+dx,y:target.y,damage:0,speed:0,range:1};
    game.units.push(unit);
    return unit;
  }
  return {game,target,add};
}
const step=(g,n)=>{for(let i=0;i<n;i++)g.step();};

test("scrubbing reconstructs manual powers and identical same-tick deployments without changing the result",()=>{
  const project={kind:"builder",boards:[{items:[{key:"hall",level:1,x:10,y:10}]}]};
  const palette={hall:{group:"hall",hp:[5000],w:4,h:4}};
  const army={card:{count:2,members:[{hp:500,speed:2,damage:100,range:1,
    powers:[{active:true,id:"block",duration:5000}]}]}};
  const make=()=>new Trial(project,palette,0,null,null,army);
  const final=make();
  final.deploy("card",0,10);final.deploy("card",1,10);
  step(final,17);final.activateUnit(2);step(final,163);
  const log=[{at:0,type:"card",x:0,y:10},{at:0,type:"card",x:1,y:10},{at:17,power:"unit",id:2}];
  const seek=replayTrial(make,log,false,final.tick);
  assert.equal(seek(17).units[1].shieldUntil,117);
  assert.deepEqual(seek(180).hp,final.hp);
  assert.equal(seek(1).units[1].shieldUntil,undefined);
  assert.deepEqual(seek(180).units,final.units);
  assert.notEqual(seek(180).units,final.units);
  assert.equal(final.tick,180);
});

test("the ram releases its squad once and does not add phantom reinforcements",()=>{
  const project={kind:"capital",boards:[{items:[{key:"hall",level:1,x:8,y:8}]}]};
  const palette={hall:{group:"hall",hp:[5000],w:4,h:4}};
  const member={actor:"capital:Battle Ram",level:2,hp:500,speed:2,damage:100,range:1,secondary:"Capital Barbarian",spawn:4};
  const stats={hp:175,dps:30,speed:1.5,delay:1000,range:1};
  const army={card:{count:1,members:[member],summons:{"capital:Capital Barbarian":{2:stats}}}};
  const game=new Trial(project,palette,0,null,null,army);
  assert.ok(game.deploy("card",0,10));
  step(game,100);
  assert.equal(game.units.length,4);
  assert.ok(game.units.every(u=>u.summoned && u.actor==="capital:Capital Barbarian" && u.hp===175 && u.level===2));
  assert.equal(game.reserve.card,0);
});

test("a machine below its ability unlock cannot charge or activate a power",()=>{
  const project={kind:"builder",boards:[{items:[{key:"hall",level:1,x:8,y:8}]}]};
  const palette={hall:{group:"hall",hp:[5000],w:4,h:4}};
  const army={machine:{count:1,hero:true,hp:3000,speed:2,range:1,damage:50,charges:[]}};
  const game=new Trial(project,palette,0,null,null,army);
  game.deploy("machine",0,10);step(game,250);
  assert.equal(game.heroCharge,0);
  assert.equal(game.activateHero(),false);
});

for(const [kind,key,damage,trigger,splash,delay] of [
  ["capital","Mine",180,1.5,3,15],["capital","Mega Mine",550,2,4,15],
  ["builder","Mine",110,4,5,12],["builder","Mega Mine",330,3,4,12]
]) test(kind+" "+key+" | threshold, blast radius, shields, single use and delay",()=>{
  const {game,add}=fixture(kind,key,{trigger,splash,damage,actionFrame:17,minimum:2});
  const first=add(0,1),outside=add(splash+.01),flying=add(.1,5,true);
  game.step();assert.equal(game.hp[1],1);
  const second=add(trigger,1),edge=add(splash),shield=add(.01);
  shield.shieldUntil=50;
  game.step();assert.equal(game.hp[1],0);
  step(game,delay-1);
  assert.equal(first.hp,2000);
  game.step();
  for(const u of [first,second,edge]) assert.equal(u.hp,2000-damage);
  for(const u of [outside,flying,shield]) assert.equal(u.hp,2000);
  step(game,40);
  assert.equal(first.hp,2000-damage);
});

test("invisible troops do not trigger a trap and area attacks do not prematurely disarm it",()=>{
  const {game,add,target}=fixture("builder","Mine",{trigger:4,splash:5,damage:110,minimum:2},"air");
  const unit=add(0,5,true);
  unit.invisibleUntil=3;
  game.strike(target,2,500);
  step(game,2);assert.equal(game.hp[1],1);
  game.step();assert.equal(unit.hp,1890);
});

test("a destroyed Bomb Tower explodes after its delay, once, on ground only",()=>{
  const {game,add,target}=fixture("capital","Bomb Tower",{deathDamage:300,deathDelay:1000,deathRadius:2.75,ground:true,air:false},null,"defense");
  const a=add(1),b=add(2.76),c=add(.5,5,true);
  game.damage(target,1000);game.damage(target,1000);
  step(game,19);assert.equal(a.hp,2000);
  step(game,2);assert.deepEqual([a.hp,b.hp,c.hp],[1700,2000,2000]);
});

test("a burst uses its own clock and respects the selected mode",()=>{
  const {game,add}=fixture("builder","Double Cannon",{delay:1600,burst:4,spacing:192,damage:50,ground:true,air:false},null,"defense");
  const a=add(1),b=add(.5,4,true);
  step(game,13);assert.equal(a.hp,1800);
  step(game,19);assert.equal(a.hp,1800);
  game.step();assert.equal(a.hp,1750);assert.equal(b.hp,2000);
});

test("short cycles keep their fractional clock over repeated shots",()=>{
  const {game,add}=fixture("builder","X-Bow",{delay:192,damage:10,ground:true},null,"defense");
  const target=add(2);
  step(game,192);
  assert.equal(2000-target.hp,500);
});

test("a rolling log only hits down its lane, a push trap respects its mass budget",()=>{
  const a=fixture("capital","Log Trap",{trigger:9,pierce:1,extraRange:10,minimum:2,damage:550},"se");
  const near=a.add(8),behind=a.add(-3),side=a.add(4);
  side.y+=2;
  a.game.step();assert.deepEqual([near.hp,behind.hp,side.hp],[1450,2000,2000]);
  const b=fixture("builder","Push Trap",{trigger:1,splash:3.5,limit:8,distance:6,damage:10},"sw");
  const light=b.add(0,4),heavy=b.add(1,10);
  b.game.step();
  assert.equal(light.y,b.target.y+6);assert.equal(heavy.y,b.target.y);
});

test("Frost halves defense speed during a cooldown and previews do not affect combat",()=>{
  const {game,add,target}=fixture("capital","Cannon",{delay:1000,damage:100,ground:true},null,"defense");
  const unit=add(2);
  const frost={spell:"Frost",radius:4,slow:50,waves:1};
  game.effects.push({...frost,preview:true,x:target.x,y:target.y,until:Infinity});
  step(game,11);
  assert.equal(unit.hp,1900);
  game.cast(frost,target.x,target.y);
  step(game,19);
  assert.equal(unit.hp,1900);
  game.step();
  assert.equal(unit.hp,1800);
  step(game,40);
  assert.equal(unit.hp,1700);
});

test("Graveyard spawns shielded ground or flying skeletons and spends its housing only once",()=>{
  const {game,add}=fixture("capital","Mine",{trigger:1,damage:100});
  const stats={hp:30,dps:25,speed:2,delay:1000,range:.3};
  game.summons={"capital:ShieldedSkeleton":{1:{...stats,secondary:"Skeleton"}},
    "capital:Skeleton":{1:stats},"capital:SkeletonAir":{1:{...stats,flying:true}}};
  game.cast({spell:"Graveyard",radius:3,waves:1,cost:3,housing:9,level:1,
    groundSummon:"ShieldedSkeleton",airSummon:"SkeletonAir"},10,10);
  add(4,3).hp=0;add(5,2,true).hp=0;
  game.step();
  assert.deepEqual(game.units.map(u=>u.actor),["capital:ShieldedSkeleton","capital:SkeletonAir"]);
  assert.equal(game.units[1].flying,true);
  game.units[0].hp=0;
  game.step();
  assert.equal(game.effects[0].housing,3);
  assert.deepEqual(game.units.map(u=>u.actor),["capital:SkeletonAir","capital:Skeleton"]);
  assert.equal(game.units[1].hp,30);
});

test("Haste lasts beyond the circle, Rage expires and healing follows the cast clock",()=>{
  const {game,add}=fixture("capital","Mine",{trigger:1,damage:100});
  const u=add(4);u.hp=1000;
  step(game,3);
  game.cast({spell:"Endless Haste",radius:2,haste:7,waves:3,boostDuration:180000},u.x,u.y);
  game.cast({spell:"Rage",radius:2,boost:70,waves:1,boostDuration:1000},u.x,u.y);
  game.cast({spell:"Heal",radius:8,interval:300,damage:-20,waves:1},u.x,u.y);
  game.step();u.x+=3;
  step(game,4);assert.equal(u.hp,1000);
  game.step();assert.equal(u.hp,1020);
  step(game,14);assert.equal(game.boost(u,"Rage").boost,70);
  game.step();assert.equal(game.boost(u,"Rage"),null);
  assert.equal(game.boost(u,"Endless Haste").haste,7);
});

test("district spell charges persist across waves but never across districts",()=>{
  const {game}=fixture("capital","Mine",{trigger:1,damage:100});
  game.cast({spell:"Jump",level:4,waves:1,radius:3},10,10);
  game.cast({spell:"Endless Haste",level:4,waves:3,radius:3},10,10);
  game.finished=true;
  const b=game.advance();b.finished=true;
  assert.deepEqual(b.effects.map(z=>z.waves),[0,2]);
  assert.deepEqual(b.advance().effects.map(z=>z.waves),[1]);
  assert.deepEqual(game.effects.map(z=>z.waves),[1,3]);
  assert.equal(new Trial(game.project,game.palette).effects.length,0);
});
