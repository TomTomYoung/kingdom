import { doctrines } from '../systems/faith.js';

const record=o=>!!o&&typeof o==='object'&&!Array.isArray(o);
const whole=(x,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(x)&&x>=0&&x<=max;
function check(ok) {
  if(!ok)throw Error('セーブデータが不正です: faith');
}
export function validateFaith(s) {
  if(!Object.hasOwn(s,'faith')){
    check(!s.commandLog.some(c=>['SpreadFaith','FoundFaith','PatronFaith'].includes(c.type)));
    return;
  }
  const f=s.faith;
  check(s.exploration&&f?.version===1&&record(f.communities)&&record(f.nations)&&record(f.religions));
  const known=id=>typeof id==='string'&&Object.hasOwn(f.religions,id);
  const all=[...Object.keys(s.cities),...Object.keys(s.realms.separated??{})];
  check(Object.keys(f.communities).length===all.length&&Object.keys(f.nations).length===s.turnOrder.length);
  for(const id of s.turnOrder) {
    const n=f.nations[id];
    check(record(n)&&whole(n.last,s.currentTurn)&&(n.patron===null||known(n.patron))&&whole(s.kingdoms[id].progress.religion));
  }
  const folk=['grove','ancestor','tide','arcane'].map(k=>'folk-'+k);
  check(Array.isArray(f.anchors)&&f.anchors.length===16);
  for(const a of f.anchors)check(record(a)&&Object.hasOwn(s.world.tiles,a.center)&&folk.includes(a.fid));
  for(const fid of folk)check(known(fid)&&f.anchors.filter(a=>a.fid===fid).length===4);
  for(const [id,r] of Object.entries(f.religions)){
    check(record(r)&&id===r.id&&Object.hasOwn(doctrines,r.kind)&&whole(r.turn,s.currentTurn));
    if(r.origin==='folk')check(folk.includes(id)&&id==='folk-'+r.kind&&r.turn===0&&r.founder===null&&r.birth===null);
    else {
      check(all.includes(r.birth)&&r.turn>0);
      if(r.origin==='local')check(r.founder===null&&id==='local-'+r.birth&&f.communities[r.birth]?.emerged===id);
      else check(r.origin==='founded'&&s.turnOrder.includes(r.founder)&&id==='church-'+r.founder+'-'+r.kind);
    }
  }
  for(const cid of all){
    const c=f.communities[cid];
    check(record(c)&&record(c.shares)&&whole(c.ferment)&&Object.hasOwn(c.shares,'none'));
    check(c.emerged===null||(c.emerged==='local-'+cid&&known(c.emerged)));
    let total=0;
    for(const [fid,v] of Object.entries(c.shares)){
      check((fid==='none'||known(fid))&&whole(v,100));
      total+=v;
    }
    check(total===100);
  }
}
