// The distant sky follows the camera in translation. Close asteroids move in the local frame.
(function (L, T) {
  'use strict';
  if (!T) return;
  const { cos, sin, PI, floor, abs, hypot, min, max } = Math;
  const tau = PI * 2;
  const mix = (a, b, t) => a + (b - a) * t;
  const fade = v => v * v * (3 - 2 * v);
  const clamp = x => max(0, min(1, x));
  function random(seed) {
    return () => ((seed = Math.imul(1664525, seed) + 1013904223 | 0) >>> 0) / 4294967296;
  }
  const rng = random(27183);
  const field = Float32Array.from({ length: 65536 }, () => rng() * 2 - 1);
  function noise(x, y, period = 256) {
    const ix = floor(x), iy = floor(y);
    const fx = fade(x - ix), fy = fade(y - iy);
    const a = ix & (period - 1), b = ix + 1 & (period - 1);
    const c = (iy & (period - 1)) << 8, d = (iy + 1 & (period - 1)) << 8;
    return mix(mix(field[a + c], field[b + c], fx), mix(field[a + d], field[b + d], fx), fy);
  }
  function texture(w, h, draw) {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    draw(canvas.getContext('2d'), w, h);
    const tex = new T.CanvasTexture(canvas);
    tex.colorSpace = T.SRGBColorSpace;
    return tex;
  }
  let glowMap;
  function glow() {
    return glowMap ||= texture(128, 128, ctx => {
      const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
      gradient.addColorStop(0, '#fff');
      gradient.addColorStop(.13, '#ffffffaa');
      gradient.addColorStop(.33, '#ffffff3e');
      gradient.addColorStop(.65, '#ffffff0f');
      gradient.addColorStop(1, '#ffffff00');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, 128, 128);
    });
  }
  // Broad soft sources for the metal, a black sky and a cool rim.
  function reflections() {
    const tex = texture(512, 256, (ctx, w, h) => {
      const sky = ctx.createLinearGradient(0, 0, 0, h);
      for (const [t, col] of [[0, '#747a83'], [.22, '#b1c5da'], [.46, '#1a2026'],
        [.54, '#a4a2a0'], [.69, '#777575'], [1, '#27282a']]) sky.addColorStop(t, col);
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#fff';
      ctx.fillRect(20, 20, 92, 86);
      ctx.fillRect(195, 7, 163, 52);
      ctx.fillRect(389, 68, 21, 79);
      ctx.fillRect(220, 111, 158, 4);
      ctx.fillStyle = '#05080c';
      ctx.fillRect(99, 87, 102, 63);
      ctx.fillRect(216, 146, 120, 54);
    });
    tex.mapping = T.EquirectangularReflectionMapping;
    return tex;
  }


  // Project a tilted ring and its shadow onto a shaded gas giant.
  function giant() {
    const n = 1200;
    return texture(n, n, ctx => {
      const image = ctx.createImageData(n, n), data = image.data;
      const tilt = .291, width = .223;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const a = (i - n / 2) / 241, b = (n / 2 - j) / 241;
        const x = a * cos(tilt) + b * sin(tilt), y = b * cos(tilt) - a * sin(tilt);
        const r = Math.sqrt(x*x+y*y), rr = Math.sqrt(x*x+y*y/(width*width));
        if (r > 1.72 && rr > 2.37) continue;
        const pixel = 4 * (j*n + i);
        const z = Math.sqrt(max(0,1-r*r));
        const lit = clamp(.79*x+.48*y+.055-.39*z);
        const halo = Math.exp(-abs(r-1)*13)*(.18+lit);
        let red=60, green=152, blue=244, alpha=halo*.9;
        if (r<=1) {
          const lat = Math.asin(clamp((y*.975 + z*width + 1)/2)*2-1);
          const lon = Math.atan2(x,z+.001);
          const turbulence = noise(3*lon,11*lat)*.054 + noise(9*lon,24*lat)*.021 + noise(lon*29,lat*60)*.006;
          const q = lat + turbulence;
          const bands = .5 + .36*noise(q*9,4) + .14*noise(lon,41*q) +
            .098*noise(213*q,3*lon) + .048*noise(485*q,lon*5);
          const sand = clamp((bands-.43)*3.1);
          const sun = Math.pow(lit,.72) * (lat < -.23 && lat > -.54 && x>0 ? .47:1.);
          const rim = (1-z)**2.6*(.1+lit);
          const glint = halo * (1-z)**2;
          red = 6 + (68+sand*129+bands*55)*sun + 70*rim+105*glint;
          green = 14 + (128+sand*57+bands*52)*sun + 127*rim+148*glint;
          blue = 31 + (199-sand*44+bands*47)*sun + 191*rim+171*glint;
          alpha=1;
        }
        if (rr>1.28 && rr<2.36 && (r>1 || y<0)) {
          const dust = noise(rr*177,1)*.22+noise(rr*45,3)*.18+noise(rr*417,17)*.22;
          const density = rr<1.57 ? .21 : rr<1.99 ? .91 : rr<2.035 ? .06 : rr<2.23 ? .62 : .14;
          const opacity = clamp(density+dust)*clamp((2.36-rr)*18)*clamp((rr-1.28)*12);
          const shadow = (x<-.1 && y>0 && y<.095 - .044*x) ? .24:1;
          const k = opacity + alpha*(1-opacity);
          const blend = col => mix(col,shadow*(201 + dust*117),opacity/max(.001,k));
          red=blend(red)+opacity*19; green=blend(green)+opacity*6; blue=blend(blue)-opacity*5; alpha=k;
        }
        data[pixel]=red; data[pixel+1]=green; data[pixel+2]=blue; data[pixel+3]=clamp(alpha)*255;
      }
      ctx.putImageData(image,0,0);
    });
  }

  function cloudMap() {
    return texture(1536,768,(ctx,w,h)=>{
      const grid=ctx.createImageData(w,h), pixels=grid.data, r=random(887);
      for (let j=0;j<h;j++) for (let i=0;i<w;i++) {
        const q=i/w, x=q*8, y=(j/h-.5)*5.1+.36*sin(q*tau*3)-.24;
        const twist = noise(x*2,y*3)*.35;
        let f=0;
        for(let k=1;k<=32;k*=2) f+=noise(x*k+twist*k, y*3*k+twist*k,8*k)/Math.sqrt(k);
        const spread=Math.exp(-abs(y+twist)*2.05);
        const spot=spread*clamp(f*.45+.37)**1.6;
        const warm=.5+.5*cos(2*tau*q+1.1);
        const grain=r()*1.4;
        const m=(w*j+i)*4;
        pixels[m]=2+3*spread+spot*(20+warm*47)+grain;
        pixels[m+1]=5+6*spread+spot*(45-warm*17)+grain;
        pixels[m+2]=14+13*spread+spot*(76+warm*11)+grain;
        pixels[m+3]=255;
      }
      ctx.putImageData(grid,0,0);
    });
  }
  function space(scene) {
    const dome = new T.Mesh(new T.SphereGeometry(404,64,32),
      new T.MeshBasicMaterial({map:cloudMap(),side:T.DoubleSide,depthWrite:false,toneMapped:false,fog:false}));
    dome.renderOrder=-10;
    scene.add(dome);
    const next=random(4524);
    const stars=new T.Group();
    scene.add(stars);
    const skyLayers=[];
    for (const [size,count] of [[.86,25400],[1.64,3900],[2.5,499]]) {
      const vertices=[],sphere=[],colors=[];
      for(let i=0;i<count;i++) {
        const a=next()*tau, el=(next()-.5)*2.8, r=cos(el)*361;
        vertices.push(r*sin(a),361*sin(el),r*cos(a));
        // Equal solid angles keep the polar caps populated during vertical flight.
        const y=el/1.4, radius=361*Math.sqrt(1-y*y);
        sphere.push(radius*sin(a),361*y,radius*cos(a));
        const v=next()**3*.76+.074;
        colors.push(v*(next()*.61+.47),v*(.72+next()*.31),v);
      }
      const g=new T.BufferGeometry();
      g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
      g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
      const points=new T.Points(g,new T.PointsMaterial({size,vertexColors:true,sizeAttenuation:false,
        fog:false,toneMapped:false,transparent:true,blending:T.AdditiveBlending,depthWrite:false}));
      skyLayers.push({g,showcase:g.attributes.position,flight:new T.Float32BufferAttribute(sphere,3)});
      points.renderOrder=-8; stars.add(points);
    }
    const planet=new T.Sprite(new T.SpriteMaterial({map:giant(),fog:false,toneMapped:false,depthWrite:false}));
    planet.renderOrder=-7;
    scene.add(planet);
    const north = new T.Vector3(), inverse = scene.quaternion.clone();
    let flying=false;
    return (cam,game,mobile,blend=0)=>{
      if(flying!==game){
        for(const layer of skyLayers)layer.g.setAttribute('position',game?layer.flight:layer.showcase);
        flying=game;
      }
      dome.position.copy(cam.position);
      stars.position.copy(cam.position);
      const az=(game?PI:0)+.416+.314*(1-.33*mobile);
      const el=.001+.179*mobile;
      planet.position.set(-sin(az)*cos(el),sin(el),-cos(az)*cos(el)).multiplyScalar(268).add(cam.position);
      // A billboard otherwise stays upright when the pilot rolls.
      north.set(0,1,0).applyQuaternion(inverse.copy(cam.quaternion).invert());
      planet.material.rotation = game ? Math.atan2(-north.x,north.y) : 0;
      planet.scale.setScalar(game ? mix(174,127+mobile*45,blend) : 127+mobile*45);
    };
  }
  Object.assign(L,{giant,space,reflections,glow,noise,texture,random});
})(window.Lunar,window.Cell3D);
