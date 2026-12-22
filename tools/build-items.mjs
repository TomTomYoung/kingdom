import { readFileSync,writeFileSync } from 'node:fs';
import { strict as assert } from 'node:assert';
import { items, describe } from '../src/systems/items.js';
const file='doc/ITEMS.md',before=readFileSync(file,'utf8');
const defs=Object.values(items);
assert.equal(defs.length,28);
assert.equal(new Set(defs.map(d=>d.name)).size,defs.length);
const listing=(group,head)=>[
  '| 品名 | '+head+' | ユニット | 施設 |',
  '| --- | --- | --- | --- |',
  ...group.map(d=>'| '+[d.name,d.source??d.price+' 金'+(d.life?'・耐久'+d.life:''),
    d.stat?describe({[d.stat]:d.amount}):d.form==='art'?'配置不可':'携行のみ',
    d.output?describe(d.output):'配置不可'].join(' | ')+' |')
].join('\n');
const prefix=before.split('### 汎用品')[0].trimEnd();
const output=prefix+'\n\n### 汎用品\n\n'+listing(defs.filter(d=>!d.unique),'価格・耐久')+
  '\n\n### ユニーク品\n\n'+listing(defs.filter(d=>d.unique),'最初の入手条件')+
  '\n\n## 施設ごとの展示条件\n\n'+[
    '| 作品・遺品 | 展示効果が出る施設 |','| --- | --- |',
    ...defs.filter(d=>d.venues).reduce((groups,d)=>{
      const names=d.venues.map(x=>({library:'図書館',monument:'モニュメント'})[x]??x);
      const key=[...new Set(names)].join('・');
      if(!groups.has(key))groups.set(key,[]);
      groups.get(key).push(d.name);return groups;
    },new Map()).entries()
  ].map(x=>typeof x==='string'?x:'| '+(x[1].length===10?'蛍石の迷宮の遺物10種':x[1].join('・'))+' | '+x[0]+' |').join('\n')+
  '\n\n城壁には展示できません。ほかの非対応施設に作品を置いても産出は増えません。導入前の記録は旧ルールのまま再開します。\n';
if(process.argv.includes('--check'))assert.equal(before,output);
else writeFileSync(file,output);
