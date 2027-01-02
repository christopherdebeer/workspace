// Deterministic discrete-event model. A run records the state of every moving part.
// A brake is a pair of time-stamped actions. Re-scoring at the playhead preserves the past.
export const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(v,b))
export const mix=(a,b,t)=>a+(b-a)*t
export const ease=t=>t*t*(3-2*t)
export const atTime=(history,t,fallback=0)=>{
  let v=fallback
  for(const event of history||[]){if(event.t>t)break;v=event.value}
  return v
}
export function workingTime(hist,start,t){
  let elapsed=0,prev=start,brake=false
  for(const e of hist||[]){
    if(e.t>t)break
    if(e.t>prev){if(!brake)elapsed+=e.t-prev;prev=e.t}
    brake=e.value
  }
  return elapsed+(brake?0:Math.max(0,t-prev))
}
function finish(hist,start,duration){
  let prev=start,brake=false
  for(const e of hist||[]){
    if(e.t>prev){
      if(!brake){
        if(duration<=e.t-prev)return prev+duration
        duration-=e.t-prev
      }
      prev=e.t
    }
    brake=e.value
  }
  return brake?Infinity:prev+duration
}

export function score(g,controls=new Map()){
  const events=[],trips=[],jobs=[],batches=[],stages=[],ticks=new Set([0])
  const queues=g.nodes.map(n=>n.ins.map(()=>[]))
  const free=g.nodes.map(()=>0)
  const stops=g.nodes.map(n=>controls.get(n.id)||[])
  let serial=0,output=0,tail=0,cut=false
  function add(n,t,e,col){
    if(events.length>1400){cut=true;return}
    events.push({n,t,e,col,serial:serial++})
  }
  function record(t){if(isFinite(t)){ticks.add(t);tail=Math.max(tail,t)}}
  for(const n of g.starts)add(n,0,null,0)
  let count=0
  while(events.length){
    events.sort((a,b)=>b.t-a.t||b.serial-a.serial)
    const {n,t,e,col}=events.pop()
    if(++count>1024||t>70){cut=true;tail=t;break}
    record(t)
    const i=n.i,hist=stops[i],q=queues[i]
    let inputs=null
    if(n.role==='join'){
      if(!e)continue
      const port=n.ins.indexOf(e)
      const slot={n,port,t,col,end:Infinity}
      q[port].push(slot);batches.push(slot)
      if(!q.every(a=>a.length))continue
      inputs=q.map(a=>a.shift())
    }
    const start=Math.max(t,free[i])
    const end=finish(n.role==='wheel'?hist:[],start,n.duration)
    if(inputs)for(const slot of inputs)slot.end=start+.38*n.duration
    const job={n,t,start,end,col,inputs,hist,edge:e}
    jobs.push(job);free[i]=end
    record(start);record(end)
    if(!Number.isFinite(end))continue
    if(!n.outs.length){output++;stages.push({n,t:end,col});continue}
    const chosen=atTime(hist,end,0)%n.outs.length
    const exits=n.role==='choice'?[n.outs[chosen]]:n.outs
    for(const out of exits){
      const lane=n.outs.indexOf(out)
      const ink=exits.length>1||n.role==='choice'?1+lane%5:n.role==='join'?0:col
      const arrive=end+(out.loop?1.55:.86+.22*Math.max(0,out.b.rank-out.a.rank-1))
      trips.push({e:out,start:end,end:arrive,col:ink})
      add(out.b,arrive,out,ink)
    }
  }
  const state={jobs,batches,trips,stages,controls,output,cut,tail,ticks:[...ticks].sort((a,b)=>a-b)}
  const held=jobs.filter(j=>!isFinite(j.end)),pending=batches.filter(b=>!isFinite(b.end))
  state.result=cut?'limit':held.length?'held':pending.length?'blocked':'complete'
  state.duration=Math.min(75,Math.max(tail,...Array.from(controls.values(),a=>a.at(-1)?.t||0))+.85)
  return state
}
export function inspect(run,t){
  const moving=run.trips.filter(a=>t>=a.start&&t<a.end)
  const jobs=run.jobs.filter(j=>t>=j.start&&t<j.end)
  const waiting=run.batches.filter(a=>t>=a.t&&t<a.end)
  const delivered=run.stages.filter(s=>s.t<=t)
  const held=jobs.filter(j=>j.n.role==='wheel'&&atTime(j.hist,t,false))
  const gates=new Map()
  for(const a of waiting){if(!gates.has(a.n))gates.set(a.n,new Set());gates.get(a.n).add(a.port)}
  const jam=Array.from(gates).find(([n,ports])=>ports.size<n.ins.length)
  const quiet=!moving.length&&jobs.length===held.length
  let title='Running',detail=''
  if(held.length){title='Brake on';detail=held.map(j=>j.n.label).join(', ')}
  else if(jam){
    const [n,ports]=jam
    title=quiet?'Blocked':'Waiting'
    const missing=n.ins.filter((e,i)=>!ports.has(i)).map(e=>e.a.label)
    detail=n.label+' · '+ports.size+'/'+n.ins.length+' in'+(quiet?' · Needs '+missing.join(', '):'')
  }else if(quiet&&run.cut){title='Run limit';detail='Replay to restart'}
  else if(quiet&&delivered.length){title='Complete';detail=delivered.length+' delivered'}
  else if(jobs.some(j=>j.inputs)){title='Released';detail='All inputs received'}
  else if(moving.length){detail=moving.length+' in transit'}
  else detail=jobs.map(j=>j.n.label).join(' · ')
  return {jobs,moving,waiting,delivered,held,gates,title,detail}
}
export function phase(job,t){
  return clamp((job.n.role==='wheel'?workingTime(job.hist,job.start,t):t-job.start)/job.n.duration)
}
