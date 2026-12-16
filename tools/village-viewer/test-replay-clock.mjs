import assert from "node:assert/strict";
import test from "node:test";
import { beamKey, firstOrderChange, replayPlayback, sampledTimeline } from "./web/replay-playback.js";
import { gifEncoder } from "./web/studio-export.js";

test("projectiles interpolate native positions and disappear with their sample", () => {
  const shots = [];
  const timeline = sampledTimeline([[0, []], [2, [[5, 6000014, 100, 200]]], [4, [[5, 6000014, 300, 240]]], [6, []]],
    rows => shots.push(rows), { trails: true });
  timeline.draw(2);
  timeline.draw(3);
  timeline.draw(6);
  assert.deepEqual(shots, [[[5, 6000014, 100, 200, 200, 40]], [[5, 6000014, 200, 220, 200, 40]], []]);
});

test("the links from one defense keep separate targets and clear together", () => {
  const beams = [];
  const row = (target, x) => [500000001, target, x, 5000, 2048, 2048, 1000027];
  const timeline = sampledTimeline([[10, [row(3, 1000), row(4, 5000)]], [12, [row(4, 6000), row(3, 2000)]], [14, []]],
    rows => beams.push(rows), { key: beamKey });
  timeline.draw(11);
  timeline.draw(14);
  assert.deepEqual(beams, [[row(3, 1500), row(4, 5500)], []]);
});

test("a spell remains at its observed radius until the engine removes it", () => {
  const observed = [];
  const zone = [507000000, 26000010, 13568, 13568, 2406, 0];
  const applied = [...zone.slice(0, -1), 1];
  const timeline = sampledTimeline([[0, []], [33, [zone]], [103, [applied]], [200, []]],
    rows => observed.push(rows), { interpolate: false });
  timeline.draw(32);
  timeline.draw(50);
  timeline.draw(103);
  timeline.draw(199);
  timeline.draw(200);
  assert.deepEqual(observed, [[zone], [applied], []]);
});

function clock(t) {
  const saved = { performance, setTimeout, clearTimeout };
  let time = 0;
  let index = 0;
  const pending = new Map();
  globalThis.performance = {now: () => time};
  globalThis.setTimeout = (callback, wait) => {
    pending.set(++index, {callback, at: time + wait});
    return index;
  };
  globalThis.clearTimeout = id => pending.delete(id);
  t.after(() => Object.assign(globalThis, saved));
  return {
    get time() { return time; },
    get pending() { return pending.size; },
    to(until) {
      assert.ok(until >= time);
      while (pending.size) {
        const [id, timer] = [...pending].sort((a, b) => a[1].at - b[1].at)[0];
        if (timer.at > until) break;
        pending.delete(id);
        time = timer.at;
        timer.callback();
      }
      time = until;
    },
  };
}

function observe(clock, {frames = [], deployments = [], actorFrames, capture = "timeline", finalTick = 400,
  speed = 1, fps = 30, instant = false} = {}) {
  const draws = [], progress = [], portraits = [], orders = [], finishes = [], actors = [];
  const player = replayPlayback({tickMs: 10, result: {finalTick}, visualization: {capture}, frames, deployments, actorFrames},
    {speed, fps, instant}, {
      draw: (batch, markers) => draws.push({at: clock.time, ticks: batch.map(frame => frame.tick), markers}),
      actors: rows => actors.push({at: clock.time, rows}),
      progress: (elapsed, total) => progress.push({at: clock.time, elapsed, total}),
      order: event => orders.push(event.ordinal),
      portrait: event => { portraits.push(event.ordinal); return String(event.sourceId); },
      finish: () => finishes.push(clock.time),
    });
  return {player, draws, progress, portraits, orders, finishes, actors};
}

test("pause freezes the native tick and resumes at the newly selected rate", t => {
  const timer = clock(t);
  const {player,finishes} = observe(timer);
  player.start();
  timer.to(520);
  player.setPaused(true);
  assert.equal(player.tick,52);
  assert.equal(timer.pending,0);
  timer.to(10000);
  player.update({fps:30,speed:2});
  assert.equal(player.tick,52);
  assert.equal(player.paused,true);
  player.setPaused(false);
  timer.to(11740);
  assert.deepEqual(finishes,[11740]);
});

test("a paused battle can skip straight to the result once", t => {
  const timer = clock(t);
  const {player,finishes} = observe(timer);
  player.start();
  player.setPaused(true);
  timer.to(100);
  player.finish();
  player.setPaused(false);
  timer.to(9000);
  assert.deepEqual(finishes,[100]);
  assert.equal(timer.pending,0);
});

test("comparison finds the earliest changed deployment, even for an extra order", () => {
  const a = {tick:60,kind:"unit",sourceId:1,x:4,y:3};
  const b = {tick:60,kind:"unit",source_id:1,x:4,y:3,ordinal:9};
  assert.equal(firstOrderChange([a],[b]),null);
  assert.equal(firstOrderChange([],[]),null);
  for (const edit of [{x:2},{y:4},{source_id:2},{kind:"hero"},{tick:59},{count:2}]) {
    const changed = {...b,...edit};
    assert.deepEqual(firstOrderChange([a,a],[b,changed]),{index:1,side:1,order:changed});
  }
  assert.deepEqual(firstOrderChange([a],[{...b,tick:73}]),{index:0,side:0,order:a});
  assert.deepEqual(firstOrderChange([a],[]),{index:0,side:0,order:a});
  assert.deepEqual(firstOrderChange([],[b]),{index:0,side:1,order:b});
});

test("studio renders both tracks at the requested tick without starting a second clock", t => {
  const time = clock(t);
  const frames = [0,5,12,16,24].map(tick => ({tick}));
  const a = observe(time, {frames, finalTick:24});
  const b = observe(time, {frames:frames.slice(0,3), finalTick:12, speed:8});
  for (const tick of [0,6,6,12,24]) {
    a.player.drawAt(tick);
    b.player.drawAt(Math.min(tick,12));
  }
  assert.deepEqual(a.draws.map(d => d.ticks), [[0],[5],[12],[16,24]]);
  assert.deepEqual(b.draws.map(d => d.ticks), [[0],[5],[12]]);
  assert.deepEqual([...a.finishes,...b.finishes,...a.progress,...b.progress], []);
  assert.equal(time.pending,0);
});

test("studio GIF preserves static pauses and updates only the changed area", async () => {
  const encoder = gifEncoder(3,2);
  const pixels = new Uint8ClampedArray(24);
  encoder.add(pixels,10);
  encoder.add(pixels,20);
  pixels.set([255,255,255,255],20);
  encoder.add(pixels,30);
  const gif = Buffer.from(await encoder.finish().arrayBuffer());
  assert.equal(gif.subarray(0,6).toString(),"GIF89a");
  assert.equal(gif.at(-1),0x3b);
  let pos = gif.indexOf(Buffer.from([33,249,4,5]),781);
  for (const frame of [[10,0,0,3,2],[20,0,0,1,1],[30,2,1,1,1]]) {
    assert.deepEqual([4,9,11,13,15].map(offset=>gif.readUInt16LE(pos+offset)),frame);
    pos += 19;
    while (gif[pos]) pos += gif[pos]+1;
    pos++;
  }
  assert.equal(pos,gif.length-1);
});

test("score-only advances once per 250 ms with no graphics or portrait requests", t => {
  const time = clock(t);
  const replay = observe(time, {speed: 2});
  replay.player.start();
  time.to(2000);
  assert.deepEqual(replay.progress.map(({at}) => at), [0, 250, 500, 750, 1000, 1250, 1500, 1750, 2000]);
  assert.deepEqual(replay.finishes, [2000]);
  assert.deepEqual(replay.draws, []);
  assert.deepEqual(replay.portraits, []);
  assert.equal(time.pending, 0);
});

test("actor motion is interpolated while HP and appearance follow native ticks", t => {
  const time = clock(t);
  const x = (position, hp) => [7, 4000001, position, 0, hp, 8000];
  const replay = observe(time, {fps: 10, finalTick: 70, actorFrames: [
    [0, []], [10, [x(0, 8000)]], [50, [x(400, 6000)]], [70, []],
  ]});
  replay.player.start();
  time.to(700);
  assert.deepEqual(replay.actors, [
    {at: 100, rows: [x(0, 8000)]}, {at: 200, rows: [x(100, 8000)]},
    {at: 300, rows: [x(200, 8000)]}, {at: 400, rows: [x(300, 8000)]},
    {at: 500, rows: [x(400, 6000)]}, {at: 700, rows: []},
  ]);
  assert.deepEqual(replay.draws, []);
  assert.deepEqual(replay.finishes, [700]);
});

test("changing the fractional speed preserves elapsed simulation time", t => {
  const time = clock(t);
  const replay = observe(time, {speed: 2.5, finalTick: 450});
  replay.player.start();
  time.to(500);
  assert.equal(replay.progress.at(-1).elapsed, 1250);
  replay.player.update({speed: 6.5, fps: 12, instant: false});
  time.to(750);
  assert.equal(replay.progress.at(-1).elapsed, 2875);
  time.to(1000);
  assert.deepEqual(replay.finishes, [1000]);
  assert.equal(replay.progress.at(-1).elapsed, 4500);
});

test("low repaint cadence batches observations without changing the engine clock", t => {
  const frames = [1, 3, 8, 11, 15, 20, 25, 30, 35, 40].map(tick => ({tick, health: [[1, 100 - tick, 100]]}));
  const lowClock = clock(t);
  const sample = observe(lowClock, {fps: 10, frames, finalTick: 40});
  sample.player.start();
  lowClock.to(500);
  assert.deepEqual(sample.draws.flatMap(({ticks}) => ticks), frames.map(({tick}) => tick));
  assert.ok(sample.draws.length < frames.length);
  assert.ok(sample.draws.every(({at}, index, draws) => !index || at - draws[index - 1].at >= 100));
  assert.equal(sample.progress.at(-1).elapsed, 400);
});

test("deployment markers expire on the display clock and final-only never requests portraits", t => {
  const time = clock(t);
  const deployments = [{tick: 10, sourceId: 5, x: 1, y: 1, ordinal: 1},
    {tick: 15, sourceId: 6, kind: "hero_ability", ordinal: 2}];
  const running = observe(time, {deployments, speed: 2});
  running.player.start();
  time.to(50);
  assert.deepEqual(running.orders, [1]);
  assert.deepEqual(running.portraits, [1]);
  assert.equal(running.draws.at(-1).markers.length, 1);
  time.to(100);
  assert.deepEqual(running.orders, [1, 2]);
  assert.deepEqual(running.portraits, [1]);
  time.to(700);
  assert.deepEqual(running.draws.at(-1).markers, []);
  assert.equal(running.draws.at(-1).at, 700);
  running.player.stop();
  assert.equal(time.pending, 0);
  const final = observe(time, {capture: "final", frames: [{tick: 400}], deployments});
  final.player.start();
  assert.deepEqual(final.draws.map(({ticks}) => ticks), [[400]]);
  assert.deepEqual(final.portraits, []);
  assert.equal(final.progress.at(-1).elapsed, 4000);
});

test("the final repaint respects the cadence and delivers the last scheduled order", t => {
  const time = clock(t);
  const replay = observe(time, {speed: 100, fps: 5, finalTick: 18000,
    frames: [{tick: 0}, {tick: 17600}, {tick: 18000}], deployments: [{tick: 17900, ordinal: 1}]});
  replay.player.start();
  time.to(1850);
  assert.deepEqual(replay.orders, []);
  assert.deepEqual(replay.finishes, []);
  time.to(2000);
  assert.deepEqual(replay.orders, [1]);
  assert.deepEqual(replay.draws.map(({at}) => at), [0, 1760, 1960]);
  assert.deepEqual(replay.finishes, [1960]);
});
