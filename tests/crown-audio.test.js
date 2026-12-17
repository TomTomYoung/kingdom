import assert from 'node:assert/strict';
import test from 'node:test';
import { GameAudio, musicForState, soundForResult, trimMusicPadding } from '../src/ui/audio.js';
import { createCrownGameState } from '../src/core/crown-scenario.js';
import { SCORE_BANK } from '../src/audio/scores.js';
import { RULESET } from '../src/core/ruleset.js';
import fs from 'node:fs';

const a='kingdom-1', b='kingdom-2';
const sound=(...events)=>soundForResult({ok:true,events,state:{parties:{foe:{ownerId:b},ally:{ownerId:a}}}}, {playerId:b,type:'EndTurn'},a);

test('each crown music phase persists through selection and follows scores, combat, deadline and outcome',()=>{
  const s=createCrownGameState(117, 'regent', 1);
  assert.equal(musicForState(s,true),'bgm-crown-dawn');
  s.eventLog.push({type:'CombatDamage'});
  assert.equal(musicForState(s),'bgm-crown-front');
  s.eventLog.length=0;
  s.currentTurn=6;assert.equal(musicForState(s),'bgm-crown-front');
  s.currentTurn=28;assert.equal(musicForState(s),'bgm-crown-finale');
  s.currentTurn=3;
  const next={owners:[b,b,b],feats:{[a]:[],[b]:[]}};
  s.crown.rounds.push(next,next);assert.equal(musicForState(s),'bgm-crown-front');
  s.crown.rounds.push(next,next);assert.equal(musicForState(s),'bgm-crown-finale');
  s.gameResult={outcome:'victory',winnerId:b};assert.equal(musicForState(s),null);
  assert.equal(musicForState({scenarioId:'single'}),'bgm-overworld');
  assert.equal(musicForState({scenarioId:'duel'},true),'bgm-battle');
});

test('all 27 new cues have a live event mapping and keep the listening kingdom distinct from the actor',()=>{
  const reached=new Set();
  function check(id,...events){assert.equal(sound(...events),'se-'+id);reached.add('se-'+id);}
  for(const [id,winnerId] of [['victory',a],['defeat',b],['draw',null]])check(id,{type:'PartyDefeated',partyId:'foe'},{type:'ScenarioFinished',winnerId,outcome:winnerId?'victory':'draw'});
  check('loss',{type:'PartyDefeated',partyId:'ally'});
  check('defeated',{type:'CombatDamage',attackType:'ranged'},{type:'PartyDefeated',partyId:'foe'});
  check('research',{type:'SealEarned',kingdomId:b},{type:'TechnologyCompleted',kingdomId:a});
  check('site',{type:'SiteHeld',streak:1,kingdomId:a});
  check('festival',{type:'SiteHeld',streak:3,kingdomId:a,points:3});
  check('seal',{type:'SiteHeld',points:3,kingdomId:a},{type:'SealEarned',kingdomId:a});
  check('feat',{type:'CrownFeat',kingdomId:a});
  for(const choice of ['treasury','academy','relief'])check(choice,{type:'EdictIssued',choice});
  for(const [name,abilityId] of [['recovery','heal'],['wave','arcane-wave'],['bolt','arcane-bolt']])
    check(name,{type:'CombatDamage',attackType:'ranged'},{type:'AbilityUsed',abilityId});
  for(const attackType of ['melee','ranged'])check(attackType,{type:'CombatDamage',attackType});
  check('pierce',{type:'CombatGuard'},{type:'CombatDamage',attackId:'pierce',attackType:'ranged'});
  check('breach',{type:'CityDamaged',remainingHp:0,remainingWallHp:0});
  check('siege',{type:'CityDamaged',remainingHp:1,remainingWallHp:0});
  for(const [name,type] of Object.entries({muster:'PartyCreated',growth:'CityGrew',rest:'PartyRestStarted',found:'CityFounded',miss:'CombatMiss',capture:'CityCaptured'}))check(name,{type});
  assert.deepEqual([...reached].sort(),Object.keys(SCORE_BANK).filter(id=>SCORE_BANK[id].mix && id.startsWith('se-')).sort());
});

test('short trailing Vorbis padding is removed at the audio output rate and effects are untouched',()=>{
  const context={createBuffer:(channels,frames,rate)=>({frames,rate,copyToChannel(data,i){this[i]=data;}})};
  const source={numberOfChannels:2,sampleRate:48000,length:60*48000+923,getChannelData(i){const channel=new Float32Array(this.length);channel[0]=i+.5;return channel;}};
  const trimmed=trimMusicPadding(context,'bgm-crown-dawn',source);
  assert.equal(trimmed.frames,60*48000);assert.equal(trimmed[0].length,trimmed.frames);assert.equal(trimmed[1][0],1.5);
  assert.equal(trimMusicPadding(context,'se-found',source),source);
  source.length=60*48000;assert.equal(trimMusicPadding(context,'bgm-crown-dawn',source),source);
});

function setup() {
  const nodes=[],data=new Map();
  const ctx={state:'running',currentTime:1,destination:{},createGain(){return {
    connect(){},disconnect(){},gain:{value:1,setValueAtTime(v){this.value=v;},cancelAndHoldAtTime(){},linearRampToValueAtTime(v,t){this.value=v;this.end=t;}}};},
    createBufferSource(){const node={connect(){},disconnect(){},start(){this.started=true;},stop(at){this.stopAt=at??0;if(!at)this.onended?.();}};
      nodes.push(node);return node;}};
  const storage={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)};
  const audio=new GameAudio({entries:new Map()},{contextFactory:()=>ctx,storage});
  audio.buffer=async id=>({name:id,duration:1});
  return {audio,nodes,storage};
}

test('music crossfade keeps an in-flight effect, stops both loops on mute and stores both bus levels',async()=>{
  const {audio,nodes,storage}=setup();
  await audio.setMuted(false);await audio.startMusic();
  const old=audio.music;await audio.play('se-melee');
  await audio.setMusic('bgm-crown-front');
  assert.ok(old.stopAt>1);assert.equal(audio.effects.size,1);assert.equal(nodes[1].stopAt,undefined);
  await audio.setMusic('bgm-crown-front');assert.equal(nodes.length,3);
  audio.setMix(.25,.8);
  const restored=new GameAudio({entries:new Map()},{storage});
  assert.equal(restored.musicVolume,.25);assert.equal(restored.effectVolume,.8);
  await audio.setMuted(true);assert.ok(nodes.every(n=>n.stopAt===0));
});

test('an interrupted audition cannot resume after dismissal, tab hiding or another audition',async()=>{
  const {audio,nodes}=setup();
  await audio.setMuted(true);
  let resolve;
  audio.buffer=()=>new Promise(r=>resolve=r);
  const first=audio.preview('se-loss');await Promise.resolve();
  audio.stopPreview();resolve({duration:1});assert.equal(await first,false);
  assert.equal(nodes.length,0);assert.ok(audio.muted);
  audio.buffer=async()=>({duration:1});
  await audio.preview('se-seal');await audio.preview('se-muster');
  assert.equal(nodes[0].stopAt,0);assert.ok(nodes[1].started);
  audio.setHidden(true);assert.equal(nodes[1].stopAt,0);assert.ok(audio.muted);
});

test('all production items and crown panel symbols use distinct adopted images',()=>{
  const m=JSON.parse(fs.readFileSync(new URL('../assets/manifest.json',import.meta.url)));
  const images=m.assets.filter(a=>a.width);
  for(const item of Object.values(RULESET.items))assert.equal(images.find(x=>x.id===item.category+'-'+item.itemId)?.width,48,item.itemId);
  for(const icon of ['seal','treasury','academy','relief','heal','arcane-bolt','arcane-wave','medal','tower','gate','spring'])
    assert.equal(images.find(x=>x.id==='icon-'+icon)?.width,24,icon);
  assert.equal(new Set(images.map(i=>i.checks.rgbaSHA256)).size,images.length);
  assert.equal(m.assets.length,m.graphics+m.soundEffects+m.music);
});
