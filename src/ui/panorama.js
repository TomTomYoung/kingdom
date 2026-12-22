import { transported } from '../core/naval-data.js';
import { drawWater } from './water-art.js';
// A cartographic layer. Every landscape is determined by the map's own
// immutable terrain; the simulation and its random stream are never touched.
import {Hex} from '../world/hex.js';
import {hexPosition,visibleTiles} from './map-camera.js';
import {districtAt,isEntrance} from '../core/chronicle.js';
import {unitSprite} from './unit-art.js';
import {flagColor} from './atlas.js';
import {siteName} from '../systems/realms.js';
import {inWaste} from '../systems/frontier.js';
import {frontierMarks} from './frontier-map.js';
const earth={
 snow:['#d1e8f4','#fffefe','#8aaac5'], tundra:['#a3b597','#dfdeaf','#687f78'],
 desert:['#efba67','#ffdf91','#be713c'],
 grass:['#91b55e','#c4d472','#628e57'], meadow:['#c9bb57','#ffe08a','#9eac4c'],
 scrub:['#bbaa63','#e2c276','#988b56'], broadleaf:['#679659','#a6be5a','#376d4f'],
 conifer:['#4c8164','#85ae72','#295c53'],mixed:['#5c925d','#8fb958','#2b6c54'],
 reed:['#63a991','#a0cc85','#318389'],bare:['#b2a581','#ddbe91','#968b72']
};
const woods={
 spruce:['#183f44','#265f55','#398367','#76af70','#b5d983'],
 leaf:['#204e3b','#368145','#68a338','#99c642','#d7e675'],
 gold:['#643c2b','#b15d25','#dc912e','#f3c445','#ffea7b'],
 autumn:['#573e30','#a34a2b','#db692a','#f19734','#ffd46a'],
 ash:['#2e223d','#463150','#723655','#af4853','#ec925e']
};
const tau=2*Math.PI;
function random(seed) {
 let s=seed|0;
 return () => { s=(Math.imul(1664525,s)+1013904223)|0;return (s>>>0)/4294967296 };
}
const seed=t=>(Math.imul(t.q+943,129763)^Math.imul(t.r+163,273233)^0xa356d72)>>>0;
const dot=(c,col,x,y,rx,ry=rx,angle=0)=>{c.fillStyle=col;c.beginPath();c.ellipse(x,y,rx,ry,angle,0,tau);c.fill()};
function line(c,col,w,...a){
 c.strokeStyle=col;c.lineWidth=w;c.beginPath();c.moveTo(a[0],a[1]);
 for(let i=2;i<a.length;i+=2)c.lineTo(a[i],a[i+1]);c.stroke();
}
function poly(c,col,...a){
 c.fillStyle=col;c.beginPath();c.moveTo(a[0],a[1]);
 for(let i=2;i<a.length;i+=2)c.lineTo(a[i],a[i+1]);c.closePath();c.fill();
}
function grad(c,x,y,u,v,colors){
 const g=c.createLinearGradient(x,y,u,v);colors.forEach((color,i)=>g.addColorStop(i/(colors.length-1),color));return g;
}
function glow(c,x,y,r,col){
 const g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,col);g.addColorStop(1,col.slice(0,7)+'00');dot(c,g,x,y,r);
}
function tree(c,x,y,h,type,rand){
 c.save();c.translate(x,y);c.scale(h/16,h/16);const [deep,shade,mid,lite,tip]=woods[type];
 dot(c,'#18392d54',3,0,7,2.6,.19);
 dot(c,'#12242850',1,0,4,1.2);
 line(c,'#4d3828',1.55,0,0,0,-9);line(c,'#ba8b49',.44,-.42,-.3,-.42,-7);
 if(type==='spruce'||type==='ash'){
  for(let i=0;i<4;i++){
   let w=6-i*1.14, b=-2.5-i*3.05, top=b-7.2;
   poly(c,deep,-w,b,0,top-1,w,b,w*.36,b+.2,w*.58,b+1,0,b+.5,-w*.53,b+1,-w*.39,b-.4);
   poly(c,shade,-w,b,0,top, w-.4,b-.65,w*.15,b-1.35,0,b-.3,-w*.4,b-1.1);
   poly(c,i>1?lite:mid,-w+.25,b-.5,0,top-.65,0,b-2.8,-w*.4,b-1.4,-w*.22,b-3);
   line(c,i===3?tip:lite,.6,-w*.67,b-2,-w*.3,b-4.7);
  }
 }else{
  dot(c,deep,0,-8,6.7,4.8);dot(c,shade,1,-10,6.6,6);
  for(let i=0;i<8;i++){
   let a=(i/8)*tau,b=3.8+rand(),xx=Math.cos(a)*b,yy=Math.sin(a)*b*.85-10;
   dot(c,deep,xx+.3,yy+.8,2.75);dot(c,xx+yy<-8?mid:shade,xx,yy,2.7);
  }
  dot(c,mid,-1.3,-11,5.7,4.5);
  for(let i=0;i<14;i++){
   const px=rand()*9-6,py=-15+Math.abs(px+2)*.55+rand()*4.2;
   dot(c,i%4===0?tip:lite,px,py,1+rand(),.7+rand());
  }
  for(let i=0;i<9;i++)dot(c,mid,rand()*9-3,-6-rand()*4,.85,.65);
 }
 c.restore();
}
const foliage=new Map();
function woodcut(c,x,y,height,type,rand) {
 const variant=Math.floor(rand()*9), k=type+variant;
 let stamp=foliage.get(k);
 if(!stamp){
  stamp=document.createElement('canvas');stamp.width=58;stamp.height=72;
  const pen=stamp.getContext('2d');pen.translate(27,60);pen.scale(3,3);
  tree(pen,0,0,16,type,random(variant*3333+36));foliage.set(k,stamp)
 }
 const d=height/48;
 c.drawImage(stamp,x-27*d,y-60*d,58*d,72*d)
}
function summit(c,x,y,w,h,rand,ash=false){
 c.save();c.translate(x,y);c.scale(w/23,h/36);
 const colors=ash?['#251b32','#433249','#664562','#a34a54','#ff9b54']:['#344657','#526172','#77858b','#afaea1','#e8d9b0'];
 const [ink,dark,mid,light,edge]=colors;
 dot(c,'#28393350',5,0,24,5);
 poly(c,ink,-25,0,-17,-11,-13,-19,-10,-19,0,-37,7,-26,10,-24,13,-15,17,-13,24,0,6,3,-3,1,-12,4);
 poly(c,mid,-24,0,-13,-18,-10,-18,0,-36,2,-19,0,-16,3,-8,0,-1,-12,3,-8,-5,-17,-1);
 poly(c,dark,0,-36,7,-24,9,-23,13,-14,17,-12,22,0,8,2,-1,-1,1,-8,-3,-14,1,-23);
 poly(c,light,-22,-1,-14,-17,-11,-17,0,-36,-3,-22,-7,-15,-9,-7,-11,-10);
 poly(c,edge,-19,-6,-13,-17,-11,-17,-8,-22,-12,-12,-13,-14);
 poly(c,mid,5,-24,8,-19,9,-12,15,-5,9,-8,6,-16);
 poly(c,light,-7,-2,-5,-12,-2,-16,-2,-11);
 poly(c,ink,7,0,2,-14,6,-7,9,-8,12,-1);
 const ice=ash?'#f97642':'#fff8da';
 poly(c,ice,-10,-17,0,-36,5,-28,7,-21,1,-26,-2,-20,-3,-25);
 poly(c,ash?'#d54c38':'#b6ced6',0,-36,6,-26,9,-23,10,-18,5,-23,4,-21,1,-27);
 line(c,ice,.64,-11,-14,-6,-20,-4,-18,-2,-21);
 for(let i=0;i<19;i++){const u=rand()*35-18;dot(c,i%3?dark:light,u,rand()*3,1+rand()*2,.6+rand());}
 c.restore();
}
function pool(c,rand) {
 const p=new Path2D('M-25 1 Q-26 -8 -18 -8 Q-9 -9 -12 -16 C-5 -28 25 -20 21 -6 C16 3 30 4 23 10 C14 18 4 25 -4 17 Q-8 13 -19 12 Q-31 10 -25 1Z');
 c.strokeStyle='#c0cf7f';c.lineWidth=4;c.stroke(p);c.strokeStyle='#326967';c.lineWidth=2;c.stroke(p);
 c.fillStyle=grad(c,0,-18,0,18,['#347d87','#4fbabc','#90d7be']);c.fill(p);
 c.save();c.clip(p);
 for(let i=0;i<44;i++){
  let x=rand()*46-25,y=rand()*36-18;
  line(c,i%3?'#e3ffda90':'#35687754',rand()*.7+.25,x,y,x+rand()*9,y);
  if(i%5===0){dot(c,'#39794b',x,y,2.4,1.2);dot(c,'#a8c95e',x-.4,y-.65,1.9,.8);if(i%2===0)dot(c,'#fff0db',x-.5,y-1.5,.86);}
 }
 c.restore();
 for(let j=0;j<9;j++){
  const a=rand()*tau, u=Math.cos(a)*25,v=Math.sin(a)*19;
  for(let i=0;i<7;i++){const x=u+rand()*6-3,h=rand()*5+2;line(c,i%3?'#446e37':'#b6bd53',.85,x,v,x+rand()*2-1,v-h);if(i%3===0)line(c,'#9a562d',1,x,v-h,x,v-h-2)}
 }
}
function crystal(c,x,y,palette,scale=1){
 c.save();c.translate(x,y);c.scale(scale,scale);
 const [dark,mid,light]=palette;
 dot(c,'#24323991',1,0,9,3);
 for(let i of [-1,1,0]){
  c.save();c.translate(i*4,0);c.rotate(i*.45);if(i)c.scale(.72,.7);
  poly(c,dark,-3.8,-1,-4,-9,0,-16,4,-10,3,-1,0,1);
  poly(c,mid,-3,-2,-3,-9,0,-14,2,-8,0,0);
  poly(c,light,-3,-9,0,-14,.8,-8,-1,-3);
  line(c,'#fffedb',.65,-2.6,-8,0,-14,2,-9); c.restore();
 }
 c.restore();
}
function minerals(c,l,rand){
 if(l.ley){
  const x=l.deposit?-12:0;glow(c,x,0,18,'#3aeaffcd');
  poly(c,'#167c98',x,-13,x+5,-2,x,8,x-5,-2);poly(c,'#4ef1fa',x,-11,x+4,-2,x,6,x-4,-2);line(c,'#f5ffff',1,x,-9,x,-1,x-1,2);
  line(c,'#fffad5',.9,x-8,-5,x-4,-5,x-6,-5,x-6,-7,x-6,-3);
 }
 if(!l.deposit)return;
 let x=l.ley?10:0;
 if(l.deposit==='crystal'||l.deposit==='gem'){
  crystal(c,x,6,l.deposit==='gem'?['#791e46','#ef4864','#ffcf96']:['#43297f','#9564e4','#eddeff'],.9);
 }else if(l.deposit==='fossil'){
  c.save(); c.translate(x,0);dot(c,'#6c4c37',0,0,6.3);c.beginPath();
  for(let a=0;a<14;a+=.2)c.lineTo(Math.cos(a)*a*.41,Math.sin(a)*a*.41);
  c.strokeStyle='#ffe1a4';c.lineWidth=1.5;c.stroke();c.restore();
 }else{
  const hue=l.deposit==='copper'?['#814431','#cf6b32','#ffc774']:['#354554','#667283','#ccdbe1'];
  for(let j=0;j<4;j++){
   const u=x-7+j*4,v=4-(j%2)*3,h=4+rand()*3;
   poly(c,hue[0],u-4,v,u-2,v-h,u+2,v-h-2,u+5,v-1,u,v+1);
   poly(c,hue[1],u-4,v,u-2,v-h,u+2,v-h-2,u+1,v-3);
   line(c,hue[2],1,u-3,v-h+2,u-1,v-h,u+2,v-h-1);
  }
 }
}
const ground=l=>earth[l.climate??l.vegetation];
function windswept(c,climate,rand) {
 const sand=climate==='desert';
 for(let j=0;j<3;j++){
  const x=rand()*18-9, y=(j-1)*15+rand()*4;
  c.save();c.translate(x,y);c.rotate(-.18+rand()*.28);
  const h=(sand?7:3)+rand()*4, w=13+rand()*10;
  c.fillStyle=grad(c,0,-h,2,4,sand?['#ffdf94','#f2b45b','#e9aa55']:['#ffffff','#dceefa','#c4dfef']);
  c.beginPath();c.moveTo(-w,2);c.bezierCurveTo(-w*.36,-2,-5,-h,4,-h);
  c.quadraticCurveTo(w*.68,-h*.77,w,4);c.quadraticCurveTo(0,1,-w,2);c.fill();
  c.fillStyle=grad(c,4,-h,11,4,sand?['#b0693e','#da8a43','#efb45a']:['#8cabce','#b8d5ed','#cfe7f6']);
  c.beginPath();c.moveTo(4,-h);c.quadraticCurveTo(w*.67,-h*.73,w,4);
  c.quadraticCurveTo(w*.12,0,4,-h);c.fill();
  c.beginPath();c.moveTo(-w,2);c.bezierCurveTo(-w*.36,-2,-5,-h,4,-h);
  c.strokeStyle=sand?'#fff1ac':'#fff';c.lineWidth=.9;c.stroke();c.restore();
 }
}
function surface(c,t,waste) {
 const l=t.land,rand=random(seed(t)),[mid,sun,shade]=waste?['#5f3e58','#b1605b','#362d49']:ground(l);
 // Broken contours soften the boundaries. The hex grid remains an independent overlay.
 for(let j=0;j<5;j++){
  const u=rand()*39-20,v=rand()*36-18;
  glow(c,u,v,20+rand()*21,(j%2?shade:sun)+'71');
 }
 for(let i=0;i<73;i++){
  const x=rand()*65-32.5,y=(rand()*2-1)*(37-Math.abs(x)*.573);
  const col=rand()<.5?shade:sun;
  dot(c,col+(i<19?'52':'9c'),x,y,i<19?2+rand()*6:rand()*1.6+.28,i<19?rand()*2.4+.55:rand()*.55+.12,-.34);
 }
 if(!waste && ['snow','desert'].includes(l.climate)){
  windswept(c,l.climate,rand);
  if(l.relief!=='hills'&&l.relief!=='terrace')return;
 }
 if(l.vegetation==='reed'&&!waste)pool(c,rand);
 if(l.relief==='hills'||l.relief==='terrace'||l.relief==='basin'){
  for(let i=0;i<2;i++){
   let x=i*19-9+rand()*8-4,y=i*11-3+rand()*9-5;
   c.fillStyle=grad(c,x-8,y-15,x+7,y+5,[sun,mid,shade]);
   c.beginPath();c.moveTo(x-22,y+6);c.quadraticCurveTo(x-1,y-25,x+21,y+2);c.quadraticCurveTo(x,y+11,x-22,y+6);c.fill();
   c.strokeStyle=shade+'73';c.lineWidth=.7;c.stroke();
   if(l.relief==='terrace')for(let n=0;n<3;n++)line(c,sun+'99',.65,x-10-n*2,y+n*2,x+6+n,y+n*2-1);
  }
 }
 if(l.vegetation==='meadow'||l.vegetation==='grass'||l.vegetation==='scrub'){
  for(let i=0;i<48;i++){
   const u=rand()*58-29,v=(rand()*2-1)*(34-Math.abs(u)*.55);
   line(c,shade+'b3',.65,u-.85,v-1,u,v,u+.3,v-1.3);
   if(!waste&&!l.climate&&i%(l.vegetation==='meadow'?2:6)===0){
    const col=i%4?'#fff9c3':'#f38255';dot(c,col,u,v-1,.86);dot(c,col,u+1,v-2,.61);
   }
  }
 }
 if(waste){
  for(let i=0;i<2;i++){
   let u=rand()*38-19,v=rand()*31-18;
   for(let j=0;j<5;j++){const x=u+rand()*9-4;line(c,'#351f35',2,u,v,x,v+3);line(c,'#ff8050',.7,u,v,x,v+3);u=x;v+=3;}
  }
 }
}
function landscape(c,t,waste) {
 const l=t.land,rand=random(seed(t)^34873),forest=['mixed','broadleaf','conifer'].includes(l.vegetation);
 const objects=[];
 if(l.relief==='mountain'){
  objects.push([-14,6,13+rand()*3,16+rand()*15],[13,8,13+rand()*3,17+rand()*16],[-6+rand()*12,10,16+rand()*7,31+rand()*16]);
 }
 const n=l.climate==='tundra'?3:l.climate?0:forest?9+rand()*7:l.vegetation==='scrub'?5:l.vegetation==='reed'?0:rand()*3;
 for(let i=0;i<n;i++){
  const x=rand()*58-29, y=(rand()*2-1)*(30-Math.abs(x)*.51)+4;
  if(l.relief==='mountain'&&Math.abs(x)<19&&y<12)continue;
  const type=waste?'ash':l.climate==='tundra'?'spruce':l.vegetation==='conifer'?'spruce':l.vegetation==='scrub'?(i%2?'autumn':'gold'):
    l.vegetation==='mixed'&&rand()<.5?'spruce':rand()<.14?'gold':'leaf';
  objects.push([x,y,forest?11+rand()*11:5+rand()*7,type]);
 }
 objects.sort((a,b)=>a[1]-b[1]);
 for(let [x,y,w,h] of objects) {
  if(typeof h==='string')woodcut(c,x,y,w,h,rand);
  else summit(c,x,y,w,h,rand,waste);
 }
 if(l.ley||l.deposit)minerals(c,l,rand);
}

// Cache only fixed scenery in world coordinates. Leave city growth, districts,
// moving units and target/highlight graphics in the live pass.
// Feather the meeting line of two biomes without moving the logical edge.
// A magic frontier has a gameplay cost, so its perimeter stays sharp.
function transition(c,state,z) {
 const {t,x,y}=z;
 const base=ground(t.land)[0];
 for(const [q,r] of [[1,0],[0,1],[-1,1]]) {
  const n=state.world.tiles[[t.q+q,t.r+r,t.s-q-r].join(',')];
  if(!n?.land || ground(n.land)===ground(t.land) || inWaste(state,n.key))continue;
  const end=ground(n.land)[0], v=hexPosition(n);
  c.save();c.translate((v.x+x)/2,(v.y+y)/2);c.rotate(Math.atan2(v.y-y,v.x-x));
  let g=c.createLinearGradient(-14,0,14,0);
  g.addColorStop(0,base+'00');g.addColorStop(.28,base);g.addColorStop(.72,end);g.addColorStop(1,end+'00');
  c.fillStyle=g;c.beginPath();c.ellipse(0,0,15,21,0,0,tau);c.fill();
  const a=random(seed(n)^seed(t));
  for(let j=0;j<8;j++)dot(c,(j%2?base:end)+'5e',a()*7-3.5,a()*34-17,a()*3+.5,1.6+a()*4);
  c.restore()
 }
}
const chunk=264;
function bake(state,col,row,scale,path) {
 const tileImage=document.createElement('canvas');
 tileImage.width=tileImage.height=chunk*scale;
 const c=tileImage.getContext('2d',{alpha:false}),x=col*chunk,y=row*chunk;
 c.scale(scale,scale);c.translate(-x,-y);
 c.fillStyle='#255767';c.fillRect(x,y,chunk,chunk);c.lineJoin='round';c.lineCap='round';
 const tiles=visibleTiles(state.world,{zoom:1,worldAt:(u,v)=>({x:x+u,y:y+v})},chunk,chunk)
    .map(t=>({t,...hexPosition(t),waste:inWaste(state,t.key)})).sort((a,b)=>a.y-b.y||a.x-b.x);
 const sea=random(col*37291+row*13);
 for(let i=0;i<157;i++){
  const u=x+chunk*sea(),v=y+chunk*sea();
  line(c,'#9be1d72b',.6,u,v,u+sea()*9,v-.6,u+11,v);
 }
 for(const z of tiles)if(z.t.water){
  c.save();path(c,z.x,z.y,38.8);c.clip();c.translate(z.x,z.y);
  drawWater(c,z.t,state.world.tiles,false);c.restore();
 }
 // Shore, then contiguous fields, then foliage and relief in painter's order.
 for(const z of tiles)if(z.t.land){
  path(c,z.x,z.y,44);c.fillStyle='#60ada0';c.fill();
  path(c,z.x,z.y,41);c.fillStyle='#dcc586';c.fill();
 }
 for(const z of tiles)if(z.t.land){
  let l=z.t.land,base=z.waste?'#5f3e58':ground(l)[0];
  path(c,z.x,z.y,38.85);c.fillStyle=base;c.fill();
 }
 for(const z of tiles)if(z.t.land&&!z.waste)transition(c,state,z);
 for(const z of tiles)if(z.t.land){
  c.save();c.translate(z.x,z.y);surface(c,z.t,z.waste);c.restore();
 }
 for(const z of tiles)if(z.t.land){
  c.save();c.translate(z.x,z.y);landscape(c,z.t,z.waste);c.restore();
 }
 return tileImage;
}
export function panorama(view,state,c,rect,project,s,path) {
 const id=[state.book?.land.join('|'),state.world.geographyVersion,state.realms?.version,state.seed,state.world.radius,state.turnOrder.length,state.realms?.all,state.frontier.castle,...state.turnOrder.map(k=>(state.unified.others[k]??state.chronicle).entrance)].join('/');
 if(!view.scenery||view.scenery.id!==id)view.scenery={id,cache:new Map()};
 const cache=view.scenery.cache;
 const start=project({q:0,r:0}),step=chunk*s,detail=s===1?1:2;
 const capacity=Math.max(32,(Math.ceil(rect.width/step)+2)*(Math.ceil(rect.height/step)+2));
 c.save();c.imageSmoothingEnabled=true;
 for(let y=Math.floor(-start.y/step);y<Math.ceil((rect.height-start.y)/step);y++)
 for(let x=Math.floor(-start.x/step);x<Math.ceil((rect.width-start.x)/step);x++){
  const key=[detail,x,y].join('/');
  let img=cache.get(key);
  if(!img){img=bake(state,x,y,detail,path);while(cache.size>=capacity)cache.delete(cache.keys().next().value)}
  else cache.delete(key);
  cache.set(key,img);
  c.drawImage(img,Math.round(start.x)+x*step,Math.round(start.y)+y*step,step,step);
 }
 c.restore();
}
const slate=['#1b354c','#295674','#447da0','#86c4d0'],clay=['#753933','#a3482a','#cc6232','#ffad50'];
function house(c,x,y,k,r=clay) {
 c.save();c.translate(x,y);c.scale(k,k);
 dot(c,'#313c376a',1,0,6.5,2.2);
 poly(c,'#5d4439',-5,0,-5,-6,1,-11,5,-6,5,0,1,1);
 poly(c,'#e4c494',-4.6,0,-4.6,-5,1,-5,1,.6);
 poly(c,'#a57e58',1,.6,1,-5,4.6,-5,4.6,-.4);
 poly(c,r[0],-6,-5,-3,-10,3,-10,6,-5,0,-4);
 poly(c,r[2],-6,-5,-3,-10,3,-10,-.5,-5);
 line(c,r[3],.7,-6,-5,-3,-10,3,-10);line(c,r[1],.5,-4,-7,0,-7);
 c.fillStyle='#543f33';c.fillRect(-2,-3,1.6,3.6);c.fillRect(2.25,-3,1.3,1.5);c.fillStyle='#fff2af';c.fillRect(-4,-4,1.1,1.4);c.restore();
}
function pennant(c,x,y,color,k) {
 line(c,'#3c3226',1,x,y,x,y-10*k);line(c,'#ffdf88',.4,x-.4,y,x-.4,y-10*k);
 poly(c,'#23363b',x,y-10*k,x+7*k,y-11*k,x+14*k,y-9*k,x+10*k,y-7*k,x+12*k,y-4*k,x+5*k,y-5*k,x,y-4*k);
 poly(c,color,x+.4,y-9.5*k,x+7*k,y-10.5*k,x+12*k,y-9*k,x+8*k,y-7*k,x+10*k,y-5*k,x+5*k,y-5.8*k,x+.4,y-5*k);
 dot(c,'#fff2a5',x,y-10*k,.8);
}
function tower(c,x,y,w,h,roof,evil) {
 const dark=evil?'#20182b':'#493d38';
 const masonry=evil?['#935268','#5e3a56','#2c233e']:['#fff1c2','#dac29b','#897159'];
 c.save();c.translate(x,y);
 dot(c,'#151a2d5c',1,0,w*.78,w*.28);
 c.fillStyle=dark;c.fillRect(-w/2-.6,-h,w+1.2,h);
 c.fillStyle=grad(c,-w/2,0,w/2,0,masonry);c.fillRect(-w/2,-h,w,h);
 for(let j=-h+3;j<-1;j+=4){
  line(c,'#473e4838',.35,-w/2,j,w/2,j);
  c.fillStyle=evil?'#ff8d37':dark;c.fillRect(-w*.25,j-2,.95,2.2);c.fillRect(w*.16,j-2,.95,2.2);
 }
 c.translate(0,-h);
 poly(c,roof[0],-.73*w,0,0,-w*1.6,.73*w,0,0,1);
 poly(c,roof[1],-.68*w,-.42,0,-w*1.55,.6*w,-.48,0,.3);
 poly(c,roof[2],-.65*w,-.61,0,-w*1.55,-.14*w,.1);
 line(c,roof[3],.65,-.61*w,-.82,0,-w*1.5);
 for(let i=1;i<4;i++)line(c,roof[0]+'99',.35,-w*(.64-.14*i),-w*.3*i,w*(.6-.13*i),-w*.3*i);
 dot(c,'#ffcf72',0,-w*1.55,.72);c.restore();
}
function settlement(c,color,pop,wall,port,evil=false) {
 const roof=evil?['#271831','#5d1e42','#9f2b40','#ff6250']:port?['#273d41','#206677','#429795','#bbebbf']:slate;
 const ivory=evil?'#70425a':'#f4dea5',brick=evil?'#40223a':'#98765b';
 dot(c,'#2b303079',1,7,31,14);
 dot(c,evil?'#43273f':'#b79363',-1,5,28,13);
 if(evil)glow(c,0,-5,35,'#ff6323da');
 for(let i=0;i<Math.min(11,4+pop);i++){const a=i*2.399;house(c,Math.cos(a)*20,Math.sin(a)*10+4,.85,evil?roof:clay)}
 tower(c,-10,1,7,14,roof,evil);tower(c,8,0,6,17,roof,evil);
 tower(c,-1,3,10,20,roof,evil);
 pennant(c,-1,-31,color,.87);
 for(let i of [-1,1])tower(c,i*15,9,6,11,roof,evil);
 poly(c,brick,-16,1,-2,5,17,1,17,11,0,16,-16,11);
 poly(c,ivory,-16,1,0,5,0,15,-16,11);
 for(let i=-5;i<=5;i++) {let x=i*3,y=4-Math.abs(i)*.72;c.fillStyle=i<0?ivory:brick;c.fillRect(x-1,y-1,2,3);line(c,'#302935',.85,x,y+3,x,y+5)}
 tower(c,-6,15,5,10,roof,evil);tower(c,6,15,5,10,roof,evil);
 c.fillStyle=evil?'#ed7742':'#42372d';c.beginPath();c.arc(0,10,3.5,Math.PI,tau);c.lineTo(3.5,16);c.lineTo(-3.5,16);c.fill();
 if(!evil){house(c,-21,13,.9);house(c,20,12,.73)}
 if(wall){line(c,'#564640',3,-24,10,-18,16,0,20,19,16,24,10);line(c,'#fae5bd',1.8,-24,9,-18,15,0,19,19,15,24,9);}
}
function cave(c,red=false){
 dot(c,'#2630226e',2,7,23,6);
 poly(c,'#37394c',-22,7,-16,-9,-6,-15,0,-20,8,-13,14,-11,20,7);
 poly(c,'#807a86',-21,5,-15,-7,-6,-14,1,-19,-3,-8,-9,-4,-12,2);
 poly(c,'#62556c',1,-18,14,-9,17,4,11,-5,6,-8);
 c.fillStyle='#141728';c.beginPath();c.arc(0,1,10,Math.PI,tau);c.lineTo(10,8);c.lineTo(-10,8);c.fill();
 for(let i=0;i<4;i++){c.fillStyle=i%2?'#ab9cb5':'#635977';c.fillRect(-6-i,5+i*2.3,12+2*i,2)}
 glow(c,0,3,12,red?'#ff572cc1':'#7455ffbd');
 for(let i of [-13,13])crystal(c,i,7,red?['#9c2b39','#f96543','#ffed82']:['#47247c','#8c70ef','#b5fff7'],.56);
}
function wonder(c,id,r){
 if(['salt','coral','tide','falls','stars'].includes(id)) {
  pool(c,r);crystal(c,2,6,['#1a7489','#60ddee','#fffecd'],1.2);
 }else if(['tree','trees','giants','dead','titan'].includes(id)){
  tree(c,0,9,31,id==='dead'?'ash':'gold',r);glow(c,-2,-13,18,'#fff99365');
 }else if(['volcano','flame','frost','sky'].includes(id)){
  const hot=['volcano','flame'].includes(id);summit(c,0,7,20,38,r,hot);
  if(hot)glow(c,0,-23,13,'#ff722ad0');
 }else if(id==='pit'){cave(c)}
 else{
  dot(c,'#4d493c80',0,7,18,5);
  for(let x of [-11,-6,6,11]){
   c.fillStyle='#80775e';c.fillRect(x-2,-13,5,20);c.fillStyle='#e7d89f';c.fillRect(x-2,-13,3,19);
  }
  line(c,'#5b5c53',3,-15,-12,15,-12);line(c,'#ffedaf',3,-15,-14,15,-14);
  poly(c,'#fff3b0',-15,-15,0,-22,15,-15);glow(c,0,0,12,'#ebff86b0')
 }
}
function banner(c,x,y,text,col,scale,city=false) {
 c.save();c.translate(x,y);
 const fs=Math.max(10,Math.min(city?17:14,(city?10.5:8.7)*scale));
 c.font='bold '+fs+'px "Noto Sans CJK JP",sans-serif';c.textAlign='center';c.textBaseline='middle';
 const w=Math.ceil(c.measureText(text).width/2)+fs*.62, h=fs*.86;
 poly(c,'#182328ef',-w-4,0,-w,-h,w,-h,w+4,0,w,h,-w,h);
 line(c,col,1.25,-w-4,0,-w,-h,w,-h,w+4,0,w,h,-w,h,-w-4,0);
 c.fillStyle=city?'#fff5ce':col;c.fillText(text,0,-.3); c.restore();
}
function groundLane(c,x,y,u,v) {
 c.beginPath();c.moveTo(x,y);c.quadraticCurveTo((x+u)/2+3,(y+v)/2+6,u,v);
 for(const [w,color] of [[4.3,'#905b3d72'],[3.1,'#ebc586'],[.62,'#9f724e80']]){
  c.strokeStyle=color;c.lineWidth=w;c.stroke()
 }
}
export function vistas(c,state,tiles,project,s,player,focus,worked,symbols) {
 const special=new Map(frontierMarks(state).map(t=>[t.key,t.kind]));
 const notices=[];
 const worlds=new Set(Object.values(state.realms?.built??{}));
 for(const t of tiles){
  if(!t.land)continue;
  const {x,y}=project(t);
  const d=districtAt(state,t.key),city=state.cities[t.territoryCityId];
  if(!city || t.cityId || !(d||worked.has(t.key)) || !city.centerHex)continue;
  const cityTile=state.world.tiles[city.centerHex],f=project(cityTile);
  c.save();c.translate(x,y);c.scale(s,s);
  if(Hex.fromKey(t.key).distance(Hex.fromKey(city.centerHex))===1) groundLane(c,0,0,(f.x-x)/s,(f.y-y)/s);
  if(!d&&!t.land.climate&&!t.land.ley&&!t.land.deposit&&t.land.relief!=='mountain'&&t.land.vegetation!=='reed'){
   if(['conifer','mixed','broadleaf'].includes(t.land.vegetation)){
    // A forester's workplace instead of a field over woodland.
    house(c,-4,5,1.4);
    for(let j=0;j<4;j++){
     line(c,'#5f3a22',2.5,6,3+j*2,14,1+j*2);dot(c,'#f8c472',6,3+j*2,1.05);
    }
   } else {
   c.rotate(t.q%2?-.33:.24);poly(c,'#8c713f',-20,-8,9,-10,19,9,-12,11);
   for(let i=0;i<9;i++){line(c,i%2?'#e0a94d':'#e6c566',2,-18+3*i,-7, -10+3*i,10)}
   house(c,10,0,1);
   }
  }
  c.restore();
 }
 for(const t of tiles){
  if(!t.land)continue;
  const {x,y}=project(t),city=state.cities[t.cityId],d=districtAt(state,t.key);
  const site=state.realms?.sites[t.key],zone=state.realms?.zones?.[t.key];
  const mark=special.get(t.key),mine=isEntrance(state,t.key);
  if(!city&&!d&&!site&&!mine&&!mark&&!zone)continue;
  c.save();c.translate(x,y);c.scale(s,s);c.lineJoin='round';
  let name='',color='#ffdd84',dy=18,large=false;
  if(zone){
   c.beginPath();for(let i=0;i<6;i++)c.lineTo(36*Math.cos((i+.5)*Math.PI/3),36*Math.sin((i+.5)*Math.PI/3));
   c.closePath();c.strokeStyle='#dcffbe97';c.lineWidth=.78;c.stroke();c.fillStyle='#c6fa8024';c.fill()
  }
  if(city){
   color=flagColor(state,city.ownerId,player);
   settlement(c,color,city.population,city.buildings.includes('walls'),false);
   name=(worlds.has(city.id)?'◆ ':'')+city.name+'  '+city.population;
   dy=-40;large=true;
   if(city.buildings.includes('monument')){line(c,'#65532a',4,21,2,21,-13);line(c,'#ffe59b',2.7,20,1,20,-15)}
   if(city.defense){
    c.fillStyle='#222b33';c.fillRect(-15,18,30,3.2);
    c.fillStyle='#ffd87a';c.fillRect(-15,18,30*city.defense.hp/100,1.6);
    c.fillStyle='#c9d9ff';c.fillRect(-15,19.6,30*city.defense.wallHp/60,1.6);
   }
  }else if(d){
   const complete=state.cities[t.territoryCityId]?.buildings.includes(d);
   const roof=/術|魔|霊|研究/.test(d)?slate:clay;
   if(complete){house(c,-9,4,1.35,roof);house(c,11,6,.95,roof);tower(c,2,6,8,12,roof,false)}
   else{for(let i=-1;i<2;i++)line(c,'#674427',2,i*9,5,i*9,-13);line(c,'#e1c188',1.7,-11,-11,11,-11,-9,5,11,5)}
   name=(complete?'':'◇ ')+d;color=complete?'#aff9ec':'#ffe7a2';
  }else if(site){
   name=siteName(site);color=site.kind==='port'?'#91f4eb':'#ddffb8';
   if(site.kind==='port'){c.scale(.74,.74);settlement(c,color,4,false,true)}
   else wonder(c,site.id,random(seed(t)));
  }else if(mine||mark==='vault'){
   const vault=mark==='vault';cave(c,vault);
   name=vault?'封竜の迷宮':t.key!==state.chronicle.entrance?'他国の迷宮':state.chronicle.dungeon?'蛍石の迷宮':'未調査の洞口';color=vault?'#ffc1a2':'#e7d5ff';dy=21;
  }else if(mark==='castle'){
   settlement(c,'#ff8755',2,true,false,true);name='魔王城';color='#ff9c81';dy=26;large=true;
  }
  if(name)notices.push([x,y+dy*s,name,color,s,large,t.key]);
  c.restore();
 }
 for(const args of notices){
  const k=args[6];
  if(s===1&&!args[5]&&k!==focus&&!isEntrance(state,k))continue;
  if(symbols && districtAt(state,k))args[1]-=34*s;
  banner(c,...args);
 }
}
export function group(c,state,units,marker,x,y,s,active,color,badge,selected,targeted) {
 const leader=state.parties[marker.id]?.leaderUnitId;
 const live=units.filter(u=>u.currentHp>0);
 const sorted=live.slice().sort((a,b)=>Number(b.id===leader)-Number(a.id===leader));
 const figures=transported(state,state.parties[marker.id])?['輸送船']:[...new Set(sorted.map(u=>u.typeId))].slice(0,3);
 if(!figures.length)figures.push(units[0].typeId);
 c.save();c.translate(x,y);c.scale(s,s);
 const edge=selected?'#fff0a2':targeted?'#ff8071':color;
 dot(c,'#102f36af',0,9,23,8);
 c.strokeStyle=edge;c.lineWidth=selected?1.4:1;c.stroke();
 c.globalAlpha=active?1:.65;
 for(let i=figures.length-1;i>=0;i--){
  const img=unitSprite(figures[i]);
  const sz=i?20:figures.length===1?33:25;
  if(img)c.drawImage(img,(i===1?-15:i===2?15:0)-sz/2,(i?-6:1)-sz/2,sz,sz);
 }
 c.globalAlpha=1;
 pennant(c,-18,-13,color,.85);
 const hp=units.reduce((v,u)=>v+u.currentHp,0),max=units.reduce((v,u)=>v+u.maxHp,0);
 c.fillStyle='#182932';c.fillRect(-14,15,28,3.5);c.fillStyle=color;c.fillRect(-13,15.9,26*hp/Math.max(1,max),1.7);
 const w=badge.length===1?6:10;
 dot(c,'#102137',14,11,w,6);c.strokeStyle=edge;c.lineWidth=1;c.stroke();
 c.fillStyle='#fff8d1';c.font='bold 8px sans-serif';c.textAlign='center';c.textBaseline='middle';c.fillText(badge,14,10.5);
 if(selected||targeted)poly(c,edge,-4,-24,4,-24,0,-19);
 c.restore();
}
