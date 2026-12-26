// Keep pointer capture on a stable parent when the drawing surface changes.
function createWorkshopRenderer(T) {
  const host = document.createElement('div')
  host.style.touchAction = 'none'
  const status = document.documentElement.dataset
  let surface = document.createElement('canvas'), gpu, cpu
  let width = 1, height = 1, ratio = 1, scale = 1

  // A killed renderer cannot dispatch contextlost. On a prompt reload, give
  // that tab one CPU start. Normal navigation and stable starts clear the flag.
  const key = 'polar-freight-gpu-start'
  let retry = false, frames = 0
  function clearStart() {
    try { sessionStorage.removeItem(key) } catch {}
  }
  try {
    retry = Date.now() - Number(sessionStorage.getItem(key)) < 120000
    sessionStorage.setItem(key, String(Date.now()))
    window.addEventListener('pagehide', clearStart, {once:true})
  } catch {} // Storage may be disabled in an embedded browser.

  function resize() {
    // Bound both the depth buffer and color attachment on high-DPI displays.
    scale = Math.min(ratio, cpu ? 1 : 1.6, Math.sqrt((cpu ? 850000 : 2200000)/(width*height)))
    const w = Math.max(1, Math.round(width*scale)), h = Math.max(1, Math.round(height*scale))
    if (w === surface.width && h === surface.height) return
    if (gpu) {
      try { gpu.setSize(w,h,false); return }
      catch { software('resize'); return }
    }
    surface.width = w
    surface.height = h
  }

  function software(reason) {
    if (cpu) return
    clearStart()
    cpu = new WorkshopRaster(T)
    const old = gpu
    gpu = null
    surface = document.createElement('canvas')
    surface.style.cssText = 'width:100vw;height:100vh'
    host.replaceChildren(surface)
    status.renderer = 'canvas'
    status.fallback = reason
    resize()
    if (old) {
      try { old.dispose() } catch { /* Driver may already be gone. */ }
    }
  }

  try {
    const options = {antialias:false, failIfMajorPerformanceCaveat:true}
    const gl = !retry ? surface.getContext('webgl2', options) : null
    const info = gl?.getExtension('WEBGL_debug_renderer_info')
    const adapter = info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL)
    if (!gl) software(retry ? 'interrupted-start' : 'unavailable')
    else if (/swiftshader|llvmpipe|software rasterizer|microsoft basic render/i.test(adapter)) {
      gl.getExtension('WEBGL_lose_context')?.loseContext()
      software('software-adapter')
    } else {
      gpu = new T.WebGLRenderer({...options, canvas:surface, context:gl})
      surface.addEventListener('webglcontextlost', () => software('context-lost'), {once:true})
      surface.style.cssText = 'width:100vw;height:100vh'
      host.append(surface)
      status.renderer = 'webgl'
    }
  } catch { software('initialization') }

  return {
    domElement:host,
    get height() { return surface.height },
    getPixelRatio:() => scale,
    setPixelRatio(value) { ratio = value; resize() },
    setSize(w,h) { width = w; height = h; resize() },
    render(scene,camera) {
      if (gpu) {
        try {
          if (!gpu.getContext().isContextLost()) {
            gpu.render(scene,camera)
            if (++frames === 30) clearStart()
            return
          }
          software('context-lost')
        } catch { software('draw') }
      }
      cpu.render(scene,camera,surface)
    }
  }
}

// Orthographic rasterizer for the workshop's existing Three scene and batches.
// Depth is linear in screen space, including for the close-up door cameras.
class WorkshopRaster {
  constructor(T) {
    this.projection = new T.Matrix4()
    this.model = new T.Matrix4()
    this.instance = new T.Matrix4()
    this.matrix = new T.Matrix4()
    this.tint = new T.Color()
    this.textures = new WeakMap()
    this.vertices = new Float32Array(0)
    this.sprites = []
  }

  render(scene,camera,surface) {
    const ctx = surface.getContext('2d',{alpha:false})
    const w = this.w = surface.width, h = this.h = surface.height
    if (this.image?.width !== w || this.image.height !== h) {
      this.image = ctx.createImageData(w,h)
      this.pixels = new Uint32Array(this.image.data.buffer)
      this.depth = new Float32Array(w*h)
    }
    const bg = scene.background.getHex()
    this.pixels.fill(0xff000000 | (bg&255)<<16 | (bg&65280) | bg>>16)
    this.depth.fill(2)
    this.sprites.length = 0
    this.projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
    this.unit = h/(camera.top-camera.bottom)
    this.depthScale = this.unit*(camera.far-camera.near)/2
    scene.traverseVisible(o => {
      if (!o.layers.test(camera.layers)) return
      if (o.isSprite) { this.sprites.push(o); return }
      if (!o.isMesh && !o.isLine) return
      if (!o.isInstancedMesh) return this.draw(o,o.matrixWorld,o.material.color)
      for (let i=0; i<o.count; i++) {
        o.getMatrixAt(i,this.instance)
        if (o.instanceColor) o.getColorAt(i,this.tint)
        this.draw(o,this.model.multiplyMatrices(o.matrixWorld,this.instance),
          o.instanceColor ? this.tint : o.material.color)
      }
    })
    ctx.putImageData(this.image,0,0)
    for (const o of this.sprites) {
      const m = this.matrix.multiplyMatrices(this.projection,o.matrixWorld).elements
      if (Math.abs(m[14])>1) continue
      const width = this.unit*o.scale.x, height = this.unit*o.scale.y
      ctx.drawImage(o.material.map.image, ((1+m[12])*w-width)/2, ((1-m[13])*h-height)/2, width,height)
    }
  }

  texture(map) {
    const src = map?.image
    if (!src?.width) return null
    let entry = this.textures.get(map)
    if (entry?.version === map.version) return entry
    // Cache static decals and downsample the 4K Earth map once.
    const c = document.createElement('canvas')
    c.width = Math.min(src.width,1536)
    c.height = Math.round(src.height*c.width/src.width)
    const ctx = c.getContext('2d')
    ctx.drawImage(src,0,0,c.width,c.height)
    const data = ctx.getImageData(0,0,c.width,c.height)
    entry = {version:map.version,w:c.width,h:c.height,pixels:new Uint32Array(data.data.buffer)}
    this.textures.set(map,entry)
    return entry
  }

  draw(o,world,tint) {
    const g = o.geometry, mat = o.material, w = this.w, h = this.h
    if (!g.boundingSphere) g.computeBoundingSphere()
    const sphere = g.boundingSphere, center = sphere.center
    const r = sphere.radius*world.getMaxScaleOnAxis()*this.unit
    if (r<.4) return
    const m = this.matrix.multiplyMatrices(this.projection,world).elements
    const x = (1+m[0]*center.x+m[4]*center.y+m[8]*center.z+m[12])*w/2
    const y = (1-m[1]*center.x-m[5]*center.y-m[9]*center.z-m[13])*h/2
    if (x < -r || y < -r || x > w+r || y > h+r) return
    const p = g.attributes.position.array
    if (this.vertices.length<p.length) this.vertices = new Float32Array(p.length)
    const v = this.vertices
    for (let i=0; i<p.length; i+=3) {
      const a=p[i], b=p[i+1], c=p[i+2]
      v[i]=(1+m[0]*a+m[4]*b+m[8]*c+m[12])*w*.5
      v[i+1]=(1-m[1]*a-m[5]*b-m[9]*c-m[13])*h*.5
      v[i+2]=m[2]*a+m[6]*b+m[10]*c+m[14]
    }
    if (o.isLine) return this.line(v,p.length,mat)
    const index=g.index?.array, count=index ? index.length : p.length/3
    const colors=g.attributes.color?.array, uv=g.attributes.uv?.array
    const tex=this.texture(mat.map)
    for (let i=0; i<count; i+=3) {
      const a=index ? 3*index[i] : 3*i, b=index ? 3*index[i+1] : a+3, c=index ? 3*index[i+2] : a+6
      const ax=v[a], ay=v[a+1], az=v[a+2]
      const bx=v[b]-ax, by=v[b+1]-ay, bz=v[b+2]-az
      const cx=v[c]-ax, cy=v[c+1]-ay, cz=v[c+2]-az
      const area=bx*cy-by*cx
      if (Math.abs(area)<.03 || (mat.side===0 && area>0)) continue
      const x0=Math.max(0,Math.ceil(Math.min(ax,v[b],v[c])))
      const x1=Math.min(w-1,Math.floor(Math.max(ax,v[b],v[c])))
      const y0=Math.max(0,Math.ceil(Math.min(ay,v[b+1],v[c+1])))
      const y1=Math.min(h-1,Math.floor(Math.max(ay,v[b+1],v[c+1])))
      if (x1<x0 || y1<y0) continue
      let light=1
      if (!mat.isMeshBasicMaterial) {
        const k=this.depthScale/area
        const nx=(by*cz-bz*cy)*k, ny=(bz*cx-bx*cz)*k
        light=.52+.67*Math.max(0,(.56*nx+.75*ny+.48)/Math.sqrt(1+nx*nx+ny*ny))
      }
      const red=colors ? colors[a] : tint?.r ?? 1
      const green=colors ? colors[a+1] : tint?.g ?? 1
      const blue=colors ? colors[a+2] : tint?.b ?? 1
      const rgb=0xff000000 | Math.min(255,Math.sqrt(red*light)*255)
        | Math.min(255,Math.sqrt(green*light)*255)<<8 | Math.min(255,Math.sqrt(blue*light)*255)<<16
      const du=cy/area, dv=-by/area
      const ia=a/3*2, ib=b/3*2, ic=c/3*2
      for (let row=y0; row<=y1; row++) {
        let u=((x0-ax)*cy-(row-ay)*cx)/area, t=((row-ay)*bx-(x0-ax)*by)/area
        for (let col=x0, j=row*w+x0; col<=x1; col++,j++,u+=du,t+=dv) {
          if (u<-.00001 || t<-.00001 || u+t>1.00001) continue
          const z=az+u*bz+t*cz
          if (z < -1 || z > 1 || (mat.depthTest && z>this.depth[j])) continue
          let pixel=rgb
          if (tex) {
            const s=1-u-t
            const tx=Math.round((s*uv[ia]+u*uv[ib]+t*uv[ic])*(tex.w-1))
            const ty=Math.round((1-s*uv[ia+1]-u*uv[ib+1]-t*uv[ic+1])*(tex.h-1))
            pixel=tex.pixels[ty*tex.w+tx]
            if (!(pixel>>>24)) continue
          }
          this.depth[j]=z
          this.pixels[j]=pixel
        }
      }
    }
  }

  line(v,length,mat) {
    const color=mat.color.getHex(), alpha=mat.opacity
    for (let i=3;i<length;i+=3) {
      const dx=v[i]-v[i-3], dy=v[i+1]-v[i-2], dz=v[i+2]-v[i-1]
      const n=Math.ceil(Math.max(Math.abs(dx),Math.abs(dy)))
      for (let s=0;s<n;s++) {
        if (mat.isLineDashedMaterial && (s%6)>3) continue
        const x=Math.round(v[i-3]+dx*s/n), y=Math.round(v[i-2]+dy*s/n), z=v[i-1]+dz*s/n
        const j=y*this.w+x
        if (x<0 || y<0 || x>=this.w || y>=this.h || z>this.depth[j] || Math.abs(z)>1) continue
        const old=this.pixels[j]
        this.depth[j]=z
        this.pixels[j]=0xff000000 | ((color>>16)*alpha+(old&255)*(1-alpha))
          | (((color>>8)&255)*alpha+((old>>8)&255)*(1-alpha))<<8
          | ((color&255)*alpha+((old>>16)&255)*(1-alpha))<<16
      }
    }
  }
}
