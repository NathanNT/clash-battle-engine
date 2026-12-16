import {drawAim,installDisplayMenu,nearestTile} from "./battle-ui.js";
import { api, locale, t } from "./i18n.js";
import {label as buildingLabel} from "./village-labels.js";
import {handleDrawerKey, setupVillagePicker} from "./mode-nav.js";
import {message} from "./preparation.js";
import {groundStyle, positionLandscape} from "./landscapes.js";
import {setupLibrary, setupCatalogue, showSource, layoutStats, orderedHomePlans} from "./village-library.js";
import { FORMAT as EDITOR_FORMAT, projectFromScene, readProject, TRANSFER, SAVE_PREFIX, saveProject, exportProject } from "./village-model.js";
import { defenseOrigin, defenseValue, inspectDefense, setDefenseScene } from "./defense-profile.js";
import { placementBounds, isometricOrder, wallPoses, paintBase, makeLawnGrain, makeLawnTiles, markerColors, markerLabel } from "./village-depth.js";
import { actorLayer, actorMotion } from "./battle-actors.js";
import { battleClips, buildingClipKey } from "./battle-clips.js";
import { battleEffects, shotArcs, muzzle, spellParticles } from "./battle-fx.js";
import { activeSpellEffects, frozenSprite, groundZones, spellEffectAt, zoneColor } from "./spell-effects.js";

const byId = id => document.getElementById(id);
const canvas = byId("board");
const screenContext = canvas.getContext("2d");
const canvasFont = getComputedStyle(canvas).fontFamily;
const worldCanvas = document.createElement("canvas");
const worldContext = worldCanvas.getContext("2d");
let terrain;
let ctx = screenContext;
const viewport = byId("viewport");
const mapToolbar = viewport.querySelector(".map-toolbar");
const footer = viewport.querySelector(".viewport-footer");
export const compactPanels = matchMedia("(max-width: 900px)");
const halfTile = { x: 24, y: 18 };
const planTile = 48;
const planLabels = { town:"town_hall", defense:"defenses", resource:"resources", wall:"walls", trap:"traps", other:"other" };

function markerTitle(item) {
  return planCategory(item) === "town" ? t("town_hall_abbreviation") : markerLabel(buildingLabel(item.name, pageLanguage));
}
// Visible width as a fraction of the footprint diamond and vertical offset
// in half-tiles. Measured from the TH18 #59 reference and the archive sprites.
const camera = { x: 0, y: 0, scale: 1, fit: 1, centerY: 0 };
const pointers = new Map();
const dragThreshold = 5;
const images = new Map();
const groundPatterns = new Map();
const legacyProgress = { max: 100, supercharge: 100, minimum: 0, low: 0, "in-between": 50 };
const progressSliders = [byId("progress"), byId("wall-progress")];
const progressionFrom = byId("progression-from");
const progressionTo = byId("progression-to");
const chargeButtons = byId("supercharge-field").querySelectorAll("[data-charge]");
const layoutSort = byId("layout-sort");
let chargeLevel = 0;
let preferredProgressionRange = {};
let catalogue = [];
let levelPlans = [];
let planIndex = -1;
let uploaded = null;
let lastCataloguePlan = null;
let scene = null;
let villageBeforeRecording = null;
let placements = new Map();
let replayInput = null;
let configurablePlacements = [];
const replayHealth = new Map();
const damagedPlacements = new Set();
let showBuildingHealth = true, showDestroyed = true;
export function setBuildingVisibility(health, destruction) {
  if (showDestroyed !== destruction) invalidateWorld();
  else if (showBuildingHealth !== health) renderSoon();
  showBuildingHealth = health;
  showDestroyed = destruction;
}
const replayDestroyed = new Set();
let replaySpent = new Set();
let replayDefenseSprites = new Map();
let replayDeployments = [];
let plannedDeployments = [];
let deployment = null;
let deploymentMode = null;
let keyTarget, refused, refusalTimer, zoneDismissed = false;
function showZone() {
  return byId("show-deployment").checked || (deploymentMode === "unit" && !zoneDismissed);
}
function refreshZone() {
  byId("deployment-legend").hidden = !showZone();
  byId("show-deployment").indeterminate = showZone() && !byId("show-deployment").checked;
  invalidateWorld();
}
let hoveredPointer = null;
let hoveredPlacement = null;
let hoveredTile = null;
let sceneRequest = null;
let viewMode = "iso";
let ordered = [];
let activeWallSprites = new Map();
let hitBoxes = new Map();
let selected = null;
let ticket = 0;
let timer;
let pendingFrame = false;
let screen = { width: 0, height: 0, ratio: 1 };
let world = null;
let grassGrain = null;

function iso(x, y) {
  return { x: (x - y) * halfTile.x, y: (x + y) * halfTile.y };
}

function project(x, y) {
  return viewMode === "plan" ? { x: x * planTile, y: y * planTile } : iso(x, y);
}

function quad(x, y, w, h) {
  return [project(x, y), project(x + w, y), project(x + w, y + h), project(x, y + h)];
}

function polygon(points) {
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (const point of points.slice(1)) ctx.lineTo(point.x, point.y);
  ctx.closePath();
}

function fit(anchor = null) {
  if (!scene || !screen.width || !screen.height) return;
  const { left, top, right, bottom } = scene.board;
  const corners = quad(left, top, right - left, bottom - top);
  const minX = Math.min(...corners.map(p => p.x));
  const maxX = Math.max(...corners.map(p => p.x));
  const minY = Math.min(...corners.map(p => p.y)) - (viewMode === "iso" ? 58 : 0);
  const maxY = Math.max(...corners.map(p => p.y)) + (viewMode === "iso" ? 23 : 0);
  const stage = document.documentElement.hasAttribute("data-replay-stage");
  const padding = stage ? 20 : Math.min(124, Math.max(102, screen.width * .15));
  const visibleTop = stage ? 10 : mapToolbar.offsetTop + mapToolbar.offsetHeight + 4;
  // Reserve the order strip before the first placement to keep the target still.
  const room = document.body.dataset.phase === "prepare" && byId("plan-strip").hidden ? 52 : 0;
  const visibleBottom = stage ? screen.height - 10 :
    getComputedStyle(footer).getPropertyValue("--side-tools") ? screen.height - 5 : footer.offsetTop - room - 8;
  const visibleHeight = Math.max(screen.height / 3, visibleBottom - visibleTop);
  camera.fit = Math.min((screen.width - padding) / (maxX - minX), visibleHeight / (maxY - minY));
  camera.scale = camera.fit * (anchor?.zoom ?? 1);
  camera.x = screen.width / 2 - (anchor?.x ?? (maxX + minX) / 2) * camera.scale;
  // Keep the same world point between the toolbars when they wrap or move.
  camera.centerY = (visibleTop + visibleBottom) / 2;
  camera.y = camera.centerY - (anchor?.y ?? (maxY + minY) / 2) * camera.scale;
  updateBoardHover();
  renderSoon();
}

function resize() {
  const controls = [mapToolbar.offsetHeight,footer.offsetHeight,document.body.dataset.phase].join('/');
  const { width, height } = canvas.getBoundingClientRect();
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  const resized = width !== screen.width || height !== screen.height || ratio !== screen.ratio;
  if (!resized && controls === screen.controls) return;
  const anchor = screen.width && screen.height ? {
    x: (screen.width / 2 - camera.x) / camera.scale,
    y: (camera.centerY - camera.y) / camera.scale,
    zoom: camera.scale / camera.fit,
  } : null;
  screen = { width, height, ratio, controls };
  if (resized) {
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
  }
  fit(anchor);
  invalidateWorld();
}

function renderSoon() {
  if (pendingFrame) return;
  pendingFrame = true;
  requestAnimationFrame(() => { pendingFrame = false; draw(); });
}

function invalidateWorld() {
  world = null;
  renderSoon();
}

function lawnTiles(rim, surface) {
  const colors = rim ? surface?.rim : surface?.tiles;
  const key = `${viewMode}:${rim}:${colors}`;
  if (!groundPatterns.has(key)) {
    groundPatterns.set(key, makeLawnTiles(worldContext, rim, planTile, viewMode === "iso" ? halfTile : null, colors));
  }
  return groundPatterns.get(key);
}

function blockedTiles() {
  const { left, top, right, bottom } = scene.board;
  const columns = right - left;
  const cells = new Uint8Array(columns * (bottom - top));
  for (const item of scene.objects) {
    if (!item.blocksDeployment) continue;
    const x0 = Math.max(left, item.x - 1);
    const x1 = Math.min(right, item.x + (item.width || 1) + 1);
    const y0 = Math.max(top, item.y - 1);
    const y1 = Math.min(bottom, item.y + (item.height || 1) + 1);
    for (let y = y0; y < y1; y += 1) {
      const row = (y - top) * columns - left;
      cells.fill(1, row + x0, row + x1);
    }
  }
  return (x, y) => x >= left && x < right && y >= top && y < bottom &&
    cells[(y - top) * columns + x - left] === 1;
}

function drawDeployment(corners) {
  const { left, top, right, bottom } = scene.board;
  deployment ??= blockedTiles();
  polygon(corners);
  ctx.fillStyle = "#b5ed7538";
  ctx.fill();

  // Fill each run in a single path so touching tiles do not leave seams.
  ctx.beginPath();
  for (let y = top; y < bottom; y += 1) {
    let start = null;
    for (let x = left; x <= right; x += 1) {
      if (deployment(x, y)) {
        start ??= x;
      } else if (start !== null) {
        const [a, b, c, d] = quad(start, y, x - start, 1);
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.lineTo(c.x, c.y);
        ctx.lineTo(d.x, d.y);
        ctx.closePath();
        start = null;
      }
    }
  }
  ctx.fillStyle = "#44332165";
  ctx.fill();

  ctx.beginPath();
  function edge(x, y, toX, toY) {
    const start = project(x, y);
    const end = project(toX, toY);
    ctx.moveTo(start.x, start.y);
    ctx.lineTo(end.x, end.y);
  }
  for (let y = top; y < bottom; y += 1) {
    for (let x = left; x < right; x += 1) {
      if (!deployment(x, y)) continue;
      if (!deployment(x - 1, y)) edge(x, y, x, y + 1);
      if (!deployment(x + 1, y)) edge(x + 1, y, x + 1, y + 1);
      if (!deployment(x, y - 1)) edge(x, y, x + 1, y);
      if (!deployment(x, y + 1)) edge(x, y + 1, x + 1, y + 1);
    }
  }
  ctx.lineWidth = 3 / camera.fit;
  ctx.strokeStyle = "#532722b0";
  ctx.stroke();
  ctx.lineWidth = 1.4 / camera.fit;
  ctx.strokeStyle = "#f2836a";
  ctx.setLineDash([6 / camera.fit, 3 / camera.fit]);
  ctx.stroke();
  ctx.setLineDash([]);
}

function drawGround() {
  const { left, top, right, bottom } = scene.board;
  const corners = quad(left, top, right - left, bottom - top);
  const surface = groundStyle("home", 0);
  if (viewMode === "iso") paintBase(ctx, corners, halfTile.y, surface?.stone);
  const play = scene.playArea;
  const grid = byId("show-grid").checked;
  polygon(corners);
  ctx.fillStyle = lawnTiles(Boolean(play), surface);
  ctx.fill();
  if (play) {
    polygon(quad(play.left, play.top, play.right - play.left, play.bottom - play.top));
    ctx.fillStyle = lawnTiles(false, surface);
    ctx.fill();
  }
  polygon(corners);
  grassGrain ??= makeLawnGrain(worldContext);
  ctx.fillStyle = grassGrain;
  ctx.fill();
  ctx.lineWidth = 1 / camera.fit;
  ctx.strokeStyle = surface?.edge ?? "#d9e78f";
  ctx.stroke();
  if (showZone()) drawDeployment(corners);
  if (grid) {
    ctx.beginPath();
    for (let x = left + 1; x < right; x += 1) {
      const a = project(x, top);
      const b = project(x, bottom);
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
    }
    for (let y = top + 1; y < bottom; y += 1) {
      const a = project(left, y);
      const b = project(right, y);
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
    }
    ctx.lineWidth = .65 / camera.fit;
    ctx.strokeStyle = surface?.grid ?? "#40551c55";
    ctx.stroke();
  }
}

function readSprite(image, fixedCrop) {
  const texture = document.createElement("canvas");
  texture.width = image.naturalWidth;
  texture.height = image.naturalHeight;
  const pixels = texture.getContext("2d", { willReadFrequently: true });
  pixels.drawImage(image, 0, 0);
  const data = pixels.getImageData(0, 0, texture.width, texture.height).data;
  const alpha = new Uint8Array(texture.width * texture.height);
  let left = texture.width, top = texture.height, right = 0, bottom = 0;
  for (let y = 0; y < texture.height; y += 1) {
    for (let x = 0; x < texture.width; x += 1) {
      const index = y * texture.width + x;
      alpha[index] = data[index * 4 + 3];
      if (alpha[index] < 35) continue;
      left = Math.min(left, x); top = Math.min(top, y);
      right = Math.max(right, x + 1); bottom = Math.max(bottom, y + 1);
    }
  }
  if (left >= right || top >= bottom) return null;
  if (fixedCrop) return { image, left: 0, top: 0, width: texture.width, height: texture.height, alpha };
  return { image, left, top, width: right - left, height: bottom - top, alpha };
}

export function loadSpriteImage(image, url, failed) {
  // Retry a transient connection/decode error once with a fresh request.
  image.onerror = () => {
    image.onerror = failed;
    image.src = url + (url.includes("?") ? "&" : "?") + "retry=1";
  };
  image.src = url;
}

function preloadSprites(objects) {
  const sprites = new Map(objects.flatMap(item => item.sprite ? [[item.sprite.url, item.sprite]] : []));
  const pending = [];
  for (const [url, sprite] of sprites) {
    let record = images.get(url);
    if (!record) {
      record = { state: "loading", sprite: null };
      images.set(url, record);
      const image = new Image();
      image.decoding = "async";
      record.ready = new Promise(resolve => {
        image.onload = () => {
          try {
            record.sprite = readSprite(image, sprite.fixedCrop);
          } catch {
            record.sprite = null;
          }
          if (!record.sprite) return image.onerror();
          record.state = "ready";
          resolve();
        };
        loadSpriteImage(image, url, () => { record.state = "missing"; resolve(); });
      });
    }
    if (record.state === "loading") pending.push(record.ready);
  }
  return pending.length ? Promise.all(pending) : null;
}

function spriteImage(url) {
  const record = images.get(url);
  return record?.sprite ?? null;
}

function placementImage(item) {
  const active = replayDefenseSprites.get(item.id);
  return spriteImage(active?.url) ?? spriteImage(item.sprite?.url) ?? spriteImage(item.baseSprite?.url);
}

function drawMarker(item, corners, center) {
  if (item.kind === "trap" || item.kind === "village_object") {
    const banner = item.kind === "village_object";
    ctx.beginPath();
    ctx.ellipse(center.x, center.y, 8, 5, 0, 0, Math.PI * 2);
    ctx.fillStyle = banner ? "#425a2e" : "#283326";
    ctx.fill();
    ctx.strokeStyle = banner ? "#cbb77b" : "#e4b46a";
    ctx.lineWidth = 2;
    ctx.stroke();
    if (banner) {
      ctx.fillStyle = "#ddcf9f";
      ctx.fillRect(center.x - 1, center.y - 20, 2, 20);
      ctx.fillStyle = "#ae7450";
      ctx.fillRect(center.x + 1, center.y - 20, 9, 6);
      hitBoxes.set(item.id, { x: center.x - 1, y: center.y - 20, width: 11, height: 6 });
    }
    return;
  }
  const raised = corners.map(p => ({ x: p.x, y: p.y - (item.kind === "wall" ? 16 : 27) }));
  polygon([raised[1], raised[2], corners[2], corners[1]]);
  ctx.fillStyle = "#435850";
  ctx.fill();
  polygon([raised[2], raised[3], corners[3], corners[2]]);
  ctx.fillStyle = "#34463e";
  ctx.fill();
  polygon(raised);
  ctx.fillStyle = markerColors[planCategory(item)];
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = "#c4ccae";
  ctx.stroke();
  const width = Math.abs(corners[1].x - corners[3].x);
  if (item.kind !== "wall" && width * camera.fit >= 40) {
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#203032";
    ctx.font = "600 " + Math.min(14 / camera.fit, width * .22) + "px " + canvasFont;
    ctx.fillText(markerTitle(item), center.x, center.y - 27, width * .65);
    ctx.restore();
  }
  hitBoxes.set(item.id, { points: [raised[0], raised[1], corners[1], corners[2], corners[3], raised[3]] });
}

const aimAngles = { east: 0, southeast: 45, south: 90, southwest: 135, west: 180, northwest: 225, north: 270, northeast: 315 };
const aimDirections = new Map(Object.entries(aimAngles).map(([direction, angle]) => [angle, direction]));

function firingDirection(item) {
  return ["air_sweeper", "firespitter"].includes(item.defense?.role) ? defenseValue(item) : undefined;
}

function drawOrientation(item, center, degrees) {
  const direction = firingDirection(item) ?? ["north", "east", "south", "west"][item.orientation];
  const angle = degrees ?? aimAngles[direction];
  if (angle === undefined) return;
  const r = angle * Math.PI / 180;
  const width = item.width ?? 1;
  const height = item.height ?? 1;
  const middle = project(item.x + width / 2 + Math.cos(r) * width / 2,
    item.y + height / 2 + Math.sin(r) * height / 2);
  const dx = middle.x - center.x;
  const dy = middle.y - center.y;
  const length = Math.hypot(dx, dy);
  const x = dx / length * 10 / camera.scale;
  const y = dy / length * 10 / camera.scale;
  polygon([{ x: middle.x + x, y: middle.y + y },
    { x: middle.x - y * .6, y: middle.y + x * .6 },
    { x: middle.x + y * .6, y: middle.y - x * .6 }]);
  ctx.fillStyle = "#fff0bd";
  ctx.fill();
}

function prepareWalls() {
  activeWallSprites = wallPoses(ordered, scene?.wallStyles, replayDestroyed);
}

// Draw debris once into the cached village. Tile coordinates keep its appearance
// stable across zoom, wall changes, live play and imported recordings.
const rubble = [
  ["#513e2e88", "M-45 2L-32-11 -7-14 3-20 27-12 44 2 32 10 16 11 5 17 -16 13 -25 15Z"],
  ["#674835", "M-29-4L-15-11 0-7 11-13 30-7 33 4 14 9 2 13 -14 10 -29 5Z"],
  ["#433932", "M-27 4L-26-5 -14-12 -4-8 -3 2 -16 9ZM1 5L4-12 12-17 24-10 23 0 12 8ZM-12 11L-11 4 -2-2 10 3 10 10 1 15Z"],
  ["#96836b", "M-26-5L-14 1 -16 7 -26 3ZM4-12L15-6 13 6 2 2ZM-11 4L1 9 1 13 -11 10Z"],
  ["#d0b592", "M-26-5L-14-12 -4-8 -14 1ZM4-12L12-17 24-10 15-6ZM-11 4L-2-2 10 3 1 9Z"],
  ["#665547", "M-40 7L-34 4 -29 6 -29 10 -35 11ZM27 4L33 0 40 4 38 8 30 9ZM14 13L20 9 25 12 21 16Z"],
  ["#c2af8e", "M-40 7L-34 4 -29 6 -34 9ZM27 4L33 0 40 4 34 6ZM14 13L20 9 25 12 19 14Z"],
].map(([color, path]) => [color, new Path2D(path)]);
const brokenTimber = new Path2D("M-31-13L-29-17 20 9 17 10 17 14ZM-23 13L-26 8 6-10 4-6 8-5Z");

function drawFootprint(item, destroyed) {
  if (destroyed && !showDestroyed) return;
  const width = item.width ?? 1, height = item.height ?? 1;
  if (!destroyed || viewMode === "plan") {
    polygon(quad(item.x, item.y, width, height));
    ctx.fillStyle = destroyed ? "#352c2544" : item.kind === "trap" ? "#b768211a" : "#35481a21";
    ctx.fill();
    if (!destroyed) return;
  }
  const center = project(item.x + width / 2, item.y + height / 2);
  const wall = item.kind === "wall";
  const debris = destroyed && viewMode === "iso" && clips.ready(true) && clips.rubble(item);
  if (debris) {
    const w = (width + height) * halfTile.x * (wall ? .77 : .89);
    const h = Math.min(w * debris.height / debris.width, (width + height) * halfTile.y);
    paintReplaySprite(debris, center.x - w / 2, center.y - h * .55, w, h);
    return;
  }
  const variant = (item.x * 17 + item.y * 7) % 6;
  const scale = (wall ? .34 : Math.min(width, height) * .38) * (viewMode === "plan" ? 1.12 : 1);
  ctx.save();
  ctx.translate(center.x, center.y);
  ctx.scale(variant % 2 ? -scale : scale, scale);
  ctx.rotate((variant - 2.5) * .06);
  for (const [color, path] of rubble) {
    ctx.fillStyle = color;
    ctx.fill(path);
  }
  if (!wall && variant % 3) {
    ctx.strokeStyle = "#513321";
    ctx.lineWidth = 2;
    ctx.stroke(brokenTimber);
    ctx.fillStyle = "#bb733e";
    ctx.fill(brokenTimber);
  }
  ctx.restore();
}

function drawIsometricItem(item, scenery) {
  const width = item.width ?? 1;
  const height = item.height ?? 1;
  const corners = quad(item.x, item.y, width, height);
  const center = iso(item.x + width / 2, item.y + height / 2);
  const wall = activeWallSprites.get(item.id);
  const wallImage = spriteImage(wall?.url);
  if (wallImage) {
    // The exported tiles share an origin above the surface of the village.
    paintPlacement(scenery, item, wallImage, center.x + wall.x, center.y + wall.y - 20, wallImage.width, wallImage.height);
    return;
  }
  const image = placementImage(item);
  if (!image) {
    drawMarker(item, corners, center);
    return;
  }
  const bounds = placementBounds(item.name, item.kind, width+height, image);
  const w = bounds.width * halfTile.x, h = bounds.height * halfTile.x;
  paintPlacement(scenery, item, image, center.x-w/2, center.y+bounds.base*halfTile.x-h, w, h);
}

function paintPlacement(scenery, item, image, x, y, width, height) {
  const box = { x, y, width, height, image };
  if (scenery) {
    const value = item.defense ? defenseValue(item) : null;
    const clip = buildingClipKey(item, value, replayDefenseSprites.has(item.id));
    const placement = item.kind === "building" ? scenerySettings(item, value) : null;
    scenery.push({ id: item.id, box, clip, placement, depth: item.x + item.y + ((item.width ?? 1) + (item.height ?? 1)) / 2 });
  } else paintReplaySprite(image, x, y, width, height, buildingSpellEffects.get(item.id));
  hitBoxes.set(item.id, box);
}

function scenerySettings(item, value) {
  const sector = ["air_sweeper", "firespitter"].includes(item.defense?.role);
  const mode = typeof value === "string" ? value : value?.mode;
  return { name: item.name, level: item.level, mode: sector ? undefined : mode,
    base: sector ? aimAngles[mode] : undefined, empty: value?.ammo === 0 };
}

function planCategory(item) {
  if (item.kind === "wall" || item.kind === "trap") return item.kind;
  if (item.buildingClass === "Town Hall" || item.name === "Town Hall") return "town";
  if (item.buildingClass === "Defense") return "defense";
  if (item.buildingClass === "Resource") return "resource";
  return "other";
}

function drawPlanItem(item) {
  const cellsX = item.width ?? 1;
  const cellsY = item.height ?? 1;
  const { x, y } = project(item.x, item.y);
  const w = cellsX * planTile;
  const h = cellsY * planTile;
  const center = { x: x + w / 2, y: y + h / 2 };
  const image = placementImage(item);
  if (image) {
    const padding = item.kind === "wall" ? 2 : 5;
    const scale = Math.min((w - 2 * padding) / image.width, (h - 2 * padding) / image.height);
    const width = image.width * scale;
    const height = image.height * scale;
    paintReplaySprite(image, center.x - width / 2, center.y - height / 2, width, height,
      buildingSpellEffects.get(item.id));
  } else {
    drawPlanMarker(item, x, y, w, h);
  }
  if (item.kind !== "wall" && image) {
    const inset = Math.min(2, .65 / camera.fit);
    ctx.lineWidth = Math.min(3, .9 / camera.fit);
    ctx.strokeStyle = "#d8dda47f";
    ctx.strokeRect(x + inset, y + inset, w - 2 * inset, h - 2 * inset);
  }
}

function drawPlanMarker(item, x, y, w, h) {
  const cellsX = w / planTile;
  const cellsY = h / planTile;
  const category = planCategory(item);
  const color = markerColors[category];
  const estimated = item.width === null || item.height === null;
  const inset = category === "wall" ? 3 : 3.5;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x + inset, y + inset, w - 2 * inset, h - 2 * inset, category === "wall" ? 2 : 5);
  ctx.fillStyle = estimated ? color + "80" : color;
  ctx.fill();
  ctx.lineWidth = .85 / camera.fit;
  ctx.strokeStyle = "#23342a";
  if (estimated) ctx.setLineDash([6, 4]);
  if (category !== "wall") ctx.stroke();
  ctx.restore();

  if (byId("show-grid").checked && (cellsX > 1 || cellsY > 1)) {
    ctx.beginPath();
    for (let column = 1; column < cellsX; column += 1) {
      const line = x + column * planTile;
      ctx.moveTo(line, y + inset);
      ctx.lineTo(line, y + h - inset);
    }
    for (let row = 1; row < cellsY; row += 1) {
      const line = y + row * planTile;
      ctx.moveTo(x + inset, line);
      ctx.lineTo(x + w - inset, line);
    }
    ctx.lineWidth = .65 / camera.fit;
    ctx.strokeStyle = "#26392a2a";
    ctx.stroke();
  }
  const center = { x: x + w / 2, y: y + h / 2 };
  if (category === "trap") {
    ctx.beginPath();
    ctx.arc(center.x, center.y, 6, 0, Math.PI * 2);
    ctx.fillStyle = "#63372d";
    ctx.fill();
  } else if (category !== "wall" && Math.min(w, h) * camera.fit >= 23) {
    const label = markerTitle(item);
    const detail = Math.min(w, h) * camera.fit >= 64;
    ctx.fillStyle = "#283831";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `600 ${Math.min(14 / camera.fit, 32)}px ${canvasFont}`;
    ctx.fillText(label, center.x, center.y - (detail ? 7 / camera.fit : 0), w - 12);
    if (detail) {
      ctx.font = `500 ${10 / camera.fit}px ${canvasFont}`;
      ctx.fillText(`${cellsX} × ${cellsY}`, center.x, center.y + 9 / camera.fit);
    }
  }
}

function renderWorld(layered) {
  const scenery = layered ? [] : null;
  const board = scene.board;
  const corners = quad(board.left, board.top, board.right - board.left, board.bottom - board.top);
  const isometric = viewMode === "iso";
  const maxFootprint = ordered.reduce((size, item) => Math.max(size, (item.width ?? 1) + (item.height ?? 1)), 0);
  const left = Math.min(...corners.map(p => p.x)) - (isometric ? 32 + maxFootprint * 2 : 8);
  const top = Math.min(...corners.map(p => p.y)) - (isometric ? maxFootprint * halfTile.y + 80 : 8);
  const right = Math.max(...corners.map(p => p.x)) + (isometric ? 32 + maxFootprint * 2 : 8);
  const bottom = Math.max(...corners.map(p => p.y)) + (isometric ? 56 : 8);
  const w = right - left;
  const h = bottom - top;
  const density = Math.min(1.25, 4096 / Math.max(w, h), Math.sqrt(7200000 / (w * h)));
  const pixelsX = Math.ceil(w * density);
  const pixelsY = Math.ceil(h * density);
  if (worldCanvas.width !== pixelsX || worldCanvas.height !== pixelsY) {
    worldCanvas.width = pixelsX;
    worldCanvas.height = pixelsY;
  }
  worldContext.setTransform(1, 0, 0, 1, 0, 0);
  const grid = byId("show-grid").checked;
  const showingDeployment = showZone();
  const reuse = layered && terrain?.scene === scene && terrain.fit === camera.fit &&
    terrain.grid === grid && terrain.showingDeployment === showingDeployment;
  if (!layered) terrain = undefined;
  ctx = worldContext;
  try {
    // Repainting the grass, grid and board shadow on each destruction is
    // expensive. Keep one backdrop only for the duration of a layered view.
    if (reuse) {
      ctx.globalCompositeOperation = "copy";
      ctx.drawImage(terrain.canvas, 0, 0);
      ctx.globalCompositeOperation = "source-over";
    } else ctx.clearRect(0, 0, pixelsX, pixelsY);
    ctx.setTransform(density, 0, 0, density, -left * density, -top * density);
    if (!reuse) {
      drawGround();
      if (layered) {
        const canvas = document.createElement("canvas");
        canvas.width = pixelsX;
        canvas.height = pixelsY;
        canvas.getContext("2d").drawImage(worldCanvas, 0, 0);
        terrain = { canvas, scene, fit: camera.fit, grid, showingDeployment };
      }
    }
    hitBoxes = new Map();
    const traps = byId("show-traps").checked;
    const paint = isometric ? drawIsometricItem : drawPlanItem;
    const visible = item => placementVisible(item, traps);
    if (isometric) {
      for (const item of ordered) {
        const destroyed = replayDestroyed.has(item.id);
        if (destroyed || (visible(item) && (item.kind !== "trap" || !showingDeployment))) drawFootprint(item, destroyed);
      }
    }
    for (const item of ordered) {
      if (replayDestroyed.has(item.id)) {
        if (!isometric) drawFootprint(item, true);
      } else if (visible(item)) {
        paint(item, item.kind === "trap" ? null : scenery);
      }
    }
  } finally {
    ctx = screenContext;
  }
  return { left, top, right, bottom, density, scenery };
}

function drawSelection() {
  if (selected === null) return;
  const item = scene.objects.find(entry => entry.id === selected);
  if (!item || (item.kind === "trap" && !byId("show-traps").checked)) return;
  const w = item.width ?? 1;
  const h = item.height ?? 1;
  const corners = quad(item.x, item.y, w, h);
  if (viewMode === "iso" || item.kind !== "wall") {
    polygon(corners);
    ctx.lineWidth = 2 / camera.scale;
    ctx.strokeStyle = "#fff0ab";
    ctx.stroke();
  }
  if (!item.defense?.sprites?.[firingDirection(item)]) drawOrientation(item, project(item.x + w / 2, item.y + h / 2));
}

function drawHoverTarget() {
  const target = hoveredTile ?? hoveredPlacement;
  const blocked = hoveredTile && !hoveredTile.deployable && deploymentMode !== "spell";
  const raised = hoveredPlacement && hitBoxes.get(hoveredPlacement.id)?.points;
  ctx.save();
  polygon(raised ?? quad(target.x, target.y, target.width ?? 1, target.height ?? 1));
  ctx.fillStyle = blocked ? "#f2836a30" : "#c9ef7d26";
  ctx.strokeStyle = blocked ? "#f2836a" : "#c9ef7d";
  ctx.lineWidth = (hoveredTile ? 1.8 : 1.4) / camera.scale;
  if (blocked) ctx.setLineDash([4 / camera.scale, 3 / camera.scale]);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function updateDefenseDebug() {
  const visible = Boolean(scene && byId("show-defense-debug").checked);
  const count = byId("defense-debug-count");
  count.hidden = !visible;
  configurablePlacements = visible ? scene.objects.flatMap(item => {
    const origin = defenseOrigin(item);
    return origin ? [{ item, origin }] : [];
  }) : [];
  if (visible) {
    const totals = { estimated: 0, layout: 0, manual: 0 };
    for (const { origin } of configurablePlacements) totals[origin] += 1;
    count.replaceChildren(...Object.entries(totals).filter(([, total]) => total > 0).map(([origin, total]) => {
      const label = document.createElement("span");
      label.dataset.origin = origin;
      label.textContent = t(`defense_debug_${origin}`, { count: total });
      return label;
    }));
  }
  renderSoon();
}

function refreshPlacementSprites(sprites) {
  invalidateWorld();
  const current = scene;
  preloadSprites(sprites)?.then(() => { if (scene === current) invalidateWorld(); });
}

function updateDefenseVisuals() {
  const changed = [];
  for (const item of scene?.objects ?? []) {
    if (!item.defense?.sprites && !item.defense?.visuals && !item.defense?.crafted && !item.stageSprites) continue;
    let sprite = item.stageSprites?.[1] ?? item.baseSprite;
    if (item.defense) {
      const value = defenseValue(item);
      const level = item.defense.visuals?.[value?.level];
      if (level) {
        item.level = value.level;
        item.hitpoints = level.hitpoints;
        sprite = level.modes?.[value.mode] ?? level.sprite ?? sprite;
      }
      const mode = typeof value === "string" ? value : value?.mode;
      const choices = item.defense.sprites;
      sprite = (value?.ammo === 0 ? choices?.[`${mode}_empty`] : undefined) ?? choices?.[mode] ?? sprite;
      const crafted = item.defense.crafted?.[value?.id];
      if (crafted) {
        const upgrades = value.levels.reduce((sum, level) => sum + level - 1, 0);
        const stage = crafted.thresholds.filter(value => value <= upgrades).length;
        sprite = crafted.sprites[stage] ?? sprite;
      }
    }
    if (sprite?.url !== item.sprite?.url) {
      item.sprite = sprite;
      changed.push(item);
    }
  }
  if (changed.length) refreshPlacementSprites(changed);
}

function drawDefenseDebug() {
  const scale = camera.scale;
  const colors = { estimated: "#ffd077", layout: "#ff877d", manual: "#9ad6ff" };
  for (const { item, origin } of configurablePlacements) {
    const w = item.width ?? 1;
    const h = item.height ?? 1;
    polygon(quad(item.x, item.y, w, h));
    ctx.lineWidth = 4 / scale;
    ctx.strokeStyle = "#292117";
    ctx.stroke();
    ctx.lineWidth = 2 / scale;
    ctx.strokeStyle = colors[origin];
    ctx.stroke();
  }
}

function drawReplay() {
  const scale = camera.scale;
  if (showBuildingHealth) for (const id of damagedPlacements) {
    if (replayDestroyed.has(id)) continue;
    const item = placements.get(id);
    if (!item) continue;
    const health = replayHealth.get(id);
    const point = project(item.x + (item.width ?? 1) / 2, item.y + (item.height ?? 1) / 2);
    const width = 26 / scale;
    const height = 4 / scale;
    const box = viewMode === "iso" && hitBoxes.get(id);
    const top = box?.image ? box.y - 6 / scale : point.y - (viewMode === "iso" ? 29 : 14) / scale;
    ctx.fillStyle = "#181b19";
    ctx.fillRect(point.x - width / 2 - 1 / scale, top - 1 / scale, width + 2 / scale, height + 2 / scale);
    ctx.fillStyle = "#b8da77";
    ctx.fillRect(point.x - width / 2, top, width * health.hp / health.maxHp, height);
  }
  for (const event of replayDeployments) drawDeploymentMarker(event);
}

let replayActors;
let replayProjectiles = [];
let replayBeams = [];
let replaySpells = [];
let paintedZones = [];
let replayDefenses = [];
let activeSpellZones = activeSpellEffects([]);
let buildingSpellEffects = new Map();
let spellPreview;
let spellCursor;
const motion = actorMotion();
const clips = battleClips(renderSoon, undefined, undefined, invalidateWorld);
let motionEvents;
export function setMotionEvents(events) {
  motionEvents = events;
}
let celebration;
function stopCelebration() {
  if (celebration) {
    cancelAnimationFrame(celebration.request);
    celebration = undefined;
  }
}

export function setAnimationVisibility(visible) {
  if (!visible) stopCelebration();
  clips.setVisible(visible);
}

export function setBattleAnimations(enabled, tickMs, paused = false, destruction = true) {
  stopCelebration();
  clips.configure(enabled, tickMs, paused, destruction);
}

// A short presentation after a confirmed win. It never advances the battle
// clock, delays score delivery or runs during a score-only simulation.
export function finishBattleAnimations(won) {
  clips.finish();
  if (!won || !replayActors?.positions || !replayActors.rows.length || !clips.ready(viewMode === "iso")) return;
  let start;
  celebration = { elapsed: 0 };
  const animate = now => {
    if (!celebration) return;
    start ??= now;
    celebration.elapsed = now - start;
    if (celebration.elapsed >= 1800 || viewMode !== "iso") {
      celebration = undefined;
      renderSoon();
    }
    else {
      renderSoon();
      celebration.request = requestAnimationFrame(animate);
    }
  };
  celebration.request = requestAnimationFrame(animate);
}
const fx = battleEffects();
const arcs = shotArcs();
let visualTick = 0;
let effectsEnabled = false;
let battleArt = {};

export function setBattleArt(catalogue) {
  battleArt = catalogue ?? {};
}

export function trackProjectileArcs(frames, tickMs, live = false) {
  if (!live || !frames?.length) arcs.clear();
  arcs.observe(frames, battleArt.projectiles, tickMs, live);
}

export function animatingBattle() {
  return clips.ready(viewMode === "iso") || fx.active(visualTick) || replayBeams.length > 0 ||
    (viewMode === "iso" && replayActors?.positions && replayActors.tracks.some(a => a.flying));
}

export function setBattleClock(tick, effects) {
  const active = animatingBattle();
  if (effects !== effectsEnabled || tick < visualTick) {
    fx.reset();
  }
  effectsEnabled = effects;
  visualTick = tick;
  const animate = active || fx.active(visualTick);
  if (animate) renderSoon();
  return animate;
}

const tintedSprites = new WeakMap();

function paintReplaySprite(image, x, y, width, height, effect) {
  if (effect) {
    ctx.save();
    ctx.globalAlpha *= effect.opacity ?? 1;
  }
  ctx.drawImage(image.image, image.left, image.top, image.width, image.height, x, y, width, height);
  if (!effect) return;

  let palettes = tintedSprites.get(image);
  if (!palettes) tintedSprites.set(image, palettes = new Map());
  let mask = palettes.get(effect);
  if (!mask) {
    mask = document.createElement("canvas");
    mask.width = image.width;
    mask.height = image.height;
    const painter = mask.getContext("2d");
    painter.drawImage(image.image, image.left, image.top, image.width, image.height, 0, 0, image.width, image.height);
    painter.globalCompositeOperation = "source-in";
    painter.fillStyle = effect.color;
    painter.fillRect(0, 0, image.width, image.height);
    palettes.set(effect, mask);
  }
  ctx.globalAlpha *= effect.tint;
  ctx.drawImage(mask, x, y, width, height);
  ctx.restore();
}

function defensePlacementId(nativeId, spent) {
  return scene?.recorded ? nativeId : nativeId - (spent ? 503_000_000 : 500_000_000);
}

function updateBuildingSpellEffects() {
  const next = new Map();
  if (activeSpellZones.buildings.length) {
    for (const item of placements.values()) {
      if (item.kind !== "building" && item.kind !== "wall") continue;
      const { x, y, width, height } = item;
      const effect = spellEffectAt(activeSpellZones.buildings, x * 512, y * 512,
        (x + (width ?? 1)) * 512, (y + (height ?? 1)) * 512, item.kind);
      if (effect) next.set(item.id, effect);
    }
  }
  for (const [id, frozen] of replayDefenses) {
    if (frozen) next.set(defensePlacementId(id, false), frozenSprite);
  }
  if (next.size === buildingSpellEffects.size &&
      [...next].every(([id, effect]) => buildingSpellEffects.get(id) === effect)) return false;
  buildingSpellEffects = next;
  return true;
}

function buildingCenter(nativeId) {
  const item = placements.get(defensePlacementId(nativeId, false));
  return item && { x: item.x + (item.width ?? 1) / 2, y: item.y + (item.height ?? 1) / 2 };
}

function drawCombatEffects(actors, animated) {
  const plan = viewMode === "plan";
  const actorAnchor = id => actors?.anchors?.get(id);
  function beamAnchor([id, targetId, tx, ty, sx, sy]) {
    const center = buildingCenter(id);
    const source = center ? project(center.x, center.y) : project(sx / 512 + 1, sy / 512 + 1);
    const target = actorAnchor(targetId) ?? project(tx / 512, ty / 512);
    if (!plan) {
      const box = hitBoxes.get(defensePlacementId(id, false));
      source.y = box?.image ? box.y + box.height * .19 : source.y - 1.6 * halfTile.y;
      if (!actorAnchor(targetId)) target.y -= 7 / camera.scale;
    }
    return { source, target };
  }
  fx.draw(ctx, visualTick, { project, scale: camera.scale, plan, animated, arcs, projectiles: replayProjectiles, beams: replayBeams,
    actorAnchor, beamAnchor, projectileInfo: type => battleArt.projectiles?.[type], effects: effectsEnabled });
}

export function setReplayProjectiles(rows) {
  if (!rows.length && !replayProjectiles.length) return;
  replayProjectiles = rows;
  renderSoon();
}

export function setReplayBeams(rows) {
  if (!rows.length && !replayBeams.length) return;
  replayBeams = rows;
  renderSoon();
}

export function setReplaySpells(rows) {
  if (rows.length === replaySpells.length && rows.every((row, index) =>
    row.every((value, column) => value === replaySpells[index][column]))) return;
  replaySpells = rows;
  paintedZones = groundZones(rows);
  activeSpellZones = activeSpellEffects(rows);
  if (updateBuildingSpellEffects() && !world?.scenery) invalidateWorld();
  else renderSoon();
}

export function setReplayDefenses(rows, enabled = true) {
  if (!enabled) fx.clearTraps();
  else if (effectsEnabled && visualTick === 0 && !rows.length) fx.observe(0, { spent: new Set() });
  if (rows.length === replayDefenses.length && rows.every((row, index) =>
    row.every((value, column) => value === replayDefenses[index][column]))) return;
  replayDefenses = rows;
  const spent = new Set();
  const sprites = new Map();
  for (const [nativeId, , used, angle, tier] of rows) {
    const id = defensePlacementId(nativeId, used);
    const item = placements.get(id);
    if (used) spent.add(id);
    const sprite = used ? item?.spentSprite :
      item?.stageSprites?.[tier] ?? item?.defense?.sprites?.[aimDirections.get(angle)];
    if (sprite && sprite.url !== item.sprite?.url) sprites.set(id, sprite);
  }
  const spentChanged = spent.size !== replaySpent.size || [...spent].some(id => !replaySpent.has(id));
  const spritesChanged = sprites.size !== replayDefenseSprites.size ||
    [...sprites].some(([id, sprite]) => replayDefenseSprites.get(id)?.url !== sprite.url);
  if (effectsEnabled && enabled) fx.observe(visualTick, { spent, placements });
  replaySpent = spent;
  replayDefenseSprites = sprites;
  const effectsChanged = updateBuildingSpellEffects();
  if (spritesChanged) refreshPlacementSprites([...sprites.values()].map(sprite => ({ sprite })));
  else if (spentChanged || (effectsChanged && !world?.scenery)) invalidateWorld();
  else renderSoon();
}

function drawReplayDefenses(animated) {
  const pixel = 1 / camera.scale;
  const traps = byId("show-traps").checked;
  for (const [id, frozen, spent, angle, tier] of replayDefenses) {
    const item = placements.get(defensePlacementId(id, spent));
    if (!item || replayDestroyed.has(item.id) || (spent && !traps)) continue;
    const width = item.width ?? 1;
    const height = item.height ?? 1;
    const center = project(item.x + width / 2, item.y + height / 2);
    if (animated && spent) {
      const sprite = clips.building(null, item.id, visualTick, false,
        scenerySettings(item, item.defense ? defenseValue(item) : null));
      if (sprite) {
        const w = (width + height) * halfTile.x;
        const h = w * sprite.height / sprite.width;
        paintReplaySprite(sprite, center.x - w / 2, center.y - h * .73, w, h);
        continue;
      }
    }
    const hasStateSprite = spriteImage(replayDefenseSprites.get(item.id)?.url);
    if ((spent && !hasStateSprite) || (frozen && !placementImage(item))) {
      ctx.save();
      polygon(quad(item.x, item.y, width, height));
      ctx.fillStyle = frozen ? "#a4e6ff47" : "#55483534";
      ctx.fill();
      ctx.strokeStyle = frozen ? "#b1edff" : "#dfc3a0c9";
      ctx.lineWidth = 2 * pixel;
      if (spent) ctx.setLineDash([3 * pixel, 3 * pixel]);
      ctx.stroke();
      ctx.restore();
    }
    if (angle >= 0 && !hasStateSprite && !item.defense?.sprites?.[firingDirection(item)]) drawOrientation(item, center, angle);
    if (tier && !hasStateSprite) {
      ctx.save();
      const top = center.y - (viewMode === "iso" ? 14 : 0) * pixel;
      ctx.fillStyle = "#251b20e6";
      ctx.fillRect(center.x - 8 * pixel, top - 7 * pixel, 16 * pixel, 14 * pixel);
      ctx.fillStyle = tier > 2 ? "#ffc37c" : "#fff0bd";
      ctx.font = `bold ${10 * pixel}px ${canvasFont}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(tier), center.x, top);
      ctx.restore();
    }
  }
}

export function setSpellPreview(type, radius = 0) {
  const next = radius > 0 ? { type, radius } : undefined;
  if (spellPreview?.type === next?.type && spellPreview?.radius === next?.radius) return;
  spellPreview = next;
  if (!next) spellCursor = undefined;
  updateBoardHover();
  renderSoon();
}

function drawSpellZone(type, x, y, radius, applied, kind) {
  const point = project(x / 512, y / 512);
  const tiles = radius / 512;
  const plan = viewMode === "plan";
  const pixel = 1 / camera.scale;
  const color = zoneColor(type);
  const preview = kind === "preview";
  const aura = kind === "aura";
  const rx = tiles * (plan ? planTile : Math.SQRT2 * halfTile.x);
  const ry = tiles * (plan ? planTile : Math.SQRT2 * halfTile.y);
  ctx.save();
  ctx.translate(point.x, point.y);
  ctx.scale(1, ry / rx);
  ctx.beginPath();
  ctx.arc(0, 0, rx, 0, 2 * Math.PI);
  if (preview || !applied) {
    ctx.fillStyle = color + "12";
  } else {
    const wash = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
    if (kind === "impact") {
      wash.addColorStop(0, color + "93");
      wash.addColorStop(.58, color + "51");
      wash.addColorStop(1, color + "00");
    } else {
      wash.addColorStop(0, color + (aura ? "00" : "10"));
      wash.addColorStop(.78, color + (aura ? "08" : "1a"));
      wash.addColorStop(1, color + (aura ? "35" : "64"));
    }
    ctx.fillStyle = wash;
  }
  ctx.fill();
  if (kind !== "impact") {
    if (!applied) ctx.setLineDash(preview ? [3 * pixel, 4 * pixel] : [7 * pixel, 4 * pixel]);
    ctx.strokeStyle = color + (aura ? "95" : "ef");
    ctx.lineWidth = (aura ? 1 : preview ? 1.5 : 2) * pixel;
    ctx.stroke();
  }
  if (applied && kind === "spell" && effectsEnabled && clips.ready(!plan))
    spellParticles(ctx, type, color, rx, visualTick, pixel);
  ctx.restore();
  if (preview) {
    ctx.beginPath();
    ctx.arc(point.x, point.y, 2 * pixel, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  }
}

function drawSpellZones(preview = false) {
  ctx.save();
  polygon(quad(0, 0, 50, 50));
  ctx.clip();
  if (!preview) for (const { type, x, y, radius, applied, kind } of paintedZones) drawSpellZone(type, x, y, radius, applied, kind);
  if (preview && spellPreview && spellCursor) {
    drawSpellZone(spellPreview.type, (spellCursor.x + .5) * 512, (spellCursor.y + .5) * 512,
      spellPreview.radius, false, "preview");
  }
  ctx.restore();
}

function drawReplayBeams() {
  const pixel = 1 / camera.scale;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const [, , targetX, targetY, sourceX, sourceY, type] of replayBeams) {
    // Both observed source buildings occupy two tiles on each axis.
    const source = project(sourceX / 512 + 1, sourceY / 512 + 1);
    const target = project(targetX / 512, targetY / 512);
    if (viewMode !== "plan") {
      source.y -= 1.6 * halfTile.y;
      target.y -= 7 * pixel;
    }
    const tesla = type === HIDDEN_TESLA;
    ctx.beginPath();
    ctx.moveTo(source.x, source.y);
    if (tesla) {
      const dx = target.x - source.x;
      const dy = target.y - source.y;
      const length = Math.hypot(dx, dy);
      if (length) {
        const bend = Math.min(4 * pixel, length / 8);
        ctx.lineTo(source.x + dx / 3 - dy * bend / length, source.y + dy / 3 + dx * bend / length);
        ctx.lineTo(source.x + dx * 2 / 3 + dy * bend / length, source.y + dy * 2 / 3 - dx * bend / length);
      }
    }
    ctx.lineTo(target.x, target.y);
    ctx.strokeStyle = tesla ? "#56baffaa" : "#e55128aa";
    ctx.lineWidth = (tesla ? 4 : 5) * pixel;
    ctx.stroke();
    ctx.strokeStyle = tesla ? "#e5faff" : "#ffd799";
    ctx.lineWidth = 1.5 * pixel;
    ctx.stroke();
  }
}

export function setReplayActors(rows, style) {
  if (effectsEnabled) fx.observe(visualTick, { actors: rows });
  const tracks = motion.update(rows, visualTick, battleArt.actors, buildingCenter);
  replayActors = { rows, tracks, ...style };
  renderSoon();
}

export function refreshReplayActors(style) {
  if (replayActors?.rows.length && replayActors.portraits === style.portraits) renderSoon();
}

function drawDeploymentMarker(event) {
  const scale = camera.scale;
  const point = project(event.x, event.y);
  const icon = event.portrait && spriteImage(event.portrait);
  ctx.save();
  ctx.translate(point.x, point.y);
  ctx.scale(1 / scale, 1 / scale);
  ctx.beginPath();
  ctx.arc(0, 0, icon ? 16 : 12, 0, 2 * Math.PI);
  ctx.fillStyle = "#242c23";
  ctx.fill();
  ctx.strokeStyle = "#d9f19d";
  ctx.lineWidth = 2;
  ctx.stroke();
  if (icon) {
    const size = 27 / Math.max(icon.width, icon.height);
    const w = icon.width * size;
    const h = icon.height * size;
    ctx.drawImage(icon.image, icon.left, icon.top, icon.width, icon.height, -w / 2, -h / 2, w, h);
  } else {
    ctx.fillStyle = "#e8f4cf";
    ctx.font = `600 12px ${canvasFont}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(event.ordinal), 0, 0);
  }
  ctx.restore();
}

export function getReplayInput() {
  return scene?.recorded ? null : replayInput;
}

export function setDeploymentPlan(orders) {
  if (!orders.length && !plannedDeployments.length) return;
  plannedDeployments = orders.map((order, index) => ({ x: order.x + .5, y: order.y + .5, ordinal: index + 1 }));
  renderSoon();
}

export function preloadReplayPortraits(portraits) {
  return preloadSprites(portraits.map(url => ({ sprite: { url } })));
}

export function setReplayFrame(frames, events) {
  let redraw = false;
  let worldChanged = false;
  let wallsChanged = false;
  let inspectionChanged = false;
  if (frames === null) {
    if (fx.active(visualTick)) renderSoon();
    motion.reset();
    if (celebration) setBattleAnimations(false);
    clips.reset();
    motionEvents = undefined;
    arcs.clear();
    fx.reset();
    effectsEnabled = false;
    visualTick = 0;
    inspectionChanged = replayHealth.has(selected);
    redraw = damagedPlacements.size > 0 || replayDeployments.length > 0 || Boolean(replayActors?.rows.length) ||
      replayProjectiles.length > 0 || replayBeams.length > 0 || replaySpells.length > 0 || replayDefenses.length > 0;
    worldChanged = replayDestroyed.size > 0 || replaySpent.size > 0 || replayDefenseSprites.size > 0 ||
      buildingSpellEffects.size > 0;
    wallsChanged = [...replayDestroyed].some(id => placements.get(id)?.kind === "wall");
    replayHealth.clear();
    damagedPlacements.clear();
    replayDestroyed.clear();
    replayDeployments = [];
    replayActors = undefined;
    replayProjectiles = [];
    replayBeams = [];
    replaySpells = [];
    paintedZones = [];
    activeSpellZones = activeSpellEffects([]);
    buildingSpellEffects.clear();
    replayDefenses = [];
    replaySpent.clear();
    replayDefenseSprites.clear();
  } else {
    if (effectsEnabled && frames.length) fx.observe(visualTick, { frames, placements });
    for (const frame of frames) {
      for (const [id, hp, maxHp] of frame.health ?? []) {
        const wasDamaged = damagedPlacements.delete(id);
        const damaged = hp !== null && maxHp > 0 && hp < maxHp;
        if (damaged) damagedPlacements.add(id);
        if (hp === null) replayHealth.delete(id);
        else replayHealth.set(id, { hp, maxHp });
        redraw ||= wasDamaged || damaged;
        inspectionChanged ||= id === selected;
      }
      for (const [id, destroyed] of frame.destroyed ?? []) {
        if (destroyed === replayDestroyed.has(id)) continue;
        if (destroyed) replayDestroyed.add(id);
        else replayDestroyed.delete(id);
        worldChanged = true;
        wallsChanged ||= placements.get(id)?.kind === "wall";
      }
    }
    if (events !== undefined) {
      replayDeployments = events;
      redraw = true;
    }
  }
  if (wallsChanged) prepareWalls();
  if (worldChanged) world = null;
  if (inspectionChanged && scene) inspect(placements.get(selected));
  if (redraw || worldChanged) renderSoon();
}

function draw() {
  const { width, height } = screen;
  if (!width || !height) return;
  ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
  ctx.clearRect(0, 0, width, height);
  if (!scene) return;
  const animated = clips.ready(viewMode === "iso");
  if (animated) clips.observe(visualTick, placements, replayActors?.positions ? replayActors.tracks : null, {
    events: motionEvents, arcs,
    defenses: replayDefenses, idFor: defensePlacementId, beams: replayBeams, spells: replaySpells,
    setting: item => item.defense && defenseValue(item), destroyed: replayDestroyed,
    projectiles: replayProjectiles, recallPossible: Boolean(replayActors?.positions && replayActors.recallPossible?.(visualTick)),
  });
  const layered = animated || (viewMode === "iso" && Boolean(replayActors?.positions && replayActors.rows.length));
  if (!world || layered !== Boolean(world.scenery)) {
    world = renderWorld(layered);
    updateBoardHover();
  }
  const { scale, x, y } = camera;
  const board = scene.board;
  const center = project((board.left + board.right) / 2, (board.top + board.bottom) / 2);
  const span = board.right - board.left + board.bottom - board.top;
  positionLandscape("home", 0, x + center.x * scale, y + center.y * scale, span * halfTile.x * scale, viewMode === "plan");
  const left = Math.max(world.left, -x / scale);
  const top = Math.max(world.top, -y / scale);
  const right = Math.min(world.right, (width - x) / scale);
  const bottom = Math.min(world.bottom, (height - y) / scale);
  if (right > left && bottom > top) {
    const w = right - left;
    const h = bottom - top;
    ctx.drawImage(worldCanvas, (left - world.left) * world.density, (top - world.top) * world.density,
      w * world.density, h * world.density, x + left * scale, y + top * scale, w * scale, h * scale);
  }
  if (layered || selected !== null || configurablePlacements.length || damagedPlacements.size || replayDeployments.length ||
      plannedDeployments.length || replayActors?.rows.length || replayProjectiles.length || replayBeams.length ||
      replaySpells.length || replayDefenses.length || spellCursor || hoveredTile || hoveredPlacement || keyTarget || refused || fx.active(visualTick)) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    const actors = replayActors && (replayActors.rows.length || (animated && clips.deaths.size)) &&
      actorLayer(replayActors.tracks, replayActors, {
      ctx, scale, plan: viewMode === "plan", project, tick: visualTick, zones: activeSpellZones.actors,
      numbers: document.documentElement.dataset.troopNumbers === "true",
      catalogue: battleArt, sprite: spriteImage, paint: paintReplaySprite, font: canvasFont, clips: animated ? clips : null,
      victoryMs: celebration?.elapsed,
    });
    if (replaySpells.length) drawSpellZones();
    const paintScenery = ({ id, box, clip, placement }) => {
      if (box.x > right || box.y > bottom || box.x + box.width < left || box.y + box.height < top) return;
      const effect = buildingSpellEffects.get(id);
      const image = animated && placement && clips.building(clip, id, visualTick, effect === frozenSprite, placement);
      const shot = animated && placement && !placement.empty && effect !== frozenSprite && clips.recoil(id, visualTick);
      if (shot) muzzle(ctx, box, placement.name, shot, () =>
        paintReplaySprite(image || box.image, box.x, box.y, box.width, box.height, effect));
      else paintReplaySprite(image || box.image, box.x, box.y, box.width, box.height, effect);
    };
    if (actors && replayActors.positions) actors.draw(world.scenery ?? [], paintScenery);
    else if (world.scenery) world.scenery.forEach(paintScenery);
    if (replayDefenses.length) drawReplayDefenses(animated);
    if (configurablePlacements.length) drawDefenseDebug();
    if (hoveredTile || hoveredPlacement) drawHoverTarget();
    drawSelection();
    if (damagedPlacements.size || replayDeployments.length) drawReplay();
    if (replayBeams.length || replayProjectiles.length || fx.active(visualTick)) drawCombatEffects(actors, animated);
    if (actors) actors.labels();
    if (spellCursor && spellPreview) drawSpellZones(true);
    for (const order of plannedDeployments) drawDeploymentMarker(order);
    if (keyTarget || refused) drawAim(ctx,camera.scale,project,keyTarget,refused);
    ctx.restore();
  }
  const percentage = t("percent", { value: Math.round(scale / camera.fit * 100) });
  const zoom = byId("zoom-value");
  if (zoom.value !== percentage) zoom.value = percentage;
}

export function studioTile(x, y) {
  return deploymentTile(villagePoint(x, y));
}

export function studioAnchor(node, x, y) {
  const point = project(x+.5,y+.5);
  node.style.left = (point.x*camera.scale+camera.x)/screen.width*100+"%";
  node.style.top = (point.y*camera.scale+camera.y)/screen.height*100+"%";
}

function villagePoint(x, y) {
  const px = (x - camera.x) / camera.scale;
  const py = (y - camera.y) / camera.scale;
  const gx = viewMode === "plan" ? px / planTile : (px / halfTile.x + py / halfTile.y) / 2;
  const gy = viewMode === "plan" ? py / planTile : (py / halfTile.y - px / halfTile.x) / 2;
  return { px, py, gx, gy };
}

function canvasPoint({ clientX, clientY }) {
  const bounds = canvas.getBoundingClientRect();
  return {
    x: (clientX - bounds.left) * screen.width / bounds.width,
    y: (clientY - bounds.top) * screen.height / bounds.height,
  };
}

function deploymentTile({ gx, gy }) {
  if (!scene?.playArea) return null;
  const x = Math.floor(gx), y = Math.floor(gy);
  const { left, top, right, bottom } = scene.board;
  if (!(x >= left && x < right && y >= top && y < bottom)) return null;
  deployment ??= blockedTiles();
  return { x, y, deployable: !deployment(x, y) };
}

function updateSpellCursor(tile) {
  if (!spellPreview || !tile) return clearSpellCursor();
  if (spellCursor?.x === tile.x && spellCursor?.y === tile.y) return;
  spellCursor = tile;
  renderSoon();
}

function clearSpellCursor() {
  if (!spellCursor) return;
  spellCursor = undefined;
  renderSoon();
}

function placementVisible(item, traps) {
  return item.kind !== "trap" || (traps && (!replaySpent.has(item.id) || replayDefenseSprites.has(item.id)));
}

function hitsPaintedPlacement(box, x, y) {
  if (!box) return false;
  if (box.points) {
    let direction = 0;
    for (let i = 0; i < box.points.length; i += 1) {
      const start = box.points[i];
      const end = box.points[(i + 1) % box.points.length];
      const side = (end.x - start.x) * (y - start.y) - (end.y - start.y) * (x - start.x);
      if (direction * side < 0) return false;
      direction ||= Math.sign(side);
    }
    return true;
  }
  if (!(x >= box.x && x < box.x + box.width && y >= box.y && y < box.y + box.height)) return false;
  if (!box.image) return true;
  const ix = Math.floor((x - box.x) / box.width * box.image.width) + box.image.left;
  const iy = Math.floor((y - box.y) / box.height * box.image.height) + box.image.top;
  return box.image.alpha[iy * box.image.image.naturalWidth + ix] > 45;
}

function placementAt({ px, py, gx, gy }) {
  const traps = byId("show-traps").checked;
  for (let i = ordered.length - 1; i >= 0; i -= 1) {
    const item = ordered[i];
    if (placementVisible(item, traps) && !replayDestroyed.has(item.id) &&
        hitsPaintedPlacement(hitBoxes.get(item.id), px, py)) return item;
  }
  for (let i = ordered.length - 1; i >= 0; i -= 1) {
    const item = ordered[i];
    if (placementVisible(item, traps) &&
        gx >= item.x && gx < item.x + (item.width ?? 1) && gy >= item.y && gy < item.y + (item.height ?? 1)) return item;
  }
  return null;
}

function updateBoardHover() {
  let cursor = "grab", tile = null, placement = null;
  if (hoveredPointer && scene && !canvas.hasAttribute("data-dragging")) {
    const { x, y } = canvasPoint(hoveredPointer);
    if (x >= 0 && x < screen.width && y >= 0 && y < screen.height) {
      const point = villagePoint(x, y);
      if (deploymentMode) tile = deploymentTile(point);
      if (tile) cursor = tile.deployable || deploymentMode === "spell" ? "target" : "blocked";
      else if ((placement = placementAt(point))) cursor = "inspect";
    }
  }
  const cursorChanged = canvas.dataset.cursor !== cursor;
  if (cursorChanged) canvas.dataset.cursor = cursor;
  if (cursorChanged || hoveredPlacement !== placement || hoveredTile?.x !== tile?.x || hoveredTile?.y !== tile?.y) {
    hoveredPlacement = placement;
    hoveredTile = tile;
    renderSoon();
  }
  updateSpellCursor(tile);
}

function clearRefusal() {
  if (!refused) return;
  clearTimeout(refusalTimer);
  refused = null;
  const notice = byId("file-notice");
  if (notice.hasAttribute("data-placement")) notice.hidden = true;
}
function clearAim() {
  clearRefusal();
  keyTarget = null;
  byId("aim-status").textContent = "";
  renderSoon();
}
export function flagBlocked(x,y) {
  const near=nearestTile(scene.board,x,y,(i,j)=>!deployment(i,j));
  refused = {x,y,near};
  clearTimeout(refusalTimer);
  refusalTimer = setTimeout(() => { clearRefusal(); renderSoon(); }, 2800);
  renderSoon();
  if (compactPanels.matches || byId("inference-panel").hidden) {
    fileNotice(t(near ? "blocked_hint" : "studio_blocked"), true);
    byId("file-notice").setAttribute("data-placement", "");
  }
}
export function setDeploymentMode(mode) {
  if (deploymentMode === mode) return;
  clearAim();
  deploymentMode = mode;
  zoneDismissed = false;
  if (mode) canvas.setAttribute("aria-describedby","aim-keys");
  else canvas.removeAttribute("aria-describedby");
  refreshZone();
  updateBoardHover();
}

function selectAt(x, y) {
  if (!scene) return;
  if (keyTarget || refused) clearAim();
  const point = villagePoint(x, y);
  const detail = deploymentTile(point);
  if (detail && !document.dispatchEvent(new CustomEvent("village-deployment-tile", { detail, cancelable: true }))) return;
  inspect(placementAt(point));
}

function showBuildingArt(id, sprite) {
  const image = byId(id);
  image.hidden = !sprite?.url;
  if (!sprite?.url || image.getAttribute("src") === sprite.url) return;
  image.onerror = () => { image.hidden = true; };
  image.src = sprite.url;
}

function inspect(item) {
  selected = item?.id ?? null;
  inspectDefense(scene?.recorded ? undefined : item);
  byId("inspection-empty").hidden = Boolean(item);
  byId("inspection").hidden = !item;
  byId("clear-selection").hidden = !item;
  if (item) {
    byId("inspection-name").textContent = item.defense?.role === "crafting_station"
      ? t("defense_crafting_station_name") : buildingLabel(item.name,pageLanguage);
    const shown = (viewMode === "iso" ? activeWallSprites.get(item.id) : undefined) ??
      replayDefenseSprites.get(item.id) ?? item.sprite;
    showBuildingArt("inspection-art", shown);
    const sprite = shown?.kind === "neighbor" ? t("reference_level", { level: shown.level })
      : t({ reference: "reference_visual", archive: "sprite_archive", export: "game_export" }[shown?.kind] ?? "map_marker");
    const fields = [
      ["level", item.level ?? t("no_level")],
      ["tile", `(${item.x}, ${item.y})`],
      ["footprint", item.width && item.height ? t("tile_size", item) : t("missing_size")],
      ["orientation", firingDirection(item) ? t(`defense_option_${firingDirection(item)}`) : item.orientation ?? t("missing_orientation")],
      ["sprite", sprite],
    ];
    if (viewMode === "plan") fields.push(["type", t(planLabels[planCategory(item)])]);
    if (item.supercharge) fields.push(["lightning_level", item.supercharge]);
    const health = replayHealth.get(item.id);
    const crafted = item.defense?.crafted && defenseValue(item);
    const hitpoints = item.defense?.crafted?.[crafted?.id]?.hitpoints?.[crafted?.levels?.[0] - 1] ?? item.hitpoints;
    if (health) fields.splice(1, 0, ["hit_points", `${health.hp.toLocaleString(locale)} / ${health.maxHp.toLocaleString(locale)}`]);
    else if (hitpoints != null) fields.splice(1, 0, ["hit_points", hitpoints.toLocaleString(locale)]);
    byId("inspection-details").replaceChildren(...fields.flatMap(([label, value]) => {
      const dt = document.createElement("dt");
      const dd = document.createElement("dd");
      dt.textContent = t(label);
      dd.textContent = value;
      return [dt, dd];
    }));
  }
  renderSoon();
}

function currentLayout() {
  return uploaded ?? levelPlans[planIndex];
}

function updateLayoutDetails(layout) {
  const { url, rating, year } = layout.source ?? {};
  const stats = layoutStats(layout.source);
  const source = byId("layout-source");
  source.hidden = !url;
  if (url) source.href = url;
  else source.removeAttribute("href");

  const hasRating = rating !== undefined;
  const stars = byId("rating-stars");
  const value = byId("rating-value");
  stars.hidden = value.hidden = !hasRating;
  stars.style.setProperty("--rating-fill", `${(rating ?? 0) * 20}%`);
  value.textContent = hasRating ? `${stats.rating}/5` : "";

  const count = byId("rating-votes");
  count.hidden = !stats.votes;
  count.textContent = stats.votes;
  byId("layout-rating").hidden = !hasRating && count.hidden;

  const publication = byId("layout-publication");
  publication.textContent = [year, stats.views].filter(Boolean).join(" · ");
  publication.hidden = !publication.textContent;
}

function updateCaption() {
  if (!scene) return;
  const { left, right, top, bottom } = scene.board;
  const dims = t("tile_size", { width: right - left, height: bottom - top });
  const neighbors = scene.objects.filter(o => o.sprite?.kind === "reference" ||
    (viewMode === "iso" && o.sprite?.kind === "neighbor")).length;
  const markers = scene.objects.filter(o => !o.sprite).length;
  const count = scene.objects.length;
  const placements = t(count === 1 ? "one_placement" : "placements", { count: count.toLocaleString(locale) });
  byId("view-subtitle").textContent = [dims, placements, neighbors && t("reference_sprites", { count: neighbors }),
    markers && t("markers", { count: markers })].filter(Boolean).join(" · ");
  byId("layout-select").title = ["view-title", "layout-tags", "rating-value", "rating-votes", "layout-publication", "view-subtitle"]
    .map(byId).filter(node => !node.hidden && node.textContent).map(node => node.textContent).join(" · ");
}

function setView(mode) {
  if (viewMode === mode) return;
  viewMode = mode;
  const plan = viewMode === "plan";
  byId("view-iso").setAttribute("aria-pressed", String(!plan));
  byId("view-plan").setAttribute("aria-pressed", String(plan));
  canvas.setAttribute("aria-label", t(plan ? "canvas_top" : "canvas_iso"));
  if (previewOnly && scene) updatePreviewLink();
  updateCaption();
  if (scene) inspect(scene.objects.find(item => item.id === selected));
  fit();
  invalidateWorld();
}

function preloadVillage(result) {
  const wallVariants = Object.values(result.wallStyles ?? {}).flatMap(style =>
    [...Object.values(style.standard), ...Object.values(style.corner ?? {})].map(sprite => ({ sprite })));
  return preloadSprites([...result.objects, ...wallVariants]);
}

function installVillage(result, th, layout, selection, recenter) {
  scene = result;
  if (!scene.recorded && !layout.document) lastCataloguePlan = layout;
  byId("view-title").textContent = layout.name;
  updateSource(layout);
  setFileActions(!scene.recorded);
  placements = new Map(scene.objects.map(item => [item.id, item]));
  for (const item of scene.objects) {
    if (!Object.hasOwn(item, "baseSprite")) item.baseSprite = item.sprite;
  }
  setDefenseScene(scene);
  updateDefenseVisuals();
  updateDefenseDebug();
  deployment = null;
  clearAim();
  ordered = isometricOrder(scene.objects);
  prepareWalls();
  showBuildingArt("town-portrait", scene.objects.find(item => planCategory(item) === "town")?.sprite);
  updateLayoutDetails(layout);
  updateCaption();
  message("");
  inspect(scene.objects.find(item => item.id === selection));
  if (recenter) fit();
  invalidateWorld();
}

export async function showRecordingVillage(result, th, signal) {
  clearTimeout(timer);
  sceneRequest?.abort();
  const request = ++ticket;
  message(t("preparing_village"), false, true);
  const cancel = () => { if (request === ticket) message(""); };
  signal.addEventListener("abort", cancel, { once: true });
  await preloadVillage(result);
  signal.removeEventListener("abort", cancel);
  if (signal.aborted || request !== ticket) return false;
  villageBeforeRecording ??= { scene: replayInput ? scene : null, th: replayInput?.th, layout: currentLayout(),
    selection: selected, camera: { ...camera } };
  installVillage(result, th, { name: t("recorded_replay_village") }, null, true);
  return true;
}

export function closeRecordingVillage() {
  if (!villageBeforeRecording) return;
  ++ticket;
  const previous = villageBeforeRecording;
  villageBeforeRecording = null;
  if (!previous.scene || !previous.layout) {
    scene = null;
    invalidateWorld();
    void loadScene(true);
    return;
  }
  Object.assign(camera, previous.camera);
  installVillage(previous.scene, previous.th, previous.layout, previous.selection, false);
}

function updateProgressionRange(th) {
  const to = Math.min(preferredProgressionRange.to ?? th, th);
  const from = Math.min(preferredProgressionRange.from ?? Math.max(1, to - 1), to);
  for (const [select, maximum, value] of [[progressionFrom, to, from], [progressionTo, th, to]]) {
    if (select.options.length !== maximum) {
      select.replaceChildren(...Array.from({ length: maximum }, (_, index) => {
        const level = index + 1;
        return new Option(t("town_hall_short", { level }), level);
      }));
    }
    select.value = String(value);
  }
  return { from, to };
}

async function loadScene(recenter = false) {
  setFileActions(false);
  updateLayoutArrows();
  clearTimeout(timer);
  if (villageBeforeRecording?.scene) closeRecordingVillage();
  villageBeforeRecording = null;
  const current = currentLayout();
  sceneRequest?.abort();
  const request = ++ticket;
  replayInput = null;
  document.dispatchEvent(new Event("village-replay-input"));
  if (!current) return;
  const th = Number(byId("catalog-th").value);
  const authored = current.document?.format === EDITOR_FORMAT;
  byId("progression-panel").hidden = authored;
  const body = { layout: current.id, document: current.document, th, mode: authored ? "minimum" : "progress" };
  if (!authored) {
    body.progressionRange = updateProgressionRange(th);
    updateProgression();
    if (chargeLevel && body.progressionRange.to >= 18) body.supercharge = chargeLevel;
    body.progress = Number(byId("progress").value);
    body.wallProgress = Number(byId("wall-progress").value);
    body.buildingOrder = byId("building-order").value;
    body.wallOrder = byId("wall-order").value;
    body.seed = Number(byId("seed").value);
    if (!Number.isSafeInteger(body.seed) || body.seed < 0 || !byId("seed").checkValidity()) {
      byId("advanced-levels").open = true;
      message(t("invalid_seed"), true);
      return;
    }
  }
  const controller = new AbortController();
  sceneRequest = controller;
  message(t("preparing_village"), false, true);
  try {
    const response = await api("/api/scene", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body), signal: controller.signal,
    });
    const result = await response.json();
    if (request !== ticket) return;
    if (!response.ok) throw new Error(result.error);
    const ready = preloadVillage(result);
    if (ready) {
      let timeout;
      try {
        await Promise.race([ready, new Promise(resolve => { timeout = setTimeout(resolve, 180); })]);
      } finally {
        clearTimeout(timeout);
      }
      if (request !== ticket) return;
    }
    installVillage(result, th, current, recenter ? null : selected, recenter);
    if (body.document || result.layoutRevision) {
      replayInput = { ...body, layoutRevision: result.layoutRevision };
    }
    document.dispatchEvent(new Event("village-replay-input"));
    ready?.then(() => { if (scene === result) invalidateWorld(); });
  } catch (error) {
    if (request === ticket) message(error.message || t("scene_failed"), true);
  } finally {
    if (sceneRequest === controller) sceneRequest = null;
  }
}

function populatePlans(preferred) {
  const th = Number(byId("catalog-th").value);
  levelPlans = orderedHomePlans(catalogue, th, layoutSort.value);
  planIndex = levelPlans.length ? Math.max(0, levelPlans.findIndex(plan => plan.id === preferred)) : -1;
  updateLayoutArrows();
}

function populateLevels(levels, preferred) {
  const choices = [...new Set(levels)].sort((a, b) => b - a);
  byId("catalog-th").replaceChildren(...choices.map(th => new Option(String(th), th)));
  if (choices.includes(preferred)) byId("catalog-th").value = preferred;
}

async function loadCatalogue(preferredId) {
  const previous = currentLayout() ?? lastCataloguePlan;
  const refresh = byId("refresh");
  refresh.disabled = true;
  if (!scene && !uploaded) message(t("preparing_village"), false, true);
  try {
    const response = await api("/api/layouts");
    if (!response.ok) throw new Error(t("catalogue_unavailable"));
    catalogue = await response.json();
    if (uploaded) return;
    const preferred=catalogue.find(row=>row.id===preferredId)??previous;
    populateLevels(catalogue.map(row => row.th), preferred?.th ?? 18);
    populatePlans(preferred?.id);
    if (currentLayout()) await loadScene(true);
    else message(t("import_prompt"));
  } catch (error) {
    message(error.message, true);
  } finally {
    refresh.disabled = false;
  }
}

async function importFile(file) {
  if (!file) return;
  try {
    if (file.size > 16 * 1024 * 1024) throw new Error(t("file_too_large"));
    const document = JSON.parse((await file.text()).replace(/^\uFEFF/, ""));
    if (document.format === EDITOR_FORMAT) {
      const villageCatalogue = await getVillageCatalogue();
      let project;
      try { project = readProject(document, villageCatalogue); }
      catch { throw Error(t("ve_invalid")); }
      if (project.kind === "home") openEditorHome(project, "imported");
      else visitEditor(project.kind, project);
      return;
    }
    const named = /(?:^|[^a-z])th(\d{1,2})/i.exec(file.name)?.[1];
    const linked = /^TH(\d{1,2}):/.exec(document.input?.normalized_identifier ?? "")?.[1];
    const hinted = document.generation?.target_town_hall_level || document.layout?.town_hall_level || Number(linked || named);
    const th = hinted >= 1 && hinted <= 19 ? hinted : Number(byId("catalog-th").value) || 19;
    uploaded = { id: "local-file", document, name: file.name, th, origin:"imported" };
    populateLevels(Array.from({ length: 19 }, (_, i) => i + 1), th);
    byId("file-label").textContent = file.name;
    byId("layout-tags").hidden = true;
    const generation = document.generation;
    if (generation) {
      const { from, to } = generation.progression_range ?? {};
      preferredProgressionRange = Number.isInteger(from) && Number.isInteger(to) && 1 <= from && from <= to
        ? { from, to } : {};
      const previous = Object.hasOwn(legacyProgress, generation.mode) ? legacyProgress[generation.mode] : undefined;
      if (generation.mode === "minimum") preferredProgressionRange = { from: 1, to: th };
      const progress = previous ?? generation.progress_percent;
      if (Number.isFinite(progress)) byId("progress").value = progress;
      const wallProgress = generation.wall_progress_percent ?? progress;
      if (Number.isFinite(wallProgress)) byId("wall-progress").value = wallProgress;
      byId("building-order").value = generation.building_upgrade_order ?? "random";
      byId("wall-order").value = generation.wall_upgrade_order ?? "center-out-compartments";
      if (Number.isSafeInteger(generation.seed)) byId("seed").value = generation.seed;
      chargeLevel = [1, 2].includes(generation.supercharge_level) ? generation.supercharge_level : 0;
    }
    loadScene(true);
  } catch (error) {
    message(t("import_failed", { detail: error instanceof SyntaxError ? t("invalid_json") : error.message }), true);
  }
}

function updateProgression() {
  const available = Number(progressionTo.value) >= 18;
  byId("supercharge-field").hidden = !available;
  byId("help-supercharge").hidden = !available || chargeLevel === 0;
  for (const slider of progressSliders) byId(`${slider.id}-value`).value = t("percent", { value: slider.value });
  byId("level-summary").textContent = t("level_summary", {
    buildings:byId("progress-value").value, walls:byId("wall-progress-value").value
  });
  for (const button of chargeButtons) button.setAttribute("aria-pressed", Number(button.dataset.charge) === chargeLevel);
}

function zoom(factor, x = screen.width / 2, y = screen.height / 2) {
  if (!scene) return;
  const previous = camera.scale;
  camera.scale = Math.min(camera.fit * 7, Math.max(camera.fit * 0.45, previous * factor));
  camera.x = x - (x - camera.x) * camera.scale / previous;
  camera.y = y - (y - camera.y) * camera.scale / previous;
  updateBoardHover();
  renderSoon();
}

canvas.addEventListener("wheel", event => {
  event.preventDefault();
  const { x, y } = canvasPoint(event);
  hoveredPointer = { clientX: event.clientX, clientY: event.clientY };
  zoom(Math.exp(-Math.max(-180, Math.min(180, event.deltaY)) * 0.003), x, y);
}, { passive: false });

function deploymentHold(phase, tile = null) {
  return !document.dispatchEvent(new CustomEvent("village-deployment-hold", {
    detail: { phase, tile },
    cancelable: phase === "start",
  }));
}

canvas.addEventListener("pointerdown", event => {
  if (event.button !== 0) return;
  const { x, y } = canvasPoint(event);
  canvas.setPointerCapture(event.pointerId);
  const tile = event.pointerType === "mouse" && pointers.size === 0 && deploymentMode === "unit"
    ? deploymentTile(villagePoint(x, y)) : null;
  const held = Boolean(tile && deploymentHold("start", tile));
  if (held) event.preventDefault();
  pointers.set(event.pointerId, { x, y, startX: x, startY: y, dragged: false, held });
  if (pointers.size > 1) {
    for (const pointer of pointers.values()) {
      if (pointer.held) deploymentHold("stop");
      pointer.dragged = true;
    }
  }
  canvas.toggleAttribute("data-dragging", pointers.size > 1);
  trackPointer(event);
});

function trackPointer(event) {
  hoveredPointer = event.pointerType === "touch" ? null : { clientX: event.clientX, clientY: event.clientY };
  updateBoardHover();
}

canvas.addEventListener("pointerenter", trackPointer);
canvas.addEventListener("pointermove", event => {
  const pointer = pointers.get(event.pointerId);
  if (!pointer) {
    trackPointer(event);
    return;
  }
  const { x, y } = canvasPoint(event);
  if (pointer.held) {
    const tile = x >= 0 && x < screen.width && y >= 0 && y < screen.height
      ? deploymentTile(villagePoint(x, y)) : null;
    deploymentHold(tile ? "move" : "stop", tile);
    trackPointer(event);
    return;
  }
  if (pointers.size === 1) {
    const fromX = pointer.dragged ? pointer.x : pointer.startX;
    const fromY = pointer.dragged ? pointer.y : pointer.startY;
    if (pointer.dragged || Math.hypot(x - fromX, y - fromY) >= dragThreshold) {
      camera.x += x - fromX;
      camera.y += y - fromY;
      pointer.dragged = true;
    }
  } else {
    const other = [...pointers.entries()].find(([id]) => id !== event.pointerId)[1];
    const old = Math.hypot(pointer.x - other.x, pointer.y - other.y);
    const next = Math.hypot(x - other.x, y - other.y);
    if (old > 1) zoom(next / old, (x + other.x) / 2, (y + other.y) / 2);
  }
  pointer.x = x;
  pointer.y = y;
  canvas.toggleAttribute("data-dragging", pointer.dragged);
  trackPointer(event);
  if (pointer.dragged) renderSoon();
});
canvas.addEventListener("pointerup", event => {
  const pointer = pointers.get(event.pointerId);
  const { x, y } = canvasPoint(event);
  pointers.delete(event.pointerId);
  canvas.toggleAttribute("data-dragging", [...pointers.values()].some(entry => entry.dragged));
  if (pointer?.held) deploymentHold("stop");
  else if (pointer && !pointer.dragged && Math.hypot(x - pointer.startX, y - pointer.startY) < dragThreshold) selectAt(x, y);
  trackPointer(event);
});
function clearBoardHover() {
  hoveredPointer = null;
  updateBoardHover();
}

for (const type of ["pointercancel", "lostpointercapture"]) {
  canvas.addEventListener(type, event => {
    if (pointers.get(event.pointerId)?.held) deploymentHold("stop");
    if (!pointers.delete(event.pointerId)) return;
    canvas.toggleAttribute("data-dragging", [...pointers.values()].some(entry => entry.dragged));
    clearBoardHover();
  });
}
canvas.addEventListener("pointerleave", clearBoardHover);
canvas.addEventListener("blur", clearAim);
canvas.addEventListener("keydown", event => {
  if (deploymentMode && scene && !event.altKey && !event.ctrlKey && !event.metaKey) {
    const moves = {ArrowUp:[0,-1], ArrowRight:[1,0], ArrowDown:[0,1], ArrowLeft:[-1,0]};
    if (event.key === "Escape") {
      event.preventDefault();
      document.dispatchEvent(new Event("cancel-deployment"));
      return;
    }
    if (moves[event.key] && !event.shiftKey) {
      event.preventDefault();
      const {left,top,right,bottom} = scene.board;
      const [dx,dy] = moves[event.key];
      const start = keyTarget ?? hoveredTile ?? {x:Math.floor((left+right)/2),y:bottom-1};
      const gx = Math.min(right-1,Math.max(left,start.x+dx));
      const gy = Math.min(bottom-1,Math.max(top,start.y+dy));
      clearRefusal();
      keyTarget = deploymentTile({gx,gy});
      if (!keyTarget) return;
      byId("aim-status").textContent = t("aim_tile",{x:gx,y:gy,
        state:t(deploymentMode==="spell" || keyTarget.deployable ? "deployable" : "blocked")});
      updateSpellCursor(keyTarget);
      renderSoon();
      return;
    }
    if (event.key === "Enter" && keyTarget) {
      event.preventDefault();
      if (!event.repeat) document.dispatchEvent(new CustomEvent("village-deployment-tile",{detail:keyTarget,cancelable:true}));
      return;
    }
  }
  const pans = { ArrowLeft: [28, 0], ArrowRight: [-28, 0], ArrowUp: [0, 28], ArrowDown: [0, -28] };
  if (pans[event.key]) {
    event.preventDefault();
    camera.x += pans[event.key][0];
    camera.y += pans[event.key][1];
    updateBoardHover();
    renderSoon();
  } else if (["+", "=", "-", "0"].includes(event.key)) {
    clearSpellCursor();
    if (event.key === "0") fit();
    else zoom(event.key === "-" ? 1 / 1.2 : 1.2);
  }
});
byId("catalog-th").addEventListener("change", () => { if (!uploaded) populatePlans(); loadScene(true); });
function updateLayoutArrows() {
  byId("previous-plan").disabled = !!uploaded || planIndex <= 0;
  byId("next-plan").disabled = !!uploaded || planIndex < 0 || planIndex >= levelPlans.length - 1;
}
for (const [id, step] of [["previous-plan", -1], ["next-plan", 1]]) {
  byId(id).addEventListener("click", () => {
    planIndex += step;
    updateLayoutArrows();
    loadScene(true);
  });
}
const browseCatalogue=setupCatalogue({
  getCatalogue:getVillageCatalogue,
  getHomePlans:()=>catalogue,
  onSort() { if (!uploaded) populatePlans(currentLayout()?.id); },
  openHome(entry) {
    uploaded=null;
    byId("file-label").textContent=t("import_layout");
    if(!catalogue.length) { loadCatalogue(entry.id); return; }
    populateLevels(catalogue.map(row=>row.th),entry.th);
    populatePlans(entry.id);
    loadScene(true);
  },
  openPlan(entry) { visitPublicPlan(entry.project.kind,entry.id); },
});
byId("layout-select").onclick=byId("catalogue").onclick=()=>
  browseCatalogue("home",uploaded?null:currentLayout()?.id);
byId("file-input").addEventListener("change", event => { importFile(event.target.files[0]); event.target.value = ""; });
const sidePanels = ["village", "inference"].map(name => ({ name, button: byId(`toggle-${name}`), panel: byId(`${name}-panel`) }));
const panelBackdrop = byId("dismiss-panel");
installDisplayMenu();
const panelKey = "playground.panels.home";
let desktopPanels, villageBeforeCombat;
try {
  const stored = JSON.parse(localStorage.getItem(panelKey));
  if (Array.isArray(stored) && stored.length === 2 && stored.every(v => typeof v === "boolean")) desktopPanels = stored;
} catch {}
export function setBattlePhase(phase) {
  if (document.body.dataset.phase === phase) return;
  document.body.dataset.phase = phase;
  requestAnimationFrame(resize);
  if (compactPanels.matches) return;
  if (phase === "battle") {
    villageBeforeCombat ??= !sidePanels[0].panel.hidden;
    showPanel(sidePanels[0], false);
  } else if (phase !== "result" && villageBeforeCombat != null) {
    showPanel(sidePanels[0], villageBeforeCombat);
    villageBeforeCombat = null;
  }
}

function showPanel(side, open) {
  const returnFocus = !open && (side.panel.contains(document.activeElement) || document.activeElement === panelBackdrop);
  side.panel.hidden = !open;
  if (returnFocus) side.button.focus({ preventScroll: true });
  side.button.setAttribute("aria-expanded", String(open));
  const label = t(`${open ? "collapse" : "expand"}_${side.name}`);
  side.button.setAttribute("aria-label", label);
  side.button.title = label;
  panelBackdrop.hidden = !compactPanels.matches || !open;
  if (compactPanels.matches && open) (side.name==="village"?side.button:byId("close-inference")).focus({preventScroll:true});
}

function adaptPanels() {
  if (compactPanels.matches) {
    desktopPanels ??= sidePanels.map(side => !side.panel.hidden);
    for (const side of sidePanels) showPanel(side, false);
  } else if (desktopPanels) {
    sidePanels.forEach((side, index) => showPanel(side, desktopPanels[index]));
  }
  document.dispatchEvent(new Event("village-panels-changed"));
}

for (const side of sidePanels) {
  side.button.addEventListener("click", () => {
    const opening = side.panel.hidden;
    if (opening && compactPanels.matches) {
      for (const other of sidePanels) if (other !== side) showPanel(other, false);
    }
    showPanel(side, opening);
    if (!compactPanels.matches) {
      if (side.name === "village") villageBeforeCombat = null;
      desktopPanels = [villageBeforeCombat ?? !sidePanels[0].panel.hidden,!sidePanels[1].panel.hidden];
      try { localStorage.setItem(panelKey, JSON.stringify(desktopPanels)); } catch {}
    }
    document.dispatchEvent(new Event("village-panels-changed"));
  });
}
compactPanels.addEventListener("change", adaptPanels);
byId("close-inference").addEventListener("click", () => byId("toggle-inference").click());
panelBackdrop.addEventListener("click", () => sidePanels.find(side => !side.panel.hidden)?.button.click());
adaptPanels();
document.addEventListener("keydown", event => {
  if (!compactPanels.matches) return;
  const open = sidePanels.find(side => !side.panel.hidden);
  if (open) handleDrawerKey(event,open.panel,open.button);
});
byId("refresh").addEventListener("click", ()=>loadCatalogue());
byId("view-iso").addEventListener("click", () => setView("iso"));
byId("view-plan").addEventListener("click", () => setView("plan"));
for (const [select, bound] of [[progressionFrom, "from"], [progressionTo, "to"]]) {
  select.addEventListener("change", () => {
    preferredProgressionRange[bound] = Number(select.value);
    loadScene();
  });
}
for (const id of ["building-order", "wall-order"]) {
  byId(id).addEventListener("change", () => loadScene());
}
for (const button of chargeButtons) {
  button.addEventListener("click", () => {
    chargeLevel = Number(button.dataset.charge);
    loadScene();
  });
}
for (const slider of progressSliders) {
  slider.addEventListener("input", () => {
    updateProgression();
    clearTimeout(timer);
    timer = setTimeout(loadScene, 140);
  });
}
byId("seed").addEventListener("change", () => loadScene());
byId("clear-selection").addEventListener("click", () => inspect(null));
byId("show-grid").addEventListener("change", invalidateWorld);
document.addEventListener("playground-surface", () => {
  terrain = undefined;
  invalidateWorld();
});
byId("show-defense-debug").addEventListener("change", updateDefenseDebug);
byId("deployment-legend").hidden = !byId("show-deployment").checked;
document.addEventListener("playground-labels", renderSoon);
document.addEventListener("village-defense-changed", () => {
  updateDefenseVisuals();
  updateDefenseDebug();
  const item = scene?.objects.find(entry => entry.id === selected);
  if (item) inspect(item);
});
byId("show-deployment").addEventListener("change", event => {
  zoneDismissed = !event.target.checked;
  refreshZone();
});
byId("show-traps").addEventListener("change", () => {
  if (!byId("show-traps").checked && scene?.objects.find(o => o.id === selected)?.kind === "trap") inspect(null);
  invalidateWorld();
});
byId("zoom-in").addEventListener("click", () => zoom(1.25));
byId("zoom-out").addEventListener("click", () => zoom(0.8));
byId("fit").addEventListener("click", () => fit());
viewport.addEventListener("dragover", event => { event.preventDefault(); viewport.classList.add("drag-over"); });
viewport.addEventListener("dragleave", () => viewport.classList.remove("drag-over"));
viewport.addEventListener("drop", event => {
  event.preventDefault();
  viewport.classList.remove("drag-over");
  importFile(event.dataTransfer.files[0]);
});
const resizeMap = new ResizeObserver(resize);
for (const node of [canvas,mapToolbar,footer]) resizeMap.observe(node);
document.fonts.ready.then(invalidateWorld);
updateProgression();
const pageLanguage = document.documentElement.lang;
const previewOnly = document.documentElement.hasAttribute("data-preview");

function updatePreviewLink() {
  const url = new URL("/", location.origin);
  url.searchParams.set("layout", scene.defenseKey);
  if (viewMode === "plan") url.searchParams.set("view", "plan");
  if (new URLSearchParams(location.search).has("lang")) url.searchParams.set("lang", pageLanguage);
  if (url.href !== location.href) history.replaceState(null, "", url);
}

function updateSource(layout) {
  const source = scene.recorded ? "recording" : layout.origin ?? "catalogue";
  showSource(source);
  const tags = byId("layout-tags");
  tags.textContent = source === "catalogue" ? [t("editor_catalogue"), t("town_hall_short",{level:layout.th}), layout.tags].filter(Boolean).join(" · ") : t("ve_" + source);
  tags.hidden = !tags.textContent;
  if (scene.recorded) return;
  if (previewOnly) return updatePreviewLink();

  const url = new URL(location.href);
  const editor = new URL("/village-editor", location.origin);
  editor.searchParams.set("lang", pageLanguage);
  url.searchParams.delete("village");
  url.searchParams.delete("saved");
  if (layout.savedId) url.searchParams.set("saved", layout.savedId);
  if (layout.fromEditor) {
    url.searchParams.set("village", "editor");
    editor.searchParams.set("import", "1");
  } else if (layout.savedId) {
    editor.searchParams.set("saved", layout.savedId);
  }
  byId("mode-villages").href = editor.href;
  // Offer a copy without writing over an editor draft.
  if (!scene.recorded && !document.documentElement.hasAttribute("data-replay-stage")) {
    try { sessionStorage.setItem("playground.lastHome", JSON.stringify(currentProject())); } catch {}
  }
  const army = new URL(byId("edit-army").href);
  if (layout.savedId && !layout.fromEditor) army.searchParams.set("saved", layout.savedId);
  else army.searchParams.delete("saved");
  byId("edit-army").href = byId("mode-army").href = army.href;
  if (url.href !== location.href) history.replaceState(null, "", url);
}

function visitEditor(kind, project) {
  const query = new URLSearchParams({lang:pageLanguage, type:kind});
  if (project) {
    try { sessionStorage.setItem(TRANSFER, JSON.stringify(project)); }
    catch { message(t("ve_storage"), true); return; }
    query.set("import", "1");
  }
  location.assign("/village-editor?" + query);
}
function visitPublicPlan(kind,id) {
  location.assign("/village-editor?"+new URLSearchParams({lang:pageLanguage,type:kind,play:"1",plan:id}));
}
if (!previewOnly) setupVillagePicker();
byId("village-type").addEventListener("change", event => {
  const kind = event.target.value;
  event.target.value = "home";
  if(kind!=="home") {
    if(!uploaded && !scene?.recorded) visitPublicPlan(kind,"latest");
    else location.assign("/village-editor?"+new URLSearchParams({lang:pageLanguage,type:kind,play:"1"}));
  }
});
function setFileActions(enabled) {
  for (const id of ["save", "export", "edit-layout"]) byId(id).disabled = !enabled;
}
function currentProject() {
  return uploaded?.document?.format === EDITOR_FORMAT
    ? uploaded.document : projectFromScene(scene, byId("view-title").textContent);
}
let noticeTimer;
function fileNotice(text, error = false) {
  const el = byId("file-notice");
  el.removeAttribute("data-placement");
  el.textContent = text;
  el.hidden = false;
  el.classList.toggle("error", error);
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { el.hidden = true; }, 3200);
}
setFileActions(false);
function newVillage() {
  location.assign("/village-editor?" + new URLSearchParams({lang:pageLanguage, dialog:"new"}));
}
let villageCatalogue;
function getVillageCatalogue() {
  villageCatalogue ??= api("/api/village-catalogue").then(response=>{
    if (!response.ok) throw Error(t("ve_error"));
    return response.json();
  }).catch(error=>{ villageCatalogue=null; throw error; });
  return villageCatalogue;
}
byId("library").onclick=setupLibrary({
  getCatalogue:getVillageCatalogue,
  reportError:key=>fileNotice(t("ve_"+key),true),
  newProject:newVillage, importFile,
  openProject(project,index,id) {
    if(!id) return visitEditor(project.kind,project);
    if(project.kind==="home") openEditorHome(project,"library",id);
    else location.assign("/village-editor?"+new URLSearchParams({lang:pageLanguage,type:project.kind,saved:id,play:"1"}));
  },
  onDelete(id) {
    if(uploaded?.savedId!==id) return;
    delete uploaded.savedId;
    uploaded.origin="draft";
    if (!scene?.recorded) updateSource(uploaded);
  },
});
byId("edit-layout").addEventListener("click", () => {
  if(uploaded?.savedId) location.assign(byId("mode-villages").href);
  else visitEditor("home", currentProject());
});
for (const action of ["export", "save"]) {
  byId(action).addEventListener("click", async () => {
    const project = currentProject();
    let clean;
    try {
      const response = await api("/api/village-catalogue");
      if (!response.ok) throw Error();
      clean = readProject(project, await response.json());
    } catch { fileNotice(t("ve_invalid"), true); return; }
    if (action === "export") return exportProject(clean);
    try {
      // Snapshot the displayed levels without changing an open editor draft.
      saveProject(clean);
      fileNotice(t("ve_saved_copy"));
    } catch { fileNotice(t("ve_storage"), true); }
  });
}

function openEditorHome(project, origin="draft", savedId=null, fromEditor=false) {
  if (project?.format !== EDITOR_FORMAT || project.kind !== "home") throw Error(t("ve_invalid"));
  const th = project.boards?.[0]?.items?.find(p => p.key === "Town Hall")?.level;
  if (!Number.isInteger(th) || typeof project.name !== "string") throw Error(t("ve_invalid"));
  uploaded = {id:"local-file", document:project, name:project.name, th, origin, savedId, fromEditor};
  byId("file-label").textContent=t("import_layout");
  populateLevels([th], th);
  byId("layout-tags").hidden = true;
  return loadScene(true);
}
async function startVillage() {
  const query = new URLSearchParams(location.search);
  const requested=query.get("layout");
  if (previewOnly) {
    if (query.get("view") === "plan") setView("plan");
    return loadCatalogue(requested);
  }
  if(requested) {
    query.delete("layout");
    history.replaceState(null,"","/?"+query);
  }
  const dialog=query.get("dialog");
  if (dialog === "library" || dialog === "catalogue") {
    query.delete("dialog");
    history.replaceState(null, "", "/?" + query);
    if(dialog==="library") byId(dialog).click();
  }
  const savedId = query.get("saved");
  const fromEditor = query.get("village") === "editor";
  if (fromEditor || savedId) {
    try {
      const project = fromEditor
        ? JSON.parse(sessionStorage.getItem(TRANSFER))
        : JSON.parse(localStorage.getItem(SAVE_PREFIX + savedId))?.doc;
      const clean = readProject(project, await getVillageCatalogue());
      await openEditorHome(clean, savedId ? "library" : "draft", savedId, fromEditor);
      if(dialog==="catalogue") byId(dialog).click();
      return;
    } catch { fileNotice(t("ve_invalid"), true); }
  }
  await loadCatalogue(requested);
  if(dialog==="catalogue") byId(dialog).click();
}
export const initialVillage = document.documentElement.hasAttribute("data-replay-stage") ? Promise.resolve() : startVillage();
