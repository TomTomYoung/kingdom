import { citadelSite, stageHp, stages, frontierTarget, inWaste } from '../systems/frontier.js';
import { occupiesMapTile } from '../models/party.js';
import { SITES } from '../systems/crown.js';
import { isEntrance, districtAt } from './chronicle.js';

export function validateFrontier(s) {
  const check=ok=>{ if (!ok) throw Error('セーブデータが不正です: frontier'); };
  const valid=(n,min,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
  const f=s.frontier;
  const commands=s.commandLog.filter(c=>c.type==='AssaultFrontier');
  const battles=s.eventLog.filter(e=>e.type==='FrontierAssault');
  check(commands.length===battles.length);
  if (!Object.hasOwn(s,'frontier')) {
    check(!commands.length && s.scenarioObjective?.type!=='demon-king');
    return;
  }
  check(f?.version===1 && ['chronicle','ai-conquest','crown','continent'].includes(s.scenarioId));
  check(s.chronicle && !s.unified ? s.scenarioObjective?.type==='demon-king' : s.scenarioObjective?.type==='control-cities');
  const site=citadelSite(s);
  check(f.castle===site.castle && f.vault===site.vault && valid(f.serial,0) && valid(f.era,1,s.chronicle?10:3));
  check(valid(f.nextBand,1) && valid(f.nextNest,1));
  check(Array.isArray(f.foes) && f.foes.length<=4+Math.ceil(f.era/2));
  const keys=new Set(), ids=new Set();
  for (const x of f.foes) {
    check(x && valid(x.id,1,f.serial) && !ids.has(x.id) && !keys.has(x.key));
    check(typeof x.key==='string' && Object.hasOwn(s.world.tiles,x.key));
    const tile=s.world.tiles[x.key];
    check(!tile.cityId && tile.terrainId!=='void' && !inWaste(s,x.key));
    check(!(s.crown && SITES.some(t=>t.key===x.key)) && !(s.chronicle && (isEntrance(s,x.key) || districtAt(s,x.key))));
    check(['band','beast','nest'].includes(x.kind) && valid(x.era,1,f.era));
    if (x.special!==undefined || x.lure!==undefined) check(s.realms?.version===2 && x.kind==='beast' &&
      ['骨竜','亡者','大地の巨獣'].includes(x.special) && (x.lure===undefined || x.special==='大地の巨獣' && s.cities[x.lure]?.id===x.lure));
    check(valid(x.next,s.currentTurn+1) && valid(x.hp,1,frontierTarget(s,x.key).max));
    ids.add(x.id); keys.add(x.key);
  }
  check(!Object.values(s.parties).some(p=>occupiesMapTile(p) && keys.has(p.location)));
  // Rebuild the siege ledger. Never accept a winner flag, skipped floor,
  // reset budget or remaining strength independently of orders and damage.
  let siege=null;
  for (const [i,e] of battles.entries()) {
    const c=commands[i], p=c.payload;
    check(c.turn===e.turn && c.playerId===e.kingdomId && p.partyId===e.partyId &&
      p.tileKey===e.tileKey && p.attackType===e.attackType && typeof p.ward==='boolean' && p.ward===e.ward &&
      typeof e.shortcut==='boolean' && (p.shortcut??false)===e.shortcut && (!e.shortcut || p.tileKey===site.vault));
    if (p.tileKey!==site.castle && p.tileKey!==site.vault) continue;
    const stage=siege?.stage??0;
    check(stage<stages.length && e.stage===stage && p.tileKey===site[stages[stage].kind]);
    check(valid(e.total,1) && (!siege || e.total===siege.total));
    const before=siege?.hp??stageHp(e.total,stage);
    check(valid(e.damage,0,before) && e.hp===before-e.damage && (!e.repelled || e.hp>0));
    siege={total:e.total,stage:stage+Number(!e.hp),hp:e.hp};
    if (!e.hp && siege.stage<stages.length) siege.hp=stageHp(e.total,siege.stage);
    if (siege.stage===stages.length) {
      siege.winnerId=c.playerId;
      check(c.turn===s.currentTurn && c.playerId===s.activePlayerId && c===s.commandLog.at(-1));
    }
  }
  check(siege ? f.siege && Object.keys(siege).every(k=>siege[k]===f.siege[k]) &&
    siege.winnerId===f.siege.winnerId : f.siege===null);
}
