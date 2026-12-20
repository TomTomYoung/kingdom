// The canonical JSON stays portable. Compression is only a browser-storage
// envelope. Bound expanded data before parsing and revalidate normally.
const tag='kingdom-gz1:';
const limit=64*1024*1024;
async function transform(bytes,stream) {
  const reader=new Blob([bytes]).stream().pipeThrough(stream).getReader();
  const chunks=[];
  let size=0;
  for (;;) {
    const {done,value}=await reader.read();
    if (done) break;
    if ((size+=value.byteLength)>limit) {
      await reader.cancel();
      throw Error('セーブデータの展開上限を超えています');
    }
    chunks.push(value);
  }
  return new Uint8Array(await new Blob(chunks).arrayBuffer());
}
export async function compressSave(json) {
  if (typeof CompressionStream==='undefined' || typeof DecompressionStream==='undefined') return json;
  const bytes=new TextEncoder().encode(json);
  if (bytes.length>limit) throw Error('セーブデータの容量が上限を超えています');
  const packed=await transform(bytes,new CompressionStream('gzip'));
  let binary='';
  for (let i=0;i<packed.length;i+=8192) binary+=String.fromCharCode(...packed.subarray(i,i+8192));
  return tag+btoa(binary);
}
export function packedSave(data) {return data.startsWith(tag);}
export async function decompressSave(data) {
  if (!packedSave(data)) return data;
  if (typeof DecompressionStream==='undefined') throw Error('圧縮セーブを開けないブラウザです');
  const bytes=Uint8Array.from(atob(data.slice(tag.length)),c=>c.charCodeAt(0));
  return new TextDecoder('utf-8',{fatal:true}).decode(await transform(bytes,new DecompressionStream('gzip')));
}
