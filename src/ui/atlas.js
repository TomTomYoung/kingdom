import { drawWater } from './water-art.js';
import { landSprite } from './land-art.js';
import { Hex } from '../world/hex.js';
import { SeededRng } from '../core/rng.js';
import { SITES, forecastCrown, isCrown } from '../systems/crown.js';
import { participatingUnits } from '../systems/combat-attacks.js';
import { validatePartyAttack } from '../systems/combat-system.js';
import { validateCityAttack } from '../systems/city-siege.js';
import { hasCityBombardment } from '../models/city-defense.js';
import { RULESET } from '../core/ruleset.js';

const palettes = {
  forest: ['#496f50', '#335a48', '#5d8152'], grassland: ['#7e9e59', '#66894f', '#97af62'],
  plains: ['#b3ae6d', '#9e9a5d', '#c6b979'], hills: ['#978b62', '#827953', '#ae996b'],
  arcane: ['#577d7c', '#4b6871', '#688e86'], void: ['#18313b', '#112731', '#1f4148'],
};
const cache = new Map();

// Draw small tile variants once, at the native map scale. Decorations use a
// local seed and never touch simulation RNG, even when the camera is panned.
function landscape(id, variant) {
  const key = id + variant;
  if (cache.has(key)) return cache.get(key);
  const image = document.createElement('canvas');
  image.width = 72; image.height = 82;
  const c = image.getContext('2d'), rng = new SeededRng(19767 + variant * 736493);
  const roll = n => rng.integer(n);
  const poly = (color, ...pts) => {
    c.fillStyle = color; c.beginPath();
    for (let i = 0; i < pts.length; i += 2) c.lineTo(pts[i], pts[i+1]);
    c.closePath(); c.fill();
  };
  const rect = (color, x, y, w, h) => { c.fillStyle = color; c.fillRect(x, y, w, h); };
  const [base, dark, light] = palettes[id];
  rect(base, 0, 0, 72, 82);
  for (let i = 0; i < 90; i++) {
    const x = roll(72), y = roll(82), w = roll(9) + 1;
    rect((i % 2 ? dark : light) + '88', x, y, w, 1 + roll(3));
  }
  const offsets = [[-9,-13],[9,-11],[-17,0],[0,0],[16,2],[-8,13],[9,14]];
  for (const [dx, dy] of offsets) {
    const x = 36 + dx + roll(7) - 3, y = 45 + dy + roll(6) - 3;
    if (id === 'forest') {
      if (roll(6) === 0) continue;
      const h = 13 + roll(11);
      poly('#213d36aa', x-6,y, x+4,y-4, x+13,y, x,y+3);
      rect('#422f23', x-1, y-6, 2, 7);
      for (let i = 0; i < 3; i++) {
        const w = 8 - i * 2, b = y - 2 - i * 4, top = y - h + 8 - i * 4;
        poly('#153d37', x,top, x+w,b-1, x,b+2, x-w,b);
        poly(i === 2 ? '#84ab69' : '#498257', x,top, x,b, x-w,b);
        poly('#28604c', x,top, x+w,b-2, x,b);
      }
    } else if (id === 'plains' || id === 'grassland') {
      if (roll(3)) {
        rect(dark, x-4, y, 8, 1); rect(light, x, y-4, 1, 4);
        rect(dark, x-2, y-3, 1, 3); rect(dark, x+2, y-2, 2, 2);
      }
      if (roll(4) === 0) rect(id === 'plains' ? '#efd892' : '#edddab', x-4,y-3,2,2);
    }
  }
  if (id === 'hills') {
    for (const [x, y, h] of [[27,42,14+roll(9)],[45,45,17+roll(11)],[34,55,11+roll(9)]]) {
      const w = 13+roll(5);
      poly('#635746', x-w,y, x,y-h, x+w,y-2, x+2,y+3);
      poly('#ceb078', x-w,y, x,y-h, x-2,y-10, x+2,y-9, x-4,y);
      poly('#8c7250', x,y-h, x+w,y-2, x+6,y-5);
      poly('#f0d99f', x-5,y-h+7, x,y-h, x+4,y-h+6, x,y-h+4);
    }
  }
  if (id === 'arcane') {
    for (const [x,y,h] of [[27,45,12],[40,46,23],[34,50,15],[47,52,9]]) {
      poly('#403e69',x-5,y, x-6,y-h+6, x,y-h-2, x+6,y-h+5, x+5,y, x,y+3);
      poly('#9083ce',x,y-h, x+5,y-h+5, x+4,y, x,y+1);
      poly('#cdc0ff',x-4,y-h+6, x,y-h, x,y+1, x-4,y-2);
      poly('#f4eaff',x-4,y-h+6, x,y-h, x+4,y-h+5, x,y-h+8);
    }
    for (let i = 0; i < 5; i++) rect('#bdf4fc', 15+roll(41),25+roll(30),2,1);
  }
  cache.set(key, image);
  return image;
}

export const ally = '#6ce2ed', hostile = '#ff806d';
export function drawGround(ctx, tile, p, scale, path, tiles) {
  const variant = Math.abs((tile.q * 19 + tile.r * 37) % 12);
  ctx.save(); path(ctx, p.x, p.y, 38.85 * scale); ctx.clip();
  if (tile.water) {
    ctx.translate(p.x,p.y);ctx.scale(scale,scale);drawWater(ctx,tile,tiles);
  } else ctx.drawImage(tile.land ? landSprite(tile) : landscape(tile.terrainId, variant), p.x - 36*scale, p.y - 41*scale, 72*scale, 82*scale);
  ctx.restore();
}

const factionColors=[ally,hostile,'#e2bcff','#8de889','#ffcb57','#7daaff'];
export function flagColor(state,ownerId,viewerId) {
  if (state.scenarioId==='continent') return factionColors[state.turnOrder.indexOf(ownerId)] ?? hostile;
  return ownerId===viewerId ? ally : hostile;
}

export function drawTerritory(ctx, tile, p, size, state, playerId) {
  if (!tile.ownerId) return;
  const color = flagColor(state,tile.ownerId,playerId);
  const hex = Hex.fromKey(tile.key);
  for (let d = 0; d < 6; d++) {
    if (state.world.tiles[hex.neighbor(d).key]?.ownerId === tile.ownerId) continue;
    const a = (d - 1.5) * Math.PI / 3;
    ctx.beginPath();
    for (const angle of [a, a + Math.PI / 3]) ctx.lineTo(p.x + (size-2) * Math.cos(angle), p.y + (size-2) * Math.sin(angle));
    ctx.strokeStyle = '#122633aa'; ctx.lineWidth = 5; ctx.stroke();
    ctx.strokeStyle = color; ctx.lineWidth = 2.5; ctx.stroke();
  }
}

export function mapIntel(state, id, partyId, danger) {
  const attacks = new Set(), threats = new Map();
  const selected = state.parties[partyId];
  const foes = Object.values(state.parties).filter(p => p.status === 'active' && p.ownerId !== id);
  const cities = Object.values(state.cities).filter(city => city.ownerId !== id);
  if (!state.gameResult && selected?.ownerId === id) {
    for (const foe of foes) if (['ranged', 'melee'].some(t => validatePartyAttack(state, selected, foe, t).ok)) attacks.add(foe.location);
    for (const city of cities) if (['ranged', 'melee'].some(t => validateCityAttack(state, id, partyId, city.id, t).ok)) attacks.add(city.centerHex);
  }
  if (danger) {
    const add = (key, range) => {
      if (!range) return;
      for (const h of Hex.range(Hex.fromKey(key), range)) if (h.key !== key) threats.set(h.key, 1 + (threats.get(h.key) ?? 0));
    };
    for (const foe of foes) {
      const soldiers=participatingUnits(state,foe);
      if (state.unified?.orders) soldiers.push(...participatingUnits(state,foe,'ranged'));
      add(foe.location,Math.max(0,...soldiers.map(u=>u.range)));
    }
    if (hasCityBombardment(state)) for (const city of cities) if (city.defense.hp && city.defense.wallHp) add(city.centerHex, RULESET.cityBombardment.range);
  }
  return { threats, attacks, crown: isCrown(state) ? forecastCrown(state) : null };
}

export function label(ctx, text, x, y, color, scale) {
  ctx.save(); ctx.translate(x, y); ctx.scale(scale, scale);
  ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const w = Math.ceil(ctx.measureText(text).width / 2) + 8;
  ctx.beginPath(); ctx.moveTo(-w-4,0); ctx.lineTo(-w,-10); ctx.lineTo(w,-10); ctx.lineTo(w+4,0);
  ctx.lineTo(w,10); ctx.lineTo(-w,10); ctx.closePath();
  ctx.fillStyle = '#0c1c28f5'; ctx.fill(); ctx.strokeStyle = color; ctx.lineWidth = 1; ctx.stroke();
  ctx.fillStyle = color; ctx.fillText(text, 0, 0); ctx.restore();
}

export function drawSites(ctx, crown, project, state, scale, playerId, path) {
  if (!crown) return;
  SITES.forEach((site, i) => {
    const { x, y } = project(state.world.tiles[site.key]);
    const { owner, points } = crown.next.sites[i];
    const color = owner ? (owner === playerId ? ally : hostile) : site.color;
    ctx.save(); ctx.translate(x,y); ctx.scale(scale,scale);
    path(ctx,0,0,35); ctx.fillStyle = '#1c2338'; ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = color; ctx.stroke();
    path(ctx,0,0,31); ctx.lineWidth = 1; ctx.strokeStyle = '#bc9852'; ctx.stroke();
    if (!crown.controls[i].holder && !state.world.tiles[site.key].cityId) {
      for (let a = 0; a < 12; a++) {
        ctx.rotate(Math.PI/6); ctx.fillStyle = color; ctx.fillRect(-1,18,2,a%2 ? 5 : 2);
      }
      const glow = ctx.createRadialGradient(0,0,1,0,0,25);
      glow.addColorStop(0,color+'a0'); glow.addColorStop(1,color+'00');
      ctx.fillStyle = glow; ctx.fillRect(-26,-26,52,52);
      ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.beginPath();
      ctx.moveTo(0,-15); ctx.lineTo(10,0); ctx.lineTo(0,15); ctx.lineTo(-10,0); ctx.closePath(); ctx.stroke();
      ctx.fillStyle='#fffae5'; ctx.beginPath();
      ctx.moveTo(0,-10); ctx.lineTo(5,0); ctx.lineTo(0,10); ctx.lineTo(-5,0); ctx.fill();
    }
    ctx.restore();
    label(ctx, site.name + (crown.controls[i].encircled && !state.gameResult ? ' 包囲' : '') + (crown.controls[i].contested ? ' ±0' : owner && !state.gameResult ? ' +' + points : ''), x, y-34*scale, color, scale);
  });
}
