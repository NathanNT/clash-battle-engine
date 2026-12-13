import assert from "node:assert/strict";
import test from "node:test";
import { activeSpellEffects, spellEffectAt, frozenSprite, groundZones, zoneColor } from "./web/spell-effects.js";
import { actorSize, projectileStyle } from "./web/battle-art.js";

test("a spell only colors sprites while applied and within its reported radius", () => {
  const rage = [507000000, 26000002, 1024, 1024, 512, 0];
  assert.deepEqual(activeSpellEffects([rage]).actors, []);
  rage[5] = 1;
  const { actors, buildings } = activeSpellEffects([rage]);
  assert.equal(spellEffectAt(actors, 1536, 1024).color, "#ed8cf4");
  assert.equal(spellEffectAt(actors, 1537, 1024), undefined);
  assert.deepEqual(buildings, []);
  assert.deepEqual(activeSpellEffects([]).actors, []);
});

test("building effects use footprints, and Jump only colors walls", () => {
  const { actors, buildings } = activeSpellEffects([[507000001, 26000003, 512, 512, 512, 1]]);
  assert.deepEqual(actors, []);
  assert.equal(spellEffectAt(buildings, 1024, 512, 1536, 1024, "wall").color, "#bcf565");
  assert.equal(spellEffectAt(buildings, 1024, 512, 1536, 1024, "building"), undefined);
});

test("Freeze takes priority on actors and uses the native defense flag for buildings", () => {
  const { actors, buildings } = activeSpellEffects([
    [507000002, 26000005, 512, 512, 512, 1],
    [507000003, 26000002, 512, 512, 512, 1],
  ]);
  assert.equal(spellEffectAt(actors, 512, 512), frozenSprite);
  assert.deepEqual(buildings, []);
});

test("the TH17 Warden ring and Root Rider contact areas do not obscure combat", () => {
  const range = [1, 26000054, 15333, 16604, 4608, 1];
  const rage = [2, 26000079, 15333, 16604, 4608, 1];
  const tower = [3, 26000046, 9728, 13312, 2560, 1];
  const splash = [4, 26000099, 16276, 13965, 1280, 1];
  const root = [5, 26000068, 12512, 17986, 384, 1];
  const rows = [range, rage, tower, splash, root];
  const snapshot = structuredClone(rows);
  assert.deepEqual(groundZones(rows).map(zone => [zone.type, zone.kind]),
    [[26000079, "aura"], [26000046, "spell"], [26000099, "impact"]]);
  assert.deepEqual(rows, snapshot);
  assert.equal(groundZones([range, [...rage.slice(0, 5), 0]]).length, 2);
  assert.equal(groundZones([range, [2, 26000079, 15334, 16604, 4608, 1]]).length, 2);
  assert.equal(groundZones([range])[0].type, range[1]);
  assert.equal(zoneColor(tower[1]), "#ec76ff");
  assert.equal(activeSpellEffects(rows).buildings.length, 1);
});

test("healing, ice, arrows, bolts, shells, wind and generic shots stay distinct", () => {
  const ids = [45, 231, 14, 59, 233, 76, 354];
  assert.equal(new Set(ids.map(id => projectileStyle(6000000 + id))).size, ids.length);
  assert.equal(projectileStyle(6000045), projectileStyle(6000214));
  assert.equal(projectileStyle(6000076).wave, true);
  assert.equal(projectileStyle(6000014).shaft, true);
  assert.equal(projectileStyle(6000059).shaft, true);
});

test("summons stay smaller than troops, and zoom preserves readable limits", () => {
  for (const id of [4000096, 4000141, 4000144]) {
    assert.ok(actorSize(id, .4) < actorSize(4000001, .4));
    assert.ok(actorSize(id, .4) < actorSize(id, 1));
  }
  assert.ok(actorSize(28000000, 1) > actorSize(4000001, 1));
  assert.equal(actorSize(4000001, 4), actorSize(4000001, 5));
});
