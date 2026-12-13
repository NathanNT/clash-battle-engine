import assert from "node:assert/strict";
import test from "node:test";

import { actorClip, battleClips, buildingClipKey, clipDirection, clipFrame } from "./web/battle-clips.js";
import { actorMotion } from "./web/battle-actors.js";

const key = "a".repeat(20);
const sheet = { columns: 2, frames: 4, original: 8, fps: 8, w: 12, h: 14, bounds: [2, 1, 8, 12] };
const actor = { type: 4000001, level: 8, tick: 40, actionTick: 10, id: 501000001, size: 20,
  facing: -1, direction: 1, moving: true };
const index = { version: 1, actors: { "4000001/8": { walk: [key, key, key] } },
  buildings: { "Gold Mine/1": key }, sheets: { [key]: sheet } };

test("source frame period is unchanged by subsampling, speed changes or a paused tick", () => {
  assert.deepEqual([0, 249, 250, 499, 500, 500, 750, 1000].map(t => clipFrame(sheet, t)),
    [0, 0, 1, 1, 2, 2, 3, 0]);
  assert.equal(clipFrame(sheet, 125 * 4), clipFrame(sheet, 500));
  assert.equal(clipFrame({ ...sheet, original: 16, frames: 16, fps: 24 }, 500), 12);
  const spark = { ...sheet, timeline: [0, 0, 1, 0, 0, 0, 0, 0] };
  assert.deepEqual([125, 250, 375, 1250].map(t => clipFrame(spark, t)), [0, 1, 0, 1]);
});

test("never cover a state sprite, empty defense or unknown variant with an ambient clip", () => {
  const tower = { kind: "building", name: "Inferno Tower", level: 11, defense: { role: "inferno" } };
  const charged = { mode: "multi", ammo: 800 };
  assert.equal(buildingClipKey(tower, charged), "Inferno Tower/11/multi");
  assert.equal(buildingClipKey(tower, { mode: "single", ammo: 10 }), "Inferno Tower/11/single");
  assert.equal(buildingClipKey(tower, charged, true), undefined);
  assert.equal(buildingClipKey(tower, { mode: "single", ammo: 0 }), undefined);
  assert.equal(buildingClipKey(tower, {}), undefined);
  assert.equal(buildingClipKey({ ...tower, defense: { role: "spell_tower" } }, charged), undefined);
});

test("isometric motion selects the original up, side and down poses and mirrors only directional art", () => {
  assert.deepEqual([[-1,-1],[-1,1],[1,1]].map(([x,y]) => clipDirection(x,y)), [0,1,2]);
  assert.equal(actorClip({ walk: ["up","side","down"] }, actor, 40, 16).key, "side");
  assert.equal(actorClip({ walk: ["up","side","down"] }, actor, 40, 16).flip, true);
  assert.equal(actorClip({ walk: ["balloon"] }, actor, 40, 16).flip, false);
  assert.equal(actorClip({ idle: ["idle"], walk: ["walk"] }, actor, 54, 16).key, "idle");
});

test("target gestures require a stationary unit and a known target, with no synthetic hit", () => {
  const track = actorMotion();
  const poses = { walk: ["go"], attack: ["aim"], idle: ["wait"] };
  const rows = [[1,4000001,0,0,10,10,0,8,-1,-1,50,0]];
  const observe = (t, center) => track.update(rows,t,{},()=>center)[0];
  const idle = observe(0);
  assert.equal(actorClip(poses, idle, 20, 16).key, "wait");
  const unit = observe(2, { x: 2, y: 1 });
  assert.equal(actorClip(poses, unit, 20, 16).key, "aim");
  rows[0][2] = 100;
  const walking = observe(6, { x: 2, y: 1 });
  assert.equal(actorClip(poses, walking, 7, 16).key, "go");
  assert.equal(observe(6).moving, true);
  assert.equal(observe(8).moving, false);
  assert.equal(observe(2).actionTick, 2);
  assert.equal(rows[0][4], 10);
});

test("load once on demand, use stable rectangles, preserve freeze and fall back on unknown levels", async () => {
  let loads = 0, draws = 0;
  const images = [];
  const clips = battleClips(() => draws++, async () => { loads++; return index; }, () => {
    const img = { naturalWidth: 24, naturalHeight: 28 };
    images.push(img);
    return img;
  });
  assert.equal(clips.ready(true), false);
  clips.configure(true, 16);
  assert.equal(clips.ready(false), false);
  assert.equal(loads, 0);
  assert.equal(clips.ready(true), false);
  await Promise.resolve();
  assert.ok(clips.ready(true));
  assert.equal(loads, 1);
  assert.equal(clips.actor({ ...actor, level: 9 }, 40), undefined);
  assert.equal(clips.building("Gold Mine/1",1,0,false), undefined);
  assert.equal(images.length, 1);
  assert.equal(clips.actor(actor,40), undefined);
  images[0].onload();
  const frame = clips.building("Gold Mine/1",1,0,true);
  assert.equal(clips.building("Gold Mine/1",1,22,true), frame);
  assert.notEqual(clips.building("Gold Mine/1",1,22,false), frame);
  assert.equal(frame.left,2);
  assert.equal(clips.actor(actor,40).flip, true);
  assert.equal(images.length, 1);
  assert.ok(draws > 0);
  clips.reset();
  assert.equal(clips.ready(true),false);
  clips.configure(true, 16);
  assert.equal(clips.actor(actor,40), undefined);
  images[1].naturalWidth = 12;
  images[1].onload();
  assert.equal(clips.actor(actor,40), undefined);
});

test("ruins survive animation cache churn, including a decode in flight", async () => {
  const ruin = { id: 1, name: "Gold Mine", level: 1 };
  const data = { ...index, buildings: { "Gold Mine/1/rubble": key }, sheets: { ...index.sheets } };
  const images = [];
  let ground = 0;
  const clips = battleClips(() => {}, async () => data, () => {
    const img = { naturalWidth: 24, naturalHeight: 28 };
    images.push(img);
    return img;
  }, () => ground++);
  clips.configure(true, 16);
  clips.ready(true);
  await Promise.resolve();
  const initial = ground;
  assert.equal(clips.rubble(ruin), undefined);
  for (let i = 0; i < 220; i++) {
    const name = "Defense/" + i;
    const k = i.toString(16).padStart(20, "0");
    data.buildings[name] = k;
    data.sheets[k] = sheet;
    clips.building(name, i, 0, false);
    images.at(-1).onload();
    if (i === 100) images[0].onload();
  }
  assert.equal(ground, initial + 1);
  assert.equal(clips.rubble(ruin)?.image, images[0]);
  assert.equal(images.length, 221);
  clips.finish();
  assert.equal(clips.rubble(ruin)?.image, images[0]);
  clips.reset();
  clips.configure(true, 16);
  assert.equal(clips.rubble(ruin), undefined);
});

test("preload only village debris, without repainting the ground until a ruin is needed", async () => {
  const data = { ...index, buildings: { "Gold Mine/1/rubble": key, "Tower/2/rubble": "b".repeat(20) },
    sheets: { ...index.sheets, ["b".repeat(20)]: sheet } };
  const mine = { id: 1, name: "Gold Mine", level: 1 };
  const village = new Map([[1, mine], [2, { ...mine, id: 2 }]]);
  const layers = { defenses: [], beams: [], spells: [], projectiles: [] };
  const images = [];
  let draws = 0, ground = 0;
  const clips = battleClips(() => draws++, async () => data, () => {
    const img = { naturalWidth: 24, naturalHeight: 28 };
    images.push(img);
    return img;
  }, () => ground++);
  clips.configure(true, 16, false, false);
  clips.ready(true);
  await Promise.resolve();
  clips.observe(0, village, null, layers);
  assert.equal(images.length, 0);
  clips.configure(true, 16);
  clips.observe(1, village, null, layers);
  assert.equal(images.length, 1);
  const before = [draws, ground];
  images[0].onload();
  assert.deepEqual([draws, ground], before);
  assert.equal(clips.rubble(mine).image, images[0]);
  assert.equal(images.length, 1);

  clips.reset();
  clips.configure(true, 16);
  clips.observe(0, village, null, layers);
  assert.equal(clips.rubble(mine), undefined);
  clips.configure(true, 16, true);
  images[1].onload();
  assert.equal(clips.rubble(mine), undefined);
  assert.equal(ground, before[1]);
  clips.configure(true, 16);
  assert.equal(ground, before[1] + 1);
  assert.equal(clips.rubble(mine).image, images[1]);
});

test("missing manifest leaves static art in place", async () => {
  const clips = battleClips(() => {}, async () => {throw Error("optional");});
  clips.configure(true,16);
  assert.equal(clips.ready(true),false);
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(clips.ready(true),false);
});

test("the map switch restores classic sprites and debris without advancing or restarting a battle", async () => {
  let loads = 0, ground = 0, redraws = 0;
  const image = { naturalWidth: 24, naturalHeight: 28 };
  const data = { ...index, buildings: { ...index.buildings, "Gold Mine/1/rubble":key } };
  const ruin = { id:1, name:"Gold Mine", level:1 };
  const clips = battleClips(() => redraws++, async () => { loads++; return data; },
    () => image, () => ground++);
  clips.setVisible(false);
  clips.configure(true,16);
  assert.equal(clips.ready(true),false);
  assert.equal(loads,0);
  clips.setVisible(true);
  clips.ready(true);
  await Promise.resolve();
  assert.equal(clips.actor(actor,40),undefined);
  clips.setVisible(false);
  const beforeDecode = [ground,redraws];
  image.onload();
  assert.deepEqual([ground,redraws],beforeDecode);
  assert.equal(clips.actor(actor,40),undefined);
  assert.equal(clips.rubble(ruin),undefined);
  assert.equal(clips.building("Gold Mine/1",1,40,false),undefined);
  clips.setVisible(true);
  assert.ok(clips.rubble(ruin));
  const held = clips.actor(actor,40);
  assert.ok(held);
  clips.configure(true,16,true);
  clips.deaths.set(1,{});
  const beforeToggle = ground;
  clips.setVisible(false);
  assert.equal(clips.deaths.size,0);
  assert.equal(clips.ready(true),false);
  clips.setVisible(true);
  assert.equal(ground,beforeToggle+2);
  assert.deepEqual(clips.actor(actor,40),held);
  assert.equal(loads,1);
  clips.setVisible(false);
  clips.reset();
  clips.configure(true,16);
  assert.equal(clips.ready(true),false);
  assert.equal(loads,1);
});

test("switching to iso while paused and late image decodes cannot change the held frame", async () => {
  let loads = 0;
  const image = { naturalWidth: 24, naturalHeight: 28 };
  const clips = battleClips(() => {}, async () => { loads++; return index; }, () => image);
  clips.configure(true, 16, true);
  assert.equal(clips.ready(true), false);
  assert.equal(loads, 0);
  clips.configure(true, 16);
  clips.ready(true);
  clips.configure(true, 16, true);
  await Promise.resolve();
  assert.equal(clips.ready(true), false);
  clips.configure(true, 16);
  assert.equal(clips.ready(true), true);
  assert.equal(clips.actor(actor, 40), undefined);
  clips.configure(true, 16, true);
  image.onload();
  assert.equal(clips.actor(actor, 40), undefined);
  clips.configure(true, 16);
  assert.ok(clips.actor(actor, 40));
});
