import {api, language, t} from "./i18n.js";
import {Trial, replayTrial, localItems, exampleArmy, trialArmy} from "./village-trial.js";
import {itemAt} from "./village-model.js";
import {preview} from "./village-art.js";
import {label} from "./village-labels.js";
import {markerLabel} from "./village-depth.js";

const $=id=>document.getElementById(id);
const compact=matchMedia("(max-width: 1040px)");
const panels=[["village-panel","toggle-village"],["trial","toggle-inference"]];
const show=(id,value)=>$(id).hidden=!value;
const pressed=(button,value)=>button.setAttribute("aria-pressed",String(value));
const time=ticks=>Math.ceil(ticks/20);
const formatTime=seconds=>Math.floor(seconds/60)+":"+String(seconds%60).padStart(2,"0");

async function get(path) {
  const response=await api(path);
  if(!response.ok) throw Error(t("editor_load_failed"));
  return response.json();
}

export async function loadTrialData(kind) {
  const [data,library,clips]=await Promise.all([get("/api/army-catalogue"),get("/api/army-library/"+kind),
    get("/api/trial-clips").catch(()=>({}))]);
  const items=localItems(data,kind,language);
  const armies=new Map([["",exampleArmy(items,kind)]]);
  for(const entry of library) armies.set(entry.id,trialArmy(items,entry.document));
  return {armies,library,items,clips};
}

// The editable village is never used as the health or progression store.
export function openTrial({source,palette,initial,names,terrainFor,data,requested,install,draw,exit,notify}) {
  const project=structuredClone(source);
  const builder=project.kind==="builder";
  const {armies,library,items}=data;
  const selectedArmy=$("trial-army");
  const boardSelect=$("trial-board");
  let index=initial, base=null, battle, armyId=armies.has(requested)?requested:"";
  let mode="live", phase="prepare", speed=1, selected=-1, troop, orders=[], cursor=0;
  let previousState="", fraction=0;
  let recorded=[], review=null, reviewFrame=null, watching=false;
  const army=()=>armies.get(armyId);
  const current=()=>project.boards[index];
  const inactive=()=>phase==="prepare";
  const playing=()=>phase==="running" || phase==="paused";
  const editable=()=>inactive() && !orders.length && !base;
  const resetAllowed=()=>phase==="finished" || (!playing() && !orders.length) || confirm(t("local_reset_confirm"));

  function panel(side,open) {
    for(const [id,toggle] of panels) {
      if(id===side || compact.matches && open) {
        const expanded=id===side && open;
        show(id,expanded);
        $(toggle).setAttribute("aria-expanded",String(expanded));
        if(id==="village-panel") {
          $(toggle).title=t(expanded?"collapse_village":"expand_village");
          $(toggle).setAttribute("aria-label",$(toggle).title);
        }
      }
    }
    show("trial-backdrop",compact.matches && panels.some(([id])=>!$(id).hidden));
  }
  function closeDrawer() {
    if(!compact.matches) return;
    panel("village-panel",false);
    panel("trial",false);
  }
  function arrange() {
    panel("village-panel",!compact.matches);
    panel("trial",!compact.matches);
  }
  for(const [id,toggle] of panels) {
    show(toggle,true);
    $(toggle).onclick=()=>panel(id,$(id).hidden);
  }
  function escape(event) {
    if(event.defaultPrevented) return;
    if(event.key==="Escape" && !$("trial-backdrop").hidden && !document.querySelector("dialog[open]")) closeDrawer();
  }

  $("close-attack").onclick=()=>panel("trial",false);
  $("trial-backdrop").onclick=closeDrawer;
  compact.addEventListener("change",arrange);
  document.addEventListener("keydown",escape);
  $("workspace").classList.add("testing");
  arrange();
  show("trial-hud",true);
  show("trial-toolbar",true);
  show("trial-quick",true);
  const legend=document.createElement("div");
  legend.id="deployment-legend";
  legend.className="deployment-legend";
  const available=document.createElement("span"),blocked=document.createElement("span");
  available.className="deployable"; blocked.className="blocked";
  blocked.textContent=t("blocked");
  legend.append(available,blocked);
  $("trial-hud").append(legend);
  $("local-name").textContent=project.name;
  $("local-name").toggleAttribute("data-default",project.name===t("ve_"+project.kind));
  boardSelect.replaceChildren(...names.map((name,i)=>new Option(name,String(i))));
  selectedArmy.replaceChildren(new Option(t("local_default"),""),...library.map(row=>new Option(row.name,row.id)));
  selectedArmy.value=armyId;
  if(requested && !armyId) notify(t("editor_unknown_army"),true);

  function populateLevels(select,p) {
    const d=palette[p.key];
    select.replaceChildren(...d.hp.map((_,i)=>new Option(t("short_level",{level:i+1}),i+1)));
    select.value=String(p.level);
    select.disabled=!editable() || d.hp.length<=1;
  }
  function inspector() {
    const p=current().items[selected];
    const config=$("local-config");
    const choices=current().items.flatMap((item,i)=>{
      if(!palette[item.key].modes || (palette[item.key].group==="trap" && !battle.showTraps)) return [];
      return [new Option(label(item.key,language)+" · "+item.x+", "+item.y,i)];
    });
    const counts={estimated:0,layout:0,manual:0};
    for(const choice of choices) counts[battle.origins[choice.value]]++;
    config.replaceChildren(new Option(t(choices.length?"select_building":"local_none"),-1),...choices);
    config.disabled=!choices.length;
    config.value=choices.some(o=>Number(o.value)===selected)?selected:-1;
    show("local-config-label",battle.debug);
    show("defense-debug-count",battle.debug && choices.length);
    $("defense-debug-count").replaceChildren(...Object.entries(counts).filter(([,n])=>n).map(([origin,count])=>{
      const badge=document.createElement("span");
      badge.dataset.origin=origin;
      badge.textContent=t("defense_debug_"+origin,{count});
      return badge;
    }));
    const modes=p && palette[p.key].modes;
    show("local-mode-label",!!modes);
    if(modes) {
      $("local-mode").replaceChildren(...modes.map(m=>new Option(t("local_"+m),m)));
      $("local-mode").value=p.mode??modes[0];
      $("local-mode").disabled=!editable();
    }
    show("trial-item-label",!!p);
    if(!p) { $("trial-inspect").textContent=t("select_building"); return; }
    const hp=palette[p.key].hp[p.level-1];
    $("trial-inspect").textContent=[label(p.key,language),hp?hp+" "+t("ve_hp"):"","("+p.x+", "+p.y+")"].filter(Boolean).join(" · ");
    populateLevels($("trial-item-level"),p);
  }
  function progress(group) {
    const list=current().items.filter(p=>{
      const category=palette[p.key].group;
      return category!=="hall" && (category==="wall")===(group==="walls");
    });
    let total=0,used=0;
    for(const p of list) {
      total+=palette[p.key].hp.length-1;
      used+=p.level-1;
    }
    const value=total?Math.round(100*used/total):0;
    $("trial-"+group).value=value;
    $("trial-"+group).disabled=!editable() || !total;
    $(group==="walls"?"trial-wall-value":"trial-building-value").textContent=t("percent",{value});
  }
  function plan() {
    const hall=current().items.find(item=>palette[item.key].group==="hall");
    $("trial-hall-label").textContent=label(hall.key,language);
    populateLevels($("trial-level"),hall);
    preview($("trial-art"),palette[hall.key],hall.level);
    progress("buildings"); progress("walls");
    $("trial-restore").disabled=!editable();
    inspector();
  }
  function createBattle() {
    return new Trial(project,palette,index,base,terrainFor(current()),army());
  }
  function linkArmy() {
    const url=new URL("/army-editor",location.origin);
    url.searchParams.set("lang",language);
    url.searchParams.set("village",project.kind);
    url.searchParams.set("board",String(index));
    if(armyId) url.searchParams.set("id",armyId);
    $("local-edit-army").href=$("mode-army").href=url.href;
    const here=new URL(location.href);
    if(armyId) here.searchParams.set("army",armyId);
    else here.searchParams.delete("army");
    here.searchParams.set("board",String(index));
    history.replaceState(null,"",here);
  }
  function installBattle() {
    selected=-1;
    previousState="";
    battle.clips=data.clips;
    battle.origins=current().items.map((p,i)=>p.mode!==source.boards[index].items[i].mode?"manual":p.mode?"layout":"estimated");
    applyDisplay();
    install(battle,index);
    boardSelect.value=String(index);
    $("trial-prev").disabled=index===0;
    $("trial-next").disabled=index===names.length-1;
    $("trial-stage").textContent=builder?t("ve_stage",{n:index+1}):t("ve_wave_no",{n:battle.wave});
    linkArmy();
    plan();
  }
  function cards() {
    const rows=Object.values(army());
    const summary=[];
    for (const [group, entries] of Object.entries(items)) {
      const count=entries.reduce((sum,item)=>sum+(battle.reserve[item.id]??0),0);
      if(count) summary.push(t("editor_group_"+group)+" ×"+count);
    }
    $("trial-army-info").title=rows.some(item=>item.hero)?t("local_hero"):"";
    $("trial-army-info").textContent=summary.join(" · ");
    $("troops").replaceChildren(...rows.map(entry=>{
      const button=document.createElement("button");
      button.dataset.unit=entry.type;
      if(entry.hero) button.dataset.hero="";
      const image=document.createElement(entry.portrait?"img":"span");
      if(entry.portrait) {
        image.alt="";
        image.src=entry.portrait;
      } else {
        image.className="unit-initials";
        image.setAttribute("aria-hidden","true");
        image.textContent=markerLabel(entry.name);
      }
      const title=document.createElement("span"),level=document.createElement("small");
      title.textContent=entry.name;
      level.textContent=t("short_level",{level:entry.level});
      button.append(image,title,level,document.createElement("b"));
      for(const power of entry.members?.[0]?.powers??[]) {
        const info=document.createElement("small");
        info.textContent=t("local_power_"+power.id);
        info.title=t(power.active?"local_powers":"local_passive");
        button.append(info);
      }
      button.onclick=()=>{ troop=entry.type; closeDrawer(); render(); };
      return button;
    }));
  }
  function reset(keepOrders=false) {
    recorded=[]; review=null; reviewFrame=null; watching=false;fraction=0;
    show("local-replay",false);
    phase="prepare";cursor=0;
    if(!keepOrders) orders=[];
    battle=createBattle();
    if(orders.length) battle.previewOrders(orders,orders.at(-1).at);
    troop=Object.keys(battle.reserve).find(id=>battle.reserve[id]>0);
    $("local-delay").value=(orders.at(-1)?.at??0)/20;
    installBattle(); cards(); renderOrders(); render();
  }
  function move(next) {
    if(next<0 || next>=names.length || !resetAllowed()) { boardSelect.value=String(index); return; }
    base=null; index=next; reset();
  }
  $("trial-prev").onclick=()=>move(index-1);
  $("trial-next").onclick=()=>move(index+1);
  boardSelect.onchange=()=>move(Number(boardSelect.value));
  selectedArmy.onchange=()=>{
    if(!resetAllowed()) { selectedArmy.value=armyId; return; }
    armyId=selectedArmy.value;reset();
  };
  const layers={"show-deployment":"showDeployment","show-traps":"showTraps","show-animations":"animated","show-defense-debug":"debug"};
  const checks=Array.from($("replay-layers").querySelectorAll("input"));
  function applyDisplay() {
    const flags=Object.fromEntries(checks.map(input=>[input.id==="replay-effects"?"effects":input.value,input.checked]));
    $("replay-layer-count").textContent=checks.filter(i=>i.checked).length+" / "+checks.length;
    pressed($("local-health"),flags.health && flags["actor-health"]);
    for(const frame of [battle,reviewFrame]) if(frame) {
      frame.layers=flags;
      frame.showHealth=flags.health;
      for(const [id,key] of Object.entries(layers)) frame[key]=$(id).checked;
    }
  }
  for(const input of checks) input.onchange=()=>{ applyDisplay(); draw(); };
  for(const [id,key] of Object.entries(layers)) {
    $(id).onchange=()=>{
      applyDisplay();
      if(key==="showDeployment") { legend.hidden=!battle.showDeployment; score(reviewFrame??battle); }
      if(key==="showTraps" && !battle.showTraps && battle.targets[selected]?.group==="trap") selected=-1;
      if(key==="debug" && battle.debug && compact.matches) panel("village-panel",true);
      inspector();draw();
    };
  }
  $("local-health").onclick=()=>{
    const next=$("local-health").getAttribute("aria-pressed")!=="true";
    $("replay-layer-health").checked=$("replay-layer-actor-health").checked=next;
    applyDisplay();draw();
  };
  $("local-config").onchange=()=>{ selected=Number($("local-config").value); inspector(); draw(); };
  $("local-mode").onchange=()=>{
    if(!editable() || selected<0) return;
    const pick=selected;
    current().items[pick].mode=$("local-mode").value;
    reset(); selected=pick; inspector(); draw();
  };
  $("local-card").onclick=()=>panel("trial",true);
  $("local-import").onclick=()=>$("file").click();
  $("trial-level").onchange=()=>{
    current().items.find(item=>palette[item.key].group==="hall").level=Number($("trial-level").value);
    reset();
  };
  $("trial-item-level").onchange=()=>{
    const pick=selected;
    current().items[pick].level=Number($("trial-item-level").value);
    reset(); selected=pick; inspector();
  };
  for(const group of ["buildings","walls"]) {
    const slider=$("trial-"+group);
    slider.oninput=()=>{
      const ratio=Number(slider.value)/100;
      const value=group==="walls"?"trial-wall-value":"trial-building-value";
      $(value).textContent=t("percent",{value:slider.value});
      for(const p of current().items) {
        const d=palette[p.key];
        if(d.group!=="hall" && (d.group==="wall")===(group==="walls")) p.level=1+Math.round(ratio*(d.hp.length-1));
      }
      draw();
    };
    slider.onchange=()=>reset();
  }
  $("trial-restore").onclick=()=>{ project.boards[index]=structuredClone(source.boards[index]); reset(); };
  $("local-edit").onclick=()=>{ if(resetAllowed()) exit(); };
  function setMode(next) {
    if(mode===next || !resetAllowed()) return;
    mode=next;
    reset();
  }
  $("local-planned").onclick=()=>setMode("planned");
  $("local-live").onclick=()=>setMode("live");
  $("local-undo").onclick=()=>{ orders.pop(); reset(true); };
  $("local-clear").onclick=()=>reset();
  function previewTime() {
    const field=$("local-delay"), at=field.valueAsNumber*20;
    if(!inactive() || mode!=="planned" || !field.validity.valid || !Number.isInteger(at) ||
       at<(orders.at(-1)?.at??0) || at===battle.tick) return;
    battle=createBattle();
    battle.previewOrders(orders,at);
    installBattle();render();draw();
  }
  $("local-delay").onchange=previewTime;
  function renderOrders() {
    $("local-orders").replaceChildren(...orders.map(order=>{
      const li=document.createElement("li");
      li.textContent=(order.at/20)+" s"+" · "+army()[order.type].name+" ("+order.x+", "+order.y+")";
      return li;
    }));
    $("local-undo").disabled=$("local-clear").disabled=!orders.length;
  }
  function chooseNext() {
    if(!battle.reserve[troop]) troop=Object.keys(battle.reserve).find(key=>battle.reserve[key]);
  }
  function tap({x,y}) {
    if(mode==="planned" && inactive()) previewTime();
    const i=itemAt(current().items,palette,x,y);
    const inspectTrap=battle.showTraps && (battle.debug || !troop) && inactive();
    const inspect=i>=0 && (battle.targets[i].group==="trap" ? inspectTrap : !battle.canDeploy(x,y));
    if(inspect && battle.hp[i] && !army()[troop]?.spell) {
      selected=i;
      inspector();draw();
      if(compact.matches && inactive()) panel("village-panel",true);
      return;
    }
    if(!troop || phase==="finished" || phase==="paused" || mode==="planned" && !inactive()) return;
    let at=0;
    if(mode==="planned") {
      const field=$("local-delay");
      at=field.valueAsNumber*20;
      const min=orders.at(-1)?.at??0;
      if(!field.validity.valid || !Number.isInteger(at) || at<min) {
        notify(t("local_invalid_delay",{min:min/20}),true); return;
      }
    }
    if(!battle.deploy(troop,x,y)) { notify(t(builder?"ve_edge":"ve_deploy_district"),true); return; }
    if(mode==="planned") {
      orders.push({type:troop,x,y,at});
      renderOrders();
    } else {
      recorded.push({type:troop,x,y,at:battle.tick});
      phase="running";
    }
    selected=-1;
    chooseNext();plan();render();draw();
  }
  function finish() {
    const log=mode==="planned"?orders:recorded;
    if(log.length && battle.tick>0) {
      review=replayTrial(createBattle,log,mode==="planned",battle.tick);
      $("local-seek").max=battle.tick;
      $("local-seek").value=battle.tick;
      $("local-elapsed").textContent=formatTime(time(battle.tick));
      $("local-watch").textContent=t("ve_recording");
      show("local-replay",true);
    }
    phase="finished";battle.finished=true;battle.shots=[];render();draw();
  }
  function score(frame) {
    $("trial-clock").textContent=formatTime(time(3600-frame.tick));
    $("trial-percent").textContent=t("percent",{value:frame.percent});
    $("trial-stars").style.setProperty("--rating-fill",100*frame.stars/3+"%");
    $("trial-star-count").textContent=t("stars")+" "+frame.stars+"/3";
    $("damage").value=frame.percent;
    if(frame.showDeployment) available.textContent=t("deployable")+" · "+frame.zone.count;
    for(const button of $("troops").children)
      button.querySelector("b").textContent="×"+frame.reserve[button.dataset.unit];
  }
  function seek(tick) {
    if(!review) return;
    const end=tick>=battle.tick;
    if(end) watching=false;
    reviewFrame=end?null:review(tick);
    const frame=reviewFrame??battle;
    if(reviewFrame) {
      frame.clips=data.clips;
      frame.origins=battle.origins;
      frame.ambient=battle.ambient;
    }
    applyDisplay();
    install(frame,index);
    score(frame);
    $("local-seek").value=frame.tick;
    $("local-elapsed").textContent=formatTime(time(frame.tick));
    $("local-watch").textContent=t(watching?"live_pause":end?"ve_recording":"live_resume");
    $("trial-status").textContent=t(end?(battle.won?(builder?"ve_victory":"ve_district_done"):"ve_end"):"ve_recording");
    draw();
  }
  $("local-seek").oninput=()=>{ watching=false; seek($("local-seek").valueAsNumber); };
  $("local-watch").onclick=()=>{
    watching=!watching;fraction=0;
    seek(reviewFrame?.tick??0);
    if(watching) closeDrawer();
  };
  function advance() {
    if(phase!=="finished") { finish();return; }
    if(builder && battle.won && !index) { base=battle;index=1;reset(); }
    else if(!builder && !battle.won) { base=battle;reset(); }
    else if(!builder && index+1<names.length) move(index+1);
    else { base=null;index=initial;reset(); }
    closeDrawer();
  }
  function launch() {
    if(phase==="finished") { advance();return; }
    if(inactive() && mode==="planned") {
      if(!orders.some(o=>!army()[o.type].spell)) { notify(t("local_start_order"),true);return; }
      battle=createBattle();cursor=0;
      installBattle();
    }
    phase=phase==="running"?"paused":"running";
    if(phase==="running") closeDrawer();
    plan(); render();
  }
  $("local-start").onclick=launch;
  $("local-fast").onclick=()=>{
    if(inactive() && !orders.length) panel("trial",true);
    else launch();
  };
  $("advance").onclick=$("local-end").onclick=advance;
  $("local-review").onclick=()=>reset(true);
  $("restart").onclick=()=>{
    if(!resetAllowed()) return;
    if(phase==="finished") { base=null;index=initial; }
    reset();
  };
  $("local-ability").onclick=()=>{
    if(mode==="live" && phase==="running" && battle.activateHero()) {
      recorded.push({power:"hero",at:battle.tick});
      if(battle.finished) finish();
      render();draw();
    }
  };
  const custom=$("local-custom"),multiplier=$("local-multiplier");
  function setSpeed(n,customMode=false) {
    const valid=Number.isFinite(n) && n>=.1 && n<=100;
    show("local-rate",customMode);
    show("local-rate-error",!valid);
    custom.setAttribute("aria-expanded",String(customMode));
    multiplier.setAttribute("aria-invalid",String(!valid));
    if(!valid) return;
    speed=n;
    for(const b of $("local-speed").children) pressed(b,customMode?b===custom:Number(b.dataset.speed)===speed);
  }
  for(const b of $("local-speed").querySelectorAll("[data-speed]")) b.onclick=()=>setSpeed(Number(b.dataset.speed));
  multiplier.oninput=()=>setSpeed(Number(multiplier.value.trim().replace(",",".")),true);
  custom.onclick=()=>{ multiplier.oninput(); multiplier.focus(); multiplier.select(); };
  setSpeed(1);
  function renderPowers(units) {
    const list=$("local-powers");
    const live=phase==="running" && mode==="live";
    show("local-powers",units.length && phase!=="finished");
    for(const node of [...list.children]) {
      if(!units.some(u=>u.id===Number(node.dataset.id))) node.remove();
    }
    for(const u of units) {
      let button=list.querySelector('[data-id="'+u.id+'"]');
      if(!button) {
        button=document.createElement("button");
        button.dataset.id=u.id;
        const img=document.createElement("img");
        img.alt="";
        if(u.portrait) img.src=u.portrait;
        button.append(img,document.createElement("span"));
        button.onclick=()=>{
          if(phase==="running" && mode==="live" && battle.activateUnit(u.id)) {
            recorded.push({power:"unit",id:u.id,at:battle.tick});
            if(battle.finished) finish();
            render();draw();
          }
        };
        list.append(button);
      }
      const id=u.alt?(u.active.id==="mortar"?"cart":"fire"):u.active.id;
      const seconds=time(Math.max(0,u.readyAt-battle.tick));
      const status=!Number.isFinite(seconds)?t("local_used"):seconds?seconds+" s":mode==="planned"?t("local_auto"):"";
      button.disabled=!live || seconds>0;
      button.lastElementChild.textContent=t("local_power_"+id)+" · #"+u.id+(status?" · "+status:"");
      button.title=army()[u.type].name+" · #"+u.id;
    }
  }
  function render() {
    const remaining=time(3600-battle.tick), power=time(Math.max(0,battle.readyAt-battle.tick));
    const powers=battle.units.filter(u=>u.active);
    const count=battle.showDeployment?battle.zone.count:null;
    const key=[phase,mode,remaining,cursor,power,battle.heroCharge,battle.percent,battle.stars,troop,battle.hero?.hp>0,count,
      ...powers.map(u=>u.id+"-"+time(Math.max(0,u.readyAt-battle.tick))+"-"+u.alt),...Object.values(battle.reserve)].join(",");
    if(key===previousState) return;
    previousState=key;
    legend.hidden=!battle.showDeployment;
    if(!legend.hidden) available.textContent=t("deployable")+" · "+count;
    renderPowers(powers);
    const done=phase==="finished", planned=mode==="planned";
    pressed($("local-planned"),planned); pressed($("local-live"),!planned);
    selectedArmy.disabled=!inactive() || !!(builder && base);
    $("local-live").disabled=$("local-planned").disabled=done;
    score(reviewFrame??battle);
    const status=done?t(battle.won?(builder?"ve_victory":"ve_district_done"):"ve_end"):
      phase==="paused"?t("live_paused"):planned&&!inactive()?t("local_queued",{count:orders.length-cursor}):
      !troop?t("local_spent"):"";
    $("trial-status").textContent=status;
    show("trial-status",!!status);
    $("orders").textContent=army()[troop]?.spell?t("local_spell"):planned?t("local_wait"):
      inactive()?t("local_ready"):t(builder?"ve_deploy":"ve_deploy_district");
    for(const button of $("troops").children) {
      const id=button.dataset.unit;
      pressed(button,id===troop && !done);
      button.disabled=done || !battle.reserve[id] || planned&&!inactive();
    }
    show("local-schedule",planned && inactive());
    show("local-instant-field",planned && inactive());
    const hero=battle.hero;
    show("local-ability",!!hero && hero.hp>0 && Number.isFinite(battle.readyAt) && !done);
    if(hero) {
      $("local-ability").disabled=planned || phase!=="running" || power>0;
      $("local-ability").textContent=t(planned?"local_auto":hero.flying?"local_power_air":"local_power_ground")+" · "+
        (power?power+" s":t("local_charge",{n:battle.heroCharge}));
    }
    const next=builder&&battle.won&&!index?"ve_next_stage":!builder&&!battle.won?"ve_wave":
      !builder&&index+1<names.length?"local_next_district":"ve_restart";
    const startText=done?t(next):playing()?t(phase==="running"?"live_pause":"live_resume"):
      t(planned?"run_inference":"local_launch");
    $("local-start").disabled=planned && inactive() && !orders.some(o=>!army()[o.type].spell);
    $("local-start").textContent=$("local-start").disabled ? t("local_start_order") : startText;
    $("local-fast").textContent=inactive() && !orders.length?t("attack_panel"):startText;
    $("local-fast").toggleAttribute("data-ready",inactive() && !orders.length);
    show("local-card",!done && (!planned || inactive()) && !!troop);
    if(troop) {
      const card=$("local-card");
      card.setAttribute("aria-label",t("attack_panel")+" · "+army()[troop].name);
      if(card.dataset.portrait!==troop) {
        card.dataset.portrait=troop;
        if(army()[troop].portrait) card.firstElementChild.src=army()[troop].portrait;
        else card.firstElementChild.removeAttribute("src");
        card.dataset.initials=army()[troop].portrait?"":markerLabel(army()[troop].name);
      }
      card.lastElementChild.textContent="×"+battle.reserve[troop];
    }
    show("local-end",playing());
    show("advance",playing());
    show("local-review",done && planned && orders.length>0);
    $("local-edit").hidden=playing() || done;
    $("restart").hidden=done && next==="ve_restart";
  }
  function step() {
    if(phase!=="running") return;
    if(mode==="planned") {
      while(cursor<orders.length && orders[cursor].at<=battle.tick) {
        const order=orders[cursor++];
        battle.deploy(order.type,order.x,order.y);
      }
      battle.stepPlanned();
    } else battle.step();
    if(battle.finished || mode==="planned" && cursor===orders.length && !battle.units.length && !battle.pending.length) finish();
  }
  reset();
  const timer=setInterval(()=>{
    if(watching && reviewFrame) {
      fraction+=speed;
      if(fraction>=1) { seek(reviewFrame.tick+Math.floor(fraction));fraction%=1; }
      return;
    }
    if(phase!=="running") {
      if(!battle.animated || document.hidden) return;
      if(phase==="prepare") {
        battle.ambient=(battle.ambient??0)+1;
        draw();
      } else if(phase==="finished" && (battle.outro??0)<40) {
        battle.outro=(battle.outro??0)+1;
        draw();
      }
      return;
    }
    if(mode==="planned" && $("local-instant").checked) {
      const until=performance.now()+12;
      do { step(); } while(phase==="running" && performance.now()<until);
    } else {
      fraction+=speed;
      while(fraction>=1 && phase==="running") { step(); fraction--; }
    }
    render();draw();
  },50);
  return {
    tap,
    get selected(){return selected;},
    close(){
      clearInterval(timer);
      legend.remove();
      $("orders").hidden=true;
      $("deployment-info").setAttribute("aria-expanded","false");
      compact.removeEventListener("change",arrange);
      document.removeEventListener("keydown",escape);
      $("workspace").classList.remove("testing");
      for(const id of ["trial-hud","trial-toolbar","trial-quick","village-panel","trial","toggle-village","toggle-inference","trial-backdrop"]) show(id,false);
    }
  };
}
