// The mission state and vehicle pose come from the same WebAssembly instance.
(function (L, T) {
  'use strict';
  if (!T) return;
  const { PI, sin, cos, min, max } = Math;
  const tau = 2 * PI;
  const vector = (x, y, z) => new T.Vector3(x, y, z);
  const clamp = v => min(1, max(0, v));
  function group(parent) {
    const g = new T.Group();
    parent.add(g);
    return g;
  }
  function metal(color, metalness = .55, roughness = .38) {
    return new T.MeshStandardMaterial({ color, metalness, roughness });
  }
  function light(color) {
    return new T.MeshBasicMaterial({ color, toneMapped: false });
  }
  function mesh(parent, geometry, material, x, y, z) {
    const part = new T.Mesh(geometry, material);
    part.position.set(x, y, z);
    part.castShadow = part.receiveShadow = !material.isMeshBasicMaterial;
    parent.add(part);
    return part;
  }
  function drum(parent, material, r, h, y, top = r, steps = 24) {
    return mesh(parent, new T.CylinderGeometry(top, r, h, steps), material, 0, y, 0);
  }
  function halo(parent, color, diameter, y, opacity) {
    const m = new T.Sprite(new T.SpriteMaterial({
      map: L.glow(), color, blending: T.AdditiveBlending, depthWrite: false,
      transparent: true, opacity, toneMapped: false
    }));
    parent.add(m);
    m.position.y = y;
    m.scale.setScalar(diameter);
    return m;
  }

  const colors = [0xffac32,0x39e6ff,0xcb85ff];
  function stoneMaps(n) {
    // Distort the boundaries of seeded cells to expose branching mineral veins.
    const noise=L.noise, random=L.random(83);
    const mask=document.createElement('canvas');
    mask.width=mask.height=n;
    const m=mask.getContext('2d'), light=m.createImageData(n,n);
    const stone=L.texture(n,n,ctx=>{
      const image=ctx.createImageData(n,n);
      const cells=Array.from({length:32},()=>[random(),random()]);
      for(let j=0;j<n;j++)for(let i=0;i<n;i++){
        const x=i/n,y=j/n, idx=(j*n+i)*4;
        let f=0,g=0;
        for(let k=4;k<=256;k*=2){
          f+=noise(k*x,k*y,k)/Math.sqrt(k);
          g+=noise(k*x+9,k*y+13,k)/Math.sqrt(k);
        }
        let a=1,b=1;
        const u=x+f*.048,v=y+g*.044;
        for(const site of cells){
          const px=Math.abs(site[0]-u),py=Math.abs(site[1]-v);
          const q=Math.min(px,1-px)**2+Math.min(py,1-py)**2;
          if(q<a){b=a;a=q;}else if(q<b)b=q;
        }
        const edge=Math.sqrt(b)-Math.sqrt(a);
        const vein=clamp((.0095-edge)*196)*clamp(g*2.51+.37);
        const shade=clamp(.48+f*.4+Math.abs(g)*.23+(random()-.5)*.31 - clamp((.02-edge)*70)*.24);
        const c=shade*201;
        image.data[idx]=c*.91;image.data[idx+1]=c*.945;image.data[idx+2]=c*1.07;image.data[idx+3]=255;
        const h=255*(vein+.29*clamp((.026-edge)*34)*clamp(g*3+.5));
        light.data[idx]=light.data[idx+1]=light.data[idx+2]=h;light.data[idx+3]=255;
      }
      ctx.putImageData(image,0,0);
      m.putImageData(light,0,0);
    });
    const veins=new T.CanvasTexture(mask);
    return {stone,veins};
  }
  function asteroid(seed,detail) {
    const geo=new T.IcosahedronGeometry(1,detail), v=geo.attributes.position;
    const rng=L.random(seed), n=L.noise;
    const a=0.84+rng()*.42, b=0.71+rng()*.47, c=.94+rng()*.22;
    const pits=Array.from({length:7},()=>{
      const theta=rng()*tau,y=rng()*2-1,r=Math.sqrt(1-y*y);
      return [cos(theta)*r,y,sin(theta)*r,.12+rng()*.32];
    });
    for(let i=0;i<v.count;i++){
      const x=v.getX(i),y=v.getY(i),z=v.getZ(i);
      let r=1;
      for(let k=1;k<=16;k*=2){
        r+=(n(k*(x+z*.6)+seed,y*k)+n(z*k+seed*2,k*(x-y*.47)))*.142/Math.pow(k,.77);
      }
      for(const pit of pits){
        const d=Math.sqrt((x-pit[0])**2+(y-pit[1])**2+(z-pit[2])**2)/pit[3];
        if(d<1.2)r+=pit[3]*(.18*Math.exp(-((d-.93)**2)*65)-.43*clamp(1-d*d));
      }
      v.setXYZ(i,x*r*a,y*r*b,z*r*c);
    }
    geo.computeVertexNormals();
    return geo;
  }
  function miningField(scene,drone,software=false) {
    const {stone,veins}=stoneMaps(software?320:512), next=L.random(226), up=vector(0,1,0);
    const shapes=[13,32,51,78,107,19];
    const forms=shapes.map(i=>asteroid(i,software?1:11));
    // Resolve each body with a stable silhouette from the horizon to the ship.
    const flightForms=software?forms:shapes.map(i=>asteroid(i,8));
    const crust=new T.MeshStandardMaterial({map:stone,bumpMap:stone,bumpScale:.038,
      color:0xadb6c8,metalness:.16,roughness:.85,envMapIntensity:.29});
    const distant=new T.InstancedMesh(asteroid(74,2),crust,385);
    const obj=new T.Object3D(),delta=vector();
    for(let i=0;i<distant.count;i++){
      const a=next()*tau, b=(next()-.5)*.85+.17*sin(a*2),r=120+next()*103;
      obj.position.set(sin(a)*r,b*r,cos(a)*r);
      obj.rotation.set(a*5,b*3,next()*tau);
      const rad=(.34+next()**3*5.4)*(i%29?1:2.1)*(a>3.48 && a<4.13 && b>-.11?.42:1);
      obj.scale.set(rad,rad*(.58+next()*.52),rad*1.16);
      obj.updateMatrix();distant.setMatrixAt(i,obj.matrix);
    }
    scene.add(distant);
    // Sub-meter dust is attached to space, so a sideways burn is visible even
    // in an empty patch. Wrap individual motes beyond the fade distance.
    const driftCount=2250;
    const cloud=Float32Array.from({length:driftCount*3},()=>next()*78);
    const grit=new T.BufferGeometry();
    const positions=new T.BufferAttribute(new Float32Array(cloud.length),3);
    const luminance=new T.BufferAttribute(new Float32Array(cloud.length),3);
    grit.setAttribute('position',positions);
    grit.setAttribute('color',luminance);
    const motes=new T.Points(grit,new T.PointsMaterial({size:.073,vertexColors:true,
      transparent:true,blending:T.AdditiveBlending,depthWrite:false,toneMapped:false}));
    motes.frustumCulled=false;
    scene.add(motes);
    const local=vector(), gap=vector();
    const wrap=n=>n-78*Math.round(n/78);
    function parallax(row){
      for(let j=0,i=0;j<driftCount;j++,i+=3){
        const x=wrap(cloud[i]-row[0]), y=wrap(cloud[i+1]-row[1]), z=wrap(cloud[i+2]-row[2]);
        const d2=x*x+y*y+z*z;
        const b=clamp((1410-d2)/830)*clamp(d2/49)*(.11+.52*(j%19)/19);
        positions.setXYZ(j,x,y,z);
        luminance.setXYZ(j,b*.66,b*.83,b);
      }
      positions.needsUpdate=luminance.needsUpdate=true;
    }
    const rocks=[];
    function makeRock(i){
      const mat=crust.clone();
      mat.emissiveMap=veins;
      mat.transparent=true;
      const part=mesh(scene,forms[i%forms.length],mat,0,0,0);
      const glow=halo(scene,colors[i%3],1,0,.4);
      return {part,glow};
    }
    const white=light(0xdeffff), dark=metal(0x18202e), orange=metal(0xf56318), steel=metal(0x7c92ac);
    const emitter=group(drone.hull.laser);
    emitter.position.set(0,-.216,.06);
    const tip=group(emitter);
    tip.rotation.x=PI/2;
    drum(tip,steel,.158,.191,.244);
    drum(tip,dark,.129,.178,.422);
    drum(tip,orange,.145,.056,.522);
    drum(tip,white,.093,.025,.557);
    const beam=group(scene),source=vector(),aim=vector();
    const shaft=group(beam);
    drum(shaft,white,.023,1,.5);
    const shell=drum(shaft,new T.MeshBasicMaterial({color:0x15cfff,blending:T.AdditiveBlending,transparent:true,
      depthWrite:false,toneMapped:false,opacity:.64}),.073,1,.5);
    const bloom=halo(beam,0x28cdff,2.33,0,1), muzzle=halo(beam,0x41eaff,1.22,0,.98);
    function fire(end,active,scale) {
      emitter.lookAt(end);
      beam.visible=active;
      if(!active)return;
      emitter.localToWorld(source.set(0,0,.57));
      delta.subVectors(end,source);
      shaft.position.copy(source);
      shaft.scale.set(scale,delta.length(),scale);
      shaft.quaternion.setFromUnitVectors(up,delta.normalize());
      shell.material.opacity=.67;
      bloom.scale.setScalar(2.28*scale);bloom.position.copy(end);
      muzzle.position.copy(source);
    }

    // Render debris as a fixed-size pool. The positions of collectible pieces
    // come from Rust. Purely visual stone chips follow ballistic trajectories.
    const facets=new T.IcosahedronGeometry(1,0);
    const cargo=new T.InstancedMesh(facets,new T.MeshStandardMaterial({color:0xffffff,
      roughness:.19,metalness:.42,envMapIntensity:1.36}),L.layout[2]);
    const intake=halo(drone.hull.cargo,0x3cfaff,3.45,0,0);
    intake.position.z=-.51;
    const chips=new T.InstancedMesh(asteroid(47,1),crust,264);
    const trails=new T.InstancedMesh(new T.CylinderGeometry(.017,.028,1,4),
      new T.MeshBasicMaterial({color:0xffffff,blending:T.AdditiveBlending,transparent:true,
        opacity:.74,depthWrite:false,toneMapped:false}),L.layout[2]);
    const tints=colors.map(c=>new T.Color(c).multiplyScalar(2.1));
    const specks=new T.BufferGeometry(),capacity=1290;
    const dots=new T.BufferAttribute(new Float32Array(capacity*3),3);
    const hues=new T.BufferAttribute(new Float32Array(capacity*3),3);
    specks.setAttribute('position',dots);specks.setAttribute('color',hues);
    const sparks=new T.Points(specks,new T.PointsMaterial({size:.122,vertexColors:true,transparent:true,
      blending:T.AdditiveBlending,depthWrite:false,toneMapped:false}));
    const glints=new T.BufferGeometry();
    const flecks=new T.BufferAttribute(new Float32Array(L.layout[2]*3),3);
    const tones=new T.BufferAttribute(new Float32Array(L.layout[2]*3),3);
    glints.setAttribute('position',flecks);glints.setAttribute('color',tones);
    const gleam=new T.Points(glints,new T.PointsMaterial({size:2.58,vertexColors:true,transparent:true,map:L.glow(),
      blending:T.AdditiveBlending,depthWrite:false,toneMapped:false}));
    const waves=Array.from({length:L.layout[3]},()=>{
      const ring=mesh(scene,new T.TorusGeometry(1,.011,4,54),new T.MeshBasicMaterial({transparent:true,
        blending:T.AdditiveBlending,depthWrite:false,toneMapped:false}),0,0,0);
      const flash=halo(scene,0xffffff,1,0,1);
      return {ring,flash};
    });
    for(const m of [cargo,chips,trails,sparks,gleam]){m.frustumCulled=false;scene.add(m);}
    let pieces=0,dust=0,streaks=0,chunks=0;
    function fragment(x,y,z,kind,i,time,attracted,scale=1){
      const color=tints[kind];
      obj.position.set(x,y,z);
      const radius=scale===1 ? 1.54+.09*sin(time*6+i) : scale;
      obj.scale.set(.24*radius,.42*radius,.225*radius);
      obj.rotation.set(time*1.7+i,i+time*2.8,i*.4+time*2);
      obj.updateMatrix();
      cargo.setMatrixAt(pieces,obj.matrix);cargo.setColorAt(pieces,color);
      flecks.setXYZ(pieces,x,y,z);
      tones.setXYZ(pieces,color.r,color.g,color.b);
      pieces++;
      if(attracted) {
        delta.set(x,y-(scale<1?2.56:0),z);
        const trail=min(scale<1?.35:4.6,delta.length()*.24);
        delta.normalize();obj.position.addScaledVector(delta,trail*.5);
        obj.quaternion.setFromUnitVectors(up,delta);
        const width=scale===1?2.35:scale;
        obj.scale.set(width,trail,width);obj.updateMatrix();
        trails.setMatrixAt(streaks,obj.matrix);trails.setColorAt(streaks++,color);
      }
    }
    function burst(index,x,y,z,age,kind,r){
      const big=r>.5, size=big?r:.48;
      const color=tints[kind], pulse=waves[index];
      const momentum=1+age*(big?2.24:8.7);
      const fade=clamp(1-age*(big?.875:3.35));
      if(fade<=0)return;
      const light=pulse.flash, ring=pulse.ring;
      light.visible=age<.31;
      light.position.set(x,y,z);
      light.scale.setScalar(size*7*momentum);
      light.material.color.copy(color);
      light.material.opacity=clamp(1-age*3.5);
      ring.visible=big && age<.59;
      ring.position.set(x,y,z);
      ring.scale.setScalar(size*(.6+age*4));
      ring.material.color.copy(color);
      ring.material.opacity=clamp(.83-age*1.59);
      for(let i=0;i<(big?98:27);i++){
        const a=i*2.4+index*.74;
        const v=sin(i*132.45+index*2.1);
        const s=size*(.24+age*(big?2.84:9.46))*(.37+.73*Math.abs(sin(i*34.1)));
        const sx=x+cos(a)*s, sy=y+sin(a)*s, sz=z+v*s;
        dots.setXYZ(dust,sx,sy,sz);
        hues.setXYZ(dust++,color.r*fade,color.g*fade,color.b*fade);
        if(big && i<21){
          obj.position.set(sx,sy,sz);
          obj.rotation.set(a+age*5,v+age*7,age*4);
          obj.scale.setScalar(size*(.15+.12*v)*Math.sqrt(fade));obj.updateMatrix();
          chips.setMatrixAt(chunks++,obj.matrix);
        }
      }
    }
    const smooth=(low,high,x)=>{
      const t=clamp((x-low)/(high-low));
      return t*t*(3-2*t);
    };
    let used=0;
    function rock(x,y,z,r,kind,spin,damage,flash,shape,opacity,veins,detail){
      if(used===rocks.length)rocks.push(makeRock(used));
      const {part,glow}=rocks[used++];
      part.visible=glow.visible=true;
      part.position.set(x,y,z);part.scale.setScalar(r);
      part.geometry=(detail?forms:flightForms)[shape%forms.length];
      part.castShadow=opacity>.985 && x*x+y*y+z*z<625;
      part.rotation.set(spin+.82*shape,spin*1.41+shape,spin*.37);
      part.material.opacity=opacity;
      part.material.emissive.setHex(colors[kind]);
      part.material.emissiveIntensity=veins*(1.72+damage*4.6+flash*6);
      part.material.color.setHex(0xb4bacc).lerp(tints[kind],flash*.44);
      glow.position.copy(part.position);
      glow.material.color.setHex(colors[kind]);
      glow.scale.setScalar(r*3.85);
      glow.material.opacity=opacity*veins*(.26+damage*.19+flash*.25);
    }

    function liveRocks(game,time,camera,showcase){
      const data=game.row, horizon=data[57];
      const cameraPos=camera.position, cameraDist2=cameraPos.lengthSq();
      const m=camera.projectionMatrix.elements;
      const normalX=Math.hypot(m[0],1+Math.abs(m[8]));
      const normalY=Math.hypot(m[5],1+Math.abs(m[9]));
      let n=L.layout[0];
      for(let i=0;i<L.layout[1];i++,n+=10){
        if(!data[n+4])continue;
        const r=data[n+3],shape=data[n+8],margin=r*2.2;
        // Use the actual camera, including the offset on the portfolio page.
        local.fromArray(data,n).applyMatrix4(camera.matrixWorldInverse);
        const depth=-local.z;
        if(depth < -margin ||
           Math.abs(local.x*m[0]-depth*m[8])>depth+margin*normalX ||
           Math.abs(local.y*m[5]-depth*m[9])>depth+margin*normalY)continue;
        const distance=local.fromArray(data,n).length();
        // At the cell boundary the asteroid is already completely invisible.
        // Keep the radius constant and change only opacity and luminous detail.
        let opacity=1-smooth(102,horizon,distance);
        if(cameraDist2>.01){
          const t=clamp(local.dot(cameraPos)/cameraDist2);
          gap.copy(local).addScaledVector(cameraPos,-t);
          opacity*=smooth(-.11*r,2.0,gap.length()-r);
        }
        if(opacity<.0001)continue;
        const mineral=1-.94*smooth(62,horizon-18,distance);
        const contrast=1-showcase*.74*smooth(12,64,distance);
        rock(data[n],data[n+1],data[n+2],r,data[n+6],
          data[n+9]+time*(.048+.022*(shape%5)),1-data[n+4]/data[n+5],
          data[n+7]/.145,shape,opacity,mineral*contrast,r<1);
      }
      return n;
    }
    function draw(game,tour,time,camera,showcase=0,split=0){
      used=0;
      pieces=dust=streaks=chunks=0;

      for(const p of waves)p.flash.visible=p.ring.visible=false;
      motes.visible=!!game;
      distant.visible=!game;
      distant.rotation.y=game?0:.081*sin(time*tau/L.length);
      intake.visible=!!game && (game.tractor || game.picked>0);
      gleam.material.size=game?3.89:2.58;
      if(game){
        intake.material.opacity=(game.tractor?.29+.09*sin(time*12):0)+.92*game.picked;
        const data=game.row;
        parallax(data);
        let n=liveRocks(game,time,camera,showcase);
        for(let i=0;i<L.layout[2];i++,n+=6){
          if(data[n+3]<=0)continue;
          fragment(data[n],data[n+1],data[n+2],data[n+4],i,time,data[n+5]);
        }
        for(let i=0;i<waves.length;i++,n+=6){
          if(data[n+3]>0)burst(i,data[n],data[n+1],data[n+2],1.25-data[n+3],data[n+4],data[n+5]);
        }
        const active=game.pulse>.019 && split<.002;
        aim.fromArray(data,active?28:24);
        fire(aim,active,game.optics?.84:1+1.68*smooth(5,21,aim.length()));
        if(split>.002)emitter.rotation.set(0,0,0);
      } else if(tour){
        const [,t,x,z,kind,age]=tour;
        const y=2.158+.16*sin(t*.98);
        const radius=.865;
        if(t<2.56)rock(x,y,z,radius,kind,1.11+time*tau/24,clamp(t/2.56),clamp(1-age*5.7),0,smooth(-2,-1,t),1,true);
        aim.set(x+.81,y+.01,z+.048);
        fire(aim,age<.155,1);
        if(t<2.56 && age<.32)burst(0,aim.x,aim.y,aim.z,age,kind,.32);
        const life=t-2.56;
        if(life>=0 && life<1.25)burst(1,x,y,z,life,kind,radius);
        if(life>=0)for(let i=0;i<11;i++){
          const delay=.43+i*.103;
          const u=clamp((life-delay)/1.45), ease=u*u*(3-2*u);
          if(u===1)continue;
          const d=.47+min(life,delay)*.94;
          fragment((x+d*sin(i*4.53))*(1-ease), (y+d*.78*cos(i*2.79))*(1-ease)+2.17*ease,
            (z+d*cos(i*.61))*(1-ease)+.28*ease,kind,i,time,u>0,.45*(1-u*.63));
        }
      }else {beam.visible=false;emitter.rotation.set(0,0,0);}
      for(let i=used;i<rocks.length;i++)rocks[i].part.visible=rocks[i].glow.visible=false;
      for(const [batch,count] of [[cargo,pieces],[chips,chunks],[trails,streaks]]){
        batch.visible=!!count;batch.count=count;
        if(count){batch.instanceMatrix.needsUpdate=true;if(batch.instanceColor)batch.instanceColor.needsUpdate=true;}
      }
      specks.setDrawRange(0,dust);glints.setDrawRange(0,pieces);
      dots.needsUpdate=hues.needsUpdate=!!dust;
      flecks.needsUpdate=tones.needsUpdate=!!pieces;
    }
    return {draw, rocks, stone, veins, flecks, tones, glints, dots, hues, specks, beam, source, aim};
  }
  L.miningField=miningField;
})(window.Lunar,window.Cell3D);
