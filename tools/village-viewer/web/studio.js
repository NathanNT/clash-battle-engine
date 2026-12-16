import {api, language, t} from "./i18n.js";
import {firstOrderChange} from "./replay-playback.js";

const tr = (en, fr) => language === "fr" ? fr : en;
const clock = tick => {
  const centiseconds = Math.round(tick * 1.6);
  return `${Math.floor(centiseconds / 6000)}:${((centiseconds % 6000) / 100).toFixed(2).padStart(5,"0")}`;
};
const delta = n => (n > 0 ? "+" : "") + n;
const letter = index => index ? "B" : "A";
const slotName = i => tr("Attack", "Attaque") + " " + (i + 1);
const variant = tr("Variation", "Variante");
const el = (tag, text, cls) => {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (cls) node.className = cls;
  return node;
};
function starRating(count) {
  const stars = el("span", undefined, "rating-stars");
  stars.style.setProperty("--rating-fill", count * 100 / 3 + "%");
  stars.setAttribute("role", "img");
  stars.setAttribute("aria-label", t("stars") + " " + count + "/3");
  return stars;
}
function button(label, fn, cls) {
  const b = el("button", label, cls);
  b.type = "button";
  b.onclick = fn;
  return b;
}
async function request(op, body = {}) {
  const response = await api("/api/studio", {method:"POST", headers:{"Content-Type":"application/json"},
    body:JSON.stringify({op, ...body})});
  const data = await response.json();
  if (!response.ok) throw Error(data.error || t("studio_expired"));
  return data;
}

function statusAt(replay, tick) {
  const end = tick >= replay.result.finalTick;
  const [, pct = 0, stars = 0] = replay.scoreFrames.findLast(r => r[0] <= tick) || [];
  const [, alive = 0, matched = 0] = replay.analysis.counts.findLast(r => r[0] <= tick) || [];
  const {roster, spends} = replay.inventory;
  let spells = 0, reserve = 0;
  for (const card of roster) {
    if (card.kind === "spell") spells += card.count;
    if (card.kind === "troop") reserve += card.count;
  }
  for (const [at, i] of spends) {
    if (at > tick) break;
    if (roster[i].kind === "spell") spells--;
    if (roster[i].kind === "troop") reserve--;
  }
  return {pct:end ? replay.result.destruction : pct, stars:end ? replay.result.stars : stars,
    alive, matched, reserve, spells, end};
}

// Keep events tied to the sampled frames of this revision, including imported attacks.
function battleMoments({scene,frames,scoreFrames,result}) {
  const moments = new Map();
  function add(tick, label) {
    if (!moments.has(tick)) moments.set(tick, []);
    moments.get(tick).push(label);
  }
  const hall = scene.objects.find(o=>o.buildingClass === "Town Hall" || o.name === "Town Hall");
  const fallen = hall && frames.find(f=>f.destroyed?.some(([id,down])=>id===hall.id && down));
  if (fallen) add(fallen.tick, t("live_event_town_hall_destroyed"));
  let threshold=25, stars=0;
  for (const [tick,pct,earned] of [...scoreFrames,[result.finalTick,result.destruction,result.stars]]) {
    if (tick > result.finalTick) break;
    while (threshold<=pct && threshold<=result.destruction) {
      add(tick,t("live_event_damage_milestone",{value:threshold}));
      threshold+=25;
    }
    if (earned > stars && earned <= result.stars) {
      add(tick,t("live_event_star",{value:earned}));
      stars=earned;
    }
  }
  return [...moments].sort(([a],[b])=>a-b);
}

function shell() {
  const dlg = el("dialog");
  dlg.id = "studio";
  dlg.setAttribute("aria-label", t("studio_name"));
  // Only application-owned strings in this template. Labels and file data use textContent.
  dlg.innerHTML = `
    <header>
      <button id="rs-back" aria-label="${tr("Back to Play","Retour au jeu")}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14 6-6 6 6 6"/></svg><span>${tr("Play","Jouer")}</span></button>
      <img src="/playground-logo.svg" alt="" width="34"><strong>${t("studio_name")}</strong>
      <div class="rs-space"></div>
      <button id="rs-open"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 19V5h7l2 3h8v3M3 19l3-8h16l-3 8z"/></svg>${tr("Open","Ouvrir")}</button>
      <button id="rs-share">${tr("Share","Partager")}</button>
      <button id="rs-export">${tr("Export","Exporter")} ▾</button>
    </header>
    <div class="rs-main">
      <nav id="rs-rail" aria-label="${tr("Attacks","Attaques")}">
        <div id="rs-target"></div>
        <button id="rs-compare" aria-haspopup="dialog" aria-label="${tr("Add a second attack to compare","Ajouter une deuxième attaque à comparer")}">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>
          <span>${tr("Compare","Comparer")}</span>
        </button>
      </nav>
      <section id="rs-boards"></section>
      <aside id="rs-inspector">
        <nav id="rs-tabs">
          <button data-tab="review">${tr("Analysis","Analyse")}</button>
          <button data-tab="orders">${tr("Orders","Ordres")}</button>
          <button data-tab="branch">${tr("Take over","Reprendre")}</button>
        </nav>
        <div id="rs-details"></div>
        <div id="rs-history">
          <button id="rs-undo">↶ ${tr("Undo","Annuler")}</button>
          <button id="rs-redo">↷ ${tr("Redo","Rétablir")}</button>
          <button id="rs-original">${tr("Original","Original")}</button>
        </div>
      </aside>
    </div>
    <footer>
      <nav>
        <button id="rs-play" class="rs-cta">▶</button>
        <button id="rs-prev">−5 s</button><button id="rs-next">+5 s</button>
        <output id="rs-clock"></output>
        <select id="rs-speed" aria-label="${tr("Speed","Vitesse")}">
          ${[.25,.5,1,2,4,8].map(n => `<option ${n===1?"selected":""} value="${n}">${n}×</option>`).join("")}
        </select>
        <div class="rs-space" id="rs-diff"></div>
        <button id="rs-zoom"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6M7 10h6M10 7v6"/></svg><span>1×</span></button>
        <button id="rs-view">3D</button>
        <button id="rs-toggle" aria-controls="rs-inspector" aria-expanded="true">${tr("Panel","Panneau")}</button>
      </nav>
      <div id="rs-scroll"><div id="rs-time">
        <input id="rs-seek" aria-label="${tr("Time","Temps")}" type="range" min="0" step="1" value="0">
        <div id="rs-lanes"></div>
      </div></div>
    </footer>
    <div id="rs-busy" hidden><img src="/preparation.gif" width="57" alt=""><span role="status"></span>
      <button id="rs-cancel" hidden>${tr("Cancel","Annuler")}</button></div>
    <div id="rs-notice" hidden role="status"></div>
    <dialog id="rs-popup"></dialog>`;
  document.body.append(dlg);
  return dlg;
}

export function installStudio({troopName, portraitFor, ensureCatalogue, finish, play}) {
  const launch = document.getElementById("open-studio");
  const header = launch.parentElement;
  const importFile = document.getElementById("import-replay");
  const result = document.getElementById("replay-result");
  const recent = [];
  let root, popup, busy = false, running = false, last, raf, noteTimer, sharedLink;
  let slots = [], target = 0, time = 0, tab = "review", selected, aiming, iso = false;
  const $ = id => root.querySelector("#rs-" + id);
  const current = () => slots[target];
  const duration = () => Math.max(1, ...slots.map(s => s.data.result.finalTick));
  const orderName = o => {
    const name = troopName(o.sourceId ?? o.source_id);
    return o.kind === "hero_ability" ? t("hero_ability_event",{troop:name}) :
      o.kind === "siege_release" ? t("siege_release_event",{troop:name}) :
      o.kind === "recall" ? t("recall_redeploy_event") : name;
  };
  function notice(message) {
    clearTimeout(noteTimer);
    $("notice").textContent = message;
    $("notice").hidden = false;
    noteTimer = setTimeout(() => $("notice").hidden = true, 4800);
  }
  function pause() {
    cancelAnimationFrame(raf);
    running = false;
    $("play").textContent = "▶";
    $("play").setAttribute("aria-label",tr("Play","Lire"));
  }
  function toggle() {
    if (running) return pause();
    if (!slots.length || busy) return;
    if (time >= duration()) seek(0);
    running = true;
    $("play").textContent = "Ⅱ";
    $("play").setAttribute("aria-label",tr("Pause","Pause"));
    last = performance.now();
    function frame(now) {
      if (!running) return;
      seek(time + (now-last) * Number($("speed").value) / 16);
      last = now;
      if (time >= duration()) pause();
      else raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);
  }
  let zoom = 1;
  function setZoom(value) {
    zoom = value;
    $("time").style.setProperty("--zoom",zoom);
    $("zoom").querySelector("span").textContent = zoom+"×";
    $("zoom").title = tr("Timeline zoom","Zoom de la chronologie")+" · "+zoom+"×";
    $("zoom").setAttribute("aria-label",$("zoom").title);
    followTime(true);
  }
  function followTime(center=false) {
    const strip = $("scroll");
    if (zoom === 1) { strip.scrollLeft = 0; return; }
    const x = $("time").offsetLeft + time/duration()*$("time").clientWidth;
    if (center || x < strip.scrollLeft || x > strip.scrollLeft + strip.clientWidth) {
      strip.scrollLeft = x - strip.clientWidth/2;
    }
  }
  function seek(tick) {
    time = Math.max(0, Math.min(tick, duration()));
    $("clock").textContent = clock(time) + " / " + clock(duration());
    $("seek").value = time;
    $("time").style.setProperty("--at", time/duration()*100+"%");
    if (zoom > 1) followTime();
    for (const slot of slots) {
      slot.draw(time);
      const previous = slot.status;
      const {pct, stars, alive, matched, reserve, spells, end} = slot.status = statusAt(slot.data, time);
      if (previous?.pct !== pct || previous?.stars !== stars) {
        slot.score.replaceChildren(t("percent", {value:pct}), starRating(stars));
      }
      slot.stats.textContent = tr(`${alive}/${matched} alive · ${reserve} in reserve · ${spells} spells`,
        `${alive}/${matched} en vie · ${reserve} en réserve · ${spells} sorts`);
      slot.end.hidden = !end;
    }
    if (slots.length === 2) {
      const gain = slots[1].status.pct - slots[0].status.pct;
      $("diff").textContent = `B − A   ${delta(gain)} pts`;
    } else $("diff").textContent = "";
  }
  async function run(work, message = tr("Simulating in libg…","Simulation dans libg…")) {
    if (busy) return;
    popup.close();
    pause();
    busy = true;
    $("notice").hidden = true;
    $("busy").querySelector("span").textContent = message;
    $("busy").hidden = false;
    try {
      await work();
    } catch (e) {
      if (e.name !== "AbortError") notice(e.message || t("engine_no_reply"));
      if (!slots.length) empty();
    } finally {
      busy = false;
      $("busy").hidden = true;
    }
  }
  function pop(title) {
    pause();
    const head = el("div", undefined, "rs-line");
    const close = button("×",()=>popup.close());
    close.setAttribute("aria-label",tr("Close","Fermer"));
    head.append(el("strong",title),close);
    popup.setAttribute("aria-label",title);
    popup.replaceChildren(head);
    if (!popup.open) popup.showModal();
  }
  function empty() {
    root.classList.add("rs-empty");
    const box = el("div",undefined,"rs-welcome");
    const mark = launch.querySelector("svg").cloneNode(true);
    box.append(mark,el("strong",tr("Open a replay","Ouvrir un replay")),
      el("p",tr("Review a Home Village attack, step through orders and try changes.",
        "Revois une attaque du village principal, parcours les ordres et teste tes modifications.")));
    $("boards").replaceChildren(box);
    sources(box,0);
  }
  function choose(i) {
    const adding = i === 1 && !slots[1];
    pop(adding ? tr("Add a second attack","Ajouter une deuxième attaque") :
      slots.length===2 ? tr("Replace attack ","Remplacer l’attaque ")+letter(i) : tr("Open replay","Ouvrir un replay"));
    sources(popup,i);
  }
  function sources(box,i) {
    const adding = i === 1 && !slots[1];
    const open = (key, name) => run(async()=>{
      await ensureCatalogue();
      await load(i,await request("read",{key}),name);
    });
    const skip = new Set(slots.map(s=>s.data.studioKey));
    if (adding) {
      const first = slots[0];
      const original = first.history[0];
      if (first.cursor) {
        skip.add(original.key);
        box.append(button(tr("Compare with original","Comparer à l’original"),
          ()=>open(original.key,tr("Original","Original")),"rs-cta"));
      }
      box.append(button(tr("Create a variation","Créer une variante"),
        ()=>open(first.data.studioKey,variant),"rs-copy rs-cta"));
    }
    const input = el("input");
    input.type = "file";
    input.accept = ".json,application/json";
    input.hidden = true;
    input.onchange = () => {
      const f = input.files[0];
      input.value = "";
      if (!f) return;
      run(async () => {
        if (f.size > 2_000_000) throw Error(t("file_too_large"));
        let recording;
        try { recording = JSON.parse((await f.text()).replace(/^\uFEFF/,"")); }
        catch { throw Error(t("invalid_json")); }
        await ensureCatalogue();
        const data = await request("import", {recording});
        await load(i,data,slotName(i));
        saveRecent(data,f.name);
      });
    };
    box.append(input,button(tr("Import replay JSON","Importer un replay JSON"),()=>input.click(),adding ? "" : "rs-cta"));
    if (box !== popup) box.append(button(tr("Play an attack","Lancer une attaque"),()=>{
      root.close();
      play();
    }));
    const choices = recent.filter(r=>!skip.has(r.key));
    if (choices.length) box.append(el("small",tr("Recent attacks","Attaques récentes"),"rs-caption"));
    for (const r of choices) {
      const item = button("",()=>open(r.key,r.label || r.name?.slice(0,28) || slotName(i)),"rs-recent");
      item.append(el("span",r.name));
      if (r.summary) item.append(el("small",r.summary));
      box.append(item);
    }
  }
  async function board(i) {
    const box = el("article");
    const header = el("div",undefined,"rs-row");
    const iframe = el("iframe");
    const map = el("div",undefined,"rs-map");
    const tag = el("span",letter(i),"rs-tag");
    const title = el("input");
    title.maxLength = 28;
    title.setAttribute("aria-label",tr("Name ","Nom ") + letter(i));
    const score = el("strong"), stats = el("span"), end = el("span",undefined,"rs-end");
    header.append(tag, title, score);
    if (i) {
      const close = button("×",()=>{pause();removeComparison();refresh();$("compare").focus();},"rs-remove-b");
      close.title = tr("Remove comparison","Retirer la comparaison");
      close.setAttribute("aria-label",close.title);
      header.append(close);
    }
    iframe.title = slotName(i);
    iframe.tabIndex = -1;
    const ready = new Promise((resolve,reject) => {
      const timer = setTimeout(()=>reject(Error(t("engine_no_reply"))),30000);
      iframe.onload = () => {
        clearTimeout(timer);
        const api = iframe.contentWindow.replayStage;
        if (!api) reject(Error(t("engine_no_reply")));
        else resolve(api);
      };
    });
    iframe.src = "/replay-stage?lang="+language;
    map.append(iframe, end);
    box.append(header,map,stats);
    $("boards").append(box);
    map.onclick = e => {
      if (busy) return;
      if (target !== i) return switchTab(tab,i);
      if (!aiming) return;
      const pos = map.getBoundingClientRect();
      const tile = iframe.contentWindow.replayStage.tile(e.clientX-pos.left, e.clientY-pos.top);
      if (!tile) return notice(t("studio_blocked"));
      if (aiming.card != null) change("add",{card:aiming.card, tick:Math.round(time), x:tile.x,y:tile.y});
      else {
        $("x").value = tile.x;
        $("y").value = tile.y;
        highlight(tile.x, tile.y);
      }
    };
    try {
      return {box, iframe, map, title, score, stats, end, stage:await ready, history:[], cursor:0};
    } catch(e) { box.remove(); throw e; }
  }
  function removeComparison() {
    if (!slots[1]) return;
    slots.pop().box.remove();
    target = 0;
    selected = null;
    aiming = null;
    root.classList.remove("rs-dual","rs-single-view");
  }
  async function load(i, data, name, history, cursor=0) {
    root.classList.remove("rs-empty");
    $("boards").querySelector(".rs-welcome")?.remove();
    const slot = slots[i] || await board(i);
    let draw;
    try {
      draw = await slot.stage.prepare(data);
      if (!draw) throw Error(t("engine_no_reply"));
      slot.iframe.contentDocument.getElementById(iso ? "view-iso":"view-plan").click();
    } catch(e) {
      if (!slots[i]) slot.box.remove();
      throw e;
    }
    slot.end.textContent = "✓ " + clock(data.result.finalTick);
    slot.title.value = name;
    slots[i] = Object.assign(slot,{data, draw, history:history ?? [{key:data.studioKey,name}], cursor});
    target = i;
    selected = null;
    if (!history) {
      tab = "review";
      if (slots.length === 1) { time = 0; setZoom(1); }
      else if (portrait.matches && i === 1) setPanel(false);
    }
    refresh();
  }
  function refresh() {
    root.classList.toggle("rs-dual",slots.length===2);
    $("compare").hidden = slots.length === 2;
    $("compare").title = $("compare").getAttribute("aria-label");
    $("lanes").replaceChildren();
    $("seek").max = duration();
    slots.forEach(({data},i) => {
      const lane = el("div",undefined,"rs-lane");
      lane.dataset.label = slots.length===2 ? letter(i) : "";
      for (const [index,o] of data.deployments.entries()) {
        const mark = button("",()=>selectOrder(index,i));
        mark.className = o.kind;
        mark.style.left = o.tick/duration()*100+"%";
        mark.title = clock(o.tick) + " · " + orderName(o);
        mark.setAttribute("aria-label",mark.title);
        mark.tabIndex = -1;
        lane.append(mark);
      }
      lane.onclick = e => { if (e.target === lane) {pause();seek(e.offsetX/lane.clientWidth*duration());} };
      $("lanes").append(lane);
    });
    switchTab(tab,target);
    seek(time);
  }
  function switchTab(next, i = target) {
    if (!slots[i]) return;
    if (target !== i || next !== "orders") selected = null;
    target = i;
    tab = next;
    aiming = null;
    const slot = current();
    $("tabs").querySelector('[data-tab="review"]').textContent = tr("Analysis","Analyse") +
      (slots.length === 2 ? " · "+letter(target) : "");
    $("target").replaceChildren();
    slots.forEach((s,j) => {
      s.box.classList.toggle("rs-active",j === target);
      s.map.classList.remove("rs-aim");
      s.map.querySelector(".rs-cross")?.remove();
      const option = button("",()=>{
        if (portrait.matches && slots.length===2) {
          const focus = !root.classList.contains("rs-single-view") || target !== j;
          root.classList.toggle("rs-single-view",focus);
          if (focus) setPanel(false);
        } else setPanel(true);
        switchTab(tab,j);
        $("target").children[j]?.focus({preventScroll:true});
      });
      const icon = slots.length===2 ? el("b",letter(j)) : launch.querySelector("svg").cloneNode(true);
      option.append(icon,el("span",slots.length===2 ? s.title.value : tr("Attack","Attaque")));
      option.title = s.title.value || slotName(j);
      if (portrait.matches && slots.length === 2) option.title += " · " +
        (j === target && root.classList.contains("rs-single-view") ? tr("Show both","Afficher les deux") : tr("Enlarge","Agrandir"));
      option.setAttribute("aria-label", (slots.length===2 ? letter(j)+" · " : "") + option.title);
      option.setAttribute("aria-pressed",j===target);
      $("target").append(option);
      s.title.onchange = () => {
        const entry = s.history[s.cursor];
        entry.name = s.title.value.trim() || slotName(j);
        s.title.value = entry.name;
        entry.label = entry.name;
        const saved = recent.find(r=>r.key===entry.key);
        if (saved) saved.name = saved.label = entry.name;
        switchTab(tab,target);
      };
    });
    $("open").title = slots.length===2 ? tr("Replace attack ","Remplacer l’attaque ")+letter(target) :
      tr("Open replay","Ouvrir un replay");
    $("history").hidden = slot.history.length<2;
    for (const b of $("tabs").children) b.setAttribute("aria-pressed",b.dataset.tab===tab);
    $("undo").disabled = $("original").disabled = !slot.cursor;
    $("redo").disabled = slot.cursor >= slot.history.length - 1;
    $("details").replaceChildren();
    $("details").scrollTop = 0;
    ({review,orders,branch})[tab](slot.data,$("details"));
  }
  function selectOrder(index,i=target) {
    pause();
    setPanel(true);
    switchTab("orders",i);
    selected = index;
    seek(current().data.deployments[index].tick);
    switchTab("orders");
  }
  function change(op,args={}) {
    pause();
    const from = current();
    run(async()=>{
      const result = await request(op,{key:from.data.studioKey,...args});
      if (result.unchanged) return notice(tr("No higher score found. Original retained.","Aucun meilleur score trouvé. Original conservé."));
      const index = target;
      const name = op === "continue" ? tr("AI planner","IA locale") : op === "repair" ?
        tr("Revive timing","Résurrections") : from.title.value;
      const label = name === from.title.value ? from.history[from.cursor].label : name;
      const history = [...from.history.slice(0,from.cursor+1),{key:result.studioKey,name,label,measurement:result.measurement}];
      if (op === "cut" || op === "add") tab = "branch";
      else if (op === "move" || op === "delete") tab = "orders";
      else tab = "review";
      await load(index,result,name,history,history.length-1);
      saveRecent(result, name);
    });
  }
  function revisit(index) {
    const {history} = current();
    const entry = history[index];
    if (!entry) return;
    run(async()=>{
      const replay = await request("read",{key:entry.key});
      replay.measurement = entry.measurement;
      await load(target,replay,entry.name,history,index);
    });
  }

  function review(data, panel) {
    const {analysis:a, result:r, measurement:m} = data;
    const label = text => panel.append(el("h3",text));
    const jump = (tick, text, hint, fn) => {
      const row = button("",fn ?? (()=>{pause();seek(tick);}),"rs-signal");
      const desc = el("span",text);
      if (hint) desc.append(el("small",hint));
      row.append(el("time",clock(tick)),desc);
      panel.append(row);
    };
    label(tr("Final result","Résultat final"));
    const summary = el("div",undefined,"rs-summary");
    summary.append(el("strong",r.destruction+"%"), starRating(r.stars),el("time",clock(r.finalTick)));
    panel.append(summary);
    if (data.matchesRecording === false) panel.append(el("p",t("live_replay_mismatch"),"rs-warning"));
    if (m) {
      const change = r.destruction - m.before;
      panel.append(el("div",`${m.before}% → ${r.destruction}%   ·   ${delta(change)} pts   ·   ${delta(r.stars-m.stars)} ★`,"rs-gain"),
        el("small",tr(`Previous version vs edit · 180 s limit · ${m.trials} trials`,
          `Avant et après · Limite de 180 s · ${m.trials} essais`)));
    }
    if (slots.length === 2) {
      const [x,y] = slots.map(s=>s.data);
      const different = firstOrderChange(x.deployments,y.deployments);
      const points = y.result.destruction-x.result.destruction;
      const diff = (y.result.finalTick-x.result.finalTick)*.016;
      panel.append(el("p",`B − A    ${delta(points)} pts    ·    ${diff>0?"+":""}${diff.toFixed(2)} s`),
        el("small",x.context===y.context ? tr("Same village, army and rules","Même village, armée et règles") :
          tr("Different battle setups. Scores are descriptive.","Contextes différents. Comparaison indicative.")));
      if (different) {
        const {index,side,order} = different;
        jump(order.tick,tr("First different order","Premier ordre différent"),
          letter(side)+" · #"+(index+1)+" · "+orderName(order),()=>selectOrder(index,side));
      } else panel.append(el("small",tr("Identical orders","Ordres identiques")));
    }
    const lastCount = a.counts.at(-1);
    if (lastCount) panel.append(el("p",tr(`${lastCount[1]}/${lastCount[2]} tracked troops survived`,
      `${lastCount[1]}/${lastCount[2]} troupes suivies en vie à la fin`)));
    label(tr("Timing checks","Synchronisation") + " · " + a.signals.length);
    if (!a.coverage) panel.append(el("p",tr("Allied tracking unavailable.","Suivi des alliés indisponible.")));
    else if (!a.signals.length) panel.append(el("p",tr("No timing warning detected.","Aucune alerte de timing détectée.")));
    if (a.signals.some(s=>s.kind==="early" || s.revive)) {
      panel.append(button(tr("Test new Revive timings","Tester d’autres résurrections"),()=>change("repair"),"rs-cta"));
    }
    for (const s of a.signals) {
      const name = orderName(data.deployments[s.index]);
      const [text,hint] = s.kind==="early" ?
        [tr("Early Revive","Résurrection précoce"),tr("No fallen hero observed","Aucun héros à terre observé")] :
        s.kind==="overlap" ? [tr("Repeated cast","Lancers rapprochés"), name + " · " + s.gap*16 + " ms"] :
        [name,tr("No ability order before the fall","Aucun ordre de pouvoir avant la chute")];
      jump(s.tick,text,hint,s.kind === "ability" ? undefined : ()=>selectOrder(s.index));
    }
    if (a.peak) {
      const {tick,source,core,alive,total,span} = a.peak;
      label(tr("Funnel · ","Entrée au centre · ") + troopName(source));
      jump(tick,tr(`${core}/${total} in the core`,`${core}/${total} au centre`),
        tr(`${alive} alive`,`${alive} en vie`)+(span==null?"":tr(` · ${span} tiles apart`,` · ${span} cases d’écart`)));
      panel.append(el("small",tr("Best simultaneous count within 10 tiles of centre while half the group was alive.",
        "Pic dans un rayon de 10 cases autour du centre avec au moins la moitié du groupe en vie.")));
    }
    const moments = battleMoments(data);
    if (moments.length) label(t("live_events"));
    for (const [tick,[event,...details]] of moments) {
      jump(tick,event,details.join(" · "));
    }
    const seen = new Set();
    if (a.heroes.length) label(tr("Heroes","Héros"));
    for (const e of a.heroes) {
      if (seen.has(e.hero)) jump(e.tick,orderName(data.deployments[e.index]),
        e.alive ? tr("Back in play","De retour") : tr("Down","À terre"));
      seen.add(e.hero);
    }
  }

  function number(id,label,value,max,step=1) {
    const field = el("label",label);
    const input = el("input");
    Object.assign(input,{type:"number",id:"rs-"+id,value,min:0,max,step,required:true});
    field.append(input);
    return field;
  }
  function highlight(x,y) {
    const slot = current();
    slot.map.querySelector(".rs-cross")?.remove();
    const marker = el("div",undefined,"rs-cross");
    slot.map.append(marker);
    slot.stage.anchor(marker,+x,+y);
  }
  function orders(data,panel) {
    const order = data.deployments[selected];
    if (order) {
      const form = el("form",undefined,"rs-edit");
      const head = el("div",undefined,"rs-line");
      head.append(el("strong",orderName(order)),button("×",()=>{selected=null;switchTab("orders");}));
      const fields = el("div",undefined,"rs-fields");
      fields.append(number("seconds",tr("Time (s)","Temps (s)"),+(order.tick*.016).toFixed(3),179.984,.001));
      const movable = Number.isFinite(order.x);
      if (movable) {
        fields.append(number("x","X",Math.floor(order.x),49),number("y","Y",Math.floor(order.y),49));
        aiming = {index:selected};
        current().map.classList.add("rs-aim");
        for (const input of fields.querySelectorAll("input")) input.oninput = () => highlight($("x").value,$("y").value);
      }
      const actions = el("div",undefined,"rs-line");
      const apply = el("button",tr("Apply","Appliquer"),"rs-cta");
      apply.type="submit";
      actions.append(button(tr("Delete","Supprimer"),()=>change("delete",{index:selected}),"rs-remove"),apply);
      form.append(head,fields);
      if (movable) form.append(el("small",tr("Click the map to move this order.","Clique sur la carte pour déplacer cet ordre.")));
      form.append(actions);
      form.onsubmit = e => {
        e.preventDefault();
        const cmd = {index:selected, tick:Math.round(Number($("seconds").value)/.016)};
        if (movable && (+$("x").value!==Math.floor(order.x) || +$("y").value!==Math.floor(order.y))) {
          Object.assign(cmd,{x:+$("x").value,y:+$("y").value});
        }
        change("move",cmd);
      };
      panel.append(form);
      if (movable) highlight(Math.floor(order.x),Math.floor(order.y));
    } else panel.append(el("p",tr("Select an order to edit its time or position.","Choisis un ordre pour modifier son instant ou sa position.")));
    for (const [i,o] of data.deployments.entries()) {
      const row = button("",()=>selectOrder(i),"rs-signal");
      row.setAttribute("aria-pressed",i===selected);
      row.append(el("time",clock(o.tick)),el("span",orderName(o)));
      if (Number.isFinite(o.x)) row.append(el("small",`${Math.floor(o.x)}, ${Math.floor(o.y)}`));
      panel.append(row);
    }
    if (order) panel.querySelector('[aria-pressed=true]')?.scrollIntoView({block:"nearest"});
  }
  function branch(data,panel) {
    panel.append(el("p",tr("Keep orders through the playhead. Replace the rest in a new revision.",
      "Garde les ordres jusqu’au curseur et remplace la suite dans une nouvelle version.")),
      button(tr("Resume manually","Reprendre à la main"),()=>change("cut",{tick:Math.min(data.result.finalTick,Math.round(time))}),"rs-cta"),
      button(tr("Let local AI finish","Confier la suite à l’IA locale"),()=>change("continue",{tick:Math.min(data.result.finalTick,Math.round(time))})),
      el("small",tr("The planner tests several continuations in libg. No RL model or credits.",
        "Le planificateur teste des suites dans libg, sans modèle RL ni crédits.")));
    panel.append(el("h3",tr("Available orders","Ordres disponibles")));
    if (!data.cards.length) return panel.append(el("p",tr("Rewind, then resume to free up orders.",
      "Recule puis reprends la main pour récupérer les ordres.")));
    panel.append(el("p",tr("Pause at the desired time, select a unit and click on the map.",
      "Mets en pause, choisis une unité puis clique sur la carte.")));
    const grid = el("div",undefined,"rs-cards");
    for (const [i,card] of data.cards.entries()) {
      const b = button("",()=>{
        pause();
        if (card.since != null) {
          if (time <= card.since) return notice(t("studio_order"));
          return change("add",{card:i,tick:Math.round(time)});
        }
        aiming = {card:i};
        for (const entry of grid.children) entry.setAttribute("aria-pressed",entry===b);
        current().map.classList.add("rs-aim");
      });
      const portrait = portraitFor(card)?.url;
      if (portrait) {
        const image = el("img");
        image.src = portrait;
        image.alt = "";
        b.append(image);
      }
      b.append(el("span",orderName(card)),el("b","×"+card.count));
      grid.append(b);
    }
    panel.append(grid);
  }

  function share() {
    pop(tr("Share replay","Partager le replay"));
    popup.append(el("p",tr("Anyone with the link and access to this server can open a copy of the battles, including custom labels, armies and layouts.",
      "Toute personne ayant le lien et accès à ce serveur peut ouvrir une copie des combats avec leurs libellés, armées et plans.")),
      el("small",tr("Available up to 24 h, until restart or cache eviction.","Disponible jusqu’à 24 h, au redémarrage ou à l’éviction du cache.")));
    if (["localhost","127.0.0.1"].includes(location.hostname)) popup.append(el("p",tr(
      "This local link only works on this computer.","Ce lien local fonctionne uniquement sur cet ordinateur.")));
    const create = button(tr("Create link","Créer un lien"),()=>run(async()=>{
      const {link} = await request("share",{keys:slots.map(s=>s.data.studioKey)});
      sharedLink = link;
      pop(tr("Link ready","Lien prêt"));
      const input = el("input");
      input.readOnly = true;
      // Keep user-supplied labels in the fragment. Never include a source filename automatically.
      const fragment = new URLSearchParams({studio:link});
      slots.forEach((s,i) => {
        const label = s.history[s.cursor].label;
        if (label && label !== slotName(i)) fragment.set(i ? "b" : "a",label);
      });
      input.value = location.origin+"/#"+fragment;
      popup.append(input,button(tr("Copy link","Copier le lien"),async e=>{
        input.select();
        try { await navigator.clipboard.writeText(input.value); e.target.textContent = tr("Copied","Copié"); }
        catch { input.focus(); input.select(); }
      },"rs-cta"),revoke());
      input.select();
    }),"rs-cta");
    function revoke() {
      return button(tr("Revoke last link","Révoquer le dernier lien"),()=>run(async()=>{
        await request("revoke",{link:sharedLink});sharedLink=null;notice(tr("Link revoked","Lien révoqué"));
      }));
    }
    popup.append(create);
    if (sharedLink) popup.append(revoke());
  }
  function exportMenu() {
    pop(tr("Export","Exporter"));
    const end = +(duration()*.016).toFixed(3);
    const fields = el("div",undefined,"rs-fields");
    fields.append(number("from",tr("Start (s)","Début (s)"),0,end,.001),number("to",tr("End (s)","Fin (s)"),end,end,.001));
    popup.append(fields,el("p",tr("Playback speed","Vitesse de lecture")+" · "+$("speed").value+"×"));
    for (const format of ["GIF","WebM"]) {
      popup.append(button(format,()=>{
        const from = +$("from").value/.016, to = +$("to").value/.016;
        if (![...fields.querySelectorAll("input")].every(i=>i.reportValidity()) || to<=from) return $("to").focus();
        run(async()=>{
          const {exportClip} = await import("./studio-export.js");
          const before = time, cancel = new AbortController();
          $("cancel").hidden = false;
          $("cancel").onclick = () => cancel.abort();
          try {
            await exportClip({slots,seek,from,to,speed:+$("speed").value,format,clock,signal:cancel.signal,
              progress:p=>$("busy").querySelector("span").textContent=`${format} · ${p}%`});
          } finally { $("cancel").hidden = true; seek(before); }
        },format);
      }));
    }
    for (const [i,slot] of slots.entries()) popup.append(button(slots.length===2 ? letter(i)+" · JSON" : "JSON",()=>run(async()=>{
      const {download} = await import("./studio-export.js");
      const data = await request("download",{key:slot.data.studioKey});
      download(new Blob([JSON.stringify(data)],{type:"application/json"}),`attack-${letter(i)}.recording.json`);
    })));
  }

  function setPanel(open) {
    root.classList.toggle("rs-wide", !open);
    $("toggle").setAttribute("aria-expanded",open);
  }
  const portrait = matchMedia("(max-width:700px) and (orientation:portrait)");
  function arrangeRail() {
    if (portrait.matches) $("back").after($("rail"));
    else {
      $("boards").before($("rail"));
      root.classList.remove("rs-single-view");
    }
  }
  function setup() {
    root = shell();
    popup = $("popup");
    arrangeRail();
    portrait.addEventListener("change",arrangeRail);
    $("zoom").onclick = () => setZoom(zoom === 8 ? 1 : zoom*2);
    setZoom(1);
    $("back").onclick = () => root.close();
    root.oncancel = e=>{if (busy) e.preventDefault();};
    root.onclose = pause;
    $("play").onclick = toggle;
    $("seek").oninput = e => {pause();seek(+e.target.value);};
    $("prev").onclick = ()=>{pause();seek(time-312.5);};
    $("next").onclick = ()=>{pause();seek(time+312.5);};
    $("open").onclick = ()=>choose(target);
    $("compare").onclick = ()=>choose(1);
    $("share").onclick = share;
    $("export").onclick = exportMenu;
    $("toggle").onclick = ()=>setPanel(root.classList.contains("rs-wide"));
    $("view").onclick = () => {
      iso = !iso;
      $("view").textContent = iso ? "2D" : "3D";
      for (const s of slots) s.iframe.contentDocument.getElementById(iso ? "view-iso":"view-plan").click();
      switchTab(tab);
    };
    $("undo").onclick = ()=>revisit(current().cursor-1);
    $("redo").onclick = ()=>revisit(current().cursor+1);
    $("original").onclick = ()=>revisit(0);
    for (const b of $("tabs").children) b.onclick = ()=>switchTab(b.dataset.tab);
    root.addEventListener("keydown",e=>{
      if (popup.open || busy || !slots.length || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
      if (e.key===" " && e.target.tagName!=="BUTTON") {e.preventDefault();toggle();}
      if (e.key==="ArrowLeft" || e.key==="ArrowRight") {
        e.preventDefault();pause();seek(Math.round(time)+(e.key==="ArrowLeft"?-1:1)*(e.shiftKey?63:1));
      }
    });
    pause();
  }
  function saveRecent(data,name,label) {
    const key = data.studioKey;
    if (!key) return;
    const index = recent.findIndex(item=>item.key===key);
    if (index!==-1) recent.splice(index,1);
    const r = data.result;
    const summary = Number.isFinite(r?.finalTick) ? r.destruction+"% · "+clock(r.finalTick) : "";
    recent.unshift({key,name:name || slotName(recent.length),label,summary});
    if (recent.length>20) recent.pop();
  }
  let pending, recorded, locked = false;
  function show(link,labels=[],key=pending) {
    if (locked || busy) return;
    finish();
    if (!root) setup();
    if (!root.open) root.showModal();
    setPanel(true);
    pending = null;
    if (link || key) run(async()=>{
      await ensureCatalogue();
      const keys = link ? (await request("open",{link})).keys : [key];
      const results = [];
      for (const id of keys) results.push(await request("read",{key:id}));
      removeComparison();
      for (const [i,data] of results.entries()) {
        const name = labels[i] || (!link && recent.find(item=>item.key===keys[i])?.name?.slice(0,28)) || slotName(i);
        await load(i,data,name);
        if (link) {
          slots[i].history[0].label = labels[i];
          saveRecent(data,name,labels[i]);
        }
      }
      switchTab("review",0);
    },tr("Opening replay…","Ouverture du replay…"));
    else if (slots.length) {
      removeComparison();
      refresh();
    } else empty();
  }
  launch.onclick = ()=>{
    // Returning to the same recording keeps its edits and playhead.
    const same = slots[0]?.history[0]?.key === recorded;
    show(null,[],launch.parentElement === result && !same ? recorded : pending);
  };
  function followLink() {
    if (location.hash==="#studio") {
      history.replaceState(null,"",location.pathname+location.search);
      return show();
    }
    if (!location.hash.startsWith("#studio=")) return;
    const fragment = new URLSearchParams(location.hash.slice(1));
    const link = fragment.get("studio");
    if (!/^[a-zA-Z0-9_-]{32}$/.test(link)) return;
    history.replaceState(null,"",location.pathname+location.search);
    show(link,["a","b"].map(key=>fragment.get(key)?.trim().slice(0,28)));
  }
  window.addEventListener("hashchange",followLink);
  followLink();
  return {
    setContext(value, finished) {
      locked=value;
      launch.disabled=locked;
      const inResult = finished && recorded;
      if (inResult && launch.parentElement !== result) result.append(launch);
      if (!inResult && launch.parentElement !== header) header.insertBefore(launch,importFile);
      launch.title = t(inResult ? "studio_analyse_title" : "studio_name");
    },
    remember(data,name) {
      recorded=pending=data.studioKey;
      if (!recorded) return;
      saveRecent(data,name);
    }
  };
}
