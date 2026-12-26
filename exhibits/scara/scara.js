// SCARA replay. The sampled body poses and support relationships come from
// OpenForma. Interpolation between feedback samples is for display only.
(() => {
  'use strict';
  const lab=document.querySelector('#verification .scara-lab');
  const data=window.ScaraTraces;
  if(!lab || !data) return;
  const get=selector=>lab.querySelector(selector);
  const canvas=get('canvas'), surface=get('.scara-workcell'), phase=get('.scara-phase');
  const track=get('.scara-track'), clock=get('.scara-time'), play=get('.scara-play');
  const rate=get('.scara-rate'), full=get('.scara-full');
  const cases=[...lab.querySelectorAll('[data-scenario]')];
  const values=[...lab.querySelectorAll('.scara-summary dd')];
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const {cos,sin,PI,min,max,round,floor}=Math;
  const tau=PI*2;
  let run=data.cases[1], time=run.frames.length-1, playing=false, speed=3;
  let visible=false, scheduled=0, last=0, dirty=true, background=null;
  const pen=canvas.getContext('2d');
  let ctx=pen;
  // Orthographic camera. The table, both axes, shaft and gripper share one
  // projected millimetre coordinate frame. The pad surface lies at z=0.
  const tilt=sin(.434),rise=cos(.434),ux=cos(.995),uy=sin(.995);
  const at=(x,y,z=0)=>[338-x*ux+y*uy,306+(x*uy+y*ux)*tilt-z*rise];
  const start=[0,0];
  const offset=([x,y],dx,dy,a=0)=>[x+dx*cos(a)-dy*sin(a),y+dx*sin(a)+dy*cos(a)];
  const to=([x,y],h=0)=>at(x,y,h);
  const ink=['#181f28','#444e58','#242c34','#0b1118','#29313a'];
  const aluminum=['#728089','#d8e1e6','#8895a0','#65737d','#bdc8cd'];
  const steel=['#394956','#a4b2bc','#fafcf9','#8e9ba6','#4b5a64','#657886','#b9c5ca'];
  const shell=['#8f9da5','#eef2f2','#d6dfe2','#b9c3c9','#96a3ac'];
  const orange=['#b0340d','#fe7625','#ff8535','#d64a10','#e8631b'];
  const topWhite='#f1f4f3',topDark='#414c56';
  function gradient(a,b,stops) {
    if(typeof stops==='string') return stops;
    const g=ctx.createLinearGradient(...a,...b);
    stops.forEach((color,i)=>g.addColorStop(i/(stops.length-1),color));
    return g;
  }
  function stroke(points, color, width=1) {
    ctx.strokeStyle=color;ctx.lineWidth=width;
    ctx.beginPath();ctx.moveTo(...points[0]);
    for(const pt of points.slice(1))ctx.lineTo(...pt);
    ctx.stroke();
  }
  function disc([x,y],radius,color,ratio=tilt) {
    ctx.fillStyle=color;
    ctx.beginPath();ctx.ellipse(x,y,radius,radius*ratio,0,0,tau);ctx.fill();
  }
  function shade([x,y],w,h,opacity=.2) {
    ctx.save();
    ctx.translate(x,y);ctx.scale(w,h);
    const g=ctx.createRadialGradient(0,0,0,0,0,1);
    g.addColorStop(0,'rgba(11,22,32,'+opacity+')');
    g.addColorStop(.52,'rgba(11,22,32,'+opacity*.6+')');
    g.addColorStop(1,'rgba(11,22,32,0)');
    disc([0,0],1,g,1);ctx.restore();
  }
  function cylinder(pos,z,h,r,side,top) {
    const [x,y]=to(pos,z), level=y-h*rise;
    ctx.fillStyle=gradient([x-r,y],[x+r,y],side);
    ctx.beginPath();ctx.ellipse(x,y,r,r*tilt,0,0,PI);
    ctx.lineTo(x-r,level);ctx.lineTo(x+r,level);ctx.fill();
    disc([x,level],r,top);
  }
  function bolt(p,z,r=3.4) {
    const [x,y]=to(p,z);
    disc([x,y+.6],r*1.18,'#1e283353');
    disc([x,y],r,'#d9e0e3');disc([x,y-.34],.72*r,'#39444e');
    disc([x,y-.36],.42*r,'#0a1015');
  }
  function ringBolts(pos,z,radius,count=8,r=2.75) {
    for(let i=0;i<count;i++) bolt(offset(pos,radius,0,tau*(i+.5)/count),z,r);
  }
  function plane(pos,z,rotation,paint) {
    const x0=to(pos,z);
    const u=to(offset(pos,1,0,rotation),z),v=to(offset(pos,0,1,rotation),z);
    ctx.save();
    ctx.transform(u[0]-x0[0],u[1]-x0[1],v[0]-x0[0],v[1]-x0[1],...x0);
    paint();
    ctx.restore();
  }
  function plate(pos,z,h,w,d,side,top,r=1,a=0) {
    const u=-ux*cos(a)+uy*sin(a),v=ux*sin(a)+uy*cos(a);
    const span=(w*Math.abs(u)+d*Math.abs(v))/2;
    const sideColor=gradient([-u*span,-v*span],[u*span,v*span],side);
    plane(pos,z,a,()=>{
      const edge=new Path2D();
      edge.roundRect(-w/2,-d/2,w,d,min(r,w/2,d/2));
      // Extrude a rounded contour along the projected vertical.
      const steps=Math.ceil(h*.94);
      const dx=-(uy*cos(a)+ux*sin(a))*h*rise/(steps*tilt);
      const dy=-(ux*cos(a)-uy*sin(a))*h*rise/(steps*tilt);
      ctx.fillStyle=sideColor;
      for(let i=0;i<steps;i++){ctx.fill(edge);ctx.translate(dx,dy);}
      ctx.fillStyle=top;ctx.fill(edge);
      if (r<.32*min(w,d)) {
        // Draw both visible planar faces in their own lighting, leaving the
        // cylindrical corners to catch the polished side highlight.
        const du=dx*steps,dv=dy*steps;
        const hx=Math.sign(v)*w/2,hy=-Math.sign(u)*d/2;
        const face=(x1,y1,x2,y2,tint)=>{
          ctx.fillStyle=tint;ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);
          ctx.lineTo(x2-du,y2-dv);ctx.lineTo(x1-du,y1-dv);ctx.closePath();ctx.fill();
        };
        face(hx,-d/2+r,hx,d/2-r,u*hx<0?'#f8fbff14':'#02091329');
        face(-w/2+r,hy,w/2-r,hy,v*hy<0?'#f8fbff14':'#02091329');
      }
    });
  }
  function flat(pos,z,w,d,fill,r=4,a=0) {
    plane(pos,z,a,()=>{
      ctx.fillStyle=fill;
      ctx.beginPath();ctx.roundRect(-w/2,-d/2,w,d,r);ctx.fill();
    });
  }
  function bench() {
    const center=[149,149];
    shade(to(center,-49),349,162,.39);
    for(const x of [-50,348])for(const y of [-50,348]){
      shade(at(x,y,-56),49,16,.45);
      cylinder([x,y],-58,18,22,ink,topDark);
      cylinder([x,y],-44,10,17,aluminum,topWhite);
    }
    plate(center,-38,20,470,470,aluminum,'#929fa7',17);
    plate(center,-33,3,470,470,'#47545e','#323f47',17);
    plate(center,-30,8,470,470,steel,'#75818b',17);
    plate(center,-22,9,470,470,aluminum,'#c4cdd2',17);
    plane(center,-13,0,()=>{
      const g=gradient([-225,220],[193,-196],['#98a7b1','#d3dadd','#adbac1','#c9d1d4']);
      ctx.fillStyle=g;
      ctx.beginPath();ctx.roundRect(-235,-235,470,470,17);ctx.fill();
      ctx.lineWidth=1.6;ctx.strokeStyle='#ebf0f1';ctx.stroke();
      for(let i=-205;i<=210;i+=41) {
        ctx.fillStyle='#37465324';ctx.fillRect(i-1,-225,2,450);
        ctx.fillStyle='#f5f6f628';ctx.fillRect(i+1,-225,1,450);
        for(let j=-205;j<=205;j+=41) {
          ctx.fillStyle='#ecf0f2';ctx.beginPath();ctx.arc(i+.2,j+1.2,3.9,0,tau);ctx.fill();
          ctx.fillStyle='#66757f';ctx.beginPath();ctx.arc(i,j,3.9,0,tau);ctx.fill();
          ctx.fillStyle='#303d48';ctx.beginPath();ctx.arc(i,j,2.55,0,tau);ctx.fill();
        }
      }
    });
    for(const x of [-69,367])for(const y of [-69,367])bolt([x,y],-12,6);
    // Datum stripes along the front rails.
    for(const side of [0,1]) {
      const A=side?[383,149]:[149,383], a=side?[0,1]:[1,0];
      for(let j=-21;j<=21;j++){
        const p=offset(A,a[0]*j*10,a[1]*j*10);
        stroke([to(p,-15),to(p,j%5?-17.6:-20)],'#36434d',1);
      }
    }
    for(const [x,y,label] of [[data.reach,0,'PICK'],[0,data.reach,'PLACE']]){
      const p=[x,y];
      shade(to(p,-19),96,38,.29);
      plate(p,-13,9,112,112,ink,'#47525b',7);
      plate(p,-4,4,100,100,aluminum,'#45535d',5);
      flat(p,0,92,92,x?'#4a5e6f':'#405760',4);
      plane(p,.1,0,()=>{
        ctx.strokeStyle='#b7c9ce';ctx.lineWidth=1.2;
        for(const a of [-1,1])for(const b of [-1,1]) {
          stroke([[a*27,b*38],[a*38,b*38],[a*38,b*27]],'#d8e3e7',2);
        }
        ctx.setLineDash([3,3]);ctx.strokeStyle='#e7f5f770';
        ctx.strokeRect(-15,-15,30,30);ctx.setLineDash([]);
      });
      plane(offset(p,x?0:82,x?82:0),-12.8,x?PI:PI/2,()=>{
        ctx.scale(1,-1);ctx.fillStyle='#26333f';
        ctx.beginPath();ctx.roundRect(-36,-11,72,22,3);ctx.fill();
        ctx.fillStyle='#f6f8f9';ctx.font='bold 15px Arial';ctx.textAlign='center';
        ctx.fillText(label,0,5);
      });
    }
    shade(to(start,-17),145,50,.53);
    plate(start,-13,14,144,144,ink,'#444e57',14);
    plate(start,1,4,140,140,steel,'#798891',14);
    for(const i of [-56,56])for(const j of [-56,56]) {
      cylinder([i,j],5,5,7,ink,topDark);bolt([i,j],10,4.5);
    }
    cylinder(start,5,10,63,ink,topDark);
    cylinder(start,15,9,60,steel,topWhite);
    ringBolts(start,24,54,12,3);
    cylinder(start,24,21,48,ink,topDark);
    cylinder(start,45,108,46,shell,'#9eabb4');
    cylinder(start,146,9,48,steel,topWhite);
    cylinder(start,155,4,46,ink,topDark);
    cylinder(start,159,10,47,orange,'#ff9251');
    cylinder(start,169,9,45,ink,topDark);
    cylinder(start,178,6,42,aluminum,topWhite);
    const [x,y]=at(0,0,104);
    ctx.fillStyle='#1c2530';ctx.beginPath();ctx.roundRect(x-27,y+8,47,21,3);ctx.fill();
    ctx.fillStyle='#f4f5f6';ctx.font='bold 10px Arial';ctx.fillText('MA / 02',x-23,y+22);
    for(let i=0;i<5;i++)stroke([[x-24,y-9-i*4],[x+16,y-8-i*4]],'#53616c',1.55);
    for(const px of [-32,26])stroke([[x+px,y-25],[x+px,y+27]],'#79858d',1);
    for(const px of [-15,-7,1])disc([x+px,y+35],1.8,px===-15?'#069567':'#354552',1);
  }
  function cable(points,width=8) {
    const draw=(offset,tint,w)=>{
      ctx.strokeStyle=tint;ctx.lineWidth=w;
      ctx.beginPath();ctx.moveTo(points[0][0],points[0][1]+offset);
      ctx.bezierCurveTo(...points.slice(1).flatMap(([x,y])=>[x,y+offset]));ctx.stroke();
    };
    draw(0,'#151c24',width);draw(-1,'#35414c',width*.65);draw(-width*.25,'#6c7780',width*.21);
  }
  function armLink(a,b,z,h,w,paint,top) {
    const middle=[(a[0]+b[0])/2,(a[1]+b[1])/2];
    const angle=Math.atan2(b[1]-a[1],b[0]-a[0]);
    const len=Math.hypot(a[0]-b[0],a[1]-b[1]);
    plate(middle,z,h,len+w,w,paint,top,w/2,angle);
    flat(middle,z+h,len+w-7,w-7,paint===orange?'#ff954a':'#f0f2f1',w/2-3.5,angle);
    for(const i of [-1,1]){
      const p=offset(middle,0,(w/2-8)*i,angle);
      stroke([to(offset(p,-len*.36,0,angle),z+h),to(offset(p,len*.36,0,angle),z+h)],
             paint===orange?'#bc471a':'#b4c1c7',1);
    }
  }
  function hubs(pos,z,r) {
    cylinder(pos,z,9,r,ink,topDark);
    cylinder(pos,z+9,5,r-3,steel,'#9fabaf');
    ringBolts(pos,z+14,r-8,8,2.6);
    cylinder(pos,z+14,6,r-13,ink,topDark);
    disc(to(pos,z+20),r-17,'#26333f');
    disc(to(pos,z+20),r*.32,'#333f48');
  }
  function tool(end,z,yaw,opening,box) {
    const body=z+30;
    const gap=opening/2+3.6;
    function jaw(sign) {
      const root=offset(end,0,sign*gap,yaw);
      plate(root,z-11,43,17,7,ink,'#56626b',1.3,yaw);
      plate(root,z+14,11,23,10,steel,topWhite,2,yaw);
      plate(root,z+25,9,27,13,ink,topDark,2,yaw);
    }
    const near=ux*cos(yaw)-uy*sin(yaw)>0?1:-1;
    jaw(-near);
    box();
    jaw(near);
    plate(end,body+3,6,36,67,ink,topDark,4,yaw);
    plate(end,body+9,17,36,69,aluminum,topWhite,3,yaw);
    for(const sign of [-1,1])bolt(offset(end,0,sign*27,yaw),body+26,3);
    cylinder(end,body+26,12,16,ink,topDark);
    cylinder(end,body+38,5,14,orange,'#fb9350');
    cylinder(end,body+43,197-(body+43)+66,8,steel,topWhite);
    cylinder(offset(end,0,11,yaw),body+39,209-(body+39)+52,3.1,ink,topDark);
  }
  function machine(frame) {
    const [a,b,z,yaw,opening,cx,cy,cz,rotation]=frame;
    const elbow=offset(start,data.arm,0,a);
    const end=offset(elbow,data.arm,0,a+b);
    const cube=[cx,cy], s=data.size,half=s/2;
    const block=()=>{
      plate(cube,cz-half,s,s,s,orange,'#ffb073',1.6,rotation);
      flat(cube,cz+half,s-5,s-5,'#ff9452',1.4,rotation);
      flat(cube,cz+half,s-14,3,'#ffd3a8',1,rotation);
    };
    shade(to(cube,0),32+cz*.14,12+cz*.06,.52-.003*cz);
    shade(to(end,0),83,34,.22-z*.001);
    // The slide passes through the second link, which turns above the first.
    const tail=offset(start,-28,0,a);
    cable([to(tail,208),to(offset(tail,-83,0,a),291),
      to(offset(elbow,-78,0,a),323),to(elbow,238)],10);
    armLink(start,elbow,184,41,74,shell,'#bec9cf');
    cylinder(start,183,42,42,shell,topWhite);
    hubs(start,225,37);
    cylinder(elbow,182,42,38,shell,topWhite);
    cylinder(elbow,224,9,39,ink,topDark);
    cylinder(elbow,233,5,38,steel,topWhite);
    cylinder(elbow,238,7,32,ink,topDark);
    tool(end,z,yaw,opening,block);
    armLink(elbow,end,245,39,61,orange,'#ffb26e');
    cylinder(elbow,244,40,34,orange,'#ffa660');
    cylinder(end,241,43,31,orange,'#ffa862');
    hubs(elbow,284,29);
    const bridge=offset(elbow,99,0,a+b);
    flat(bridge,284,115,27,'#d34f17',10,a+b);
    flat(bridge,284,104,21,'#e75a17',9,a+b);
    for(const j of [-1,1])bolt(offset(bridge,48*j,0,a+b),284,2.5);
    const mid=to(bridge,264);
    if(Math.abs(to(elbow,264)[0]-to(end,264)[0])>100){
      const ang=Math.atan((to(elbow,264)[1]-to(end,264)[1])/(to(elbow,264)[0]-to(end,264)[0]));
      ctx.save();ctx.translate(mid[0],mid[1]+10);ctx.rotate(ang);
      ctx.fillStyle='#29323b';ctx.font='bold 11px Arial';ctx.textAlign='center';
      ctx.fillText('SCARA',0,1);ctx.restore();
    }
    cylinder(end,284,6,26,ink,topDark);
    cylinder(end,290,3,24,steel,topWhite);
    ringBolts(end,293,19,6,2.2);
    cylinder(end,293,10,13,ink,topDark);
    const cap=z+306;
    cylinder(end,303,cap-303,8,steel,topWhite);
    cylinder(end,cap,8,10,ink,topDark);
    const cableEnd=offset(end,0,11,yaw);
    cylinder(cableEnd,299,cap-301,3.1,ink,topDark);
    const crest=353+(cap-303)*.48;
    cable([to(elbow,303),to(elbow,crest),to(end,crest+20),to(cableEnd,cap+3)],6);
    if(time>=data.release) {
      // Align the leader to the gap at the cube's lowest face.
      const [x,y]=to(cube,cz-half);
      const accent=run.error?'#b3400d':'#14704e';
      stroke([[x-16,y+5],[x-49,y+26],[x-82,y+26]],'#39444e',1.4);
      disc([x-16,y+5],5.2,'#fff',1);disc([x-16,y+5],3.5,accent,1);
      const scale=min(1.85,max(1,570/canvas.clientWidth));
      ctx.save();ctx.translate(x-81,y+26);ctx.scale(scale,scale);
      ctx.fillStyle='#fdfdfc';ctx.beginPath();ctx.roundRect(-68,-16,68,32,7);ctx.fill();
      ctx.fillStyle=accent;ctx.font='bold 17px Arial';ctx.textAlign='center';
      ctx.fillText(run.gap+' mm',-34,6);ctx.restore();
    }
  }
  function draw() {
    if(!visible) return;
    if(!background) {
      const rect=canvas.getBoundingClientRect();
      if(!rect.width||!rect.height) return;
      const density=min(2.5,max(1.5,devicePixelRatio));
      canvas.width=round(rect.width*density);canvas.height=round(rect.height*density);
      background=document.createElement('canvas');
      background.width=canvas.width;background.height=canvas.height;
      ctx=background.getContext('2d');
      const scale=min(canvas.width/820,canvas.height/610);
      for(const c of [ctx,pen]) {
        c.setTransform(scale,0,0,scale,(canvas.width-780*scale)/2,(canvas.height-546*scale)/2);
        c.lineCap='round';c.lineJoin='round';
      }
      bench();ctx=pen;
    }
    ctx.save();ctx.resetTransform();
    ctx.clearRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(background,0,0);
    ctx.restore();
    const index=floor(time), f=run.frames[index], g=run.frames[index+1]||f;
    const frame=f.slice(0,-1).map((n,i)=>n+(g[i]-n)*(time-index));
    machine(frame);
    const ended=index===run.frames.length-1;
    const name=ended?(run.error?'Release blocked':'Transfer complete'):
      index<24?'Approach':index<48?'Lower jaws':index<60?'Close jaws':
      index<86?'Lift':index<126?'Carry':index<data.release?'Lower cube':
      index<170?'Release':index<198?'Retract':'Return home';
    phase.querySelector('b').textContent=name;
    phase.toggleAttribute('data-final',ended);
    const seconds=(time*data.dt).toFixed(2)+' s';
    clock.textContent=seconds;
    track.value=round(time);
    track.setAttribute('aria-valuetext',seconds+', '+name);
    track.style.setProperty('--sc-progress',(100*time/Number(track.max))+'%');
    dirty=false;
  }
  function playButton() {
    const name=playing?'Pause':time===run.frames.length-1?'Replay':'Play';
    play.setAttribute('aria-label',name+' transfer');
    play.title=name+' transfer';
    play.querySelector('span').textContent=name;
    play.querySelector('path').setAttribute('d',playing?'M8 5v14m8-14v14':
      name==='Replay'?'M20 9a8 8 0 1 1-2-3L20 8m0-5v6h-6':'M7 4v16l13-8z');
  }
  function loop(now) {
    scheduled=0;
    if(!visible||document.hidden) {last=0;return;}
    if(playing) {
      if(last)time=min(run.frames.length-1,time+min(150,now-last)*speed/(1000*data.dt));
      last=now;
      if(time===run.frames.length-1){playing=false;playButton();}
      dirty=true;
    }
    if(dirty)draw();
    if(playing)request();
  }
  function request() {
    if(visible&&!document.hidden&&!scheduled)scheduled=requestAnimationFrame(loop);
  }
  function setMode(index,animate) {
    run=data.cases[index];
    const fail=Boolean(run.error);
    lab.dataset.gap=run.gap;
    cases.forEach((btn,i)=>btn.setAttribute('aria-pressed',i===index));
    track.max=run.frames.length-1;
    // Comparing endpoints starts just before descent. Replay starts at home.
    playing=animate&&!reduced.matches;
    time=playing?126:run.frames.length-1;
    last=0;dirty=true;playButton();
    get('.scara-mark').textContent=fail?'Release blocked':'Release accepted';
    get('.scara-cut p').textContent=fail?
      'The gap exceeds the '+data.tolerance+' mm tolerance. The jaws stay closed.':
      'All four corners touch the pad. The jaws open and the cube stays put.';
    values[0].textContent=run.frames.at(-1).at(-1)==='target'?'Target pad':'Gripper';
    values[1].textContent=run.target+' g';
    values[2].textContent=fail?'Pending':'Complete';
    request();
  }
  cases.forEach((button,i)=>button.addEventListener('click',()=>setMode(i,true)));
  track.addEventListener('input',()=>{
    time=+track.value;playing=false;dirty=true;last=0;playButton();request();
  });
  play.addEventListener('click',()=>{
    if(time===run.frames.length-1)time=0;
    playing=!playing;last=0;dirty=true;playButton();request();
  });
  rate.addEventListener('click',()=>{
    speed=({1:3,3:6,6:1})[speed];
    rate.textContent=speed+'×';
    rate.setAttribute('aria-label','Playback speed, '+speed+' times');
  });
  function sizeButton() {
    const large=document.fullscreenElement===surface||surface.classList.contains('scara-expanded');
    full.title=(large?'Exit':'Enter')+' fullscreen';
    full.setAttribute('aria-label',full.title);
    full.querySelector('path').setAttribute('d',large?
      'M4 9h5V4m6 0v5h5m0 6h-5v5m-6 0v-5H4':'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5');
  }
  full.addEventListener('click',async()=>{
    if(document.fullscreenElement===surface)await document.exitFullscreen();
    else if(surface.classList.contains('scara-expanded'))surface.classList.remove('scara-expanded');
    else {
      try{await surface.requestFullscreen();}
      catch{surface.classList.add('scara-expanded');}
    }
    sizeButton();
  });
  document.addEventListener('fullscreenchange',sizeButton);
  document.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&surface.classList.contains('scara-expanded')) {
      surface.classList.remove('scara-expanded');sizeButton();
    }
  });
  new ResizeObserver(()=>{background=null;dirty=true;request();}).observe(canvas);
  new IntersectionObserver(([entry])=>{
    visible=entry.isIntersecting;last=0;request();
  }).observe(surface);
  document.addEventListener('visibilitychange',()=>{last=0;request();});
  setMode(1,false);
})();
