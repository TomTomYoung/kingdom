import { label } from './atlas.js';
import { inWaste } from '../systems/frontier.js';

// Tiny field pieces at native zoom. Keep their feet inside the target hex
// so that clicking the silhouette also selects the actual site.
const colors={castle:'#ff927e',vault:'#d6afff',band:'#ffbc69',nest:'#bbf198',beast:'#f0cd90'};
const captions={castle:'魔王城',vault:'封竜の迷宮',band:'蛮族',nest:'魔物の巣',beast:'魔物'};
function piece(ctx,x,y,scale,kind) {
  ctx.save();
  ctx.translate(Math.round(x),Math.round(y-6*scale)); ctx.scale(scale,scale);
  const ink='#181625',light=colors[kind];
  function rect(a,b,w,h,c) { ctx.fillStyle=c; ctx.fillRect(a,b,w,h); }
  function triangle(a,b,w,h,c) {
    ctx.beginPath(); ctx.moveTo(a-w,b);ctx.lineTo(a,b-h);ctx.lineTo(a+w,b);ctx.closePath();ctx.fillStyle=c;ctx.fill();
  }
  ctx.fillStyle='#130f1bc2';ctx.beginPath();ctx.ellipse(0,10,21,5,0,0,Math.PI*2);ctx.fill();
  if (kind==='castle') {
    for (const i of [-12,12,0]) {
      const top=i?-5:-12;
      rect(i-6,top,12,12-top,ink); rect(i-4,top,8,9-top,'#43334c');
      rect(i-4,top,2,9-top,'#896272');
      triangle(i,top,8,12,ink); triangle(i,top-2,5,8,'#c44c51');
      rect(i-1,top+2,2,5,'#ffbe73');
    }
    rect(-4,2,8,10,ink);rect(-2,5,4,7,'#f27046');rect(-1,7,2,5,'#ffd178');
  } else if (kind==='vault') {
    for (const [w,h,c] of [[18,16,ink],[15,13,'#946eaa'],[11,10,ink],[8,6,'#66398e']]) {
      rect(-w,-h+6,w*2,h+5,c);rect(-w+4,-h+2,w*2-8,5,c);
    }
    for (let i=0;i<3;i++) rect(-4-i*2,3+i*4,8+4*i,2,light);
    triangle(0,-10,4,7,light);triangle(0,-10,4,-5,'#bc78ff');
  } else if (kind==='nest') {
    for(const i of [-9,8,0]){
      const b=i?-6:-12;
      rect(i-6,b+4,12,14,ink);rect(i-4,b,8,6,ink);
      rect(i-4,b+5,8,10,'#98b44f');rect(i-2,b+2,4,7,light);rect(i,b+9,3,3,'#405237');
    }
    for(let i=0;i<3;i++)rect(-17+i*3,6+i*3,34-i*6,3,i===1?'#af744a':ink);
  } else {
    for(const i of [-1,1]) {
      triangle(i*12,-1,6,15,ink);triangle(i*12,-3,3,8,light);
    }
    rect(-13,-6,26,14,ink);rect(-9,7,18,5,ink);
    rect(-10,-4,20,9,kind==='band'?'#a44333':'#594568');
    if(kind==='band'){rect(-6,-12,12,8,ink);rect(-3,-15,6,11,'#df6836');rect(-2,-6,4,14,ink);}
    rect(-8,0,5,3,light);rect(3,0,5,3,light);
    rect(-6,7,3,4,'#fff2d2');rect(3,7,3,4,'#fff2d2');
  }
  ctx.restore();
}

export function drawWastes(ctx,s,tiles,project,size,hexPath) {
  if (!s.frontier) return;
  for (const t of tiles) if (inWaste(s,t.key)) {
    const p=project(t);
    hexPath(ctx,p.x,p.y,size-1);
    ctx.fillStyle='#400c47a8';ctx.fill();
    ctx.strokeStyle='#e996bf9c';ctx.lineWidth=1.5;ctx.stroke();
  }
}

export function frontierMarks(s) {
  const f=s.frontier;
  if (!f) return [];
  const marks=[{key:f.castle,kind:'castle'},...f.foes];
  if ((f.siege?.stage??0)<3) marks.push({key:f.vault,kind:'vault'});
  return marks.filter(m=>!s.world.tiles[m.key]?.hidden);
}
export function drawFrontier(ctx,s,project,scale,foesOnly=false) {
  for(const {kind,key} of frontierMarks(s)){
    if (foesOnly && (kind==='castle'||kind==='vault')) continue;
    const {x,y}=project(s.world.tiles[key]);
    piece(ctx,x,y,scale,kind);
    label(ctx,captions[kind],x,y+16*scale,colors[kind],Math.min(scale*.83,1.2));
  }
}
export function drawMiniFrontier(ctx,s,project) {
  for(const {kind,key} of frontierMarks(s)){
    const {x,y}=project(s.world.tiles[key]);
    const w=kind==='castle'?4:2.6;
    ctx.fillStyle='#231524';ctx.fillRect(x-w-1,y-w-1,2*w+2,2*w+2);
    ctx.fillStyle=colors[kind];ctx.fillRect(x-w,y-w,2*w,2*w);
  }
}
