import {newGame,advance,replay,cast,name,left,weight,wind,at,room,outlook,plans,tomorrow,companions,distance} from './rules.mjs';
import {css} from './layout.mjs';

const q=new URLSearchParams(location.search);
const slot='meadow.field.v1.'+(q.get('seed')||'main');
const style=document.createElement('style');style.textContent=css;document.head.append(style);
document.querySelector('meta[name="viewport"]')?.setAttribute('content','width=device-width, initial-scale=1, viewport-fit=cover');
document.querySelector('meta[name="theme-color"]')?.setAttribute('content','#254f3b');
document.title='Meadow · Field days';
document.body.removeAttribute('class');
let mode='bend',seed=91373,log=[],s,tab='near',sheet='',choice='',meeting=null,saved=true,confirmMode='';
const initialSeed=Number(q.get('seed'))>>>0;
if(initialSeed&&initialSeed!==91373){seed=initialSeed;mode='wild'}
try{
 const state=JSON.parse(localStorage.getItem(slot));
 if(state&&['bend','last','dawn','wild'].includes(state.mode)&&Array.isArray(state.log)&&state.log.length<=500){
  s=replay(state.mode,state.seed,state.log);({mode,seed,log}=state)
 }
}catch{saved=false}
s??=newGame(mode,seed);
function persist(){
 try{localStorage.setItem(slot,JSON.stringify({mode,seed,log}));saved=true}catch{saved=false}
}
function reset(){sheet='';confirmMode='';choice='';meeting=null;persist();draw(true)}
function commit(cmd){s=advance(s,cmd);log.push(cmd);reset()}
const label=t=>'<div class="label">'+t+'</div>';
const small=t=>'<small>'+t+'</small>';
const button=(title,key,cls='',extra='')=>'<button type="button" class="'+cls+'" data-act="'+key+'" '+extra+'>'+title+'</button>';
const option=(title,note,key,picked=false)=>button(title+small(note),key,'option'+(picked?' picked':''),key.startsWith('pick:')?'aria-pressed="'+picked+'"':'');
const count=(n,w)=>n+' '+w+(n===1?'':'s');
const line=(a,b)=>'<div class="line"><span>'+a+'</span><span class="small">'+b+'</span></div>';
const names=xs=>xs.map(name).join(', ');
const who=()=>s.people[s.focus];
const windName=n=>['Still','Breeze','Gust'][n];
function header(){
 return '<header><div class="brand">Meadow<i>Field days</i></div><div class="tools">'+
 (sheet?button('Back to play','close'):button('Undo','undo','',log.length?'':'disabled')+button('Journal','journal')+button('Menu','menu'))+'</div></header>'
}
function top(){
 const ticks=s.weather.map((v,i)=>'<span class="'+(i+1===s.beat?'now':i+1>s.beat?'light':'')+'"></span>').join('');
 return '<div class="between top"><div><div class="label dayline">Day '+s.day+' of '+s.lastDay+' · Beat '+s.beat+' / 9</div><div class="clock" aria-hidden="true">'+ticks+'</div></div>'+
 '<div class="tabs">'+['near','above'].map((t,i)=>button(i?'Overhead':'Traveller','view:'+t,tab===t?'on':'','aria-pressed="'+(tab===t)+'"')).join('')+'</div></div>'
}
function account(a){
 if(a.inside)return 'I’m under cover. '+(a.food?'I have a seed for tonight.':'I came in hungry. I can’t go back for food today.');
 if(a.delay)return 'Rain has sealed the hollow. I can hear it drumming on the leaves.';
 if(mode==='bend'&&s.focus===3&&s.day===6&&s.beat===5)return 'We have a seed each. Three spaces remain under the dandelion. I need three. Midge needs two.';
 if(mode==='last'&&s.focus===3&&s.beat===5)return 'Burr and I need seven spaces. There are six here. The other hollow is four steps away. Getting in takes a fifth.';
 if(s.beat===1&&mode==='dawn'&&s.focus===3&&s.day===6)return 'I promised to meet Midge at Twin stems by beat three. I’m a step away. She’s coming from the plantain.';
 const x=a.x,site=outlook(s)[x],ps=companions(s),ground=site.kind==='hollow'?count(room(s,x),'space')+' left here. Entry costs one beat.':site.kind==='stem'?site.seen.v?count(site.seen.v,'seed')+' on the stem. The reach needed is '+site.height+'.':'This stem has been picked clean.':'The path divides under the leaves.';
 return ground+' '+(ps.length?names(ps.map(b=>b.id))+(ps.length===1?' is':' are')+' here with me.':'I’m here alone.')+' '+(a.food?'I’m carrying a seed.':'I still need a meal.')
}
function words(a){
 const m=a.meeting,ps=companions(s);
 const msg=[];
 if(a.joint)msg.push('“Let’s reach together,” says '+name(a.joint.with)+'.');
 if(m)msg.push((m.day===s.day?'Today':'Tomorrow')+' · '+name(m.with)+' at '+s.places[m.x]+' by beat '+m.due+'. Wait through '+(m.due+1)+'.');
 if(a.debt)msg.push('I remember '+name(a.debt.id)+' turning back for me.');
 if(mode==='bend'&&s.focus===3&&s.day===6&&s.beat===5)msg.push('“There were six spaces under the plantain when I left,” says Midge. That was three beats ago.');
 if(mode==='last'&&s.focus===3&&s.beat===5)msg.push('“I’ve got the stronger grip,” says Burr.');
 if(ps.length&&a.food&&!a.inside&&log.length&&s.dens[a.x])msg.push('A stronger grip goes first. With equal grip the lighter load wins.');
 return msg.map(t=>'<p class="quote">'+t+'</p>').join('')
}
function seenText(k){
 const r=k.seen;
 if(k.kind==='path')return 'Path';
 if(!r)return k.kind==='hollow'?'Hollow · room unknown':'Stem · stock unknown';
 return count(r.v,k.kind==='stem'?'seed':'space')+(k.fresh?' now':' · '+(r.via!=null?name(r.via)+', ':'')+'beat '+r.time.split('.')[1])
}
function map(){
 return label(name(s.focus)+'’s knowledge')+'<h1>Overhead</h1><p class="small">Each row is one step from the next. The last joins the first. Older reports can be wrong.</p><table><thead><tr><th>Place</th><th>Last seen</th><th>Steps</th></tr></thead><tbody>'+
 outlook(s).map(k=>'<tr class="'+(k.here?'here':'')+'"><td>'+k.label+(k.here?small('You are here'):'')+'</td><td>'+seenText(k)+'</td><td>'+k.steps+'</td></tr>').join('')+'</tbody></table>'
}
function logView(a,limit=100){
 const notes=a.notes.slice(-limit).reverse();
 return notes.length?notes.map(o=>'<div class="log"><span>D'+o.day+' · '+o.beat+'</span>'+o.text+'</div>').join(''):'<p class="note">No entries yet.</p>'
}
function info(a){
 const ps=[a,...companions(s)], map=outlook(s);
 return '<aside>'+label('In company')+ps.map(p=>'<div class="row">'+line('<b>'+name(p.id)+'</b>',p.food?'Carrying a seed':'No meal')+small('Load '+weight(p)+' · reach '+cast[p.id].reach+' · grip '+cast[p.id].grip+(p.cold?' · slept outside':'')+(p.hungry?' · hungry last night':''))+(p!==a?button('Follow '+name(p.id),'switch:'+p.id,'link small'):'')+'</div>').join('')+
 '<div class="sep">'+label('On either side')+map.filter(k=>k.steps===1).map(k=>'<div class="row">'+line(k.label,seenText(k))+'</div>').join('')+'</div>'+
 '<div class="sep">'+label('Wind from now')+'<p class="hint">'+s.weather.slice(s.beat-1).map((v,i)=>(i?'':'<b>')+windName(v)+' '+v+(i?'':'</b>')).join(' · ')+'</p></div>'+
 '<div class="sep">'+label('Recent · '+name(a.id))+logView(a,3)+'</div>'+button('How to play','help','link small')+'</aside>'
}
function card(p){return option(p.title,p.note,'pick:'+p.key,p.key===choice)}
function actions(){
 const all=plans(s),sel=all.find(p=>p.key===choice);
 const simple=all.filter(p=>p.key.startsWith('go')||p.key==='wait'),group=all.filter(p=>!simple.includes(p));
 const expand=!group.length||simple.some(p=>p.key===choice);
 const invites=tomorrow(s);
 return '<section class="action">'+label('Propose a plan')+
 '<div class="list">'+(group.length?group:simple).map(card).join('')+'</div>'+
 (group.length&&simple.length?'<details class="details" '+(expand?'open':'')+'><summary>Walk alone or stay</summary><div class="list">'+simple.map(card).join('')+'</div></details>':'')+
 '<div id="decision">'+(sel?.refusal?'<div class="refusal">'+sel.refusal+'</div>':'')+
 (invites.length?invites.map(m=>'<label class="deal"><input type="checkbox" value="'+m.with+'" '+(meeting===m.with?'checked':'')+'><span>Meet '+name(m.with)+' tomorrow'+small(s.places[m.x]+' · beat '+m.due+' · gather if two seeds remain')+'</span></label>').join(''):'')+
 (sel&&!sel.refusal?button(sel.rest?'Rest until night':sel.offer?'Make the offer  ·  1 beat':'Commit beat '+s.beat+'  →','commit','primary'):'<p class="hint">'+(sel?'Choose another plan.':'Choose an action to preview it. Time waits for you.')+'</p>')+'</div></section>'
}
function play(){
 const a=who(),recent=a.notes.filter(o=>o.day===s.day&&o.beat===s.beat-1&&!o.text.startsWith('I went')).map(o=>o.text);
 const news=recent.length?'<div class="alert">'+recent.slice(-2).join(' ')+'</div>':'';
 return top()+'<div class="grid"><section>'+news+(tab==='above'?map():label('With '+name(a.id)+' · '+count(left(s),'beat')+' of light · '+windName(wind(s)))+
 '<h1>'+s.places[a.x]+'</h1><div class="story"><p>'+account(a)+'</p>'+words(a)+'</div>')+actions()+'</section>'+info(a)+'</div>'
}
function part(){
 return '<div class="sheet">'+label('After beat '+(s.beat-1))+'<h1>Whose way?</h1><p class="story">The two paths part. Follow one traveller until dawn or until they meet again. The other goes on independently.</p><div class="list">'+s.split.map(i=>{
  const a=s.people[i];return option('Follow '+name(i),a.inside?'Under cover at '+s.places[a.x]:'Outside · '+s.places[a.x],'follow:'+i)
 }).join('')+'</div></div>'
}
function ending(){
 const a=who(),done=s.phase==='end';
 const account=p=>(p.food?'Fed':'Hungry')+' · '+(p.inside?'sheltered':'outside');
 return '<div class="sheet">'+label('Day '+s.day+' · Nightfall')+'<h1>'+(done?'The last light':'After dark')+'</h1><p class="story">'+name(a.id)+(a.inside?' sleeps under cover at ':' sleeps outside by ')+s.places[a.x]+(a.food?', with a seed for supper.':', still hungry.')+'</p>'+
 (a.meeting?'<p class="quote">Tomorrow, '+name(a.meeting.with)+' at '+s.places[a.meeting.x]+', beat '+a.meeting.due+'.</p>':'')+
 (done?'<div class="sep">'+label('The whole patch · after play')+'<table><thead><tr><th>Traveller</th>'+s.history.map(h=>'<th>Day '+h.day+'</th>').join('')+'</tr></thead><tbody>'+s.people.map(p=>'<tr><td>'+name(p.id)+'</td>'+s.history.map(h=>'<td>'+account(h.people[p.id]).replace(' · ','<br>')+'</td>').join('')+'</tr>').join('')+'</tbody></table><p>Who would you look for in the morning?</p>'+button('Choose another opening','menu','primary'):
 '<div class="sep">'+label('Follow at dawn')+'<p class="small">Choose someone '+name(a.id)+' has met. You’ll only see what they know.</p><div class="list">'+a.known.map(i=>option(name(i),i===a.id?'Stay with this traveller':'Take their point of view','follow:'+i)).join('')+'</div></div>')+'</div>'
}
function guide(){
 return '<h1>Field days</h1><p>Find a seed and shelter before dark. Leave a reason to meet tomorrow. You can follow anyone you meet under In company. Nobody gives orders.</p>'+
 '<h2>One beat at a time</h2><p>Read a traveller’s account or switch to Overhead for the same knowledge arranged by place. Looking is free. Select a plan, then commit. Other travellers act at the same time.</p>'+
 '<p>Walk one link, stay, gather, or enter a hollow. Entry ends your day. Plan for the extra beat at the door. A meal adds one to your load. A rejected plan takes no time. A failed attempt uses the beat.</p>'+
 '<h2>Use the stem</h2><p>Add the load of everyone present to your reach and the wind. Meet the stem’s difficulty to gather. Wind stronger than your grip stops you. A departing body still bends the stem this beat.</p>'+
 '<p>If seeds run short, stronger grips claim first. At a doorway, lighter loads also win between equal grips. A tied group needs enough for everyone in it.</p>'+
 '<h2>Keep your word</h2><p>Two travellers can agree to gather on the next beat, or arrange tomorrow’s harvest before they part. An appointment includes one beat of grace. If either sees fewer than two seeds they can go. A meeting gives no control over the other traveller.</p>'+
 '<p>People remember a better claim given up for them. A recent favour brings a possible partner to mind first. Once you gather together the preference expires.</p>'+
 '<p>At night you eat your seed. Hunger and sleeping out can make a traveller unwilling to wait or take a risk. A wet exit can cost a beat. After the last night you can compare everyone’s outcomes.</p>'+button('Return to the field','close','primary')
}
function menu(){
 if(confirmMode)return '<h1>Start again?</h1><p>This will replace your current journey on this device.</p><div class="list">'+button('Start the new journey','start:'+confirmMode,'primary')+button('Keep playing','close','link')+'</div>';
 return '<h1>Field days</h1><p>Three days in a handspan of meadow. A story of food, shelter and who stays.</p>'+button('How to play','help','link')+
 '<div class="sep">'+label('Choose an opening')+'<div class="list">'+
 option('The bend','Begin with Rue and Midge. Five beats until dark.','new:bend')+
 option('From dawn','Rewind the same patch and play the approach.','new:dawn')+
 option('The last useful beat','One evening with Rue and Burr. Can both get inside?','new:last')+
 option('A change of weather','Same nine places, new wind, stock and stem heights.','new:wild')+'</div></div><p class="small">Current patch · '+(mode==='last'?'91103':91373)+(mode==='wild'?' · weather '+seed:'')+'</p><a href="/meadow?level=mouse">Visit the mouse in Meadow ↗</a>'
}
function draw(top=false){
 const content=sheet?'<section class="sheet">'+(sheet==='help'?guide():sheet==='journal'?label('First-hand account')+'<h1>'+name(s.focus)+'’s journal</h1>'+logView(who()):menu())+'</section>':s.phase==='play'?play():s.phase==='split'?part():ending();
 document.body.innerHTML=header()+'<main>'+content+'</main><footer>'+button('How to play','help')+'<span>'+(saved?'Saved on this device':'Session only')+'</span><a href="/">Lab ↗</a></footer>';
 if(top)window.scrollTo(0,0)
}
document.addEventListener('change',e=>{
 if(!e.target.matches('.deal input'))return;
 meeting=e.target.checked?Number(e.target.value):null;
 for(const box of document.querySelectorAll('.deal input'))box.checked=Number(box.value)===meeting
});
document.addEventListener('click',e=>{
 const b=e.target.closest('[data-act]');if(!b)return;
 const [k,v]=b.dataset.act.split(':');
 if(k==='pick'){
  choice=v;draw();
  const mark=document.querySelector('[data-act="pick:'+v+'"]');
  mark?.focus({preventScroll:true});
  const box=document.querySelector('#decision');
  if(box.getBoundingClientRect().bottom>innerHeight-12)box.scrollIntoView({block:'end'});
 }else if(k==='commit')commit({key:choice,meet:meeting});
 else if(k==='follow')commit({follow:Number(v)});
 else if(k==='switch')commit({switch:Number(v)});
 else if(k==='undo'&&log.length){log.pop();s=replay(mode,seed,log);reset()}
 else if(k==='view'){tab=v;draw(true)}
 else if(k==='new'&&log.length){confirmMode=v;draw(true)}
 else if(k==='start'||k==='new'){
  mode=v;seed=mode==='wild'?Math.floor(Math.random()*999999)+1:91373;log=[];s=newGame(mode,seed);tab='near';reset()
 }else{sheet=k==='close'?'':k;confirmMode='';draw(true)}
});
persist();draw(true);
