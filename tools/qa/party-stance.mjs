import assert from 'node:assert/strict';
import path from 'node:path';

export async function partyStanceQA(page,url,output) {
  const click = selector => page.locator(selector).first().click();
  const settled = () => page.waitForFunction(() => !document.querySelector('#map').dataset.focusing);
  const stance = mode => '#stance-actions [data-stance="'+mode+'"]';
  const select = async () => {
    await click('.hud-nav [data-hud-open=roster]');
    await click('[data-select-party="party-1"]');
    await page.keyboard.press('Escape');
    await settled();
  };
  const advance = async () => {
    await click('#skip-rest');
    await click('#end-turn');
    await page.waitForFunction(()=>document.querySelector('#turn').textContent==='2' && !document.querySelector('#next-turn-action').hidden);
    await settled();
  };
  await page.setViewportSize({width:1440,height:900});
  await page.goto(url);
  assert.ok(await page.isDisabled(stance('heal')));
  await page.screenshot({path:path.join(output,'stance-desktop.png')});
  // Sample real rendered frames. Ensure the old tile stays visible briefly,
  // the camera passes intermediate positions and the zoom stays fixed.
  const motion=await page.evaluate(async () => {
    const canvas=document.querySelector('#map'), start=canvas._layout.center.x;
    const t=performance.now();
    document.querySelector('#stance-actions [data-stance=wait]').click();
    const xs=[];
    do {
      await new Promise(requestAnimationFrame);
      xs.push(canvas._layout.center.x-start);
    } while (canvas.dataset.focusing && performance.now()-t<3000);
    return {elapsed:performance.now()-t,xs};
  });
  assert.ok(motion.elapsed>600 && motion.xs.some(x=>x>0 && x<motion.xs.at(-1)),JSON.stringify(motion));
  assert.ok(Math.abs(motion.xs.at(-1)-38*Math.sqrt(3))<1);
  assert.equal(await page.innerText('#map-zoom'),'100%');
  assert.equal(await page.innerText('#map-mode'),'都市を操作中');
  await select();
  assert.match(await page.innerText('#party-status'),/待機中/);
  await click(stance('wake'));
  assert.match(await page.innerText('#party-detail'),/移動力 2\/2/);
  await page.keyboard.press('f');
  await settled();
  assert.equal(await page.locator('[data-turn-task="party:party-1"]').count(),0);
  await advance();
  await select();
  assert.match(await page.innerText('#party-status'),/防御中 ＋6/);
  await page.screenshot({path:path.join(output,'fortified.png')});
  await click(stance('wake'));
  await page.locator('#map').focus();
  for (let i=0; i<4; i++) await page.keyboard.press('ArrowRight');
  await page.keyboard.press('n');
  await page.waitForSelector('#map[data-focusing]');
  await page.keyboard.press('ArrowDown');
  assert.equal(await page.getAttribute('#map','data-focusing'),null);
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.keyboard.press('n');
  assert.equal(await page.getAttribute('#map','data-focusing'),null);
  await page.emulateMedia({reducedMotion:'no-preference'});

  await page.setViewportSize({width:390,height:844});
  await page.evaluate(async () => {
    const {createKingdomGame}=await import('/src/core/continent.js');
    const {enableTurnFlow}=await import('/src/core/turn-tasks.js');
    const {enableLand}=await import('/src/systems/land-system.js');
    const {RuleSystem}=await import('/src/core/rule-system.js');
    const {HumanController}=await import('/src/core/human-controller.js');
    const h=new HumanController('kingdom-1');
    let s=enableTurnFlow(enableLand(createKingdomGame(117)));
    s=RuleSystem.execute(s,h.startTurn(s)).state;
    const u=s.units[s.parties['party-1'].leaderUnitId];
    u.currentHp=u.hp=u.maxHp-8;
    localStorage.setItem('kingdom-unified-v1',JSON.stringify(s));
  });
  await page.reload();
  await click('[data-hud-open=menu]');
  if (await page.isVisible('#save-slot')) await page.selectOption('#save-slot','kingdom-unified-v1');
  await click('#load');
  await page.waitForSelector('#load',{state:'hidden'});
  assert.ok(await page.isEnabled(stance('heal')));
  await page.screenshot({path:path.join(output,'stance-phone.png')});
  for (const mode of ['wait','fortify','heal']) {
    const visible = await page.locator(stance(mode)).evaluate(b => {
      const box=b.getBoundingClientRect();
      return document.elementFromPoint(box.left+box.width/2,box.top+box.height/2)===b;
    });
    assert.ok(visible,mode);
  }
  await click(stance('heal'));
  await settled();
  await advance();
  assert.equal(await page.locator('[data-turn-task="party:party-1"]').count(),1);
  assert.ok(await page.isDisabled(stance('heal')));
  assert.match(await page.innerText('#party-detail'),/移動力 2\/2/);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390);
  console.log('PASS • wait and wake, fortification, automatic recovery, focus easing, interruption, reduced motion and phone controls');
}
