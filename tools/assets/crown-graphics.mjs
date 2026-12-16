// Native AIPaint sprites. Keep overlays, counts, formation and ownership on the map.
import { Drawing } from './graphics.mjs';
const ink='#152631',shade='#455460',stone='#879999',pale='#dce1cb',cream='#fff1c0',
  wood='#97603d',oak='#d09750',dark='#613f33',gold='#f6cd65',green='#237066',
  leaf='#79b879',blue='#4675a2',sky='#9be6f2',red='#ac4e42',fire='#ff9853',skin='#eab677';
export function crownGraphics(){
  const all=[];
  const sprite=(id,title)=>{
    const category=id.split('-')[0],d=new Drawing(id,title,category==='icon'?24:48,category);
    all.push(d);
    if(d.size===48)d.ellipse(5,38,38,7,'#182f32');
    return d;
  };
  for(const archer of [true,false]){
    const d=archer?sprite('unit-archer','弓兵'):sprite('unit-settler','開拓者');
    const fabric=archer?green:blue;
    d.layer('gear','旅の荷物');
    if(archer){
      for(const x of [5,9,13]){
        d.line(x,10,x+6,25,ink,3);d.line(x,10,x+6,25,oak);d.rect(x-1,8,3,5,cream);
      }
      d.poly([[3,18],[14,15],[20,31],[9,34]],ink);
      d.poly([[5,19],[13,17],[17,30],[11,31]],wood);d.line(6,21,13,19,gold,2);
    }else{
      d.rect(3,15,18,21,ink);d.rect(5,17,14,16,wood);d.rect(3,12,17,9,ink);
      d.rect(5,14,13,5,leaf);d.rect(6,14,11,2,pale);d.rect(9,14,2,19,dark);
      d.rect(5,24,8,6,oak);d.rect(6,25,6,1,gold);
    }
    d.layer('clothes','外套と靴');
    d.rect(13,29,9,13,ink);d.rect(25,30,8,12,ink);d.rect(12,39,11,4,dark);d.rect(25,39,11,4,dark);
    d.poly([[15,17],[30,18],[36,36],[9,37]],ink);
    d.poly([[16,18],[28,19],[33,34],[12,35]],fabric);d.rect(19,21,8,10,archer?leaf:sky);
    d.line(16,21,27,31,wood,2);d.rect(15,29,16,4,dark);d.rect(22,29,4,3,gold);
    d.rect(13,22,6,7,fabric);d.rect(14,26,5,4,skin);
    d.layer('face','顔と頭巾');
    d.ellipse(12,3,22,19,ink);d.ellipse(14,5,17,14,fabric);
    d.rect(17,11,13,8,skin);d.rect(19,12,10,3,cream);d.rect(19,13,2,3,ink);d.rect(26,13,2,3,ink);
    d.rect(16,18,14,4,archer?green:red);d.rect(17,19,8,1,archer?leaf:fire);
    if(archer){
      d.poly([[10,12],[15,4],[24,2],[32,11],[23,9],[17,12]],green);
      d.line(14,9,21,5,leaf,2);d.line(24,8,30,10,leaf);d.rect(22,19,3,3,gold);
      d.layer('crest','弓兵の印');
      for(const [x,y,a,b] of [[32,6,40,14],[40,14,43,25],[43,25,40,34],[40,34,34,41]]){
        d.line(x,y,a,b,ink,5);d.line(x,y,a,b,oak,3);d.line(x,y,a,b,gold);
      }
      d.line(32,6,34,41,pale);d.rect(27,23,13,6,ink);d.rect(29,24,10,3,leaf);d.rect(39,24,5,4,skin);
    }else{
      d.poly([[10,10],[19,3],[28,3],[36,11]],ink);d.poly([[13,10],[20,5],[27,5],[34,10]],oak);
      d.rect(8,9,30,4,ink);d.rect(9,9,28,2,gold);d.rect(16,7,15,2,wood);
      d.line(36,41,39,14,ink,4);d.line(36,41,39,14,oak,2);
      d.rect(28,22,10,7,ink);d.rect(29,23,7,4,blue);d.rect(35,23,5,5,skin);
      d.poly([[40,14],[46,15],[44,18],[46,20],[40,20]],red);
    }
  }
  let d=sprite('unit-ballista','弩砲');
  d.layer('cart','兵種の車輪と台座');
  d.rect(9,23,30,13,ink);d.rect(11,25,26,8,wood);d.rect(10,25,27,2,oak);
  for(const x of [5,29]){
    d.ellipse(x,26,15,17,ink);d.ellipse(x+2,28,11,13,oak);d.ellipse(x+4,30,7,9,dark);
    d.line(x+7,29,x+7,39,stone);d.line(x+3,34,x+11,34,stone);d.rect(x+6,33,3,3,cream);
  }
  d.layer('emblem','金の翼と鋼の紋章');
  d.poly([[2,23],[4,15],[15,10],[33,10],[44,15],[46,23],[39,19],[31,17],[17,17],[9,20]],ink);
  d.poly([[4,19],[6,15],[16,12],[33,12],[42,16],[44,20],[33,15],[15,15]],gold);
  d.line(5,19,23,30,pale,2);d.line(43,19,24,30,pale,2);
  d.rect(19,9,10,29,ink);d.rect(21,10,6,26,wood);d.rect(23,8,2,22,pale);
  d.poly([[24,2],[31,12],[17,12]],ink);d.poly([[24,5],[28,10],[20,10]],pale);
  d.rect(19,23,10,3,gold);d.rect(22,30,4,3,stone);
  function base(id,title) {
    const b=sprite('building-'+id,title);
    b.layer('stone','基壇と石壁');
    b.rect(4,37,40,6,ink);b.rect(6,38,36,3,stone);b.rect(8,38,31,1,pale);
    b.rect(7,19,34,19,ink);b.rect(9,20,30,16,shade);
    return b;
  }
  function roof(b,top,bright){
    b.layer('roof','切妻屋根');
    b.poly([[2,22],[24,5],[46,22]],ink);b.poly([[6,20],[24,8],[42,20]],top);
    b.line(8,18,24,8,bright,2);b.line(6,20,41,20,bright,2);
  }
  d=base('library','図書館');
  for(const x of [10,17,25,33]){d.rect(x,21,5,15,stone);d.rect(x,22,3,13,pale);d.rect(x-1,34,7,2,cream);}
  roof(d,blue,sky);d.rect(20,14,9,4,cream);d.rect(24,14,1,5,wood);d.rect(23,5,3,4,gold);
  d=base('granary','穀物庫');
  d.rect(9,21,30,16,wood);
  for(let x=10;x<=36;x+=5)d.rect(x,21,2,15,oak);
  for(const x of [9,30]){d.line(x,23,x+8,35,dark,2);d.line(x+8,23,x,35,gold,2);}
  d.rect(18,22,12,15,ink);d.rect(20,24,8,13,dark);
  roof(d,red,fire);d.rect(22,13,4,5,ink);
  d.layer('wheat','麦俵');
  for(const x of [6,28,35]){d.ellipse(x,28,9,12,dark);d.ellipse(x+1,29,7,9,gold);d.rect(x,33,9,2,wood);}
  d=base('workshop','工房');
  d.rect(9,20,30,16,dark);d.rect(13,23,14,13,ink);
  d.poly([[14,35],[18,27],[19,31],[22,24],[26,35]],fire);d.ellipse(17,31,6,5,gold);
  roof(d,stone,pale);d.rect(31,6,10,25,ink);d.rect(33,7,6,22,red);d.rect(30,5,12,5,ink);d.rect(31,6,10,2,stone);
  for(const y of [11,17,23])d.rect(33,y,6,1,oak);
  d.ellipse(32,2,5,3,pale);d.ellipse(37,0,6,3,stone);d.rect(7,34,21,3,stone);
  d.ellipse(27,26,15,15,ink);d.ellipse(29,28,11,11,oak);d.ellipse(32,31,5,5,shade);
  for(const [x,y] of [[33,25],[33,37],[26,32],[38,32]])d.rect(x,y,5,4,oak);
  d=base('walls','城壁');
  for(const x of [4,30]){
    d.rect(x,9,14,29,ink);d.rect(x+2,10,10,26,stone);d.rect(x+2,13,3,21,pale);
    d.rect(x,6,5,8,ink);d.rect(x+9,6,5,8,ink);
    for(const i of [1,10])d.rect(x+i,7,3,5,pale);
    d.rect(x+6,16,3,8,ink);d.rect(x+1,27,12,2,shade);
  }
  d.rect(15,20,18,18,stone);for(const x of [14,22,30])d.rect(x,16,5,7,pale);
  d.ellipse(18,24,12,13,ink);d.rect(18,30,12,8,ink);d.rect(20,29,8,9,wood);d.rect(23,29,2,9,dark);
  function icon(id,title){return sprite('icon-'+id,title);}
  function sparkle(g,x,y,c,r=2){
    g.line(x-r,y,x+r,y,c);g.line(x,y-r,x,y+r,c);g.rect(x,y,1,1,cream);
  }
  d=icon('seal','王印');
  d.poly([[5,12],[12,12],[9,23],[6,20],[2,21]],red);d.poly([[12,12],[18,12],[22,21],[18,20],[15,23]],red);
  d.ellipse(3,1,18,18,dark);d.ellipse(4,2,16,16,gold);d.ellipse(6,4,12,12,wood);
  d.poly([[7,7],[10,9],[12,5],[14,9],[17,7],[15,13],[9,13]],cream);d.rect(9,14,6,1,gold);
  d=icon('treasury','臨時徴税');
  for(const [x,y] of [[2,15],[2,11],[2,7],[10,17],[10,13],[10,9],[10,5]]){
    d.ellipse(x,y,12,6,dark);d.ellipse(x,y-1,12,5,oak);d.ellipse(x+1,y,10,3,gold);d.rect(x+3,y,4,1,cream);
  }
  sparkle(d,19,3,cream);
  d=icon('academy','賢者招集');
  d.ellipse(3,2,18,18,blue);d.ellipse(5,4,14,14,ink);d.line(6,6,17,16,gold);d.line(17,6,6,16,gold);
  sparkle(d,12,11,sky,7);sparkle(d,18,4,cream);d.rect(11,18,2,4,gold);d.rect(7,21,10,2,oak);
  d=icon('relief','全軍救護');
  for(const x of [0,1]){
    const m=n=>x?23-n:n;
    for(let y=0;y<3;y++)d.line(m(2+y),5+4*y,m(9),10+3*y,y%2?sky:cream,3);
  }
  d.ellipse(6,6,12,14,green);d.rect(10,8,4,10,cream);d.rect(8,11,8,4,cream);
  d=icon('heal','治癒');
  d.poly([[10,21],[3,15],[2,6],[10,9],[13,18]],green);
  d.poly([[11,19],[12,8],[22,2],[21,13],[15,19]],leaf);d.line(11,21,18,9,pale,2);sparkle(d,7,6,cream,4);sparkle(d,19,18,gold);
  d=icon('arcane-bolt','魔弾');
  d.poly([[1,4],[17,8],[21,15],[16,20],[7,17]],blue);d.line(3,9,14,16,sky,2);d.line(8,3,15,11,sky,2);
  d.ellipse(10,9,12,12,'#937bf2');d.ellipse(12,11,8,8,sky);d.ellipse(13,12,5,5,cream);
  d=icon('arcane-wave','魔力波');
  for(let i=0;i<3;i++){
    const y=5+i*6;d.line(2,y+2,9,y-2,'#957fde',3);d.line(10,y-2,15,y+1,sky,3);d.line(16,y+1,21,y-2,cream,2);
  }
  d=icon('medal','戦功勲章');
  d.poly([[2,1],[9,1],[14,10],[7,10]],red);d.poly([[14,1],[21,1],[16,10],[9,10]],sky);
  d.ellipse(4,7,16,16,oak);d.ellipse(5,8,14,14,gold);d.ellipse(7,10,10,10,dark);
  sparkle(d,12,15,cream,4);
  d=icon('tower','白銀の塔');
  d.rect(7,7,10,14,blue);d.rect(9,7,4,14,pale);d.rect(11,11,2,4,ink);
  d.poly([[4,9],[12,1],[20,9]],sky);d.rect(5,19,14,3,stone);sparkle(d,16,5,cream);
  d=icon('gate','黄金の門');
  d.rect(3,5,18,16,wood);d.rect(5,6,14,15,gold);d.ellipse(8,8,8,10,dark);d.rect(8,13,8,9,ink);
  d.rect(2,4,20,3,cream);d.rect(10,2,4,7,gold);d.rect(4,17,3,5,oak);d.rect(17,17,3,5,oak);
  d=icon('spring','星詠の泉');
  d.ellipse(2,14,20,8,blue);d.ellipse(4,14,16,6,sky);d.ellipse(7,15,10,4,'#9770cb');
  d.poly([[12,1],[17,10],[12,17],[7,10]],'#b4a0ff');d.poly([[12,3],[12,14],[9,10]],cream);sparkle(d,19,6,sky);sparkle(d,4,11,pale);
  return all;
}
