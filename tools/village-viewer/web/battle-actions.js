// Visual cues are derived only from already captured observations. The worker
// remains the authority for hits, disappearance, HP and the final score.
import { shotArcs } from "./battle-fx.js";
const TILE = 512;
const TOWER_SPELL = new Map([[26000044, "poison"], [26000046, "rage"],
  [26000048, "invisibility"], [26000130, "earthquake"]]);

export function motionEvents(data, exits, icon) {
  const powers = {};
  for (const [type, [tick, gear]] of Object.entries(data?.powers ?? {})) {
    powers[type] = { tick, icons: gear.map(([id, level]) => icon(id, level)).filter(Boolean) };
  }
  // Keep the distinction between an older worker and an observed empty list.
  const byId = exits && new Map();
  for (const [tick, id, reason] of exits ?? []) {
    if (!byId.has(id)) byId.set(id, []);
    byId.get(id).push({ tick, reason });
  }
  return { powers, wake: data?.wake, exits: byId };
}

function distance(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
function center(item) {
  return { x: item.x + (item.width ?? 1) / 2, y: item.y + (item.height ?? 1) / 2 };
}

// Allow for the live interpolation buffer. Without a usable order timestamp,
// keep the conservative fallback for a recording with Recall in the roster.
export function recallGuard(events, tickMs, possible = false) {
  const casts = (events ?? []).filter(e => (e.sourceId ?? e.source_id) === 26000053 && e.status !== "rejected");
  if (!casts.length || casts.some(e => !Number.isFinite(e.tick))) return () => possible || casts.length > 0;
  return tick => casts.some(e => {
    const ms = (tick - e.tick) * tickMs;
    return ms >= -250 && ms < 1800;
  });
}

export function shotOrigin(row, candidates) {
  const [, , x, y, dx, dy] = row;
  const length = Math.hypot(dx, dy);
  if (!length || !Number.isFinite(length)) return;
  const ux = dx / length, uy = dy / length;
  let best, first = Infinity, second = Infinity;
  for (const candidate of candidates) {
    const sx = x / TILE - candidate.x, sy = y / TILE - candidate.y;
    const along = sx * ux + sy * uy, side = Math.abs(sx * uy - sy * ux);
    // Reject projectiles that were already well into their flight when
    // sampling started, or a shot that crosses another defense's line.
    if (along < -.35 || along > (candidate.building ? 2.45 : 1.4) || side > .62) continue;
    const error = side * 2 + Math.abs(along) * .32;
    if (error < first) {
      second = first;
      first = error;
      best = candidate;
    } else if (error < second) second = error;
  }
  if (best && second - first > .25) {
    return { ...best, angle: (Math.atan2(dy, dx) * 180 / Math.PI + 360) % 360 };
  }
}

// The trial clock is coarser than the engine capture. Index the first two
// samples of each projectile before playback, so seeking or playing at 4x
// cannot turn an in-flight projectile into a new launch.
export function trialFiringTimeline(previous, window, items, targets) {
  const samples = (previous?.samples.filter(([t]) => t < window.first) ?? []).concat(window.samples);
  const hints = { ...previous?.hints, ...window.hints };
  const byTick = new Map(samples.map(row => [row[0], row]));
  const arcs = shotArcs();
  arcs.observe(samples, hints, 16);
  const sources = new Map(), cues = new Map(), seen = new Set();
  for (const target of targets) {
    const name = items[target.i].key;
    if (!sources.has(name)) sources.set(name, []);
    sources.get(name).push({ id:target.i, x:target.x, y:target.y, building:true });
  }
  function cue(index, tick, angle, direct) {
    if (!targets[index]) return;
    if (!cues.has(index)) cues.set(index, []);
    cues.get(index).push({ tick, angle, direct });
  }
  for (const [t, shots, links] of samples) {
    for (const [id, type] of shots) {
      if (seen.has(id)) continue;
      seen.add(id);
      const launch = arcs.launch(id);
      if (!launch?.row) continue;
      const owners = hints[type]?.buildings;
      if (!owners) continue;
      const origin = shotOrigin(launch.row, owners.flatMap(name => sources.get(name) ?? []));
      if (origin) cue(origin.id, t, origin.angle * Math.PI / 180, false);
    }
    for (const [source, , tx, ty] of links) {
      const target = targets[source - 500000000];
      if (target) cue(target.i, t, Math.atan2(ty / TILE - target.y, tx / TILE - target.x), true);
    }
  }
  return { samples, hints, arcs, at(tick, targets) {
    const now = tick * 50 / 16, t = 2 * Math.floor(now / 2);
    const current = byTick.get(t)?.[1] ?? [];
    const before = byTick.get(t - 2)?.[1] ?? [];
    const after = byTick.get(t + 2)?.[1] ?? [];
    const shots = current.map(([id, type, x, y]) => {
      const next = after.find(r => r[0] === id);
      const old = before.find(r => r[0] === id);
      const dx = next ? next[2]-x : old ? x-old[2] : 0;
      const dy = next ? next[3]-y : old ? y-old[3] : 0;
      const k = next ? (now-t)/2 : 0;
      return [id, type, x+k*dx, y+k*dy, dx, dy];
    });
    // A single short-range sample may land between adjacent display frames.
    for (const row of before) {
      if (now-t < 1.125 && arcs.launch(row[0])?.tick === t-2 && !current.some(r => r[0] === row[0]))
        shots.push(row);
    }
    const beams = new Map();
    for (let dt=0; dt<=6; dt+=2) for (const row of byTick.get(t-dt)?.[2] ?? []) {
      const key = row[0] + "/" + row[1];
      const source = items[row[0]-500000000]?.key;
      if (!source || source === "Crusher" || (dt && source === "Inferno Tower")) continue;
      if (!beams.has(key)) beams.set(key, row);
    }
    for (const {i,def} of targets) {
      if (!def.weapon) continue;
      const list = cues.get(i) ?? [];
      const last = list.findLast(c => c.tick <= now);
      targets[i].aim = last && now-last.tick < 95 ? last.angle : undefined;
      targets[i].fired = last && last.tick * 16 / 50;
      targets[i].direct = last?.direct;
      targets[i].awake = last && list[0].tick * 16 / 50;
    }
    return { shots, beams:[...beams.values()] };
  }};
}

export function actionTimeline() {
  const buildings = new Map(), actors = new Map(), deaths = new Map();
  const shots = new Map(), spells = new Set(), byName = new Map();
  let scene, previous, lastTick, recallTick, tickMs, index, jumped, hall;
  const targets = new Set();
  function reset() {
    buildings.clear(); actors.clear(); deaths.clear(); shots.clear(); spells.clear(); byName.clear();
    previous = scene = index = hall = undefined;
    targets.clear();
    recallTick = lastTick = -Infinity;
  }
  reset();

  function state(id) {
    if (!buildings.has(id)) buildings.set(id, {});
    return buildings.get(id);
  }

  return {
    reset, buildings, actors, deaths,
    begin(tick, step, catalog, placements) {
      // A seek or a tab returning from sleep is a snapshot, not a simultaneous
      // deployment of every survivor and activation of all spent traps.
      jumped = Number.isFinite(lastTick) && (tick < lastTick || (tick - lastTick) * step > 500);
      if (tick < lastTick || placements !== scene) reset();
      if (jumped) {
        previous = undefined;
        actors.clear();
        deaths.clear();
      }
      if (!scene) {
        scene = placements;
        for (const item of placements.values()) {
          if (item.kind !== "building") continue;
          if (item.hitpoints > 0) targets.add(item.id);
          if (item.name === "Town Hall") hall = item;
          if (!byName.has(item.name)) byName.set(item.name, []);
          byName.get(item.name).push({ id: item.id, ...center(item), building: true });
        }
      }
      lastTick = tick;
      index = catalog;
      tickMs = step;
      for (const [id, death] of deaths) if ((tick - death.tick) * step > 850) deaths.delete(id);
      return jumped;
    },
    townHall(health, destroyed, tracks) {
      if (!hall || hall.level < 12 || destroyed?.has(hall.id)) return;
      const cue = state(hall.id);
      if (cue.activation !== undefined) return;
      const settings = index?.settings?.["Town Hall/" + hall.level];
      let wake = false;
      if (settings?.onDamage) {
        const hp = health?.get(hall.id);
        wake = hp?.hp > 0 && hp.hp < hp.maxHp;
        // The percentage is a visual estimate from observed buildings. Walls,
        // traps and empty flags must not open the roof.
        if (!wake && targets.size && destroyed?.size * 2 >= targets.size) {
          let gone = 0;
          for (const id of destroyed) if (targets.has(id)) gone++;
          wake = gone * 2 >= targets.size;
        }
      } else if (hall.level === 17) {
        wake = tracks?.some(unit => unit.team === 0) || destroyed?.size > 0;
      } else if (hall.level >= 18) {
        wake = tracks?.some(unit => unit.team === 1 && unit.info?.guardian);
      }
      if (wake) cue.activation = jumped ? -Infinity : lastTick;
    },
    defenses(rows, idFor, first = false) {
      for (const [native, , spent, angle, tier] of rows) {
        const id = idFor(native, spent);
        const info = state(id);
        if (spent && info.trigger === undefined) info.trigger = first || jumped ? -Infinity : lastTick;
        if (angle >= 0) info.angle = angle;
        if (tier > 0 && tier !== info.tier) {
          if (!first && !jumped && tier > (info.tier ?? 1)) info.transition = lastTick;
          info.tier = tier;
        }
      }
    },
    beams(rows, idFor) {
      for (const [native, , , , , , kind] of rows) {
        if (kind === 1000019) state(idFor(native, false)).trigger ??= jumped ? -Infinity : lastTick;
      }
    },
    spells(rows, destroyed, setting) {
      for (const [id, kind, x, y] of rows) {
        if (kind === 26000053) recallTick = lastTick;
        if (spells.has(id)) continue;
        spells.add(id);
        const mode = TOWER_SPELL.get(kind);
        if (!mode || jumped) continue;
        const eligible = (byName.get("Spell Tower") ?? []).filter(tower =>
          !destroyed.has(tower.id) && setting(scene.get(tower.id)) === mode &&
          distance(tower, { x: x / TILE, y: y / TILE }) < 5);
        if (eligible.length === 1) state(eligible[0].id).shot = lastTick;
      }
    },
    orders(events) {
      for (const tower of byName.get("Eagle Artillery") ?? []) {
        const tick = events?.wake?.[scene.get(tower.id).level];
        if (tick <= lastTick) state(tower.id).activation ??= tick;
      }
      if (!events?.powers || !previous) return;
      for (const a of previous.values()) {
        if (a.team !== 0) continue;
        const power = events.powers[a.type];
        if (power?.tick <= lastTick) {
          const cue = actors.get(a.id);
          cue.ability = power.tick;
          cue.icons = power.icons;
        }
      }
    },
    units(tracks, recallPossible = false, exits) {
      const current = new Map(tracks.map(a => [a.id, a]));
      const newUnits = [];
      for (const a of tracks) {
        deaths.delete(a.id);
        const old = previous?.get(a.id);
        if (!old || old.type !== a.type) {
          actors.set(a.id, { born: previous && lastTick > 0 ? lastTick : -Infinity });
          if (previous && index?.summons) newUnits.push(a);
        } else {
          const cue = actors.get(a.id);
          if (a.hp >= 0 && old.hp > a.hp) cue.hurt = lastTick;
          if (a.flying && old.flying === false) cue.lift = lastTick;
          if (a.moving !== old.moving) cue[a.moving ? "start" : "stop"] = lastTick;
        }
      }
      for (const a of newUnits) {
        const summoners = tracks.filter(other => index.summons[other.type] === a.type &&
          other.team === a.team && distance(other, a) <= TILE * 3);
        if (summoners.length !== 1) continue;
        const caster = actors.get(summoners[0].id);
        if (lastTick - (caster.summon ?? -Infinity) > 10) caster.summon = lastTick;
      }
      for (const [id, old] of previous ?? []) {
        if (current.has(id)) continue;
        const info = actors.get(id);
        // Live interpolation can remove an actor slightly ahead of its
        // confirmed sample. Never infer a reason if the worker supports exits.
        const exit = exits?.get(id)?.find(e => e.tick > info.born && e.tick >= old.tick && (e.tick - lastTick) * tickMs <= 650 &&
          (lastTick - e.tick) * tickMs < 350);
        const lethal = old.max > 0 && old.hp >= 0 && old.hp / old.max <= .35 &&
          (lastTick - info.hurt) * tickMs <= 650 && (lastTick - old.tick) * tickMs <= 300;
        if (exits ? exit?.reason === 1 :
            lethal && !(old.team !== 1 && (recallPossible || (lastTick-recallTick)*tickMs < 1200))) {
          deaths.set(id, { ...old, tick: exit?.tick ?? lastTick });
          if (deaths.size > 24) deaths.delete(deaths.keys().next().value);
        }
        actors.delete(id);
      }
      previous = current;
    },
    projectiles(rows, destroyed, arcs) {
      if (!index?.sources) return;
      for (const row of rows) {
        const [id, type] = row;
        if (shots.has(id) || !(row[4] || row[5])) continue;
        shots.set(id, lastTick);
        if (shots.size > 1024) shots.delete(shots.keys().next().value);
        const weapon = hall && index.settings?.["Town Hall/" + hall.level]?.projectile;
        const sources = weapon === type ? { buildings: ["Town Hall"] } : index.sources[type];
        if (!sources) continue;
        const choices = (sources.buildings ?? []).flatMap(name => byName.get(name) ?? [])
          .filter(candidate => !destroyed.has(candidate.id));
        if (sources.actors && previous) for (const a of previous.values()) {
          if (sources.actors.includes(a.type)) choices.push({ id:a.id, x:a.x / TILE, y:a.y / TILE });
        }
        const launch = arcs?.launch?.(id);
        const origin = shotOrigin(launch?.row ?? row, choices);
        if (!origin) continue;
        const stamp = launch?.tick ?? lastTick;
        if (stamp > lastTick || (lastTick - stamp) * tickMs > 500) continue;
        if (origin.building) {
          const info = state(origin.id);
          if (origin.id === hall?.id) info.activation ??= -Infinity;
          const item = scene.get(origin.id);
          const count = index.settings?.[item.name + "/" + item.level]?.crew?.count;
          if (count > 1) {
            // A multi-archer volley may leave in several consecutive samples.
            if (!info.volley || (stamp - info.volley.start) * tickMs > 160)
              info.volley = { start: stamp, angles: [] };
            if (info.volley.angles.length < count) info.volley.angles.push(origin.angle);
          }
          info.aim = origin.angle;
          info.shot = stamp;
        } else {
          const cue = actors.get(origin.id);
          cue.shot = stamp;
          cue.projectile = id;
        }
      }
    }
  };
}
