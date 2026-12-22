/* Rob & Roll game rules.
   One file for the browser (solo games) and the game server (online games).
   It knows nothing about the screen: it takes a game state and a move, checks the move,
   and changes the state. Bots are here too, as "pick the next move" functions.

   Load it in a page with <script src="rules.js">, or import it for its side effect
   on a server; either way it sets globalThis.RR (and module.exports under Node). */
(function(root){
'use strict';

/* ---------- constants ---------- */
const RES=['timber','clay','wool','grain','stone'];
const RN={timber:'Wood',clay:'Brick',wool:'Sheep',grain:'Wheat',stone:'Ore'};
const TER={woods:{r:'timber',n:'Forest'},pits:{r:'clay',n:'Hills'},meadow:{r:'wool',n:'Pasture'},fields:{r:'grain',n:'Fields'},quarry:{r:'stone',n:'Mountains'},ruins:{r:null,n:'Desert'}};
const COST={road:{timber:1,clay:1},outpost:{timber:1,clay:1,wool:1,grain:1},keep:{grain:2,stone:3},card:{wool:1,grain:1,stone:1}};
const PIPS={2:1,3:2,4:3,5:4,6:5,8:5,9:4,10:3,11:2,12:1};
const CARDS={ranger:{n:'Knight',d:'Move the robber and steal a card from a player next to it.'},monument:{n:'Victory Point',d:'+1 point, counted as soon as you get it.'},harvest:{n:'Year of Plenty',d:'Take any 2 resources from the bank.'},pathfinder:{n:'Road Building',d:'Build 2 roads for free.'},bounty:{n:'Monopoly',d:'Name a resource. Every rival hands you all of theirs.'}};
const VPN=['Guild Hall','Grand Manor','Scroll Archive','Bazaar Square','Bell Shrine'];
const MAPS={classic:{n:'Classic Island',d:'The standard island. A fair mix of every resource, nine harbors.',bag:{woods:4,meadow:4,fields:4,pits:3,quarry:3},ports:['any','any','any','any','timber','clay','wool','grain','stone']},
  shepherd:{n:"Shepherd's Coast",d:'Green pastures everywhere, but only one mountain. Ore is precious; sheep are cheap.',bag:{woods:4,meadow:6,fields:4,pits:3,quarry:1},ports:['any','any','any','wool','wool','timber','clay','grain','stone']},
  harbor:{n:'Harbor Isle',d:'A ring of twelve harbors. Trade with the bank pays off more than ever.',bag:{woods:4,meadow:4,fields:4,pits:3,quarry:3},ports:['any','any','any','any','timber','clay','wool','grain','stone','timber','wool','grain']}};
const S=60,S3=Math.sqrt(3),BANK=19,MAXACTS=16;

/* ---------- hooks: the page or the server plugs in here ---------- */
const H={
  random:Math.random,                  // used when a game has no seed
  nm:(g,p)=>g.players[p].n,            // how a player's name appears in the log
  me:()=>-1,                           // which seat is "you" (for wording), -1 on the server
  log:(g,m)=>{g.log.unshift(m);if(g.log.length>80)g.log.length=80},
  onDraw:()=>{},                       // a player drew a development card
  beforeWin:()=>{},afterWin:()=>{}};

/* ---------- randomness: seeded games are fully repeatable ---------- */
function seeded(seed){let x=seed>>>0||1;return ()=>{x^=x<<13;x>>>=0;x^=x>>17;x^=x<<5;x>>>=0;return x/4294967296}}
function rand(g){if(g&&g.rs!=null){let x=g.rs>>>0||1;x^=x<<13;x>>>=0;x^=x>>17;x^=x<<5;x>>>=0;g.rs=x;return x/4294967296}return H.random()}
const rnd=(g,n)=>Math.floor(rand(g)*n);
const shuffle=(g,a)=>{for(let i=a.length-1;i>0;i--){const j=rnd(g,i+1);[a[i],a[j]]=[a[j],a[i]]}return a};

/* ---------- small helpers ---------- */
const zero=()=>({timber:0,clay:0,wool:0,grain:0,stone:0});
const tot=h=>RES.reduce((s,r)=>s+(h[r]||0),0);
const fmt=x=>RES.filter(r=>x[r]).map(r=>`${x[r]} ${RN[r]}`).join(', ');
const afford=(h,k)=>RES.every(r=>h[r]>=(COST[k][r]||0));
const NP=g=>g.players.length;
const D=(g,p=g.cur)=>(g.players[p]&&g.players[p].diff)||g.diff||'normal';
const WINVP=g=>g&&g.vp||10;
const nm=(g,p)=>H.nm(g,p);
const log=(g,m)=>H.log(g,m);
const isRes=r=>RES.includes(r);
const cleanHand=x=>{const o=zero();if(!x||typeof x!=='object')return null;for(const r of RES){const v=x[r]??0;if(!Number.isInteger(v)||v<0||v>999)return null;o[r]=v}return o};
const cardName=(c,i=0)=>c.k==='monument'?VPN[((c.a??i)%5+5)%5]:CARDS[c.k].n;

/* ---------- board ---------- */
/* big: the wider island for 5-6 players: rows of 3-4-5-6-5-4-3 tiles, 2 more of each terrain,
   a second desert, 2 more harbors (one 3:1, one Sheep) */
function genBoard(mk='classic',seed=0,g=null,big=false){const M=MAPS[mk]||MAPS.classic,sr=seed?seeded(seed):null;
  const rr=n=>Math.floor((sr?sr():rand(g))*n),sh=a=>{for(let i=a.length-1;i>0;i--){const j=rr(i+1);[a[i],a[j]]=[a[j],a[i]]}return a};
  const tiles=[],verts=[],edges=[],vk={},ek={};
  const coords=[];
  if(big){for(let r=-3;r<=3;r++){const len=6-Math.abs(r),q0=Math.round(.5-(len-1)/2-r/2);for(let q=q0;q<q0+len;q++)coords.push([q,r])}}
  else for(let q=-2;q<=2;q++)for(let r=-2;r<=2;r++)if(Math.abs(q+r)<=2)coords.push([q,r]);
  const bag=sh([...Object.entries(M.bag).flatMap(([k,n])=>Array(n+(big?2:0)).fill(k)),'ruins',...(big?['ruins']:[])]);
  const dx=big?-S*S3/2:0;
  coords.forEach(([q,r],i)=>tiles.push({id:i,q,r,x:S*S3*(q+r/2)+dx,y:S*1.5*r,t:bag[i],n:0,v:[]}));
  for(const t of tiles){
    const vs=[];
    for(let k=0;k<6;k++){const a=Math.PI/180*(60*k-90);const x=t.x+S*Math.cos(a),y=t.y+S*Math.sin(a);const key=Math.round(x)+','+Math.round(y);let v=vk[key];
      if(v===undefined){v=verts.length;vk[key]=v;verts.push({id:v,x,y,t:[],adj:[],e:[],own:-1,lvl:0,h:null})}verts[v].t.push(t.id);vs.push(v)}
    t.v=vs;
    for(let k=0;k<6;k++){const a=Math.min(vs[k],vs[(k+1)%6]),b=Math.max(vs[k],vs[(k+1)%6]);const key=a+'-'+b;let e=ek[key];
      if(e===undefined){e=edges.length;ek[key]=e;edges.push({id:e,a,b,own:-1,t:[]});verts[a].adj.push(b);verts[b].adj.push(a);verts[a].e.push(e);verts[b].e.push(e)}edges[e].t.push(t.id)}
  }
  const nums=big?[2,2,3,3,3,4,4,4,5,5,5,6,6,6,8,8,8,9,9,9,10,10,10,11,11,11,12,12]:[2,3,3,4,4,5,5,6,6,8,8,9,9,10,10,11,11,12];
  const land=tiles.filter(t=>t.t!=='ruins');
  const nb=(a,b)=>{const dq=a.q-b.q,dr=a.r-b.r;return (Math.abs(dq)+Math.abs(dr)+Math.abs(dq+dr))/2===1};
  for(let i=0;i<(big?3000:800);i++){sh(nums);land.forEach((t,j)=>t.n=nums[j]);const hot=land.filter(t=>t.n===6||t.n===8);if(!hot.some(a=>hot.some(b=>a!==b&&nb(a,b))))break}
  const coast=edges.filter(e=>e.t.length===1).map(e=>{const a=verts[e.a],b=verts[e.b];const mx=(a.x+b.x)/2,my=(a.y+b.y)/2;return {e:e.id,mx,my,ang:Math.atan2(my,mx)}}).sort((p,q)=>p.ang-q.ang);
  const types=sh([...M.ports,...(big?['any','wool']:[])]),NH=types.length;
  const harbors=[],off=rr(3);
  for(let i=0;i<NH;i++){const c=coast[(Math.round(i*coast.length/NH)+off)%coast.length];const e=edges[c.e];verts[e.a].h=types[i];verts[e.b].h=types[i];harbors.push({e:c.e,type:types[i],x:c.mx*1.25,y:c.my*1.25})}
  return {tiles,verts,edges,harbors};
}

/* A fresh game. cfg: {vp,map,random,firstRandom,friendly,balanced,online,seed,diff,spd,
   roster:[{n,bot,diff,ch,c}]}. With cfg.seed every roll and shuffle is repeatable. */
function createGame(cfg){
  const pre={rs:cfg.seed!=null?(cfg.seed>>>0)||1:null};
  const N0=cfg.roster.length,big=N0>=5;
  const b=genBoard(cfg.map,cfg.random?0:20251216,pre,big);
  const roster=cfg.roster,N=roster.length,first=cfg.firstRandom?rnd(pre,N):0,fw=[...Array(N)].map((_,i)=>(first+i)%N);
  const hm=!!cfg.hm||cfg.vp===11;  /* an 11-point game is always a Harbormaster game */
  const g={...b,big,bank:big?24:BANK,sb:null,storm:b.tiles.find(t=>t.t==='ruins').id,diff:cfg.diff||'normal',spd:cfg.spd,vp:(cfg.vp||10)+(hm&&(cfg.vp||10)===10?1:0),  /* Harbormaster makes a standard 10-point game an 11-point one; a points target someone picked stays as picked */
   map:cfg.map,opt:{friendly:!!cfg.friendly,balanced:!!cfg.balanced,hm},first,order:[...fw,...fw.slice().reverse()],
    players:roster.map((r,i)=>({n:r.n,c:r.c,bot:!!r.bot,diff:r.diff,ch:r.ch,hand:zero(),cards:[],rangers:0,roads:15,outposts:5,keeps:4})),cur:first,phase:'setup',step:0,round:0,weather:{k:'clear'},dice:null,rolled:false,played:false,offered:false,
    deck:null,titles:{road:-1,army:-1,harbor:-1},lens:Array(N).fill(0),log:[],winner:-1,lastV:-1,r0:0,online:!!cfg.online,rs:pre.rs,need:null,offer:null,su:'o',acts:0};
  const x=big?1:0;g.deck=shuffle(g,[...Array(14+6*x).fill('ranger'),...Array(5).fill('monument'),...Array(2+x).fill('harvest'),...Array(2+x).fill('pathfinder'),...Array(2+x).fill('bounty')]);
  if(g.rs==null)delete g.rs;
  return g;
}

/* ---------- rule checks ---------- */
const canShape=(g,v)=>{const V=g.verts[v];return !!V&&V.own===-1&&V.adj.every(a=>g.verts[a].own===-1)};
function canOutpost(g,p,v,setup){if(!canShape(g,v))return false;if(setup)return true;return g.verts[v].e.some(e=>g.edges[e].own===p)}
function canRoad(g,p,e,setup){const E=g.edges[e];if(!E||E.own!==-1)return false;if(setup)return E.a===g.lastV||E.b===g.lastV;
  return [E.a,E.b].some(v=>{const V=g.verts[v];if(V.own===p)return true;if(V.own!==-1)return false;return V.e.some(x=>x!==e&&g.edges[x].own===p)})}
const legalRoads=(g,p)=>g.edges.filter(E=>canRoad(g,p,E.id,false)).map(E=>E.id);
const legalOut=(g,p)=>g.verts.filter(V=>canOutpost(g,p,V.id,false)).map(V=>V.id);
function rate(g,p,r){let x=4;for(const V of g.verts)if(V.own===p&&V.h){if(V.h==='any')x=Math.min(x,3);else if(V.h===r)x=Math.min(x,2)}return x}
function vp(g,p){const P=g.players[p];let s=0;for(const V of g.verts)if(V.own===p)s+=V.lvl;s+=P.cards.filter(c=>c.k==='monument').length;if(g.titles.road===p)s+=2;if(g.titles.army===p)s+=2;if(g.titles.harbor===p)s+=2;return s}
/* Harbormaster games: 1 harbor point per settlement on a harbor, 2 per city */
function harborPts(g,p){let s=0;for(const V of g.verts)if(V.own===p&&V.h)s+=V.lvl;return s}
function prodOf(g,p){const pr=zero();for(const V of g.verts)if(V.own===p)for(const t of V.t){const T=g.tiles[t],r=TER[T.t].r;if(r)pr[r]+=PIPS[T.n]*V.lvl}return pr}
const vPips=(g,v)=>g.verts[v].t.reduce((s,t)=>s+(PIPS[g.tiles[t].n]||0),0);
function stormOk(g,t,p){if(t===g.storm)return false;if(!(g.opt&&g.opt.friendly))return true;const T=g.tiles[t];return !T.v.some(v=>{const o=g.verts[v].own;return o>=0&&o!==p&&vp(g,o)<=2})}
/* a tile the robber may move to: friendly tiles first, any other tile if none is friendly */
function robberOk(g,t,p){if(!g.tiles[t]||t===g.storm)return false;const any=g.tiles.some(T=>stormOk(g,T.id,p));return any?stormOk(g,t,p):true}
const stormOnMe=(g,p)=>g.tiles[g.storm].v.some(v=>g.verts[v].own===p);
function bankOk(g,p,give,get){let cr=0;for(const r of RES){const x=give[r];if(!x)continue;const rt=rate(g,p,r);if(x%rt||g.players[p].hand[r]<x||get[r])return false;cr+=x/rt}return cr>0&&cr===tot(get)}

function longest(g,p){let best=0;
  const dfs=(v,used,len)=>{if(len>best)best=len;for(const e of g.verts[v].e){const E=g.edges[e];if(E.own!==p||used.has(e))continue;const nv=E.a===v?E.b:E.a;used.add(e);const o=g.verts[nv].own;if(o!==-1&&o!==p){if(len+1>best)best=len+1}else dfs(nv,used,len+1);used.delete(e)}};
  for(const E of g.edges)if(E.own===p){dfs(E.a,new Set(),0);dfs(E.b,new Set(),0)}return best}

function updateTitles(g){
  const L=g.players.map((_,i)=>longest(g,i));g.lens=L;const h=g.titles.road,mx=Math.max(...L);
  if(!(h>=0&&L[h]>=5&&L[h]===mx)){const top=L.map((l,i)=>l===mx?i:-1).filter(i=>i>=0);const nh=mx>=5&&top.length===1?top[0]:-1;
    if(nh!==h){g.titles.road=nh;log(g,nh>=0?`Longest Road goes to ${nm(g,nh)} (+2).`:'Longest Road is broken and set aside.')}}
  const A=g.players.map(P=>P.rangers),ha=g.titles.army,ma=Math.max(...A);
  if(ma>=3&&!(ha>=0&&A[ha]===ma)){const top=A.map((a,i)=>a===ma?i:-1).filter(i=>i>=0);if(top.length===1){g.titles.army=top[0];log(g,`Largest Army goes to ${nm(g,top[0])} (+2).`)}}
  /* Harbormaster: the first to 3 harbor points takes it; someone with strictly more takes it away */
  if(g.opt&&g.opt.hm){const HP=g.players.map((_,i)=>harborPts(g,i)),hh=g.titles.harbor??-1,mh=Math.max(...HP);
    if(mh>=3&&!(hh>=0&&HP[hh]===mh)){const top=HP.map((a,i)=>a===mh?i:-1).filter(i=>i>=0);if(top.length===1){g.titles.harbor=top[0];log(g,`Harbormaster goes to ${nm(g,top[0])} (+2).`)}}}
}
/* only the player whose turn it is can win, on their own turn */
function checkWin(g){if(g.phase!=='play'||g.sb)return false;const p=g.cur;if(vp(g,p)<WINVP(g))return false;
  g.phase='over';g.winner=p;g.need=null;g.offer=null;H.beforeWin(g,p);log(g,`${nm(g,p)} ${p===H.me(g)&&!g.online?'win':'wins'} with ${vp(g,p)} points!`);H.afterWin(g,p);return true}

/* ---------- changes to the game ---------- */
const pay=(g,p,k)=>RES.forEach(r=>g.players[p].hand[r]-=(COST[k][r]||0));
function placeOutpost(g,p,v,setup){const V=g.verts[v];V.own=p;V.lvl=1;g.players[p].outposts--;g.lastV=v;
  if(setup&&g.step>=NP(g)){const x=zero();V.t.forEach(t=>{const r=TER[g.tiles[t].t].r;if(r)x[r]++});RES.forEach(r=>g.players[p].hand[r]+=x[r]);log(g,`${nm(g,p)} placed a settlement and got ${fmt(x)||'nothing'}.`)}
  else log(g,`${nm(g,p)} built a settlement.`);
  updateTitles(g)}
function placeRoad(g,p,e){g.edges[e].own=p;g.players[p].roads--;updateTitles(g)}
function buildRoad(g,p,e,free){if(!free)pay(g,p,'road');placeRoad(g,p,e);log(g,`${nm(g,p)} built a road${free?' (free)':''}.`);checkWin(g)}
function buildOutpost(g,p,v){pay(g,p,'outpost');placeOutpost(g,p,v,false);checkWin(g)}
function buildKeep(g,p,v){pay(g,p,'keep');g.verts[v].lvl=2;g.players[p].keeps--;g.players[p].outposts++;log(g,`${nm(g,p)} upgraded a settlement to a city (+1).`);updateTitles(g);checkWin(g)}
function buyCard(g,p){pay(g,p,'card');const k=g.deck.pop();const cd={k,fresh:true,a:Math.floor(rand(g)*5)};g.players[p].cards.push(cd);H.onDraw(g,p,cd);
  const me=H.me(g);log(g,p===me?`You drew a ${cardName(cd,0)} card.`:`${nm(g,p)} bought a development card.`);if(k==='monument'&&p!==me)log(g,`${nm(g,p)} revealed a Victory Point (+1).`);checkWin(g)}
function useCard(g,p,c){const P=g.players[p];P.cards.splice(P.cards.indexOf(c),1);g.played=true}
function bounty(g,p,r){let n=0;g.players.forEach((Q,i)=>{if(i===p)return;n+=Q.hand[r];g.players[p].hand[r]+=Q.hand[r];Q.hand[r]=0});log(g,`${nm(g,p)} played Monopoly on ${RN[r]} and collected ${n}.`)}
function knight(g,p,c){useCard(g,p,c);g.players[p].rangers++;log(g,`${nm(g,p)} played a Knight.`);updateTitles(g);return checkWin(g)}
function plenty(g,p,c,rs){useCard(g,p,c);rs.forEach(r=>g.players[p].hand[r]++)}

function produce(g,n){const gains=g.players.map(()=>zero());
  for(const T of g.tiles){if(T.n!==n||T.id===g.storm)continue;const r=TER[T.t].r;if(g.weather.k==='frost'&&g.weather.r===r)continue;
    const bonus=g.weather.k==='bloom'&&g.weather.r===r?1:0;for(const v of T.v){const V=g.verts[v];if(V.own>=0)gains[V.own][r]+=V.lvl+bonus}}
  let any=false;gains.forEach((x,i)=>{if(tot(x)){any=true;RES.forEach(r=>g.players[i].hand[r]+=x[r]);log(g,`${nm(g,i)} got ${fmt(x)}.`)}});if(!any)log(g,'Nothing was produced.')}
/* the two dice; with balanced dice they come from a shuffled deck of all 36 results */
function rollDice(g){let a=1+rnd(g,6),b=1+rnd(g,6);if(g.opt&&g.opt.balanced){if(!g.dd||g.dd.length<6){g.dd=[];for(let x=1;x<=6;x++)for(let y=1;y<=6;y++)g.dd.push([x,y]);shuffle(g,g.dd)}[a,b]=g.dd.pop()}return [a,b]}
/* who must discard on a 7, and how many */
function discardsDue(g){const o={};g.players.forEach((P,i)=>{const n=tot(P.hand);if(n>7)o[i]=Math.floor(n/2)});return o}
function discard(g,i,d){RES.forEach(r=>g.players[i].hand[r]-=d[r]||0)}
function randomDiscard(g,i,k){const H0=g.players[i].hand,d=zero(),pool=shuffle(g,RES.flatMap(r=>Array(H0[r]).fill(r)));pool.slice(0,k).forEach(r=>d[r]++);return d}
/* moves the robber; returns the rivals next to it, and those of them holding cards */
function placeRobber(g,p,t){g.storm=t;const T=g.tiles[t];log(g,`${nm(g,p)} moved the robber to the ${TER[T.t].n}${T.n?' '+T.n:''}.`);
  const near=[...new Set(T.v.map(v=>g.verts[v].own).filter(o=>o>=0&&o!==p))],vic=near.filter(o=>tot(g.players[o].hand)>0);return {near,vic}}
function steal(g,p,v){const h=g.players[v].hand,pool=RES.flatMap(r=>Array(h[r]).fill(r));if(!pool.length)return null;const r=pool[rnd(g,pool.length)];h[r]--;g.players[p].hand[r]++;
  const me=H.me(g);log(g,`${nm(g,p)} took ${p===me||v===me?'1 '+RN[r]:'a card'} from ${nm(g,v)}.`);return r}
function swap(g,a,b,aGives,aGets){const A=g.players[a].hand,B=g.players[b].hand;RES.forEach(r=>{A[r]+=aGets[r]-aGives[r];B[r]+=aGives[r]-aGets[r]})}
/* the state part of starting a turn: new round, flags reset, fresh cards become playable */
function beginTurn(g){const P=g.players[g.cur];if(g.cur===(g.r0??0)){g.round++;g.weather={k:'clear'}}
  g.rolled=false;g.played=false;g.offered=false;g.dice=null;g.need=null;g.offer=null;g.acts=0;g.bk=false;P.cards.forEach(c=>c.fresh=false);g.tAt=Date.now()}
function nextTurn(g){if(g.phase!=='play')return;if(checkWin(g))return;g.cur=(g.cur+1)%NP(g);beginTurn(g);checkWin(g)}
/* the build phase (5-6 players): after a turn ends, each other player in order gets a short turn
   to build or buy development cards only. Players who can't afford anything are skipped. */
function canSb(g,p){const P=g.players[p],h=P.hand;return (P.roads&&afford(h,'road')&&legalRoads(g,p).length)||(P.outposts&&afford(h,'outpost')&&legalOut(g,p).length)||
  (P.keeps&&afford(h,'keep')&&g.verts.some(V=>V.own===p&&V.lvl===1))||(g.deck.length&&afford(h,'card'))}
function sbNext(g){const N=NP(g);while(g.sb.left.length){const p=g.sb.left.shift();if(canSb(g,p)){g.cur=p;g.acts=0;g.tAt=Date.now();return}}
  g.cur=g.sb.main;g.sb=null;nextTurn(g)}
function endTurn(g){if(g.phase!=='play')return;if(g.sb){sbNext(g);return}
  if(g.big&&!checkWin(g)){const N=NP(g),m=g.cur;g.sb={main:m,left:[...Array(N-1)].map((_,i)=>(m+1+i)%N)};g.need=null;g.offer=null;g.played=true;log(g,'Build phase: everyone else may build or buy a card.');sbNext(g);return}
  nextTurn(g)}

/* ---------- bots: pure "what would this bot do" functions ---------- */
function vScore(g,p,v){const V=g.verts[v],prod=prodOf(g,p),seen=new Set();let s=0;
  for(const t of V.t){const T=g.tiles[t],r=TER[T.t].r;if(!r)continue;const pp=PIPS[T.n];s+=pp;if(t===g.storm)s-=pp*.6;if(!prod[r]&&!seen.has(r))s+=2.5;if(seen.has(r))s-=1;seen.add(r);if(r==='grain'||r==='stone')s+=.4}
  if(V.h)s+=(V.h==='any'?1:(prod[V.h]>=6?2.5:.4))+(g.opt&&g.opt.hm?1.2:0);return s}
function pickBest(g,list,score,p=g.cur){const sc=list.map(x=>({x,s:score(x)})).sort((a,b)=>b.s-a.s);if(D(g,p)==='easy')return sc[rnd(g,Math.min(5,sc.length))].x;if(D(g,p)==='normal'&&rand(g)<.25)return sc[rnd(g,Math.min(2,sc.length))].x;return sc[0].x}
function bestSetupV(g,p){return pickBest(g,g.verts.filter(V=>canShape(g,V.id)).map(V=>V.id),v=>vScore(g,p,v),p)}
function bestSetupRoad(g,p,v){const es=g.verts[v].e.filter(e=>g.edges[e].own===-1);return es.map(e=>{const E=g.edges[e],o=E.a===v?E.b:E.a;const best=Math.max(0,...g.verts[o].adj.filter(a=>a!==v&&canShape(g,a)).map(a=>vScore(g,p,a)));return {e,s:best+rand(g)}}).sort((a,b)=>b.s-a.s)[0].e}
function botGoal(g,p){const P=g.players[p];if(P.outposts&&legalOut(g,p).length)return 'outpost';if(P.keeps&&g.verts.some(V=>V.own===p&&V.lvl===1))return 'keep';if(P.outposts&&P.roads)return 'road';return 'card'}
function botDiscardPick(g,i,k){const h={...g.players[i].hand},d=zero();for(let n=0;n<k;n++){const r=RES.slice().sort((a,b)=>h[b]-h[a])[0];h[r]--;d[r]++}return d}
function botStormTile(g,p){let best=-1,bs=-1e9;const any=g.tiles.some(T=>stormOk(g,T.id,p));for(const T of g.tiles){if(any?!stormOk(g,T.id,p):T.id===g.storm)continue;let s=0;
  for(const v of T.v){const V=g.verts[v];if(V.own<0)continue;if(V.own===p){s-=100;continue}s+=V.lvl*(PIPS[T.n]||0)*(1+vp(g,V.own)/4)+(tot(g.players[V.own].hand)?1.5:0)}
  if(D(g,p)==='easy')s+=rand(g)*8;if(s>bs){bs=s;best=T.id}}return best}
const botVictim=(g,p,vic)=>vic.slice().sort((a,b)=>vp(g,b)-vp(g,a)||tot(g.players[b].hand)-tot(g.players[a].hand))[0];
function roadToward(g,p){const start=new Set();
  g.edges.forEach(E=>{if(E.own===p)[E.a,E.b].forEach(v=>{const o=g.verts[v].own;if(o===-1||o===p)start.add(v)})});g.verts.forEach(V=>{if(V.own===p)start.add(V.id)});
  const prev=new Map(),dist=new Map(),q=[...start];start.forEach(v=>dist.set(v,0));let best=-1,bs=-1e9;
  while(q.length){const v=q.shift(),d=dist.get(v);if(d>=4)continue;
    for(const e of g.verts[v].e){const E=g.edges[e];if(E.own!==-1)continue;const nv=E.a===v?E.b:E.a;if(dist.has(nv))continue;const o=g.verts[nv].own;if(o!==-1&&o!==p)continue;
      dist.set(nv,d+1);prev.set(nv,{v,e});q.push(nv);if(canShape(g,nv)){const s=vScore(g,p,nv)-(d+1)*1.6;if(s>bs){bs=s;best=nv}}}}
  if(best<0)return -1;let cur=best,e=-1;while(prev.has(cur)){const pr=prev.get(cur);e=pr.e;cur=pr.v}return canRoad(g,p,e,false)?e:-1}
/* a bank trade that gets the bot to its goal, or null */
function botTradePick(g,p,goal){const h=g.players[p].hand,c=COST[goal];if(D(g,p)==='easy'&&tot(h)<7)return null;
  const miss=RES.filter(r=>(c[r]||0)>h[r]),need=miss.reduce((s,r)=>s+(c[r]-h[r]),0);if(!need||need>(D(g,p)==='hard'?2:1))return null;
  const r=miss[0];const opts=RES.filter(x=>x!==r).map(x=>({x,rt:rate(g,p,x),sp:h[x]-(c[x]||0)})).filter(o=>o.sp>=o.rt).sort((a,b)=>(b.sp-b.rt)-(a.sp-a.rt));
  if(!opts.length)return null;const o=opts[0];return {give:{...zero(),[o.x]:o.rt},get:{...zero(),[r]:1}}}
function botWeights(g,b){const h=g.players[b].hand,c=COST[botGoal(g,b)],prod=prodOf(g,b),w={};
  RES.forEach(r=>{w[r]=1;if((c[r]||0)>h[r])w[r]+=1.5;if(h[r]>=3)w[r]-=.4;if(h[r]>=5)w[r]-=.3;if(!prod[r])w[r]+=.4});return w}
/* would bot b accept a trade from player `from`? tg.give is what `from` gives (b gets), tg.get what `from` gets */
function botAccept(g,b,tg,from=0){const h=g.players[b].hand;if(!tot(tg.give)||!tot(tg.get))return false;if(RES.some(r=>h[r]<tg.get[r]||g.players[from].hand[r]<tg.give[r]))return false;
  if(tot(tg.get)>tot(tg.give)+(D(g,b)==='easy'?1:0))return false;
  const need=COST[botGoal(g,b)];if(RES.some(r=>h[r]>=(need[r]||0)&&h[r]-tg.get[r]<(need[r]||0)))return false;
  const w=botWeights(g,b),val=x=>RES.reduce((s,r)=>s+x[r]*w[r],0),lead=vp(g,from);if(lead>=WINVP(g)-1)return false;
  const margin=D(g,b)==='hard'?.6:D(g,b)==='easy'?-.3:.2;if(lead>=WINVP(g)-3&&D(g,b)!=='easy')return val(tg.give)>val(tg.get)+1.2;return val(tg.give)>val(tg.get)+margin}
/* a 1-for-1 swap the bot would offer to player `to`, or null: {give, want} from the bot's side */
function botOfferPick(g,p,to){if(to<0||!g.players[to]||g.players[to].bot)return null;const h=g.players[p].hand,goal=botGoal(g,p);if(goal==='card')return null;const c=COST[goal];
  const miss=RES.filter(r=>(c[r]||0)>h[r]);if(miss.reduce((s,r)=>s+(c[r]-h[r]),0)!==1)return null;const want=miss[0],T=g.players[to].hand;if(!T[want])return null;
  const give=RES.filter(r=>r!==want&&h[r]-(c[r]||0)>=1).sort((a,b)=>(h[b]-(c[b]||0))-(h[a]-(c[a]||0)))[0];if(!give)return null;if(D(g,p)==='hard'&&vp(g,to)>=WINVP(g)-2)return null;
  return {give,want}}
/* should the bot play a Knight before rolling? (decided once per turn) */
function botKnightFirst(g,p){const P=g.players[p];if(g.played)return -1;const i=P.cards.findIndex(c=>c.k==='ranger'&&!c.fresh);if(i<0)return -1;
  return stormOnMe(g,p)||P.rangers>=2||(D(g,p)==='hard'&&rand(g)<.5)?i:-1}
/* a non-Knight card the bot wants to play now, as a move, or null */
function botCardPick(g,p){const P=g.players[p];if(g.played)return null;const i=P.cards.findIndex(c=>!c.fresh&&c.k!=='ranger'&&c.k!=='monument');if(i<0)return null;const c=P.cards[i];
  if(c.k==='harvest'){const cs=COST[botGoal(g,p)],need=[];RES.forEach(r=>{for(let x=P.hand[r];x<(cs[r]||0);x++)need.push(r)});while(need.length<2)need.push(['grain','stone','wool'][rnd(g,3)]);return {t:'card',i,rs:need.slice(0,2)}}
  if(c.k==='pathfinder'){if(!P.roads||roadToward(g,p)<0)return null;return {t:'card',i}}
  if(c.k==='bounty'){const best=RES.map(r=>({r,n:g.players.reduce((s,Q,j)=>j===p?s:s+Q.hand[r],0)})).sort((a,b)=>b.n-a.n)[0];if(best.n<2)return null;return {t:'card',i,r:best.r}}
  return null}
/* the bot's next move after rolling; {t:'end'} when it is done */
/* the bot's move in the build phase: build what it can afford, else end */
function botSbPick(g,p){const P=g.players[p],h=P.hand;if(g.acts>=MAXACTS)return {t:'end'};
  const outs=g.verts.filter(V=>V.own===p&&V.lvl===1);
  if(P.keeps&&outs.length&&afford(h,'keep'))return {t:'build',k:'keep',at:outs.sort((a,b)=>vPips(g,b.id)-vPips(g,a.id))[0].id};
  const spots=P.outposts?legalOut(g,p):[];
  if(spots.length&&afford(h,'outpost'))return {t:'build',k:'outpost',at:pickBest(g,spots,v=>vScore(g,p,v),p)};
  if(!spots.length&&P.roads&&P.outposts&&afford(h,'road')){const e=roadToward(g,p);if(e>=0)return {t:'build',k:'road',at:e}}
  if(g.deck.length&&afford(h,'card')&&tot(h)>=6)return {t:'buy'};
  return {t:'end'}}
function botActPick(g,p){const P=g.players[p],h=P.hand;if(g.sb)return botSbPick(g,p);if(g.acts>=MAXACTS)return {t:'end'};
  const cp=botCardPick(g,p);if(cp)return cp;
  const outs=g.verts.filter(V=>V.own===p&&V.lvl===1);
  if(P.keeps&&outs.length&&afford(h,'keep'))return {t:'build',k:'keep',at:outs.sort((a,b)=>vPips(g,b.id)-vPips(g,a.id))[0].id};
  const spots=P.outposts?legalOut(g,p):[];
  if(spots.length&&afford(h,'outpost'))return {t:'build',k:'outpost',at:pickBest(g,spots,v=>vScore(g,p,v),p)};
  let tr;
  if(spots.length&&(tr=botTradePick(g,p,'outpost')))return {t:'bank',...tr};
  if(P.keeps&&outs.length&&(tr=botTradePick(g,p,'keep')))return {t:'bank',...tr};
  if(!spots.length&&P.roads&&P.outposts&&afford(h,'road')){const e=roadToward(g,p);if(e>=0)return {t:'build',k:'road',at:e}}
  if(g.deck.length&&afford(h,'card')&&(tot(h)>=6||!spots.length&&!afford(h,'road')))return {t:'buy'};
  if(!spots.length&&P.roads&&P.outposts&&roadToward(g,p)>=0&&(tr=botTradePick(g,p,'road')))return {t:'bank',...tr};
  if(!g.offered&&D(g,p)!=='easy'){const to=g.players.findIndex((Q,i)=>i!==p&&!Q.bot);const o=to>=0?botOfferPick(g,p,to):null;if(o)return {t:'offer',to:[to],give:{...zero(),[o.give]:1},get:{...zero(),[o.want]:1}};
    if(to<0||!o)return {t:'nooffer'}}
  if(tot(h)>7&&g.deck.length&&afford(h,'card'))return {t:'buy'};
  return {t:'end'}}

/* ---------- the move engine: what the server runs ----------
   apply(g, seat, move) checks the move and, if allowed, changes g.
   Returns {ok:true} or {ok:false, err}. Moves:
     setup:  {t:'place', v}   {t:'road', e}
     turn:   {t:'roll'} {t:'card', i, rs?, r?} {t:'build', k:'road'|'outpost'|'keep', at} {t:'buy'}
             {t:'bank', give, get} {t:'offer', give, get, to?} {t:'confirm', with} {t:'cancel'} {t:'end'}
     others: {t:'respond', ok, counter?}   (to an offer)
     robber: {t:'discard', d} {t:'robber', tile} {t:'steal', v}
     free roads: {t:'build', k:'road', at} or {t:'skip'}
   g.need says who has to answer before play goes on:
     {k:'discard', due:{seat:count}, p}  {k:'robber', p, then}  {k:'steal', p, vic}  {k:'roads', p, n} */
const bad=err=>({ok:false,err});
const OK={ok:true};
/* whose answer the game is waiting for (a list of seats) */
function waitingFor(g){if(g.phase==='over')return [];if(g.phase==='setup')return [g.order[g.step]];
  const n=g.need;if(n){if(n.k==='discard')return Object.keys(n.due).map(Number);return [n.p]}
  if(g.offer){const o=g.offer,open=o.to.filter(i=>!(i in o.resp));if(open.length)return open;return [o.from]}
  return [g.cur]}
function robberDone(g,p,t){const {vic}=placeRobber(g,p,t);if(vic.length===1){steal(g,p,vic[0]);g.need=null}else if(vic.length>1)g.need={k:'steal',p,vic};else g.need=null}
function endRoads(g){g.need=null}
function apply(g,p,a){
  if(!a||typeof a.t!=='string')return bad('no move');
  if(g.phase==='over')return bad('the game is over');
  if(!g.players[p])return bad('no such seat');
  const P=g.players[p];
  if(g.phase==='setup'){
    if(g.order[g.step]!==p)return bad('not your turn');
    if(a.t==='place'){if(g.su!=='o')return bad('place a road first');if(!canOutpost(g,p,a.v,true))return bad('you cannot build there');g.cur=p;placeOutpost(g,p,a.v,true);g.su='r';return OK}
    if(a.t==='road'){if(g.su!=='r')return bad('place a settlement first');if(!canRoad(g,p,a.e,true))return bad('the road must touch your new settlement');placeRoad(g,p,a.e);g.su='o';g.step++;
      if(g.step>=g.order.length){g.phase='play';g.cur=g.first||0;log(g,'Setup is done. Let the game begin.');beginTurn(g)}else g.cur=g.order[g.step];return OK}
    return bad('not during setup')}
  const n=g.need;
  if(n){
    if(n.k==='discard'){if(a.t!=='discard')return bad('waiting for discards');const k=n.due[p];if(!k)return bad('you do not need to discard');
      const d=cleanHand(a.d);if(!d||tot(d)!==k||RES.some(r=>d[r]>P.hand[r]))return bad(`discard exactly ${k} cards you hold`);
      discard(g,p,d);log(g,`${nm(g,p)} lost ${k} cards to the robber.`);delete n.due[p];if(!Object.keys(n.due).length)g.need={k:'robber',p:n.p};return OK}
    if(p!==n.p)return bad('waiting for another player');
    if(n.k==='robber'){if(a.t!=='robber')return bad('move the robber first');if(!robberOk(g,a.tile,p))return bad('the robber cannot go there');robberDone(g,p,a.tile);return OK}
    if(n.k==='steal'){if(a.t!=='steal')return bad('pick who to rob');if(!n.vic.includes(a.v))return bad('you cannot rob that player');steal(g,p,a.v);g.need=null;return OK}
    if(n.k==='roads'){
      if(a.t==='skip'){endRoads(g);return OK}
      if(a.t!=='build'||a.k!=='road')return bad('place your free roads');if(!canRoad(g,p,a.at,false))return bad('you cannot build a road there');
      n.n--;buildRoad(g,p,a.at,true);if(g.phase!=='play')return OK;if(n.n<=0||!P.roads||!legalRoads(g,p).length)endRoads(g);return OK}
    return bad('waiting')}
  if(g.offer){const o=g.offer;
    if(a.t==='respond'){if(!o.to.includes(p)||p in o.resp)return bad('no offer for you');
      if(a.id!==undefined&&a.id!==o.id)return bad('that offer has changed');
      if(a.counter){const tg={give:cleanHand(a.counter.give),get:cleanHand(a.counter.get)};if(!tg.give||!tg.get)return bad('bad counter-offer');
        /* tg is from p's side; the offerer (a bot) decides now, a person would get a new offer */
        if(g.players[o.from].bot){const ok=RES.every(r=>P.hand[r]>=tg.give[r]&&g.players[o.from].hand[r]>=tg.get[r])&&botAccept(g,o.from,tg,p);
          if(ok){swap(g,p,o.from,tg.give,tg.get);log(g,`${nm(g,o.from)} accepted ${nm(g,p)}'s counter: ${fmt(tg.give)} for ${fmt(tg.get)}.`);g.offer=null;g.acts++;return OK}
          o.resp[p]=false;log(g,`${nm(g,o.from)} said no to ${nm(g,p)}'s counter.`)}
        else{o.resp[p]=false;(o.ctr=o.ctr||{})[p]=tg;log(g,`${nm(g,p)} made a counter-offer: ${fmt(tg.give)} for ${fmt(tg.get)}.`)}}
      else o.resp[p]=!!a.ok;
      if(o.to.length===1&&o.resp[p]){const ok=RES.every(r=>g.players[o.from].hand[r]>=o.give[r]&&P.hand[r]>=o.get[r]);if(ok){swap(g,o.from,p,o.give,o.get);log(g,`${nm(g,o.from)} traded ${fmt(o.give)} to ${nm(g,p)} for ${fmt(o.get)}.`);g.acts++}g.offer=null;return OK}
      if(o.to.every(i=>i in o.resp)&&!o.to.some(i=>o.resp[i]||(o.ctr&&o.ctr[i]))){if(o.to.length===1&&!a.counter)log(g,`${nm(g,p)} turned down ${nm(g,o.from)}'s offer.`);g.offer=null}
      return OK}
    if(p!==o.from)return bad('waiting for the trade');
    if(a.t==='cancel'){g.offer=null;return OK}
    // nobody has to answer first: a new offer, a bank trade or ending the turn takes the open offer back
    if(g.cur===p&&['offer','bank','end'].includes(a.t)){g.offer=null;const r=apply(g,p,a);if(!r.ok)g.offer=o;return r}
    if(a.t==='confirm'&&a.ctr){const q=a.with,tg=o.ctr&&o.ctr[q];if(!tg)return bad('that player made no counter-offer');const Q=g.players[q];
      if(RES.some(r=>Q.hand[r]<tg.give[r]||P.hand[r]<tg.get[r]))return bad('someone no longer has the cards');swap(g,q,p,tg.give,tg.get);log(g,`${nm(g,p)} took ${nm(g,q)}'s counter: ${fmt(tg.get)} for ${fmt(tg.give)}.`);g.offer=null;g.acts++;return OK}
    if(a.t==='confirm'){const q=a.with;if(!o.resp[q])return bad('that player did not accept');const Q=g.players[q];
      if(RES.some(r=>P.hand[r]<o.give[r]||Q.hand[r]<o.get[r]))return bad('someone no longer has the cards');swap(g,p,q,o.give,o.get);log(g,`${nm(g,p)} traded ${fmt(o.give)} to ${nm(g,q)} for ${fmt(o.get)}.`);g.offer=null;g.acts++;return OK}
    return bad('answer or cancel the offer first')}
  if(g.cur!==p)return bad('not your turn');
  if(g.sb&&!['build','buy','end'].includes(a.t))return bad('in the build phase you can only build or buy a card');
  switch(a.t){
    case 'roll':{if(g.rolled)return bad('you already rolled');const [x,y]=rollDice(g);g.rolled=true;g.dice=[x,y];const s=x+y;log(g,`${nm(g,p)} rolled ${s}.`);
      if(s===7){const due=discardsDue(g);g.need=Object.keys(due).length?{k:'discard',due,p}:{k:'robber',p}}else produce(g,s);return OK}
    case 'card':{const c=P.cards[a.i];if(!c)return bad('no such card');if(c.k==='monument')return bad('that card counts by itself');if(c.fresh)return bad('wait until your next turn');if(g.played)return bad('one card per turn');
      if(c.k==='ranger'){if(knight(g,p,c))return OK;g.need={k:'robber',p};return OK}
      if(c.k==='harvest'){const rs=a.rs;if(!Array.isArray(rs)||rs.length!==2||!rs.every(isRes))return bad('pick 2 resources');plenty(g,p,c,rs);log(g,`${nm(g,p)} played Year of Plenty.`);return OK}
      if(c.k==='pathfinder'){if(!P.roads||!legalRoads(g,p).length)return bad('nowhere to build a road');useCard(g,p,c);log(g,`${nm(g,p)} played Road Building.`);g.need={k:'roads',p,n:Math.min(2,P.roads)};return OK}
      if(c.k==='bounty'){if(!isRes(a.r))return bad('name a resource');useCard(g,p,c);bounty(g,p,a.r);return OK}
      return bad('unknown card')}
    case 'build':{if(!g.rolled)return bad('roll first');
      if(a.k==='road'){if(!P.roads||!afford(P.hand,'road'))return bad('you cannot afford a road');if(!canRoad(g,p,a.at,false))return bad('you cannot build a road there');buildRoad(g,p,a.at,false);g.acts++;return OK}
      if(a.k==='outpost'){if(!P.outposts||!afford(P.hand,'outpost'))return bad('you cannot afford a settlement');if(!canOutpost(g,p,a.at,false))return bad('you cannot build a settlement there');buildOutpost(g,p,a.at);g.acts++;return OK}
      if(a.k==='keep'){const V=g.verts[a.at];if(!P.keeps||!afford(P.hand,'keep'))return bad('you cannot afford a city');if(!V||V.own!==p||V.lvl!==1)return bad('pick one of your settlements');buildKeep(g,p,a.at);g.acts++;return OK}
      return bad('unknown building')}
    case 'buy':{if(!g.rolled)return bad('roll first');if(!g.deck.length)return bad('no cards left');if(!afford(P.hand,'card'))return bad('you cannot afford a card');buyCard(g,p);g.acts++;return OK}
    case 'bank':{if(!g.rolled)return bad('roll first');const give=cleanHand(a.give),get=cleanHand(a.get);if(!give||!get||!bankOk(g,p,give,get))return bad('the bank does not take that trade');
      RES.forEach(r=>P.hand[r]+=get[r]-give[r]);log(g,`${nm(g,p)} traded ${fmt(give)} to the bank for ${fmt(get)}.`);g.acts++;return OK}
    case 'offer':{if(!g.rolled)return bad('roll first');const give=cleanHand(a.give),get=cleanHand(a.get);if(!give||!get||!tot(give)||!tot(get))return bad('offer something for something');
      if(RES.some(r=>P.hand[r]<give[r]))return bad('you do not have those cards');
      const to=(Array.isArray(a.to)&&a.to.length?a.to:g.players.map((_,i)=>i)).filter((i,x,arr)=>Number.isInteger(i)&&i!==p&&g.players[i]&&arr.indexOf(i)===x);if(!to.length)return bad('nobody to trade with');
      g.offered=true;g.oid=(g.oid||0)+1;g.offer={id:g.oid,from:p,give,get,to,resp:{}};return OK}
    case 'nooffer':{g.offered=true;return OK}
    case 'end':{if(!g.rolled)return bad('roll first');endTurn(g);return OK}
  }
  return bad('unknown move')}

/* the move a bot makes in this spot, or null if the game is not waiting for this bot */
function botNext(g,p){const P=g.players[p];if(!P||g.phase==='over')return null;
  if(g.phase==='setup'){if(g.order[g.step]!==p)return null;if(g.su==='o')return {t:'place',v:bestSetupV(g,p)};return {t:'road',e:bestSetupRoad(g,p,g.lastV)}}
  const n=g.need;
  if(n){if(n.k==='discard')return n.due[p]?{t:'discard',d:botDiscardPick(g,p,n.due[p])}:null;if(n.p!==p)return null;
    if(n.k==='robber')return {t:'robber',tile:botStormTile(g,p)};
    if(n.k==='steal')return {t:'steal',v:botVictim(g,p,n.vic)};
    if(n.k==='roads'){const e=P.roads?roadToward(g,p):-1;return e>=0?{t:'build',k:'road',at:e}:{t:'skip'}}
    return null}
  if(g.offer){const o=g.offer;if(o.to.includes(p)&&!(p in o.resp))return {t:'respond',ok:botAccept(g,p,{give:o.give,get:o.get},o.from)};
    if(o.from===p){const q=o.to.find(i=>o.resp[i]);return q!=null?{t:'confirm',with:q}:{t:'cancel'}}return null}
  if(g.cur!==p)return null;
  if(g.sb)return botSbPick(g,p);
  if(!g.rolled){if(!g.bk){g.bk=true;const i=botKnightFirst(g,p);if(i>=0)return {t:'card',i}}return {t:'roll'}}
  return botActPick(g,p)}

/* play a whole game with bots only; used by the tests and the load test */
function simulate(cfg){const g=createGame(cfg);let moves=0;const limit=cfg.maxMoves||20000;
  while(g.phase!=='over'&&moves<limit){const w=waitingFor(g);let moved=false;
    for(const p of w){const a=botNext(g,p);if(!a)continue;const r=apply(g,p,a);if(!r.ok)throw new Error(`bot ${p} made a bad move ${JSON.stringify(a)}: ${r.err}`);moved=true;moves++;if(cfg.onMove)cfg.onMove(g,p,a);break}
    if(!moved)throw new Error('the game is stuck waiting for '+JSON.stringify(w))}
  return {g,moves}}

const RR={RES,RN,TER,COST,PIPS,CARDS,VPN,MAPS,S,S3,BANK,H,
  seeded,rand,rnd,shuffle,zero,tot,fmt,afford,NP,D,WINVP,cardName,
  genBoard,createGame,canShape,canOutpost,canRoad,legalRoads,legalOut,rate,vp,harborPts,prodOf,vPips,stormOk,robberOk,stormOnMe,bankOk,longest,updateTitles,checkWin,
  pay,placeOutpost,placeRoad,buildRoad,buildOutpost,buildKeep,buyCard,useCard,bounty,knight,plenty,produce,rollDice,discardsDue,discard,randomDiscard,placeRobber,steal,swap,beginTurn,nextTurn,
  vScore,pickBest,bestSetupV,bestSetupRoad,botGoal,botDiscardPick,botStormTile,botVictim,roadToward,botTradePick,botWeights,botAccept,botOfferPick,botKnightFirst,botCardPick,botActPick,
  waitingFor,apply,botNext,simulate,canSb,sbNext,endTurn,botSbPick};
root.RR=RR;
if(typeof module!=='undefined'&&module.exports)module.exports=RR;
})(typeof globalThis!=='undefined'?globalThis:this);
