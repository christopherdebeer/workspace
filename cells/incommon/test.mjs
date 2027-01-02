import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
import {first,cleanSet,wave,draw,totals} from './core.mjs'
import {randomBytes} from 'node:crypto'
let picks=draw(60,()=>randomBytes(4).readUInt32BE())
assert.equal(new Set(picks).size,60)
assert(picks.every(x=>x>=0&&x<1000))
const answer=(v,g,b)=>wave(first,first.qs.map(()=>({v,g,b})))
let yes=answer(2,true,false),no=answer(1,false,true)
let five=Array.from({length:5},()=>({history:[no,yes]}))
assert.deepEqual(totals(first,five)[0],[0,5,0,0])
five[0].history.push(no)
assert.equal(totals(first,five)[0],null)
assert.equal(answer(0,true,true).answers[0].b,false)
assert.throws(()=>answer(8,true,true))
assert.throws(()=>cleanSet({kind:'Member',title:'T',purpose:'P',qs:[['Q','A','a']]},'x'))
const html=JSON.parse(readFileSync('page.ts','utf8').split('export const page=')[1])
let code=html.split('<script type="module">')[1].split('</script>')[0].split("document.addEventListener('change'")[0]
let f={...first,rev:'a',history:[yes],counts:totals(first,five)}
let ctx={f,picks,assert,console,document:{querySelector:()=>({value:'5'})}}
vm.runInNewContext(code+`
data={sets:[f],owner:true,sim:{ids:picks,at:'2026-12-08'}}
s=f
for(let id of picks)assert(fictional(id).every(x=>x>=1&&x<=4))
for(let fn of [home,edit,view,results,sample,about,create])assert(fn().length>100)
compare()
let svg=badge(s,visible(last(s)))
assert(!svg.includes('#ea6138'))
assert(!svg.includes('Care'))
s.history[0].answers[0].b=true
assert(badge(s,visible(last(s))).includes('#ea6138'))
assert(!badge(s,visible(last(s))).includes('#2859b8'))
assert(!esc('<script>').includes('<'))
`,ctx)
console.log('Sampling, disclosure, suppression, withdrawal, validation, page templates and SVG checks passed.')
