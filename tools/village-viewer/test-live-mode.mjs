import assert from "node:assert/strict";
import test from "node:test";

globalThis.document = {
  documentElement: { lang: "en" },
  getElementById: () => ({ textContent: '{"engine_no_reply":"No reply"}' }),
};
const { liveActorMotion, liveBattle, liveProjectileMotion } = await import("./web/live-mode.js");
delete globalThis.document;

function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}

function installTimers(t) {
  const original = { fetch, setTimeout, clearTimeout };
  const timers = new Map();
  let id = 0;
  globalThis.setTimeout = callback => {
    timers.set(++id, callback);
    return id;
  };
  globalThis.clearTimeout = number => timers.delete(number);
  t.after(() => Object.assign(globalThis, original));
  return timers;
}

test("the first live click is serialized after an in-flight scouting observation", async t => {
  const timers = installTimers(t);
  const report = [];
  const requests = [];
  const pendingPoll = deferred();
  const startedPoll = deferred();
  globalThis.fetch = async (path, options) => {
    const body = JSON.parse(options.body);
    requests.push(body);
    if (path === "/api/live") {
      return Response.json({ id: "one", tick: 0, status: "preparing", preparationRemainingMs: 30000 });
    }
    if (body.control === "close") return Response.json({ status: "closed" });
    if (body.action) return Response.json({ id: "one", tick: 1, status: "running" });
    startedPoll.resolve();
    return pendingPoll.promise;
  };
  const battle = liveBattle(state => report.push([state.status, state.tick]), assert.fail);
  await battle.start({ composition: "fixture" });
  const observe = [...timers.values()][0]();
  await startedPoll.promise;
  const deploy = battle.send({ action: { kind: "troop", source_id: 1, x: 0, y: 1 } });
  assert.equal(requests.length, 2);
  pendingPoll.resolve(Response.json({ id: "one", tick: 0, status: "preparing", preparationRemainingMs: 29850 }));
  await Promise.all([observe, deploy]);
  assert.deepEqual(report, [["preparing", 0], ["preparing", 0], ["running", 1]]);
  assert.ok(requests.at(-1).action);
  await battle.close();
  assert.deepEqual(requests.at(-1), { control: "close" });
  assert.equal(timers.size, 0);
});

test("leaving the page releases a battle that finishes opening late", async t => {
  const timers = installTimers(t);
  const opening = deferred();
  const requests = [];
  globalThis.fetch = async (path, options) => {
    requests.push({ path, keepalive: options.keepalive });
    if (path === "/api/live") return opening.promise;
    return Response.json({ status: "closed" });
  };
  const battle = liveBattle(assert.fail, assert.fail);
  const start = battle.start({});
  battle.close();
  opening.resolve(Response.json({ id: "late", tick: 0, status: "running" }));
  await start;
  assert.deepEqual(requests.at(-1), { path: "/api/live/late/step", keepalive: true });
  assert.equal(timers.size, 0);
});

test("live motion blends positions and snaps to native state on pause", t => {
  const original = { performance, requestAnimationFrame: globalThis.requestAnimationFrame,
    cancelAnimationFrame: globalThis.cancelAnimationFrame };
  t.after(() => Object.assign(globalThis, original));
  let frame;
  globalThis.performance = { now: () => 0 };
  globalThis.requestAnimationFrame = callback => { frame = callback; return 1; };
  globalThis.cancelAnimationFrame = () => { frame = undefined; };
  let shown;
  const actors = liveActorMotion(rows => { shown = rows; });
  actors.draw([[1, 2, 0, 0, 90, 100]], 0, 16, true);
  actors.draw([[1, 2, 1, 1, 80, 100]], 10, 16, true);
  frame(80);
  assert.deepEqual(shown, [[1, 2, .5, .5, 80, 100]]);
  actors.draw([[1, 2, 1, 1, 80, 100]], 10, 16, false);
  assert.deepEqual(shown, [[1, 2, 1, 1, 80, 100]]);
  assert.equal(frame, undefined);
});

test("live projectile motion shows a flight that ended between two polls", t => {
  const original = { performance, requestAnimationFrame: globalThis.requestAnimationFrame,
    cancelAnimationFrame: globalThis.cancelAnimationFrame };
  t.after(() => Object.assign(globalThis, original));
  let frame;
  globalThis.performance = { now: () => 0 };
  globalThis.requestAnimationFrame = callback => { frame = callback; return 1; };
  globalThis.cancelAnimationFrame = () => { frame = undefined; };
  const samples = [];
  const shots = liveProjectileMotion(rows => samples.push(rows));
  shots.draw([[8, []], [10, [[5, 6000014, 0, 0]]], [12, [[5, 6000014, 128, 0]]], [14, []]], 20, 16, true);
  frame(32);
  assert.deepEqual(samples.at(-1), [[5, 6000014, 64, 0, 128, 0]]);
  frame(96);
  assert.deepEqual(samples.at(-1), []);
});
