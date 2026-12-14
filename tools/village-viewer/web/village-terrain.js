// Original layouts. The catalogue supplies the 19.32.4 obstacle footprints,
// artwork, traversal flags and deployment rectangles, not the river courses.
const cache = new WeakMap();
const size = 50;
export function districtTerrain(catalogue, id, obstacles) {
  const area = catalogue.deployAreas?.[id];
  if(obstacles!==undefined && (!area || !catalogue.terrainArt || !Array.isArray(obstacles) || obstacles.length>size*size))
    throw Error("terrain");
  if (!area || !catalogue.terrainArt) return null;
  // A custom terrain belongs to a single imported board. Never let a custom
  // obstacle list replace the template of another user's district.
  const owner=obstacles??catalogue;
  if (!cache.has(owner)) cache.set(owner, new Map());
  const districts = cache.get(owner);
  if (districts.has(id)) return districts.get(id);

  const blocked = new Uint8Array(size*size);
  const reserved = new Uint8Array(size*size);
  const [x,y,w,h] = area;
  const deploy = [x, y, Math.min(w, size-x), Math.min(h, size-y)];
  const objects = [];
  function each(x,y,w,h,visit) {
    for(let j=y;j<y+h;j++) for(let i=x;i<x+w;i++) visit(j*size+i);
  }
  const deploymentCell=2, shore=new Set();
  each(...deploy, i => reserved[i]=deploymentCell);
  function put(type,x,y) {
    const art = catalogue.terrainArt[type];
    if(!art || ![type,x,y].every(Number.isInteger)) throw Error("terrain");
    const {w,h,passable,buildable} = art;
    if (x<0 || y<0 || x+w>size || y+h>size) throw Error("District bounds: "+id);
    each(x,y,w,h,i=>{
      // Some photographed lakes extend into the inner edge of the
      // deployment strip. The outer lane must remain entirely clear.
      if (reserved[i]===deploymentCell && obstacles && deploy[2]>=2 && x===deploy[0] && x>0 &&
          art.water && !passable && !buildable && w===1 && h===1) {
        shore.add(i);
      } else if (reserved[i]) throw Error("District overlap: "+id+" "+x+","+y);
      reserved[i]=Number(!buildable);
      blocked[i]=Number(!passable);
    });
    objects.push({...art,x,y,type});
  }

  // Directions in board coordinates. A bridge replaces one straight river tile.
  const bends = {"EN":44,"NW":45,"SW":46,"ES":47,"NS":42,"EW":43};
  function river(points, crossings) {
    const path = [points[0]];
    for (const [endX,endY] of points.slice(1)) {
      let [x,y]=path.at(-1);
      const dx=Math.sign(endX-x), dy=Math.sign(endY-y);
      if (dx && dy) throw Error("Diagonal river");
      while(x!==endX || y!==endY) path.push([x+=dx,y+=dy]);
    }
    path.forEach(([x,y],i)=>{
      const direction=([a,b])=>a>x?"E":a<x?"W":b>y?"S":"N";
      const ends=[path[i-1],path[i+1]].filter(Boolean).map(direction);
      const tile=ends.length===2 ? bends[ends.sort().join("")] : "NS".includes(ends[0]) ? 42 : 43;
      put(crossings.some(([a,b])=>a===x && b===y) ? tile===42 ? 4 : 5 : tile,x,y);
    });
  }
  // Join rectangular runs before choosing the bank, outer corner or inner
  // corner for each water tile. Bridge pieces span the complete channel.
  function water(runs, crossings=[]) {
    const cells=new Set(), bridges=new Map();
    const key=(x,y)=>y*(size+2)+x;
    for(const [x,y,w,h] of runs)
      each(x,y,w,h,i=>cells.add(key(i%size,Math.floor(i/size))));
    for(const [x,y,axis,length] of crossings) {
      const alongX=axis==="x";
      for(let j=0;j<length;j++) {
        const cell=key(x+(alongX?j:0),y+(alongX?0:j));
        if(!cells.has(cell)) throw Error("Bridge off water: "+id);
        bridges.set(cell,(alongX?6:9)+(j===0?0:j===length-1?2:1));
      }
    }
    const stride=size+2;
    for(const cell of cells) {
      const n=cells.has(cell-stride),s=cells.has(cell+stride);
      const e=cells.has(cell+1),w=cells.has(cell-1);
      const bank=!w ? !n?19:!s?16:12 : !e ? !n?18:!s?17:14 : !n?13:!s?15:
        !cells.has(cell-stride+1)?20:!cells.has(cell-stride-1)?21:
        !cells.has(cell+stride-1)?22:!cells.has(cell+stride+1)?23:1;
      put(bridges.get(cell) ?? bank,cell%stride,Math.floor(cell/stride));
    }
  }
  const rocks = (...groups)=>groups.forEach(([type,x,y])=>put(type,x,y));
  if(obstacles) {
    for(const entry of obstacles) put(entry?.type,entry?.x,entry?.y);
    if(shore.size) {
      const water=new Set(objects.filter(o=>o.water && !o.passable).map(o=>o.y*size+o.x));
      for(const i of shore) {
        if(!water.has(i-1) || !(shore.has(i-size) || shore.has(i+size)))
          throw Error("District overlap: "+id+" disconnected shore");
      }
    }
  } else switch (id) {
    case "CapitalPeakDistrict":
      water([[44,0,2,50],[46,0,3,7],[46,7,2,2],[42,13,2,5],[40,15,2,3],
        [43,20,2,12],[46,30,2,4],[46,40,2,5],[44,45,5,5]],
        [[44,10,"x",2],[43,24,"x",3],[43,25,"x",3],[44,38,"x",2]]);
      rocks([68,0,0],[64,5,1],[66,0,44],[64,4,46],[67,37,46],[62,42,46],[63,0,15]);
      break;
    case "BarbarianCampDistrict":
      water([[39,0,3,16],[42,14,4,3],[39,15,3,2],[44,17,2,24],[43,20,2,10],
        [25,39,19,2],[25,41,3,9],[22,44,3,4],[28,42,1,5],[27,41,2,2]],
        [[39,9,"x",3],[43,23,"x",3],[44,33,"x",2],[36,39,"y",2],[25,48,"x",3]]);
      rocks([69,2,2],[64,7,4],[66,4,41],[63,2,39],[65,44,3],[62,41,43]);
      break;
    case "WizardValleyDistrict":
      river([[10,0],[10,49]],[[10,12],[10,26],[10,38]]);
      water([[38,0,3,10],[38,8,7,2],[43,10,2,24],[40,32,5,3],[38,33,3,2],
        [39,35,3,5],[36,39,4,3],[36,40,2,10],[45,13,2,7]],
        [[38,6,"x",3],[43,22,"x",2],[43,23,"x",2],[39,37,"x",3],[36,45,"x",2]]);
      rocks([68,0,9],[64,3,14],[69,40,40],[65,43,3],[67,5,31],[62,33,1]);
      break;
    case "BalloonLagoonDistrict":
      water([[0,2,12,7],[0,0,9,2],[12,4,3,4],[1,8,8,6],[3,14,4,2],
        [0,34,10,8],[2,31,4,3],[2,41,6,5],[4,46,3,4],[9,38,5,3],
        [33,41,12,9],[35,39,8,2],[39,35,7,6],[43,29,4,9],[43,14,3,16],
        [41,0,2,12],[43,8,3,7],[36,7,5,3],[32,5,5,5],[27,3,7,3],[24,0,4,5]],
        [[43,24,"x",3],[43,25,"x",3],[38,7,"y",3],[41,4,"x",2],[4,48,"x",3]]);
      rocks([66,11,43],[65,0,27],[64,46,40],[62,16,2]);
      break;
    case "BuilderWorkshopDistrict":
      river([[0,15],[39,15],[39,49]],[[9,15],[24,15],[34,15],[39,24],[39,33],[39,42]]);
      water([[41,2,7,8],[43,10,4,3],[39,4,2,4],[44,0,4,3]]);
      rocks([67,2,3],[65,5,7],[64,11,40],[62,3,38],[69,43,43]);
      break;
    case "DragonCliffDistrict":
      river([[0,39],[39,39],[39,0]],[[11,39],[25,39],[39,30],[39,18],[39,7]]);
      rocks([69,0,0],[68,4,5],[67,10,2],[65,3,11],[68,0,25],[64,2,32],
        [66,42,7],[69,43,40],[65,40,45],[66,11,43],[64,21,45]);
      break;
    case "GolemQuarryDistrict":
      water([[2,37,7,10],[5,34,4,4],[0,38,2,5],[5,47,3,1],[9,39,3,5]]);
      rocks([61,3,4],[68,8,1],[64,1,10],[67,4,13],[61,40,6],[65,37,3],[62,45,9],
        [61,38,39],[66,43,41],[68,33,44],[65,14,45],[63,2,27]);
      break;
    case "SkeletonParkDistrict":
      river([[0,10],[44,10],[44,39],[0,39]],[[8,10],[23,10],[38,10],[44,25],[44,26],[31,39],[14,39]]);
      rocks([66,4,2],[64,2,6],[65,1,43],[67,40,44],[63,45,13],[62,7,34]);
      break;
    case "GoblinMinesDistrict":
      rocks([77,6,6],[77,39,39],[77,6,39],[69,1,2],[64,3,7],[68,42,2],[67,2,42],[65,43,42]);
      for(let x=10;x<39;x++) put(71,x,5);
      for(let x=10;x<39;x++) put(71,x,39);
      for(let y=10;y<39;y++) put(72,5,y);
      water([[41,11,6,5],[39,12,2,3],[43,16,4,2]]);
      break;
    default: return null;
  }
  const terrain = {objects,blocked,deploy,margin:catalogue.deployMargin ?? 4,
    canBuild(x,y,w,h) {
      for(let j=y;j<y+h;j++) for(let i=x;i<x+w;i++) if(reserved[j*size+i]) return false;
      return true;
    },
  };
  districts.set(id,terrain);
  return terrain;
}

// Each wave owns its reachability mask. The cached terrain is shared with the
// editor and must never retain demolished walls or temporary spell crossings.
export function districtZone({size:n, terrain, items, palette, hp, effects}) {
  const blocked=terrain?.blocked.slice() ?? new Uint8Array(n*n);
  const closed=new Uint8Array(n*n), occupied=new Uint8Array(n*n);
  const jump=new Uint8Array(n*n);
  const cells=(x,y,w,h,visit)=>{
    for(let j=Math.max(0,y);j<Math.min(n,y+h);j++)
      for(let i=Math.max(0,x);i<Math.min(n,x+w);i++) visit(j*n+i);
  };
  for(const zone of effects) {
    if(zone.preview || !["Jump","Frost"].includes(zone.spell)) continue;
    const inside=i=>Math.hypot(i%n+.5-zone.x,Math.floor(i/n)+.5-zone.y)<=zone.radius;
    if(zone.spell==="Jump") for(let i=0;i<jump.length;i++) if(inside(i)) jump[i]=1;
    for(const p of terrain?.objects ?? []) {
      if(p.passable || !(zone.spell==="Jump"?p.jumpable:p.water)) continue;
      cells(p.x,p.y,p.w,p.h,i=>{ if(inside(i)) blocked[i]=0; });
    }
  }
  items.forEach(({x,y,key},id)=>{
    const {w,h,group,hidden}=palette[key];
    if(!hp[id] || group==="trap" || hidden) return;
    cells(x,y,w,h,i=>{ occupied[i]=1; });
    if(group==="wall") cells(x,y,w,h,i=>{ if(!jump[i]) closed[i]=1; });
    else {
      const m=terrain?.margin ?? 4;
      cells(x-m,y-m,w+2*m,h+2*m,i=>{ closed[i]=1; });
    }
  });
  const reachable=new Uint8Array(n*n), queue=[];
  function add(i,start=false) {
    if(reachable[i] || blocked[i] || (closed[i] && !start) || (start && occupied[i])) return;
    reachable[i]=1;
    queue.push(i);
  }
  if(terrain) cells(...terrain.deploy,i=>add(i,true));
  else for(let i=0;i<n*n;i++) {
    const x=i%n,y=Math.floor(i/n);
    if(Math.min(x,y,n-x-1,n-y-1)<2) add(i,true);
  }
  for(let k=0;k<queue.length;k++) {
    const i=queue[k];
    if(i>=n) add(i-n);
    if(i<n*n-n) add(i+n);
    if(i%n) add(i-1);
    if(i%n<n-1) add(i+1);
  }
  // Jump lets the flood pass a wall, but the wall itself is occupied.
  for(const i of queue) if(occupied[i]) reachable[i]=0;
  return {reachable,blocked,jump,count:reachable.reduce((sum,value)=>sum+value,0)};
}

export function edgeDistance(unit,t) {
  return Math.hypot(Math.max(0,Math.abs(unit.x-t.x)-t.def.w/2),
    Math.max(0,Math.abs(unit.y-t.y)-t.def.h/2));
}

// All units with the same movement and attack profile share a reverse
// shortest-path field. Sources are usable firing positions around a target.
export function districtField(game,prefer,range,jumps,breach) {
  const {size:n,zone,targets,hp}=game, count=n*n;
  const next=new Int16Array(count).fill(-1), owner=new Int16Array(count).fill(-1);
  const solid=zone.blocked.slice(), wall=new Int16Array(count).fill(-1);
  const cost=new Float64Array(count).fill(Infinity);
  const queue=[],queued=new Uint8Array(count);
  function relax(i,price,step,id) {
    if(cost[i]<=price+1e-8) return;
    cost[i]=price;next[i]=step;owner[i]=id;
    if(!queued[i]) { queued[i]=1;queue.push(i); }
  }
  for(const t of targets) {
    if(!hp[t.i] || t.group==="trap") continue;
    const {x,y}=game.items[t.i], {w,h}=t.def;
    for(let b=y;b<y+h;b++) for(let a=x;a<x+w;a++) {
      const cell=b*n+a;
      if(t.group==="wall") {
        if(jumps || zone.jump[cell]) continue;
        wall[cell]=t.i;
      }
      solid[cell]=1;
    }
  }
  const reach=Math.max(.5,range), margin=Math.ceil(reach);
  for(const t of targets) {
    if(!hp[t.i] || t.group==="trap" || (prefer?t.group!==prefer:t.group==="wall")) continue;
    const {x,y}=game.items[t.i], {w,h}=t.def;
    for(let b=Math.max(0,y-margin);b<Math.min(n,y+h+margin);b++) {
      for(let a=Math.max(0,x-margin);a<Math.min(n,x+w+margin);a++) {
        const i=b*n+a, d=edgeDistance({x:a+.5,y:b+.5},t);
        if(d>reach || zone.blocked[i]) continue;
        // A newly landed unit can already be on the target. Don't
        // propagate paths through its footprint.
        if(d===0) { next[i]=i;owner[i]=t.i;continue; }
        if(solid[i] && wall[i]<0) continue;
        relax(i,Math.max(0,d-range)+d*1e-6,i,t.i);
      }
    }
  }
  // Distances are in tiles, including the estimated time needed to open
  // a breach. Requeue a cell when a cheaper route is discovered.
  for(let head=0;head<queue.length;head++) {
    const i=queue[head],x=i%n,y=Math.floor(i/n);
    queued[i]=0;
    const price=cost[i]+(wall[i]<0?0:hp[wall[i]]*breach);
    for(let dy=-1;dy<=1;dy++) for(let dx=-1;dx<=1;dx++) {
      if(!(dx||dy) || x+dx<0 || x+dx>=n || y+dy<0 || y+dy>=n) continue;
      const j=i+dx+n*dy;
      if(solid[j] && wall[j]<0) continue;
      if(dx && dy && (solid[i+dx] || solid[i+dy*n])) continue;
      relax(j,price+(dx && dy?Math.SQRT2:1),i,owner[i]);
    }
  }
  return {next,owner,solid,wall};
}

// Cross each grid line along the shortcut. At a corner both flanking
// cells must be free, just as for a diagonal edge of the route field.
function clearLine(u,x,y,n,solid) {
  const dx=x-u.x,dy=y-u.y,sx=Math.sign(dx),sy=Math.sign(dy);
  let a=Math.floor(u.x),b=Math.floor(u.y);
  const stepX=dx?1/Math.abs(dx):Infinity,stepY=dy?1/Math.abs(dy):Infinity;
  let tx=dx?((sx>0?a+1:a)-u.x)/dx:Infinity;
  let ty=dy?((sy>0?b+1:b)-u.y)/dy:Infinity;
  const endX=Math.floor(x),endY=Math.floor(y);
  while(a!==endX || b!==endY) {
    if(a===endX) tx=Infinity;
    if(b===endY) ty=Infinity;
    if(Math.abs(tx-ty)<1e-8) {
      if(solid[b*n+a+sx] || solid[(b+sy)*n+a]) return false;
      a+=sx;b+=sy;tx+=stepX;ty+=stepY;
    } else if(tx<ty) { a+=sx;tx+=stepX; }
    else { b+=sy;ty+=stepY; }
    if(solid[b*n+a]) return false;
  }
  return true;
}

export function districtWaypoint(game,u,field,cell) {
  const {next,owner,solid,wall}=field,n=game.size;
  let target=owner[cell];
  if(target<0) return null;
  const path=[];
  while(next[cell]!==cell) {
    cell=next[cell];
    if(wall[cell]>=0) { target=wall[cell];break; }
    path.push(cell);
  }
  // Approach the nearest point of the footprint directly when the whole
  // segment to attack range is open, including at a building corner.
  const t=game.targets[target], d=edgeDistance(u,t);
  const x=Math.max(t.x-t.def.w/2,Math.min(u.x,t.x+t.def.w/2));
  const y=Math.max(t.y-t.def.h/2,Math.min(u.y,t.y+t.def.h/2));
  const scale=d>0?Math.max(0,1-(u.range??.5)/d):0;
  if(!scale || clearLine(u,u.x+(x-u.x)*scale,u.y+(y-u.y)*scale,n,solid)) {
    return {x,y,target,contact:true};
  }
  // Skip intermediate tile centres only if the entire shortcut is free.
  for(let j=path.length-1;j>=0;j--) {
    const x=path[j]%n+.5,y=Math.floor(path[j]/n)+.5;
    if(clearLine(u,x,y,n,solid)) return {x,y,target};
  }
  // After a map change the unit can be partway through a turn.
  return {x:Math.floor(u.x)+.5,y:Math.floor(u.y)+.5,target};
}
