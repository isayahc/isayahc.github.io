/* Exploded textile sample. X and Z follow the panel drawing in millimetres.
   Y loft, thread relief and separation are exaggerated to make the stack legible. */
(function () {
  'use strict';
  const { sin, cos, PI, abs, hypot, min, max } = Math;
  const unit = 3.06 / 160, tau = 2 * PI;
  const clamp = x => min(1, max(0, x));
  const lerp = (a,b,t) => a + (b-a)*t;
  const yarnRun = 18;
  const warp = (x,z) => .32*sin(.074*x+.055*z) + .18*cos(.12*z-.033*x);
  const quilting = (x,z) => abs(sin((x+z)*PI/36)*sin((z-x)*PI/36));

  // One canvas per fabric. Each map covers its panel exactly so the stitch runs,
  // binding, quilting and printed label all travel with the warped geometry.
  function weave(T, w, k) {
    const canvas = document.createElement('canvas'), scale = 4;
    canvas.width = w*scale;
    canvas.height = 160*scale;
    const ctx=canvas.getContext('2d');
    // Repeat a seamless number of thread/quilting motifs. CPU work scales
    // with the small swatch instead of the size of the entire panel.
    const tile=document.createElement('canvas');
    tile.width=[120,144,120,120][k];
    tile.height=[120,144,125,119][k];
    const brush=tile.getContext('2d');
    const pixels=brush.createImageData(tile.width,tile.height);
    const rgba=pixels.data;
    const colors=[[46,54,61],[202,205,201],[53,64,74],[120,133,141]];
    const [r,g,b]=colors[k];
    let seed=341+k;
    for(let y=0,i=0;y<tile.height;y++){
      for(let x=0;x<tile.width;x++,i+=4){
        seed=(Math.imul(seed,1664525)+1013904223)>>>0;
        let f=1+(seed/4294967296-.5)*.236;
        if(k===0) {
          f+=((x+y)%4<2 ? .06 : -.06);
          if(x%30===0||y%30===0)f+=.33;
          if(x%30===1||y%30===1)f-=.32;
        }else if(k===1) {
          const q=quilting(x/scale-w/2,y/scale-80);
          f+=.10*q-.14*max(0,1-12*q);
        }else if(k===2) {
          f+=((x+.6*y)%5<2.5 ? .12 : -.12);
        }else{
          f+=.16*sin((y+abs(x%12-6))*tau/7)+.14*cos(x*tau/12);
        }
        rgba[i]=r*f;
        rgba[i+1]=g*f;
        rgba[i+2]=b*f;
        rgba[i+3]=255;
      }
    }
    brush.putImageData(pixels,0,0);
    ctx.fillStyle=ctx.createPattern(tile,'repeat');
    ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.scale(scale,scale);
    function border(x,y,width,depth,radius,color,thickness,dash=[]) {
      ctx.beginPath();
      ctx.roundRect(x,y,width,depth,radius);
      ctx.strokeStyle=color;
      ctx.lineWidth=thickness;
      ctx.setLineDash(dash);
      ctx.stroke();
    }
    if(k!==1) {
      border(2.7,2.7,w-5.4,154.6,8,'#0b141b8a',5.4);
      border(4.1,4.1,w-8.2,151.8,6.1,'#dce2df9c',.72,[2.6,1.25]);
    }else{
      border(3,3,w-6,154,8,'#929999',.66,[2,1]);
    }
    if(k===0) {
      // Sewn label with the same folded M mark as the parent viewer.
      const ox=14, oy=104;
      ctx.fillStyle='#11191f';
      ctx.fillRect(ox,oy,78,37);
      border(ox+.8,oy+.8,76.4,35.4,.6,'#768187',.55,[1.6,.9]);
      ctx.save();
      ctx.translate(ox+5,oy+7);
      ctx.scale(.55,.55);
      ctx.fillStyle='#ff6a29';
      ctx.fill(new Path2D('M1 11 19 1l7 4L8 15v17l-7-4zM11 17 29 7l9 5v16l-7 4V16l-5 3v16l-6 4-9-5z'));
      ctx.restore();
      ctx.fillStyle='#f5f6ef';
      ctx.font='bold 14px Arial';
      ctx.fillText('T–01',ox+32,oy+17);
      ctx.fillStyle='#bfc6c9';
      ctx.font='bold 8px monospace';
      ctx.fillText(w===120?'CHEST':'BACK',ox+32,oy+28);
      ctx.save();
      ctx.translate(w-38,160);
      ctx.rotate(-PI/4);
      ctx.fillStyle='#f85f17';
      ctx.fillRect(-10,-6,76,12);
      ctx.strokeStyle='#4a1b0c';
      ctx.lineWidth=.64;
      ctx.setLineDash([2,1]);
      for(const z of [-4.2,4.2]){
        ctx.beginPath();ctx.moveTo(-10,z);ctx.lineTo(66,z);ctx.stroke();
      }
      ctx.restore();
    }
    const tex=new T.CanvasTexture(canvas);
    tex.colorSpace=T.SRGBColorSpace;
    tex.anisotropy=4;
    return tex;
  }

  // Paired curved surfaces with a closed, rolled perimeter. The shrinkage at
  // each stitched edge gives batting a different loft from the thin carrier.
  function textile(T,w,k) {
    const half=w/2, radius=10, pitch=k===1?2:4, nx=w/pitch, nz=160/pitch, stride=nx+1;
    const pos=[],uv=[],index=[],perimeter=[];
    const data=new T.BufferGeometry();
    function surface(sign) {
      const first=pos.length/3;
      for(let j=0;j<=nz;j++) {
        for(let i=0;i<=nx;i++) {
          let x=i*pitch-half,z=j*pitch-80;
          const dx=max(0,abs(x)-half+radius),dz=max(0,abs(z)-80+radius);
          if(dx&&dz){
            const v=max(dx,dz)/hypot(dx,dz);
            x-=Math.sign(x)*dx*(1-v);
            z-=Math.sign(z)*dz*(1-v);
          }
          const edge=min(i,nx-i,j,nz-j)*pitch;
          const taper=clamp(edge/7);
          const seam=clamp(1-abs(edge-4)/2.5);
          let loft;
          if(k===0)loft=.78+(.63+.23*sin(z*.24+x*.09))*taper-.41*seam;
          if(k===1)loft=1.25+(1.64+1.64*Math.sqrt(quilting(x,z)))*taper;
          if(k===2)loft=.7;
          if(k===3)loft=.88+(.85+.18*cos(x*.56+z*.08))*taper-.3*seam;
          pos.push(x,warp(x,z)+sign*loft,z);
          uv.push(.5+x/w,.5-z/160);
          if(i&&j){
            const d=first+j*stride+i,a=d-stride-1,b=a+1,c=d-1;
            if(sign>0)index.push(a,c,b,b,c,d);
            else index.push(a,b,c,b,d,c);
          }
        }
      }
    }
    surface(1);surface(-1);
    for(let i=0;i<nx;i++)perimeter.push(i);
    for(let i=0;i<nz;i++)perimeter.push(nx+i*stride);
    for(let i=nx;i>0;i--)perimeter.push(nz*stride+i);
    for(let i=nz;i>0;i--)perimeter.push(i*stride);
    const count=perimeter.length,offset=stride*(nz+1);
    let prev=perimeter;
    for(let step=1;step<=4;step++){
      const ring=[];
      for(let i=0;i<count;i++){
        const p=perimeter[i],a=perimeter[(i+count-1)%count],b=perimeter[(i+1)%count];
        if(step===4){
          ring.push(p+offset);
          continue;
        }
        const dx=pos[3*b]-pos[3*a],dz=pos[3*b+2]-pos[3*a+2];
        const angle=step*PI/4;
        const bulge=sin(angle)*(k===1?1.12:.49)/hypot(dx,dz);
        ring.push(pos.length/3);
        pos.push(pos[3*p]+dz*bulge,lerp(pos[3*p+1],pos[3*(p+offset)+1],.5-.5*cos(angle)),pos[3*p+2]-dx*bulge);
        uv.push(uv[p*2],uv[p*2+1]);
      }
      for(let i=0;i<count;i++){
        const j=(i+1)%count;
        index.push(prev[i],prev[j],ring[i],ring[i],prev[j],ring[j]);
      }
      prev=ring;
    }
    data.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    data.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    data.setIndex(index);
    data.computeVertexNormals();
    return data;
  }

  // Eight straight passes joined by seven semicircles, radius 9 mm. The jump
  // between two subpaths is filled by a removable 13 mm length of the same yarn.
  function trace(w) {
    const runs=[[],[],[]];
    const turnX=w/2-19;
    let section=0;
    function point(x,z){runs[section].push([x,z]);}
    for(let i=0;i<8;i++){
      const sign=i%2?1:-1,z=-63+yarnRun*i;
      const a=-sign*turnX;
      if(i===0)point(a,z);
      for(let s=1;s<=64;s++){
        const x=lerp(a,-a,s/64);
        if(i===6 && section===0 && x<6.5){
          point(6.5,z);section=1;point(6.5,z);
        }
        if(i===6 && section===1 && x< -6.5){
          point(-6.5,z);section=2;point(-6.5,z);
        }
        point(x,z);
      }
      if(i<7)for(let j=1;j<=20;j++){
        const angle=j*PI/20;
        point(-a+sign*9*sin(angle),z+9*(1-cos(angle)));
      }
    }
    return runs;
  }

  // Elliptical embroidered cross-section with a lit core. Geometry follows the
  // same surface displacement as the carrier, including on the curved returns.
  function yarn(T,path) {
    const data=new T.BufferGeometry(),pos=[],index=[],uv=[];
    const sides=8;
    let length=0;
    for(let i=0;i<path.length;i++) {
      const [x,z]=path[i],a=path[max(0,i-1)],b=path[min(i+1,path.length-1)];
      const dx=b[0]-a[0],dz=b[1]-a[1],scale=1.2/hypot(dx,dz);
      length+=hypot(x-a[0],z-a[1]);
      for(let j=0;j<sides;j++){
        const angle=j*tau/sides,h=scale*cos(angle);
        pos.push(x-dz*h,.97+warp(x,z)+.33*sin(angle),z+dx*h);
        uv.push(length/2,j/sides);
        if(i) {
          const v=(i-1)*sides+j,next=(i-1)*sides+(j+1)%sides;
          index.push(v,v+sides,next,v+sides,next+sides,next);
        }
      }
    }
    data.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    data.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    data.setIndex(index);
    data.computeVertexNormals();
    return data;
  }

  function buildLayers(T,back=false) {
    const w=back?200:120,width=w*unit;
    const root=new T.Group(),inside=new T.Group();
    inside.scale.setScalar(unit);
    root.add(inside);
    function mesh(parent,geo,material){
      const part=new T.Mesh(geo,material);
      part.castShadow=part.receiveShadow=true;
      parent.add(part);
      return part;
    }
    const layers=[],anchors=[];
    for(let k=0;k<4;k++){
      const group=new T.Group();
      inside.add(group);layers.push(group);
      const map=weave(T,w,k);
      mesh(group,textile(T,w,k),new T.MeshStandardMaterial({
        map,bumpMap:map,bumpScale:k===1?.021:.012,
        metalness:k===1?.16:.045,roughness:k===1?.79:.86
      }));
      anchors.push(new T.Vector3(k%2?width/2:-width/2,0,k%2?-1.29:1.29));
    }
    const pad=layers[2];
    const strand=new T.MeshStandardMaterial({color:0xda5e20,roughness:.49,metalness:.32,emissive:0xff6318});
    const paths=trace(w).map(seg=>mesh(pad,yarn(T,seg),strand));
    const brass=new T.MeshStandardMaterial({color:0xe4a755,metalness:.58,roughness:.41});
    const socket=new T.MeshStandardMaterial({color:0x2a271e,metalness:.35,roughness:.6});
    for(const z of [-63,63]){
      const x=w/2-19,h=.92+warp(x,z);
      const tag=mesh(pad,new T.RoundedBoxGeometry(19,1.06,10,2,.52),brass);
      tag.position.set(x+7,h,z);
      const rim=mesh(pad,new T.TorusGeometry(2.8,.75,8,20),brass);
      rim.rotation.x=PI/2;
      rim.position.set(x+9,h+.75,z);
      const hole=mesh(pad,new T.CylinderGeometry(2.4,2.4,.4,20),socket);
      hole.position.set(x+9,h+.56,z);
    }
    const cold=new T.Color(0x796559),hot=new T.Color(0xe27c37);
    const resting=[8,1.95,-4.95,-8.1];
    function update(t,temperatureC,watts,broken,elapsedSeconds=0,isolated=false) {
      const spread=clamp(t);
      for(let i=0;i<4;i++){
        const y=lerp(resting[i],(1.5-i)*.88/unit,spread);
        layers[i].visible=!isolated||i===2;
        layers[i].position.y=isolated?0:y;
        anchors[i].y=y*unit;
      }
      const heat=clamp((temperatureC-12)/28);
      const power=broken?0:clamp(watts/4);
      strand.color.copy(cold).lerp(hot,.38*heat+.62*power);
      strand.emissiveIntensity=.22*heat+Math.sqrt(power)*(1.85+.08*sin(3*elapsedSeconds));
      paths[1].visible=!broken;
    }
    update(1,34,4,false,0);
    return {root,update,anchors,width,depth:3.06};
  }
  window.buildLayers=buildLayers;
})();
