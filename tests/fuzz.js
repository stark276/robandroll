// Run: node tests/fuzz.js
// Sends random and cheating moves from random seats between real bot moves; the game must stay sound.
const RR=require('../rules.js');
const types=['roll','end','buy','build','bank','offer','card','discard','robber','steal','place','road','respond','confirm','cancel','skip','zz'];
let tried=0,accepted=0,fails=0;const errs={};
const rnd=n=>Math.floor(Math.random()*n),junk=()=>[undefined,null,-1,999,'x',1.5,rnd(72),rnd(54),{wool:-3},{wool:1e9},{grain:1}][rnd(11)];
const hand=()=>Math.random()<.5?junk():Object.fromEntries(RR.RES.map(r=>[r,rnd(4)-(Math.random()<.1?5:0)]));
for(let n=0;n<1500;n++){
  const g=RR.createGame({seed:5000+n,random:true,firstRandom:true,map:['classic','harbor','shepherd'][n%3],roster:[...Array(4+n%3)].map((_,i)=>({n:'B'+i,bot:true,diff:'hard'}))});const NPL=g.players.length;
  try{let steps=0;while(g.phase!=='over'&&steps<30000){steps++;
    for(let j=0;j<2;j++){const p=rnd(NPL),t=types[rnd(types.length)];const a={t,v:junk(),e:junk(),at:junk(),k:['road','outpost','keep','x'][rnd(4)],i:junk(),tile:junk(),d:hand(),give:hand(),get:hand(),r:['wool','gold'][rnd(2)],rs:[['wool','grain'],['x','y'],null][rnd(3)],ok:Math.random()<.5,with:rnd(4),to:[rnd(4)]};
      const before=JSON.stringify(g);let r;try{r=RR.apply(g,p,a)}catch(e){throw new Error('threw on '+t+': '+e.message)}tried++;
      if(r.ok)accepted++;else if(JSON.stringify(g)!==before)throw new Error('refused move '+t+' still changed the game')}
    if(g.phase==="over")break;const w=RR.waitingFor(g);let moved=false;for(const p of w){const a=RR.botNext(g,p);if(!a)continue;const r=RR.apply(g,p,a);if(!r.ok)throw new Error('bot move refused '+a.t+': '+r.err);moved=true;break}
    if(!moved)throw new Error('stuck');
    g.players.forEach((P,i)=>{if(RR.RES.some(r=>!(P.hand[r]>=0)))throw new Error('bad hand '+JSON.stringify(P.hand))})}
    if(g.phase!=='over')throw new Error('no end')}
  catch(e){fails++;const k=e.message.slice(0,80);errs[k]=(errs[k]||0)+1}}
console.log(JSON.stringify({games:1500,fails,tried,accepted,errs},null,1))
