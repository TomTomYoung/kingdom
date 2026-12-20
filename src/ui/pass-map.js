import { SeededRng } from '../core/rng.js';
import { edges, sites, nameOf, troops, living, edgeOpen, hp, pathTo } from '../campaign/pass-world.js';

export const WIDTH=1080;
export const HEIGHT=652;
const font='"Yu Gothic UI","Hiragino Kaku Gothic ProN","Noto Sans CJK JP",sans-serif';
const colors={dawn:'#76f1ce',dusk:'#ff9884',neutral:'#eed59d'};
const ink='#0b1b20';
function pen(ctx) {
  function poly(points,fill,line,width=1) {
    ctx.beginPath();points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));
    if(fill){ctx.closePath();ctx.fillStyle=fill;ctx.fill();}
    if(line){ctx.lineWidth=width;ctx.strokeStyle=line;ctx.stroke();}
  }
  function circle(x,y,r,fill,line,w=1){
    ctx.beginPath();ctx.arc(x,y,r,0,2*Math.PI);
    if(fill){ctx.fillStyle=fill;ctx.fill();}
    if(line){ctx.strokeStyle=line;ctx.lineWidth=w;ctx.stroke();}
  }
  function label(value,x,y,size=16,tone='#fff2cd',align='center',family=font){
    ctx.fillStyle=tone;ctx.font='bold '+size+'px '+family;ctx.textAlign=align;
    ctx.textBaseline='middle';ctx.fillText(value,x,y);
  }
  function rect(x,y,w,h,bg,line,r=5){
    ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fillStyle=bg;ctx.fill();
    if(line){ctx.strokeStyle=line;ctx.lineWidth=1.4;ctx.stroke();}
  }
  return {circle,poly,label,rect};
}

// The relief never changes with a draft order. Cache it at display resolution.
export function paintTerrain(ctx,seed) {
  const rng=new SeededRng((seed*337)^723541),rand=()=>rng.next();
  const {circle,poly,label}=pen(ctx);
  ctx.save();
  const base=ctx.createLinearGradient(0,0,0,HEIGHT);
  for(const [t,c] of [[0,'#324e43'],[.36,'#51775b'],[.64,'#364d3f'],[.7,'#172329'],[1,'#0b151f']])base.addColorStop(t,c);
  ctx.fillStyle=base;ctx.fillRect(0,0,WIDTH,HEIGHT);
  const cell=26;
  for(let j=0;j<13;j++)for(let i=-1;i<26;i++){
    const x=cell*Math.sqrt(3)*(i+(j%2)*.5), y=j*cell*1.5;
    const sandy=x>840||x<210&&y>250;
    const fill=(sandy?['#b3934852','#d6b76746','#c8955052']:['#5b8d694a','#8aa35040','#244e444c'])[rng.integer(3)];
    poly(Array.from({length:6},(_,n)=>[x+cell*Math.sin(Math.PI*n/3),y+cell*Math.cos(Math.PI*n/3)]),fill,'#16372530');
  }
  // Water and banks.
  const stream=[[816,-8],[853,37],[848,82],[800,142],[811,194],[822,221],[818,257],[855,316],[852,356],[827,401],[845,470]];
  ctx.lineJoin=ctx.lineCap='round';
  for(const [w,c] of [[32,'#293d34'],[26,'#83966d'],[22,'#284c51'],[17,'#348898'],[9,'#67b1ab']])poly(stream,null,c,w);
  for(let i=0;i<1750;i++){
    const x=rand()*WIDTH,y=rand()*435;
    if(Math.abs(x-830)<46)continue;
    poly([[x-4,y],[x+5,y],[x+9,y-2]],null,rand()>.5?'#e1d69338':'#233a2d50',1+rand()*2);
  }
  function pine(x,y,h){
    const c=rand()>.5?'#284e42':'#20443c';
    circle(x+2,y,h*.27,'#132b2770');
    ctx.fillStyle='#4c4332';ctx.fillRect(x-1,y-6,2,7);
    for(let t=0;t<2;t++){
      const top=y-(.75+t*.25)*h,w=h*(.34-.075*t),end=y-(.13+t*.29)*h;
      poly([[x,top],[x-w,end],[x+w,end]],c,'#162f25ae',.7);
      poly([[x,top],[x-w,end],[x-w*.21,end-1]],t?'#80a364':'#54794d');
    }
  }
  for(const [cx,cy,rx,ry,count] of [[58,72,116,123,230],[215,259,92,48,85],[230,395,160,54,136],
    [705,36,130,61,140],[757,374,91,81,112],[1025,377,132,72,145],[950,60,84,45,45]]){
    const trees=[];
    for(let i=0;i<count;i++){
      const a=rand()*6.283,r=Math.sqrt(rand());
      trees.push([cx+rx*r*Math.cos(a),cy+ry*r*Math.sin(a),10+rand()*20]);
    }
    trees.sort((a,b)=>a[1]-b[1]).forEach(t=>pine(...t));
  }
  function peak(x,y,h){
    const apex=[x-4,y-h],left=[x-h*.72,y],right=[x+h*.76,y+3];
    const ridge=[x-h*.15,y-h*.55];
    poly([left,apex,right,[x+6,y+10]],'#495b55','#263e39',2);
    poly([left,apex,ridge,[x-h*.29,y-h*.27],[x-4,y+5]],'#929981');
    poly([apex,ridge,[x+6,y-h*.24],[x+h*.51,y+1]],'#64736d');
    poly([apex,[x-h*.34,y-h*.57],[x-h*.15,y-h*.67],[x-7,y-h*.52],[x+h*.02,y-h*.7],[x+h*.24,y-h*.55]],'#e4e5cf');
    poly([apex,[x+5,y-h*.73],[x+h*.27,y-h*.55]],'#a6c1bc');
    poly([[x-h*.39,y-3],[x-h*.18,y-h*.36],[x-h*.22,y-6]],'#747e69');
  }
  for(let j=0;j<7;j++){
    const center=427+Math.sin(j*1.2)*30;
    for(let i=-2;i<=2;i++)peak(center+i*64+rand()*24,170+j*45+rand()*22,
      (i===0?102:60)+rand()*38-Math.abs(i)*10);
  }
  // A cross-section of the two floors, with wet limestone and fluorite.
  const lip=Array.from({length:40},(_,i)=>[i*29,420+rand()*18+Math.sin(i*.6)*6]);
  poly([[-5,440],...lip,[1100,690],[-5,690]],'#172529');
  for(let i=0;i<80;i++){
    const x=i*15,y=429+rand()*15;
    poly([[x-28,y],[x,y+22+rand()*53],[x+17,y-5]],rand()>.5?'#29393a':'#202f32');
    poly([[x,HEIGHT+5],[x+rand()*17,HEIGHT-17-rand()*40],[x+35,HEIGHT+5]],'#213539');
  }
  for(const [x,y,color] of [[180,539,'#21878488'],[613,540,'#255d8380'],[757,504,'#30688577']]){
    const g=ctx.createRadialGradient(x,y,4,x,y,165);g.addColorStop(0,color);g.addColorStop(1,'#14202900');
    ctx.fillStyle=g;ctx.fillRect(x-180,y-180,360,360);
  }
  for(let i=0;i<61;i++){
    const x=rand()*790,y=470+rand()*180,h=4+rand()*15;
    poly([[x-3,y],[x+2,y-h],[x+5,y]],x<380?'#6cd7b380':'#74b2e175');
  }
  const shade=ctx.createRadialGradient(532,296,264,530,302,638);
  shade.addColorStop(0,'#040d1100');shade.addColorStop(1,'#03131187');
  ctx.fillStyle=shade;ctx.fillRect(0,0,WIDTH,HEIGHT);
  
  label('B1　蛍石の洞窟',174,457,18,'#9cead5','left');
  label('B2　水没した参道',460,457,18,'#9dd6ff','left');
  ctx.restore();
}

export function hitSite(x,y){
  return Object.keys(sites).find(k=>{
    const [a,b]=sites[k];return Math.abs(x-a)<49 && y>b-51 && y<b+58;
  });
}
export function paintField(ctx,s,preview,view,images={}) {
  const {poly,circle,label,rect}=pen(ctx);
  const {hover,selected,target}=view;
  const p=s.parties[selected], goal=hover||target;
  ctx.save();ctx.imageSmoothingEnabled=false;ctx.lineCap=ctx.lineJoin='round';
  for(const [a,b,line] of edges){
    const valid=edgeOpen(preview,[a,b,line],'dawn');
    const pts=[sites[a],sites[b]];
    poly(pts,null,'#10201fc9',line===1?19:12);
    if(line===1&&!valid){
      poly(pts,null,'#24657b',14);ctx.setLineDash([11,9]);poly(pts,null,'#6ec8da',3);ctx.setLineDash([]);
    } else {
      poly(pts,null,line===2?'#39545a':'#90754f',8);
      ctx.setLineDash([5,5]);poly(pts,null,valid?(line===2?'#93d4cf':'#f1d590'):'#52686a',3);ctx.setLineDash([]);
    }
  }
  rect(359,158,134,32,'#132326af');label('北の峠道',426,175,17,'#fff2cd');
  const route=goal&&p?.location&&pathTo(preview,'dawn',p.location,goal);
  if(route?.length) {
    const pts=[p.location,...route].map(key=>sites[key]);
    poly(pts,null,'#102821',9);poly(pts,null,'#ffe59a',5);
  }
  for(const unit of Object.values(s.parties)){
    const to=s===preview?null:preview.arrivals?.[unit.id];
    if(!to||!unit.location||to===unit.location)continue;
    const [x,y]=sites[unit.location],[a,b]=sites[to];
    const d=Math.hypot(a-x,b-y),u=(a-x)/d,v=(b-y)/d;
    const point=(t,r)=>[x+(a-x)*t+v*r,y+(b-y)*t-u*r];
    const c=colors[unit.ownerId];
    poly([point(.22,0),point(.56,0)],null,'#0d2624',9);
    poly([point(.22,0),point(.56,0)],null,c,5);
    poly([point(.54,10),point(.54+17/d,0),point(.54,-10)],c,'#132c2a',1.5);
  }
  const icon={dawn:'building-city',dusk:'building-city',mine:'building-workshop',tower:'building-monument',
    pine:'building-walls',post:'building-walls',farm:'building-granary',cave:'icon-spring',pool:'icon-spring',
    gate:'icon-gate',sluice:'icon-gate',altar:'icon-seal'};
  const sprite=(id,x,y,sz)=>{
    const im=images[id];if(!im?.width)return false;
    ctx.drawImage(im,Math.round(x-sz/2),Math.round(y-sz/2),sz,sz);return true;
  };
  for(const [key,[x,y,name]] of Object.entries(sites)){
    const side=s.cities[key]?.ownerId, c=colors[side||'neutral'],isHere=p?.location===key;
    const important=!!icon[key],r=important?26:13;
    if(isHere||key===goal)circle(x,y,r+7,'#fadc6d3d',key===goal?'#ffdf86':colors.dawn,3);
    circle(x,y,r+2,'#0f2223','#102328',2);
    circle(x,y,r,side==='dawn'?'#1c5046':side==='dusk'?'#653237':'#303e3a',c,2);
    if(!sprite(icon[key],x,y-2,important?45:22))circle(x,y,6,c);
    const friendly=troops(s,key,'dawn'),enemies=troops(s,key,'dusk');
    for(const [n,group] of [[0,friendly],[1,enemies]])if(group.length){
      const pos=x+(friendly.length&&enemies.length?(n?26:-26):0),top=y-r-14;
      const color=colors[group[0].ownerId];
      rect(pos-24,top-13,48,24,ink,color,5);
      sprite(group[0].job==='bow'?'unit-archer':'unit-warrior',pos-10,top-2,27);
      label(group.length,pos+10,top,18,color);
    }
    const title=name+(living(s,key)?' '+s.monsters[key]:'');
    const w=Math.max(59,title.length*17+14);
    rect(x-w/2,y+r+5,w,26,'#0a1b20ed',key===goal?'#ffda80':null);
    label(title,x,y+r+18,16,living(s,key)?'#ffb89c':c);
    if(s.wagons.some(w=>w.at===key)){
      const n=s.wagons.filter(w=>w.at===key).length;
      rect(x+r-4,y-10,42,21,'#ebce96','#2a3730');
      label('鉄'+n,x+r+17,y+1,14,ink);
    }
  }
  rect(307,371,216,34,'#0d2227ed',preview.open?'#efcd78':'#71b8c9');
  label((s.open!==preview.open?'予測　':'')+(preview.open?'開通　両軍 2手':preview.broken?'永久封鎖　北道 6手':'水没　北道 6手'),415,389,17,preview.open?'#ffe393':'#a4dff9');
  const boxX=858;
  rect(boxX,449,202,180,'#0c1a20c9','#486164',8);
  label('輸送状況',boxX+18,473,17,'#e7d7b0','left');
  let lineY=502;
  for(const side of ['dawn','dusk']){
    const wagons=s.wagons.filter(w=>w.owner===side);
    const blocked=wagons.filter(w=>!pathTo(s,side,w.at,side,true)).length;
    label((side==='dawn'?'黎明':'夕映')+'　輸送中 '+wagons.length+'　着 '+s.realms[side].delivered,boxX+16,lineY,15,colors[side],'left');
    label(blocked?'足止め '+blocked+' 隊':wagons.length?wagons.map(w=>nameOf(w.at)).slice(0,3).join('・'):'輸送隊なし',boxX+16,lineY+23,14,'#bbc7be','left');
    lineY+=59;
  }
  ctx.restore();
}
