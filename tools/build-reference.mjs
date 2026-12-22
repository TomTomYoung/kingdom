// Run from the repository root. Read the same requirements and costs as the game.
import { readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { knowledge, tracks, eras, plans, allItems, allUnits, itemId, route } from '../src/core/chronicle.js';
import { initializeUnitAbilities, ABILITIES } from '../src/core/abilities.js';
import { expeditionEffect, depths, roles, services } from '../src/systems/expedition-data.js';
import { vessels } from '../src/core/naval-data.js';
import { wildNames } from '../src/systems/frontier.js';
import { relief, geology, vegetation, deposits } from '../src/world/land.js';

import { faithBuildings } from '../src/systems/faith.js';

const stats = { food:'食料', production:'生産', gold:'金貨', science:'科学', mana:'魔力', culture:'文化' };
const bonus = x => Object.entries(x ?? {}).filter(([,v])=>v).map(([k,v])=>stats[k]+(v>0?'＋':'')+v).join('、');
const join = xs => xs.join('・') || 'なし';
const cumulative = name => Object.keys(tracks).map(t => route(name).map(n=>knowledge.get(n))
  .reduce((sum,k)=>sum+(k.track===t?k.cost:0),0)).join(' / ');
const links = {
  狩猟団:'蛍石の迷宮の調査', 魔力感知:'国の魔力供給が毎ターン1から2へ',
  測量と造船:'輸送船と哨戒艇を解禁', 精密加工:'測量と造船の習得で弩砲艦を解禁', 蒸気輸送:'測量と造船の習得で装甲艦を解禁',
  工学:'架橋を解禁、全軍が魔境を通行可能', 広域結界:'全軍が魔境を通行可能', 近代医学:'全軍が魔境を通行可能',
};
const rules = {
  学術区:'丘陵・山地で科学＋1、完成した魔法区で科学＋2', 魔法区:'霊脈で魔力＋3',
  商業区:'港湾区で金貨＋4、冒険者街で金貨＋3', 精霊区:'森林で食料＋1と魔力＋1',
  港湾区:'海に接する陸地。この区画での進水は金貨10引き', 軍港区:'海に接する陸地。この区画での進水は金貨20引き', 迷宮開発区:'迷宮入口に隣接', 神域:'一国に一つ',
  元素魔法院:'三専門から一都市一つ', 白魔法院:'三専門から一都市一つ', 黒魔法院:'三専門から一都市一つ',
};
const entries = [...knowledge.values(), ...plans.values()];
const key = k => k.name;
const byEra = (a,b)=>a.era-b.era;
const discover = [...knowledge.values()].map(k => ({
  name:k.name, kind:tracks[k.track], era:k.era, needs:join(k.needs), cost:k.cost, total:cumulative(k.name),
  next:join(entries.filter(e=>e.needs.includes(k.name)).map(key)), effect:links[k.name]??'',
}));
const kinds = { unit:'兵種', district:'区画', city:'都市施設', building:'区画内施設', civilian:'開拓者' };
const items = [...plans.values(),{name:'開拓者',kind:'civilian',era:1,needs:[]}].sort(byEra).map(p=>{
  const {name,kind,era,needs,detail}=p;
  const id=itemId(name), a=allItems[id], u=allUnits[id];
  const row={name,kind:kinds[kind],era,needs:join(needs),total:kind==='civilian'?'0 / 0 / 0':cumulative(name),
    price:a.productionCost+' / '+(a.purchaseOptions.gold??'不可'), effect:expeditionEffect(name)||''};
  if(u) {
    const soldier={...u,typeId:id,abilityStates:{},charges:{}};
    initializeUnitAbilities({activeAbilityVersion:3},soldier);
    row.attack=[u.meleeStrength,u.rangedStrength,soldier.magicStrength].join(' / ');
    row.defense=[u.defenseStrength,u.armor,u.resistance].join(' / ');
    row.range=u.range;
    row.ability=Object.keys(soldier.abilityStates).map(k=>ABILITIES[k].name).join('・');
  } else {
    row.yield=id==='walls'?'城壁耐久60':id==='monument'?'文化＋2':bonus(a.yields);
    if(faithBuildings.includes(name))row.yield+='、信仰＋1';
    row.rule=rules[name]??'';
    if(kind==='building') row.district=detail;
  }
  return row;
});
assert.deepEqual([...Object.values(tracks),...Object.values(kinds)].map(k=>[...discover,...items].filter(x=>x.kind===k).length),[30,30,30,111,42,20,165,1]);
assert.equal(items.filter(x=>x.effect).length,roles.size+services.size);
const land=[relief,geology,vegetation,deposits].map(group=>Object.values(group).map(x=>[x.name,x.resource,bonus(x.yields)]));
const wild=eras.map((e,i)=>[i+1,e,wildNames.band[i],wildNames.nest[i]]);
const data={eras,discover,items,depths,wild,land,vessels};
if(process.argv.includes('--json')) {
  console.log(JSON.stringify(data));
  process.exit(0);
}
const table=(headers,rows)=>[headers,headers.map(()=>'---'),...rows]
  .map(r=>'| '+r.map(v=>v===''?'—':v).join(' | ')+' |').join('\n');
const toc='[宗教と信仰](FAITH.md) ・ [遊び方](UNIFIED.md) ・ [発展90項目](RESEARCH.md) ・ [陸上兵種111種・開拓者・海軍3種](UNITS.md) ・ [区画42種](DISTRICTS.md) ・ [施設185種](BUILDINGS.md) ・ [遠征](EXPEDITION.md)';
function write(path,title,blocks) {
  const body=['# '+title,toc,...blocks,'[定義データ](../src/core/chronicle-data.js) ・ [算出規則](../src/core/chronicle.js) ・ [表の再生成](../tools/build-reference.mjs)'].join('\n\n')+'\n';
  if(process.argv.includes('--check')) {
    if(readFileSync('doc/'+path+'.md','utf8')!==body) throw Error('再生成が必要です '+path);
  } else writeFileSync('doc/'+path+'.md',body);
}
const cost='累計は未習得の状態から必要な科学 / 魔力 / 文化。共通の前提は一度だけ数え、施設の建設費や兵の生産費は含めない。';
const price='費用は生産 / 購入金貨。どちらか一方を支払う。';
write('RESEARCH','研究・魔力・文化の全90項目',[
  'Rで「研究」を開き、目標を選ぶ。「総覧」では欲しい兵種や施設から必要な研究を一括予約できる。各国が毎ターン、各系統で最大1件ずつ、合計最大3件を習得する。同じ世代の全項目を取る必要はない。',
  '科学と文化の残りは累計獲得量から習得済みと研究途中の投入分を引いた値。魔力には国庫の備蓄下限を設定できる。途中で目標を変えても投入分は残る。都市の領土拡大用の文化は別に蓄積する。',
  '弓兵の追加生産には青銅加工、弩砲には製鉄と工学が要る。軍師には兵法と公共教育に加え、登用都市に参謀区と兵法所が必要。狩猟団を習得すれば既存の部隊で迷宮を調査できる。洞窟案内人の育成にはさらに冒険者街と冒険者ギルドが要る。',
  '単価の資源は研究が科学、魔力が魔力、文化が文化。'+cost+'「次の項目」はこの項目を直接要求する研究・生産物。併記された他の前提、建設場所、都市内の施設も確認する。地図上の効果は代表例を示す。',
  ...Object.values(tracks).flatMap(k=>['## '+k,table(['世代','項目','直接の前提','単価','累計','次の項目','関連効果'],discover.filter(r=>r.kind===k).sort(byEra).map(r=>[r.era,r.name,r.needs,r.cost,r.total,r.next,r.effect]))]),
]);
function group(kind,cols,split=true) {
  const rows=items.filter(x=>x.kind===kind);
  return (split?eras.map((e,i)=>['第'+(i+1)+'世代　'+e,rows.filter(r=>r.era===i+1)]):[[kind,rows]])
    .filter(([,rs])=>rs.length).flatMap(([name,rs])=>['## '+name,table(Object.values(cols),rs.map(r=>Object.keys(cols).map(k=>r[k])))]);
}
const base={name:'名称',needs:'直接の前提',price:'費用',total:'累計'};
const soldier={...base,attack:'近接 / 遠隔 / 魔法',defense:'防御 / 装甲 / 抵抗',range:'射程',ability:'能動能力',effect:'遠征効果'};
write('UNITS','陸上兵種111種・開拓者・海軍3種',[
  '狩猟犬は第1世代から生産可能。編入すると視界が2から4マスに伸び、放浪者への与ダメージが1.5倍になり、2マス以内のネズミから食料を守る。',
  '初期配備の戦士2・弓兵2・弩砲1と自由都市の期限付き徴兵には、自都市の生産条件を適用しない。戦士は111種に含み、開拓者は別枠。'+price+cost,
  '値は新規対局での初期能力。結束や護衛を適用する前の数値で、魔法戦闘力があっても使える術は能動能力欄で確認する。遠征効果は同じ兵種を重ねても一度。軍師の常時強化や暗殺系の専用処理、転職による経験の引き継ぎは構想段階。通常の照準と護衛は[戦闘の手引き](../wiki/rules/combat.md)を参照。',
  ...group('兵種',soldier),...group('開拓者',soldier,false),
  '## 海軍3種',
  '全艦に「測量と造船」が必要。自領の海岸か、自国の戦闘部隊を置いた未所有の海岸で「橋・海軍」を開き、進水先を選ぶ。金貨は割引前の建造費。[架橋・渡海・海戦の手順](LAND.md#架橋渡海海戦)',
  table(['艦種','追加研究','金貨','移動','射程','HP','遠隔','防御','装甲','用途'],
    Object.entries(vessels).map(([name,v])=>[name,v.tech==='測量と造船'?'':v.tech,v.gold,v.speed,v.range,v.hp,v.attack,v.defense,v.armor,v.role])),
]);
const facility={era:'世代',...base,yield:'基本産出・耐久',rule:'隣接・制限',effect:'遠征効果'};
write('DISTRICTS','区画42種の建設条件と産出',[
  '区画は建設地を選んで生産する。金貨で即時購入できない。人口1〜3人で1枠、4〜6人で2枠、以降3人ごとに増え、22人で上限8枠。予約中も枠と土地を使う。中止すると土地は作業候補に戻る。'+cost,
  '都市の空き領土を使う。都市中心、水域、迷宮入口、自由都市や自然遺産の区域、敵のいる場所には着工できない。隣接は周囲6マスで種類ごとに一度。区画は完成済み、地形は区画で置き換わっていないマスだけを数える。',
  ...group('区画',facility,false),
]);
write('BUILDINGS','都市施設20種と区画内施設165種',[
  '都市施設は区画の外で建設する。区画内施設には同じ都市で完成した所属区画と前提施設が必要。元素魔法院・白魔法院・黒魔法院は一都市一つ。'+price+cost,
  '産出は毎ターンの基本値。城壁は都市本体の耐久100とは別に耐久60を持つ。遠征への支援は同じ種類の施設を複数都市に建てても一度。将来の固有効果は数値に含めていない。',
  ...group('都市施設',facility,false),'## 区画内施設',...group('区画内施設',{district:'所属区画',...facility}),
]);
