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
const output = path.resolve(process.argv[2] ?? '/tmp/kingdom-land-qa');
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
  page.setDefaultTimeout(6000);
  const click = sel=>page.locator(sel).first().click();
  const menu = ()=>click('.hud-nav [data-hud-open=menu]');
  const nav = view=>click('.hud-nav [data-hud-open='+view+']');
  const url = 'http://127.0.0.1:'+server.address().port+'/';
  const shot = name=>page.screenshot({path:path.join(output,name+'.png')});
  const pin = key=>click('[data-pin="'+key+'"]');
  const save = async()=>{
    await menu(); await click('#save');
    return page.evaluate(()=>JSON.parse(localStorage.getItem('kingdom-chronicle-v1')));
  };
  // The site root and scenario links must not need an explicit land=layers.
  const mapPixels=()=>page.locator('#map').evaluate(c=>c.toDataURL());
  const readSingle=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('kingdom-m1-save')));
  await page.goto(url+'?land=classic');
  await page.waitForLoadState('networkidle');
  assert.equal(await page.inputValue('#land-mode'),'classic');
  assert.ok(await page.isHidden('#land-view'));
  const legacyMap=await mapPixels();
  await menu(); await click('#save');
  const legacy=await readSingle();
  assert.ok(!legacy.world.landVersion);
  await page.goto(url);
  await page.waitForLoadState('networkidle');
  assert.equal(await page.inputValue('#game-mode'),'single');
  assert.equal(await page.inputValue('#land-mode'),'layers');
  assert.ok(await page.isVisible('#land-view'));
  assert.ok(legacyMap!==await mapPixels(),'new game still displays legacy terrain');
  await menu(); await click('#load');
  assert.ok(await page.isHidden('#land-view'));
  assert.match(await page.textContent('#message'),/従来の地図/);
  await menu(); await click('#save');
  assert.deepEqual((await readSingle()).world,legacy.world);
  await click('#reset');
  assert.ok(await page.isVisible('#land-view'));
  await menu(); await click('#save');
  assert.equal((await readSingle()).world.landVersion,1);
  await page.goto(url+'?mode=chronicle');
  await page.waitForSelector('[data-tech="文字"]');
  await click('#hud-close');
  await page.waitForSelector('#land-view');
  const mode=()=>page.locator('#yield-mode').inputValue();
  const fingerprint=()=>page.locator('#map').evaluate(c=>{
      const data=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
      let hash=0;
      for(let i=0;i<data.length;i+=32) hash=Math.imul(hash,31)+data[i]|0;
      return hash;
    });
  await page.waitForLoadState('networkidle');
  assert.equal(await mode(),'icons');
  assert.equal(await page.locator('#yield-legend canvas').count(),7);
  const repeated=await fingerprint();
  await shot('terrain');
  await click('#toggle-yields');
  assert.equal(await mode(),'off');
  assert.equal(await page.getAttribute('#toggle-yields','aria-pressed'),'false');
  const plain=await fingerprint();
  assert.notEqual(plain,repeated);
  await page.keyboard.press('y');
  assert.equal(await mode(),'icons');
  assert.equal(await fingerprint(),repeated);
  await menu(); await page.selectOption('#yield-mode','numbers');
  await shot('symbol-settings'); await click('#hud-close');
  const counted=await fingerprint();
  assert.equal(new Set([plain,repeated,counted]).size,3);
  await shot('numbers');
  await click('#toggle-yields'); await page.reload(); await page.waitForSelector('[data-tech="文字"]');
  await click('#hud-close'); assert.equal(await mode(),'off');
  await click('#toggle-yields'); assert.equal(await mode(),'numbers');
  await click('#zoom-in'); await shot('zoom-symbols');
  await click('#zoom-out');
  await menu(); await page.selectOption('#yield-mode','icons'); await click('#hud-close');
  const views=await page.locator('#land-view option').evaluateAll(xs=>xs.map(x=>x.value));
  assert.equal(views.length,12);
  const drawings=new Set();
  for(const view of views) {
    await page.selectOption('#land-view',view);
    const pixels=await fingerprint();
    drawings.add(pixels);
    if (view==='geology') await shot(view);
  }
  assert.equal(drawings.size,12);
  await page.selectOption('#land-view','natural');
  await nav('city');
  const choose = policy => page.selectOption('#city-development', policy);
  assert.equal(await page.inputValue('#city-development'), 'balanced');
  assert.equal(await page.locator('#city-development option').count(), 7);
  await choose('science');
  assert.match(await page.innerText('#yields'), /科学 \+3/);
  assert.match(await page.innerText('#development-impact'), /科学 \+2/);
  await shot('science');
  await click('#worker-panel summary');
  assert.match(await page.innerText('.worker-list'), /科学を優先/);
  assert.equal(await page.locator('[data-pin]').count(),7);
  await pin('0,0,0'); await choose('mana');
  assert.match(await page.innerText('.worker-list'), /手動指定を優先/);
  assert.equal(await page.getAttribute('[data-pin="0,0,0"]','aria-pressed'),'true');
  await pin('-1,0,1');
  assert.equal(await page.locator('[data-pin]:disabled').count(),5);
  assert.match(await page.locator('#city-yield-details').textContent(),/Mana \+2/);
  await shot('citizens');
  await click('[data-inspect-land="0,0,0"]');
  for (const word of ['花崗岩','針葉樹林','生産 +3']) assert.match(await page.locator('#cell-content').textContent(),new RegExp(word.replace('+','\\+')));
  await shot('detail');
  const checkNotes=async (terrain,rock)=>{
    const notes=page.locator('#cell-content .land-notes');
    const paragraphs=notes.locator('p');
    assert.equal(await paragraphs.count(),2);
    assert.ok(await paragraphs.first().isHidden());
    await notes.locator('summary').click();
    for (const [i,term] of [terrain,rock].entries()) {
      const paragraph=paragraphs.nth(i);
      assert.ok(await paragraph.isVisible());
      assert.ok((await paragraph.innerText()).startsWith(term+'とは、'));
    }
    assert.ok(await notes.evaluate(el=>el.scrollWidth<=el.clientWidth));
    await page.waitForFunction(()=>{
      const panel=document.querySelector('#hud-drawer-body').getBoundingClientRect();
      const box=document.querySelector('#cell-content .land-notes').getBoundingClientRect();
      return box.top>=panel.top-1 && box.bottom<=panel.bottom+1;
    });
  };
  await checkNotes('丘陵（きゅうりょう）','花崗岩（かこうがん）');
  await shot('notes');
  const before=await save();
  assert.equal(before.world.landVersion,1);
  assert.equal(before.cities['city-1'].developmentPolicy,'mana');
  assert.deepEqual(before.cities['city-1'].priorityTiles,['0,0,0','-1,0,1']);
  await page.selectOption('#land-mode','classic'); await click('#reset');
  await click('#hud-close');
  assert.ok(await page.locator('#land-view').isHidden());
  assert.ok(await page.locator('#toggle-yields').isVisible());
  assert.equal(await mode(),'icons');
  await click('#toggle-yields'); assert.equal(await mode(),'off');
  await menu(); await click('#load'); await page.waitForSelector('[data-tech="文字"]');
  assert.deepEqual(await save(),before);
  assert.equal(await mode(),'off');
  await page.selectOption('#yield-mode','numbers');
  await page.setViewportSize({width:390,height:844});
  await shot('mobile-settings');
  await click('#hud-close');
  await click('#toggle-yields'); assert.equal(await mode(),'off');
  await click('#toggle-yields'); assert.equal(await mode(),'numbers');
  await shot('mobile-symbols');
  await nav('city');
  assert.equal(await page.inputValue('#city-development'),'mana');
  await pin('0,0,0'); await choose('industry');
  assert.ok(await page.locator('#development-panel').evaluate(el=>el.scrollWidth<=el.clientWidth));
  await shot('mobile');
  await click('[data-inspect-land="-1,0,1"]');
  assert.equal(await page.locator('.land-sources div').count(),4);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390);
  await shot('mobile-detail');
  await checkNotes('平地（へいち）','頁岩（けつがん）');
  await shot('mobile-notes');
  await menu(); await page.selectOption('#game-mode','single');
  await page.selectOption('#land-mode','layers'); await page.fill('#land-seed','3024'); await click('#reset');
  await menu(); await click('#save');
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('kingdom-m1-save')).seed),3024);
  await page.setViewportSize({width:1366,height:768});
  for(const mode of await page.locator('#game-mode option').evaluateAll(nodes=>nodes.map(n=>n.value))) {
    await page.goto(url+'?mode='+mode+'&seed=3024');
    await page.waitForSelector('#land-view');
    assert.equal(await page.inputValue('#land-mode'),'layers',mode);
    if (mode==='two-cities') {
      await nav('city'); await choose('science');
      await page.selectOption('#city-select','city-2');
      assert.equal(await page.inputValue('#city-development'),'balanced');
      await choose('industry');
      await page.selectOption('#city-select','city-1');
      assert.equal(await page.inputValue('#city-development'),'science');
    }
    await menu(); await click('#save');
    await page.waitForFunction(()=>!document.querySelector('#save').disabled);
    const game=await page.evaluate(async mode=>{
      const slot=mode==='continent'?'kingdom-continent-v1':mode==='chronicle'?'kingdom-chronicle-v1':'kingdom-m1-save';
      const raw=localStorage.getItem(slot);
      if (mode!=='continent') return JSON.parse(raw);
      if (!raw?.startsWith('kingdom-gz1:')) throw Error('Missing compressed continent save');
      const {decompressSave}=await import('./src/ui/large-save.js');
      return JSON.parse(await decompressSave(raw));
    },mode);
    if (mode==='continent') {
      assert.equal(game.scenarioId,mode);
      assert.equal(game.turnOrder.length,4);
      assert.equal(Object.keys(game.world.tiles).length,1027);
      assert.notEqual((await readSingle()).scenarioId,mode);
    }
    assert.equal(game.seed,3024,mode);
    assert.equal(game.world.landVersion,1,mode);
    const land=Object.values(game.world.tiles).filter(tile=>tile.terrainId!=='void');
    assert.ok(land.length && land.every(tile=>tile.land?.relief && tile.land.geology && tile.land.vegetation),mode);
    assert.ok(land.some(tile=>tile.land.deposit),mode);
    await click('#load');
    await page.waitForFunction(()=>!document.querySelector('#load').disabled);
    assert.match(await page.locator('#message').textContent(),/ロードしました/);
    assert.equal(await page.inputValue('#game-mode'),mode);
  }
  assert.deepEqual(errors,[]);
  console.log('PASS • 7 yield symbols, 3 display styles, toggle + Y, persistence, zoom, 12 overlays, 2 work priorities, cell detail and glossary, mobile, legacy map switch, save/load in all 11 modes, including the compressed continent slot');
} finally {
  await browser?.close();
  server.close();
}
