import {locale,t} from "./i18n.js";
import {SIZE, SAVE_PREFIX as savePrefix, readProject} from "./village-model.js";
import {preview, paintBoard} from "./village-art.js";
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
function previewSave(art,project,boardIndex,catalogue) {
  const {kind,boards}=project;
  const active=Number.isInteger(boardIndex) && boards[boardIndex] ? boardIndex : 0;
  const items=boards[active].items, palette=catalogue.modes[kind], size=SIZE[kind];
  if(items.length===1 && !boards[active].terrain) {
    preview(art,palette[items[0].key],items[0].level);
    return;
  }
  art.width=240;
  art.height=196;
  let pending=false;
  function redraw() {
    if(pending) return;
    pending=true;
    requestAnimationFrame(()=>{
      pending=false;
      if(!art.isConnected || !$("saves").open) return;
      const c=art.getContext("2d");
      c.resetTransform();
      c.clearRect(0,0,art.width,art.height);
      c.translate(120,98);
      c.scale(115/size,115/size);
      paintBoard(c,{size,kind,index:active,palette,items,terrain:boards[active].terrain ? districtTerrain(catalogue,boards[active].id) : null,top:false,grid:false,redraw});
    });
  }
  previews.set(art,redraw);
  visiblePreviews.observe(art);
}
export function setupLibrary({openProject, onDelete, reportError, getCatalogue, newProject, importFile}) {
  $("saves").onclose=()=>{
    if($("saves").open) return;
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
  return async function library() {
    let catalogue;
    try { catalogue=await getCatalogue(); }
    catch { reportError("error"); return; }
    visiblePreviews.disconnect();
    const list=$("saves-list");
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
  };
}
