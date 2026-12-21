// Each drawing uses the same 24-unit grid in the legend and on the map.
// A dark silhouette keeps the symbols legible over grass, water and forests.
export const yieldNames = {
  food:'食料', production:'生産', gold:'Gold', science:'科学',
  mana:'魔力', religion:'信仰', culture:'文化',
};
const ink = '#101d27';
function paint(ctx, resource) {
  const fill=(color,path,edge=0)=>{
    const shape=new Path2D(path);
    if (edge) { ctx.strokeStyle=ink; ctx.lineWidth=edge; ctx.stroke(shape); }
    ctx.fillStyle=color; ctx.fill(shape);
  };
  ctx.lineJoin='round';
  switch(resource) {
    case 'food':
      ctx.translate(12,12); ctx.rotate(0.56); ctx.translate(-12,-12);
      fill('#ffc426','M7 15Q6 2 12 1Q18 2 17 15L12 21Z',3.5);
      fill('#ffed70','M8 12Q8 4 12 2L12 14Z');
      fill('#da7914','M11.5 3H12.7V15H11.5ZM8 6H16V7H8ZM7 10H17V11H7Z');
      fill('#57ca41','M12 22Q4 19 3 8Q10 12 12 17Q15 11 21 8Q20 18 12 22Z',3.2);
      fill('#b9fa5d','M4 10Q11 14 12 21Q7 18 4 10Z');
      fill('#218445','M12 21L20 10Q18 18 12 21Z');
      break;
    case 'production':
      ctx.translate(12,12);
      ctx.beginPath();
      for (let i=0;i<8;i++) {
        for (const [angle,r] of [[-0.39,7.8],[-0.26,7.8],[-0.19,10.6],[0.19,10.6],[0.26,7.8]]) {
          const a=angle+i*Math.PI/4;
          ctx.lineTo(Math.cos(a)*r,Math.sin(a)*r);
        }
      }
      ctx.closePath(); ctx.lineWidth=3.4; ctx.strokeStyle=ink; ctx.stroke();
      ctx.fillStyle='#ff9442'; ctx.fill();
      fill('#ffcf85','M-8 0A8 8 0 0 1 8 0Q0 -5 -8 0');
      fill(ink,'M-4 0A4 4 0 1 0 4 0A4 4 0 1 0 -4 0');
      break;
    case 'gold':
      fill('#ffb620','M2 12A10 10 0 1 1 22 12A10 10 0 1 1 2 12',3.5);
      fill('#fff38e','M3 14A9 9 0 1 1 20 9Q10 5 3 14Z');
      fill('#b66108','M5 12A7 7 0 1 1 19 12A7 7 0 1 1 5 12');
      fill('#ffe447','M12 6L17 12L12 18L7 12Z');
      break;
    case 'science':
      fill('#d9f8ff','M8 2H16V5H15V9L22 19Q23 22 18 22H6Q1 22 2 19L9 9V5H8Z',3);
      fill('#239fff','M4 19L9 12Q12 14 15 12L20 19Q20 20 18 20H6Q4 20 4 19Z');
      fill('#83f8ff','M5 19L9 13L13 14L10 19Z');
      break;
    case 'mana':
      fill('#ae62ff','M12 1L21 10L12 23L3 10Z',3.2);
      fill('#f3dfff','M12 1L10 10H3Z');
      fill('#d5a7ff','M10 10L12 1L16 10Z');
      fill('#6b32ca','M16 10H21L12 23Z');
      fill('#f1daff','M10 10H16L12 21Z');
      break;
    case 'religion':
      fill('#fff9e4','M12 1L15 8L21 4L18 10L23 12L18 14L21 20L15 16L12 23L9 16L3 20L6 14L1 12L6 10L3 4L9 8Z',3.3);
      fill('#f4bb57','M12 6L16 12L12 18L8 12Z');
      break;
    case 'culture':
      fill('#ff87bd','M7 2L9 6H6Q5 14 9 14L10 5H14L15 14Q19 14 18 6H15L17 2H22Q23 15 15 17V19L19 20V22H5V20L9 19V17Q1 15 2 2Z',3.2);
      fill('#ffdaec','M3 3H6L5 7Q5 13 10 16Q3 15 3 3ZM11 6H13V15H11Z');
      break;
  }
}

const sprites=new Map();
function sprite(name,size) {
  const key=name+size;
  if (!sprites.has(key)) {
    const icon=document.createElement('canvas');
    icon.width=icon.height=size;
    const ctx=icon.getContext('2d');
    ctx.scale(size/26,size/26); ctx.translate(1,1);
    paint(ctx,name);
    sprites.set(key,icon);
  }
  return sprites.get(key);
}

export function symbolIcon(name) {
  const icon=document.createElement('canvas');
  icon.className='yield-icon'; icon.width=icon.height=48;
  icon.setAttribute('aria-hidden','true');
  icon.getContext('2d').drawImage(sprite(name,48),0,0);
  return icon;
}

// A tile can supply nine points or a double-digit district bonus.
// Keep groups together where possible, and never round or drop a yield.
export function symbolRows(yields,mode) {
  if (mode==='off') return [];
  const entries=[];
  for (const id of Object.keys(yieldNames)) {
    const amount=yields[id];
    if (!(amount>0)) continue;
    if (mode==='numbers' || amount>4) entries.push({id,amount});
    else for (let i=0;i<amount;i++) entries.push({id,amount:1});
  }
  if (!entries.length) return [];
  const limit=mode==='numbers'?3:4;
  if (entries.length<=limit) return [entries];
  let cut=Math.ceil(entries.length/2);
  if (entries[cut-1].id===entries[cut].id) {
    for (let i=entries.length-limit;i<=limit;i++) {
      if (i>0 && entries[i-1].id!==entries[i].id) { cut=i; break; }
    }
  }
  return [entries.slice(0,cut),entries.slice(cut)];
}

export function drawSymbols(ctx,rows,p,scale,ratio,bottom) {
  if (!rows.length) return;
  ctx.save();
  ctx.translate(p.x,p.y); ctx.scale(scale,scale);
  ctx.font='900 12px sans-serif'; ctx.textBaseline='middle'; ctx.textAlign='left';
  ctx.strokeStyle=ink; ctx.fillStyle='#ffffff'; ctx.lineWidth=3.3; ctx.lineJoin='round';
  rows.forEach((row,index)=>{
    const y=bottom-14*(rows.length-1-index);
    const width=row.reduce((n,item)=>n+14+(item.amount>1?7*String(item.amount).length:0),0);
    const factor=Math.min(1, (Math.abs(y)>17 ? 47 : 56)/width);
    const size=15*factor;
    let x=-width*factor/2;
    for(const {id,amount} of row) {
      const image=sprite(id,Math.round(size*scale*ratio));
      ctx.drawImage(image,x-0.5*factor,y-size/2,size,size);
      x+=14*factor;
      if (amount>1) {
        const value=String(amount),w=7*value.length*factor;
        ctx.strokeText(value,x-1,y+1,w); ctx.fillText(value,x-1,y+1,w);
        x+=w;
      }
    }
  });
  ctx.restore();
}

const preferenceKey='kingdom-map-yields-v1';
export function installYieldControls(storage,redraw,initiallyVisible=true) {
  const select=document.querySelector('#yield-mode'), toggle=document.querySelector('#toggle-yields');
  const legend=document.querySelector('#yield-legend');
  let enabled=initiallyVisible, style='icons';
  try {
    const saved=JSON.parse(storage?.getItem(preferenceKey) || 'null');
    enabled=saved?.enabled ?? initiallyVisible;
    if (saved?.style==='numbers') style='numbers';
  } catch { /* Storage may be disabled. */ }
  function sync() {
    select.value=enabled?style:'off';
    toggle.setAttribute('aria-pressed',String(enabled));
    toggle.title='産出シンボルを'+(enabled?'隠す':'表示')+'（Y）';
  }
  function change() {
    sync();
    try { storage?.setItem(preferenceKey,JSON.stringify({enabled,style})); } catch { /* Session only. */ }
    redraw();
  }
  toggle.prepend(symbolIcon('food'));
  toggle.onclick=()=>{ enabled=!enabled; change(); };
  select.onchange=()=>{
    enabled=select.value!=='off';
    if (enabled) style=select.value;
    change();
  };
  for (const [id,name] of Object.entries(yieldNames)) {
    const entry=document.createElement('span');
    entry.append(symbolIcon(id),name); legend.append(entry);
  }
  sync();
}
