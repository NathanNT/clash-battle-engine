import {api, language, locale, t} from "./i18n.js";
import {installLandscapes, selectLandscape} from "./landscapes.js";

const key = "playground.appearance.v1";
const smallScreen = matchMedia("(max-width: 900px)");
const defaults = {theme:"dark", background:"auto", dim:20, grid:true, motion:false, numbers:false, troopBar:smallScreen.matches};
const root = document.documentElement;
const dialog = document.getElementById("app-settings");
const form = document.getElementById("settings-form");
const fields = form.elements;
const error = document.getElementById("settings-error");
const trigger = document.getElementById("open-settings");
const grid = document.getElementById("show-grid");
const percent = new Intl.NumberFormat(locale, {style:"percent"});

// Keep independent choices for live play and scheduled playback, shared
// across villages. Older saves contain only replay layers and live effects.
const displayKey = "atelier-village-replay-display-v1";
export function readDisplay() {
  try { return JSON.parse(localStorage.getItem(displayKey)) ?? {}; } catch { return {}; }
}
export function saveDisplay(values) {
  try { localStorage.setItem(displayKey, JSON.stringify({...readDisplay(), ...values})); } catch {}
}
const display = readDisplay();
for (const id of ["show-traps","show-deployment","show-defense-debug","show-animations"]) {
  const input = document.getElementById(id);
  if (!input) continue;
  const setting = id==="show-animations" ? "animations" : id;
  if (typeof display[setting]==="boolean") input.checked = display[setting];
  if (setting==="animations" && display.liveAnimations===false) input.checked = false;
  input.addEventListener("change",()=>saveDisplay(setting==="animations"?
    {animations:input.checked,liveAnimations:undefined}:{[setting]:input.checked}));
}

function readSettings() {
  let input;
  try { input = JSON.parse(localStorage.getItem(key)); } catch {}
  const values = {...defaults};
  // Keep the user's choice across the change from tile patterns to local scenes.
  const legacy = {fjord:"light", frost:"light", ember:"clash", royal:"clash",
    meadow:"home", river:"builder", summit:"capital"};
  for (const name of ["theme","background"]) {
    const choice = legacy[input?.[name]] ?? input?.[name];
    if ([...fields[name]].some(option => option.value === choice)) values[name] = choice;
  }
  if (Number.isInteger(input?.dim) && input.dim >= 0 && input.dim <= 90 && input.dim % 5 === 0) values.dim = input.dim;
  for (const name of ["grid","motion","numbers","troopBar"]) {
    if (typeof input?.[name] === "boolean") values[name] = input[name];
  }
  return values;
}

const stage = document.querySelector("#viewport, #stage");
let background;
function loadBackgrounds() {
  if (background) return background;
  background = api("/api/landscapes").then(r=>r.json()).then(assets => {
    installLandscapes(stage, assets);
    const available = name => name === "plain" || (name === "auto" ? !!assets.scenes.home : !!assets.scenes[name]);
    for (const input of fields.background) input.parentElement.hidden = !available(input.value);
    if (!available("auto")) defaults.background = "plain";
    if (!available(saved.background)) saved.background = "plain";
    if (dialog.open && !available(fields.background.value)) {
      fields.background.value = "plain";
      preview();
    } else if (!dialog.open) {
      appearance(saved);
    }
  }).catch(() => {
    background = null;
    if (dialog.open) {
      error.textContent = t("scenery_unavailable");
      error.hidden = false;
    }
  });
  return background;
}

function appearance(values) {
  if (root.dataset.troopBar !== String(values.troopBar)) {
    root.dataset.troopBar = String(values.troopBar);
    document.dispatchEvent(new Event("playground-troop-bar"));
  }
  if (root.dataset.troopNumbers !== String(values.numbers)) {
    root.dataset.troopNumbers = String(values.numbers);
    document.dispatchEvent(new Event("playground-labels"));
  }
  root.dataset.theme = values.theme;
  root.dataset.scene = values.background;
  root.dataset.motion = values.motion ? "reduced" : "normal";
  root.style.setProperty("--light", String(1 - values.dim / 100));
  selectLandscape(values.background);
  if (values.theme === "clash" || (values.background !== "plain" && stage)) loadBackgrounds();
}

function setGrid(enabled) {
  root.dataset.grid = enabled ? "on" : "off";
  if (grid) {
    grid.checked = enabled;
    grid.dispatchEvent(new Event("change"));
  }
  document.dispatchEvent(new CustomEvent("playground-grid", {detail:enabled}));
}

function selection() {
  return {theme:fields.theme.value, background:fields.background.value, dim:fields.dim.valueAsNumber,
    grid:fields.grid.checked, motion:fields.motion.checked, numbers:fields.numbers?.checked ?? saved.numbers,
    troopBar:fields.troopBar.checked};
}

function preview() {
  const values = selection();
  appearance(values);
  fields.dim.disabled = values.background === "plain";
  document.getElementById("settings-percent").value = percent.format(values.dim / 100);
  document.getElementById("settings-reload").hidden = fields.language.value === language;
  error.hidden = true;
}

function fill(values, lang) {
  fields.language.value = lang;
  for (const name of ["theme","background","dim"]) fields[name].value = values[name];
  for (const name of ["grid","motion","numbers","troopBar"]) if (fields[name]) fields[name].checked = values[name];
  preview();
}

let saved = readSettings();
// Only follow the viewport until the player chooses a layout.
let explicitBar = false;
try { explicitBar = typeof JSON.parse(localStorage.getItem(key))?.troopBar === "boolean"; } catch {}
smallScreen.addEventListener("change", () => {
  defaults.troopBar = smallScreen.matches;
  if (explicitBar) return;
  saved.troopBar = defaults.troopBar;
  if (!dialog.open) appearance(saved);
});
export function toggleTroopBar() {
  explicitBar = true;
  saved.troopBar = !saved.troopBar;
  try { localStorage.setItem(key, JSON.stringify(saved)); } catch {}
  appearance(saved);
}
appearance(saved);
setGrid(saved.grid);

trigger.addEventListener("click", () => {
  loadBackgrounds();
  fill(saved, language);
  dialog.showModal();
});
dialog.addEventListener("close", () => appearance(saved));
dialog.addEventListener("keydown", event => event.stopPropagation());
dialog.addEventListener("click", event => {
  if (event.target !== dialog) return;
  const r = dialog.getBoundingClientRect();
  if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) dialog.close();
});
document.getElementById("settings-close").onclick = () => dialog.close();
document.getElementById("settings-reset").onclick = () => fill(defaults, "en");
form.addEventListener("input", preview);

form.addEventListener("submit", event => {
  event.preventDefault();
  const next = selection();
  const lang = fields.language.value;
  const switching = lang !== language;
  if (switching) {
    const busy = ["live-finish","local-end","local-replay","replay-controls"].some(id => {
      const element = document.getElementById(id);
      return element && !element.hidden && !element.closest("[hidden]");
    });
    if (busy && !confirm(t("settings_restart"))) return;
    const before = new Event("playground-language", {cancelable:true});
    if (!document.dispatchEvent(before)) {
      error.textContent = t("settings_draft");
      error.hidden = false;
      return;
    }
  }
  try {
    localStorage.setItem(key, JSON.stringify(next));
    document.cookie = "playground_language=" + lang + "; Path=/; Max-Age=31536000; SameSite=Lax";
  } catch {
    if (switching) document.dispatchEvent(new Event("playground-language-cancel"));
    error.textContent = t("settings_limit");
    error.hidden = false;
    return;
  }
  if (next.grid !== saved.grid) setGrid(next.grid);
  explicitBar = true;
  saved = next;
  if (switching) {
    const url = new URL(location.href);
    url.searchParams.set("lang", lang);
    location.assign(url);
  }
  dialog.close();
});
