import assert from 'node:assert/strict';
import { scenarios } from '../../src/ui/turn-guide.js';

export async function verifyOpening(browser, base, checks) {
  const page = await browser.newPage({ viewport: { width: 375, height: 755 }, hasTouch: true, isMobile: true });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(5000);
  const tap = selector => page.tap(selector);
  const menu = () => tap('[data-hud-open="menu"]');
  const save = async () => {
    await menu();
    await tap('#save');
    const state = await page.evaluate(() => JSON.parse(localStorage.getItem('kingdom-m1-save')));
    await tap('#hud-close');
    return state;
  };
  async function start(mode) {
    await page.goto(base + '?mode=' + mode);
    await page.waitForSelector('#resources img');
    assert.deepEqual(errors, []);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
  for (const mode of [...Object.keys(scenarios), 'constructor']) {
    await start(mode);
    const expected = mode === 'constructor' ? 'single' : mode;
    assert.equal(await page.inputValue('#game-mode'), expected);
    assert.equal(await page.textContent('#mode-description'), scenarios[expected]);
    assert.equal(await page.isVisible('#turn-guide'), expected === 'single');
  }
  checks.push('all eight mode links open the requested scenario and unknown links fall back to single');

  await tap('#guide-hide');
  assert.ok(await page.isHidden('#turn-guide'));
  await tap('[data-hud-open="help"]');
  await tap('#show-guide');
  assert.ok(await page.isVisible('#guide-action'));
  const before = await save();
  await tap('#next-turn-action');
  assert.match(await page.textContent('#guide-action'), /候補を見る/);
  await tap('#guide-action');
  assert.ok(await page.isEnabled('#map-move'));
  assert.deepEqual(await save(), before);
  await tap('#map-move');
  assert.notEqual((await save()).parties['party-1'].location, before.parties['party-1'].location);
  checks.push('a touch preview changes no saved data and the separate move button commits the route');

  for (const [route, total, gold, culture] of [['produce', 5, 110, 10], ['buy', 3, 26, 12]]) {
    await start('single');
    await tap('#guide-action');
    for (const button of ['#plan-produce', '#plan-buy']) {
      assert.ok(await page.locator(button).evaluate(el => {
        const box = el.getBoundingClientRect();
        return document.elementFromPoint(box.x + box.width/2, box.bottom - 2) === el;
      }), button + ' must fit without scrolling');
    }
    await tap('#plan-' + route);
    assert.ok(await page.isHidden('#hud-drawer'));
    for (let turn = 1; turn <= total; turn++) {
      let pending = 0;
      while (await page.isVisible('#skip-current-action')) {
        assert.ok(++pending <= 3);
        if (await page.textContent('#next-turn-action') === '研究を選ぶ') {
          await tap('#guide-action');
          await page.selectOption('#research-target', 'writing');
          await tap('#research-select');
          assert.ok(await page.isHidden('#hud-drawer'));
        } else {
          await tap('#skip-current-action');
        }
      }
      assert.doesNotMatch(await page.textContent('#guide-title'), /達成/);
      await tap('#end-turn');
      assert.equal(await page.textContent('#turn'), String(turn + 1));
      if (turn === 1) {
        const checkpoint = await save();
        await page.reload();
        await menu();
        await tap('#load');
        assert.deepEqual(await save(), checkpoint);
      }
    }
    assert.match(await page.textContent('#guide-title'), /達成/);
    const state = await save();
    const kingdom = state.kingdoms['kingdom-1'];
    assert.ok(state.cities['city-1'].buildings.includes('monument'));
    assert.equal(kingdom.stockpiles.gold, gold);
    assert.equal(kingdom.progress.culture, culture);
    assert.equal(Object.values(state.world.tiles).filter(t => t.territoryCityId === 'city-1').length, 8);
    await tap('#guide-action');
    assert.ok(await page.isHidden('#turn-guide'));
    checks.push(route + ' reaches 8 tiles after ' + total + ' settlements including a reload');
  }
  assert.deepEqual(errors, []);
  await page.close();
}
