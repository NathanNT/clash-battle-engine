import test from "node:test";
import assert from "node:assert/strict";
import { shotOrigin, actionTimeline, recallGuard } from "./web/battle-actions.js";
import { actorClip, sceneryClip, battleClips } from "./web/battle-clips.js";

const tile = 512;
const empty = new Set();
const tower = { kind:"building", id:3, name:"Spell Tower", level:3, x:1, y:1, width:2, height:2 };
const monolith = { ...tower, id:2, name:"Monolith", level:5, x:4 };
const site = new Map([[2, monolith], [3, tower]]);
const actor = { id:5, team:0, type:4000015, x:tile, y:tile, max:100, hp:80, moving:false,
  direction:1, facing:-1, size:20, tick:0, actionTick:0 };
const identity = x => x;
const source = { sources: { 41:{ buildings:["Monolith"] }, 42:{ actors:[actor.type] } },
  summons: { [actor.type]: 4000001 } };
const sample = { frames:4, original:8, fps:8, w:20, h:20, columns:2, bounds:[0,0,20,20],
  timeline:[0,0,1,1,2,2,3,3] };

test("Recall masks only the relevant part of a timed battle or unknown casts", () => {
  const active = recallGuard([{sourceId:26000053,tick:20},{source_id:26000053,tick:300}],16,true);
  assert.deepEqual([0,15,20,130,140,300,430].map(active),[false,true,true,true,false,true,false]);
  assert.equal(recallGuard([],16,true)(220),true);
  assert.equal(recallGuard([],16,false)(220),false);
});

test("associate projectiles only with an unambiguous compatible origin and ignore repeated samples", () => {
  const pos = { x:5, y:2, building:true };
  const row = [10,41,6*tile,3*tile,60,60];
  assert.equal(shotOrigin(row, [pos]).angle,45);
  assert.equal(shotOrigin(row, [pos,{ ...pos, x:5.1 }]),undefined);
  assert.equal(shotOrigin(row.slice(0,4), [pos]),undefined);
  assert.equal(shotOrigin([1,41,2*tile,0,60,60], [pos]),undefined);
  const c = actionTimeline();
  c.begin(2,16,source,site);
  c.units([actor]);
  c.projectiles([row, [11,42,tile*1.1,tile,100,0]],empty);
  c.begin(3,16,source,site);
  c.projectiles([row],empty);
  assert.deepEqual(c.buildings.get(2),{ aim:45, shot:2 });
  assert.equal(c.actors.get(5).shot,2);
  assert.equal(c.actors.get(5).projectile,11);
  c.projectiles([[12,...row.slice(1)]],new Set([2]));
  assert.equal(c.buildings.get(2).shot,2);
});

test("persistent spells, beams, triggered traps and tier transitions play once, with no catch-up on seek", () => {
  const c = actionTimeline();
  const layer = tick => {
    c.begin(tick,16,source,site);
    c.spells([[19,26000046,2*tile,2*tile]],empty,()=>"rage");
    c.defenses([[4,0,1,-1,0],[6,0,0,270,2]],identity);
    c.beams([[7,0,0,0,0,0,1000019]],identity);
  };
  c.begin(0,16,source,site);
  c.defenses([[1,0,1,-1,0]],identity,true);
  assert.equal(c.buildings.get(1).trigger,-Infinity);
  layer(5); layer(6);
  assert.equal(c.buildings.get(3).shot,5);
  assert.equal(c.buildings.get(4).trigger,5);
  assert.equal(c.buildings.get(7).trigger,5);
  assert.deepEqual(c.buildings.get(6),{ angle:270, tier:2, transition:5 });
  c.begin(200,16,source,site);
  c.defenses([[16,0,1,-1,0],[26,0,0,0,3]],identity);
  assert.equal(c.buildings.get(16).trigger,-Infinity);
  assert.equal(c.buildings.get(26).transition,undefined);
  c.begin(0,16,source,site);
  assert.equal(c.buildings.size,0);
});

test("disappearance is insufficient for death, with protection for Recall, seeks and reappearance", () => {
  function depart(hp,recall,seen=false,end=10) {
    const c = actionTimeline();
    c.begin(0,16,source,site); c.units([actor]);
    c.begin(5,16,source,site); c.units([{ ...actor,tick:5,hp }]);
    if (seen) c.spells([[9,26000053,0,0]],empty,()=>null);
    c.begin(end,16,source,site); c.units([],recall);
    return c;
  }
  assert.equal(depart(80).deaths.size,0);
  assert.equal(depart(-1).deaths.size,0);
  assert.equal(depart(12,true).deaths.size,0);
  assert.equal(depart(12,false,true).deaths.size,0);
  assert.equal(depart(12,false,false,200).deaths.size,0);
  const c = depart(12);
  assert.equal(c.deaths.get(actor.id).tick,10);
  c.begin(11,16,source,site); c.units([actor]);
  assert.equal(c.deaths.size,0);
  const other = depart(12);
  other.begin(32,16,source,site);
  other.begin(64,16,source,site);
  assert.equal(other.deaths.size,0);
});

test("summons use proximity and team, and state changes only follow observations", () => {
  const c = actionTimeline();
  c.begin(0,16,source,site); c.units([]);
  const child = { ...actor, id:6, type:4000001 };
  c.begin(5,16,source,site); c.units([child,actor]);
  assert.deepEqual(c.actors.get(5),{ born:5, summon:5 });
  c.begin(18,16,source,site); c.units([{ ...actor, moving:true },{ ...child,id:7,team:1 }]);
  c.begin(19,16,source,site); c.units([actor,{ ...child,id:8,x:6*tile }]);
  assert.deepEqual(c.actors.get(5),{ born:5,summon:5,start:18,stop:19 });
});

test("extra gestures expire, disappearances take priority, only winners celebrate", () => {
  const names = ["idle","walk","attack","spawn","hide","appear","activate","parked","busy","die","celebrate","attack2","jump"];
  const poses = Object.fromEntries(names.map(k=>[k,[k]]));
  const sheets = Object.fromEntries(names.map(k=>[k,sample]));
  const show = (fields,cue,ms) => actorClip(poses,{...actor,tick:10,...fields},10,16,cue,{},sheets,ms)?.key;
  assert.equal(show({},{ born:5 }),"spawn");
  assert.equal(show({ moving:true },{ start:5 }),"hide");
  assert.equal(show({ moving:true,flying:true },{ lift:8 }),"jump");
  assert.equal(show({},{ stop:9 }),"appear");
  assert.equal(show({},{ summon:5 }),"attack2");
  assert.equal(show({},{ born:-100 }),"idle");
  assert.equal(show({}, {},250),"celebrate");
  assert.equal(show({ team:1 },{},250),"idle");
  assert.equal(show({ dead:true },{dead:6},250),"die");
  assert.equal(show({ dead:true },{dead:-90}),undefined);
  assert.equal(show({actionTick:-5},{}),"parked");
  delete poses.parked;
  assert.equal(show({actionTick:-5},{}),"busy");
  delete poses.appear;
  assert.equal(show({},{stop:8}),"activate");
});

test("weighted attack variants are stable during a shot, including its action frame", () => {
  const poses = { attack:["base"] };
  const settings = { attack:{ variants:[{ keys:["base"],weight:1,actionFrame:0 },
    { keys:["a","b","c"], weight:2,actionFrame:2 }] } };
  const sheets = { base:sample, a:sample };
  const show = (t,id) => actorClip(poses,actor,t,16,{ shot:10,projectile:id },settings,sheets);
  const keys = new Set();
  for (let id=0;id<30;id++) {
    const v = show(10,id);
    assert.equal(v.key,show(11,id).key);
    assert.equal(v.elapsed,v.key==="b"?250:0);
    keys.add(v.key);
  }
  assert.deepEqual(keys,new Set(["base","b"]));
  for (const actionFrame of [8,187]) {
    const shown = actorClip(poses,actor,12,16,{shot:10},{attack:{actionFrame}},sheets);
    assert.equal(shown.elapsed,32);
    assert.equal(shown.key,"base");
  }
});

test("use the building mode, native orientation and actual action timeline, never an empty defense", () => {
  const keys = ["Monolith/5/aim","Monolith/5/attack/45","Spell Tower/3/attack/rage",
    "Spell Tower/3/load/rage","X-Bow/4/aim/ground","Air Sweeper/7/aim/90","Revenge Tower/2/transition/2"];
  const index = { buildings:Object.fromEntries(keys.map(k=>[k,k])), sheets:Object.fromEntries(keys.map(k=>[k,sample])) };
  const get = (p,c,t=10)=>sceneryClip(p,c,t,20,index);
  assert.equal(get(monolith,{shot:5,aim:48}).key,keys[1]);
  assert.equal(get(monolith,{shot:5,angle:90,aim:48}).selector,2);
  assert.equal(get({...monolith,empty:true},{aim:45}),undefined);
  assert.equal(get({...tower,mode:"rage"},{shot:0},52).key,keys[3]);
  assert.equal(get({...tower,mode:"rage"},{shot:0},103),undefined);
  assert.equal(get({ name:"X-Bow",level:4,mode:"ground" },{aim:0}).key,keys[4]);
  assert.equal(get({ name:"Air Sweeper",level:7,base:90 },{angle:135}).selector,3);
  assert.equal(get({ name:"Revenge Tower",level:2 },{tier:2,transition:7}).key,keys[6]);
});

test("ground and flying heroes select distinct local sheets, with static fallback and held frames", async () => {
  const a = "a".repeat(20), b = "b".repeat(20);
  const data = { version:1, actors:{ 28000002:{ idle:[a] }, "28000002/air":{ idle:[b] } },
    buildings:{ "Gold Mine/4/rubble":a }, sheets:{ [a]:sample,[b]:sample } };
  const made = [];
  const c = battleClips(()=>{},async()=>data,()=>{
    const img = { naturalWidth:40,naturalHeight:40 };
    made.push(img);
    return img;
  });
  const warden = { ...actor,type:28000002 };
  c.configure(true,16);
  c.ready(true); await Promise.resolve();
  c.actor(warden,0);
  c.actor({...warden,flying:true},0);
  made.forEach(i=>i.onload());
  assert.equal(c.actor(warden,0).image.image,made[0]);
  assert.equal(c.actor({...warden,flying:true},0).image.image,made[1]);
  assert.equal(c.actor(warden,20,true).image,c.actor(warden,45,true).image);
  c.deaths.set(1, {});
  c.finish();
  assert.equal(c.deaths.size,0);
  assert.equal(c.actor({...warden,moving:true},45).image.image,made[0]);
  assert.equal(c.rubble({ id:2,name:"Gold Mine",level:4 }).image,made[0]);
  assert.equal(c.actor({...warden,type:4000183},0),undefined);
  c.configure(false);
  assert.equal(c.ready(true),false);
  assert.equal(c.deaths.size,0);
});
