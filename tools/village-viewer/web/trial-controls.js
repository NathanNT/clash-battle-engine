import {api, language, locale, t} from "./i18n.js";
import {handleDrawerKey} from "./mode-nav.js";
import {bottomTroops,installDisplayMenu,nearestTile,troopBar,showBattleScore} from "./battle-ui.js";
import {Trial, replayTrial, localItems, exampleArmy, featuredArmies, trialArmy, cardPower, plannedPower} from "./village-trial.js";
import {NativeTrial} from "./native-trial.js";
import {itemAt} from "./village-model.js";
import {preview} from "./village-art.js";
import {label} from "./village-labels.js";
import {markerLabel} from "./village-depth.js";
import {readDisplay,saveDisplay,toggleTroopBar} from "./settings.js";

const $=id=>document.getElementById(id);
const compact=matchMedia("(max-width: 1040px)");
installDisplayMenu();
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
  const [data,library,clips,{engine}]=await Promise.all([get("/api/army-catalogue"),get("/api/army-library/"+kind),
    get("/api/trial-clips").catch(()=>({})),get("/api/trial-engine")]);
  if(engine!=="libg" && engine!=="preview") throw Error(t("trial_upgrade"));
  const items=localItems(data,kind,language);
  const featured=featuredArmies(items,kind,language);
  const armies=new Map([["",exampleArmy(items,kind)]]);
  for(const entry of [...featured,...library]) armies.set(entry.id,trialArmy(items,entry.document));
  return {armies,library,featured,items,clips,engine};
}

async function requestNative(body,signal) {
  const response=await api("/api/trial",{method:"POST",headers:{"Content-Type":"application/json"},
    signal,body:JSON.stringify(body)});
  if(!response.ok) throw Error(t("native_failure"));
  return response.json();
}

// The editable village is never used as the health or progression store.
export function openTrial({source,palette,initial,names,districtDetail,terrainFor,data,requested,install,draw,exit,notify}) {
  const project=structuredClone(source);
  const builder=project.kind==="builder";
  const native=data.engine==="libg";
  const limit=native && builder?2400:3600;
  $("local-delay").max=String(limit/20-1);
  const {armies,library,items}=data;
  const selectedArmy=$("trial-army");
  const boardSelect=$("trial-board");
  let index=initial, base=null, battle, armyId=armies.has(requested)?requested:"";
  let mode="live", phase="prepare", speed=1, selected=-1, troop, orders=[], cursor=0;
  let previousState="", fraction=0, aiming=false, aim, refused, refusalTimer;
  const stageTabs=builder && names.length===2;
  const panelKey="playground.panels."+project.kind;
  let preferred=[true,true], inCombat=false;
  try {
    const prefs=JSON.parse(localStorage.getItem(panelKey));
    if(Array.isArray(prefs) && prefs.length===2 && prefs.every(item=>typeof item==="boolean")) preferred=prefs;
  } catch {}
  let recorded=[], review=null, reviewFrame=null, watching=false;
  let milestones=[],lastScore,historyKey;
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
        const returnFocus=!open && !$(id).hidden &&
          ($(id).contains(document.activeElement) || document.activeElement===$("trial-backdrop"));
        show(id,expanded);
        $(toggle).setAttribute("aria-expanded",String(expanded));
        $(toggle).title=id==="village-panel"
          ?t(expanded?"collapse_village":"expand_village")
          :t(expanded?"collapse_inference":"expand_inference");
        $(toggle).setAttribute("aria-label",$(toggle).title);
        if(returnFocus) $(toggle).focus({preventScroll:true});
      }
    }
    show("trial-backdrop",compact.matches && panels.some(([id])=>!$(id).hidden));
    if(battle) syncBar();
    if(open && compact.matches) $(side==="trial"?"close-attack":"toggle-village").focus({preventScroll:true});
  }
  function closeDrawer() {
    if(!compact.matches) return;
    panel("village-panel",false);
    panel("trial",false);
  }
  function arrange() {
    panel("village-panel",!compact.matches && preferred[0] && !inCombat);
    panel("trial",!compact.matches && preferred[1]);
  }
  for(const [id,toggle] of panels) {
    show(toggle,true);
    $(toggle).onclick=()=>{
      panel(id,$(id).hidden);
      if(!compact.matches && !inCombat) {
        preferred=panels.map(([name])=>!$(name).hidden);
        try { localStorage.setItem(panelKey,JSON.stringify(preferred)); } catch {}
      }
    };
  }
  function drawerKey(event) {
    if($("trial-backdrop").hidden) return;
    const open=panels.find(([id])=>!$(id).hidden);
    if(open) handleDrawerKey(event,$(open[0]),$(open[1]));
  }

  $("close-attack").onclick=()=>panel("trial",false);
  $("trial-backdrop").onclick=closeDrawer;
  compact.addEventListener("change",arrange);
  document.addEventListener("keydown",drawerKey);
  $("workspace").classList.add("testing");
  const bar=troopBar($("stage"),$("troops"),()=>{ previousState="";render(); });
  arrange();
  show("trial-hud",true);
  show("trial-toolbar",true);
  show("toggle-display",true);
  $("roster-toggle").onclick=toggleTroopBar;
  $("trial-undo").onclick=()=>$("local-undo").click();
  $("trial-orders").onclick=()=>{
    panel("trial",true);
    $("local-orders").scrollIntoView({block:"nearest"});
    $("local-undo").focus({preventScroll:true});
  };
  show("trial-quick",true);
  const legend=document.createElement("div");
  legend.id="deployment-legend";
  legend.className="deployment-legend";
  const available=document.createElement("span"),blocked=document.createElement("span");
  available.className="deployable"; blocked.className="blocked";
  blocked.textContent=t("blocked");
  legend.append(available,blocked);
  $("trial-hud").append(legend);
  $("local-name").textContent=project.name===t("ve_"+project.kind)?t("editor_catalogue"):project.name;
  if(districtDetail) {
    const detail=document.createElement("small");
    detail.textContent=districtDetail;
    $("local-name").replaceChildren(names[0],detail);
  }
  $("trial-catalogue").setAttribute("aria-label",t("ve_catalogue_plans")+" · "+project.name);
  $("trial-catalogue").title=project.name;
  $("trial-boards").hidden=names.length<2;
  $("trial-boards").classList.toggle("stages",stageTabs);
  boardSelect.hidden=stageTabs;
  for(const [i,id] of ["trial-prev","trial-next"].entries()) {
    const button=$(id);
    button.textContent=stageTabs ? (i+1)+" · "+t(i?"outpost_short":"village_short") : (i?"›":"‹");
    button.setAttribute("aria-label",stageTabs ? button.textContent : t(i?"ve_next":"ve_previous"));
    button.removeAttribute("aria-pressed");
  }
  boardSelect.setAttribute("aria-label",t(builder?"ve_stage_select":"ve_district"));
  boardSelect.replaceChildren(...names.map((name,i)=>new Option(name,String(i))));
  selectedArmy.replaceChildren(new Option(t("local_default"),""));
  for(const [label,rows] of [["local_presets",data.featured],["editor_saved",library]]) {
    if(!rows.length) continue;
    const group=document.createElement("optgroup");
    group.label=t(label);
    group.append(...rows.map(row=>new Option(row.name,row.id)));
    selectedArmy.append(group);
  }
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
    show("trial-details",!!p);
    if(!p) { $("trial-inspect").textContent=t("select_building"); return; }
    const d=palette[p.key];
    $("trial-inspect").textContent=label(p.key,language);
    $("trial-tile").textContent="("+p.x+", "+p.y+")";
    $("trial-size").textContent=t("tile_size",{width:d.w,height:d.h});
    for(const id of ["trial-hp","trial-hp-label"]) show(id,d.group!=="trap");
    inspectionHealth(reviewFrame??battle);
    populateLevels($("trial-item-level"),p);
  }
  function inspectionHealth(frame) {
    if(selected<0 || frame.targets[selected]?.group==="trap") return;
    const hp=frame.hp[selected],max=frame.max[selected];
    const value=hp.toLocaleString(locale)+" / "+max.toLocaleString(locale);
    if($("trial-hp").textContent!==value) $("trial-hp").textContent=value;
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
    battle?.dispose?.();
    if(native) return new NativeTrial(project,palette,index,base,terrainFor(current()),army(),requestNative,
      ()=>{previousState="";render();draw();},error=>{
        console.error(error);
        phase="paused";
        notify(t("native_failure"));
        render();
      },()=>{notify(t("trial_rejected"));chooseNext();});
    return new Trial(project,palette,index,base,terrainFor(current()),army());
  }
  function linkArmy() {
    const url=new URL("/army-editor",location.origin);
    url.searchParams.set("lang",language);
    url.searchParams.set("village",project.kind);
    url.searchParams.set("board",String(index));
    const planId=new URL(location.href).searchParams.get("plan");
    if(planId) url.searchParams.set("plan",planId);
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
    if(stageTabs) {
      pressed($("trial-prev"),index===0);
      pressed($("trial-next"),index===1);
    }
    $("trial-prev").disabled=index===0;
    $("trial-next").disabled=index===names.length-1;
    const stage=names.length>1?t("ve_stage",{n:index+1}):names[0];
    $("trial-stage").textContent=(builder?stage:t("ve_wave_no",{n:battle.wave}))+
      (native?"":" · "+t("trial_preview"));
    linkArmy();
    const camps=$("trial-reinforcements");
    camps.replaceChildren();
    if(native && builder && base && index===1) {
      const troops=Object.values(army()).filter(card=>!card.hero);
      for(const [i,key] of (base.reinforcements??[]).entries()) {
        const label=document.createElement("label"), pick=document.createElement("select");
        label.textContent=t("trial_reinforcement",{n:i+1});
        for(const card of troops) pick.add(new Option(card.name+" ×"+(card.members[0].campSize??1),card.type));
        pick.value=key;
        pick.onchange=()=>{base.reinforcements[i]=pick.value;reset();};
        label.append(pick);
        camps.append(label);
      }
    }
    camps.hidden=!camps.childElementCount;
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
      const member=entry.members?.[0];
      const hints=(member?.powers??[]).map(power=>
        t("local_power_"+power.id)+(power.active?"":" · "+t("local_passive")));
      if(entry.hero) hints.push(member.charges?.length===0?t("local_power_locked"):
        t(member.flying?"local_power_air":"local_power_ground"));
      button.dataset.hint=[entry.name+" · "+level.textContent,...hints].join("\n");
      if(hints.length) button.setAttribute("aria-description",hints.join(", "));
      const caption=document.createElement("small");
      caption.className="power-caption";
      caption.hidden=true;
      button.append(caption);
      button.onclick=()=>{
        troop=entry.type;
        aiming=true;
        if(battle.reserve[troop]) closeDrawer();
        render();draw();
      };
      return button;
    }));
  }
  function reset(keepOrders=false) {
    recorded=[]; review=null; reviewFrame=null; watching=false;fraction=0;
    show("local-replay",false);
    phase="prepare";cursor=0;aiming=false;clearAim();
    if(!keepOrders) orders=[];
    battle=createBattle();
    milestones=[];historyKey=null;
    lastScore={stars:battle.stars,percent:battle.percent};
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
  const option=input=>input.id==="replay-effects"?"effects":input.value;
  function restoreLayers() {
    const saved=readDisplay(),live=mode==="live";
    const enabled=live?saved.liveLayers:saved.layers;
    for(const input of checks) {
      const key=option(input);
      input.parentElement.hidden=live && key==="deployments";
      if(key==="effects" && (!live || !Array.isArray(enabled)))
        input.checked=(live?saved.liveEffects:saved.effects)!==false;
      else input.checked=Array.isArray(enabled)?enabled.includes(key):input.defaultChecked;
    }
    $("local-instant").checked=saved.instant===true;
  }
  restoreLayers();
  for(const id of ["advance","local-end"]) $(id).textContent=t(builder?"live_finish":"ve_finish");
  function changeLayers() {
    const enabled=checks.filter(input=>input.checked && !input.parentElement.hidden).map(option);
    saveDisplay(mode==="live"?{liveLayers:enabled,liveEffects:enabled.includes("effects")}:
      {layers:enabled.filter(key=>key!=="effects"),effects:enabled.includes("effects")});
    applyDisplay();draw();
  }
  $("local-instant").onchange=()=>saveDisplay({instant:$("local-instant").checked});
  function applyDisplay() {
    $("replay-options").querySelector("summary span").textContent=t(mode==="live" && !review?"live_display":"replay_display");
    const visible=checks.filter(input=>!input.parentElement.hidden);
    const flags=Object.fromEntries(visible.map(input=>[option(input),input.checked]));
    $("replay-layer-count").value=t("replay_layers_count",{count:visible.filter(i=>i.checked).length,total:visible.length});
    pressed($("local-health"),flags.health && flags["actor-health"]);
    for(const frame of [battle,reviewFrame]) if(frame) {
      frame.layers={...flags,deployments:mode==="planned" && flags.deployments};
      frame.showHealth=flags.health;
      for(const [id,key] of Object.entries(layers)) frame[key]=$(id).checked;
    }
  }
  for(const input of checks) input.onchange=changeLayers;
  for(const [id,key] of Object.entries(layers)) {
    $(id).onchange=()=>{
      if(key==="showDeployment") aiming=false;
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
    changeLayers();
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
    restoreLayers();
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
  $("local-delay").oninput=()=>{previousState="";render();};
  $("deployment-action").onclick=()=>{
    if(mode!=="planned" || !inactive()) return;
    const action=plannedPower(army()[troop],orders);
    const field=$("local-delay"), at=field.valueAsNumber*20;
    if(!action || !field.validity.valid || !Number.isInteger(at) ||
       at<Math.max(action.readyAt,orders.at(-1)?.at??0)) return;
    orders.push({power:action.power,card:action.card,at});
    battle=createBattle();
    battle.previewOrders(orders,at);
    installBattle();renderOrders();render();draw();
  };
  function renderOrders() {
    $("local-orders").replaceChildren(...orders.map(order=>{
      const li=document.createElement("li");
      li.textContent=order.power ? t("hero_ability_order",{troop:army()[order.card].name,second:order.at/20}) :
        (order.at/20)+" s · "+army()[order.type].name+" ("+order.x+", "+order.y+")";
      return li;
    }));
    $("local-undo").disabled=$("local-clear").disabled=!orders.length;
  }
  function chooseNext() {
    if(!battle.reserve[troop] && !cardPower(army()[troop]))
      troop=Object.keys(battle.reserve).find(key=>battle.reserve[key]);
  }
  function clearAim() {
    clearTimeout(refusalTimer);
    aim=refused=null;
    $("aim-status").textContent="";
    draw();
  }
  function nearest(x,y) {
    return nearestTile({left:0,top:0,right:battle.size,bottom:battle.size},x,y,(i,j)=>battle.canDeploy(i,j));
  }
  function aimKey(event) {
    if(!troop || (!inactive() && !(mode==="live" && phase==="running")) ||
        event.altKey || event.metaKey || event.ctrlKey) return;
    if(event.key==="Escape") {
      aiming=false;clearAim();render();return;
    }
    if(event.key==="Enter" && aim) {
      event.preventDefault();
      if(!event.repeat) tap(aim);
      return;
    }
    const step={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[event.key];
    if(!step) return;
    event.preventDefault();
    aiming=true;
    const clamp=n=>Math.min(battle.size-1,Math.max(0,n));
    const middle=Math.floor(battle.size/2);
    aim=aim ? {x:clamp(aim.x+step[0]),y:clamp(aim.y+step[1])} :
      nearest(middle,battle.size-1) ?? {x:middle,y:middle};
    const valid=army()[troop]?.spell || battle.canDeploy(aim.x,aim.y);
    $("aim-status").textContent=t("aim_tile",{...aim,state:t(valid?"deployable":"blocked")});
    render();draw();
  }
  $("surface").setAttribute("aria-describedby","aim-keys");
  $("surface").addEventListener("keydown",aimKey);
  $("surface").addEventListener("blur",clearAim);
  function tap(tile) {
    const {x,y}=tile;
    if(phase==="stopping") return;
    if(tile!==aim) clearAim();
    if(mode==="planned" && inactive()) previewTime();
    const i=itemAt(current().items,palette,x,y);
    const frame=reviewFrame??battle;
    const observing=phase==="paused" || phase==="finished";
    const inspectTrap=battle.showTraps && (observing || (battle.debug || !troop) && inactive());
    const inspect=i>=0 && (frame.targets[i].group==="trap" ? inspectTrap : observing || !frame.canDeploy(x,y));
    if(inspect && frame.hp[i] && (observing || !aiming && !army()[troop]?.spell)) {
      selected=i;
      inspector();draw();
      if(compact.matches && (observing || inactive())) panel("village-panel",true);
      return;
    }
    if(!battle.reserve[troop] || phase==="finished" || phase==="paused" || mode==="planned" && !inactive()) return;
    let at=0;
    if(mode==="planned") {
      const field=$("local-delay");
      at=field.valueAsNumber*20;
      const min=orders.at(-1)?.at??0;
      if(!field.validity.valid || !Number.isInteger(at) || at<min) {
        notify(t("local_invalid_delay",{min:min/20}),true); return;
      }
    }
    if(!battle.deploy(troop,x,y)) {
      const near=!army()[troop]?.spell && nearest(x,y);
      if(near) {
        refused={x,y,near};
        clearTimeout(refusalTimer);
        refusalTimer=setTimeout(()=>{refused=null;draw();},2800);
        draw();
      }
      notify(t(near?"blocked_hint":builder?"ve_edge":"ve_deploy_district"),true);
      return;
    }
    refused=null;
    if(mode==="planned") {
      orders.push({type:troop,x,y,at});
      renderOrders();
    } else {
      recorded.push({type:troop,x,y,at:battle.tick});
      phase="running";
    }
    if(selected>=0) {selected=-1;inspector();}
    chooseNext();plan();render();draw();
  }
  function finish() {
    battle.dispose?.();
    const log=mode==="planned"?orders:recorded;
    if(log.length && battle.tick>0) {
      review=native?battle.replay():replayTrial(createBattle,log,mode==="planned",battle.tick);
      $("local-seek").max=battle.tick;
      $("local-seek").value=battle.tick;
      $("local-elapsed").textContent=formatTime(Math.floor(battle.tick/20));
      $("local-watch").textContent=t("ve_recording");
      show("local-replay",true);
    }
    phase="finished";battle.finished=true;battle.shots=[];applyDisplay();render();draw();
  }
  function score(frame) {
    inspectionHealth(frame);
    renderHistory(frame);
    showBattleScore(null,frame.percent,frame.stars,formatTime(time(limit-frame.tick)));
    if(frame.showDeployment) available.textContent=t("deployable")+" · "+frame.zone.count;
    for(const button of $("troops").children)
      button.querySelector("b").textContent="×"+frame.reserve[button.dataset.unit];
  }
  function resultText() {
    if(builder) return t(battle.won?"ve_victory":"live_finished");
    return t(battle.won?"ve_district_done":"ve_end");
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
    $("local-elapsed").textContent=formatTime(Math.floor(frame.tick/20));
    $("local-watch").textContent=t(watching?"live_pause":end?"ve_recording":"live_resume");
    $("trial-status").textContent=end?resultText():t("ve_recording");
    draw();
  }
  $("local-seek").oninput=()=>{ watching=false; seek($("local-seek").valueAsNumber); };
  $("local-watch").onclick=()=>{
    watching=!watching;fraction=0;
    seek(reviewFrame?.tick??0);
    if(watching) closeDrawer();
  };
  async function advance() {
    if(phase!=="finished") {
      if(native) {
        if(phase==="stopping") return;
        phase="stopping";
        const currentBattle=battle;
        if(!await currentBattle.stopAtCurrentTick() || currentBattle!==battle) return;
      }
      finish();
      return;
    }
    if(builder && battle.won && !index && names.length>1) {
      base=battle;index=1;
      if(native) {
        const units=Object.values(army()).filter(card=>!card.hero);
        const count=current().items.filter(item=>item.key==="Reinforcement Camp").length;
        base.reinforcements=units.length?Array.from({length:count},(_,i)=>units[i%units.length].type):[];
      }
      reset();
    }
    else if(!builder && !battle.won) { base=battle;reset(); }
    else if(!builder && index+1<names.length) move(index+1);
    else { base=null;index=initial;reset(); }
    closeDrawer();
  }
  function launch() {
    if(phase==="stopping") return;
    if(phase==="finished") { advance();return; }
    if(inactive() && mode==="planned") {
      if(!orders.some(o=>o.type && !army()[o.type].spell)) { notify(t("local_start_order"),true);return; }
      battle=createBattle();cursor=0;
      battle.setPlannedPowers(orders);
      if(native) {
        battle.log=orders.slice();
        battle.load(0);
      }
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
  function useSelectedAbility() {
    if(mode!=="live" || phase!=="running") return;
    const actor=livePowers().get(troop);
    if(!actor || !(actor.hero?battle.activateHero():battle.activateUnit(actor.id))) return;
    recorded.push({power:actor.hero?"hero":"unit",id:actor.id,card:actor.type,at:battle.tick});
    if(battle.finished) finish();
    render();draw();
  }
  $("live-special").onclick=$("quick-special").onclick=useSelectedAbility;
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
  // One selected card and one action, as in the Home Village. Native troop
  // actions affect the whole type, so prefer a member that is ready now.
  function livePowers() {
    const available=new Map();
    for(const u of battle.units) {
      if(!u.active || u.hp<=0) continue;
      const current=available.get(u.type);
      if(!current || u.readyAt<current.readyAt) available.set(u.type,u);
    }
    const hero=battle.hero;
    if(hero?.hp>0 && Number.isFinite(battle.readyAt)) available.set(hero.type,hero);
    return available;
  }
  function renderCards(powers,done,planned) {
    const planning=planned && inactive();
    const live=!planned && playing();
    let selectedAction=null, schedule=null;
    for(const card of $("troops").children) {
      const id=card.dataset.unit, entry=army()[id], remaining=battle.reserve[id];
      const actor=live?powers.get(id):null;
      const order=planning?plannedPower(entry,orders):null;
      const readyAt=actor?.hero?battle.readyAt:actor?.readyAt;
      const seconds=time(Math.max(0,readyAt-battle.tick));
      const usable=!!actor && Number.isFinite(readyAt);
      const caption=card.lastElementChild;
      const state=actor ? !usable?t("local_used"):seconds?seconds+" s":
        actor.hero?t("local_charge",{n:battle.heroCharge}):t("local_power_ready") : "";
      caption.textContent=state;
      caption.hidden=!state;
      card.toggleAttribute("data-ready",usable && !seconds);
      card.querySelector("b").hidden=!remaining && !!(actor || order);
      card.disabled=done || planned&&!planning || !remaining && !usable && !Number.isFinite(order?.readyAt);
      pressed(card,id===troop && !card.disabled);
      if(id!==troop) continue;
      if(usable) {
        const key=actor.hero?(actor.flying?"air":"ground"):actor.alt?
          (actor.active.id==="mortar"?"cart":"fire"):actor.active.id;
        selectedAction={name:t("local_power_"+key),seconds};
      }
      if(Number.isFinite(order?.readyAt)) schedule=order;
    }
    for(const id of ["live-special","quick-special"]) {
      const button=$(id);
      button.hidden=!selectedAction;
      if(!selectedAction) continue;
      const {name,seconds}=selectedAction;
      button.disabled=phase!=="running" || seconds>0;
      button.textContent=seconds?name+" · "+seconds+" s":t("live_use_ability")+" · "+name;
    }
    const button=$("deployment-action");
    button.hidden=!schedule;
    if(schedule) {
      const field=$("local-delay"), at=field.valueAsNumber*20;
      const earliest=Math.max(schedule.readyAt,orders.at(-1).at);
      button.disabled=!field.validity.valid || !Number.isInteger(at) || at<earliest;
      button.textContent=at<earliest?t("local_power_next",{time:Math.ceil(earliest/10)/2}):
        t("plan_hero_ability")+" · "+army()[troop].name;
    }
  }
  function renderHistory(frame) {
    if(mode!=="live") {show("live-history",false);return;}
    const log=native?battle.log:recorded;
    if(frame===battle && frame.tick>0) {
      for(let n=lastScore.stars+1;n<=frame.stars;n++)
        milestones.push({at:frame.tick,title:t("live_event_star",{value:n})});
      for(const value of [25,50,75,100]) if(lastScore.percent<value && value<=frame.percent)
        milestones.push({at:frame.tick,title:t("live_event_damage_milestone",{value})});
      lastScore={stars:frame.stars,percent:frame.percent};
    }
    const latest=[...log,...milestones].reverse().filter(o=>o.at<=frame.tick).sort((a,b)=>b.at-a.at).slice(0,6);
    const hero=log.find(o=>army()[o.type]?.hero)?.type;
    const rows=latest.map(o=>{
      const name=army()[o.type??o.card??hero]?.name;
      const caption=o.title??(o.power?t("hero_ability_event",{troop:name}):name);
      const status=o.title?"":battle.denied?.has(o)?"rejected":!native||battle.accepted.has(o)?"applied":"queued";
      return [formatTime(Math.floor(o.at/20))+" · "+caption,status];
    });
    const key=JSON.stringify(rows);
    if(key===historyKey) return;
    historyKey=key;
    show("live-history",rows.length);
    $("live-events").replaceChildren(...rows.map(([caption,status])=>{
      const row=document.createElement("li"),name=document.createElement("span"),detail=document.createElement("small");
      name.textContent=caption;
      detail.dataset.status=status;
      if(status) detail.textContent=t("live_event_"+status);
      row.append(name,detail);
      return row;
    }));
  }
  function render() {
    const active=!inactive();
    if(inCombat!==active) {
      inCombat=active;
      if(!compact.matches) panel("village-panel",!inCombat && preferred[0]);
    }
    const zone=$("show-deployment");
    zone.indeterminate=!zone.checked && aiming && !review && !!battle.reserve[troop] &&
      (inactive() || mode==="live" && playing()) && !army()[troop]?.spell;
    battle.showDeployment=zone.checked || zone.indeterminate;
    if(selected>=0) inspectionHealth(reviewFrame??battle);
    const remaining=time(limit-battle.tick), power=battle.hero?time(Math.max(0,battle.readyAt-battle.tick)):0;
    const powers=livePowers();
    const count=battle.showDeployment?battle.zone.count:null;
    const key=[phase,mode,recorded.length,document.documentElement.dataset.troopNumbers,remaining,cursor,power,battle.heroCharge,battle.percent,battle.stars,troop,battle.hero?.hp>0,count,
      ...[...powers.values()].map(u=>u.id+"-"+time(Math.max(0,u.readyAt-battle.tick))+"-"+u.alt),...Object.values(battle.reserve)].join(",");
    if(key===previousState) return;
    previousState=key;
    legend.hidden=!battle.showDeployment;
    if(!legend.hidden) available.textContent=t("deployable")+" · "+count;
    const done=phase==="finished", planned=mode==="planned";
    pressed($("local-planned"),planned); pressed($("local-live"),!planned);
    selectedArmy.disabled=!inactive() || !!(builder && base);
    for(const pick of $("trial-reinforcements").querySelectorAll("select")) pick.disabled=!inactive() || !!orders.length;
    $("local-live").disabled=$("local-planned").disabled=done;
    score(reviewFrame??battle);
    const status=battle.failed?t("native_failure"):done?resultText():
      phase==="paused"?t("live_paused"):planned && !inactive() && cursor<orders.length?t("local_queued",{count:orders.length-cursor}):
      !troop?t("local_spent"):"";
    $("trial").classList.toggle("in-combat",active);
    $("trial-status").textContent=status;
    show("trial-status",!!status);
    $("orders").textContent=army()[troop]?.spell?t("local_spell"):planned?t("local_wait"):
      inactive()?t("local_ready"):t(builder?"ve_deploy":"ve_deploy_district");
    show("local-schedule",planned && inactive());
    show("local-instant-field",planned && inactive());
    renderCards(powers,done,planned);
    const next=builder&&battle.won&&!index&&names.length>1?"ve_next_stage":!builder&&!battle.won?"ve_wave":
      !builder&&index+1<names.length?"local_next_district":"ve_restart";
    const startText=done?t(next):playing()?t(phase==="running"?"live_pause":"live_resume"):
      t(planned?"run_inference":"local_launch");
    $("local-start").disabled=planned && inactive() && !orders.some(o=>o.type && !army()[o.type].spell);
    $("local-start").textContent=startText;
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
      card.lastElementChild.textContent=battle.reserve[troop]?"×"+battle.reserve[troop]:"";
    }
    show("local-end",playing());
    show("advance",playing());
    show("local-review",done && planned && orders.length>0);
    $("local-edit").hidden=playing() || done;
    $("restart").hidden=(done && next==="ve_restart") || editable();
    $("trial-hud").querySelector(".battle-score").hidden=native && editable();
    syncBar();
  }
  function syncBar() {
    const shortcuts=[];
    if($("trial").hidden && phase==="finished") shortcuts.push({source:$("local-start")});
    else if($("trial").hidden) {
      const special=mode==="planned"?$("deployment-action"):$("live-special");
      if(!special.hidden && !special.disabled) shortcuts.push({source:special,label:"troop_bar_ability"});
      if(playing()) {
        if(phase==="paused") shortcuts.push({source:$("local-end"),label:"troop_bar_end"});
        shortcuts.push({source:$("local-start"),label:phase==="paused"?"live_resume":"live_pause"});
      } else if(orders.length) shortcuts.push({source:$("local-start"),label:"troop_bar_start"});
    }
    const showBar=bottomTroops() && (!compact.matches || $("trial").hidden);
    $("roster-toggle").setAttribute("aria-pressed",String(bottomTroops()));
    bar.sync(showBar,shortcuts);
    const quick=showBar && $("trial").hidden && inactive() && mode==="planned";
    if(quick !== ($("trial-time").parentNode===$("trial-plan"))) {
      $("trial-time").querySelector("label").textContent=t(quick?"deployment_second":"local_delay");
      $(quick?"trial-plan":"local-schedule").prepend($("trial-time"));
    }
    show("trial-plan",quick);
    if(quick) {
      for(const id of ["trial-orders","trial-undo","trial-last"]) show(id,!!orders.length);
      $("trial-orders").textContent=t("order_summary",{count:orders.length});
      $("trial-last").textContent=$("local-orders").lastElementChild?.textContent??"";
    }
  }
  function step() {
    if(phase!=="running") return;
    if(native) {
      if(mode==="planned") {
        while(cursor<orders.length && orders[cursor].at<=battle.tick) battle.take(orders[cursor++]);
      }
      if(!(mode==="planned"?battle.stepPlanned():battle.step())) return false;
      if(battle.finished) finish();
      return true;
    }
    if(mode==="planned") {
      while(cursor<orders.length && orders[cursor].at<=battle.tick) {
        const order=orders[cursor++];
        battle.applyOrder(order);
      }
      battle.stepPlanned();
    } else battle.step();
    if(battle.finished || mode==="planned" && cursor===orders.length && !battle.units.length && !battle.pending.length) finish();
  }
  reset();
  document.addEventListener("playground-labels",render);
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
      do { if(step()===false) break; } while(phase==="running" && performance.now()<until);
    } else {
      fraction+=speed;
      while(fraction>=1 && phase==="running") {
        if(step()===false) { fraction=0; break; }
        fraction--;
      }
    }
    render();draw();
  },50);
  return {
    tap,
    get aim(){return aim;},
    get refused(){return refused;},
    resetAllowed,
    get selected(){return selected;},
    close(){
      battle?.dispose?.();
      clearInterval(timer);
      clearAim();
      $("surface").removeAttribute("aria-describedby");
      $("surface").removeEventListener("keydown",aimKey);
      $("surface").removeEventListener("blur",clearAim);
      bar.close();
      $("local-schedule").prepend($("trial-time"));
      $("trial-time").querySelector("label").textContent=t("local_delay");
      $("toggle-display").setAttribute("aria-expanded","false");
      $("show-deployment").indeterminate=false;
      show("toggle-display",false);
      show("trial-plan",false);
      document.removeEventListener("playground-labels",render);
      legend.remove();
      $("orders").hidden=true;
      $("deployment-info").setAttribute("aria-expanded","false");
      compact.removeEventListener("change",arrange);
      document.removeEventListener("keydown",drawerKey);
      $("workspace").classList.remove("testing");
      for(const id of ["quick-special","trial-hud","trial-toolbar","trial-quick","village-panel","trial","toggle-village","toggle-inference","trial-backdrop"]) show(id,false);
    }
  };
}
