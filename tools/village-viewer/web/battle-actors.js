import { actorSize, isHero } from "./battle-art.js";
import { clipDirection } from "./battle-clips.js";
import { spellEffectAt, frozenSprite } from "./spell-effects.js";

// Keep visual metadata attached to its own sample. Interpolation only changes x/y.
export function withActorVisuals(rows, observations) {
  if (!observations?.length) return rows;
  return rows.map((row, i) => {
    const visual = observations[i];
    if (visual?.[0] !== row[0]) return row;
    const [id, type, x, y, hp = -1, max = -1] = row;
    return [id, type, x, y, hp, max, ...visual.slice(1)];
  });
}

export function portraitKey(type, level) {
  return level > 0 ? type + "/" + level : type;
}

// A target may be a patient, ally or building. It gives a bearing, never proof of a hit.
export function actorMotion() {
  let tracks = new Map();
  return {
    reset() { tracks.clear(); },
    update(rows, tick, catalogue, buildingCenter) {
      const current = new Map(rows.map(row => [row[0], row]));
      const next = new Map();
      for (const row of rows) {
        const [id, type, x, y, hp, max, team, level, , , target, flags] = row;
        if (max > 0 && hp === 0) continue;
        const info = catalogue?.[type];
        const flying = flags >= 0 ? Boolean(flags & 1) : Boolean(info?.flying);
        const old = tracks.get(id);
        const continuous = old?.type === type && tick >= old.tick && tick - old.tick < 64;
        const dx = continuous ? (x - old.x) / 512 : 0;
        const dy = continuous ? (y - old.y) / 512 : 0;
        const distance = Math.hypot(dx, dy);
        const moving = distance > .0001 && distance < 3 || (continuous && old.moving && old.tick === tick && !distance);
        let heading = moving ? dx - dy : 0;
        let direction = moving && distance ? clipDirection(dx, dy) : continuous ? old.direction : 2;
        let aiming = false, buildingTarget = false;
        if (!moving && target > 0) {
          const other = current.get(target);
          const center = other ? { x: other[2] / 512, y: other[3] / 512 } : buildingCenter(target);
          if (center) {
            buildingTarget = !other;
            heading = center.x - center.y - (x - y) / 512;
            direction = clipDirection(center.x - x / 512, center.y - y / 512);
            aiming = true;
          }
        }
        const facing = Math.abs(heading) > .0001 ? Math.sign(heading) : continuous ? old.facing : 0;
        const stride = (continuous ? old.stride : (id % 17) / 17) + (moving ? distance : 0);
        const actionTick = continuous && moving === old.moving && target === old.target ? old.actionTick : tick;
        next.set(id, { id, type, x, y, hp, max, team, level, flying, info, tick, stride, moving, facing,
          direction, target, aiming, buildingTarget, actionTick });
      }
      tracks = next;
      return [...next.values()];
    },
  };
}

// Board units at normal zoom. A pose's bounding box may include a spear,
// a wing or a summoned effect. Use the same body reference for every pose.
const petSpan = new Map([
  [73000000, 17], [73000001, 24], [73000002, 17], [73000003, 20],
  [73000004, 22], [73000005, 11], [73000008, 22], [73000011, 16], [73000016, 20],
]);
export function combatSpan({ type, flying, info }, scale) {
  const zoom = Math.min(1.06, Math.max(.85, actorSize(28000000, scale) / scale / 48));
  if (isHero(type)) return (type === 28000002 ? 58 : 54) * zoom;
  if (info?.kind === "pet" || Math.floor(type / 1e6) === 73) return (petSpan.get(type) ?? 18) * zoom;
  if (info?.guardian) return (type === 4000170 ? 58 : type === 4000183 ? 44 : 48) * zoom;
  if (info?.kind === "siege") return (flying ? 52 : 46) * zoom;
  const base = actorSize(type, 1);
  const housing = info?.housing ?? 0;
  const fraction = housing >= 20 ? (flying ? 1.17 : 1.02) :
    housing === 1 ? .63 : housing > 1 && housing < 5 ? .73 : housing < 10 ? .84 : .95;
  return base * fraction * zoom;
}

export function actorPose(actor, tick, scale, plan, project, zones, spells, animated = false) {
  const { id, type, x, y, flying, moving, stride, info, team } = actor;
  const point = project(x / 512, y / 512);
  const hero = isHero(type);
  const large = info?.kind === "siege" || info?.housing >= 20;
  const classic = actorSize(type, scale) / scale;
  const span = combatSpan(actor, scale);
  const size = plan ? classic : animated ? span : Math.min(classic*(large && !hero ? 1.2 : 1), span);
  const effect = zones.length ? spellEffectAt(zones, x, y, x, y, undefined,
    { info, team, flying, spells }) : undefined;
  const frozen = effect === frozenSprite;
  const phase = ((id % 59) + tick) * .112;
  // Approximate height only. The native air/ground flag wins over catalogue defaults.
  const flight = animated && info?.kind === "pet" ? 16 : large ? 34 : 24;
  const lift = plan ? 0 : flying ? flight + (frozen ? 0 : Math.sin(phase) * 2.4) :
    moving && !frozen && info?.kind !== "siege" ? Math.abs(Math.sin(stride * 6.28)) * size * .065 : 0;
  const base = point.y - lift + (plan ? .44 * size : .06 * size);
  return { ...actor, hero, effect, size, point, base, floor: point.y - (flying ? flight : 0), depth: (x + y) / 512,
    anchor: { x: point.x, y: plan ? point.y : base - size * .47 } };
}

// Keep the existing wall/building dependency order. A scalar depth sort of
// the whole scene can put a wall joint in front of its own corner.
export function drawByDepth(ground, scenery, drawGround, drawScenery) {
  // The static order can have non-monotone center depths far from
  // the actor. Only an overlapping foreground sprite can occlude it.
  const before = new Map();
  for (const actor of ground) {
    const width = actor.offset !== undefined ? actor.width : actor.size;
    const offset = actor.offset ?? -width / 2;
    const left = actor.point.x + (actor.flip ? -offset - width : offset), right = left + width;
    const front = scenery.find(({ depth, box }) => depth > actor.depth &&
      box.x < right && box.x + box.width > left && box.y < actor.base &&
      box.y + box.height > actor.base - (actor.offset !== undefined ? actor.height : actor.size));
    if (!before.has(front)) before.set(front, []);
    before.get(front).push(actor);
  }
  for (const item of scenery) {
    before.get(item)?.forEach(drawGround);
    drawScenery(item);
  }
  before.get(undefined)?.forEach(drawGround);
}

// Native characters have a battle-local serial starting at 501000000.
// Preview units are already numbered from one. Neither depends on draw order.
export function troopNumber(id) {
  return id >= 501000000 && id < 502000000 ? id - 501000000 + 1 : id;
}

export function troopLabel(ctx, actor, x, top, unit, font, health, numbers) {
  const { id, team, hero, level, hp, max } = actor;
  const bar = health && max > 0 && hp >= 0;
  const enemy = team === 1;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  if (numbers && Number.isInteger(id)) {
    const text = "#" + troopNumber(id);
    const y = top - (bar ? 9 : 3) * unit;
    ctx.font = "700 " + 11 * unit + "px " + font;
    ctx.lineJoin = "round";
    ctx.lineWidth = 3 * unit;
    ctx.strokeStyle = "#19191c";
    ctx.strokeText(text, x, y);
    ctx.fillStyle = enemy ? "#ffa498" : "#fff3b3";
    ctx.fillText(text, x, y);
  }
  if (!bar) return;
  const width = (hero ? 28 : 20) * unit;
  const fraction = Math.min(1, hp / max);
  const left = x - width / 2;
  ctx.fillStyle = "#19191c";
  ctx.fillRect(left - unit, top - unit, width + 2 * unit, 5 * unit);
  ctx.fillStyle = enemy ? "#fa6962" : fraction < .3 ? "#ffb254" : "#93e962";
  ctx.fillRect(left, top, width * fraction, 3 * unit);
  if (hero && level > 0) {
    ctx.fillStyle = "#19191c";
    ctx.fillRect(left - 20 * unit, top - 4 * unit, 20 * unit, 11 * unit);
    ctx.fillStyle = enemy ? "#ffa498" : "#ffe290";
    ctx.font = "700 " + 9 * unit + "px " + font;
    ctx.fillText(String(level), left - 10 * unit, top + 2 * unit);
  }
}

export function actorLayer(tracks, style, settings) {
  const { ctx, scale, plan, project, tick, zones, catalogue, sprite, paint, font } = settings;
  const unit = 1 / scale;
  const ground = [], air = [], anchors = new Map();
  for (const actor of tracks) {
    const pose = actorPose(actor, tick, scale, plan, project, zones, catalogue.spells, Boolean(settings.clips));
    if (pose.hero && settings.clips) pose.power = settings.clips.power?.(pose.id, tick);
    const url = style.positions && style.portraits.get(portraitKey(actor.type, actor.level));
    const clip = !plan && style.positions && settings.clips?.actor(pose, tick, pose.effect === frozenSprite, settings.victoryMs);
    const image = !clip && url && sprite(url);
    if (clip) {
      Object.assign(pose, clip);
      if (clip.bakedShadow) pose.floor = pose.point.y;
      pose.base = pose.floor + clip.bottom + (clip.hover ?? 0);
      pose.anchor.y = pose.floor - clip.bodyHeight * (pose.flying && clip.bakedShadow ? .62 : .45);
      pose.labelY = pose.floor - clip.bodyHeight;
    } else if (image) {
      const ratio = pose.size / Math.max(image.width, image.height);
      pose.image = image;
      pose.width = image.width * ratio;
      pose.height = image.height * ratio;
      pose.flip = !plan && actor.facing && style.bearings?.get(url) === -actor.facing;
      // Wide wing silhouettes need a lower hit point and closer health bar.
      if (plan) pose.base = pose.point.y + pose.height * .5;
      else pose.anchor.y = pose.base - pose.height * .47;
    }
    anchors.set(actor.id, pose.anchor);
    (actor.flying && !plan ? air : ground).push(pose);
  }
  const byDepth = (a, b) => a.depth - b.depth || a.id - b.id;
  ground.sort(byDepth);
  air.sort(byDepth);

  function departures() {
    if (plan || !settings.clips) return;
    for (const actor of settings.clips.deaths.values()) {
      const pose = actorPose(actor, tick, scale, false, project, [], catalogue.spells, true);
      const clip = settings.clips.actor({ ...pose, dead: true }, tick, false);
      const progress = (tick - actor.tick) * settings.clips.step / 460;
      if (progress < 0 || (!clip && !(progress < 1))) continue;
      ctx.save();
      if (clip) {
        ctx.globalAlpha *= clip.fade * .8;
        body({ ...pose, ...clip, base: (clip.bakedShadow ? pose.point.y : pose.floor) + clip.bottom });
      } else {
        // An observed exit with no art still leaves a short wisp. Do not
        // put the unit's idle portrait back on the board after it died.
        ctx.globalAlpha *= (1 - progress) * .68;
        ctx.fillStyle = "#ece0fb";
        for (let i = 0; i < 4; i++) {
          ctx.beginPath();
          ctx.arc(pose.point.x + Math.cos(i * 5 + actor.id) * pose.size * progress * .45,
            pose.floor - pose.size * (.16 + progress * (.5 + i * .12)), pose.size * .12 * (1 - progress), 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }
  }

  function shadow({ point, size, hero, flying, effect, team, power, bakedShadow }) {
    if (!style.positions) return;
    ctx.beginPath();
    ctx.ellipse(point.x, point.y, size * (flying ? .34 : .4), size * (plan ? .36 : .15), 0, 0, Math.PI * 2);
    ctx.fillStyle = flying ? "#18202052" : "#18202087";
    if (!bakedShadow) ctx.fill();
    if (hero || effect || team === 1) {
      ctx.strokeStyle = effect?.color ?? (team === 1 ? "#ff725a" : "#ffe2a1");
      ctx.lineWidth = (hero ? 1.6 : 1) * unit;
      ctx.stroke();
    }
    if (power) {
      ctx.save();
      const r = size * (.36 + .42 * Math.sqrt(power.progress));
      ctx.globalAlpha *= 1 - power.progress;
      ctx.beginPath();
      ctx.ellipse(point.x, point.y, r, r * .65, 0, 0, Math.PI * 2);
      ctx.fillStyle = "#ffda533d";
      ctx.fill();
      ctx.lineWidth = 2.4 * unit;
      ctx.strokeStyle = "#fff4a8";
      ctx.stroke();
      ctx.restore();
    }
  }

  function body(actor) {
    if (!style.positions) return;
    const { image, width, height, size, base, point, flip, effect, hero, team } = actor;
    if (image) {
      // Only a world pose with a known default bearing can be mirrored.
      if (flip) {
        ctx.save();
        ctx.translate(point.x * 2, 0);
        ctx.scale(-1, 1);
      }
      paint(image, point.x + (actor.offset ?? -width / 2), base - height, width, height, effect);
      if (flip) ctx.restore();
    } else {
      ctx.beginPath();
      ctx.arc(point.x, base - size * .35, size * .25, 0, Math.PI * 2);
      ctx.fillStyle = effect?.color ?? (hero ? "#ffd077" : team === 1 ? "#ff8972" : "#d8e6e8");
      ctx.fill();
    }
  }

  function label(actor) {
    const { point, base, size, height: bodyHeight, labelY, power } = actor;
    const numbers = settings.numbers && style.positions;
    const top = style.positions ? (labelY ?? base - (bodyHeight ?? size)) - 5 * unit : point.y - 6 * unit;
    if (power && style.positions && power.icons?.length) {
      ctx.save();
      ctx.globalAlpha *= Math.min(1, (1 - power.progress) * 4);
      const y = top - unit * (16 + (numbers ? 11 : 0) + 8 * power.progress);
      power.icons.forEach((url, i) => {
        const icon = sprite(url);
        if (!icon) return;
        const x = point.x + (i - (power.icons.length - 1) / 2) * 19 * unit;
        ctx.beginPath();
        ctx.arc(x, y, 9 * unit, 0, Math.PI * 2);
        ctx.fillStyle = "#281e24";
        ctx.fill();
        ctx.lineWidth = 1.25 * unit;
        ctx.strokeStyle = "#ffe797";
        ctx.stroke();
        const scale = 15 * unit / Math.max(icon.width, icon.height);
        paint(icon, x - icon.width * scale / 2, y - icon.height * scale / 2, icon.width * scale, icon.height * scale);
      });
      ctx.restore();
    }
    troopLabel(ctx, actor, point.x, top, unit, font, style.health, numbers);
  }

  return {
    anchors,
    draw(scenery, drawScenery) {
      if (style.positions) {
        for (const actor of air) shadow(actor);
        drawByDepth(ground, scenery, actor => { shadow(actor); body(actor); }, drawScenery);
        for (const actor of air) body(actor);
        departures();
      }
    },
    labels() {
      if (!style.health && !settings.clips && !settings.numbers) return;
      ctx.save();
      for (const actor of ground) label(actor);
      for (const actor of air) label(actor);
      ctx.restore();
    },
  };
}
