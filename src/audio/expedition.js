// Short, original two-voice cues. Rendered once per audio context and reused
// on GameAudio's effect bus, including its normal mute and volume controls.
const phrases = new Map([
  ['se-cavern', [392,294,196]],
  ['se-snare', [1175,622,311,147]],
  ['se-treasure', [659,988,1319]],
  ['se-distress', [330,311,220,196]],
  ['se-homeward', [392,494,587,784,988]],
]);
export function expeditionBuffer(context,id) {
  const notes=phrases.get(id);
  if (!notes) return null;
  const rate=context.sampleRate, step=id==='se-snare' ? .044 : .085;
  const buffer=context.createBuffer(1,Math.ceil(rate*(notes.length*step+.24)),rate);
  const samples=buffer.getChannelData(0);
  notes.forEach((hz,i)=>{
    const start=Math.round(i*step*rate);
    for(let j=start;j<samples.length;j++) {
      const t=(j-start)/rate, phase=2*Math.PI*hz*t;
      const env=Math.min(1,t*450)*Math.exp(-t*17);
      samples[j]+=.24*env*(Math.sin(phase)+.38*Math.sin(phase*2.01)+.15*Math.sin(phase*4.03));
    }
  });
  return buffer;
}
