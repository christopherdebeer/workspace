// The camera has no part in the simulation. Indices identify travellers, never initiative.
import {patch} from './patch.mjs';
export const cast=patch.cast, ids=cast.map((_,i)=>i), name=i=>cast[i].name;
export const ring=x=>(x+9)%9, distance=(a,b)=>Math.min(ring(a-b),ring(b-a));
const towards=(a,b)=>a===b?'wait':ring(a+(ring(b-a)<=4?1:-1));
export const left=s=>10-s.beat, wind=s=>s.weather[s.beat-1], weight=a=>cast[a.id].mass+Number(a.food);
export const at=(s,x)=>s.people.filter(a=>!a.inside && !a.delay && a.x===x);
export const room=(s,x)=>s.dens[x]-s.people.reduce((n,a)=>n+(a.inside&&a.x===x?weight(a):0),0);
const tag=s=>s.day+'.'+s.beat;
function say(s,a,text){a.notes.push({day:s.day,beat:s.beat,text})}
function tell(s,x,text){for(const a of at(s,x)) say(s,a,text)}
const keys=o=>Object.keys(o).map(Number);
const byTime=(x,y)=>x.cost-y.cost||x.k-y.k;
function rand(seed){
 let n=seed>>>0;
 return ()=>{n=(Math.imul(1664525,n)+1013904223)>>>0;return n/4294967296}
}
function dawn(s){
 const rng=rand(s.seed+s.day*3911);
 const stocks=[1,2,3];
 for(const k of keys(s.stems)) s.stems[k].stock=stocks.splice(Math.floor(rng()*stocks.length),1)[0];
 s.weather=Array.from({length:9},()=>Math.floor(rng()*5/2));
 const wet=keys(s.dens)[Math.floor(rng()*2)];
 for(const a of s.people){
  a.delay=Number(a.inside&&a.x===wet&&s.weather[0]===2);
  a.hungry=!a.food;a.cold=!a.inside;
  a.food=a.inside=false;a.report={};a.joint=null;
  if(a.debt&&a.debt.day+4<s.day)a.debt=null;
  if(a.last&&a.last.day+4<s.day)a.last=null;
  if(a.delay)say(s,a,'Rain has sealed the exit for one beat.');
 }
}
export function newGame(mode='bend',seed=91373){
 const short=mode==='last',s={mode,seed,day:short?11:6,beat:1,phase:'play',focus:3,history:[],stems:{},dens:{},weather:patch.opening.wind.slice(),people:[],split:null};
 s.lastDay=s.day+(short?0:2);
 s.places=short?['Dry husk','White clover','Scree','Beech bark','Wild oat','Low tuft','Sedge','Bent stalk','Alder bark']:
 ['Clover arch','Old path','White clover','Dew line','Dandelion','The bend','Twin stems','Floret','Plantain'];
 patch.sites.forEach((p,k)=>{if(p.capacity)s.dens[k]=p.capacity;if(p.height)s.stems[k]={height:p.height,stock:p.stock}});
 s.people=ids.map(id=>({id,x:patch.opening.positions[id],inside:false,food:false,delay:0,hungry:false,cold:false,
  report:{},notes:[],known:[id],debt:null,last:null,meeting:null,joint:null}));
 if(short){
  s.beat=5;s.dens={3:8,8:7};s.stems={4:{height:5,stock:0},0:{height:5,stock:0},6:{height:5,stock:0}};
  for(const a of s.people){a.x=[3,3,8,3,8,2][a.id];a.food=a.id!==5;a.inside=[0,2,4].includes(a.id)}
  say(s,s.people[3],'Burr and I have five beats left. Four steps to the far hollow, then one to get inside.');
 } else {
  for(const id of [3,4])s.people[id].meeting={with:7-id,x:6,day:6,due:3};
  if(mode==='wild'){
   const rng=rand(seed);
   for(const k of keys(s.stems))s.stems[k].height=4+Math.floor(rng()*3);
   dawn(s);for(const a of s.people){a.hungry=a.cold=false}
  }
 }
 observe(s);
 if(mode==='bend'){
  for(const moves of patch.prefix)resolve(s,moves);
  for(const i of [3,4])s.people[i].meeting=null;
  say(s,s.people[4],'I saw six spaces under the plantain on beat 2.');
  say(s,s.people[3],'Midge says there were six spaces at the plantain on beat 2.');
  s.people[3].report[8]={v:6,time:'6.2',via:4};
 }
 return s
}
function observe(s){
 for(const a of s.people){
  if(a.inside||a.delay)continue;
  for(const b of at(s,a.x))if(!a.known.includes(b.id))a.known.push(b.id);
  for(const k of [...keys(s.stems),...keys(s.dens)]){
   if(distance(a.x,k)>1)continue;
   a.report[k]={v:s.stems[k]?.stock??room(s,k),time:tag(s)};
  }
 }
}
// A view can only read its subject's records and public terrain.
export function outlook(s,i=s.focus){
 const a=s.people[i];
 return s.places.map((label,k)=>{
  const seen=a.report[k],fresh=seen?.time===tag(s);
  return {k,label,kind:s.dens[k]?'hollow':s.stems[k]?'stem':'path',height:s.stems[k]?.height,
   cap:s.dens[k],seen,fresh,steps:distance(a.x,k),here:k===a.x}
 })
}
export function reach(s,a,v=wind(s),bodies=at(s,a.x)){
 const h=s.stems[a.x]?.height??Infinity,load=bodies.reduce((n,p)=>n+weight(p),0);
 return {load,h,total:load+cast[a.id].reach+v,holds:v<=cast[a.id].grip,ok:v<=cast[a.id].grip&&load+cast[a.id].reach+v>=h}
}
const fits=(s,a,k,mass=weight(a))=>(a.report[k]?.v??s.dens[k])>=mass;
function route(s,a,x=a.x,mass=weight(a)){
 return keys(s.dens).filter(k=>fits(s,a,k,mass)).map(k=>({k,cost:distance(x,k)+1}))
 .sort((p,q)=>p.cost-q.cost||Number(towards(x,q.k)===ring(x+cast[a.id].preferredStep))-Number(towards(x,p.k)===ring(x+cast[a.id].preferredStep)))[0]
}
function shelter(s,a){
 const h=route(s,a);return !h?'wait':h.k===a.x?'enter':towards(a.x,h.k)
}
export function priority(a,b){
 return cast[b.id].grip-cast[a.id].grip||weight(a)-weight(b)
}
function winners(group,capacity,rank,cost){
 return group.filter(a=>group.filter(b=>rank(b,a)<=0).reduce((n,b)=>n+cost(b),0)<=capacity)
}
function active(a,s){return a.meeting?.day===s.day&&s.beat<=a.meeting.due+1}
function pairAt(s,a){
 if(a.joint?.x===a.x)return a.joint.with;
 if(active(a,s)&&a.meeting.x===a.x)return a.meeting.with;
 return null
}
function ablePair(s,a,b,v){
 return !a.food&&!b.food&&s.stems[a.x]?.stock>=2&&[a,b].every(p=>reach(s,p,v,[a,b]).ok)
}
function auto(s,a){
 if(s.mode==='last'&&a.id===5&&!a.inside){
  const move=[3,4,3,'enter','enter'][s.beat-5];
  if(typeof move==='number'?distance(a.x,move)===1:a.x===3)return move
 }
 if(a.inside)return 'inside';if(a.delay)return 'wait';
 const x=a.x,h=route(s,a),free=left(s)-(h?.cost??0);
 if(a.food)return shelter(s,a);
 const m=a.meeting, partner=pairAt(s,a);
 if(partner!=null&&at(s,x).includes(s.people[partner])&&ablePair(s,a,s.people[partner],wind(s)))return 'gather';
 if(active(a,s)&&a.report[m.x]?.v!==0&&a.report[m.x]?.v!==1&&free>0){
  if(m.x!==x&&distance(x,m.x)<=m.due+1-s.beat)return towards(x,m.x);
  if(x===m.x&&s.beat<=m.due&&free>1)return 'wait'
 }
 if(free<=0&&h)return shelter(s,a);
 if(s.stems[x]?.stock&&reach(s,a).ok)return 'gather';
 const opts=[];
 for(const k of keys(s.stems)){
  if(a.report[k]?.v===0)continue;
  const t=distance(x,k),home=route(s,a,k,weight(a)+1);
  if(t+1>left(s)||h&&home&&t+1+home.cost>left(s))continue;
  const v=s.weather[s.beat-1+t],solo=v<=cast[a.id].grip&&weight(a)+v+cast[a.id].reach>=s.stems[k].height;
  if(!t&&!solo&&!(s.weather[s.beat]<=cast[a.id].grip&&reach(s,a,s.weather[s.beat]).ok))continue;
  opts.push({k,cost:t+Number(!solo)*2+Number(!a.report[k])})
 }
 const choice=opts.sort(byTime)[0];return choice?towards(x,choice.k):shelter(s,a)
}
export function companions(s){
 const a=s.people[s.focus];return a.inside||a.delay?[]:at(s,a.x).filter(b=>b!==a)
}
function remember(s,a,b){
 a.last={id:b.id,day:s.day,x:a.x};
 if(a.debt?.id===b.id)a.debt=null
}
function together(s,a,b){
 remember(s,a,b);remember(s,b,a);
 for(const p of [a,b]){
  if(p.meeting?.day===s.day)p.meeting=null;
  say(s,p,'We gathered together. '+name(p===a?b.id:a.id)+' took a seed too.')
 }
}
function night(s){
 s.history.push({day:s.day,people:s.people.map(a=>({x:a.x,food:a.food,inside:a.inside}))});
 s.phase=s.day===s.lastDay?'end':'night';s.split=null
}
// Resolve intentions from one opening state. No mutation of positions before all claims are final.
export function resolve(s,moves){
 const start=s.people.map(a=>a.x),got=new Set(),joined=[];
 for(const a of s.people){
  const j=pairAt(s,a);
  if(j!=null&&j>a.id&&pairAt(s,s.people[j])===a.id&&s.people[j].x===a.x)joined.push([a,s.people[j]])
 }
 for(let x=0;x<9;x++){
  const group=at(s,x),plant=s.stems[x];
  if(!group.length)continue;
  if(plant){
   const attempts=group.filter(a=>moves[a.id]==='gather'&&!a.food);
   const success=winners(attempts.filter(a=>reach(s,a).ok),plant.stock,(a,b)=>cast[b.id].grip-cast[a.id].grip,()=>1);
   for(const a of attempts){
    if(success.includes(a)){got.add(a.id);tell(s,x,name(a.id)+' took a seed at '+s.places[x]+'.')}
    else say(s,a,reach(s,a).ok?'I missed out in the scramble.':'The wind or the weight was wrong. I missed the seed.')
   }
   plant.stock-=success.length;
  }
  if(s.dens[x]){
   const queue=group.filter(a=>moves[a.id]==='enter'),won=winners(queue,room(s,x),priority,weight);
   for(const a of queue)tell(s,x,name(a.id)+(won.includes(a)?' found shelter at ':' was turned away at ')+s.places[x]+'.');
   for(const a of won)a.inside=true
  }
 }
 for(const i of got)s.people[i].food=true;
 for(const [a,b] of joined)if(got.has(a.id)&&got.has(b.id))together(s,a,b);
 for(const a of s.people){
  const i=a.id,m=moves[i];
  if(!a.inside&&!a.delay&&typeof m==='number'){
   if(distance(start[i],m)!==1)throw Error('Invalid step');
   a.x=m;say(s,a,'I went to '+s.places[m]+'.')
  }
  if(a.delay)a.delay--;
  if(a.joint&&a.joint.beat===s.beat)a.joint=null;
  if(a.meeting?.day===s.day&&(a.food||s.beat>=a.meeting.due+1||a.report[a.meeting.x]?.v<2)){
   say(s,a,'The meeting with '+name(a.meeting.with)+' has ended.');a.meeting=null
  }
 }
 if(s.beat===9)night(s);else{s.beat++;observe(s)}
 return s
}
// No private destination or stock report from an outsider enters a proposal.
function directions(s,a,k){
 const need=distance(a.x,k)+1;
 return need+' beat'+(need===1?'':'s')+' including entry'+(need>left(s)?' · too late for shelter':'')
}
function preferred(a,b){
 return a.debt?.id===b.id?2:a.last?.id===b.id?1:0
}
export function plans(s){
 if(s.phase!=='play')return [];
 const a=s.people[s.focus],x=a.x,others=companions(s),list=[], me=name(a.id),m=a.meeting;
 const add=(key,title,note,move,more={})=>list.push({key,title,note,move,...more});
 if(a.inside||a.delay){
  add('wait',a.inside?'Rest until night':'Wait for the exit',a.inside?'The others keep moving.':'Rain blocks the way for one beat.','wait',{rest:a.inside});return list
 }
 const near=keys(s.dens).filter(h=>distance(x,h)<=1&&room(s,h)>=weight(a));
 for(const b of others){
  if(!b.food||!a.food)continue;
  if(!near.length)for(const k of keys(s.dens)){
   const cost=distance(x,k)+1, capacity=Math.min(a.report[k]?.v??s.dens[k],b.report[k]?.v??s.dens[k]);
   if(!distance(x,k)||capacity<weight(a)+weight(b)||cost+Math.max(cast[a.id].reserve,cast[b.id].reserve)>left(s))continue;
   const step=towards(x,k);
   add('home'+b.id+'-'+k,'Walk towards '+s.places[k]+' with '+name(b.id),'One step together. Reconsider when the entrance is visible.',step,{peer:b.id,other:step})
  }
  const who=name(b.id);
  for(const k of near){
   if(room(s,k)<weight(b))continue;
   const other=keys(s.dens).find(h=>h!==k),door=x===k?'enter':k;
   const tight=room(s,k)<weight(a)+weight(b);
   const first=priority(a,b)<0?me:priority(a,b)>0?who:'Neither';
   add('both'+b.id+'-'+k,x===k?'Try the door together':'Go on together',me+' and '+who+' · '+s.places[k]+(tight?' · '+first+' has priority':' · room for both now'),door,{peer:b.id,other:door});
   if(!tight)continue;
   for(const turn of [b,a]){
    const stay=turn===a?b:a,step=towards(x,other);
    if(step===door)continue;
    const cost=distance(x,other)+1,limit=cast[turn.id].reserve;
    let refusal='';
    if(!fits(s,turn,other))refusal='“I saw too little room there. Try the door or let me wait.”';
    else if(cost+limit>left(s))refusal='“I need '+cost+' beats'+(limit?' and one in reserve':'')+'. I’ll take my chances here.”';
    else if(turn.cold&&cost>=left(s))refusal='“I slept outside last night. I need a beat to spare.”';
    add('turn'+turn.id+'-'+b.id+'-'+k,'Ask '+name(turn.id)+' to turn back',name(stay.id)+' takes '+s.places[k]+'. '+name(turn.id)+' tries '+s.places[other]+' · '+directions(s,turn,other),turn===a?step:door,
     {peer:b.id,other:turn===b?step:door,turn:turn.id,refusal})
   }
  }
 }
 if(s.stems[x]?.stock&&!a.food){
  const r=reach(s,a),j=pairAt(s,a),partner=others.find(o=>o.id===j&&!o.food&&ablePair(s,a,o,wind(s)));
  const note='Load '+r.load+' + reach '+cast[a.id].reach+' + wind '+wind(s)+' = '+r.total+' · need '+r.h;
  add('take',partner?'Gather with '+name(j):'Gather a seed',note,'gather',{refusal:r.ok?'':!r.holds?'“My grip won’t hold in this wind. Wait a beat.”':'“We need more weight here. Ask someone to stay.”',...(partner?{peer:j,other:'gather'}:{})});
  if(s.beat<9&&s.stems[x].stock>=2){
   for(const b of others.slice().sort((p,q)=>preferred(a,q)-preferred(a,p))){
    if(b.food||b.id===partner?.id)continue;
    const v=s.weather[s.beat],who=name(b.id);
    const budget=[a,b].every(p=>left(s)>=2+(route(s,p,x,weight(p)+1)?.cost??0)+cast[p.id].reserve);
    const refusal=b.joint||active(b,s)&&b.meeting.with!==a.id?'“I already gave my word. Try another pair.”':
     !ablePair(s,a,b,v)?'“The two of us can’t manage it next beat. Try now with everyone here.”':
     !budget?'“We’d be too late getting home. Try now.”':b.hungry&&reach(s,b).ok?'“I went hungry yesterday. I’ll reach now.”':'';
    const why=a.debt?.id===b.id?'I saw '+who+' turn back for me. ':a.last?.id===b.id?'We last gathered together. ':'';
    add('pair'+b.id,'Ask '+who+' to gather',why+'Agree now. Reach together next beat if two remain.','wait',{peer:b.id,other:'wait',offer:true,refusal})
   }
  }
 }
 if(s.dens[x])add('enter','Enter '+s.places[x],room(s,x)+' free · '+me+' needs '+weight(a)+'. Entry ends your day.','enter',{refusal:room(s,x)<weight(a)?'“No room. Take the other path.”':''});
 if(s.stems[x]?.stock&&!a.food&&s.beat<9){
  for(const b of others){
   if(!b.food||active(b,s)||b.joint||!reach(s,a,s.weather[s.beat],[a,b]).ok)continue;
   const h=route(s,b),tooLate=!h||left(s)<1+h.cost+cast[b.id].reserve;
   add('hold'+b.id,'Ask '+name(b.id)+' to stay','Both wait. Their load keeps the stem bent at the next opening.','wait',{peer:b.id,other:'wait',refusal:tooLate?'“I need to leave now to get inside.”':''})
  }
 }
 if(active(a,s)&&m.x!==x)add('meet','Head for '+name(m.with),s.places[m.x]+' · due beat '+m.due+' · '+distance(x,m.x)+' steps',towards(x,m.x));
 for(const k of [ring(x-1),ring(x+1)]){
  const spot=outlook(s)[k],to=spot.kind==='hollow'?spot.seen.v+' spaces left':spot.kind==='stem'?spot.seen.v+' seeds · difficulty '+spot.height:'Clover path';
  add('go'+k,'Walk to '+spot.label,to+' · one step',k)
 }
 add('wait',active(a,s)&&x===m.x?'Wait for '+name(m.with):'Stay here',s.stems[x]?'Keep your weight on the stem through the next opening.':'Let the others move. One beat passes.','wait');
 for(const b of others){
  if(active(b,s)||b.joint)continue;
  const k=auto(s,b);
  if(typeof k==='number'&&!list.some(p=>p.peer===b.id&&p.move===k&&p.other===k)){
   add('walk'+b.id,'Walk with '+name(b.id),'Together as far as '+s.places[k]+'. Each of you chooses again there.',k,{peer:b.id,other:k})
  }
 }
 return list
}
export function tomorrow(s){
 if(s.phase!=='play'||s.day===s.lastDay||s.beat===9)return [];
 const a=s.people[s.focus],x=a.x;
 if(a.meeting||!a.food)return [];
 return companions(s).filter(b=>!b.meeting&&b.food).map(b=>{
  const places=keys(s.stems).filter(k=>a.report[k]&&b.report[k]&&[a,b].every(p=>weight(a)+weight(b)-2+cast[p.id].reach+1>=s.stems[k].height));
  const k=places.sort((u,v)=>Number(v===a.last?.x)-Number(u===a.last?.x)||distance(x,u)-distance(x,v)||u-v)[0];
  if(k==null)return null;
  const due=1+Math.max(...[a,b].map(p=>distance(k,route(s,p)?.k??x)));
  return {with:b.id,x:k,due}
 }).filter(Boolean)
}
function agree(s,id){
 const a=s.people[s.focus],b=s.people[id],deal=tomorrow(s).find(m=>m.with===id);
 if(!deal)throw Error('No meeting available');
 for(const p of [a,b]){
  const j=p===a?b.id:a.id;
  p.meeting={with:j,x:deal.x,due:deal.due,day:s.day+1};
  say(s,p,'Tomorrow with '+name(j)+' at '+s.places[deal.x]+', beat '+deal.due+'. Give it one more beat if late.')
 }
}
function play(s,p){
 const a=s.people[s.focus],b=s.people[p.peer],moves=s.people.map(q=>auto(s,q));
 // Today's offer can lapse. Never make the other person wait for an invisible cancellation.
 if(active(a,s)&&a.meeting.x===a.x&&moves[a.id]==='gather'&&p.move!=='gather'){
  const o=s.people[a.meeting.with];
  if(o.x===a.x&&!o.inside&&!o.delay)say(s,o,name(a.id)+' chose another action at the meeting.')
 }
 moves[a.id]=p.move;
 if(b){
  moves[b.id]=p.other;
  if(p.turn!=null){
   const giver=s.people[p.turn],stay=giver===a?b:a;
   tell(s,a.x,name(giver.id)+' turned back for '+name(stay.id)+'.');
   if(priority(giver,stay)<0)stay.debt={id:giver.id,day:s.day,x:a.x}
  }
  if(p.offer)for(const q of [a,b]){
   q.joint={with:q===a?b.id:a.id,x:a.x,beat:s.beat+1};
   say(s,q,'We’ll try for two seeds together next beat.')
  }
 }
 if(a.joint&&p.move!=='gather'&&!p.offer)say(s,a,'I let the gathering plan go.');
 resolve(s,moves);
 if(b&&s.phase==='play'&&(a.x!==b.x||a.inside!==b.inside)){
  s.phase='split';s.split=[a.id,b.id]
 }
}
export function advance(state,cmd){
 const s=structuredClone(state);
 if(s.phase==='play'&&companions(s).some(p=>p.id===cmd.switch)){
  s.focus=cmd.switch
 }else if(s.phase==='split'&&s.split.includes(cmd.follow)){
  s.focus=cmd.follow;s.phase='play';s.split=null
 }else if(s.phase==='night'&&s.people[s.focus].known.includes(cmd.follow)){
  s.focus=cmd.follow;s.day++;s.beat=1;s.phase='play';dawn(s);observe(s)
 }else if(s.phase==='play'){
  const p=plans(s).find(p=>p.key===cmd.key);
  if(!p||p.refusal)throw Error('Plan unavailable');
  if(cmd.meet!=null)agree(s,cmd.meet);
  if(p.rest){while(s.phase==='play')play(s,p)}
  else play(s,p)
 }else throw Error('Choose a viewpoint');
 return s
}
export function replay(mode,seed,log){return log.reduce(advance,newGame(mode,seed))}
