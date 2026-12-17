// Opaque RGB swatches, with zero reserved for empty pixels. The same integer
// rasterizer is used for the map, portraits and the illustrated field guide.
export const palette = hex => hex.split(' ').map(x => parseInt(x,16));
export function pixels(width,height) {
  const data=new Uint32Array(width*height);
  const dot=(c,x,y)=>{
    x=Math.round(x); y=Math.round(y);
    if(x>=0 && y>=0 && x<width && y<height) data[y*width+x]=c;
  };
  const box=(c,x,y,w,h)=>{
    x=Math.round(x); y=Math.round(y);
    const left=Math.max(0,x), right=Math.min(width,x+w);
    if (right<=left) return;
    for(let i=Math.max(y,0);i<Math.min(height,y+h);i++) data.fill(c,i*width+left,i*width+right);
  };
  const oval=(c,x,y,w,h)=>{
    for(let dy=-h;dy<=h;dy++) {
      const dx=Math.round(w*Math.sqrt(1-dy*dy/(h+.32)**2));
      box(c,x-dx,y+dy,2*dx+1,1);
    }
  };
  const line=(c,x,y,u,v,size=1)=>{
    const steps=Math.ceil(Math.max(1,Math.abs(x-u),Math.abs(y-v)));
    for(let i=0;i<=steps;i++) {
      const a=x+(u-x)*i/steps, b=y+(v-y)*i/steps;
      if(size===1) dot(c,a,b); else box(c,a,b,size,size);
    }
  };
  const poly=(c,...points)=>{
    let top=height,bottom=0;
    for(let i=1;i<points.length;i+=2) {
      top=Math.min(top,points[i]); bottom=Math.max(bottom,points[i]);
    }
    for(let y=Math.max(Math.floor(top),0);y<Math.min(height,bottom);y++) {
      const xs=[];
      for(let i=0,j=points.length-2;i<points.length;j=i,i+=2) {
        const a=points[j+1],b=points[i+1];
        if((y<a)!==(y<b)) xs.push(Math.round(points[j]+(y-a)*(points[i]-points[j])/(b-a)));
      }
      xs.sort((a,b)=>a-b);
      for(let i=1;i<xs.length;i+=2) box(c,xs[i-1],y,xs[i]-xs[i-1]+1,1);
    }
  };
  function finish(outline=0) {
    const canvas=document.createElement('canvas');
    canvas.width=width; canvas.height=height;
    const ctx=canvas.getContext('2d'), image=ctx.createImageData(width,height);
    for(let i=0;i<data.length;i++) {
      let c=data[i];
      if(!c && outline && (data[i-width]||data[i+width]||(i%width && data[i-1])||(i%width!==width-1 && data[i+1]))) c=outline;
      if (!c) continue;
      const k=i*4;
      image.data[k]=c>>16; image.data[k+1]=(c>>8)&255; image.data[k+2]=c&255; image.data[k+3]=255;
    }
    ctx.putImageData(image,0,0);
    return canvas;
  }
  return {dot,box,oval,line,poly,finish};
}
