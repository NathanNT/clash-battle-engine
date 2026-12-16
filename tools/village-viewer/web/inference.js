import {markerLabel} from "./village-depth.js";
import {armyLabel,englishName} from "./village-labels.js";
import {readDisplay, saveDisplay, toggleTroopBar} from "./settings.js";
import {bottomTroops,showBattleScore,troopBar} from "./battle-ui.js";
import { closeRecordingVillage, compactPanels, flagBlocked, setBattlePhase, getReplayInput, initialVillage, loadSpriteImage, preloadReplayPortraits, refreshReplayActors, setDeploymentMode, setDeploymentPlan,
  setReplayActors, setReplayBeams, setReplayDefenses, setReplayFrame, setReplayProjectiles, setReplaySpells, setSpellPreview,
  showRecordingVillage, setBattleArt, setBattleClock, setBattleAnimations, setAnimationVisibility, setBuildingVisibility,
  finishBattleAnimations, animatingBattle, trackProjectileArcs, setMotionEvents, studioTile, studioAnchor } from "./viewer.js";
import { portraitKey, withActorVisuals } from "./battle-actors.js";
import { motionEvents, recallGuard } from "./battle-actions.js";
import { api, language, locale, t } from "./i18n.js";
import { getDefenseProfile } from "./defense-profile.js";
import { liveActorMotion, liveBattle, liveProjectileMotion } from "./live-mode.js";
import { beamKey, replayPlayback } from "./replay-playback.js";

const toggle = document.getElementById("toggle-inference");
const embeddedStage = document.documentElement.hasAttribute("data-replay-stage");
let studio;
let villageReady = false;
const villagePanel = document.getElementById("village-panel");
const selector = document.getElementById("composition-select");
const allLevels = document.getElementById("all-levels");
const rosterToggle = document.getElementById("roster-toggle");
const planStrip = document.getElementById("plan-strip");
const quickFields = document.getElementById("quick-fields");
const undoOrder = document.getElementById("undo-order");
const jumpOrders = document.getElementById("jump-orders");
const lastOrder = document.getElementById("last-order");
const scorePanel = document.querySelector(".battle-score");
const pauseButtons = ["map-pause", "replay-pause"].map(id => document.getElementById(id));
let manualArmy = false;
const input = document.getElementById("composition-file");
const message = document.getElementById("composition-message");
const units = document.getElementById("composition-units");
const launch = document.getElementById("run-inference");
const setup = document.querySelector(".inference-setup");
const mode = document.getElementById("inference-mode");
const modeButtons = [...document.querySelectorAll(".inference-modes [data-mode]")];
const armyPicker = document.getElementById("attack-army-picker");
const armySection = document.querySelector(".inference-army");
const replayFile = document.getElementById("replay-file");
const openReplayFile = document.getElementById("import-replay");
const replayFileName = document.getElementById("replay-file-name");
const closeReplayFile = document.getElementById("close-replay-file");
const battleSettings = document.getElementById("battle-settings");
const battleSettingValue = document.getElementById("battle-setting-value");
const liveDisplay = document.getElementById("live-display");
const replayOptions = document.getElementById("replay-options");
const planner = document.getElementById("deployment-planner");
const orderFields = document.getElementById("deployment-fields");
const orderQueue = document.getElementById("deployment-queue");
const orderTotal = document.getElementById("deployment-total");
const orderList = document.getElementById("deployment-orders");
const deploymentHelp = document.getElementById("orders");
const orderError = document.getElementById("deployment-hint");
const orderCount = document.getElementById("deployment-count");
const orderSecond = document.getElementById("deployment-second");
const action = document.getElementById("deployment-action");
const armyLink = document.getElementById("army-link");
const linkSubmit = document.getElementById("import-army-link");
const finalResult = document.getElementById("show-final-result");
const replayStrip = document.getElementById("map-replay");
const stripClock = document.getElementById("map-replay-clock");
const stripProgress = document.getElementById("map-replay-progress");
const stripAction = document.getElementById("map-replay-action");
const status = document.getElementById("inference-status");
const progress = document.getElementById("replay-progress");
const replayReserve = document.getElementById("replay-reserve");
const reserveUnits = document.getElementById("replay-reserve-units");
const reserveCount = document.getElementById("replay-reserve-count");
const clock = document.getElementById("replay-clock");
const time = document.getElementById("replay-time");
const deployment = document.getElementById("replay-deployment");
const result = document.getElementById("replay-result");
const battleInfo = document.getElementById("battle-info");
const battleDetails = document.getElementById("battle-details");
const layerOptions = document.getElementById("replay-layers");
const layers = [...layerOptions.querySelectorAll("input[value]")];
const replayEffects = document.getElementById("replay-effects");
const liveEffects = document.getElementById("live-effects");
const animations = document.getElementById("show-animations");
let hasBattleClips = false;
const actorLayers = [document.getElementById("replay-layer-actors"), document.getElementById("replay-layer-actor-health")];
const projectileLayer = document.getElementById("replay-layer-projectiles");
const liveProjectileOption = document.getElementById("live-projectile-option");
const liveProjectileToggle = document.getElementById("live-projectiles");
const spellLayer = document.getElementById("replay-layer-spells");
const liveSpellOption = document.getElementById("live-spell-option");
const liveSpellToggle = document.getElementById("live-spells");
const defenseLayer = document.getElementById("replay-layer-defenses");
const liveDefenseOption = document.getElementById("live-defense-option");
const liveDefenseToggle = document.getElementById("live-defenses");
const layerCount = document.getElementById("replay-layer-count");
const replayRate = document.getElementById("replay-rate");
const replaySpeeds = [...replayRate.querySelectorAll("[data-replay-speed]")];
const replayCustomSpeed = document.getElementById("replay-custom-speed");
const replayCustomEntry = document.getElementById("replay-custom-entry");
const replaySpeedInput = document.getElementById("replay-speed-value");
const replayRateError = document.getElementById("replay-rate-error");
let replaySpeed = 1;
const fpsField = document.getElementById("replay-fps");
const instantField = document.getElementById("replay-instant");
const restore = document.getElementById("restore-village");
const modifier = document.getElementById("battle-modifier");
const modifierEffects = document.getElementById("battle-modifier-effects");
const troopProgressionMethod = document.getElementById("troop-progression-method");
const troopProgressionControls = document.getElementById("troop-progression-controls");
const troopProgressionHall = document.getElementById("troop-progression-hall");
const troopProgressionRange = document.getElementById("troop-progression");
const troopProgressionValue = document.getElementById("troop-progression-value");
const troopProgressionError = document.getElementById("troop-progression-error");
const troopProgressionKey = "clash-playground-army-progression";
let troopPreview;
let troopPreviewRequest;
let troopPreviewTimer;
const modifiers = new Map();
const modifierKey = "atelier-village-battle-modifier";
const compositions = new Map();
const savedArmies = new Map();
const editArmy = document.getElementById("edit-army");
const requestedArmy = new URLSearchParams(location.search).get("army");
const live = Object.fromEntries(["battle", "siege", "observation", "phase", "hint",
  "controls", "pause", "finish", "special", "recording", "replay", "download"].map(id =>
  [id, document.getElementById(`live-${id}`)]));
const liveSiegePicker = document.getElementById("live-siege-picker");
let troopNames = {};
let troopSprites = {};
let battleArt = {};
let actorVisualsReady = false;
const actorSprites = new Map();
const fileImport = document.getElementById("import-composition-file");
const rateControls = document.getElementById("live-rate");
const rateButtons = [...rateControls.querySelectorAll("button[data-speed]")];
const customSpeed = rateControls.querySelector("[data-speed=custom]");
const customEntry = document.getElementById("live-custom-entry");
const rateInput = document.getElementById("live-speed-value");
const rateError = document.getElementById("live-rate-error");
const liveSpeedKey = "clash-playground-live-speed";
const displayedMultiplier = new Intl.NumberFormat(locale, { maximumFractionDigits: 3 });
const scientificMultiplier = new Intl.NumberFormat(locale, { notation: "scientific", maximumFractionDigits: 2 });
const speedPresets = [1, 2, 4];
const validLiveSpeed = speed => Number.isFinite(speed) && speed >= .25;
const compositionLabel = name => name.replace(/[–—]/g, "-");
let nextLiveSpeed = 1;
let ratePending = false;
try {
  const saved = Number(localStorage.getItem(liveSpeedKey));
  if (validLiveSpeed(saved)) nextLiveSpeed = saved;
} catch {}
const PHOENIX = 73_000_004;
const PHOENIX_EGG = 73_000_005;
let armyItems = {};
const attachmentCatalogue = new Map();
let importRequest = 0;
let armyImporting = false;
let engineReady = null;
const retryEngine = document.getElementById("retry-engine");
let liveReady = false;
let projectileReady = false;
let spellZonesReady = false;
let defenseStatesReady = false;
let activeReplay = null;
let activePlayback = null;
let importedReplay;
let replayDrawn = false;
let selectedSource = null;
const RECALL_SPELL = 26000053;
let recallUnits = [];
let orders = [];
let liveState = null;
let liveStarting = false;
let liveControlPending = false;
let liveInventory = new Map();
let liveFrameDrawn = false;
let liveBuildingTick = null;
const bearings = new Map();
const liveActorStyle = { positions: true, health: true, portraits: new Map(), bearings };
const liveActors = liveActorMotion(rows => setReplayActors(rows, liveActorStyle),
  tick => setBattleClock(tick, liveEffects.checked && liveState?.status !== "finished"), animatingBattle);
const liveProjectiles = liveProjectileMotion(setReplayProjectiles);
const liveBeams = liveProjectileMotion(setReplayBeams, { trails: false, key: beamKey });
const battle = liveBattle(receiveLiveState, reportLiveError);
const specialOrders = { hero: "hero_ability", siege: "siege_release" };
const bar = troopBar(document.getElementById("viewport"), units, () => {
  if (bottomTroops() && !catalogueRequested) void loadExamples();
  updateLaunch();
}, reserveUnits);
let catalogueRequested = false;
function homeScore() {
  if (liveState) {
    const {status, preparationRemainingMs, endTick, tick, tickMs, result} = liveState;
    const remaining = status === "preparing" ? preparationRemainingMs : (endTick - tick) * tickMs;
    showBattleScore(t("live_"+status), result?.destruction ?? 0, result?.stars ?? 0,
      formatLiveClock(Math.max(0, Math.ceil(remaining / 1000))));
  } else showBattleScore(t(mode.value === "live" ? "attack_live" : "plan_attack"), 0, 0, formatLiveClock(180));
}
homeScore();

for (let level = 4; level <= 19; level += 1) {
  troopProgressionHall.append(new Option(t("town_hall_short", { level }), level));
}
try {
  const saved = JSON.parse(localStorage.getItem(troopProgressionKey));
  if (saved && [...troopProgressionMethod.options].some(option => option.value === saved.method)) {
    troopProgressionMethod.value = saved.method;
    troopProgressionRange.value = saved.percent;
    if (saved.townHall >= 4 && saved.townHall <= 19) troopProgressionHall.value = saved.townHall;
  }
} catch {}

function currentTroops() {
  const composition = troopPreview?.composition ?? compositions.get(selector.value);
  if (composition?.format_version !== 2) return (composition?.units ?? []).map(unit => ({
    ...unit, level: troopPreview?.displayLevels?.[unit.source_id] ?? unit.level, kind: "troop"
  }));
  return [["units", "troop"], ["heroes", "hero"], ["spells", "spell"], ["sieges", "siege"]]
    .flatMap(([group, kind]) => composition[group].map(unit => ({
      source_id: unit.id, level: unit.level, count: unit.count ?? 1, kind
    })));
}

// The local library uses HDV/TH prefixes. Custom names have no inferred level.
function syncArmyFilter() {
  const hall = getReplayInput()?.th;
  if (!hall || !savedArmies.size) {
    allLevels.parentElement.hidden = true;
    return;
  }
  const options = [...selector.options];
  const matches = options.filter(option => Number(option.dataset.hall) === hall);
  const recommended = matches.length > 0;
  allLevels.parentElement.hidden = !recommended;
  if (!manualArmy && recommended) selector.value = matches[0].value;
  if (manualArmy && !matches.includes(selector.selectedOptions[0])) allLevels.checked = true;
  const filter = recommended && !allLevels.checked;
  for (const option of options) {
    option.hidden = filter && !matches.includes(option);
  }
  for (const group of selector.querySelectorAll("optgroup")) {
    group.hidden = !group.querySelector("option:not([hidden])");
    if (group.dataset.saved) group.label = filter ? t("recommended_armies",{level:hall}) : t("editor_saved");
  }
}
allLevels.onchange = () => {
  const before = selector.value;
  if (!allLevels.checked && Number(selector.selectedOptions[0]?.dataset.hall) !== getReplayInput()?.th) manualArmy = false;
  syncArmyFilter();
  if (selector.value !== before) {
    showSavedArmy();
    resetPlan();
  }
};
rosterToggle.onclick = toggleTroopBar;

function showSavedArmy() {
  const record = savedArmies.get(selector.value);
  if (!record) showMessage("");
  else showMessage(record.document.squads.length ? t("editor_saved_squads_pending") : "");
}

function troopName(source) {
  return englishName(armyItems[source]?.name ?? troopNames[source] ?? t("troop_name", { id: source }));
}

function remainingTroops(unit) {
  if (unit.kind === "siege" && orders.some(order => order.kind === "siege")) return 0;
  return unit.count - orders.reduce((used, order) => used + (order.source_id === unit.source_id ? order.count ?? 0 : 0), 0);
}

function showStatus(text, error = false) {
  if (status.textContent !== text) status.textContent = text;
  status.classList.toggle("is-error", error);
}

function displaySettings() {
  const fps = fpsField.valueAsNumber;
  return { speed: replaySpeed,
    fps: Number.isInteger(fps) && fps >= 5 && fps <= 60 ? fps : 30,
    instant: instantField.checked };
}

const liveLayers = [...document.querySelectorAll("#live-display input")];
const healthShortcut = document.getElementById("local-health");
function healthFields() {
  const live = mode.value === "live" && !importedReplay && !liveState?.recordingAvailable;
  const prefix = live ? "live-" : "replay-layer-";
  return ["health","actor-health"].map(key=>document.getElementById(prefix+key));
}
function updateHealthShortcut() {
  if (!healthShortcut) return;
  const fields = healthFields();
  healthShortcut.setAttribute("aria-pressed", String(fields.every(field => field?.checked)));
  healthShortcut.disabled = Boolean(activeReplay) || fields.some(field => !field);
}
healthShortcut?.addEventListener("click",()=>{
  const fields=healthFields();
  if (fields.some(field => !field)) return;
  const enabled=!fields.every(field=>field.checked);
  for(const field of fields) field.checked=enabled;
  fields[1].dispatchEvent(new Event("change"));
  updateHealthShortcut();
});
const liveLayerName = input => input.id.replace(/^live-(layer-)?/, "");
const liveLayerCount = document.getElementById("live-layer-count");
const liveInputs = new Map(liveLayers.map(input => [liveLayerName(input), input]));
// A running server may still have the previous page without these display controls.
const liveChecked = name => liveInputs.get(name)?.checked ?? true;
const completeLiveDisplay = ["destruction", "health", "actors", "actor-health"].every(name => liveInputs.has(name));
function liveDisplaySettings() {
  const enabled = liveLayers.filter(input=>input.checked).map(liveLayerName);
  if (liveLayerCount) liveLayerCount.value=t("replay_layers_count",{count:enabled.length,total:liveLayers.length});
  liveActorStyle.positions=liveChecked("actors");
  liveActorStyle.health=liveChecked("actor-health");
  return enabled;
}

function parseMultiplier(input) {
  const parsed = /^(?:[×x]\s*)?([+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)(?:e[+-]?\d+)?)$/i.exec(input.trim());
  return parsed ? Number(parsed[1].replace(",", ".")) : undefined;
}

const validReplaySpeed = value => value >= .1 && value <= 100;

function updateReplayRate() {
  replayRate.hidden = !result.hidden || !engineReady || instantField.checked ||
    (mode.value === "live" && !activePlayback && !importedReplay && replayReserve.hidden);
  let custom = true;
  for (const button of replaySpeeds) {
    const selected = Number(button.dataset.replaySpeed) === replaySpeed;
    button.setAttribute("aria-pressed", String(selected));
    if (selected) custom = false;
  }
  replayCustomSpeed.setAttribute("aria-pressed", String(custom));
  replayCustomSpeed.textContent = custom ? `×${displayedMultiplier.format(replaySpeed)}` : t("replay_custom_speed");
  replayCustomSpeed.setAttribute("aria-label", custom ? `${t("live_custom_multiplier")} ${replayCustomSpeed.textContent}` : t("live_custom_multiplier"));
}

function showReplaySpeedInput(visible) {
  replayCustomEntry.hidden = !visible;
  replayCustomSpeed.hidden = visible;
  replayRateError.textContent = "";
  replaySpeedInput.removeAttribute("aria-invalid");
  if (visible) {
    replaySpeedInput.value = String(replaySpeed).replace(".", locale === "fr-FR" ? "," : ".");
    replaySpeedInput.focus();
    replaySpeedInput.select();
  }
}

function commitReplaySpeed(refocus = false) {
  if (replayCustomEntry.hidden) return;
  const speed = parseMultiplier(replaySpeedInput.value);
  if (!validReplaySpeed(speed)) {
    replayRateError.textContent = t("replay_invalid_speed");
    replaySpeedInput.setAttribute("aria-invalid", "true");
    return;
  }
  replaySpeed = speed;
  showReplaySpeedInput(false);
  updateDisplaySettings();
  if (refocus) replayCustomSpeed.focus();
}

function saveDisplaySettings() {
  updateHealthShortcut();
  const enabled = layers.filter(layer => layer.checked).map(layer => layer.value);
  const visible = liveDisplaySettings();
  saveDisplay({ ...displaySettings(), layers: enabled, ...(completeLiveDisplay ? {liveLayers: visible} : {}),
    effects: replayEffects.checked, liveEffects: liveEffects.checked, animations: animations.checked });
}

function updateDisplaySettings() {
  const activeLayers = layers.filter(layer => layer.checked && !layer.disabled);
  replayEffects.disabled = instantField.checked || !activeLayers.some(layer =>
    ["actors", "actor-health", "destruction", "health", "defenses"].includes(layer.value));
  layerCount.value = t("replay_layers_count", { count: activeLayers.length, total: layers.length });
  fpsField.disabled = instantField.checked || !activeLayers.length;
  updateReplayRate();
  if (!fpsField.checkValidity()) return;
  saveDisplaySettings();
  activePlayback?.update(displaySettings());
}

try {
  const saved = readDisplay();
  if (Array.isArray(saved.liveLayers)) for (const layer of liveLayers) layer.checked = saved.liveLayers.includes(liveLayerName(layer));
  if (Array.isArray(saved?.layers)) for (const layer of layers) layer.checked = saved.layers.includes(layer.value);
  if (validReplaySpeed(saved?.speed)) replaySpeed = Number(saved.speed);
  if (Number.isInteger(saved?.fps) && saved.fps >= 5 && saved.fps <= 60) fpsField.value = saved.fps;
  instantField.checked = saved?.instant === true;
  replayEffects.checked = saved?.effects !== false;
  if (!Array.isArray(saved.liveLayers)) liveEffects.checked = saved.liveEffects !== false;
  // Preserve a previous opt-out from either of the two old controls.
  animations.checked = saved?.animations !== false && saved?.liveAnimations !== false;
} catch {}
setAnimationVisibility(animations.checked);
liveDisplaySettings();
for (const input of liveLayers) input.addEventListener("change", () => {
  saveDisplaySettings();
  if (!liveState || activeReplay) return;
  setBuildingVisibility(liveChecked("health"), liveChecked("destruction"));
  if (input.id==="live-actors" || input.id==="live-actor-health")
    setReplayActors(withActorVisuals(liveState.actors ?? [], liveState.actorVisuals),liveActorStyle);
});
animations.addEventListener("change", () => {
  setAnimationVisibility(animations.checked);
  saveDisplaySettings();
});
for (const field of [...layers, fpsField, instantField, replayEffects]) {
  field.addEventListener("change", updateDisplaySettings);
}
for (const button of replaySpeeds) button.addEventListener("click", () => {
  replaySpeed = Number(button.dataset.replaySpeed);
  showReplaySpeedInput(false);
  updateDisplaySettings();
});
replayCustomSpeed.addEventListener("click", () => showReplaySpeedInput(true));
replaySpeedInput.addEventListener("blur", () => commitReplaySpeed());
replaySpeedInput.addEventListener("keydown", event => {
  if (event.key === "Enter") {
    event.preventDefault();
    commitReplaySpeed(true);
  } else if (event.key === "Escape") {
    event.preventDefault();
    showReplaySpeedInput(false);
    replayCustomSpeed.focus();
  }
});
updateDisplaySettings();

function mapPlanningAvailable() {
  const inferenceOpen = toggle.getAttribute("aria-expanded") === "true";
  return compactPanels.matches ? !inferenceOpen && villagePanel.hidden : inferenceOpen || bottomTroops();
}

function attackButton(button, icon, label) {
  const use = button.querySelector("use");
  const href = `/papicons.svg#attack-${icon}`;
  if (use.getAttribute("href") !== href) use.setAttribute("href", href);
  const text = button.querySelector("span");
  const translated = t(label);
  if (text.textContent !== translated) text.textContent = translated;
}

function currentLiveSpeed() {
  return liveState && liveState.status !== "finished" ? liveState.speed ?? 1 : nextLiveSpeed;
}

function updateLiveSpeed() {
  const value = currentLiveSpeed();
  const custom = !speedPresets.includes(value);
  rateControls.hidden = !result.hidden || mode.value !== "live" || Boolean(activeReplay || importedReplay) || !replayReserve.hidden;
  const disabled = liveStarting || ratePending || liveControlPending;
  for (const button of rateButtons) {
    button.disabled = disabled;
    button.setAttribute("aria-pressed", String(button === customSpeed ? custom : Number(button.dataset.speed) === value));
  }
  const formatter = value >= 10_000 ? scientificMultiplier : displayedMultiplier;
  const caption = custom ? `×${formatter.format(value)}` : t("live_custom_speed");
  if (customSpeed.textContent !== caption) customSpeed.textContent = caption;
  customSpeed.setAttribute("aria-label", custom ? `${t("live_custom_multiplier")} ${caption}` : t("live_custom_multiplier"));
  rateInput.disabled = disabled;
}

function showLiveSpeedError(key) {
  rateError.textContent = key ? t(key) : "";
  if (key) rateInput.setAttribute("aria-invalid", "true");
  else rateInput.removeAttribute("aria-invalid");
}

function showCustomSpeed(visible) {
  customEntry.hidden = !visible;
  customSpeed.hidden = visible;
  showLiveSpeedError();
  if (visible) {
    rateInput.value = String(currentLiveSpeed()).replace(".", locale === "fr-FR" ? "," : ".");
    rateInput.focus();
    rateInput.select();
  }
}

async function setLiveSpeed(value) {
  if (ratePending || value === currentLiveSpeed()) return;
  const id = liveState?.status !== "finished" ? liveState?.id : undefined;
  if (id) {
    ratePending = true;
    updateLiveSpeed();
    await battle.send({ speed: value });
    if (liveState?.id !== id) return;
    ratePending = false;
    if (liveState.speed !== value) {
      updateLiveSpeed();
      return;
    }
  }
  nextLiveSpeed = value;
  try { localStorage.setItem(liveSpeedKey, String(value)); } catch {}
  updateLiveSpeed();
}

async function commitCustomSpeed(fromKeyboard = false) {
  const speed = parseMultiplier(rateInput.value);
  if (!validLiveSpeed(speed)) {
    showLiveSpeedError(speed === undefined ? "live_speed_invalid_number" : "live_invalid_speed");
    return;
  }
  showCustomSpeed(false);
  await setLiveSpeed(speed);
  if (fromKeyboard && document.activeElement === document.body && !rateControls.hidden) customSpeed.focus();
}

function updateLaunch() {
  updateHealthShortcut();
  const ready = Boolean(engineReady && getReplayInput() && currentTroops().length);
  const interactive = mode.value === "live";
  const playing = Boolean(liveState && liveState.status !== "finished");
  const locked = playing || liveStarting;
  studio?.setContext(locked || Boolean(activeReplay && !activePlayback), !result.hidden);
  const reviewing = Boolean(importedReplay);
  const hasRecording = Boolean(liveState?.recordingAvailable);
  const showingReserve = !replayReserve.hidden;
  planner.hidden = !ready || interactive || reviewing || showingReserve;
  document.getElementById("deployment-heading").hidden = interactive ? reviewing || showingReserve : planner.hidden;
  if (interactive && !playing) deploymentHelp.textContent = t("live_mode_help") + " " + t("live_ready");
  orderQueue.hidden = planner.hidden || !orders.length;
  armyPicker.hidden = locked;
  armySection.hidden = reviewing || showingReserve;
  battleSettings.hidden = locked || reviewing;
  openReplayFile.disabled = !villageReady || !engineReady || locked || Boolean(activeReplay);
  closeReplayFile.hidden = replayFileName.hidden = !reviewing;
  replayFileName.textContent = importedReplay?.name ?? "";
  replayFileName.title = replayFileName.textContent;
  launch.hidden = playing;
  launch.disabled = !activeReplay && !reviewing && (!troopProgressionReady() ||
    (interactive ? !ready || !liveReady || liveStarting : !ready || !orders.length));
  attackButton(launch, activeReplay ? "stop" : "play", activePlayback ? "stop_playback" : activeReplay ? "cancel_replay_display" :
    reviewing ? "replay_again" : interactive ? hasRecording ? "live_new_attack" : "live_start" :
      !result.hidden ? "replay_again" : "run_inference");
  mode.disabled = locked || reviewing || Boolean(activeReplay);
  for (const button of modeButtons) {
    button.disabled = mode.disabled;
    button.setAttribute("aria-pressed", String(button.dataset.mode === mode.value));
  }
  allLevels.disabled = selector.disabled = input.disabled = armyLink.disabled = locked || Boolean(activeReplay);
  fileImport.disabled = locked;
  linkSubmit.disabled = locked || armyImporting;
  live.siege.disabled = locked || Boolean(activeReplay);
  liveSiegePicker.hidden = reviewing || !interactive || live.siege.options.length < 2;
  liveProjectileOption.hidden = !interactive || !projectileReady;
  liveProjectileToggle.disabled = liveStarting || Boolean(activeReplay);
  liveSpellOption.hidden = !interactive || !spellZonesReady;
  liveSpellToggle.disabled = liveStarting || Boolean(activeReplay);
  liveDefenseOption.hidden = !interactive || !defenseStatesReady;
  liveDefenseToggle.disabled = liveStarting || Boolean(activeReplay);
  liveDisplay.hidden = reviewing || !interactive || hasRecording || !(projectileReady || spellZonesReady || defenseStatesReady);
  live.recording.hidden = !hasRecording || Boolean(activeReplay);
  live.observation.hidden = reviewing || interactive && (Boolean(activeReplay) || !result.hidden);
  live.replay.disabled = Boolean(activeReplay);
  replayOptions.hidden = !reviewing && interactive && !hasRecording;
  layerOptions.disabled = Boolean(activeReplay);
  modifier.disabled = Boolean(activeReplay) || locked || !modifiers.size;
  troopProgressionMethod.disabled = troopProgressionHall.disabled = troopProgressionRange.disabled =
    Boolean(activeReplay) || locked || !getReplayInput() || !compositions.has(selector.value);
  orderCount.disabled = orderSecond.disabled = Boolean(activeReplay);
  action.disabled = Boolean(activeReplay);
  for (const button of orderList.querySelectorAll("button")) button.disabled = Boolean(activeReplay);
  updateLiveSpeed();
  updateReplayRate();
  updateUnitCards();
  if (!activeReplay && replayStrip.hidden) homeScore();
  const shortcuts = [];
  if (toggle.getAttribute("aria-expanded") !== "true" && !showingReserve && !activeReplay) {
    if (playing) {
      if (!live.special.hidden) shortcuts.push({source:live.special,
        label:live.special.dataset.kind === "hero_ability" ? "troop_bar_ability" : "troop_bar_release"});
      if (liveState.status === "paused") shortcuts.push({source:live.finish, label:"troop_bar_end"});
      if (!live.pause.hidden) shortcuts.push({source:live.pause, label:liveState.status === "paused" ? "live_resume" : "live_pause"});
      else shortcuts.push({source:live.finish, label:"ve_cancel"});
    } else {
      if (!interactive && !action.hidden) shortcuts.push({source:action,
        label:action.dataset.kind === "hero_ability" ? "troop_bar_ability" : "troop_bar_release"});
      if (interactive || orders.length) shortcuts.push({source:launch, label:interactive ? "troop_bar_prepare" : "troop_bar_start"});
    }
  }
  const visible = ready && mapPlanningAvailable() && !activeReplay && result.hidden && !showingReserve;
  const phase = playing || activeReplay ? "battle" : !result.hidden ? "result" :
    (toggle.getAttribute("aria-expanded") === "true" || orders.length || selectedSource) ? "prepare" : "explore";
  const drawerOpen = compactPanels.matches && toggle.getAttribute("aria-expanded") === "true";
  const showBar = !drawerOpen && (!compactPanels.matches || phase !== "explore");
  bar.sync(showBar && (showingReserve || !armySection.hidden), shortcuts, showingReserve);
  if (!embeddedStage) setBattlePhase(phase);
  scorePanel.hidden = phase !== "battle" && phase !== "result";
  rosterToggle.setAttribute("aria-pressed", String(bottomTroops()));
  const floating = visible && !interactive && !planner.hidden && bottomTroops() &&
    toggle.getAttribute("aria-expanded") !== "true" && !orderFields.hidden;
  if (floating && orderFields.parentElement !== quickFields) quickFields.append(orderFields);
  else if (!floating && orderFields.parentElement !== planner) action.before(orderFields);
  const hasOrders = visible && phase === "prepare" && !planner.hidden && orders.length > 0;
  planStrip.hidden = !hasOrders && !floating;
  jumpOrders.hidden = undoOrder.hidden = lastOrder.hidden = !hasOrders;
  if (hasOrders) {
    const order = orders.at(-1);
    jumpOrders.textContent = t("order_summary",{count:orders.length});
    lastOrder.textContent = t("order_last",{troop:troopName(order.source_id), second:order.second});
    lastOrder.title = orderList.lastElementChild?.firstElementChild?.textContent ?? "";
  }
  for (const button of pauseButtons) {
    button.hidden = !activePlayback || finalResult.hidden;
    button.textContent = t(activePlayback?.paused ? "live_resume" : "live_pause");
  }
  const selected = deploymentUnits().find(unit => unit.source_id === selectedSource);
  const placing = selected && (interactive ? liveCanDeploy() && liveCount(selected) > 0 : remainingTroops(selected));
  setDeploymentMode(visible && placing ? (selected.kind === "spell" ? "spell" : "unit") : null);
  const radius = visible && placing && selected.kind === "spell" ? armyItems[selected.source_id]?.radii?.[selected.level] : 0;
  setSpellPreview(selected?.source_id, radius);
  setDeploymentPlan(!interactive && visible && result.hidden ? orders.filter(order => Number.isInteger(order.x)) : []);
}

function resetReplay() {
  if (activeReplay || replayDrawn) setBattleAnimations(false);
  activeReplay?.abort();
  activePlayback?.stop();
  activeReplay = null;
  activePlayback = null;
  if (replayDrawn) setReplayFrame(null);
  replayDrawn = false;
  restore.hidden = true;
  finalResult.hidden = true;
  finalResult.onclick = null;
  progress.hidden = true;
  replayStrip.hidden = true;
  replayReserve.hidden = true;
  reserveUnits.replaceChildren();
  result.hidden = true;
  updateLaunch();
  showIdleStatus();
}

function showIdleStatus() {
  if (engineReady === null) showStatus(t("checking_engine"));
  else if (retryEngine && !retryEngine.hidden) showStatus(t("engine_no_reply"), true);
  else if (!engineReady) showStatus(t("engine_unavailable"));
  else if (importedReplay) showStatus("");
  else if (!getReplayInput()) showStatus(t("load_layout"));
  else if (mode.value === "live") {
    if (liveState) showStatus("");
    else if (!liveReady || liveStarting) showStatus(t(!liveReady ? "live_unavailable" : "live_opening"));
    else showStatus(currentTroops().length ? "" : t("live_choose_army"));
  }
  else if (!currentTroops().length) showStatus(t("choose_composition"));
  else showStatus("");
}

function showMessage(text, error = false) {
  message.hidden = !text;
  message.textContent = text;
  message.classList.toggle("is-error", error);
}

function validateComposition(document) {
  if (document?.format_version === 2) return;
  if (document?.format_version !== 1 || !Array.isArray(document.units) || !document.units.length) {
    throw new Error(t("composition_format"));
  }
  const keys = new Set();
  for (const unit of document.units) {
    const values = [unit?.source_id, unit?.level, unit?.count];
    if (!values.every(value => Number.isSafeInteger(value) && value > 0)) {
      throw new Error(t("composition_values"));
    }
    const key = unit.source_id;
    if (keys.has(key)) throw new Error(t("duplicate_troop"));
    keys.add(key);
  }
}

function addComposition(name, document, group = selector) {
  validateComposition(document);
  const id = String(compositions.size + 1);
  compositions.set(id, document);
  group.append(new Option(compositionLabel(name), id));
  return id;
}

function portraitAtLevel(levels, requested) {
  if (!levels || !Object.keys(levels).length) return null;
  if (levels.icon) return { url: levels.icon, level: requested };
  const level = Object.keys(levels).map(Number).reduce((closest, candidate) =>
    Math.abs(candidate - requested) < Math.abs(closest - requested) ? candidate : closest);
  return { level, url: levels[level] };
}

function portraitFor(unit) {
  const source = unit.kind === "recall" ? RECALL_SPELL : unit.source_id;
  return portraitAtLevel(armyItems[source]?.images ?? troopSprites[source], unit.level);
}

function loadoutIcons(hero) {
  if (!hero) return null;
  // The preview already contains the equipment allowed at the selected Town Hall.
  const equipment = troopPreview || hero.equipment?.length ? hero.equipment ?? [] : (armyItems[hero.id]?.defaultEquipment ?? [])
    .map(id => ({ id, level: 1 }));
  const entries = equipment.map(item => ({ ...item, kind: "equipment" }));
  if (hero.pet) entries.push({ ...hero.pet, kind: "pet" });
  if (!entries.length) return null;

  const strip = document.createElement("span");
  strip.className = "unit-loadout";
  strip.setAttribute("aria-hidden", "true");
  for (const { id, kind, level } of entries) {
    const item = attachmentCatalogue.get(id);
    const sprite = portraitAtLevel(item?.images, level);
    const badge = document.createElement("span");
    badge.className = "unit-loadout-item";
    badge.dataset.kind = kind;
    badge.dataset.label = `${englishName(item?.name ?? id)} · ${t("short_level", { level })}`;
    const fallback = () => {
      const namespace = "http://www.w3.org/2000/svg";
      const icon = document.createElementNS(namespace, "svg");
      const use = document.createElementNS(namespace, "use");
      use.setAttribute("href", `/papicons.svg#attack-${kind}`);
      icon.setAttribute("viewBox", "0 0 24 24");
      icon.append(use);
      badge.replaceChildren(icon);
    };
    if (sprite) {
      const image = document.createElement("img");
      image.alt = "";
      image.loading = "lazy";
      image.decoding = "async";
      loadSpriteImage(image, sprite.url, fallback);
      badge.append(image);
    } else fallback();
    strip.append(badge);
  }
  return strip;
}

function unitPortrait(unit, loadout) {
  const portrait = document.createElement("div");
  portrait.className = "unit-portrait";
  const sprite = portraitFor(unit);
  function initials() {
    const fallback = document.createElement("span");
    fallback.className = "unit-initials";
    fallback.setAttribute("aria-hidden", "true");
    fallback.textContent = markerLabel(unit.kind === "recall" ? t("recall_group") : troopName(unit.source_id));
    return fallback;
  }
  if (!sprite) {
    portrait.append(initials());
  } else {
    const image = document.createElement("img");
    image.alt = "";
    image.loading = "lazy";
    image.decoding = "async";
    if (sprite.level !== unit.level) image.title = t("sprite_level", { level: sprite.level });
    loadSpriteImage(image, sprite.url, () => image.replaceWith(initials()));
    portrait.append(image);
  }
  if (loadout) portrait.append(loadout);
  return portrait;
}

function updateUnitCards() {
  const interactive = mode.value === "live";
  const army = deploymentUnits();
  for (const [index, card] of [...units.querySelectorAll("button[data-source]")].entries()) {
    const unit = army[index];
    if (!unit) continue;
    const remaining = interactive ? liveState ? liveCount(unit) : unit.count : remainingTroops(unit);
    const count = card.querySelector(".unit-count");
    const text = remaining === unit.count ? `×${unit.count.toLocaleString(locale)}` : `${remaining}/${unit.count}`;
    if (count.textContent !== text) count.textContent = text;
    card.disabled = Boolean(activeReplay) || interactive &&
      (!liveState || liveState.status === "finished" || unit.ready === false || !remaining && !liveSpecial(unit));
    card.setAttribute("aria-pressed", String(!card.disabled && selectedSource === unit.source_id));
  }
}

function updateSiegePicker() {
  const selected = live.siege.value;
  const sieges = currentTroops().filter(unit => unit.kind === "siege");
  live.siege.replaceChildren(...sieges.map(unit => new Option(troopName(unit.source_id), unit.source_id)));
  if (sieges.some(unit => String(unit.source_id) === selected)) live.siege.value = selected;
}

function liveCount(unit) {
  if (unit.kind === "recall") return unit.ready ? unit.count : 0;
  return liveInventory.get(`${unit.kind}:${unit.source_id}`) ?? 0;
}

function deploymentUnits() {
  return [...currentTroops(), ...recallUnits];
}

function updateRecallCards(groups) {
  if (groups.length === recallUnits.length && groups.every((group, index) => {
    const unit = recallUnits[index];
    return unit.source_id === group.source_id && unit.ready === group.ready && unit.count === group.count;
  })) return;
  if (recallUnits.some(unit => unit.source_id === selectedSource) &&
      !groups.some(group => group.source_id === selectedSource)) selectedSource = null;
  recallUnits = groups.map(group => ({ ...group, level: 1, kind: "recall" }));
  showComposition(false);
}

function liveCanDeploy() {
  return liveState?.status === "preparing" || liveState?.status === "running";
}

function liveSpecial(unit) {
  const kind = specialOrders[unit?.kind];
  return kind && liveInventory.get(`${kind}:${unit.source_id}`) ? kind : null;
}

function showLiveHint(text, error = false) {
  if (!error && text && deploymentHelp.textContent !== text) deploymentHelp.textContent = text;
  const message = error ? text : "";
  if (live.hint.textContent !== message) live.hint.textContent = message;
  live.hint.classList.toggle("is-error", error);
}

function updateLiveSelection(force = false) {
  const unit = deploymentUnits().find(troop => troop.source_id === selectedSource);
  const kind = liveSpecial(unit);
  live.special.hidden = !kind || liveState?.status !== "running";
  live.special.dataset.kind = kind ?? "";
  if (kind) live.special.textContent = t(kind === "hero_ability" ? "live_use_ability" : "live_release_siege");
  if (liveCanDeploy() && (force || !live.hint.classList.contains("is-error"))) {
    const place = unit?.kind === "troop" ? "live_hold_troop" : placementHint();
    const hint = unit && liveCount(unit) ? place :
      kind ? "live_use_special" : liveState.status === "preparing" ? "live_scout" : "live_choose_unit";
    showLiveHint(t(hint, { troop: unit && (unit.kind === "recall" ? t("recall_group") : troopName(unit.source_id)) }));
  }
  updateLaunch();
}

function collectPortraits(style, rows, observations, pending) {
  for (let i = 0; i < rows.length; i++) {
    const type = rows[i][1];
    const level = observations?.[i]?.[2];
    const key = portraitKey(type, level);
    if (style.portraits.has(key)) continue;
    const unit = battleArt.actors?.[type];
    const requested = unit?.visualLevels?.[level - 1] ?? level;
    const pose = portraitAtLevel(battleArt.sprites?.[type], requested || 1);
    const portrait = pose ?? portraitAtLevel(actorSprites.get(type), requested || 1) ??
      portraitAtLevel(troopSprites[type], requested || 1);
    style.portraits.set(key, portrait?.url);
    if (portrait) pending.add(portrait.url);
    if (pose && battleArt.bearings?.[type]) bearings.set(pose.url, battleArt.bearings[type]);
  }
}

function presentation(state, portraits) {
  return motionEvents(state.motionEvents, state.actorExits, (id, level) => {
    const url = portraitAtLevel(attachmentCatalogue.get(id)?.images, level)?.url;
    if (url) portraits.add(url);
    return url;
  });
}

function drawLiveState(state) {
  setBuildingVisibility(liveChecked("health"), liveChecked("destruction"));
  if (state.status !== "finished") setBattleAnimations(hasBattleClips,
    state.tickMs, state.status === "paused", liveChecked("destruction"));
  liveActorStyle.recallPossible = recallGuard(state.events, state.tickMs, Boolean(state.recalledGroups?.length));
  const portraits = new Set();
  setMotionEvents(presentation(state, portraits));
  const rows = withActorVisuals(state.actors ?? [], state.actorVisuals);
  const playbackTickMs = state.tickMs / (state.speed ?? 1);
  liveActors.draw(rows, state.tick, playbackTickMs, state.status === "running");
  if (state.frame && state.frame.tick !== liveBuildingTick) {
    setReplayFrame([state.frame]);
    liveBuildingTick = state.frame.tick;
  }
  collectPortraits(liveActorStyle, rows, state.actorVisuals, portraits);
  if (portraits.size) preloadReplayPortraits([...portraits])?.then(() => refreshReplayActors(liveActorStyle));
  if (liveProjectileToggle.checked && state.status !== "finished") {
    const advancing = state.status === "running";
    trackProjectileArcs(state.projectileFrames, state.tickMs, true);
    liveProjectiles.draw(state.projectileFrames, state.tick, playbackTickMs, advancing);
    liveBeams.draw(state.beamFrames, state.tick, playbackTickMs, advancing);
  } else {
    liveProjectiles.reset();
    liveBeams.reset();
  }
  setReplaySpells(liveSpellToggle.checked && state.status !== "finished" ? state.spellFrames?.at(-1)?.[1] ?? [] : []);
  setReplayDefenses(liveDefenseToggle.checked ? state.defenseStates ?? [] : [], liveDefenseToggle.checked);
  if (state.status === "finished") {
    finishBattleAnimations(state.result?.stars > 0);
    if (state.recordingAvailable && result.hidden) showOutcome(state.result, state.tick * state.tickMs, false);
  }
  liveFrameDrawn = true;
}

function clearLiveFrame() {
  setBuildingVisibility(true,true);
  liveActors.reset();
  liveActorStyle.portraits.clear();
  liveProjectiles.reset();
  liveBeams.reset();
  setReplaySpells([]);
  if (liveFrameDrawn) setReplayFrame(null);
  liveFrameDrawn = false;
  liveBuildingTick = null;
}

function formatLiveClock(seconds) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function replayTitle() {
  const army = selector.selectedOptions[0]?.textContent.split(" (")[0];
  const layout = document.getElementById("view-title").textContent;
  const title = [layout,army].filter(Boolean).join(" · ");
  return title.length <= 28 ? title : (layout || army);
}
function showOutcome(score, durationMs, hasDetails) {
  document.getElementById("replay-stars").textContent = `${score.stars} / 3`;
  document.getElementById("result-stars").style.setProperty("--rating-fill", `${score.stars / 3 * 100}%`);
  document.getElementById("replay-destruction").textContent = t("percent", {value:score.destruction});
  document.getElementById("battle-duration").textContent = formatLiveClock(Math.floor(durationMs / 1000));
  battleInfo.hidden = !hasDetails;
  battleInfo.setAttribute("aria-expanded", "false");
  battleDetails.hidden = true;
  result.hidden = false;
}
battleInfo.addEventListener("click", () => {
  battleDetails.hidden = !battleDetails.hidden;
  battleInfo.setAttribute("aria-expanded", String(!battleDetails.hidden));
});

function receiveLiveState(next, cause) {
  const previousStatus = liveState?.status;
  liveState = next;
  liveStarting = false;
  liveInventory = new Map((next.remaining ?? []).map(item => [`${item.kind}:${item.source_id}`, item.count]));
  live.battle.hidden = false;
  const finished = next.status === "finished";
  updateRecallCards(finished ? [] : next.recalledGroups ?? []);
  const scouting = next.status === "preparing";
  if (previousStatus !== next.status) live.phase.textContent = finished ?
    t("live_duration", {time:formatLiveClock(Math.floor(next.tick * next.tickMs / 1000))}) : t(`live_${next.status}`);
  live.battle.dataset.phase = next.status;
  live.controls.hidden = finished;
  live.pause.hidden = scouting;
  attackButton(live.pause, next.status === "paused" ? "play" : "pause",
    next.status === "paused" ? "live_resume" : "live_pause");
  attackButton(live.finish, "stop", scouting ? "live_cancel" : "live_finish");
  if (next.recordingAvailable && previousStatus !== "finished")
    studio?.remember(next, replayTitle());
  if (next.recordingAvailable) live.download.href = `/api/live/${encodeURIComponent(next.id)}/recording?lang=${language}`;
  if (!liveCanDeploy()) showLiveHint("");
  drawLiveState(next);
  updateLiveSelection(cause === "command" || previousStatus !== next.status);
  const receipt = next.events?.at(-1);
  if (!finished && cause === "command" && ["unconfirmed","rejected"].includes(receipt?.status)) {
    showLiveHint(receipt.reason || t("live_event_"+receipt.status), true);
  }
  showIdleStatus();
  if (cause === "start") {
    setup.scrollTop = 0;
    (scouting ? live.finish : live.pause).focus({ preventScroll: true });
  }
}

function reportLiveError(error, { poll, lost, starting }) {
  if (lost || starting) {
    resetLive();
    showStatus(error.message || t("engine_no_reply"), true);
  } else if (poll) showStatus(t("engine_no_reply"), true);
  else showLiveHint(error.message || t("engine_no_reply"), true);
}

function resetLive() {
  battle.close();
  liveState = null;
  liveStarting = false;
  liveControlPending = false;
  ratePending = false;
  showCustomSpeed(false);
  liveInventory.clear();
  live.battle.hidden = true;
  live.pause.disabled = live.finish.disabled = false;
  if (mode.value === "live") selectedSource = null;
  updateRecallCards([]);
  clearLiveFrame();
  updateLaunch();
}

function showComposition(updateSieges = true) {
  const army = deploymentUnits();
  const composition = troopPreview?.composition ?? compositions.get(selector.value);
  const heroes = new Map((composition?.heroes ?? []).map(hero => [hero.id, hero]));
  units.hidden = !army.length;
  units.replaceChildren(...army.map(unit => {
    const row = document.createElement("li");
    const loadout = unit.kind === "hero" ? loadoutIcons(heroes.get(unit.source_id)) : null;
    const card = document.createElement("button");
    card.type = "button";
    if (loadout) card.setAttribute("aria-description", [...loadout.children].map(badge => badge.dataset.label).join(", "));
    buildUnitCard(card, unit, loadout);
    row.append(card);
    return row;
  }));
  updateUnitCards();
  if (updateSieges) updateSiegePicker();
}

function buildUnitCard(card, unit, loadout) {
  card.className = "unit-card";
  card.dataset.source = unit.source_id;
  card.dataset.kind = unit.kind;
  const details = document.createElement("div");
  details.className = "unit-details";
  const name = document.createElement("strong");
  name.textContent = unit.kind === "recall" ? t("recall_group") : troopName(unit.source_id);
  details.append(name);
  if (unit.kind !== "recall") {
    const level = document.createElement("span");
    level.className = "unit-level";
    level.textContent = t("short_level", { level: unit.level });
    details.append(level);
  }
  const count = document.createElement("span");
  count.className = "unit-count";
  card.dataset.hint = [name.textContent, details.querySelector(".unit-level")?.textContent,
    card.getAttribute("aria-description")].filter(Boolean).join(" · ");
  card.append(unitPortrait(unit, loadout), details, count);
  return count;
}

function placementHint() {
  return compactPanels.matches ? "choose_deployment_mobile" : "choose_deployment_tile";
}

function showOrderError(text = "") {
  orderError.hidden = !text;
  orderError.textContent = text;
}

function renderOrders() {
  orderList.hidden = !orders.length;
  orderTotal.value = orders.length.toLocaleString(locale);
  orderList.replaceChildren(...orders.map((order, index) => {
    const row = document.createElement("li");
    const label = document.createElement("span");
    const labelKey = order.kind === "hero_ability" ? "hero_ability_order" :
      order.kind === "siege_release" ? "siege_release_order" : "deployment_order";
    label.textContent = t(labelKey, { ...order, troop: troopName(order.source_id) });
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "icon-button";
    remove.dataset.index = index;
    remove.textContent = "×";
    remove.setAttribute("aria-label", t("remove_order", { number: index + 1 }));
    row.append(label, remove);
    return row;
  }));
  const unit = currentTroops().find(troop => troop.source_id === selectedSource);
  orderFields.hidden = !unit;
  const special = specialOrders[unit?.kind];
  const placed = special && orders.find(order => order.kind === unit.kind && order.source_id === selectedSource);
  action.hidden = !placed || orders.some(order => order.kind === special && order.source_id === selectedSource);
  action.dataset.kind = action.hidden ? "" : special;
  if (!action.hidden) action.textContent = t(special === "hero_ability" ? "plan_hero_ability" : "plan_siege_release");
  if (unit) {
    orderCount.max = unit.kind === "siege" ? 1 : remainingTroops(unit);
    orderCount.value = Math.max(1, Math.min(Number(orderCount.value) || 1, remainingTroops(unit)));
  }
  showOrderError();
  if (mode.value !== "live") {
    deploymentHelp.textContent = !action.hidden ? t("choose_action_time", { troop: troopName(unit.source_id) }) :
      unit && remainingTroops(unit) ? t(placementHint(), { troop: troopName(unit.source_id) }) : t("choose_deployment_troop");
  }
  for (const card of units.querySelectorAll("button")) {
    card.setAttribute("aria-pressed", String(card.dataset.source === String(selectedSource)));
  }
  updateLaunch();
}

function resetPlan() {
  resetLive();
  selectedSource = null;
  orders = [];
  const url = new URL(editArmy.href);
  const saved = savedArmies.get(selector.value);
  if (saved) url.searchParams.set("id", saved.id);
  else url.searchParams.delete("id");
  editArmy.href = url.href;
  document.getElementById("mode-army").href = url.href;
  void previewTroopProgression();
  showComposition();
  renderOrders();
  resetReplay();
}

async function loadExamples() {
  catalogueRequested = true;
  toggle.removeEventListener("click", loadExamples);
  if (retryEngine) retryEngine.hidden = true;
  engineReady = null;
  showIdleStatus();
  let replayAvailable = false;
  // Bound the whole check, including optional artwork and saved armies.
  const signal = AbortSignal.timeout(12000);
  let catalogue;
  try {
    const response = await api("/api/compositions", {signal});
    if (!response.ok) throw new Error();
    catalogue = await response.json();
  } catch {
    engineReady = false;
    if (retryEngine) retryEngine.hidden = false;
    showStatus(t("engine_no_reply"), true);
    return;
  }
  try {
    replayAvailable = catalogue.localReplay;
    actorVisualsReady = catalogue.actorVisualsAvailable === true;
    battleArt = catalogue.battleArt ?? {};
    hasBattleClips = catalogue.hasBattleClips === true;
    animations.parentElement.hidden = !hasBattleClips;
    setBattleArt(battleArt);
    liveReady = catalogue.liveReplayAvailable === true;
    for (const layer of actorLayers) layer.disabled = !catalogue.actorFramesAvailable;
    projectileReady = catalogue.projectileFramesAvailable === true;
    projectileLayer.disabled = !projectileReady;
    spellZonesReady = catalogue.spellFramesAvailable === true;
    spellLayer.disabled = !spellZonesReady;
    defenseStatesReady = catalogue.defenseFramesAvailable === true;
    defenseLayer.disabled = !defenseStatesReady;
    updateDisplaySettings();
    troopNames = catalogue.troops;
    troopSprites = catalogue.troopSprites ?? {};
    for (const profile of catalogue.battleModifiers ?? []) {
      modifiers.set(profile.id, profile);
      modifier.append(new Option(t(`battle_modifier_${profile.id}`), profile.id));
    }
    try { modifier.value = localStorage.getItem(modifierKey) ?? ""; } catch {}
    if (modifier.selectedIndex < 0) modifier.selectedIndex = 0;
    showModifierEffects();
    if (catalogue.examples.length) {
      const group = document.createElement("optgroup");
      group.label = t("local_examples");
      for (const example of catalogue.examples) addComposition(example.name, example.document, group);
      selector.querySelector("option").after(group);
      if (!selector.value) selector.value = group.firstElementChild.value;
    }
  } catch {
    replayAvailable = false;
    showMessage(t("examples_unavailable"), true);
  }
  try {
    const dataResponse = await api("/api/army-catalogue", {signal});
    if (!dataResponse.ok) throw new Error();
    const { groups } = await dataResponse.json();
    armyItems = Object.fromEntries([...groups.heroes, ...groups.spells, ...groups.sieges].map(unit => [unit.id, unit]));
    for (const item of [...groups.equipment, ...groups.pets]) {
      attachmentCatalogue.set(item.id, item);
      if (item.nativeId) attachmentCatalogue.set(item.nativeId, item);
    }
    for (const unit of [...groups.heroes, ...groups.pets, ...groups.sieges]) {
      actorSprites.set(unit.nativeId ?? unit.id, unit.images);
    }
    // Both rows use icon_unit_pet_phoenix. The egg is absent from the editable pet catalogue.
    if (actorSprites.has(PHOENIX)) actorSprites.set(PHOENIX_EGG, actorSprites.get(PHOENIX));
    const response = await api("/api/army-library", {signal});
    if (!response.ok) throw new Error();
    const records = await response.json();
    if (records.length) {
      const group = document.createElement("optgroup");
      group.label = t("editor_saved");
      group.dataset.saved = "true";
      for (const record of records) {
        const key = `saved-${record.id}`;
        compositions.set(key, record.document);
        savedArmies.set(key, record);
        const option = new Option(compositionLabel(armyLabel(record.name,language)), key);
        const match = /^(?:HDV|TH)\s*0*(\d{1,2})\b/i.exec(record.name);
        if (match) option.dataset.hall = String(Number(match[1]));
        group.append(option);
      }
      selector.querySelector("option").after(group);
      if (requestedArmy && savedArmies.has(`saved-${requestedArmy}`)) {
        manualArmy = true;
        selector.value = `saved-${requestedArmy}`;
        showSavedArmy();
      } else if (!selector.value) selector.value = group.firstElementChild.value;
    }
    if (requestedArmy && !savedArmies.has(`saved-${requestedArmy}`)) showMessage(t("editor_unknown_army"), true);
  } catch {
    if (requestedArmy) showMessage(t("editor_load_failed"), true);
  }
  engineReady = Boolean(replayAvailable);
  syncArmyFilter();
  resetPlan();
}

function showModifierEffects() {
  const profile = modifiers.get(modifier.value);
  const label = modifier.selectedOptions[0]?.textContent ?? "";
  battleSettingValue.textContent = troopProgressionMethod.value ? `${label} · ${troopProgressionValue.value}` : label;
  modifierEffects.hidden = !profile;
  if (!profile) return;
  const signed = new Intl.NumberFormat(locale, { style: "percent", signDisplay: "always" });
  const delta = value => signed.format((value - 100) / 100);
  const effects = { defense_damage: delta(profile.defenseDamage), attacking_heroes: delta(profile.attackingHeroes),
    defending_heroes: delta(profile.defendingHeroes), guardians: delta(profile.guardians) };
  const equipment = profile.commonEquipmentPenalty ? t("battle_modifier_equipment", {
    common_levels: profile.commonEquipmentPenalty, epic_levels: profile.epicEquipmentPenalty }) : "";
  modifierEffects.textContent = t("battle_modifier_effects", effects) + equipment;
}

function troopProgressionSettings() {
  if (!troopProgressionMethod.value) return undefined;
  const settings = { method: troopProgressionMethod.value, percent: troopProgressionRange.valueAsNumber };
  if (troopProgressionHall.value) settings.townHall = Number(troopProgressionHall.value);
  return settings;
}

function troopProgressionReady() {
  return !troopProgressionMethod.value || Boolean(troopPreview);
}

function showTroopProgressionValue() {
  troopProgressionControls.hidden = !troopProgressionMethod.value;
  troopProgressionValue.value = t("percent", { value: troopProgressionRange.valueAsNumber });
  showModifierEffects();
}

async function previewTroopProgression() {
  clearTimeout(troopPreviewTimer);
  troopPreviewRequest?.abort();
  troopPreview = undefined;
  troopProgressionError.hidden = true;
  showTroopProgressionValue();
  const village = getReplayInput();
  const composition = compositions.get(selector.value);
  const armyProgression = troopProgressionSettings();
  if (!village || !composition || !armyProgression) return;
  const request = new AbortController();
  troopPreviewRequest = request;
  try {
    const response = await api("/api/army", {
      method: "POST", headers: { "Content-Type": "application/json" }, signal: request.signal,
      body: JSON.stringify({ composition, th: village.th, armyProgression })
    });
    const preview = await response.json();
    if (!response.ok) throw new Error(preview.error);
    if (request.signal.aborted) return;
    troopPreview = preview;
    showComposition();
  } catch (error) {
    if (request.signal.aborted) return;
    troopProgressionError.textContent = error.message || t("army_progression_unavailable");
    troopProgressionError.hidden = false;
  }
  updateLaunch();
}

function changeTroopProgression() {
  const saved = troopProgressionSettings() ?? { method: "", percent: troopProgressionRange.valueAsNumber };
  try { localStorage.setItem(troopProgressionKey, JSON.stringify(saved)); } catch {}
  void previewTroopProgression();
  showComposition();
  resetReplay();
}

function visualizationSettings() {
  const enabled = layers.filter(layer => layer.checked && !layer.disabled).map(layer => layer.value);
  const settings = { layers: enabled, capture: instantField.checked ? "final" : "timeline" };
  if (replayEffects.checked && !replayEffects.disabled) settings.effects = true;
  if (!instantField.checked && (enabled.includes("actors") || enabled.includes("actor-health"))) {
    settings.synchronized = true;
  }
  return settings;
}

function attackInput() {
  const village = getReplayInput();
  const composition = compositions.get(selector.value);
  if (!village || !composition || !troopProgressionReady()) return null;
  return { ...village, composition, defense: getDefenseProfile(), battleModifier: modifier.value || undefined,
    armyProgression: troopProgressionSettings() };
}

function replayReserveTimeline(inventory) {
  if (!inventory?.roster.length) return () => {};
  const { roster, spends } = inventory;
  const remaining = roster.map(unit => unit.count);
  let total = remaining.reduce((sum, count) => sum + count, 0);
  let next = 0;
  const cards = roster.map(unit => {
    const card = document.createElement("li");
    const count = buildUnitCard(card, unit);
    count.textContent = `×${unit.count.toLocaleString(locale)}`;
    return { card, count };
  });
  reserveUnits.replaceChildren(...cards.map(({ card }) => card));
  reserveCount.value = total.toLocaleString(locale);
  replayReserve.hidden = false;
  return tick => {
    if (!(spends[next]?.[0] <= tick)) return;
    while (spends[next]?.[0] <= tick) {
      const [, index] = spends[next++];
      const { card, count } = cards[index];
      remaining[index] -= 1;
      total -= 1;
      count.textContent = `${remaining[index]}/${roster[index].count}`;
      card.toggleAttribute("data-spent", remaining[index] === 0);
    }
    reserveCount.value = total.toLocaleString(locale);
  };
}

async function playReplay(replay, responseMs, file, controller, controlled = false) {
  const { result: score, orderCount } = replay;
  const updateReserve = replayReserveTimeline(replay.inventory);
  const settings = controlled ? {instant:false, speed:1, fps:60} : displaySettings();
  const markerPortraits = new Map();
  setBuildingVisibility(true,true);
  const positions = replay.visualization.layers.includes("actors");
  const actorStyle = { positions, health: replay.visualization.layers.includes("actor-health"), portraits: new Map(), bearings,
    recallPossible: positions && recallGuard(replay.deployments, replay.tickMs,
      Boolean(replay.inventory?.roster?.some(entry => entry.source_id === 26000053))) };
  const portraits = new Set();
  const events = presentation(replay, portraits);
  if (positions && replay.actorFrames) {
    replay.actorFrames.forEach(([, rows], index) =>
      collectPortraits(actorStyle, rows, replay.actorVisualFrames?.[index]?.[1], portraits));
  }
  if (!settings.instant && replay.deployments.length) {
    for (const order of replay.deployments) {
      if (!Number.isFinite(order.x) || markerPortraits.has(order.sourceId)) continue;
      markerPortraits.set(order.sourceId, portraitFor({ source_id: order.sourceId, level: order.level })?.url);
    }
    for (const url of markerPortraits.values()) if (url) portraits.add(url);
  }
  const ready = preloadReplayPortraits([...portraits]);
  if (file) {
    if (!await showRecordingVillage(replay.scene, replay.townHall, controller.signal)) {
      if (activeReplay === controller) resetReplay();
      return;
    }
    importedReplay = file;
  }
  await ready;
  if (activeReplay !== controller) return;
  const canAnimate = hasBattleClips && !settings.instant && replay.visualization.capture !== "final" &&
    replay.visualization.layers.some(layer => ["actors", "defenses", "destruction", "health"].includes(layer));
  setBattleAnimations(canAnimate, replay.tickMs, false, replay.visualization.layers.includes("destruction"));
  setMotionEvents(events);
  if (replay.projectileFrames) trackProjectileArcs(replay.projectileFrames, replay.tickMs);
  time.max = score.finalTick * replay.tickMs;
  stripProgress.max = time.max;
  stripProgress.value = 0;
  stripProgress.hidden = false;
  stripClock.textContent = t("replay_running");
  stripAction.textContent = t("skip_replay");
  stripAction.hidden = replay.visualization.capture === "final";
  replayStrip.hidden = false;
  progress.hidden = false;
  finalResult.hidden = replay.visualization.capture === "final";
  deployment.textContent = t(orderCount === 1 ? "one_order" : "replay_orders_count", { count: orderCount });
  showStatus("");

  function finish() {
    const wasPlaying = [finalResult,stripAction,launch,...pauseButtons].includes(document.activeElement);
    updateReserve(score.finalTick);
    showBattleScore(t(score.scoreFinalized || replay.matchesRecording ? "live_finished" : "replay_horizon"),
      score.destruction, score.stars, t("timer_left", {time:formatLiveClock(Math.max(0,180-Math.floor(score.finalTick*replay.tickMs/1000)))}));
    finishBattleAnimations(score.scoreFinalized && score.stars > 0 && !settings.instant);
    showOutcome(score,score.finalTick * replay.tickMs,true);
    stripAction.textContent = t(replay.studioKey ? "studio_name" : "result");
    stripClock.textContent = t("duration_short")+" "+formatLiveClock(Math.round(score.finalTick*replay.tickMs/1000));
    stripProgress.hidden = true;
    stripAction.hidden = false;
    document.getElementById("replay-compute").textContent =
      `${(score.simulationMicroseconds / 1000).toLocaleString(locale, { maximumFractionDigits: 2 })} ms`;
    document.getElementById("replay-workshop-time").textContent =
      `${responseMs.toLocaleString(locale, { maximumFractionDigits: 1 })} ms`;
    const defense = document.getElementById("replay-defense");
    const notes = Object.entries(replay.defense ?? {}).filter(([, roles]) => roles.length)
      .map(([status, roles]) => t(`defense_result_${status}`, { roles: roles.map(role => t(`defense_role_${role}`)).join(", ") }));
    defense.hidden = !notes.length;
    defense.textContent = notes.join("\n");
    const mismatch = replay.matchesRecording === false;
    showStatus(mismatch ? t("live_replay_mismatch") : "", mismatch);
    replayDrawn = replay.frames.length > 0 || Boolean(replay.actorFrames?.at(-1)?.[1].length || replay.defenseFrames?.at(-1)?.[1].length);
    restore.hidden = !replayDrawn;
    progress.hidden = true;
    finalResult.hidden = true;
    finalResult.onclick = null;
    activeReplay = null;
    activePlayback = null;
    updateLaunch();
    if (wasPlaying && !controlled) {
      const next = toggle.getAttribute("aria-expanded") === "true" ?
        result.querySelector("#open-studio") ?? launch : stripAction;
      next.focus({preventScroll:true});
    }
  }

  let sample = 0;
  const timeline = replay.scoreFrames ?? [];
  let jumping = false;
  const callbacks = {
    clock: (tick, done) => setBattleClock(tick, !done && !jumping && (controlled || replayEffects.checked && !replayEffects.disabled)),
    animating: animatingBattle,
    defenses(rows) {
      setReplayDefenses(rows);
      replayDrawn ||= rows.length > 0;
    },
    spells(rows) {
      setReplaySpells(rows);
      replayDrawn ||= rows.length > 0;
    },
    beams(rows) {
      setReplayBeams(rows);
      replayDrawn ||= rows.length > 0;
    },
    projectiles(rows) {
      setReplayProjectiles(rows);
      replayDrawn ||= rows.length > 0;
    },
    actors(rows) {
      setReplayActors(rows, actorStyle);
      replayDrawn = true;
    },
    draw(frames, markers) {
      setReplayFrame(frames, markers);
      replayDrawn = true;
    },
    portrait(order) {
      return markerPortraits.get(order.sourceId);
    },
    order(order) {
      const troop = troopName(order.sourceId);
      const name = order.kind === "hero_ability" ? t("hero_ability_event", { troop }) :
        order.kind === "siege_release" ? t("siege_release_event", { troop }) :
        order.kind === "recall" ? t("recall_redeploy_event") : troop;
      deployment.textContent = `${order.ordinal}/${orderCount} · ${name}`;
    },
    progress(elapsed, duration) {
      updateReserve(elapsed / replay.tickMs);
      while (timeline[sample+1]?.[0] <= elapsed / replay.tickMs) sample++;
      const [,percent,stars] = timeline[sample] ?? [];
      showBattleScore(t("replay_running"), percent, stars, formatLiveClock(Math.max(0, Math.ceil((duration-elapsed)/1000))));
      time.value = elapsed;
      stripProgress.value = elapsed;
      const displayedTime = `${Math.floor(elapsed / 1000)} / ${Math.floor(duration / 1000)} s`;
      if (clock.textContent !== displayedTime) clock.textContent = displayedTime;
      if (stripClock.textContent !== displayedTime) stripClock.textContent = displayedTime;
    },
    finish,
  };
  activePlayback = replayPlayback(replay, settings, callbacks);
  if (controlled) {
    let previous = -1;
    return tick => {
      tick = Math.min(tick, score.finalTick);
      if (tick === previous) return;
      jumping = tick < previous || tick - previous > 45;
      if (tick < previous) {
        setReplayFrame(null);
        setBattleAnimations(canAnimate, replay.tickMs, false, true);
        setMotionEvents(events);
        if (replay.projectileFrames) trackProjectileArcs(replay.projectileFrames, replay.tickMs);
        activePlayback = replayPlayback(replay, settings, callbacks);
      }
      activePlayback.drawAt(tick);
      previous = tick;
    };
  }
  finalResult.onclick = activePlayback.finish;
  updateLaunch();
  activePlayback.start();
}

async function requestReplay(path, payload, file) {
  if (!fpsField.reportValidity()) return;
  const started = performance.now();
  clearLiveFrame();
  resetReplay();
  const controller = new AbortController();
  activeReplay = controller;
  updateLaunch();
  showStatus(t("computing_replay"));
  try {
    // Keep score samples available when both building overlays are off.
    // Strip the extra layer before handing the replay to the renderer.
    const visualization = visualizationSettings();
    const scoreOnly = visualization.capture === "timeline" &&
      !visualization.layers.some(layer => layer === "health" || layer === "destruction");
    if (scoreOnly) visualization.layers.push("destruction");
    const response = await api(path, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...payload, visualization, studio: true }), signal: controller.signal,
    });
    const replay = await response.json();
    if (activeReplay !== controller) return;
    if (!response.ok) throw new Error(replay.error);
    if (scoreOnly) {
      replay.frames = [];
      replay.visualization.layers = replay.visualization.layers.filter(layer => layer !== "destruction");
    }
    if (file) resetLive();
    studio?.remember(replay, file?.name ?? replayTitle());
    await playReplay(replay, performance.now() - started, file, controller);
  } catch (error) {
    if (activeReplay !== controller) return;
    activeReplay = null;
    if (liveState) drawLiveState(liveState);
    updateLaunch();
    showStatus(error.message || t("engine_no_reply"), true);
  }
}

function playReplayFile(file) {
  return requestReplay("/api/replay", { recording: file.document }, file);
}

async function startLiveAttack(attack) {
  if (!liveReady || liveStarting) return;
  resetLive();
  resetReplay();
  liveStarting = true;
  updateLaunch();
  showIdleStatus();
  await battle.start({ ...attack, siege: Number(live.siege.value) || undefined,
    actorVisuals: actorVisualsReady,
    speed: nextLiveSpeed,
    projectiles: projectileReady && liveProjectileToggle.checked, spells: spellZonesReady && liveSpellToggle.checked,
    defenses: defenseStatesReady && liveDefenseToggle.checked });
}

async function controlLiveAttack(control) {
  if (!liveState || liveControlPending) return;
  const id = liveState.id;
  const focusRecording = control === "finish" && document.activeElement === live.finish;
  liveControlPending = true;
  live.pause.disabled = live.finish.disabled = true;
  updateLaunch();
  try {
    await battle.send({ control });
  } finally {
    if (liveState?.id === id) {
      liveControlPending = false;
      live.pause.disabled = live.finish.disabled = false;
      updateLaunch();
      if (focusRecording && liveState.recordingAvailable) live.replay.focus({ preventScroll: true });
    }
  }
}

launch.addEventListener("click", () => {
  if (activeReplay) {
    resetReplay();
    if (liveState) drawLiveState(liveState);
    updateLaunch();
    return;
  }
  if (importedReplay) {
    void playReplayFile(importedReplay);
    return;
  }
  const attack = attackInput();
  if (!engineReady || !attack) return;
  if (mode.value === "live") void startLiveAttack(attack);
  else if (orders.length) void requestReplay("/api/inference", { ...attack, orders });
});
mode.addEventListener("change", () => {
  syncArmyFilter();
  resetLive();
  selectedSource = null;
  renderOrders();
  resetReplay();
  setup.scrollTop = 0;
});
for (const button of modeButtons) {
  button.addEventListener("click", () => {
    if (mode.disabled || mode.value === button.dataset.mode) return;
    mode.value = button.dataset.mode;
    mode.dispatchEvent(new Event("change"));
  });
}
for (const button of rateButtons) {
  button.addEventListener("click", () => {
    if (button === customSpeed) showCustomSpeed(true);
    else {
      showCustomSpeed(false);
      void setLiveSpeed(Number(button.dataset.speed));
    }
  });
}
rateInput.addEventListener("input", () => showLiveSpeedError());
rateInput.addEventListener("keydown", event => {
  if (event.key === "Enter") {
    event.preventDefault();
    void commitCustomSpeed(true);
  } else if (event.key === "Escape") {
    event.preventDefault();
    showCustomSpeed(false);
    customSpeed.focus();
  }
});
rateInput.addEventListener("blur", event => {
  if (customEntry.hidden) return;
  if (rateButtons.includes(event.relatedTarget) || liveStarting || liveControlPending) showCustomSpeed(false);
  else void commitCustomSpeed();
});
live.pause.addEventListener("click", () => {
  if (liveState) void controlLiveAttack(liveState.status === "paused" ? "resume" : "pause");
});
liveEffects.addEventListener("change", () => {
  if (liveState) setBattleClock(liveState.tick, liveEffects.checked && liveState.status !== "finished");
});
liveProjectileToggle.addEventListener("change", () => {
  if (!liveProjectileToggle.checked) {
    trackProjectileArcs([]);
    liveProjectiles.reset();
    liveBeams.reset();
  }
  if (liveState && liveState.status !== "finished") void battle.send({ projectiles: liveProjectileToggle.checked });
});
liveSpellToggle.addEventListener("change", () => {
  if (!liveSpellToggle.checked) setReplaySpells([]);
  if (liveState && liveState.status !== "finished") void battle.send({ spells: liveSpellToggle.checked });
});
liveDefenseToggle.addEventListener("change", () => {
  if (!liveDefenseToggle.checked) setReplayDefenses([], false);
  if (liveState && liveState.status !== "finished") void battle.send({ defenses: liveDefenseToggle.checked });
});
live.finish.addEventListener("click", async () => {
  if (liveState?.status !== "preparing") {
    await controlLiveAttack("finish");
    return;
  }
  const id = liveState.id;
  live.finish.disabled = true;
  await battle.close();
  if (liveState?.id === id) {
    resetLive();
    showIdleStatus();
    launch.focus({ preventScroll: true });
  }
});
live.special.addEventListener("click", () => {
  const kind = live.special.dataset.kind;
  if (selectedSource && kind && liveState?.status === "running") {
    void battle.send({ action: { kind, source_id: selectedSource } });
  }
});
live.replay.addEventListener("click", () => {
  if (liveState?.recordingAvailable && !activeReplay) {
    void requestReplay(`/api/live/${encodeURIComponent(liveState.id)}/replay`, {});
  }
});
window.addEventListener("pagehide", battle.close);
window.addEventListener("blur", battle.stopHold);
window.addEventListener("pageshow", event => {
  if (event.persisted) {
    resetLive();
    resetReplay();
  }
});

openReplayFile.addEventListener("click", () => replayFile.click());
replayFile.addEventListener("change", async () => {
  const file = replayFile.files[0];
  replayFile.value = "";
  if (!file || openReplayFile.disabled) return;
  try {
    if (file.size > 16 * 1024 * 1024) throw new Error(t("file_too_large"));
    const document = JSON.parse((await file.text()).replace(/^\uFEFF/, ""));
    if (openReplayFile.disabled) return;
    updateDisplaySettings();
    void playReplayFile({ document, name: file.name });
  } catch (error) {
    showStatus(error instanceof SyntaxError ? t("invalid_recorded_replay") : error.message, true);
  }
});
closeReplayFile.addEventListener("click", () => {
  importedReplay = undefined;
  resetReplay();
  closeRecordingVillage();
  updateLaunch();
  showIdleStatus();
  document.getElementById("open-studio").focus({ preventScroll: true });
});
document.addEventListener("village-replay-input", () => {
  importedReplay = undefined;
  syncArmyFilter();
  resetPlan();
});
document.addEventListener("village-defense-changed", () => {
  resetLive();
  resetReplay();
});
for (const button of pauseButtons) button.onclick = () => {
  if (!activePlayback) return;
  activePlayback.setPaused(!activePlayback.paused);
  if (activePlayback) {
    setBattleClock(activePlayback.tick, !activePlayback.paused && replayEffects.checked && !replayEffects.disabled);
    document.getElementById("trial-stage").textContent = t(activePlayback.paused ? "playback_paused" : "replay_running");
  }
  updateLaunch();
};
stripAction.addEventListener("click", () => {
  const shortcut = result.querySelector("#open-studio");
  if (shortcut) return shortcut.click();
  if (toggle.getAttribute("aria-expanded") !== "true") toggle.click();
  if (!finalResult.hidden) finalResult.click();
  if (!result.hidden) (result.querySelector("#open-studio") ?? launch).focus({preventScroll:true});
});
restore.addEventListener("click", () => {
  resetReplay();
  launch.focus({ preventScroll: true });
});
// The map can become interactive before this module finishes loading.
retryEngine?.addEventListener("click", loadExamples);
if (embeddedStage) {
  window.replayStage = {
    ready: loadExamples(),
    tile: studioTile,
    anchor: studioAnchor,
    async prepare(replay) {
      await this.ready;
      document.getElementById("view-plan").click();
      activeReplay?.abort();
      activePlayback?.stop();
      setReplayFrame(null);
      activeReplay = new AbortController();
      const render = await playReplay(replay, 0, {name:"Replay"}, activeReplay, true);
      document.getElementById("fit").click();
      return render;
    },
  };
} else if (toggle.getAttribute("aria-expanded") === "true" || bottomTroops()) void loadExamples();
else toggle.addEventListener("click", loadExamples, { once: true });
modifier.addEventListener("change", () => {
  try { localStorage.setItem(modifierKey, modifier.value); } catch {}
  showModifierEffects();
  resetReplay();
});
troopProgressionRange.addEventListener("input", () => {
  clearTimeout(troopPreviewTimer);
  troopPreviewRequest?.abort();
  troopPreview = undefined;
  showTroopProgressionValue();
  updateLaunch();
  troopPreviewTimer = setTimeout(changeTroopProgression, 150);
});
for (const control of [troopProgressionMethod, troopProgressionHall, troopProgressionRange]) {
  control.addEventListener("change", changeTroopProgression);
}
document.addEventListener("village-panels-changed", updateLaunch);
compactPanels.addEventListener("change", () => {
  if (mode.value === "live") updateLiveSelection();
  else renderOrders();
});
selector.addEventListener("change", () => {
  manualArmy = true;
  showSavedArmy();
  resetPlan();
});
units.addEventListener("click", event => {
  const card = event.target.closest("button[data-source]");
  if (!card || card.disabled || activeReplay) return;
  const unit = deploymentUnits().find(troop => String(troop.source_id) === card.dataset.source);
  if (!unit) return;
  if (compactPanels.matches && toggle.getAttribute("aria-expanded") === "true") toggle.click();
  if (mode.value === "live") {
    selectedSource = selectedSource === unit.source_id ? null : unit.source_id;
    updateLiveSelection(true);
    return;
  }
  if (planner.hidden) return;
  if (!remainingTroops(unit) && !orders.some(order => specialOrders[unit.kind] && order.kind === unit.kind && order.source_id === unit.source_id)) {
    showOrderError(t("not_enough_troops", { troop: troopName(unit.source_id) }));
    return;
  }
  if (!result.hidden) resetReplay();
  selectedSource = selectedSource === unit.source_id ? null : unit.source_id;
  renderOrders();
});
document.addEventListener("cancel-deployment", () => {
  selectedSource = null;
  if (mode.value === "live") updateLiveSelection(true);
  else renderOrders();
});
jumpOrders.onclick = () => {
  if (toggle.getAttribute("aria-expanded") !== "true") toggle.click();
  orderQueue.open = true;
  orderQueue.querySelector("summary").focus();
  orderQueue.scrollIntoView({block:"nearest"});
};
undoOrder.onclick = () => {
  orderList.lastElementChild?.querySelector("button")?.click();
  if (undoOrder.hidden) document.getElementById("board").focus({preventScroll:true});
};
document.addEventListener("village-deployment-hold", event => {
  const { phase, tile } = event.detail;
  if (phase === "stop") {
    void battle.stopHold();
    return;
  }
  if (phase === "move") {
    battle.aimHold(tile);
    return;
  }
  const unit = deploymentUnits().find(troop => troop.source_id === selectedSource);
  if (mode.value !== "live" || unit?.kind !== "troop" || !liveCount(unit) ||
      !liveCanDeploy() || liveControlPending || !mapPlanningAvailable()) return;
  event.preventDefault();
  void battle.startHold(unit.source_id, tile);
});
document.addEventListener("village-deployment-tile", event => {
  const unit = deploymentUnits().find(troop => troop.source_id === selectedSource);
  const { x, y, deployable } = event.detail;
  if (mode.value === "live") {
    if (!unit || !liveCount(unit) || !liveCanDeploy() || !mapPlanningAvailable()) return;
    event.preventDefault();
    void battle.send({ action: { kind: unit.kind, source_id: unit.source_id, x, y } });
    return;
  }
  if (!unit || !remainingTroops(unit) || planner.hidden || activeReplay || !mapPlanningAvailable()) return;
  event.preventDefault();
  const count = orderCount.valueAsNumber;
  const second = orderSecond.valueAsNumber;
  if (!deployable && unit.kind !== "spell") {
    flagBlocked(x,y);
    showOrderError(t("blocked_hint"));
  } else if (!Number.isInteger(count) || count < 1 || !Number.isInteger(second) || !orderSecond.checkValidity()) {
    showOrderError(t("order_values"));
  } else if (count > remainingTroops(unit)) {
    showOrderError(t("not_enough_troops", { troop: troopName(unit.source_id) }));
  } else {
    orders.push({ kind: unit.kind, source_id: unit.source_id, count, x, y, second });
    if (!remainingTroops(unit) && !specialOrders[unit.kind]) selectedSource = null;
    showComposition();
    renderOrders();
    resetReplay();
  }
});
action.addEventListener("click", () => {
  const kind = action.dataset.kind;
  const order = orders.find(item => specialOrders[item.kind] === kind && item.source_id === selectedSource);
  const second = orderSecond.valueAsNumber;
  if (!order || action.hidden || activeReplay) return;
  if (!Number.isInteger(second) || !orderSecond.checkValidity() || second < order.second) {
    showOrderError(t(kind === "hero_ability" ? "invalid_hero_activation" : "invalid_siege_release"));
    return;
  }
  orders.push({ kind, source_id: selectedSource, second });
  renderOrders();
  resetReplay();
});
orderList.addEventListener("click", event => {
  const button = event.target.closest("button[data-index]");
  if (!button || activeReplay) return;
  const [removed] = orders.splice(Number(button.dataset.index), 1);
  if (specialOrders[removed.kind]) {
    orders = orders.filter(order => order.kind !== specialOrders[removed.kind] || order.source_id !== removed.source_id);
  }
  showComposition();
  renderOrders();
  resetReplay();
});
fileImport.addEventListener("click", () => input.click());
document.getElementById("army-link-form").addEventListener("submit", async event => {
  event.preventDefault();
  const request = ++importRequest;
  armyImporting = true;
  updateLaunch();
  try {
    const response = await api("/api/army", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: armyLink.value }),
    });
    const army = await response.json();
    if (request !== importRequest) return;
    if (!response.ok) throw new Error(army.error);
    manualArmy = true;
    selector.value = addComposition(t("army_from_link", { troop: army.lead }), army.composition);
    syncArmyFilter();
    armyLink.value = "";
    showMessage(t(army.hasExtras ? "army_link_imported_extras" : "army_link_imported"));
    resetPlan();
  } catch (error) {
    if (request === importRequest) showMessage(error.message || t("army_link_invalid"), true);
  } finally {
    armyImporting = false;
    updateLaunch();
  }
});
input.addEventListener("change", async () => {
  const file = input.files[0];
  if (!file) return;
  input.value = "";
  const request = ++importRequest;
  try {
    if (file.size > 16 * 1024 * 1024) throw new Error(t("file_too_large"));
    const composition = JSON.parse((await file.text()).replace(/^\uFEFF/, ""));
    const response = await api("/api/army", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ composition }),
    });
    const army = await response.json();
    if (request !== importRequest) return;
    if (!response.ok) throw new Error(army.error);
    manualArmy = true;
    selector.value = addComposition(file.name, army.composition);
    syncArmyFilter();
    showMessage("");
    resetPlan();
  } catch (error) {
    if (request !== importRequest) return;
    showMessage(error instanceof SyntaxError ? t("invalid_json") : error.message, true);
  }
});

if (requestedArmy && toggle.getAttribute("aria-expanded") !== "true") toggle.click();
if (!embeddedStage) {
  const { installStudio } = await import("./studio.js");
  studio = installStudio({troopName, portraitFor, ensureCatalogue: () => !catalogueRequested && loadExamples(),
    play: () => { if (toggle.getAttribute("aria-expanded") !== "true") toggle.click(); },
    finish: () => activePlayback?.finish()});
  // The initial village issues a plan reset when it arrives, cancelling any pending import.
  initialVillage.then(() => {
    villageReady = true;
    updateLaunch();
  });
}
