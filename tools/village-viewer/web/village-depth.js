// The offline samples and editors share a legend when no local artwork is installed.
export const markerColors = {
  town:"#e8b96e", hall:"#e8b96e", defense:"#9bb8c8", resource:"#bdd395",
  wall:"#d1cdb3", trap:"#e9a18d", army:"#d5afd2", other:"#a8a4bf"
};

export function markerLabel(name) {
  const words = name.trim().split(/[\s-]+/);
  return (words.length === 1 ? words[0] : words.map(word => word[0]).join("")).slice(0, 3).toUpperCase();
}

const spriteProfiles = new Map([
  ["Town Hall", { width: .82, front: -.24 }],
  ["Army Camp", { width: .73, front: -.40 }],
  ["Gold Mine", { width: .70, front: -.55 }],
  ["Clan Castle", { width: .77, front: -.25 }],
  ["Elixir Storage", { width: .75, front: -.24 }],
  ["Laboratory", { width: .75, front: -.52 }],
  ["Air Defense", { width: .63, front: -1 }],
  ["Air Sweeper", { width: .78, front: 0 }],
  ["X-Bow", { width: .70, front: -.55 }],
  ["Multi Archer Tower", { width: .74, front: -.27 }],
  ["Multi Gear Tower", { width: .75, front: -.48 }],
  ["Monolith", { width: .78, front: -.45 }],
  ["Firespitter", { width: .76, front: -.38 }],
  ["Revenge Tower", { width: .58, front: -.9 }],
  ["Air Bomb", { width: .77, front: -.12 }],
  ["Seeking Air Mine", { width: .73, front: -.12 }],
]);

// Pixel bounds relative to the centre of the actual footprint, in half tiles.
// Connected walls use their atlas origins instead.
export function placementBounds(name, group, span, image) {
  const profile = spriteProfiles.get(name);
  const fraction = profile?.width ?? (group === "trap" ? .72 : group === "hall" ? .80 : .73);
  const front = profile?.front ?? (group === "trap" ? -.10 : -.30);
  const scale = Math.min(span*fraction/image.width, (span*.75+1.55)/image.height);
  return {width:image.width*scale, height:image.height*scale, base:(span/2+front)*.75};
}

// Both views use 24 × 18 half tiles. The edge is one half tile deep at every zoom.
export function paintBase(ctx, corners, depth, stone=false) {
  const lower = corners.map(p => ({x:p.x, y:p.y + depth}));
  function face(color, points) {
    ctx.beginPath();
    for (const p of points) ctx.lineTo(p.x, p.y);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  }
  ctx.save();
  ctx.shadowColor = "#111418b8";
  ctx.shadowBlur = 22;
  face("#43412e", lower);
  ctx.restore();
  face(stone ? "#425672" : "#777147", [corners[1], corners[2], lower[2], lower[1]]);
  face(stone ? "#2a3954" : "#514f37", [corners[2], corners[3], lower[3], lower[2]]);
}

export function makeLawnGrain(ctx) {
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
  return ctx.createPattern(tile, "repeat");
}

export function makeLawnTiles(ctx, rim, planTile, halfTile, colors) {
  const tile = document.createElement("canvas");
  tile.width = tile.height = 2 * planTile;
  const surface = tile.getContext("2d");
  const [light, dark] = colors ?? (rim ? ["#b2c564", "#a9bc59"] : ["#9db44d", "#94a947"]);
  surface.fillStyle = dark;
  surface.fillRect(0, 0, tile.width, tile.height);
  surface.fillStyle = light;
  surface.fillRect(0, 0, planTile, planTile);
  surface.fillRect(planTile, planTile, planTile, planTile);
  const pattern = ctx.createPattern(tile, "repeat");
  if (halfTile) {
    const x = halfTile.x / planTile, y = halfTile.y / planTile;
    pattern.setTransform(new DOMMatrix([x, y, -x, y, 0, 0]));
  }
  return pattern;
}

function footprint(item) {
  const right = item.x + (item.width ?? 1);
  const bottom = item.y + (item.height ?? 1);
  return { item, right, bottom, leftScreen: item.x - bottom, rightScreen: right - item.y };
}

function isBehind(first, second) {
  return first.right <= second.item.x || first.bottom <= second.item.y;
}

export function isometricOrder(objects) {
  const bounds = objects.map(footprint).sort((a, b) =>
    a.right + a.bottom - b.right - b.bottom || a.item.y - b.item.y || a.item.id - b.item.id);
  const fronts = bounds.map(() => []);
  const predecessors = new Uint16Array(bounds.length);
  for (let i = 0; i < bounds.length; i += 1) {
    const first = bounds[i];
    for (let j = i + 1; j < bounds.length; j += 1) {
      const second = bounds[j];
      if (first.rightScreen <= second.leftScreen || second.rightScreen <= first.leftScreen) continue;
      const firstBehind = isBehind(first, second);
      const secondBehind = isBehind(second, first);
      if (firstBehind === secondBehind) continue;
      const [back, front] = firstBehind ? [i, j] : [j, i];
      fronts[back].push(front);
      predecessors[front] += 1;
    }
  }
  const ordered = [];
  const drawn = new Uint8Array(bounds.length);
  while (ordered.length < bounds.length) {
    let next = predecessors.findIndex((count, index) => count === 0 && !drawn[index]);
    // Imported objects can overlap. Break an ambiguous cycle in stable depth order.
    if (next === -1) next = drawn.indexOf(0);
    drawn[next] = 1;
    ordered.push(bounds[next].item);
    for (const front of fronts[next]) if (!drawn[front]) predecessors[front] -= 1;
  }
  return ordered;
}

export function wallPoses(objects, styles, destroyed) {
  const walls = objects.filter(item => item.kind === "wall" && !destroyed.has(item.id));
  const tiles = new Map(walls.map(item => [`${item.x},${item.y}`, item]));
  const poses = new Map();
  for (const wall of walls) {
    const style = styles?.[wall.level];
    if (!style) continue;
    const west = tiles.get(`${wall.x - 1},${wall.y}`);
    const east = tiles.get(`${wall.x + 1},${wall.y}`);
    const north = tiles.get(`${wall.x},${wall.y - 1}`);
    const south = tiles.get(`${wall.x},${wall.y + 1}`);
    // Every joint belongs to its front tile, whose export reaches back into the previous tile.
    const join = Number(Boolean(west)) + 2 * Number(Boolean(north));
    const bend = (west || east) && (north || south);
    const neighbors = [west, east, north, south].filter(Boolean);
    const cap = style.caps && (neighbors.length === 1 || neighbors.some(item => item.level !== wall.level));
    const sprite = ((bend || cap) && style.corner?.[join]) || style.standard[join];
    if (sprite) poses.set(wall.id, sprite);
  }
  return poses;
}
