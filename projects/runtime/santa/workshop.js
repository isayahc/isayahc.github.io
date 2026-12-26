const T=THREE,$=s=>document.getElementById(s),R=createWorkshopRenderer(T),S=new T.Scene(),C=new T.OrthographicCamera(-1,1,1,-1,.1,300),Y=new T.Group(),G=new T.Group(),V=T.Vector3;
document.body.appendChild(R.domElement);R.setPixelRatio(Math.min(devicePixelRatio,1.6));S.add(Y,G,new T.HemisphereLight(0xfffaff,0x9ec9ff,1.85));let sun=new T.DirectionalLight(0xffeed3,2.1);sun.position.set(-20,40,15);S.add(sun);
const snow=0xeaf7ff,red=0xc53039,blue=0x173656,gold=0xffb537,green=0x097469,ice=0x91cde2,wood=0xa46341,colors=[0xca7539,0xb95d9f,0x218cc9],names=['Lumber','Wool','Cathodes','Boards','Felt','Wire'],mats={},cube=new T.BoxGeometry(),ball=new T.SphereGeometry(1,12,8),cone=new T.ConeGeometry(1,1,9)
function put(p,o,x,y,z){o.position.set(x,y,z);p.add(o);return o}
function group(p,x=0,y=0,z=0){return put(p,new T.Group(),x,y,z)}
function box(p,c,x,y,z,w,h,d,geo=cube){let o=put(p,new T.Mesh(geo,mats[c]??=new T.MeshStandardMaterial({color:c,flatShading:true})),x,y,z);o.scale.set(w,h,d);return o}
function label(p,str,x,y,z,w=4){let a=document.createElement('canvas');a.width=512;a.height=104;let ctx=a.getContext('2d');ctx.fillStyle='#08243be8';ctx.beginPath();ctx.roundRect(0,0,512,104,40);ctx.fill();ctx.font='bold 49px Arial';ctx.textAlign='center';ctx.fillStyle='white';ctx.fillText(str,256,70,466);let map=new T.CanvasTexture(a);map.colorSpace=T.SRGBColorSpace;let o=put(p,new T.Sprite(new T.SpriteMaterial({map,depthTest:false})),x,y,z);o.scale.set(w,w*.203,1);o.renderOrder=4;return o}
// One vertex-colored surface per rigid section, with separate limb pivots.
const suitIvory=0xfff3dc,suitGold=0xf0a639,suitDark=0x211c35,suitRed=0xc51d3d
const suitMaterial=new T.ShaderMaterial({
 vertexColors:true,side:T.DoubleSide,
 vertexShader:`varying vec3 shade;
 void main(){
 vec3 n=normalize(normalMatrix*normal);
 float light=max(0.,dot(n,normalize(vec3(-.46,.74,.6))));
 vec3 illumination=mix(vec3(.31,.32,.48),vec3(.69,.68,.74),n.y*.5+.5)+light*vec3(.76,.66,.53);
 shade=pow(color*illumination,vec3(.45455));
 gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
 }`,fragmentShader:`varying vec3 shade;void main(){gl_FragColor=vec4(shade,1.);}`
})
function facets(){
 const points=[],rgb=[]
 function triangle(c,a,b,d){
  let tint=Array.isArray(c)?c:new T.Color(c).toArray()
  points.push(...a,...b,...d);rgb.push(...tint,...tint,...tint)
 }
 function strip(c,a,b){
  for(let k=0;k<a.length;k++){
   const j=(k+1)%a.length
   triangle(c,a[k],a[j],b[j]);triangle(c,a[k],b[j],b[k])
  }
 }
 // Horizontal octagonal sections from sole to crown, or along a sleeve.
 function lathe(c,rows,n=8,axis='y'){
  let prev
  for(let [h,w,d=w,x=0,z=0] of rows){
   const ring=Array.from({length:n},(_,i)=>{
    const t=(i+.5)*2*Math.PI/n,u=x+w*Math.sin(t),v=z+d*Math.cos(t)
    return axis==='y'?[u,h,v]:[u,-v,h]
   })
   if(prev)strip(c,prev,ring)
   prev=ring
  }
 }
 function gem(c,x,y,z,w,h,d){
  lathe(c,[[y-h,0,0,x,z],[y-h*.4,w,d,x,z],[y+h*.42,w,d,x,z],[y+h,0,0,x,z]],6)
 }
 function plate(c,arr){
  for(let i=1;i<arr.length-1;i++)triangle(c,arr[0],arr[i],arr[i+1])
 }
 function finish(root,x=0,y=0,z=0){
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(points,3))
  geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
  geo.computeVertexNormals()
  return put(root,new T.Mesh(geo,suitMaterial),x,y,z)
 }
 return {lathe,gem,plate,strip,finish}
}
// The face, hair and tunic use the same local coordinates on every worker.
const looks=[
 [0xffc296,0x993f22,0xf48c73],[0xb77049,0x3e251f,0xac503d],
 [0xffd1a3,0xe59938,0xf19a7c],[0x8b4e33,0x2a1c1e,0x8c3930],
 [0xe99f68,0x50291d,0xd27154],[0xffc69b,0x653827,0xf28470]]
let nextLook=0
function makeSuit(root,c,santa=false){
 const {lathe,gem,plate,strip,finish}=facets()
 const I=suitIvory,D=0x392429,B=0xffbd3c,R=0xd62335
 const [skin,hair,blush]=santa?[0xffc395,0xfff7e5,0xee8069]:looks[nextLook++%looks.length]
 const trim=santa?I:c===red?0x17774c:R
 const w=santa?1.29:1,d=santa?1.49:1
 function band(color,y,h,a,b,z=0){
  lathe(color,[[y-h*.5,a*.96,b*.96,0,z],[y-h*.32,a,b,0,z],[y+h*.33,a,b,0,z],[y+h*.5,a*.965,b*.965,0,z]],10)
 }
 function patch(col,x,y,z,w,h){
  plate(col,[[x-w,y-h,z],[x+w,y-h,z],[x+w,y+h,z],[x-w,y+h,z]])
 }
 // Bell-shaped wool coat, leather belt and brass buckle.
 lathe(D,[[.27,.204,.13],[.48,.214,.156]])
 lathe(c,[[.303,0,0],[.316,.277*w,.204*d],[.43,.249*w,.194*d],[.525,.231*w,.186*d],[.655,.246*w,.196*d],[.797,.254*w,.174*d],[.877,.148,.134],[.89,0,0]],10)
 band(santa?I:trim,.346,.067,.281*w,.211*d)
 if(santa)patch(I,0,.538,.282,.046,.185)
 band(D,.507,.102,.253*w,.198*d)
 patch(B,0,.507,.201*d,.081,.06)
 patch(D,0,.507,.201*d+.004,.051,.035)
 patch(B,.038,.507,.201*d+.008,.033,.008)
 for(let s of [-1,1])gem(c,s*.247*w,.777,0,.13,.092,.128)
 if(!santa){
  for(let y of [.61,.69])gem(B,0,y,.189,.024,.025,.017)
  for(let s of [-1,1])plate(trim,[[0,.826,.183],[s*.141,.73,.18],[s*.248,.83,.065],[s*.139,.882,.116]])
 }
 band(trim,.867,.092,.19,.16)
 lathe(skin,[[.845,.11,.11],[1.036,.123,.11]])
 // Cheeks and chin.
 lathe(skin,[[.929,.096,.098,0,.062],[.975,.186,.17,0,.048],[1.073,.263,.232,0,.023],[1.153,.275,.256,0,.009],[1.283,.268,.256],[1.386,.226,.221],[1.45,0,0]],10)
 lathe(hair,[[.965,.14,.116,0,-.085],[1.065,.249,.17,0,-.094],[1.262,.28,.211,0,-.076],[1.395,.214,.181,0,-.04],[1.416,0,0]],10)
 for(let s of [-1,1]){
  if(!santa){
   let a=[s*.218,1.189,.057],b=[s*.43,1.29,-.02],f=[s*.324,1.098,.039],g=[s*.24,1.071,.06],m=[s*.308,1.163,.094]
   for(let [u,v] of [[a,b],[b,f],[f,g],[g,a]])plate(skin,[u,v,m])
   plate(blush,[[s*.267,1.161,.095],[s*.384,1.25,.036],[s*.313,1.129,.092]])
   plate(skin,[a,g,f,b])
  }else gem(skin,s*.264,1.132,0,.059,.082,.044)
  gem(hair,s*.235,1.244,.125,.056,.127,.074)
  gem(hair,s*.226,1.097,-.118,.078,.108,.092)
  // Oval eyes with catchlights and arched brows.
  const x=s*.103
  gem(0x302125,x,1.168,.242,.032,.046,.019)
  gem(0xfff9ee,x-.007,1.181,.26,.009,.012,.005)
  const brow=santa?I:hair
  plate(brow,[[s*.057,1.238,.255],[s*.102,1.261,.252],[s*.156,1.232,.227],[s*.115,1.235,.252],[s*.066,1.221,.255]])
  gem(blush,s*.168,1.101,.203,.048,.028,.024)
 }
 if(!santa){
  for(const [x,y,k] of [[-.181,1.307,.066],[-.081,1.325,.083],[.016,1.342,.086],[.123,1.336,.076],[.194,1.287,.043]])
   gem(hair,x,y,.236-.2*Math.abs(x),k,.06,.045)
  plate(0x7d342c,[[-.081,1.061,.239],[-.021,1.046,.24],[.028,1.046,.24],[.081,1.061,.239],[.043,1.023,.235],[0,1.012,.232],[-.044,1.023,.235]])
  gem(skin,0,1.121,.26,.04,.038,.036)
 }else{
  // Full wintry beard, curled moustache and a rosy nose.
  lathe(I,[[.68,.052,.068,0,.242],[.765,.178,.135,0,.187],[.919,.267,.201,0,.109],[1.038,.279,.188,0,.062],[1.108,.227,.109,0,.064]],10)
  for(let i=-2;i<=2;i++){
   const a=Math.abs(i),x=i*.085
   lathe(i%2?0xf6ebdc:I,[[.651+.065*a,0,0,x,.247],[.816+.048*a,.105,.081,x,.257-.017*a],[.98,.099,.079,x,.24-.02*a],[1.052,.073,.046,x,.219]],7)
  }
  for(let s of [-1,1]){
   gem(I,s*.229,1.034,.132,.074,.122,.114)
   gem(I,s*.109,1.043,.308,.121,.062,.069)
   gem(I,s*.197,1.021,.264,.062,.044,.047)
  }
  plate(0x8d3e32,[[-.061,1.01,.335],[0,.99,.339],[.061,1.01,.335],[.029,.971,.338],[0,.964,.34],[-.029,.971,.338]])
  gem(0xf28b73,0,1.099,.289,.079,.062,.075)
 }
 // Folded cap following a curved centreline, with a soft bobble.
 const stations=santa?[[0,1.338,.297],[.024,1.485,.229],[.133,1.591,.155],[.267,1.593,.1],[.335,1.49,.052],[.353,1.382,.014]]:[[0,1.34,.295],[.014,1.472,.224],[.091,1.6,.152],[.207,1.675,.084],[.319,1.655,.029],[.354,1.607,.01]]
 let lastRing
 stations.forEach(([x,y,r],j)=>{
  const a=stations[Math.max(j-1,0)],b=stations[Math.min(j+1,stations.length-1)]
  const angle=j?Math.atan2(b[0]-a[0],b[1]-a[1]):0
  const ring=Array.from({length:10},(_,k)=>{
   const t=(k+.5)*Math.PI/5,u=r*Math.sin(t)
   return [x+u*Math.cos(angle),y-u*Math.sin(angle),r*.99*Math.cos(t)-.012*j]
  })
  if(lastRing)strip(c,lastRing,ring)
  lastRing=ring
 })
 band(trim,1.365,santa?.135:.088,.313,.313)
 const [hx,hy]=stations.at(-1)
 gem(santa?I:B,hx,hy,-.057,santa?.1:.055,santa?.1:.059,santa?.1:.054)
 finish(root)
}
function mittenSleeve(root,c,x,y,z){
 const {lathe,gem,finish}=facets()
 const cuff=c===suitRed?suitIvory:c===red?green:0xd12232
 lathe(c,[[-.096,0],[-.062,.082],[0,.105],[.115,.104],[.232,.084],[.334,.095],[.44,.082]],8,'z')
 lathe(cuff,[[.392,.089],[.402,.096],[.465,.096],[.476,.076]],8,'z')
 const wool=c===suitRed?0x452328:0x752837
 gem(wool,0,0,.533,.084,.083,.102)
 gem(wool,Math.sign(x)*-.067,.017,.512,.042,.044,.058)
 return finish(root,x,y,z)
}
function elf(p,x,y,z,c,role='stores'){
 const e=group(p,x,y,z)
 e.feet=[];e.hands=[]
 for(let s of [-1,1]){
  const {lathe,finish}=facets()
  lathe(0x4a2a22,[[-.119,.106,.178,0,.056],[-.037,.11,.178,0,.056],[.019,.096,.104],[.038,.107,.106]])
  for(let k=0;k<5;k++)lathe(k%2?suitIvory:0xd22936,[[.032+k*.046,.08,.08],[.079+k*.046,.082,.082]])
  lathe(0x663427,[[.012,.102,.116],[.058,.112,.123]])
  e.feet.push(finish(e,s*.128,.12,0))
  if(role!=='doors'){
   const arm=mittenSleeve(e,c,.301*s,.765,0)
   arm.rotation.x=role==='lift'?.32:role==='stores'?1.32:.2
   e.hands.push(arm)
  }
 }
 makeSuit(e,c)
 if(role!=='doors')weldSuit(e,e.children.filter(o=>role!=='bench'||!e.hands.includes(o)))
 return e
}
// Consolidate fixed plates without merging door boots or moving sleeves.
function weldSuit(root,rigid){
 const combined=new T.BufferGeometry()
 for(let key of ['position','normal','color']){
  const vertices=[]
  for(const part of rigid){
   part.updateMatrix()
   const attr=part.geometry.attributes[key].clone()
   if(key==='position')attr.applyMatrix4(part.matrix)
   if(key==='normal')attr.applyNormalMatrix(new T.Matrix3().getNormalMatrix(part.matrix))
   vertices.push(...attr.array)
  }
  combined.setAttribute(key,new T.Float32BufferAttribute(vertices,3))
 }
 for(const part of rigid){root.remove(part);part.geometry.dispose()}
 root.add(new T.Mesh(combined,suitMaterial))
}

function crate(p,x,y,z,i){let o=group(p,x,y,z);box(o,colors[i%3],0,.47,0,1.24,.94,1);for(let a of [-.4,.4])box(o,i<3?wood:snow,a,.48,0,.1,.98,1.03);if(i<3)box(o,wood,0,.48,.51,1.37,.09,.04).rotation.z=.54;return o}
let seed=74;function rand(){seed=seed*16807%2147483647;return seed/2147483647}
box(Y,0x174e67,0,-1.65,0,260,1,260);box(Y,ice,0,-.85,-4,34,1.45,19);box(Y,snow,0,-.15,-4,34,.3,19);
for(let i=0;i<210;i++){let x=rand()*94-47,z=rand()*80-40;if(Math.abs(x)<48&&z<64&&z>-16)continue;box(Y,i%6?0x30657b:snow,x,-1.14,z,rand()*2+.4,i%6?.02:.36,i%6?.09:1.3)}
function pine(x,z,h){box(Y,wood,x,.5,z,.35,1,.35);for(let j=0;j<3;j++){let r=h*(.31-j*.055);box(Y,green,x,h*(.37+.21*j),z,r,h*.53,r,cone);box(Y,snow,x,h*(.43+.21*j),z,r*.9,h*.46,r*.9,cone)}}

for(let x of [-25.6,25.6])for(let z of [-8,-4,0,4])pine(x,z,2+rand()*2)
const routes=[['Québec',48,-71,'Pip'],['Patagonia',-46,-70,'Nell'],['Zambia',-13,28,'Otto'],['Finland',64,26,'Liv'],['Mongolia',47,104,'Bo'],['Japan',36,139,'Yuki']].map(([place,lat,lon,elf],i)=>({place,lat,lon,elf,i,enabled:true,t:[.98,.58,.25,.4,.97,.8][i],duration:24+(90-lat)*.16,status:'Inbound'}))
for(let xx of [-5,5])for(let zz of [0,3]){box(Y,blue,xx,1.25,zz,.14,2.5,.14);box(Y,gold,xx,2.55,zz,.44,.62,.44);box(Y,blue,xx,2.97,zz,.48,.31,.48,cone)}
let stock=[0,0,0,0,0,0],jobs=[0,0,0],made=0,received=0,assembly=0,lanes=[],ships=[],slices=[],outputs=[];
for(let j=0;j<3;j++){
let x=(j-1)*16,k=[red,green,blue][j],h=group(Y,x,0,-7);
box(h,k,0,1.7,0,7.8,3.4,5);let tri=new T.Shape();tri.moveTo(-3.9,0);tri.lineTo(0,2.75);tri.lineTo(3.9,0);tri.closePath();box(h,k,0,3.35,-2.5,1,1,1,new T.ExtrudeGeometry(tri,{depth:5,bevelEnabled:false}));
for(let s of [-1,1]){
box(h,snow,s*2.1,4.68,0,5.35,.33,5.8).rotation.z=-s*.615;
box(h,snow,s*3.73,1.7,2.52,.24,3.5,.22);
box(h,blue,s*2.57,1.72,2.53,1.52,1.52,.14);
for(let a of [-1,1])for(let b of [-1,1])box(h,0xffcd68,s*2.57+a*.34,1.72+b*.34,2.62,.59,.61,.1)}
box(h,blue,0,1.25,2.52,2.9,2.5,.2);box(h,wood,0,1.16,2.64,2.5,2.32,.1);box(h,snow,0,2.65,2.84,3.25,.23,.92);
box(h,red,2.8,4.65,-1,.8,2.5,.9);box(h,snow,2.8,5.9,-1,1,.2,1.1);
for(let m=-6;m<=6;m++){let lamp=box(h,[gold,red,green][(m+6)%3],m*.59,5.79-Math.abs(m)*.41,2.91,.12,.12,.12,ball)}
label(h,['01   WOOD','02   TEXTILE','03   METAL'][j],0,6.9,0,5.6)
box(Y,0x819fb3,x,.016,.5,4,.025,9.8);box(Y,0x526779,x,.012,8.95,4,.035,8.1)
for(let s of [-1,1])for(let z=-3;z<13;z+=1.2)box(Y,snow,x+s*1.78,.048,z,.09,.024,.66)
let e=elf(Y,x,0,8,k,"lift"),cargo=group(Y);lanes.push({e,h,cargo,x,r:null,time:0})
let b=group(Y,x,-1,14);ships.push(b);
for(let n=0;n<6;n++){let o=crate(Y,x+2.9+(n%2)*1.4,0,-2+Math.floor(n/2)*1.3,j+3);slices.push(o)}
}

function point(lat,lon,r=10){let a=lat*Math.PI/180,b=lon*Math.PI/180;return new V(r*Math.cos(a)*Math.sin(b),r*Math.sin(a),r*Math.cos(a)*Math.cos(b))}
let map=new T.TextureLoader().load('santa/earth.png');map.colorSpace=T.SRGBColorSpace;
const earth=new T.Mesh(new T.SphereGeometry(10,180,120),new T.MeshBasicMaterial({map}));earth.rotation.y=-Math.PI/2;G.add(earth)
function line(points,c,opacity){G.add(new T.Line(new T.BufferGeometry().setFromPoints(points),new T.LineBasicMaterial({color:c,transparent:true,opacity})))}
for(let a=-75;a<=75;a+=15)line(Array.from({length:181},(_,i)=>point(a,i*2,10.01)),0xddeeff,.2)
for(let a=0;a<360;a+=15)line(Array.from({length:91},(_,i)=>point(i*2-90,a,10.01)),0xddeeff,.19)
label(G,'NORTH POLE  /  01',0,11.35,0,4.3);box(G,gold,0,10,0,.34,.34,.34,ball)
const corridors=[["Sept-\u00celes", "Belle Isle \u2192 Denmark Strait \u2192 Fram Strait", [[48.4, -71], [49.25, -68.15], [50.2, -66.4]], [[50.12, -66.32], [49.99, -64.3], [50.02, -62.25], [49.8, -60.6], [51.38, -57.1], [51.72, -55.65], [51.8, -55.14], [53, -53], [57, -45], [59, -42], [63, -33], [66.8, -27], [68.8, -22], [71, -11], [73, 1], [77, 2], [80, 3], [82, 4], [90, 4]]], ["Puerto Deseado", "South Atlantic \u2192 Faroe Bank Channel \u2192 Fram Strait", [[-47, -68], [-47.75, -65.9]], [[-47.77, -65.68], [-44, -60], [-29, -43], [-6, -30], [11, -28], [35, -22], [53, -16], [59, -10], [60.7, -8], [62, -4], [68, -2], [73, 1], [77, 2], [80, 3], [82, 4], [90, 4]]], ["Walvis Bay", "South Atlantic \u2192 Norwegian Sea \u2192 Fram Strait", [[-15.4, 28.3], [-17.5, 24.3], [-19.2, 17.7], [-22.56, 17.1], [-22.95, 14.5]], [[-22.84, 14.44], [-21, 11], [-10, 2], [0, -11], [6, -17], [16, -20], [34, -21], [54, -14], [59, -10], [60.7, -8], [62, -4], [68, -2], [73, 1], [77, 2], [80, 3], [82, 4], [90, 4]]], ["Narvik", "Ofotfjord \u2192 Norwegian Sea \u2192 Fram Strait", [[65, 25.47], [65.84, 24.15], [67.85, 20.22], [68.44, 17.4]], [[68.42, 17.32], [68.42708, 16.44792], [68.40625, 16.44792], [68.40625, 16.21875], [68.38542, 16.21875], [68.38542, 15.92708], [68.36458, 15.92708], [68.35, 15.82], [68.25, 15.57], [68.19, 15.39], [68.12, 14.8], [67.42, 12.45], [67.25, 10], [69, 8], [73, 7], [77, 6], [80, 5], [82, 4], [90, 4]]], ["Tianjin", "Bohai Strait \u2192 Pacific \u2192 Bering Strait", [[44.9, 110.1], [43.65, 111.98], [40.8, 114.9], [39.9, 116.4], [39, 117.8]], [[38.92, 117.95], [38.4, 120.4], [38.41, 121.22], [37.85, 122.85], [35, 124], [30, 125], [27.55, 128.2], [27.57, 130], [29.5, 132], [35, 144], [45, 160], [50.7, 180.7], [52.6, 180.7], [56, 183], [61, 191], [62.9, 193], [64.7, 191.8], [65.8, 191.5], [67, 191], [70, 190], [74, 191], [90, 191]]], ["Yokohama", "Tokyo Bay \u2192 Pacific \u2192 Bering Strait", [[35.9, 139.6], [35.45, 139.65]], [[35.43, 139.7], [35.24, 139.78], [35.09, 139.73], [34.75, 139.65], [34.35, 140], [36, 143], [45, 160], [50.7, 180.7], [52.6, 180.7], [56, 183], [61, 191], [62.9, 193], [64.7, 191.8], [65.8, 191.5], [67, 191], [70, 190], [74, 191], [90, 191]]]]
function segmentPath(nodes){
 const vectors=nodes.map(([lat,lon])=>point(lat,lon,1)),dist=[0],points=[vectors[0].clone().multiplyScalar(10.05)]
 for(let i=1;i<nodes.length;i++){
  const a=vectors[i-1],b=vectors[i],angle=a.angleTo(b)
  dist.push(dist.at(-1)+angle)
  const count=Math.ceil(angle*180/Math.PI)
  for(let j=1;j<=count;j++)points.push(a.clone().lerp(b,j/count).normalize().multiplyScalar(10.05))
 }
 return {points,nm:dist.at(-1)*3440.065,at(t){
  let s=t*dist.at(-1),i=1
  while(i<dist.length-1&&dist[i]<s)i++
  const arc=dist[i]-dist[i-1],u=s-dist[i-1]
  return vectors[i-1].clone().multiplyScalar(Math.sin(arc-u)).addScaledVector(vectors[i],Math.sin(u)).normalize().multiplyScalar(10.08)
 }}
}
for(let r of routes){
 const [port,via,inland,sea]=corridors[r.i]
 r.port=port;r.via=via
 const land=segmentPath([[r.lat,r.lon],...inland,sea[0]])
 const gate=sea.findIndex(([a])=>a>=73)
 const open=segmentPath(sea.slice(0,gate+1)),ice=segmentPath(sea.slice(gate))
 r.nm=Math.round(open.nm+ice.nm)
 const haul=land.nm/30,water=open.nm/16,escort=ice.nm/6,hours=haul+water+escort
 r.duration=hours*.22
 r.board=haul/hours;r.arctic=(haul+water)/hours
 r.path=t=>t<r.board?land.at(t/r.board):t<r.arctic?open.at((t-r.board)/(r.arctic-r.board)):ice.at((t-r.arctic)/(1-r.arctic))
 const road=new T.Line(new T.BufferGeometry().setFromPoints(land.points),new T.LineDashedMaterial({color:0xffbd57,dashSize:.085,gapSize:.046}))
 road.computeLineDistances();G.add(road)
 line(open.points,0x91f4ff,.98);line(ice.points,0xf0fbff,.97)
 const path=new T.CurvePath()
 const pts=[...open.points,...ice.points.slice(1)]
 for(let i=1;i<pts.length;i++)path.add(new T.LineCurve3(pts[i-1],pts[i]))
 const highlight=new T.Mesh(new T.TubeGeometry(path,Math.max(300,Math.ceil(r.nm/4)),.032,5,false),new T.MeshBasicMaterial({color:0xffcf69}))
 G.add(highlight);r.highlight=highlight;highlight.visible=false
 r.harbor=box(G,0xffffff,...open.at(0).toArray(),.104,.104,.104,ball)
 let v=r.path(0);r.origin=box(G,0xffa642,...v.toArray(),.145,.145,.145,ball)
 r.pin=label(G,r.place,...v.clone().multiplyScalar(1.09).add(new V(0,r.i===1?-.48:.55,0)).toArray(),3.2)
 r.dot=box(G,gold,0,0,0,.13,.13,.13,ball)
}
var workshop=false;var focus=null;let globe=false,yaw=.49,pitch=.67,zoom=1,rate=2,paused=false,elapsed=0
function camera(){C.near=focus?.type==='doors'?78.5:focus?.job==='Door'?82.95:focus?.job==='Lift'?83.75:focus?.job==='Stores'?82.75:.1;let ratio=innerWidth/innerHeight,size=(globe?28:workshop?43:91)/zoom;size=Math.max(size,(globe?26:workshop?56:93)/ratio/zoom);C.left=-size*ratio/2;C.right=-C.left;C.top=size/2;C.bottom=-C.top;C.updateProjectionMatrix();let target=focus&&!globe?focus.obj.getWorldPosition(new V()).add(new V(0,focus.type==="santa"?2.08:focus.type==="elf"?1.14:focus.type==="site"?2:focus.type==="ship"?2.3:focus.obj===toyBench?1.85:0.65,0)):new V(0,globe?0:1,globe?0:workshop?-23:21);let offset=focus?.job==='Lift'?2.88*T.MathUtils.smoothstep(focus.obj.position.z,7.8,12.15):0;C.position.copy(point(pitch*180/Math.PI,(yaw-offset)*180/Math.PI,85)).add(target);C.lookAt(target);for(let r of routes){r.highlight.visible=focus?.route===r;r.pin.visible=r.pin.position.dot(C.position)>0}}
function reset(){focus=null;$("detail").hidden=true;$("pick").value="";yaw=globe?-.32:workshop?.13:.37;pitch=globe?.56:workshop?.84:.76;zoom=1;camera()}
function view(g){$('keySea').hidden=!g;$('orderCard').hidden=true;$('orderButton').setAttribute('aria-expanded','false');workshop=false;$('shop').classList.remove('on');globe=g;Y.visible=!g;G.visible=g;S.background=new T.Color(g?0x061c32:0x174e67);$('world').classList.toggle('on',g);$('yard').classList.toggle('on',!g);reset()}
onresize=()=>{R.setSize(innerWidth,innerHeight);camera()};onresize();view(false);
$('yard').onclick=()=>view(false);$('world').onclick=()=>view(true);$('home').onclick=reset;
function scale(f){zoom=Math.max(.55,Math.min(16,zoom*f));camera()}
$('plus').onclick=()=>scale(1.2);$('minus').onclick=()=>scale(1/1.2);
let pointers=new Map(),canvas=R.domElement;canvas.onwheel=e=>scale(Math.exp(-e.deltaY*.001));canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);pointers.set(e.pointerId,e);$('hint').hidden=true}
canvas.onpointerup=canvas.onpointercancel=e=>pointers.delete(e.pointerId)
canvas.onpointermove=e=>{let old=pointers.get(e.pointerId);if(!old)return;let other=[...pointers.values()].find(v=>v.pointerId!==e.pointerId);if(other){let d=a=>Math.hypot(a.clientX-other.clientX,a.clientY-other.clientY);scale(d(e)/Math.max(1,d(old)))}else{yaw-=(e.clientX-old.clientX)*.008;pitch=Math.max(globe?-1.45:.15,Math.min(1.48,pitch+(e.clientY-old.clientY)*.007));camera()}pointers.set(e.pointerId,e)}
setTimeout(()=>$('hint').hidden=true,3500)
$('pause').onclick=()=>{$('pause').textContent=(paused=!paused)?'▶':'Ⅱ'};
const steps=['Docking','Approach','Lifting','Hauling','Set down','Returning','Departing','Fault']
let M,F,model,xml,hinges,acc=0,all=[],evidence=[]
const pickList=$('pick')
function tag(obj,title,l=null,type='site'){
 let item={obj,title,l,type};obj.userData.item=item;all.push(item);return item
}
function updateList(){
 let available=all.filter(a=>(a.obj.visible||a.route)&&(globe?a.type==='route':a.type!=='route'))
 let str='<option value="">Focus entity</option>'+available.map(a=>'<option value="'+all.indexOf(a)+'">'+a.title+'</option>').join('')
 if(pickList.innerHTML!==str){pickList.innerHTML=str;pickList.value=focus?all.indexOf(focus):''}
}
function follow(item){
 if(item?.type==='monitor'){
  toggleOrder(true);pickList.value=focus?all.indexOf(focus):'';return
 }

 if(item?.type==='sleigh')openGifts()
 if(item?.type==='elf'||item?.type==='santa'){
  if(item.inside&&!workshop)setShop()
  if(!item.inside&&workshop)view(false)
  $('panel').hidden=true;toggleOrder(false)
 }
 if(item&&['bench','sleigh','store','gift'].includes(item.type)&&!workshop)setShop()

 focus=item||null;pickList.value=focus?all.indexOf(focus):'';$('hint').hidden=true
 if(!focus){reset();$('detail').hidden=true;return}
 if(globe){let v=focus.obj.position.clone().normalize();yaw=Math.atan2(v.x,v.z);pitch=Math.asin(v.y);zoom=1.15}
 else if(focus.type==='santa'){yaw=.18;pitch=.28;zoom=innerWidth<620?10:7.65}
 else if(focus.type==='elf'){
  yaw=focus.job==='Stores'?2.84:focus.job==='Wrapping'?-.96:focus.inside?.22:focus.job==='Door'?(focus.station?1:-1)*1.74:-1.05
  pitch=focus.job==='Stores'?.55:focus.inside?.34:.46
  zoom=(workshop?56:93)/(innerWidth<620?4.75:6.85)
 }
 else if(focus.obj===toyBench){pitch=.39;yaw=.16;zoom=innerWidth<650?7.1:5.65}
 else if(focus.type==='doors'){yaw=Math.PI+.34;pitch=.175;zoom=innerWidth<600?14.4:15.5}
 else{yaw=workshop?.22:-2.68;pitch=.65;zoom=({bench:3.4,sleigh:3.3,store:3.5,gift:5.1,site:3.6,ship:1.22,box:3.6,crane:2.6,tractor:3.1})[focus.type]||7.5;if(focus.c)selected=focus.c.id}
 camera();inspect()
}
$('detail').onclick=()=>follow(null)
pickList.onchange=()=>follow(pickList.value===''?null:all[+pickList.value])
let start=null
canvas.addEventListener('pointerdown',e=>{start=pointers.size===1?[e.clientX,e.clientY]:null})
canvas.addEventListener('pointerup',e=>{
 if(!start||Math.hypot(start[0]-e.clientX,start[1]-e.clientY)>6)return
 let ray=new T.Raycaster();ray.layers.enable(1);ray.setFromCamera(new T.Vector2(e.clientX/innerWidth*2-1,1-e.clientY/innerHeight*2),C)
 const hits=ray.intersectObjects((globe?G:Y).children,true)
 if(!globe){
  // Give small visible workers a touch-sized target, retaining precise direct hits.
  let nearest=null,best=e.pointerType==='touch'?20:10
  for(const a of all)if(a.type==='elf'&&a.obj.visible){
   const v=a.obj.localToWorld(new V(0,.9,0)).project(C)
   const d=Math.hypot((v.x+1)*innerWidth/2-e.clientX,(1-v.y)*innerHeight/2-e.clientY)
   if(v.z>=-1&&v.z<=1&&d<best){best=d;nearest=a}
  }
  if(nearest){follow(nearest);return}
 }
 for(let hit of hits){
 let obj=hit.object,item=null,ok=true;
 while(obj){if(!obj.visible)ok=false;item??=obj.userData.item;obj=obj.parent}
 if(ok&&item){follow(item);return}
 }
})
const steel=0x374e5b,iron=0x22343e,cream=0xe1ded0,rust=0xa04c32,brass=0xf8a331
const round=new T.CylinderGeometry(1,1,1,16),ring=new T.TorusGeometry(1,.17,6,20)
function tube(p,c,x,y,z,r,h,axis='y'){
 let o=box(p,c,x,y,z,r,h,r,round)
 if(axis==='x')o.rotation.z=Math.PI/2
 if(axis==='z')o.rotation.x=Math.PI/2
 return o
}
function decal(p,str,x,y,z,w,h,angle=0,bg='#172f3d',fg='#fff6d9'){
 let a=document.createElement('canvas');a.width=512;a.height=128;let c=a.getContext('2d')
 c.fillStyle=bg;c.fillRect(0,0,512,128);c.font='900 84px Arial';c.textAlign='center';c.fillStyle=fg;c.fillText(str,256,95,472)
 let map=new T.CanvasTexture(a);map.colorSpace=T.SRGBColorSpace
 let o=put(p,new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map})),x,y,z);o.rotation.y=angle;o.userData.decalHeight=h
}
const templates=[]
function pallet(i){
 if(templates[i])return templates[i].clone()
 let p=group(new T.Group())
 for(let z of [-.52,0,.52])box(p,0x875335,0,-.44,z,1.55,.12,.18)
 for(let n=-3;n<=3;n++)box(p,0xc5935a,n*.224,-.35,0,.208,.072,1.3)
 let top=.5
 if(i===0||i===3){
 for(let k=0;k<7;k++)for(let n=-2;n<=2;n++)box(p,(n+k)%2?0xe5b77d:0xc68c53,n*.292,-.26+k*.116,0,.28,.105,1.24)
 }else if(i===1){
 for(let x of [-.37,.37])for(let z of [-.3,.3]){
 box(p,0xe1d5b8,x,.075,z,.714,.78,.575)
 for(let s of [-1,1])box(p,0x4b6a61,x+s*.2,.08,z,.03,.8,.58)}
 }else if(i===2){
 for(let n=0;n<10;n++)box(p,n%2?0xb25d3c:0xd08055,0,-.279+n*.079,0,1.37,.07,1.17)
 for(let x of [-.46,.46])box(p,ink,x,.08,0,.043,.81,1.2)
 }else if(i===4){
 for(let x of [-.48,0,.48])for(let y of [-.109,.296]){
 tube(p,0x8a9b99,x,y,0,.201,1.23,'z')
 for(let a of [-1,1])tube(p,iron,x,y,a*.62,.06,.02,'z')}
 }else{
 for(let x of [-.37,.37]){
 tube(p,0xab5327,x,.07,0,.307,.97,'z')
 for(let n=-4;n<=4;n++)tube(p,0xe88b49,x,.07,n*.104,.315,.058,'z')
 for(let a of [-1,1]){
 tube(p,0xbb8b54,x,.07,a*.54,.369,.09,'z');tube(p,iron,x,.07,a*.59,.116,.018,'z')}}
 top=.45}
 if(i===0||i===3||i===4)for(let z of [-.39,.39]){
 for(let a of [-1,1])box(p,iron,a*.735,.09,z,.025,.83,.052)
 box(p,iron,0,top,z,1.5,.024,.052)}
 decal(p,['LBR','WOL','CAT','BRD','FLT','CU'][i]+'  '+F.mass(i),0,-.43,-.654,.6,.13,Math.PI,'#fff5cc','#242424')
 templates[i]=p;return p.clone()
}

for(let r of routes){
 const a=tag(r.pin,r.place+' · '+names[r.i],null,'route');a.route=r
 for(let o of [r.origin,r.dot,r.harbor])o.userData.item=a
}
for(let [j,l] of lanes.entries()){
 let b=ships[j],car=group(Y,l.x,0,7),fork=group(Y,l.x,0,7)
 l.j=j;l.loads=[l.cargo,group(Y),group(Y)];l.loads.slice(1).forEach((o,k)=>{o.visible=false;tag(o,'Pallet '+(k+2),l,'cargo')})
 l.car=car;l.fork=fork;l.phase=0;l.e.rotation.y=-Math.PI/2;l.axis=l.x-.36;car.position.x=fork.position.x=l.axis
 box(car,gold,1.18,.39,0,.63,.34,1.3)
 box(car,blue,.94,.54,0,.12,.64,1.26)
 for(let side of [-1,1]){
 box(car,gold,.94,.78,side*.56,.15,1.52,.12)
 box(car,blue,1.18,.20,side*.44,.63,.16,.28)
 box(car,blue,.86,.99,side*.29,.08,.33,.08)
 box(car,blue,1.18,.74,side*.59,.64,.48,.1)
 box(fork,blue,.64,0,side*.53,.53,.13,.12)
 box(Y,blue,l.axis+.61*side,.325,-3.3,.24,.65,1.52)

 }
 box(Y,blue,l.x+.82,.06,4.65,.64,.12,15.8)
 box(fork,gold,0,0,0,.8,.16,1.36)
 for(let z of [-3.3,14.4]){let p=z<0?Y:b;box(p,gold,z<0?l.axis:0,z<0?.04:1.2,z<0?-2.38:-1.98,1.6,.06,.12)}
 tag(l.e,['Mika','Jun','Tess'][j]+' · Lift '+(j+1),l,'elf').job='Lift';tag(car,'Lift '+(j+1),l,'lift');fork.userData.item=car.userData.item
 tag(l.cargo,'Load '+(j+1),l,'cargo');tag(l.h,['Wood shop','Textile shop','Metal shop'][j],l)
 l.e.position.set(l.x+.82,.56,7);l.cargo.visible=false;b.visible=false;fork.position.y=.395
}
const models=new Map()
function begin(l,j,r){
 let key=r.i*3+l.slot
 if(!models.has(key))models.set(key,M.MjModel.from_xml_string(xml.replace('mass="24"','mass="'+F.mass(r.i)+'"').replace('1.154 14.4','1.154 '+(14.4+l.slot*2.1))))
 l.model=models.get(key);l.cargo=l.loads[l.slot];l.id=F.arrive(l.current.id,l.slot);if(!l.id)throw Error('Invalid unpack');l.phase=1;l.time=0;l.d=new M.MjData(l.model);l.d.qpos.set([7,.395]);l.peak=0
}
function moveLift(l,j,r){
 let d=l.d;d.ctrl.set([F.target(j,0),F.target(j,1)]);M.mj_step(l.model,d)
 let q=d.qpos,u=d.qvel,[f,s]=d.sensordata;l.f=f;l.s=s
 l.phase=F.observe(j,q[0],q[1],q[3],q[4],q[5],Math.hypot(u[3],u[4],u[5]),f,s)
 if(l.phase===3)l.peak=Math.max(l.peak,f)
 r.status=steps[l.phase]
 l.car.position.z=q[0];l.e.position.z=q[0];l.e.rotation.x=q[2];l.fork.position.set(l.axis,q[1],q[0])
 l.cargo.position.set(l.axis+q[3],q[4],q[5]);l.cargo.quaternion.set(q[7],q[8],q[9],q[6])
 if(l.phase===6){
 evidence.push({container:l.current.id,load:l.id,slot:l.slot,kg:F.mass(r.i),route:r.place,peak:l.peak,stand:s,released:f,at:elapsed})
 if(focus?.obj===l.cargo)follow(l.h.userData.item)
 l.cargo.visible=false;l.time=0;d.delete();l.d=null;l.f=l.s=0;record(l.current,"Pallet "+(l.slot+1)+" received");if(++l.slot<3)begin(l,j,r)
 }
}
// Keep original meshes for picking. Submit visible solid primitives by shape.
const solids=new Map(),clip=new T.Frustum(),vp=new T.Matrix4(),localInstance=new T.Matrix4(),worldInstance=new T.Matrix4()
// Fixed sun and hemisphere lighting in world space. Shade the vertices once per primitive.
const paint=new T.ShaderMaterial({
 vertexShader:`varying vec3 tint;
 void main(){
  mat3 basis=mat3(instanceMatrix);
  vec3 n=normalize(basis*(normal/vec3(dot(basis[0],basis[0]),dot(basis[1],basis[1]),dot(basis[2],basis[2]))));
  vec3 ambient=mix(vec3(.20,.33,.58),vec3(.59,.56,.59),n.y*.5+.5);
  float sun=max(dot(n,normalize(vec3(-20.,40.,15.))),0.);
  tint=pow(instanceColor*(ambient+sun*vec3(.67,.57,.44))+.012*sun,vec3(.454545));
  gl_Position=projectionMatrix*viewMatrix*instanceMatrix*vec4(position,1.);
 }`,
 fragmentShader:`varying vec3 tint;void main(){gl_FragColor=vec4(tint,1.);}`
})
function makeDraw(geo,capacity){
 const draw=new T.InstancedMesh(geo,paint,capacity)
 draw.frustumCulled=false;draw.instanceMatrix.setUsage(T.DynamicDrawUsage)
 draw.setColorAt(0,new T.Color());draw.instanceColor.setUsage(T.DynamicDrawUsage)
 draw.count=0;S.add(draw)
 return draw
}
function submit(geo,o,matrix){
 let d=solids.get(geo)
 if(d.count===d.instanceMatrix.count){
  const next=makeDraw(geo,d.count*2)
  next.instanceMatrix.array.set(d.instanceMatrix.array);next.instanceColor.array.set(d.instanceColor.array)
  next.count=d.count;S.remove(d);d.dispose();solids.set(geo,next);d=next
 }
 d.setMatrixAt(d.count,matrix);d.setColorAt(d.count++,o.material.color)
}
const smallBall=new T.SphereGeometry(1,6,4),smallRound=new T.CylinderGeometry(1,1,1,6)
let pxPerUnit=1
function collect(o){
 if(o.userData.decalHeight){
  o.layers.set(pxPerUnit*o.userData.decalHeight<5?1:0)
  return
 }
 if(!o.isMesh||!solids.has(o.geometry)||!o.material.flatShading||o.material.map)return
 o.layers.set(1)
 if(!clip.intersectsObject(o))return
 if(!o.isInstancedMesh){
  let geo=o.geometry
  const pixels=pxPerUnit*o.matrixWorld.getMaxScaleOnAxis()
  if(pixels<.55)return
  if(pixels<6&&geo===ball)geo=smallBall
  else if(geo===round&&o.scale.x*pxPerUnit<4)geo=smallRound
  submit(geo,o,o.matrixWorld)
 }
 else for(let j=0;j<o.count;j++){
  o.getMatrixAt(j,localInstance);submit(o.geometry,o,worldInstance.multiplyMatrices(o.matrixWorld,localInstance))
 }
}
function prepareDraws(){
 if(!solids.size){
  for(let geo of [cube,round,ball,cone,ring,smallBall,smallRound])solids.set(geo,makeDraw(geo,geo===cube?4096:512))
  S.updateMatrixWorld(true);S.matrixWorldAutoUpdate=false
 }
 pxPerUnit=R.height/(C.top-C.bottom)
 C.updateMatrixWorld()
 clip.setFromProjectionMatrix(vp.multiplyMatrices(C.projectionMatrix,C.matrixWorldInverse))
 for(let d of solids.values())d.count=0
 const root=globe?G:Y
 root.updateMatrixWorld()
 if(!globe)Y.traverseVisible(collect)
 for(let d of solids.values()){
  d.visible=d.count>0
  if(!d.visible)continue
  d.instanceMatrix.needsUpdate=d.instanceColor.needsUpdate=true
 }
}
const halo=new T.Mesh(new T.ConeGeometry(.145,.26,6),new T.MeshBasicMaterial({color:0xffdb63,side:T.DoubleSide,depthTest:false,transparent:true,opacity:.85}))
halo.rotation.x=Math.PI;halo.renderOrder=3;S.add(halo)
const meter=$('fps'),ceiling=Math.min(devicePixelRatio,1.6)
let sampleAt=0,frames=0,good=0,slow=0
function sampleFrame(now){
 if(!sampleAt){sampleAt=now;return}
 frames++
 const span=now-sampleAt
 if(span<750)return
 const hz=frames*1000/span
 frames=0;sampleAt=now
 meter.textContent=Math.round(hz)+' FPS'
 meter.dataset.level=hz>=57?'good':hz>=42?'fair':'low'
 const ratio=R.getPixelRatio()
 meter.title=document.documentElement.dataset.renderer+' · Rendered frames per second · 60 target · '+Math.round(ratio/ceiling*100)+'% resolution'
 if(fastForward){good=slow=0;return}
 good=hz>=59?good+1:0;slow=hz<54?slow+1:0
 if(slow>=2||good>=6){
  const next=slow?Math.max(Math.min(.65,ceiling),ratio*.8):Math.min(ceiling,ratio+.1)
  if(Math.abs(next-ratio)>.001)R.setPixelRatio(next)
  good=slow=0
 }
}
document.addEventListener('visibilitychange',()=>{
 last=sampleAt=frames=good=slow=0;meter.textContent='– FPS'
})

function render(){
 for(let l of lanes)for(let o of l.h.children)if(o.isSprite)o.visible=focus?.obj!==toyBench&&focus?.type!=='elf'
 if(globe)for(let r of routes){r.dot.visible=r.enabled&&(mode==='Consolidating'||mode==='Returning empties');r.dot.position.copy(r.path(mode==='Consolidating'?r.t:mode==='Returning empties'?1-Math.min(1,Math.abs(ship.position.x)/115):1))}
 else{
 slices.forEach(o=>o.visible=false);paintShop()
 }
 if(focus)camera()
 for(const c of boxes)c.shell.visible=!(focus?.job==='Lift'&&focus.l.r&&focus.l.current===c)
 halo.visible=focus?.type==='elf'
 if(halo.visible){halo.position.copy(focus.obj.localToWorld(new V(0,1.96,0)));halo.updateMatrixWorld()}
 prepareDraws();R.render(S,C)
}
function sync(){
 for(let l of lanes)if(l.r&&l.phase>0&&l.phase<6)l.r.status=steps[l.phase]+' '+(l.slot+1)+'/3'
 stock=stock.map((_,i)=>F.read(i));made=F.read(6);received=F.read(7);assembly=F.read(9);loaded=F.read(17);shopTime=F.read(18)
 while(gifts.length<made)gifts.push(giftRecord(gifts.length+1))

 jobs=jobs.map((_,j)=>stock[j]?(1400-F.read(10+j))/200:0);ui();updateList();inspect()
}
let last=0,refresh=0,fastForward=false
$('jump').onclick=()=>{
 fastForward=!fastForward
 if(fastForward){paused=false;$('pause').textContent='Ⅱ'}
 $('jump').textContent=fastForward?'Stop fast run':'Run to bench'
}
function frame(now){
 const deadline=performance.now()+8
 if(fastForward){
  if(!workshop||paused||bench||benchFault||F.read(6)||boxes.some(c=>F.status(c.id,1))||lanes.some(l=>l.phase===7)){
   fastForward=false;$('jump').textContent='Run to bench'
  }else{
   for(let n=0;n<500;n++){if(n%16===15&&performance.now()>deadline)break;tick();if(bench){follow(toyBench.userData.item);sync();break}if(F.read(6))break}
   last=now;acc=0
  }
 }
 if(!paused&&last)acc+=Math.min(.2,(now-last)/1000)*rate;last=now
 // Preserve fixed dt. Reduce achieved time acceleration if the device saturates.
 acc=paused?0:Math.min(acc,.2*rate)
 let stepsThisFrame=0
 while(acc>=.005){
  tick();acc-=.005
  if(++stepsThisFrame%8===0&&performance.now()>=deadline)break
 }
 if(now>=refresh){sync();refresh=now+180}render();sampleFrame(now);requestAnimationFrame(frame)
}
// North Pole transshipment terminal. Metres, kilograms, seconds.
const boxes=[],historyLog=[],port=group(Y),ship=group(Y,0,0,50),finish=group(Y)
let voyage=1,returned=0,selected=0,mode='Alongside',active=true,panels='freight'
const ink=0x1e3441,deck=0x728594,safety=0xf4b344,white=0xeaf2ec
const idOf=n=>'PF'+(1001+n)
const record=(c,note)=>{c.log.push([Math.round(elapsed),note]);historyLog.push([elapsed,c.id,note]);c.note=note}
function transfer(c,n,note){
 if(!F.move_box(c.id,n))throw Error('Rejected transfer '+c.id+' / '+n)
 record(c,note)
}
function mark(o,name,type,l){tag(o,name,l,type);return o}
function beam(p,c,a,b,w){
 const v=new V(...b).sub(new V(...a)),m=new V(...a).addScaledVector(v,.5)
 let o=box(p,c,...m.toArray(),w,v.length(),w);o.quaternion.setFromUnitVectors(new V(0,1,0),v.normalize());return o
}
function buildPort(){
 box(port,ice,0,-.92,14,57,1.42,57)
 box(port,deck,0,-.13,14,56.8,.24,56.6)
 box(port,snow,0,-.02,-6,56.9,.05,16)
 box(port,steel,0,-.52,42.3,56.9,1,.3)
 for(let x=-27;x<=27;x+=1.5){
 box(port,x%3?ink:safety,x,.04,42,1.5,.08,.48)
 if(!(x%3))box(port,iron,x,-.48,42.53,.45,1.25,.42)}
 for(let x of [-25,-8,8,25]){
 box(port,ink,x,.05,22,.19,.08,39)
 for(let z=3;z<42;z+=2)box(port,cream,x+.36,.06,z,.12,.025,1)
 for(let z of [5,26,37]){
 tube(port,ink,x,3.4,z,.09,6.8);box(port,steel,x,6.83,z,1.55,.17,.54)
 box(port,0xffdb87,x,6.73,z,1.38,.07,.46)}}
 for(let j=0;j<3;j++){
 const x=lanes[j].x
 for(let z of [28,33,39])for(let s of [-1,1])box(port,cream,x,.041,z+s*1.56,13,.026,.1)
 box(port,steel,x,.09,19,6,.18,12.5)
 for(let z of [14.4,16.5,18.6])for(let a of [-1,1])box(port,ink,x-.36+.61*a,.415,z,.24,.47,1.52)
 for(let a of [-1,1]){
 box(port,ink,x+3*a,2,18,.22,4,10.5)
 box(port,white,x+3*a,4,18,.38,.18,10.65)
 box(port,0x72a9b6,x+3.13*a,2.75,18,.045,.9,9)
 for(let z of [13,15,17,19,21,23])box(port,steel,x+3.16*a,2,z,.12,4,.12)}
 box(port,0x24465b,x,4.03,12.78,6.4,.84,.32)
 decal(port,'CFS   0'+(j+1),x,4.03,12.6,3.35,.66,Math.PI)
 for(let n=0;n<5;n++)box(port,white,x+4.35,.07,14+n*1.81,1.19,.13,1.35)
 }
 mark(ship,'MV Borealis','ship')
 let plan=new T.Shape();plan.moveTo(-30,-6.7);plan.lineTo(24,-6.7);plan.quadraticCurveTo(32,-6.6,36,0);plan.quadraticCurveTo(32,6.6,24,6.7);plan.lineTo(-30,6.7);plan.closePath()
 for(let [c,y,h] of [[0x923e2e,-1.45,.99],[0x173448,-.46,1.95],[steel,1.49,.21]]){
 let o=put(ship,new T.Mesh(new T.ExtrudeGeometry(plan,{depth:h,bevelEnabled:false}),new T.MeshStandardMaterial({color:c})),0,y,0);o.rotation.x=-Math.PI/2}
 for(let s of [-1,1]){
 box(ship,cream,0,1.35,6.71*s,48,.13,.05)
 decal(ship,'BOREALIS',s*18,.54,s*6.72,5,.98,s===1?0:Math.PI)
 for(let x=-28;x<=24;x+=2.4){box(ship,white,x,2.02,s*6.52,.062,.7,.062)}
 box(ship,white,-2,2.35,s*6.52,52,.07,.07)
 for(let m=0;m<3;m++)box(ship,cream,-26,3+m*1.6,0,5-m*.5,2,9.6-m*.7)
 for(let a=-2;a<=2;a++)for(let m=0;m<3;m++)box(ship,ink,-26+a*.72,3.36+m*1.6,s*(4.82-m*.35),.44,.6,.09)
 box(ship,rust,-28,6,s*2.84,1.35,6,1.58);box(ship,iron,-28,8.76,s*2.84,1.44,.62,1.65)
 for(let x of [26,29])tube(ship,ink,x,2.17,s*2,.54,1)
 }
 box(ship,white,-25.61,7.6,0,4,.37,11.8)
 box(ship,ink,-25.61,7.14,0,3.94,.78,11.3)
 box(ship,white,-25.61,6.68,0,4,.27,11.6)
 tube(ship,white,-25,9.64,0,.107,4.12);box(ship,white,-25,10.1,0,.1,.11,3.7)
 box(ship,brass,-25,11.78,0,.24,.36,.24)
 box(ship,white,29,2,0,4,.6,2)
 for(let l of lanes){l.quay=crane(l,37,56,14.4,0xf4ab3d,'Quay');l.yard=crane(l,12,35,11,0x188c8f,'Stack');l.truck=tractor(l)}
}
function crane(l,z0,z1,h,col,name){
 let root=group(Y,l.x,0,0),isQ=name==='Quay'
 let t=mark(group(Y,l.x,h,z0+3),name+' crane '+(l.j+1),'crane',l)
 for(let a of [-1,1]){
 let x=a*6.93
 box(root,col,x,h,(z0+z1)/2,.48,.57,z1-z0+3)
 for(let z of isQ?[36.5,41.3]:[13,34]){
 box(root,col,x,h/2,z,.5,h,.56)
 box(root,iron,x,.47,z,.8,.94,2.15)
 beam(root,col,[x,h*.63,z],[x,h,z+(z<30?3:-3)],.24)}
 if(isQ){
 box(root,col,x,h+2.1,41,.38,4.4,.5)
 for(let z of [36,49,56])beam(root,ink,[x,h+4.22,41],[x,h+.3,z],.092)}
 box(t,ink,x,.25,0,.9,.86,1.5)}
 box(t,col,0,.22,0,14,.48,1.08);box(t,0xbfe6ed,-5,.96,0,1.6,1.2,1.37)
 box(t,white,-5,1.64,0,1.75,.17,1.56)
 let head=group(t);let bar=box(head,safety,0,.15,0,1,.32,1.5)
 let wires=[-1,1].map(a=>box(t,ink,a*2,-1,0,.055,2,.055))
 const rig={t,h,head,bar,y:h-1,z:t.position.z,angle:0,span:6,wires}
 return rig
}
function tractor(l){
 let o=mark(group(Y,l.x,0,39),'Terminal tractor '+(l.j+1),'tractor',l)
 box(o,ink,0,.77,0,12.6,.4,2.55)
 box(o,safety,0,1.035,0,12.65,.13,2.57)
 for(let s of [-1,1])for(let x of [-5.3,-4.1,4.1,5.3]){
 tube(o,iron,x,.49,s*1.18,.49,.39,'z');tube(o,deck,x,.49,s*1.4,.22,.08,'z')}
 for(let a=-5;a<6;a+=2)box(o,cream,a,.83,1.29,.63,.16,.06)
 box(o,green,0,.6,-1.62,2,.91,.84);box(o,0xb8f2ee,0,.92,-1.66,1.91,.15,.82)
 return o
}
function makeContainer(id){
 const j=Math.floor(id/8),row=Math.floor(id%8/2),tier=id%2,k=j+3*(row%2),size=j===2?6.06:12.19
 let o=group(Y),shell=group(o),col=[0xbb4931,0x007f84,0xd09938,0x205890,0x6a699d,0x22664d][k]

 for(let a of [-1,1]){
 for(let n=.21;n<size;n+=.46)box(shell,col,n-size/2,1.3,a*1.225,.09,2.4,.062)
 for(let y of [.1,2.5])box(shell,ink,0,y,a*1.237,size,.11,.09)
 decal(shell,idOf(id),0,1.55,a*1.27,3.25,.82,a===1?0:Math.PI)

 }
 box(shell,cream,-size*.28,2.6,0,1.09,.028,.52)
 let c={id,j,k,row,tier,size,o,shell,log:[],note:'At origin',tare:j===2?2250:3800}
 fitDoors(c,col);c.kg=c.tare+3*F.mass(k);c.z=45.5+3*row;c.y=1.7+tier*2.64
 c.o.position.set(lanes[j].x,c.y,c.z)
 tag(o,idOf(id)+' · '+names[k],null,'box').c=c
 return c
}
function loadShip(){
 for(let c of boxes){
 c.seal=F.load_box(c.id,c.k);if(!c.seal)throw Error('Invalid repack')
 c.tag.visible=true;c.observed=c.seal;c.o.rotation.y=0;c.o.position.set(lanes[c.j].x,c.y,c.z)
 record(c,'Sealed at '+routes[c.k].port);record(c,'Aboard Borealis')
 }
}
function pose(r){
 r.t.position.z=r.z;r.head.position.y=r.y-r.h;r.head.rotation.y=r.angle;r.bar.scale.x=r.span
 for(let i=0;i<2;i++){
 let w=r.wires[i],a=(i?1:-1)*r.span*.34
 w.position.set(a*Math.cos(r.angle),(r.y-r.h)/2,-a*Math.sin(r.angle));w.scale.y=Math.max(.03,r.h-r.y)
 }
}
function* over(sec,fn){
 let n=Math.ceil(sec*40)
 for(let i=1;i<=n;i++){let f=i/n;fn(f*f*(3-2*f));yield}
}
function* waitFor(sec){yield*over(sec,()=>{})}
function* glide(r,z,y,angle,c=null){
 let a=r.z,b=r.y,d=r.angle
 yield*over(Math.max(.25,Math.abs(a-z)/3.8,Math.abs(b-y)/2.75,Math.abs(d-angle)*1.55),u=>{
 r.z=a+(z-a)*u;r.y=b+(y-b)*u;r.angle=d+(angle-d)*u;pose(r)
 if(c){c.o.position.set(lanes[c.j].x,r.y-2.6,r.z);c.o.rotation.y=r.angle}
 })
}
function* handle(r,c,z,y,angle=0){
 let p=c.o.position,theta=c.o.rotation.y,top=r.h-1
 r.span=c.size-.3
 yield*glide(r,p.z,top,theta);yield*glide(r,p.z,p.y+2.6,theta)
 yield*waitFor(.4);yield*glide(r,p.z,top,theta,c)
 yield*glide(r,z,top,angle,c);yield*glide(r,z,y+2.6,angle,c);yield*waitFor(.35)
 yield*glide(r,z,top,angle)
}
function* drive(l,z,c){
 let start=l.truck.position.z
 yield*over(3,u=>{l.truck.position.z=start+(z-start)*u;if(c)c.o.position.z=l.truck.position.z})
}
function* work(l){
 for(let row=0;row<4;row++){
 let pair=boxes.slice(l.j*8+row*2,l.j*8+row*2+2)
 for(let c of [...pair].reverse()){
 l.current=c;l.task='Discharging';record(c,'Quay crane')
 yield*handle(l.quay,c,39,1.1);transfer(c,2,'On terminal tractor')
 yield*drive(l,33,c);l.task='Stacking'
 yield*handle(l.yard,c,28,(1-c.tier)*2.64+.04);transfer(c,3,'Stack '+(l.j+1)+' · sealed')
 yield*drive(l,39)
 }
 for(let c of pair){
 l.current=c;l.task='Awaiting request'
 while(!F.read(14+l.j))yield
 record(c,'Requested by workshop '+(l.j+1))
 l.task='Inspection';yield*waitFor(2)
 while(!F.verify(c.id,c.observed,c.k,c.kg)){if(l.task!=='Inspection hold')record(c,'Inspection pending');l.task='Inspection hold';yield}
 record(c,'Weight and seal verified');l.task='To warehouse'
 yield*handle(l.yard,c,c.size>7?19:16.5,.18,-Math.PI/2)
 transfer(c,4,'At warehouse · sealed')
 l.doorView.position.z=c.o.position.z-c.size/2-.5
 stageLoads(l,c)
 yield*cycleDoors(l,c,true)
 if(!F.open_container(c.id,c.seal,...l.doorData.qpos))throw Error('Door clearance failed')
 record(c,'Both doors clear');l.task='Unpacking';l.r=routes[c.k];l.slot=0
 begin(l,l.j,l.r)
 while(l.slot<3)yield
 l.r=null;l.phase=0;record(c,'Empty · three pallets delivered');yield*cycleDoors(l,c,false);record(c,'Doors secured')
 l.task='Returning empty';yield*drive(l,33)
 yield*handle(l.yard,c,33,1.1);transfer(c,6,'Empty · outbound tractor')
 yield*drive(l,39,c);yield*handle(l.quay,c,c.z,c.y);transfer(c,7,'Empty · aboard Borealis')
 returned++
 }
 }
 l.current=null;l.task='Ready to sail'
}
function* sail(){
 while(true){
 mode='Alongside';if(voyage===1)loadShip()
 let runs=lanes.map((l,i)=>(function*(){yield*waitFor(i*2.3);yield*work(l)})())
 while(runs.length){runs=runs.filter(g=>!g.next().done);yield}
 mode='Returning empties'
 function shift(x){ship.position.x=x;for(let c of boxes)c.o.position.x=lanes[c.j].x+x}
 yield*over(17,u=>shift(115*u))
 for(let c of boxes){transfer(c,8,'Returned to origin');c.o.visible=false}
 ship.visible=false
 if(focus?.type==='ship'||focus?.type==='box')follow(null)
 mode='Consolidating';for(let r of routes){r.t=0;r.status=r.enabled?'Inbound':'Held'}
 while(routes.some(r=>r.t<1)){
 for(let r of routes)if(r.enabled){r.t=Math.min(1,r.t+.025/r.duration);r.status=r.t===1?'Ready':'Inbound'}
 yield}
 voyage++;mode='Inbound';ship.visible=true;for(let c of boxes)c.o.visible=true
 loadShip();yield*over(17,u=>shift(-115*(1-u)))
 }
}
// Batch fixed primitives by material to reduce mobile draw calls.
function batch(root){
 let sets=new Map()
 for(let o of root.children)if(o.geometry===cube&&!o.userData.item){
 let list=sets.get(o.material)||[];list.push(o);sets.set(o.material,list)
 }
 for(let [mat,list] of sets)if(list.length>=4){
 let mesh=new T.InstancedMesh(cube,mat,list.length)
 list.forEach((o,i)=>{o.updateMatrix();mesh.setMatrixAt(i,o.matrix);root.remove(o)})
 root.add(mesh)
 }
}
let run,sub=0
// The hinge coordinate is positive outwards on both leaves. The two rotating
// lock rods move together on each leaf. Their handles are linked visually.
function doorPlant(){
 const xml='<mujoco><compiler angle="radian"/><option gravity="0 -9.81 0" timestep=".005" integrator="implicitfast"/><worldbody>'+[1,-1].map((s,i)=>`
 <body pos="0 0 ${s*1.19}">
 <joint name="hinge${i}" axis="0 ${s} 0" damping="190" range="0 2.1"/>
 <geom type="box" size=".045 1.245 .59" pos="0 1.3 ${-s*.59}" mass="86"/>
 <body pos="-.11 .76 ${-s*.91}">
 <joint name="lock${i}" axis="0 ${s} 0" damping="1.1" range="0 1.5"/>
 <geom type="cylinder" size=".026 1.16" euler="1.5708 0 0" mass="5" pos="0 .52 0"/>
 <geom type="box" size=".022 .026 .16" mass=".8" pos="0 0 ${-s*.16}" contype="0" conaffinity="0"/>
 </body></body>`).join('')+'</worldbody><actuator>'+[0,1].map(i=>`<position joint="hinge${i}" kp="1600" kv="315" forcerange="-300 300"/><position joint="lock${i}" kp="65" kv="3" forcerange="-14 14"/>`).join('')+'</actuator></mujoco>'
 return M.MjModel.from_xml_string(xml)
}
function fitDoors(c,col){
 const {shell,size}=c
 box(c.o,steel,0,.026,0,size,.052,2.4)
 box(shell,col,0,2.55,0,size,.08,2.4)
 box(shell,col,size/2-.04,1.29,0,.08,2.54,2.4)
 c.leaves=[1,-1].map((s,i)=>{
 box(shell,col,0,1.29,1.17*s,size,2.52,.075)
 let leaf=group(c.o,-size/2,0,s*1.19)
 box(leaf,col,0,1.29,-s*.59,.087,2.49,1.17)
 for(let y of [.13,2.44])box(leaf,iron,-.055,y,-s*.59,.055,.083,1.16)
 for(let y of [.31,1.23,2.23]){
 tube(leaf,ink,-.064,y,0,.052,.22)
 box(leaf,steel,-.078,y,-s*.12,.05,.096,.27)}
 let handles=[]
 for(let z of [.28,.91]){
 let rod=group(leaf,-.118,.74,-s*z)
 tube(rod,cream,0,.55,0,.027,2.36)
 for(let y of [.24,1.51,2.27])box(leaf,steel,-.112,y,-s*z,.085,.073,.115)
 for(let y of [-.62,1.69])box(rod,brass,0,y,0,.08,.09,.18)
 box(rod,safety,-.03,0,-s*.117,.054,.066,.254)
 let grip=box(rod,ink,-.032,0,-s*.188,.074,.078,.126)
 handles.push({rod,grip})
 }
 if(i===0)decal(leaf,idOf(c.id),-.06,1.91,-s*.6,.54,.165,-Math.PI/2)
 else decal(leaf,'CAUTION',-.06,.42,-s*.6,.54,.18,-Math.PI/2,'#ffc545','#152030')
 return {s,leaf,handles}
 })
 c.tag=box(c.leaves[0].leaf,red,-.19,.64,-1.1,.068,.22,.09)
}
function attendants(l){
 l.crew=[1,-1].map((s,i)=>{
 let body=elf(Y,l.x-s*2.32,.04,11.25,i?0x1f815f:0x12659a,'doors')
 Object.assign(tag(body,['Fern','Bram','Holly','Rune','Cleo','Ash'][l.j*2+i]+' · Bay '+(l.j+1)+' doors',l,'elf'),{job:'Door',station:i})
 const boots=body.feet
 const arms=[-1,1].map(a=>{
  const shoulder=new V(a*.303,.76,0),sleeve=mittenSleeve(body,i?0x1f815f:0x12659a,...shoulder.toArray())
  sleeve.rotation.x=1.32
  return {shoulder,sleeve}
 })
 return {body,boots,arms,s}
 })
}
function workerPose(l,c,i,reach){
 const {body,arms,s,boots}=l.crew[i],leaf=c.leaves[i]
 const front=c.o.position.z-c.size*.5,angle=s*leaf.leaf.rotation.y
 let targets=leaf.handles.map(h=>h.grip.getWorldPosition(new V()))
 let aim=targets[0].clone().lerp(targets[1],.5)
 let tx=aim.x-s*.43*Math.sin(angle),tz=aim.z-.43*Math.cos(angle)
 let x=l.x-s*2.32+(tx-l.x+s*2.32)*reach,z=11.25+(tz-11.25)*reach
 let stride=Math.hypot(x-body.position.x,z-body.position.z)
 body.position.set(x,.04,z);body.rotation.y=Math.atan2(aim.x-x,aim.z-z)
 boots.forEach((b,k)=>{let step=(k?1:-1)*Math.sin((reach*2.5+angle)*10)*Math.min(1,stride*80);b.position.z=.115*step;b.position.y=.12+.077*Math.max(0,step)})
 targets=targets.map(v=>body.worldToLocal(v)).sort((a,b)=>a.x-b.x)
 arms.forEach(({shoulder,sleeve},k)=>{
 let dest=new V(shoulder.x,.235,.16).lerp(targets[k],Math.max(0,(reach-.89)/.11))
 let axis=dest.clone().sub(shoulder)
 sleeve.scale.z=axis.length()/.57
 sleeve.quaternion.setFromUnitVectors(new V(0,0,1),axis.normalize())
 })
}
function* cycleDoors(l,c,opening){
 const d=l.doorData
 const pose=reach=>{for(let i=0;i<2;i++){
  let {s,leaf,handles}=c.leaves[i]
  leaf.rotation.y=s*d.qpos[i*2]
  for(let {rod} of handles)rod.rotation.y=s*d.qpos[i*2+1]
  workerPose(l,c,i,reach)
 }}
 function* move(seconds,fn){
  yield*over(seconds,u=>{let reach=fn(u);for(let k=0;k<5;k++)M.mj_step(hinges,d);pose(reach)})
 }
 function* turn(idx,to,seconds){
  l.doorStep={index:Math.floor(idx/2),action:idx%2?(opening?'Unlocking bars':'Locking bars'):(opening?'Opening door':'Closing door')}
  let from=d.ctrl[idx]
  yield*move(seconds,u=>{d.ctrl[idx]=from+(to-from)*u;return 1})
  while(Math.abs(d.qpos[idx]-to)>.008||Math.abs(d.qvel[idx])>.04)yield*move(.05,()=>1)
 }
 l.doorStep={action:opening?'Checking seal':'Approaching doors'}
 l.task=opening?'Checking seal':'Closing doors';record(c,l.task)
 yield*move(1.75,u=>u)
 if(opening){
  c.tag.visible=false;l.task='Releasing locking bars';record(c,l.task)
  yield*turn(1,1.35,.72);yield*turn(3,1.35,.72)
  for(let i of [0,1]){l.task='Swinging door '+(i+1);record(c,l.task);yield*turn(i*2,1.93,2.05)}
 }else{
  for(let i of [1,0])yield*turn(i*2,0,2.05)
  l.task='Securing locking bars';record(c,l.task)
  yield*turn(3,0,.72);yield*turn(1,0,.72)
 }
 l.doorStep={action:'Stepping clear'};l.task='Clearing the lane';yield*move(1.65,u=>1-u);l.doorStep=null
}
function doorCamera(j){
 if(globe)view(false)
 $('panel').hidden=true
 let l=lanes[j],cam=l.doorView
 follow(cam.userData.item);yaw=Math.PI+.34;pitch=.175;zoom=innerWidth<600?14.4:15.5;camera()
}
$('watch').onclick=()=>doorCamera(focus?.c?.j??focus?.l?.j??0)

function stageLoads(l,c){
 l.loads.forEach((o,n)=>{o.clear();o.visible=true;o.userData.item.title=idOf(c.id)+' · Pallet '+(n+1);o.add(pallet(c.k));o.quaternion.identity();o.position.set(l.axis,1.154,14.4+n*2.1)})
}
function showBox(c){
 selected=c.id;panels='freight';$('panel').hidden=false;updatePanel()
}
function selectCargo(n){let c=boxes[n];if(globe||workshop)view(false);if(c.o.visible)follow(c.o.userData.item);showBox(c)}
function changeHold(){
 let c=boxes[selected],held=F.status(selected,1)
 if(held)c.observed=c.seal
 if(F.hold(selected,!held))record(c,held?'Recheck requested':'Manual inspection hold')
 updatePanel()
}
function updatePanel(){

 if($('panel').hidden)return
 if(panels==='gifts'){giftPanel();return}
 let c=boxes[selected],stage=F.status(c.id,0),held=F.status(c.id,1),done=F.status(c.id,3),seal=stage>=5?'Empty':F.status(c.id,7)?'Opened':!c.tag.visible?'Unlatched':'S'+c.seal
 let html='<div id=rev>FormaRust · Rev '+F.read(8)+' / MuJoCo 4.2</div><button onclick="panels=\'freight\';updatePanel()" class="'+(panels==='freight'?'on':'')+'">Cargo</button><button onclick="panels=\'routes\';updatePanel()" class="'+(panels==='routes'?'on':'')+'">Supply</button><button onclick="$(\'panel\').hidden=true">✕</button>'
 if(panels==='freight'){
 html+='<p>MV Borealis · Voyage '+voyage+' · '+mode+'</p><div class=tiles>'+boxes.map(o=>'<button onclick="selectCargo('+o.id+')" class="'+(o===c?'on':F.status(o.id,1)?'blocked':F.status(o.id,0)>=5?'empty':'')+'">'+String(o.id+1).padStart(2,'0')+'</button>').join('')+'</div>'
 html+='<p>Doors open after clearance. Green marks empties and red marks holds.</p><strong>'+idOf(c.id)+' · '+(c.size>7?40:20)+' ft</strong><p>'+routes[c.k].place+' via '+routes[c.k].port+' → North Pole<br>'+names[c.k]+' · '+(3-done)+' of 3 pallets left<br>'+((3-done)*F.mass(c.k)+c.tare).toLocaleString()+' kg gross · '+seal+'<br>Destination · '+['Wood shop','Textile shop','Metal shop'][c.j]+'</p>'
 html+='<em>'+(held?'INSPECTION HOLD':c.note)+'</em><br>'
 if(stage>0&&stage<4&&!F.status(c.id,2))html+='<button class=on onclick="changeHold()">'+(held?'Reinspect & release':'Place inspection hold')+'</button>'
 html+='<p>Custody history · simulation time</p>'+c.log.slice().reverse().map(([t,str])=>'<div class=row><small>'+t+'s</small><b>'+str+'</b></div>').join('')
 }else{
 html+='<p>Dashed lines show inland legs. Sea routes use simulated ice escorts near the pole. Holds delay the next sailing.</p>'
 for(let r of routes)html+='<div class=row><div><b>'+r.place+' · '+r.elf+'</b><br>'+names[r.i]+' via '+r.port+' · '+r.nm+' nmi<br><em>'+(!r.enabled?'Held':mode==='Consolidating'?Math.ceil((1-r.t)*r.duration)+'s to hub':'4 containers')+'</em></div><button onclick="toggleRoute('+r.i+')">'+(r.enabled?'Hold':'Resume')+'</button></div>'
 html+='<p>Open orders · '+F.read(13)+' batches<br>Requested lots · '+[14,15,16].map(i=>F.read(i)).join(' / ')+'</p><p>Each pallet supplies four lots. A production batch uses one lot each of boards, felt and wire.</p>'+jobs.map((t,i)=>'<div class=row>'+names[i]+' '+stock[i]+' → '+names[i+3]+' '+stock[i+3]+' <em>'+(t?Math.ceil(t)+'s':'Idle')+'</em></div>').join('')
 }
 let panel=$('panel'),scroll=panel.scrollTop;if(panel.dataset.html!==html){panel.innerHTML=html;panel.dataset.html=html;panel.scrollTop=scroll}
}
function toggleRoute(i){let r=routes[i];r.enabled=!r.enabled;updatePanel()}
$('menu').onclick=()=>{toggleOrder(false);$('panel').hidden=!$('panel').hidden;panels=globe?'routes':workshop?'gifts':'freight';updatePanel()}
function ui(){
 $('benchView').hidden=$('orderButton').hidden=!workshop
 updateTicket()
 let footer;let count=boxes.filter(c=>F.status(c.id,1)).length
 $('jump').hidden=!workshop||!!bench||!!made;$('workInfo').hidden=!workshop;$('watch').hidden=workshop||globe;$('menu').textContent=workshop?'Gifts ☰':'Manifest'
 if(workshop){
 $('hint').hidden=true
 let missing=stock.slice(3).map((n,i)=>n?'':names[i+3]).filter(Boolean)
 $('workInfo').textContent=bench?liveStep():assembly?(assembly<1200?'Moving materials':'Building')+' · '+toyNames[made%4]:missing.length?'Waiting for '+missing.join(', ')+' · Try 8× or 16×':'Ready for the next order'
 footer='<div><small>BOARDS</small>'+stock[3]+'</div><div><small>FELT</small>'+stock[4]+'</div><div><small>WIRE</small>'+stock[5]+'</div><div><small>TOYS</small>'+made+'</div><button id=giftButton onclick="openGifts()">Sleigh '+loaded+' / ∞</button>'
 }else footer='<div><small>VOYAGE '+voyage+'</small>'+mode+'</div><div><small>PALLETS</small>'+received+'</div><div><small>EMPTIES</small>'+returned+'</div><div><small>TOYS</small>'+made+'</div><div><small>HOLDS</small><em>'+count+'</em></div>'
 if($('stats').dataset.html!==footer){$('stats').innerHTML=footer;$('stats').dataset.html=footer}
 updatePanel()
}
function crewTask(a){
 const l=a.l,j=a.station,c=l?.current
 const freight=c?idOf(c.id)+' · '+names[c.k]:'Bay '+((l?.j??0)+1)
 if(a.job==='Lift'){
  if(!l.r)return ['Waiting for pallets',l.task||'Awaiting vessel',freight]
  return [steps[l.phase]+' · pallet '+(l.slot+1)+'/3',freight,'Fork '+Math.round(l.f||0)+' N · Pad '+Math.round(l.s||0)+' N']
 }
 if(a.job==='Door'){
  const moving=l.doorStep
  return [moving?(moving.index==null||moving.index===j?moving.action:'Standing clear of door '+(2-j)):'On standby',moving?freight:l.task||'Waiting for freight','Bay '+(l.j+1)+' · Door '+(j+1)+' · '+Math.round(Math.abs(l.doorData.qpos[j*2])*180/Math.PI)+'°']
 }
 if(a.job==='Stores'){
  const progress=F.read(10+j),arrival=F.read(19+j)
  return [progress?['Sawing boards','Making felt','Drawing wire'][j]+' · '+Math.floor(progress/14)+'%':arrival?'Receiving '+names[F.read(22+j)]:assembly&&assembly<1200?'Feeding the workshop':'Waiting for material',names[j]+' · '+stock[j]+' lots',names[j+3]+' · '+stock[j+3]+' ready']
 }
 if(a.job==='Wrapping'){
  let g=gifts.at(-1),age=g?(shopTime-g.born)/200:Infinity
  return age<10?[age<3?'Receiving toy':age<4?'Wrapping gift':'Sending to sleigh',g.id+' · '+g.toy,g.name]:['Waiting for a toy',loaded+' aboard the sleigh']
 }
 const aPart=bench?.list[bench.i],scale=a.job==='Scale'
 if(!aPart)return [assembly&&assembly<1200?'Materials arriving':'Waiting for parts',ticket?.toy||'Next order']
 const active=scale?bench.step<=2:bench.step>=3
 return [benchFault||(active?liveStep():scale?'Waiting for the jig':'Waiting for the scale'),ticket.id+' · '+ticket.toy,scale?'Target '+aPart.g+' g · '+F.read(26)+' weighed':F.read(25)+' / '+bench.list.length+' attached']
}
function routeInfo(r){
 let progress=mode==='Consolidating'?r.t:mode==='Returning empties'?1-Math.min(1,Math.abs(ship.position.x)/115):1
 return [r.elf+' · '+names[r.i]+' via '+r.port,r.via,r.nm.toLocaleString('en-US')+' nmi by sea',!r.enabled?'Supply held':mode==='Returning empties'?'Returning empties':progress===1?'At the hub':progress<r.board?'Inland transfer':progress<r.arctic?'At sea':'Ice escort']
}
function inspect(){
 if(!focus)return
 let l=focus.l,d=$('detail'),c=focus.c||l?.current;d.hidden=false
 if(focus.type==='elf'||focus.route){
  const lines=focus.route?routeInfo(focus.route):crewTask(focus)
  const html='<b>'+focus.title+' ×</b><br><em>'+lines[0]+'</em><br>'+lines.slice(1).join('<br>')
  if(d.innerHTML!==html)d.innerHTML=html
  return
 }
 if(focus.type==='gift'&&made){let g=gifts[made-1];d.innerHTML='<b>'+g.id+' · '+g.toy+' ×</b><br>'+g.name+'<br>'+g.address;return}
 if(focus.type==='santa'){d.innerHTML='<b>Santa Claus ×</b><br><em>'+((made>loaded)?'Receiving '+gifts.at(-1).id:'Watching the gift line')+'</em><br>'+loaded+' gifts aboard · ∞ capacity';return}
 if(focus.type==='sleigh'){d.innerHTML='<b>Santa’s sleigh ×</b><br>'+loaded+' gifts aboard · ∞ capacity';return}
 d.innerHTML='<b>'+focus.title+' ×</b>'+(c?'<br>'+idOf(c.id)+' · '+names[c.k]+'<br>'+(F.status(c.id,1)?'Inspection hold':(l?.r?steps[l.phase]+' '+(l.slot+1)+'/3':l?.task||c.note))+(l?.r?'<br>Fork '+Math.round(l.f||0)+' N · Pad '+Math.round(l.s||0)+' N':''):'')
}
function tick(){
 elapsed+=.005;F.advance();stepAssembly()
 if(++sub===5){sub=0;run.next()}
 for(let l of lanes)if(l.d&&l.phase!==7)moveLift(l,l.j,l.r)
}
// Warehouse and toy line. All visible work is driven by Rust ticks and ledger receipts.
let loaded=0,shopTime=0,gifts=[],query='',giftPage=0
const workshopFloor=group(Y),stores=[],colorsWrap=[0xb62040,0x237868,0x3264ae,0xcd5931],ribbon=[gold,cream,0xfac2be,0x8ae7cb]
const toyNames=['Wooden locomotive','Stunt plane','Little rover','Clockwork robot']
const recipients=['Mira','Theo','Noor','Pia','Jasper','Sora','Kian','Lucy','Amara','Beau','Cleo','Leo','Ivy','Enzo','Ari','Nia','Rowan','Eli','Aya','Robin','Ada','Kai','Fern','Ida','Ravi','Owen','Skye','Jules','Luna','Arlo','Oona','Tali']
const families=['Starling','Snowfern','Bellbrook','Silverpine','Everfrost','Foxglove','Winterbee','Hollywind','Brightwood','Cloudberry','Icicle','Lantern','Thistle','Daylark','Pebble','Emberfield','Brookvale','Moonlight','Bramble','Redleaf','Orchard','Mistbell','Wrenley','Mosslight','Roseglow','Gingerbrook','Dovehill','Frostwick','Duskvale','Birchfall','Oakwhistle','Northwind']
const streets=['Peppermint Way','Larkspur Row','Candlewick Lane','Starlight Crescent','Honeycomb Hill','Cocoa Walk','Mittens Court','Sugarplum Terrace','Marshmallow Mews','Silver Bell Road','Reindeer Rise','Firefly Path']
const towns=['Snowmallow','Glimmerwick','Whisperfjord','Pinebell','Sugarvale','Everglow','Moonberry','Cloudhaven']
function giftRecord(n){
 const code=(n*613+157)%1024
 const loads=[0,1,2].map(j=>F.gift(n,j))
 return {n,id:'G-'+String(n).padStart(6,'0'),toy:toyNames[(n-1)%4],
 name:recipients[code%32]+' '+families[code>>5],address:(n*73%997+1)+' '+streets[n*7%12]+', '+towns[n*3%8]+', Winter Isles WI-'+String(10000+n),
 loads,containers:loads.map(k=>idOf((Math.floor((k-1)/3))%24)),born:F.gift(n,3)}
}
function wrapped(p,x,y,z,n){
 let o=group(p,x,y,z),c=colorsWrap[n%4],r=ribbon[n%4]
 box(o,c,0,.49,0,1.18,.98,1.04);box(o,c,0,.95,0,1.24,.18,1.1)
 box(o,r,0,.53,0,.18,1.06,1.12);box(o,r,0,.53,0,1.25,1.06,.16)
 for(let s of [-1,1])box(o,r,s*.17,1.15,0,.18,.102,.116,ring).rotation.z=s*.34
 box(o,white,.33,.77,.535,.33,.21,.03).rotation.z=.22
 return o
}
// One assembly group per physical piece, in bill-of-materials order.
function toy(p,k){
 const model=group(p),w=0xe4ad65,c=colorsWrap[k]
 const piece=(x,y,z)=>group(model,x,y,z)
 function block(color,x,y,z,a,b,d){return box(piece(x,y,z),color,0,0,0,a,b,d)}
 function cylinder(color,x,y,z,r,h,axis){return tube(piece(x,y,z),color,0,0,0,r,h,axis)}
 if(k===0||k===2){
  block(w,0,.32,0,1.64,.18,.72)
  if(k===0){
   cylinder(red,.26,.685,0,.284,1.04,'x');block(green,-.54,.75,0,.56,.74,.72);block(gold,-.54,1.16,0,.73,.09,.88)
  }else{
   block(c,0,.55,0,1.54,.32,.76);block(ice,-.1,.89,0,.85,.4,.72);block(c,-.1,1.13,0,.95,.1,.81)
  }
  for(let a of [-1,1])for(let b of [-1,1]){
   let wheel=piece(a*.51,.24,b*.44);tube(wheel,ink,0,0,0,.24,.15,'z');tube(wheel,gold,0,0,b*.082,.104,.024,'z')
  }
  for(let s of [-1,1])cylinder(steel,s*.51,.24,0,.04,.93,'z')
  if(!k){let stack=piece(.51,1.11,0);tube(stack,ink,0,0,0,.115,.34);tube(stack,gold,0,.17,0,.16,.1)
   for(let s of [-1,1])block(red,s*.52,.20,0,.22,.06,.38)
  }else{
   block(gold,.8,.58,0,.08,.2,.55);for(let s of [-1,1])block(blue,-.13,.91,.372*s,.33,.24,.036)
  }
 }else if(k===1){
  cylinder(w,0,.56,0,.26,1.83,'x')
  for(let s of [-1,1])block(red,0,.56,s*.665,.57,.115,.91)
  block(c,-.72,.85,0,.4,.52,.08);block(gold,-.74,.59,0,.32,.09,.83)
  piece(.96,.57,0).add(new T.Mesh(cube,mats[ink]))
  let prop=model.children.at(-1).children[0];prop.scale.set(.08,1.05,.095);prop.rotation.x=.46
  cylinder(red,.97,.57,0,.089,.2,'x')
  for(let s of [-1,1])block(blue,.02,.473,s*.84,.26,.06,.28)
 }else{
  block(c,0,.6,0,.72,.64,.5);block(steel,0,1.21,0,.92,.58,.62)
  for(let s of [-1,1])block(w,s*.45,.6,0,.2,.55,.35)
  for(let s of [-1,1])block(ink,s*.2,.145,0,.31,.29,.46)
  for(let s of [-1,1])block(ice,s*.21,1.24,.33,.12,.12,.06)
  let aerial=piece(0,1.65,0);tube(aerial,ink,0,0,0,.04,.3);box(aerial,gold,0,.14,0,.115,.115,.115,ball)
  tube(piece(0,.59,-.32),cream,0,0,0,.13,.17,'z')
  let key=piece(0,.6,-.5);tube(key,gold,0,0,0,.055,.23,'z');box(key,gold,0,0,-.12,.45,.11,.08)
 }
 return model
}
const labels=[
 ['Chassis','Boiler','Cab','Roof','Wheels','Axles','Chimney','Felt pads'],
 ['Fuselage','Wing panels','Tail fin','Tailplane','Propeller','Shaft','Felt pads'],
 ['Chassis','Body','Cabin','Roof','Wheels','Axles','Light bar','Felt seats'],
 ['Torso','Head','Arms','Feet','Felt eyes','Antenna','Spring','Wind-up key']
]
let recipes,bench=null,toolHead,readout,scaleDisplay,benchFault='',benchLog=[],modelsBench=[]
const phases=['Feed','Lower','Weigh','Lift','Transfer','Align','Seat','Release']
const scaleX=-1.38,jigX=1.2,units=8,panY=.31
function setupBench(){
 const p=toyBench
 box(p,steel,scaleX,1.4,0,2.46,.29,2.64)
 box(p,cream,scaleX,1.535,0,2.36,.07,2.54)
 box(p,green,jigX,1.302,0,2.44,.08,2.6)
 box(p,brass,jigX,1.345,0,2.31,.018,2.45)
 for(let x of [-2.78,2.78]){
  box(p,steel,x,2.89,-1.49,.135,3.3,.15)
  box(p,safety,x,4.55,-.65,.16,.14,1.85)
 }
 box(p,iron,0,4.53,-.51,5.75,.17,.23)
 const carriage=group(p);toolHead=group(carriage)
 box(toolHead,safety,0,0,0,.43,.29,.43)
 box(toolHead,iron,0,-.195,0,.25,.105,.24)
 toolHead.rod=box(carriage,steel,0,3,0,.09,1,.09)
 toolHead.slide=box(carriage,safety,0,4.6,0,.19,.17,2)
 toolHead.visible=toolHead.rod.visible=toolHead.slide.visible=false
 for(let x of [-2,1]){
  box(p,ink,x,1.45,-1.57,.98,.42,.38);for(let a of [-1,1])box(p,a===1?green:red,x+a*.25,1.71,-1.57,.16,.14,.16)
 }
 scaleDisplay=document.createElement('canvas');scaleDisplay.width=768;scaleDisplay.height=164
 readout=new T.CanvasTexture(scaleDisplay);readout.colorSpace=T.SRGBColorSpace;readout.generateMipmaps=false;readout.minFilter=T.LinearFilter
 put(p,new T.Mesh(new T.PlaneGeometry(2.78,.595),new T.MeshBasicMaterial({map:readout})),scaleX,1.05,1.845)
}
function buildAssemblyModel(k){
 const list=recipes[k].flatMap(([name,q,g],row)=>Array.from({length:q},(_,i)=>({row,name,ordinal:i+1,q,g})))
 let bodies='',locks=''
 const pieces=parts[k].children
 if(list.length!==pieces.length)throw Error('Recipe count')
 for(let [i,a] of list.entries()){
  const node=pieces[i];node.updateWorldMatrix(true,true)
  const bounds=new T.Box3().setFromObject(node),size=bounds.getSize(new V()),mid=bounds.getCenter(new V())
  a.offset=mid.sub(node.getWorldPosition(new V()))
  a.h=size.y/2
  a.target=node.position.clone().add(a.offset).add(new V(jigX,.10,0))
  a.mass=a.g*(1+(((i*31+k*17+7)%19)-9)*.002)/1000
  const xyz=a.target.toArray().map(z=>z/units).join(' ')
  const axes=['1 0 0','0 1 0','0 0 1']
  bodies+='<body name="unit'+i+'" pos="'+xyz+'">'
  for(let [axis,direction] of axes.entries()){
   let joint='j'+i+'a'+axis
   bodies+='<joint name="'+joint+'" type="slide" axis="'+direction+'"/>'
   locks+='<joint joint1="'+joint+'" '+(i?'joint2="j0a'+axis+'"':'')+' active="false" solref=".012 1" solimp=".999 .999 .001"/>'
  }
  bodies+='<geom name="part'+i+'" type="box" size="'+size.toArray().map(v=>Math.max(v/16,.001)).join(' ')+'" mass="'+a.mass+'" contype="1" conaffinity="0" solref=".012 1"/></body>'
 }
 const xml='<mujoco><option timestep=".005" gravity="0 -9.81 0" integrator="implicitfast"/><worldbody><geom name="pan" type="box" pos="-.1725 .02875 0" size=".1475 .01 .15875" contype="0" conaffinity="1" solref=".012 1"/><site name="surface" type="box" pos="-.1725 .03875 0" size=".148 .003 .16"/>'+bodies+'</worldbody><equality>'+locks+'</equality><sensor><touch name="loadcell" site="surface"/></sensor></mujoco>'
 return {m:M.MjModel.from_xml_string(xml),list}
}
function startAssembly(n){
 const k=(n-1)%4,{m,list}=modelsBench[k]??=buildAssemblyModel(k)
 const d=new M.MjData(m)
 // Only initialize poses here. All subsequent translations are MuJoCo results.
 for(let [i,a] of list.entries()){
  d.qpos.set([(scaleX-a.target.x)/units,(1.36-a.target.y)/units,(-1.95-i*2.6-a.target.z)/units],i*3)
 }
 bench={n,k,d,m,list,i:0,step:0,age:0,reading:0}
}
function stepAssembly(){
 if(benchFault)return
 if(F.read(9)!==1200){
  if(bench){bench.d.delete();bench=null}
  return
 }
 if(!bench)startAssembly(F.read(6)+1)
 const b=bench,{i,d,m,list,step}=b
 if(i===list.length)return
 let a=list[i],q=d.qpos,u=d.qvel,forces=d.qfrc_applied,eq=d.eq_active
 const duration=[145,95,0,110,165,126,0,0][step]
 let f=duration?Math.min(1,b.age/duration):1
 let w=f*f*(3-2*f)
 const high=2.19,rest=panY+a.h,plane=rest+.055
 const fromZ=-1.95-i*2.6
 let x=scaleX,y=high,z=0
 if(step===0){y=1.36;z=-1.95*(1-w)}
 if(step===1)y=1.36+(plane-1.36)*w
 if(step===2)y=rest
 if(step===3)y=rest+(high-rest)*w
 if(step>=4){let t=step===4?w:1;x+=(a.target.x-x)*t;z=a.target.z*t}
 if(step>=5)y=high+(a.target.y-high)*(step===5?w:1)
 const released=step===2||step===7
 forces.fill(0)
 // Gravity-balanced feed queue behind the pan.
 for(let j=i+1;j<list.length;j++){
  const future=list[j],idx=j*3
  forces[idx+1]=future.mass*9.81
  let zGoal=(-1.95-(j-i)*2.6+(step>=3?2.6:0)-future.target.z)/units
  forces[idx+2]=future.mass*Math.max(-25,Math.min(25,(zGoal-q[idx+2])*680-u[idx+2]*48))
 }
 const goal=[(x-a.target.x)/units,(y-a.target.y)/units,(z-a.target.z)/units]
 if(!released)for(let j=0;j<3;j++){
  let idx=i*3+j
  forces[idx]=a.mass*Math.max(-50,Math.min(50,(goal[j]-q[idx])*2250-u[idx]*89+(j===1?9.81:0)))
 }
 M.mj_step(m,d)
 const pos=i*3
 const speed=Math.hypot(u[pos],u[pos+1],u[pos+2])
 let error=Math.hypot(q[pos]-goal[0],q[pos+1]-goal[1],q[pos+2]-goal[2])
 const force=d.sensordata[0];b.reading=force*1000/9.81
 b.age++
 let next=false
 if(step===2||step===7){
  let fixed=true
  if(step===7)for(let j=0;j<pos+3;j++){
   error=Math.max(error,Math.abs(q[j]))
   if(!eq[j])fixed=false
  }
  next=F.bench_sample(i,step===7,force,speed,error,released,step===7&&fixed)
  if(next&&step===7){
   benchLog.push({gift:b.n,part:a.name,index:a.ordinal,nominal:a.g,measured:F.weigh_in(b.n,i),errorMm:error*1000})
   b.i++;b.step=0;b.age=0;return
  }
 }else if(step===6){
  if(error<.0006&&speed<.002&&b.age>=12){
   for(let j=0;j<3;j++)eq[pos+j]=1
   next=true
  }
 }else next=b.age>=duration&&error<.001&&speed<.017
 if(next){b.step++;b.age=0}
 else if(b.age>duration+310){benchFault=phases[step]+' failed · '+a.name+' '+a.ordinal;console.warn(benchFault,error,speed,b.reading)}
}
function liveStep(){
 if(!bench)return ''
 let a=bench.list[bench.i]
 if(!a)return 'Verified'
 return benchFault||phases[bench.step]+' · '+a.name+(a.q>1?' '+a.ordinal+'/'+a.q:'')+(bench.step===2?' · '+bench.reading.toFixed(2)+' g':'')
}
function drawAssembly(){
 for(let [k,o] of parts.entries()){
  o.visible=!!bench&&k===bench.k
  if(!o.visible)continue
  const {d,list,i,step}=bench
  let q=d.qpos
  o.children.forEach((node,j)=>{
   let a=list[j]
   node.visible=j<=i&&!(j===i&&step===0&&bench.age<2)
   if(!node.visible)return
   node.position.copy(a.target).sub(a.offset).add(new V(q[j*3],q[j*3+1],q[j*3+2]).multiplyScalar(units))
  })
 }
 const active=bench&&bench.i<bench.list.length
 toolHead.visible=toolHead.rod.visible=toolHead.slide.visible=!!active
 if(!active)return
 let {d,i,list,step}=bench,a=list[i],q=d.qpos
 let t=a.target.clone().add(new V(q[i*3],q[i*3+1],q[i*3+2]).multiplyScalar(units))
 let lift=step===2||step===7?.23*Math.min(1,bench.age/12):0
 let top=t.y+1.26+a.h+.25+lift
 toolHead.position.set(t.x,top,t.z)
 let length=Math.max(.01,4.55-top)
 toolHead.rod.position.set(t.x,top+length/2,t.z);toolHead.rod.scale.y=length
 toolHead.slide.position.set(t.x,4.55,(t.z-.51)/2);toolHead.slide.scale.z=Math.abs(t.z+.51)+.4
}
function conveyor(x,z,X,Z,y=.85,Yend=y){
 let a=new V(x,y,z),b=new V(X,Yend,Z),v=b.clone().sub(a)
 let o=group(workshopFloor,...a.clone().lerp(b,.5).toArray())
 o.rotation.order='YXZ';o.rotation.y=Math.atan2(v.x,v.z);o.rotation.x=-Math.atan2(v.y,Math.hypot(v.x,v.z))
 box(o,steel,0,-.17,0,1.98,.34,v.length())
 for(let s of [-1,1])box(o,brass,s*.97,.015,0,.09,.14,v.length())
 for(let i=.1;i<v.length();i+=.53)box(o,deck,0,0,i-v.length()/2,1.82,.05,.13)
 batch(o)
 for(let i=0;i<1;i+=.25){let pt=a.clone().lerp(b,i);box(workshopFloor,ink,pt.x,pt.y/2-.1,pt.z,.7,pt.y-.2,.48)}
}
const shopHands=[],toyBench=group(Y,-6,0,-30),packer=group(Y,1,0,-30),sleigh=group(Y,14,0,-30)
const movingToy=group(Y),toyKinds=[],parcels=[],pile=[],parts=[]
function buildShop(){
 const p=workshopFloor
 box(p,ice,0,-.91,-27,57,1.5,27.8);box(p,snow,0,-.09,-27,57,.19,27.8)
 box(p,0x8da6aa,0,.033,-17,48,.06,7)
 box(p,0xb27a4e,-5,.065,-30,18,.125,14)
 for(let k=-13;k<=3;k++)box(p,0x936542,k,.132,-30,.027,.01,13.9)
 for(let n=0;n<5;n++)pine(-24+n%2*3,-24-n*2.9,3.5+rand()*3)
 for(let x of [-12,-9,-6,-3,0,3]){
 box(p,green,x,.95,-36,2.9,1.67,1.35)
 box(p,wood,x,1.84,-36,3,.18,1.45)
 for(let s of [-1,1]){
 box(p,white,x+s*.66,.96,-35.3,1.19,1.45,.1)
 box(p,brass,x+s*.28,1.06,-35.2,.11,.27,.08)}
 tube(p,ribbon[Math.abs(x)%4],x,2.4,-36,.46,.96)
 for(let y of [2,2.87])tube(p,ink,x,y,-36,.56,.09)}
 for(let x=-26;x<=26;x+=4)pine(x,-39,3+rand()*4)
 for(let x of [-26,26])for(let z of [-17,-23,-29,-34])pine(x,z,4+rand()*3)
 for(let j=0;j<3;j++){
 let x=(j-1)*16,end=-6+(j-1)*1.65,store=mark(group(Y,x,0,-16),['Timber store','Textile store','Copper store'][j],'store')
 conveyor(x,-9.5,x,-16);conveyor(x,-18,end,-29)
 for(let side of [-1,1]){
 let rx=3.38*side
 for(let dx of [-1.98,1.98])for(let dz of [-1,1])box(store,ink,rx+dx,1.77,dz,.15,3.51,.15)
 for(let level=0;level<3;level++)box(store,brass,rx,.29+level*1.27,0,4.2,.155,2.28)
 }
 box(store,steel,0,.46,0,2.64,.81,3.84)
 label(store,['LUMBER   /   BOARDS','WOOL   /   FELT','COPPER   /   WIRE'][j],0,4.3,-2,7.2)
 let racks=[]
 for(let k=0;k<12;k++){
 let o=pallet(j+(k>=6?3:0));o.scale.setScalar(.94);store.add(o)
 o.position.set((k<6?-3.38:3.38)+(k%2?1:-1),.85+Math.floor(k%6/2)*1.27,0);racks.push(o)}
 let intake=[pallet(j),pallet(j+3)],feed=pallet(j+3)
 for(let o of [...intake,feed])Y.add(o)
 feed.scale.setScalar(.87)
 stores.push({racks,intake,feed,x,end})
 Object.assign(tag(elf(p,x-1.62,.08,-18.6,green),['Orla · Timber','Kit · Textiles','Lumi · Copper'][j],null,'elf'),{job:'Stores',station:j,inside:true}).obj.rotation.y=2.33
 }
 mark(toyBench,'Toy assembly','bench');mark(packer,'Wrapping station','bench');mark(sleigh,'Santa’s sleigh','sleigh')
 box(toyBench,green,0,.59,0,5.7,.9,3.45);box(toyBench,0xedc689,0,1.13,0,5.94,.24,3.64)
 box(packer,red,0,.58,0,3.9,.91,3.5);box(packer,cream,0,1.145,0,4.08,.21,3.62)
 for(let a of [-1,1]){box(packer,green,0,2.12,a*1.38,.32,1.95,.24);box(packer,brass,0,2.6,a*1.38,.47,.14,.43)}
 tube(packer,red,0,3.11,0,.33,3.1,'z')
 conveyor(-3,-30,-1,-30,1.23);conveyor(3,-30,12,-30,1.24,3.75)
 setupBench();installMonitor();label(packer,'GIFT WRAP',0,5,-3.6,4.9);label(sleigh,'SANTA’S SLEIGH',0,6,-3,7)
 for(let x of [-8,-5,1]){
 if(x!==1)box(p,steel,x,.27,-32.42,1.34,.54,1.12)
 let e=elf(p,x,x===1?.14:.54,-32.3,x===1?red:x===-5?0x13596c:green,'bench');e.scale.setScalar(1.37)
 Object.assign(tag(e,x===-8?'Pia · Scale':x===-5?'Finn · Assembly':'Wren · Wrapping',null,'elf'),{inside:true,job:x===-8?'Scale':x===-5?'Assembly':'Wrapping'})
 shopHands.push(...e.hands)
 }
 for(let k=0;k<4;k++){toyKinds.push(toy(movingToy,k));let partial=toy(toyBench,k);partial.position.y=1.26;parts.push(partial);parcels.push(wrapped(movingToy,0,0,0,k))}
 mark(movingToy,'Current gift','gift')
 box(sleigh,red,0,1.36,0,7.8,.6,3.8);box(sleigh,0x7e182d,-.28,1.75,0,6.85,.48,3.56)
 for(let s of [-1,1]){
 let z=s*1.88
 box(sleigh,red,-.18,2.05,z,7.2,1.38,.29)
 box(sleigh,brass,-.18,2.78,z,7.35,.16,.34)
 box(sleigh,red,-3.47,2.56,z,.98,2.14,.35).rotation.z=.2
 box(sleigh,brass,-3.65,3.65,z,1.23,.16,.41).rotation.z=.2
 for(let dx of [-2.5,2.6])box(sleigh,brass,dx,.74,z,.23,1.07,.22).rotation.z=-.32
 const curve=new T.CatmullRomCurve3([[-4.35,.56],[-3.52,.25],[3.82,.25],[5.1,.79],[5.45,1.68],[5.08,2.05],[4.75,1.77]].map(([a,b])=>new V(a,b,z)))
 put(sleigh,new T.Mesh(new T.TubeGeometry(curve,38,.139,8,false),mats[brass]),0,0,0)
 for(let x of [-2,-.9,.2,1.3])box(sleigh,gold,x,2,z*1.09,.4,.4,.09).rotation.z=.785
 }
 box(sleigh,red,3.74,2.06,0,.37,1.93,3.9).rotation.z=-.34
 box(sleigh,brass,4.05,3,0,.3,.16,4)
 const santa=group(sleigh,2.32,1.99,0);santa.rotation.y=-.23;santa.scale.setScalar(2.22)
 Object.assign(tag(santa,'Santa Claus',null,'santa'),{inside:true})
 makeSuit(santa,suitRed,true)
 for(let s of [-1,1]){
  const sleeve=mittenSleeve(santa,suitRed,s*.363,.76,0)
  sleeve.rotation.x=1.06;sleeve.rotation.y=-s*.08
  const {lathe,finish}=facets()
  lathe(suitDark,[[0,.138,.205,0,.054],[.134,.142,.218,0,.056],[.24,.106,.131],[.415,.1,.109]])
  lathe(0x432e29,[[.158,.134,.189,0,.048],[.194,.129,.18,0,.044]])
  finish(santa,.152*s,0,0)
 }
 weldSuit(santa,[...santa.children])
 for(let i=0;i<8;i++)pile.push(wrapped(sleigh,-2.45+1.47*(i%3),1.99+1.1*Math.floor(i/6),i%6<3?-.75:.75,i))
 for(let o of [p,sleigh,toyBench,packer,...templates])if(o)batch(o)
}
function paintShop(){
 let run=assembly/1200
 for(let [j,s] of stores.entries()){
 let t=F.read(19+j),type=F.read(22+j)
 s.intake.forEach((o,k)=>{o.visible=t>0&&k===(type>=3?1:0);o.position.set(s.x,1.38,-9.5-6.5*t/801)})
 s.racks.forEach((o,k)=>o.visible=stock[j+(k>=6?3:0)]>k%6)
 s.feed.visible=run>0&&run<1
 if(s.feed.visible)s.feed.position.set(s.x+(s.end-s.x)*run,1.29,-18-11*run)
 }
 drawAssembly()
 for(let o of [toyBench,packer,sleigh,...all.filter(a=>a.type==='store').map(a=>a.obj)])for(let node of o.children)if(node.isSprite)node.visible=!focus
 let age=made?(shopTime-gifts[made-1].born)/200:-1
 let showing=age>=0&&age<10
 movingToy.visible=showing
 if(showing){
 let k=(made-1)%4
 toyKinds.forEach((o,i)=>o.visible=i===k&&age<4)
 parcels.forEach((o,i)=>{o.visible=i===k&&age>=3
 o.scale.setScalar(1.15)
 o.children.forEach((ch,j)=>{ch.visible=age>=3+j*.14})
 })
 let f=Math.max(0,(age-4)/6)
 movingToy.position.set(age<4?-4.8+5.8*Math.min(1,age/3):1+12*f,1.26+.10*Math.max(0,1-age)+Math.max(0,(f-.15)*3.04),-30)
 movingToy.userData.item.title=gifts[made-1].id+' · '+toyNames[k]
 }
 if(!showing&&focus?.obj===movingToy)follow(sleigh.userData.item)
 pile.forEach((o,i)=>o.visible=i<loaded)
 shopHands.forEach((o,i)=>{
  let operator=i<2?bench&&bench.step<=2:bench&&bench.step>=3
  o.rotation.x=i<4?(operator?-.012+.09*Math.sin(shopTime*.042+i):.36):(showing&&age<4?-.19+.48*Math.sin(shopTime*.03+i):.45)
 })
}
function setShop(){
 view(false);workshop=true;$('yard').classList.remove('on');$('shop').classList.add('on');reset();sync()
}
$('shop').onclick=setShop
function giftPanel(){
 if(!$('giftSearch')){
 $('panel').innerHTML='<button class="on" onclick="showCargo()">Cargo</button><button onclick="panels=\'routes\';updatePanel()">Supply</button><button onclick="$(\'panel\').hidden=true">✕</button><h3>Santa’s manifest</h3><input id=giftSearch placeholder="Search name, address, toy or ID" aria-label="Search gifts"><div id=giftRows></div>'
 $('panel').dataset.html='';$('giftSearch').value=query
 $('giftSearch').oninput=e=>{query=e.target.value;giftPage=0;giftPanel()}
 }
 let list=gifts.filter(g=>[g.name,g.address,g.toy,g.id].join(' ').toLowerCase().includes(query.trim().toLowerCase())).reverse()
 const max=Math.max(0,Math.ceil(list.length/8)-1)
 giftPage=Math.min(giftPage,max)
 let html='<p>'+loaded+' aboard · Unlimited capacity<br>All recipients and addresses are fictional.</p><button onclick="exportList()">Save CSV</button><button onclick="giftPage=Math.max(0,giftPage-1);giftPanel()">‹</button>'+(giftPage+1)+' / '+(max+1)+'<button onclick="giftPage++;giftPanel()">›</button>'
 if(!list.length)html+='<p>'+(gifts.length?'No matching gifts.':'Waiting for boards, felt and wire from the terminal.')+'</p>'
 for(let g of list.slice(giftPage*8,giftPage*8+8)){
 html+='<div class="parcel"><small>'+g.id+' · '+['Wrapping','On belt','Aboard'][F.gift(g.n,4)]+'</small><b>'+g.toy+'</b><br>'+g.name+'<br>'+g.address+'<p>'+g.containers.join(' / ')+'</p></div>'
 }
 if($('giftRows').dataset.value!==html){$('giftRows').innerHTML=html;$('giftRows').dataset.value=html}
}
function showCargo(){panels='freight';updatePanel()}
function openGifts(){toggleOrder(false);panels='gifts';$('panel').hidden=false;giftPanel()}
function exportList(){
 let rows=[['Gift ID','Toy','Fictional recipient','Fictional address','Status','Wood pallet','Textile pallet','Metal pallet','Containers']]
 for(let g of gifts)rows.push([g.id,g.toy,g.name,g.address,['Wrapping','On belt','Aboard'][F.gift(g.n,4)],...g.loads,g.containers.join(' / ')])
 let url=URL.createObjectURL(new Blob([rows.map(r=>r.map(v=>'"'+v+'"').join(',')).join('\r\n')],{type:'text/csv'}))
 let a=document.createElement('a');a.href=url;a.download='Santa-Gift-Manifest.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),3000)
}

const screenFace=document.createElement('canvas'),photos=[]
screenFace.width=900;screenFace.height=508;screenFace.getContext("2d").scale(900/1440,508/812)
const screenMap=new T.CanvasTexture(screenFace)
screenMap.colorSpace=T.SRGBColorSpace
screenMap.anisotropy=1
let ticket=null,screenKey='',monitor
function installMonitor(){
 // Draw the real toys offscreen without resizing or reading back the GPU buffer.
 const scene=new T.Scene(),cam=new T.OrthographicCamera(-1.64,1.64,1.4,-1.4,.1,50)
 const key=new T.DirectionalLight(0xfff0df,2.2);key.position.set(4,7,4)
 scene.add(key,new T.HemisphereLight(0xffffff,0xa7cded,1.9))
 scene.background=new T.Color(0x143953)
 cam.position.set(3.4,2.9,6);cam.lookAt(0,0,0)
 const preview=new WorkshopRaster(T)
 for(let k=0;k<4;k++){
  const mesh=toy(scene,k)
  mesh.position.sub(new T.Box3().setFromObject(mesh).getCenter(new V()))
  scene.updateMatrixWorld();cam.updateMatrixWorld()
  const photo=document.createElement('canvas');photo.width=492;photo.height=420
  preview.render(scene,cam,photo);photos.push(photo);scene.remove(mesh)
 }

 monitor=mark(group(Y,-6.3,6.35,-34.6),'Order screen','monitor')
 for(let s of [-1,1]){
  box(monitor,ink,4.42*s,-3.14,0,.25,6.3,.36)
  box(monitor,brass,4.42*s,-5.94,0,.53,.55,.68)
 }
 const frame=group(monitor);frame.rotation.x=-.29
 box(frame,ink,0,0,0,11.64,6.73,.45)
 box(frame,brass,0,0,.235,11.37,6.45,.055)
 put(frame,new T.Mesh(new T.PlaneGeometry(11.2,6.316),new T.MeshBasicMaterial({map:screenMap})),0,0,.27)
}
function currentTicket(){
 const onBench=assembly>=1200
 const finishing=made>0&&shopTime-gifts[made-1].born<800&&!onBench
 const n=finishing?made:made+1
 const gift=finishing?gifts[n-1]:giftRecord(n)
 const stage=finishing?'Wrapping':onBench?'Assembling':assembly?'Materials en route':F.read(13)?'Awaiting materials':'Next order'
 const k=(n-1)%4,rows=recipes[k]
 return {...gift,k,stage,rows,total:rows.reduce((sum,[,qty,g])=>sum+qty*g,0)}
}
function updateTicket(){
 const data=currentTicket(),live=bench&&data.n===bench.n?bench:null
 const part=live?.list[live.i],measured=live?.step===2?live.reading:0
 const masses=recipes[data.k].flatMap(row=>Array(row[1]).fill(0)).map((_,i)=>F.weigh_in(data.n,i))
 const total=masses.reduce((a,b)=>a+b,0),count=masses.filter(Boolean).length
 const msg=live?liveStep()+'  ·  '+count+'/'+masses.length+' weighed':count?'Verified · '+count+' pieces':'Waiting for components'
 const key=data.id+data.stage+msg
 if(key===screenKey)return
 screenKey=key;ticket={...data,masses}
 let ix=0
 const totals=data.rows.map(([,q,w])=>{let sub=masses.slice(ix,ix+q);ix+=q;return sub.every(Boolean)?sub.reduce((a,b)=>a+b,0).toFixed(2):null})
 const display=scaleDisplay.getContext('2d')
 display.fillStyle='#072633';display.fillRect(0,0,768,164)
 display.fillStyle='#88ffba';display.font='bold 59px monospace';display.textAlign='center'
 display.fillText(benchFault?'HOLD':live?.step===2?measured.toFixed(2)+' g':live&&masses[live.i]?masses[live.i].toFixed(2)+' g':'0.00 g',384,76,730)
 display.fillStyle='#ffda81';display.font='bold 40px Arial';display.fillText(part?part.name.toUpperCase()+'  '+part.ordinal+'/'+part.q:'SCALE READY',384,135,730)
 readout.needsUpdate=true
 const ctx=screenFace.getContext('2d'),light='#f5fafc',muted='#a7cddd',accent='#ffdb8b'
 function rect(x,y,w,h,color){ctx.fillStyle=color;ctx.fillRect(x,y,w,h)}
 function text(str,x,y,size,color=light,align='left',max=740){
  ctx.textAlign=align;ctx.font='bold '+size+'px Arial';ctx.fillStyle=color;ctx.fillText(str,x,y,max)
 }
 rect(0,0,1440,812,'#091e30');rect(0,0,1440,95,'#0c524e')
 text('✳   TOY WORKSHOP',38,63,42);text(data.id,585,62,39,accent,'center')
 text(data.stage.toUpperCase(),1397,62,37,light,'right')
 rect(32,125,558,647,'#143953')
 ctx.drawImage(photos[data.k],65,262,492,420)
 text('MADE FOR',65,188,30,muted);text(data.name,65,251,54,light,'left',490)
 text(data.toy,311,731,46,accent,'center',512)
 const columns=[634,1022,1200,1397]
 ;['COMPONENT','QTY','EACH','TOTAL'].forEach((s,j)=>text(s,columns[j],166,30,muted,j?'right':'left'))
 data.rows.forEach(([name,q,w],i)=>{
  let y=225+57*i
  if(part?.row===i)rect(619,y-41,793,56,'#645330');else if(i%2===0)rect(619,y-41,793,56,'#102f46')
  text(name,634,y,36);text(q,1022,y,35,light,'right');text(w+' g',1200,y,35,light,'right');text((totals[i]??q*w)+' g',1397,y,32,totals[i]?'#87e5ce':light,'right')
 })
 rect(624,655,774,3,'#477180')
 text('Weighed / target',634,716,40,light);text(total.toFixed(2)+' / '+data.total+' g',1397,717,43,accent,'right')
 text(msg,634,772,32,muted,'left',767)
 screenMap.needsUpdate=true
 $('orderName').textContent=data.name;$('orderToy').textContent=data.toy
 $('orderStage').textContent=data.id+'  ·  '+data.stage
 $('orderPhoto').replaceChildren(photos[data.k])
 $('orderRows').innerHTML=data.rows.map(([name,q,w],i)=>'<tr class="'+(part?.row===i?'currentPart ':'')+(totals[i]?'verified':'')+'"><td>'+name+'</td><td>'+q+'</td><td>'+w+' g</td><td>'+(totals[i]??q*w)+' g</td></tr>').join('')
 $('orderWeight').textContent=(count===masses.length?total.toFixed(2):data.total)+' g'
 $('scaleLine').textContent=msg
}
function toggleOrder(open){
 if(open&&!workshop)setShop()
 $('orderCard').hidden=!open
 $('orderButton').setAttribute('aria-expanded',String(open))
 if(open){$('panel').hidden=true;updateTicket()}
}
$('orderButton').onclick=()=>toggleOrder($('orderCard').hidden)
$('orderClose').onclick=()=>toggleOrder(false)
window.addEventListener('keydown',event=>{if(event.key==='Escape')toggleOrder(false)})

// Circular speed picker with pointer, keyboard and scroll controls.
const rates=[.25,.5,1,2,4,8,16,32]
let rateIdx=rates.indexOf(rate),gesture=null
function carousel(delta=0){
 rateIdx=(rateIdx+delta+rates.length)%rates.length;rate=rates[rateIdx]
 const reel=$('reel')
 reel.innerHTML=[-1,0,1].map(d=>'<span>'+rates[(rateIdx+d+rates.length)%rates.length]+'×</span>').join('')
 reel.animate([{transform:'translateX('+Math.sign(delta)*28+'px)'},{transform:'translateX(0)'}],{duration:160})
 $('speed').setAttribute('aria-valuenow',rateIdx+1)
 $('speed').setAttribute('aria-valuetext',rate+' times normal speed')
}
$('slower').onclick=()=>carousel(-1);$('faster').onclick=()=>carousel(1)
$('speed').onpointerdown=e=>{gesture=e.clientX;$('speed').setPointerCapture(e.pointerId)}
$('speed').onpointerup=e=>{
 if(gesture===null)return
 let dx=e.clientX-gesture;gesture=null
 if(Math.abs(dx)>10)carousel(dx<0?1:-1)
 else carousel(e.clientX<$('speed').getBoundingClientRect().left+28?-1:1)
}
$('speed').onpointercancel=()=>gesture=null
$('speed').onkeydown=e=>{
 if(['ArrowLeft','ArrowDown','ArrowRight','ArrowUp','Enter',' '].includes(e.key)){
  e.preventDefault();carousel(['ArrowLeft','ArrowDown'].includes(e.key)?-1:1)
 }
}
$('speed').onwheel=e=>{e.preventDefault();carousel((e.deltaY||e.deltaX)>0?-1:1)}
carousel()
function fullState(){
 const on=!!(document.fullscreenElement||document.webkitFullscreenElement||document.body.classList.contains('wide'))
 $('full').setAttribute('aria-pressed',String(on));$('full').title=on?'Exit fullscreen':'Fullscreen'
 $('full').setAttribute('aria-label',$('full').title);$('full').textContent=on?'⤡':'⛶'
 requestAnimationFrame(()=>window.onresize())
}
async function toggleFull(){
 const root=document.documentElement
 if(document.body.classList.contains('wide'))document.body.classList.remove('wide')
 else if(document.fullscreenElement||document.webkitFullscreenElement)await (document.exitFullscreen||document.webkitExitFullscreen).call(document)
 else try{await (root.requestFullscreen||root.webkitRequestFullscreen).call(root)}
 catch{document.body.classList.add('wide')}
 fullState()
}
$('full').onclick=toggleFull;document.addEventListener('fullscreenchange',fullState)
document.addEventListener('webkitfullscreenchange',fullState)
window.addEventListener('keydown',e=>{
 if(e.target.matches('input,textarea')||e.repeat||e.ctrlKey||e.altKey||e.metaKey)return
 if(e.key==='Escape'&&document.body.classList.contains('wide'))toggleFull()
 if(e.key.toLowerCase()==='f')toggleFull()
})
$('benchView').onclick=()=>follow(toyBench.userData.item)

async function init(){
 async function binary(path){
  const response=await fetch(path)
  if(!response.ok)throw Error('Could not load '+path+' ('+response.status+')')
  return response.arrayBuffer()
 }
 F=(await WebAssembly.instantiate(await binary('santa/formarust.wasm'))).instance.exports
 M=await loadMujoco({wasmBinary:new Uint8Array(await binary('santa/mujoco.wasm'))})
 recipes=labels.map((row,k)=>row.map((name,j)=>[name,F.spec(k,j,0),F.spec(k,j,1)]));xml=`<mujoco model="polar lift">
<option gravity="0 -9.81 0" timestep="0.005" integrator="implicitfast" cone="elliptic"/>
<default><geom type="box" friction="1.1 0.01 0.002" solref=".012 1" condim="4"/></default>
<worldbody>
<geom name="floor" pos="0 -.1 4" size="2 .1 8.25"/>
<geom name="deck" pos="0 .08 19.55" size="2.65 .1 7"/>
<geom name="railL" pos="-.61 .415 14.4" size=".12 .235 .76"/>
<geom name="railR" pos=".61 .415 14.4" size=".12 .235 .76"/>
<geom name="standL" pos="-.61 .325 -3.3" size=".12 .325 .76"/>
<geom name="standR" pos=".61 .325 -3.3" size=".12 .325 .76"/>
<geom name="rest00" pos="-0.61 .415 16.5" size=".12 .235 .76"/>
<geom name="rest01" pos="0.61 .415 16.5" size=".12 .235 .76"/>
<geom name="rest10" pos="-0.61 .415 18.6" size=".12 .235 .76"/>
<geom name="rest11" pos="0.61 .415 18.6" size=".12 .235 .76"/>
<body name="carrier" pos="0 0 0">
<joint name="track" type="slide" axis="0 0 1"/>
<geom pos="1.18 .39 0" size=".315 .17 .65" mass="780"/>
<body name="fork">
<joint name="lift" type="slide" axis="0 1 0"/>
<geom name="blade" size=".4 .08 .68" mass="105"/>
<site name="liftpad" type="box" pos="0 .08 0" size=".41 .03 .7"/>
</body>
<body name="operator" pos="1.18 .56 0">
<joint name="balance" type="hinge" axis="1 0 0" stiffness="510" damping="90" range="-12 12"/>
<geom name="coat" pos="0 .48 0" size=".25 .39 .22" mass="21"/>
<geom name="head" pos="0 .95 0" type="sphere" size=".27" mass="4"/>
</body></body>
<body name="load" pos="0 1.154 14.4">
<freejoint/><geom name="pallet" size=".78 .5 .65" mass="24"/>
</body>
<site name="receiver" type="box" pos="0 .65 -3.3" size=".8 .03 .78"/>
</worldbody>
<actuator>
<position joint="track" kp="39000" kv="12500" forcerange="-8500 8500"/>
<position joint="lift" kp="195000" kv="24600" forcerange="-14900 14900"/>
</actuator>
<sensor><touch name="liftforce" site="liftpad"/><touch name="dockforce" site="receiver"/></sensor>
</mujoco>
`;hinges=doorPlant();buildPort();buildShop()
 for(let l of lanes){
 attendants(l);l.doorData=new M.MjData(hinges)
 l.doorView=mark(group(Y,l.x,.72,l.j===2?12.97:12.405),'Door cam '+(l.j+1),'doors',l)
 }
 for(let n=0;n<24;n++)boxes.push(makeContainer(n));for(let root of [port,Y,ship,...boxes.map(c=>c.shell),...lanes.map(l=>l.h)])batch(root);run=sail()
 for(let i=0;i<2200;i++){
  tick()
  if(i%250===249)await new Promise(resolve=>setTimeout(resolve,0))
 }
 sync();render();$('loading').remove();requestAnimationFrame(frame)
}
init().catch(e=>{$('loading').textContent=String(e);console.error(e)})
