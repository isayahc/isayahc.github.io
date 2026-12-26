// Serve the repository over HTTP. Run with Node and Playwright installed:
// CHROMIUM_PATH=/path/to/chromium node tests/santa.cjs http://localhost:8000/
const {chromium} = require('playwright')
const assert = require('node:assert/strict')
const url = new URL('projects/north-pole.html', process.argv[2])

async function check(mode) {
  const browser = await chromium.launch({
    executablePath:process.env.CHROMIUM_PATH,
    args:mode === 'disabled' ? ['--disable-webgl'] :
      ['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']
  })
  try {
    const page = await browser.newPage({viewport:{width:1150,height:740}})
    const errors = []
    page.on('pageerror', e => errors.push(e.message))
    await page.addInitScript(mode => {
      if (mode === 'retry') sessionStorage.setItem('polar-freight-gpu-start',String(Date.now()))
      if (mode !== 'loss') return
      // Allow the CI software adapter through hardware detection for this test only.
      const original = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function(type, options) {
        if (type !== 'webgl2') return original.call(this,type,options)
        const gl = original.call(this,type,{...options,failIfMajorPerformanceCaveat:false})
        const parameter = gl.getParameter.bind(gl)
        gl.getParameter = id => id === 37446 ? 'test GPU' : parameter(id)
        window.testGL = gl
        return gl
      }
    },mode)
    await page.goto(url.href)
    const frame = page.frames().find(f => f.url().includes('/runtime/north-pole.html'))
    await frame.waitForFunction(() => document.querySelector('#yard') && !document.querySelector('#loading'))
    if (mode === 'loss') {
      assert.equal(await frame.evaluate(() => document.documentElement.dataset.renderer),'webgl')
      await frame.evaluate(() => {
        window.beforeLoss = {time:elapsed, cargo:boxes[0], core:F}
        testGL.getExtension('WEBGL_lose_context').loseContext()
      })
      await frame.waitForFunction(() => document.documentElement.dataset.renderer === 'canvas' &&
        elapsed>beforeLoss.time && boxes[0]===beforeLoss.cargo && F===beforeLoss.core)
    }
    const reason = await frame.evaluate(() => document.documentElement.dataset.fallback)
    assert.equal(reason, {disabled:'unavailable', loss:'context-lost', retry:'interrupted-start'}[mode])
    for (const id of ['yard','world','shop']) {
      await frame.locator('#'+id).click()
      await frame.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
      const colors = await frame.evaluate(() => {
        const c = R.domElement.querySelector('canvas')
        const data = c.getContext('2d').getImageData(0,0,c.width,c.height).data
        return new Set(new Uint32Array(data.buffer)).size
      })
      assert.ok(colors>30, id+' should draw scene geometry')
    }
    await frame.locator('#pause').click()
    assert.equal(await frame.evaluate(() => paused),true)
    await page.setViewportSize({width:390,height:820})
    await frame.locator('#orderButton').click()
    await frame.locator('#orderCard').waitFor()
    await frame.locator('#orderClose').click()
    await frame.locator('#pause').click()
    if (mode === 'disabled') {
      await frame.locator('#jump').click()
      await frame.waitForFunction(() => received>0 && (bench || made>0),null,{timeout:120000})
    }
    assert.deepEqual(errors,[])
    await page.locator('.project-bar .return').click()
    await page.waitForURL('**/index.html#projects')
    console.log(mode,'passed')
  } finally { await browser.close() }
}
;(async () => {
  for (const mode of ['disabled','loss','retry']) await check(mode)
})().catch(e => { console.error(e); process.exitCode = 1 })
