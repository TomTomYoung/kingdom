import { climates, relief, geology, vegetation, deposits } from '../world/land.js';

const colours={
  relief:['#768e4e','#a17a4b','#926846','#a88f56','#407577','#6b687a'],
  geology:['#7b7885','#425160','#859b99','#ad744a','#976357','#906654','#7c734d','#485f7c'],
  vegetation:['#628439','#9d8d3e','#9e6f48','#3a8651','#18574f','#397264','#2d7f90','#726354'],
};
const layers={relief,geology,vegetation};
const ground={snow:'#d9f2ff',tundra:'#a9b597',desert:'#edb356',grass:'#96a75c',meadow:'#bfad57',scrub:'#ab854e',broadleaf:'#518658',conifer:'#387267',mixed:'#487a51',reed:'#459494',bare:'#978265'};
const accents={food:'#c3f581',production:'#ffc87a',gold:'#ffe37d',science:'#94daff',mana:'#c6abff',religion:'#ffeff0',culture:'#ffa8c6'};
export function landColor(tile) { return ground[tile.land.climate??tile.land.vegetation]; }

export function drawOverlay(ctx,tile,p,scale,view,hexPath,yields,labelY) {
  const l=tile.land;
  if (!l || !view || view==='natural') return;
  let tint='#152932', label='', color='#fff7d3';
  if (Object.hasOwn(layers,view)) {
    const group=layers[view];
    tint=colours[view][Object.keys(group).indexOf(l[view])];
    label=group[l[view]].name;
    if (l.climate && view==='relief') {
      label=climates[l.climate].name+'・'+label;
      tint=landColor(tile);
    }
  } else if (view==='deposit') {
    label=[deposits[l.deposit]?.name,l.ley?'霊脈':''].filter(Boolean).join('・');
    tint=l.deposit?'#96613d':l.ley?'#684094':tint;
  } else {
    const n=yields[view];
    if (n) { label='+'+n; color=accents[view]; tint=['','#38624b','#31795a','#218a76','#1b997e'][Math.min(4,n)]; }
  }
  ctx.save();ctx.translate(p.x,p.y);ctx.scale(scale,scale);
  hexPath(ctx,0,0,37);ctx.fillStyle=tint+'dd';ctx.fill();
  if (label) {
    ctx.font='bold 12px sans-serif'; ctx.textBaseline='middle';ctx.textAlign='center';
    ctx.lineWidth=3;ctx.strokeStyle='#11222a';ctx.fillStyle=color;
    const lines=label.split('・');
    lines.forEach((s,i)=>{
      const y=(i-(lines.length-1)/2)*15+labelY;
      ctx.strokeText(s,0,y,57);ctx.fillText(s,0,y,57);
    });
  }
  ctx.restore();
}
