import { api, locale, t } from "./i18n.js";
import { defenseOrigin, defenseValue, inspectDefense, setDefenseScene } from "./defense-profile.js";
import { isometricOrder, wallPoses } from "./village-depth.js";

const byId = id => document.getElementById(id);
const canvas = byId("board");
const screenContext = canvas.getContext("2d");
const canvasFont = getComputedStyle(canvas).fontFamily;
const worldCanvas = document.createElement("canvas");
const worldContext = worldCanvas.getContext("2d");
let ctx = screenContext;
const viewport = byId("viewport");
const mapToolbar = viewport.querySelector(".map-toolbar");
const footer = viewport.querySelector(".viewport-footer");
export const compactPanels = matchMedia("(max-width: 770px)");
const halfTile = { x: 24, y: 18 };
const planTile = 48;
const planPalette = {
  town: { label: t("town_hall"), color: "#e8b96e" },
  defense: { label: t("defenses"), color: "#9bb8c8" },
  resource: { label: t("resources"), color: "#bdd395" },
  wall: { label: t("walls"), color: "#d1cdb3" },
  trap: { label: t("traps"), color: "#e9a18d" },
  other: { label: t("other"), color: "#a8a4bf" },
};
// Visible width as a fraction of the footprint diamond and vertical offset
// in half-tiles. Measured from the TH18 #59 reference and the archive sprites.
const spriteProfiles = new Map([
  ["Town Hall", { width: .94, front: .10 }],
  ["Army Camp", { width: .73, front: -.40 }],
  ["Gold Mine", { width: .70, front: -.55 }],
  ["Clan Castle", { width: .86, front: 0 }],
  ["Elixir Storage", { width: .83, front: -.12 }],
  ["Laboratory", { width: .81, front: -.52 }],
  ["Air Defense", { width: .63, front: -1 }],
  ["Air Sweeper", { width: .78, front: 0 }],
  ["X-Bow", { width: .70, front: -.55 }],
  ["Multi Archer Tower", { width: .74, front: -.27 }],
  ["Multi Gear Tower", { width: .81, front: -.48 }],
  ["Monolith", { width: .78, front: -.45 }],
  ["Firespitter", { width: .76, front: -.38 }],
  ["Revenge Tower", { width: .58, front: -.9 }],
  ["Air Bomb", { width: 1.10, front: 0 }],
  ["Seeking Air Mine", { width: 1.02, front: 0 }],
]);
const camera = { x: 0, y: 0, scale: 1, fit: 1 };
const pointers = new Map();
const images = new Map();
const groundPatterns = new Map();
const fillingModes = new Set(["minimum", "progress", "supercharge"]);
const legacyProgress = { max: 100, low: 0, "in-between": 50 };
const progressSliders = [byId("progress"), byId("wall-progress")];
const progressionFrom = byId("progression-from");
const progressionTo = byId("progression-to");
const chargeButtons = byId("supercharge-field").querySelectorAll("[data-charge]");
const layoutSortButton = byId("layout-sort");
const layoutSorts = [
  { field: "rating", icon: "m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-2.9-5.6 2.9 1.1-6.2L3 9.6l6.2-.9z" },
  { field: "votes", icon: "M5 11h14l2 3v6H3v-6l2-3Zm-2 3h18M9 6l2 2 4-4" },
  { field: "views", icon: "M2 12s4-6.5 10-6.5S22 12 22 12s-4 6.5-10 6.5S2 12 2 12Zm10-3a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z" },
];
let layoutSortIndex = -1;
let chargeLevel = 1;
let preferredProgressionRange = {};
let catalogue = [];
let uploaded = null;
let scene = null;
let villageBeforeRecording = null;
let placements = new Map();
let replayInput = null;
let configurablePlacements = [];
const replayHealth = new Map();
const damagedPlacements = new Set();
const replayDestroyed = new Set();
let replaySpent = new Set();
let replayDefenseSprites = new Map();
let replayDeployments = [];
let plannedDeployments = [];
let deployment = null;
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
  const padding = Math.min(115, screen.width * 0.13);
  const verticalPadding = viewMode === "plan" ? 116 : 89;
  let visibleTop = verticalPadding / 2;
  let visibleBottom = screen.height - visibleTop;
  if (compactPanels.matches) {
    const legendSpace = byId("deployment-legend").hidden ? 24 : 0;
    visibleTop = mapToolbar.offsetTop + mapToolbar.offsetHeight + legendSpace + 8;
    visibleBottom = footer.offsetTop - 8;
  }
  const visibleHeight = Math.max(screen.height / 3, visibleBottom - visibleTop);
  camera.fit = Math.min((screen.width - padding) / (maxX - minX), visibleHeight / (maxY - minY));
  camera.scale = camera.fit * (anchor?.zoom ?? 1);
  camera.x = screen.width / 2 - (anchor?.x ?? (maxX + minX) / 2) * camera.scale;
  const centerY = anchor ? screen.height / 2 : (visibleTop + visibleBottom) / 2;
  camera.y = centerY - (anchor?.y ?? (maxY + minY) / 2) * camera.scale;
  renderSoon();
}

function resize() {
  const { width, height } = canvas.getBoundingClientRect();
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  if (width === screen.width && height === screen.height && ratio === screen.ratio) return;
  const anchor = screen.width && screen.height ? {
    x: (screen.width / 2 - camera.x) / camera.scale,
    y: (screen.height / 2 - camera.y) / camera.scale,
    zoom: camera.scale / camera.fit,
  } : null;
  screen = { width, height, ratio };
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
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

function lawnGrain() {
  if (grassGrain) return grassGrain;
  const tile = document.createElement("canvas");
  tile.width = tile.height = 96;
  const surface = tile.getContext("2d");
  const grain = surface.createImageData(tile.width, tile.height);
  let seed = 79871;
  for (let i = 0; i < grain.data.length; i += 4) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const light = (seed >>> 30) >= 2;
    grain.data[i] = light ? 233 : 56;
    grain.data[i + 1] = light ? 232 : 70;
    grain.data[i + 2] = light ? 165 : 30;
    grain.data[i + 3] = 4 + ((seed >>> 24) & 19);
  }
  surface.putImageData(grain, 0, 0);
  grassGrain = worldContext.createPattern(tile, "repeat");
  return grassGrain;
}

function lawnTiles(rim) {
  const key = `${viewMode}:${rim}`;
  if (!groundPatterns.has(key)) {
    const tile = document.createElement("canvas");
    tile.width = tile.height = 2 * planTile;
    const surface = tile.getContext("2d");
    const [light, dark] = rim ? ["#b2c564", "#a9bc59"] : ["#9db44d", "#94a947"];
    surface.fillStyle = dark;
    surface.fillRect(0, 0, tile.width, tile.height);
    surface.fillStyle = light;
    surface.fillRect(0, 0, planTile, planTile);
    surface.fillRect(planTile, planTile, planTile, planTile);
    const pattern = worldContext.createPattern(tile, "repeat");
    if (viewMode === "iso") {
      const x = halfTile.x / planTile;
      const y = halfTile.y / planTile;
      pattern.setTransform(new DOMMatrix([x, y, -x, y, 0, 0]));
    }
    groundPatterns.set(key, pattern);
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
  ctx.stroke();
}

function drawGround() {
  const { left, top, right, bottom } = scene.board;
  const corners = quad(left, top, right - left, bottom - top);
  if (viewMode === "iso") {
    const lower = corners.map(p => ({ x: p.x, y: p.y + 18 }));
    ctx.save();
    ctx.shadowColor = "#111418b8";
    ctx.shadowBlur = 22;
    polygon(lower);
    ctx.fillStyle = "#43412e";
    ctx.fill();
    ctx.restore();
    polygon([corners[1], corners[2], lower[2], lower[1]]);
    ctx.fillStyle = "#777147";
    ctx.fill();
    polygon([corners[2], corners[3], lower[3], lower[2]]);
    ctx.fillStyle = "#514f37";
    ctx.fill();
  }
  const play = scene.playArea;
  const grid = byId("show-grid").checked;
  polygon(corners);
  ctx.fillStyle = lawnTiles(Boolean(play));
  ctx.fill();
  if (play) {
    polygon(quad(play.left, play.top, play.right - play.left, play.bottom - play.top));
    ctx.fillStyle = lawnTiles(false);
    ctx.fill();
  }
  polygon(corners);
  ctx.fillStyle = lawnGrain();
  ctx.fill();
  ctx.lineWidth = 1 / camera.fit;
  ctx.strokeStyle = "#d9e78f";
  ctx.stroke();
  if (byId("show-deployment").checked) drawDeployment(corners);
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
    ctx.strokeStyle = "#40551c55";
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
          record.state = record.sprite ? "ready" : "missing";
          resolve();
        };
        image.onerror = () => { record.state = "missing"; resolve(); };
        image.src = url;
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
  ctx.fillStyle = "#718479";
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = "#c4ccae";
  ctx.stroke();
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

function drawFootprint(item, destroyed) {
  polygon(quad(item.x, item.y, item.width ?? 1, item.height ?? 1));
  ctx.fillStyle = destroyed ? "#352c2585" : item.kind === "trap" ? "#b768211a" : "#35481a21";
  ctx.fill();
}

function drawIsometricItem(item) {
  const width = item.width ?? 1;
  const height = item.height ?? 1;
  const corners = quad(item.x, item.y, width, height);
  const center = iso(item.x + width / 2, item.y + height / 2);
  const wall = activeWallSprites.get(item.id);
  const wallImage = spriteImage(wall?.url);
  if (wallImage) {
    // The exported tiles share an origin above the surface of the village.
    paintPlacement(item, wallImage, center.x + wall.x, center.y + wall.y - 20, wallImage.width, wallImage.height);
    return;
  }
  const image = placementImage(item);
  if (!image) {
    drawMarker(item, corners, center);
    return;
  }
  const profile = spriteProfiles.get(item.name);
  const visibleWidth = profile?.width ?? (item.kind === "wall" ? .74 : item.kind === "trap" ? 1 : .76);
  const front = profile?.front ?? (item.kind === "building" ? -.25 : 0);
  const footprint = width + height;
  const scale = Math.min(footprint * halfTile.x * visibleWidth / image.width,
    (footprint * halfTile.y + 2 * halfTile.x) / image.height);
  const spriteWidth = image.width * scale;
  const spriteHeight = image.height * scale;
  const x = center.x - spriteWidth / 2;
  const y = corners[2].y - spriteHeight + front * halfTile.y;
  paintPlacement(item, image, x, y, spriteWidth, spriteHeight);
}

function paintPlacement(item, image, x, y, width, height) {
  ctx.drawImage(image.image, image.left, image.top, image.width, image.height, x, y, width, height);
  hitBoxes.set(item.id, { x, y, width, height, image });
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
    ctx.drawImage(image.image, image.left, image.top, image.width, image.height,
      center.x - width / 2, center.y - height / 2, width, height);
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
  const color = planPalette[category].color;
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
    const words = (item.name ?? "?").split(/[\s-]+/);
    const label = category === "town" ? t("town_hall_abbreviation") :
      (words.length === 1 ? words[0].slice(0, 3) : words.map(word => word[0]).join("").slice(0, 3)).toUpperCase();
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

function renderWorld() {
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
  worldContext.clearRect(0, 0, pixelsX, pixelsY);
  worldContext.setTransform(density, 0, 0, density, -left * density, -top * density);
  ctx = worldContext;
  try {
    drawGround();
    hitBoxes = new Map();
    const traps = byId("show-traps").checked;
    const showingDeployment = byId("show-deployment").checked;
    const paint = isometric ? drawIsometricItem : drawPlanItem;
    const visible = item => item.kind !== "trap" || (traps && (!replaySpent.has(item.id) || replayDefenseSprites.has(item.id)));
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
        paint(item);
      }
    }
  } finally {
    ctx = screenContext;
  }
  return { left, top, right, bottom, density };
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
  for (const id of damagedPlacements) {
    if (replayDestroyed.has(id)) continue;
    const item = placements.get(id);
    if (!item) continue;
    const health = replayHealth.get(id);
    const point = project(item.x + (item.width ?? 1) / 2, item.y + (item.height ?? 1) / 2);
    const width = 26 / scale;
    const height = 4 / scale;
    const top = point.y - (viewMode === "iso" ? 29 : 14) / scale;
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
let replayDefenses = [];
let spellPreview;
let spellCursor;
const AIR_SWEEPER_PROJECTILE = 6_000_076;
const HIDDEN_TESLA = 1_000_019;
const DEFENDING_BUILDER = 4_000_088;
const SPELL_COLORS = new Map([
  [26_000_000, "#c2d0ff"], [26_000_001, "#f6d280"], [26_000_002, "#ed8cf4"],
  [26_000_003, "#bcf565"], [26_000_005, "#9de9ff"], [26_000_009, "#ffa967"],
  [26_000_010, "#f4b77a"], [26_000_035, "#a9eedb"], [26_000_070, "#aee883"],
]);

function drawReplayActors() {
  const { rows, positions, health, portraits } = replayActors;
  const unit = 1 / camera.scale;
  for (const [, type, x, y, hp, maximum] of rows) {
    if (maximum > 0 && hp === 0) continue;
    const point = project(x / 512, y / 512);
    const hero = type >= 28_000_000 && type < 29_000_000;
    const size = (hero ? 24 : type === DEFENDING_BUILDER ? 22 : 18) * unit;
    if (positions) {
      const url = portraits.get(type);
      const image = url && spriteImage(url);
      ctx.beginPath();
      ctx.ellipse(point.x, point.y, size * .5, size * .25, 0, 0, 2 * Math.PI);
      ctx.fillStyle = "#182020b8";
      ctx.fill();
      if (hero) {
        ctx.strokeStyle = "#ffe2a1";
        ctx.lineWidth = 1.5 * unit;
        ctx.stroke();
      }
      if (image) {
        const ratio = size / Math.max(image.width, image.height);
        const width = image.width * ratio;
        const height = image.height * ratio;
        ctx.drawImage(image.image, image.left, image.top, image.width, image.height,
          point.x - width / 2, point.y - height, width, height);
      } else {
        ctx.beginPath();
        ctx.arc(point.x, point.y - size * .35, size * .25, 0, 2 * Math.PI);
        ctx.fillStyle = hero ? "#ffd077" : "#d8e6e8";
        ctx.fill();
      }
    }
    if (health && maximum > 0 && hp >= 0) {
      const width = (hero ? 26 : 20) * unit;
      const height = 3 * unit;
      const top = point.y - (positions ? size + 4 * unit : 6 * unit);
      const fraction = Math.min(1, hp / maximum);
      ctx.fillStyle = "#22262ccc";
      ctx.fillRect(point.x - width / 2 - unit, top - unit, width + 2 * unit, height + 2 * unit);
      ctx.fillStyle = fraction < .3 ? "#ff877d" : "#8edba3";
      ctx.fillRect(point.x - width / 2, top, width * fraction, height);
    }
  }
}

function drawReplayProjectiles() {
  const pixel = 1 / camera.scale;
  ctx.lineCap = "round";
  for (const [, type, x, y, dx, dy] of replayProjectiles) {
    const point = project(x / 512, y / 512);
    const lift = viewMode === "plan" ? 0 : 4 * pixel;
    if (dx || dy) {
      const previous = project((x - dx) / 512, (y - dy) / 512);
      const distance = Math.hypot(previous.x - point.x, previous.y - point.y);
      if (distance > 0) {
        if (type === AIR_SWEEPER_PROJECTILE) {
          drawAirWave(point.x, point.y - lift, (point.x - previous.x) / distance, (point.y - previous.y) / distance, pixel);
          continue;
        }
        const fraction = Math.min(1, 10 * pixel / distance);
        ctx.beginPath();
        ctx.moveTo(point.x + (previous.x - point.x) * fraction, point.y - lift + (previous.y - point.y) * fraction);
        ctx.lineTo(point.x, point.y - lift);
        ctx.strokeStyle = "#f99549";
        ctx.lineWidth = 2 * pixel;
        ctx.stroke();
      }
    }
    ctx.beginPath();
    ctx.arc(point.x, point.y - lift, 2 * pixel, 0, 2 * Math.PI);
    ctx.fillStyle = type === AIR_SWEEPER_PROJECTILE ? "#d8f6ff" : "#fff0bb";
    ctx.fill();
  }
}

function drawAirWave(x, y, dx, dy, pixel) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.atan2(dy, dx));
  ctx.lineWidth = 2 * pixel;
  ctx.strokeStyle = "#d8f6ff";
  ctx.beginPath();
  ctx.moveTo(-5 * pixel, -13 * pixel);
  ctx.quadraticCurveTo(8 * pixel, 0, -5 * pixel, 13 * pixel);
  ctx.stroke();
  ctx.strokeStyle = "#93d3e2aa";
  ctx.beginPath();
  ctx.moveTo(-10 * pixel, -10 * pixel);
  ctx.quadraticCurveTo(-1 * pixel, 0, -10 * pixel, 10 * pixel);
  ctx.stroke();
  ctx.restore();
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
  renderSoon();
}

export function setReplayDefenses(rows) {
  if (rows.length === replayDefenses.length && rows.every((row, index) =>
    row.every((value, column) => value === replayDefenses[index][column]))) return;
  replayDefenses = rows;
  const spent = new Set();
  const sprites = new Map();
  for (const [nativeId, , used, angle, tier] of rows) {
    const id = scene?.recorded ? nativeId : nativeId - (used ? 503_000_000 : 500_000_000);
    const item = placements.get(id);
    if (used) spent.add(id);
    const sprite = used ? item?.spentSprite :
      item?.stageSprites?.[tier] ?? item?.defense?.sprites?.[aimDirections.get(angle)];
    if (sprite && sprite.url !== item.sprite?.url) sprites.set(id, sprite);
  }
  const spentChanged = spent.size !== replaySpent.size || [...spent].some(id => !replaySpent.has(id));
  const spritesChanged = sprites.size !== replayDefenseSprites.size ||
    [...sprites].some(([id, sprite]) => replayDefenseSprites.get(id)?.url !== sprite.url);
  replaySpent = spent;
  replayDefenseSprites = sprites;
  if (spritesChanged) refreshPlacementSprites([...sprites.values()].map(sprite => ({ sprite })));
  else if (spentChanged) invalidateWorld();
  else renderSoon();
}

function drawReplayDefenses() {
  const pixel = 1 / camera.scale;
  const traps = byId("show-traps").checked;
  for (const [id, frozen, spent, angle, tier] of replayDefenses) {
    const item = placements.get(id - (spent ? 503_000_000 : 500_000_000));
    if (!item || replayDestroyed.has(item.id) || (spent && !traps)) continue;
    const width = item.width ?? 1;
    const height = item.height ?? 1;
    const center = project(item.x + width / 2, item.y + height / 2);
    const hasStateSprite = spriteImage(replayDefenseSprites.get(item.id)?.url);
    if ((spent && !hasStateSprite) || frozen) {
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
  renderSoon();
}

function drawSpellZone(type, x, y, radius, applied, preview = false) {
  const point = project(x / 512, y / 512);
  const tiles = radius / 512;
  const plan = viewMode === "plan";
  const pixel = 1 / camera.scale;
  const color = SPELL_COLORS.get(type) ?? "#d8edf8";
  ctx.beginPath();
  ctx.ellipse(point.x, point.y, tiles * (plan ? planTile : Math.SQRT2 * halfTile.x),
    tiles * (plan ? planTile : Math.SQRT2 * halfTile.y), 0, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.globalAlpha = preview ? .06 : applied ? .18 : .10;
  ctx.fill();
  ctx.globalAlpha = preview ? .9 : applied ? .96 : .76;
  ctx.setLineDash(preview ? [3 * pixel, 4 * pixel] : applied ? [] : [7 * pixel, 4 * pixel]);
  ctx.strokeStyle = color;
  ctx.lineWidth = applied && !preview ? 2 * pixel : 1.5 * pixel;
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;
  if (preview) {
    ctx.beginPath();
    ctx.arc(point.x, point.y, 2 * pixel, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawSpellZones() {
  ctx.save();
  polygon(quad(0, 0, 50, 50));
  ctx.clip();
  for (const [, type, x, y, radius, applied] of replaySpells) drawSpellZone(type, x, y, radius, applied);
  if (spellPreview && spellCursor) {
    drawSpellZone(spellPreview.type, (spellCursor.x + .5) * 512, (spellCursor.y + .5) * 512,
      spellPreview.radius, false, true);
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
  replayActors = { rows, ...style };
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
    inspectionChanged = replayHealth.has(selected);
    redraw = damagedPlacements.size > 0 || replayDeployments.length > 0 || Boolean(replayActors?.rows.length) ||
      replayProjectiles.length > 0 || replayBeams.length > 0 || replaySpells.length > 0 || replayDefenses.length > 0;
    worldChanged = replayDestroyed.size > 0 || replaySpent.size > 0 || replayDefenseSprites.size > 0;
    wallsChanged = [...replayDestroyed].some(id => placements.get(id)?.kind === "wall");
    replayHealth.clear();
    damagedPlacements.clear();
    replayDestroyed.clear();
    replayDeployments = [];
    replayActors = undefined;
    replayProjectiles = [];
    replayBeams = [];
    replaySpells = [];
    replayDefenses = [];
    replaySpent.clear();
    replayDefenseSprites.clear();
  } else {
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
  const { width, height, ratio } = screen;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, width, height);
  if (!scene || width === 0 || height === 0) return;
  world ??= renderWorld();
  const { scale, x, y } = camera;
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
  if (selected !== null || configurablePlacements.length || damagedPlacements.size || replayDeployments.length ||
      plannedDeployments.length || replayActors?.rows.length || replayProjectiles.length || replayBeams.length ||
      replaySpells.length || replayDefenses.length || spellCursor) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    if (replaySpells.length || spellCursor) drawSpellZones();
    if (replayDefenses.length) drawReplayDefenses();
    if (configurablePlacements.length) drawDefenseDebug();
    drawSelection();
    if (damagedPlacements.size || replayDeployments.length) drawReplay();
    if (replayActors?.rows.length) drawReplayActors();
    if (replayBeams.length) drawReplayBeams();
    if (replayProjectiles.length) drawReplayProjectiles();
    for (const order of plannedDeployments) drawDeploymentMarker(order);
    ctx.restore();
  }
  const percentage = t("percent", { value: Math.round(scale / camera.fit * 100) });
  const zoom = byId("zoom-value");
  if (zoom.value !== percentage) zoom.value = percentage;
}

function villagePoint(x, y) {
  const px = (x - camera.x) / camera.scale;
  const py = (y - camera.y) / camera.scale;
  const gx = viewMode === "plan" ? px / planTile : (px / halfTile.x + py / halfTile.y) / 2;
  const gy = viewMode === "plan" ? py / planTile : (py / halfTile.y - px / halfTile.x) / 2;
  return { px, py, gx, gy };
}

function updateSpellCursor(x, y) {
  if (!scene?.playArea || !spellPreview) return;
  const { gx, gy } = villagePoint(x, y);
  const tileX = Math.floor(gx), tileY = Math.floor(gy);
  if (tileX < 0 || tileY < 0 || tileX >= 50 || tileY >= 50) {
    clearSpellCursor();
    return;
  }
  if (spellCursor?.x === tileX && spellCursor?.y === tileY) return;
  spellCursor = { x: tileX, y: tileY };
  renderSoon();
}

function clearSpellCursor() {
  if (!spellCursor) return;
  spellCursor = undefined;
  renderSoon();
}

function selectAt(x, y) {
  if (!scene) return;
  const { px, py, gx, gy } = villagePoint(x, y);
  if (scene.playArea) {
    const tileX = Math.floor(gx);
    const tileY = Math.floor(gy);
    const withinBoard = tileX >= 0 && tileX < 50 && tileY >= 0 && tileY < 50;
    deployment ??= blockedTiles();
    const detail = { x: tileX, y: tileY, deployable: withinBoard && !deployment(tileX, tileY) };
    if (!document.dispatchEvent(new CustomEvent("village-deployment-tile", { detail, cancelable: true }))) return;
  }
  const traps = byId("show-traps").checked;
  for (let i = ordered.length - 1; i >= 0; i -= 1) {
    const item = ordered[i];
    const box = hitBoxes.get(item.id);
    if (box && px >= box.x && px < box.x + box.width && py >= box.y && py < box.y + box.height) {
      const ix = Math.floor((px - box.x) / box.width * box.image.width) + box.image.left;
      const iy = Math.floor((py - box.y) / box.height * box.image.height) + box.image.top;
      if (box.image.alpha[iy * box.image.image.naturalWidth + ix] > 45) return inspect(item);
    }
  }
  for (let i = ordered.length - 1; i >= 0; i -= 1) {
    const item = ordered[i];
    if (!traps && item.kind === "trap") continue;
    if (gx >= item.x && gx < item.x + (item.width ?? 1) && gy >= item.y && gy < item.y + (item.height ?? 1)) return inspect(item);
  }
  inspect(null);
}

function inspect(item) {
  selected = item?.id ?? null;
  inspectDefense(scene?.recorded ? undefined : item);
  byId("inspection-empty").hidden = Boolean(item);
  byId("inspection").hidden = !item;
  byId("clear-selection").hidden = !item;
  if (item) {
    byId("inspection-name").textContent = item.defense?.role === "crafting_station"
      ? t("defense_crafting_station_name") : item.name;
    const shown = (viewMode === "iso" ? activeWallSprites.get(item.id) : undefined) ??
      replayDefenseSprites.get(item.id) ?? item.sprite;
    const sprite = shown?.kind === "neighbor" ? t("reference_level", { level: shown.level })
      : t({ reference: "reference_visual", archive: "sprite_archive", export: "game_export" }[shown?.kind] ?? "map_marker");
    const fields = [
      ["level", item.level ?? t("no_level")],
      ["tile", `(${item.x}, ${item.y})`],
      ["footprint", item.width && item.height ? t("tile_size", item) : t("missing_size")],
      ["orientation", firingDirection(item) ? t(`defense_option_${firingDirection(item)}`) : item.orientation ?? t("missing_orientation")],
      ["sprite", sprite],
    ];
    if (viewMode === "plan") fields.push(["type", planPalette[planCategory(item)].label]);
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

function message(text, error = false, preparing = false) {
  const el = byId("view-message");
  el.hidden = !text;
  el.classList.toggle("error", error);
  byId("preparation-animation").hidden = !preparing;
  byId("view-message-text").textContent = text;
}

function currentLayout() {
  return uploaded ?? catalogue.find(item => item.id === byId("layout-select").value);
}

function levelMode() {
  return byId("mode-options").querySelector("input:checked").value;
}

function layoutStats({ rating, votes, viewsDisplay } = {}) {
  const views = locale === "fr-FR" ? viewsDisplay?.replace(".", ",").replace(/K$/, " k") : viewsDisplay;
  return {
    rating: rating?.toLocaleString(locale, { maximumFractionDigits: 2 }),
    votes: votes === undefined ? "" : t(votes === 1 ? "layout_one_vote" : "layout_votes", { count: votes.toLocaleString(locale) }),
    views: views ? t("layout_views", { count: views }) : "",
  };
}

function layoutSortValue({ source = {} }, field) {
  if (field !== "views") return source[field] ?? -1;
  const views = /^(\d+(?:\.\d+)?)\s*([KM])?$/i.exec(source.viewsDisplay?.trim() ?? "");
  if (!views) return -1;
  const unit = { K: 1_000, M: 1_000_000 }[views[2]?.toUpperCase()] ?? 1;
  return Math.round(Number(views[1]) * unit);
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
  byId("view-subtitle").textContent = [dims, neighbors && t("reference_sprites", { count: neighbors }),
    markers && t("markers", { count: markers })].filter(Boolean).join(" · ");
}

function setView(mode) {
  if (viewMode === mode) return;
  viewMode = mode;
  const plan = viewMode === "plan";
  byId("view-iso").setAttribute("aria-pressed", String(!plan));
  byId("view-plan").setAttribute("aria-pressed", String(plan));
  canvas.setAttribute("aria-label", t(plan ? "canvas_top" : "canvas_iso"));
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
  placements = new Map(scene.objects.map(item => [item.id, item]));
  for (const item of scene.objects) {
    if (!Object.hasOwn(item, "baseSprite")) item.baseSprite = item.sprite;
  }
  setDefenseScene(scene);
  updateDefenseVisuals();
  updateDefenseDebug();
  deployment = null;
  ordered = isometricOrder(scene.objects);
  prepareWalls();
  byId("header-th").textContent = t("town_hall_short", { level: th });
  byId("header-count").textContent = t("placements", { count: scene.objects.length.toLocaleString(locale) });
  byId("view-title").textContent = layout.name;
  updateLayoutDetails(layout);
  updateCaption();
  message("");
  inspect(scene.objects.find(item => item.id === selection));
  if (recenter) fit();
  invalidateWorld();
}

export function showRecordingVillage(result, th) {
  clearTimeout(timer);
  sceneRequest?.abort();
  ++ticket;
  villageBeforeRecording ??= { scene: replayInput ? scene : null, th: replayInput?.th, layout: currentLayout(),
    selection: selected, camera: { ...camera } };
  installVillage(result, th, { name: t("recorded_replay_village") }, null, true);
  preloadVillage(result)?.then(() => { if (scene === result) invalidateWorld(); });
}

export function closeRecordingVillage() {
  if (!villageBeforeRecording) return;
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
  clearTimeout(timer);
  if (villageBeforeRecording?.scene) closeRecordingVillage();
  villageBeforeRecording = null;
  const current = currentLayout();
  sceneRequest?.abort();
  const request = ++ticket;
  replayInput = null;
  document.dispatchEvent(new Event("village-replay-input"));
  if (!current) return;
  updateMode();
  const mode = levelMode();
  const th = Number(byId("catalog-th").value);
  const body = { layout: current.id, document: current.document, th, mode };
  if (mode === "progress") {
    body.progressionRange = updateProgressionRange(th);
    body.progress = Number(byId("progress").value);
    body.wallProgress = Number(byId("wall-progress").value);
    body.buildingOrder = byId("building-order").value;
    body.wallOrder = byId("wall-order").value;
    body.seed = Number(byId("seed").value);
    if (!Number.isSafeInteger(body.seed) || body.seed < 0 || !byId("seed").checkValidity()) {
      message(t("invalid_seed"), true);
      return;
    }
  }
  if (mode === "supercharge") body.supercharge = chargeLevel;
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
  const plans = catalogue.filter(row => row.th === th).sort((a, b) => a.name.localeCompare(b.name, locale, { numeric: true }));
  const sort = layoutSorts[layoutSortIndex];
  const groups = new Map();
  for (const plan of plans) {
    if (!groups.has(plan.category)) groups.set(plan.category, []);
    const { rating, votes, views } = layoutStats(plan.source);
    const label = [rating && `${rating} ★`, votes, views].filter(Boolean).join(" · ");
    const sortValue = sort ? layoutSortValue(plan, sort.field) : 0;
    groups.get(plan.category).push({ plan, label, sortValue });
  }
  const categories = [...groups].map(([category, entries]) => {
    const group = document.createElement("optgroup");
    group.label = category;
    const counts = new Map();
    for (const { label } of entries) counts.set(label, (counts.get(label) ?? 0) + 1);
    if (sort) entries.sort((a, b) => b.sortValue - a.sortValue);
    for (const { plan, label } of entries) {
      const option = new Option(label && counts.get(label) > 1 ? `${label} · ${plan.name}` : label || plan.name, plan.id);
      option.title = plan.name;
      group.append(option);
    }
    return group;
  });
  const select = byId("layout-select");
  select.replaceChildren(...categories);
  if (preferred && plans.some(plan => plan.id === preferred)) select.value = preferred;
  select.disabled = plans.length === 0;
  layoutSortButton.disabled = select.disabled;
  const plan = plans.find(p => p.id === select.value);
  byId("layout-tags").textContent = plan?.tags || "";
  byId("layout-tags").hidden = !plan?.tags;
}

function populateLevels(levels, preferred) {
  const choices = [...new Set(levels)].sort((a, b) => b - a);
  byId("catalog-th").replaceChildren(...choices.map(th => new Option(String(th), th)));
  if (choices.includes(preferred)) byId("catalog-th").value = preferred;
}

async function loadCatalogue() {
  const previous = currentLayout();
  const refresh = byId("refresh");
  refresh.disabled = true;
  if (!scene && !uploaded) message(t("preparing_village"), false, true);
  try {
    const response = await api("/api/layouts");
    if (!response.ok) throw new Error(t("catalogue_unavailable"));
    catalogue = await response.json();
    if (uploaded) return;
    populateLevels(catalogue.map(row => row.th), previous?.th ?? 18);
    populatePlans(previous?.id);
    if (currentLayout()) loadScene(true);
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
    const named = /(?:^|[^a-z])th(\d{1,2})/i.exec(file.name)?.[1];
    const linked = /^TH(\d{1,2}):/.exec(document.input?.normalized_identifier ?? "")?.[1];
    const hinted = document.generation?.target_town_hall_level || document.layout?.town_hall_level || Number(linked || named);
    const th = hinted >= 1 && hinted <= 19 ? hinted : Number(byId("catalog-th").value) || 19;
    uploaded = { id: "local-file", document, name: file.name, th };
    populateLevels(Array.from({ length: 19 }, (_, i) => i + 1), th);
    byId("file-label").textContent = file.name;
    byId("layout-select").replaceChildren(new Option(file.name, "local-file"), new Option(t("back_to_catalogue"), "catalog"));
    byId("layout-select").disabled = false;
    layoutSortButton.disabled = true;
    byId("layout-tags").hidden = true;
    const generation = document.generation;
    if (generation) {
      const { from, to } = generation.progression_range ?? {};
      preferredProgressionRange = Number.isInteger(from) && Number.isInteger(to) && 1 <= from && from <= to
        ? { from, to } : {};
      const previous = Object.hasOwn(legacyProgress, generation.mode) ? legacyProgress[generation.mode] : undefined;
      const mode = previous === undefined ? generation.mode : "progress";
      if (fillingModes.has(mode)) byId("mode-options").querySelector(`input[value="${mode}"]`).checked = true;
      const progress = previous ?? generation.progress_percent;
      if (Number.isFinite(progress)) byId("progress").value = progress;
      const wallProgress = generation.wall_progress_percent ?? progress;
      if (Number.isFinite(wallProgress)) byId("wall-progress").value = wallProgress;
      byId("building-order").value = generation.building_upgrade_order ?? "random";
      byId("wall-order").value = generation.wall_upgrade_order ?? "center-out-compartments";
      if (Number.isSafeInteger(generation.seed)) byId("seed").value = generation.seed;
      if ([0, 1, 2].includes(generation.supercharge_level)) chargeLevel = generation.supercharge_level;
    }
    loadScene(true);
  } catch (error) {
    message(t("import_failed", { detail: error instanceof SyntaxError ? t("invalid_json") : error.message }), true);
  }
}

function updateMode() {
  const supercharge = byId("supercharge-option");
  supercharge.hidden = Number(byId("catalog-th").value) < 18;
  if (supercharge.hidden && levelMode() === "supercharge") {
    byId("mode-options").querySelector('input[value="progress"]').checked = true;
  }
  const mode = levelMode();
  byId("progress-field").hidden = mode !== "progress";
  byId("seed-field").hidden = mode !== "progress";
  byId("supercharge-field").hidden = mode !== "supercharge";
  for (const slider of progressSliders) byId(`${slider.id}-value`).value = t("percent", { value: slider.value });
  for (const button of chargeButtons) button.setAttribute("aria-pressed", Number(button.dataset.charge) <= chargeLevel);
}

function zoom(factor, x = screen.width / 2, y = screen.height / 2) {
  if (!scene) return;
  const previous = camera.scale;
  camera.scale = Math.min(camera.fit * 7, Math.max(camera.fit * 0.45, previous * factor));
  camera.x = x - (x - camera.x) * camera.scale / previous;
  camera.y = y - (y - camera.y) * camera.scale / previous;
  renderSoon();
}

canvas.addEventListener("wheel", event => {
  event.preventDefault();
  zoom(Math.exp(-Math.max(-180, Math.min(180, event.deltaY)) * 0.003), event.offsetX, event.offsetY);
  updateSpellCursor(event.offsetX, event.offsetY);
}, { passive: false });
canvas.addEventListener("pointerdown", event => {
  if (event.button !== 0) return;
  canvas.setPointerCapture(event.pointerId);
  pointers.set(event.pointerId, { x: event.offsetX, y: event.offsetY, distance: 0 });
  updateSpellCursor(event.offsetX, event.offsetY);
});
canvas.addEventListener("pointermove", event => {
  const pointer = pointers.get(event.pointerId);
  if (!pointer) {
    updateSpellCursor(event.offsetX, event.offsetY);
    return;
  }
  clearSpellCursor();
  const x = event.offsetX, y = event.offsetY;
  const dx = x - pointer.x, dy = y - pointer.y;
  if (pointers.size === 1) {
    camera.x += dx;
    camera.y += dy;
  } else {
    const other = [...pointers.entries()].find(([id]) => id !== event.pointerId)?.[1];
    const old = Math.hypot(pointer.x - other.x, pointer.y - other.y);
    const next = Math.hypot(x - other.x, y - other.y);
    if (old > 1) zoom(next / old, (x + other.x) / 2, (y + other.y) / 2);
    other.distance = Infinity;
    pointer.distance = Infinity;
  }
  pointer.distance += Math.hypot(dx, dy);
  pointer.x = x;
  pointer.y = y;
  renderSoon();
});
canvas.addEventListener("pointerup", event => {
  if (pointers.get(event.pointerId)?.distance < 5) selectAt(event.offsetX, event.offsetY);
  pointers.delete(event.pointerId);
  if (event.pointerType === "touch") clearSpellCursor();
  else updateSpellCursor(event.offsetX, event.offsetY);
});
canvas.addEventListener("pointercancel", event => {
  pointers.delete(event.pointerId);
  clearSpellCursor();
});
canvas.addEventListener("pointerleave", clearSpellCursor);
canvas.addEventListener("keydown", event => {
  const pans = { ArrowLeft: [28, 0], ArrowRight: [-28, 0], ArrowUp: [0, 28], ArrowDown: [0, -28] };
  if (pans[event.key]) {
    event.preventDefault();
    camera.x += pans[event.key][0];
    camera.y += pans[event.key][1];
    clearSpellCursor();
    renderSoon();
  } else if (["+", "=", "-", "0"].includes(event.key)) {
    clearSpellCursor();
    if (event.key === "0") fit();
    else zoom(event.key === "-" ? 1 / 1.2 : 1.2);
  }
});
byId("catalog-th").addEventListener("change", () => { if (!uploaded) populatePlans(); loadScene(true); });
layoutSortButton.addEventListener("click", () => {
  layoutSortIndex = (layoutSortIndex + 1) % layoutSorts.length;
  const { field, icon } = layoutSorts[layoutSortIndex];
  const label = t("layout_sort_active", { criterion: t(`layout_sort_${field}`) });
  layoutSortButton.dataset.order = field;
  layoutSortButton.querySelector("path").setAttribute("d", icon);
  layoutSortButton.setAttribute("aria-label", label);
  layoutSortButton.title = label;
  populatePlans(byId("layout-select").value);
});
byId("layout-select").addEventListener("change", () => {
  if (byId("layout-select").value === "catalog") {
    uploaded = null;
    byId("file-label").textContent = t("import_layout");
    loadCatalogue();
    return;
  }
  const plan = currentLayout();
  byId("layout-tags").hidden = !plan?.tags;
  byId("layout-tags").textContent = plan?.tags || "";
  loadScene(true);
});
byId("file-input").addEventListener("change", event => { importFile(event.target.files[0]); event.target.value = ""; });
const sidePanels = ["village", "inference"].map(name => ({ name, button: byId(`toggle-${name}`), panel: byId(`${name}-panel`) }));
let desktopPanels;

function showPanel(side, open) {
  if (!open && side.panel.contains(document.activeElement)) side.button.focus({ preventScroll: true });
  side.panel.hidden = !open;
  side.button.setAttribute("aria-expanded", String(open));
  const label = t(`${open ? "collapse" : "expand"}_${side.name}`);
  side.button.setAttribute("aria-label", label);
  side.button.title = label;
}

function adaptPanels() {
  if (compactPanels.matches) {
    desktopPanels = sidePanels.map(side => !side.panel.hidden);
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
    document.dispatchEvent(new Event("village-panels-changed"));
  });
}
compactPanels.addEventListener("change", adaptPanels);
adaptPanels();
document.addEventListener("keydown", event => {
  if (event.key !== "Escape" || !compactPanels.matches) return;
  const open = sidePanels.find(side => !side.panel.hidden);
  if (open) open.button.click();
});
byId("refresh").addEventListener("click", loadCatalogue);
byId("view-iso").addEventListener("click", () => setView("iso"));
byId("view-plan").addEventListener("click", () => setView("plan"));
byId("mode-options").addEventListener("change", () => loadScene());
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
    const level = Number(button.dataset.charge);
    chargeLevel = level === chargeLevel ? level - 1 : level;
    loadScene();
  });
}
for (const slider of progressSliders) {
  slider.addEventListener("input", () => {
    updateMode();
    clearTimeout(timer);
    timer = setTimeout(loadScene, 140);
  });
}
byId("seed").addEventListener("change", () => loadScene());
byId("clear-selection").addEventListener("click", () => inspect(null));
byId("show-grid").addEventListener("change", invalidateWorld);
byId("show-defense-debug").addEventListener("change", updateDefenseDebug);
document.addEventListener("village-defense-changed", () => {
  updateDefenseVisuals();
  updateDefenseDebug();
  const item = scene?.objects.find(entry => entry.id === selected);
  if (item) inspect(item);
});
byId("show-deployment").addEventListener("change", event => {
  byId("deployment-legend").hidden = !event.target.checked;
  invalidateWorld();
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
new ResizeObserver(resize).observe(viewport);
document.fonts.ready.then(invalidateWorld);
updateMode();
loadCatalogue();
