import test from "node:test";
import assert from "node:assert/strict";
import {sceneFor, frameTransform} from "./web/landscapes.js";

test("Auto follows the village and the selected Builder Base stage", () => {
  assert.equal(sceneFor("auto", "home", 0), "home");
  assert.equal(sceneFor("auto", "builder", 0), "builder");
  assert.equal(sceneFor("auto", "builder", 1), "cave");
  assert.equal(sceneFor("auto", "capital", 7), "capital");
  for (const setting of ["home", "builder", "cave", "capital", "war", "plain"]) {
    assert.equal(sceneFor(setting, "builder", 1), setting);
    assert.equal(sceneFor(setting, "capital", 4), setting);
  }
});

test("landscape tracks the board center, projection and zoom", () => {
  assert.equal(frameTransform(512, 384, 512), "translate(0px, 0px) scale(1)");
  assert.equal(frameTransform(330, 240, 256), "translate(74px, 48px) scale(0.5)");
  assert.equal(frameTransform(-10, 22, 1024), "translate(-1034px, -746px) scale(2)");
});
