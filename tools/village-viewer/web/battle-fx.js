// Effects consume observations. A projectile leaving the sample or an actor
// going off the board (including Recall) tells us nothing about damage.
import { projectileStyle } from "./battle-art.js";

const TILE = 512;
const TESLA = 1_000_019;
const LIMIT = 56;
const lifetime = { hit: 12, heal: 21, rubble: 40, wall: 25, trap: 20 };
const tau = Math.PI * 2;

// Stable variation for fragments, sparks and electric branches when paused.
function noise(seed) {
  let x = Math.imul(seed ^ (seed >>> 16), 0x45d9f3b);
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

function dot(ctx, x, y, radius, color) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, tau);
  ctx.fillStyle = color;
  ctx.fill();
}

function stroke(ctx, width, color) {
  ctx.lineWidth = width;
  ctx.strokeStyle = color;
  ctx.stroke();
}

// Cosmetic effects use the simulation clock, including pauses. The caller
// has already established the shot, damage or spell from native samples.
export function muzzle(ctx, box, name, shot, paint) {
  const { angle, progress } = shot;
  const a = angle * Math.PI / 180;
  const x = (Math.cos(a) - Math.sin(a)) * Math.SQRT1_2;
  const y = (Math.cos(a) + Math.sin(a)) * .75 * Math.SQRT1_2;
  const kick = Math.sin(Math.sqrt(progress) * Math.PI) * (1 - progress);
  const heavy = /Cannon|Mortar|Artillery|Scattershot|Firespitter/.test(name);
  const magic = /Wizard|Monolith|Mage/.test(name);
  const bottom = box.y + box.height;
  const rise = /Tower|Air Defense|Hut/.test(name) ? .22 : .39;
  ctx.save();
  // Shear about the ground line so the base never slides along the grass.
  const shear = x * kick * (heavy ? .055 : .018);
  const sink = kick * (heavy ? .031 : .011);
  ctx.transform(1, 0, shear, 1 - sink, -bottom * shear, bottom * sink);
  paint();
  ctx.restore();
  const fade = 1 - progress;
  ctx.save();
  const reach = box.width * (heavy ? .31 : .17);
  ctx.translate(box.x + box.width / 2 + x * reach, box.y + box.height * rise + y * reach);
  ctx.globalAlpha *= fade;
  dot(ctx, 0, 0, (heavy ? 12 : 7) * fade, magic ? "#bb83ff99" : "#ff9d4370");
  dot(ctx, 0, 0, (heavy ? 6 : 3.5) * fade, magic ? "#f5e1ff" : "#fff3bb");
  if (heavy) for (let i = -1; i <= 1; i++) {
    dot(ctx, (x * 12 + i * 5) * progress, (y * 9 - 10 + i * i * 3) * progress,
      2 + 5 * progress, "#efe1cd86");
  }
  ctx.restore();
}

export function spellParticles(ctx, type, color, radius, tick, pixel) {
  const ice = color === "#b1edff" || type === 26000005;
  const heal = type === 26000001;
  const count = Math.min(20, Math.ceil(radius / 6));
  ctx.save();
  for (let i = 0; i < count; i++) {
    const seed = type + 17 * i;
    const age = (tick / (ice ? 65 : 46) + noise(seed)) % 1;
    const a = tau * (i / count + (ice ? 0 : age * .056));
    const r = radius * (.26 + .66 * noise(seed + 1));
    const x = r * Math.cos(a), y = r * Math.sin(a) - age * 10;
    const size = Math.min(4, 2 * pixel) * (.8 + noise(seed + 3));
    ctx.globalAlpha = Math.sin(Math.PI * age) * .85;
    if (ice) {
      ctx.beginPath();
      ctx.moveTo(x, y - size * 2.4);
      ctx.lineTo(x + size * .72, y);
      ctx.lineTo(x, y + size);
      ctx.lineTo(x - size * .72, y);
      ctx.fillStyle = "#dcfbff";
      ctx.fill();
    } else if (heal) {
      ctx.fillStyle = "#fff4b1";
      ctx.fillRect(x - size, y - size / 3, size * 2, size * .66);
      ctx.fillRect(x - size / 3, y - size, size * .66, size * 2);
    } else {
      dot(ctx, x, y, size * 1.4, color + "9c");
      dot(ctx, x, y, size * .53, "#fffbed");
    }
  }
  ctx.restore();
}

function burst(ctx, event, progress, plan, animated) {
  const { kind, seed } = event;
  const remaining = 1 - progress;
  const spread = 1 - remaining * remaining;
  if (kind === "heal") {
    ctx.globalAlpha = remaining;
    ctx.translate(0, -progress * 11);
    dot(ctx, 0, 0, 6, "#75ef9560");
    ctx.beginPath();
    ctx.moveTo(-2.6, 0);
    ctx.lineTo(2.6, 0);
    ctx.moveTo(0, -2.6);
    ctx.lineTo(0, 2.6);
    stroke(ctx, 3.2, "#257852");
    stroke(ctx, 1.8, "#bcffbf");
    return;
  }
  const debris = kind === "rubble" || kind === "wall";
  const trap = kind === "trap";
  ctx.globalAlpha = remaining;
  if (debris || trap) {
    ctx.beginPath();
    ctx.ellipse(0, 0, 4 + 13 * spread, (4 + 13 * spread) * (plan ? 1 : .65), 0, 0, tau);
    stroke(ctx, 1.5 * remaining + .4, trap ? "#fff3ad" : "#ffd59e");
  }
  const flash = Math.max(0, 1 - progress * (debris ? 4 : 2));
  if (animated && !plan && (debris || trap)) {
    const heat = Math.max(0, 1 - progress * 2.8);
    if (heat) {
      ctx.globalAlpha = heat;
      dot(ctx, 0, -3, 5 + spread * 24, "#fd622992");
      dot(ctx, 0, -4, 3 + spread * 16, "#ffcb5bcd");
      dot(ctx, 0, -5, 2 + spread * 8, "#fff8d5");
    }
    ctx.globalAlpha = remaining;
    for (let i = 0; i < 6; i++) {
      const drift = noise(seed + i) - .5;
      const height = 6 + 22 * noise(seed + i + 9);
      dot(ctx, drift * (6 + spread * 29), -height * spread, 2 + progress * 7, "#67554455");
      dot(ctx, drift * spread * 30, -height * spread, 1.6 * remaining, "#ffb353");
    }
  }
  if (flash) {
    dot(ctx, 0, 0, 6 * flash, "#ff6c284f");
    dot(ctx, 0, 0, 2.4 * flash, "#fff5c3");
  }
  const count = plan ? 4 : debris ? 8 : 5;
  for (let i = 0; i < count; i++) {
    const salt = seed + i * 31;
    const angle = (i + noise(salt)) * tau / count;
    const distance = (2 + 11 * spread) * (.65 + noise(salt + 1) * .65);
    const x = Math.cos(angle) * distance;
    const y = Math.sin(angle) * distance * (plan ? 1 : .65);
    if (debris && !plan) {
      // Dust rises and opens out. Each stone follows its own short arc.
      dot(ctx, x, y - progress * 10, (2 + progress * 6) * (.7 + noise(salt + 2)), "#e5bf8880");
      const z = 4 * progress * remaining * (6 + noise(salt + 3) * 13);
      ctx.fillStyle = i % 2 ? "#694435" : "#bd8059";
      ctx.fillRect(x - 1.5, y - z - 1, 3, 2.5);
      ctx.fillStyle = "#ffda98";
      ctx.fillRect(x - 1.5, y - z - 1, 2.5, .8);
    } else {
      ctx.beginPath();
      ctx.moveTo(x * .57, y * .57);
      ctx.lineTo(x, y);
      stroke(ctx, 1.2, i % 2 ? "#ff9742" : "#fff3af");
    }
  }
}

const energy = {
  heal: ["#83ffad", "#fffad1"],
  frost: ["#70dafe", "#f0ffff"],
  magic: ["#bc85ff", "#ffedff"],
  fire: ["#ff8732", "#fff7b4"],
};
const gust = ["#e6ffff", "#a7e5f5c2", "#89d1e075"];
const boltStyle = projectileStyle(6_000_053);

// Estimate the shape of an arc only for a documented ballistic family.
// In live play a rolling window can end mid-flight, so it needs a fixed
// duration from the catalogue. Never use a missing sample as proof of impact.
export function shotArcs() {
  const flights = new Map();
  const launches = new Map();
  return {
    clear() { flights.clear(); launches.clear(); },
    launch(id) { return launches.get(id); },
    observe(frames, catalogue, tickMs, live = false) {
      if (!frames?.length || !catalogue) return;
      if (live) {
        const first = frames[0][0];
        for (const [id, flight] of flights) if (flight.last < first - 2) flights.delete(id);
        for (const [id, origin] of launches) if (origin.tick < first - 128) launches.delete(id);
      }
      for (const [tick, rows] of frames) {
        for (const [id, type, x, y] of rows) {
          // Use the first two native samples for the firing direction. A
          // replay at x4 may skip several samples before its first draw.
          const launch = launches.get(id);
          if (!launch && (!live || frames[0][0] === 0 || tick > frames[0][0])) {
            launches.set(id, { tick, x, y });
          } else if (launch && !launch.row && tick > launch.tick && (x !== launch.x || y !== launch.y)) {
            launch.row = [id, type, launch.x, launch.y, x - launch.x, y - launch.y];
          }
          const hint = catalogue[type];
          if (!hint?.ballistic || !hint.arcHeight || (live && !hint.fixedMs)) continue;
          const previous = flights.get(id);
          if (previous) {
            previous.last = Math.max(tick, previous.last);
          } else if (!live || frames[0][0] === 0 || tick > frames[0][0]) {
            flights.set(id, { first: tick, last: tick, duration: hint.fixedMs / tickMs,
              height: Math.min(5.5, hint.arcHeight) * 10 });
          }
        }
      }
    },
    lift(id, tick) {
      const flight = flights.get(id);
      if (!flight) return 0;
      const duration = flight.duration || flight.last - flight.first;
      if (duration < 4) return 0;
      const progress = (tick - flight.first) / duration;
      return progress <= 0 || progress >= 1 ? 0 : flight.height * 4 * progress * (1 - progress);
    },
  };
}

function shot(ctx, row, tick, options, pixel) {
  const [id, type, x, y, dx = 0, dy = 0] = row;
  const { project, plan, projectileInfo } = options;
  const info = projectileInfo?.(type);
  const style = projectileStyle(type);
  const family = info?.family && info.family !== "unknown" ? info.family :
    style.wave ? "wind" : style === boltStyle ? "bolt" : style.shaft ? "arrow" : style.rim ? "cannon" : null;
  const point = project(x / TILE, y / TILE);
  const from = project((x - dx) / TILE, (y - dy) / TILE);
  const vx = point.x - from.x;
  const vy = point.y - from.y;
  const arc = plan ? 0 : options.arcs?.lift(id, tick) ?? 0;
  const lift = plan ? 0 : (info?.ballistic ? 7 : 4) + arc / pixel;
  const size = Math.max(.8, Math.min(1.35, info?.scale ?? 1));
  ctx.save();
  ctx.translate(point.x, point.y - lift * pixel);
  ctx.scale(pixel * size, pixel * size);
  if (lift && info?.ballistic) dot(ctx, 0, lift / size, 1.6, "#2c191960");
  const moving = vx !== 0 || vy !== 0;
  const slope = arc ? options.arcs.lift(id, tick + 1) - options.arcs.lift(id, tick - 1) : 0;
  if (moving) ctx.rotate(Math.atan2(vy - slope, vx));
  if (family === "log") {
    // A rolling log crosses the direction of travel. Use the native path
    // and clock, including the stationary frame at the end of a sample.
    ctx.fillStyle="#59351b";
    ctx.fillRect(-3.5,-11,7,22);
    ctx.fillStyle="#b67440";
    ctx.fillRect(-2.5,-11,5,22);
    ctx.fillStyle="#f0b26a";
    ctx.fillRect(-2+4*((tick%9)/9),-11,1,22);
    for (const end of [-11,11]) dot(ctx,0,end,3,"#eab971");
  } else if (family === "wind" && moving) {
    const width = plan ? 9 : 13;
    for (let i = 0; i < 3; i++) {
      const tail = -3 - i * 4;
      ctx.beginPath();
      ctx.moveTo(tail, -width + i * 2);
      ctx.quadraticCurveTo(tail + 8, 0, tail, width - i * 2);
      stroke(ctx, 2 - i * .35, gust[i]);
    }
  } else if (moving && (family === "arrow" || family === "bolt")) {
    const bolt = family === "bolt";
    const length = plan ? 7 : bolt ? 8 : 11;
    ctx.beginPath();
    ctx.moveTo(-length, 0);
    ctx.lineTo(0, 0);
    stroke(ctx, 2.4, bolt ? "#3d2338" : "#513522");
    stroke(ctx, 1, bolt ? "#eb95ed" : "#ffda81");
    ctx.beginPath();
    ctx.moveTo(1, 0);
    ctx.lineTo(-2.5, -1.65);
    ctx.lineTo(-2.5, 1.65);
    ctx.fillStyle = bolt ? "#ffdcff" : "#ffffda";
    ctx.fill();
  } else if (family === "cannon" || family === "mortar") {
    if (moving && !plan) {
      ctx.beginPath();
      ctx.moveTo(-8, 0);
      ctx.lineTo(-2, 0);
      stroke(ctx, 2.4, "#ffe0a37f");
    }
    dot(ctx, 0, 0, 3.5, "#ffb467");
    dot(ctx, 0, 0, 2.65, "#342c37");
    dot(ctx, 0, -1, 1, "#b8abaf");
  } else if (family === "missile" && moving) {
    ctx.beginPath();
    ctx.moveTo(-11 - 2 * Math.sin(tick + id), 0);
    ctx.lineTo(-2, -2);
    ctx.lineTo(-2, 2);
    ctx.fillStyle = "#ff9f3f";
    ctx.fill();
    ctx.fillStyle = "#fffbde";
    ctx.fillRect(-6, -1, 4, 2);
    ctx.fillStyle = "#433444";
    ctx.fillRect(-3, -2, 4, 4);
    dot(ctx, 1, 0, 2, "#f34b23");
  } else {
    const colors = energy[family];
    const rim = colors?.[0] ?? style.trail ?? style.head;
    const head = colors?.[1] ?? style.head;
    if (moving) {
      const tail = Math.min(9, Math.hypot(vx, vy) / (pixel * size));
      ctx.beginPath();
      ctx.moveTo(-tail, 0);
      ctx.lineTo(0, 0);
      stroke(ctx, 2, rim);
    }
    if (colors || style.glow) {
      dot(ctx, 0, 0, 4.5 + .55 * Math.cos(tick * .44 + id), colors ? rim + "65" : style.glow);
    }
    dot(ctx, 0, 0, style.radius, head);
  }
  ctx.restore();
}

function beam(ctx, row, tick, options, pixel) {
  const [sourceId, targetId, tx, ty, sx, sy, type] = row;
  const { beamAnchor, project, plan } = options;
  let anchors = beamAnchor?.(row);
  if (!anchors) {
    const source = project(sx / TILE + 1, sy / TILE + 1);
    const target = project(tx / TILE, ty / TILE);
    if (!plan) {
      source.y -= 28.8;
      target.y -= 7 * pixel;
    }
    anchors = { source, target };
  }
  const { source, target } = anchors;
  const dx = target.x - source.x;
  const dy = target.y - source.y;
  const len = Math.hypot(dx, dy);
  if (!len) return;
  const magic = type === 63000031;
  const electric = magic || type === TESLA || type === 1000043 || type === 1000052 || type === 63000035;
  const seed = sourceId ^ Math.imul(targetId, 73);
  const pulse = .5 + .5 * Math.sin(tick * .49 + seed);
  ctx.beginPath();
  ctx.moveTo(source.x, source.y);
  if (electric) {
    const segments = Math.min(9, Math.max(3, Math.round(len / (12 * pixel))));
    const jitter = Math.min(5 * pixel, len / 10);
    for (let i = 1; i < segments; i++) {
      const offset = (noise(seed + 47 * Math.floor(tick / 3) + i) * 2 - 1) * jitter / len;
      ctx.lineTo(source.x + dx * i / segments - dy * offset, source.y + dy * i / segments + dx * offset);
    }
  }
  ctx.lineTo(target.x, target.y);
  stroke(ctx, (5 + pulse) * pixel, magic ? "#aa6dff8a" : electric ? "#499bf68a" : "#fa4d1f87");
  stroke(ctx, 2.7 * pixel, magic ? "#e3afff" : electric ? "#6ee1ff" : "#ff9d2c");
  stroke(ctx, 1.1 * pixel, electric ? "#edffff" : "#fff7b6");
  const color = electric ? "#8de9ff73" : "#ff952982";
  dot(ctx, source.x, source.y, 3 * pixel, color);
  dot(ctx, target.x, target.y, (4 + pulse) * pixel, color);
  dot(ctx, target.x, target.y, 1.7 * pixel, "#ffffee");
}

export function battleEffects() {
  const events = new Map();
  const buildings = new Map();
  const destroyed = new Set();
  let characters = new Map();
  let traps;

  function add(event) {
    // Keep at most one flash per entity and a bounded total, even for
    // simultaneous area damage. Placement and actor IDs can overlap.
    const key = event.group + event.id;
    events.delete(key);
    if (events.size >= LIMIT) events.delete(events.keys().next().value);
    event.seed = Math.imul(event.id, 61) ^ Math.floor(event.tick);
    events.set(key, event);
  }

  function observe(tick, { frames, actors, spent, placements }) {
    for (const [key, event] of events) {
      if (tick - event.tick >= lifetime[event.kind]) events.delete(key);
    }
    function atBuilding(id, kind, when, intensity = 1) {
      const item = placements?.get(id);
      if (!item || when < 0 || tick - when >= lifetime[kind]) return;
      const w = item.width ?? 1, h = item.height ?? 1;
      add({ id, group: kind === "trap" ? "trap" : "building", kind, intensity, tick: when,
        x: item.x + w / 2, y: item.y + h / 2, size: (w + h) * .5 });
    }
    for (const frame of frames ?? []) {
      const when = frame.tick ?? tick;
      for (const [id, hp, max] of frame.health ?? []) {
        const old = buildings.get(id);
        if (!(max > 0 && hp >= 0 && hp != null)) {
          buildings.delete(id);
          continue;
        }
        if (old && max === old.max) {
          if (hp === old.hp) continue;
          atBuilding(id, hp < old.hp ? "hit" : "heal", when, Math.abs(old.hp - hp) / max);
        }
        buildings.set(id, { hp, max });
      }
      for (const [id, gone] of frame.destroyed ?? []) {
        if (!gone) {
          destroyed.delete(id);
        } else if (!destroyed.has(id)) {
          destroyed.add(id);
          if (when > 0) atBuilding(id, placements?.get(id)?.kind === "wall" ? "wall" : "rubble", when);
        }
      }
    }
    if (actors) {
      const next = new Map();
      for (const row of actors) {
        const [id, type, x, y, hp, max] = row;
        if (!(max > 0 && hp >= 0 && hp != null)) continue;
        next.set(id, row);
        const old = characters.get(id);
        if (old?.[1] !== type || old[5] !== max || old[4] === hp) continue;
        add({ id, group: "actor", kind: hp < old[4] ? "hit" : "heal", tick, x, y, type,
          intensity: Math.abs(hp - old[4]) / max });
      }
      characters = next;
    }
    if (spent) {
      if (traps) for (const id of spent) if (!traps.has(id)) atBuilding(id, "trap", tick);
      traps = new Set(spent);
    }
  }

  function active(tick) {
    for (const event of events.values()) {
      if (event.tick <= tick && tick - event.tick < lifetime[event.kind]) return true;
    }
    return false;
  }

  function draw(ctx, tick, options) {
    const { project, scale, plan, projectiles = [], beams = [], effects = true, actorAnchor } = options;
    const pixel = Math.max(.85 / scale, Math.min(1.7 / scale, 2));
    ctx.save();
    ctx.lineCap = ctx.lineJoin = "round";
    for (const row of beams) beam(ctx, row, tick, options, pixel);
    for (const row of projectiles) shot(ctx, row, tick, options, pixel);
    if (effects) for (const event of events.values()) {
      const progress = (tick - event.tick) / lifetime[event.kind];
      if (progress < 0 || progress >= 1) continue;
      const { group, id, type, x, y, kind, size, intensity } = event;
      const actor = group === "actor";
      const pos = actor ? actorAnchor?.(id, x, y, type) ?? project(x / TILE, y / TILE) : project(x, y);
      const magnitude = kind === "rubble" ? Math.min(1.7, size * .5) :
        kind === "wall" ? .55 : .65 + Math.min(.5, Math.sqrt(intensity));
      const unit = pixel * magnitude * (plan ? .7 : 1) * (actor && kind === "hit" ? .68 : 1);
      ctx.save();
      const raised = !actor && !plan && (kind === "hit" || kind === "heal");
      ctx.translate(pos.x, pos.y - (raised ? size * 9 : 0));
      ctx.scale(unit, unit);
      burst(ctx, event, progress, plan, options.animated);
      ctx.restore();
    }
    ctx.restore();
  }

  return {
    observe, active, draw,
    reset() {
      events.clear();
      characters.clear();
      buildings.clear();
      destroyed.clear();
      traps = undefined;
    },
    clearActors() {
      characters.clear();
      for (const [key, event] of events) if (event.group === "actor") events.delete(key);
    },
    clearTraps() {
      traps = undefined;
      for (const [key, event] of events) if (event.group === "trap") events.delete(key);
    },
  };
}
