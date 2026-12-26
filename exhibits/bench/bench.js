// MA-07 workbench. Display the shipped CAD triangles with an orthographic
// depth buffer. The pixel IDs support picking even when WebGL is unavailable.
(async () => {
  'use strict';
  await window.Lunar?.ready;
  const host=document.getElementById('build');
  if(!host) return;
  const find=id=>host.querySelector('#'+id);
  const data=window.MA07, api=window.Lunar?.api;
  const canvas=find('draft'), ctx=canvas.getContext('2d');
  const choice=find('solid'), spread=find('spread'), single=find('single');
  const unpack=b64=>Uint8Array.from(atob(b64),c=>c.charCodeAt(0));
  const {sin,cos,ceil,floor,min,max,round,hypot}=Math;
  const pad=n=>String(n).padStart(2,'0');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const role={
    'equipment-bus':'The central body carries the avionics cover, sensor bridge and cargo bay.',
    'lower-bulkhead':'A four-bore plate closes the underside of the main equipment bus.',
    'thrust-truss':'A pair of crossmembers connects the four thrust pods to the body.',
    'truss-fairing':'A cover follows each crossmember out toward the propulsion pods.',
    'side-rail':'Two rails run alongside the equipment bus between the crossmembers.',
    'bus-collar':'The bus collar sits at the interface between the body and the upper cover.',
    'avionics-shell':'This upper enclosure sits above the bus and below the dorsal hatch.',
    'thermal-break':'A spacer separates the upper cover from the equipment bus.',
    'dorsal-hatch':'The top access plate lifts clear of the avionics shell as you separate the assembly.',
    'panel-inset':'This insert fits into the top face of the access hatch.',
    'optical-bridge':'The front carrier supports the lens assembly used for the nose camera.',
    'visor-frame':'This plate surrounds the forward optics. Isolate it to see the three openings.',
    'lens-flange':'A mounting ring locates the lens barrel on the front of the optical bridge.',
    'lens-barrel':'The hollow barrel surrounds the optical path of the forward camera.',
    'cargo-bay':'The rear bay holds three sample cartridges. The game tracks loose ore separately.',
    'sample-cartridge':'Three identical containers sit in the cargo bay behind the central bus.',
    'landing-runner':'Two long skids form the lower contact surfaces of the concept.',
    'crush-pad':'Four pads sit below the chassis, two on each runner.',
    'extractor-yoke':'The yoke supports the mining tool beneath the body.',
    'gimbal':'The rotating joint points the cutter. Watch it move in the flight replay above.',
    'comms-mount':'This mounting plate carries the antenna above the rear of the body.',
    'propulsion-case':'Four identical housings sit at the ends of the trusses. The flight model uses the pod positions to calculate turning forces.',
    'pod-cap':'The top cover closes each propulsion case above the manifold.',
    'manifold':'This ring sits inside the pod assembly at the base of the case.',
    'fuel-inlet':'Each propulsion pod has an inlet. The flight model accounts for propellant in a shared tank.',
    'mounting-band':'One band wraps around each of the four propulsion cases.',
    'chamber':'The chamber sits below the propulsion housing, inside the nozzle assembly.',
    'throat-ring':'The narrow ring sits between the propulsion pod and the outlet.',
    'outlet-lip':'The lower rim defines the opening at the end of each thruster.'
  };
  const groups={frame:'Chassis',cap:'Avionics',hatch:'Access hatch',optics:'Optics',cargo:'Cargo',laser:'Mining tool',skids:'Landing gear',antenna:'Communications',engine:'Propulsion',bell:'Nozzle'};
  const parts=[],links=[],placements=[];
  let current,isolated=false, yaw=.56,pitch=.49,zoom=1,origin=null;
  let active=false,queued=false,animation=0,initialized=false;
  let W=0,H=0,depth,idMap,pixels;
  find('cad-kit').onclick=()=>{
    const link=document.createElement('a');
    link.href=URL.createObjectURL(new Blob([unpack(data.cad)],{type:'application/zip'}));
    link.download='MA-07-CAD.zip';
    document.body.appendChild(link);link.click();link.remove();
    setTimeout(()=>URL.revokeObjectURL(link.href),30000);
  };
  if(!data || !api || !ctx) {
    find('bench-fallback').hidden=false;
    host.classList.add('unavailable');
    return;
  }
  function decode(item,group) {
    const bytes=unpack(item.mesh);
    const microns=new Int32Array(bytes.buffer,0,item.vertices*3);
    const xyz=Float32Array.from(microns,n=>n/1e6);
    const indices=new Uint16Array(bytes.buffer,microns.byteLength);
    const lo=[Infinity,Infinity,Infinity],hi=lo.map(n=>-n);
    for(let j=0;j<microns.length;j++) {
      const k=j%3;
      lo[k]=min(lo[k],microns[j]);hi[k]=max(hi[k],microns[j]);
    }
    const size=hi.map((v,k)=>(v-lo[k])/1000);
    const center=hi.map((v,k)=>(v+lo[k])/2e6);
    const name=item.id.replaceAll('-',' ').replace(/^./,ch=>ch.toUpperCase());
    const part={...item,group,xyz,indices,points:new Float32Array(xyz.length),
      name,size,center,n:parts.length,count:0};
    parts.push(part);
    return part;
  }
  function setup() {
    const templates={};
    for(const [id,kind,parent] of data.nodes) {
      const link={id,parent:links.find(l=>l.id===parent),x:0,y:0,z:0,turn:0};
      links.push(link);
      if(!templates[kind]) {
        const opt=document.createElement('optgroup');
        opt.label=groups[kind];
        templates[kind]=data.groups[kind].map(item=>{
          const part=decode(item,kind);
          opt.append(new Option(part.name,part.id));
          return part;
        });
        choice.appendChild(opt);
      }
      for(const part of templates[kind]) for(const offset of part.centers) {
        placements.push({part,link,offset:offset.map(n=>n/1000)});
        part.count++;
      }
    }
    current=parts.find(p=>p.id==='propulsion-case');
    find('solid-count').textContent=parts.length;
    find('occurrences').textContent=placements.length;
    initialized=true;
    select(current);
  }
  // The body is the reference frame. The gimbal is the only articulated
  // internal joint. The flight engine owns all offsets and separation paths.
  function pose(t) {
    const ptr=api.frame_at(7,t);
    const rows=new Float64Array(api.memory.buffer,ptr,links.length*6);
    for(let i=1;i<links.length;i++) {
      const link=links[i],p=link.parent;
      link.x=p.x+rows[6*i];link.y=p.y+rows[6*i+1];link.z=p.z+rows[6*i+2];
      link.turn=rows[6*i+4];
    }
  }
  function select(part) {
    current=part;
    choice.value=part.id;
    find('dimension').textContent=part.size.map(n=>Number(n.toFixed(1))).join(' × ')+' mm';
    find('solid-number').textContent=pad(part.n+1)+' / '+parts.length;
    find('solid-role').textContent=role[part.id];
    find('file-id').textContent=part.id+'.step';
    find('pieces').textContent=part.count;
    find('subsystem').textContent=groups[part.group];
    schedule();
  }
  function layout() {
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(!w||!h) return;
    const dpr=origin||animation?min(1,devicePixelRatio):min(2.4,max(1.5,devicePixelRatio),Math.sqrt(1640000/(w*h)));
    if(round(w*dpr)===W && round(h*dpr)===H) return;
    canvas.width=W=round(w*dpr);canvas.height=H=round(h*dpr);
    depth=new Float32Array(W*H);
    idMap=new Uint8Array(W*H);
    pixels=ctx.createImageData(W,H);
  }
  // Interpolate depth across each projected face. Part IDs identify the
  // frontmost solid so picking and edge shading follow real occlusion.
  function raster(q,a,b,c,part,tone) {
    const ax=q[a],ay=q[a+1],az=q[a+2],bx=q[b],by=q[b+1],cx=q[c],cy=q[c+1];
    const ux=bx-ax,uy=by-ay,uz=q[b+2]-az,vx=cx-ax,vy=cy-ay,vz=q[c+2]-az;
    const nz=ux*vy-uy*vx;
    if(Math.abs(nz)<.0001) return;
    const xl=max(0,ceil(min(ax,bx,cx))),xr=min(W-1,floor(max(ax,bx,cx)));
    const yt=max(0,ceil(min(ay,by,cy))),yb=min(H-1,floor(max(ay,by,cy)));
    if(xl>xr || yt>yb) return;
    const nx=uy*vz-uz*vy,ny=uz*vx-ux*vz;
    const inv=(nz>0?1:-1)/Math.sqrt(nx*nx+ny*ny+nz*nz);
    const light=max(0,(-.42*nx-.77*ny+.46*nz)*inv);
    const fill=max(0,(.9*nx+.26*ny+.2*nz)*inv);
    const shine=Math.pow(max(0,(-.24*nx-.48*ny+.844*nz)*inv),22);
    const k=.48+.52*light+.22*fill+.11*nz*inv+(part===current?.125:0);
    const red=min(255,tone[0]*k+42*shine),green=min(255,tone[1]*k+45*shine),blue=min(255,tone[2]*k+52*shine);
    const du=vy/nz,dv=-uy/nz,dh=-vx/nz,dk=ux/nz;
    const image=pixels.data;
    for(let y=yt;y<=yb;y++) {
      let u=(xl-ax)*du+(y-ay)*dh,v=(xl-ax)*dv+(y-ay)*dk,slot=y*W+xl;
      for(let x=xl;x<=xr;x++,slot++,u+=du,v+=dv) {
        if(u<-.00001||v<-.00001||u+v>1.00001) continue;
        const z=az+u*uz+v*vz;
        if(z<=depth[slot]) continue;
        depth[slot]=z;idMap[slot]=part.n+1;
        const i=4*slot;
        image[i]=red;image[i+1]=green;image[i+2]=blue;image[i+3]=255;
      }
    }
  }
  const shades={black:[66,78,93],graphite:[87,99,113],steel:[153,167,180],white:[224,230,232],
    rubber:[49,57,68],alloy:[197,210,219],gold:[192,167,120],silver:[218,225,229],orange:[158,172,179],ochre:[168,159,132]};
  function draw() {
    queued=false;
    if(!active) return;
    if(!initialized) setup();
    layout();
    if(!W||!H) return;
    idMap.fill(0);depth.fill(-Infinity);pixels.data.fill(0);
    const t=Number(spread.value)/100,cr=cos(yaw),sr=sin(yaw),ce=cos(pitch),se=sin(pitch);
    pose(t);
    const radius=isolated?Math.max(...current.size)/1000:0;
    const scale=zoom*(isolated?min(W*.68,H*.64)/radius:min(W/(6.94+2.86*t),H/(5.1+2.35*t)));
    const x0=W*.5, y0=H*.50;
    for(const point of placements) {
      const {link,part,offset}=point;
      if(isolated && part!==current) continue;
      const {xyz,points:q,indices,center}=part;
      const tx=isolated?-center[0]:link.x+offset[0];
      const ty=isolated?-center[1]:link.y+offset[1]-.035;
      const tz=isolated?-center[2]:link.z+offset[2];
      const co=cos(link.turn),si=sin(link.turn);
      for(let j=0;j<xyz.length;j+=3) {
        const x=tx+xyz[j]*co+xyz[j+2]*si,y=ty+xyz[j+1],z=tz+xyz[j+2]*co-xyz[j]*si;
        const f=sr*x+cr*z;
        q[j]=x0+scale*(cr*x-sr*z);
        q[j+1]=y0-scale*(ce*y-se*f);
        q[j+2]=scale*(se*y+ce*f);
      }
      const tone=current===part?[255,115,41]:shades[part.finish]||shades.steel;
      for(let j=0;j<indices.length;j+=3)
        raster(q,3*indices[j],3*indices[j+1],3*indices[j+2],part,tone);
      if(isolated) break;
    }
    const image=pixels.data;
    const r=max(3,round(scale*.07)),neighbors=[r,-r,r*W,-r*W];
    for(let i=0;i<idMap.length;i++) {
      const id=idMap[i];
      if(!id) continue;
      const z=depth[i];
      let ink=1;
      if(id!==idMap[i-1]||id!==idMap[i+1]||id!==idMap[i-W]||id!==idMap[i+W]) ink=.63;
      if(!animation&&!origin) for(let j=0;j<4;j++) {
        const dz=depth[i+neighbors[j]]-z;
        if(dz>r*.7&&dz<r*6) ink*=.90;
      }
      const p=i*4;image[p]*=ink;image[p+1]*=ink;image[p+2]*=ink;
    }
    ctx.putImageData(pixels,0,0);
    // Draw assembly guides behind the actual surfaces, through the empty gaps.
    if(!isolated && t>.035) {
      const dpi=W/canvas.clientWidth;
      ctx.save();
      ctx.globalCompositeOperation='destination-over';
      ctx.strokeStyle='rgba(44,66,85,'+min(.52,t)+')';
      ctx.setLineDash([4*dpi,4*dpi]);ctx.lineWidth=dpi;
      ctx.beginPath();
      for(const link of links.slice(1)) {
        for(const p of [link.parent,link]) {
          const x=x0+scale*(cr*p.x-sr*p.z);
          const y=y0-scale*(ce*(p.y-.035)-se*(sr*p.x+cr*p.z));
          if(p===link.parent) ctx.moveTo(x,y);else ctx.lineTo(x,y);
        }
      }
      ctx.stroke();ctx.restore();
    }
    canvas.dataset.parts=isolated?'1':String(placements.length);
  }
  function schedule(){if(active&&!queued){queued=true;requestAnimationFrame(draw);}}
  function updateSpread(value) {
    spread.value=round(value);
    find('spread-value').textContent=spread.value+'%';
    find('separate').textContent=Number(spread.value)>0?'Assemble':'Explode';
    schedule();
  }
  function stop() {cancelAnimationFrame(animation);animation=0;}
  function toggleSolo(solo) {
    stop();isolated=solo;zoom=1;
    single.setAttribute('aria-pressed',solo);
    single.textContent=solo?'Show assembly':'Isolate part';
    find('separation').hidden=solo;
    host.classList.toggle('solo',solo);
    schedule();
  }
  function pick(e) {
    const box=canvas.getBoundingClientRect();
    const x=floor((e.clientX-box.left)*W/box.width),y=floor((e.clientY-box.top)*H/box.height);
    const part=parts[idMap[x+W*y]-1];
    if(part) select(part);
  }
  find('separate').onclick=()=>{
    stop();
    const initial=Number(spread.value),end=initial?0:100,start=performance.now();
    if(reduced.matches) {updateSpread(end);return;}
    function step(now) {
      const t=min(1,max(0,(now-start)/680));
      animation=t<1?requestAnimationFrame(step):0;
      updateSpread(initial+(end-initial)*t*t*(3-2*t));
    }
    animation=requestAnimationFrame(step);
  };
  single.onclick=()=>toggleSolo(!isolated);
  spread.oninput=()=>{stop();updateSpread(+spread.value);};
  choice.onchange=()=>select(parts.find(p=>p.id===choice.value));
  for(const dir of [-1,1]) find(dir<0?'prev-part':'next-part').onclick=()=>{
    select(parts[(current.n+dir+parts.length)%parts.length]);
  };
  function magnify(k){zoom=min(2.8,max(.65,zoom*k));schedule();}
  function reset() {yaw=.56;pitch=.49;zoom=1;schedule();}
  find('plus-part').onclick=()=>magnify(1.2);
  find('minus-part').onclick=()=>magnify(1/1.2);
  find('reset-part').onclick=reset;
  canvas.onpointerdown=e=>{
    if(origin||e.button!==0)return;
    canvas.setPointerCapture(e.pointerId);
    origin={x:e.clientX,y:e.clientY,yaw,pitch,id:e.pointerId};
  };
  canvas.onpointermove=e=>{
    if(!origin||e.pointerId!==origin.id)return;
    const dx=e.clientX-origin.x,dy=e.clientY-origin.y;
    if(hypot(dx,dy)>4||origin.moved) {
      origin.moved=true;
      yaw=origin.yaw-dx*.011;pitch=min(1.57,max(-1.57,origin.pitch+dy*.011));schedule();
    }
  };
  canvas.onpointerup=e=>{
    if(origin?.id===e.pointerId && !origin.moved) pick(e);
  };
  canvas.onlostpointercapture=()=>{origin=null;schedule();};
  canvas.onkeydown=e=>{
    if(e.key==='Home') reset();
    else if(e.key==='+'||e.key==='=') magnify(1.2);
    else if(e.key==='-') magnify(1/1.2);
    else if(e.key==='ArrowUp') pitch=min(1.57,pitch+.14);
    else if(e.key==='ArrowDown') pitch=max(-1.57,pitch-.14);
    else if(e.key==='ArrowRight') yaw+=.14;
    else if(e.key==='ArrowLeft') yaw-=.14;
    else return;
    e.preventDefault();schedule();
  };
  new ResizeObserver(schedule).observe(canvas);
  new IntersectionObserver(([entry])=>{
    active=entry.isIntersecting;
    if(active) schedule();else stop();
  },{rootMargin:'120px'}).observe(host);
})();
