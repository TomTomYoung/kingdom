import { siteName } from '../systems/realms.js';
import { label } from './atlas.js';

const teal='#8aedff', jade='#9cf0b5', gold='#ffcf78', ink='#102431';
export function drawRealms(ctx,state,project,scale,mini=false) {
  if (!state.realms) return;
  const marks=Object.entries(state.realms.sites);
  if (!mini) for (const [cell,key] of Object.entries(state.realms.zones??{})) {
    const {x,y}=project(state.world.tiles[cell]), t=state.realms.sites[key];
    const color=({volcano:'#ff9460',titan:'#f8c758',tide:'#65caff',dead:'#cd91f7',sky:'#a2dcff'})[t.id]??jade;
    ctx.save(); ctx.fillStyle=color+'32';ctx.strokeStyle=color;ctx.lineWidth=1.3;
    ctx.beginPath();
    for (let i=0;i<6;i++) {
      const a=(i+.5)*Math.PI/3;
      ctx.lineTo(x+36*scale*Math.cos(a),y+36*scale*Math.sin(a));
    }
    ctx.closePath();ctx.fill();ctx.stroke();ctx.restore();
  }
  for (const id of new Set(Object.values(state.realms.built))) marks.push([state.cities[id].centerHex,{kind:'wonder'}]);
  for (const [key,t] of marks) {
    const {x,y}=project(state.world.tiles[key]);
    const port=t.kind==='port', world=t.kind==='wonder', color=world?gold:port?teal:jade;
    ctx.save();
    ctx.translate(Math.round(x),Math.round(y));
    const block=(x,y,w,h,c)=>{ctx.fillStyle=c;ctx.fillRect(x,y,w,h);};
    if (mini) {
      block(-3,-3,6,6,ink); block(-2,-2,4,4,color);
    } else {
      ctx.scale(scale,scale);
      if (world) {
        ctx.translate(21,-20); ctx.rotate(Math.PI/4);
        block(-6,-6,12,12,ink);block(-4,-4,8,8,gold);block(-2,-2,4,4,'#ba7639');
      } else if (port) {
        block(-17,5,34,5,ink);block(-15,-7,30,14,ink);
        for (const n of [-11,0,11]) {
          block(n-3,-6,6,12,'#5ca6ad');block(n-2,-4,3,7,'#ffe8af');
        }
        block(-17,-10,34,6,ink);block(-15,-8,30,2,teal);
        for (let i=0;i<4;i++) block(-12+i*3,-11-i*2,24-i*6,2,'#5499b0');
        block(-1,-26,2,10,ink);block(1,-26,10,5,teal);
      } else {
        block(-17,6,34,4,ink);block(-13,5,26,3,'#52b5be');
        for (const [cx,h] of [[-8,10],[5,15]]) for(let n=0;n<h;n++) {
          const w=Math.floor(n*.75)+1;
          block(cx-w-1,4-(h-n)*2,w*2+2,3,ink);
          block(cx-w,5-(h-n)*2,w*2,2,n<4?'#edfff2':'#559c8a');
          block(cx,5-(h-n)*2,w,2,n<4?'#adf7ec':'#225c58');
        }
      }
    }
    ctx.restore();
    if (!mini && !world) label(ctx,siteName(t),x,y+16*scale,color,Math.min(scale*.76,1.2));
  }
}
