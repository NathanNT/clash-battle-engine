import test from "node:test";
import assert from "node:assert/strict";
import {Trial} from "./web/village-trial.js";
import {combatStats} from "./web/trial-abilities.js";

function simulation(active,passive) {
  const item={key:"hall",x:4,y:10,level:1};
  const palette={hall:{group:"hall",w:3,h:3,hp:[1000000]},tower:{group:"defense",w:2,h:2,hp:[500]}};
  const project={kind:"builder",boards:[{items:[item,{...item,key:"tower",x:8}]}]};
  const unit={hp:600,speed:2,damage:25,range:4,powers:[active && {active:true,...active},passive].filter(Boolean)};
  const army={card:{count:2,members:[unit]}};
  const battle=new Trial(project,palette,0,null,null,army);
  assert.ok(battle.deploy("card",1,11));
  return battle;
}

test("Builder tactical powers are individual, single use and unavailable after finishing",()=>{
  const game=simulation({id:"block",duration:5000},{id:"punch",value:550});
  const first=game.units[0];
  assert.ok(combatStats(game,first).damage>first.damage);
  assert.ok(game.deploy("card",1,11));
  assert.ok(game.activateUnit(first.id));
  assert.ok(!game.activateUnit(first.id));
  assert.equal(first.shieldUntil,100);
  for(let i=0;i<45;i++) game.step();
  assert.equal(first.hp,first.max);
  assert.equal(combatStats(game,first).damage,first.damage);
  assert.ok(game.activateUnit(game.units[1].id));
  game.finished=true;
  assert.ok(!game.activateUnit(first.id));
});

test("Cannon Cart and Electrofire Wizard switch on per-unit clocks",()=>{
  for(const [id,cooldown] of [["mortar",800],["lightning",1500]]) {
    const game=simulation({id,cooldown,value:200,range:850,chains:4,chainRange:300});
    const u=game.units[0];
    assert.ok(game.activateUnit(u.id));
    if(id==="mortar") assert.equal(combatStats(game,u).speed,0);
    for(let i=0;i<cooldown/50-1;i++) game.step();
    assert.ok(!game.activateUnit(u.id));
    game.step();
    assert.ok(game.activateUnit(u.id));
    assert.equal(u.alt,false);
  }
});

test("rage and cloak expire, power shots deplete and isolated dragons get a boost",()=>{
  for(const id of ["rage","cloak","volley","alone"]) {
    const game=simulation(null,{id,duration:1000,speed:150,boost:70,hits:1,range:770,extra:60});
    const u=game.units[0];
    if(id==="cloak") assert.equal(u.invisibleUntil,20);
    else assert.ok(combatStats(game,u).damage>u.damage);
    if(id==="alone") {
      game.deploy("card",1,11);
      game.units[1].flying=true;
    }
    for(let i=0;i<21;i++) game.step();
    assert.equal(combatStats(game,u).damage,u.damage);
  }
});

test("explosions, bouncing bombs, skeletons and bats take effect on the board",()=>{
  for(const id of ["overcharge","sneeze","bounce","skeletons","bats"]) {
    const game=simulation({id,value:8,extra:600,cooldown:id==="bounce"?22000:0});
    const u=game.units[0];
    u.x=3.5;
    assert.ok(game.activateUnit(u.id));
    if(["skeletons","bats"].includes(id)) assert.equal(game.units.filter(v=>v.summoned).length,8);
    if(id==="bounce") {
      for(let i=0;i<11;i++) game.step();
      assert.ok(game.hp[1]<game.max[1]);
      assert.equal(u.readyAt,440);
    }
    if(id!=="bats") assert.ok(game.hp[0]<game.max[0]);
    assert.ok(!game.activateUnit(u.id));
  }
});

test("the glider becomes a ground rider on impact and stuns its target",()=>{
  const game=simulation(null,{id:"stun",stun:5000});
  game.units[0].flying=true;
  for(let i=0;i<10;i++) game.step();
  assert.equal(game.units[0].flying,false);
  assert.equal(game.stunned.get(0),110);
});

test("planning and live playback see the same breach when a later order executes",()=>{
  const p={kind:"capital",boards:[{items:[{key:"hall",x:25,y:25,level:1},{key:"tower",x:40,y:25,level:1}]}]};
  const palette={hall:{group:"hall",w:3,h:3,hp:[500]},tower:{group:"defense",w:3,h:3,hp:[500]}};
  const army={spell:{spell:"Lightning",level:1,damage:3000,radius:2,count:1},card:{count:1,hp:200,speed:1,range:1,damage:20}};
  const make=()=>new Trial(p,palette,0,null,null,army);
  const a=make(),b=make();
  assert.ok(!a.canDeploy(41,25));
  const orders=[{type:"spell",x:41,y:25,at:0},{type:"card",x:41,y:25,at:40}];
  assert.ok(a.previewOrders(orders,40));
  assert.ok(b.deploy("spell",41,25));
  for(let i=0;i<40;i++) b.stepPlanned();
  assert.ok(b.deploy("card",41,25));
  assert.deepEqual(a.hp,b.hp);
  assert.deepEqual(a.zone.reachable,b.zone.reachable);
  assert.deepEqual(a.reserve,b.reserve);
});
