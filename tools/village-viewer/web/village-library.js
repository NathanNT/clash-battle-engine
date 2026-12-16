import {api,language,locale,t} from "./i18n.js";
import {label} from "./village-labels.js";
import {boardSize, SAVE_PREFIX as savePrefix, readProject} from "./village-model.js";
import {preview, paintBoard, previewSize} from "./village-art.js";
import {districtTerrain} from "./village-terrain.js";

const $=id=>document.getElementById(id);
const text=(key,values)=>t("ve_"+key,values);
const placements=count=>t(count===1?"one_placement":"placements",{count});
const normalized=s=>s.normalize("NFD").replace(/\p{Diacritic}/gu,"").toLowerCase();
function el(tag,value) {
  const node=document.createElement(tag);
  if(value!==undefined) node.textContent=value;
  return node;
}

export function showSource(source) {
  const root=$("village-source");
  if(root.dataset.source===source) return;
  root.dataset.source=source;
  $("catalogue").setAttribute("aria-pressed",String(source==="catalogue"));
  $("library").setAttribute("aria-pressed",String(source==="library"));
  $("origin-label").hidden=["catalogue","library"].includes(source);
  $("origin-label").textContent=source==="catalogue" || source==="library" ? "" : text(source);
}

function filterSaves() {
  const query=normalized($("find-saved").value.trim());
  const rows=$("saves-list").children;
  for (const row of rows) row.hidden=!row.dataset.search.includes(query);
  $("no-saves").hidden=Array.from(rows).some(row=>!row.hidden);
  $("no-saves").textContent=text(rows.length?"no_saves_match":"none");
}
// Draw only when a save enters the list. Reuse the board renderer and its sprite cache.
const previews=new WeakMap();
const visiblePreviews=new IntersectionObserver(entries=>{
  for(const entry of entries) if(entry.isIntersecting) {
    visiblePreviews.unobserve(entry.target);
    previews.get(entry.target)?.();
  }
});
function previewSave(art,project,boardIndex,catalogue,visible=false) {
  const {kind,boards}=project;
  const active=Number.isInteger(boardIndex) && boards[boardIndex] ? boardIndex : 0;
  const items=boards[active].items, palette=catalogue.modes[kind], size=boardSize(project);
  if(items.length===1 && !boards[active].terrain) {
    preview(art,palette[items[0].key],items[0].level);
    return;
  }
  art.width=480;
  art.height=392;
  let pending=false;
  function redraw() {
    if(pending) return;
    pending=true;
    requestAnimationFrame(()=>{
      pending=false;
      if(!art.isConnected || !art.closest("dialog[open]")) return;
      const c=art.getContext("2d");
      c.resetTransform();
      c.clearRect(0,0,art.width,art.height);
      c.translate(240,196);
      const zoom=228/previewSize(size,kind);
      c.scale(zoom,zoom);
      const {id,terrain,obstacles}=boards[active];
      paintBoard(c,{size,kind,index:active,palette,items,thumbnail:true,
        terrain:terrain ? districtTerrain(catalogue,id,obstacles) : null,top:false,grid:false,redraw});
    });
  }
  if(visible) redraw();
  else {
    previews.set(art,redraw);
    visiblePreviews.observe(art);
  }
}
export function setupLibrary({openProject, onDelete, reportError, getCatalogue, newProject, importFile}) {
  const list=$("saves-list");
  let request=0;
  $("saves").onclose=()=>{
    if($("saves").open) return;
    request++;
    visiblePreviews.disconnect();
    $("saves-list").replaceChildren();
  };
  $("saves").querySelector("[data-close]").onclick=()=>$("saves").close();
  $("import").onclick=()=>$("file").click();
  $("file").onchange=()=>{
    $("saves").close();
    importFile($("file").files[0]);
    $("file").value="";
  };
  $("find-saved").oninput=filterSaves;
  $("create-from-library").onclick=()=>{ $("saves").close(); newProject(); };
  $("save-here").onclick=()=>{ $("saves").close(); $("save").click(); };
  async function library() {
    $("save-here").hidden=!$("save") || $("save").disabled || $("save").hidden;
    const token=++request;
    let catalogue;
    try { catalogue=await getCatalogue(); }
    catch { reportError("error"); return; }
    if(token!==request) return;
    visiblePreviews.disconnect();
    list.replaceChildren();
    const entries=[];
    try {
      for(let i=0;i<localStorage.length;i++) {
        const key=localStorage.key(i);
        if(!key.startsWith(savePrefix)) continue;
        try {
          const d=JSON.parse(localStorage.getItem(key));
          entries.push({...d,doc:readProject(d.doc,catalogue),key});
        } catch { reportError("invalid"); }
      }
    } catch { reportError("storage"); }
    const formatter=new Intl.DateTimeFormat(locale,{dateStyle:"medium",timeStyle:"short"});
    for(const {doc:project,index:i,key,overview:both,time} of entries.sort((a,b)=>b.time-a.time)) {
      const row=el("div"),open=el("button"),remove=el("button","×"),copy=el("button",text("duplicate"));
      row.className="save-entry";
      row.dataset.search=normalized(project.name+" "+text(project.kind));
      const art=el("canvas");
      previewSave(art,project,i,catalogue);
      open.append(art);
      open.append(el("span",project.name),el("small",text(project.kind)+" · "+
        placements(project.boards.reduce((sum,b)=>sum+b.items.length,0))));
      if(Number.isFinite(time) && Math.abs(time)<=8.64e15) {
        const stamp=el("small",formatter.format(time));
        stamp.title=text("saved_date",{date:stamp.textContent});
        open.append(stamp);
      }
      const id=key.slice(savePrefix.length);
      open.onclick=()=>{
        if(openProject(project,i,id,both)!==false) $("saves").close();
      };
      copy.setAttribute("aria-label",text("duplicate")+" "+project.name);
      copy.onclick=()=>{
        const name=text("copy_name",{name:project.name}).slice(0,64);
        if(openProject({...project,name},i,null,both)!==false) $("saves").close();
      };
      remove.setAttribute("aria-label",text("remove")+" "+project.name);
      remove.title=remove.getAttribute("aria-label");
      remove.onclick=()=>{
        if(!confirm(text("delete_confirm"))) return;
        localStorage.removeItem(key);
        onDelete(id);
        library();
      };
      row.append(open,copy,remove); list.append(row);
    }
    $("find-saved").hidden=entries.length<2;
    if(!$("saves").open || $("find-saved").hidden) $("find-saved").value="";
    filterSaves();
    if(!$("saves").open) $("saves").showModal();
  }
  return library;
}

// Kept separate from saved projects. Browsing never writes to localStorage.
let publicPlans;
export async function plansFor(kind) {
  if(!publicPlans) {
    publicPlans=api("/public-plans.json").then(response=>{
      if(!response.ok) throw Error("plans");
      return response.json();
    }).then(entries=>entries.map(({project,source,level,number})=>{
      const district=project.kind==="capital" ? project.boards[0].id : null;
      const hall=district ? text("district_plan",{level,name:label(district,language)}) : text("builder_plan",{level});
      const name=hall+" · "+text("plan_number",{n:number});
      const prefix=district && district!=="CapitalPeakDistrict" ? district.replace(/District$/,"").toLowerCase()+"-" : "";
      const detail=t("level")+" "+level+" · "+text("plan_number",{n:number});
      return {id:prefix+level+"-"+number,level,detail,district,source,project:{...project,name}};
    })).catch(error=>{ publicPlans=null; throw error; });
  }
  const rows=(await publicPlans).filter(entry=>entry.project.kind===kind).sort((a,b)=>b.level-a.level);
  if(kind!=="capital") return rows;
  // Lead with one layout per district. Keep Peak's existing deep links intact.
  const featured=new Map(), rest=[];
  for(const row of rows) {
    if(featured.has(row.district)) rest.push(row);
    else featured.set(row.district,row);
  }
  return [...featured.values(),...rest];
}

export function layoutStats({ rating, votes, viewsDisplay } = {}) {
  const views = locale === "fr-FR" ? viewsDisplay?.replace(".", ",").replace(/K$/, " k") : viewsDisplay;
  return {
    rating: rating?.toLocaleString(locale, { maximumFractionDigits: 2 }),
    votes: votes === undefined ? "" : t(votes === 1 ? "layout_one_vote" : "layout_votes", { count: votes.toLocaleString(locale) }),
    views: views ? t("layout_views", { count: views }) : "",
  };
}

function layoutSortValue({ source = {} }, field) {
  if (field !== "views") return source[field] ?? -1;
  const views = /^(\d+(?:\.\d+)?)\s*([KM])?$/i.exec(source.viewsDisplay?.trim() ?? "");
  if (!views) return -1;
  const unit = { K: 1_000, M: 1_000_000 }[views[2]?.toUpperCase()] ?? 1;
  return Math.round(Number(views[1]) * unit);
}

// Keep the cards in exactly the same order as the previous / next controls.
export function orderedHomePlans(entries,th,field="views") {
  const collator=new Intl.Collator(locale,{numeric:true});
  return entries.filter(row=>row.th===th).sort((a,b)=>
    layoutSortValue(b,field)-layoutSortValue(a,field) || collator.compare(a.name,b.name));
}

// A single Home level can have hundreds of plans. Keep only the visible
// canvases and cancel any pending placement reads when scrolling past them.
function homeThumbnails(list,catalogue) {
  const active=new Map();
  const artCatalogue={modes:{home:{...catalogue.modes.home,...catalogue.previewOnly}}};
  async function load(picture,id,signal) {
    try {
      const response=await api("/api/layout-preview?layout="+encodeURIComponent(id),{signal});
      if(!response.ok) throw Error("layout-preview");
      const items=await response.json();
      if(signal.aborted) return;
      const art=el("canvas");
      picture.prepend(art);
      previewSave(art,{kind:"home",boards:[{id:"home",items}]},0,artCatalogue,true);
    } catch {
      if(signal.aborted) return;
      const error=el("span",text("preview_failure"));
      error.className="preview-error";
      picture.prepend(error);
    }
  }
  const observer=new IntersectionObserver(changes=>{
    for(const {target:picture,isIntersecting} of changes) {
      if(isIntersecting && !active.has(picture)) {
        const controller=new AbortController();
        active.set(picture,controller);
        load(picture,picture.parentElement.dataset.layout,controller.signal);
      } else if(!isIntersecting && active.has(picture)) {
        active.get(picture).abort();
        active.delete(picture);
        picture.querySelector("canvas,.preview-error")?.remove();
      }
    }
  },{root:list,rootMargin:"100px 0px"});
  return {
    observe:picture=>observer.observe(picture),
    disconnect() {
      observer.disconnect();
      for(const controller of active.values()) controller.abort();
      active.clear();
    },
  };
}

export function setupCatalogue({getCatalogue,getHomePlans,onSort,openHome,openPlan,resume}) {
  const dialog=$("plan-catalogue"), list=$("catalogue-list"), levels=$("plan-level");
  const search=$("find-plan"), sortBy=$("layout-sort");
  try { sortBy.value=localStorage.getItem("playground.sort")??"views"; } catch {}
  if(!sortBy.value) sortBy.value="views";
  sortBy.onchange=()=>{
    try { localStorage.setItem("playground.sort",sortBy.value); } catch {}
    onSort?.();
    levels.onchange?.();
    list.scrollTop=0;
  };
  const districts=$("plan-district");
  let lastDistrict="";
  const tabs=[...$("catalogue-kinds").querySelectorAll("[data-collection]")];
  const lastLevel={};
  let homeCache;
  let thumbnails;
  let request=0;
  let current;
  function clearList() {
    visiblePreviews.disconnect();
    thumbnails?.disconnect();
    thumbnails=null;
    list.replaceChildren();
  }
  async function homePlans() {
    const rows=getHomePlans?.();
    if(rows?.length) return rows;
    if(homeCache) return homeCache;
    const response=await api("/api/layouts");
    if(!response.ok) throw Error("layouts");
    homeCache=await response.json();
    return homeCache;
  }
  function select(action) {
    if(action()!==false) dialog.close();
  }
  function filterPlans() {
    const terms=normalized(search.value.trim()).split(/\s+/);
    let count=0;
    for(const row of list.children) {
      row.hidden=!!search.value && !terms.every(term=>row.dataset.search.includes(term));
      if(!row.hidden) count++;
    }
    $("no-plans").hidden=!search.value || count>0;
    $("plan-count").textContent=count===1?text("one_plan"):text("plan_count",{count});
    list.scrollTop=0;
  }
  search.oninput=filterPlans;
  function render(kind,entries,catalogue) {
    const home=kind==="home";
    clearList();
    lastLevel[kind]=levels.value;
    const sort=sortBy.value;
    if(home) thumbnails=homeThumbnails(list,catalogue);
    const plans=home ? orderedHomePlans(entries,Number(levels.value),sort)
      : entries.filter(p=>!levels.value || p.level===Number(levels.value));
    for(const entry of plans) {
      const row=el("button"), picture=el("span");
      picture.className="plan-art";
      row.append(picture);
      if(kind===current.kind && current.id===entry.id) row.setAttribute("aria-current","true");
      if(home) {
        row.className="home-plan";
        row.dataset.layout=entry.id;
        row.dataset.votes=entry.source?.votes??0;
        row.dataset.search=normalized([entry.name,entry.category,entry.tags].filter(Boolean).join(" "));
        const stats=layoutStats(entry.source);
        const rating=stats.rating && "★ "+stats.rating;
        const badge=[rating,sort && sort!=="rating" && stats[sort]].filter(Boolean).join(" · ");
        if(badge) picture.append(el("small",badge));
        row.title=[entry.name,entry.tags,rating,stats.votes,stats.views].filter(Boolean).join(" · ");
        row.append(el("strong",entry.name),el("small",entry.tags||entry.category));
        row.onclick=()=>select(()=>openHome(entry));
        thumbnails.observe(picture);
      } else {
        const doc=readProject(entry.project,catalogue);
        row.className="public-plan";
        const art=el("canvas");
        picture.append(art);
        if(doc.boards.length===2) picture.append(el("small",text("plan_stage_count")));
        const host=new URL(entry.source).hostname;
        if(entry.district) {
          row.title=doc.name+" · "+host;
          row.append(el("strong",label(entry.district,language)),el("small",entry.detail));
        } else row.append(el("strong",doc.name),el("small",host));
        row.onclick=()=>select(()=>openPlan(entry,entries));
        previewSave(art,doc,0,catalogue);
      }
      list.append(row);
    }
    filterPlans();
    list.querySelector('[aria-current="true"]:not([hidden])')?.scrollIntoView({block:"start"});
  }
  async function show(kind) {
    const token=++request, home=kind==="home", capital=kind==="capital";
    for(const tab of tabs) tab.setAttribute("aria-pressed",String(tab.dataset.collection===kind));
    clearList();
    list.dataset.kind=kind;
    search.hidden=!home;
    $("find-label").hidden=true;
    sortBy.hidden=true;
    search.disabled=true;
    search.value="";
    districts.hidden=!capital;
    districts.disabled=true;
    districts.replaceChildren();
    districts.onchange=null;
    $("no-plans").hidden=true;
    $("catalogue-note").hidden=home;
    $("catalogue-note").textContent=text(capital?"district_help":"plan_help");
    $("catalogue-return").hidden=!resume || home || current.kind!==kind || !current.id;
    levels.disabled=true;
    levels.replaceChildren();
    $("plan-count").textContent=text("plan_loading");
    if(!dialog.open) dialog.showModal();
    try {
      const [entries,catalogue]=await Promise.all([home?homePlans():plansFor(kind),getCatalogue()]);
      if(token!==request || !dialog.open) return;
      const selected=kind===current.kind && current.id && entries.find(p=>p.id===current.id);
      if(capital) {
        districts.add(new Option(text("all_districts"),""));
        for(const id of catalogue.districts) if(entries.some(p=>p.district===id))
          districts.add(new Option(label(id,language),id));
        districts.value=lastDistrict;
        districts.disabled=false;
        districts.onchange=()=>{
          lastDistrict=districts.value;
          populate("");
        };
      }
      function populate(preferred) {
        const rows=capital && districts.value ? entries.filter(p=>p.district===districts.value) : entries;
        const values=[...new Set(rows.map(p=>home?p.th:p.level))].sort((a,b)=>b-a);
        levels.replaceChildren();
        if(!home && values.length>1) levels.add(new Option(text("all_levels"),""));
        for(const level of values) levels.add(new Option(home?t("town_hall_short",{level}):level,level));
        if(values.includes(Number(preferred))) levels.value=String(preferred);
        levels.disabled=values.length<2;
        levels.onchange=()=>render(kind,rows,catalogue);
        render(kind,rows,catalogue);
      }
      $("find-label").hidden=sortBy.hidden=!home;
      search.disabled=false;
      const preferred=selected && lastLevel[kind] ? selected.level : lastLevel[kind];
      populate(home ? selected?.th ?? Number(lastLevel.home??18) : preferred);
    } catch {
      if(token!==request || !dialog.open) return;
      clearList();
      $("plan-count").textContent=text("plan_failure");
    }
  }
  for(const tab of tabs) tab.onclick=()=>show(tab.dataset.collection);
  $("catalogue-close").onclick=()=>dialog.close();
  $("catalogue-return").onclick=()=>select(resume);
  dialog.onclose=()=>{
    if(dialog.open) return;
    request++;
    levels.onchange=null;
    districts.onchange=null;
    clearList();
  };
  return (kind,id)=>{
    current={kind,id};
    return show(kind);
  };
}
