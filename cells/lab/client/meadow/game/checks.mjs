import assert from 'node:assert/strict';
import * as G from './rules.mjs';
// Run directly with Node, outside the browser bundle.
const ref={"checkpoint":{"beat":5,"positions":[6,4,8,5,5,8],"inside":["Burr","Sedge","Ash"],"carrying":["Pip","Burr","Sedge","Rue","Midge","Ash"],"stock":{"5":0,"6":0,"7":0},"room":{"4":3,"8":1},"observations":[{"who":["Rue","Midge"],"site":4,"beat":5,"room":3},{"who":["Midge"],"site":8,"beat":2,"room":6}]},"branches":[{"id":"press","beats":[[5,"inside","inside",4,4,"inside"],[4,"inside","inside","enter","enter","inside"]],"afterBeat":6,"admittedTo4":"Midge","freeAt4":1,"freeAt8":1},{"id":"midge_turns","beats":[[5,"inside","inside",4,6,"inside"],[4,"inside","inside","enter",7,"inside"]],"afterBeat":6,"admittedTo4":"Rue","freeAt4":0,"freeAt8":1},{"id":"rue_turns","beats":[[5,"inside","inside",6,4,"inside"],[4,"inside","inside",7,"enter","inside"]],"afterBeat":6,"admittedTo4":"Midge","freeAt4":1,"freeAt8":1}]};
const A=(s,key,meet=null)=>G.advance(s,typeof key==='number'?{follow:key}:{key,meet});
const acts=(s,keys)=>keys.reduce((s,k)=>A(s,k),s);
let orig=G.newGame(),c=ref.checkpoint;
assert.deepEqual(orig.people.map(a=>a.x),c.positions);
assert.deepEqual(orig.people.filter(a=>a.inside).map(a=>G.name(a.id)),c.inside);
assert.equal(G.outlook(orig)[8].seen.v,6);assert.equal(G.room(orig,8),1);
for(const [i,b] of ref.branches.entries()){
 let s=structuredClone(orig);
 for(const step of b.beats)G.resolve(s,step);
 assert(s.people.find(a=>G.name(a.id)===b.admittedTo4).inside);assert.equal(G.room(s,4),b.freeAt4);
 let x=A(orig,['both4-4','turn4-4-4','turn3-4-4'][i]);
 if(i)x=A(x,i===1?3:4);
 x=A(x,i?'enter':'both4-4');
 assert(x.people.find(a=>G.name(a.id)===b.admittedTo4).inside);assert.equal(G.room(x,4),b.freeAt4)
}
let follow=acts(A(orig,'turn4-4-4',4),[3,'enter','wait',3,'meet','meet']);
assert.equal(follow.people[4].x,6);assert(follow.people[3].debt.id===4);
assert.equal(follow.people[3].meeting.x,6);
assert(G.plans(follow).some(p=>p.title==='Gather with Midge'));
let s=G.newGame('last');
assert(acts(s,['go2','go1','go0','go8','enter']).people[3].inside);
assert(!acts(s,['enter','go2','go1','go0','go8']).people[3].inside);
let n=0,z=39;const index=len=>{z=(Math.imul(z,1664525)+1013904223)>>>0;return z%len};
for(let trial=0;trial<400;trial++){
 const mode=['wild','bend','dawn','last'][trial%4],seed=trial+10;
 let s=G.newGame(mode,seed),log=[];
 while(s.phase!=='end'){
  assert(log.length<60);
  const ps=G.plans(s).filter(p=>!p.refusal);
  const cmd=s.phase==='play'?{key:ps[index(ps.length)].key,meet:index(3)===0?G.tomorrow(s)[0]?.with??null:null}:
   {follow:s.phase==='split'?s.split[index(2)]:s.people[s.focus].known[index(s.people[s.focus].known.length)]};
  const prev=s;s=G.advance(s,cmd);n++;log.push(cmd);
  for(const k of Object.keys(s.dens))assert(G.room(s,Number(k))>=0);
  for(const k of Object.keys(s.stems))assert(s.stems[k].stock>=0);
  const stock=g=>Object.values(g.stems).reduce((n,p)=>n+p.stock,0)+g.people.filter(a=>a.food).length;
  if(prev.day===s.day)assert.equal(stock(prev),stock(s));
  for(let i of G.ids)if(prev.day===s.day&&!(prev.phase==='play'&&prev.people[prev.focus].inside))assert(G.distance(prev.people[i].x,s.people[i].x)<=1);
 }
 assert.deepEqual(s,G.replay(mode,seed,log));
}
console.log('400 journeys, '+n+' commands and replay OK')
