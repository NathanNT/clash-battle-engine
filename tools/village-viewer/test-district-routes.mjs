import test from "node:test";
import assert from "node:assert/strict";
import {Trial} from "./web/village-trial.js";

const item=(key,x,y)=>({key,x,y,level:1});
const hall=(x,y)=>item("hall",x,y);
const wall=(x,y)=>item("wall",x,y);
const river=x=>Array.from({length:50},(_,y)=>[x,y]);

function district(items,start,blocks=[],stats={}) {
  const palette={hall:{w:3,h:3,hp:[800],group:"hall"},wall:{w:1,h:1,hp:[1800],group:"wall"},
    hut:{w:2,h:2,hp:[500],group:"resource"},tower:{w:2,h:2,hp:[2000],group:"defense",combat:[{range:0}]}};
  const terrain={blocked:new Uint8Array(2500),objects:[],deploy:[...start,1,1]};
  for(const [x,y] of blocks) terrain.blocked[y*50+x]=1;
  const army={u:{count:1,hp:500,damage:50,speed:2,range:.45,delay:1000,...stats}};
  const game=new Trial({kind:"capital",boards:[{items}]},palette,0,null,terrain,army);
  assert.ok(game.deploy("u",...start));
  const unit=game.units[0];
  const walk=n=>{
    for(let i=0;i<n&&!game.finished;i++) {
      game.step();
      if(!unit.flying) assert.equal(game.zone.blocked[Math.floor(unit.y)*50+Math.floor(unit.x)],0);
    }
  };
  return {game,unit,walk};
}

test("open ground allows a diagonal approach instead of two right-angle legs",()=>{
  const {unit,walk}=district([hall(22,22)],[32,32]);
  walk(40);
  assert.ok(unit.x<30 && unit.y<30);
  assert.ok(Math.abs(unit.x-unit.y)<.001);
  assert.ok(Math.abs(Math.hypot(unit.x-32.5,unit.y-32.5)-4)<.001);
});

test("a free detour beats breaking an isolated wall",()=>{
  const {game,walk}=district([hall(20,20),wall(26,21)],[30,21]);
  walk(120);
  assert.equal(game.hp[1],game.max[1]);
  assert.ok(game.hp[0]<game.max[0]);
});

test("when a defense is cut off, take a reachable building on the same bank",()=>{
  const {game,unit,walk}=district([hall(20,8),item("tower",25,21),item("hut",29,16)],
    [29,21],river(27),{prefers:"defense"});
  walk(60);
  assert.equal(unit.focus,2);
  assert.ok(game.hp[2]<game.max[2]);
});

test("target and heading agree when the closest building requires a long detour",()=>{
  const {unit,walk}=district([hall(25,18),item("hut",19,25)],[31,25],
    Array.from({length:12},(_,i)=>[22+i,22]));
  walk(1);
  assert.equal(unit.focus,1);
});

test("a ranged unit can fire over water without a walkable path to the building",()=>{
  const {game,unit,walk}=district([hall(23,20)],[32,21],river(27),{range:3});
  walk(60);
  assert.ok(unit.x>=28 && unit.x<=29.001);
  assert.ok(game.hp[0]<game.max[0]);
});

test("diagonal movement cannot cut through two touching obstacle corners",()=>{
  const {unit,walk}=district([hall(6,6)],[12,12],[[11,12],[12,11]]);
  walk(8);
  assert.ok(unit.x>=12.5 || unit.y>=12.5);
  walk(115);
  assert.ok(unit.x<10 && unit.y<10);
});

test("an enclosed target requires a breach, unless the unit can jump",()=>{
  const items=[hall(20,20),...river(26).map(([x,y])=>wall(x,y))];
  const {game,unit,walk}=district(items,[30,21]);
  walk(70);
  assert.equal(game.targets[unit.focus].group,"wall");
  assert.ok(game.hp[unit.focus]<1800);
  const b=district(items,[30,21],[],{jumps:true});
  b.walk(110);
  assert.ok(b.game.hp[0]<800);
  assert.deepEqual(b.game.hp.slice(1),b.game.max.slice(1));
});

test("a gap opened during the approach replaces the detour immediately",()=>{
  const items=[hall(20,20),...Array.from({length:9},(_,i)=>wall(26,17+i))];
  const {game,unit,walk}=district(items,[32,21]);
  walk(12);
  assert.ok(Math.abs(unit.y-21.5)>.2);
  game.damage(game.targets[5],1800);
  walk(1);
  assert.ok(unit.dx<0 && Math.abs(unit.dy)<Math.abs(unit.dx));
  walk(120);
  assert.ok(game.hp[0]<800);
  assert.equal(game.hp.filter(h=>!h).length,1);
});

test("the Jump spell opens a wall for movement independently of deployment",()=>{
  const items=[hall(20,20),...river(26).map(([x,y])=>wall(x,y))];
  const {game,unit,walk}=district(items,[30,21]);
  walk(6);
  assert.equal(game.targets[unit.focus].group,"wall");
  game.cast({spell:"Jump",radius:1,waves:1},26.5,21.5);
  walk(100);
  assert.equal(unit.focus,0);
  assert.ok(game.hp[0]<800);
  assert.deepEqual(game.hp.slice(1),game.max.slice(1));
});

test("a defense seeker walks around a solid hut without losing its preference",()=>{
  const {unit,game,walk}=district([hall(10,10),item("tower",21,21),item("hut",26,21)],
    [32,21],[],{prefers:"defense"});
  for(let i=0;i<140;i++) {
    walk(1);
    assert.equal(unit.focus,1);
    assert.ok(unit.x<26 || unit.x>=28 || unit.y<21 || unit.y>=23);
  }
  assert.ok(game.hp[1]<2000);
  assert.equal(game.hp[2],500);
});
