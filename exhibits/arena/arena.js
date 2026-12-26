// COREBREAK match viewer. See extract.py for the sampling format and source checks.
(() => {
  'use strict';
  const root=document.querySelector('#agents .cb-experiment');
  if (!root) return;
  const find=s=>root.querySelector('.cb-'+s);
  const canvas=root.querySelector('canvas'), context=canvas.getContext('2d');
  const choices=root.querySelector('select'), seek=root.querySelector('input');
  const toggles=[...find('runs').children], teams=[find('blue'),find('red')];
  const start=find('play'), speed=find('speed'), loading=find('loading'), result=find('result');

  const hp=new Intl.NumberFormat('en-US',{maximumFractionDigits:1}).format;
  function write(node, value) {
    if(node.textContent!==value) node.textContent=value;
  }
  const clock=s=>Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0');

  const tau=Math.PI*2;
  const colors=['#62e4fc','#ff8b73'];
  const cases=[
    {
      at:[12,12], labels:['Original','Fixed input'],
      title:'A decimal changed the winner.',
      text:[
        'At 0:12, Planner read the 2 in 1,313.2 enemy HP as two threats at home. It defended its base while Random took the relay.',
        'With the same seed and the input fixed, Planner saw zero threats at 0:12. It chose a flank and a scout purchase and went on to land five relay strikes.'
      ]
    },
    {
      at:[36,36], labels:['Original','Fixed input'],
      title:'One threat became six trillion.',
      text:[
        'At 0:36, Hybrid received a threat count of 6,000,000,000,001. It ordered a tower to defend home. Random landed five relay strikes.',
        'With the parser fixed, Hybrid saw one threat at 0:36. It ordered a miner and contested the relay. Its core finished with all 1,350 HP.'
      ]
    },
    {
      at:[84,20], labels:['Qwen on blue','Qwen on red'],
      title:'Could Random beat Qwen?',
      text:[
        'At 1:24, Qwen led by 640 HP but kept flanking with five threats at home. The teams tied on relay strikes. Direct fire finished Qwen’s core.',
        'With sides reversed and the same seed, Qwen landed five strikes and kept its core intact. Each policy won once. Neither game had the parser error.'
      ]
    }
  ];
  let recordings,game,paths,shots,frame=0,rate=6,last=0,playing=false,raf=0;
  function run(pair,leg) {
    pause();
    const entry=cases[pair];
    game=recordings[pair][leg];
    frame=entry.at[leg]*30;
    paths=game.paths.map(([from,to,type,side,bytes])=>({from,to,type,side,samples:atob(bytes)}));
    shots=[];
    const stream=atob(game.shots);
    for(let i=0; i<stream.length;) {
      const count=stream.charCodeAt(i++), group=[];
      for(let j=0; j<count; j++){
        const x=(stream.charCodeAt(i++)-128)*.25;
        const z=(stream.charCodeAt(i++)-128)*.15;
        const b=stream.charCodeAt(i++);
        group.push([x,z,b%128*tau/128,b>>7]);
      }
      shots.push(group);
    }
    for (let i=0; i<2; i++) {
      toggles[i].textContent=entry.labels[i];
      toggles[i].setAttribute('aria-pressed',String(i===leg));
      teams[i].querySelector('b').textContent=game.teams[i];
    }
    const winner=game.teams[game.winner], strikes=game.strikes;
    const label='Match '+String(game.id).padStart(2,'0')+(pair<2 && leg?' rerun':'');
    find('label').lastElementChild.textContent=label+' · Seed '+game.seed;
    find('report').querySelector('h3').textContent=entry.title;
    find('report').querySelector('p').textContent=entry.text[leg];
    find('winner').firstElementChild.textContent=winner+' won';
    find('winner').lastElementChild.textContent=strikes[game.winner]+'–'+strikes[1-game.winner]+' relay strikes';
    find('end').textContent=clock(Math.ceil(game.end/30));
    const track=find('rail');
    track.replaceChildren(document.createElement('i'));
    for(const [t,side] of game.hits) {
      const mark=document.createElement('b');
      mark.style.left=100*t/game.end+'%';
      mark.style.backgroundColor=colors[side];
      track.append(mark);
    }
    seek.max=game.end;
    update();
  }

  function update() {
    const pos=Math.floor(frame),order=game.orders[Math.floor(pos/360)];
    let i=game.states.length-1;
    while(i && game.states[i][0]>pos)i--;
    const state=game.states[i];
    for(let t=0;t<2;t++) {
      const remaining=state[t+1];
      write(teams[t].querySelector('div span'),hp(remaining)+' HP');
      teams[t].querySelector('i i').style.width=remaining/13.5+'%';
      write(teams[t].lastElementChild,order[t]);
    }
    const atEnd=pos>=game.end;
    result.hidden=!atEnd;
    if(atEnd) result.textContent=game.teams[game.winner]+' wins';
    seek.value=pos;
    const time=clock(atEnd?Math.ceil(game.end/30):pos/30);
    seek.setAttribute('aria-valuetext',time+' of '+find('end').textContent);
    find('rail').firstElementChild.style.width=100*pos/game.end+'%';
    write(find('time'),time);
    draw(frame,state);
  }

  function showPlaying(value){
    playing=value;
    start.setAttribute('aria-label',value?'Pause replay':'Play replay');
    start.querySelector('path').setAttribute('d',value?'M5 4h5v16H5ZM14 4h5v16h-5Z':'M6 3L21 12 6 21Z');
  }
  function pause(){
    cancelAnimationFrame(raf);
    showPlaying(false);
  }
  function advance(t){
    if(!playing) return;
    frame=Math.min(game.end,frame+Math.max(0,Math.min(125,t-last))*.03*rate);
    last=t;
    update();
    if(frame>=game.end) pause();
    else raf=requestAnimationFrame(advance);
  }
  start.onclick=()=>{
    if(playing){pause();return;}
    if(frame>=game.end) frame=0;
    last=performance.now();
    showPlaying(true);
    raf=requestAnimationFrame(advance);
  };
  speed.onclick=()=>{
    rate=({1:3,3:6,6:12,12:1})[rate];
    speed.textContent=rate+'×';
    speed.setAttribute('aria-label','Change replay speed, now '+rate+' times');
  };
  seek.oninput=()=>{pause();frame=+seek.value;update();};
  choices.onchange=()=>run(choices.selectedIndex,0);
  toggles.forEach((button,i)=>button.onclick=()=>run(choices.selectedIndex,i));
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();});
  window.addEventListener('pagehide',pause);
  if('IntersectionObserver' in window){
    new IntersectionObserver(([entry])=>{
      if(!entry.isIntersecting) pause();
    }).observe(canvas);
  }

  // Draw the Red Basin map from the replay's arena dimensions. World X and Z
  // are projected onto an oblique plane. Terrain and robot art are illustrative.
  let ctx=context,terrain;
  const faction=[
    ['#073149','#047aa4','#13c8ec','#99f7ff'],
    ['#521e24','#c32e2e','#ff5d40','#ffb28a']
  ];
  function rect(x,z,w,h,fill) {
    ctx.fillStyle=fill;
    ctx.fillRect(x,z,w,h);
  }
  function line(x,z,a,b,width,color){
    ctx.beginPath();ctx.moveTo(x,z);ctx.lineTo(a,b);
    ctx.lineWidth=width;ctx.strokeStyle=color;ctx.stroke();
  }
  function disk(x,z,r,color,stroke,width=.1) {
    ctx.beginPath();ctx.arc(x,z,r,0,tau);
    if(color){ctx.fillStyle=color;ctx.fill();}
    if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=width;ctx.stroke();}
  }
  function polygon(points,color){
    ctx.beginPath();
    points.forEach(([x,z],i)=>i?ctx.lineTo(x,z):ctx.moveTo(x,z));
    ctx.closePath();ctx.fillStyle=color;ctx.fill();
  }
  function glow(x,z,r,color) {
    const g=ctx.createRadialGradient(x,z,0,x,z,r);
    g.addColorStop(0,color);g.addColorStop(1,color.slice(0,7)+'00');
    disk(x,z,r,g);
  }
  function platform(x,z,r,h,sides,angle,palette) {
    const face=Array.from({length:sides},(_,i)=>{
      const a=angle+tau*i/sides;
      return [x+r*Math.cos(a),z+r*Math.sin(a)];
    });
    const cap=face.map(([a,b])=>[a,b-h]);
    for(let i=0;i<sides;i++){
      const j=(i+1)%sides;
      if(face[j][0]<face[i][0]) polygon([face[i],face[j],cap[j],cap[i]],
        palette[face[i][0]+face[j][0]<2*x?1:0]);
    }
    polygon(cap,palette[2]);
  }
  function makeTerrain(){
    const layer=document.createElement('canvas');
    layer.width=canvas.width;layer.height=canvas.height;
    ctx=layer.getContext('2d');
    ctx.translate(704,328);ctx.scale(21.5,16.7);
    let seed=3307;
    const rand=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
    const floor=ctx.createLinearGradient(0,-22,0,24);
    floor.addColorStop(0,'#934735');floor.addColorStop(.45,'#d58a57');floor.addColorStop(1,'#b9643b');
    rect(-34,-22,68,44,floor);
    for(let i=0;i<840;i++){
      const x=rand()*68-34,z=rand()*45-22;
      polygon([[x,z],[x+rand()*6,z-1.6],[x+rand()*3,z+rand()*2]],rand()>.5?'#fddb920d':'#7333250c');
    }
    for(let i=0;i<14100;i++)rect(rand()*68-34,rand()*42-21,rand()*.14,.045,rand()>.45?'#ffeba63d':'#49282725');
    function road(x,z,a,b,width) {
      const len=Math.hypot(a-x,b-z);
      ctx.save();ctx.translate(x,z);ctx.rotate(Math.atan2(b-z,a-x));
      rect(0,-width/2,len,width,'#88432b38');
      for(const t of [-1,1])for(let j=0;j<len;j+=.36)rect(j,t*.84-.16,.14,.32,'#5d2a212e');
      ctx.restore();
    }
    road(-30,0,30,0,5.2);
    for(const s of [-1,1])for(const k of [-1,1]){
      road(25*s,0,17*s,11*k,2.7);
      road(17*s,11*k,0,0,2.9);
    }
    for(const s of [-1,1]){
      const side=s<0?0:1,c=colors[side];
      ctx.setLineDash([.6,.44]);
      disk(s*25,0,6.45,side?'#ae331f55':'#0a556655','#ffe5bca0',.115);
      ctx.setLineDash([]);
      for(let i=0;i<3;i++){
        const x=s*(21.5-i*.82);
        line(x,.58,x-.32*s,0,.17,'#ffe6bb9c');line(x,-.58,x-.32*s,0,.17,'#ffe6bb9c');
      }
      for(let i=-17;i<17;i+=1.45)rect(30.1*s-.18,i,.36,1.27,i%1===0?c:'#584646');
      for(let i=-30;i<30;i+=3){
        rect(i,s*17-.14,2.9,.28,'#6d473c');
        rect(i,s*17-.24,.37,.48,'#ffb853');
      }
    }
    function stone(x,z,r){
      disk(x+.48*r,z+.42*r,r*1.07,'#49202662');
      const a=rand()*tau;
      platform(x,z,r,.75*r,7,a,['#6e3026','#944128','#b44d28']);
      platform(x,z-r*.69,r*.93,.35*r,7,a,['#a74d2b','#db7236','#f09a54']);
      platform(x,z-r*1.05,r*.80,.12*r,7,a,['#d87a40','#df8547','#efa663']);
    }
    function cactus(x,z,s){
      rect(x-.12*s,z-1.2*s,.24*s,1.25*s,'#33614e');
      rect(x-.40*s,z-.66*s,.65*s,.18*s,'#477957');
      rect(x-.42*s,z-.96*s,.14*s,.44*s,'#356849');
      rect(x+.24*s,z-1.04*s,.16*s,.56*s,'#31634f');
    }
    for(let i=0;i<165;i++){
      const x=rand()*60-30,z=rand()*32-16;
      if(Math.abs(z)<4)continue;
      if(i%14===0)cactus(x,z,.78);
      else stone(x,z,.05+rand()*.15);
    }
    for(const s of [-1,1]){
      for(let x=-34;x<36;x+=2.7)stone(x,s*(20.5+rand()*1.7),1.4+rand()*2);
      for(let z=-16;z<20;z+=2.8)stone(s*33.7,z,1.5+rand());
      for(const [x,z,r] of [[11,3.9,2],[12.6,5.2,1.45],[8.5,-7.6,2.05],[18,-7.9,1.45],[23,12.8,1.75],[6,14.5,1.35],[1,-8.6,1.25],[28,-8.4,1.6]]){
        stone(x*s,z*s,r);
        cactus(x*s-r*.76,z*s-r*1.38,1.12);
      }
      for(const [x,z] of [[17,-11],[17,11],[3,-12]]) {
        const a=x*s,b=z*s;
        disk(a,b,1.18,'#713b31a8');
        for(let k=0;k<5;k++){
          platform(a+.61*Math.cos(k*1.26),b+.61*Math.sin(k*1.26),.48,.3+rand()*.52,5,k,
            ['#aa5918','#ea8616','#ffe884']);
        }
      }
    }
    const vignette=ctx.createRadialGradient(0,1,9,0,1,36);
    vignette.addColorStop(0,'#40120500');vignette.addColorStop(1,'#32132164');
    rect(-34,-22,68,44,vignette);
    terrain=layer;ctx=context;
  }


  function relay(owner,t){
    const c=colors[owner]||'#ffda66';
    disk(0,0,4.76,'#342c2d74');
    platform(0,0,4.68,.35,16,0,['#1f2331','#46424a','#414756']);
    disk(0,-.34,4.22,'#323643',c,.22);
    for(let j=0;j<20;j++){
      const a=j*tau/20;
      line(3.6*Math.cos(a),-.35+3.6*Math.sin(a),4*Math.cos(a),-.35+4*Math.sin(a),.13,j%5?'#9097a6':c);
    }
    disk(0,-.34,3.38,'#192634','#535967',.1);
    glow(0,-.38,3.5,c+'66');
    platform(0,-.33,1.54,.26,6,0,['#070e1a','#29394a','#587082']);
    disk(0,-.65,.91,'#202835',c,.18);
    disk(0,-.65,.48,c);
    const charge=game.hits.find(v=>v[1]===owner && v[0]>t);
    if(charge && charge[0]-t<=30)glow(0,-.65,2.6,c+'bb');
  }
  function base(x,z,side,alive){
    const p=faction[side],dark=['#101621','#1d2634','#303e4b'];
    disk(x+.47,z+.54,2.8,'#281b24a1');
    platform(x,z,2.83,.49,8,.39,dark);
    platform(x,z-.49,2.72,.35,8,.39,alive?p:dark);
    platform(x,z-.84,2.42,.43,8,.39,dark);
    if(!alive) {glow(x,z-1,2.9,'#ff663bac');return;}
    for(let i=0;i<4;i++){
      const a=i*tau/4+.78;
      const m=x+Math.cos(a)*1.77, n=z-1.3+Math.sin(a)*1.77;
      platform(m,n,.61,1.02,4,.785,p);
      disk(m,n-1.03,.15,'#f4ffff');
    }
    platform(x,z-1.19,1.5,1.26,8,.39,p);
    platform(x,z-2.45,1.23,.33,8,.39,dark);
    glow(x,z-2.86,2,p[2]+'c5');
    platform(x,z-2.77,.93,.66,6,0,p);
    disk(x,z-3.42,.49,'#e3ffff',p[3],.21);
    glow(x,z-3.4,1.32,'#f3ffff69');
  }
  function unit(x,z,yaw,type,team) {
    const p=faction[team];
    ctx.save();ctx.translate(x,z);
    disk(.21,.25,type===2?1.31:type===3?1.17:.91,'#34202993');
    if(type===2){
      platform(0,0,1.38,.43,8,.39,['#161d26','#24343d','#465765']);
      platform(0,-.43,1.12,1.06,8,.39,p);
      platform(0,-1.49,.86,.47,8,.39,['#1f2534','#2c3645','#3c4d56']);
      line(0,-1.97,1.67*Math.sin(yaw),-1.97+1.67*Math.cos(yaw),.47,'#131d29');
      disk(0,-2,.46,p[3],p[2],.2);
    }else if(type===1){
      for(const s of [-1,1]){
        rect(s*.51-.33,-.75,.66,1.13,'#15212d');
        rect(s*.51-.33,-.63,.66,.47,p[1]);
        rect(s*.51-.33,-.82,.66,.28,p[2]);
        rect(s*1.01-.37,-1.78,.74,1.22,'#121d29');
        rect(s*1.01-.39,-2.12,.78,.7,p[2]);
      }
      rect(-.8,-1.94,1.6,1.24,p[1]);
      rect(-.83,-2.02,1.66,.75,p[2]);
      rect(-.65,-2.83,1.3,1.04,p[0]);
      rect(-.61,-2.93,1.22,.31,p[2]);
      rect(-.4,-2.5,.8,.26,'#fff4bd');
      rect(-.28,-1.42,.56,.23,'#ffcd5e');
      disk(0,-3.5,.25,'#fff');
    } else {
      const tank=type===3;
      ctx.rotate(-yaw);ctx.scale(tank?1.02:.8,tank?1.02:.8);
      rect(-1,-1,2,2.08,'#111b28');
      for(const s of [-1,1]){
        rect(s*.8-.24,-1.13,.48,2.25,'#132233');
        for(let i=0;i<5;i++)rect(s*.8-.22,-1.05+i*.44,.44,.14,'#4c5d6b');
      }
      rect(-.74,-1.13,1.48,2.04,p[1]);
      rect(-.69,-1.15,1.38,1.6,p[2]);
      if(type===4){
        rect(-.43,-.93,.86,.7,'#453d36');
        rect(-.36,-.87,.72,.48,'#ffc655');
        rect(-.38,-.16,.76,.4,p[3]);
        for(const s of [-1,1])rect(s*.62-.1,.71,.2,.76,'#d6d4b2');
      }else{
        const end=tank?1.84:1.49;
        line(0,-.23,0,end,tank?.42:.31,'#101729');
        rect(-.17,end-.2,.34,.2,'#f4e9c8');
        disk(0,-.23,tank?.63:.5,p[0]);
        disk(-.08,-.33,tank?.5:.38,p[3]);
      }
    }
    ctx.restore();
  }
  function draw(t,state) {
    if(!terrain) makeTerrain();
    ctx.drawImage(terrain,0,0);
    ctx.save();ctx.translate(704,328);ctx.scale(21.5,16.7);
    relay(state[3],t);
    for(let team=0; team<2; team++)base(team?25:-25,0,team,state[team+1]>0);
    const stack=[];
    for (const path of paths) {
      const {type,side,from,to,samples}=path;
      if(!type || t<from || t>=to)continue;
      const index=(t-from)/15,n=Math.floor(index),fraction=index-n;
      const cur=n*3,next=Math.min(cur+3,samples.length-3);
      const lerp=i=>samples.charCodeAt(cur+i)*(1-fraction)+samples.charCodeAt(next+i)*fraction;
      const x=(lerp(0)-128)/5,z=(lerp(1)-128)/10;
      const yaw=samples.charCodeAt(cur+2)*tau/256;
      stack.push([x,z,yaw,type,side]);
    }
    stack.sort((a,b)=>a[1]-b[1]).forEach(p=>unit(...p));
    for(const [x,z,angle,team] of shots[Math.floor(t/15)]) {
      const dx=1.66*Math.cos(angle),dz=1.66*Math.sin(angle);
      line(x-dx,z-dz,x,z,.28,colors[team]);
      line(x-dx,z-dz,x,z,.115,'#fffcea');
    }
    for(const [at,team] of game.hits) {
      const age=(t-at)/36;
      if(age<0||age>1) continue;
      ctx.save();
      const x=team?-25:25;
      ctx.globalAlpha=1-age;
      glow(x,-2,8,colors[team]+'ea');
      line(x,-23,x,-2,1.28,colors[team]);
      line(x,-23,x,-2,.46,'#fff');
      disk(x,-2,age*7,null,'#fffab1',.27);
      ctx.restore();
    }
    ctx.restore();
  }
  function initialize(){
    recordings=window.CorebreakRecords;
    if(!recordings || !context) {
      loading.textContent='Use Review all matches to open the full recordings.';
      return;
    }
    choices.selectedIndex=0;
    run(0,0);
    root.querySelectorAll('button, input, select').forEach(el=>el.disabled=false);
    loading.hidden=true;
  }
  function load(){
    if(window.CorebreakRecords) {initialize();return;}
    const script=document.createElement('script');
    script.src='exhibits/arena/records.js';
    script.onload=script.onerror=initialize;
    document.head.appendChild(script);
  }
  if('IntersectionObserver' in window){
    const lazy=new IntersectionObserver(([entry])=>{
      if(!entry.isIntersecting)return;
      lazy.disconnect();load();
    },{rootMargin:'600px'});
    lazy.observe(root);
  } else load();
})();
