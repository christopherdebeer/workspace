import assert from 'node:assert/strict'
import {parse} from '../client/mermaid/graph.js'
import {examples} from '../client/mermaid/presets.js'
import {score,inspect,phase} from '../client/mermaid/engine.js'
import {assemble,pose} from '../client/mermaid/mechanism.js'
import {camera} from '../client/mermaid/gl.js'

const example=k=>parse(examples[k][1])
const layout=g=>g.edges.map(e=>[e.a.id,e.b.id])
const fork=example('clutch'),choice=example('fault')
assert.deepEqual(layout(fork),layout(choice))
const complete=score(fork),blocked=score(choice)
assert.equal(complete.output,1)
assert.equal(blocked.output,0)
assert.equal(blocked.result,'blocked')
assert.equal(inspect(blocked,blocked.duration).detail,'Latch · 1/3 in · Needs Medium, Slow')
assert.deepEqual(complete.batches.map(s=>s.port),[0,1,2])
assert.equal(complete.jobs.find(j=>j.n.id==='Latch').start,complete.batches.at(-1).t)
assert.equal(inspect(complete,7).waiting.length,2)
assert.equal(inspect(complete,8.25).title,'Released')
assert.equal(inspect(complete,complete.duration).title,'Complete')
const routing=score(choice,new Map([['Feed',[{t:1,value:2}]]]))
assert.equal(routing.batches[0].port,2)
assert.equal(routing.output,0)

const brake=[{t:3.8,value:true}]
const hold=score(fork,new Map([['Slow',brake]]))
assert.equal(hold.result,'held')
assert.equal(hold.output,0)
assert.equal(inspect(hold,hold.duration).waiting.length,2)
const resumed=score(fork,new Map([['Slow',[...brake,{t:6.1,value:false}]]]))
const job=resumed.jobs.find(j=>j.n.id==='Slow')
assert.equal(phase(job,4),phase(job,6))
assert.equal(resumed.output,1)
assert.ok(Math.abs(resumed.tail-complete.tail-2.3)<1e-6)
const loop=example('loop')
assert.equal(score(loop).result,'limit')
assert.equal(score(loop,new Map([['Return',[{t:10,value:1}]]])).output,1)
const queue=score(parse('flowchart LR; A & B --> W --> C'))
assert.equal(queue.output,2)
const service=queue.jobs.filter(j=>j.n.id==='W')
assert.equal(service[1].start,service[0].end)
assert.equal(score(parse('mindmap\n  root\n    a\n    b')).output,2)
assert.throws(()=>parse('graph TD\nA --> B\n%% @time B 0'),/Time/)
assert.throws(()=>parse('graph TD\nA -->'),/node/)
assert.throws(()=>parse('graph TD\nA --> B\n%% @choice B'),/route/)
for(const name of Object.keys(examples)){
 const g=example(name),model=assemble(g),run=score(g)
 assert.ok(model.v.every(Number.isFinite))
 assert.ok(model.i.every(i=>11*i<model.v.length))
 for(const t of [0,3.85,...run.ticks,run.duration]){
   const frame=pose(g,run,t)
   for(const fn of model.poses){
     const p=fn(frame)
     if(p)assert.ok(p.slice(0,3).every(Number.isFinite))
   }
 }
 for(const [w,h] of [[390,844],[1240,790],[844,390],[320,640]]){
   const cam=camera(model,w,h,{x:0,y:0,yaw:0,pitch:0,zoom:1},false)
   for(const n of g.nodes){
     const [x,y]=cam.xy(n.x,.68,n.z)
     assert.ok(x>0&&x<w&&y>0&&y<h,name)
   }
 }
 console.log(name,run.result,run.output)
}
