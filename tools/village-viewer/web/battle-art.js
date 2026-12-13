// Visual hints for the pinned 19.32.4 catalogue. No simulation or HP rules here.
const smallSummons = new Set([4_000_096, 4_000_141, 4_000_144]);
export const isHero = type => type >= 28_000_000 && type < 29_000_000;

export function actorSize(type, scale) {
  const base = isHero(type) ? 24 : type === 4_000_088 ? 22 : smallSummons.has(type) ? 10 : 18;
  // Follow the board at close range. At map scale keep a readable minimum.
  return base * Math.min(3.5, Math.max(.80, scale * 2));
}

const fire = { trail: "#f99549", head: "#fff0bb", radius: 2 };
const healing = { trail: "#76fcad", head: "#fffad1", radius: 2.4, glow: "#79ff9880" };
const frost = { trail: "#6bd4ff", head: "#e5fbff", radius: 2.1, glow: "#6dc9ff80" };
const arrow = { trail: "#61351e", head: "#fff0bd", radius: 1.4, shaft: true };
const bolt = { trail: "#43243a", head: "#ffd3ec", radius: 1.5, shaft: true };
const shell = { trail: "#d1b3a5a6", head: "#342c37", radius: 3, rim: "#ffac5c" };
const wind = { head: "#d8f6ff", radius: 2, wave: true };

// Indices in decoded/logic/projectiles.csv, excluding the two header rows.
export function projectileStyle(type) {
  const i = type - 6_000_000;
  if (i === 76) return wind;
  if (i === 45 || i === 214 || i === 268 || i === 459) return healing;
  if (i === 231 || i === 232 || i === 301 || i === 462 || i === 468) return frost;
  if (i >= 53 && i <= 59) return bolt;
  if ((i >= 10 && i <= 14) || (i >= 46 && i <= 52) || (i >= 69 && i <= 73) ||
      i === 60 || i === 162 || i === 163 || i === 300 || i === 304) return arrow;
  if ((i >= 0 && i <= 9) || (i >= 35 && i <= 44) || i === 233 || i === 306 ||
      i === 350 || i === 351 || i === 482) return shell;
  return fire;
}
