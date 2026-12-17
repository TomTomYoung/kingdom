import { relief, geology, vegetation, deposits, landYields } from '../world/land.js';

const colours={
  relief:['#768e4e','#a17a4b','#926846','#a88f56','#407577','#6b687a'],
  geology:['#7b7885','#425160','#859b99','#ad744a','#976357','#906654','#7c734d','#485f7c'],
  vegetation:['#628439','#9d8d3e','#9e6f48','#3a8651','#18574f','#397264','#2d7f90','#726354'],
};
const layers={relief,geology,vegetation};
const ground={grass:'#96a75c',meadow:'#bfad57',scrub:'#ab854e',broadleaf:'#518658',conifer:'#387267',mixed:'#487a51',reed:'#459494',bare:'#978265'};
const accents={food:'#c3f581',production:'#ffc87a',gold:'#ffe37d',science:'#94daff',mana:'#c6abff',religion:'#ffeff0',culture:'#ffa8c6'};
export function landColor(tile) { return ground[tile.land.vegetation]; }

// Draw over the textured turf in the tile's native 72 by 82 coordinate space.
export function decorate(ctx,tile,p,scale) {
  const l=tile.land;
  ctx.save(); ctx.translate(p.x-36*scale,p.y-41*scale); ctx.scale(scale,scale);
  const rect=(c,x,y,w,h)=>{ctx.fillStyle=c;ctx.fillRect(x,y,w,h);};
  const poly=(c,...xy)=>{
    ctx.beginPath();ctx.fillStyle=c;
    for(let i=0;i<xy.length;i+=2) ctx.lineTo(xy[i],xy[i+1]);
    ctx.closePath();ctx.fill();
  };
  rect(landColor(tile)+'c4',0,0,72,82);
  if (l.relief==='hills' || l.relief==='mountain') {
    const peak=l.relief==='mountain';
    for(const [x,y,h] of [[23,40,peak?23:11],[43,39,peak?29:16],[33,50,peak?20:12]]) {
      poly('#37493e',x-17,y,x-4,y-h+3,x,y-h,x+5,y-h+4,x+17,y,x,y+3);
      poly(peak?'#aeb1b5':'#c6ae68',x-17,y,x-4,y-h+3,x,y-h,x+3,y-h+2,x-3,y-3);
      poly(peak?'#676a7a':'#93754a',x+3,y-h+2,x+17,y,x+1,y+1,x-3,y-3);
      if (peak) poly('#f5f2d8',x-7,y-h+8,x,y-h,x+8,y-h+9,x+1,y-h+5,x-2,y-h+8);
    }
  } else if (l.relief==='terrace') {
    for(const y of [31,38,45]) {
      poly('#604c39',10,y,36,y-8,62,y,62,y+4,36,y-4,10,y+4);
      poly('#dbb671',10,y,36,y-8,62,y,48,y-2,36,y-5,23,y-2);
    }
  } else if(l.relief==='basin' || l.relief==='valley') {
    for (const x of [10,62]) {
      const dx=x===10?1:-1;
      poly('#26423080',x,26,x+dx*10,39,x+dx*12,51,x,57);
      poly('#eed28caa',x,26,x+dx*10,39,x+dx*12,51,x+dx*6,40);
    }
  }
  if (l.vegetation==='reed') for(const [x,y] of [[12,28],[24,32],[29,45],[12,49],[42,52]]) rect('#96e1d5',x,y,17,2);
  for (const [i,[x,y]] of [[17,44],[51,41],[27,55],[46,56],[36,61]].entries()) {
    if (vegetation[l.vegetation].forest) {
      rect('#51382a',x-1,y-8,3,10);
      rect('#152f2a99',x-5,y,11,2);
      if(l.vegetation==='conifer'||(l.vegetation==='mixed' && i%2)) {
        poly('#103e3c',x-7,y-3,x,y-20,x+7,y-3,x,y-1);
        poly('#60ab75',x-7,y-3,x,y-20,x,y-6);
        poly('#bae094',x-4,y-10,x,y-20,x,y-13);
      } else {
        rect('#163f2b',x-6,y-13,13,9);rect('#2a6337',x-8,y-15,15,8);
        rect('#78ad47',x-6,y-17,11,8);rect('#c6da60',x-5,y-17,6,4);
      }
    } else if(l.vegetation!=='bare') {
      const h=l.vegetation==='grass'?4:7;
      rect('#394a32',x-3,y,8,2);rect('#485c39',x-2,y-h,2,h);rect('#d4ce70',x+2,y-h-2,2,h+2);
      if (l.vegetation==='meadow') rect(i%2?'#ffb1ad':'#fff3cc',x-3,y-h-2,4,4);
      if (l.vegetation==='scrub') { rect('#74412f',x-6,y-4,12,5);rect('#cf7539',x-4,y-7,7,5); }
    }
  }
  if(l.deposit) {
    const gem={iron:'#ee8967',copper:'#6bf2c4',gem:'#ffade8',fossil:'#ffe3a9',crystal:'#b49dff'}[l.deposit];
    poly('#253442',9,30,14,23,22,24,26,32,15,35);
    poly(gem,11,30,15,25,20,26,24,31,16,33);
    rect('#fff1c5',15,26,4,2);
  }
  if(l.ley) {
    poly('#493865',42,22,49,9,56,22,49,34);
    poly('#ba8cff',44,22,49,12,54,22,49,31);
    poly('#f1eaff',44,22,49,12,49,27);
    rect('#dbefff',38,18,3,3);rect('#e6c3ff',56,28,3,3);
  }
  ctx.restore();
}

export function drawOverlay(ctx,tile,p,scale,view,hexPath,blocked) {
  const l=tile.land;
  if (!l || !view || view==='natural') return;
  let tint='#152932', label='', color='#fff7d3';
  if (Object.hasOwn(layers,view)) {
    const group=layers[view];
    tint=colours[view][Object.keys(group).indexOf(l[view])];
    label=group[l[view]].name;
  } else if (view==='deposit') {
    label=[deposits[l.deposit]?.name,l.ley?'霊脈':''].filter(Boolean).join('・');
    tint=l.deposit?'#96613d':l.ley?'#684094':tint;
  } else {
    const n=landYields(tile)[view];
    if (n && !blocked) { label='+'+n; color=accents[view]; tint=['','#38624b','#31795a','#218a76','#1b997e'][Math.min(4,n)]; }
  }
  ctx.save();ctx.translate(p.x,p.y);ctx.scale(scale,scale);
  hexPath(ctx,0,0,37);ctx.fillStyle=tint+'dd';ctx.fill();
  if (label) {
    ctx.font='bold 12px sans-serif'; ctx.textBaseline='middle';ctx.textAlign='center';
    ctx.lineWidth=3;ctx.strokeStyle='#11222a';ctx.fillStyle=color;
    const lines=label.split('・');
    lines.forEach((s,i)=>{
      const y=(i-(lines.length-1)/2)*15;
      ctx.strokeText(s,0,y,57);ctx.fillText(s,0,y,57);
    });
  }
  ctx.restore();
}
