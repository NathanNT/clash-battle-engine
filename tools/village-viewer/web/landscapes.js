// The scenery is visual only. Keep the simulation grid and its input surface unchanged.
export function sceneFor(choice, kind, index) {
  return choice === "auto" ? (kind === "builder" && index === 1 ? "cave" : kind) : choice;
}

export function frameTransform(x, y, span) {
  // The exported frame is twice as wide as the diamond, with 4:3 projection.
  return `translate(${x-span}px, ${y-span*.75}px) scale(${span/512})`;
}

let art, layer, choice;
let view = {kind:"home", index:0, x:0, y:0, span:0, plan:false, gap:0};

const surfaces = {
  builder:{tiles:["#699877","#618f71"], rim:["#7ba882","#749e7c"], edge:"#b5da99", grid:"#21382b77"},
  cave:{tiles:["#7485a0","#697e97"], rim:["#8195b0","#788eaa"], edge:"#aac9eb", grid:"#23385983", stone:true},
  war:{tiles:["#b5a260","#ac995a"], rim:["#c6af6b","#bba463"], edge:"#e7c886", grid:"#5b401b66"},
};

export function groundStyle(kind, index) {
  const scene = sceneFor(choice, kind, index);
  return art?.[scene] ? surfaces[scene] : undefined;
}

export function positionLandscape(kind, index, x, y, span, plan, gap=0) {
  if (view.kind === kind && view.index === index && view.x === x && view.y === y &&
      view.span === span && view.plan === plan && view.gap === gap) return;
  view = {kind, index, x, y, span, plan, gap};
  refresh();
}

export function selectLandscape(name) {
  if (choice === name) return;
  choice = name;
  refresh();
  if (art) document.dispatchEvent(new Event("playground-surface"));
}

export function installLandscapes(stage, assets) {
  art = assets.scenes;
  const root = document.documentElement;
  for (const [name, asset] of Object.entries(art)) root.style.setProperty("--scene-"+name, "url("+asset.detail+")");
  for (const [name, url] of Object.entries(assets.themes)) root.style.setProperty("--emblem-"+name, "url("+url+")");
  const controls = Object.entries(assets.controls ?? {});
  for (const [name, url] of controls) root.style.setProperty("--clash-"+name, "url("+url+")");
  root.toggleAttribute("data-clash-art", controls.length > 0);
  if (stage) {
    layer = document.createElement("div");
    layer.id = "village-background";
    layer.setAttribute("aria-hidden", "true");
    stage.prepend(layer);
  }
  refresh();
  document.dispatchEvent(new Event("playground-surface"));
}

function refresh() {
  if (!art) return;
  const {kind, index, x, y, span, plan, gap} = view;
  const active = sceneFor(choice, kind, index);
  const root = document.documentElement;
  const detail = art[active] ? "var(--scene-"+active+")" : "none";
  if (root.style.getPropertyValue("--scene-preview") !== detail) root.style.setProperty("--scene-preview", detail);
  if (!layer) return;
  layer.hidden = !art[active] || !span;
  if (layer.hidden) return;
  // Plan view has square cells. Keep the soft backdrop but hide the isometric frame.
  const count = plan ? 0 : gap ? 2 : 1;
  while (layer.childElementCount > count) layer.lastChild.remove();
  for (let i=0; i<count; i++) {
    const scene = sceneFor(choice, kind, gap ? i : index);
    let frame = layer.children[i];
    if (!frame) {
      frame = new Image();
      frame.alt = "";
      frame.draggable = false;
      frame.decoding = "async";
      frame.onerror = () => { frame.hidden = true; };
      layer.append(frame);
    }
    const source = art[scene]?.frame;
    if (!source) {
      frame.removeAttribute("src");
      frame.hidden = true;
      continue;
    }
    if (frame.getAttribute("src") !== source) {
      frame.hidden = false;
      frame.src = source;
    }
    frame.style.transform = frameTransform(x+(i-index)*gap, y, span);
  }
}
