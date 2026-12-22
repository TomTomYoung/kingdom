import { paintFaith } from './faith-panel.js';
import { drawDiscovery, mist } from './discovery-art.js';
import { transported } from '../core/naval-data.js';
import { waterColors, drawWater } from './water-art.js';
import {panorama,vistas,group} from './panorama.js';
import { drawRealms } from './realms-map.js';
import { drawWastes, drawFrontier, drawMiniFrontier, frontierMarks } from './frontier-map.js';
import { drawSymbols, symbolRows } from './yield-symbols.js';
import { tileYields } from '../systems/yield-system.js';
import { drawOverlay, landColor } from './land-map.js';
import { districtAt, isEntrance, allItems } from '../core/chronicle.js';
import { SITES } from '../systems/crown.js';
import { flagColor, drawGround, drawSites, drawTerritory, label, ally, hostile } from './atlas.js';
import { hasCityDefense } from '../models/city-defense.js';
import { Hex } from '../world/hex.js';
import { RULESET } from '../core/ruleset.js';
import { occupiesMapTile, hasPartyRecovery, isActiveUnit } from '../models/party.js';
import { focusDuration, focusProgress, visibleTiles, MapCamera, HEX_SIZE, hexPosition } from './map-camera.js';

function hexPath(ctx, x, y, size) {
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const angle = Math.PI / 180 * (60 * i - 30), px = x + size * Math.cos(angle), py = y + size * Math.sin(angle);
    if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py);
  }
  ctx.closePath();
}

// Only edge drawers cover a panning destination. A centered research dialog
// or a full-screen view must not change the map's limits.
function drawerInsets(rect) {
  const drawer = document.querySelector('#hud-drawer');
  if (!drawer || drawer.hidden) return;
  const panel = drawer.getBoundingClientRect();
  const left = panel.left - rect.left, top = panel.top - rect.top;
  if (left > rect.right - panel.right + 1 && left < rect.width) {
    return { right: rect.right - panel.left };
  }
  if (panel.width >= rect.width - 1 && top > 0 && top < rect.height) {
    const toolbar = document.querySelector('.hud-map-tools').getBoundingClientRect().bottom - rect.top;
    if (top > toolbar) return { bottom: rect.bottom - panel.top, toolbar };
  }
}

function stanceBadge(ctx, x, y, scale, mode) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  const wait = mode === 'wait', heal = mode === 'heal';
  ctx.fillStyle = wait ? '#383024' : heal ? '#134737' : '#163952';
  ctx.strokeStyle = wait ? '#ffce77' : heal ? '#9bffca' : '#a8ddff';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  if (wait) ctx.arc(0,0,8,0,Math.PI*2);
  else {
    ctx.moveTo(-8,-7); ctx.lineTo(0,-9); ctx.lineTo(8,-7);
    ctx.quadraticCurveTo(9,4,0,10); ctx.quadraticCurveTo(-9,4,-8,-7);
  }
  ctx.fill(); ctx.stroke();
  ctx.beginPath();
  if (wait) { ctx.moveTo(0,-5); ctx.lineTo(0,0); ctx.lineTo(4,2); }
  else {
    ctx.moveTo(0,-5); ctx.lineTo(0,4);
    if (heal) { ctx.lineWidth = 2.5; ctx.moveTo(-4,-1); ctx.lineTo(4,-1); }
  }
  ctx.stroke(); ctx.restore();
}

export class MapView {
  constructor(canvas, minimap, assets, { onInspect, onMove, onHover, onCameraChange }) {
    this.canvas = canvas; this.ctx = canvas.getContext('2d'); this.minimap = minimap; this.assets = assets;
    this.camera = new MapCamera(); this.onCameraChange = onCameraChange;
    this.markers = []; this.options = {}; this.suppressClick = false;
    const inspect = (event) => {
      const hit = this.hitAt(event); if (hit.tile) onInspect(hit);
    };
    canvas.onclick = (event) => {
      if (this.suppressClick) { this.suppressClick = false; return; }
      inspect(event);
    };
    canvas.oncontextmenu = (event) => { this.stopFocus(); event.preventDefault(); const hit = this.hitAt(event); if (hit.tile) onMove(hit.tile.key); };
    canvas.onpointerdown = (event) => {
      this.stopFocus();
      if (event.button !== 0 || event.isPrimary === false) return;
      this.suppressClick = false;
      this.drag = { id: event.pointerId, start: event.timeStamp, x: event.clientX, y: event.clientY, cameraX: this.camera.x, cameraY: this.camera.y, moved: false };
      try { canvas.setPointerCapture?.(event.pointerId); } catch { /* Synthetic events do not own a pointer. */ }
      canvas.focus({ preventScroll: true });
    };
    canvas.onpointermove = (event) => {
      if (this.drag && this.drag.id === event.pointerId) {
        const dx = event.clientX - this.drag.x, dy = event.clientY - this.drag.y;
        if (Math.hypot(dx, dy) > 6) this.drag.moved = true;
        if (this.drag.moved) {
          this.camera.x = this.drag.cameraX - dx / this.camera.zoom; this.camera.y = this.drag.cameraY - dy / this.camera.zoom;
          canvas.classList.add('dragging'); this.draw(); return;
        }
      }
      onHover(this.hitAt(event).tile?.key ?? null);
    };
    canvas.onpointerup = (event) => {
      if (!this.drag || this.drag.id !== event.pointerId) return;
      // A fast swipe can suppress the next synthesized click. Inspect a short
      // stationary touch on release and ignore its click if one follows.
      const tap = event.pointerType === 'touch' && !this.drag.moved && event.timeStamp - this.drag.start < 400
        && Math.hypot(event.clientX - this.drag.x, event.clientY - this.drag.y) <= 6;
      this.suppressClick = this.drag.moved || tap; this.drag = null; canvas.classList.remove('dragging');
      try { canvas.releasePointerCapture?.(event.pointerId); } catch { /* Already released. */ }
      if (tap) inspect(event);
    };
    canvas.onpointercancel = () => { this.drag = null; this.suppressClick = true; canvas.classList.remove('dragging'); };
    canvas.onpointerleave = () => { if (!this.drag) onHover(null); };
    canvas.addEventListener('wheel', (event) => {
      if (event.ctrlKey || !event.deltaY) return;
      event.preventDefault(); const rect = canvas.getBoundingClientRect();
      this.zoomBy(event.deltaY < 0 ? 1 : -1, { x: event.clientX - rect.left, y: event.clientY - rect.top });
    }, { passive: false });
    canvas.onkeydown = (event) => {
      const delta = { ArrowLeft: [-100, 0], ArrowRight: [100, 0], ArrowUp: [0, -100], ArrowDown: [0, 100] }[event.key];
      if (!delta) return;
      this.stopFocus();
      event.preventDefault(); this.camera.x += delta[0] / this.camera.zoom; this.camera.y += delta[1] / this.camera.zoom; this.draw();
    };
    minimap.onclick = (event) => {
      if (!this.miniLayout) return;
      this.stopFocus();
      const rect = minimap.getBoundingClientRect(), layout = this.miniLayout;
      this.camera.x = ((event.clientX - rect.left) * minimap.width / rect.width - minimap.width / 2) / layout.scale;
      this.camera.y = ((event.clientY - rect.top) * minimap.height / rect.height - minimap.height / 2) / layout.scale;
      this.draw();
    };
  }

  setState(state, options) { this.state = state; this.options = options; this.draw(); }
  stopFocus() {
    if (this.focusFrame == null) return;
    cancelAnimationFrame(this.focusFrame);
    this.focusFrame = null;
    delete this.canvas.dataset.focusing;
  }
  focus(key, { instant = false, delay = 0 } = {}) {
    this.stopFocus();
    const tile = this.state?.world.tiles[key];
    if (!tile) return;
    const camera = this.camera;
    if (!this.state.unified) {
      camera.centerOn(tile);
      this.draw();
      return;
    }
    const rect = this.canvas.getBoundingClientRect(), radius = this.state.world.radius;
    const target = new MapCamera();
    target.zoom = camera.zoom;
    target.centerInView(tile, radius, rect.width, rect.height, drawerInsets(rect));
    const x = camera.x, y = camera.y;
    const distance = Math.hypot(target.x - x, target.y - y) * camera.zoom;
    const move = t => {
      camera.x = t === 1 ? target.x : x + (target.x - x) * t;
      camera.y = t === 1 ? target.y : y + (target.y - y) * t;
      camera.rememberPosition(radius, rect.width, rect.height);
      this.draw();
    };
    if (instant || distance < 1 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      move(1);
      return;
    }
    const duration = focusDuration(distance);
    const start = performance.now() + delay;
    this.canvas.dataset.focusing = 'true';
    const animate = now => {
      const t = focusProgress(now - start, duration);
      if (t > 0) move(t);
      if (t < 1) this.focusFrame = requestAnimationFrame(animate);
      else this.stopFocus();
    };
    this.focusFrame = requestAnimationFrame(animate);
  }
  zoomBy(delta, anchor) {
    this.stopFocus();
    const rect = this.canvas.getBoundingClientRect(); this.camera.setZoom(this.camera.zoom + delta, rect.width, rect.height, anchor); this.draw();
  }
  hitAt(event) {
    const rect = this.canvas.getBoundingClientRect(), x = event.clientX - rect.left, y = event.clientY - rect.top;
    const marker = [...this.markers].reverse().find((m) => Math.abs(m.x - x) <= 23 * this.camera.zoom && y >= m.y - 24 * this.camera.zoom && y <= m.y + 30 * this.camera.zoom);
    const key = marker?.location ?? this.camera.hexAt(x, y, rect.width, rect.height).key;
    return { tile: this.state?.world.tiles[key] ?? null, marker };
  }
  draw() {
    if (!this.state) return;
    const { canvas, ctx, camera, state, assets } = this, rect = canvas.getBoundingClientRect(), ratio = window.devicePixelRatio || 1;
    if (!rect.width || !rect.height) return;
    const width = Math.round(rect.width * ratio), height = Math.round(rect.height * ratio);
    if (canvas.width !== width) canvas.width = width; if (canvas.height !== height) canvas.height = height;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0); ctx.clearRect(0, 0, rect.width, rect.height); ctx.imageSmoothingEnabled = false;
    camera.clamp(state.world.radius, rect.width, rect.height, drawerInsets(rect));
    const scale = camera.zoom, size = HEX_SIZE * scale, project = (hex) => camera.project(hex, rect.width, rect.height);
    const visible = (p) => p.x > -size * 2 && p.y > -size * 2 && p.x < rect.width + size * 2 && p.y < rect.height + size * 2;
    const { selectedPartyId, selectedUnitId, selectedTileKey, hoveredKey, reachable = new Map(), candidates = new Set(), playerId, selectedCityId } = this.options;
    const city = state.cities[selectedCityId];
    const {yieldMode='off'}=this.options;
    const story=!!state.unified && this.options.landView==='storybook';
    const landView=story?'natural':this.options.landView;
    const symbols=yieldMode!=='off';
    const output=[];
    // Banners occupy the bottom corners of both hexes just above a city or shrine.
    const aboveBanner=new Set();
    if (symbols) {
      const banners=Object.values(state.cities).map(c=>c.centerHex);
      if (this.options.intel.crown) banners.push(...SITES.map(site=>site.key));
      for (const key of banners) {
        const hex=Hex.fromKey(key);
        aboveBanner.add(hex.neighbor(0).key);
        aboveBanner.add(hex.neighbor(5).key);
      }
    }
    const worked = new Set((state.world.landVersion ? this.options.worked : city?.workedTiles) ?? []);
    const { attacks, threats, crown } = this.options.intel;
    const frame = visibleTiles(state.world,camera,rect.width,rect.height);
    const tiles=state.viewer?frame.filter(t=>!t.hidden):frame;
    if(story)panorama(this,state,ctx,rect,project,scale,hexPath);
    else {
      for (const tile of tiles) drawGround(ctx, tile, project(tile), scale, hexPath, state.world.tiles);
      drawWastes(ctx,state,tiles,project,size,hexPath);
    }
    const occupiedSites=new Set(frontierMarks(state).map(t=>t.key));
    if (state.realms) for (const key of Object.keys(state.realms.sites)) occupiedSites.add(key);
    for (const tile of tiles) {
      const p = project(tile);
      if (story && tile.water==='bridge') {
        ctx.save();hexPath(ctx,p.x,p.y,size);ctx.clip();ctx.translate(p.x,p.y);ctx.scale(scale,scale);
        drawWater(ctx,tile,state.world.tiles);ctx.restore();
      }
      const canMove = (!this.options.targeting || this.options.targeting==='move') && reachable.has(tile.key);
      if (this.options.intel.area?.has(tile.key) && !attacks.has(tile.key)) {
        hexPath(ctx,p.x,p.y,size-3);
        ctx.fillStyle='#e5935027';ctx.fill();
        ctx.strokeStyle='#eabc75b0';ctx.lineWidth=1.5;ctx.stroke();
      }
      hexPath(ctx, p.x, p.y, size);
      if(!story || (this.options.showGrid && (tile.land || tile.water))) {
        ctx.strokeStyle = story?'#192f398c':'#182f324d'; ctx.lineWidth = 1; ctx.stroke();
      }
      if (tile.ownerId) {
        ctx.fillStyle = story ? flagColor(state,tile.ownerId,playerId)+'14':state.scenarioId==='continent' ? flagColor(state,tile.ownerId,playerId)+'42' : tile.ownerId === playerId ? '#3ac3ec30' : '#ed46543b'; ctx.fill();
        drawTerritory(ctx, tile, p, size, state, playerId);
      }
      if (threats.has(tile.key)) {
        hexPath(ctx, p.x, p.y, size-2); ctx.fillStyle = threats.get(tile.key) > 1 ? '#9e122780' : '#ba2f304f'; ctx.fill();
      }
      if (canMove || attacks.has(tile.key)) {
        hexPath(ctx, p.x, p.y, size-3);
        ctx.fillStyle = canMove ? (story?'#bbffff15':'#bffcff4a') : '#cb281b6b'; ctx.fill();
        ctx.strokeStyle = canMove ? (story?'#ecffeca0':'#e1ffff') : '#ffdab3'; ctx.lineWidth = 2;
        ctx.setLineDash(canMove ? (story?[3,5]:[5,3]) : []); ctx.stroke(); ctx.setLineDash([]);
      }
      if (!canMove && candidates.has(tile.key) && this.options.cityMode) {
        hexPath(ctx, p.x, p.y, size-5); ctx.strokeStyle = '#ffe391aa'; ctx.lineWidth = 1.5; ctx.stroke();
      }
      if(landView==='beliefs'&&state.faith&&!tile.water&&tile.terrainId!=='void')paintFaith(ctx,state,tile,p,size,hexPath);
      else if (!tile.water && tile.terrainId!=='void' && (symbols || (tile.land && landView!=='natural'))) {
        const yields=tileYields(state,tile);
        if (tile.land) drawOverlay(ctx,tile,p,scale,landView,hexPath,yields,symbols ? (aboveBanner.has(tile.key)?11:-12) : 0);
        if (symbols && !occupiedSites.has(tile.key)) output.push({tile,p,rows:symbolRows(yields,yieldMode)});
      }
      if (worked.has(tile.key)) {
        ctx.beginPath(); ctx.arc(p.x, p.y + (symbols ? 28 : 22) * scale, 4 * scale, 0, Math.PI * 2); ctx.fillStyle = '#d6eac0'; ctx.fill();
        ctx.strokeStyle = '#233f2e'; ctx.lineWidth = 1; ctx.stroke();
      }
      hexPath(ctx, p.x, p.y, size - 2);
      if (tile.key === selectedTileKey || tile.key === hoveredKey) { ctx.strokeStyle = tile.key === selectedTileKey ? '#ffffff' : '#fff1be'; ctx.lineWidth = tile.key === selectedTileKey ? 3 : 2; ctx.stroke(); }
    }
    if(story) {
      vistas(ctx,state,tiles,project,scale,playerId,hoveredKey??selectedTileKey,worked,symbols);
      drawFrontier(ctx,state,project,scale,true);
    } else {
    if (state.chronicle) for (const tile of tiles) {
      const id = districtAt(state,tile.key);
      if (!isEntrance(state,tile.key) && !id) continue;
      const p = project(tile), ready = id && state.cities[tile.territoryCityId].buildings.includes(id);
      const title = id ? (ready ? '' : '◇ ') + id : state.unified && tile.key!==state.chronicle.entrance ? '他国の迷宮' : state.chronicle.dungeon ? '蛍石の迷宮' : '未調査の洞口';
      label(ctx, title, p.x, p.y+(symbols && !aboveBanner.has(tile.key)?-15:12)*scale, id ? ready ? ally : '#f3cf8c' : '#e3a8ff', Math.min(scale,0.9));
    }
    drawRealms(ctx,state,project,scale);
    drawFrontier(ctx,state,project,scale);
    drawSites(ctx, crown, project, state, scale, playerId, hexPath);
    for (const tile of tiles) {
      if (tile.cityId) {
        const p = project(tile);

        const city = state.cities[tile.cityId];
        label(ctx, city.name + '  ' + city.population, p.x, p.y - 42 * scale, flagColor(state,city.ownerId,playerId), scale);
        if (hasCityDefense(state)) {
          const barY = p.y - 31 * scale; ctx.fillStyle = '#172432'; ctx.fillRect(p.x - 20 * scale, barY, 40 * scale, 8 * scale);
          ctx.fillStyle = '#eebf68'; ctx.fillRect(p.x - 20 * scale, barY, 40 * scale * city.defense.hp / RULESET.cityDefense.maximumHp, 4 * scale);
          ctx.fillStyle = '#a0c4db'; ctx.fillRect(p.x - 20 * scale, barY + 4 * scale, 40 * scale * city.defense.wallHp / RULESET.cityDefense.wallHp, 4 * scale);
        }
        if (!assets.draw(ctx, 'building-city', p.x, p.y - 2 * scale, scale)) { ctx.fillStyle = '#ffe2a0'; ctx.font = `${24 * scale}px serif`; ctx.textAlign = 'center'; ctx.fillText('城', p.x, p.y); }
        if (state.cities[tile.cityId]?.buildings.includes('monument')) assets.draw(ctx, 'building-monument', p.x + 17 * scale, p.y - 8 * scale, scale);
      }
    }
    }
    if (state.viewer) {
      mist(ctx,frame,project,size,hexPath);
      drawDiscovery(ctx,state,project,scale);
    }
    const aiming=this.options.targeting && this.options.targeting!=='move';
    const route = !aiming && (reachable.get(hoveredKey) ?? (!this.options.march && reachable.get(selectedTileKey)));
    if (route && state.parties[selectedPartyId]) {
      ctx.beginPath(); const keys = [state.parties[selectedPartyId].location, ...route.path];
      keys.forEach((key, index) => { const p = project(state.world.tiles[key]); if (index) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y); });
      ctx.strokeStyle = '#e9f6b5'; ctx.lineWidth = 3; ctx.setLineDash([7, 4]); ctx.stroke(); ctx.setLineDash([]);
    }
    const march = this.options.march;
    if (!aiming && march && !reachable.has(hoveredKey) && !this.options.cityMode) {
      ctx.save();
      const start = project(state.world.tiles[state.parties[selectedPartyId].location]);
      ctx.beginPath(); ctx.moveTo(start.x,start.y);
      for (const { key } of march.steps) {
        const p = project(state.world.tiles[key]);
        ctx.lineTo(p.x, p.y);
      }
      ctx.strokeStyle = '#132837'; ctx.lineWidth = 5; ctx.stroke();
      ctx.strokeStyle = '#ffe798'; ctx.lineWidth = 3; ctx.setLineDash([7,3]); ctx.stroke();
      ctx.setLineDash([]);
      march.steps.forEach(({key,turn},i) => {
        if (turn === march.steps[i+1]?.turn) return;
        const p=project(state.world.tiles[key]);
        label(ctx,'T' + turn, p.x,p.y,turn === 1 ? ally : '#ffda76',scale);
      });
      ctx.restore();
    }
    this.markers = [];
    const waiting = new Map();
    for (const unit of Object.values(state.units).filter((u) => !u.partyId && (!hasPartyRecovery(state) || isActiveUnit(u)))) {
      const key = `${unit.location}:${unit.ownerId}`;
      if (!waiting.has(key)) waiting.set(key, []); waiting.get(key).push(unit);
    }
    const drawMarker = (marker, units, ownerId, badge, active, offset) => {
      const tile = state.world.tiles[marker.location]; if (!tile) return;
      const p = project(tile); if (!visible(p)) return;
      const x = p.x + offset * scale, y = p.y + (tile.cityId ? 12 : 0) * scale;
      const targeted = marker.kind === 'party' && marker.id === this.options.targetPartyId;
      const selected = marker.kind === 'party' ? marker.id === selectedPartyId : units.some((u) => u.id === selectedUnitId);
      const color = flagColor(state,ownerId,playerId);
      if(story){
        group(ctx,state,units,marker,x,y,scale,active,color,badge,selected,targeted);
        this.markers.push({ ...marker,x,y,unitIds:units.map(u=>u.id) });
        return;
      }
      ctx.save(); ctx.beginPath(); ctx.arc(x, y, 23*scale, 0, Math.PI*2);
      ctx.fillStyle = ownerId === playerId ? '#113947ed' : '#582136ed'; ctx.fill();
      ctx.strokeStyle = selected ? '#fff3ac' : color; ctx.lineWidth = selected ? 3 : 2; ctx.stroke();
      if (selected || targeted) {
        ctx.fillStyle = selected ? '#fff7ba' : hostile; ctx.beginPath();
        ctx.moveTo(x-7*scale,y-36*scale); ctx.lineTo(x+7*scale,y-36*scale); ctx.lineTo(x,y-27*scale); ctx.fill();
      }
      ctx.restore();
      ctx.beginPath(); ctx.ellipse(x, y + 19 * scale, 22 * scale, 8 * scale, 0, 0, Math.PI * 2);
      ctx.fillStyle = ownerId === playerId ? (marker.kind === 'unit' ? '#6c5941' : '#355c69') : '#803f47'; ctx.fill();
      ctx.strokeStyle = targeted ? '#ff9a86' : selected ? '#fff1b5' : '#a3b8ac'; ctx.lineWidth = selected ? 3 : 1; ctx.stroke(); ctx.globalAlpha = active ? 1 : 0.45;
      const representative = marker.kind === 'party'
        ? state.units[state.parties[marker.id]?.leaderUnitId]
        : units.find(u => u.id === selectedUnitId) ?? units[0];
      const typeId = transported(state,state.parties[marker.id]) ? '輸送船' : representative?.typeId ?? 'warrior';
      if (!assets.draw(ctx, `unit-${typeId}`, x, y, scale)) {
        ctx.fillStyle = '#527561'; ctx.fillRect(x - 12 * scale, y - 12 * scale, 24 * scale, 24 * scale);
        const symbol = { archer: '弓', ballista: '弩', settler: '拓' }[typeId] ?? (state.chronicle ? allItems[typeId]?.name[0] : null);
        if (symbol) { ctx.fillStyle = '#fff0c9'; ctx.font = `700 ${18 * scale}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(symbol, x, y); }
      }
      ctx.globalAlpha = 1; ctx.fillStyle = '#101d1b';
      const bw = (badge.length>1?24:14)*scale; ctx.fillRect(x + 1 * scale, y + 13 * scale, bw, 13 * scale);
      ctx.fillStyle = '#fff0c9'; ctx.font = `700 ${11 * scale}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(badge, x + scale + bw/2, y + 20 * scale);
      const hp = units.reduce((sum, u) => sum + u.currentHp, 0), maximum = units.reduce((sum, u) => sum + u.maxHp, 0);
      ctx.fillStyle = '#111b19'; ctx.fillRect(x - 18 * scale, y + 28 * scale, 36 * scale, 4 * scale);
      ctx.fillStyle = color; ctx.fillRect(x - 18 * scale, y + 28 * scale, 36 * scale * Math.max(0, Math.min(1, hp / (maximum || 1))), 4 * scale);
      this.markers.push({ ...marker, x, y, unitIds: units.map((u) => u.id) });
    };
    for (const party of Object.values(state.parties).filter(occupiesMapTile)) {
      const others = [...waiting.values()].some((units) => units[0].location === party.location);
      drawMarker({ kind: 'party', id: party.id, location: party.location }, party.unitIds.map((id) => state.units[id]).filter(Boolean), party.ownerId, String(party.unitIds.filter(id => isActiveUnit(state.units[id])).length), party.status === 'active', others || state.world.tiles[party.location]?.cityId ? -18 : 0);
    }
    for (const marker of this.markers) {
      const stance = state.parties[marker.id]?.stance;
      if (stance) stanceBadge(ctx, marker.x - 17*scale, marker.y - 15*scale, scale, stance.mode);
    }
    for (const units of waiting.values()) drawMarker({ kind: 'unit', id: units[0].id, location: units[0].location }, units, units[0].ownerId, `待${units.length}`, units.some((u) => u.currentHp > 0 && u.status === 'active'), 18);
    if (symbols) {
      const occupied=new Set(this.markers.map(m=>m.location));
      for (const {tile,p,rows} of output) {
        let y=tile.cityId || (state.chronicle && isEntrance(state,tile.key)) || landView!=='natural' ? 18 : 13;
        if (aboveBanner.has(tile.key)) y=-4;
        if (occupied.has(tile.key)) {
          // Keep the unit's eyes and weapon clear even on six-yield cells.
          const compact = [rows.flat()];
          const anchor = {x:p.x,y:p.y-(tile.cityId ? 14 : 23)*scale};
          drawSymbols(ctx,compact,anchor,scale*.84,ratio,0);
          continue;
        }
        drawSymbols(ctx,rows,p,scale,ratio,y);
      }
    }
    if (this.options.rallyTargets?.size) {
      ctx.save();
      for (const {location,x,y} of this.markers) {
        const uid=this.options.rallyTargets.get(location);
        if (!uid) continue;
        const picked=this.options.rallyPicks.has(uid);
        ctx.lineWidth=2*scale;
        ctx.strokeStyle=picked?'#ffe2a0':'#8ae9d5';
        ctx.beginPath(); ctx.arc(x,y,24*scale,0,2*Math.PI); ctx.stroke();
        const bx=x+17*scale, by=y-17*scale;
        ctx.fillStyle=ctx.strokeStyle;
        ctx.beginPath(); ctx.arc(bx,by,10*scale,0,2*Math.PI); ctx.fill();
        ctx.strokeStyle='#0e2831';ctx.lineCap='round';ctx.beginPath();
        if (picked) {
          ctx.moveTo(bx-5*scale,by);ctx.lineTo(bx-scale,by+4*scale);ctx.lineTo(bx+5*scale,by-4*scale);
        } else {
          ctx.moveTo(bx-5*scale,by);ctx.lineTo(bx+5*scale,by);
          ctx.moveTo(bx,by-5*scale);ctx.lineTo(bx,by+5*scale);
        }
        ctx.stroke();
      }
      ctx.restore();
    }
    canvas._layout = { size, center: { x: rect.width / 2 - camera.x * scale, y: rect.height / 2 - camera.y * scale } };
    this.drawMinimap(rect.width, rect.height); this.onCameraChange?.(camera);
  }
  drawMinimap(width, height) {
    const { minimap, state, camera } = this, ctx = minimap.getContext('2d');
    const scale = Math.min(minimap.width / ((state.world.radius + 1) * Math.sqrt(3) * HEX_SIZE * 2), minimap.height / ((state.world.radius * 1.5 + 1.5) * HEX_SIZE * 2));
    ctx.clearRect(0, 0, minimap.width, minimap.height);
    // The tile dictionary changes on any territory/ownership edit. Units,
    // objectives and the camera rectangle are drawn live over this bitmap.
    const layer=this.miniTerrain, playerId=this.options.playerId;
    if (!layer || layer.tiles!==state.world.tiles || layer.playerId!==playerId ||
      layer.image.width!==minimap.width || layer.image.height!==minimap.height) {
      const image=document.createElement('canvas');
      image.width=minimap.width; image.height=minimap.height;
      const base=image.getContext('2d');
      for (const tile of Object.values(state.world.tiles)) {
        if(tile.hidden)continue;
        const p=hexPosition(tile);
        hexPath(base,image.width/2+p.x*scale,image.height/2+p.y*scale,HEX_SIZE*scale);
        base.fillStyle=tile.ownerId ? flagColor(state,tile.ownerId,playerId)
          : tile.water ? waterColors[tile.water] : tile.land ? landColor(tile) : RULESET.terrain[tile.terrainId].color;
        base.fill();
      }
      this.miniTerrain={image,tiles:state.world.tiles,playerId};
    }
    ctx.drawImage(this.miniTerrain.image,0,0);
    for (const unit of Object.values(state.units)) { if (!isActiveUnit(unit) || unit.partyId && !occupiesMapTile(state.parties[unit.partyId])) continue; const tile = state.world.tiles[unit.location]; if (!tile) continue; const p = hexPosition(tile); ctx.fillStyle = state.scenarioId==='continent' ? flagColor(state,unit.ownerId,playerId) : unit.ownerId === this.options.playerId ? '#dafbff' : '#ff4637'; ctx.fillRect(minimap.width / 2 + p.x * scale - 2, minimap.height / 2 + p.y * scale - 2, 4, 4); }
    if (state.scenarioId==='continent') for (const c of Object.values(state.cities)) {
      const p=hexPosition(state.world.tiles[c.centerHex]);
      const x=minimap.width/2+p.x*scale, y=minimap.height/2+p.y*scale;
      ctx.fillStyle='#0f1c27';ctx.fillRect(x-3,y-3,6,6);
      ctx.fillStyle=flagColor(state,c.ownerId,playerId);ctx.fillRect(x-2,y-2,4,4);
    }
    drawRealms(ctx,state,t=>{
      const p=hexPosition(t);
      return {x:minimap.width/2+p.x*scale,y:minimap.height/2+p.y*scale};
    },1,true);
    drawDiscovery(ctx,state,t=>{
      const p=hexPosition(t);
      return {x:minimap.width/2+p.x*scale,y:minimap.height/2+p.y*scale};
    },1,true);
    drawMiniFrontier(ctx,state,t=>{
      const p=hexPosition(t);
      return {x:minimap.width/2+p.x*scale,y:minimap.height/2+p.y*scale};
    });
    if (this.options.intel.crown) for (const { key } of SITES) {
      const p = hexPosition(state.world.tiles[key]);
      hexPath(ctx, minimap.width/2 + p.x*scale, minimap.height/2 + p.y*scale, 4);
      ctx.strokeStyle = '#25161a'; ctx.lineWidth = 3; ctx.stroke(); ctx.strokeStyle = '#ffdc68'; ctx.lineWidth = 1.5; ctx.stroke();
    }
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.strokeRect(minimap.width / 2 + (camera.x - width / (2 * camera.zoom)) * scale, minimap.height / 2 + (camera.y - height / (2 * camera.zoom)) * scale, width / camera.zoom * scale, height / camera.zoom * scale);
    this.miniLayout = { scale };
  }
}
