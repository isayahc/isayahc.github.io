// Run with Node and Playwright. An optional URL tests the published page.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

async function check(browser, url, jsOnly) {
  const page = await browser.newPage({
    viewport: jsOnly ? {width:390, height:844} : {width:1200, height:740},
    reducedMotion:'reduce'
  });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  if (jsOnly) await page.addInitScript(() => { window.WebAssembly = undefined; });
  await page.goto(url, {waitUntil:'domcontentloaded', timeout:90000});
  await page.waitForSelector('#lunar.ready[data-renderer="canvas"]');
  assert.equal(await page.locator('.no-webgl').isVisible(), false);
  assert.equal(await page.evaluate(() => Boolean(window.FlightCore)), jsOnly);
  assert.equal(await page.locator('#solid option').count() || await page.evaluate(() => {
    return Object.values(window.MA07.groups).flat().length;
  }), 29);
  const changed = await page.evaluate(async () => {
    const surface = document.querySelector('.cpu-surface');
    const ctx = surface.getContext('2d');
    const frame = () => ctx.getImageData(0,0,surface.width,surface.height).data;
    const a = frame();
    document.querySelector('#split').click();
    await new Promise(requestAnimationFrame);
    const b = frame();
    let count=0;
    for(let i=0;i<a.length;i+=4) if(Math.abs(a[i]-b[i])>24) count++;
    document.querySelector('#split').click();
    return count/(a.length/4);
  });
  assert.ok(changed>.01, 'Exploding the assembly should change visible pixels');
  await page.click('#play-miner');
  await page.waitForSelector('#lunar.mining');
  await page.keyboard.down('Space');
  await page.waitForFunction(() => document.querySelector('.heat i').style.transform &&
    document.querySelector('.heat i').style.transform !== 'scaleX(0)');
  await page.keyboard.up('Space');
  assert.deepEqual(errors,[]);
  console.log(jsOnly ? 'Mobile JS' : 'Desktop WASM', 'CPU rendering, explode and laser passed');
  await page.close();
}

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args:['--disable-webgl','--disable-gpu-compositing']
  });
  try {
    const url=process.argv[2] || pathToFileURL(path.resolve(__dirname,'../index.html')).href;
    await check(browser,url,false);
    await check(browser,url,true);
  } finally {
    await browser.close();
  }
})();
