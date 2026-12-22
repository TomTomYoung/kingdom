import { readFileSync,writeFileSync } from 'node:fs';
import { strict as assert } from 'node:assert';
import { items, describe, category, supplyText } from '../src/systems/items.js';
const file='doc/ITEMS.md',before=readFileSync(file,'utf8');
const defs=Object.values(items);
assert.equal(defs.length,34);
assert.equal(new Set(defs.map(d=>d.name)).size,defs.length);
const listing=(group,head)=>[
  '| 分類 | 品名 | '+head+' | ユニット | 施設 |',
  '| --- | --- | --- | --- | --- |',
  ...group.map(d=>'| '+[category(d),d.name,d.sale?d.sale+' 金':d.source??d.price+' 金'+(d.life?'・耐久'+d.life:d.restore?'・使い切り':''),
    d.restore?supplyText(d):d.stat?describe({[d.stat]:d.amount}):d.form==='art'?'配置不可':'携行のみ',
    d.output?describe(d.output):'配置不可'].join(' | ')+' |')
].join('\n');
const prefix=before.split('### 汎用品')[0].trimEnd();
const output=prefix+'\n\n### 汎用品\n\n'+listing(defs.filter(d=>d.price),'価格・耐久')+
  '\n\n### 盗賊の宝物（複数入手可）\n\n'+listing(defs.filter(d=>d.sale),'売値')+
  '\n\n### ユニーク品\n\n'+listing(defs.filter(d=>d.unique),'最初の入手条件')+
  '\n\n## 施設ごとの展示条件\n\n'+[
    '| 展示品 | 展示効果が出る施設 |','| --- | --- |',
    ...defs.filter(d=>d.venues).reduce((groups,d)=>{
      const names=d.venues.map(x=>({library:'図書館',monument:'モニュメント'})[x]??x);
      const key=[...new Set(names)].join('・');
      if(!groups.has(key))groups.set(key,[]);
      groups.get(key).push(d.name);return groups;
    },new Map()).entries()
  ].map(x=>typeof x==='string'?x:'| '+(x[1].length===10?'蛍石の迷宮の遺物10種':x[1].join('・'))+' | '+x[0]+' |').join('\n')+
  '\n\n城壁には展示できません。ほかの非対応施設に品を置いても産出は増えません。\n\n## 以前のセーブデータ\n\nアイテム欄がある対局はそのまま続けられます。過去に換金した分は金として残り、同じ宝は再配布されません。アイテム欄がない旧版の対局では、引き続き盗賊の宝を自動換金します。\n';
if(process.argv.includes('--check'))assert.equal(before,output);
else writeFileSync(file,output);
