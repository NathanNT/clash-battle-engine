import test from "node:test";
import assert from "node:assert/strict";
import { actorMotion, actorPose, combatSpan, drawByDepth } from "./web/battle-actors.js";
import { actionTimeline, motionEvents } from "./web/battle-actions.js";
import { actorClip, battleClips, sceneryClip } from "./web/battle-clips.js";
import { shotArcs, muzzle, spellParticles } from "./web/battle-fx.js";

const a = { id: 5, team: 0, type: 28000004, tick: 0, x: 512, y: 512, level: 1,
  max: 100, hp: 100, direction: 1, actionTick: 0, size: 66, info: { kind: "hero", housing: 25 } };
const eagle = { id: 1, name: "Eagle Artillery", kind: "building", x: 5, y: 5, width: 4, height: 4, level: 1 };
const site = new Map([[1, eagle]]);
const sheet = { frames: 4, original: 4, columns: 2, w: 40, h: 40, bounds: [0,0,40,40], fps: 8 };
const layers = { defenses: [], beams: [], spells: [], projectiles: [], destroyed: new Set() };

test("combat sizes remain legible across zoom levels and leave classic and plan art alone", () => {
  for (const zoom of [.12,.4,1,2.4]) {
    const pet = combatSpan({type:73000000, info:{kind:"pet", housing:40}}, zoom);
    const small = combatSpan({type:4000001, info:{housing:1}}, zoom);
    const dragon = combatSpan({type:4000008, flying:true, info:{housing:20}}, zoom);
    assert.ok(pet < small && small < dragon && dragon < combatSpan(a, zoom));
  }
  const pose = (plan, animated) => actorPose(a,0,1,plan,(x,y)=>({x,y}),[],{},animated);
  assert.equal(pose(false,false).size,48);
  assert.equal(pose(false,true).size,54);
  assert.deepEqual(pose(true,true),pose(true,false));
});

test("mirrored off-center poses are occluded on the side where the sprite is drawn", () => {
  const order = [], emit = e=>order.push(e.id);
  const tower = {id: 2, depth:4, box:{x:1,y:6,width:3,height:4}};
  drawByDepth([{id:1,depth:3,point:{x:25},size:10,width:20,height:20,offset:5,base:24,flip:true}],
    [tower],emit,emit);
  assert.deepEqual(order,[1,2]);
});

test("only zero-health observations give a death, including full HP one-shot casualties", () => {
  for (const reason of [1,2,undefined]) {
    const c=actionTimeline();
    const events=motionEvents(null,reason ? [[8,a.id,reason]] : []);
    c.begin(0,16,{},site); c.units([a]);
    c.begin(8,16,{},site); c.units([],true,events.exits);
    assert.equal(c.deaths.has(a.id),reason===1);
    c.begin(10,16,{},site); c.units([a],false,events.exits);
    assert.equal(c.deaths.size,0);
    c.begin(18,16,{},site); c.units([],false,events.exits);
    assert.equal(c.deaths.size,0);
  }
});

test("power applies only to the attacking hero on the order tick, then expires", () => {
  const events=motionEvents({powers:{[a.type]:[10,[[123,4]]]}},[],(id,l)=>id+"-"+l);
  const clips=battleClips(()=>{});
  clips.configure(true,16);
  const tracks=[a,{...a,id:9,team:1}];
  const step = tick=>clips.observe(tick,site,tracks,{...layers,events});
  step(9); assert.equal(clips.power(a.id,9),undefined);
  step(10); assert.deepEqual(clips.power(a.id,10),{icons:["123-4"],progress:0});
  assert.equal(clips.power(9,10),undefined);
  assert.equal(clips.power(a.id,79),undefined);
  const cast=actorClip({ability:["cast"]},a,12,16,{ability:10},{},{cast:sheet});
  assert.equal(cast.key,"cast");
  assert.equal(cast.elapsed,32);
  clips.setVisible(false);assert.equal(clips.power(a.id,12),undefined);
});

test("Eagle wake holds its last frame, actual fire takes precedence and an empty tower stays quiet", () => {
  const events=motionEvents({wake:{1:10}},[]);
  const c=actionTimeline();
  const index={buildings:{"Eagle Artillery/1/activating":"start","Eagle Artillery/1/attack":"fire"},
    sheets:{start:sheet,fire:sheet}};
  const step=t=>{c.begin(t,16,index,site);c.orders(events);return c.buildings.get(1)};
  assert.equal(step(9),undefined);
  assert.equal(sceneryClip(eagle,step(10),10,16,index).ms,0);
  assert.equal(sceneryClip(eagle,step(46),46,16,index).selector,3);
  assert.equal(sceneryClip(eagle,{...step(47),shot:47},47,16,index).key,"fire");
  assert.equal(sceneryClip({...eagle,empty:true},step(48),48,16,index),undefined);
  assert.equal(step(8),undefined);
});

test("a skipped video frame still uses the first sample, with no second kick", () => {
  const arcs=shotArcs();
  const start=[91,45,7*512,7*512];
  arcs.observe([[0,[]],[2,[start]],[4,[[91,45,8*512,7*512]]]],{},16);
  const c=actionTimeline(), catalog={sources:{45:{buildings:[eagle.name]}}};
  const late=[91,45,13*512,7*512,512,0];
  for (const tick of [6,8]) {
    c.begin(tick,16,catalog,site);c.projectiles([late],new Set(),arcs);
    assert.equal(c.buildings.get(eagle.id).shot,2);
  }
  arcs.clear();assert.equal(arcs.launch(91),undefined);
});

test("Builder uses the observed building target, a still pet never attacks its owner by default", () => {
  const [builder]=actorMotion().update([[1,4000182,1,2,80,100,1,1,-1,-1,12,0]],0,{},()=>({x:4,y:3}));
  const poses={work1:["w"],work2:["w"],walk:["walking"],attack:["attack"]};
  assert.match(actorClip(poses,builder,5,16,{},{},{w:sheet}).action,/work[12]/);
  const idle=actorClip(poses,{...a,type:73000005},1,16);
  assert.equal(idle.key,"walking");
  assert.equal(idle.elapsed,0);
});

test("recoil transformation fixes the ground line and spell particles freeze with the clock",()=>{
  let matrix,called=0;
  const points=[];
  const ctx={save(){},restore(){},translate(){},transform(...m){matrix=m},fill(){},beginPath(){},
    arc(...args){points.push(args)},moveTo(){},lineTo(){},fillRect(){}};
  muzzle(ctx,{x:40,y:20,width:100,height:90},"Cannon",{angle:45,progress:.4},()=>called++);
  assert.equal(called,1);
  assert.equal(matrix[2]*110+matrix[4],0);
  assert.ok(Math.abs(matrix[3]*110+matrix[5]-110)<.00001);
  const draw=t=>{points.length=0;spellParticles(ctx,26000002,"#abcdef",90,t,1);return [...points]};
  assert.deepEqual(draw(45),draw(45));assert.notDeepEqual(draw(45),draw(46));
});
