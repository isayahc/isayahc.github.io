// T–01. Parametric garment on an invisible form. Length units are decimetres.
// The quilt relief and drape are illustrative. Electrical state comes from panel.js.
window.buildVest = function buildVest(T, economical) {
  'use strict';
  const {PI,sin,cos,abs,pow,max,min,exp,sqrt}=Math;
  const root=new T.Group(), v=(x,y,z)=>new T.Vector3(x,y,z);
  const clamp=t=>min(1,max(0,t)), mix=(a,b,t)=>a+(b-a)*t;
  const ramp=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t)};
  function canvas(w,h,draw) {
    const node=document.createElement('canvas');
    node.width=w;node.height=h;
    draw(node.getContext('2d'),w,h);
    const tex=new T.CanvasTexture(node);
    tex.anisotropy=economical?1:4;
    return tex;
  }
  function woven(type) {
    const tex=canvas(512,512,(ctx,w,h)=>{
      const im=ctx.createImageData(w,h);
      let seed=4921;
      for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        seed=(Math.imul(seed,1664525)+1013904223)>>>0;
        const odd=(((x>>2)^(y>>2))&1);
        const k=type===1?32*cos(x*PI/4)+9*cos(y*PI/2):
          15*cos((odd?x:y)*PI/2)+6*cos((x+y)*PI/4)+((x%32<2||y%32<2)?19:0);
        const c=151+k+(seed/4294967296-.5)*52;
        im.data.set([c,c,c,255],4*(y*w+x));
      }
      ctx.putImageData(im,0,0);
    });
    tex.wrapS=tex.wrapT=T.RepeatWrapping;
    tex.repeat.set(4,7);
    return tex;
  }
  const rip= woven(0),rib=woven(1);
  const solid=(color,roughness=.7,metalness=.03,extra={})=>
    new T.MeshStandardMaterial({color,roughness,metalness,side:T.DoubleSide,...extra});
  const fabric=(color,map=rip,rough=.65)=>solid(color,rough,.045,{map,bumpMap:economical?null:map,bumpScale:.014});
  const shell=fabric(0x34404c,rip,.56), reinforcement=fabric(0x222b35,rip,.72);
  const sideCloth=fabric(0x19222c,rib,.82),binding=fabric(0x11151b,rib,.76);
  const ink=solid(0x0b0f15),lead=solid(0x343c42,.4,.48),steel=solid(0x8d969b,.4,.74);
  const black=solid(0x121921,.53,.26), thread=solid(0x313a43,.91);
  const orange=solid(0xff5817,.58,.03),white=solid(0xd5d9db);
  const light=(color)=>new T.MeshBasicMaterial({color,side:T.DoubleSide,toneMapped:false});
  const led=light(0xff6323);
  function add(geo,material,shadow=true) {
    const obj=new T.Mesh(geo,material);
    obj.castShadow=shadow;obj.receiveShadow=shadow;
    root.add(obj);return obj;
  }
  // A rectangular pattern can curve in both directions when sewn to the form.
  function sheet(fn,nu,nv,mat,reverse=false,shadow=true) {
    // Keep extra rows across quilt seams even on a software rasterizer.
    if(economical) {
      nu=Math.max(2,Math.round(nu*.56));
      nv=Math.max(4,Math.round(nv*(nv>=110?.81:.62)));
    }
    const xyz=[],uv=[],index=[];
    for(let j=0;j<=nv;j++) for(let i=0;i<=nu;i++){
      const a=i/nu,b=j/nv,p=fn(a,b);
      xyz.push(p.x,p.y,p.z);uv.push(a,b);
      if(i<nu&&j<nv){
        const k=j*(nu+1)+i,l=k+nu+1;
        if(reverse)index.push(k,l,k+1,k+1,l,l+1);
        else index.push(k,k+1,l,k+1,l+1,l);
      }
    }
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    g.setIndex(index);g.computeVertexNormals();
    return add(g,mat,shadow);
  }
  function cord(fn,width,mat,steps=60,shadow=false) {
    if(economical)steps=Math.ceil(steps*.63);
    const pts=Array.from({length:steps+1},(_,i)=>fn(i/steps));
    const path=new T.CatmullRomCurve3(pts);
    return add(new T.TubeGeometry(path,steps,width,6,false),mat,shadow);
  }
  function block(p,w,h,d,mat,r=.01,turn=0) {
    const object=add(new T.RoundedBoxGeometry(w,h,d,2,r),mat);
    object.position.copy(p);object.rotation.z=turn;
    return object;
  }
  function stamp(fn,w,h,design) {
    const map=canvas(w,h,design);map.colorSpace=T.SRGBColorSpace;
    const m=light(0xffffff);
    m.transparent=true;m.map=map;m.depthWrite=false;
    return sheet(fn,20,14,m,false,false);
  }
  const bottom=-3.23, under=.36, top=3, neck=.325;
  const topY=(s,f)=>3.08-.37*max(0,(s-neck)/(1-neck))**1.28
    -(s<neck?(f===1?.43:.12)*cos(s/neck*PI/2):0);
  // Front and rear panels share the hem, side join, armhole endpoints and shoulders.
  function body(s,h,f,d,off=0){
    const arm=clamp((h-under)/(top-under)), theta=s*PI/2;
    const limb=pow(max(0,sin(arm*PI)),.58);
    const open=limb*(.622+.111*cos(arm*PI));
    const angle=theta-open*s**2.2;
    const shoulder=1-sqrt(1-arm*arm);
    const collar=clamp(s/neck)*PI/2;
    const w=2.31-.22*exp(-((h+1.64)**2)/1.68)-.064*ramp(1.35,3,h);
    const zDepth=1.11+.25*exp(-((h-.6)**2)/1.98)+.09*ramp(-1.5,bottom,h)-(f<0?.12:0);
    const xTop=.98*sin(collar)+1.20*max(0,(s-neck)/(1-neck));
    const chest=sin(theta)*cos(theta)*.095*exp(-((h-.75)**2)/1.42);
    const x=mix(w*sin(angle),xTop,shoulder);
    const z=mix(zDepth*cos(angle)+chest,1.02*cos(collar),shoulder);
    const seam=(h-bottom-.065+.17*s*s+.035*sin(s*6.3+h*.7)*s)/.537;
    const fill=(pow(.009+sin(PI*seam)**2,.235)-.34)*.167;
    const interior=1-ramp(.585,.635,s);
    const pad=ramp(bottom,bottom+.14,h)*(1-ramp(1.54,1.81,h))*interior;
    const crinkle=.016*sin(19*s+3*h+d)*sin(5*h-8*s)+.009*sin(39*s-4*h)*sin(11*s+9*h+d)
      +.006*sin(81*s+9*h)*cos(15*h+d);
    const wrinkle=.043*sin(32*s+f+h*4.1)*ramp(-1.9,-3.2,h)+.018*sin(10*h-21*s)*s;
    const relief=((fill*pad+.036*(1-pad))+crinkle+wrinkle)*ramp(0,.057,s)*ramp(3,2.78,h)
        *(f===1?1:ramp(.98,.80,s))+off;
    const y=h+arm*arm*(topY(s,f)-top)+.08*s*s*(1-ramp(bottom,-2.43,h))
        +.018*sin(s*11+d)*ramp(-2.4,bottom,h);
    return v(d*(x+sin(angle)*relief),y,f*(z+cos(angle)*relief));
  }
  function collar(s,t,f,d,off=0){
    const a=s*PI/2, start=body(s*neck,top,f,d);
    const r=1+.032*sin(t*PI)-.078*t+.018*cos(6*a+t*3)*sin(t*PI)+off;
    return v(d*.98*sin(a)*r,mix(start.y,3.69-(f>0?.22:.04)*cos(a),t),f*(1.02*cos(a)*r+.098*t*cos(a)));
  }
  for(const f of [1,-1])for(const d of [-1,1]){
    const at=(s,h,k)=>body(s,h,f,d,k),reverse=d*f<0;
    const limit=s=>1.712-.248*s*s+.042*sin(PI*s*1.8);
    sheet((u,t)=>at(.631*u,mix(bottom,limit(.631*u),t)),68,166,shell,reverse);
    sheet((u,t)=>{const s=mix(.631,1,u);return at(s,mix(bottom,limit(s),t))},32,92,sideCloth,reverse);
    sheet((u,t)=>at(u,mix(limit(u),top,t)),96,58,reinforcement,reverse);
    cord(s=>at(s,limit(s),.007),.017,ink,72);
    cord(s=>at(s,limit(s)+.042,.009),.005,thread,72);
    cord(t=>at(.631,mix(bottom,limit(.631),t),.01),.018,ink,132);
    // Bound arm openings, reinforced hem and funnel collar.
    cord(t=>at(1,mix(under,top,t),.003),.066,binding,76,true);
    cord(t=>at(.961,mix(under+.015,top,t),.019),.009,thread,76);
    sheet((s,t)=>at(s,bottom+.15*t,.026),80,6,binding,reverse);
    cord(s=>at(s,bottom+.149,.026),.013,lead);
    cord(s=>at(s,bottom+.008,.026),.022,ink);
    sheet((s,t)=>collar(s,t,f,d,0),45,22,reinforcement,reverse);
    sheet((s,t)=>collar(s,t,f,d,-.055),45,20,binding,!reverse);
    cord(s=>collar(s,1,f,d,-.019),.043,binding,60,true);
    cord(s=>collar(s,.935,f,d,.006),.006,thread);
    cord(s=>collar(s,0,f,d,.004),.019,ink);
    if(f===1)cord(u=>at(neck+u*(1-neck),top,.01),.022,ink);
  }
  // Zipper tapes follow the centreline, including the bend around the neck.
  function zip(t) {
    return t<.872?body(0,mix(bottom,top,t/.872),1,1,.056):
      collar(0,(t-.872)/.128,1,1,.056);
  }
  function tape(path,width,mat,depth,steps=140){
    return sheet((a,t)=>{const p=path(t);p.x+=(a-.5)*width;p.z+=depth;return p},2,steps,mat,false,false);
  }
  tape(zip,.241,ink,0);
  tape(zip,.158,black,.009);
  tape(zip,.042,lead,.022);
  for(const d of [-1,1])cord(t=>{const p=zip(t);p.x+=d*.106;p.z+=.012;return p},.008,thread,110);
  // One batched mesh for the individual alternating zipper teeth.
  const tooth=new T.InstancedMesh(new T.BoxGeometry(.047,.019,.027),steel,246);
  const dummy=new T.Object3D();
  for(let i=0;i<246;i++){
    dummy.position.copy(zip(.009+.977*i/245));
    dummy.position.x+=(i%2?.017:-.017);
    dummy.position.z+=.032;dummy.updateMatrix();tooth.setMatrixAt(i,dummy.matrix);
  }
  root.add(tooth);
  function slider(p,turn=0){
    block(p,.135,.181,.083,lead,.028,turn);
    block(p.clone().add(v(0,-.029,.048)),.084,.15,.052,steel,.017,turn);
    block(p.clone().add(v(-.026,-.189,.086)),.096,.32,.056,orange,.018,-.11+turn);
    block(p.clone().add(v(-.03,-.294,.119)),.069,.026,.012,black,.004,-.11+turn);
  }
  slider(zip(.963).add(v(0,0,.071)));
  block(zip(.024).add(v(0,0,.046)),.107,.169,.058,lead);
  for(const d of [-1,1]){
    const path=(t,k=0)=>body(.269+.218*t,-2.52+1.46*t,1,d,.049+k);
    cord(t=>path(t),.065,ink,90,true);
    cord(t=>path(t,.057),.017,lead,90);
    slider(path(.96,.09),-d*.28);
    cord(t=>path(t*.057,.078),.021,black,12);
  }
  // Woven neck label inside the rear collar.
  stamp((u,t)=>v((u-.5)*.89,3.14+t*.32,-.88+.095*(2*u-1)**2),512,180,(c,w,h)=>{
    c.fillStyle='#13171d';c.fillRect(0,0,w,h);
    c.fillStyle='#dddcd2';c.font='bold 57px Arial';c.textAlign='center';
    c.fillText('MAPPED',256,81);c.fillStyle='#ff6b1e';c.font='bold 31px monospace';c.fillText('T–01    /    M',256,139);
  });
  // Flat print on the yoke with the portfolio mark.
  stamp((u,t)=>body(.175+.283*u,1.937+.337*t,1,1,.035),744,250,(c,w,h)=>{
    c.save();c.translate(8,18);c.scale(5.24,5.24);c.fillStyle='#f2f3f2';
    c.fill(new Path2D('M1 11 19 1l7 4L8 15v17l-7-4zM11 17 29 7l9 5v16l-7 4V16l-5 3v16l-6 4-9-5z'));c.restore();
    c.fillStyle='#efefed';c.font='bold 86px Arial';c.fillText('MAPPED',253,123);
    c.font='bold 47px monospace';c.fillText('A S S E M B L Y',254,187);
  });
  const ctrl=body(.275,2.10,1,-1,.074);
  const control=block(ctrl,.326,.323,.084,ink,.068);
  control.rotation.y=-.278;
  const lamp=add(new T.TorusGeometry(.098,.013,8,40),led,false);
  lamp.position.copy(ctrl).add(v(-.014,0,.05));lamp.rotation.y=-.278;
  block(lamp.position.clone().add(v(.001,.012,.01)),.022,.108,.016,white);
  // Safety-orange woven size tab.
  const tab=body(.553,-2.82,1,-1,.075);
  const ribbon=block(tab,.242,.118,.04,orange,.007);ribbon.rotation.y=-.71;
  for(let i=0;i<3;i++){
    const bar=block(tab.clone().add(v(.02+.031*i,0,.045+.026*i)),.014,.079,.027,ink,.001,-.12);
    bar.rotation.y=-.71;
  }

  // Project the same eight-pass trace as the flat CAD in the garment's pattern space.
  // Blurred light is a diagram of the per-zone reading, not a spatial heat solver.
  function artwork(back,broken,field) {
    const width=back?200:120;
    return canvas((width+40)*4,800,(c,w,h)=>{
      c.scale(4,4);c.translate(20,20);
      c.lineJoin='round';c.lineCap='round';
      c.beginPath();c.moveTo(width-19,17);
      for(let i=0;i<8;i++){
        const y=17+i*18,x=i%2?width-19:19;
        if(i===6 && broken){c.lineTo(width/2+6.5,y);c.moveTo(width/2-6.5,y)}
        c.lineTo(x,y);
        if(i<7)c.arc(x,y+9,9,-PI/2,PI/2,i%2===0);
      }
      if(field){
        c.filter='blur(31px)';c.lineWidth=16;c.strokeStyle='#fff';c.stroke();
        c.filter='blur(8px)';c.lineWidth=5;c.strokeStyle='#ffffff94';c.stroke();
      }else{
        c.lineWidth=2.4;c.strokeStyle='white';c.stroke();
        for(const y of [17,143]){c.beginPath();c.arc(width-19,y,3.1,0,2*PI);c.fillStyle='#fff';c.fill();}
      }
    });
  }
  const maps=[false,true].map(back=>[false,true].map(broken=>[artwork(back,broken,true),artwork(back,broken,false)]));
  const zones=[];
  for(let i=0;i<3;i++){
    const back=i===2;
    const loc=(u,t,z=0)=>{
      const dx=back?(.5-u)*2.4:(i===0?.97:-.97)+(u-.5)*1.6;
      const h=.515+(t-.5)*2;
      return body(Math.asin(abs(dx)/2.295)/(PI/2),h,back?-1:1,dx<0?-1:1,.021+z);
    };
    const overlay=(k,order)=>{
      const material=new T.MeshBasicMaterial({
        map:maps[+back][0][k],transparent:true,opacity:1,toneMapped:false,depthWrite:false,
        side:T.DoubleSide,...(!k?{blending:T.AdditiveBlending}:{})
      });
      const obj=sheet((a,b)=>loc(a,b,k*.004),34,112,material,false,false);
      obj.renderOrder=order;
      return obj;
    };
    const wash=overlay(0,3),trace=overlay(1,4);
    zones.push({wash,trace,anchor:loc(.5,.5,.05),edges:[loc(0,.5),loc(1,.5)],broken:false});
  }
  function update(state,broken,view) {
    led.color.setHex(state.totalW>0?0xff631b:0x39404a);
    for(let i=0;i<zones.length;i++){
      const {wash,trace}=zones[i], open=!!(broken&(1<<i)), w=wash.material,c=trace.material;
      if(zones[i].broken!==open){
        [w.map,c.map]=maps[+(i===2)][+open];zones[i].broken=open;
      }
      wash.visible=trace.visible=view!=='shell';
      const heat=clamp((state.temps[i]-15)/25);
      const power=clamp(state.watts[i]/state.maxWatts[i]);
      const warm=new T.Color(0xff3607).lerp(new T.Color(0xff790b),heat*.62);
      w.color.setHex(0x4889f5).lerp(warm,ramp(.39,.71,heat));
      w.opacity=.13+heat*.60+(heat<.25?.16:0);
      c.color.setHex(0x73675c).lerp(new T.Color(0xff8526),min(1,power*3.5))
        .lerp(new T.Color(0xffebad),pow(power,.75));
      c.opacity=open?.72:.97;
    }
  }
  return {root,update,zones};
};
