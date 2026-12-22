// Run with KINGDOM_BROWSER and KINGDOM_QA_MODULES as for browser-research.mjs.
import { readScenarioFixture } from './legacy-fixtures.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:http';
import { once } from 'node:events';

const root = fileURLToPath(new URL('../../', import.meta.url));
const output = path.resolve(process.argv[2] ?? '/tmp/kingdom-illustrations-qa');
await fs.mkdir(output, { recursive: true });
const modules = process.env.KINGDOM_QA_MODULES ?? process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES;
const { chromium } = createRequire(modules ? path.join(modules, 'package.json') : import.meta.url)('playwright');
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.wav': 'audio/wav', '.ogg': 'audio/ogg' };
const server = createServer(async (request, response) => {
  try {
    const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    const target = path.resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
    if (!target.startsWith(root)) throw new Error('outside root');
    const bytes = await readScenarioFixture(target);
    response.writeHead(200, { 'Content-Type': mime[path.extname(target)] ?? 'application/octet-stream' }); response.end(bytes);
  } catch { response.writeHead(404); response.end(); }
});
server.listen(0, '127.0.0.1'); await once(server, 'listening');
let browser;
try {
  browser = await chromium.launch({headless:true,executablePath:process.env.KINGDOM_BROWSER});
  const page = await browser.newPage({viewport:{width:1366,height:768}});
  const errors = [];
  page.on('pageerror', e=>{errors.push(e.message); console.error(e.stack);});
  page.setDefaultTimeout(10000);
  const click=sel=>page.locator(sel).first().click();
  const shot=name=>page.screenshot({path:path.join(output,name+'.png')});
  const url='http://127.0.0.1:'+server.address().port+'/';
  if(process.env.KINGDOM_ART_FILE){
    await page.context().setOffline(true);
    await page.goto(process.env.KINGDOM_ART_FILE);
  }else{
    await page.goto(url+'?mode=chronicle');
    await click('[data-track=list]');
    await page.selectOption('#chron-kind','unit');
    assert.equal(await page.locator('.chron-results img.portrait').count(),111);
    await click('.chron-results [data-pick="飛行船"]');
    await page.waitForSelector('.chron-info img.portrait');
    await shot('production');
    await click('[data-track=expedition]');
    assert.ok(await page.locator('.exp-units img.portrait').count());
    await click('#hud-close');
    const counts=await page.evaluate(async()=>{
      const {landPreview,depositSprite}=await import('/src/ui/land-art.js');
      const {unitSprite,costumes}=await import('/src/ui/unit-art.js');
      const {allUnits}=await import('/src/core/chronicle.js');
      const {relief,geology,vegetation,deposits}=await import('/src/world/land.js');
      const hash=c=>{
        const data=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
        let h=2166136261,ink=0;
        for(let i=0;i<data.length;i++){
          h=Math.imul(h^data[i],16777619);
          if(i%4===3&&data[i])ink++;
        }
        if(ink<75)throw Error('Empty sprite');
        return h;
      };
      const tile=(r,g,v,extra={},q=0)=>Object.freeze({q,r:0,land:Object.freeze({relief:r,geology:g,vegetation:v,...extra})});
      const first=tile('mountain','basalt','mixed',{deposit:'iron',ley:true});
      const before=hash(landPreview(first));
      let tested=0;
      const patterns=new Set();
      for(let q=0;q<40;q++){
        const check=hash(landPreview(tile('plain','granite','meadow',{},q)));
        if(patterns.has(check))continue;
        patterns.add(check);
        const seen=new Set();
        for(const r in relief)for(const g in geology)for(const v in vegetation)seen.add(hash(landPreview(tile(r,g,v,{},q))));
        if(seen.size!==384)throw Error('Missing landscape at q='+q);
        tested+=seen.size;
      }
      const variant=new Set();
      for(const deposit of [null,...Object.keys(deposits)])for(const ley of [true,false]){
        variant.add(hash(landPreview(tile('plain','sandstone','grass',{deposit,ley}))));
      }
      // The original picture is no longer resident after this sweep.
      return [tested,variant.size,before===hash(landPreview(first)),
        new Set([...Object.keys(deposits),'ley'].map(id=>hash(depositSprite(id)))).size,
        Object.keys(costumes).length,new Set(Object.keys(allUnits).map(id=>hash(unitSprite(id)))).size];
    });
    assert.deepEqual(counts,[6144,12,true,6,115,115]);
    console.log('384 distinct landscapes for each of 16 coordinate patterns, 12 deposit/ley states, stable after eviction, 6 resource sprites, 115 distinct units.');
  }
  await page.waitForSelector('#field-guide');
  await click('#toggle-yields');
  await click('#zoom-in');await shot('map');
  await click('#zoom-in');await click('#toggle-yields');await shot('detail');
  await click('#field-guide');
  const caption=()=>page.locator('.guide-caption').textContent();
  const initial=await caption();
  await click('[data-relief=mountain]');await click('[data-geology=sandstone]');
  await click('[data-vegetation=mixed]');await click('[data-deposit=fossil]');
  if(await page.getAttribute('[data-ley]','aria-pressed')==='false')await click('[data-ley]');
  assert.match(await caption(),/山地・砂岩・混交林化石層・霊脈/);
  await shot('land');
  await click('.guide-bar button:nth-of-type(2)');
  assert.equal(await page.locator('[data-sprite]').count(),115);
  await click('[data-sprite="古龍"]');
  assert.match(await caption(),/第10世代.*古龍/);
  assert.ok(await page.locator('.guide-choice img').evaluateAll(async images=>{
    await Promise.all(images.map(img=>img.decode()));return images.every(x=>x.naturalWidth===48);
  }));
  await shot('units');
  await page.keyboard.press('Escape');
  await page.waitForSelector('.field-guide',{state:'detached'});
  await page.setViewportSize({width:390,height:844});
  await click('#field-guide');
  assert.equal(await caption(),initial);
  const fits=()=>page.evaluate(()=>[...document.querySelectorAll('.field-guide,.guide-detail,.guide-list')].every(e=>e.scrollWidth<=e.clientWidth+1));
  assert.ok(await fits());
  await click('[data-geology=shale]');await shot('mobile-land');
  await click('.guide-bar button:nth-of-type(2)');await click('[data-sprite="飛竜騎兵"]');
  assert.ok(await fits());await shot('mobile-units');
  await click('.guide-bar button:last-child');
  assert.deepEqual(errors,[]);
  console.log('PASS • field guide, non-mutating selections, zoom, map symbols, desktop and mobile, '+(process.env.KINGDOM_ART_FILE?'offline':'server'));
} finally {
  await browser?.close();
  server.close();
}
