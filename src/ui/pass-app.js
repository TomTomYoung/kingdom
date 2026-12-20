import { allItems, active, knowledge, tracks, chronicleMana } from '../core/chronicle.js';
import { sites, nations, nameOf, troops, pathTo, hp, createPass, known, living, levels, contested, lastTurn } from '../campaign/pass-world.js';
import { policies, rates, projects, buildBlock, studies, seals, edicts, wallCap } from '../campaign/pass-economy.js';
import { resolvePass, packPass, restorePass, routeError, roleText, power, canOperate, opening, startOfWar } from '../campaign/pass.js';
import { WIDTH, HEIGHT, paintTerrain, paintField, hitSite } from './pass-map.js';

const $=id=>document.getElementById(id);
const manualKey='kingdom-pass-v1', autoKey=manualKey+'-auto';
const params=new URLSearchParams(location.search);
const canvas=$('field'), ctx=canvas.getContext('2d');
const base=document.createElement('canvas'), images={};
base.width=canvas.width;base.height=canvas.height;
const scale=canvas.width/WIDTH;
ctx.scale(scale,scale);base.getContext('2d').scale(scale,scale);
let terrainSeed=0, tab='army', selected=params.get('start')==='16'?'a':'b', hover=null;
let s=params.get('start')==='16'?opening():createPass(), plan={}, preview=s, panel=null, toastTimer;
let sound=false, audio;
const ours=()=>Object.values(s.parties).filter(p=>p.ownerId==='dawn');
const player=()=>s.realms.dawn;
const order=p=>plan.orders?.[p.id]??p.destination??'hold';
const dest=p=>Object.hasOwn(sites,order(p))?order(p):null;
const button=(action,text,off=false,css='')=>'<button class="'+css+'" data-act="'+action+'"'+(off?' disabled':'')+'>'+text+'</button>';
const option=(id,label,chosen,off=false)=>'<option value="'+id+'"'+(chosen?' selected':'')+(off?' disabled':'')+'>'+label+'</option>';
const messages=list=>list.map(m=>'<p>'+m+'</p>').join('');
const meter=(amount,max)=>'<span class="meter"><i class="'+(amount<max*.35?'hurt':'')+'" style="width:'+Math.min(100,100*amount/max)+'%"></i></span>';
function tell(text){
  $('toast').textContent=text;$('toast').hidden=false;clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>$('toast').hidden=true,3200);
}
function chime(notes){
  if(!sound)return;
  try{
    audio??=new AudioContext();void audio.resume();
    notes.forEach((hz,i)=>{
      const o=audio.createOscillator(),g=audio.createGain(),t=audio.currentTime+i*.085;
      o.type='triangle';o.frequency.value=hz;
      g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(.075,t+.012);
      g.gain.exponentialRampToValueAtTime(.0001,t+.42);
      o.connect(g);g.connect(audio.destination);o.start(t);o.stop(t+.45);
    });
  }catch{sound=false;$('sound').textContent='音声 OFF';tell('音声を開始できませんでした');}
}
async function art(){
  try{
    const data=await (await fetch('./assets/manifest.json')).json();
    for(const item of data.assets.filter(a=>a.width)){
      const file=item.files.find(f=>f.path.endsWith('.png'));if(!file)continue;
      const image=new Image();
      image.onload=()=>{images[item.id]=image;draw();};image.src='./'+file.path;
    }
  }catch{tell('画像を取得できないため、地図記号で表示します');}
}
function draw(){
  if(terrainSeed!==s.seed){paintTerrain(base.getContext('2d'),s.seed);terrainSeed=s.seed;}
  ctx.drawImage(base,0,0,WIDTH,HEIGHT);
  paintField(ctx,s,preview,{hover,selected,target:dest(s.parties[selected])},images);
  const p=s.parties[selected], key=hover||dest(p);
  const route=key&&p.location&&pathTo(preview,'dawn',p.location,key);
  $('focus').textContent=key?nameOf(key)+'　'+(route?route.length+'手':routeError(s,p,key)):p.title+'の行き先を選択';
}
function center(key){
  const box=canvas.parentElement;
  if(key&&box.scrollWidth>box.clientWidth)box.scrollLeft=sites[key][0]*canvas.clientWidth/WIDTH-box.clientWidth/2;
}
function update(next){
  if(s.result)return;
  try{
    const future=resolvePass(s,next);
    plan=next;preview=future;render();chime([523]);return true;
  }catch(e){tell(e.message);render();return false;}
}
function setOrder(value){
  if(!s.parties[selected].location||s.result)return;
  const orders={...plan.orders,[selected]:value};
  const next={...plan,orders};
  if(value==='operate')delete next.shatter;
  if(update(next)&&value!=='hold'&&value!=='operate')tell(s.parties[selected].title+' → '+nameOf(value)+'　ターン終了で実行');
}
function guide(){
  if(s.result)return resultText();
  if(s.turn===1)return '若葉隊で白銀の塔を目指そう。地図をクリックして進軍先を予約。';
  if(troops(s,'dawn','dusk').length)return '暁都で防衛戦。戦える部隊を集め、城壁を守ろう。';
  if(s.open&&s.cities.mine.ownerId==='dusk')return '敵が鉄嶺を占領中。水門を突破されると次は暁都。';
  if(!known(s,'dawn','狩猟団'))return '文化「狩猟団」を研究中。白銀の塔と鉄嶺を確保しよう。';
  if(s.cleared===0)return '燈火隊を骨笛の祭壇へ。守護者を倒すと地下2層へ進める。';
  if(s.cleared===1)return '水没した参道で青銅の番犬を倒し、潮読みの盃を手に入れよう。';
  if(s.broken)return '参道は永久封鎖。北の峠道で補給線を守ろう。';
  if(!s.open)return preview.open?'開門を予約中。敵の進軍と首都の守備を確認しよう。':'水門機室か大水門に1隊を置くと、地下街道を開通できる。';
  return '参道が開通。敵の進路を見ながら鉄嶺に援軍を送ろう。';
}
function resultText(){
  return (s.result.winner===null?'引き分け':s.result.winner==='dawn'?'黎明王国の勝利':'夕映王国の勝利')+'　／　'+s.result.reason;
}
function score(side){
  const k=s.realms[side];
  return '<div class="'+(side==='dawn'?'ally':'enemy')+'">'+k.name+' <strong>'+k.score+'</strong><small><span class="score-caption">名声　·　</span>首都耐久 '+k.wall+'</small></div>';
}
function squad(p){
  const key=dest(p);
  return '<button data-party="'+p.id+'" aria-pressed="'+(selected===p.id)+'"'+(!p.location?' disabled':'')+'><span class="line">'+
    p.title+'<small>HP '+hp(s,p)+'</small></span>'+meter(hp(s,p),s.units[p.id].maxHp)+'<small>'+
    (!p.location?'再編まで '+p.recover+'手':order(p)==='operate'?'水門操作':key?'→ '+nameOf(key):nameOf(p.location)+' · '+(contested(s,p.location)||living(s,p.location)?'交戦':'待機'))+'</small></button>';
}
function army(){
  const p=s.parties[selected],ready=canOperate(s,p);
  const target=dest(p);
  let out='<div class="line"><h2>行軍命令</h2><small>毎ターン1区間</small></div><div class="squads">'+ours().map(squad).join('')+'</div>';
  if(!p.location)return out+'<p>部隊を首都で再編中です。内政と発展の指示ができます。</p>';
  const where=p.location, path=target&&pathTo(preview,'dawn',where,target);
  const aid=troops(s,where,'dusk');
  const near=aid.length?aid.map(q=>q.title+' HP '+hp(s,q)).join('・'):sites[where][3];
  out+='<div class="detail"><div class="line"><strong>'+p.title+'　'+nameOf(where)+'</strong><small>戦功 '+p.victories+'</small></div>'+
    '<div class="hint">'+allItems[s.units[p.id].typeId].name+'　攻撃 '+power(s,p)+'　'+roleText[p.job][1]+'</div>'+
    '<div class="hint">'+near+'</div></div>';
  out+='<label for="destination">行き先　'+(contested(s,where)?'交戦中は現地で迎撃':path?'最短 '+path.length+'手':'')+'</label><select id="destination"'+(contested(s,where)?' disabled':'')+'>'+
    option('hold',order(p)==='operate'?'水門操作を予約中':(living(s,where)||contested(s,where))?'現地で戦う':'待機・自動回復',!target);
  for(const key of ['tower','mine','altar','pool','sluice','gate','dawn','dusk','cave','pine','west','east','post','ford','farm','bridge']){
    if(key===where)continue;
    const reason=routeError(s,p,key),route=pathTo(preview,'dawn',where,key);
    out+=option(key,nameOf(key)+'　'+(reason?'未開通':(route?.length??'—')+'手'),key===target,!!reason);
  }
  out+='</select><div class="actions">'+button('hold','待機')+button('mine','鉄嶺へ',where==='mine'||!!aid.length)+
    (ready?button('operate',order(p)==='operate'?'操作を取消':s.open?'参道を水没':'参道を開通',false,'primary'):
    button('explore',s.cleared===2?'機室へ':'迷宮へ',!known(s,'dawn','狩猟団')||!!aid.length))+'</div>';
  if(path?.length)out+='<div class="hint">'+[where,...path].map(nameOf).join(' → ')+'</div>';
  if(s.open&&!s.broken)out+='<div class="actions">'+button('shatter',plan.shatter?'永久封鎖を取消':'盃を砕いて永久封鎖')+'</div>';
  if(seals(s,'dawn')>0)out+='<div class="actions">'+button('edict',plan.edict?'王令　'+edicts[plan.edict].name:'王令を選ぶ　王印 '+seals(s,'dawn'))+'</div>';
  return out;
}
function capital(){
  const k=player(), city=s.cities.dawn,policy=plan.policy??city.developmentPolicy, project=plan.project??k.order;
  const r=rates(s,'dawn',policy), stock=k.stockpiles, spec=projects[project];
  return '<div class="line"><h2>暁都　人口 '+city.population+'</h2><small>耐久 '+k.wall+' / '+wallCap(s,'dawn')+'</small></div>'+
    '<div class="census"><span>金貨 '+stock.gold+'</span><span>鉄 '+k.iron+'</span><span>魔力 '+stock.mana+'</span><span>王印 '+seals(s,'dawn')+'</span></div>'+
    '<label for="policy">発展方針</label><select id="policy">'+Object.entries(policies).map(([id,d])=>option(id,d.name,policy===id)).join('')+'</select>'+
    '<div class="census hint">食料＋'+r.food+'　工業＋'+r.production+'　金貨＋'+r.gold+'<br>科学＋'+r.science+'　魔力＋'+(r.mana+chronicleMana(k.chronicle))+'　文化＋'+r.culture+'</div>'+
    '<label for="project">建設　工業力 '+k.work+' / '+spec[1]+'</label><select id="project">'+Object.entries(projects).map(([id,[name,cost]])=>{
      const block=buildBlock(s,'dawn',id);return option(id,name+'　'+cost+(block?' · '+block:''),id===project,block==='完成済み');
    }).join('')+'</select>'+meter(k.work,spec[1])+'<div class="hint">'+spec[2]+'</div>'+
    '<div class="actions">'+button('hire',plan.hire?'急造を取消':'急造＋12　金貨32',stock.gold<32&&plan.edict!=='treasury')+button('edict','王令 '+seals(s,'dawn'),!seals(s,'dawn'))+'</div>'+
    '<div class="note">完成済み　'+([...city.buildings.map(id=>projects[id][0]),...(k.reinforced?['増援']:[])].join('・')||'なし')+'<br>鉄嶺から鉄を運ぶと鍛冶場を建設できます。</div>';
}
function research(){
  const c=player().chronicle;
  let out='<h2>三つの発展系統</h2><p class="hint">完成後は残る目標へ自動で移ります。</p>';
  for(const [track,title] of Object.entries(tracks)){
    const goal=plan.goals?.[track]??c.goals[track],name=goal&&active(c,track,goal);
    const opts=Object.keys(studies).filter(n=>knowledge.get(n).track===track);
    out+='<label for="goal-'+track+'">'+title+'　'+(name?name+' '+(c.pending[name]??0)+' / '+knowledge.get(name).cost:'完了')+'</label>';
    if(name)out+='<select id="goal-'+track+'">'+opts.map(n=>option(n,n,n===goal,c.completed.includes(n))).join('')+'</select>'+
      '<div class="hint">'+studies[goal]+'</div>';
    else out+='<p class="ally">'+opts.join('・')+'</p>';
  }
  return out+'<div class="note">習得　'+(c.completed.join('・')||'なし')+'<br>遺物　'+(s.relics.map(r=>r.name).join('・')||'なし')+'</div>';
}
function render(){
  $('score').innerHTML=score('dawn')+'<div class="date"><strong>'+s.turn+'</strong> / '+lastTurn+'<small>'+levels[s.level]+' <span class="score-caption">戦場 </span>'+s.seed+'</small></div>'+score('dusk');
  $('objective').textContent=guide();
  document.querySelectorAll('[data-tab]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.tab===tab));
  $('orders').innerHTML=tab==='army'?army():tab==='capital'?capital():research();
  const delta=nations.map(side=>preview.realms[side].score-s.realms[side].score);
  const impending=Object.values(preview.parties).filter(p=>p.ownerId==='dusk'&&['gate','dawn'].includes(p.location)).length;
  const fights=Object.keys(sites).filter(key=>contested(preview,key));
  const killed=ours().filter(p=>p.location&&!preview.parties[p.id].location).map(p=>p.title);
  const risk=preview.result?'決着　'+(preview.result.winner==='dawn'?'勝利':preview.result.winner?'敗北':'引き分け'):
    killed.length?killed.join('・')+'が壊滅する見込み':impending?'敵'+impending+'隊が大水門・暁都に到達':
    preview.open?'敵軍も参道を利用可能':fights.length?'交戦　'+fights.map(nameOf).join('・'):'北の峠道を経由';
  $('forecast').innerHTML=s.result?resultText():'<div class="line"><b>次の一手</b><span class="ally">名声 ＋'+delta[0]+'</span><span class="enemy">敵 ＋'+delta[1]+'</span>'+button('compare','詳細')+'</div>'+
    '<p class="'+(impending||killed.length?'enemy':'hint')+'">'+risk+'</p>';
  $('next').textContent=s.result?'戦果を見る':'第'+s.turn+'ターン終了';
  $('clear').disabled=!!s.result||!Object.keys(plan).length;
  $('orders').querySelectorAll('button,select').forEach(el=>{if(s.result)el.disabled=true;});
  $('front').innerHTML='<span>現在　'+(s.open?'<b>参道開通</b>':s.broken?'永久封鎖':'参道水没')+'　鉄嶺と白銀の塔は各＋1 / 手</span>'+
    '<span class="enemy">'+(s.turn<startOfWar(s)?'敵の出陣まで '+(startOfWar(s)-s.turn)+' 手':'夕映軍 '+Object.values(s.parties).filter(p=>p.ownerId==='dusk'&&p.location).length+' 隊が展開')+'</span>'+
    (s.turn===1?button('crisis','開門直前から遊ぶ'):button('enemy','敵情を見る'));
  $('report-title').textContent=s.history.length?'第'+s.history.at(-1).turn+'ターン':'勝利条件';
  $('messages').innerHTML=messages(s.history.length?(s.reports.length?s.reports:['国境に変化なし。']):['敵首都を落とすか、第30ターン終了時に名声で上回る。']);
  draw();
}
function summary(){
  const list=s.history.filter(h=>h.messages.some(m=>/占領|開通|水を抜いた|永久|を獲得|水没/.test(m)));
  return '<h3>'+resultText()+'</h3><p>名声　黎明 '+player().score+'　夕映 '+s.realms.dusk.score+
    '　／　鉄の輸送 '+player().delivered+' 回</p><p>地下 '+s.cleared+' 層を攻略　'+s.relics.map(r=>r.name+'（'+r.party+'）').join('・')+'</p>'+
    '<div class="actions">'+button('new','もう一戦')+button('history','戦記を開く')+'</div>'+
    list.map(h=>'<p><b>第'+h.turn+'ターン</b>　'+h.messages.filter(m=>/占領|開通|水を抜いた|永久|を獲得|水没/.test(m)).join('')+'</p>').join('');
}
function showPanel(id){
  const oper=Object.values(s.parties).find(p=>p.ownerId==='dawn'&&canOperate(s,p));
  const titles={menu:'戦役メニュー',help:'水門の王冠の遊び方',history:'王国の戦記',summary:'戦役の結末',enemy:'夕映王国の動向',edict:'今期の王令',compare:'次の一手の予測',crisis:'第16ターンから開始',new:'新しい戦役'};
  let text='';
  if(id==='menu'){
    text='<p>戦場 '+s.seed+'　'+levels[s.level]+'　／　第'+s.turn+'ターン</p><p>王冠戦・年代記とは別の領域に記録します。確定したターンまでがセーブ対象です。</p>'+
      '<div class="actions">'+button('save','セーブ')+button('load','ロード')+button('resume','自動保存から再開')+'</div>'+
      '<div class="actions">'+button('new','新しい戦役')+button('crisis','第16ターンを試す')+'</div>'+
      '<div class="actions">'+button('export','記録を書き出す')+button('import','記録を読み込む')+'</div><input id="import-file" type="file" accept=".json" hidden>'+
      '<a href="./index.html" class="back">Kingdom 本編へ</a>';
  }else if(id==='new'){
    text='<label>難易度<select id="level">'+Object.entries(levels).map(([key,title])=>option(key,title,s.level===key)).join('')+'</select></label>'+
      '<label>戦場番号（1〜999999）<input type="number" id="seed" min="1" max="999999" value="'+s.seed+'"></label>'+
      '<p>地形の景観と敵の動員時期が変わります。今の自動保存は置き換わります。</p><div class="actions">'+button('begin','第1ターンから開始',false,'primary')+'</div>';
  }else if(id==='crisis'){
    text='<p>夕映王国が鉄嶺と白銀の塔を占領しました。燈火隊は地下の水門機室、白盾隊と青銅隊は暁都にいます。</p>'+
      '<p>燈火隊で「参道を開通」を選び、2隊に鉄嶺への進軍を指示してみましょう。次の一手の詳細で、開閉による違いを比べられます。</p>'+
      '<p class="hint">国王・戦場117。第1ターンから通常の命令を実行して再現します。現在の自動保存は置き換わります。</p>'+
      '<div class="actions">'+button('preset','第16ターンから開始',false,'primary')+'</div>';
  }else if(id==='help'){
    text='<h3>首都を守り、名声を競う</h3><p>敵首都の耐久を0にすると即勝利。両都が残れば30ターン終了時の名声で決まり、同点は引き分けです。鉄嶺と白銀の塔は占領中、各ターン＋1。交戦中は得点できません。</p>'+
      '<h3>最初の命令</h3><p>若葉隊で白銀の塔を選択。選択した隊は毎ターン1区間ずつ自動で進みます。別の部隊を選んでも命令は残ります。待機で行軍を中止。「指示を戻す」で今期の変更を一括解除。矢印は今期の移動予測です。</p>'+
      '<h3>地下へ向かう</h3><p>内政を文化にすると「狩猟団」を最短3ターンで習得。燈火隊を骨笛の祭壇に送り、自動戦闘で守護者を倒したら水没した参道へ。複数隊で同時に潜れます。各階で遺物と名声＋3、骨笛で科学＋8を獲得します。</p>'+
      '<h3>開門と封鎖</h3><p>青銅の番犬を倒したら水門機室または大水門に1隊を配置。操作した隊はその場に残ります。開閉は全軍の移動前に反映。水没時は東側のみ通行止め。敵が大水門を占拠すると通常の操作はできません。潮読みの盃を砕けば、一度だけ永久封鎖できます。</p>'+
      '<h3>補給線と戦闘</h3><p>鉄嶺から3ターンごとに鉄を発送。敵領や敵のいる道を避けて1区間ずつ進み、首都到着で鉄1・名声2・金貨4。道がない時は待機し、敵に追いつかれると消失します。</p>'+
      '<p>両軍は同時に移動し、同じ地点で攻撃し合います。交戦中は移動できません。敵とすれ違うと奇数ターンは夕映軍、偶数ターンは黎明軍が先に進みます。壊滅した部隊は3ターン後に首都で再編。待機中は首都で32、占領拠点で12回復します。</p>'+
      '<h3>内政・発展</h3><p>内政では建設と発展方針、発展では研究・魔力・文化を変更できます。王印は第4ターンから5ターンごとに1つ支給。メニューで記録を書き出せます。</p>';
  }else if(id==='history'){
    text=s.history.slice().reverse().map(h=>'<div class="record"><b>第'+h.turn+'ターン　名声 '+h.scores.join(' 対 ')+'</b>'+messages(h.messages.length?h.messages:['国境に変化なし。'])+'</div>').join('')||'まだターンが終了していません。';
  }else if(id==='summary')text=summary();
  else if(id==='edict'){
    text='<p>王印 '+seals(s,'dawn')+' 個。今期の開始時に1回発令できます。</p>'+
      Object.entries(edicts).map(([key,v])=>'<div class="note">'+button('use-'+key,v.name,false,plan.edict===key?'active':'')+'　'+v.description+'</div>').join('')+
      '<div class="actions">'+button('cancel-edict','王令を取り消す')+'</div>';
  }else if(id==='enemy'){
    text='<p>出陣は第'+startOfWar(s)+'ターン。敵も鉄嶺の確保を重視し、水門の状態と防衛隊の配置を見て進路を変えます。</p>'+
      Object.values(s.parties).filter(p=>p.ownerId==='dusk').map(p=>'<div class="note">'+p.title+'　'+roleText[p.job][0]+'　HP '+hp(s,p)+'<br>'+
        (p.location?nameOf(p.location)+' → '+(preview.parties[p.id].location?nameOf(preview.parties[p.id].location):'壊滅'):'あと'+p.recover+'手で再編')+'</div>').join('');
  }else if(id==='compare'){
    const k=preview.realms.dawn;
    text='<p>第'+s.turn+'ターンの確定前予測。現在の命令と同じルールで計算しています。</p>';
    if(oper && !plan.shatter){
      const alt=structuredClone(plan);delete alt.shatter;
      alt.orders={...alt.orders};
      const current=Object.keys(alt.orders).find(key=>alt.orders[key]==='operate');
      if(current)alt.orders[current]='hold';
      else alt.orders[oper.id]='operate';
      const other=resolvePass(s,alt);
      for(const item of [preview,other]){
        text+='<div class="note"><b>'+(item===preview?'現在の命令':'操作を変更')+'　'+(item.open?'開通':'水没')+'</b><div>暁都〜鉄嶺 '+(item.open?2:6)+'手　大水門に味方 '+troops(item,'gate','dawn').length+' 隊・敵 '+troops(item,'gate','dusk').length+' 隊</div></div>';
      }
    }
    text+='<h3>部隊の位置と残りHP</h3>'+Object.values(s.parties).filter(p=>p.location).map(p=>{
      const q=preview.parties[p.id];
      return '<div class="line"><span class="'+(p.ownerId==='dawn'?'ally':'enemy')+'">'+p.title+'</span><span>'+nameOf(p.location)+' → '+(q.location?nameOf(q.location):'壊滅')+'</span><span>HP '+hp(preview,q)+'</span></div>';
    }).join('')+'<h3>決算</h3><p>名声 '+k.score+' 対 '+preview.realms.dusk.score+'　首都耐久 '+k.wall+'　金貨 '+k.stockpiles.gold+'</p>'+messages(preview.reports);
  }
  panel=id;$('sheet-title').textContent=titles[id];$('content').innerHTML=text;
  if(!$('sheet').open)$('sheet').showModal();
  $('sheet').scrollTop=0;
}
function closePanel(){panel=null;$('sheet').close();}
function autoSave(){
  try{localStorage.setItem(autoKey,packPass(s));}
  catch{tell('自動保存できません。メニューから記録を書き出せます。');}
}
function replaceGame(value,focus='b'){
  s=value;$('toast').hidden=true;tab='army';plan={};hover=null;
  selected=s.parties[focus]?.location?focus:ours().find(p=>p.location)?.id??'a';
  preview=s.result?s:resolvePass(s);closePanel();render();center(s.parties[selected].location);autoSave();
  if(s.result)showPanel('summary');
}
function finish(){
  if(s.result){showPanel('summary');return;}
  $('toast').hidden=true;clearTimeout(toastTimer);
  const old=s;
  s=resolvePass(s,plan);plan={};preview=s.result?s:resolvePass(s);
  if(!s.parties[selected].location)selected=ours().find(p=>p.location)?.id??'a';
  hover=null;render();autoSave();
  if(old.open!==s.open)chime(s.open?[294,440,587,880]:[440,330,220]);
  else if(s.result)chime([330,392,494,659]);
  else chime(s.reports.some(m=>m.includes('交戦'))?[147,110]:[294,440]);
  if(s.result)showPanel('summary');
}
function dispatch(action){
  if(['new','history','crisis','compare','enemy','edict'].includes(action)){showPanel(action);return;}
  if(action==='begin'){replaceGame(createPass($('level').value,$('seed').valueAsNumber));return;}
  if(action==='preset'){replaceGame(opening(),'a');return;}
  if(action==='save'){localStorage.setItem(manualKey,packPass(s));closePanel();tell('戦役を保存しました');return;}
  if(action==='resume'||action==='load'){
    const raw=localStorage.getItem(action==='load'?manualKey:autoKey);
    if(!raw)throw Error('この戦役の保存記録はありません');
    replaceGame(restorePass(raw));return;
  }
  if(action==='export'){
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob([packPass(s)],{type:'application/json'}));
    a.download='Kingdom-Pass-T'+s.turn+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);return;
  }
  if(action==='import'){$('import-file').click();return;}
  if(action==='mine'||action==='hold')setOrder(action);
  if(action==='explore')setOrder(['altar','pool','sluice'][s.cleared]);
  if(action==='operate'){
    if(order(s.parties[selected])==='operate')setOrder('hold');
    else {
      const orders={...plan.orders};
      for(const key of Object.keys(orders))if(orders[key]==='operate')orders[key]='hold';
      const next={...plan,orders:{...orders,[selected]:'operate'}};
      delete next.shatter;update(next);
    }
  }
  if(action==='hire'||action==='shatter'){
    const next=structuredClone(plan);
    if(next[action])delete next[action];
    else {
      next[action]=true;
      if(action==='shatter')for(const key of Object.keys(next.orders??{}))if(next.orders[key]==='operate')next.orders[key]='hold';
    }
    update(next);
  }
  if(action.startsWith('use-')||action==='cancel-edict'){
    closePanel();
    const next={...plan,edict:action==='cancel-edict'?null:action.slice(4)};
    if(next.edict!=='treasury'&&player().stockpiles.gold<32)delete next.hire;
    update(next);
  }
}
function reportError(error){
  const msg=error.name==='SyntaxError'?'記録を読み込めません。ファイル形式を確認してください。':error.message;
  if($('sheet').open){
    const alert=document.createElement('p');alert.className='enemy';alert.setAttribute('role','alert');alert.textContent=msg;$('content').prepend(alert);
  }else tell(msg);
}
document.addEventListener('click',e=>{
  const b=e.target.closest('button');
  if(!b||b.disabled)return;
  try{
    const {party,tab:section,panel:page,act}=b.dataset;
    if(b.dataset.pan){center(b.dataset.pan);return;}
    if(page)showPanel(page);
    else if(party){selected=party;hover=null;render();center(s.parties[party].location);}
    else if(section){tab=section;render();}
    else if(act)dispatch(act);
    else if(b.id==='next')finish();
    else if(b.id==='dismiss')closePanel();
    else if(b.id==='clear')update({});
    else if(b.id==='sound'){
      sound=!sound;
      b.setAttribute('aria-pressed',String(sound));b.textContent=sound?'音声 ON':'音声 OFF';
      if(sound)chime([294,440,587]);
    }
  }catch(error){reportError(error);}
});
document.addEventListener('change',async e=>{
  try{
    const el=e.target;
    if(el.id==='destination')setOrder(el.value);
    if(['policy','project'].includes(el.id))update({...plan,[el.id]:el.value});
    if(el.id.startsWith('goal-'))update({...plan,goals:{...plan.goals,[el.id.slice(-1)]:el.value}});
    if(el.id==='import-file'&&el.files[0]){
      const file=el.files[0];
      if(file.size>64000)throw Error('戦役の記録が大きすぎます');
      const game=restorePass(await file.text());
      if(panel==='menu'&&$('sheet').open)replaceGame(game);
    }
  }catch(error){reportError(error);}
});
function pointed(e){
  const r=canvas.getBoundingClientRect();
  return hitSite((e.clientX-r.left)*WIDTH/r.width,(e.clientY-r.top)*HEIGHT/r.height);
}
canvas.addEventListener('pointermove',e=>{
  const next=pointed(e);
  if(hover!==next){hover=next;draw();}
});
canvas.addEventListener('pointerleave',()=>{hover=null;draw();});
canvas.addEventListener('click',e=>{
  const key=pointed(e);
  if(!key||s.result)return;
  const p=s.parties[selected];
  if(contested(s,p.location)&&key!==p.location){tell('交戦中は移動できません');return;}
  if(key===p.location)setOrder('hold');
  else setOrder(key);
});
canvas.addEventListener('contextmenu',e=>{e.preventDefault();setOrder('hold');});
$('sheet').addEventListener('close',()=>{if(!$('sheet').open)panel=null;});
preview=resolvePass(s);render();void art();
