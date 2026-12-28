import { api, locale, t } from "./i18n.js";
import {armyLabel,englishName} from "./village-labels.js";
import "./mode-nav.js";
import {message, showTransition} from "./preparation.js";
import {localItems,featuredArmies} from "./village-trial.js";

const groups = ["units", "spells", "heroes", "equipment", "sieges", "squads"];
const loadoutGroups = groups.filter(group => group !== "equipment");
const byId = id => document.getElementById(id);
const label = group => t(`editor_group_${group}`);
const search = byId("army-search");
const villagePicker = byId("army-village");
const family = byId("unit-family"), movement = byId("unit-movement"), space = byId("unit-space");
const clearFilters = byId("clear-filters");
const catalogues = new Map(), sessions = new Map();
const languageDrafts = "playground.army-language.v1";
let switchingLanguage = false;
const homeSave = new URLSearchParams(location.search).get("saved");
const initialVillage = new URLSearchParams(location.search).get("village");
const initialBoard = new URLSearchParams(location.search).get("board");
const initialPlan = new URLSearchParams(location.search).get("plan");
let village = "home";
const tabs = byId("army-categories");
const gallery = byId("army-items");
const form = byId("army-draft");
const library = byId("army-library-select");
const name = byId("army-name");
const save = byId("army-save");
const use = byId("army-use");
const loadout = byId("army-loadout");
const status = byId("army-status");
const feedback = byId("army-feedback");
const paneButtons = document.querySelectorAll(".army-panes button");
let feedbackTimer;
function switchPane(pane) {
  document.body.dataset.pane = pane;
  for (const button of paneButtons) button.setAttribute("aria-pressed", String(button.dataset.pane === pane));
}
for (const button of paneButtons) button.addEventListener("click", () => switchPane(button.dataset.pane));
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
  clearTimeout(feedbackTimer);
  feedback.textContent = text;
  feedback.hidden = !text;
  feedback.classList.toggle("is-error", error);
  if (!error) feedbackTimer = setTimeout(() => { feedback.hidden = true; }, 2400);
}

function address(path, key, value) {
  const url = new URL(path, location.origin);
  url.searchParams.set("lang", document.documentElement.lang);
  if (homeSave && (path === "/army-editor" || village === "home")) url.searchParams.set("saved", homeSave);
  if (village === initialVillage && initialBoard !== null) url.searchParams.set("board", initialBoard);
  if (village === initialVillage && initialPlan && village!=="home") url.searchParams.set("plan", initialPlan);
  if (value) url.searchParams.set(key, value);
  return url.pathname + url.search;
}

function updateActions() {
  const nonempty = loadoutGroups.some(group => draft[group].length);
  const total = loadoutGroups.reduce((sum, group) =>
    sum + draft[group].reduce((n, item) => n + (item.count ?? 1), 0), 0);
  byId("army-size").textContent = total.toLocaleString(locale);
  save.disabled = saving || !nonempty || !name.value.trim() || !modified;
  save.textContent=t(saved.get(activeId)?.featured?"local_save_copy":"editor_save");
  use.hidden = modified || !activeId;
  use.href = village === "home" ? address("/", "army", activeId) :
    address("/village-editor", "type", village) + "&play=1" + (activeId ? "&army=" + activeId : "");
  const resume = byId("play-current");
  resume.hidden = false;
  resume.href = use.href;
  resume.querySelector("span").textContent = t(use.hidden ? "nav_return" : "nav_use_army");
  byId("new").disabled = saving;
  byId("mode-villages").href = address("/village-editor", "type", village);
  villagePicker.disabled = library.disabled = name.disabled = saving;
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
  let housing = draft.units.reduce((total, row) => total + row.count * catalogue.units.get(row.id).space, 0);
  if (village === "home") {
    for (const row of draft.squads) housing += row.count * catalogue.squads.get(row.id).spaceByLevel[row.level];
  }
  const field = byId("army-housing");
  field.hidden = false;
  field.textContent = t("editor_housing", { count: housing.toLocaleString(locale) }) + " · " + t("free_army");
}

const displayName = value => armyLabel(value,document.documentElement.lang);
function originalName() {
  const stored = saved.get(activeId)?.name;
  return stored && displayName(stored) === name.value ? stored : name.value;
}

function renderLibrary() {
  const records = [...saved.values()].filter(r => (r.village ?? "home") === village)
    .sort((a, b) => a.name.localeCompare(b.name, locale));
  library.replaceChildren(new Option(t("editor_new"), ""));
  for(const featured of [true,false]) {
    const rows=records.filter(record=>!!record.featured===featured);
    if(!rows.length) continue;
    const group=document.createElement("optgroup");
    group.label=t(featured?"local_presets":"editor_saved");
    group.append(...rows.map(record=>new Option(displayName(record.name), record.id)));
    library.append(group);
  }
  library.value = activeId;
}

function setDraft(id, session=null) {
  const record = session ?? saved.get(id);
  activeId = record?.id ?? "";
  draft = record ? structuredClone(record.document) : {
    format_version: 2, ...Object.fromEntries(loadoutGroups.map(group => [group, []])),
  };
  name.value = displayName(record?.name ?? "");
  modified = session?.modified ?? false;
  history.replaceState(null, "", address("/army-editor", "id", activeId)+"&village="+village);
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

function refreshSelectedCards() {
  const items = category === "equipment" ? draft.heroes.flatMap(hero => hero.equipment) : draft[category];
  const amounts = new Map(items.map(item => [String(item.id), item.count ?? 1]));
  for (const card of gallery.querySelectorAll("button")) {
    const count = amounts.get(card.dataset.id);
    card.setAttribute("aria-pressed", String(Boolean(count)));
    const badge = card.querySelector(".army-quantity");
    badge.hidden = !count;
    badge.textContent = count ? "×" + count : "";
    const name = card.querySelector("strong").textContent;
    card.setAttribute("aria-label", t("editor_add", { name: count ? t("army_quantity", { name, count }) : name }));
  }
}

function renderGallery() {
  const query = folded(search.value.trim());
  const group = category;
  byId("army-filters").hidden = group !== "units";
  clearFilters.disabled = !search.value && !family.value && !movement.value && !space.value;
  const items = [...catalogue[group].values()].filter(item => {
    if (!folded([item.name, item.alias, ...(item.owners ?? [])].join(" ")).includes(query)) return false;
    if (group !== "units") return true;
    if (family.value && family.value !== item.family) return false;
    if (movement.value && (movement.value === "air") !== item.flying) return false;
    const size = item.space <= 5 ? "light" : item.space < 20 ? "medium" : "heavy";
    return !space.value || space.value === size;
  });
  items.sort((a, b) => Number(a.seasonal) - Number(b.seasonal) || a.name.localeCompare(b.name, locale));
  const message = byId("army-catalogue-message");
  byId("army-item-count").textContent = items.length.toLocaleString(locale);
  message.hidden = Boolean(items.length);
  message.textContent = t("editor_catalogue_empty");
  gallery.replaceChildren(...items.map(item => {
    const wrapper = node("li");
    const card = node("button", "unit-card");
    card.type = "button";
    card.dataset.id = item.id;
    const details = node("div", "unit-details");
    const minimum = item.levels[0];
    const maximum = item.levels.at(-1);
    const levels = minimum === maximum ? t("short_level", { level: minimum })
      : t("editor_level_span", { min: minimum, max: maximum });
    const meta = [levels];
    if (item.rarity) meta.push(t(`editor_rarity_${item.rarity}`));
    if (group === "units") meta.push(t(item.space===1?"unit_one_space":"unit_space", {n:item.space}));
    if (item.seasonal && group !== "units") meta.push(t("editor_seasonal"));
    details.append(node("strong", "", item.name), node("div", "unit-meta unit-level", meta.join(" · ")));
    if (item.owners) details.append(node("span", "unit-meta unit-level", item.owners.join(" · ")));
    if (group === "units") card.title = [item.name,t("filter_"+item.family),t(item.flying?"filter_air":"filter_ground")].join(" · ");
    card.append(portrait(item, group), details, node("span","army-quantity"));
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
    if (group === "squads") updateHousing();
    if (group === "units" && draft.units.includes(row) && draft.laboratory?.[row.id]) {
      draft.laboratory[row.id] = row.level;
    }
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
    if (group === "units" && selection === draft.units && village === "home" &&
        draft.squads.some(s => catalogue.squads.get(s.id).members.includes(row.id))) {
      (draft.laboratory ??= {})[row.id] = row.level;
    }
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
      if (!garrison && category === group) refreshSelectedCards();
    });
    fields.append(count);
  }
  fields.append(remove);
  li.append(fields);
  if (group === "heroes" && village === "home") li.append(renderHeroAssignments(row, item));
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

function renderLaboratory(sections) {
  const members = new Set(draft.squads.flatMap(row => catalogue.squads.get(row.id).members));
  const regular = new Map(draft.units.map(row => [row.id, row]));
  const levels = draft.laboratory ?? {};
  for (const key of Object.keys(levels)) {
    const id = Number(key);
    if (regular.has(id)) regular.get(id).level = levels[key];
    else if (!members.has(id)) delete levels[key];
  }
  if (!Object.keys(levels).length) delete draft.laboratory;
  const list = node("ul");
  for (const id of members) {
    if (regular.has(id)) continue; // The regular card controls both deployments.
    const item = catalogue.units.get(id);
    const li = node("li", "army-loadout-row");
    const fields = node("div", "army-row");
    const title = node("div", "army-row-label");
    title.append(rowPortrait(item, "units", levels[id]), node("span", "", item.name));
    const input = node("select");
    input.setAttribute("aria-label", t("editor_item_level", {name: item.name}));
    input.add(new Option(t("editor_estimate"), ""));
    for (const value of item.levels) input.add(new Option(t("short_level", {level: value}), value));
    input.value = levels[id] ?? "";
    input.addEventListener("change", () => {
      if (input.value) (draft.laboratory ??= {})[id] = Number(input.value);
      else delete draft.laboratory[id];
      renderChangedLoadout();
    });
    fields.append(title, input);
    li.append(fields);
    list.append(li);
  }
  if (list.childElementCount) {
    const section = node("section", "army-loadout-group");
    section.append(node("h2", "", t("editor_laboratory")), list);
    sections.push(section);
  }
}

function renderLoadout() {
  const laboratory = [];
  if (village === "home") renderLaboratory(laboratory);
  const sections = loadoutGroups.filter(group => draft[group].length).map(group => {
    const section = node("section", "army-loadout-group");
    const list = node("ul");
    list.append(...draft[group].map(row => renderRow(draft[group], group, row)));
    section.append(node("h2", "", label(group)), list);
    return section;
  });
  loadout.replaceChildren(...sections, ...laboratory);
  byId("army-empty").hidden = Boolean(sections.length);
  updateHousing();
}

function selectVillage(next, requested="") {
  if (draft && village !== next) showTransition(t("preparing_army"));
  if (draft) sessions.set(village, {id:activeId, name:originalName(), document:draft, modified});
  village = villagePicker.value = next;
  catalogue = catalogues.get(village);
  const families = new Set([...catalogue.units.values()].map(item => item.family));
  family.replaceChildren(new Option(t("filter_family"),""),
    ...["regular","dark","super","event","squad"].filter(key=>families.has(key)).map(key=>new Option(t("filter_"+key),key)));
  family.hidden = families.size <= 1;
  search.value = movement.value = space.value = "";
  category = "units";
  for (const button of tabs.children) {
    button.hidden = !catalogue[button.dataset.group]?.size;
    button.setAttribute("aria-pressed", String(button.dataset.group===category));
  }
  const note = byId("army-village-note");
  note.hidden = village === "home";
  note.textContent = village === "home" ? "" : t("local_note_" + village);
  byId("army-catalogue").scrollTop = 0;
  const id = (saved.get(requested)?.village ?? "home") === village ? requested : "";
  setDraft(id, sessions.get(village));
  sessions.delete(village);
}

async function initialize() {
  message(t("preparing_army"), false, true);
  try {
    const [data, ...libraries] = await Promise.all(["/api/army-catalogue", "/api/army-library",
      "/api/army-library/builder","/api/army-library/capital"].map(path=>json(path)));
    catalogue = Object.fromEntries(Object.entries(data.groups).map(([group, items]) =>
      [group, new Map(items.map(item => [item.id, {...item, name:englishName(item.name)}]))]));
    catalogue.maxCount = data.maxCount;
    catalogue.garrisonCapacity = data.garrisonCapacity;
    catalogues.set("home", catalogue);
    for (const kind of ["builder", "capital"]) {
      const local = localItems(data, kind, document.documentElement.lang);
      for(const record of featuredArmies(local,kind,document.documentElement.lang)) saved.set(record.id,record);
      catalogues.set(kind, {maxCount: data.maxCount, ...Object.fromEntries(groups.map(group =>
        [group, new Map((local[group] ?? []).map(item => [item.id, item]))]))});
    }
    for (const record of libraries.flat()) saved.set(record.id, record);
    tabs.replaceChildren(...groups.map(group => {
      const tab = node("button", "panel-toggle", label(group));
      tab.type = "button";
      tab.dataset.group = group;
      tab.setAttribute("aria-pressed", String(group === category));
      tab.addEventListener("click", () => {
        category = group;
        byId("army-catalogue").scrollTop = 0;
        tab.scrollIntoView({block:"nearest", inline:"nearest"});
        for (const button of tabs.children) button.setAttribute("aria-pressed", String(button === tab));
        renderGallery();
      });
      return tab;
    }));
    search.disabled = false;
    const query = new URLSearchParams(location.search);
    const id = query.get("id"), requested = query.get("village");
    try {
      const drafts = JSON.parse(sessionStorage.getItem(languageDrafts));
      sessionStorage.removeItem(languageDrafts);
      for (const [kind, session] of drafts ?? []) {
        if (catalogues.has(kind) && session?.modified) sessions.set(kind, session);
      }
    } catch { /* Optional, single-use transfer between languages. */ }
    selectVillage(catalogues.has(requested) ? requested : "home",id);
    if (id && !activeId) showStatus(t("editor_unknown_army"), true);
  } catch {
    showStatus(t("editor_load_failed"), true);
  } finally {
    message("");
  }
}

villagePicker.addEventListener("change",()=>selectVillage(villagePicker.value));
function applyFilters() {
  byId("army-catalogue").scrollTop = 0;
  renderGallery();
}
search.addEventListener("input",applyFilters);
for(const control of [family,movement,space]) control.addEventListener("change",applyFilters);
clearFilters.addEventListener("click",()=>{
  family.value = movement.value = space.value = search.value = "";
  applyFilters();
});
function openDraft(id) {
  if (modified && !confirm(t("army_unsaved"))) {
    library.value = activeId;
    return false;
  }
  setDraft(id);
  return true;
}
library.addEventListener("change", () => openDraft(library.value));
byId("new").addEventListener("click", () => {
  if (openDraft("")) name.focus();
});
byId("catalogue").onclick = () => location.assign((village==="home" ? address("/") :
  address("/village-editor","type",village)+"&play=1")+"&dialog=catalogue");
byId("library").onclick = () => location.assign("/?lang=" + document.documentElement.lang + "&dialog=library");
document.addEventListener("playground-language", event => {
  if (saving) { event.preventDefault();return; }
  const pending = new Map(sessions);
  if (modified) pending.set(village, {id:activeId, name:originalName(), document:draft, modified});
  const changes = [...pending].filter(([,session]) => session.modified);
  if (!changes.length) return;
  try {
    sessionStorage.setItem(languageDrafts, JSON.stringify(changes));
    switchingLanguage = true;
  } catch { event.preventDefault(); }
});
document.addEventListener("playground-language-cancel", () => {
  switchingLanguage = false;
  try { sessionStorage.removeItem(languageDrafts); } catch {}
});
window.addEventListener("pageshow", () => { switchingLanguage = false; });
window.addEventListener("beforeunload", event => {
  if (switchingLanguage) return;
  if (!modified && ![...sessions.values()].some(session=>session.modified)) return;
  event.preventDefault();
  event.returnValue = true;
});
document.addEventListener("keydown", event => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
    event.preventDefault();
    switchPane("draft");
    if (!save.disabled) form.requestSubmit();
    else if (!name.value.trim()) name.focus();
  }
});
name.addEventListener("input", changed);
form.addEventListener("submit", async event => {
  event.preventDefault();
  if (save.disabled) return;
  saving = true;
  updateActions();
  try {
    const record = await json("/api/army-library", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: saved.get(activeId)?.featured ? null : activeId || null,
        name: originalName(), village, document: draft }),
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
