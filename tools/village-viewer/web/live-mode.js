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

  function release(id) {
    return post(`/api/live/${encodeURIComponent(id)}/step`, { control: "close" }, { keepalive: true }).catch(() => {});
  }

  function close() {
    generation += 1;
    clearTimeout(timer);
    const released = session && release(session.id);
    session = undefined;
    pending = Promise.resolve();
    return released;
  }

  function schedule(delay = session?.status === "paused" ? PAUSED_INTERVAL : POLL_INTERVAL) {
    clearTimeout(timer);
    if (session && session.status !== "finished") timer = setTimeout(() => send({}, true), delay);
  }

  function send(body, poll = false) {
    if (!session || session.status === "finished") return Promise.resolve();
    const version = generation;
    const route = `/api/live/${encodeURIComponent(session.id)}/step`;
    clearTimeout(timer);
    pending = pending.then(async () => {
      if (version !== generation || session?.status === "finished") return;
      try {
        const next = await post(route, body);
        if (version !== generation) return;
        session = next;
        onState(next, poll ? "poll" : "command");
        schedule();
      } catch (error) {
        if (version !== generation) return;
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
    send,
    close,
  };
}

export function liveActorMotion(draw) {
  let animation;
  let shown = [];
  let previousTick = -1;

  function reset() {
    cancelAnimationFrame(animation);
    shown = [];
    previousTick = -1;
  }

  return {
    reset,
    draw(rows, tick, tickMs, advancing) {
      if (advancing && tick === previousTick) return;
      cancelAnimationFrame(animation);
      const duration = Math.min(160, (tick - previousTick) * tickMs);
      previousTick = tick;
      if (rows.length === shown.length && rows.every((row, index) =>
        row.every((value, column) => shown[index][column] === value))) return;
      const previous = new Map(shown.map(row => [row[0], row]));
      const moving = advancing && duration > 0 && rows.some(([id, type, x, y]) => {
        const old = previous.get(id);
        return old?.[1] === type && (old[2] !== x || old[3] !== y);
      });
      if (!moving) {
        shown = rows;
        draw(shown);
        return;
      }
      const started = performance.now();
      function animate(now) {
        const fraction = Math.min(1, (now - started) / duration);
        shown = fraction === 1 ? rows : rows.map(row => {
          const [id, type, x, y, ...health] = row;
          const old = previous.get(id);
          if (old?.[1] !== type) return row;
          return [id, type, old[2] + fraction * (x - old[2]), old[3] + fraction * (y - old[3]), ...health];
        });
        draw(shown);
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
