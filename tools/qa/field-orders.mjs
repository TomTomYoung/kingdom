import assert from 'node:assert/strict';
import path from 'node:path';

export async function fieldOrdersQA(page,url,output) {
  const click=selector=>page.locator(selector).first().click();
  const menu=()=>click('[data-hud-open=menu]');
  const load=async()=>{
    await page.reload();await menu();if (await page.isVisible('#save-slot')) await page.selectOption('#save-slot','kingdom-unified-v1');
    await click('#load');
    await page.waitForFunction(()=>document.querySelector('#message').textContent.includes('ロード') || document.querySelector('#hud-drawer').hidden);
    await page.keyboard.press('Escape');
  };
  const data=async()=>{
    await page.evaluate(()=>localStorage.removeItem('kingdom-unified-v1'));
    await menu();await click('#save');
    await page.waitForFunction(()=>localStorage.getItem('kingdom-unified-v1')?.startsWith('kingdom-gz1:'));
    return page.evaluate(async()=>JSON.parse(await (await import('/src/ui/large-save.js')).decompressSave(localStorage.getItem('kingdom-unified-v1'))));
  };
  const point=async(dx=0)=>{
    const box=await page.locator('#map').boundingBox();
    return [box.x+box.width/2+dx*38*Math.sqrt(3),box.y+box.height/2];
  };
  const army=async(offset=0)=>{
    await page.mouse.click(...await point(offset));
    await page.waitForSelector('[data-order="melee"]');
  };
  const fixture=async()=>{
    await page.goto(url);
    await page.evaluate(async()=>{
      const {createKingdomGame}=await import('/src/core/continent.js');
      const {enableTurnFlow}=await import('/src/core/turn-tasks.js');
      const {enableLand}=await import('/src/systems/land-system.js');
      const {command}=await import('/src/core/commands.js');
      const {RuleSystem}=await import('/src/core/rule-system.js');
      const {chart}=await import('/src/systems/exploration.js');
      const s=RuleSystem.execute(enableLand(enableTurnFlow(createKingdomGame(117))),
        command('StartTurn','kingdom-1',1,{},'field')).state;
      s.kingdoms['kingdom-1'].stockpiles.mana=30;
      const q=s.parties['party-2'];
      q.location='-9,0,9';
      for (const id of q.unitIds) s.units[id].location=q.location;
      for (const id of s.turnOrder) chart(s,id);
      localStorage.setItem('kingdom-unified-v1',JSON.stringify(s));
    });
    await load();await army(1);
  };
  await page.setViewportSize({width:1440,height:900});
  await fixture();
  const target=await point(2);
  await page.mouse.move(...target);
  assert.match(await page.innerText('#field-preview'),/近接 5体.*反撃/);
  await page.screenshot({path:path.join(output,'field-preview.png')});
  await page.mouse.click(...target,{button:'right'});
  assert.equal((await data()).commandLog.at(-1).payload.attackType,'melee');
  await fixture();
  await click('[data-order="ranged"]');
  await page.mouse.click(...await point(-1));
  assert.equal(await page.getAttribute('[data-order="ranged"]','aria-pressed'),'true');
  await page.mouse.move(...target);
  assert.match(await page.innerText('#field-preview'),/物理射撃 3体.*反撃なし/);
  await page.mouse.click(...target);
  assert.equal((await data()).commandLog.at(-1).payload.attackType,'ranged');
  await page.setViewportSize({width:390,height:844});
  await fixture();
  await click('[data-order="ranged"]');
  await page.keyboard.press('Escape');
  assert.equal(await page.getAttribute('[data-order="ranged"]','aria-pressed'),'false');
  await click('[data-order="arcane-bolt"]');
  await page.mouse.move(...await point(2));
  await page.screenshot({path:path.join(output,'field-magic-phone.png')});
  assert.match(await page.innerText('#field-preview'),/魔弾.*魔力/);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390);
  await page.mouse.click(...await point(2));
  const after=await data();
  assert.equal(after.commandLog.at(-1).payload.abilityId,'arcane-bolt');
  assert.equal(after.kingdoms['kingdom-1'].stockpiles.mana,24);
  await page.setViewportSize({width:1440,height:900});
  await page.goto(url);await army();
  await page.mouse.move(...await point(-2));
  assert.match(await page.innerText('#field-preview'),/自動進軍.*2手番/);
  await page.mouse.click(...await point(-2),{button:'right'});
  const first=await data();
  assert.deepEqual(first.fieldMarch,[['party-1','-12,0,12']]);
  await load();await page.mouse.click(...await point());
  assert.ok(await page.isVisible('#cancel-march'));
  await click('[data-hud-open=research]');await click('[data-advance]');
  await page.waitForSelector('[data-advance]:enabled');
  const second=await data();
  assert.equal(second.currentTurn,2);
  assert.equal(second.parties['party-1'].location,'-12,0,12');
  assert.equal(second.fieldMarch,undefined);
  console.log('PASS • direct melee, strict targeting, magic on mobile, saved automatic march through worker turn');
}
