import { withActorVisuals } from "./battle-actors.js";

// Compare the order itself, excluding any outcome and display metadata.
export function firstOrderChange(a,b) {
  for (let index=0; index<Math.max(a.length,b.length); index++) {
    const x=a[index], y=b[index];
    if (x && y && (x.sourceId ?? x.source_id) === (y.sourceId ?? y.source_id) &&
        ["kind","tick","x","y","count"].every(key=>x[key]===y[key])) continue;
    const side = !y || (x && x.tick < y.tick) ? 0 : 1;
    return {index,side,order:side ? y : x};
  }
  return null;
}

const UI_INTERVAL_MS = 250;
const MARKER_LIFETIME_MS = 650;
export const beamKey = ([source, target]) => `${source}:${target}`;

export function sampledTimeline(snapshots, render, {
  trails = false, key = row => row[0], emitInitialEmpty = trails, interpolate = true, actorVisuals,
} = {}) {
  let index = -1;
  let moving = new Map();
  let trailFrom = new Map();
  let observed;

  return {
    get nextTick() { return snapshots[index + 1]?.[0] ?? Infinity; },
    get moving() { return moving.size > 0; },
    draw(tick) {
      const previous = index;
      while (snapshots[index + 1]?.[0] <= tick) index += 1;
      if (index < 0) return false;
      const [currentTick, raw] = snapshots[index];
      if (previous !== index) observed = withActorVisuals(raw, actorVisuals?.[index]?.[1]);
      const rows = observed;
      const next = snapshots[index + 1];
      if (previous !== index) {
        moving = new Map();
        if (trails) trailFrom = new Map((snapshots[index - 1]?.[1] ?? []).map(row => [key(row), row]));
        if (interpolate && next && rows.length) {
          const byId = new Map(next[1].map(row => [key(row), row]));
          for (const row of rows) {
            const [, type, x, y] = row;
            const identity = key(row);
            const target = byId.get(identity);
            if (target?.[1] !== type || (target[2] === x && target[3] === y)) continue;
            if (actorVisuals && Math.hypot(target[2] - x, target[3] - y) > 5 * 512) continue;
            moving.set(identity, target);
          }
        }
      }
      if (previous === index && !moving.size) return false;
      if (!rows.length && !(snapshots[previous]?.[1].length) && !(emitInitialEmpty && previous < 0)) return false;
      const fraction = moving.size ? (tick - currentTick) / (next[0] - currentTick) : 0;
      render(fraction > 0 || trails ? rows.map(row => {
        const identity = key(row);
        const target = moving.get(identity);
        const [id, type, x, y, ...rest] = row;
        if (!target) {
          const from = trails && trailFrom.get(identity);
          return from?.[1] === type ? [id, type, x, y, x - from[2], y - from[3]] : row;
        }
        const dx = target[2] - x;
        const dy = target[3] - y;
        return [id, type, x + dx * fraction, y + dy * fraction, ...(trails ? [dx, dy] : rest)];
      }) : rows);
      return true;
    },
  };
}

export function replayPlayback(replay, settings, callbacks) {
  const { tickMs, frames, deployments, result } = replay;
  const duration = result.finalTick * tickMs;
  const finalOnly = replay.visualization.capture === "final";
  const actors = replay.actorFrames?.length && callbacks.actors ?
    sampledTimeline(replay.actorFrames, callbacks.actors, { actorVisuals: replay.actorVisualFrames ?? [] }) : null;
  const shots = replay.projectileFrames?.length && callbacks.projectiles ?
    sampledTimeline(replay.projectileFrames, callbacks.projectiles, { trails: true }) : null;
  const beams = replay.beamFrames?.length && callbacks.beams ? sampledTimeline(replay.beamFrames, callbacks.beams, { key: beamKey }) : null;
  const spells = replay.spellFrames?.length && callbacks.spells ?
    sampledTimeline(replay.spellFrames, callbacks.spells, { interpolate: false }) : null;
  const defenses = replay.defenseFrames?.length && callbacks.defenses ?
    sampledTimeline(replay.defenseFrames, callbacks.defenses, { interpolate: false, emitInitialEmpty: true }) : null;
  const markers = new Map();
  let speed = settings.speed;
  let interval = 1000 / settings.fps;
  let elapsed = 0;
  let lastTime = performance.now();
  let lastDraw = -Infinity;
  let lastProgress = -Infinity;
  let frameIndex = 0;
  let orderIndex = 0;
  let timer;
  let stopped = false, paused = false;

  function drawState(now, tick, done) {
    if (callbacks.clock?.(tick, done)) lastDraw = now;
    const first = frameIndex;
    while (frames[frameIndex]?.tick <= tick) frameIndex += 1;

    let markersChanged = false;
    let order;
    if (done) {
      markersChanged = markers.size > 0;
      markers.clear();
      if (orderIndex < deployments.length) order = deployments.at(-1);
      orderIndex = deployments.length;
    } else {
      for (const [tile, marker] of markers) {
        if (marker.expires <= now) {
          markers.delete(tile);
          markersChanged = true;
        }
      }
      while (deployments[orderIndex]?.tick <= tick) {
        order = deployments[orderIndex++];
        const remaining = MARKER_LIFETIME_MS - (tick - order.tick) * tickMs / speed;
        if (remaining > 0 && Number.isFinite(order.x) && Number.isFinite(order.y)) {
          markers.set(`${order.x},${order.y}`, { ...order, expires: now + remaining,
            portrait: callbacks.portrait(order) });
          markersChanged = true;
        }
      }
    }
    if (first !== frameIndex || markersChanged) {
      callbacks.draw(frames.slice(first, frameIndex), markersChanged ? [...markers.values()] : undefined);
      lastDraw = now;
    }
    if (actors?.draw(tick)) lastDraw = now;
    if (defenses?.draw(tick)) lastDraw = now;
    if (shots) {
      if (done) callbacks.projectiles([]);
      else if (shots.draw(tick)) lastDraw = now;
    }
    if (beams) {
      if (done) callbacks.beams([]);
      else if (beams.draw(tick)) lastDraw = now;
    }
    if (spells) {
      if (done) callbacks.spells([]);
      else if (spells.draw(tick)) lastDraw = now;
    }
    if (order) callbacks.order(order);
  }

  function schedule(now) {
    const nextTick = Math.min(frames[frameIndex]?.tick ?? Infinity, deployments[orderIndex]?.tick ?? Infinity,
      actors?.nextTick ?? Infinity, shots?.nextTick ?? Infinity, beams?.nextTick ?? Infinity, spells?.nextTick ?? Infinity,
      defenses?.nextTick ?? Infinity);
    let nextChange = actors?.moving || shots?.moving || beams?.moving || callbacks.animating?.() ?
      0 : (nextTick * tickMs - elapsed) / speed;
    for (const marker of markers.values()) nextChange = Math.min(nextChange, marker.expires - now);
    const nextDraw = Math.max(lastDraw + interval - now, nextChange);
    const delay = Math.min(nextDraw, lastProgress + UI_INTERVAL_MS - now, (duration - elapsed) / speed);
    timer = setTimeout(() => advance(performance.now()), Math.max(1, delay));
  }

  function advance(now, instant = false, settingsUpdate) {
    if (stopped) return;
    clearTimeout(timer);
    if (paused && !instant) {
      if (settingsUpdate) {
        speed = settingsUpdate.speed;
        interval = 1000 / settingsUpdate.fps;
      }
      return;
    }
    elapsed = Math.min(duration, elapsed + Math.max(0, now - lastTime) * speed);
    lastTime = now;
    if (settingsUpdate) {
      speed = settingsUpdate.speed;
      interval = 1000 / settingsUpdate.fps;
    }
    if (finalOnly || instant) elapsed = duration;
    const done = elapsed >= duration;
    const untilDraw = interval - (now - lastDraw);
    if (done && !finalOnly && !instant && untilDraw > 0 &&
        (frames[frameIndex] || markers.size || (actors && actors.nextTick <= result.finalTick))) {
      timer = setTimeout(() => advance(performance.now()), untilDraw);
      return;
    }
    if (done || now - lastDraw >= interval) drawState(now, elapsed / tickMs, done);
    if (done || now - lastProgress >= UI_INTERVAL_MS) {
      callbacks.progress(elapsed, duration);
      lastProgress = now;
    }
    if (done) {
      stopped = true;
      callbacks.finish();
    } else {
      schedule(now);
    }
  }

  return {
    // The Studio owns the clock. A backward seek rebuilds all incremental
    // timelines, including the damage deltas, in its renderer.
    drawAt(tick) {
      if (!stopped) drawState(tick * tickMs, tick, tick >= result.finalTick);
    },
    start() { advance(performance.now(), settings.instant); },
    update(next) { advance(performance.now(), next.instant, next); },
    get paused() { return paused; },
    get tick() { return elapsed / tickMs; },
    setPaused(value) {
      if (stopped || paused === value) return;
      const now = performance.now();
      if (value) {
        advance(now);
        clearTimeout(timer);
        paused = !stopped;
      } else {
        paused = false;
        lastTime = now;
        advance(now);
      }
    },
    finish() { advance(performance.now(), true); },
    stop() { stopped = true; clearTimeout(timer); },
  };
}
