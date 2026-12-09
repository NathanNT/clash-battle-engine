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
