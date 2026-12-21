import { drawWater } from './water-art.js';
import { palette, pixels } from './pixel.js';

// Shadow, cut face, midtone, sunlit face, rim, glint. Stone is also exposed
// along the stream, on cliff walls, on high slopes and between tree roots.
const rocks={
  granite:palette('503d49 795960 9e7674 c79a88 e7beab ffe5c8'),
  basalt:palette('1c2131 2e3546 424960 616b7a 8b9aa5 b2c5c8'),
  limestone:palette('475559 748178 9caa93 c5c9a6 e7e4be fff6db'),
  sandstone:palette('713d37 9f5034 c16b3a e48f50 f6b769 ffde97'),
  tuff:palette('45504a 657357 89935e acb57a cdd694 f2edb8'),
  clay:palette('662f32 963c2b b95737 d56948 e99462 ffb98c'),
  gravel:palette('514538 776349 948060 b19f74 d4bb86 f3d39a'),
  shale:palette('2a3041 384a61 516887 718ba1 91afbe c3dce3'),
};
const turf={
  snow:palette('56758e 8cb2ca cce2eb d9edf2 eafaff fffff9'),
  tundra:palette('454d49 65796b 879683 a3ae91 c7d0aa e4e0be'),
  desert:palette('8d4726 bb713b e0a04e f1ba63 ffd889 fff0b9'),
  grass:palette('314b32 486632 679039 90b549 bcd85c e5f38a'),
  meadow:palette('504725 726628 9e9431 c0b440 e1d85f f8efa1'),
  scrub:palette('583f31 816233 9b7d39 b89947 dabc60 f7d879'),
  broadleaf:palette('183e30 305731 467533 659443 8bb756 c9d76e'),
  conifer:palette('153234 204e49 336454 57866b 85aa74 c3cf86'),
  mixed:palette('1c4033 285939 387345 5f9155 8ab363 c7d372'),
  reed:palette('173f42 205c54 327564 639960 99be63 dbe381'),
};
const leaves=palette('0e362c 174f32 2e7336 5a9f34 99c83e d7e965');
const pine=palette('0d2930 104239 1b6155 358e78 62ba8a a9df90');
const autumn=palette('562c2b 853a22 b45b25 d9822b edae38 ffdd68');
const water=palette('163f4f 155d71 238595 47bdc0 8fe4d8 edffe6');
const snow=palette('537094 7390ae 94b6ce bcd9e0 e6efea fffcf1');
const cache=new Map();
const shade=(colors,n)=>colors[Math.max(0,Math.min(5,Math.floor(n)))];

function paint(land,variant) {
  const {relief:r,geology:g,vegetation:v}=land;
  const rock=rocks[g], grass=turf[land.climate??v]||rock;
  const p=pixels(72,82), {dot,box,oval,line,poly}=p;
  const baseSeed=72123+variant*16651;
  let seed=baseSeed;
  const rand=n=>((seed=Math.imul(seed,1664525)+1013904223>>>0)>>>8)%n;
  const jitter=()=>rand(5)-2;
  const skew=variant%7-3, shift=(variant>>2)-2;
  const field=v==='bare'?2:3;
  box(grass[field],0,0,72,82);
  for(let i=0;i<335;i++){
    const x=rand(72),y=rand(82);
    box(shade(grass,field+(rand(2)?1:-1)),x,y,1+rand(7),1+rand(2));
  }
  // A stratigraphic pattern in world coordinates keeps ledges continuous
  // through changes in light and silhouette.
  function surface(x,y,tone) {
    const k=y+(x>>3);
    switch(g) {
      case 'granite': return shade(rock,tone+(rand(6)===0?jitter():0));
      case 'basalt': return shade(rock,tone+[1,0,0,-1,-2][(x+100)%5]);
      case 'limestone': return shade(rock,tone+((x+(y>>2))%7===0?-2:rand(8)===0?1:0));
      case 'sandstone': return shade(rock,tone+[-1,1,0,0,-1,0,1][(k+140)%7]);
      case 'tuff': return shade(rock,tone-(rand(8)===0?2:0));
      case 'clay': return shade(rock,tone-((x+(y>>1))%11===0?1:0));
      case 'gravel': return shade(rock,tone+jitter()*.7);
      case 'shale': return shade(rock,tone+((y-(x>>1))%3===0?-1:.6));
    }
  }
  // Project a ridge front to back in columns. Height and exposure determine
  // where tussocks give way to strata, scree and a broken snow line.
  function ridge(cx,base,w,h,shape) {
    const ledge=shape==='ledge', peak=shape==='peak';
    seed=baseSeed+cx*231+base*137;
    oval(grass[1],cx+3,base+1,w,Math.floor(w/4));
    for(let i=-w;i<=w;i++){
      const x=cx+i, dx=i/w, d=Math.abs(dx), round=Math.sqrt(1-d*d);
      const rise=peak?1-d:ledge?(.7+.3*round)*Math.min(1,(1-d)*5):round;
      const foot=base+Math.round(w*.22*round);
      const top=base-Math.round(h*rise)+(peak||ledge?rand(2):0);
      const ledgeTop=top+Math.round(round*(h*.38+jitter()));
      for(let y=top;y<=foot;y++) {
        const t=(y-top)/(foot-top+1), facet=dx+.12*Math.sin(.28*y)-.1*t;
        const light=3.5-1.8*facet-1.8*t;

        let c;
        if(peak){
          const striation=Math.sin((i+3)*23/(y-base+h+7));
          const cap=(y-base+h)<h*.24+striation*3+3*Math.sin(x*1.8);
          const tone=(facet<0?3.7:1.7)+striation*.95-t*.9;
          c=t>.8+rand(4)*.05?shade(grass,light):cap?shade(snow,tone+1):surface(x,y,tone);
        } else if(ledge && y>ledgeTop) {
          c=y===ledgeTop+1?rock[0]:surface(x,y,light+.4);
        } else {
          const exposed=!ledge && (t>.68+Math.sin(x*.41)*.08 || d>.89);
          c=exposed?surface(x,y,light+.5):shade(grass,light+(rand(5)===0?.7:0)+(ledge?.2:0));
        }
        dot(y===top?grass[0]:y===top+1&&dx<.3?(peak?snow[4]:grass[5]):c,x,y);
      }
    }
  }
  const streamX=y=>Math.round(36+skew+Math.sin((y+variant)*.16)*7);
  if(land.climate==='desert' || land.climate==='snow') {
    for (let i=0;i<4;i++){
      const y=18+14*i+rand(5),x=rand(30);
      for(let u=0;u<40;u++){
        const h=Math.round(Math.sin(u*Math.PI/40)*7);
        box(grass[1],x+u,y-h,1,1+h);
        box(grass[3],x+u,y-h,1,1+(h>>1));
        dot(grass[5],x+u,y-h);
      }
    }
  } else if(r==='valley'||v==='reed') {
    for(let y=8;y<74;y++) {
      const x=streamX(y),w=Math.round(Math.sin((y-8)*Math.PI/66)*(v==='reed'?11:6));
      if(w<1)continue;
      box(rock[3],x-w-3,y,2*w+6,1);
      box(rock[1],x-w-1,y,2*w+2,1);
      box(water[1],x-w,y,2*w,1);
      box(water[3],x-w+2,y,Math.max(1,2*w-3),1);
      if(rand(3)===0) box(water[4],x+jitter(),y,1+rand(4),1);
    }
  }
  if(r==='terrace'){
    ridge(34+skew,36+shift,28,21,'ledge'); ridge(36+skew,52,26,16+shift,'ledge');
  } else if(r==='hills'){
    ridge(40+skew,35,20,21-shift); ridge(23+shift,47,19,18+skew); ridge(48,53+shift,18,14-skew);
  } else if(r==='mountain'){
    ridge(17+shift,46,16,26+skew,'peak'); ridge(53-shift,43,17,24-skew,'peak'); ridge(36+skew,53,25,42+shift,'peak');
  } else if(r==='basin'){
    ridge(37,32,28,14+shift); ridge(10,48,13,24); ridge(62,47,13,22);
    for(let i=0;i<3;i++)oval(grass[2+i],36+shift,44,23-i*3,11-i*2);
    ridge(35,66,23,10);
  } else if(r==='valley') {
    ridge(9+shift,49,14,29+skew,'ledge'); ridge(64+shift,48,14,29-skew,'ledge');
  }
  // Exposed outcrops. Grain, cleavage, weathering and column tops are
  // different even on a plain with little vertical relief.
  function outcrop(x,y) {
    oval(grass[0],x+2,y,10,3);
    for(let i=0;i<5;i++) {
      const a=x-8+i*4,b=y-Math.abs(i-2)+rand(2),h=5+rand(5)+(i===2?3:0);
      if(g==='basalt'||g==='limestone'){
        const top=b-h-(g==='limestone'?rand(5):1);
        box(rock[0],a-2,top,5,b-top+1);box(rock[2],a-1,top,3,b-top);
        box(rock[3],a-1,top,1,b-top-1);
        oval(rock[4],a,top,2,1);box(rock[5],a-2,top,3,1);
        if(g==='limestone')line(rock[4],a-2,top+2,a,top-rand(6),2);
      } else if(g==='shale'||g==='sandstone'){
        for(let j=0;j<h;j+=3){
          const dy=g==='shale'?5:1;
          line(rock[0],a-4,b-j,a+3,b-j-dy,3);
          line(rock[2],a-4,b-j,a+2,b-j-dy,2);
          line(rock[4],a-4,b-j,a+2,b-j-dy);
        }
      } else if(g==='gravel'){
        for(let j=0;j<7;j++){
          const u=a+jitter(),w=b-rand(7);
          oval(rock[0],u,w,2,1);box(rock[2+rand(3)],u-2,w-1,3,1);dot(rock[5],u-1,w-1);
        }
      } else if(g==='clay'){
        oval(rock[1],a,b-3,5,4); oval(rock[3],a-1,b-5,5,3);
        line(rock[0],a-1,b-6,a+1,b-4);line(rock[1],a+1,b-4,a,b);
        line(rock[4],a-3,b-7,a,b-7);
      } else {
        oval(rock[0],a,b-h/3,4,Math.ceil(h/2));
        oval(rock[2],a-1,b-h/3-1,3,Math.ceil(h/2));
        oval(rock[4],a-2,b-h+2,3,2);
        for(let j=0;j<7;j++)dot(g==='tuff'?rock[1]:rock[rand(2)?5:1],a+jitter(),b-rand(h));
      }
    }
  }
  const bank=r==='valley'||r==='basin';
  const outX=bank?53+shift:r==='plain'?44+2*skew:48+skew;
  const outY=r==='plain'?38+2*shift:r==='terrace'?52:55+shift;
  function plant(x,y,h,index){
    const needle=v==='conifer'||(v==='mixed'&&index%2);
    const bush=v==='scrub';
    const f=needle?pine:bush||v==='mixed'&&index%3===0?autumn:leaves;
    oval(grass[0],x+2,y,6,2);
    if(!bush) {
      box(0x382628,x-1,y-h+3,3,h-2);box(0xa46f40,x-1,y-h+4,1,h-5);
    }
    if(needle) {
      for(let j=0;j<3;j++){
        const b=y-3-4*j,w=6-j;
        poly(f[0],x-w,b,x,y-h-2,x+w,b,x,b+3);
        poly(f[2],x-w,b-1,x,y-h-2,x+w-2,b-1,x,b+1);
        poly(f[3],x-w,b-1,x,y-h-2,x,b-2);
        line(f[4],x-w+1,b-3,x-1,y-h);
        for(let k=0;k<3;k++)box(f[3+rand(2)],x-w+rand(w),b-2-rand(2),2,1);
      }
      dot(f[5],x,y-h-2);
    } else {
      const top=y-h, a=bush?4:6;
      oval(f[0],x,top+3,a+1,bush?3:6);
      for(const [dx,dy] of [[3,4],[-3,4],[3,1],[-2,0],[0,-2]]){
        const u=x+dx,b=top+dy,level=dx>0?1:2;
        oval(f[level],u,b,a-2,a-3);
        oval(f[level+1],u-1,b-1,a-3,a-4);
        box(f[level+2],u-2,b-2,2,1);dot(f[5],u-3,b-1);
      }
    }
  }
  const grove=['broadleaf','conifer','mixed','scrub'].includes(v);
  // Independent streams keep the trees in place while inspecting other rocks.
  seed=baseSeed+8051;
  const points=[];
  for(let i=0;i<(grove?19:v==='reed'?27:64);i++){
    const x=7+rand(59), y=24+rand(45);
    if(Math.abs(x-36)*.58+Math.abs(y-41)>35)continue;
    if(r==='valley' && Math.abs(x-streamX(y))<(grove?11:7))continue;
    if(r==='mountain' && y<51-Math.abs(x-36)*.43)continue;
    if(r==='terrace' && ((y>24 && y<(grove?45:36))||(y>43 && y<55)))continue;
    if(r==='basin'&& Math.abs(x-36)<14&&y>33&&y<(grove?63:52))continue;
    if(r==='hills' && y<(grove?46:35) && Math.abs(x-40)<14)continue;
    if(Math.abs(x-outX)<13 && y>outY-6 && y<outY+14)continue;
    if(grove && points.some(([a,b])=>Math.abs(x-a)<9&&Math.abs(y-b)<9))continue;
    points.push([x,y]);
  }
  // Anchor a stand in the foreground so high mountains retain their biome.
  points.push([21+skew,55],[r==='valley'?46:32+skew,63],[15,47]);
  points.sort((a,b)=>a[1]-b[1]).forEach(([x,y],i)=>{
    if(grove)plant(x,y,v==='scrub'?5:12+rand(5),i);
    else if(v==='bare'){
      box(rock[1],x,y,4,1);box(rock[4],x,y-1,3,1);dot(rock[5],x,y-2);
    } else {
      if(v==='reed'){
        oval(water[2],x,y,5,2);box(water[4],x-4,y,4,1);
        for(let j=-2;j<=2;j+=2) {
          const h=4+rand(6);
          line(grass[0],x+j,y,x+j*1.5,y-h);
          line(0xd4cf57,x+j+1,y-1,x+j*1.5+1,y-h);
          box(0x9b572b,x+j*1.5,y-h-2,2,3);
        }
      } else {
        line(grass[1],x,y,x-2,y-3);line(grass[2],x+1,y,x+3,y-4);
        line(grass[5],x,y-1,x,y-4);
        if(v==='meadow'){
          const c=[0xfffce2,0xf68378,0xad78c8][rand(3)];
          box(c,x-1,y-6,3,3);dot(0xffdf61,x,y-5);dot(0xfff9e0,x+2,y-3);
        }
      }
    }
  });
  seed=baseSeed+9049;
  outcrop(outX,outY);
  if(v==='bare')outcrop(21,48+skew);
  const canvas=p.finish(), ctx=canvas.getContext('2d');
  if(land.deposit)ctx.drawImage(depositSprite(land.deposit),7,18);
  if(land.ley)ctx.drawImage(depositSprite('ley'),40,15);
  return canvas;
}

const oreCache=new Map();
export function depositSprite(id) {
  if(oreCache.has(id))return oreCache.get(id);
  const {oval,box,line,poly,dot,finish}=pixels(24,24);
  const ink=0x151831,shine=0xfffbd6;
  if(id==='ley'){
    for(const sign of [-1,1]){
      line(0x49eadd,11,2,11+sign*6,12,2);line(0x49eadd,11+sign*6,12,11,21,2);
      line(0xf0fff4,12,5,12+sign*4,12);line(0xeffff6,12+sign*4,12,12,19);
    }
    oval(0x9663ff,12,12,2,4);box(shine,11,10,2,4);
    line(shine,2,14,21,9);
  } else {
    oval(ink,12,18,10,3);oval(0x51445a,11,16,9,4);
    if(id==='iron'){
      for(const [x,y] of [[10,9],[16,14],[7,15]]){
        poly(ink,x-6,y+2,x-4,y-5,x+3,y-6,x+6,y+1,x+2,y+5,x-4,y+4);
        poly(0x566079,x-5,y+1,x-3,y-4,x+2,y-5,x+4,y,x+1,y+4,x-4,y+3);
        poly(0xb6c9db,x-5,y,x-3,y-4,x+2,y-5,x,y);
        line(shine,x-3,y-4,x+1,y-5);line(0xf57b42,x-3,y+2,x+4,y-1,2);
      }
    } else if(id==='copper'){
      for(const [x,y] of [[15,8],[7,11],[16,15],[10,16]]){
        oval(0x702e2d,x,y,5,5);oval(0xe97526,x-1,y-1,4,4);oval(0xffbb54,x-2,y-2,3,2);
        line(0x095258,x-3,y+2,x+3,y-2,2);line(0x47f1c0,x-3,y+1,x+3,y-3);
        box(shine,x-3,y-4,3,1);
      }
    } else if(id==='gem'){
      poly(0x981445,2,9,7,3,16,3,21,9,12,21);
      poly(0xf73164,2,9,7,3,16,3,21,9,12,13);
      poly(0xffb3cf,2,9,7,3,11,4,8,9,12,19);
      poly(0xff659a,8,9,16,9,12,19);
      line(shine,3,9,20,9);line(shine,9,8,12,4);line(shine,12,4,16,8);
    } else if(id==='fossil'){
      oval(0x663631,11,12,9,9);
      for(let i=0;i<80;i++){
        const a=i*.16,r=9-i*.10,x=10+r*Math.cos(a),y=10+r*Math.sin(a);
        box(i%5===1?0xe3a766:0xffedb4,x,y,2,2);
      }
      dot(0x643a32,11,11);line(shine,19,12,19,18,2);
    } else if(id==='crystal'){
      for(const [x,h,s] of [[6,11,-3],[17,14,3],[12,17,-1]]){
        poly(0x492b83,x-3,19,x+s-3,23-h,x+s,19-h,x+s+3,23-h,x+3,19);
        poly(0x9a49fa,x-2,19,x+s-3,23-h,x+s,19-h,x+s+2,23-h,x,19);
        line(0xf7c8ff,x-2,17,x+s-2,23-h);line(shine,x+s-2,23-h,x+s,19-h);
      }
    }
  }
  const sprite=finish(ink);
  oreCache.set(id,sprite);
  return sprite;
}

export function depositIcon(id) {
  const canvas=document.createElement('canvas');
  canvas.className='ore-icon';
  canvas.width=canvas.height=24;
  canvas.getContext('2d').drawImage(depositSprite(id),0,0);
  canvas.setAttribute('aria-hidden','true');
  return canvas;
}

export function landSprite({land,q=0,r=0}) {
  const variant=(Math.imul(q,0x9e3779b1)^Math.imul(r,0x45d9f3b))>>>28;
  const key=[land.relief,land.geology,land.vegetation,land.deposit,land.ley,land.climate,variant].join('/');
  if(!cache.has(key)){
    if(cache.size>=640)cache.delete(cache.keys().next().value);
    cache.set(key,paint(land,variant));
  }
  return cache.get(key);
}

export function landPreview(tile) {
  const canvas=document.createElement('canvas');canvas.width=72;canvas.height=82;
  const ctx=canvas.getContext('2d');
  ctx.beginPath();
  for(let i=0;i<6;i++)ctx.lineTo(36+38*Math.sin(Math.PI*i/3),41-38*Math.cos(Math.PI*i/3));
  ctx.clip();
  if (tile.water) {ctx.translate(36,41);drawWater(ctx,tile);}
  else ctx.drawImage(landSprite(tile),0,0);
  canvas.className='land-portrait';
  return canvas;
}
