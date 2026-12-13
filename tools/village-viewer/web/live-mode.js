import { api, t } from "./i18n.js";
import { sampledTimeline } from "./replay-playback.js";

const POLL_INTERVAL = 150;
const PAUSED_INTERVAL = 1000;
const PROJECTILE_BUFFER_MS = 176;

async function post(path, body, options = {}) {
  const response = await api(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    ...options,
  });
  const state = await response.json();
  if (!response.ok) {
    const error = new Error(state.error || t("engine_no_reply"));
    error.status = response.status;
    throw error;
  }
  return state;
}

export function liveBattle(onState, onError) {
  let session;
  let generation = 0;
  let timer;
  let pending = Promise.resolve();
  let heldTile;

  function release(id) {
    return post(`/api/live/${encodeURIComponent(id)}/step`, { control: "close" }, { keepalive: true }).catch(() => {});
  }

  function close() {
    generation += 1;
    clearTimeout(timer);
    const released = session && release(session.id);
    session = undefined;
    heldTile = undefined;
    pending = Promise.resolve();
    return released;
  }

  function schedule(delay = session?.status === "paused" ? PAUSED_INTERVAL : POLL_INTERVAL) {
    clearTimeout(timer);
    if (session && session.status !== "finished") {
      timer = setTimeout(() => send(heldTile ? { hold: { ...heldTile } } : {}, true), delay);
    }
  }

  function send(body, poll = false) {
    if (!session || session.status === "finished") return Promise.resolve();
    const version = generation;
    const sentHold = heldTile;
    const route = `/api/live/${encodeURIComponent(session.id)}/step`;
    clearTimeout(timer);
    pending = pending.then(async () => {
      if (version !== generation || session?.status === "finished") return;
      try {
        const next = await post(route, body);
        if (version !== generation) return;
        session = next;
        if ((body.hold && sentHold === heldTile && !next.holding) ||
            next.status === "paused" || next.status === "finished") heldTile = undefined;
        onState(next, poll ? "poll" : "command");
        schedule();
      } catch (error) {
        if (version !== generation) return;
        if (body.hold && sentHold === heldTile) heldTile = undefined;
        const lost = error.status === 404 || error.status === 410;
        onError(error, { poll, lost });
        if (lost) close();
        else schedule(1000);
      }
    });
    return pending;
  }

  return {
    async start(payload) {
      close();
      const version = generation;
      try {
        const next = await post("/api/live", payload);
        if (version !== generation) {
          void release(next.id);
          return;
        }
        session = next;
        onState(next, "start");
        schedule();
      } catch (error) {
        if (version === generation) onError(error, { starting: true });
      }
    },
    startHold(source, { x, y }) {
      heldTile = { x, y };
      return send({ hold: { ...heldTile, source_id: source } });
    },
    aimHold({ x, y }) {
      if (heldTile) Object.assign(heldTile, { x, y });
    },
    stopHold() {
      if (!heldTile) return;
      heldTile = undefined;
      return send({ hold: null });
    },
    send,
    close,
  };
}

export function liveActorMotion(draw, clock, active) {
  let animation;
  let shown = [];
  let wasMoving = false;
  let previousTick = -1;
  let visibleTick = -1;

  function reset() {
    cancelAnimationFrame(animation);
    shown = [];
    wasMoving = false;
    previousTick = -1;
    visibleTick = -1;
  }

  return {
    reset,
    draw(rows, tick, tickMs, advancing) {
      if (advancing && tick === previousTick) return;
      cancelAnimationFrame(animation);
      const start = visibleTick < 0 || !advancing ? tick : Math.min(tick, visibleTick);
      const duration = Math.min(160, (tick - start) * tickMs);
      previousTick = tick;
      const same = rows.length === shown.length && rows.every((row, index) =>
        row.length === shown[index].length && row.every((value, column) => shown[index][column] === value));
      const previous = new Map(shown.map(row => [row[0], row]));
      function canBlend([id, type, x, y]) {
        const old = previous.get(id);
        return old?.[1] === type && (old[2] !== x || old[3] !== y) && Math.hypot(x - old[2], y - old[3]) <= 5 * 512;
      }
      const moving = !same && rows.some(canBlend);
      // Emit the first stationary observation too. Without it a walk could
      // remain active until HP or another unrelated field changed.
      let settling = same && wasMoving;
      wasMoving = moving;
      if (!duration || !(moving || active?.())) {
        visibleTick = tick;
        clock?.(tick);
        shown = rows;
        if (!same || settling) draw(shown);
        return;
      }
      const started = performance.now();
      function animate(now) {
        const fraction = Math.max(0, Math.min(1, (now - started) / duration));
        visibleTick = start + fraction * (tick - start);
        clock?.(visibleTick);
        shown = !moving || fraction === 1 ? rows : rows.map(row => {
          const [id, type, x, y, ...health] = row;
          const old = previous.get(id);
          if (!canBlend(row)) return row;
          return [id, type, old[2] + fraction * (x - old[2]), old[3] + fraction * (y - old[3]), ...health];
        });
        if (moving || (!same && fraction === 0) || (settling && fraction > 0)) {
          draw(shown);
          settling = false;
        }
        if (fraction < 1) animation = requestAnimationFrame(animate);
      }
      animate(started);
    },
  };
}

export function liveProjectileMotion(draw, { trails = true, key } = {}) {
  let animation;
  let visible = false;
  let drawnTick = -1;
  let sourceTick = -1;

  function render(rows) {
    if (visible || rows.length) draw(rows);
    visible = rows.length > 0;
  }

  function reset() {
    cancelAnimationFrame(animation);
    render([]);
    sourceTick = drawnTick = -1;
  }

  return {
    reset,
    draw(frames, tick, tickMs, advancing) {
      if (!frames?.some(([, rows]) => rows.length)) {
        reset();
        return;
      }
      if (advancing && tick === sourceTick) return;
      cancelAnimationFrame(animation);
      sourceTick = tick;
      const timeline = sampledTimeline(frames, render, { trails, key, emitInitialEmpty: true });
      const started = performance.now();
      const buffer = Math.min(PROJECTILE_BUFFER_MS, (tick - frames[0][0]) * tickMs);
      function animate(now) {
        const buffered = tick + (now - started - buffer) / tickMs;
        drawnTick = advancing ? Math.max(drawnTick, Math.min(tick, buffered)) : tick;
        timeline.draw(drawnTick);
        if (advancing && drawnTick < tick) animation = requestAnimationFrame(animate);
      }
      animate(started);
    },
  };
}
