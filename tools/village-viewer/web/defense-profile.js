import { api, locale, t } from "./i18n.js";

const root = document.getElementById("defense-config");
let scene;
let selected;
let profile = {};
let catalogue;
let loading;

const roleName = role => t(`defense_role_${role}`);
const storageKey = scene => `village-defense-v1:${scene.defenseKey}`;

export function setDefenseScene(next) {
  if (next.defenseKey !== scene?.defenseKey) {
    profile = {};
    try {
      const saved = next.recorded ? null : JSON.parse(localStorage.getItem(storageKey(next)));
      if (saved && typeof saved === "object" && !Array.isArray(saved)) profile = saved;
    } catch { /* A missing or unreadable profile starts empty. */ }
  }
  scene = next;
  selected = undefined;
  root.hidden = true;
}

export function getDefenseProfile() {
  const placements = Object.fromEntries(scene?.objects.filter(item => Object.hasOwn(profile, item.id))
    .map(item => [item.id, profile[item.id]]) ?? []);
  return Object.keys(placements).length ? { format_version: 1, placements } : undefined;
}

function override(item) {
  const saved = profile[item.id];
  if (item.defense?.ammo === undefined || typeof saved !== "string") return saved;
  return saved === "unloaded" ? { ammo: 0 } : { mode: saved, ammo: item.defense.ammo };
}

const partialSettings = item => item.defense?.ammo !== undefined || item.defense?.role === "gear_tower";

export function defenseValue(item) {
  const saved = override(item);
  const initial = item.defense?.initial;
  if (partialSettings(item)) return { ...initial, ...saved };
  return saved === undefined ? initial : saved;
}

export function filledDefenseFields(item) {
  const fields = item.defense?.generated ?? [];
  const saved = override(item);
  if (saved === undefined) return fields;
  return partialSettings(item) ? fields.filter(field => !Object.hasOwn(saved, field)) : [];
}

export function defenseOrigin(item) {
  if (!item.defense || item.defense.role === "hero_hall") return null;
  if (filledDefenseFields(item).length) return "estimated";
  return override(item) === undefined ? "layout" : "manual";
}

function saveChoice(item, value, redraw = true) {
  if (value === undefined) delete profile[item.id];
  else profile[item.id] = value;
  try { localStorage.setItem(storageKey(scene), JSON.stringify(profile)); } catch { /* Keep this tab usable. */ }
  if (redraw) renderEditor();
  else updateOrigin(selected);
  document.dispatchEvent(new Event("village-defense-changed"));
}

export function inspectDefense(item) {
  if (selected === item) return;
  selected = item;
  renderEditor();
}

function node(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function select(id, label, options, value, onChange) {
  const field = node("select");
  field.id = id;
  field.setAttribute("aria-label", label);
  field.replaceChildren(...options.map(([caption, key]) => new Option(caption, key)));
  field.value = String(value);
  field.addEventListener("change", () => onChange(field.value));
  return field;
}

function group(label, ...fields) {
  const block = node("div", "defense-choice");
  block.append(node("span", "", label), ...fields);
  return block;
}

function levelSelect(id, name, levels, value, onChange) {
  return select(id, t("editor_item_level", { name }), levels.map(level => [t("short_level", { level }), level]), value,
    level => onChange(Number(level)));
}

function rosterEditor(item, title, choices) {
  const saved = defenseValue(item);
  const optional = item.defense.role === "hero";
  const options = [[t("defense_reset"), ""], ...choices.map(choice => [choice.name, choice.id])];
  if (optional) options.splice(1, 0, [t("defense_none"), "none"]);
  const picker = select(`defense-entity-${item.id}`, title, options, optional && saved === null ? "none" : saved?.id ?? "", value => {
    const choice = choices.find(option => option.id === value);
    saveChoice(item, choice ? { id: choice.id, level: choice.levels.at(-1) } : value ? null : undefined);
  });
  const choice = choices.find(option => option.id === saved?.id);
  if (!choice) return group(title, picker);
  return group(title, picker, levelSelect(`defense-level-${item.id}`, choice.name, choice.levels, saved.level,
    level => saveChoice(item, { id: choice.id, level }, false)));
}

function heroEditor(item, title) {
  const used = new Set(scene.objects.filter(other => other.id !== item.id && other.defense?.role === "hero")
    .map(other => defenseValue(other)?.id));
  const townHall = scene.generation.target_town_hall_level;
  const heroes = catalogue.heroes.filter(hero => !used.has(hero.id) && hero.requiredTownHall <= townHall)
    .map(hero => ({ ...hero, levels: hero.levels.filter(level => hero.townHallByLevel[level] <= townHall) }))
    .filter(hero => hero.levels.length);
  return rosterEditor(item, title, heroes);
}

function castleEditor(item) {
  const capacity = item.defense.capacity;
  const entries = (defenseValue(item) ?? []).map(entry => ({ ...entry }));
  const usage = () => entries.reduce((used, entry) => used + entry.count * (catalogue.units.get(entry.id)?.space ?? 0), 0);
  const status = node("p", "field-hint");
  const showUsage = () => { status.textContent = t("defense_castle_usage", { used: usage(), capacity }); };
  showUsage();
  const clearChoices = [[t("defense_reset"), ""], [t("defense_castle_empty"), "empty"]];
  if (entries.length) clearChoices.push([t("defense_role_castle"), "filled"]);
  const state = select(`defense-castle-state-${item.id}`, roleName("castle"), clearChoices,
    entries.length ? "filled" : Object.hasOwn(profile, item.id) ? "empty" : "",
    value => { if (value !== "filled") saveChoice(item, value === "empty" ? [] : undefined); });
  const available = [...catalogue.units.values()].filter(unit => !entries.some(entry => entry.id === unit.id));
  const add = select(`defense-add-${item.id}`, t("defense_add_troop"), [[t("defense_add_troop"), ""],
    ...available.map(unit => [unit.name, unit.id])], "", value => {
    const unit = catalogue.units.get(Number(value));
    if (!unit) return;
    if (usage() + unit.space > capacity) {
      add.value = "";
      status.textContent = t("defense_castle_capacity", { capacity });
      return;
    }
    saveChoice(item, [...entries, { id: unit.id, count: 1, level: unit.levels.at(-1) }]);
  });
  const list = node("div", "defense-castle-troops");
  for (const [index, entry] of entries.entries()) {
    const unit = catalogue.units.get(entry.id);
    if (!unit) continue;
    const row = node("div", "defense-castle-row");
    const count = node("input");
    count.type = "number";
    count.min = "1";
    count.max = String(capacity);
    count.value = entry.count;
    count.setAttribute("aria-label", t("editor_item_count", { name: unit.name }));
    count.addEventListener("change", () => {
      const number = count.valueAsNumber;
      if (!Number.isInteger(number) || number < 1 || usage() + (number - entry.count) * unit.space > capacity) {
        count.value = entry.count;
        status.textContent = t("defense_castle_capacity", { capacity });
        return;
      }
      entry.count = number;
      saveChoice(item, entries, false);
      showUsage();
    });
    const level = levelSelect(`defense-castle-level-${item.id}-${index}`, unit.name, unit.levels, entry.level, value => {
      entry.level = value;
      saveChoice(item, entries, false);
    });
    const remove = node("button", "icon-button", "×");
    remove.type = "button";
    remove.setAttribute("aria-label", t("editor_remove", { name: unit.name }));
    remove.addEventListener("click", () => saveChoice(item, entries.filter((_, position) => position !== index)));
    row.append(node("span", "", unit.name), count, level, remove);
    list.append(row);
  }
  return [group(roleName("castle"), state), add, status, list];
}

function saveField(item) {
  const state = { ...override(item) };
  return (key, value, redraw = true) => {
    if (value === undefined) delete state[key];
    else state[key] = value;
    saveChoice(item, Object.keys(state).length ? { ...state } : undefined, redraw);
  };
}

function gearTowerEditor(item) {
  const { options, levels } = item.defense;
  const values = defenseValue(item);
  const commit = saveField(item);
  const mode = select(`defense-mode-${item.id}`, t("defense_gear_mode"),
    [[t("defense_reset"), ""], ...options.map(option => [t(`defense_option_${option}`), option])],
    values.mode, value => commit("mode", value || undefined));
  const level = select(`defense-level-${item.id}`, t("defense_gear_level"),
    [[t("defense_reset"), ""], ...Object.keys(levels).map(value => [t("short_level", { level: value }), value])],
    values.level, value => commit("level", value ? Number(value) : undefined));
  return [group(t("defense_gear_mode"), mode), group(t("defense_gear_level"), level)];
}

function craftingEditor(item) {
  const choices = item.defense.crafted;
  const saved = defenseValue(item);
  const title = roleName("crafting_station");
  const options = [[t("defense_crafting_empty"), ""], ...Object.keys(choices).map(id => [t(`defense_crafted_${id}`), id])];
  const picker = select(`defense-entity-${item.id}`, title, options, saved?.id ?? "", id => {
    saveChoice(item, id ? { id, levels: choices[id].modules.map(levels => levels.at(-1)) } : null);
  });
  const controls = [group(title, picker)];
  const chosen = choices[saved?.id];
  if (!chosen) return controls;
  const labels = ["defense_crafting_hp", "defense_crafting_damage", "defense_crafting_effect"];
  chosen.modules.forEach((levels, position) => {
    const label = t(labels[position]);
    controls.push(group(label, levelSelect(`defense-crafting-module-${item.id}-${position}`, label, levels,
      saved.levels[position], level => {
        const updated = [...saved.levels];
        updated[position] = level;
        saveChoice(item, { id: saved.id, levels: updated });
      })));
  });
  return controls;
}

function ammunitionEditor(item) {
  const { role, options, ammo: capacity } = item.defense;
  const state = override(item) ?? {};
  const controls = [];
  const commit = saveField(item);
  if (options) {
    const choices = [[t("defense_reset"), ""], ...options.map(option => [t(`defense_option_${option}`), option])];
    controls.push(group(roleName(role),
      select(`defense-mode-${item.id}`, roleName(role), choices, defenseValue(item).mode ?? "",
        value => commit("mode", value || undefined))));
  }
  const shellCount = node("input");
  shellCount.type = "number";
  shellCount.min = "0";
  shellCount.max = String(capacity);
  shellCount.placeholder = item.defense.initial?.ammo ?? t("defense_ammo_placeholder");
  shellCount.value = state.ammo ?? "";
  shellCount.setAttribute("aria-label", t("defense_ammo"));
  shellCount.addEventListener("change", () => {
    if (!shellCount.validity.valid) {
      shellCount.reportValidity();
      return;
    }
    commit("ammo", shellCount.value === "" ? undefined : shellCount.valueAsNumber, false);
  });
  const full = node("button", "icon-button", t("defense_ammo_full"));
  full.type = "button";
  full.addEventListener("click", () => {
    shellCount.value = String(capacity);
    commit("ammo", capacity, false);
  });
  const row = node("div", "defense-ammo-row");
  row.append(shellCount, full);
  controls.push(group(t("defense_ammo_capacity", { capacity }), row));
  return controls;
}

function updateOrigin(item) {
  const caption = root.querySelector("[data-defense-origin]");
  if (!caption || !item) return;
  const sources = [];
  if (item.defense.layout !== undefined) sources.push(t("defense_from_layout"));
  if (filledDefenseFields(item).length) sources.push(t("defense_filled"));
  if (override(item) !== undefined) sources.push(t("defense_manual"));
  caption.textContent = sources.join(" · ");
}

function renderEditor() {
  root.replaceChildren();
  const settings = selected?.defense;
  root.hidden = !settings;
  if (!settings) return;
  if (!catalogue) {
    root.append(node("p", "field-hint", t("defense_loading")));
    loading ??= loadCatalogue();
    return;
  }
  const roles = [];
  const { role, options } = settings;
  if (role === "hero_hall") {
    const banners = scene.objects.filter(item => item.defense?.role === "hero");
    for (const banner of banners) root.append(heroEditor(banner, t("defense_banner", banner)));
    if (!banners.length) root.append(node("p", "field-hint", t("defense_no_banners")));
    else roles.push("hero");
  } else {
    roles.push(role);
    if (role === "hero") root.append(heroEditor(selected, roleName(role)));
    else if (role === "guardian") {
      const choices = Object.entries(catalogue.guardians).map(([id, entry]) => ({ id,
        name: t(`defense_guardian_${id}`), levels: entry.levels.filter(level => level <= settings.maxLevel) }));
      root.append(rosterEditor(selected, roleName(role), choices));
    } else if (role === "castle") root.append(...castleEditor(selected));
    else if (role === "gear_tower") root.append(...gearTowerEditor(selected));
    else if (role === "crafting_station") root.append(...craftingEditor(selected));
    else if (settings.ammo !== undefined) root.append(...ammunitionEditor(selected));
    else if (options) {
      const item = selected;
      const choices = [[t("defense_reset"), ""], ...options.map(option => [t(`defense_option_${option}`), option])];
      root.append(group(roleName(role), select(`defense-mode-${item.id}`, roleName(role), choices, defenseValue(item) ?? "",
        value => saveChoice(item, value || undefined))));
    }
    const caption = node("p", "field-hint");
    caption.dataset.defenseOrigin = "";
    root.append(caption);
    updateOrigin(selected);
  }
  if (roles.some(role => !catalogue.applied?.includes(role))) {
    root.append(node("p", "field-hint", t("defense_validation_pending")));
  }
}

async function loadCatalogue() {
  try {
    const response = await api("/api/defense-catalogue");
    if (!response.ok) throw new Error();
    catalogue = await response.json();
    catalogue.units = new Map(catalogue.units.sort((a, b) => a.name.localeCompare(b.name, locale)).map(unit => [unit.id, unit]));
    renderEditor();
  } catch {
    if (!root.hidden) root.replaceChildren(node("p", "field-hint is-error", t("defense_load_failed")));
  } finally {
    loading = undefined;
  }
}
