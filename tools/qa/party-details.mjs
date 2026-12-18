import assert from 'node:assert/strict';

export async function verifyPartyDetails({ page, fresh, save, close, checks }) {
  await page.setViewportSize({ width:1366, height:768 });
  await fresh('crown');
  const before = await save();
  const details = page.locator('#party-details');
  const open = () => page.click('#hud-context-actions [data-hud-open="party"]');
  await open();
  assert.equal(await details.locator('.pd-member').count(), 5);
  assert.equal(await details.locator('.pd-member img').count(), 5);
  assert.match(await details.innerText(), /戦士 ×2.*弓兵 ×2.*弩砲 ×1/);
  assert.match(await details.innerText(), /集団防御/);
  assert.match(await details.innerText(), /魔弾 1〜2マス/);
  assert.match(await details.locator('.pd-bands').innerText(), /3マス\s+1体/);
  for (const [width,height] of [[1366,768],[1280,720],[390,844],[844,390]]) {
    await page.setViewportSize({width,height});
    const fit = await page.locator('#hud-drawer-body').evaluate(body => ({
      horizontal: body.scrollWidth <= body.clientWidth + 1,
      vertical: body.scrollHeight <= body.clientHeight + 1,
    }));
    assert.deepEqual(fit, { horizontal:true, vertical:true }, 'party report at ' + width + 'x' + height);
  }
  await page.setViewportSize({width:1366,height:768});
  await details.locator('[data-member="unit-5"]').click();
  assert.match(await page.innerText('#unit-content'), /弩砲/);
  await page.locator('#unit-content').getByRole('button',{name:'部隊詳細'}).click();
  assert.equal(await details.getAttribute('data-party'),'party-1');
  await details.getByRole('button',{name:'部隊一覧'}).click();
  await page.click('[data-party-details="party-3"]');
  assert.equal(await details.locator('.pd-member').count(),2);
  assert.equal(await details.getAttribute('data-party'),'party-3');
  await page.selectOption('#hud-view-select','combat');
  await page.selectOption('#combat-target','party-2');
  await open();
  assert.equal(await details.getAttribute('data-party'),'party-2');
  assert.match(await details.innerText(),/敵軍/);
  assert.match(await page.innerText('#party-status'),/部隊 3/);
  await details.getByRole('button',{name:'自軍へ'}).click();
  assert.equal(await details.getAttribute('data-party'),'party-3');
  await close();
  assert.deepEqual(await save(),before);
  await page.click('#deselect-party');
  assert.equal(await page.locator('[data-hud-open="party"]').isVisible(),false);
  await page.click('.hud-nav [data-hud-open="roster"]');
  await page.selectOption('#hud-view-select','party');
  assert.equal(await details.locator('.pd-member').count(),0);
  await close();
  checks.push('Party details fit four viewports, follow member and army selection and preserve orders, save data, logs and RNG');
}
