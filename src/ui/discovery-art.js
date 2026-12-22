import { label } from './atlas.js';

function lodge(ctx,kind,choice) {
  const roof={集落:'#c95535',賢者:'#3669b2',修験者:'#248675'}[kind];
  function house(x,y,r) {
    ctx.save();ctx.translate(x,y);ctx.scale(r,r);
    ctx.fillStyle='#352737';ctx.fillRect(-12,-7,24,17);
    ctx.fillStyle='#ffe4a0';ctx.fillRect(-10,-6,20,14);
    ctx.fillStyle='#a87753';ctx.fillRect(4,-6,6,14);
    ctx.fillStyle='#543546';ctx.fillRect(-3,0,5,9);ctx.fillRect(-9,-3,4,5);
    ctx.fillStyle='#fff9c3';ctx.fillRect(-8,-2,2,3);
    for(let i=0;i<6;i++){
      ctx.fillStyle='#302633';ctx.fillRect(-6-i*2,-18+i*2,12+4*i,5);
      ctx.fillStyle=i===0?'#ffe4a0':roof;ctx.fillRect(-4-i*2,-17+i*2,8+4*i,3);
      ctx.fillStyle='#ffd396';ctx.fillRect(-4-i*2,-17+i*2,3,2);
    }
    ctx.restore();
  }
  if(kind==='集落') {house(-11,-3,.65);house(8,0,.92);}
  else if(kind==='賢者'){house(0,-10,.77);house(0,2,.91);}
  else {house(0,1,1);ctx.fillStyle='#932e32';ctx.fillRect(-15,-6,30,3);for(const x of [-12,10])ctx.fillRect(x,-4,3,15);}
  if(choice) {
    ctx.save();ctx.translate(14,-17);ctx.rotate(Math.PI/4);
    ctx.fillStyle='#41281c';ctx.fillRect(-6,-6,12,12);
    ctx.fillStyle='#ffda58';ctx.fillRect(-4,-4,8,8);
    ctx.fillStyle='#fffcd1';ctx.fillRect(-2,-2,4,4);ctx.restore();
  }
}
function traveler(c,role) {
  const box=(x,y,w,h,color)=>{c.fillStyle=color;c.fillRect(x,y,w,h);};
  const dark='#241a29',gold='#ffd770',white='#fff4d3';
  if (role==='前哨地') {
    for(let x=-15;x<=15;x+=5){box(x,-4,4,15,dark);box(x,-3,3,11,'#a26945');}
    box(-2,-21,3,28,dark);box(1,-21,15,10,'#d43333');box(4,-18,5,4,gold);return;
  }
  if(role==='ネズミ'||role==='夜牙獣') {
    const rat=role==='ネズミ';
    box(-20,4,12,2,'#fc99a2');box(-20,-1,2,5,'#fc99a2');
    box(-12,-6,21,16,dark);box(-9,-4,16,11,rat?'#9b98ab':'#374075');box(4,-10,11,16,dark);
    box(4,-14,6,7,rat?'#f3a7af':gold);box(12,-3,6,7,dark);box(10,-6,3,3,'#ff6744');
    box(15,1,4,3,'#ffa6a0');if(!rat){box(14,4,2,6,white);box(9,4,2,5,white);}return;
  }
  const cloak={盗賊:'#b43d45',放逐者:'#c57636',武芸者:'#388f90',追放騎士:'#8ea5bb',放浪魔術師:'#9f72e9'}[role];
  const knight=role==='追放騎士';
  for(const x of knight?[-11,11,0]:[0]) {
    const y=x?2:-2;
    box(x-7,y-14,14,24,dark);box(x-9,y-3,18,12,dark);
    box(x-6,y-13,12,5,cloak);box(x-5,y-5,10,3,gold);box(x-1,y-6,3,6,dark);
    box(x-6,y+1,12,7,cloak);box(x-3,y,5,9,dark);
    box(x+8,y-11,2,19,role==='放浪魔術師'?gold:white);
    if(role==='放浪魔術師')box(x+6,y-16,6,6,'#c4faff');
  }
}
export function drawDiscovery(ctx,s,project,scale,mini=false) {
  if(!s.exploration)return;
  const {huts,roamers,camps}=s.exploration;
  for(const [key,mark] of [...Object.entries(huts),...[...roamers,...camps].map(a=>[a.key,a])]) {
    const {x,y}=project(s.world.tiles[key]), color=mark.role?'#ff9876':'#ffe391';
    ctx.save();
    if(!s.visible.has(key))ctx.globalAlpha=.6;
    if(mini) {ctx.fillStyle=color;ctx.fillRect(x-1.7,y-1.7,3.4,3.4);}
    else {
      ctx.translate(Math.round(x),Math.round(y-5*scale));ctx.scale(scale,scale);
      ctx.fillStyle='#21172595';ctx.beginPath();ctx.ellipse(0,9,20,5,0,0,Math.PI*2);ctx.fill();
      if(mark.role)traveler(ctx,mark.role);else lodge(ctx,mark.kind,mark.choice);
      label(ctx,mark.role??mark.kind,0,22,color,.79);
    }
    ctx.restore();
  }
}
export function mist(ctx,tiles,project,size,path) {
  ctx.save();
  for(const t of tiles)if(t.hidden||t.dim) {
    const {x,y}=project(t);
    path(ctx,x,y,size+.5);
    ctx.fillStyle=t.hidden?'#142d38':'#0b1b2e85';ctx.fill();
    if(!t.hidden)continue;
    ctx.lineWidth=.8;ctx.strokeStyle='#21404a';ctx.stroke();
    const n=Math.abs(t.q*31+t.r*13);
    if(n%5===0) {
      ctx.fillStyle='#3e6267';
      ctx.fillRect(x-3,y,7,1);ctx.fillRect(x,y-3,1,7);
    }
  }
  ctx.restore();
}
