import assert from "node:assert/strict";
import test from "node:test";
import { isometricOrder, markerColors, markerLabel, paintBase, wallPoses } from "./web/village-depth.js";

test("offline map labels fit the tile and use the same hall color across villages", () => {
  assert.equal(markerLabel("Mortar"), "MOR");
  assert.equal(markerLabel("Tour d’archères"), "TD");
  assert.equal(markerLabel("Multi Archer Tower"), "MAT");
  assert.equal(markerColors.town, markerColors.hall);
  assert.notEqual(markerColors.defense, markerColors.resource);
});

test("the two visible board edges have the same continuous half-tile depth in both views", () => {
  for (const unit of [1, 24]) {
    const faces = [];
    const ctx = {
      save() {}, restore() {}, closePath() {}, fill() {},
      beginPath() { faces.push([]); },
      lineTo(x, y) { faces.at(-1).push([x / unit, y / unit]); },
    };
    const corners = [[0, -6], [8, 0], [0, 6], [-8, 0]].map(([x, y]) => ({ x: x * unit, y: y * unit }));
    paintBase(ctx, corners, unit * 0.75);
    assert.deepEqual(faces.slice(1), [
      [[8, 0], [0, 6], [0, 6.75], [8, 0.75]],
      [[0, 6], [-8, 0], [-8, 0.75], [0, 6.75]],
    ]);
  }
});

const wall = (id, x, y, level = 16) => ({ id, x, y, level, kind: "wall" });
const styles = {
  1: { standard: ["wood", "wood-west", "wood-north", "wood-both"] },
  16: { caps: true, standard: ["post", "west", "north", "both"],
    corner: ["cap", "cap-west", "cap-north", "cap-both"] },
  17: { caps: true, standard: ["post-17", "west-17", "north-17", "both-17"],
    corner: ["cap-17", "cap-west-17", "cap-north-17", "cap-both-17"] },
};

test("the foreground tile owns each connection, including both branches of a bend", () => {
  const walls = [wall(0, 0, 1, 1), wall(1, 1, 0, 1), wall(2, 1, 1, 1), wall(3, 2, 2, 1)];
  assert.deepEqual([...wallPoses(walls, styles, new Set()).values()], ["wood", "wood", "wood-both", "wood"]);
});

test("straight runs keep their original art and choose caps at ends and level changes", () => {
  const walls = [wall(0, 0, 0), wall(1, 1, 0), wall(2, 2, 0), wall(3, 3, 0, 17), wall(4, 3, 1, 17)];
  assert.deepEqual([...wallPoses(walls, styles, new Set()).values()],
    ["cap", "west", "cap-west", "cap-west-17", "cap-north-17"]);
});

test("a destroyed piece opens the path and both adjoining sprites lose their links", () => {
  const walls = [wall(0, 0, 0), wall(1, 1, 0), wall(2, 2, 0)];
  assert.deepEqual([...wallPoses(walls, styles, new Set([1]))], [[0, "post"], [2, "post"]]);
  assert.deepEqual([...wallPoses(walls, styles, new Set()).values()], ["cap", "west", "cap-west"]);
});

test("a large building hides the rear wall and is hidden by the foreground wall", () => {
  const building = { id: 2, x: 10, y: 10, width: 4, height: 4 };
  const foreground = wall(3, 14, 11);
  const rear = wall(1, 9, 12);
  assert.deepEqual(isometricOrder([foreground, building, rear]).map(item => item.id), [1, 2, 3]);
});

test("the alternate axis and ambiguous imported footprints have deterministic ordering", () => {
  const building = { id: 6, x: 10, y: 10, width: 4, height: 4 };
  const overlapping = { ...building, id: 7 };
  const foreground = wall(8, 11, 14);
  const rear = wall(5, 12, 9);
  assert.deepEqual(isometricOrder([foreground, overlapping, rear, building]).map(item => item.id), [5, 6, 7, 8]);
});
