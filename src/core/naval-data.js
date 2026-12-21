// A vessel is a single, independently controlled unit. It is commissioned on
// the coast and never appears in a city's land garrison or production queue.
export const vessels=Object.freeze({
  哨戒艇:{era:3,tech:'測量と造船',gold:38,speed:5,hp:100,attack:24,defense:20,armor:2,range:2,role:'哨戒・輸送船の護衛'},
  弩砲艦:{era:4,tech:'精密加工',gold:68,speed:3,hp:120,attack:32,defense:23,armor:4,range:3,role:'遠距離戦・沿岸砲撃'},
  装甲艦:{era:7,tech:'蒸気輸送',gold:110,speed:4,hp:180,attack:42,defense:35,armor:9,range:3,role:'艦隊戦・攻城'},
});
export const bridgePrice=15;
export const vesselOf=(s,p)=>vessels[s.units[p?.leaderUnitId]?.typeId];
export const atSea=(s,p)=>s.world?.tiles[p?.location]?.water==='sea';
export const transported=(s,p)=>atSea(s,p)&&!vesselOf(s,p);
export const seaResearch={
  工学:'架橋を解禁。川に隣接する部隊で橋を架けると、どの国も移動力1で渡れます。',
  測量と造船:'陸上部隊の乗船・上陸と哨戒艇を解禁。海に移動すると輸送船に乗ります。軍艦は「橋・海軍」から進水させます。',
  精密加工:'「測量と造船」も習得すると、射程3の弩砲艦を建造できます。',
  蒸気輸送:'「測量と造船」も習得すると、装甲艦を建造できます。',
};
