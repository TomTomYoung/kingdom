// Run with KINGDOM_BROWSER and KINGDOM_QA_MODULES as for browser-research.mjs.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:http';
import { once } from 'node:events';

const root = fileURLToPath(new URL('../../', import.meta.url));
const output = path.resolve(process.argv[2] ?? '/tmp/kingdom-chronicle-qa');
await fs.mkdir(output, { recursive: true });
const modules = process.env.KINGDOM_QA_MODULES ?? process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES;
const { chromium } = createRequire(modules ? path.join(modules, 'package.json') : import.meta.url)('playwright');
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.wav': 'audio/wav', '.ogg': 'audio/ogg' };
const server = createServer(async (request, response) => {
  try {
    const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    const target = path.resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
    if (!target.startsWith(root)) throw new Error('outside root');
    const bytes = await fs.readFile(target);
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
  const save = async()=>{
    await menu(); await click('#save');
    return page.evaluate(()=>JSON.parse(localStorage.getItem('kingdom-chronicle-v1')));
  };
  await page.goto(process.env.KINGDOM_CHRONICLE_URL ?? `http://127.0.0.1:${server.address().port}/?mode=chronicle`);
  await page.waitForSelector('[data-tech="文字"]');
  assert.equal(await page.locator('[data-tech]').count(),30);
  await page.screenshot({path:path.join(output,'trees.png')});
  await click('[data-tech="工学"]'); await click('[data-goal="工学"]');
  await click('[data-track=M]'); await click('[data-goal="魔力感知"]');
  await page.fill('#chron-reserve','2'); await click('#chron-budget button');
  await click('[data-track=C]'); await click('[data-tech="狩猟団"]'); await click('[data-goal="狩猟団"]');
  for(let n=0;n<3 && !(await page.locator('.chron-info [data-pick="冒険者街"]').count() &&
    (await page.locator('.chron-info').textContent()).includes('習得済み'));n++) await click('[data-advance]');
  await click('.chron-info [data-pick="冒険者街"]');
  await page.selectOption('#chron-site', '-1,0,1');
  assert.match(await page.innerText('#chron-impact'), /頁岩/);
  await click('[data-land="1,0,-1"]');
  assert.match(await page.innerText('#chron-impact'), /砂岩/);
  assert.match(await page.innerText('#chron-impact'), /着工中[\s\S]*完成後/);
  assert.equal(await page.inputValue('#chron-site'),'1,0,-1');
  await page.screenshot({path:path.join(output,'district.png')});
  await click('[data-place]');
  for(let n=0;n<6 && !(await page.locator('.chron-line').textContent()).includes('建設済み');n++) await click('[data-advance]');
  assert.match(await page.locator('.chron-line').textContent(),/建設済み/);
  await click('.chron-info [data-pick="冒険者ギルド"]');
  await click('[data-purchase="冒険者ギルド"]');
  await click('.chron-info [data-pick="洞窟案内人"]');
  await click('[data-make="洞窟案内人"]');
  await page.setViewportSize({width:390,height:844});
  await click('[data-track=list]'); await page.fill('#chron-find','軍師');
  await click('.chron-results [data-pick="軍師"]'); await click('[data-plan="軍師"]');
  await page.screenshot({path:path.join(output,'mobile.png')});
  const first = await save();
  assert.equal(first.chronicle.goals.C,'軍師');
  assert.equal(first.chronicle.goals.T,'工学');
  assert.equal(first.chronicle.reserve,2);
  assert.equal(first.chronicle.sites['city-1']['冒険者街'],'1,0,-1');
  assert.equal(first.cities['city-1'].production.currentItemId,'洞窟案内人');
  await page.selectOption('#game-mode','single'); await click('#reset');
  await menu(); await click('#save');
  assert.equal(await page.evaluate(()=>!!localStorage.getItem('kingdom-m1-save')),true);
  await page.selectOption('#game-mode','chronicle'); await click('#load');
  await page.waitForSelector('[data-tech="文字"]');
  const second = await save();
  assert.deepEqual(second,first);
  // Continue the same realm, with no injected resources or synthetic troops.
  await click('.hud-nav [data-hud-open=research]');
  await page.setViewportSize({width:1366,height:768});
  const tab=()=>click('[data-track=expedition]');
  const order=(name,n)=>click('[data-exp="'+name+'"]'+(n==null?'':'[data-target="'+n+'"]'));
  const explore=n=>order('explore',n);
  for(let i=0;i<6;i++) {
    await click('[data-advance]');
    await tab();
    if (await page.locator('[data-exp=add]').count()) break;
    await click('[data-track=C]');
  }
  await order('add');
  await order('turn');
  await order('march');
  await order('survey');
  await page.screenshot({path:path.join(output,'expedition.png')});
  await order('enter');
  assert.equal(await page.locator('.exp-room').count(),9);
  await explore(1);
  await explore(3);
  await explore(4);
  await page.screenshot({path:path.join(output,'encounter.png')});
  const battle=await save();
  assert.equal(battle.chronicle.dungeon.run.encounter.kind,'beast');
  await click('#load');
  await page.waitForSelector('[data-exp=attack]');
  await order('attack');
  if (await page.locator('[data-exp=guard]').count()) await order('guard');
  await explore(6);
  await page.setViewportSize({width:390,height:844});
  await page.screenshot({path:path.join(output,'expedition-mobile.png')});
  assert.ok(await page.locator('.exp-body').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
  await explore(7);
  for(let i=0;i<6 && await page.locator('[data-exp=attack]').count();i++) await order('attack');
  await order('return');
  const home=await save();
  assert.equal(home.chronicle.dungeon.run,null);
  assert.equal(home.chronicle.dungeon.cleared,1);
  assert.deepEqual(home.chronicle.dungeon.relics,[1]);
  const kingdom=s=>s.kingdoms['kingdom-1'];
  for(const [account,key] of [['progress','science'],['progress','culture'],['stockpiles','gold'],['stockpiles','mana']])
    assert.ok(kingdom(home)[account][key]>kingdom(battle)[account][key],key);
  console.log('PASS • reinforce, march, survey, loot, combat save/load, mobile guardian, relic and four resource accounts');
  await page.selectOption('#game-mode','crown'); await click('#reset');
  await page.waitForSelector('#crown-score.active');
  assert.deepEqual(errors,[]);
  console.log('PASS • desktop, mobile, 3 studies, land selection, construction, recruitment order, plan, save isolation, reload and crown switch');
} finally {
  await browser?.close();
  server.close();
}
