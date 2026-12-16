// Tiny indexed sprites. One logical dot maps to a square in the SVG viewBox.
const ink = { K:'#081420', S:'#466078', L:'#8ca1b2', W:'#fff6c4', T:'#33ac9d',
  M:'#94ffdc', O:'#d87336', G:'#ffca62', R:'#e36c66', P:'#ab83e6', V:'#594791', B:'#2d4055' };
const sprites = {
  guide:[
    '....TTTT......','...TMMTTT.....','..TTTTTTTT..G.','..TKWWWWKT.GWG',
    '..TKKWKWKT..O.','..TTWWWTTT..L.','...TGGGTT...O.','..TTTOGTTTWWO.',
    '.TTTMOTTTT..O.','.TTTTOOTTTT.O.','TTTTLLLTTTT.O.','...OO..OO...O.','..KKK..KKK..O.',
  ],
  gate:[
    '....LLLL....','..LLSSSSLL..','.LSBBLLBBSL.','LSBLBKKBLBSL',
    'SBLSKKKKSLBS','LSBKKKKKKBSL','GBSKKKKKKSBG','WSBKKKKKKBSW',
    'SSBKKKKKKBSS','LSBKKLLKKBSL','SSBSSLLSSBSS','LLLBBBBBBLLL',
  ],
  cache:[
    '..GGGGGGGG..','.GWOOOOOOWG.','GGOGOOOOGOGG','GOOGOOOOGOOG',
    'GGGGGWWGGGGG','KKKKGKKGKKKK','GOOGGKKGGOOG','GOOGOGGOGOOG',
    'GOOGOOOOGOOG','GGGGGGGGGGGG',
  ],
  trap:[
    '.L...W...L..','.W...W...W..','LW..LWL..WL.','LS..LWL..SL.',
    'LSL.LSL.LSL.','LSL.LSL.LSL.','BBBBBBBBBBBB','ORRRRRRRRRRO','BKKBKKKKBKKB',
  ],
  tablet:[
    '...LLLLLL...','..LWWWWWLL..','.LWLLLLLLS..','.LLBSSBSLS..',
    '.LLLBLLBLS..','.LLSBBLSLS..','.LLSLLLSLS..','.LLBBBBLLS..',
    '.LLLGGLLLS..','.LLGWWGLLS..','LLLSSSSSLLL.','SSBBBBBBBBSS',
  ],
  beast:[
    'R..........R','RR..R..R..RR','RORRRRRRRROR','.RRROOOORRR.',
    '..ROKKKKOR..','..RKWWKWWR..','..RRKKKKRR..','.RRRWWWWRRR.',
    '.R.RRKKRR.R.','..R..RR..R..',
  ],
  well:[
    '.....M......','....MWM.....','....MMT.....','.....T......',
    '...TT..TM...','..LMWMMMMT..','.LMTTTTTTML.','LLLMMMMMMLLL',
    'SLLSSLLSSLLS','.SSLLSSLLSS.','..BBBBBBBB..',
  ],
  relic:[
    '.....W.....','..G.GWG.G..','...GPPPG...','..GPPWPPG..','..GPWVVPG..',
    '..GPPVVPG..','...GPVPG...','....GGG....','.....G.....','...LLLLL...',
    '..LSSGSSL..','.LSSSGSSSL.','LLLBBBBBLLL',
  ],
  keeper:[
    '.G..........G.','.GG..G..G..GG.','.GOGGWGGWGGOG.','..GGGGGGGGGG..',
    '.SLLSSLLSSLLS.','.LSBSSSSSSBSL.','.LSKKSKKSKKSL.','..SKRRKKRRKS..',
    '...SKKKKKKS...','.SSSLWWWWLSSS.','SLSSSKKKKSSSLS','LLLSGGWWGGSLLL',
    'SSSLSSGGSSLSSS','.BBSSSLLSSSBB.','..LLL....LLL..',
  ],
  crystal:[
    '.....W.....','....WMP....','...WMPP....','...WMPV..P.','...MPPV.PWP',
    '.P.MPPV.PPV','PWPMPPVPPVV','PPVMPPVPPV.','.PVVPPVPV..','..PVVVVV...',
  ],
  fog:['.LLLL.','LW..LL','....LL','...LL.','..LL..','..L...','......','..W...'],
  tick:['.........W','........MW','.......MM.','......MM..','M....MM...','MM..MM....','.MMMM.....','..MM......'],
};
const art = new Map();
export function icon(name) {
  if (!art.has(name)) {
    const grid=sprites[name], path={};
    grid.forEach((row,y)=>[...row].forEach((p,x)=>{
      if (ink[p]) path[p]=(path[p]??'')+'M'+x+' '+y+'h1v1h-1Z';
    }));
    art.set(name,'<svg class="cave-sprite" aria-hidden="true" shape-rendering="crispEdges" viewBox="0 0 '+
      grid[0].length+' '+grid.length+'">'+Object.entries(path).map(([p,d])=>'<path fill="'+ink[p]+'" d="'+d+'"/>').join('')+'</svg>');
  }
  return art.get(name);
}

// Deterministic scenery independent of the game's RNG, drawn behind the graph.
export function cavern(canvas,floor) {
  const g=canvas.getContext('2d'), w=canvas.width,h=canvas.height;
  const sky=g.createLinearGradient(0,0,0,h);
  sky.addColorStop(0,'#06111c'); sky.addColorStop(.65,floor>6?'#392953':'#154052'); sky.addColorStop(1,'#081420');
  g.fillStyle=sky; g.fillRect(0,0,w,h);
  for (let layer=0;layer<3;layer++) {
    g.fillStyle=['#132938','#0d202e','#081624'][layer];
    for (let x=0;x<w;x+=2) {
      const wave=Math.sin(x*.09+layer*4)+.6*Math.cos(x*.17+floor);
      const edge=(1-Math.sin(Math.PI*x/w))*20;
      const size=30-layer*11+wave*7+edge;
      g.fillRect(x,0,2,Math.max(1,Math.round(size*.6+Math.abs(Math.sin(x*.43))*9)));
      g.fillRect(x,h-Math.max(2,Math.round(size*.76)),2,h);
    }
  }
  for(let i=0;i<90;i++) {
    g.fillStyle=i%5?'#457484':'#92dacf';
    g.fillRect(i*73%w, (i*i*7+floor*11)%h,1,1);
  }
}
