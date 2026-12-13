import assert from "node:assert/strict";
import test from "node:test";
import { actorMotion, actorPose, drawByDepth, withActorVisuals } from "./web/battle-actors.js";
import { sampledTimeline } from "./web/replay-playback.js";
import { activeSpellEffects, spellEffectAt } from "./web/spell-effects.js";
import { shotArcs } from "./web/battle-fx.js";

const project = (x, y) => ({ x: (x - y) * 24, y: (x + y) * 18 });
const row = [7, 28000002, 512, 512];
const observation = [7, 1, 45, -1, -1, 500000001, 1];
const poses = (visual = observation) => withActorVisuals([row], [visual]);

test("at each sample only the position is interpolated, metadata stays associated with the actor", () => {
  const log = [];
  const source = [[0,[row]],[8,[[7,28000002,528,512]]],[16,[]]];
  const saved = structuredClone(source);
  const player = sampledTimeline(source, rows => log.push(rows), {
    actorVisuals: [[0,[observation]],[8,[[7,1,45,-1,-1,-1,0]]],[16,[]]],
  });
  player.draw(4);
  player.draw(8);
  player.draw(16);
  assert.deepEqual(log, [[[7,28000002,520,512,-1,-1,1,45,-1,-1,500000001,1]],
    [[7,28000002,528,512,-1,-1,1,45,-1,-1,-1,0]],[]]);
  assert.deepEqual(saved, source);
  assert.deepEqual(withActorVisuals([row], [[9,1,45,-1,-1,-1,0]]), [row]);
});

test("observed ground and flight override static profiles, plan coordinates never move vertically", () => {
  const motion = actorMotion();
  const next = (rows, airborne, tick) => motion.update(rows, tick, {28000002:{flying:airborne}}, () => ({x:1,y:3}))[0];
  const air = next(poses(), false, 1);
  assert.equal(air.flying, true);
  assert.equal(air.facing, -1);
  const pose = (plan, tick) => actorPose(air, tick, 1, plan, project, [], {});
  assert.deepEqual(pose(true, 1).anchor, project(1,1));
  assert.deepEqual(pose(false, 2), pose(false, 2));
  assert.ok(pose(false, 2).base < project(1,1).y - 15);
  assert.equal(next(poses([...observation.slice(0,-1),0]), true, 3).flying, false);
  assert.equal(next([row], true, 4).flying, true);
  motion.reset();
  assert.equal(next([row], false, 5).facing, 0);
});

test("movement and discontinuities do not resurrect dead or recalled actors", () => {
  const motion = actorMotion();
  motion.update([row], 1, {});
  const [moved] = motion.update([[7,28000002,552,512,50,100]], 2, {});
  assert.equal(moved.moving, true);
  assert.equal(moved.facing, 1);
  assert.deepEqual(motion.update([[...row,0,100]], 3, {}), []);
  assert.equal(motion.update([row], 4, {})[0].moving, false);
  const log = [];
  const player = sampledTimeline([[0,[row]],[5,[[7,28000002,5000,6000]]]], rows => log.push(rows), {actorVisuals:[]});
  player.draw(4);
  assert.deepEqual(log,[[row]]);
});

test("only overlapping foreground scenery occludes ground units, even with nonmonotone center depth", () => {
  const log = [];
  const terrain = [
    {id:"remote",depth:8,box:{x:140,y:40,width:64,height:100}},
    {id:"tower",depth:6,box:{x:0,y:40,width:64,height:100}},
    {id:"wall",depth:9,box:{x:20,y:80,width:40,height:30}},
  ];
  const actor = (id, depth) => ({id,depth,point:{x:30},base:100,size:20});
  const emit = item => log.push(item.id);
  drawByDepth([actor("behind",4),actor("near",7.1),actor("front",10)],terrain,emit,emit);
  assert.deepEqual(log,["remote","behind","tower","near","wall","front"]);
});

test("geometric spell estimates exclude the wrong team and documented immune classes", () => {
  const rage = [1,26000002,512,512,512,1], ice = [2,26000005,512,512,512,1];
  const spells = {26000002:{immune:["siege"]}};
  const effect = (rows, team, kind) => spellEffectAt(activeSpellEffects(rows).actors,
    512,512,512,512,undefined,{team,info:{kind},spells});
  assert.equal(effect([rage], 0, "siege"), undefined);
  assert.equal(effect([rage], 1, "hero"), undefined);
  assert.equal(effect([rage, ice], 0, "hero").color, "#ed8cf4");
  assert.equal(effect([rage, ice], 1, "hero").color, "#b1edff");
  const towerPoison = [3,26000044,512,512,512,1];
  assert.equal(effect([towerPoison], 1, "hero"), undefined);
  assert.equal(effect([towerPoison], 0, "hero").color, "#ffa967");
});

test("arc lift follows a recorded flight or known duration, never a partial live window", () => {
  const arc = shotArcs();
  const frames = [0,2,4,6,8].map(t=>[t, t ? [[1,10,5*t,0],[2,11,5*t,0]] : []]);
  const cat = {10:{ballistic:true,arcHeight:1},11:{ballistic:true,arcHeight:3,fixedMs:160}};
  arc.observe(frames,cat,16,true);
  assert.equal(arc.lift(1,5),0);
  assert.equal(arc.lift(2,7),30);
  assert.equal(arc.lift(2,13),0);
  arc.clear();
  arc.observe(frames,cat,16);
  assert.equal(arc.lift(1,5),10);
  assert.equal(arc.lift(1,8),0);
  arc.clear();
  assert.equal(arc.lift(1,5),0);
});
