import {districtTerrain} from "./village-terrain.js";

// Coordinates are always measured from the first buildable tile, not the deployment rim.
export const FORMAT = "clash-playground-village";
export const KINDS = ["home", "builder", "capital"];
export const TRANSFER = "playground:editor:transfer";
export const EDITOR_DRAFT = "playground:editor:draft:";
export const SAVE_PREFIX = "playground:editor:save:";

export function saveProject(doc, {id = crypto.randomUUID(), index = 0, overview = false} = {}) {
  localStorage.setItem(SAVE_PREFIX+id, JSON.stringify({doc,index,overview,time:Date.now()}));
  return id;
}

export function exportProject(doc) {
  const link=document.createElement("a");
  link.download=doc.name+".json";
  link.href=URL.createObjectURL(new Blob([JSON.stringify(doc,null,2)],{type:"application/json"}));
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),1000);
}
// Keep the centred 28-tile working area for existing Builder Hall projects.
export const SIZE = {home: 44, builder: 28, capital: 50};

// Some public plans place traps across the entire 34-tile diamond.
// Keep the coordinate origin of legacy projects, and never trust arbitrary sizes.
export function boardSize(project) {
  return project.kind==="builder" && project.extended===true ? 34 : SIZE[project.kind];
}

export function boardIds(catalogue, kind) {
  if (kind === "capital") return catalogue.districts;
  return kind === "builder" ? ["builder", "outpost"] : ["home"];
}

export function hall(kind, index) {
  if (kind === "home") return "Town Hall";
  if (kind === "builder") return index ? "OTTOs Outpost" : "Builder Hall";
  return index ? "District Hall" : "Capital Hall";
}

export function allowed(palette, kind, index, key) {
  if (!Object.hasOwn(palette, key)) return false;
  const {group, stage} = palette[key];
  if (group === "hall") return key === hall(kind, index);
  return !stage || stage === index + 1;
}

export function itemAt(items, palette, x, y) {
  return items.findIndex(p => x >= p.x && x < p.x + palette[p.key].w &&
    y >= p.y && y < p.y + palette[p.key].h);
}

export function fits(items, palette, size, item, skip = -1, terrain = null) {
  const {x, y, key} = item;
  const {w, h} = palette[key];
  return x >= 0 && y >= 0 && x + w <= size && y + h <= size &&
    (!terrain || terrain.canBuild(x,y,w,h)) &&
    !items.some((p, i) => i !== skip && p.x < x + w && x < p.x + palette[p.key].w &&
      p.y < y + h && y < p.y + palette[p.key].h);
}

// Reject the whole file if any board is invalid. No partial imports or trusted client dimensions.
export function readProject(value, catalogue) {
  const {format, version, kind, name, boards} = value ?? {};
  if (format !== FORMAT || version !== 1 || !KINDS.includes(kind) || typeof name !== "string" ||
      !name.trim() || name.length > 64 || !Array.isArray(boards)) throw Error("format");
  if(value.extended!==undefined && (kind!=="builder" || value.extended!==true)) throw Error("format");
  if(value.single!==undefined && (kind==="home" || value.single!==true)) throw Error("format");
  const allIds = boardIds(catalogue, kind);
  const district = value.single && kind==="capital" ? allIds.indexOf(boards[0]?.id) : 0;
  if(district<0) throw Error("board");
  const ids = value.single ? [allIds[district]] : allIds;
  if (boards.length !== ids.length) throw Error("boards");
  const palette = catalogue.modes[kind], size = boardSize(value);
  const clean = ids.map((id, i) => {
    const source = boards[i];
    if (source?.id !== id || !Array.isArray(source.items) || source.items.length > size ** 2) throw Error("board");
    const items = [];
    if(source.obstacles!==undefined && (kind!=="capital" || !Array.isArray(source.obstacles) ||
       source.obstacles.length>size*size)) throw Error("terrain");
    const obstacles=source.obstacles?.map(({type,x,y})=>({type,x,y}));
    const terrain = kind === "capital" ? districtTerrain(catalogue,id,obstacles) : null;
    let compatible = !!terrain;
    let halls = 0;
    for (const {key, x, y, level, mode} of source.items) {
      if (typeof key !== "string" || !allowed(palette, kind, i+district, key) ||
          ![level, x, y].every(Number.isInteger) || level < 1 || level > palette[key].hp.length ||
          !fits(items, palette, size, {key, x, y})) throw Error("placement");
      if (terrain && !terrain.canBuild(x,y,palette[key].w,palette[key].h)) {
        // Existing flat-board saves must remain editable without deleting placements.
        if (source.terrain || obstacles) throw Error("terrain");
        compatible = false;
      }
      if (palette[key].group === "hall") halls++;
      if (mode !== undefined && !palette[key].modes?.includes(mode)) throw Error("mode");
      items.push(mode === undefined ? {key,x,y,level} : {key,x,y,level,mode});
    }
    if (halls !== 1) throw Error("hall");
    if(obstacles) return {id,items,terrain:1,obstacles};
    return compatible ? {id, items, terrain:1} : {id, items};
  });
  return {format, version, kind, name: name.trim(), boards: clean,
    ...(value.single?{single:true}:{}), ...(value.extended?{extended:true}:{})};
}

export function projectFromScene(scene, name) {
  const items = scene.objects.map(p => ({key:p.name, x:p.x - 3, y:p.y - 3, level:p.level ?? 1}));
  return {format: FORMAT, version: 1, kind: "home", name: name.slice(0, 64), boards: [{id:"home", items}]};
}

// A stroke fills skipped pointer samples as an unbroken grid path, even on touch screens.
export function stroke(from, to) {
  let {x, y} = from;
  const result = [{x, y}];
  while (x !== to.x || y !== to.y) {
    if (Math.abs(to.x - x) >= Math.abs(to.y - y)) x += Math.sign(to.x - x);
    else y += Math.sign(to.y - y);
    result.push({x, y});
  }
  return result;
}

export function createProject(catalogue, kind, name, sample = false, {level, camps} = {}) {
  const palette = catalogue.modes[kind], size = SIZE[kind];
  if(camps !== undefined && (kind !== "builder" || !["none","army","reinforcement","both"].includes(camps))) {
    throw Error("camps");
  }
  const boards = boardIds(catalogue, kind).map((id, index) => {
    const items = [];
    // New projects inherit the measured terrain. Older files without an
    // obstacle list keep their original template and placement rules.
    const obstacles=kind==="capital" ? catalogue.districtObstacles?.[id] : undefined;
    const terrain = kind === "capital" ? districtTerrain(catalogue,id,obstacles) : null;
    const board = obstacles ? {id,items,obstacles} : {id,items};
    const c = size / 2;
    function put(key, dx, dy) {
      if (!allowed(palette, kind, index, key)) return;
      const d = palette[key];
      const p = {key, x: Math.floor(c + dx - d.w / 2), y: Math.floor(c + dy - d.h / 2),
        level: sample ? Math.max(1, Math.ceil(d.hp.length * 0.75)) : 1};
      if (fits(items, palette, size, p, -1, terrain)) items.push(p);
    }
    put(hall(kind, index), 0, 0);
    if(!items.length && terrain) {
      // A lake may occupy the centre of the district.
      for(let radius=1;radius<size && !items.length;radius++) {
        for(let dx=-radius;dx<=radius && !items.length;dx++) {
          const dy=radius-Math.abs(dx);
          put(hall(kind,index),dx,dy);
          if(!items.length && dy) put(hall(kind,index),dx,-dy);
        }
      }
    }
    if(index===0 && level!==undefined) items[0].level=level;
    if(camps==="both" || camps===(index===0 ? "army" : "reinforcement")) {
      const camp=index===0 ? "Army Camp" : "Reinforcement Camp";
      put(camp,0,4);
      if(!items.some(p=>p.key===camp)) throw Error("camp");
    }
    if (!sample) return board;
    const small = kind === "builder";
    const military = Object.keys(palette).filter(k => palette[k].group === "defense");
    const groups = kind === "capital"
      ? ["Player House", "Army Camp", "Spell Storage", "Wooden Cabin", "Super Wizard Barracks", "Small Hut"]
      : ["Gold Storage", "Elixir Storage", "Gold Mine", "Elixir Collector", "Barracks",
         camps===undefined ? "Army Camp" : "Gold Storage"];
    const trap = kind === "home" ? "Bomb" : "Mine";
    let j = index * 3;
    for (const [x, y] of [[-1,-1],[1,-1],[1,1],[-1,1]]) {
      const r = small ? 4 : 6;
      put(military[j++ % military.length], x*r, y*r);
      put(groups[j % groups.length], x * (small ? 9 : 12), y * r);
      put(military[j++ % military.length], x*r, y * (small ? 9 : 12));
      put(trap, x * (r + 2), y * 2);
      if (!small) {
        put(groups[(j+1) % groups.length], x*12, y*12);
        put(military[(j+3) % military.length], x*17, y*5);
        put(groups[(j+2) % groups.length], x*6, y*17);
        put(military[(j+1) % military.length], x*2, y*6);
      }
    }
    const r = small ? 7 : 9;
    for (let k = -r; k < r; k++) {
      if (k === 0 || k === -1) continue;
      for (const edge of [-r, r-1]) {
        put("Wall", k+.5, edge+.5);
        put("Wall", edge+.5, k+.5);
      }
    }
    return board;
  });
  return readProject({format:FORMAT, version:1, kind, name, boards}, catalogue);
}
