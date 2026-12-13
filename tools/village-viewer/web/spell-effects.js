// Zone effects use the position and radius reported by the replay worker.
// The worker reports a per-building Freeze flag, but no per-actor buff flags.
export const frozenSprite = { color: "#b1edff", tint: .58, priority: 5 };
const heal = { color: "#ffe59d", tint: .32, priority: 2 };
const rage = { color: "#ed8cf4", tint: .42, priority: 2 };
const haste = { color: "#ff81ac", tint: .38, priority: 2 };
const poison = { color: "#ffa967", tint: .41, priority: 3 };
const impact = { color: "#ffcc86", tint: .42, priority: 3 };
const hidden = { color: "#c5eafb", tint: .40, opacity: .48, priority: 4 };
const overgrowth = { color: "#9bd66b", tint: .58, priority: 4 };
const jump = { color: "#bcf565", tint: .38, priority: 2 };
const styles = new Map([
  [26_000_000, [impact, true, true]],
  [26_000_001, [heal, true]],
  [26_000_002, [rage, true]],
  [26_000_003, [jump, false, "wall"]],
  [26_000_005, [frozenSprite, true]],
  [26_000_007, [poison, true]],
  [26_000_009, [poison, true]],
  [26_000_010, [impact, false, true]],
  [26_000_011, [haste, true]],
  [26_000_018, [frozenSprite, true]],
  [26_000_023, [frozenSprite, true]],
  [26_000_026, [haste, true]],
  [26_000_029, [frozenSprite, true]],
  [26_000_032, [frozenSprite, true]],
  [26_000_034, [rage, true]],
  [26_000_035, [hidden, true, "building"]],
  [26_000_036, [frozenSprite, true]],
  [26_000_037, [poison, true]],
  [26_000_043, [poison, true]],
  [26_000_044, [poison, true]],
  [26_000_046, [rage, true, "building"]],
  [26_000_048, [hidden, true, "building"]],
  [26_000_070, [overgrowth, false, "building"]],
]);

export function activeSpellEffects(rows) {
  const actors = [], buildings = [];
  for (const [, id, x, y, radius, applied] of rows) {
    const style = applied && styles.get(id);
    if (!style || radius <= 0) continue;
    const [effect, onActors, onBuildings] = style;
    const zone = { id, x, y, radiusSquared: radius * radius, effect, onBuildings };
    if (onActors) actors.push(zone);
    if (onBuildings) buildings.push(zone);
  }
  return { actors, buildings };
}

// Narrow a geometric estimate only when the observed side or the local tables
// rule out an effect. A spell's ID alone does not generally identify its owner.
function actorExcluded(id, actor) {
  const { info, team, flying, spells } = actor;
  const rules = spells?.[id];
  if (team === 1 && [26_000_001, 26_000_002, 26_000_011, 26_000_037, 26_000_043, 26_000_044].includes(id)) return true;
  if (team === 0 && [26_000_000, 26_000_005, 26_000_009, 26_000_046].includes(id)) return true;
  if (info?.immuneHealing && id === 26_000_001) return true;
  if (flying && rules?.poisonAir === false && styles.get(id)?.[0] === poison) return true;
  if (!info || !rules?.immune) return false;
  const group = info.guardian ? "guardian" : info.totem ? "totem" :
    info.kind === "hero" || info.kind === "siege" ? info.kind : "other";
  return rules.immune.includes(group);
}

export function spellEffectAt(zones, x, y, right = x, bottom = y, kind, actor) {
  let result;
  for (const { id, x: centerX, y: centerY, radiusSquared, effect, onBuildings } of zones) {
    if (kind && onBuildings !== true && onBuildings !== kind) continue;
    if (result && result.priority > effect.priority) continue;
    const dx = Math.max(x - centerX, 0, centerX - right);
    const dy = Math.max(y - centerY, 0, centerY - bottom);
    if (dx * dx + dy * dy <= radiusSquared && !(actor && actorExcluded(id, actor))) result = effect;
  }
  return result;
}

// Visual categories for the 19.32.4 spell table. This filter is only for painting
// the ground. Keep the original state for targeting, tinting and inspection.
const WARDEN_RANGE = 26_000_054;
const TREANT_WALL_DAMAGE = 26_000_068;
const WARDEN_BUFFS = new Set([26_000_012, 26_000_079, 26_000_083]);
const colors = new Map([
  [26_000_000, "#c2d0ff"], [26_000_001, "#f6d280"], [26_000_002, "#ed8cf4"],
  [26_000_003, "#bcf565"], [26_000_005, "#9de9ff"], [26_000_009, "#ffa967"],
  [26_000_010, "#f4b77a"], [26_000_011, "#ff81ac"], [26_000_012, "#fff09c"],
  [26_000_023, "#9de9ff"], [26_000_025, "#c7b5ee"], [26_000_030, "#ffc28a"],
  [26_000_035, "#a9eedb"], [26_000_046, "#ec76ff"], [26_000_053, "#6de5f0"],
  [WARDEN_RANGE, "#f6e5ad"], [26_000_064, "#bef097"], [26_000_070, "#aee883"],
  [26_000_079, "#ee8afb"], [26_000_083, "#ffeb89"], [26_000_087, "#7bdaff"],
  [26_000_099, "#ff7438"], [26_000_100, "#a5dc66"], [26_000_130, "#f4b77a"],
]);
const auras = new Set([WARDEN_RANGE, ...WARDEN_BUFFS, 26_000_064, 26_000_087]);
const impacts = new Set([26_000_030, 26_000_099, 26_000_100]);

export function zoneColor(type) {
  return colors.get(type) ?? styles.get(type)?.[0].color ?? "#d8edf8";
}

export function groundZones(rows) {
  const zones = [];
  for (const [, type, x, y, radius, applied] of rows) {
    // Root Riders have an internal wall damage radius with no deployment effect.
    if (type === TREANT_WALL_DAMAGE) continue;
    if (type === WARDEN_RANGE && rows.some(([, id, cx, cy, r, on]) =>
      WARDEN_BUFFS.has(id) && on && cx === x && cy === y && r === radius)) continue;
    const kind = auras.has(type) ? "aura" : impacts.has(type) ? "impact" : "spell";
    zones.push({ type, x, y, radius, applied, kind });
  }
  return zones;
}
