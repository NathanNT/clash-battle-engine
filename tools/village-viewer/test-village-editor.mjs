import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createProject, readProject, fits, itemAt, allowed, stroke, boardIds, boardSize, hall, SIZE} from "./web/village-model.js";
import {project, unproject, sheetPlacement, scenery, mortarFrame, atlasPlacement, visibleSize} from "./web/village-art.js";
import {Trial,trialArmy} from "./web/village-trial.js";
import {NativeTrial} from "./web/native-trial.js";
import {districtTerrain,districtZone} from "./web/village-terrain.js";
import {placementBounds} from "./web/village-depth.js";

test("the cart mortar selects a fixed screen bearing from the isometric target",()=>{
  const sheet={original:32};
  assert.equal(mortarFrame(sheet,-1,-1),0);
  assert.equal(mortarFrame(sheet,1,-1),8);
  assert.equal(mortarFrame(sheet,1,1),16);
  assert.equal(mortarFrame(sheet,-1,1),24);
  assert.equal(mortarFrame({...sheet,timeline:[9]},-4,-4),9);
});

function entry(group,w=3,stage=0) { return {group,w,h:w,hp:[500,750],stage}; }
const common = {Cannon:entry("defense"),Wall:entry("wall",1),Mine:entry("trap",1)};
const modes={
  home:{...common,"Town Hall":entry("hall",4)},
  builder:{...common,"Builder Hall":entry("hall",4,1),"OTTOs Outpost":entry("hall",4,2),
    "Healing Hut":entry("army",3,2)},
  capital:{...common,"Capital Hall":entry("hall",6),"District Hall":entry("hall",4)},
};
const catalogue={modes,districts:["CapitalPeakDistrict","GoblinMinesDistrict"]};
const build = (kind,sample=false) => createProject(catalogue,kind,"Test",sample);

test("single boards do not create an outpost or placeholder districts",()=>{
  for(const kind of ["builder","capital"]) {
    const doc=build(kind);
    doc.boards=doc.boards.slice(0,1);
    assert.throws(()=>readProject(doc,catalogue),/boards/);
    const single=readProject({...doc,single:true},catalogue);
    assert.equal(single.boards.length,1);
    assert.deepEqual(readProject(single,catalogue),single);
    const trial=new Trial(single,modes[kind]);
    trial.hp.fill(0);
    trial.finished=true;
    assert.equal(trial.advance(),null);
  }
  assert.throws(()=>readProject({...build("home"),single:true},catalogue),/format/);
});

test("only extended builder projects can contain placements in the outer strip",()=>{
  const doc=build("builder");
  const trap={key:"Mine",x:33,y:33,level:1};
  doc.boards[1].items.push(trap);
  assert.throws(()=>readProject(doc,catalogue),/placement/);
  const parsed=readProject({...doc,extended:true},catalogue);
  assert.equal(boardSize(parsed),34);
  assert.equal(new Trial(parsed,modes.builder,1).size,34);
  assert.deepEqual(readProject(parsed,catalogue),parsed);
  trap.x=34;
  assert.throws(()=>readProject({...doc,extended:true},catalogue),/placement/);
  assert.throws(()=>readProject({...build("capital"),extended:true},catalogue),/format/);
});

test("single districts validate the hall by district identity, including on reimport",()=>{
  const doc=build("capital");
  const single={...doc,single:true,boards:[doc.boards[1]]};
  assert.deepEqual(readProject(single,catalogue),single);
  for(const id of ["CapitalPeakDistrict","unlisted"]) {
    assert.throws(()=>readProject({...single,boards:[{...single.boards[0],id}]},catalogue));
  }
});

test("the catalogue contains 15 Builder Bases and 30 Capital layouts across all nine districts",()=>{
  const entries=JSON.parse(readFileSync(new URL("./web/public-plans.json",import.meta.url),"utf8"));
  const sources=new Set(), layouts=new Set(), ids=new Set();
  const builder=entries.filter(e=>e.project.kind==="builder");
  const capital=entries.filter(e=>e.project.kind==="capital");
  assert.equal(builder.length,15);
  assert.equal(capital.length,30);
  assert.equal(entries.length,builder.length+capital.length);
  for(const {project,source,level,number} of entries) {
    assert.equal(new URL(source).protocol,"https:");
    sources.add(source);
    layouts.add(JSON.stringify(project.boards.map(b=>b.items.map(p=>[p.key,p.x,p.y]).sort())));
    const [board]=project.boards;
    ids.add([board.id,level,number].join("/"));
    const paired=project.kind==="builder" && level>=6;
    assert.equal(!!project.single,!paired);
    assert.equal(project.boards.length,paired?2:1);
    const district=project.kind==="capital" && board.id!=="CapitalPeakDistrict";
    const halls=board.items.filter(p=>p.key===(district?"District Hall":hall(project.kind,0)));
    assert.deepEqual(halls.map(p=>p.level),[level]);
    if(district) {
      assert.ok(board.obstacles.some(p=>p.type>=62 && p.type<=69));
      // The photographed Barbarian Camps have dry crossings between pools.
      const bridges=board.obstacles.filter(p=>p.type>=4 && p.type<=11);
      assert.equal(bridges.length>0,board.id!=="BarbarianCampDistrict",project.name);
      if(board.id==="BarbarianCampDistrict" && level===3) {
        for(const y of [29,34,35,36])
          assert.ok(board.items.some(p=>p.key==="Wall" && p.x===35 && p.y===y));
      }
      assert.ok(board.obstacles.some(p=>p.type===1 || p.type===42));
    } else if(project.kind==="builder") {
      assert.deepEqual(project.boards.map(b=>b.id),paired?["builder","outpost"]:["builder"]);
    }
  }
  assert.equal(sources.size,entries.length);
  assert.equal(layouts.size,entries.length);
  assert.equal(ids.size,entries.length);
  for(const [level,count] of Object.entries({3:1,4:1,5:2,6:3,7:2,8:2,9:2,10:2})) {
    assert.deepEqual(builder.filter(e=>e.level===Number(level)).map(e=>e.number),[1,2,3].slice(0,count));
  }
  const {districts}=districtCatalogue();
  assert.deepEqual(new Set(capital.map(e=>e.project.boards[0].id)),new Set(districts));
  for(const id of districts) {
    const plans=capital.filter(e=>e.project.boards[0].id===id);
    const levels=[...new Set(plans.map(p=>p.level))].sort((a,b)=>a-b);
    assert.ok(levels.length>=2,id);
    if(id==="CapitalPeakDistrict") {
      assert.deepEqual(levels,[6,7,8,9,10]);
      for(const level of levels) assert.deepEqual(plans.filter(p=>p.level===level).map(p=>p.number),[1]);
    } else assert.equal(levels.length,plans.length,id);
  }
});

test("a power between simultaneous drops leaves the second unit ready in live play and replay",async()=>{
  const unit={type:"giant",actor:"Giant",powers:[{id:"block",active:true}]};
  const army={giant:{type:"giant",count:2,members:[unit]}};
  const frame=t=>[t,[],t?[22,11].map(id=>[id,1,1,1,100,100,-1,0,1,0]):[],[],[]];
  const request=async({until})=>({engine:"libg",actors:{1:"Giant"},rejected:[],deployed:{11:0,22:2},
    frames:[frame(0),frame(3),frame(until)],score:{finalized:false}});
  const trial=new NativeTrial(build("builder"),modes.builder,0,null,null,army,request,()=>{},assert.fail);
  const drop={type:"giant",at:0,x:0,y:12};
  trial.log=[drop,{power:"unit",card:"giant",at:0},{...drop}];
  await trial.load(0);
  trial.display(3);
  for(const state of [trial,trial.replay()(240)]) {
    assert.equal(state.units.find(u=>u.id===11).readyAt,Infinity);
    assert.equal(state.units.find(u=>u.id===22).readyAt,0);
  }
});

test("a shot launched at a window boundary has the same direction live and in replay",async()=>{
  const frame=t=>[t,[],[],[],[]];
  const sample=(tick,x,y)=>[tick,[[502000000,78000032,x,y]],[]];
  const launch=sample(750,15090,7761);
  let release;
  const pending=new Promise(resolve=>{ release=resolve; });
  async function request({from,until}) {
    if(from) await pending;
    const samples=from?[launch,sample(752,15253,7815)]:[launch];
    return {engine:"libg",frames:[frame(from),frame(until)],actors:{},rejected:[],
      score:{finalized:false},fire:{first:from?750:0,samples,hints:{}}};
  }
  const trial=new NativeTrial(build("capital"),modes.capital,0,null,null,{},request,()=>{},assert.fail);
  await trial.load(0);
  trial.display(239);
  const next=trial.load(240);
  assert.equal(trial.step(),false);
  assert.equal(trial.tick,239);
  release();
  await next;
  assert.ok(trial.step());
  assert.equal(trial.tick,240);
  assert.deepEqual(trial.flight.shots[0].slice(4),[163,54]);
  assert.deepEqual(trial.replay()(240).flight.shots,trial.flight.shots);
});

test("editor anchors preserve scale and distinguish the visible border from placement cells",()=>{
  assert.equal(SIZE.builder,28);
  assert.equal(visibleSize(SIZE.builder,"builder"),34);
  assert.equal(visibleSize(SIZE.builder,"builder",true),28);
  assert.equal(visibleSize(SIZE.capital,"capital"),50);
  for(const [atlasWidth,atlasHeight,origin,span] of [[384,384,192,3],[512,600,260,6]]) {
    const art={atlasWidth,atlasHeight,left:atlasWidth/2-28,top:origin,width:56,height:84};
    assert.deepEqual(atlasPlacement(art,span),{dx:-1,dy:-.75*span,width:2,height:3});
  }
  assert.equal(atlasPlacement({atlasWidth:150,atlasHeight:150},1),null);
});

test("all four trap directions survive import and reach the local trial at board edges",()=>{
  const directions=["se","sw","nw","ne"];
  for(const [kind,key] of [["builder","Push Trap"],["capital","Log Trap"]]) {
    const palette={...modes[kind],[key]:{...entry("trap",2),modes:directions}};
    const cat={...catalogue,modes:{...modes,[kind]:palette}};
    const doc=build(kind);
    for(const [i,mode] of directions.entries()) {
      doc.boards[0].items.push({key,level:1,mode,x:i*3,y:SIZE[kind]-2});
    }
    const parsed=readProject(doc,cat);
    const game=new Trial(parsed,palette);
    assert.deepEqual(game.targets.slice(1).map(t=>t.mode),directions);
    doc.boards[0].items[1].mode="up";
    assert.throws(()=>readProject(doc,cat),/mode/);
  }
});

test("trap effects fit the whole animation even when only the fuse is visible initially",()=>{
  const bounds=[1,1,93,138];
  for(const span of [2,4]) {
    const trap={group:"trap",key:"Mine"};
    const pose=sheetPlacement({rest:[55,123,7,7],bounds},span,trap);
    assert.equal(pose.scale,sheetPlacement({bounds},span,trap).scale);
    assert.ok(pose.scale>0 && pose.scale*93<=span*.9 && pose.scale*138<=span*1.12);
    assert.deepEqual([pose.cx,pose.cy],[58.5,126.5]);
  }
});

test("debris stays at ground level regardless of the intact building's anchor",()=>{
  const bounds=[3,5,100,60];
  const pose=sheetPlacement({rest:[1,1,1,1],bounds},6,{group:"rubble"});
  assert.deepEqual([pose.cx,pose.cy,pose.base],[53,38,0]);
  assert.ok(pose.scale*100<6);
});

test("district defenses track their target and resume scanning when it leaves",()=>{
  const doc=build("capital");
  doc.boards[0].items.push({key:"Cannon",x:10,y:12,level:1});
  const trial=new Trial(doc,modes.capital);
  const cannon=trial.targets[1], item=trial.items[1];
  const id="capital:Cannon/1";
  const timeline=Array.from({length:32},(_,i)=>31-i);
  trial.clips={buildings:{[id+"/aim"]:"turret"},sheets:{turret:{original:32,timeline}}};
  const frame=ms=>scenery(trial,id,item,1,ms,trial.tick).frame;
  const unit={x:cannon.x,y:cannon.y+4,hp:100};
  trial.units=[unit];
  trial.defend(cannon);
  assert.equal(frame(0),timeline[8]);
  assert.equal(frame(3000),timeline[8]);
  unit.x+=20;
  trial.defend(cannon);
  assert.notEqual(frame(0),frame(3000));
});

test("the Capital Hall opening and Crusher strike play once on the combat clock",()=>{
  const target={awake:10,fired:22};
  const trial={targets:[target],clips:{
    buildings:{"capital:Capital Hall/1":"roof","capital:Crusher/1/impact":"strike"},
    sheets:{roof:{original:90,fps:20},strike:{original:10,fps:20}}
  }};
  const pose=(key,tick)=>scenery(trial,"capital:"+key+"/1",{key},0,0,tick);
  assert.equal(pose("Capital Hall",10).frame,0);
  assert.equal(pose("Capital Hall",37).frame,27);
  assert.equal(pose("Capital Hall",250).frame,89);
  assert.deepEqual(pose("Crusher",24),{key:"strike",elapsed:100});
  assert.equal(pose("Crusher",32),null);
});

test("builder starter levels and chosen camps survive creation, reload and play",()=>{
  const builder={...modes.builder,"Builder Hall":{...entry("hall",4,1),hp:Array(10).fill(600)},
    "Army Camp":entry("army",3),"Reinforcement Camp":entry("army",3,2)};
  const cat={...catalogue,modes:{...modes,builder}};
  for(const sample of [false,true]) for(const level of [1,6,10]) {
    for(const camps of ["none","army","reinforcement","both"]) {
      const doc=createProject(cat,"builder","Test",sample,{level,camps});
      const copy=readProject(JSON.parse(JSON.stringify(doc)),cat);
      assert.equal(copy.boards[0].items[0].level,level);
      const names=copy.boards.map(b=>b.items.filter(p=>p.key.endsWith("Camp")).map(p=>p.key));
      assert.deepEqual(names[0],["both","army"].includes(camps)?["Army Camp"]:[]);
      assert.deepEqual(names[1],["both","reinforcement"].includes(camps)?["Reinforcement Camp"]:[]);
      const trial=new Trial(copy,builder);
      assert.ok(trial.deploy("scout",0,10));
      trial.step();
      assert.deepEqual(copy,doc);
    }
  }
  for(const level of [0,11]) assert.throws(()=>createProject(cat,"builder","Test",false,{level}),/placement/);
});

function districtCatalogue() {
  const terrainArt={};
  for(let id=1;id<=77;id++) {
    const w=id===61 ? 5 : id===77 ? 4 : id>=62 && id<=69 ? 2+Math.floor((id-62)/2) : 1;
    const passable=(id>=4 && id<=11) || id===71 || id===72;
    terrainArt[id]={w,h:w,water:id<=60,passable,buildable:false};
  }
  const deployAreas={
    CapitalPeakDistrict:[48,24,2,3], BarbarianCampDistrict:[48,26,1,23],
    WizardValleyDistrict:[48,0,2,50], BalloonLagoonDistrict:[48,15,2,20],
    BuilderWorkshopDistrict:[48,32,2,2], DragonCliffDistrict:[48,20,2,5],
    GolemQuarryDistrict:[49,0,1,35], SkeletonParkDistrict:[48,25,5,4], GoblinMinesDistrict:[48,0,2,50],
  };
  return {modes,districts:Object.keys(deployAreas),terrainArt,deployAreas};
}

test("photographed shores leave an open deployment lane and cannot hide overlaps",()=>{
  const cat=districtCatalogue(), id="DragonCliffDistrict";
  const lake=[22,23,24].flatMap(y=>[{type:14,x:48,y},{type:1,x:47,y}]);
  const terrain=districtTerrain(cat,id,lake);
  const zone=districtZone({size:50,terrain,items:[],effects:[]});
  for(const y of [22,23,24]) {
    assert.equal(zone.reachable[y*50+48],0);
    assert.equal(zone.reachable[y*50+49],1);
    assert.equal(terrain.canBuild(48,y,1,1),false);
  }
  for(const bad of [lake.slice(0,2),lake.slice(0,-1),[...lake,lake[0]],
                    [...lake,{type:1,x:49,y:22}],[{type:5,x:48,y:22}],[{type:62,x:48,y:22}]]) {
    assert.throws(()=>districtTerrain(cat,id,bad),/overlap/);
  }
});

test("new districts inherit the measured terrain, keep an accessible hall and survive export",()=>{
  const cat=districtCatalogue();
  const plans=JSON.parse(readFileSync(new URL("./web/public-plans.json",import.meta.url),"utf8"));
  cat.districtObstacles=Object.fromEntries(plans.filter(p=>p.project.kind==="capital").map(({project})=>{
    const [board]=project.boards;
    return [board.id,board.obstacles];
  }));
  const doc=createProject(cat,"capital","Districts");
  assert.deepEqual(readProject(JSON.parse(JSON.stringify(doc)),cat),doc);
  for(const [index,board] of doc.boards.entries()) {
    assert.deepEqual(board.obstacles,cat.districtObstacles[board.id]);
    const terrain=districtTerrain(cat,board.id,board.obstacles);
    const [x,y]=terrain.deploy;
    const trial=new Trial(doc,modes.capital,index,null,terrain);
    assert.ok(trial.deploy("guard",x,y));
    assert.ok(trial.districtRoutes().next[y*50+x]>=0,board.id);
  }
});

test("every walkable district tile has a route to the hall, including each deployment area",()=>{
  const cat=districtCatalogue(), doc=createProject(cat,"capital","Districts");
  for(const [index,board] of doc.boards.entries()) {
    const terrain=districtTerrain(cat,board.id);
    const [x,y,w,h]=terrain.deploy;
    assert.ok(x+w<=50 && y+h<=50);
    const trial=new Trial(doc,modes.capital,index,null,terrain);
    assert.ok(trial.deploy("guard",x,y));
    const {next:routes}=trial.districtRoutes();
    assert.ok(routes.every((next,i)=>next>=0 || terrain.blocked[i]),board.id);
  }
});

test("district footprints, bridges and deployment cells reject building and wall placements",()=>{
  const cat=districtCatalogue(), doc=createProject(cat,"capital","Peak");
  const board=doc.boards[0], terrain=districtTerrain(cat,board.id);
  assert.ok(board.terrain);
  for(const [x,y] of [[44,11],[44,25],[48,25],[2,2]]) {
    assert.ok(!fits(board.items,modes.capital,50,{key:"Wall",x,y},-1,terrain));
  }
  assert.ok(!fits(board.items,modes.capital,50,{key:"Cannon",x:42,y:10},-1,terrain));
  assert.ok(fits(board.items,modes.capital,50,{key:"Cannon",x:39,y:10},-1,terrain));
  board.items.push({key:"Wall",x:44,y:25,level:1});
  assert.throws(()=>readProject(doc,cat),/terrain/);
  delete board.terrain;
  assert.deepEqual(readProject(doc,cat),doc); // Keep old flat layouts editable.
});

test("imported terrain retains the exact river and bridge cells, ignoring untrusted traversal flags",()=>{
  const cat=districtCatalogue(),doc=createProject(cat,"capital","River");
  doc.boards[0].obstacles=Array.from({length:50},(_,y)=>({type:y===18?4:42,x:40,y,passable:true}));
  const clean=readProject(doc,cat),board=clean.boards[0];
  assert.deepEqual(readProject(JSON.parse(JSON.stringify(clean)),cat),clean);
  const terrain=districtTerrain(cat,board.id,board.obstacles);
  assert.notEqual(terrain,districtTerrain(cat,board.id));
  assert.equal(terrain.blocked[18*50+40],0);
  assert.equal(terrain.blocked[17*50+40],1);
  const game=new Trial(clean,modes.capital,0,null,terrain);
  assert.ok(game.canDeploy(37,18));
  assert.equal(game.canDeploy(40,17),false);
  for(const entry of [{type:4,x:40,y:18},{type:42,x:48,y:25},{type:42,x:25,y:25},
    {type:999,x:4,y:5},{type:5,x:-1,y:0},{type:5,x:.1,y:2}]) {
    const bad=structuredClone(doc);bad.boards[0].obstacles.push(entry);
    assert.throws(()=>readProject(bad,cat));
  }
});

test("district deployment and movement use the same terrain across waves",()=>{
  const cat=districtCatalogue(), doc=createProject(cat,"capital","Peak");
  const terrain=districtTerrain(cat,doc.boards[0].id);
  const trial=new Trial(doc,modes.capital,0,null,terrain);
  assert.ok(!trial.deploy("scout",44,27)); // Water.
  assert.ok(!trial.deploy("scout",31,25)); // Fourth tile past the hall.
  assert.ok(trial.canDeploy(0,25)); // The bridge leads to the far bank.
  assert.ok(trial.canDeploy(48,27));
  assert.ok(trial.deploy("scout",48,26));
  let bridge=false;
  for(let i=0;i<800 && !trial.finished;i++) {
    trial.step();
    const x=Math.floor(trial.units[0].x),y=Math.floor(trial.units[0].y);
    assert.equal(terrain.blocked[y*50+x],0);
    if(x===44 && y===25) bridge=true;
  }
  assert.ok(bridge && trial.won);
  const partial=new Trial(doc,modes.capital,0,null,terrain);
  partial.finished=true;
  assert.equal(partial.advance().terrain,terrain);
});

test("district frontier follows a breach, excludes intact margins and survives another wave",()=>{
  const cat=districtCatalogue(), doc=createProject(cat,"capital","A");
  const terrain=districtTerrain(cat,doc.boards[0].id);
  const items=doc.boards[0].items;
  for(let y=0;y<50;y++) items.push({key:"Wall",level:1,x:37,y});
  items.push({key:"Cannon",x:31,y:9,level:1},{key:"Mine",x:33,y:20,level:1});
  const trial=new Trial(doc,modes.capital,0,null,terrain);
  const original=trial.zone.reachable;
  assert.ok(!trial.canDeploy(33,20));
  trial.strike({x:37.5,y:20.5},.1,1000);
  assert.ok(trial.canDeploy(33,20)); // Hidden mines must not reveal themselves through the overlay.
  assert.equal(trial.canDeploy(34,12),false);
  assert.equal(trial.canDeploy(35,12),false);
  assert.equal(trial.canDeploy(35,16),true);
  const count=()=>trial.zone.reachable.reduce((a,b)=>a+b,0);
  const before=count();
  trial.damage(trial.targets[51],1);
  assert.equal(count(),before);
  trial.damage(trial.targets[51],1000);
  assert.ok(count()>before);
  assert.ok(trial.deploy("guard",32,10)); // Rubble can be used.
  trial.finished=true;
  assert.deepEqual(trial.advance().zone.reachable,trial.zone.reachable);
  assert.deepEqual(new Trial(doc,modes.capital,0,null,terrain).zone.reachable,original);
});

test("temporary bridges follow cast and expiry without changing the saved district",()=>{
  const doc=build("capital"), blocked=new Uint8Array(2500),objects=[];
  for(let y=0;y<50;y++) {
    blocked[y*50+40]=1;
    objects.push({x:40,y,w:1,h:1,water:true,jumpable:true});
  }
  const ground={objects,blocked,deploy:[48,25,2,2]};
  for(const spell of ["Frost","Jump"]) {
    const trial=new Trial(doc,modes.capital,0,null,ground);
    assert.ok(!trial.canDeploy(39,20));
    trial.cast({spell,radius:2,level:1},40.5,20.5);
    assert.ok(trial.canDeploy(39,20));
    assert.ok(trial.districtRoutes().next[20*50+42]>=0);
    for(let i=0;i<140;i++) trial.step();
    assert.ok(!trial.canDeploy(39,20));
    assert.equal(blocked[20*50+40],1);
  }
});

test("validated settings survive saved copies and change which units a trap can hit",()=>{
  const doc=build("builder");
  const builder={...modes.builder,Mine:{...common.Mine,modes:["ground","air"]}};
  const cat={...catalogue,modes:{...modes,builder}};
  doc.boards[0].items.push({key:"Mine",level:1,x:1,y:12,mode:"air"});
  const trial=new Trial(readProject(doc,cat),builder);
  trial.deploy("guard",1,12);
  trial.step();
  assert.equal(trial.hp[1],1);
  trial.units[0].flying=true; trial.step();
  assert.equal(trial.hp[1],0);
  doc.boards[0].items[1].mode="bad";
  assert.throws(()=>readProject(doc,cat),/mode/);
});

test("artwork scales with its footprint and tall sprites have a height limit",()=>{
  const image={width:240,height:160};
  assert.ok(placementBounds("Mine","trap",2,image).width<1.6);
  assert.ok(placementBounds("Cannon","defense",6,image).width<4.5);
  assert.ok(placementBounds("Tower","building",6,{width:20,height:200}).height<6.1);
});

test("all modes and board types survive JSON export and import without sharing items",()=>{
  for (const kind of Object.keys(modes)) for(const sample of [false,true]) {
    const doc=build(kind,sample);
    assert.deepEqual(doc.boards.map(b=>b.id),boardIds(catalogue,kind));
    doc.boards.forEach((b,i)=>assert.equal(b.items[0].key,hall(kind,i)));
    const copy=readProject(JSON.parse(JSON.stringify(doc)),catalogue);
    assert.deepEqual(copy,doc);
    copy.boards[0].items[0].level=99;
    assert.notEqual(doc.boards[0].items[0].level,99);
  }
  assert.equal(build("builder").boards.length,2);
  assert.ok(!allowed(modes.builder,"builder",0,"Healing Hut"));
  assert.ok(allowed(modes.builder,"builder",1,"Healing Hut"));
});

test("unknown versions, missing halls, stage swaps, invalid levels, overlaps and overflows fail as a unit",()=>{
  for (const mutate of [
    d=>d.version++, d=>d.boards.pop(), d=>d.boards.reverse(), d=>d.boards[0].items.pop(),
    d=>d.boards[0].items[0].x=-1, d=>d.boards[1].items[0].level=3,
    d=>d.boards[1].items.push({key:"OTTOs Outpost",level:1,x:0,y:0}),
    d=>d.boards[0].items.push({key:"Healing Hut",level:1,x:0,y:0}),
    d=>d.boards[0].items.push({key:"Wall",level:1,x:12,y:12}),
    d=>d.boards[1].items.push({key:"Cannon",level:1,x:SIZE.builder-1,y:SIZE.builder-2}),
    d=>d.boards[0].items.push({key:"constructor",level:1,x:0,y:0}),
  ]) {
    const doc=build("builder");
    mutate(doc); assert.throws(()=>readProject(doc,catalogue));
  }
});

test("moving an item may overlap its old footprint but not a neighbour",()=>{
  const palette=modes.home;
  const items=[{key:"Wall",x:7,y:8},{key:"Cannon",x:8,y:8}];
  assert.equal(itemAt(items,palette,10,10),1);
  assert.equal(itemAt(items,palette,11,10),-1);
  assert.equal(fits(items,palette,44,{key:"Cannon",x:7,y:8},1),false);
  assert.ok(fits(items,palette,44,{key:"Cannon",x:9,y:8},1));
  assert.equal(stroke({x:1,y:3},{x:7,y:8}).length,12);
});

test("isometric and top-down pointer transforms agree on every tile of every board",()=>{
  for(const size of Object.values(SIZE)) for(const top of [true,false])
    for(let i=0;i<size*size;i++) {
      const x=i%size,y=Math.floor(i/size);
      const point=project(x+.5,y+.5,size,top);
      assert.deepEqual(unproject(...point,size,top).map(Math.floor),[x,y]);
    }
});
test("Builder trial advances on success with survivors and reinforcements, never mutates the plan",()=>{
  const doc=build("builder"), original=JSON.stringify(doc);
  const a=new Trial(doc,modes.builder);
  const mid=SIZE.builder/2;
  assert.equal(a.deploy("guard",mid,mid),false);
  assert.equal(a.advance(),null);
  assert.ok(a.deploy("guard",mid,1));
  // The unscaled 500 HP hall needs sixteen hits after the walk to the hall.
  for(let i=0;i<260 && !a.finished;i++) a.step();
  assert.equal(a.max[0],500);
  assert.ok(a.won);
  const b=a.advance();
  assert.equal(b.index,1);
  assert.ok(b.reserve.guard>a.reserve.guard);
  assert.equal(b.percent,0);
  assert.equal(JSON.stringify(doc),original);
});

test("damage rounds up on a partial hit count and never awards a clear with one building left",()=>{
  for(const kind of ["builder","capital"]) {
    const trial=new Trial(build(kind),modes[kind]);
    trial.buildings=Array.from({length:3},(_,i)=>({i,group:i?"defense":"hall"}));
    trial.hp=[1,0,1];
    assert.equal(trial.percent,34);
    trial.buildings.push(...Array.from({length:98},(_,i)=>({i:i+3,group:"defense"})));
    trial.hp=trial.buildings.map((_,i)=>i===0?1:0);
    assert.equal(trial.percent,99);
    assert.equal(trial.won,false);
    trial.hp[0]=0;
    assert.equal(trial.percent,100);
  }
});

test("capital waves retain partial damage and spent traps only in the same district",()=>{
  const doc=build("capital");
  doc.boards[0].items.push({x:25,y:2,key:"Mine",level:1});
  const a=new Trial(doc,modes.capital);
  a.deploy("scout",25,1);
  for(let i=0;i<130;i++) a.step();
  assert.equal(a.hp[1],0);
  assert.ok(a.hp[0]>0 && a.hp[0]<a.max[0]);
  a.finished=true;
  const b=a.advance();
  assert.equal(b.wave,2);
  assert.deepEqual(b.hp,a.hp);
  assert.notEqual(b.hp,a.hp);
  const other=new Trial(doc,modes.capital,1);
  assert.deepEqual(other.hp,other.max);
});

const ground={hp:3000,dps:125,range:1.25,speed:2,flying:false};
const air={...ground,flying:true,range:6};
function localCard(id,stats) {
  return {id,name:id,alias:id,images:{icon:"/portrait/"+id},levels:[1],stats:{1:stats}};
}
test("Builder machines have separate levels, one deployment per stage and an ability cooldown",()=>{
  const heroes=[localCard("machine",ground),localCard("copter",air)];
  const roster=trialArmy({heroes},{heroes:heroes.map(({id})=>({id,level:1}))});
  const doc=build("builder");
  const a=new Trial(doc,modes.builder,0,null,null,roster);
  assert.ok(a.deploy("machine",1,12));
  assert.ok(!a.deploy("copter",0,12));
  assert.equal(a.hero.flying,false);
  assert.equal(a.heroCharge,1);
  assert.ok(a.activateHero());
  assert.equal(a.activateHero(),false);
  for(let i=0;i<280;i++) a.step();
  assert.ok(a.won);
  const b=a.advance();
  assert.deepEqual(b.reserve,{machine:1,copter:1});
  assert.ok(b.deploy("copter",0,12));
  assert.equal(b.hero.flying,true);
  assert.equal(b.reserve.machine,0);
  assert.equal(b.deploy("machine",0,12),false);
});
test("Capital squads consume one card, spells affect the board and waves refresh the army",()=>{
  const squad={...localCard("squad",ground),members:[{count:2,stats:{1:ground}},{count:1,stats:{1:air}}]};
  const spell=localCard("Lightning",{radius:2,damage:150});
  const roster=trialArmy({units:[squad],spells:[spell]},{
    units:[{id:"squad",level:1,count:1}],spells:[{id:"Lightning",level:1,count:1}]});
  const a=new Trial(build("capital"),modes.capital,0,null,null,roster);
  assert.ok(a.deploy("squad",1,25));
  assert.equal(a.units.length,3);
  assert.deepEqual(a.units.map(u=>u.flying),[false,false,true]);
  assert.ok(!a.deploy("squad",1,25));
  assert.ok(!a.deploy("Lightning",-1,3));
  assert.ok(a.deploy("Lightning",25,25));
  assert.equal(a.hp[0],a.max[0]-150);
  assert.ok(!a.deploy("Lightning",25,25));
  a.finished=true;
  const next=a.advance();
  assert.equal(next.hp[0],a.hp[0]);
  assert.deepEqual(next.reserve,{squad:1,Lightning:1});
  assert.equal(next.units.length,0);
});

test("planned spells are previews until playback and direct effects expire by simulation time",()=>{
  const caster=localCard("giant",ground);
  const spells=[localCard("Lightning",{radius:2,damage:120}),localCard("Heal",{radius:5,damage:-24})];
  const roster=trialArmy({units:[{...caster,members:[{count:1,stats:caster.stats}]}],spells},{
    units:[{id:"giant",level:1,count:1}],spells:spells.map(({id})=>({id,level:1,count:1}))});
  const doc=build("capital");
  const preview=new Trial(doc,modes.capital,0,null,null,roster);
  assert.ok(preview.deploy("Lightning",25,25,true));
  assert.deepEqual(preview.hp,preview.max);
  assert.equal(preview.effects.length,1);
  const live=new Trial(doc,modes.capital,0,null,null,roster);
  assert.ok(live.deploy("giant",0,25));
  assert.ok(live.deploy("Heal",0,25));
  const unit=live.units[0];
  unit.hp-=100;
  for(let i=0;i<10;i++) live.step();
  assert.equal(unit.hp,unit.max-76);
  for(let i=0;i<140;i++) live.step();
  assert.equal(live.effects.length,0);
});
