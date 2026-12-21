import { forecastCity } from '../systems/yield-system.js';
import { landName } from '../world/land.js';
import { RULESET } from '../core/ruleset.js';
import { getCityTerritoryTiles } from '../systems/city-territory.js';
import { productionForecast } from './production-queue.js';

export const scenarios = {
  continent: '大陸争覇。自国とAI 3か国または5か国が独立して行動します。全都市を制圧するか魔王を倒せば勝利。魔王にとどめを刺した国が勝者です。新規マップの「自由都市・遺産」で使節を送り、徴兵や交易、世界遺産の建設ができます。',
  chronicle: '一人用・年代記。研究／魔力／文化を並行して進め、都市に区画を置きます。Rで発展図・迷宮遠征。「討伐」から魔境に進み魔王を倒すと勝利。ターン制限なし。',
  crown: '名声36以上の単独首位、繁栄を2ターン維持、全都市制圧のいずれかで勝利。魔王討伐でも即勝利です。第30ターンは名声で決着します。',
  single: '自分のペースで都市を育てます。最初の目標はモニュメントの建設と、領土を8マスに広げることです。',
  settlement: '開拓者と護衛で、最初の都市から4マス以上離れた土地へ。移動力を1以上残して都市を建設します。',
  'two-cities': '二つの都市を切り替え、それぞれの生産を決めます。研究には両都市の科学を使います。',
  'ai-conquest': '全都市制圧か魔王討伐で勝利です。ターンを終了すると相手が動きます。',
  'ai-reinforcements': '敵の部隊を全滅させると勝利です。相手も生産や購入で部隊を増やします。',
  'ai-skirmish': '敵の部隊を全滅させると勝利です。ターンを終了すると相手が動きます。',
  duel: '同じ端末で両国を交互に操作します。両国の手番が終わると生産や研究が進みます。',
  'ranged-duel': '遠隔部隊のいる二国を同じ端末で交互に操作します。両国の手番を終えると次のターンです。',
};
export function initialMode(search) {
  const requested = new URLSearchParams(search).get('mode');
  return Object.hasOwn(scenarios, requested) ? requested : 'single';
}

export function taskName(task) {
  if (task.kind === 'party') return '部隊 ' + task.entityId.replace(/^party-/, '');
  if (task.kind === 'unit') return task.label.replace(/ unit-(\d+)$/, ' $1');
  return task.label;
}

export function taskButton(task) {
  if (!task) return '次の行動';
  return { expedition:'遠征隊に指示',party:'部隊に指示', unit:'部隊を編成', production:'生産を選ぶ', research:'研究を選ぶ',
    bombardment:'都市の指示' }[task.kind] ?? '次の行動';
}

// This optional goal is derived from the city, including older saves. It
// neither replaces the scenario's win condition nor adds commands to history.
export function capitalPlan(state, playerId) {
  if (state.scenarioId || state.turnOrder.length !== 1 || state.gameResult) return null;
  const city = forecastCity(state,state.cities['city-1']);
  if (city?.ownerId !== playerId) return null;
  const built = city.buildings.includes('monument');
  const active = city.production.currentItemId === 'monument';
  const count = getCityTerritoryTiles(state, city).length;
  const price = RULESET.items.monument.purchaseOptions.gold;
  const gold = state.kingdoms[playerId].stockpiles.gold;
  const { progress, cost, turns } = productionForecast(city, ['monument'])[0];
  return { city, active, built, count, price, gold, progress, cost, turns, done: built && count >= 8 };
}

function describePlan(plan, state) {
  const { city, active, built, count, progress, cost, turns, price, gold } = plan;
  const current = RULESET.items[city.production.currentItemId];
  const production = current && !active ? `現在の「${current.name}」を中断し、進捗は残します。` : '';
  const duration = turns === null ? '現在の生産力では完成しません。' : `毎ターン生産力${city.yieldSummary.production}で、あと${turns}ターン。`;
  const culture = city.localCultureProgress;
  const intro = `${city.name}にモニュメントを建て、領土を8マス以上に広げましょう。文化が${RULESET.cultureExpansionCost}貯まると領土が増えます。`;
  const status = `領土 ${count}マス　都市の文化 ${culture} / ${RULESET.cultureExpansionCost}`;
  const builtText = built ? '建設済みです。毎ターンの文化に2が加わります。' : '';
  const message = plan.done ? `第${state.currentTurn}ターン　${city.name}の領土は${count}マスです。引き続き自由に都市を育てられます。` : intro;
  return { status, message, builtText,
    production: `進捗 ${progress} / ${cost}。${duration}${production}`,
    purchase: gold >= price ? `残金は${gold - price} Gold。すぐ別の生産を始められます。` :
      `現在の国庫は${gold} Gold。購入にはあと${price-gold} Gold必要です。` };
}

export function renderPlan(plan, state, canAct) {
  const el = id => document.getElementById(id);
  el('plan-content').hidden = !plan;
  el('plan-other').hidden = !!plan;
  el('plan-other').textContent = scenarios[state.scenarioId] ?? '「メニュー」で単独開拓を選ぶと、都市の建設目標に挑戦できます。';
  if (!plan) return;
  const view = describePlan(plan, state);
  el('plan-title').textContent = plan.done ? '開拓目標を達成しました' : '最初の開拓目標';
  el('plan-intro').textContent = view.message;
  el('plan-land').textContent = view.status;
  el('plan-built').textContent = view.builtText;
  el('plan-built').hidden = !plan.built;
  el('plan-options').hidden = plan.built;
  el('plan-work').textContent = view.production;
  el('plan-budget').textContent = view.purchase;
  el('plan-produce').textContent = plan.active ? '建設中' : '生産で建てる';
  el('plan-produce').disabled = !canAct || plan.active;
  el('plan-buy').textContent = plan.price + ' Goldで購入';
  el('plan-buy').disabled = !canAct || plan.gold < plan.price;
}

export function guideText(plan, first, partyPrompt, route, selectedTile, turn) {
  if (partyPrompt) {
    const move = first.actions.includes('移動');
    const ready = move && route;
    return {
      title: `${taskName(first)}の行動`,
      text: ready ? `${landName(selectedTile)}へ移動力${route.cost}。下の「ここへ移動」で確定します。` :
        move ? '点線のマスを選びます。今は動かさないなら下の「スキップ」を押します。' : '行動一覧から指示を選ぶか、この手番だけスキップできます。',
      action: move ? 'preview' : 'list', button: move ? ready ? '別の候補' : '候補を見る' : '行動一覧',
    };
  }
  if (!plan) return null;
  const { city, active, built, done, count, progress, cost } = plan;
  const title = done ? '開拓目標を達成' : built ? `領土 ${count} / 8マス` :
    active ? `建設 ${progress} / ${cost}　領土 ${count}マス` : '単独開拓　最初の目標';
  if (done) return { title, text: `${city.name}にモニュメントが完成し、領土が${count}マスに広がりました。`, action:'dismiss', button:'続ける' };
  if (!active && !built) return { title, text:`${city.name}にモニュメントを建て、領土を8マスに広げましょう。`, action:'plan', button:'建て方を選ぶ' };
  const hint = {
    party:'部隊を動かすか、今はその場に残すなら「スキップ」を押します。',
    production:'次の生産を決めましょう。空けておくなら「スキップ」を押します。',
    research:'研究を選びます。「文字」を研究すると図書館を建てられます。',
    unit:'待機中のユニットを部隊に編成できます。',
  };
  return first ? { title, text:hint[first.kind] ?? '未処理の行動を確認しましょう。', action:'next', button:taskButton(first) } :
    { title, text:`第${turn}ターンの指示が揃いました。下の「ターンを終了」で生産と研究が進みます。`, action:'plan', button:'進捗を見る' };
}
