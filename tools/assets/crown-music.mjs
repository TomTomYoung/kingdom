// 480 PPQ. The opening D–A–B–A call returns in minor and in the coronation.
const PPQ = 480;
function composition(id,title,tempo,bars,beatsPerBar=4,loop=true) {
  const project={format:'aimusic-project',version:1,id,title,tempo,bars,beatsPerBar,master:.88,tracks:[]};
  const part=(name,instrument,volume,pan=0)=>{
    const t={id:'part'+project.tracks.length,name,instrument,volume,pan,mute:false,solo:false,notes:[]};
    project.tracks.push(t);
    return (pitch,beat,duration,velocity=86)=>{
      const start=Math.round(beat*PPQ);
      t.notes.push({id:t.id+'-'+t.notes.length,pitch,start,duration:Math.min(Math.round(duration*PPQ),bars*beatsPerBar*PPQ-start),velocity});
    };
  };
  const mode=loop?'loop':'tail';
  return {part,asset:{id,title,kind:loop?'bgm':'se',project,mode,
    job:{format:'aimusic-job',version:1,project,batches:[],render:{sampleRate:44100,mode}}}};
}
const chords={
  D:[50,57,62,66], Bm:[47,54,59,62], G:[43,50,59,62], A:[45,52,57,61],
  Em:[52,59,64,67], Fs:[42,49,58,61], Fm:[42,49,57,61], A7:[45,52,55,61],
  Dm:[50,57,62,65], C:[48,55,60,64], Bb:[46,53,58,62], F:[41,48,57,60],
  Gm:[43,50,58,62], Am:[45,52,57,60], Eb:[51,58,63,67], Eo:[40,46,55,62],
};
// Melody tokens are eighth-note positions. A dash ties the preceding note.
function phrase(text,beat,voice,accent=86,transpose=0) {
  const cells=text.split(' ');
  for(let i=0;i<cells.length;i++) {
    if(cells[i]==='.' || cells[i]==='-') continue;
    let n=1;while(cells[i+n]==='-')n++;
    voice(Number(cells[i])+transpose,beat+i/2,n*.5-(n>1?.115:.085),accent-(i%2?10:i%4?5:0));
  }
}
function valley(){
  const {part,asset}=composition('bgm-crown-dawn','風をわたる旗',96,32,3);
  const pipe=part('谷の笛','flute',.61,-.13),harp=part('竪琴','pluck',.57,.37),
    strings=part('弦の和声','pad',.35,-.26),bass=part('低弦','bass',.49,.04),
    bells=part('朝露','bell',.31,.2),answer=part('丘の応答','pluck',.49,-.54),
    foot=part('拍子','kick',.21),brush=part('衣ずれ','hat',.115,.21);
  const harmony='D G Bm A Em D G A7 D G Fm Bm Em G A D Bm Fs G D Em Bm G A7 D A Bm G Em D G A7'.split(' ');
  const tune=[
    '74 - 81 83 81 -','79 - - 78 76 74','78 - 74 - 71 -','73 - - - . 74',
    '76 78 79 - 83 -','81 - 78 - 74 76','79 - - 78 76 74','73 - 69 - . .',
    '74 78 81 - 86 -','83 - - 81 79 78','76 - 73 76 78 -','74 - - - . 71',
    '76 - 79 78 76 -','74 - 71 - 74 76','73 74 76 - 81 -','78 - - - . .',
    '71 - - 73 74 -','73 - 70 - 66 -','67 69 71 - 74 -','69 - - - . 66',
    '67 - 71 74 76 -','78 - 74 73 71 -','79 - 78 - 74 -','76 - - 73 69 73',
    '74 - 81 83 81 78','76 - - 73 76 -','78 81 83 - 86 -','83 - - 81 79 -',
    '76 78 79 - 83 81','78 - 74 - 69 -','71 - 74 - 79 -','76 - 73 - . .'];
  harmony.forEach((name,b)=>{
    const at=b*3,c=chords[name],bridge=b>=16&&b<24;
    phrase(tune[b],at,pipe,bridge?75:88);
    const pattern=b%2?[0,2,3,1,2,3]:[0,1,3,2,1,2];
    pattern.forEach((k,i)=>harp(c[k]+12,at+i*.5,.41,i===0?83:i===3?73:61));
    bass(c[0]-12,at,1.67,78);
    if(b%4!==3)bass(c[1]-12,at+2,.68,62);
    if(b>=4)for(const k of [1,2,3])strings(c[k],at+.07,2.52,62);
    if([0,6,8,11,15,19,24,27,30].includes(b)) bells(c[2]+24,at+.035,1.39,66);
    if(b%4===3||bridge)for(let i=0;i<3;i++)answer(c[3-i]+(bridge?12:24),at+1.5+i*.5,.34,69-5*i);
    if((b>=8&&!bridge)||b>=22){foot(36,at,.18,70);brush(42,at+1,.09,65);brush(42,at+2,.09,52);}
  });
  return asset;
}
function frontier(finale){
  const {part,asset}=finale?composition('bgm-crown-finale','明星を継ぐ者',152,32):
    composition('bgm-crown-front','三つの烽火',132,32);
  const melody=part('角笛','flute',.62,-.11),reed=part('葦笛','pulse',finale?.195:.135,.17),
    ost=part('撥弦','pluck',.59,.4),choir=part('合奏','pad',.32,-.37),
    bass=part('低音弦','bass',.62),drums=part('大太鼓','kick',.62),snare=part('軍鼓','snare',.33,-.21),
    cym=part('刻み','hat',.17,.3);
  const h=(finale?
    'Dm Bb F C Gm Dm Eo A Dm C Bb A Gm F Eb A7 Bb C Dm Am Bb C F A7 Dm Bb F A Gm Bb A7 A':
    'Dm C Bb A Dm F Gm A Bb C Dm Am Gm Dm Bb A7 F C Gm Dm Bb F Eo A7 Dm Gm Bb C Dm F Gm A').split(' ');
  const melodyA=[
    '74 - . 81 82 81 77 -','79 - - 76 72 - . .','74 77 82 - 81 79 77 -','76 - 73 - 69 - . 73',
    '74 - 77 81 86 - 84 81','84 - 81 - 77 - - .','79 81 82 - 79 77 74 -','73 - - 74 76 - . .',
    '77 - - 79 82 - - 81','79 76 72 - 76 - 79 -','81 - 74 77 81 - - .','76 - - 74 72 - . .',
    '70 - 74 - 79 77 74 -','69 - 74 - 77 - 76 74','70 - 74 77 82 - 81 77','76 - 73 - 69 - . .',
    '69 - - - 72 - 77 -','76 - - - . 72 76 79','82 - 79 - 74 - - .','81 - 77 76 74 - - -',
    '77 - 74 - 70 - . 74','72 - 69 72 77 - - 76','74 - 70 - 67 - 70 74','73 - 76 - 81 - . 73',
    '74 - . 81 82 81 77 -','79 - 74 - 70 74 79 -','82 - - 81 77 - 74 77','79 81 84 - 79 - . 76',
    '81 - 86 - 84 81 77 -','81 - 77 76 72 - . 77','79 81 82 - 79 - 74 -','73 76 81 - 76 73 . .'];
  const melodyB=[
    '86 - 81 82 81 - 77 74','82 - 77 74 70 - 74 77','81 - 84 81 77 - 72 77','79 - - 76 72 - . 76',
    '79 81 82 - 86 - 82 79','81 - 77 74 69 - 74 77','76 79 82 - 79 - 76 -','73 - - 76 81 - 85 -',
    '86 - - 84 81 - 77 81','84 - 79 - 76 79 84 -','82 - - 81 77 - 74 -','73 - 76 81 85 - 81 -',
    '82 - 79 - 74 79 82 -','81 - - 77 72 - 69 -','70 - 75 79 82 - 87 -','85 - 81 - 79 76 73 -',
    '74 - - - 70 - 77 -','76 - - 79 84 - - 79','81 - - 77 74 - 69 -','72 - - - 76 - - .',
    '77 74 70 - 74 - 77 -','79 - 76 - 72 - 79 -','81 - 84 - 89 - 84 81','85 - 81 79 76 - 73 -',
    '74 - 81 82 81 77 74 77','82 - 86 - 89 - 86 82','84 - 81 - 77 - 81 84','85 - - 81 76 - 73 76',
    '79 82 86 - 91 - 86 -','89 - 86 82 77 82 86 -','85 - 81 79 76 - 73 -','69 - 73 76 81 - . .'];
  h.forEach((name,b)=>{
    const at=b*4,c=chords[name],bridge=b>=16&&b<22,line=(finale?melodyB:melodyA)[b];
    phrase(line,at,melody,bridge?78:94);
    if(!bridge&&(finale||b%8<5))phrase(line,at,reed,85,-12);
    for(const k of [1,2,3])choir(c[k],at+.04,bridge?3.45:2.83,bridge?79:61);
    const pattern=finale?[0,1,2,1,3,2,1,2]:b%2?[0,2,1,3,2,1,3,1]:[0,1,2,1,3,2,1,2];
    pattern.forEach((k,i)=>{
      ost(c[k]+12,at+i*.5,.31,i%2?65:78);
      if(finale&& !bridge && (i===1||i===5))ost(c[3]+12,at+i*.5+.25,.17,63);
    });
    const beat=bridge?[0,2.5]:finale?[0,.75,1.5,2,2.75,3.5]:[0,1,1.5,2.5,3];
    beat.forEach((t,i)=>bass(c[(i===2||i===beat.length-1)?1:0]-12,at+t,bridge?1.2:.37,i%2?78:92));
    for(const t of bridge?[0]:finale?[0,.75,1.5,2,3.5]:[0,1.5,2.5])drums(36,at+t,.13,t===0?107:83);
    if(!bridge) {
      for(const t of b%4===3?[1,2.5,3,3.25,3.5,3.75]:[1,3])snare(38,at+t,.11,t%1?55+Math.floor(t*5):92);
      for(let i=0;i<8;i++)cym(42,at+i*.5,.055,i%2?52:74);
    }
  });
  return asset;
}

function cadence(outcome) {
  const [title,tempo,lines,harmony]={
    victory:['戴冠の朝',144,['74 78 81 - 86 - 81 83','83 - 79 - 76 79 81 -','86 - - - - - - -'],['D','G','D']],
    defeat:['落日の城',105,['74 - - 72 69 - 65 -','67 - - - 64 - 61 -','62 - - - - - - -'],['Dm','A7','Dm']],
    draw:['休戦の丘',118,['74 - 81 - 78 - 74 -','71 - 74 - 76 - 79 -','76 - - - - - - -'],['D','G','A']],
  }[outcome];
  const {part,asset}=composition('se-'+outcome,title,tempo,3,4,false);
  const solo=part('独奏','flute',.61),choir=part('合唱','pad',.49,-.23),
    bells=part('祝鐘','bell',.46,.18),bass=part('低音','bass',.46),
    drum=part('太鼓','kick',.52),roll=part('軍鼓','snare',.29,.23);
  harmony.forEach((symbol,i)=>{
    const at=i*4,c=chords[symbol];
    phrase(lines[i],at,solo,88);
    for(const p of c.slice(1))choir(p,at,i===2?2.7:3.34,75);
    bass(c[0]-12,at,2.42,90);
    drum(36,at,.21,91);
    for(let k=0;k<4;k++) bells(c[k]+(outcome==='defeat'?0:12),at+k*.18,.88,82-4*k);
    if(outcome==='victory'&&i<2)for(const k of [0,.25,.5,2,3,3.25,3.5,3.75])roll(38,at+k,.1,k%1?63:89);
  });
  return asset;
}
function cues(){
  const bank=[];
  const sound=(id,title,parts)=>{
    const {part,asset}=composition('se-'+id,title,240,2,4,false);
    for(const [instrument,volume,notes,pan=0] of parts) {
      const hit=part(instrument,instrument,volume,pan);
      for(const note of notes)hit(...note);
    }
    bank.push(asset);
  };
  const chime=(name,title,line,root,pace,voice='bell')=>sound(name,title,[
    [voice,.69,line.map((p,i)=>[p,i*pace,Math.min(.78,pace*.93),i===line.length-1?109:88]),.16],
    ['pluck',.61,[[root,0,.65,99],[root+7,pace*1.4,.62,81],[root+12,pace*(line.length-.85),.88,88]],-.28],
    ['pad',.32,[[root+12,.1,pace*line.length,70],[root+19,.21,pace*line.length,69]]],
  ]);
  chime('research','ひらめきと発見',[69,74,78,81,88],50,.31);
  chime('found','街の礎',[62,66,69,74,81],38,.54,'flute');
  chime('growth','街の賑わい',[66,69,76],50,.31,'pluck');
  chime('rest','野営の灯',[69,66,62],38,.72,'flute');
  chime('recovery','治癒のしずく',[69,76,81,85,88],45,.34);
  chime('seal','王印を授かる',[74,81,86,90],50,.41);
  chime('festival','三度目の鐘',[74,78,81,86,88,90],50,.42);
  chime('feat','偉業を刻む',[62,69,73,76,81],45,.5,'flute');
  chime('site','聖域に旗を',[74,81,83],50,.28);
  chime('treasury','金貨の雨',[88,93,95,90,97,100],64,.225);
  chime('academy','賢者の星図',[69,73,76,81,85,88,93],45,.34);
  chime('relief','救護の光',[74,78,81,86,81,90],50,.45,'flute');
  chime('capture','城に翻る旗',[57,62,66,69,74],38,.49,'flute');
  sound('muster','隊列を組む', [['kick',.51,[[36,0,.12],[36,.56,.1]]],['snare',.27,[[38,.08,.15],[38,.55,.18]]],['pluck',.54,[[50,0,.44],[57,.58,.42]]]]);
  sound('melee','白兵戦の衝撃',[['hat',.35,[[42,0,.08]]],['kick',.85,[[36,.49,.2,111]]],['snare',.54,[[38,.51,.19,102]]],['bell',.26,[[77,.49,.32],[83,.53,.22]]]]);
  sound('ranged','一斉射撃',[['pluck',.63,[[67,0,.18],[72,.07,.2]]],['snare',.53,[[38,.62,.17,98]]],['kick',.51,[[36,.65,.09]]]]);
  sound('pierce','貫通射撃',[['bass',.54,[[47,0,.33]]],['kick',.89,[[36,.54,.2,113],[36,.91,.11]]],['snare',.58,[[38,.57,.11],[38,.95,.09]]],['bell',.25,[[86,.55,.17]]]]);
  sound('miss','回避',[['hat',.28,[[42,0,.12],[42,.25,.11]]],['pluck',.30,[[80,0,.12],[72,.23,.13]]]]);
  sound('siege','城壁への衝突',[['kick',.95,[[36,.44,.3,125],[36,1.05,.16,91]]],['bass',.56,[[33,.46,.76],[28,1.28,.43]]],['snare',.63,[[38,.44,.13,114],[38,.83,.08],[38,1.21,.13,64]]]]);
  sound('breach','城門突破',[['kick',1,[[36,.32,.12,126],[36,.91,.14,117],[36,1.54,.18]]],['snare',.67,[[38,.32,.14,122],[38,.93,.14],[38,1.55,.15]]],['bass',.58,[[38,.34,.76],[31,1.16,.88]]],['bell',.26,[[52,.91,1.42]]]]);
  sound('bolt','魔弾',[['bell',.42,[[76,0,.19],[88,.21,.24]]],['kick',.66,[[36,.64,.2,103]]],['pluck',.59,[[81,0,.22],[86,.16,.13],[93,.33,.22]]]]);
  sound('wave','魔力波',[['pad',.52,[[57,0,1.1],[64,.15,1.2]]],['bell',.47,[74,81,86,90,93].map((p,i)=>[p,i*.14,.33])],['kick',.75,[[36,.81,.15,107],[36,1.29,.15]]],['snare',.33,[[38,.8,.11],[38,1.25,.12]]]]);
  sound('defeated','敵軍崩壊',[['kick',.89,[[36,.34,.14,117],[36,.94,.22,110]]],['snare',.55,[[38,.36,.12],[38,.95,.13]]],['bell',.53,[[62,.37,.56],[69,.94,.51],[74,1.48,.68]]]]);
  sound('loss','味方部隊の喪失',[['kick',.8,[[36,.28,.1],[36,.85,.12]]],['snare',.38,[[38,.28,.1]]],['bass',.57,[[50,.31,.41],[45,.86,.43],[38,1.43,.78]]],['bell',.26,[[62,.32,.41],[57,.92,.39],[50,1.52,.76]]]]);
  return bank;
}
export function crownMusic() {
  return [valley(),frontier(false),frontier(true),...['victory','defeat','draw'].map(cadence),...cues()];
}
