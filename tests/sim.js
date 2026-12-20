// Run: node tests/sim.js 5000
// Runs many bot-only games through rules.js and checks every one finishes correctly.
const RR=require('../rules.js');
const N=+process.argv[2]||2000;
const maps=['classic','shepherd','harbor'],diffs=['easy','normal','hard'];
let rounds=0,moves=0,fails=0,wins=[0,0,0,0,0,0],maxR=0,errs={};
const t0=Date.now();
function check(g){ // the game state must stay sound
  const tot=RR.RES.map(r=>g.players.reduce((s,P)=>s+P.hand[r],0));
  g.players.forEach((P,i)=>{RR.RES.forEach(r=>{if(P.hand[r]<0)throw new Error('negative hand')});
    if(P.roads<0||P.outposts<0||P.keeps<0)throw new Error('negative pieces');
    const o=g.verts.filter(V=>V.own===i&&V.lvl===1).length,k=g.verts.filter(V=>V.own===i&&V.lvl===2).length,rd=g.edges.filter(E=>E.own===i).length;
    if(o+P.outposts!==5||k+P.keeps!==4||rd+P.roads!==15)throw new Error('piece count off')});
  g.verts.forEach(V=>{if(V.own>=0&&V.adj.some(a=>g.verts[a].own>=0))throw new Error('settlements too close')});
}
for(let n=0;n<N;n++){
  const np=[3,4,5,6,4][n%5];
  const cfg={seed:1000+n,map:maps[n%3],diff:diffs[n%3],random:true,firstRandom:true,friendly:n%2===0,balanced:n%4===0,vp:10,
    roster:[...Array(np)].map((_,i)=>({n:'Bot'+i,bot:true,diff:diffs[(n+i)%3],c:'#000'}))};
  try{let k=0;const {g,moves:m}=RR.simulate({...cfg,onMove:(g)=>{if(++k%25===0)check(g)}});check(g);
    if(g.phase!=='over'||g.winner<0)throw new Error('no winner');if(RR.vp(g,g.winner)<10)throw new Error('winner short of points');
    rounds+=g.round;moves+=m;wins[g.winner]++;maxR=Math.max(maxR,g.round);
    // the same seed must give the same game
    if(n<50){const b=RR.simulate(cfg).g;if(JSON.stringify(b.verts)!==JSON.stringify(g.verts)||b.winner!==g.winner)throw new Error('seed not repeatable')}}
  catch(e){fails++;const k=e.message.slice(0,90);errs[k]=(errs[k]||0)+1}
}
console.log(JSON.stringify({games:N,fails,avgRounds:(rounds/(N-fails)).toFixed(1),maxRounds:maxR,avgMoves:Math.round(moves/(N-fails)),wins,ms:Date.now()-t0,errs},null,1));
