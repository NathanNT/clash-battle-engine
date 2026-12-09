import { api, locale, t } from "./i18n.js";

const groups = ["units", "spells", "heroes", "equipment", "sieges", "squads"];
const loadoutGroups = groups.filter(group => group !== "equipment");
const byId = id => document.getElementById(id);
const label = group => t(`editor_group_${group}`);
const search = byId("army-search");
const tabs = byId("army-categories");
const gallery = byId("army-items");
const form = byId("army-draft");
const library = byId("army-library-select");
const name = byId("army-name");
const save = byId("army-save");
const use = byId("army-use");
const loadout = byId("army-loadout");
const status = byId("army-status");
const saved = new Map();
let catalogue;
let category = "units";
let activeId = "";
let draft;
let modified = false;
let saving = false;

function node(tag, className, value) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (value !== undefined) element.textContent = value;
  return element;
}

async function json(path, options) {
  const response = await api(path, options);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return data;
}

function showStatus(text = "", error = false) {
  status.hidden = !text;
  status.textContent = text;
  status.classList.toggle("is-error", error);
}

function address(path, key, value) {
  const url = new URL(path, location.origin);
  url.searchParams.set("lang", document.documentElement.lang);
  if (value) url.searchParams.set(key, value);
  return url.pathname + url.search;
}

function updateActions() {
  const nonempty = loadoutGroups.some(group => draft[group].length);
  save.disabled = saving || !nonempty || !name.value.trim() || !modified;
  use.hidden = modified || !activeId;
  use.href = address("/", "army", activeId);
  library.disabled = name.disabled = saving;
  gallery.inert = loadout.inert = saving;
}

function changed() {
  modified = true;
  showStatus();
  updateActions();
}

function renderChangedLoadout() {
  changed();
  renderLoadout();
  refreshSelectedCards();
}

function updateHousing() {
  const housing = draft.units.reduce((total, row) => total + row.count * catalogue.units.get(row.id).space, 0);
  const field = byId("army-housing");
  field.hidden = !housing;
  field.textContent = t("editor_housing", { count: housing.toLocaleString(locale) });
}

function renderLibrary() {
  const records = [...saved.values()].sort((a, b) => a.name.localeCompare(b.name, locale));
  library.replaceChildren(new Option(t("editor_new"), ""), ...records.map(record => new Option(record.name, record.id)));
  library.value = activeId;
}

function setDraft(id) {
  const record = saved.get(id);
  activeId = record?.id ?? "";
  draft = record ? structuredClone(record.document) : {
    format_version: 2, ...Object.fromEntries(loadoutGroups.map(group => [group, []])),
  };
  name.value = record?.name ?? "";
  modified = false;
  history.replaceState(null, "", address("/army-editor", "id", activeId));
  const language = new URL(byId("editor-language").href);
  if (activeId) language.searchParams.set("id", activeId);
  else language.searchParams.delete("id");
  byId("editor-language").href = language.href;
  showStatus();
  renderLibrary();
  renderLoadout();
  renderGallery();
  updateActions();
}

function fallbackIcon(group) {
  const namespace = "http://www.w3.org/2000/svg";
  const icon = document.createElementNS(namespace, "svg");
  icon.classList.add("army-portrait-icon");
  icon.dataset.group = group;
  icon.setAttribute("aria-hidden", "true");
  const symbol = document.createElementNS(namespace, "use");
  symbol.setAttribute("href", `#army-icon-${group}`);
  icon.append(symbol);
  return icon;
}

function portrait(item, group, level = item.levels.at(-1)) {
  const frame = node("div", "unit-portrait");
  const { icon, ...levels } = item.images;
  const nearest = Object.keys(levels).map(Number).reduce((closest, candidate) =>
    closest === null || Math.abs(candidate - level) < Math.abs(closest - level) ? candidate : closest, null);
  const source = icon || levels[nearest];
  if (source) {
    const image = node("img");
    image.src = source;
    image.alt = "";
    image.loading = "lazy";
    image.decoding = "async";
    image.addEventListener("error", () => frame.replaceChildren(fallbackIcon(group)), { once: true });
    frame.append(image);
  } else frame.append(fallbackIcon(group));
  return frame;
}

function rowPortrait(item, group, level) {
  const image = portrait(item, group, level);
  image.classList.add("army-row-portrait");
  return image;
}

function folded(text) {
  return text.toLocaleLowerCase(locale).normalize("NFD").replace(/\p{Diacritic}/gu, "");
}

function addItem(item, group) {
  const row = { id: item.id, level: item.levels.at(-1) };
  if (group === "equipment") {
    const hero = draft.heroes.find(entry => item.owners.includes(entry.id));
    if (hero?.equipment.some(gear => gear.id === item.id)) {
      showStatus(t("editor_already_added", { name: item.name }));
      return;
    }
    const owner = hero ? catalogue.heroes.get(hero.id) : item.owners.map(key => catalogue.heroes.get(key)).find(Boolean);
    if (!owner || (hero?.equipment.length ?? 0) >= owner.slots) {
      showStatus(t("editor_slots_full", { name: owner?.name ?? item.name }), true);
      return;
    }
    if (hero) hero.equipment.push(row);
    else draft.heroes.push({ id: owner.id, level: owner.levels.at(-1), equipment: [row] });
  } else {
    const existing = draft[group].find(entry => entry.id === row.id);
    if (group === "heroes") {
      if (existing) {
        showStatus(t("editor_already_added", { name: item.name }));
        return;
      }
      draft.heroes.push({ ...row, equipment: [] });
    } else if (existing) {
      if (existing.count === catalogue.maxCount) return;
      existing.count += 1;
    } else draft[group].push({ ...row, count: 1 });
  }
  renderChangedLoadout();
  showStatus(t("editor_added", { name: item.name }));
}

function selectedIds(group) {
  const items = group === "equipment" ? draft.heroes.flatMap(hero => hero.equipment) : draft[group];
  return new Set(items.map(item => String(item.id)));
}

function refreshSelectedCards() {
  const selected = selectedIds(category);
  for (const card of gallery.querySelectorAll("button")) card.setAttribute("aria-pressed", String(selected.has(card.dataset.id)));
}

function renderGallery() {
  const query = folded(search.value.trim());
  const group = category;
  const items = [...catalogue[group].values()].filter(item => folded([item.name, ...(item.owners ?? [])].join(" ")).includes(query));
  items.sort((a, b) => Number(a.seasonal) - Number(b.seasonal) || a.name.localeCompare(b.name, locale));
  const message = byId("army-catalogue-message");
  message.hidden = Boolean(items.length);
  message.textContent = t("editor_catalogue_empty");
  gallery.replaceChildren(...items.map(item => {
    const wrapper = node("li");
    const card = node("button", "unit-card");
    card.type = "button";
    card.dataset.id = item.id;
    card.setAttribute("aria-label", t("editor_add", { name: item.name }));
    const details = node("div", "unit-details");
    const minimum = item.levels[0];
    const maximum = item.levels.at(-1);
    const levels = minimum === maximum ? t("short_level", { level: minimum })
      : t("editor_level_span", { min: minimum, max: maximum });
    const meta = [levels];
    if (item.rarity) meta.push(t(`editor_rarity_${item.rarity}`));
    if (item.seasonal) meta.push(t("editor_seasonal"));
    details.append(node("strong", "", item.name), node("div", "unit-meta unit-level", meta.join(" · ")));
    if (item.owners) details.append(node("span", "unit-meta unit-level", item.owners.join(" · ")));
    card.append(portrait(item, group), details);
    card.addEventListener("click", () => addItem(item, group));
    wrapper.append(card);
    return wrapper;
  }));
  refreshSelectedCards();
}

function levelSelect(row, group, labelName) {
  const item = catalogue[group].get(row.id);
  const level = node("select");
  level.setAttribute("aria-label", t("editor_item_level", { name: labelName }));
  level.replaceChildren(...item.levels.map(value => new Option(t("short_level", { level: value }), value)));
  level.value = String(row.level);
  level.addEventListener("change", () => {
    row.level = Number(level.value);
    changed();
  });
  return level;
}

function renderRow(selection, group, row, garrison) {
  const item = catalogue[group].get(row.id);
  const li = node("li", "army-loadout-row");
  const fields = node("div", "army-row");
  const labelName = garrison ? t("editor_garrison_unit", { unit: item.name, siege: garrison.name }) : item.name;
  const title = node("div", "army-row-label");
  title.append(rowPortrait(item, group, row.level), node("span", "", item.name));
  const level = levelSelect(row, group, labelName);
  level.addEventListener("change", () => title.firstElementChild.replaceWith(rowPortrait(item, group, row.level)));
  const remove = node("button", "icon-button", "×");
  remove.type = "button";
  remove.setAttribute("aria-label", t("editor_remove", { name: labelName }));
  remove.addEventListener("click", () => {
    selection.splice(selection.indexOf(row), 1);
    renderChangedLoadout();
  });
  fields.append(title, level);
  if ("count" in row) {
    const count = node("input");
    count.type = "number";
    count.min = "1";
    count.max = String(catalogue.maxCount);
    count.value = String(row.count);
    count.required = true;
    count.setAttribute("aria-label", t("editor_item_count", { name: labelName }));
    count.addEventListener("input", () => {
      if (count.validity.valid) row.count = count.valueAsNumber;
      if (garrison) garrison.updateHousing();
      else if (group === "units") updateHousing();
      changed();
    });
    fields.append(count);
  }
  fields.append(remove);
  li.append(fields);
  if (group === "heroes") li.append(renderHeroAssignments(row, item));
  if (group === "sieges") li.append(renderGarrison(row, item));
  return li;
}

function attachmentSelect(labelText, emptyText, items, selected, assign) {
  const picker = node("label", "army-attachment-picker");
  const select = node("select");
  const choices = [...items].sort((a, b) => a.name.localeCompare(b.name, locale));
  select.replaceChildren(new Option(emptyText, ""), ...choices.map(item => new Option(item.name, item.id)));
  select.value = String(selected ?? "");
  select.disabled = !choices.length;
  select.addEventListener("change", () => assign(select.value));
  picker.append(node("span", "", labelText), select);
  return picker;
}

function renderHeroAssignments(hero, item) {
  const attachments = node("div", "army-attachments");
  const full = hero.equipment.length >= item.slots;
  const gearChoices = [...catalogue.equipment.values()].filter(gear =>
    !full && gear.owners.includes(hero.id) && !hero.equipment.some(row => row.id === gear.id));
  const gearLabel = t("editor_attach_gear", { name: hero.id });
  const gear = attachmentSelect(gearLabel, t("editor_choose_gear"), gearChoices, null, value => {
    const equipment = catalogue.equipment.get(value);
    if (!equipment) return;
    hero.equipment.push({ id: value, level: equipment.levels.at(-1) });
    renderChangedLoadout();
  });
  const equipment = node("ul", "army-gear");
  equipment.append(...hero.equipment.map(row => renderRow(hero.equipment, "equipment", row)));
  const taken = new Set(draft.heroes.filter(row => row !== hero && row.pet).map(row => row.pet.id));
  const pets = [...catalogue.pets.values()].filter(pet => !taken.has(pet.id));
  const petLabel = t("editor_pet_for", { name: hero.id });
  const pet = attachmentSelect(petLabel, t("editor_no_pet"), pets, hero.pet?.id, value => {
    if (value) hero.pet = { id: value, level: catalogue.pets.get(value).levels.at(-1) };
    else delete hero.pet;
    renderChangedLoadout();
  });
  const petFields = node("div", "army-pet");
  petFields.append(pet);
  if (hero.pet) {
    pet.classList.add("army-pet-picker");
    pet.querySelector("select").before(rowPortrait(catalogue.pets.get(hero.pet.id), "pets", hero.pet.level));
    petFields.append(levelSelect(hero.pet, "pets", hero.pet.id));
  }
  if (gearChoices.length) attachments.append(gear);
  attachments.append(node("p", "field-hint", t("editor_slots", { used: hero.equipment.length, total: item.slots })), equipment, petFields);
  return attachments;
}

function renderGarrison(siege, item) {
  const attachments = node("div", "army-attachments");
  const garrison = siege.garrison ?? [];
  const limit = catalogue.garrisonCapacity;
  const housing = node("p", "field-hint");
  const spaces = () => garrison.reduce((total, row) => total + row.count * catalogue.units.get(row.id).space, 0);
  const updateGarrisonHousing = () => {
    const used = spaces();
    housing.textContent = t("editor_garrison_housing", { used, limit });
    housing.classList.toggle("is-error", used > limit);
  };
  const choices = [...catalogue.units.values()].filter(unit => !garrison.some(row => row.id === unit.id));
  const picker = attachmentSelect(t("editor_garrison", { name: item.name }), t("editor_garrison_add"), choices, null, value => {
    const unit = catalogue.units.get(Number(value));
    if (!unit) return;
    if (spaces() + unit.space > limit) {
      picker.querySelector("select").value = "";
      showStatus(t("editor_garrison_capacity", { capacity: limit }), true);
      return;
    }
    siege.garrison = garrison;
    garrison.push({ id: unit.id, level: unit.levels.at(-1), count: 1 });
    renderChangedLoadout();
  });
  const troops = node("ul", "army-gear");
  troops.append(...garrison.map(row => renderRow(garrison, "units", row, { name: item.name, updateHousing: updateGarrisonHousing })));
  attachments.append(picker, housing, troops);
  updateGarrisonHousing();
  return attachments;
}

function renderLoadout() {
  const sections = loadoutGroups.filter(group => draft[group].length).map(group => {
    const section = node("section", "army-loadout-group");
    const list = node("ul");
    list.append(...draft[group].map(row => renderRow(draft[group], group, row)));
    section.append(node("h2", "", label(group)), list);
    return section;
  });
  loadout.replaceChildren(...sections);
  byId("army-empty").hidden = Boolean(sections.length);
  updateHousing();
}

async function initialize() {
  try {
    const [data, records] = await Promise.all([json("/api/army-catalogue"), json("/api/army-library")]);
    catalogue = Object.fromEntries(Object.entries(data.groups).map(([group, items]) =>
      [group, new Map(items.map(item => [item.id, item]))]));
    catalogue.maxCount = data.maxCount;
    catalogue.garrisonCapacity = data.garrisonCapacity;
    for (const record of records) saved.set(record.id, record);
    tabs.replaceChildren(...groups.map(group => {
      const tab = node("button", "panel-toggle", label(group));
      tab.type = "button";
      tab.dataset.group = group;
      tab.setAttribute("aria-pressed", String(group === category));
      tab.addEventListener("click", () => {
        category = group;
        for (const button of tabs.children) button.setAttribute("aria-pressed", String(button === tab));
        renderGallery();
      });
      return tab;
    }));
    search.disabled = false;
    const id = new URLSearchParams(location.search).get("id");
    setDraft(id);
    if (id && !activeId) showStatus(t("editor_unknown_army"), true);
  } catch {
    showStatus(t("editor_load_failed"), true);
  }
}

search.addEventListener("input", renderGallery);
library.addEventListener("change", () => setDraft(library.value));
name.addEventListener("input", changed);
form.addEventListener("submit", async event => {
  event.preventDefault();
  if (save.disabled) return;
  saving = true;
  updateActions();
  try {
    const record = await json("/api/army-library", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: activeId || null, name: name.value, document: draft }),
    });
    saved.set(record.id, record);
    setDraft(record.id);
    showStatus(t("editor_save_success"));
  } catch (error) {
    showStatus(error instanceof SyntaxError ? t("editor_save_failed") : error.message, true);
  } finally {
    saving = false;
    updateActions();
  }
});

initialize();
