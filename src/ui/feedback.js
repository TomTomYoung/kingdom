import { ports, landmarks, wonders, rewardText } from '../systems/realms.js';
import { allItems } from '../core/chronicle.js';
import { SITES, FEATS, EDICTS } from '../systems/crown.js';
import { RULESET } from '../core/ruleset.js';
import { ally, hostile } from './atlas.js';

// Only the current command feeds this layer. The base map remains interactive
// and can pan or zoom independently during the short effects.
export class MapEffects {
  constructor(canvas, camera) {
    this.canvas = canvas; this.camera = camera;
    this.ctx = canvas.getContext('2d'); this.items = [];
    this.reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  }
  clear() {
    cancelAnimationFrame(this.frame); this.items.length = 0;
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }
  play(state, previous, events, player) {
    if (this.reduced.matches) return;
    const start = performance.now(), rows = new Map(), damage = new Map();
    const burst = (key, text, color, source, type = 'reward') => {
      const at = state.world.tiles[key];
      if (!at) return;
      const lane = rows.get(key) ?? 0; rows.set(key, lane + 1);
      this.items.push({ at, from: previous.world.tiles[source], text, color, type, lane, start,
        ms: type === 'move' ? 340 : type === 'hit' ? 860 : 1320 });
    };
    for (const e of events) {
      const city = state.cities[e.cityId], party = state.parties[e.partyId];
      if (e.type === 'PartyStanceRecovery' && party?.ownerId === player)
        burst(party.location, 'HP ＋'+e.recovery.reduce((sum,r)=>sum+r.hp,0), '#a9ffbe');
      if (e.type === 'PartyMoved' && party && previous.parties[e.partyId]) burst(party.location, '', party.ownerId === player ? ally : hostile, previous.parties[e.partyId].location, 'move');
      if (e.type === 'CombatDamage') {
        const target = state.units[e.targetUnitId]; if (!target) continue;
        const key = target.location;
        const source = e.sourceKey ?? state.parties[e.attackerPartyId]?.location ?? state.cities[e.attackerCityId]?.centerHex;
        const hit = damage.get(key) ?? { amount: 0, source, fell: 0 };
        hit.amount += e.damage; hit.fell += Number(e.remainingHp === 0); damage.set(key, hit);
      }
      if (e.type === 'FrontierAssault' && party) burst(e.tileKey,e.hp?'−'+e.damage:'撃破','#ffd78c',party.location,'hit');
      if (e.type === 'CityDamaged' && party && city) burst(city.centerHex, (e.remainingHp || e.remainingWallHp ? '城防' : '城門突破') + ' −' + (e.wallDamage + e.cityDamage), '#ffb469', party.location, 'hit');
      if (e.type === 'TerritoryExpanded' && city?.ownerId === player) burst(e.tileKey, '領土 +1', '#fff3b0');
      if (e.type === 'ItemCompleted' && city?.ownerId === player) burst(city.centerHex, allItems[e.itemId].name + ' 完成', '#ffe49b');
      if (e.type === 'CityGrew' && city?.ownerId === player) burst(city.centerHex, '人口 ' + e.population, '#c7ff9b');
      if (e.type === 'EdictRecovery' || e.type === 'AbilityUsed' && e.recoveredHp) burst(state.units[e.unitId ?? e.targetUnitId]?.location, '+' + (e.hp ?? e.recoveredHp), '#98ffb8');
      if (e.type === 'SiteHeld') burst(SITES[e.site].key, (e.points > 1 ? '大祭 ' : '') + '+' + e.points, e.kingdomId === player ? '#ffe187' : '#ff9786');
    }
    for (const [key, hit] of damage) burst(key, (hit.fell ? '撃破 ' : '') + '−' + hit.amount, hit.fell ? '#ffcb74' : '#ff9872', hit.source, 'hit');
    if (this.items.length) { cancelAnimationFrame(this.frame); this.paint(start); }
  }
  paint(now) {
    const { ctx, canvas, camera } = this, w = canvas.clientWidth, h = canvas.clientHeight;
    const ratio = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(w*ratio)) canvas.width = Math.round(w*ratio);
    if (canvas.height !== Math.round(h*ratio)) canvas.height = Math.round(h*ratio);
    ctx.setTransform(ratio,0,0,ratio,0,0); ctx.clearRect(0,0,w,h);
    this.items = this.items.filter(item => now - item.start < item.ms);
    for (const { at, from, start, ms, type, lane, color, text } of this.items) {
      // A queued RAF timestamp can precede performance.now() sampled during
      // this frame's command. Start at zero so arc radii stay nonnegative.
      const time = Math.max(0, now-start)/ms, duration = from ? (type === 'move' ? .68 : .16) : 0;
      const { x,y } = camera.project(at,w,h), zoom = Math.sqrt(camera.zoom);
      ctx.save();
      if (from && time < duration) {
        const p = camera.project(from,w,h), f = time/duration;
        const t = a => [p.x + (x-p.x)*a, p.y + (y-p.y)*a - 16*Math.sin(a*Math.PI)];
        ctx.beginPath(); ctx.moveTo(...t(Math.max(0,f-.44))); ctx.lineTo(...t(f));
        ctx.strokeStyle = color; ctx.shadowColor = color; ctx.shadowBlur = 9; ctx.lineWidth = 4;
        ctx.lineCap = 'round'; ctx.stroke(); ctx.restore(); continue;
      }
      const f = (time-duration)/(1-duration), ease = 1-(1-f)**3;
      ctx.translate(x, y); ctx.scale(zoom, zoom);
      ctx.globalAlpha = (1-f)**2; ctx.strokeStyle = color; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0,0,8+ease*36,0,Math.PI*2); ctx.stroke();
      if (type !== 'move') {
        ctx.fillStyle = color;
        for (let n = 0; n < 17; n++) {
          const angle = n * 2.4, r = 6 + ease * (29 + n%5 * 7);
          ctx.fillRect(r*Math.cos(angle),r*Math.sin(angle)+f*f*24,3,3);
        }
        ctx.globalAlpha = Math.min(1,(1-f)*3.5); ctx.lineWidth=4; ctx.lineJoin='round'; ctx.strokeStyle='#101828';
        ctx.font='bold '+(type === 'hit' ? 22 : 17)+'px sans-serif'; ctx.textAlign='center';
        const dy = -13 - ease * 35 - lane * 20;
        ctx.strokeText(text,0,dy); ctx.fillText(text,0,dy);
      }
      ctx.restore();
    }
    if (this.items.length) this.frame = requestAnimationFrame(t => this.paint(t));
  }
}

export function highlights(state, events, id) {
  const words = [];
  for (const e of events) {
    const own = e.kingdomId === id || state.cities[e.cityId]?.ownerId === id;
    if (e.type==='LandmarkFound' && own) words.unshift(landmarks[e.siteId].name+'発見　'+rewardText(landmarks[e.siteId].find));
    if (e.type==='WonderBuilt') words.unshift((state.cities[e.cityId]?.name??'都市')+'で'+wonders[e.wonderId].name+'完成');
    if (e.type==='WonderLost' && own) words.unshift(wonders[e.wonderId].name+'の補償　金＋'+e.refund);
    if (e.type==='LevyReturned' && own) words.unshift(ports[e.siteId].name+'の徴兵隊が帰還');
    if (e.type === 'FrontierSpawned') words.push(e.enemy+' 出現');
    if (e.type === 'FrontierRaided' && own) words.unshift((state.cities[e.cityId]?.name??'都市')+' 襲撃　金貨 −'+e.gold);
    if (e.type === 'FrontierAssault' && !e.hp) words.unshift(e.enemy+' 撃破'+(e.gold?'　金貨 +'+e.gold:e.mana?'　魔力 +'+e.mana:''));
    if (e.type === 'ScenarioFinished' && e.reason==='demon-king') return ['魔王討伐',e.winnerId===id?'勝利':'敗北','第'+e.turn+'ターン'];
    if (e.type === 'ScenarioFinished') return [e.outcome === 'draw' ? '引き分け' : e.winnerId === id ? '勝利' : '敗北', '第' + e.turn + 'ターン'];
    if (e.type === 'KingdomEliminated') words.push(state.kingdoms[e.kingdomId].name+'が滅亡');
    if (e.type === 'PartyDefeated' && state.parties[e.partyId]) words.push(state.parties[e.partyId].ownerId === id ? '味方部隊が全滅' : '敵部隊を撃破');
    if (e.type === 'CityCaptured' && (e.ownerId===id || e.previousOwnerId===id)) words.push((state.cities[e.cityId]?.name??'都市') + (own ? ' を占領' : ' を喪失'));
    if (e.type === 'ProsperityReady') words.unshift(own ? '繁栄まであと1回' : '敵が繁栄目前');
    if (!own) continue;
    if (e.type === 'CouncilSettled' && e.unrest) words.unshift('人心低下 · 生産 −2');
    if (e.type === 'Rallied') words.push('劣勢からの決起');
    if (e.type === 'DiscoveryCompleted') words.push(e.name + ' を習得');
    if (e.type === 'TechnologyCompleted') words.push(RULESET.technologies[e.technologyId].name + ' を習得');
    if (e.type === 'ItemCompleted') words.push(allItems[e.itemId].name + ' 完成');
    if (e.type === 'SiteHeld' && e.points > 1) words.push(SITES[e.site].name + 'の大祭 +' + e.points);
    if (e.type === 'CrownFeat') words.push(FEATS[e.feat].name + ' +3');
    if (e.type === 'SealEarned') words.unshift('王印 ×' + e.amount + ' を獲得');
    if (e.type === 'EdictIssued') words.push(EDICTS[e.choice].name);
    if (e.type === 'CityGrew') words.push((state.cities[e.cityId]?.name??'都市') + ' 人口 ' + e.population);
  }
  return words;
}
