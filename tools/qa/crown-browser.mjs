import assert from 'node:assert/strict';
import path from 'node:path';

export async function verifyCrown(browser, base, output, checks) {
  const page = await browser.newPage({viewport:{width:1366,height:768}});
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(7000);
  const tap = selector => page.locator(selector).click();
  const cell = async (q,r,button='left') => {
    const xy = await page.evaluate(({q,r}) => {
      const map=document.querySelector('#map'), {size,center}=map._layout, box=map.getBoundingClientRect();
      return [box.left+center.x+size*Math.sqrt(3)*(q+r/2), box.top+center.y+size*1.5*r];
    },{q,r});
    await page.mouse.click(...xy,{button});
  };
  const snap = async () => {
    await tap('.hud-nav [data-hud-open=menu]'); await tap('#save');
    const state = await page.evaluate(() => JSON.parse(localStorage.getItem('kingdom-m1-save')));
    await tap('#hud-close'); return state;
  };
  const load = async state => {
    await page.evaluate(s=>localStorage.setItem('kingdom-m1-save', JSON.stringify(s)),state);
    await tap('.hud-nav [data-hud-open=menu]'); await tap('#load');
    await page.waitForSelector('#hud-drawer',{state:'hidden'});
  };
  await page.goto(base);
  await page.waitForSelector('#resources img');
  await tap('#crown-score'); await tap('#setup-crown');
  assert.equal(await page.inputValue('#game-mode'),'crown');
  await page.selectOption('#difficulty','sovereign');
  await page.fill('#battle-seed','117'); await tap('#reset');
  const initial=await snap();
  assert.equal(initial.crown.level,'sovereign');
  await page.keyboard.press('d');
  assert.equal(await page.getAttribute('#danger','aria-pressed'),'true');
  await tap('#danger');
  await tap('#site-track [data-site="1"]');
  assert.deepEqual(await snap(),initial);
  await tap('#quick-sound'); await page.waitForSelector('#quick-sound[aria-pressed=true]');
  await page.screenshot({path:path.join(output,'crown-start.png')});
  assert.match(await page.innerText('#march'), /2手番/);
  await tap('#march');
  await page.keyboard.press('Shift+s');
  assert.equal(await page.isEnabled('#end-turn'),true);
  assert.equal((await snap()).currentTurn,1);
  await tap('#end-turn');
  await page.waitForFunction(()=>document.querySelector('#turn').textContent==='2');
  const after=await snap();
  assert.equal(after.parties['party-1'].location,'-1,0,1');
  assert.equal(after.crown.rounds.length,1);
  assert.equal(after.kingdoms['kingdom-2'].stockpiles.gold,54);
  assert.ok(after.commandLog.some(c=>c.type==='AttackParty'));
  await cell(1,0);
  assert.match(await page.innerText('#battle-impact'),/与ダメージ/);
  await page.screenshot({path:path.join(output,'crown-battle.png')});
  await tap('#battle-go');
  assert.equal((await snap()).parties['party-1'].attacksRemaining,0);
  await tap('.hud-nav [data-hud-open=menu]'); await tap('#continue-crown');
  assert.deepEqual(await snap(),after);
  checks.push('crown setup, audio, threat toggle, map movement, bulk deferral, AI handoff, attack preview, attack and independent autosave');

  // Construct a genuine four-round seal via the same command path as play.
  const fixture = await page.evaluate(async () => {
    const {createCrownGameState} = await import('./src/core/crown-scenario.js');
    const {HumanController} = await import('./src/core/human-controller.js');
    const {RuleSystem} = await import('./src/core/rule-system.js');
    const {pendingTurnTasks} = await import('./src/core/turn-tasks.js');
    let s=createCrownGameState(), h=new HumanController(s.activePlayerId);
    const run=cmd=>{ const r=RuleSystem.execute(s,cmd); if(!r.ok) throw Error(r.reason); s=r.state; };
    run(h.startTurn(s));
    for (let i=0;i<10;i++) {
      h=new HumanController(s.activePlayerId);
      if(i===0) run(h.moveParty(s,'party-1',['-2,0,2','-1,0,1']));
      if(i===2) run(h.moveParty(s,'party-1',['0,0,0']));
      for (const t of pendingTurnTasks(s)) run(h.skipTurnAction(s,t.id));
      run(h.endTurn(s));
    }
    return s;
  });
  await load(fixture); await tap('#race-action');
  assert.match(await page.innerText('#seal-count'),/×1/);
  await tap('[data-edict=treasury]');
  const spent=await snap();
  assert.equal(spent.kingdoms['kingdom-1'].stockpiles.gold, fixture.kingdoms['kingdom-1'].stockpiles.gold+84);
  await load(spent); await tap('#race-action');
  assert.equal(await page.isDisabled('[data-edict=treasury]'),true);
  await tap('#hud-close');
  checks.push('earned seal can be spent once on a decree and cannot be reused by saving and reloading');
  await page.setViewportSize({width:390,height:844});
  await page.goto(base + '?mode=crown&seed=774&level=sovereign');
  await page.waitForSelector('#resources img');
  assert.equal((await snap()).seed,774);
  await tap('#site-track [data-site="0"]');
  await page.screenshot({path:path.join(output,'crown-mobile.png')});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth && document.documentElement.scrollHeight<=innerHeight));
  await page.emulateMedia({reducedMotion:'reduce'});
  for (let i=0;i<15;i++) {
    if(await page.textContent('#active-kingdom')==='対局終了') break;
    if(await page.isVisible('#skip-rest')) await tap('#skip-rest');
    else if(await page.isVisible('#skip-current-action')) await tap('#skip-current-action');
    const turn=await page.textContent('#turn');
    await tap('#end-turn');
    await page.waitForFunction(t=>document.querySelector('#turn').textContent!==t || document.querySelector('#active-kingdom').textContent==='対局終了',turn);
  }
  const over=await snap();
  assert.equal(over.gameResult.winnerId,'kingdom-2');
  assert.equal(await page.isDisabled('#end-turn'),true);
  await load(over); assert.deepEqual(await snap(),over);
  await page.screenshot({path:path.join(output,'crown-finish.png')});
  checks.push('mobile crown link, site focus, reduced motion, victory lockout and result restoration');
  await tap('#race-action');
  assert.equal(await page.locator('#point-sources>div').count(),4);
  assert.match(await page.textContent('#crown-result'), /敗北/);
  assert.match(await page.textContent('#honours-count'), /0 \/ 6/);
  await page.screenshot({path:path.join(output,'crown-report.png')});
  await tap('#rematch');
  const retry=await snap();
  assert.equal(retry.currentTurn,1);
  assert.equal(retry.seed,over.seed);
  assert.equal(retry.crown.level,over.crown.level);
  assert.deepEqual(retry.crown.rounds,[]);
  assert.equal(retry.gameResult,null);
  await load(over); await tap('#race-action'); await tap('#new-front');
  const other=await snap();
  assert.notEqual(other.seed,over.seed);
  assert.equal(other.crown.level,over.crown.level);
  assert.equal(other.currentTurn,1);
  checks.push('mobile score breakdown, rematch and alternate battlefield respect difficulty, seed and clean start');
  assert.deepEqual(errors,[]);
  await page.close();
}
