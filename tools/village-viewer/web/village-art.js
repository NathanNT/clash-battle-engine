import {placementBounds, wallPoses, isometricOrder, paintBase, makeLawnGrain, makeLawnTiles, markerColors, markerLabel} from "./village-depth.js";
import {label} from "./village-labels.js";
import {drawByDepth, troopLabel} from "./battle-actors.js";
import {muzzle} from "./battle-fx.js";
import {clipDirection, clipFrame} from "./battle-clips.js";
import {groundStyle} from "./landscapes.js";

// Use the same 24 × 18 half tile as the Home Village viewer.
const Y = .75;
// The paved diamond spans 34 pitches in the Builder overviews. Legacy
// projects use only its 28 central tiles, extended ones can use the rim.
export function visibleSize(size,kind,top=false) {
  return kind==="builder" && !top ? Math.max(size,34) : size;
}
// In thumbnails, include the surrounding lawn without changing the playable grid.
export function previewSize(size,kind) {
  return size+(kind==="capital"?8:6);
}
export function project(x, y, size, top) {
  return top ? [2*x - size, 2*y - size] : [x-y, (x+y-size)*Y];
}
export function unproject(x, y, size, top) {
  return top ? [(x+size)/2, (y+size)/2] : [(y/Y+size+x)/2, (y/Y+size-x)/2];
}

function oval(c, color, x, y, w, h=w) {
  c.fillStyle = color;
  c.beginPath();
  c.ellipse(x,y,w,h,0,0,Math.PI*2);
  c.fill();
}
function rect(c, color, x, y, w, h) {
  c.fillStyle = color;
  c.fillRect(x,y,w,h);
}

const groundPatterns = new Map();
const grass = {
  builder: ["#6e995c", "#679156"],
  outpost: ["#ac9c60", "#a29557"],
};
let grain;
const maskPaths=new WeakMap();
function drawDeployment(c,mask,size) {
  if(!maskPaths.has(mask)) {
    const fill=new Path2D(), border=new Path2D();
    for(let y=0;y<size;y++) {
      let start=-1;
      for(let x=0;x<size;x++) {
        const i=y*size+x;
        if(!mask[i]) continue;
        if(start===-1) start=x;
        if(!x || !mask[i-1]) {border.moveTo(x,y);border.lineTo(x,y+1);}
        if(x===size-1 || !mask[i+1]) {
          fill.rect(start,y,x+1-start,1); start=-1;
          border.moveTo(x+1,y);border.lineTo(x+1,y+1);
        }
        if(!mask[i-size]) {border.moveTo(x,y);border.lineTo(x+1,y);}
        if(!mask[i+size]) {border.moveTo(x,y+1);border.lineTo(x+1,y+1);}
      }
    }
    const outside=new Path2D();
    outside.rect(0,0,size,size);
    outside.addPath(fill);
    maskPaths.set(mask,{fill,border,outside});
  }
  const {fill,border,outside}=maskPaths.get(mask);
  c.fillStyle="#7a342023";c.fill(outside,"evenodd");
  c.fillStyle="#91ff5a62";c.fill(fill);
  c.lineWidth=.30;c.strokeStyle="#532722b0";c.stroke(border);
  c.lineWidth=.14;c.strokeStyle="#ffab80";c.stroke(border);
}
function ground(c, size, theme, top, grid, trial, terrain, redraw, surface, thumbnail) {
  const corners = [[0,0],[size,0],[size,size],[0,size]].map(([i,j])=>{
    const [x,y]=project(i,j,size,top);
    return {x,y};
  });
  const units=24;
  c.save();
  if (!top) {
    const side=thumbnail?previewSize(size,theme):visibleSize(size,theme==="outpost"?"builder":theme);
    const outer=side===size?corners:corners.map(p=>({x:p.x*side/size,y:p.y*side/size}));
    paintBase(c,outer,Y,surface?.stone);
    if(side!==size) {
      c.beginPath();
      for(const p of outer) c.lineTo(p.x,p.y);
      c.closePath();
      if(thumbnail) {
        const colors=surface?.rim ?? (theme==="capital"?["#839f50","#7e994c"]:undefined);
        const key="rim:"+colors;
        if(!groundPatterns.has(key)) groundPatterns.set(key,makeLawnTiles(c,true,2*units,{x:units,y:units*Y},colors));
        c.scale(1/units,1/units);
        c.fillStyle=groundPatterns.get(key);
      } else c.fillStyle=theme==="outpost"?"#344962":"#26534a";
      c.fill();
      if(thumbnail) c.scale(units,units);
    }
  }
  c.scale(1/units,1/units);
  const colors=surface?.tiles ?? grass[theme];
  const id=colors+":"+top;
  if(!groundPatterns.has(id)) {
    const half=top ? null : {x:units,y:units*Y};
    groundPatterns.set(id,makeLawnTiles(c,false,2*units,half,colors));
  }
  c.beginPath();
  for(const p of corners) c.lineTo(p.x*units,p.y*units);
  c.closePath();
  c.fillStyle=groundPatterns.get(id);
  c.fill();
  grain ??= makeLawnGrain(c);
  c.fillStyle=grain;
  c.fill();
  c.strokeStyle=surface?.edge ?? "#d9e78f";
  c.lineWidth=1/c.getTransform().a;
  c.stroke();
  c.restore();

  c.save();
  if (top) c.transform(2,0,0,2,-size,-size);
  else c.transform(1,Y,-1,Y,0,-size*Y);
  if(trial?.showDeployment) {
    drawDeployment(c,trial.zone.reachable,size);
  } else if(terrain && !trial) {
    c.fillStyle="#ddff854a";
    c.fillRect(...terrain.deploy);
    c.lineWidth=.10;
    c.strokeStyle="#efffb898";
    c.strokeRect(...terrain.deploy);
  }
  if(grid) {
    c.strokeStyle=surface?.grid ?? "#40551c55"; c.lineWidth=.035; c.beginPath();
    for(let i=1;i<size;i++) {
      c.moveTo(i,0); c.lineTo(i,size);
      c.moveTo(0,i); c.lineTo(size,i);
    }
    c.stroke();
  }
  c.restore();
  if(terrain) paintTerrain(c,terrain,size,top,redraw);
}

// The water tile contains only the flat base colour. Draw continuous light
// across adjacent water squares, leaving the shore and bridge artwork clear.
function waterLight(c,terrain,size,top) {
  const mask=new Path2D(), shore=new Path2D();
  for(const p of terrain.objects) {
    if(!p.water || p.passable || p.type>23) continue;
    const {x,y}=p;
    const left=[12,16,19].includes(p.type), right=[14,17,18].includes(p.type);
    const back=[13,18,19].includes(p.type), front=[15,16,17].includes(p.type);
    const x0=x+(left ? .18 : 0), x1=x+1-(right ? .18 : 0);
    const y0=y+(back ? .18 : 0), y1=y+1-(front ? .18 : 0);
    mask.rect(x0,y0,x1-x0,y1-y0);
    for (const [edge,a,b,d,e] of [[left,x0,y0,x0,y1],[right,x1,y0,x1,y1],
        [back,x0,y0,x1,y0],[front,x0,y1,x1,y1]]) {
      if(edge) { shore.moveTo(a,b); shore.lineTo(d,e); }
    }
  }
  c.save();
  if(top) c.transform(2,0,0,2,-size,-size);
  else c.transform(1,Y,-1,Y,0,-size*Y);
  c.clip(mask);
  const light=c.createLinearGradient(0,0,size,size);
  for(let i=0;i<=10;i++) light.addColorStop(i/10,i%2 ? "#17b9c9ad" : "#19478a66");
  rect(c,light,0,0,size,size);
  c.lineJoin="round";
  for(const [width,color] of [[1.8,"#62e3ee30"],[.92,"#6ee9e94d"],[.18,"#c6fff592"]]) {
    c.lineWidth=width; c.strokeStyle=color; c.stroke(shore);
  }
  c.restore();
  for(const {x,y,water,passable,type} of terrain.objects) {
    if(!water || passable || type>23) continue;
    const seed=(x*371+y*43+x*y*13)%101;
    if(seed>30) continue;
    const [u,v]=project(x+.31+seed/85,y+.36+(seed%7)/20,size,top);
    oval(c,"#cefff982",u,v,.14+(seed%4)*.06,.044);
    if(seed%3===0) oval(c,"#bcfaff78",u+.21,v+.12,.12,.038);
  }
}

// Keep only the latest full-size terrain layer. Camera movement and each
// simulation tick reuse it without repainting hundreds of separate tiles.
let terrainLayer;
function paintTerrain(c,terrain,size,top,redraw) {
  const w=size+2,h=size*(top?1:Y)+2;
  if(terrainLayer?.terrain!==terrain || terrainLayer.top!==top) {
    // Avoid allocating full canvases on every frame during an image load.
    const tiles=new Map();
    for(const p of terrain.objects) if(!tiles.has(p.url)) tiles.set(p.url,sprite(p.url,redraw));
    if([...tiles.keys()].some(url=>images.get(url)?.pending)) {
      paintDistrictTiles(c,terrain,size,top,tiles);
      return;
    }
    const layer=document.createElement("canvas");
    layer.width=w*48; layer.height=h*48;
    const ctx=layer.getContext("2d");
    ctx.scale(24,24); ctx.translate(w,h);
    paintDistrictTiles(ctx,terrain,size,top,tiles);
    waterLight(ctx,terrain,size,top);
    terrainLayer={terrain,top,layer};
  }
  c.drawImage(terrainLayer.layer,-w,-h,2*w,2*h);
}

// District exports start at the back corner of a 56 × 42 diamond. Reproject
// flat tiles into board coordinates in plan view. Hills keep their silhouettes.
function paintDistrictTiles(c,terrain,size,top,tiles) {
  for(const p of terrain.objects) {
    const art=tiles.get(p.url);
    if(!art) {
      const color=p.passable?"#b28456":p.water?"#307ec8":"#858390";
      outline(c,p,p,size,top,color,color);
      continue;
    }
    const [x,y]=project(p.x,p.y,size,top);
    c.save();
    c.translate(x,y);
    if(top && !p.passable && !p.water) {
      const ratio=Math.min(2*p.w/art.width,2*p.h/art.height);
      const w=art.width*ratio,h=art.height*ratio;
      c.drawImage(art.pixels,p.w-w/2,p.h-h/2,w,h);
    } else {
      if(top) c.transform(1,-1,1/Y,1/Y,0,0);
      c.scale(1/28,1/28);
      c.drawImage(art.pixels,art.left-160,art.top-256);
    }
    c.restore();
  }
}

// The atlas contains transparent padding. Keep the cropped pixels and the original
// bounds so joined wall tiles can all use the same local origin.
const images = new Map();
function readSprite(image) {
  const full=document.createElement("canvas");
  const w=full.width=image.naturalWidth, h=full.height=image.naturalHeight;
  const c=full.getContext("2d",{willReadFrequently:true});
  c.drawImage(image,0,0);
  const bytes=c.getImageData(0,0,w,h).data;
  let left=w, top=h, right=0, bottom=0;
  for(let y=0;y<h;y++) for(let x=0;x<w;x++) {
    if(bytes[4*(y*w+x)+3]<25) continue;
    if(x<left) left=x;
    if(y<top) top=y;
    if(x>=right) right=x+1;
    if(y>=bottom) bottom=y+1;
  }
  if(left>=right || top>=bottom) throw Error("Empty placement artwork");
  const pixels=document.createElement("canvas");
  pixels.width=right-left; pixels.height=bottom-top;
  pixels.getContext("2d").drawImage(full,-left,-top);
  return {pixels,left,top,width:pixels.width,height:pixels.height,atlasWidth:w,atlasHeight:h};
}

function sprite(url,notify) {
  if(!url) return null;
  let record=images.get(url);
  if(!record) {
    const image=new Image();
    record={pending:new Set(),value:null};
    images.set(url,record);
    const finish=()=>{
      const callbacks=record.pending;
      record.pending=null;
      for(const callback of callbacks) callback();
    };
    image.onload=()=>{
      try { record.value=readSprite(image); }
      finally { finish(); }
    };
    image.onerror=finish;
    image.src=url;
  }
  if(notify) record.pending?.add(notify);
  return record.value;
}

export function preview(canvas,d,level=1,mode) {
  const url=d.modeImages?.[mode]?.[level-1] || d.images?.[level-1] || "";
  const key=url || d.group+":"+d.w+"x"+d.h;
  if(canvas.dataset.sprite===key) return;
  canvas.dataset.sprite=key;
  canvas.width=160; canvas.height=132;
  function paint() {
    if(canvas.dataset.sprite!==key) return;
    const art=sprite(url,paint);
    const c=canvas.getContext("2d");
    if(!art) {
      c.save();
      c.translate(80,76);
      c.scale(66,66);
      drawMarker(c,0,0,1,d.group,false);
      c.restore();
      return;
    }
    c.clearRect(0,0,160,132);
    const scale=Math.min(141/art.width,113/art.height);
    const w=art.width*scale,h=art.height*scale;
    c.imageSmoothingQuality="high";
    c.drawImage(art.pixels,(160-w)/2,(136-h)/2,w,h);
  }
  paint();
}

function drawMarker(c,x,y,u,group,top,name) {
  c.save();
  c.translate(x,y);
  c.scale(u*.93,u*.93);
  const h=top ? 0 : group==="wall" ? .33 : .24;
  const face=()=>{
    c.beginPath();
    if(top) c.roundRect(-1,-1,2,2,.15);
    else {
      c.moveTo(-1,0); c.lineTo(0,-Y); c.lineTo(1,0); c.lineTo(0,Y); c.closePath();
    }
    c.fill(); c.stroke();
  };
  c.lineWidth=.045;
  c.strokeStyle="#263b32";
  if(h) {
    c.fillStyle="#40554c"; face();
    c.translate(0,-h);
  }
  c.fillStyle=markerColors[group] ?? markerColors.other; face();
  if(name && group!=="wall" && c.getTransform().a>=13) {
    c.textAlign="center"; c.textBaseline="middle";
    c.fillStyle="#203032"; c.font='600 .48px "Source Sans 3", sans-serif';
    c.fillText(markerLabel(label(name,document.documentElement.lang)),0,0,1.22);
  }
  c.restore();
}

// Fixed editor viewports preserve a shared origin at the back corner of
// each footprint. Cropping transparent pixels must not resize the object.
export function atlasPlacement(art,span) {
  const large=art.atlasWidth===512 && art.atlasHeight===600;
  if(!large && !(art.atlasWidth===384 && art.atlasHeight===384)) return null;
  const units=28;
  return {dx:(art.left-art.atlasWidth/2)/units,dy:(art.top-(large?260:192))/units-span*Y,
          width:art.width/units,height:art.height/units};
}

function drawPlacement(c,art,x,y,u,key,group,top,wall,kind) {
  if(wall && !top) {
    const pitch=kind==="home"?24:28;
    c.drawImage(art.pixels,x+(wall.x+art.left)/pitch,y+(wall.y+art.top-20)/pitch,art.width/pitch,art.height/pitch);
    return;
  }
  if(!top && kind!=="home" && group!=="wall") {
    const pose=atlasPlacement(art,u);
    if(pose) {
      c.drawImage(art.pixels,x+pose.dx,y+pose.dy,pose.width,pose.height);
      return;
    }
  }
  const span=2*u;
  const bounds=placementBounds(key,group,span,art);
  const scale=span*(group==="trap" ? .72 : .90)/Math.max(art.width,art.height);
  const w=top?art.width*scale:bounds.width, h=top?art.height*scale:bounds.height;
  const base=top ? y+h/2 : y+bounds.base;
  if(group!=="wall") oval(c,"#17230e47",x,y+.08,u*.65,u*(top ? .58 : .43));
  c.drawImage(art.pixels,x-w/2,base-h,w,h);
}

function outline(c,p,d,size,top,fill,edge) {
  c.beginPath();
  for(const [x,y] of [[0,0],[d.w,0],[d.w,d.h],[0,d.h]]) c.lineTo(...project(p.x+x,p.y+y,size,top));
  c.closePath(); c.fillStyle=fill; c.fill(); c.strokeStyle=edge; c.lineWidth=.11; c.stroke();
}

// Use the same timeline lookup as the main village. Keep each sheet's ground
// anchor fixed across all frames, including oversized attack effects.
const atlases=new Map();
export function sheetPlacement(sheet,span,building) {
  const [left,upper,width,height]=sheet.rest??sheet.bounds;
  const [bx,by,bw,bh]=sheet.bounds;
  if(building?.group==="trap") {
    // The trigger starts with a tiny fuse. Fit all frames together and
    // keep the launch point attached to the occupied tile.
    return {cx:left+width/2,cy:upper+height/2,base:0,scale:Math.min(span*.9/bw,span*1.12/bh)};
  }
  if(building?.group==="rubble") {
    return {cx:bx+bw/2,cy:by+bh*.55,base:0,scale:Math.min(span*.91/bw,span*.72/bh)};
  }
  const [cx,cy]=!building && sheet.ground || [left+width/2,upper+height];
  const fit=building && placementBounds(building.key,building.group,span,{width,height});
  return {cx,cy,base:fit?.base??0,scale:fit?fit.width/width:span/Math.max(height,width*.72)};
}

// Unlike building turrets, the deployed cart's first pose points up on screen.
export function mortarFrame(sheet,dx,dy) {
  const angle=Math.atan2(dx-dy,-dx-dy);
  const pose=Math.round((angle/(2*Math.PI)+1)*sheet.original)%sheet.original;
  return sheet.timeline?.[pose]??pose;
}

function clip(c,pack,key,elapsed,redraw,x,y,span,building=null,flip=false,frameOverride) {
  const sheet=pack?.sheets?.[key];
  if(!sheet) return false;
  if(!atlases.has(key)) {
    const image=new Image();
    image.onload=redraw;
    image.src="/battle-clips/"+key+".png";
    atlases.set(key,image);
    if(atlases.size>96) atlases.delete(atlases.keys().next().value);
  }
  const image=atlases.get(key);
  if(!image.complete || !image.naturalWidth) return false;
  const frame=frameOverride??building?.frame??clipFrame(sheet,elapsed), {columns,w,h}=sheet;
  const {cx,cy,base,scale}=sheetPlacement(sheet,span,building);
  c.save();
  c.translate(x,y+base);
  c.scale(flip?-scale:scale,scale);
  c.drawImage(image,frame%columns*w,Math.floor(frame/columns)*h,w,h,-cx,-cy,w,h);
  c.restore();
  return true;
}

function ruins(c,trial,id,p,d,x,y,u,redraw) {
  const key=trial.clips?.buildings?.[id+"/rubble"];
  const sheet=trial.clips?.sheets?.[key];
  const seed=p.x*17+p.y*7;
  if(sheet && clip(c,trial.clips,key,0,redraw,x,y,2*u,{group:"rubble",frame:seed%sheet.frames})) return;
  // Keep debris visible while loading or when the optional pack is missing.
  c.save();
  c.translate(x,y);
  c.scale(u,u);
  for(let i=0;i<10;i++) {
    const a=seed+i*2.39, r=.14+.054*i;
    const dx=Math.cos(a)*r,dy=Math.sin(a)*r*.67;
    oval(c,"#3b3028a8",dx,dy+.05,.19,.09);
    oval(c,i%3?"#726351":"#a59073",dx,dy,.15,.09);
    rect(c,"#c4b598",dx-.08,dy-.06,.09,.03);
  }
  if(d.group!=="wall") {
    c.rotate(seed%2 ? .54 : -.54);
    rect(c,"#54301b",-.46,-.05,.95,.16);
    rect(c,"#b1804e",-.46,-.09,.95,.10);
  }
  c.restore();
}

export function scenery(trial,id,p,i,now,tick) {
  const {buildings,sheets}=trial.clips??{};
  if(!buildings) return null;
  const target=trial.targets[i], age=50*(tick-target.fired);
  const strike=buildings[id+"/impact"];
  if(strike && age>=0 && age<sheets[strike].original*1000/sheets[strike].fps) return {key:strike,elapsed:age};
  const art=buildings[id+(p.mode==="air"?"/aim/alt":"/aim")];
  if(art) {
    // Direction tables map one revolution in board coordinates. A turret
    // follows the target selected by combat, then scans when idle.
    const sheet=sheets[art];
    const angle=target.aim??(i*2.39+Math.sin(now/1450+i)*.86);
    const pose=Math.round((angle/(2*Math.PI)+1)*sheet.original)%sheet.original;
    return {key:art,frame:sheet.timeline?.[pose]??pose};
  }
  const key=buildings[id];
  if(!key) return null;
  if(p.key==="Capital Hall" && sheets[key].original===90) {
    // The roof opens once, then holds the battle idle pose.
    const sheet=sheets[key];
    const step=target.awake===undefined?0:Math.min(89,Math.floor((tick-target.awake)*sheet.fps/20));
    return {key,frame:sheet.timeline?.[step]??step};
  }
  return {key,elapsed:now+i*163};
}

function particles(c,trial,size,top) {
  for(const e of trial.events) {
    const category=e.kind==="shot"?"projectiles":e.kind==="lightning"?"spells":"effects";
    if(trial.layers?.[category]===false) continue;
    const p=(trial.tick+(trial.outro??0)-e.start)/(e.until-e.start);
    if(p>=1) continue;
    const [x,y]=project(e.x,e.y,size,top);
    if(e.kind==="log") {
      const [u,v]=project(e.x+p*e.dx*e.length,e.y+p*e.dy*e.length,size,top);
      c.save(); c.translate(u,v);
      c.rotate(Math.atan2(e.dy-e.dx,e.dy+e.dx)*-1);
      rect(c,"#543521",-1.36,-.65,2.72,.72);
      rect(c,"#b47641",-1.27,-.58,2.54,.48);
      rect(c,"#73432b",-1.26,-.59+.47*((p*5)%1),2.52,.1);
      for(const side of [-1,1]) oval(c,"#e7b678",side*1.27,-.31,.2,.34);
      c.restore();
    } else if(e.kind==="fuse") {
      oval(c,"#ff65273a",x,y,e.radius*1.4,e.radius);
      c.lineWidth=.11;c.strokeStyle="#ffab55";c.stroke();
      oval(c,"#fff9ac",x,y,.23+.14*Math.sin(p*32));
    } else if(e.kind==="lightning") {
      c.save();c.globalAlpha=1-p;
      c.strokeStyle=e.color;c.lineWidth=.25;c.shadowColor="#47a3ff";c.shadowBlur=10;
      c.beginPath();c.moveTo(x+2,y-9);c.lineTo(x-.6,y-4);c.lineTo(x+.7,y-4);c.lineTo(x,y);c.stroke();
      oval(c,"#a4e7ff99",x,y,e.radius*1.6,e.radius);
      c.restore();
    } else if(e.kind==="shot") {
      const [u,v]=project(e.tx,e.ty,size,top);
      if(["Hidden Tesla","Mega Tesla","Inferno Tower"].includes(e.source)) {
        const arc=e.source!=="Inferno Tower", start=y-2.1, end=v-(e.air?1.7:.6);
        c.save();c.globalAlpha=1-p;
        c.lineWidth=.21;c.strokeStyle=arc?"#69bfff":"#ff7629";
        c.beginPath();c.moveTo(x,start);
        for(let i=1;i<6;i++) {
          const jitter=arc?.38*Math.sin(i*37+p*39):0;
          c.lineTo(x+(u-x)*i/6+jitter,start+(end-start)*i/6-jitter);
        }
        c.lineTo(u,end);c.stroke();
        c.lineWidth=.075;c.strokeStyle="#fff";c.stroke();
        oval(c,arc?"#d1f6ff":"#ffeb89",x,start,.35);
        c.restore();continue;
      }
      const point=s=>[x+(u-x)*s,y+(v-y)*s-(e.flying?1.9:.95)*(1-s)-(e.air?1.7:.6)*s-Math.sin(s*Math.PI)*.65];
      if(["Firecrackers","Air Defense","Rapid Rockets","Air Bombs","Bomb Tower"].includes(e.source)) {
        const [px,py]=point(p);
        const bomb=e.source==="Air Bombs" || e.source==="Bomb Tower";
        c.save();
        for(let i=1;i<=5;i++) {
          if(p-i*.07<0) break;
          const [sx,sy]=point(p-i*.07);
          oval(c,"#f7edd059",sx,sy,.06+i*.038);
        }
        c.translate(px,py);
        if(bomb) {
          oval(c,"#382733",0,0,.32);oval(c,"#c34939",0,0,.25);
          oval(c,"#fff9cf",-.08,-.08,.07);
        } else {
          c.rotate(Math.atan2(v-y,u-x));
          rect(c,"#fff2a1",-.44,-.09,.55,.18);
          oval(c,"#e55d32",.12,0,.21,.15);
        }
        c.restore();continue;
      }
      c.strokeStyle=e.color;c.lineWidth=.15;c.beginPath();c.moveTo(...point(Math.max(0,p-.29)));c.lineTo(...point(p));c.stroke();
      oval(c,"#fff8cd",...point(p),.2);
    } else {
      c.save(); c.globalAlpha=1-p;
      oval(c,e.color+"60",x,y,e.radius*p*1.4,e.radius*p*(top?1.4:.85));
      c.lineWidth=.13;c.strokeStyle=e.color;c.stroke();
      for(let i=0;i<8;i++) {
        const a=i*2.4,r=e.radius*p;
        oval(c,e.color,x+Math.cos(a)*r,y+Math.sin(a)*r*.7-Math.sin(p*Math.PI)*(.6+i%3*.4),.15);
      }
      c.restore();
    }
  }
}

function drawCrew(c,trial,id,i,x,y,u,now,tick,redraw) {
  const crew=trial.clips?.settings?.[id]?.crew;
  if(!crew) return;
  const poses=trial.clips.actors[crew.actor];
  if(!poses) return;
  const target=trial.targets[i];
  const angle=target.aim??(Math.PI/4+Math.sin(now/2450+i)*.76);
  const dx=Math.cos(angle), dy=Math.sin(angle);
  const face=clipDirection(dx,dy);
  const choose=keys=>keys?.[keys.length===3?face:0];
  const attack=choose(poses.attack),sheet=trial.clips.sheets[attack];
  const elapsed=(tick-target.fired)*50;
  const firing=sheet && elapsed>=0 && elapsed<1000*sheet.original/sheet.fps;
  for(let n=0;n<crew.count;n++) {
    const offset=(n-(crew.count-1)/2)*.75;
    clip(c,trial.clips,firing?attack:choose(poses.idle),firing?elapsed:now+i*163+n*121,
      redraw,x+offset,y-crew.z*u*.60,1.36,null,dx<dy);
  }
}

// Placements do not move during a trial. Reuse the Home depth order when
// seeking in the same trial, without accumulating a full sort per frame.
const orderByTrial=new WeakMap();
function orderedTrial(items,palette,size) {
  if(!orderByTrial.has(items)) {
    const placements=items.map((p,id)=>{
      const {w,h}=palette[p.key],u=(w+h)/2;
      const [x,y]=project(p.x+w/2,p.y+h/2,size,false);
      return {id,x:p.x,y:p.y,width:w,height:h,depth:p.x+p.y+u,
        box:{x:x-u*.8,y:y-u*1.35,width:1.6*u,height:2.1*u}};
    });
    orderByTrial.set(items,isometricOrder(placements));
  }
  return orderByTrial.get(items);
}

// The Home renderer works in 24-pixel half tiles. Use its projectile shapes,
// arc heights, beam widths and impact bursts at the trial camera's zoom.
const PITCH=24;
function combatEffects(c,trial,actors,size,top,scale,visualTick) {
  const {flight,layers={},firing}=trial;
  const shots=flight && !trial.finished && layers.projectiles!==false;
  const effects=layers.effects!==false;
  if(!shots && !effects) return;
  const position=(x,y)=>{
    const [u,v]=project(x,y,size,top);
    return {x:u*PITCH,y:v*PITCH};
  };
  const anchors=new Map(actors.map(a=>[a.unit.id,{x:a.point.x*PITCH,y:(a.base-(top?0:a.size*.45))*PITCH}]));
  function beamAnchor([source,id,tx,ty]) {
    const building=trial.targets[source-500000000];
    if(!building) return;
    const origin=position(building.x,building.y);
    if(!top) origin.y-=PITCH*building.radius*1.62;
    return {source:origin,target:anchors.get(id)??position(tx/512,ty/512)};
  }
  c.save();
  c.scale(1/PITCH,1/PITCH);
  trial.fx.draw(c,visualTick*50/16,{project:position,scale:scale/PITCH,plan:top,animated:trial.animated && !top,
    arcs:firing?.arcs,projectileInfo:type=>firing?.hints[type],actorAnchor:id=>anchors.get(id),beamAnchor,
    projectiles:shots?flight.shots:[],beams:shots?flight.beams:[],effects});
  c.restore();
}

export function paintBoard(c,{size,kind,index,top,grid,palette,items,selected,ghost,valid,trial,redraw,terrain,scale=12,numbers=false,thumbnail=false}) {
  ground(c,size,kind==="builder" && index===1 ? "outpost" : kind,top,grid,trial,terrain,redraw,groundStyle(kind,index),thumbnail);
  const animated=trial?.animated && !top;
  const layers=trial?.layers??{};
  const visualTick=trial?trial.tick+(trial.outro??0):0;
  const now=animated?50*(visualTick+(trial.ambient??0)):0;
  const walls=[];
  if(!top) items.forEach((p,id)=>{
    if(p.key==="Wall" && trial?.hp[id]!==0) walls.push({...p,id,kind:"wall"});
  });
  const poses=wallPoses(walls,palette.Wall?.walls,new Set());
  c.imageSmoothingQuality="high";
  const paint = (p,i) => {
    const d=palette[p.key], u=(d.w+d.h)/2;
    const id=kind+":"+p.key+"/"+p.level;
    if(trial && !trial.showTraps && d.group==="trap") return;
    const [x,y]=project(p.x+d.w/2,p.y+d.h/2,size,top);
    if (trial?.hp[i]===0) {
      if(d.group==="trap") {
        const age=(visualTick-trial.targets[i].fired)*50;
        const mode=trial.targets[i].mode;
        const state=mode==="air"?"air":d.modes?.length===4?"trigger/"+mode:"trigger";
        const key=animated && layers.effects!==false && trial.clips?.buildings?.[id+"/"+state];
        const sheet=trial.clips?.sheets?.[key];
        if(sheet && age<sheet.original*1000/sheet.fps) clip(c,trial.clips,key,age,redraw,x,y,2*u,{key:p.key,group:d.group});
        return;
      }
      if(layers.destruction!==false) ruins(c,trial,id,p,d,x,y,u,redraw);
      return;
    }
    if(i===selected) outline(c,p,d,size,top,"#eeffb43d","#f0ff95");
    const wall=poses.get(i);
    const alternate=d.modeImages?.[p.mode]?.[p.level-1];
    const active=animated && (layers.defenses!==false || !d.weapon) && !(trial.stunned.get(i)>trial.tick);
    const building=active && scenery(trial,id,p,i,now,visualTick);
    const target=trial?.targets[i];
    const age=visualTick-(target?.fired??-100);
    const firing=active && trial.firing && !target.direct && age>=0 && age<5;
    const recoil=active && !trial.firing?Math.max(0,1-age/5)*.24:0;
    const impact=animated && layers.effects!==false?Math.max(0,1-(visualTick-(target?.hitAt??-100))/5):0;
    if(impact) {
      c.save();
      c.translate(.1*impact*Math.sin(visualTick*2),0);
    }
    function structure() {
      if(!building || !clip(c,trial.clips,building.key,building.elapsed??0,redraw,x,y-recoil,2*u,
        {key:p.key,group:d.group,frame:building.frame})) {
        const art=sprite(wall?.url || alternate || d.images?.[p.level-1],redraw);
        if(art) drawPlacement(c,art,x,y-recoil,u,p.key,d.group,top,wall,kind);
        else drawMarker(c,x,y,u,d.group,top,p.key);
      }
      if(active) drawCrew(c,trial,id,i,x,y-recoil,u,now,visualTick,redraw);
    }
    if(firing) {
      c.save();
      c.scale(1/PITCH,1/PITCH);
      muzzle(c,{x:(x-u)*PITCH,y:(y-u*1.55)*PITCH,width:2*u*PITCH,height:u*1.85*PITCH},p.key,
        {angle:target.aim*180/Math.PI,progress:age/5},()=>{c.scale(PITCH,PITCH);structure();});
      c.restore();
    } else structure();
    if(impact) c.restore();
    if(animated && layers.effects!==false && d.group!=="wall" && trial.hp[i]*2<trial.max[i]) {
      // Drift from a fixed point on the roof. Stop when the building falls.
      for(let j=0;j<3;j++) {
        const age=((now+i*173+j*500)%1500)/1500;
        c.save();c.globalAlpha=.48*(1-age);
        oval(c,"#4a423d",x+age*.6,y-u*.95-age*1.6,.15+age*.45);
        c.restore();
      }
    }
    if(layers.defenses!==false && trial?.stunned.get(i)>trial?.tick) oval(c,"#9edefc99",x,y-u*.5,u*.7,u*.6);
  };
  if(!trial) {
    items.map((p,i)=>({p,i,z:p.y+palette[p.key].h+(top?0:p.x+palette[p.key].w)}))
      .sort((a,b)=>a.z-b.z).forEach(({p,i})=>paint(p,i));
    if (ghost) {
      outline(c,ghost,palette[ghost.key],size,top,valid?"#edff9066":"#ed4d6099",valid?"#faffae":"#ff9595");
      c.save(); c.globalAlpha=.63; paint(ghost,-2); c.restore();
    }
    return;
  }
  if(layers.spells!==false) for(const zone of trial.effects) {
    const [x,y]=project(zone.x,zone.y,size,top);
    const r=zone.radius*(top?2:Math.SQRT2);
    const color=({Heal:"#85f7a6",Frost:"#7de2ff",Rage:"#e37eff",Graveyard:"#c2baff","Endless Haste":"#fb799c"})[zone.spell]||"#ffe683";
    oval(c,color+"50",x,y,r,r*(top?1:Y));
    c.strokeStyle=color; c.lineWidth=animated?.14+.06*Math.sin(now/170):.12; c.stroke();
  }
  const actors=[];
  const health=layers["actor-health"]??(trial.showHealth!==false);
  const visible=layers.actors!==false;
  if(visible || health) for(const unit of trial.units) {
    const [x,groundY]=project(unit.x,unit.y,size,top);
    const y=groundY-(unit.flying?1.2:0)-(animated && unit.flying?.15*Math.sin(now/150+unit.id):0);
    if(visible) oval(c,"#19222b88",x,groundY,.6,.23);
    const height=(unit.summoned?.95:unit.hero?2.45:1.65)*(size>30?1.35:1);
    actors.push({unit,point:{x},base:y,size:height,depth:unit.x+unit.y});
  }
  actors.sort((a,b)=>a.depth-b.depth || a.unit.id-b.unit.id);
  function paintUnit({unit,point:{x},base:y,size:height}) {
    if(!visible) return;
    const poses=trial.clips?.actors?.[unit.actor+"/"+unit.level] ?? trial.clips?.actors?.[unit.actor];
    const action=trial.finished?(trial.won && poses?.celebrate?"celebrate":"idle"):
      unit.moving?"walk":unit.focus!==undefined?"attack":"idle";
    const deploying=unit.alt && unit.active?.id==="mortar" && trial.tick<unit.readyAt && poses?.alt_walk;
    const keys=deploying || (unit.alt && poses?.["alt_"+action]) || poses?.[action] || poses?.idle || poses?.walk;
    const direction=clipDirection(unit.dx??0,unit.dy??1);
    const key=keys?.[keys.length===3?direction:0];
    if(unit.shieldUntil>trial.tick) oval(c,"#8edfff88",x,y-height*.45,height*.7);
    c.save();
    if(unit.invisibleUntil>trial.tick) c.globalAlpha=.48;
    const elapsed=trial.finished?trial.outro??0:trial.tick-(unit.moving?unit.born:unit.focusSince??unit.born);
    const sheet=trial.clips?.sheets?.[key];
    const frame=sheet?.aim?mortarFrame(sheet,unit.dx??1,unit.dy??1):undefined;
    const ms=deploying && sheet ? Math.max(0,1-(unit.readyAt-trial.tick)*50/unit.active.cooldown)
      *sheet.original*1000/sheet.fps : 50*elapsed;
    const recoil=sheet?.aim ? .08*height*Math.max(0,1-(trial.tick-(unit.lastHit??-20))/4) : 0;
    const playing=animated && clip(c,trial.clips,key,ms,redraw,
      x,y+recoil,height,null,!sheet?.aim && keys?.length===3 && unit.dx<unit.dy,frame);
    const art=!playing && sprite(unit.portrait,redraw);
    if(art) {
      if(animated) c.translate(0,unit.moving?-.16*Math.abs(Math.sin(now/100)):-.28*Math.max(0,1-(trial.tick-(unit.lastHit??-20))/6));
      const width=height*art.width/art.height;
      c.save();
      c.beginPath(); c.arc(x,y-height/2,height*.5,0,Math.PI*2); c.clip();
      c.drawImage(art.pixels,x-width/2,y-height,width,height);
      c.restore();
      c.strokeStyle=unit.color; c.lineWidth=.09; c.stroke();
    } else if(!playing) oval(c,unit.color,x,y-.5,.48);
    c.restore();
  }
  if(top) {
    items.forEach(paint);
    actors.forEach(paintUnit);
  } else {
    const ordered=orderedTrial(items,palette,size);
    for(const {id} of ordered) if(!trial.hp[id]) paint(items[id],id);
    drawByDepth(actors.filter(a=>!a.unit.flying),ordered.filter(({id})=>trial.hp[id]),paintUnit,
      ({id})=>paint(items[id],id));
    for(const a of actors) if(a.unit.flying) paintUnit(a);
  }
  if(trial.fx) combatEffects(c,trial,actors,size,top,scale,visualTick);
  if(animated) particles(c,trial,size,top);
  if(trial.showHealth!==false) for(const {i,x,y,group,def} of trial.targets) {
    if(!trial.hp[i] || trial.hp[i]>=trial.max[i] || group==="trap") continue;
    const [u,v]=project(x,y,size,top);
    const topY=v-(top?14/scale:(def.w+def.h)*.68+6/scale);
    rect(c,"#181b19",u-14/scale,topY-1/scale,28/scale,6/scale);
    rect(c,"#b8da77",u-13/scale,topY,26/scale*trial.hp[i]/trial.max[i],4/scale);
  }
  c.save();
  for(const {unit,point:{x},base:y,size:height} of actors)
    troopLabel(c,unit,x,y-(visible?height:0)-5/scale,1/scale,"'Lilita One',sans-serif",health,numbers && visible);
  c.restore();
  // Badges stay above nearby buildings, including on the smaller district map.
  if(trial.debug) for(const [i,p] of items.entries()) {
    const d=palette[p.key];
    if(!d.modes || !trial.hp[i] || (!trial.showTraps && d.group==="trap")) continue;
    const [x,y]=project(p.x+d.w/2,p.y+d.h/2,size,top);
    const tint={manual:"#76c8ff",layout:"#ff998d",estimated:"#ffda66"}[trial.origins[i]];
    outline(c,p,d,size,top,tint+"34",tint);
    const mark={air:"↑",ground:"↓",fast:"»",long:"◎",se:"↘",sw:"↙",nw:"↖",ne:"↗"}[p.mode??d.modes[0]];
    const r=Math.max(.77,9/c.getTransform().a);
    oval(c,"#161a20",x,y,r);
    c.strokeStyle=tint;c.lineWidth=.14*r;c.stroke();
    c.fillStyle=tint;c.font="bold "+(1.48*r)+"px sans-serif";c.textAlign="center";c.fillText(mark,x,y+.5*r);
  }
  if(layers.deployments) for(const [i,order] of trial.deployments.entries()) {
    const age=visualTick-order.at;
    if(age<0 || age>30) continue;
    const [x,y]=project(order.x,order.y,size,top);
    const r=Math.max(.6,8/c.getTransform().a);
    c.save();c.globalAlpha=Math.min(1,(30-age)/10);
    oval(c,"#183418",x,y+r,r);
    c.textAlign="center";c.font="bold "+(1.3*r)+"px sans-serif";c.fillStyle="#cdf284";
    c.fillText(String(i+1),x,y+1.45*r);
    c.restore();
  }
  if(animated && !trial.fx) return;
  if(layers.projectiles!==false) for (const shot of trial.shots) {
    const [x,y]=project(shot.from.x,shot.from.y,size,top);
    const [u,v]=project(shot.to.x,shot.to.y,size,top);
    c.strokeStyle=shot.color; c.lineWidth=.12;
    c.beginPath(); c.moveTo(x,y-.8); c.lineTo(u,v-.4); c.stroke();
    oval(c,shot.color,u,v-.4,.3);
  }
}
