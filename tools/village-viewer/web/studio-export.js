// Client-side exports. Only the two rendered canvases and their public labels are encoded.
export function download(blob,name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),60000);
}

const word = n => [n & 255,n >> 8];
const rgb = n => [(n>>10)*8+4, ((n>>5)&31)*8+4, (n&31)*8+4];
const bin = (p,i) => ((p[i]>>3)<<10) | ((p[i+1]>>3)<<5) | (p[i+2]>>3);

// Median cut palette from the actual board. Reserve entries for transparent
// deltas, overlay text and bright effects that might not exist at tick zero.
function palette(pixels) {
  const hist = new Uint32Array(32768);
  for (let i=0;i<pixels.length;i+=4) hist[bin(pixels,i)]++;
  const colors = [];
  for (let i=0;i<hist.length;i++) if (hist[i]) colors.push({v:rgb(i),weight:Math.sqrt(hist[i])});
  function box(entries) {
    const low=[255,255,255], high=[0,0,0];
    let weight=0;
    for (const {v,weight:w} of entries) {
      weight+=w;
      for(let d=0;d<3;d++) {
        low[d]=Math.min(low[d],v[d]);
        high[d]=Math.max(high[d],v[d]);
      }
    }
    const ranges=high.map((v,i)=>v-low[i]);
    const width=Math.max(...ranges);
    return {entries,axis:ranges.indexOf(width),weight,priority:weight*width*width};
  }
  const boxes=[box(colors)];
  while(boxes.length<248) {
    boxes.sort((a,b)=>a.priority-b.priority);
    if (!boxes.at(-1).priority) break;
    const {entries,axis,weight}=boxes.pop();
    entries.sort((a,b)=>a.v[axis]-b.v[axis]);
    let sum=0, i=0;
    while(sum<weight/2 && i<entries.length-1) sum+=entries[i++].weight;
    boxes.push(box(entries.slice(0,i)),box(entries.slice(i)));
  }
  const table=[[0,0,0],[255,255,255],[255,204,82],[129,204,255],[255,80,40],[225,115,255],[160,245,80],[0,0,0]];
  for(const {entries,weight} of boxes) {
    table.push([0,1,2].map(d=>Math.round(entries.reduce((n,c)=>n+c.v[d]*c.weight,0)/weight)));
  }
  while(table.length<256) table.push([0,0,0]);
  const lookup = new Uint8Array(32768);
  for(let i=0;i<lookup.length;i++) {
    const [r,g,b]=rgb(i);
    let best=Infinity;
    for(let k=1;k<256;k++) {
      const c=table[k];
      const error=(c[0]-r)**2 + (c[1]-g)**2 + (c[2]-b)**2;
      if(error<best) {best=error;lookup[i]=k;}
    }
  }
  return {bytes:table.flat(),lookup};
}

function lzw(indices) {
  const next = new Uint16Array(4096*256);
  const bytes = [];
  let size=9, limit=258, bits=0, pending=0;
  function code(n) {
    pending |= n << bits;
    bits+=size;
    while(bits>=8) {
      bytes.push(pending&255);
      pending >>>= 8;
      bits-=8;
    }
  }
  code(256);
  let prefix=indices[0];
  for(let i=1;i<indices.length;i++) {
    const v=indices[i], key=prefix*256+v;
    if(next[key]) {prefix=next[key];continue;}
    code(prefix);
    if(limit === (1<<size) && size<12) size++;
    if(limit<4096) next[key]=limit++;
    else {code(256);next.fill(0);limit=258;size=9;}
    prefix=v;
  }
  code(prefix);
  if(limit === (1<<size) && size<12) size++;
  code(257);
  if(bits) bytes.push(pending&255);
  const chunks=[8];
  for(let i=0;i<bytes.length;i+=255) chunks.push(Math.min(255,bytes.length-i),...bytes.slice(i,i+255));
  chunks.push(0);
  return chunks;
}

export function gifEncoder(width,height) {
  let colors;
  const previous = new Uint8Array(width*height);
  const buffers = ["GIF89a"];
  return {
    add(pixels,delay) {
      if(!colors) {
        colors=palette(pixels);
        buffers.push(new Uint8Array([...word(width),...word(height),247,0,0,...colors.bytes,
          33,255,11]),"NETSCAPE2.0",new Uint8Array([3,1,0,0,0]));
      }
      const indices=new Uint8Array(previous.length);
      let left=width, top=height, right=0, bottom=0;
      for(let i=0;i<indices.length;i++) {
        const color=colors.lookup[bin(pixels,4*i)];
        if(color===previous[i]) continue;
        indices[i]=previous[i]=color;
        const x=i%width, y=Math.floor(i/width);
        left=Math.min(left,x);right=Math.max(right,x);
        top=Math.min(top,y);bottom=Math.max(bottom,y);
      }
      if(left>right) left=top=0;
      const w=right-left+1,h=bottom-top+1, cropped=new Uint8Array(w*h);
      for(let y=0;y<h;y++) {
        const start=(top+y)*width+left;
        cropped.set(indices.subarray(start,start+w),y*w);
      }
      const frame=new Uint8Array([33,249,4,5,...word(delay),0,0,44,...word(left),...word(top),...word(w),...word(h),0]);
      buffers.push(frame,new Uint8Array(lzw(cropped)));
    },
    finish:()=>new Blob([...buffers,";"],{type:"image/gif"}),
  };
}

function compose(ctx, slots, tick, clock) {
  const {width,height}=ctx.canvas;
  const w = width/slots.length;
  ctx.fillStyle="#1c1e27";
  ctx.fillRect(0,0,width,height);
  for (const [i,s] of slots.entries()) {
    const image=s.iframe.contentDocument.getElementById("board");
    const scale=Math.min(w/image.width,(height-60)/image.height);
    const offset=i*w;
    ctx.fillStyle=i?"#87cafa":"#ffc46a";
    ctx.fillRect(offset,0,w,3);
    ctx.font="20px 'Lilita One',sans-serif";
    ctx.textAlign="left";
    ctx.fillText(s.title.value || (i?"B":"A"),offset+13,29,w-135);
    ctx.textAlign="right";
    ctx.fillText(`${s.status.pct}%  ${'★'.repeat(s.status.stars)}${'☆'.repeat(3-s.status.stars)}`,offset+w-13,29);
    ctx.drawImage(image,offset+(w-image.width*scale)/2,36+(height-60-image.height*scale)/2,image.width*scale,image.height*scale);
    ctx.fillStyle="#e1e3ec";
    ctx.font="600 14px 'Source Sans 3',sans-serif";
    ctx.fillText(clock(Math.min(tick,s.data.result.finalTick)),offset+w-12,height-8);
    ctx.textAlign="left";
    ctx.fillText(s.stats.textContent,offset+12,height-8,w-95);
  }
  ctx.fillStyle="#474c59";
  if(slots.length>1) ctx.fillRect(w-1,4,2,height-4);
}

// A single VP8 track with millisecond cluster timecodes. Use the replay
// clock, not the screen refresh rate or time spent loading sprites.
const be = (n, size=4) => Uint8Array.from({length:size}, (_,i)=> (n >>> (8*(size-1-i))) & 255);
function ebml(id, ...payload) {
  const blob = new Blob(payload);
  if (blob.size >= 0x10000000) throw Error(document.documentElement.lang==="fr" ?
    "Extrait trop volumineux. Réduis sa durée." : "Clip too large. Shorten the range.");
  return new Blob([be(id,Math.ceil(Math.log2(id+1)/8)),be(0x10000000 + blob.size),blob]);
}

function webm(width, height, duration, count, chunks) {
  const header = ebml(0x1a45dfa3,ebml(0x4286,be(1,1)),ebml(0x42f7,be(1,1)),ebml(0x42f2,be(4,1)),
    ebml(0x42f3,be(8,1)),ebml(0x4282,"webm"),ebml(0x4287,be(2,1)),ebml(0x4285,be(2,1)));
  const length = new DataView(new ArrayBuffer(8));
  length.setFloat64(0,duration);
  const info = ebml(0x1549a966,ebml(0x2ad7b1,be(1000000)),ebml(0x4489,length),
    ebml(0x4d80,"Playground"),ebml(0x5741,"Playground"));
  const track = ebml(0x1654ae6b,ebml(0xae,ebml(0xd7,be(1,1)),ebml(0x73c5,be(1,1)),
    ebml(0x83,be(1,1)),ebml(0x86,"V_VP8"),ebml(0x23e383,be(Math.round(duration*1e6/count))),
    ebml(0xe0,ebml(0xb0,be(width,2)),ebml(0xba,be(height,2)))));
  const clusters = [];
  let blocks = [], start = 0;
  for (const {key, time, bytes} of chunks) {
    if (key && blocks.length) {
      clusters.push(ebml(0x1f43b675,...blocks));
      blocks=[];
    }
    if (!blocks.length) {
      start=time;
      blocks.push(ebml(0xe7,be(start)));
    }
    blocks.push(ebml(0xa3,be(0x81,1),be(time-start,2),be(key?128:0,1),bytes));
  }
  clusters.push(ebml(0x1f43b675,...blocks));
  return new Blob([header,ebml(0x18538067,info,track,...clusters)],{type:"video/webm"});
}

async function encodeVideo(canvas,draw,duration,signal) {
  const {width,height}=canvas;
  const rate=20, count=Math.max(2,Math.ceil(duration*rate/1000));
  const chunks=[];
  let failure, size=0;
  const encoder=new VideoEncoder({
    output(chunk) {
      const bytes=new Uint8Array(chunk.byteLength);
      chunk.copyTo(bytes);
      size+=bytes.length;
      chunks.push({key:chunk.type==="key",time:Math.round(chunk.timestamp/1000),bytes});
    },
    error(e) {failure=e;},
  });
  try {
    encoder.configure({codec:"vp8",width,height,bitrate:3800000,framerate:rate});
    for(let i=0;i<count;i++) {
      if(failure) throw failure;
      if(size>250000000) throw Error(document.documentElement.lang==="fr"?"Réduis la durée.":"Shorten the clip.");
      await draw(i/(count-1));
      const frame=new VideoFrame(canvas,{timestamp:Math.round(i*duration*1000/count)});
      try {encoder.encode(frame,{keyFrame:i%(rate*3)===0});}
      finally {frame.close();}
      if(encoder.encodeQueueSize>8) await encoder.flush();
    }
    await encoder.flush();
    signal.throwIfAborted();
    if(failure || chunks.length!==count) throw failure || Error("WebM");
    return webm(width,height,duration,count,chunks);
  } finally {if(encoder.state!=="closed") encoder.close();}
}

const paint = () => new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
export async function exportClip({slots,seek,from,to,speed,format,clock,progress,signal}) {
  const canvas=document.createElement("canvas");
  const gif=format==="GIF";
  canvas.width=(gif?480:720)*slots.length;
  canvas.height=(gif?480:720)+60;
  const ctx=canvas.getContext("2d",{alpha:false,willReadFrequently:gif});
  const duration=(to-from)*16/speed;
  const draw=async k=>{
    const time=from+(to-from)*k;
    signal.throwIfAborted();
    seek(time);
    await paint();
    compose(ctx,slots,time,clock);
    progress(Math.round(100*k));
  };
  if (gif) {
    const count=Math.max(2,Math.min(900,Math.ceil(duration/100)));
    const encoder=gifEncoder(canvas.width,canvas.height);
    let previous=0;
    for(let i=0;i<count;i++) {
      await draw(i/(count-1));
      const elapsed=Math.round(duration*(i+1)/count/10);
      encoder.add(ctx.getImageData(0,0,canvas.width,canvas.height).data,Math.max(2,elapsed-previous));
      previous=elapsed;
    }
    download(encoder.finish(),"playground.gif");
    return;
  }
  if (globalThis.VideoEncoder && globalThis.VideoFrame &&
      (await VideoEncoder.isConfigSupported({codec:"vp8",width:canvas.width,height:canvas.height})).supported) {
    download(await encodeVideo(canvas,draw,duration,signal),"playground.webm");
    return;
  }
  if (!globalThis.MediaRecorder?.isTypeSupported("video/webm") || !canvas.captureStream) {
    throw Error(document.documentElement.lang==="fr"?"WebM indisponible sur ce navigateur.":"WebM unavailable in this browser.");
  }
  await draw(0);
  const stream=canvas.captureStream(30);
  const chunks=[];
  try {
    const recorder=new MediaRecorder(stream,{mimeType:"video/webm",videoBitsPerSecond:6500000});
    const stopped = new Promise((resolve,reject)=>{
      recorder.ondataavailable=e=>{if(e.data.size) chunks.push(e.data);};
      recorder.onstop=resolve;
      recorder.onerror=e=>reject(e.error);
    });
    recorder.start();
    const start=performance.now();
    try {
      while(performance.now()-start<duration) await draw((performance.now()-start)/duration);
      await draw(1);
      await new Promise(resolve=>setTimeout(resolve,100));
    } finally {
      if(recorder.state!=="inactive") recorder.stop();
      await stopped;
    }
    download(new Blob(chunks,{type:"video/webm"}),"playground.webm");
  } finally {stream.getTracks().forEach(t=>t.stop());}
}
