import { palette, pixels } from './pixel.js';

// Explicit art direction for each unit. Columns are head or chassis, implement,
// off hand, livery, silhouette. Do not derive equipment from combat stats.
export const costumes={
  狩猟犬:'hound',
  哨戒艇:'cutter oars sail blue ship',
  弩砲艦:'ballista bolt sail red ship',
  装甲艦:'iron gun stack moss ship',
  settler:'straw hoe pack amber coat',
  warrior:'band axe round red hide',
  狩人:'fox bow quiver moss hide',
  投石兵:'band sling pouch amber hide',
  斥候:'hood knife torch moss coat',
  呪術師:'antler skull charm violet robe',
  獣使い:'fox whip claw amber hide',
  薬草師:'kerchief herb basket mint robe',
  狂戦士:'horn axe axe red hide',
  洞窟案内人:'lamp pick torch amber coat',
  語り部:'feather lute scroll blue robe',
  追跡者:'band spear quiver moss coat',
  archer:'feather bow quiver moss coat',
  槍兵:'bronze spear round amber mail',
  剣兵:'bronze sword round blue mail',
  盾兵:'bronze knife tower red mail',
  戦車兵:'chariot spear round red horse',
  神官:'mitre sun scroll ivory robe',
  魔術師:'wizard orb book blue robe',
  奴隷兵:'band club chain rust hide',
  遺跡調査員:'straw pick scroll sand coat',
  陣立師:'plume flag book violet mail',
  決闘士:'feather rapier knife red coat',
  ballista:'ballista - - amber engine',
  重装歩兵:'plume spear tower blue mail',
  軍団兵:'plume sword tower red mail',
  長槍兵:'bronze pike round rust mail',
  騎兵:'bronze spear round blue horse',
  弩兵:'cap crossbow quiver rust coat',
  軍旗兵:'plume flag round red mail',
  工兵:'cap hammer pack amber coat',
  測量士:'straw rod scroll moss coat',
  兵站官:'bronze flag pack moss mail',
  遊撃兵:'hood axe knife rust coat',
  騎士:'knight lance kite blue horse',
  重騎士:'knight mace tower red horse',
  長弓兵:'hood longbow quiver moss mail',
  近衛兵:'knight halberd tower ivory mail',
  聖騎士:'wing sword cross ivory horse',
  暗黒騎士:'horn scythe kite night horse',
  僧侶:'hood sun book ivory robe',
  盗賊:'mask knife pouch night coat',
  迷宮斥候:'hood crossbow torch mint coat',
  軍師:'scholar fan scroll blue robe',
  影騎士:'horn sword knife night mail',
  魔法剣士:'wing rune book violet mail',
  元素術師:'wizard fire orb red robe',
  結界術師:'mitre orb kite mint robe',
  召喚術師:'antler star book violet robe',
  死霊術師:'skull skull fire night robe',
  錬金術師:'goggles flask book amber robe',
  暗殺者:'mask claw knife violet coat',
  魔物使い:'horn whip orb violet robe',
  遺物鑑定士:'scholar lens pack sand robe',
  魔導参謀:'wizard flag scroll mint robe',
  封術師:'kerchief charm scroll red robe',
  銃士:'tricorne musket rapier blue coat',
  銃騎兵:'tricorne musket knife red horse',
  砲兵:'cannon - - red engine',
  擲弾兵:'bear bomb torch rust coat',
  魔導銃士:'tricorne rifle orb violet coat',
  ゴーレム:'stone - - sand titan',
  飛竜騎兵:'horn lance kite red wyvern',
  軍医:'medic flask medical ivory coat',
  迷宮技師:'lamp wrench pack mint coat',
  戦術教官:'tricorne rapier scroll red coat',
  賞金稼ぎ:'brim pistol pistol rust coat',
  歩兵:'cap rifle pack moss coat',
  狙撃兵:'brim sniper scope moss coat',
  機関銃兵:'steel gatling ammo rust mail',
  重砲兵:'howitzer - - moss engine',
  蒸気戦車:'steam - - amber engine',
  装甲ゴーレム:'plate - - rust titan',
  飛行船:'zeppelin - - amber engine',
  補給兵:'steel crate pack moss coat',
  坑道技師:'lamp pick bomb rust coat',
  工兵参謀:'cap wrench scroll blue coat',
  機巧破り:'goggles pistol wrench night coat',
  機械化歩兵:'visor rifle ammo moss mail',
  特殊部隊:'mask pistol scope night mail',
  戦車:'tank - - moss engine',
  自走砲:'spg - - sand engine',
  戦闘機:'fighter - - blue engine',
  爆撃機:'bomber - - moss engine',
  魔導機兵:'mech - - violet titan',
  対魔法兵:'visor crossbow tower mint mail',
  救難隊員:'medic hook medical red mail',
  作戦参謀:'officer pistol scroll blue coat',
  幻影狩り:'goggles sniper orb violet coat',
  強化人間:'visor claw claw red mail',
  自律機兵:'bot - - blue titan',
  群体機兵:'swarm - - mint engine',
  転移兵:'visor rune portal mint coat',
  重力術師:'halo orb portal violet robe',
  古代巨神兵:'ancient - - amber titan',
  竜王騎士:'wing rune kite amber wyvern',
  時空術師:'wizard clock portal blue robe',
  次元探検家:'goggles lens portal mint coat',
  予見者:'veil star scroll violet robe',
  時の追手:'mask clock knife blue mail',
  神聖騎士:'wing lance cross ivory angel',
  大天使:'halo sun sword ivory angel',
  魔神:'demon axe fire red fiend',
  古龍:'dragon - - red wyrm',
  世界樹の守護者:'tree - - moss titan',
  次元竜:'rift - - violet wyrm',
  大賢者:'scholar star book ivory robe',
  神の化身:'halo fire orb amber angel',
  神域の巡礼者:'veil sun pack sand robe',
  神託官:'mitre star scroll blue robe',
  真名の狩人:'antler longbow charm night angel',
};

const colors={
  red:palette('521e39 892136 c33536 e8543e ff9960 ffd290'),
  blue:palette('172852 224585 3169b4 4a98d9 84dcfc d4fbff'),
  moss:palette('153835 275641 418146 7aaf42 b8dc59 f5ffaa'),
  mint:palette('123951 18576a 258882 3cc1a3 88fade cdffed'),
  violet:palette('352150 59308a 8140b1 a36dee dfafff f9e8ff'),
  amber:palette('592e26 974225 c57224 f7a637 ffd568 fff3b3'),
  rust:palette('442333 773737 96442f c76739 f79557 ffd69f'),
  ivory:palette('39405c 61678b 8795b6 c1d1e6 fff3cd ffffee'),
  sand:palette('503730 815437 a67249 c5945b eac486 fff0ba'),
  night:palette('191831 292445 423864 644e90 9981bb f580bd'),
};
const ink=0x111329,white=0xfffadc,skin=0xffc889,shadow=0xc57652,wood=0x753c2b;
const metal=palette('25213b 393854 566183 879bc0 c9e1ef f1fff6');
const gold=colors.amber,fire=colors.red,light=colors.mint;

function wingPair(p,c,bat) {
  const {poly,line}=p;
  for(const d of [-1,1]){
    const x=n=>23+n*d;
    if(bat){
      poly(c[0],x(3),25,x(17),6,x(22),4,x(20),13,x(22),27,x(16),24,x(10),31);
      for(let i=0;i<3;i++)poly(c[2],x(18),10,x(21-i*4),24,x(18-i*4),22);
      line(c[4],x(8),20,x(18),7,2);line(gold[4],x(18),7,x(21),4);
    } else {
      for(let i=3;i>=0;i--){
        const y=4+i*7;
        poly(c[1],x(2),22,x(12),y+6,x(22),y,x(19),y+9,x(9),y+14,x(3),30);
        poly(c[4],x(4),21,x(14),y+6,x(22),y,x(17),y+8,x(9),y+12);
        line(c[5],x(13),y+7,x(21),y+1);
      }
    }
  }
}

function mount(p,c,winged,chariot) {
  const {box,line,oval,poly,dot}=p;
  const m=winged?c:c===colors.night?metal:colors.sand;
  if(winged)wingPair(p,c,true);
  for(const x of [12,18,30,35]){
    line(m[0],x,34,x-2,42,4);box(ink,x-3,43,5,2);line(m[3],x,37,x-2,41,2);
  }
  poly(m[0],31,26,39,26,44,39,36,35);
  oval(m[0],24,32,15,7); oval(m[3],23,30,15,6);
  box(c[0],19,31,14,6);box(c[3],20,31,12,4);box(gold[4],19,35,14,1);
  poly(m[1],9,32,11,16,18,15,24,31,18,35);
  poly(m[4],9,32,11,16,16,17,18,29);
  poly(m[0],3,24,11,15,10,10,15,15,19,11,18,22,8,30,4,29);
  poly(m[3],4,24,11,16,17,17,14,23,7,29,4,28);
  box(m[5],6,23,4,2);box(ink,10,19,3,2);dot(white,10,19);
  line(gold[4],7,22,11,26);line(ink,10,26,21,27);
  if(winged){line(gold[4],14,16,4,9,2);box(white,6,29,2,2);}
  if(chariot){
    poly(c[0],22,26,43,23,41,39,23,38);box(c[3],25,27,15,8);
    for(const [size,col] of [[8,ink],[7,gold[4]],[6,wood],[3,gold[2]],[1,white]])oval(col,34,37,size,size);
    for(let i=0;i<4;i++)line(gold[4],34,37,34+6*Math.cos(i*1.57),37+6*Math.sin(i*1.57));
  }
}

function headgear(p,c,hat) {
  const {box,oval,poly,line,dot}=p;
  const b=['bronze','plume','wing','mitre'].includes(hat)?gold:metal;
  const hood=['mask','hood','veil','kerchief','fox','antler'].includes(hat);
  const helm=['knight','horn','wing','visor','demon','bronze','plume','steel','lamp'].includes(hat);
  const hair=hat==='halo'||hat==='veil'?gold:hat==='scholar'?metal:colors.rust;
  oval(ink,23,16,10,9);oval(hood?c[1]:hair[1],23,15,9,8);
  box(shadow,15,14,15,9);box(skin,15,15,13,7);box(skin,17,21,8,2);
  box(0xffe6ac,15,16,3,3);box(shadow,27,20,3,2);
  for(const x of [16,23]){
    box(ink,x,17,2,4);dot(white,x,17);box(ink,x-1,16,4,1);
  }
  box(hair[3],28,13,3,6);box(hair[2],25,13,3,3);
  if(hood||helm){
    const a=hood?c:b;
    oval(a[0],23,12,10,6);oval(a[2],23,11,9,5);oval(a[3],21,10,6,3);
    box(a[4],17,9,6,2);box(a[5],16,11,3,1);
    box(a[1],29,13,4,10);box(a[3],28,14,2,7);
    box(a[0],13,15,16,2);box(a[4],13,14,17,1);
    if(hood){
      poly(c[2],13,16,18,7,26,6,35,17,31,15,21,12);
      line(c[4],13,16,20,11);line(c[3],20,11,30,15);
    }else if(hat!=='steel')box(gold[4],20,8,2,10);
  }
  if(['mask','visor','knight','horn','wing','demon','veil','skull'].includes(hat)){
    box(ink,14,17,14,6);box(hat==='visor'?light[4]:c[4],15,18,11,1);
    if(hat!=='visor')box(ink,19,18,3,1);
    box(helm?b[2]:c[1],15,20,12,4);
    for(let x=17;x<27;x+=3)box(ink,x,21,1,3);
  }
  if(['horn','demon','antler','fox','wing'].includes(hat)){
    for(const d of [-1,1]){
      const x=22+8*d;
      if(hat==='antler'){
        line(wood,x,12,x+d*5,3,2);line(gold[4],x,12,x+d*5,3);line(gold[3],x+d*3,7,x+d*7,6,2);
      } else if(hat==='fox'){
        poly(wood,x-d*4,10,x+d,3,x+d*2,13);line(skin,x+d,7,x,10,2);
      } else if(hat==='wing'){
        for(let j=0;j<3;j++)line(white,x,14+j,x+d*(7-j),5+j*4,2);
      } else {
        poly(gold[3],x,15,x+7*d,11,x+6*d,3,x+3*d,9,x-d*2,10);
        line(white,x+6*d,4,x+4*d,9);
      }
    }
  }
  switch(hat){
    case 'band': case 'feather':
      box(c[3],13,12,19,3);box(c[5],13,12,14,1);line(c[2],31,13,38,19,2);
      if(hat==='feather')poly(white,26,12,30,4,38,2,34,8);
      break;
    case 'straw': case 'brim': case 'tricorne': case 'wizard': {
      const a=hat==='straw'?gold:hat==='brim'?colors.rust:c;
      oval(a[0],22,13,15,4);oval(a[3],22,12,15,3);
      if(hat==='wizard'){
        poly(a[2],10,13,20,2,32,3,26,6,32,14);line(a[4],12,12,20,3,2);box(gold[4],13,11,18,2);
      }else if(hat==='tricorne'){
        poly(a[0],8,7,18,11,23,4,28,11,37,6,33,15,13,15);
        line(gold[4],9,8,17,12);line(gold[4],27,12,36,7);
        poly(white,27,9,32,2,38,3,34,7);
      }else {
        oval(a[2],23,10,9,5);oval(a[4],21,8,6,2);box(c[0],13,11,19,2);
        if(hat==='straw')for(let i=0;i<6;i++)dot(white,11+i*4,14);
      }
      break;
    }
    case 'skull': case 'lamp': {
      oval(gold[2],21,11,5,4);oval(hat==='skull'?white:gold[5],21,11,4,3);
      if(hat==='skull'){box(ink,18,11,2,2);box(ink,22,11,2,2);}
      break;
    }
    case 'knight': case 'plume':
      poly(c[1],19,8,21,2,33,2,39,13,33,11,29,6);
      line(c[4],22,3,32,3,2);line(c[3],32,4,37,10,2);box(gold[4],20,5,5,3);break;
    case 'scholar': case 'mitre': case 'bear':
      box(c[0],15,5,16,10);box(c[2],16,5,12,8);box(c[4],17,5,3,7);
      if(hat==='mitre')poly(c[4],15,7,22,1,30,7);
      if(hat==='scholar'){box(ink,10,5,26,3);line(gold[3],33,7,34,15);box(white,18,22,8,6);}
      if(hat==='bear')oval(ink,23,8,9,6);
      box(gold[4],15,13,16,2);box(gold[4],21,7,2,6);break;
    case 'cap': case 'officer': case 'medic':
      oval(c[1],23,11,10,5);oval(c[3],21,10,9,4);box(ink,10,14,20,2);
      if(hat==='officer'){box(c[2],12,6,22,5);box(gold[4],13,11,19,2);}
      if(hat==='medic'){box(white,14,8,15,6);box(fire[3],20,7,2,7);box(fire[3],18,10,6,2);}
      break;
    case 'goggles':
      box(ink,13,10,20,4);for(const x of [17,25]){oval(gold[3],x,12,4,4);oval(light[2],x,12,3,3);box(white,x-1,10,2,2);}break;
    case 'halo':
      oval(gold[4],23,4,11,3);oval(0,23,4,8,1);box(white,18,2,9,1);break;
  }
}

// Weapons share a grip at (10,29). Mirror the tools held in the other hand.
function equipment(p,c,tool,right) {
  const X=x=>right?47-x:x;
  const box=(a,x,y,w,h)=>p.box(a,X(x)-(right?w-1:0),y,w,h);
  const oval=(a,x,y,w,h)=>p.oval(a,X(x),y,w,h);
  const line=(a,x,y,u,v,w=1)=>p.line(a,X(x)-(right?w-1:0),y,X(u)-(right?w-1:0),v,w);
  const poly=(a,...xy)=>p.poly(a,...xy.map((v,i)=>i%2?v:X(v)));
  function shaft(h=10,end=40){
    line(ink,7,h,10,end,3);line(wood,7,h,10,end,2);line(gold[3],7,h,10,end);
  }
  function orb(x,y,a) {
    oval(ink,x,y,5,5);oval(a[2],x,y,4,4);oval(a[4],x-1,y-1,3,3);box(white,x-2,y-3,2,2);
  }
  function cross(x,y,col){
    box(col,x-1,y-4,3,9);box(col,x-4,y-2,9,3);
  }
  switch(tool){
    case 'round': case 'kite': case 'tower': case 'cross': {
      const a=tool==='round'?gold:metal;
      if(tool==='round'){oval(ink,11,31,9,9);oval(a[3],11,31,8,8);oval(c[1],11,31,6,6);}
      else if(tool==='tower'){box(ink,3,18,16,24);box(gold[4],4,19,14,22);box(c[1],5,21,12,18);box(c[3],6,21,4,18);}
      else {
        poly(a[4],2,24,10,19,19,24,17,35,10,43,3,35);
        poly(c[2],4,25,10,21,17,25,15,34,10,40,5,34);
        poly(c[3],4,25,10,21,10,40,5,34);
      }
      if(tool==='cross'||tool==='tower')cross(10,30,tool==='cross'?fire[3]:gold[4]);
      else {oval(gold[2],11,31,3,3);oval(gold[4],10,30,2,2);box(white,9,29,2,2);}
      return;
    }
    case 'sword': case 'knife': case 'rune': case 'rapier': case 'lance': {
      const h={sword:7,knife:15,rune:6,rapier:5,lance:2}[tool];
      const a=tool==='rune'?light:metal;
      const w=tool==='rapier'?1:tool==='lance'?5:3;
      poly(a[1],4,h,9+w,22,10,27,9-w,24);
      poly(a[4],4,h,9,23,9-w,24);
      line(a[5],4,h,9,23);line(gold[2],4,25,14,23,3);line(gold[5],4,25,14,23);
      line(wood,9,25,11,34,2);box(gold[4],10,34,4,2);
      if(tool==='rune')for(let i=0;i<3;i++)box(white,6+i,13+i*4,3,2);
      break;
    }
    case 'bow': case 'longbow': case 'crossbow': {
      const h=tool==='longbow'?4:11;
      if(tool==='crossbow'){
        line(wood,8,9,10,36,4);line(metal[4],9,7,10,29);
        line(gold[2],1,19,9,14,2);line(gold[2],9,14,18,17,2);
        line(white,1,19,10,25);line(white,10,25,18,17);
      }else{
        line(white,10,h,12,42);line(wood,10,h,3,22,3);line(wood,3,22,4,31,3);line(wood,4,31,12,41,3);
        line(gold[4],10,h,3,22);line(gold[4],3,22,4,31);line(gold[4],4,31,12,41);
        line(white,2,27,17,25);poly(metal[4],1,27,6,23,6,30);
      }
      break;
    }
    case 'quiver':
      for(let i=0;i<3;i++){const x=4+i*3;line(gold[3],x,10+i,x+5,31);box(white,x,9+i,2,5);}
      line(wood,5,20,10,33,6);line(gold[4],5,20,10,33);box(gold[3],5,21,7,2);break;
    case 'axe': case 'halberd': case 'pick': case 'hammer': case 'hoe': case 'scythe':
      shaft(8);
      if(tool==='pick'||tool==='scythe'){
        poly(metal[2],1,10,8,8,16,9,21,18,13,13,7,12,1,15);
        line(white,1,12,9,9);line(metal[4],10,9,19,14);
        if(tool==='scythe')line(c[4],18,14,21,22,2);
      }else if(tool==='axe'||tool==='halberd'){
        poly(metal[3],2,6,8,10,13,8,14,17,8,13,1,18);
        line(white,2,7,1,16,2);line(metal[5],12,9,13,15);
        if(tool==='halberd')poly(gold[4],5,9,7,1,10,9);
      }else {
        box(metal[1],2,9,12,7);box(metal[3],2,9,11,4);box(white,2,9,10,1);
        if(tool==='hoe')box(metal[4],2,13,4,7);
      }
      box(gold[4],7,10,3,5);break;
    case 'spear': case 'pike': case 'rod': case 'flag': case 'hook': case 'wrench':
      shaft(5,42);
      if(tool==='flag'){
        poly(c[0],7,4,18,5,29,2,25,9,30,14,18,17,7,14);
        poly(c[3],7,4,18,5,29,2,25,8,17,10,7,8);box(gold[4],9,4,2,11);cross(16,10,white);
      }else if(tool==='hook'||tool==='wrench'){
        oval(metal[3],7,10,6,6);box(0,5,4,5,7);box(white,2,8,2,5);
        if(tool==='hook')box(0,9,3,5,9);
      }else if(tool==='rod'){
        line(gold[3],1,13,15,11,2);box(white,7,6,3,4);
      }else{
        const h=tool==='pike'?1:5;
        poly(metal[3],3,15,7,h,11,14,7,18);poly(white,3,15,7,h,7,17);box(gold[4],6,17,4,2);
      }
      break;
    case 'club': case 'mace':
      shaft();oval(tool==='club'?wood:metal[2],7,14,5,8);
      for(let i=0;i<4;i++)box(tool==='club'?gold[3]:white,3+i%2*4,9+i*3,3,2);
      break;
    case 'skull': case 'star': case 'fire': case 'sun': case 'torch': case 'orb': case 'lens': case 'clock': {
      shaft(14);
      if(tool==='torch'||tool==='fire'){
        poly(fire[2],7,19,2,13,4,6,6,9,9,2,13,13,10,19);
        poly(gold[4],7,18,4,13,8,8,10,16);box(white,6,14,2,4);
      } else if(tool==='skull'){
        oval(white,7,12,6,6);box(white,4,15,7,5);
        box(ink,3,11,3,3);box(ink,9,11,3,3);box(ink,6,16,1,4);
      } else if(tool==='sun'){
        oval(gold[2],7,12,6,6);oval(gold[4],7,12,5,5);cross(7,12,white);
      } else if(tool==='star'){
        for(let i=0;i<4;i++)line(gold[4],7+6*Math.sin(i*.79),12+6*Math.cos(i*.79),7-6*Math.sin(i*.79),12-6*Math.cos(i*.79),2);
        oval(white,7,12,3,3);
      } else if(tool==='clock'){
        oval(gold[2],8,13,7,7);oval(white,8,13,5,5);line(ink,8,9,8,13);line(ink,8,13,12,14);
      } else orb(7,13,tool==='lens'?light:c);
      box(gold[4],6,19,5,2);break;
    }
    case 'claw': case 'fan': case 'herb':
      for(let j=-1;j<=1;j++){
        const x=8+j*5;
        if(tool==='herb'){oval(colors.moss[2],x,21,3,6);line(colors.moss[5],x,16,9,28);}
        else if(tool==='fan')poly(j?c[4]:white,10,30,x-4,17,x+3,15);
        else {line(metal[2],x,16,9+j*3,26,2);line(white,x,16,9+j*3,26);}
      }
      box(gold[3],5,26,11,3);break;
    case 'whip': case 'sling': case 'chain':
      for(let i=0;i<30;i++){
        const a=i*.22;
        box(tool==='chain'?metal[4]:gold[3],7+5*Math.sin(a),19+10*Math.cos(a),2,2);
      }
      if(tool==='sling')oval(metal[3],6,10,4,3);
      if(tool==='whip')line(gold[3],10,29,2,37,2);
      break;
    case 'musket': case 'rifle': case 'sniper': case 'pistol': case 'gatling': {
      const y=tool==='pistol'?15:tool==='sniper'?2:7;
      line(ink,5,y,9,30,5);line(metal[3],5,y,9,29,2);
      line(tool==='musket'?wood:metal[1],7,19,11,35,5);
      box(metal[1],4,y,7,3);box(metal[4],4,y,5,1);box(gold[4],7,23,5,2);
      if(tool==='sniper')line(ink,12,11,13,21,3);
      if(tool==='gatling'){box(metal[1],2,10,12,15);for(let i=3;i<14;i+=3)box(metal[3],i,11,1,12);box(gold[3],2,16,12,3);}
      break;
    }
    case 'pouch': case 'pack': case 'ammo': case 'medical': case 'crate': case 'book': case 'basket': case 'scroll': case 'charm': {
      const pack=tool==='pack'||tool==='basket',paper=['scroll','charm'].includes(tool);
      const y=pack?14:22,w=paper?8:tool==='pouch'?10:14,h=tool==='pouch'?10:pack?21:15;
      const a=tool==='book'?c:tool==='medical'?colors.ivory:tool==='ammo'?metal:colors.sand;
      box(ink,3,y,w,h);box(paper?white:a[2],4,y+1,w-2,h-2);box(a[4],4,y+1,w-2,3);
      box(gold[3],6,y+2,2,h-4);
      if(tool==='medical')cross(10,30,fire[3]);
      if(tool==='book')cross(11,30,gold[4]);
      if(tool==='crate')line(gold[4],4,y+2,15,y+h-2,2);
      if(tool==='ammo'||tool==='basket')for(let i=0;i<4;i++)box(gold[4],5+i*3,y+5,1,h-7);
      if(paper)box(fire[3],3,28,w,3);
      if(pack){box(white,3,13,w,4);box(wood,10,13,2,21);}
      break;
    }
    case 'lute':
      line(wood,4,7,11,33,3);oval(wood,11,31,7,8);oval(gold[3],10,30,6,7);oval(ink,10,28,3,3);line(white,5,8,11,34);break;
    case 'portal':
      oval(c[3],10,23,7,12);oval(light[4],10,23,6,10);oval(ink,10,23,5,9);orb(10,23,c);break;
    case 'flask': case 'bomb': case 'scope':
      box(gold[3],7,15,4,8);oval(ink,9,23,6,6);oval(tool==='flask'?light[3]:metal[1],9,23,5,5);
      if(tool==='bomb')box(fire[4],6,13,3,3);
      if(tool==='scope')oval(light[2],9,23,3,3);
      box(white,6,20,3,2);break;
    default:throw new Error('Missing equipment '+tool);
  }
  box(ink,8,28,6,6);box(skin,8,28,5,4);box(white,8,28,3,1);
}

function person(p,hat,weapon,off,c,kind) {
  const {oval,box,poly,line}=p;
  const a=kind==='mail'?metal:kind==='hide'?colors.sand:c;
  if(kind==='angel'||kind==='fiend')wingPair(p,c,kind==='fiend');
  poly(c[0],17,20,31,20,40,40,29,37,22,41,10,39);
  poly(c[3],29,23,33,26,38,38,32,36);
  for(const x of [15,26]){
    box(ink,x,33,7,11);box(wood,x+1,34,5,9);box(ink,x-3,41,9,4);
    box(a[2],x-2,41,6,2);box(a[4],x-1,41,3,1);box(gold[3],x,38,6,2);
  }
  poly(ink,15,21,31,21,34,38,14,38);
  poly(a[2],16,23,30,23,32,36,15,36);
  box(a[3],17,24,8,11);box(a[4],17,25,4,7);
  box(ink,15,32,17,3);box(gold[3],19,32,5,3);box(white,20,32,2,1);
  if(kind==='robe'||kind==='angel'){
    poly(c[1],16,34,30,34,36,43,10,43);
    poly(c[3],17,34,24,34,27,42,13,42);
    line(gold[4],12,41,33,41);line(gold[4],21,35,19,41);
  }
  for(const x of [13,32]){
    oval(ink,x,27,5,5);oval(a[2],x,26,5,4);oval(a[4],x-1,25,4,2);
    box(a[5],x-2,24,3,1);
  }
  poly(c[0],13,21,35,21,23,30);poly(c[3],13,21,34,21,22,28);
  box(gold[4],23,25,4,3);box(white,23,25,2,1);
  headgear(p,c,hat);
  equipment(p,c,weapon,false);equipment(p,c,off,true);
}

function titan(p,id,c) {
  const {box,oval,line,poly}=p;
  const tree=id==='tree',ancient=id==='ancient',robot=id==='bot'||id==='mech';
  const b=tree?colors.sand:robot?metal:c;
  if(ancient||robot) {
    for(const x of [5,35]){
      box(b[0],x,5,7,24);box(b[3],x,6,4,13);
      box(ancient?gold[4]:light[4],x+2,8,2,10);
    }
  }
  if(tree)for(let i=0;i<7;i++){
    const x=7+5*i,y=Math.abs(i-3)*3+8;
    oval(c[0],x,y,7,6);oval(c[3],x-1,y-2,6,4);oval(c[4],x-2,y-3,3,2);
  }
  for(const x of [12,26]){
    box(b[0],x,30,10,14);box(b[3],x+1,34,8,6);
    box(b[1],x-2,40,13,5);box(b[4],x-1,40,9,2);
  }
  poly(b[0],7,14,39,14,33,35,14,35);
  poly(b[2],8,15,37,15,31,32,14,32);
  poly(b[4],10,16,26,16,21,30,14,28);
  for(const x of [8,38]){
    oval(b[0],x,21,7,8);oval(b[3],x-1,20,6,6);box(b[4],x-4,16,7,3);
    box(b[0],x-6,27,12,11);box(b[2],x-5,27,10,7);
    for(let i=-4;i<5;i+=3)box(b[4],x+i,30,2,6);
    if(id==='plate'||id==='mech')for(let y=18;y<31;y+=4)box(c[1],x-5,y,10,2);
  }
  box(b[0],15,7,17,14);box(b[3],16,7,14,12);box(b[5],17,7,9,2);
  box(ink,15,12,16,5);box(light[4],17,13,10,2);
  if(!robot)box(b[1],21,12,3,7);
  if(ancient)for(let i=0;i<3;i++)box(gold[4],16+i*6,2,3,7);
  if(id==='mech'){line(gold[4],22,12,12,3,2);line(gold[4],22,12,32,3,2);}
  oval(ink,22,26,5,5);oval(c[3],22,26,4,4);
  poly(white,22,22,25,26,22,30,19,26);
}

function dragon(p,c,rift) {
  const {oval,line,poly,box}=p;
  wingPair(p,c,true);
  const a=rift?light:gold;
  for(let i=0;i<30;i++){
    const t=i/9,w=5-Math.floor(i/7);
    oval(c[2],25+16*Math.sin(t),32-9*Math.cos(t),w,w);
  }
  oval(c[0],23,31,12,11);oval(c[2],22,30,11,10);oval(a[3],19,31,6,9);
  for(let i=0;i<4;i++)line(a[1],14,26+i*3,22,28+i*3);
  line(c[2],14,16,18,27,10);line(c[4],14,17,17,30,3);
  for(const x of [12,26]){
    oval(c[1],x,38,6,5);
    for(let j=0;j<3;j++)line(white,x+j*3-4,40,x+j*3-6,43,2);
    poly(a[4],x,14,x+9,1,x+6,15);
  }
  poly(c[0],3,20,11,14,15,8,29,11,25,21,13,26,3,26);
  poly(c[3],4,20,13,15,15,10,27,12,20,19,11,23,4,22);
  line(c[5],6,20,15,14,2);box(ink,13,15,8,4);box(a[4],15,16,4,2);
  box(ink,6,20,2,2);box(white,8,23,2,3);box(white,13,22,2,3);
  if(rift)for(const [x,y] of [[28,5],[38,15],[8,32]])poly(light[4],x,y-4,x+2,y,x,y+4,x-2,y);
}

function machine(p,id,c) {
  const {oval,box,line,poly}=p;
  function wheel(x,y,w){
    for(const [k,col] of [[w,ink],[w-2,c[2]],[w-3,metal[1]],[2,gold[3]]])oval(col,x,y,k,k);
    box(white,x-1,y-2,2,1);
  }
  if(id==='swarm'){
    for(const [x,y] of [[12,12],[33,12],[23,27],[9,36],[38,36]]){
      oval(c[0],x,y,6,6);oval(c[3],x-1,y-1,5,4);box(ink,x-5,y-1,10,4);
      box(c[5],x-3,y,5,1);box(gold[3],x-1,y+6,2,3);
      for(const d of [-1,1])line(metal[4],x+d*5,y,x+d*7,y-7,2);
    }
  }else if(id==='fighter'||id==='bomber'){
    const bomber=id==='bomber';
    poly(c[0],10,25,17,4,22,2,24,21,38,19,41,30,33,28,29,43,22,45,16,29);
    poly(c[3],11,25,17,4,21,3,22,24,29,40,22,44);
    line(c[5],11,23,18,4,2);line(c[5],16,26,23,43,2);
    poly(c[2],2,28,10,21,34,16,40,8,44,7,41,19,45,26,41,27,34,23,10,30);
    line(c[4],5,26,35,18,3);oval(ink,17,22,6,4);oval(light[3],16,21,5,2);box(white,14,20,4,1);
    if(bomber)for(const y of [9,15,33,39]){line(metal[1],11,y,24,y-3,4);box(gold[4],11,y,2,4);}
    else line(fire[3],34,17,41,10,2);
  }else if(id==='zeppelin'){
    poly(c[2],31,15,43,6,43,17,46,25,32,23);
    box(wood,12,25,21,13);box(gold[3],13,27,19,7);
    for(let i=0;i<4;i++)box(ink,14+i*5,30,3,3);
    line(metal[2],33,32,40,30,3);line(metal[4],39,26,39,37,2);
    oval(c[0],21,17,19,12);oval(c[3],20,16,18,10);oval(c[4],19,13,16,6);
    for(let i=0;i<3;i++)line(c[1],9+i*10,8,12+i*10,26,2);
    box(white,12,10,13,2);box(fire[2],2,17,37,3);
  }else if(id==='ballista'){
    line(wood,10,35,36,25,6);wheel(29,31,8);
    line(wood,9,14,33,34,5);line(gold[4],8,14,34,35);
    line(gold[2],5,32,17,20,3);line(gold[2],17,20,35,8,3);
    line(white,5,32,29,32);line(white,35,8,29,32);line(white,7,10,32,33,2);
    poly(metal[4],2,5,14,9,6,17);wheel(16,35,8);
  }else if(id==='cannon'||id==='howitzer'){
    const h=id==='cannon'?14:4;
    wheel(32,31,9);line(wood,13,28,38,38,5);
    line(ink,5,h,26,22,11);line(metal[2],5,h,27,23,8);line(metal[4],5,h,27,23,2);
    oval(gold[3],7,h+4,6,6);oval(ink,6,h+4,4,4);wheel(20,32,11);
  }else{
    const steam=id==='steam',high=id==='spg';
    box(ink,6,28,36,13);box(c[2],5,25,38,10);
    for(let i=0;i<4;i++)wheel(10+i*9,36,6);
    box(c[1],12,16,26,12);box(c[3],13,15,22,8);box(c[4],14,15,20,2);
    if(steam){
      box(wood,30,8,7,16);box(gold[4],28,7,11,3);
      oval(metal[4],34,4,4,2);oval(metal[3],40,3,3,2);wheel(27,24,7);
    }
    line(ink,3,high?4:17,21,19,7);line(metal[2],3,high?5:18,21,20,5);
    line(metal[4],3,high?5:18,21,20,2);box(ink,2,high?4:17,3,7);box(c[4],6,27,36,2);
  }
}

// Hulls share a keel line so an army can change to a transport at sea
// without moving the pick point. The fourth silhouette carries passengers.
function shipArt(p,kind) {
  const {poly,line,box,oval}=p;
  const [ink,wood,beam,rim,white,canvas,red,blue,steel,iron,foam]=
    palette('142635 693834 b76a39 f3b960 fff5c3 e2c488 dc4932 2571ad 829db4 35475b 7ae1eb');
  const metal=kind==='iron', cargo=kind==='transport';
  oval(blue,24,38,20,3);line(foam,5,38,13,40);line(white,28,41,42,38);
  if(metal){
    box(iron,9,23,28,8);box(steel,12,20,14,6);box(iron,14,12,5,11);
    box(red,14,14,5,3);box(steel,23,9,2,12);poly(red,25,9,36,11,25,14);
    box(white,13,20,11,1);
    for(let x=14;x<23;x+=3)box(ink,x,22,2,2);
    oval(steel,31,25,6,4);box(ink,33,22,12,3);box(steel,33,22,11,1);
    oval(steel,12,10,3,2);oval(iron,8,7,4,2);
  }else{
    const x=kind==='ballista'?17:23;
    box(wood,x,5,2,26);poly(red,x+2,4,x+12,6,x+2,9);
    poly(canvas,x-2,10,x-14,27,x-2,26);poly(white,x-3,13,x-12,25,x-4,23);
    poly(white,x+3,10,x+15,25,x+3,23);
    poly(cargo?rim:kind==='ballista'?red:blue,x+3,13,x+11,23,x+3,21);
    line(beam,x-14,27,x,27);
    if(kind==='ballista'){
      box(wood,31,24,4,7);line(rim,26,25,43,18,2);
      line(wood,34,14,40,20,2);line(wood,40,20,39,27,2);
      poly(steel,39,17,46,16,42,21);
    }else if(cargo){
      for(let i=0;i<3;i++){box(beam,8+8*i,25,7,6);box(rim,9+8*i,25,5,1);}
    }else for(let j=0;j<4;j++)line(white,10+j*5,31,4+j*5,39);
  }
  poly(metal?iron:wood,3,28,35,29,45,25,38,36,31,39,13,38,7,35);
  line(metal?steel:beam,7,31,37,32,3);line(rim,5,28,35,29);line(rim,35,29,44,25);
  for(let i=0;i<5;i++)box(metal?white:ink,11+i*5,32,2,2);
}
const sprites=new Map(),urls=new Map();
export function unitSprite(id) {
  if(sprites.has(id))return sprites.get(id);
  if(id==='狩猟犬') {
    const p=pixels(48,48),{box,oval,poly,line}=p;
    const [dark,fur,shade,cream,red,brass]=palette('251e25 cc7738 834130 fff1c4 c93227 f6ba45');
    poly(fur,15,25,8,22,5,14,5,22,11,29);line(cream,5,14,6,20);
    for(const x of [17,33])box(shade,x,29,4,12);
    oval(fur,22,27,13,7);box(shade,13,23,14,4);
    for(const x of [12,29]){box(fur,x,29,4,11);box(cream,x,38,6,3);}
    poly(cream,24,31,32,18,37,25,32,34);
    poly(fur,26,22,26,7,32,13,37,8,39,22);box(shade,28,12,2,6);
    box(cream,34,19,9,4);box(dark,41,18,3,3);box(dark,35,15,2,3);
    line(red,26,21,35,25);line(red,26,22,35,26);box(brass,33,26,3,3);
    sprites.set(id,p.finish(ink));
    return sprites.get(id);
  }
  if(id==='輸送船'||costumes[id]?.endsWith(' ship')) {
    const p=pixels(48,48);
    shipArt(p,id==='輸送船'?'transport':costumes[id].split(' ')[0]);
    sprites.set(id,p.finish(ink));
    return sprites.get(id);
  }
  if(!Object.hasOwn(costumes,id))return null;
  const [hat,weapon,off,color,kind]=costumes[id].split(' '),c=colors[color];
  const p=pixels(48,48);
  if(kind==='engine')machine(p,hat,c);
  else if(kind==='titan')titan(p,hat,c);
  else if(kind==='wyrm')dragon(p,c,hat==='rift');
  else if(kind==='horse'||kind==='wyvern'){
    const rider=pixels(48,48);
    person(rider,hat==='chariot'?'bronze':hat,weapon,off,c,'mail');
    mount(p,c,kind==='wyvern',hat==='chariot');
    const image=p.finish(ink),ctx=image.getContext('2d');
    ctx.imageSmoothingEnabled=false;
    ctx.drawImage(rider.finish(ink),0,0,48,37,10,0,35,28);
    sprites.set(id,image);
    return image;
  }else person(p,hat,weapon,off,c,kind);
  const image=p.finish(ink);
  sprites.set(id,image);
  return image;
}

// Canvas elements cannot be cloned with their pixels. Encode once per unit
// for DOM portraits and draw directly from the original canvas on the map.
export function portrait(id) {
  if(!urls.has(id))urls.set(id,unitSprite(id).toDataURL());
  const img=document.createElement('img');
  img.src=urls.get(id);img.alt='';img.className='portrait';
  return img;
}
