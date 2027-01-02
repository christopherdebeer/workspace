import {parse} from './graph.js'
import {examples} from './presets.js'
import {score,atTime,clamp} from './engine.js'
import {assemble,pose} from './mechanism.js'
import {renderer,camera} from './gl.js'

const $=s=>document.querySelector(s),canvas=$('canvas'),sample=$('#sample'),seek=$('#seek'),edit=$('dialog')
const params=new URLSearchParams(location.search),preview=params.has('preview')
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches
const home=()=>({x:0,y:0,yaw:0,pitch:0,zoom:1})
let view=home(),draw,cam,g,model,run,src,t=0,playing=false,last=0,pending=0,names=!preview,hits=[],hint='',until=0,tip=''
function build(source){
 const graph=parse(source),next=assemble(graph),schedule=score(graph)
 g=graph;model=next;run=schedule;src=source
 t=0;view=home();last=0;until=0
 hint=(g.nodes.some(n=>n.role==='choice')?'Tap a selector to switch routes':'Tap a wheel to brake')+' · Drag to turn · '+(matchMedia('(pointer:coarse)').matches?'Pinch':'Scroll')+' to zoom'
}
function update(){if(!pending)pending=requestAnimationFrame(tick)}
function tick(now){
 pending=0
 if(playing&&!document.hidden){
   if(last)t+=Math.min(.3,(now-last)/1000)
   last=now
   if(t>=run.duration){
     if(run.result==='complete'&&!reduced&&!params.has('t')&&sample.value!=='clutch')t=0
     else{playing=false;t=run.duration}
   }
 }else last=0
 const w=innerWidth,h=innerHeight,dpr=Math.min(devicePixelRatio,2.5,Math.sqrt(4e6/(w*h)))
 if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){
   canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr)
 }
 cam=camera(model,w,h,view,preview)
 const frame=pose(g,run,t),{title,detail}=frame.snap
 const labels=[]
 hits=[]
 const size=clamp(cam.scale*.21,11.5,14)
 const occupied=[]
 if(names&&cam.scale>=19&&g.edges.length<55){
   for(const n of g.nodes)occupied.push([...cam.xy(n.x,.65,n.z),cam.scale*(n.role==='wheel'?n.r+.22:.74)])
   for(const e of g.edges)for(let i=0;i<=10;i++)occupied.push([...cam.xy(...e.pos(i/10)),cam.scale*.22])
 }
 const put=(n,str,x,y,col='242c2c')=>{
   if(!names||!str||cam.scale<19)return
   const max=Math.max(7,Math.floor(cam.scale*(n?.role==='choice'?4.7:2.6)/(size*.55)))
   if(str.length>max)str=str.slice(0,max-2)+'..'
   const rx=str.length*size*.302+5
   // Place legends beside the moving parts where possible. Keep all projected tracks clear.
   if(n){
     const [cx,cy]=cam.xy(n.x,.68,n.z),d=y-cy
     const alternatives=[[x,y],[x,y+size*1.45],[cx,cy-d],[cx-d-rx,cy],[cx+d+rx,cy]]
     if(n.role==='wheel')alternatives.splice(1)
     else if(cam.scale<30)alternatives.reverse()
     const options=alternatives.filter(([px,py])=>px-rx>4&&px+rx<w-4&&py>50&&py<h-105&&
       !labels.some(l=>Math.abs(l.x-px)<l.rx+rx+3&&Math.abs(l.y-py)<size*1.6))
     if(options.length){
       const cost=([px,py],i)=>i*1.2+occupied.reduce((c,[u,v,r])=>c+Math.max(0,1-Math.hypot(Math.max(0,Math.abs(u-px)-rx),Math.max(0,Math.abs(v-py)-size*.78))/r),0)
       let best=Infinity
       options.forEach((pos,i)=>{const c=cost(pos,i);if(c<best){best=c;[x,y]=pos}})
     }
   }
   if(labels.some(l=>Math.abs(l.x-x)<l.rx+rx+3&&Math.abs(l.y-y)<size+3))return
   labels.push({x,y,col,size,str,rx})
   if(n)hits.push({n,x,y,r:Math.min(rx,18)})
 }
 for(const n of g.nodes){
   const [x,y]=cam.xy(n.x,.68,n.z)
   hits.push({n,x,y,r:Math.max(23,.87*cam.scale)})
   let text=n.label
   if(n.role==='wheel'&&(frame.lock[n.i]||text.length+8<cam.scale*2.65/(size*.55)))text+=' · '+(frame.lock[n.i]?'STOP':n.duration+'s')
   if(n.role==='join')text+=' · '+(frame.ports[n.i]?.size||0)+'/'+n.ins.length
   if(n.role==='choice'){const e=n.outs[frame.channel[n.i]];text+=' > '+(e.label||e.b.label)}
   const offset=cam.scale*(n.wide?1.24:n.role==='wheel'?n.r+.58:1.04)
   put(n,text,x,y+offset,frame.lock[n.i]?'b02c0b':'252923')
 }
 for(const a of g.groups)if(a.center)put(null,a.name,...cam.xy(...a.center))
 for(const e of g.edges)if(e.label&&e.a.role!=='choice')put(null,e.label,...cam.xy(...e.pos(.5)))
 draw(model,cam,frame,labels)
 if(!preview){
   const write=(id,v)=>{if($(id).textContent!==v)$(id).textContent=v}
   write('#time',t.toFixed(1)+'s');write('#title',title);write('#detail',detail)
   $('#dot').style.background=['Blocked','Brake on','Run limit'].includes(title)?'#d9411c':title==='Waiting'?'#d08c0b':'#16837f'
   const compare=['clutch','fault'].includes(sample.value)&&(title==='Blocked'||title==='Complete')
   $('#compare').hidden=!compare||now<until
   $('#hint').hidden=!$('#compare').hidden
   if(compare)write('#compare',sample.value==='fault'?'Change <<choice>> to <<fork>> and run again':'Try <<choice>> in place of <<fork>>')
   write('#hint',now<until?tip:hint)
   if(+seek.max!==run.duration)seek.max=run.duration
   seek.value=t
   const action=playing?'Pause':t>=run.duration?'Replay':'Play'
   if($('#play').ariaLabel!==action){
     $('#play').ariaLabel=action;$('#play').title=action
     $('#symbol').setAttribute('d',playing?'M5 4h5v16H5zM14 4h5v16h-5z':'M6 3v18l15-9z')
   }
 }
 if(playing&&!document.hidden)update()
}
function message(str){
 tip=str;until=performance.now()+3400;setTimeout(update,3450);update()
}
function restart(){run=score(g);t=0;last=0;playing=true;until=0;update()}
function hit(x,y){
 let winner=null,d=1
 for(const h of hits){
   const a=Math.hypot(x-h.x,y-h.y)/h.r
   if(a<d){winner=h.n;d=a}
 }
 return winner
}
function act(n){
 if(!n)return
 if(n.role==='feed'){restart();return}
 if(n.role!=='wheel'&&n.role!=='choice'){
   message(n.label+' · '+(n.role==='join'?'Waits for all '+n.ins.length+' inputs':n.role==='fork'?'Feeds all '+n.outs.length+' routes':pose(g,run,t).snap.delivered.filter(s=>s.n===n).length+' delivered'))
   return
 }
 const wasEnd=t>=run.duration,history=run.controls.get(n.id)||[]
 const selector=n.role==='choice'
 const val=selector?(atTime(history,t)+1)%n.outs.length:!atTime(history,t,false)
 const prev=run.jobs.filter(j=>j.n===n&&j.start<=t).at(-1)
 if(prev&&prev.end<=t&&(!run.jobs.some(j=>j.n===n&&j.start>t)||wasEnd))t=Math.max(prev.start,prev.end-(selector?.42:n.duration*.68))
 const changes=new Map()
 for(const [id,list] of run.controls)changes.set(id,list.filter(e=>e.t<=t))
 changes.set(n.id,[...(changes.get(n.id)||[]),{t,value:val}])
 run=score(g,changes);seek.max=run.duration;seek.value=t
 if(wasEnd){playing=true;last=0}
 const e=n.outs[val]
 message(n.label+' · '+(selector?'Routing to '+(e.label||e.b.label):val?'Brake on. Tap again to release.':'Brake released'))
}
function bind(){
 for(const [k,[name]] of Object.entries(examples))sample.add(new Option(name,k))
 sample.value=Object.hasOwn(examples,params.get('sample'))?params.get('sample'):'clutch'
 sample.onchange=()=>{
   build(examples[sample.value][1]);playing=!reduced;update()
   const url=new URL(location.href);url.search='';if(sample.value!=='custom')url.searchParams.set('sample',sample.value)
   history.replaceState(null,'',url)
 }
 $('#compare').onclick=()=>{
   sample.value=sample.value==='fault'?'clutch':'fault';sample.onchange();restart()
 }
 $('#reset').onclick=restart
 $('#play').onclick=()=>{if(t>=run.duration)t=0;playing=!playing;last=0;update()}
 $('#step').onclick=()=>{playing=false;t=run.ticks.find(x=>x>t+.00001)??(t>=run.duration?0:run.duration);update()}
 seek.oninput=()=>{playing=false;t=+seek.value;update()}
 $('#fit').onclick=()=>{view=home();update()}
 $('#labels').onclick=()=>{names=!names;$('#labels').setAttribute('aria-pressed',names);update()}
 $('#full').hidden=!document.fullscreenEnabled
 $('#full').onclick=()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen()
 let resume=false
 $('#source').onclick=()=>{
   resume=playing;playing=false;update()
   $('textarea').value=src;$('#problem').textContent='';edit.showModal()
 }
 $('#close').onclick=()=>edit.close()
 edit.onclose=()=>{playing=resume;last=0;update()}
 $('form').onsubmit=e=>{
   e.preventDefault()
   try{build($('textarea').value)}catch(err){$('#problem').textContent=err.message;return}
   examples.custom=['Custom',src]
   if(!sample.querySelector('[value=custom]'))sample.add(new Option('Custom','custom'))
   sample.value='custom';resume=true;edit.close()
 }
 addEventListener('keydown',e=>{
   if(edit.open||/INPUT|SELECT|BUTTON/.test(e.target.tagName))return
   if(e.key===' '||e.key==='ArrowRight'){e.preventDefault();$(e.key===' '?'#play':'#step').click()}
 })
 const pointers=new Map()
 const spread=()=>{const [a,b]=pointers.values();return Math.hypot(a.x-b.x,a.y-b.y)}
 let moved=false
 canvas.onpointerdown=e=>{
   canvas.setPointerCapture(e.pointerId);canvas.style.cursor='grabbing'
   pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});moved=pointers.size>1
 }
 canvas.onpointermove=e=>{
   const a=pointers.get(e.pointerId),x=e.clientX,y=e.clientY
   if(!a){canvas.style.cursor=hit(x,y)?'pointer':'grab';return}
   const dx=x-a.x,dy=y-a.y
   if(!moved&&Math.hypot(dx,dy)<5)return
   moved=true
   if(pointers.size===2){
     const d=spread();Object.assign(a,{x,y})
     view.zoom=clamp(view.zoom*spread()/Math.max(1,d),.45,6);view.x+=dx*.5;view.y+=dy*.5
   }else{
     if(e.shiftKey||e.buttons===2){view.x+=dx;view.y+=dy}
     else{view.yaw+=dx*.008;view.pitch=clamp(view.pitch+dy*.007,-.87,.7)}
     Object.assign(a,{x,y})
   }
   update()
 }
 canvas.onpointerup=canvas.onpointercancel=e=>{
   pointers.delete(e.pointerId);canvas.style.cursor='grab'
   if(!moved&&e.type==='pointerup')act(hit(e.clientX,e.clientY))
 }
 canvas.oncontextmenu=e=>e.preventDefault()
 canvas.onwheel=e=>{e.preventDefault();view.zoom=clamp(view.zoom*Math.exp(-e.deltaY*.0015),.45,6);update()}
}
async function start(){
 draw=await renderer(canvas,document.documentElement.dataset.assets)
 if(!preview)bind()
 build(examples[sample.value||'clutch'][1])
 t=clamp(params.has('t')?Number(params.get('t'))||0:(sample.value==='clutch'&&reduced)||preview?3.85:sample.value==='fault'&&reduced?run.duration:0,0,run.duration)
 playing=!preview&&!reduced&&!params.has('t')
 addEventListener('resize',update)
 document.addEventListener('visibilitychange',()=>{last=0;update()})
 canvas.addEventListener('webglcontextrestored',()=>location.reload())
 tick(performance.now())
 window.__mermaid=()=>({t,playing,result:run.result,frame:pose(g,run,t).snap.title,parts:g.nodes.map(n=>[n.id,...cam.xy(n.x,.68,n.z)])})
}
start().catch(err=>{$('#fatal').textContent=err.message;$('#fatal').hidden=false;console.error(err)})
