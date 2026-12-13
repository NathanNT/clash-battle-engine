import assert from "node:assert/strict";
import test from "node:test";
import { battleEffects } from "./web/battle-fx.js";

const placements = new Map([
  [10, { kind: "building", x: 7, y: 1, width: 3, height: 3 }],
  [11, { kind: "wall", x: 4, y: 5 }],
  [12, { kind: "trap", x: 5, y: 8 }],
]);
const project = (x, y) => ({ x: (x - y) * 24, y: (x + y) * 18 });

// Capture the actual Canvas commands including paint values, without relying
// on platform-specific rasterization or a running animation loop.
function paint(fx, tick, options = {}) {
  const log = [];
  let depth = 0;
  const ctx = new Proxy({}, {
    get: (_, name) => (...args) => {
      if (name === "save") depth++;
      if (name === "restore") assert.ok(--depth >= 0);
      assert.ok(args.every(Number.isFinite), name);
      log.push([name, ...args]);
    },
    set: (_, name, value) => {
      if (name.endsWith("Style")) assert.match(value, /^#[\da-f]{6}([\da-f]{2})?$/i);
      log.push([name, value]);
      return true;
    },
  });
  fx.draw(ctx, tick, { project, plan: false, scale: .5, ...options });
  assert.equal(depth, 0);
  return log;
}

test("actor damage follows absolute simulation time, independent of repaints and pause", () => {
  const fx = battleEffects();
  const row = hp => [1, 4000001, 8192, 1024, hp, 1000];
  fx.observe(20, { actors: [row(1000)] });
  assert.equal(fx.active(20), false);
  fx.observe(30, { actors: [row(550)] });
  assert.equal(fx.active(30), true);
  const anchor = (id, x, y, type) => {
    assert.deepEqual([id, type, x, y], row(550).slice(0, 4));
    return { x: 72, y: -84 };
  };
  const drawAt = tick => paint(fx, tick, { actorAnchor: anchor });
  const paused = drawAt(34);
  assert.deepEqual(paused.find(([op]) => op === "translate"), ["translate", 72, -84]);
  fx.observe(34, { actors: [row(550)] });
  assert.deepEqual(drawAt(34), paused);
  assert.notDeepEqual(drawAt(35), paused);
  assert.equal(fx.active(42), false);
  fx.observe(50, { actors: [row(650)] });
  assert.ok(paint(fx, 50).some(([op, color]) => op === "strokeStyle" && color === "#bcffbf"));
  fx.clearActors();
  assert.equal(fx.active(50), false);
});

test("no fabricated injury for disappearing actors, missing HP, changed maximums or type reuse", () => {
  const fx = battleEffects();
  const cases = [
    [[1, 4000001, 300, 1000, 1000, 1000]],
    [], // e.g. Recall
    [[1, 4000001, 300, 1000, 450, 1000]],
    [[1, 4000001, 300, 1000, 700, 2000]],
    [[1, 4000001, 300, 1000]],
    [[1, 4000001, 300, 1000, 600, 2000]],
    [[1, 4000001, 300, 1000, -1, -1]],
    [[1, 4000001, 300, 1000, 500, 2000]],
    [[1, 4000002, 300, 1000, 400, 2000]],
  ];
  for (const [tick, actors] of cases.entries()) {
    fx.observe(tick, { actors });
    assert.equal(fx.active(tick), false);
  }
});

test("a collapse takes precedence over damage, repeated live destruction rows do not restart it", () => {
  const fx = battleEffects();
  const intact = { tick: 0, health: [[10, 100, 100]] };
  const gone = { tick: 25, health: [[10, 0, 100]], destroyed: [[10, true]] };
  fx.observe(30, { placements, frames: [intact, gone] });
  const drawn = paint(fx, 30);
  assert.equal(drawn.filter(([name]) => name === "translate").length, 1);
  assert.ok(drawn.some(([name]) => name === "fillRect"));
  assert.ok(!paint(fx, 30, { plan: true }).some(([name]) => name === "fillRect"));
  fx.observe(50, { placements, frames: [{ ...gone, tick: 50 }] });
  assert.equal(fx.active(64), true);
  assert.equal(fx.active(65), false);
  fx.reset();
  fx.observe(200, { placements, frames: [intact, gone] });
  assert.equal(fx.active(200), false);
  fx.observe(240, { placements, frames: [{ tick: 240, destroyed: [[11, true]] }] });
  assert.equal(fx.active(240), true);
  assert.equal(fx.active(265), false);
});

test("building flashes require comparable HP and respect the original observation time", () => {
  const fx = battleEffects();
  const frame = (tick, hp, max = 100) => ({ tick, health: [[10, hp, max]] });
  fx.observe(20, { placements, frames: [frame(0, 100), frame(10, -1), frame(15, 70), frame(20, 90, 200)] });
  assert.equal(fx.active(20), false);
  fx.observe(38, { placements, frames: [frame(30, 65, 200)] });
  assert.deepEqual(paint(fx, 38).find(([name]) => name === "translate"), ["translate", 144, 171]);
  assert.deepEqual(paint(fx, 38, { plan: true }).find(([name]) => name === "translate"), ["translate", 144, 198]);
  assert.equal(fx.active(42), false);
  fx.observe(62, { placements, frames: [frame(60, 67, 200)] });
  assert.ok(paint(fx, 62).some(([name, value]) => name === "strokeStyle" && value === "#bcffbf"));
  fx.observe(85, { placements, frames: [frame(85, 67, 200)] });
  assert.equal(fx.active(85), false);
});

test("initial spent traps remain quiet and later transitions are unique", () => {
  const fx = battleEffects();
  const spent = new Set([12]);
  fx.observe(10, { placements, spent });
  assert.equal(fx.active(10), false);
  fx.reset();
  fx.observe(0, { placements, spent: new Set() });
  fx.observe(10, { placements, spent });
  assert.equal(fx.active(10), true);
  fx.observe(22, { placements, spent });
  assert.equal(fx.active(30), false);
  fx.clearTraps();
  fx.observe(31, { placements, spent });
  assert.equal(fx.active(31), false);
});

test("multi-target beams retain both anchors, projected styles are finite, and disabling FX keeps flights", () => {
  const fx = battleEffects();
  const families = ["heal", "frost", "bolt", "arrow", "cannon", "mortar", "missile", "wind", "magic", "fire", "unknown"];
  const beams = [[501, 1, 2000, 1024, 1024, 1024, 1000027], [501, 2, 2048, 1024, 1024, 1024, 1000027],
    [502, 1, 2000, 1024, 512, 512, 1000019]];
  const projectiles = families.map((_, id) => [id, 6000500 + id, 1000, 3000, 35, -20]);
  const options = { beams, projectiles, beamAnchor: ([source, target]) =>
    ({ source: { x: source, y: 80 }, target: { x: target, y: 5 } }),
    projectileInfo: type => ({ family: families[type - 6000500], ballistic: true }),
  };
  const original = structuredClone([beams, projectiles]);
  const shots = paint(fx, 7, options);
  assert.deepEqual(shots, paint(fx, 7, options));
  assert.notDeepEqual(shots, paint(fx, 13, options));
  assert.ok(shots.some(([op, x, y]) => op === "lineTo" && x === 1 && y === 5));
  assert.ok(shots.some(([op, x, y]) => op === "lineTo" && x === 2 && y === 5));
  assert.deepEqual([beams, projectiles], original);
  fx.observe(7, { placements, frames: [{ tick: 7, destroyed: [[10, true]] }] });
  assert.deepEqual(paint(fx, 7, { ...options, effects: false }), shots);
  assert.notDeepEqual(paint(fx, 7, options), shots);
  fx.reset();
  paint(fx, 8, { projectiles: [[40, 6000045, 1024, 800], [41, 6000076, 1024, 800]] });
  assert.equal(fx.active(9), false);
});

test("area effects remain bounded and reset clears all transients", () => {
  const fx = battleEffects();
  const units = hp => Array.from({ length: 4000 }, (_, i) => [i + 1, 4000000, i, 128, hp, 200]);
  fx.observe(1, { actors: units(200) });
  fx.observe(2, { actors: units(100) });
  const count = paint(fx, 2).filter(([op]) => op === "translate").length;
  assert.ok(count > 0 && count <= 56);
  fx.reset();
  assert.equal(fx.active(2), false);
  assert.equal(paint(fx, 2).filter(([op]) => op === "translate").length, 0);
});
