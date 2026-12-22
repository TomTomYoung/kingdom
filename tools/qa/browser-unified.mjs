import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:http';
import { once } from 'node:events';

const root = fileURLToPath(new URL('../../', import.meta.url));
const output = path.resolve(process.argv[2] ?? '/tmp/kingdom-unified-qa');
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
const errors=[];
try {
  browser=await chromium.launch({headless:true,...(process.env.KINGDOM_BROWSER?{executablePath:process.env.KINGDOM_BROWSER}:{})});
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  page.setDefaultTimeout(6000);
  page.on('pageerror',e=>{errors.push(e.message);console.error(e)});
  const url='http://127.0.0.1:'+server.address().port+'/';
  const click=selector=>page.locator(selector).first().click();
  const menu=()=>click('[data-hud-open=menu]');
  const research=()=>click('[data-hud-open=research]');
  const advance=async()=>{
    await click('[data-advance]');
    await page.waitForSelector('[data-advance]:enabled');
    assert.equal(await page.isVisible('#ai-resume'),false);
  };
  await page.goto(url);
  await page.waitForSelector('#exp-open');
  assert.equal(await page.locator('#game-mode').count(),0);
  assert.equal(await page.isVisible('#realms-open'),true);
  assert.equal(await page.isVisible('#frontier-open'),true);
  await page.screenshot({path:path.join(output,'start.png')});
  for (const selector of ['#crown-score','#realms-open','#frontier-open','#discovery-open']) {
    await click(selector);
    const text=await page.innerText('#hud-drawer-body');
    assert.doesNotMatch(text,/夕映王国|白嶺公国|翡翠連邦/);
    if(selector==='#realms-open')assert.match(text,/自由都市は未発見/);
    if(selector==='#frontier-open')assert.match(text,/魔境は未探索/);
    if(selector==='#discovery-open')assert.match(text,/集落/);
    await click('#hud-close');
  }
  await research();
  for(const [track,goal] of Object.entries({T:'文字',M:'魔力感知',C:'狩猟団'})){
    await click('[data-track='+track+']');
    assert.equal(await page.locator('[data-tech]').count(),30);
    await click('[data-tech="'+goal+'"]');
    await click('[data-goal="'+goal+'"]');
  }
  for(let i=0;i<6&&!((await page.innerText('.chron-info')).includes('習得済み'));i++)await advance();
  assert.match(await page.innerText('.chron-info'),/習得済み/);
  await click('.chron-info [data-pick="冒険者街"]');
  await page.screenshot({path:path.join(output,'build.png')});
  await click('[data-place]');
  await click('[data-track=expedition]');
  await page.screenshot({path:path.join(output,'expeditions.png')});
  const order=name=>click('[data-exp="'+name+'"]');
  const next=async()=>{
    const turn=await page.innerText('#turn');
    await order('turn');
    await page.waitForFunction(t=>document.querySelector('#turn').textContent!==t,turn);
  };
  for(let n=0;n<3;n++) {
    if(await page.isVisible('[data-exp=march]')) await order('march');
    if(await page.isVisible('[data-exp=survey]')) break;
    await next();
  }
  await order('survey');
  await order('enter');
  assert.equal(await page.locator('.exp-room').count(),9);
  await next();
  await click('[data-exp=explore][data-target="1"]');
  const turn=await page.innerText('#turn');
  await menu();
  await click('#save');
  await page.waitForFunction(()=>localStorage.getItem('kingdom-unified-v1'));
  const saved=await page.evaluate(async()=>{
    const {decompressSave}=await import('/src/ui/large-save.js');
    return JSON.parse(await decompressSave(localStorage.getItem('kingdom-unified-v1')));
  });
  assert.equal(saved.chronicle.dungeon.runs['party-1'].room,1);
  assert.equal(saved.turnOrder.length,4);
  assert.equal(saved.world.radius,18);
  assert.ok(Object.values(saved.unified.others).every(c=>c.completed.length));
  assert.ok(saved.commandLog.some(c=>c.type==='StartDistrict'&&c.playerId==='kingdom-1'));
  await page.reload();
  await menu();
  await click('#load');
  await page.waitForSelector('.exp-room');
  assert.equal(await page.innerText('#turn'),turn);
  await next();
  await click('#hud-close');
  await click('#realms-open');
  await click('#frontier-open');
  await menu();
  await page.selectOption('#field-size','24');
  await page.selectOption('#nation-count','6');
  await click('#reset');
  assert.equal(await page.innerText('#turn'),'1');
  await research();
  await click('[data-goal="文字"]');
  await advance();
  assert.equal(await page.innerText('#turn'),'2');
  await page.goto(url+'?mode=chronicle');
  await page.waitForSelector('#exp-open');
  assert.equal(await page.isVisible('#realms-open'),true);
  await research();
  assert.equal(await page.locator('[data-tech]').count(),30);
  await click('[data-hud-open=city]');
  await page.selectOption('#hud-view-select','production');
  await click('#open-catalogue');
  await page.fill('#chron-find','軍師');
  assert.ok(await page.isVisible('[data-pick="軍師"]'));

  // Old storage can be resumed without changing the new game factory.
  await page.evaluate(async()=>{
    const {createContinentGameState}=await import('/src/core/continent.js');
    const {enableTurnFlow}=await import('/src/core/turn-tasks.js');
    const {enableLand}=await import('/src/systems/land-system.js');
    const {command}=await import('/src/core/commands.js');
    const {RuleSystem}=await import('/src/core/rule-system.js');
    const s=enableLand(enableTurnFlow(createContinentGameState(76)));
    const old=RuleSystem.execute(s,command('StartTurn','kingdom-1',1,{},'legacy'));
    if(!old.ok)throw Error(old.reason);
    localStorage.setItem('kingdom-continent-v1',JSON.stringify(old.state));
  });
  await page.reload();
  await menu();
  await page.selectOption('#save-slot','kingdom-continent-v1');
  await click('#load');
  await page.waitForSelector('#exp-open',{state:'hidden'});
  await menu();
  await click('#reset');
  await page.waitForSelector('#exp-open');
  assert.ok(await page.evaluate(()=>localStorage.getItem('kingdom-unified-v1')&&!!localStorage.getItem('kingdom-continent-v1')));
  await page.setViewportSize({width:390,height:844});
  await research();
  await click('[data-track=C]');
  await click('[data-tech="狩猟団"]');
  await click('[data-goal="狩猟団"]');
  await advance();
  await page.screenshot({path:path.join(output,'mobile.png')});
  assert.equal(await page.innerText('#turn'),'2');
  // Load a researched shoreline with troops in position; issue the real UI
  // commands. The simulation tests cover research costs and the AI campaign.
  await page.setViewportSize({width:1440,height:900});
  const position=async water=>{
    await page.evaluate(async water=>{
      const {createKingdomGame}=await import('/src/core/continent.js');
      const {neighbors,route,unlockedTechs}=await import('/src/core/chronicle.js');
      const {enableTurnFlow}=await import('/src/core/turn-tasks.js');
      const {enableLand}=await import('/src/systems/land-system.js');
      const {command}=await import('/src/core/commands.js');
      const {RuleSystem}=await import('/src/core/rule-system.js');
      const s=RuleSystem.execute(enableLand(enableTurnFlow(createKingdomGame(117))),
        command('StartTurn','kingdom-1',1,{},'coast')).state;
      const k=s.kingdoms['kingdom-1'], p=s.parties['party-1'];
      s.chronicle.completed=route('測量と造船');
      k.progress.science=104;
      k.research.completedTechnologyIds=unlockedTechs(s.chronicle);
      const t=Object.values(s.world.tiles).find(t=>t.land&&!t.ownerId&&!s.realms.sites[t.key]&&
        !s.realms.zones[t.key]&&neighbors(s,t.key).some(n=>n.water===water));
      p.location=t.key;
      for(const id of p.unitIds)s.units[id].location=t.key;
      localStorage.setItem('kingdom-unified-v1',JSON.stringify(s));
    },water);
    await page.reload();
    await menu();await page.selectOption('#save-slot','kingdom-unified-v1');
    await click('#load');
    await page.waitForSelector('#load',{state:'hidden'});
    await click('#navy-open');
    await page.waitForSelector('.sea-panel[open]');
  };
  await position('river');
  await click('.sea-panel button:text-is("橋を架ける")');
  assert.match(await page.textContent('#map-selection-name'),/橋/);
  await page.screenshot({path:path.join(output,'bridge.png')});
  await position('sea');
  assert.ok(await page.isEnabled('[data-ship="哨戒艇"]'));
  assert.ok(await page.isDisabled('[data-ship="装甲艦"]'));
  await page.screenshot({path:path.join(output,'dock.png')});
  await page.setViewportSize({width:390,height:844});
  assert.ok(await page.locator('.sea-panel').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
  await page.screenshot({path:path.join(output,'dock-mobile.png')});
  await click('[data-ship="哨戒艇"]');
  assert.match(await page.textContent('#party-status'),/哨戒艇/);
  await page.setViewportSize({width:1440,height:900});
  await page.screenshot({path:path.join(output,'launch.png')});
  await menu();await click('#save');
  await page.waitForFunction(()=>!localStorage.getItem('kingdom-unified-v1').startsWith('{'));
  await page.reload();await menu();await page.selectOption('#save-slot','kingdom-unified-v1');
  await click('#load');await click('#navy-open');
  await click('.sea-panel button:has-text("哨戒艇")');
  assert.match(await page.textContent('#party-status'),/哨戒艇/);
  console.log('PASS • bridge construction, vessel research gates, launch, mobile and fleet reload');
  console.log('PASS • public start, three trees, district, expedition, worker, reload, 6 nations and old links');
  // Exercise a saved choice and an adjacent thief on the same normal map.
  await page.evaluate(async()=>{
    const {createKingdomGame}=await import('/src/core/continent.js');
    const {enableTurnFlow}=await import('/src/core/turn-tasks.js');
    const {enableLand}=await import('/src/systems/land-system.js');
    const {command}=await import('/src/core/commands.js');
    const {RuleSystem}=await import('/src/core/rule-system.js');
    const s=RuleSystem.execute(enableLand(enableTurnFlow(createKingdomGame(117))),
      command('StartTurn','kingdom-1',1,{},'huts')).state;
    const tileKey='-9,0,9';
    s.exploration.huts[tileKey]={kind:'賢者',gift:'mana',choice:true};
    s.exploration.roamers.find(a=>a.role==='盗賊').key='-9,-1,10';
    const r=RuleSystem.execute(s,command('MoveParty','kingdom-1',1,{partyId:'party-1',path:[tileKey]},'visit'));
    if(!r.ok)throw Error(r.reason);
    localStorage.setItem('kingdom-unified-v1',JSON.stringify(r.state));
  });
  await page.reload();await menu();await page.selectOption('#save-slot','kingdom-unified-v1');
  await click('#load');
  await page.waitForSelector('[data-gift="science"]');
  await page.screenshot({path:path.join(output,'hut.png')});
  await click('[data-gift="science"]');
  await click('#discovery-open');
  assert.match(await page.innerText('#discovery-panel'),/科学＋24/);
  await click('#discovery-panel button:has-text("盗賊")');
  await click('#frontier-panel [data-ward="false"]');
  await click('#discovery-open');
  assert.match(await page.innerText('#discovery-panel'),/盗賊の宝/);
  console.log('PASS • fog, hidden lists, resumed hut choice, traveler assault and treasure');
  await page.goto(url);
  await click('#faith-open');
  await page.selectOption('#faith-panel select[aria-label=教義]','coin');
  await click('#faith-found');
  assert.match(await page.innerText('#faith-panel'),/黄金律・自国　55%/);
  assert.ok(await page.isDisabled('#faith-found'));
  await click('#faith-panel button:has-text("信仰分布")');
  assert.equal(await page.inputValue('#land-view'),'beliefs');
  await page.screenshot({path:path.join(output,'faith.png')});
  await page.setViewportSize({width:390,height:844});
  assert.ok(await page.locator('#faith-panel').evaluate(n=>n.scrollWidth<=n.clientWidth+1));
  console.log('PASS • founding, religious map and phone panel');
  await page.setViewportSize({width:1440,height:900});
  await page.goto(url);
  await click('#items-open');
  const bag=page.locator('#items-panel');
  assert.equal(await bag.locator('[data-slot]').count(),3);
  assert.match(await bag.locator('[data-kind=tapestry]').innerText(),/配置不可/);
  await click('[data-place-item=staff]');
  assert.match(await bag.locator('[data-slot="0"]').innerText(),/効果なし/);
  await bag.locator('select[aria-label="配置するユニット"]').selectOption('unit-3');
  await click('[data-place-item=staff]');
  assert.match(await bag.locator('[data-slot="0"]').innerText(),/攻撃魔法＋5/);
  await click('#items-panel [data-slot="1"]');
  await click('[data-place-item=arrows]');
  assert.match(await bag.innerText(),/耐久 4/);
  await page.screenshot({path:path.join(output,'items.png')});
  await click('#items-panel [data-place=facility]');
  assert.equal(await bag.locator('[data-slot]').count(),2);
  await click('[data-place-item=tapestry]');
  assert.match(await bag.locator('[data-slot="0"]').innerText(),/文化＋1/);
  await click('#items-panel [data-tab=buy]');
  await click('#items-panel [data-purchase=sword]');
  assert.match(await bag.innerText(),/金 76/);
  await click('#items-panel [data-tab=slots]');
  await page.setViewportSize({width:390,height:844});
  assert.ok(await bag.evaluate(n=>n.scrollWidth<=n.clientWidth+1));
  await page.screenshot({path:path.join(output,'items-phone.png')});
  await menu();await click('#save');await page.waitForTimeout(300);
  await page.reload();await menu();await page.selectOption('#save-slot','kingdom-unified-v1');
  await click('#load');await click('#items-open');await click('#items-panel [data-place=facility]');
  assert.match(await bag.locator('[data-slot="0"]').innerText(),/豊穣の織物/);
  console.log('PASS • shared slots, dormant item, active transfers, display, purchase, mobile and reload');
  assert.deepEqual(errors,[]);
} finally {
  await browser?.close();
  server.close();
}
