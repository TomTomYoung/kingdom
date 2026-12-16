// Deterministic stereo sound design applied to the new AIMusic performances.
// The browser fallback and the release renderer run this same function.
const tau = 2 * Math.PI;
function textures(pcm, project) {
  const {left,right,sampleRate:rate}=pcm;
  const key=project.id.slice(3);
  let seed=73231;
  const noise=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return (seed>>>0)/2147483648-1;};
  function layer(offset,seconds,level,pan,fn) {
    const start=Math.round(offset*rate),n=Math.min(Math.floor(seconds*rate),left.length-start);
    for(let i=0;i<n;i++){
      const t=i/rate,x=i/n,p=typeof pan==='number'?pan:pan(x);
      const v=level*fn(t,x)*Math.min(1,i/54,(n-i)/270);
      left[start+i]+=v*(1-p*.68);right[start+i]+=v*(1+p*.68);
    }
  }
  function whoosh(length,volume,slow=false){
    let low=0,mid=0;
    layer(0,length,volume,x=>1.65*x-.86,(_,x)=>{
      const n=noise();low+=(n-low)*.032;mid+=(n-mid)*(slow?.12:.59-x*.43);
      return (mid-low)*Math.sin(Math.PI*x)**1.45;
    });
  }
  function impact(time,depth,duration,vol){
    let lo=0;
    layer(time,duration,vol,0,(t,x)=>{
      lo+=(noise()-lo)*.18;
      return (lo*1.56+Math.sin(tau*(depth*t+2.6*(1-Math.exp(-47*t))))*.82)*Math.exp(-x*6.4);
    });
  }
  function metal(time,freq,level){
    [1,1.49,2.21,2.78,4.03].forEach((r,i)=>{
      layer(time+i*.001,.57,level/(i+1),i%2?.24:-.17,(t,x)=>Math.sin(tau*t*freq*r)*Math.exp(-x*(5+i*2)));
    });
  }
  if(['melee','miss','ranged','pierce','siege','breach','loss','defeated'].includes(key))whoosh(key==='miss'?.22:.145,.15);
  if(key==='melee'){impact(.122,109,.25,.17);metal(.126,1075,.058);}
  if(key==='ranged'||key==='pierce'){
    const heavy=key==='pierce';
    layer(.012,.155,.042,x=>x-.5,t=>Math.sin(tau*((heavy?510:1400)*t-1080*t*t))*Math.exp(-t*14));
    impact(.15,heavy?94:158,.22,.13);
    if(heavy){impact(.241,86,.26,.1);metal(.166,721,.041);}
  }
  if(['siege','breach','defeated','loss'].includes(key)){
    impact(.101,56,.61,.24);
    for(let i=0;i<(key==='breach'?16:7);i++)impact(.15+i*.044,115+noise()*69,.12,.077/(1+i*.22));
    if(key==='defeated')metal(.21,887,.047);
  }
  if(key==='bolt'||key==='wave'){
    const wide=key==='wave',d=wide?.38:.21;
    whoosh(d,.18,true);
    for(const [r,p] of [[1,-.43],[1.51,.42],[2.005,.1]]){
      layer(.002,d,.045/r,p,(t,x)=>Math.sin(tau*r*(190*t+720*t*x*x))*(1-x*x));
    }
    impact(wide?.205:.16,wide?67:116,.39,.16);
    if(wide)metal(.27,1236,.036);
  }
  if(['seal','festival','treasury','research','academy','recovery','relief','site'].includes(key)){
    const glitter=key==='treasury'?10:4;
    for(let i=0;i<glitter;i++)metal(.015+.059*i,[1174.66,1760,2349.32,2959.96][i%4],.018);
  }
  if(['muster','found','capture','feat'].includes(key))impact(.008,116,.23,.1);
  if(['rest','relief','recovery'].includes(key))whoosh(.62,.043,true);
}
function orchestra(pcm,project,loop){
  const {left,right,sampleRate:rate}=pcm;
  for(const note of project.tracks[0].notes){
    const f=440*2**((note.pitch-69)/12),start=Math.round(note.start*rate/(8*project.tempo));
    const seconds=note.duration/(8*project.tempo);
    const gain=note.velocity/127*(project.id==='bgm-crown-dawn'?.039:.062);
    for(let i=0;i<(seconds+.125)*rate;i++){
      const j=loop?(start+i)%left.length:start+i;
      if(j>=left.length)break;
      const t=i/rate,env=Math.min(1,t/.04,(seconds+.125-t)/.125);
      const ph=tau*f*t+.09*Math.sin(t*30)*Math.min(1,t*4),tone=gain*env;
      const body=.58*Math.sin(ph*.5)+.37*Math.sin(ph*1.5)+.18*Math.sin(ph*2.5);
      left[j]+=tone*(body+.43*Math.sin(ph*1.002));
      right[j]+=tone*(body+.43*Math.sin(ph*.998));
    }
  }
}
export function finishCrown(pcm,project) {
  const {left,right,sampleRate:rate}=pcm;
  const loop=project.id.startsWith('bgm-'),long=loop||['se-victory','se-defeat','se-draw'].includes(project.id);
  if(long)orchestra(pcm,project,loop);else textures(pcm,project);
  const n=left.length,dryL=left.slice(),dryR=right.slice();
  // Early reflections, then a pair of darker cross-channel returns.
  const reflections=long?[[.023,.098],[.045,.084],[.079,.072],[.131,.063],[.187,.047],[.271,.038],[.39,.021],[.478,.012]]:
    [[.016,.108],[.032,.082],[.068,.059],[.109,.043],[.176,.028],[.227,.015]];
  for(const [time,level] of reflections) {
    const a=Math.round(time*rate),b=Math.round(time*1.115*rate);
    for(let i=0;i<n;i++){
      if(loop||i>=a)left[i]+=dryR[i>=a?i-a:i+n-a]*level;
      if(loop||i>=b)right[i]+=dryL[i>=b?i-b:i+n-b]*level;
    }
  }
  let peak=0,power=0;
  for(let i=0;i<n;i++){
    if(!loop){const fade=Math.min(1,(n-1-i)/(.085*rate));left[i]*=fade;right[i]*=fade;}
    peak=Math.max(peak,Math.abs(left[i]),Math.abs(right[i]));
    power+=left[i]**2+right[i]**2;
  }
  const gain=loop?Math.min(.61/peak,.063/Math.sqrt(power/(2*n))):Math.min(2,(long?.285:.276)/peak);
  for(let i=0;i<n;i++){left[i]*=gain;right[i]*=gain;}
  return pcm;
}
