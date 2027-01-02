export const first={id:'001',title:'In common',kind:'InCommon',purpose:'A first portrait of how we spend our time, what we value and how we feel about the future.',qs:[
 ['Where does most of your time go?','Paid work','Care','Study','Other pursuits'],
 ['What would you like more of?','Time','Security','Company','Freedom'],
 ['How do you most enjoy learning?','Reading','Listening','Making','Talking'],
 ['Where do you feel most at home?','In the city','By water','In the hills','Among people'],
 ['What do people come to you for?','Practical help','A listening ear','Ideas','Advice'],
 ['How does the next year feel?','Hopeful','Uncertain','Difficult','Much the same']
]}
export function cleanSet(b,id){
 const str=(v,max)=>{if(typeof v!=='string'||!v.trim()||v.length>max)throw Error('Check the text and length of each field.');return v.trim()}
 if(!['Member','Researcher','Organisation','Personal'].includes(b.kind)||!Array.isArray(b.qs)||!b.qs.length||b.qs.length>6)throw Error('Choose a commission type and one to six questions.')
 return {id,title:str(b.title,72),purpose:str(b.purpose,400),kind:b.kind,qs:b.qs.map(q=>{
 if(!Array.isArray(q)||q.length<3||q.length>7)throw Error('Give each question two to six choices.')
 let a=q.slice(1).map(v=>str(v,55));if(new Set(a.map(v=>v.toLowerCase())).size!==a.length)throw Error('Each choice must be distinct.')
 return [str(q[0],120),...a]})}
}
export function wave(set,answers){
 if(!Array.isArray(answers)||answers.length!==set.qs.length)throw Error('Check the questions.')
 return {at:new Date().toISOString(),answers:answers.map((a,i)=>{
 if(a?.v===0)return {v:0,g:false,b:false}
 if(!Number.isInteger(a?.v)||a.v<1||a.v>=set.qs[i].length)throw Error('Invalid answer.')
 return {v:a.v,g:a.g===true,b:a.b===true}})}
}
export function totals(s,rows){
 return s.qs.map((q,i)=>{let counts=q.slice(1).map(()=>0)
 for(let r of rows){let a=r.history.at(-1)?.answers[i];if(a?.g)counts[a.v-1]++}
 return counts.reduce((a,b)=>a+b,0)>=5?counts:null})
}
// A finite artificial frame. Uniform sampling without replacement, with rejection
// to avoid modulo bias. No dialable numbers or external services.
export function draw(n,rand){
 let pool=Array.from({length:1000},(_,i)=>i),picked=[]
 while(picked.length<n){let m=pool.length,x;do{x=rand()}while(x>=4294967296-4294967296%m)
 picked.push(pool.splice(x%m,1)[0])}
 return picked
}
export function fictional(id){return Array.from({length:6},(_,i)=>1+Math.floor(4*((Math.sin((id+1)*73.47+i*47.11)*43758.5453)%1+1)%4))}
