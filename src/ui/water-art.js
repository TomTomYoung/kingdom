import { Hex } from '../world/hex.js';

export const waterColors={sea:'#1b506c',river:'#289fc0',ford:'#ffe29d',bridge:'#ff9040'};

// Same crossing marks in both renderers. Orient the stones across the flow.
function bearing(tile,tiles) {
  if (!tiles) return 0;
  const h=Hex.fromKey(tile.key);
  let x=0,y=0;
  for (let i=0;i<6;i++) {
    const n=tiles[h.neighbor(i).key];
    if (!['river','ford','bridge'].includes(n?.water)) continue;
    const angle=(i-1)*Math.PI/3;
    const sign=x*Math.cos(angle)+y*Math.sin(angle)<0?-1:1;
    x+=sign*Math.cos(angle);
    y+=sign*Math.sin(angle);
  }
  return Math.atan2(y,x);
}

export function drawWater(c,t,tiles,deck=true) {
  const sea=t.water==='sea', ford=t.water==='ford';
  const a=bearing(t,tiles);
  c.save();
  c.fillStyle=waterColors.sea;
  c.fillRect(-36,-41,72,82);
  if (!sea) {
    const pool=c.createRadialGradient(0,0,4,0,0,39);
    pool.addColorStop(0,ford?'#89dac4':'#2586b1');
    pool.addColorStop(.74,ford?'#53b6b4':'#359bbb');
    pool.addColorStop(1,'#61bab7');
    c.fillStyle=pool;c.fillRect(-36,-41,72,82);
    c.rotate(a);
  }
  let v=(Math.imul(t.q,11743)^Math.imul(t.r,3571))>>>0;
  const rand=()=>((v=(Math.imul(v,1664525)+1013904223)>>>0)/4294967296);
  c.lineCap='round';
  for(let i=0;i<32;i++) {
    const x=rand()*80-44,y=rand()*80-40,w=3+rand()*12;
    c.strokeStyle=sea?(i%3?'#0c3b5e77':'#90d6da88'):(i%4?'#bcf6ec7a':'#e3ffefcf');
    c.lineWidth=i%3?.65:1.2;
    c.beginPath();c.moveTo(x,y);c.quadraticCurveTo(x+w*.45,y-(sea?3:1.6),x+w,y);c.stroke();
  }
  if (t.water==='bridge'&&deck) {
    // Timber deck, cross planks, paired stone abutments and golden rails.
    c.fillStyle='#123746b0';c.fillRect(-8,-33,21,67);
    c.fillStyle='#482f29';c.fillRect(-9,-34,18,68);
    for(let j=-32;j<33;j+=4) {
      c.fillStyle=(j%8)?'#bd7541':'#de9656';c.fillRect(-7,j,14,3.5);
      c.fillStyle='#ffce83';c.fillRect(-6,j,12,.8);
    }
    for(const x of [-8,8]) {
      c.fillStyle='#ffcf7a';c.fillRect(x-1,-33,2,66);
      for(const y of [-29,-10,10,29]){
        c.fillStyle='#46323a';c.fillRect(x-2.5,y-2,5,6);
        c.fillStyle='#f4e2b2';c.fillRect(x-2,y-2,4,3);
      }
    }
  } else if (ford) {
    for(let j=-3;j<=3;j++) {
      const x=rand()*5-2.5,y=j*8;
      for (const [col,dx,dy,w,h] of [['#cff9ed',2,1,7,4],['#244858',1,1,5.6,3.9],['#b28150',0,0,5,3.5],['#ffdf95',-.6,-1.3,4.6,2.3]]) {
        c.fillStyle=col;
        c.beginPath();c.ellipse(x+dx,y+dy,w,h,-.17,0,Math.PI*2);c.fill();
      }
    }
  }
  c.restore();
}
