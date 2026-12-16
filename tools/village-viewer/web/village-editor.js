import {api, language, t} from "./i18n.js";
import {setupVillagePicker} from "./mode-nav.js";
import {KINDS, SIZE, TRANSFER, EDITOR_DRAFT, SAVE_PREFIX as savePrefix, saveProject, exportProject,
  readProject, createProject, allowed, fits, itemAt, stroke, hall, boardSize} from "./village-model.js";
import {drawAim} from "./battle-ui.js";
import {paintBoard, preview, project, unproject, visibleSize} from "./village-art.js";
import {positionLandscape} from "./landscapes.js";
import {label} from "./village-labels.js";
import {setupLibrary, setupCatalogue, plansFor, showSource} from "./village-library.js";
import {loadTrialData, openTrial} from "./trial-controls.js";
import {message, showTransition} from "./preparation.js";
import {districtTerrain} from "./village-terrain.js";

const $ = id => document.getElementById(id);
const text = (key, values) => t("ve_"+key, values);
const title = key => label(key, language);
const normalized = s => s.normalize("NFD").replace(/\p{Diacritic}/gu,"").toLowerCase();
const canvas = $("surface"), ctx = canvas.getContext("2d");
const query = new URLSearchParams(location.search);
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
let catalogue, doc, palette, size, index=0, savedId=null, dirty=false;
let activePlan=null, collection=[];
let refreshVillagePicker;
let tool="select", choice=null, selected=-1, category="all", gesture=null;
let grid=document.documentElement.dataset.grid!=="off", plan=false, overview=false, ghost=null, trial=null;
let undo=[], redo=[], toastTimer;
let width=0, height=0, camera, motion, scheduled=false;
const board = () => doc.boards[index];
const terrainFor = b => b.terrain ? districtTerrain(catalogue,b.id,b.obstacles) : null;
const canPlace = (p,skip) => fits(items(),palette,size,p,skip,terrainFor(board()));
const items = () => board().items;
const boardName = (i,project=doc) => project.kind==="capital" ? title(project.boards[i].id) :
  project.kind==="home" ? text("home") : text(i===0?"first":"outpost");
const current = () => selected>=0 ? items()[selected] : choice;
const placements = count => t(count===1 ? "one_placement" : "placements",{count});
function el(tag, value) {
  const node=document.createElement(tag);
  if (value!==undefined) node.textContent=value;
  return node;
}
function toast(message,error=false) {
  clearTimeout(toastTimer);
  $("toast").textContent=message;
  $("toast").classList.toggle("error",error);
  $("toast").hidden=false;
  toastTimer=setTimeout(()=>$("toast").hidden=true,3200);
}
function reportError(key) { toast(text(key),true); }
function toggle(id,on) { $(id).setAttribute("aria-pressed",String(on)); }
function write(key,value) {
  try { localStorage.setItem(key,JSON.stringify(value)); return true; }
  catch { reportError("storage"); return false; }
}
function draft() {
  if(activePlan) return;
  write(EDITOR_DRAFT+doc.kind,{doc,index,savedId,dirty,overview});
}
function changed() {
  // Catalogue documents are disposable until the first actual edit.
  if(activePlan) {
    if(!mayReplace(doc.kind)) {
      mount(activePlan.project,index,null,false,overview,activePlan);
      return;
    }
    activePlan=null;
    updateModeLinks();
  }
  dirty=true;
  draft();
  update();
}
function snapshot() {
  return {index,items:items().slice()};
}
function commit(before) {
  undo.push(before);
  if (undo.length>80) undo.shift();
  redo=[];
  changed();
}
function restore(from,to) {
  if (trial || gesture || !from.length) return;
  const entry=from.pop();
  to.push({index:entry.index,items:doc.boards[entry.index].items});
  doc.boards[entry.index].items=entry.items;
  switchBoard(entry.index,entry.index!==index);
  changed();
}

function refreshPalette() {
  const list=$("palette");
  list.replaceChildren();
  const filter=normalized($("search").value.trim());
  const rank = ["defense","wall","trap","resource","army","other"];
  const keys=Object.keys(palette).filter(key=>allowed(palette,doc.kind,index,key) && palette[key].group!=="hall");
  keys.sort((a,b)=>rank.indexOf(palette[a].group)-rank.indexOf(palette[b].group) || title(a).localeCompare(title(b),language));
  $("categories").replaceChildren();
  const groups=["all",...rank.filter(g=>keys.some(k=>palette[k].group===g))];
  if (!groups.includes(category)) category="all";
  for(const name of groups) {
    const button=el("button",text(name));
    button.setAttribute("aria-pressed",String(name===category));
    button.onclick=()=>{
      category=name;
      refreshPalette();
      list.scrollTo(0,0);
      const active=$("categories").querySelector('[aria-pressed="true"]');
      active.focus({preventScroll:true});
      active.scrollIntoView({block:"nearest",inline:"nearest"});
    };
    $("categories").append(button);
  }
  for(const key of keys) {
    const d=palette[key];
    if ((category!=="all" && d.group!==category) || !normalized(title(key)+" "+key).includes(filter)) continue;
    const button=el("button"), art=el("canvas");
    button.dataset.key=key;
    button.draggable=true;
    button.setAttribute("aria-pressed",String(choice?.key===key));
    const dims=d.w+"×"+d.h;
    button.title=title(key)+" · "+dims;
    preview(art,d,current()?.key===key ? current().level : 1);
    button.append(art,el("span",title(key)),el("small",dims));
    button.onclick=()=>choose(key);
    button.ondragstart=e=>{
      e.dataTransfer.effectAllowed="copy";
      e.dataTransfer.setData("text/plain",key);
      choose(key);
    };
    button.ondragend=()=>{ ghost=null; drawSoon(); };
    list.append(button);
  }
  if(!list.children.length) list.append(el("p",text("no_matches")));
}
function choose(key,level=1,mode) {
  if (overview) setOverview(false);
  setTool("place",-1,mode===undefined?{key,level}:{key,level,mode});
}
function setTool(name,selection=-1,brush=null) {
  tool=name;
  selected=selection;
  choice=brush;
  ghost=null;
  update();
}
function update() {
  showSource(activePlan ? "catalogue" : savedId ? "library" : dirty ? "draft" : "template");
  const p=current();
  const count=overview ? doc.boards.reduce((sum,b)=>sum+b.items.length,0) : items().length;
  const status=activePlan?t("editor_catalogue"):dirty?text("draft"):!savedId?text("template"):"";
  $("summary").textContent=[status,placements(count),overview?text("overview"):text("tiles",{size})].filter(Boolean).join(" · ");
  $("undo").disabled=!undo.length;
  $("redo").disabled=!redo.length;
  $("clear").disabled=overview || items().length===1;
  $("plus").disabled=$("minus").disabled=overview;
  $("prev").disabled=index===0 && !overview;
  $("next").disabled=index===doc.boards.length-1 && !overview;
  $("board-select").value=overview ? "both" : String(index);
  $("board-select").setAttribute("aria-label",overview?text("overview"):doc.kind==="builder"?text("stage",{n:index+1}):text("district"));
  $("inspector").hidden=!p || overview;
  if(p) {
    const d=palette[p.key], hp=d.hp[p.level-1];
    $("item-name").textContent=title(p.key);
    $("detail").textContent=[d.w+" × "+d.h,hp?hp+" "+text("hp"):"",selected>=0?"("+p.x+", "+p.y+")":""].filter(Boolean).join(" · ");
    $("level").replaceChildren(...d.hp.map((_,i)=>new Option(i+1,i+1)));
    $("level").value=p.level;
    $("level").disabled=d.hp.length===1;
    $("item-mode").hidden=!d.modes;
    if(d.modes) {
      $("item-mode").replaceChildren(...d.modes.map(m=>new Option(t("local_"+m),m)));
      $("item-mode").value=p.mode??d.modes[0];
    }
    $("copy").hidden=$("remove").hidden=selected<0 || d.group==="hall";
  }
  for(const id of ["select","move","erase"]) toggle(id,tool===id);
  toggle("wall",choice?.key==="Wall");
  toggle("grid",grid); toggle("perspective",plan); toggle("overview",overview);
  $("perspective").title=text(plan?"iso":"plan");
  $("perspective").setAttribute("aria-label",$("perspective").title);
  for(const node of $("palette").children) if(node.dataset.key) {
    const key=node.dataset.key;
    node.setAttribute("aria-pressed",String(key===choice?.key));
    preview(node.firstElementChild,palette[key],key===p?.key ? p.level : 1,key===p?.key?p.mode:undefined);
  }
  $("hint").textContent=text(overview?"ready":tool==="move"?"pan_hint":tool==="erase"?"erase_hint":
    choice?.key==="Wall"?"wall_hint":choice?"place_hint":"hint");
  canvas.dataset.mode=tool;
  drawSoon();
}

function mount(project, boardIndex=0, id=null, modified=false, showBoth=false, entry=null) {
  const parsed=readProject(project,catalogue);
  if (doc) showTransition(t("preparing_village"));
  doc=parsed;
  activePlan=entry;
  document.documentElement.dataset.village=doc.kind;
  index=Number.isInteger(boardIndex) && doc.boards[boardIndex] ? boardIndex : 0;
  savedId=id;
  dirty=modified;
  undo=[]; redo=[];
  palette=catalogue.modes[doc.kind]; size=boardSize(doc);
  const paired=doc.kind==="builder" && doc.boards.length===2;
  overview=paired && showBoth;
  category="all"; $("search").value="";
  $("type").value=doc.kind; $("name").value=doc.name;
  offerCurrentVillage();
  $("board-select").replaceChildren(...doc.boards.map((_,i)=>new Option(boardName(i),i)));
  if(paired) $("board-select").add(new Option(text("overview"),"both"));
  $("boards").hidden=doc.boards.length===1;
  $("overview").hidden=!paired;
  updateModeLinks();
  $("workspace").inert=false;
  refreshPalette();
  setTool("select");
  fitView();
  draft();
}
function offerCurrentVillage() {
  const button=$("resume-home");
  button.hidden=true;
  button.onclick=null;
  if(doc.kind!=="home" || savedId) return;
  try {
    const saved=sessionStorage.getItem("playground.lastHome");
    if(!saved) return;
    const project=readProject(JSON.parse(saved),catalogue);
    if(project.kind!=="home" || JSON.stringify(project)===JSON.stringify(doc)) return;
    button.textContent=button.title=t("resume_home",{name:project.name});
    button.hidden=false;
    button.onclick=()=>{
      if(mayReplace("home")) mount(project,0,null,true);
    };
  } catch { /* Missing or outdated session data leaves the draft unchanged. */ }
}
function openMode(kind) {
  try {
    const d=JSON.parse(localStorage.getItem(EDITOR_DRAFT+kind));
    if (d?.doc.kind===kind) { mount(d.doc,d.index,d.savedId,d.dirty,d.overview); return; }
  } catch { reportError("invalid"); }
  mount(createProject(catalogue,kind,text(kind),true),0,null,false,kind==="builder");
}
function mayReplace(kind) {
  if (!activePlan && doc?.kind===kind) return !dirty || confirm(text("replace"));
  try { return !JSON.parse(localStorage.getItem(EDITOR_DRAFT+kind))?.dirty || confirm(text("replace")); }
  catch { return true; }
}
function updateModeLinks() {
  const at=activePlan?collection.indexOf(activePlan):-1;
  $("plan-prev").hidden=$("plan-next").hidden=at<0;
  $("plan-prev").disabled=at<=0;
  $("plan-next").disabled=at>=collection.length-1;
  const picker=$("village-picker");
  const container=document.querySelector(trial?"#trial-hud .map-tools":"#stagebar .identity");
  if(picker.parentElement!==container) container.prepend(picker);
  refreshVillagePicker();
  const planQuery=activePlan?"&plan="+activePlan.id:"";
  const editorUrl="/village-editor?type="+doc.kind+planQuery+"&lang=";
  const playing=trial ? "&play=1" : "";
  const active=trial ? "mode-play" : "mode-villages";
  for(const id of ["mode-play","mode-villages"]) {
    if(id===active) $(id).setAttribute("aria-current","page");
    else $(id).removeAttribute("aria-current");
  }
  $("mode-villages").href=editorUrl+language;
  $("mode-army").href="/army-editor?lang="+language+"&village="+doc.kind+planQuery;
  $("play-current").hidden=Boolean(trial);
  $("play-current").href=doc.kind==="home" ? "/?lang="+language : editorUrl+language+"&play=1";
  history.replaceState(null,"",editorUrl+language+playing);
  document.title=(trial?t("nav_play"):text("title"))+" · "+t("app_title");
}

let starter, starterFrame, levelChosen=false, campsChosen=false;
function previewStarter() {
  cancelAnimationFrame(starterFrame);
  starterFrame=requestAnimationFrame(()=>{
    if(!$("new-project").open || !starter) return;
    const art=$("new-preview"), c=art.getContext("2d");
    const i=Number($("preview-board").value), b=starter.boards[i];
    const kind=starter.kind, size=SIZE[kind];
    c.resetTransform();
    c.clearRect(0,0,art.width,art.height);
    c.translate(art.width/2,art.height/2);
    const scale=Math.min(art.width*.46,art.height*.59)/visibleSize(size,kind);
    c.scale(scale,scale);
    paintBoard(c,{kind,size,index:i,items:b.items,terrain:terrainFor(b),palette:catalogue.modes[kind],
      top:false,grid:false,redraw:previewStarter});
  });
}
function configureStarter(reset=false, changeTemplate=false) {
  const kind=$("new-form").elements.kind.value;
  const sample=$("new-start").value==="sample";
  const main=hall(kind,0), building=catalogue.modes[kind][main];
  if(reset) {
    levelChosen=campsChosen=false;
    $("new-level-label").textContent=text("start_level",{hall:title(main)});
    $("new-level").replaceChildren(...building.hp.map((_,i)=>new Option(i+1,i+1)));
    $("new-camp-options").hidden=kind!=="builder";
  }
  if(reset || changeTemplate) {
    if(!levelChosen) $("new-level").value=sample?Math.ceil(building.hp.length*.75):1;
    if(!campsChosen) $("new-camps").value=sample?"both":"none";
  }
  const level=Number($("new-level").value);
  preview($("new-types").querySelector("input:checked + canvas"),building,level);
  starter=createProject(catalogue,kind,text("default"),sample,{
    level, camps:kind==="builder"?$("new-camps").value:undefined,
  });
  if(reset) {
    $("preview-board").replaceChildren(...starter.boards.map((b,i)=>new Option(boardName(i,starter),i)));
    $("preview-board").hidden=starter.boards.length===1;
  }
  const i=Number($("preview-board").value);
  $("preview-info").textContent=text("board_preview",{
    board:text("tiles",{size:SIZE[kind]}),count:placements(starter.boards[i].items.length),
  });
  previewStarter();
}
function newDialog() {
  $("new-types").replaceChildren(...KINDS.map(kind=>{
    const option=el("label"), radio=el("input"), art=el("canvas");
    radio.type="radio";
    radio.name="kind";
    radio.value=kind;
    radio.checked=kind===doc.kind;
    const building=catalogue.modes[kind][hall(kind,0)];
    preview(art,building,building.images.length);
    option.append(radio,art,el("strong",text(kind)),el("small",text("new_"+kind)));
    return option;
  }));
  $("new-name").value=text("default"); $("new-start").value="blank";
  $("new-camps").replaceChildren(new Option(text("no_camp"),"none"),new Option(title("Army Camp"),"army"),
    new Option(title("Reinforcement Camp"),"reinforcement"),new Option(text("both_camps"),"both"));
  configureStarter(true);
  $("new-project").showModal();
  $("new-name").focus({preventScroll:true});
  $("new-name").select();
}
function switchBoard(next, animate=true) {
  if (!doc.boards[next]) return;
  const moved=index!==next || overview;
  if (moved && animate) showTransition(t("preparing_village"));
  index=next; overview=false;
  setTool("select");
  refreshPalette();
  if (moved) fitView(animate);
  if (!trial) draft();
}
function setOverview(show) {
  overview=show;
  setTool("select");
  fitView(true);
  draft();
}
function save() {
  if(trial || activePlan) {
    try {
      saveProject(readProject(trial?.project??doc,catalogue),{index,overview:!trial && overview});
      toast(text("saved_copy"));
    } catch { reportError("storage"); }
    return;
  }
  if(!$("name").value.trim()) { reportError("rename"); $("name").focus(); return; }
  try { savedId=saveProject(readProject(doc,catalogue),{id:savedId || undefined,index,overview}); }
  catch { reportError("storage"); return; }
  dirty=false;
  draft(); update(); toast(text("saved"));
}
function switchPlan(entry,entries) {
  if(controls && !controls.resetAllowed()) return false;
  const playing=!!trial;
  const same=doc.kind===entry?.project.kind;
  const start=same && entry.project.boards[index]?index:0;
  const both=same && overview;
  const army=playing && (same || !entry)?$("trial-army").value:"";
  if(playing) stopTrial();
  if(entry) {
    collection=entries;
    mount(entry.project,start,null,false,both,entry);
  } else openMode(doc.kind);
  if(playing) play(army,entry?start:index);
}
const browseCatalogue=setupCatalogue({
  getCatalogue:()=>catalogue,
  openHome(entry) {
    if(controls && !controls.resetAllowed()) return false;
    location.assign("/?"+new URLSearchParams({lang:language,layout:entry.id}));
  },
  openPlan:switchPlan,
  resume:()=>switchPlan(null),
});
const library=setupLibrary({
  getCatalogue:()=>catalogue, reportError, newProject:()=>{ if(trial) stopTrial(); newDialog(); }, importFile,
  openProject(project,i,id,both) {
    if(!mayReplace(project.kind)) return false;
    const resume=!!trial && !!id;
    if(controls && !controls.resetAllowed()) return false;
    if(trial) stopTrial();
    mount(project,i,id,!id,both);
    if(resume) play();
    if(!id) { $("name").focus(); $("name").select(); }
  },
  onDelete(id) { if(id===savedId) { savedId=null; changed(); } },
});

async function importFile(file) {
  if(!file) return;
  $("saves").close();
  try {
    if(file.size>4*1024*1024) throw Error();
    const project=readProject(JSON.parse(await file.text()),catalogue);
    if(mayReplace(project.kind)) {
      const resume=!!trial;
      if(trial) stopTrial();
      mount(project,0,null,true);
      if(resume) play();
    }
  } catch { reportError("invalid"); }
}
// Camera and editing
function extent() { return visibleSize(size,doc.kind,plan); }
function gap() { return extent() * 2.26; }
function targetCamera() {
  const compact=width<670;
  const upper=trial?(window.innerHeight<=460?36:106):
    Math.max(66,$("stagebar").offsetTop+$("boards").offsetTop+$("boards").offsetHeight+4);
  const sideTools=trial && getComputedStyle($("trial-toolbar")).getPropertyValue("--side-tools");
  const lower=trial?(sideTools?8:window.innerWidth<=1040?104:62):compact?78:110;
  const freeHeight=Math.max(90,height-upper-lower);
  const scale=Math.max(.6, Math.min((width-50)/(extent()*(overview?4.6:2.28)),freeHeight/(extent()*(plan?2.08:1.78))));
  return {x:(width-20)/2-(overview ? .5 : index)*gap()*scale, y:upper+freeHeight/2, scale};
}
function fitView(animate=false) {
  const target=targetCamera();
  if (animate && camera && !reducedMotion.matches && document.documentElement.dataset.motion!=="reduced") {
    motion={from:camera,to:target,start:performance.now()};
  } else {
    motion=null;
    camera=target;
  }
  ghost=null;
  drawSoon();
}
function resize() {
  width=canvas.clientWidth; height=canvas.clientHeight;
  const ratio=Math.min(2,window.devicePixelRatio || 1);
  canvas.width=Math.round(width*ratio);
  canvas.height=Math.round(height*ratio);
  ctx.setTransform(ratio,0,0,ratio,0,0);
  if (doc) fitView();
}
function drawSoon() {
  if(scheduled) return;
  scheduled=true;
  requestAnimationFrame(draw);
}
document.addEventListener("playground-surface", drawSoon);
function draw(now) {
  scheduled=false;
  if (!doc || !camera || width===0 || height===0) return;
  if (motion) {
    const t=Math.max(0,Math.min(1,(now-motion.start)/480));
    const s=t*t*(3-2*t);
    const {from,to}=motion;
    camera={x:from.x+(to.x-from.x)*s,y:from.y+(to.y-from.y)*s,scale:from.scale+(to.scale-from.scale)*s};
    if(t<1) drawSoon(); else motion=null;
  }
  const percent=t("percent",{value:Math.round(100*camera.scale/targetCamera().scale)});
  if(!motion && $("zoom-value").textContent!==percent) $("zoom-value").textContent=percent;
  ctx.clearRect(0,0,width,height);
  positionLandscape(doc.kind, index, camera.x+index*gap()*camera.scale, camera.y,
    extent()*2*camera.scale, plan, doc.kind==="builder" && !doc.single && !trial ? gap()*camera.scale : 0);
  for(const [i,b] of doc.boards.entries()) {
    if (i!==index && (trial || (!motion && doc.kind!=="builder"))) continue;
    const origin=camera.x+i*gap()*camera.scale;
    if(origin+extent()*1.14*camera.scale<0 || origin-extent()*1.14*camera.scale>width) continue;
    ctx.save();
    ctx.translate(origin,camera.y); ctx.scale(camera.scale,camera.scale);
    const active=trial ? (controls?.selected??-1) : selected;
    paintBoard(ctx,{size,kind:doc.kind,index:i,top:plan,scale:camera.scale,grid:grid && !overview,palette,items:trial?.items??b.items,redraw:drawSoon,
      numbers:document.documentElement.dataset.troopNumbers==="true",
      terrain:terrainFor(b),selected:i===index?active:-1,ghost:i===index?ghost:null,valid:ghost && canPlace(ghost,gesture?.pick),trial});
    if(trial && (controls?.aim || controls?.refused)) {
      drawAim(ctx,camera.scale,(gx,gy)=>{
        const [x,y]=project(gx,gy,size,plan);
        return {x,y};
      },controls.aim,controls.refused);
    }
    ctx.restore();
    if(overview) {
      ctx.font="16px 'Lilita One',sans-serif"; ctx.fillStyle="#fff"; ctx.textAlign="center";
      ctx.fillText(boardName(i),origin,camera.y+extent()*camera.scale*(plan?1.1:.92)+18,size*camera.scale*2.15);
    }
  }
}
function zoom(factor,x=width/2,y=height/2) {
  if (!doc || overview) return;
  motion=null;
  const base=targetCamera().scale;
  const scale=Math.max(base*.65,Math.min(base*6,camera.scale*factor));
  camera={x:x+(camera.x-x)*scale/camera.scale,y:y+(camera.y-y)*scale/camera.scale,scale};
  ghost=null; drawSoon();
}
function cursor(e) {
  const rect=canvas.getBoundingClientRect();
  const px=e.clientX-rect.left, py=e.clientY-rect.top;
  const wx=(px-camera.x)/camera.scale, wy=(py-camera.y)/camera.scale;
  const i=doc.kind==="builder" && !doc.single && !trial ? Math.min(1,Math.max(0,Math.round(wx/gap()))) : index;
  const [x,y]=unproject(wx-i*gap(),wy,size,plan);
  return {px,py,i,x:Math.floor(x),y:Math.floor(y),inside:x>=0 && y>=0 && x<size && y<size};
}
function brush(at) {
  const {w,h}=palette[choice.key];
  return {...choice,x:at.x-Math.floor(w/2),y:at.y-Math.floor(h/2)};
}
function removeItem(i) {
  if(i<0) return;
  if(palette[items()[i].key].group==="hall") { reportError("unique"); return; }
  const before=snapshot();
  items().splice(i,1);
  setTool("select");
  commit(before);
}
function place(p) {
  if (!canPlace(p)) { reportError("taken"); return; }
  const before=snapshot();
  items().push(p); ghost=null;
  commit(before);
}
function paintStroke(at) {
  for(const cell of stroke(gesture.last,at)) {
    const {x,y}=cell, i=itemAt(items(),palette,x,y);
    if(tool==="erase") {
      if(i>=0 && palette[items()[i].key].group!=="hall") items().splice(i,1);
    } else if (i<0 && canPlace({...choice,x,y})) items().push({...choice,x,y});
  }
  gesture.last=at;
  drawSoon();
}
canvas.onpointerdown=e=>{
  if(motion || (e.button!==0 && e.button!==1)) return;
  const at=cursor(e);
  if(gesture) {
    if(!gesture.touch || gesture.pinch || e.pointerType!=="touch") return;
    // A second finger changes editing into navigation, even mid-stroke.
    if(gesture.before) board().items=gesture.before.items;
    ghost=null;
    canvas.setPointerCapture(e.pointerId);
    gesture={pinch:new Map([[gesture.id,gesture.touch],[e.pointerId,at]])};
    drawSoon();
    return;
  }
  if ((overview || at.i!==index) && at.inside) { switchBoard(at.i); return; }
  if (overview) return;
  canvas.setPointerCapture(e.pointerId);
  ghost=null;
  gesture={id:e.pointerId,at,camera,drag:false,touch:e.pointerType==="touch"?at:null};
  if (tool==="move" || !at.inside || e.button===1 || e.shiftKey) {
    gesture.pan=true;
  } else if (trial) {
    gesture.deploy=true;
  } else if (tool==="erase" || choice?.key==="Wall") {
    gesture.before=snapshot();
    gesture.last=at;
    paintStroke(at);
  } else if(choice) {
    ghost=brush(at);
  } else {
    gesture.pick=itemAt(items(),palette,at.x,at.y);
    if(gesture.pick<0) gesture.pan=true;
    else {
      selected=gesture.pick;
      update();
    }
  }
  drawSoon();
};
canvas.onpointermove=e=>{
  if(!doc || motion || overview) return;
  const at=cursor(e);
  if(!gesture) {
    if(choice) {
      ghost=at.inside && at.i===index ? brush(at) : null;
      drawSoon();
    }
    return;
  }
  if(gesture.pinch) {
    const points=gesture.pinch, from=points.get(e.pointerId);
    if(!from) return;
    const other=[...points.values()].find(p=>p!==from);
    const old=Math.hypot(from.px-other.px,from.py-other.py);
    const next=Math.hypot(at.px-other.px,at.py-other.py);
    points.set(e.pointerId,at);
    if(old>1 && next>1) zoom(next/old,(from.px+other.px)/2,(from.py+other.py)/2);
    camera.x+=(at.px-from.px)/2;
    camera.y+=(at.py-from.py)/2;
    drawSoon();
    return;
  }
  if(gesture.id!==e.pointerId) return;
  if(gesture.touch) gesture.touch=at;
  const dx=at.px-gesture.at.px, dy=at.py-gesture.at.py;
  if(Math.hypot(dx,dy)>4) gesture.drag=true;
  if(!gesture.drag) return;
  if (gesture.pan || gesture.deploy) {
    camera={...camera,x:gesture.camera.x+dx,y:gesture.camera.y+dy};
  } else if(gesture.before) {
    if(at.inside && at.i===index) paintStroke(at);
  } else if(choice) ghost=at.i===index?brush(at):null;
  else if(gesture.pick>=0) {
    const p=items()[gesture.pick];
    ghost=at.i===index?{...p,x:p.x+at.x-gesture.at.x,y:p.y+at.y-gesture.at.y}:null;
  }
  drawSoon();
};
function endPinch(id) {
  if(!gesture?.pinch?.delete(id)) return false;
  const [pointer,at]=gesture.pinch.entries().next().value;
  gesture={id:pointer,at,camera,drag:true,pan:true,touch:at};
  return true;
}
canvas.onpointerup=e=>{
  if(endPinch(e.pointerId)) return;
  if(!gesture || gesture.id!==e.pointerId) return;
  const g=gesture;
  gesture=null;
  if (g.before) {
    if(items().length!==g.before.items.length) commit(g.before);
  } else if (g.deploy) {
    if(!g.drag) controls?.tap(g.at);
  } else if (g.pan) {
    if (!g.drag && tool==="select" && !trial) setTool("select");
  } else if(choice && ghost) place(ghost);
  else if(g.drag && ghost && g.pick>=0) {
    if(canPlace(ghost,g.pick)) {
      const before=snapshot();
      items()[g.pick]=ghost;
      commit(before);
    } else reportError("taken");
  }
  ghost=null;
  drawSoon();
};
canvas.onlostpointercapture=canvas.onpointercancel=e=>{
  if(endPinch(e.pointerId)) return;
  if(gesture?.id!==e.pointerId) return;
  if(gesture.before) board().items=gesture.before.items;
  gesture=null; ghost=null; drawSoon();
};
canvas.onpointerleave=()=>{ if(!gesture && ghost) { ghost=null; drawSoon(); } };
canvas.ondragover=e=>{
  if(!choice || overview || motion) return;
  e.preventDefault();
  const at=cursor(e);
  ghost=at.inside && at.i===index?brush(at):null;
  drawSoon();
};
canvas.ondrop=e=>{
  e.preventDefault();
  if(choice && ghost) place(ghost);
};
canvas.onwheel=e=>{
  e.preventDefault();
  const {px,py}=cursor(e);
  zoom(Math.exp(-Math.sign(e.deltaY)*.18),px,py);
};
canvas.oncontextmenu=e=>{ e.preventDefault(); if(!gesture && !trial) setTool("select"); };

// Playtests
let controls, editorView, pendingTrial=0;
function stopTrial() {
  pendingTrial++;
  controls?.close();
  controls=null;
  trial=null;
  updateModeLinks();
  $("stagebar").hidden=$("dock").hidden=$("tools").hidden=false;
  index=editorView.index;
  overview=editorView.overview;
  refreshPalette();
  fitView(); update();
  $("play").focus({preventScroll:true});
}
async function play(requested="", startBoard) {
  if(doc.kind!=="home") {
    const currentProject=doc, request=++pendingTrial;
    message(t("preparing_village"),false,true);
    $("play").disabled=true;
    try {
      const data=await loadTrialData(doc.kind);
      if(request!==pendingTrial || currentProject!==doc) return;
      editorView={index,overview};
      $("stagebar").hidden=$("dock").hidden=$("tools").hidden=true;
      const initial=Number.isInteger(startBoard) && doc.boards[startBoard] ? startBoard : doc.kind==="builder"?0:index;
      controls=openTrial({source:doc,palette,initial,names:doc.boards.map((_,i)=>boardName(i)),
        districtDetail:activePlan?.district ? activePlan.detail : null,
        terrainFor,data,requested,draw:drawSoon,exit:stopTrial,notify:toast,
        install(next,i) {
          const first=!trial;
          trial=next;
          if(first) updateModeLinks();
          if(first || index!==i) {
            switchBoard(i,!first);
            if(first) fitView();
          }
          drawSoon();
        }});
    } catch(error) {
      console.error(error);
      if(trial) stopTrial();
      toast(error.message===t("trial_upgrade")?error.message:t("editor_load_failed"),true);
    } finally {
      $("play").disabled=false;
      message("");
    }
    return;
  }
  try {
    sessionStorage.setItem(TRANSFER,JSON.stringify(doc));
    location.assign("/?lang="+language+"&village=editor"+(savedId?"&saved="+encodeURIComponent(savedId):""));
  } catch { reportError("storage"); }
}

function actions() {
  $("play-current").onclick=e=>{
    if(e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    if(!trial) play();
  };
  $("mode-villages").onclick=e=>{
    if(e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    if(trial) stopTrial();
  };
  $("type").onchange=()=>{
    const kind=$("type").value;
    if(controls && !controls.resetAllowed()) { $("type").value=doc.kind; refreshVillagePicker(); return; }
    if(activePlan && kind!=="home") {
      const target=new URLSearchParams({type:kind,lang:language,plan:"latest"});
      if(trial) target.set("play","1");
      location.assign("/village-editor?"+target);
      return;
    }
    if(!trial) { openMode(kind); return; }
    if(kind==="home") { location.assign("/?lang="+language); return; }
    stopTrial();
    openMode(kind);
    play();
  };
  $("name").oninput=()=>{
    if($("name").value.trim()) { doc.name=$("name").value.trim(); changed(); }
  };
  $("name").onblur=()=>{ $("name").value=doc.name; };
  $("new").onclick=()=>{ if(trial) stopTrial(); newDialog(); };
  $("new-types").onchange=()=>configureStarter(true);
  $("new-start").onchange=()=>configureStarter(false,true);
  $("new-level").onchange=()=>{ levelChosen=true; $("preview-board").value=0; configureStarter(); };
  $("new-camps").onchange=()=>{
    campsChosen=true;
    $("preview-board").value=$("new-camps").value==="reinforcement"?1:0;
    configureStarter();
  };
  $("preview-board").onchange=()=>configureStarter();
  $("new-form").onsubmit=e=>{
    e.preventDefault();
    if(!mayReplace(starter.kind)) return;
    const project={...starter,name:$("new-name").value.trim()};
    const active=Number($("preview-board").value);
    $("new-project").close();
    mount(project,active,null,true);
  };
  for (const button of document.querySelectorAll("[data-close]")) button.onclick=()=>button.closest("dialog").close();
  $("catalogue").onclick=$("editor-catalogue").onclick=$("trial-catalogue").onclick=
    ()=>browseCatalogue(doc.kind,activePlan?.id);
  for(const [id,delta] of [["plan-prev",-1],["plan-next",1]]) {
    $(id).onclick=()=>{
      const entry=collection[collection.indexOf(activePlan)+delta];
      if(entry) switchPlan(entry,collection);
    };
  }
  $("library").onclick=library;
  $("save").onclick=save;
  $("export").onclick=()=>exportProject(trial?.project??doc);
  $("search").oninput=()=>{ refreshPalette(); $("palette").scrollTo(0,0); };
  $("prev").onclick=()=>switchBoard(overview?0:index-1);
  $("next").onclick=()=>switchBoard(overview?1:index+1);
  $("board-select").onchange=e=>{
    if(e.target.value==="both") setOverview(true);
    else switchBoard(Number(e.target.value));
  };
  $("overview").onclick=()=>setOverview(!overview);
  $("perspective").onclick=()=>{ plan=!plan; fitView(); update(); };
  $("grid").onclick=()=>{ grid=!grid; update(); };
  document.addEventListener("playground-grid",e=>{ grid=e.detail;update(); });
  document.addEventListener("playground-labels",drawSoon);
  $("plus").onclick=()=>zoom(1.3);
  $("minus").onclick=()=>zoom(1/1.3);
  $("center").onclick=()=>fitView(true);
  $("undo").onclick=()=>restore(undo,redo);
  $("redo").onclick=()=>restore(redo,undo);
  $("clear").onclick=()=>{
    if(!confirm(text("erase_confirm"))) return;
    const before=snapshot();
    board().items=items().filter(p=>palette[p.key].group==="hall");
    setTool("select");
    commit(before);
  };
  $("cancel").onclick=()=>setTool("select");
  for(const id of ["select","move","erase"]) $(id).onclick=()=>{
    if(overview) setOverview(false);
    setTool(id);
  };
  $("wall").onclick=()=>choose("Wall");
  $("copy").onclick=()=>choose(current().key,current().level,current().mode);
  $("remove").onclick=()=>removeItem(selected);
  function editItem(change) {
    if(choice) { choice={...choice,...change}; update(); }
    else {
      const before=snapshot();
      items()[selected]={...current(),...change};
      commit(before);
    }
  }
  $("level").onchange=()=>editItem({level:Number($("level").value)});
  $("item-mode").onchange=()=>editItem({mode:$("item-mode").value});
  $("play").onclick=()=>play();
  document.addEventListener("keydown",e=>{
    if(e.target.matches("input,select,textarea") || document.querySelector("dialog[open]") || trial || gesture) return;
    if(e.ctrlKey || e.metaKey) {
      const key=e.key.toLowerCase();
      if(!["s","z","y"].includes(key)) return;
      e.preventDefault();
      if(key==="s") save();
      else if(key==="y" || e.shiftKey) restore(redo,undo);
      else restore(undo,redo);
    } else if(e.key==="Escape") setTool("select");
    else if(e.key==="Delete" && selected>=0) removeItem(selected);
    else if(e.key==="ArrowLeft") $("prev").click();
    else if(e.key==="ArrowRight") $("next").click();
  });
}

async function start() {
  try {
    const [response,plans]=await Promise.all([api("/api/village-catalogue"),plansFor("capital").catch(()=>[])]);
    if(!response.ok) throw Error();
    catalogue=await response.json();
    catalogue.districtObstacles={};
    for(const {project} of plans) {
      const [district]=project.boards;
      catalogue.districtObstacles[district.id]??=district.obstacles;
    }
    refreshVillagePicker=setupVillagePicker(catalogue);
    resize();
    new ResizeObserver(resize).observe(canvas);
    const kind=KINDS.includes(query.get("type"))?query.get("type"):"home";
    let incoming;
    if(query.has("import")) {
      try {
        incoming=readProject(JSON.parse(sessionStorage.getItem(TRANSFER)),catalogue);
        // Returning from a Home test should resume its draft, including the saved record ID.
        const draftDoc=JSON.parse(localStorage.getItem(EDITOR_DRAFT+kind))?.doc;
        if(draftDoc && JSON.stringify(incoming)===JSON.stringify(readProject(draftDoc,catalogue))) incoming=null;
      }
      catch { reportError("invalid"); }
    }
    const id=query.get("saved"), requested=query.get("plan");
    const dialog=query.get("dialog"), legacy=query.get("collection");
    let startTrialRequested=query.get("play")==="1" && kind!=="home" && (!dialog || dialog==="catalogue");
    let entry;
    if(requested && kind!=="home" && !id && !incoming) {
      try {
        collection=await plansFor(kind);
        entry=requested==="latest"?collection[0]:collection.find(item=>item.id===requested);
        if(!entry) reportError("invalid");
      } catch { reportError("plan_failure"); }
    }
    if(entry) mount(entry.project,Number(query.get("board")),null,false,false,entry);
    else if(id) {
      const record=JSON.parse(localStorage.getItem(savePrefix+id));
      if(record?.doc.kind===kind && mayReplace(kind)) {
        mount(record.doc,record.index,id,false,record.overview);
      } else {
        startTrialRequested=false;
        openMode(kind);
        if(record?.doc.kind!==kind) reportError("invalid");
      }
    } else if(incoming && mayReplace(incoming.kind)) mount(incoming,0,null,true);
    else openMode(kind);
    actions();
    if(startTrialRequested) await play(query.get("army"),query.has("board")?Number(query.get("board")):undefined);
    if(dialog==="new") newDialog();
    if(dialog==="catalogue") browseCatalogue(doc.kind,activePlan?.id);
    if(dialog==="library") {
      if(legacy==="builder" || legacy==="capital") browseCatalogue(legacy);
      else library();
    }
  } catch(error) {
    console.error(error);
    $("toast").textContent=text("error");
    $("toast").hidden=false;
  } finally { message(""); }
}
start();
