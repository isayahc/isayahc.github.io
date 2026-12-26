// CPU display for MA-07. The flight model, cameras, meshes and field are
// shared with the WebGL renderer. Only the projection to pixels changes.
(function (L, T) {
  'use strict';
  const {min,max,ceil,floor,sqrt,abs,sin,cos,PI} = Math;
  const layer = (w,h) => {
    const c = document.createElement('canvas');
    c.width=w; c.height=h;
    return c.getContext('2d');
  };

  // Rasterize the opaque hardware into a reusable RGBA + reciprocal-depth
  // buffer. The rigid batches have independent, consecutive triangle vertices.
  function hardware() {
    const surface=layer(1,1);
    const matrix=new T.Object3D().matrix;
    const colors=new WeakMap();
    let w,h,image,depth,previous;
    function batch(mesh, camera) {
      const attrs=mesh.geometry.attributes;
      if (!attrs.color || mesh.geometry.index) return;
      const pos=attrs.position.array;
      let rgb=colors.get(mesh.geometry);
      if (!rgb) {
        rgb=new Uint8ClampedArray(pos.length/3);
        const src=attrs.color.array;
        for(let i=0;i<pos.length;i+=9) {
          for(let k=0;k<3;k++) rgb[i/3+k]=255*(1.055*src[i+k]**(1/2.4)-.055);
        }
        colors.set(mesh.geometry,rgb);
      }
      const m=matrix.multiplyMatrices(camera.matrixWorldInverse,mesh.matrixWorld).elements;
      const p=camera.projectionMatrix.elements, fx=w*p[0]/2,fy=h*p[5]/2;
      const ox=w*(1-p[8])/2,oy=h*(1+p[9])/2;
      const pixels=image.data;
      for(let i=0;i<pos.length;i+=9) {
        const x=pos[i],y=pos[i+1],z=pos[i+2];
        const bx=pos[i+3],by=pos[i+4],bz=pos[i+5];
        const cx=pos[i+6],cy=pos[i+7],cz=pos[i+8];
        const za=-(m[2]*x+m[6]*y+m[10]*z+m[14]);
        const zb=-(m[2]*bx+m[6]*by+m[10]*bz+m[14]);
        const zc=-(m[2]*cx+m[6]*cy+m[10]*cz+m[14]);
        if(min(za,zb,zc)<.06)continue;
        const ax=ox+fx*(m[0]*x+m[4]*y+m[8]*z+m[12])/za;
        const ay=oy-fy*(m[1]*x+m[5]*y+m[9]*z+m[13])/za;
        const u=ox+fx*(m[0]*bx+m[4]*by+m[8]*bz+m[12])/zb-ax;
        const v=oy-fy*(m[1]*bx+m[5]*by+m[9]*bz+m[13])/zb-ay;
        const s=ox+fx*(m[0]*cx+m[4]*cy+m[8]*cz+m[12])/zc-ax;
        const t=oy-fy*(m[1]*cx+m[5]*cy+m[9]*cz+m[13])/zc-ay;
        const area=u*t-v*s;
        if(area>=-.015) continue;
        const left=max(0,ceil(ax+min(0,u,s))),right=min(w-1,floor(ax+max(0,u,s)));
        const top=max(0,ceil(ay+min(0,v,t))),bottom=min(h-1,floor(ay+max(0,v,t)));
        if(left>right||top>bottom)continue;
        const nx=(v*(za-zc)-t*(za-zb))*fx/za,ny=(s*(za-zb)-u*(za-zc))*fy/za;
        const inv=-1/sqrt(nx*nx+ny*ny+area*area);
        const a=nx*inv,b=ny*inv,c=area*inv;
        const diffuse=.41+.64*max(0,-.42*a-.74*b+.53*c)+.36*max(0,.9*a-.4*b);
        const highlight=87*max(0,-.25*a-.47*b+.849*c)**26+23*(1-c)**4;
        const r=rgb[i/3]*diffuse+highlight,g=rgb[i/3+1]*diffuse+highlight,bv=rgb[i/3+2]*diffuse+highlight*1.12;
        const dx=t/area,dy=-s/area,ex=-v/area,ey=u/area;
        const base=1/za,du=1/zb-base,dv=1/zc-base;
        for(let j=top;j<=bottom;j++){
          let f=(left-ax)*dx+(j-ay)*dy,l=(left-ax)*ex+(j-ay)*ey;
          let idx=j*w+left;
          for(let k=left;k<=right;k++,idx++,f+=dx,l+=ex){
            if(f<-.00001||l<-.00001||f+l>1.00001)continue;
            const d=base+du*f+dv*l;
            if(d<=depth[idx])continue;
            depth[idx]=d;
            const q=idx*4;
            pixels[q]=r;pixels[q+1]=g;pixels[q+2]=bv;pixels[q+3]=255;
          }
        }
      }
    }
    return (ctx,camera,frame,split)=>{
      if(!frame.visible)return;
      frame.updateWorldMatrix(true,true);
      // In chase view, movement through the field often leaves the ship
      // unchanged in camera space. Reuse only that layer, never the world.
      const pose=[...matrix.multiplyMatrices(camera.matrixWorldInverse,frame.matrixWorld).elements,
                  ...camera.projectionMatrix.elements,split];
      if(w===ctx.canvas.width && h===ctx.canvas.height && previous &&
          pose.every((n,i)=>abs(n-previous[i])<.0008)){
        ctx.drawImage(surface.canvas,0,0);
        return;
      }
      previous=pose;
      if(w!==ctx.canvas.width || h!==ctx.canvas.height){
        surface.canvas.width=w=ctx.canvas.width;
        surface.canvas.height=h=ctx.canvas.height;
        image=surface.createImageData(w,h);
        depth=new Float32Array(w*h);
      }
      depth.fill(0);
      image.data.fill(0);
      frame.traverseVisible(obj=>{if(obj.isMesh)batch(obj,camera);});
      surface.putImageData(image,0,0);
      ctx.drawImage(surface.canvas,0,0);
    };
  }

  // Prelight small asteroid sprites with the same procedural mineral maps.
  function stone(mine,color,seed) {
    const n=160, ctx=layer(n,n),random=L.random(seed+97);
    const map=mine.stone.image.getContext('2d'), vein=mine.veins.image.getContext('2d');
    const x=floor(random()*160),y=floor(random()*160);
    const data=map.getImageData(x,y,n,n),mask=vein.getImageData(x,y,n,n).data;
    const rgb=[color.r,color.g,color.b].map(v=>v**.45);
    for(let j=0;j<n;j++)for(let i=0;i<n;i++){
      const a=i/80-1,b=j/80-1,k=4*(j*n+i);
      const noise=L.noise(4*a+seed,4*b)+.35*L.noise(13*a,13*b);
      const r=.84+.15*noise+.035*L.noise(32*a,32*b);
      if(a*a+b*b>r*r){data.data[k+3]=0;continue;}
      const z=sqrt(r*r-a*a-b*b),light=.21+.9*max(0,z*.62-a*.53-b*.57+noise*.34);
      for(let c=0;c<3;c++)data.data[k+c]=data.data[k+c]*light+mask[k]*rgb[c]*1.55;
    }
    ctx.putImageData(data,0,0);
    return ctx.canvas;
  }

  L.software = canvas=>{
    const ctx=canvas.getContext('2d',{alpha:false});
    const body=hardware(), planet=L.giant().image, sprites=new Map();
    const rand=L.random(193),stars=Array.from({length:5200},()=>{
      const a=rand()*PI*2,y=2*rand()-1,r=sqrt(1-y*y);
      return new T.Vector3(r*cos(a),y,r*sin(a));
    });
    const v=new T.Vector3(),point=new T.Vector3(),jet=new T.Vector3();
    let w,h,fx,fy,ox,oy,sky;
    function setSize(width,height){
      canvas.width=w=width;canvas.height=h=height;
      const backdrop=layer(w,h);
      const gradient=backdrop.createRadialGradient(w*.32,h*.34,0,w*.32,h*.34,w*.68);
      gradient.addColorStop(0,'#342459');gradient.addColorStop(.5,'#111635');gradient.addColorStop(1,'#040815');
      backdrop.fillStyle=gradient;backdrop.fillRect(0,0,w,h);
      sky=backdrop.canvas;
    }
    function project(position,cam,far=false){
      v.copy(position);
      if(far)v.add(cam.position);
      v.applyMatrix4(cam.matrixWorldInverse);
      if(v.z>=-.045)return null;
      const scale=-fy/v.z;
      return {x:ox-fx*v.x/v.z,y:oy+fy*v.y/v.z,scale,d:-v.z};
    }
    function halo(x,y,r,color){
      const g=ctx.createRadialGradient(x,y,0,x,y,r);
      g.addColorStop(0,color);g.addColorStop(1,'transparent');
      ctx.fillStyle=g;ctx.fillRect(x-r,y-r,r*2,r*2);
    }
    function draw(cam,drone,mine,state){
      cam.updateMatrixWorld();
      const p=cam.projectionMatrix.elements;
      fx=w*p[0]/2;fy=h*p[5]/2;ox=w*(1-p[8])/2;oy=h*(1+p[9])/2;
      ctx.drawImage(sky,0,0);
      ctx.fillStyle='#d1e4ff';
      for(let i=0;i<stars.length;i++){
        const pos=project(stars[i],cam,true);
        if(!pos||pos.x<0||pos.y<0||pos.x>w||pos.y>h)continue;
        ctx.globalAlpha=.2+.7*(i%17)/17;
        const size=i%19?1:2;
        ctx.fillRect(pos.x,pos.y,size,size);
      }
      ctx.globalAlpha=1;
      const game=state.game||state.demo;
      const mobile=min(1,max(0,(1.23-w/h)*1.65)),az=(game?PI:0)+.73-.105*mobile;
      const giant=project(point.set(-sin(az),.001+.179*mobile,-cos(az)),cam,true);
      if(giant&&giant.d>.25){
        const size=(.48+.17*mobile)*giant.scale;
        ctx.drawImage(planet,giant.x-size/2,giant.y-size/2,size,size);
      }
      const list=[];
      for(const {part,glow} of mine.rocks){
        if(!part.visible)continue;
        const pos=project(part.position,cam);
        if(pos)list.push({part,glow,...pos});
      }
      list.sort((a,b)=>b.d-a.d);
      for(const {part,glow,x,y,scale,d} of list){
        const r=min(max(w,h)*2,part.scale.x*scale*1.13);
        const color=part.material.emissive,key=color.getHex()+':'+part.geometry.id;
        if(!sprites.has(key))sprites.set(key,stone(mine,color,part.geometry.id%47));
        ctx.save();
        ctx.globalAlpha=part.material.opacity*max(.22,1-d/135);
        ctx.translate(x,y);ctx.rotate(part.rotation.z);
        ctx.drawImage(sprites.get(key),-r,-r,2*r,2*r);
        ctx.globalAlpha*=glow.material.opacity;
        if(r>7)halo(0,0,r*1.7,color.getStyle());
        ctx.restore();
      }
      for(const [geo,positions,colors,ore] of [[mine.glints,mine.flecks,mine.tones,true],[mine.specks,mine.dots,mine.hues,false]]){
        for(let i=0;i<geo.drawRange.count;i++){
          const pos=project(point.fromBufferAttribute(positions,i),cam);
          if(!pos)continue;
          const {x,y,scale}=pos,r=ore?max(2,min(60,.31*scale)):1.4;
          ctx.fillStyle=new T.Color().fromBufferAttribute(colors,i).getStyle();
          ctx.save();ctx.translate(x,y);ctx.rotate(.75);
          if(ore){ctx.shadowColor=ctx.fillStyle;ctx.shadowBlur=10;}
          ctx.fillRect(-r,-r,2*r,r*2);ctx.restore();
        }
      }
      const frame=drone.hull.frame;
      // From behind, the drone occludes the beam between its nose and the rock.
      const rear=game && !game.optics && point.copy(cam.position).applyQuaternion(game.inverse).z>0;
      if(!rear)body(ctx,cam,frame,state.game?0:state.split);
      // Thrusters are animated by the same per-nozzle power as the GPU path.
      frame.traverseVisible(obj=>{
        if(!obj.isMesh || !obj.material.transparent || !obj.material.map)return;
        const base=project(obj.localToWorld(jet.set(0,.5,0)),cam);
        const end=project(obj.localToWorld(jet.set(0,-.5,0)),cam);
        if(!base||!end)return;
        const r=max(1,base.scale*(obj.geometry.parameters?.radiusTop||.04));
        const plume=ctx.createLinearGradient(base.x,base.y,end.x,end.y);
        plume.addColorStop(0,'#bbfaff');plume.addColorStop(1,'#448aff00');
        ctx.strokeStyle=plume;ctx.lineWidth=1.8*r;
        ctx.beginPath();ctx.moveTo(base.x,base.y);ctx.lineTo(end.x,end.y);ctx.stroke();
        halo(base.x,base.y,3*r,'#91eaff');
      });
      if(mine.beam.visible){
        const a=project(mine.source,cam),b=project(mine.aim,cam);
        if(b){
          ctx.save();
          ctx.globalCompositeOperation='lighter';
          const start=game?.optics||!a?{x:w/2,y:h}:a;
          ctx.beginPath();ctx.moveTo(start.x,start.y);ctx.lineTo(b.x,b.y);
          ctx.strokeStyle='#1edbff';ctx.lineWidth=max(3,h*.009);ctx.shadowColor='#09baff';ctx.shadowBlur=14;ctx.stroke();
          ctx.lineWidth*=.4;ctx.strokeStyle='#fff';ctx.stroke();
          halo(b.x,b.y,min(w,h)*.075,'#84fffc');
          ctx.restore();
        }
      }
      if(rear)body(ctx,cam,frame,state.game?0:state.split);
    }
    return {setSize,draw};
  };
})(window.Lunar,window.Cell3D);
