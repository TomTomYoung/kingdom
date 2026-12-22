import { expeditionBuffer } from '../audio/expedition.js';
import { SCORE_BANK } from '../audio/scores.js';
import { crownBoard, isCrown, LIMIT } from '../systems/crown.js';
import { createSynthBuffer } from '../audio/synth.js';

const SETTINGS_KEY = 'kingdom-audio-v1';
export function readAudioSettings(storage) {
  try {
    const saved = JSON.parse(storage?.getItem(SETTINGS_KEY) ?? '{}');
    return { muted: saved?.muted === true, volume: Number.isFinite(saved?.volume) ? Math.max(0, Math.min(1, saved.volume)) : 0.5 };
  } catch { return { muted: false, volume: 0.5 }; }
}

// Some Web Audio Vorbis decoders expose the padding of the last packet.
// The playable length is defined by the authored frame count, resampled to
// the hardware clock. Decoder delay was checked against the FFmpeg waveform.
export function trimMusicPadding(context, id, buffer) {
  const score=SCORE_BANK[id];
  if(score?.mode!=='loop' || !buffer.getChannelData)return buffer;
  const frames=Math.round(score.frames * buffer.sampleRate / score.sampleRate);
  if(buffer.length<=frames || buffer.length-frames>buffer.sampleRate*.08)return buffer;
  const result=context.createBuffer(buffer.numberOfChannels,frames,buffer.sampleRate);
  for(let i=0;i<buffer.numberOfChannels;i++)result.copyToChannel(buffer.getChannelData(i).subarray(0,frames),i);
  return result;
}

const MIX_KEY='kingdom-mix-v1';
const level=(n,defaultValue=1)=>Number.isFinite(n)?Math.max(0,Math.min(1,n)):defaultValue;

export function musicForState(state, enemySelected=false) {
  if (state.gameResult) return null;
  if (!isCrown(state)) return enemySelected ? 'bgm-battle' : 'bgm-overworld';
  const sides=Object.values(crownBoard(state).sides);
  const score=Math.max(...sides.map(side=>side.score));
  if (sides.some(side=>side.prosperity) || score>=(state.crown.version===2 ? 28 : 18) || state.currentTurn>=LIMIT-2) return 'bgm-crown-finale';
  if (score>=6 || state.currentTurn>=6 || state.eventLog.some(e=>['CombatDamage','CityDamaged'].includes(e.type))) return 'bgm-crown-front';
  return 'bgm-crown-dawn';
}

// Use only events returned by this successful command, never the historical log.
// Each action gets one notification so purchases do not also play completion SE.
export function soundForResult(result, command, listener = command.playerId) {
  if (!result.ok) return 'se-ui-error';
  const events = result.events ?? [];
  const find = type => events.find(e=>e.type===type);
  const own = type => events.some(e => e.type===type && (!listener || e.kingdomId===listener));
  const ownCity = e => !listener || !result.state?.cities?.[e.cityId] || result.state.cities[e.cityId].ownerId===listener;
  if (command.type==='Expedition') {
    if (find('ExpeditionStranded')) return 'se-distress';
    if (find('ExpeditionReturned')) return ['flee','evacuate','rescue'].includes(find('ExpeditionReturned').action) ? 'se-recovery' : 'se-homeward';
    if (find('TrapDisarmed')&&!find('TrapDisarmed').success) return 'se-snare';
    if (find('ExpeditionLoot')||find('LootSecured')) return 'se-treasure';
    if (find('ExpeditionAttack')) return find('ExpeditionAttack').guard?'se-guard':'se-melee';
    if (find('RoomExplored')?.kind==='well'||find('ExpeditionCamped')) return 'se-rest';
    if (find('RoomExplored')) return 'se-party-move';
    return 'se-cavern';
  }
  const end=find('ScenarioFinished');
  if(end) return end.outcome==='draw'?'se-draw':end.winnerId===listener?'se-victory':'se-defeat';
  const fallen=find('PartyDefeated');
  if(fallen) return result.state?.parties?.[fallen.partyId]?.ownerId===listener?'se-loss':'se-defeated';
  if(own('ItemUsed'))return 'se-recovery';
  if(own('ItemSold')||command.type==='BuyItem')return 'se-purchase';
  if(find('FrontierAssault')?.treasureId)return 'se-treasure';
  if (find('FrontierAssault')) return find('FrontierAssault').hp?'se-melee':'se-breach';
  if (own('FrontierRaided')) return 'se-distress';
  const ability=find('AbilityUsed');
  if(ability) return ({ heal:'se-recovery','arcane-bolt':'se-bolt','arcane-wave':'se-wave' })[ability.abilityId] ?? 'se-ui-confirm';
  if(find('EdictIssued'))return 'se-'+find('EdictIssued').choice;
  if(find('CityCaptured'))return 'se-capture';
  if(find('CityFounded'))return 'se-found';
  const siege=find('CityDamaged');
  if(siege)return siege.remainingHp===0 && siege.remainingWallHp===0?'se-breach':'se-siege';
  if(find('CityBombarded'))return 'se-siege';
  if(find('CombatMiss'))return 'se-miss';
  const hit=find('CombatDamage');
  if(hit?.attackId==='pierce')return 'se-pierce';
  if(find('CombatGuard') || find('CombatIntercept'))return 'se-guard';
  if(hit){
    if(hit.attackType==='ranged')return 'se-ranged';
    if(hit.attackType==='melee')return 'se-melee';
    return 'se-combat-hit';
  }
  if (own('SealEarned')) return 'se-seal';
  if (events.some(e=>e.type==='SiteHeld' && e.points>1 && e.kingdomId===listener)) return 'se-festival';
  if (own('ProsperityReady') || own('CrownFeat')) return 'se-feat';
  if (own('TechnologyCompleted') || own('DiscoveryCompleted')) return 'se-research';
  if (events.some(e=>e.type==='SiteHeld' && e.streak===1 && e.kingdomId===listener)) return 'se-site';
  if (find('PartyRestStarted')) return 'se-rest';
  if (['PartyCreated','PartyReinforced','PartiesMerged','PartySplit'].some(find)) return 'se-muster';
  if (events.some(e => (e.type==='ItemCompleted' && e.source==='purchase') || (e.type==='TerritoryExpanded' && e.source==='gold'))) return 'se-purchase';
  if (events.some(e => e.type==='ItemCompleted' && e.source==='production' && ownCity(e))) return 'se-production-complete';
  if (find('PartyMoved')) return 'se-party-move';
  if (events.some(e=>e.type==='CityGrew' && ownCity(e))) return 'se-growth';
  if (events.some(e => e.type==='TerritoryExpanded' && e.source==='culture' && ownCity(e))) return 'se-territory-expand';
  if (command.type === 'EndTurn' || command.type === 'StartTurn') return 'se-turn-start';
  return 'se-ui-confirm';
}

export class GameAudio {
  constructor(assets, { storage, contextFactory, fetcher = (...args) => globalThis.fetch(...args), synthesizer = createSynthBuffer, timeoutMs = 8000, onStatus = () => {} } = {}) {
    this.assets = assets;
    this.storage = storage;
    this.contextFactory = contextFactory ?? (() => new (globalThis.AudioContext ?? globalThis.webkitAudioContext)());
    this.fetcher = fetcher;
    this.synthesizer = synthesizer;
    this.timeoutMs = timeoutMs;
    this.cacheVersion = 0;
    this.failures = new Map();
    this.recovered = new Set();
    this.onStatus = onStatus;
    Object.assign(this, readAudioSettings(storage));
    this.buffers = new Map();
    this.effects = new Set();
    this.bgmId = 'bgm-overworld';
    this.generation = 0;
    this.hidden = false;
    this.fading = new Set();
    this.previewToken = 0;
    this.musicVolume = this.effectVolume = 1;
    try {
      const mix=JSON.parse(storage?.getItem(MIX_KEY) ?? '{}');
      this.musicVolume=level(mix.music); this.effectVolume=level(mix.effects);
    } catch { /* Private storage can be disabled. */ }
  }

  persist() { try { this.storage?.setItem(SETTINGS_KEY, JSON.stringify({ muted: this.muted, volume: this.volume })); } catch { /* Audio still works without storage. */ } }
  gain() {
    if(this.master)this.master.gain.value=this.muted||this.hidden||this.previewing?0:this.volume;
    if(this.previewGain)this.previewGain.gain.value=this.volume*(this.previewing?.startsWith('bgm-') ? .4*this.musicVolume : this.effectVolume);
  }
  setVolume(value) { if (!Number.isFinite(value)) return; this.volume = Math.max(0, Math.min(1, value)); this.gain(); this.persist(); }

  setMix(music, effects) {
    this.musicVolume=level(music); this.effectVolume=level(effects);
    if(this.musicBus)this.musicBus.gain.value=this.musicVolume;
    if(this.effectBus)this.effectBus.gain.value=this.effectVolume;
    this.gain();
    try {this.storage?.setItem(MIX_KEY,JSON.stringify({music:this.musicVolume,effects:this.effectVolume}));} catch { /* optional */ }
  }

  // An enabled preference can outlive the browser's playback permission.
  get waiting() { return !this.muted && this.context?.state !== 'running'; }

  // Try at startup, then retry synchronously on input if autoplay was blocked.
  // Do not reuse a pending resume promise: a fresh gesture may be required.
  async unlock(forPreview=false) {
    if ((!forPreview && this.muted) || this.hidden) return false;
    try {
      if (!this.context) {
        this.context = this.contextFactory();
        this.context.addEventListener?.('statechange', () => {
          this.onPlaybackChange?.();
          if (this.context.state==='running' && !this.previewing) void this.startMusic();
        });
        this.master = this.context.createGain();
        this.master.connect(this.context.destination);
        this.musicBus=this.context.createGain(); this.musicBus.connect(this.master);
        this.effectBus=this.context.createGain(); this.effectBus.connect(this.master);
        this.musicBus.gain.value=this.musicVolume; this.effectBus.gain.value=this.effectVolume;
        this.gain();
      }
      if (this.context.state !== 'running') await this.context.resume();
      if ((!forPreview && this.muted) || this.hidden || this.context.state!=='running') return false;
      this.onPlaybackChange?.();
      if (!forPreview) void this.startMusic();
      return true;
    } catch (error) {
      this.onStatus(error?.name==='NotAllowedError' ? '画面を操作すると音声を再生します。' : 'この環境では音声を再生できません');
      return false;
    }
  }

  async setMuted(muted) {
    this.muted = muted;
    this.gain(); this.persist();
    if (muted) { this.stop(); return false; }
    return this.unlock();
  }

  reportStatus() {
    if (this.failures.size) {
      const [id, reason] = this.failures.entries().next().value;
      this.onStatus(`音声を再生できません: ${id}（${reason}）。「音声を再読み込み」で再試行できます。`);
    } else if (this.recovered.size) this.onStatus('音声ファイルを読み込めなかったため、内蔵の音符データで再生しています。');
    else this.onStatus('');
  }

  async buffer(id) {
    if (!this.context) return null;
    if (!this.buffers.has(id)) {
      const context = this.context, cacheVersion = this.cacheVersion;
      const task = (async () => {
        const cue=expeditionBuffer(context,id);
        if (cue) return cue;
        let reason;
        const entry = this.assets.entries.get(id);
        if (entry) {
          const controller = new AbortController();
          let timer;
          try {
            // Also settle fetch/decode promises that ignore abort (or never finish).
            const loaded = (async () => {
              const response = await this.fetcher(entry.url, { signal: controller.signal });
              if (!response.ok) throw new Error(`HTTP ${response.status ?? 'error'}`);
              const bytes = await response.arrayBuffer();
              try { return trimMusicPadding(context,id,await context.decodeAudioData(bytes)); }
              catch { throw new Error('音声形式のデコード失敗'); }
            })();
            const timeout = new Promise((_, reject) => { timer = setTimeout(() => { controller.abort(); reject(new Error('読み込みタイムアウト')); }, this.timeoutMs); });
            const buffer = await Promise.race([loaded, timeout]);
            if (cacheVersion === this.cacheVersion) { this.failures.delete(id); this.recovered.delete(id); this.reportStatus(); }
            return buffer;
          } catch (error) { reason = error.message || '通信失敗'; }
          finally { clearTimeout(timer); }
        } else reason = '素材一覧の読み込み失敗';
        try {
          const buffer = this.synthesizer && await this.synthesizer(context, id);
          if (buffer) { if (cacheVersion === this.cacheVersion) { this.failures.delete(id); this.recovered.add(id); this.reportStatus(); } return buffer; }
        } catch (error) { reason += ` / 内蔵音源: ${error.message}`; }
        if (cacheVersion === this.cacheVersion) { this.failures.set(id, reason); this.reportStatus(); }
        return null;
      })();
      this.buffers.set(id, task);
      // Keep failure result until an explicit retry; do not repeat bad requests on
      // every pointer action. Successful synth buffers are cached the same way.
    }
    return this.buffers.get(id);
  }

  async retry() {
    this.stop(); this.cacheVersion += 1; this.buffers.clear(); this.failures.clear(); this.recovered.clear();
    this.reportStatus();
    return this.unlock();
  }

  // A deliberate audition can play once while the game stays muted.
  // Keep the game loop running silently so it resumes at its current phrase.
  async preview(id) {
    this.stopPreview();
    const token=++this.previewToken;
    this.previewing=id; this.gain(); this.onPreview?.(true);
    const ready=await this.unlock(true);
    if(token!==this.previewToken)return false;
    const buffer=ready && await this.buffer(id);
    if(token!==this.previewToken)return false;
    if(!buffer||this.hidden){this.stopPreview();return false;}
    const source=this.context.createBufferSource();
    this.previewSource=source; this.previewGain=this.context.createGain();
    this.gain();source.buffer=buffer; source.connect(this.previewGain); this.previewGain.connect(this.context.destination);
    source.onended=()=>{if(token===this.previewToken)this.stopPreview();};
    source.start();
    return true;
  }
  stopPreview() {
    if(!this.previewing)return;
    this.previewToken++;
    if(this.previewSource) {
      this.previewSource.onended=null;
      this.previewSource.stop();this.previewSource.disconnect();this.previewGain.disconnect();
    }
    this.previewGain=null;this.previewSource=null;this.previewing=null;
    this.gain();this.onPreview?.(false);
  }

  async play(id) {
    if (this.muted || this.previewing || this.hidden || this.context?.state !== 'running') return false;
    const generation = this.generation;
    const buffer = await this.buffer(id);
    if (!buffer || generation !== this.generation || this.muted || this.hidden || this.context.state !== 'running') return false;
    // Limit rapid-click overlap, including sounds pending on their first download.
    if (this.effects.size >= 4) { const oldest = this.effects.values().next().value; oldest.stop(); this.effects.delete(oldest); }
    const source = this.context.createBufferSource();
    source.buffer = buffer;
    source.connect(this.effectBus);
    source.onended = () => { this.effects.delete(source); source.disconnect(); };
    this.effects.add(source); source.start();
    return true;
  }

  async setMusic(id) {
    this.bgmId = id;
    if (!id && this.music) this.fadeMusic(.25);
    return this.startMusic();
  }

  fadeMusic(seconds) {
    const source=this.music;
    if(!source)return;
    const gain=this.musicGain.gain;
    this.music=null;
    const now=this.context.currentTime;
    if(typeof gain.linearRampToValueAtTime!=='function'){source.stop();return;}
    if (gain.cancelAndHoldAtTime) gain.cancelAndHoldAtTime(now);
    else {const v=gain.value;gain.cancelScheduledValues(now);gain.setValueAtTime(v,now);}
    gain.linearRampToValueAtTime(0,now+seconds);
    for (const old of this.fading) old.stop();
    this.fading.clear(); this.fading.add(source); source.stop(now+seconds+.02);
  }

  async startMusic() {
    if (this.muted || this.hidden || !this.bgmId || (this.music && this.musicId===this.bgmId) || this.context?.state !== 'running') return;
    const generation = this.generation, id = this.bgmId;
    const buffer = await this.buffer(id);
    if (!buffer || generation !== this.generation || (this.music && this.musicId===id) || this.muted || this.hidden || id !== this.bgmId || this.context.state !== 'running') return;
    const source = this.context.createBufferSource(), gain = this.context.createGain();
    source.buffer = buffer; source.loop = true;
    source.loopStart = 0; source.loopEnd = buffer.duration;
    const seconds=this.music ? .83 : .13;
    this.fadeMusic(seconds);
    const target=id.startsWith('bgm-crown-') ? .35 : .4;
    gain.gain.value=target;
    if(gain.gain.linearRampToValueAtTime) {
      const now=this.context.currentTime;
      gain.gain.setValueAtTime(0,now); gain.gain.linearRampToValueAtTime(target,now+seconds);
    }
    source.connect(gain); gain.connect(this.musicBus);
    source.onended = () => { this.fading.delete(source); source.disconnect(); gain.disconnect(); };
    this.music = source; this.musicId=id; this.musicGain=gain; source.start();
  }

  stop() {
    this.stopPreview();
    this.generation += 1;
    if (this.music) { this.music.stop(); this.music = null; }
    for (const old of this.fading) old.stop();
    this.fading.clear();
    for (const source of this.effects) source.stop();
    this.effects.clear();
  }

  setHidden(hidden) {
    this.hidden = hidden; this.gain();
    if (hidden) this.stop();
    else void this.unlock();
  }
}
