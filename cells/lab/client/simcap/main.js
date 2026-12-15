import {NAMES, bits,label,rig,sensors,defaults,observe,features,templates,infer,benchmark,norm,selfTest} from './model.js';
import {startBench} from './bench.mjs';
import {startContinuous} from './continuous-ui.mjs';
import {startSingle} from './single-ui.mjs';
import {startSingleStage} from './single-stage.mjs';
import {startArrayStage} from './array-stage.mjs';

// The page is a stage (one full-screen hand under a glass sheet) for the views that have moved to it, and the
// classic notebook layout, kept whole in a <template>, for the ones that have not yet: `?view=bench|replay` (each
// scrolled to its part) or `?view=classic`. The stage's views: one sensor (the default) and `?view=array`.
const CLASSIC={classic:null, bench:'v2', replay:'capture'};
const view=new URLSearchParams(location.search).get('view')??'';
if(view in CLASSIC) startClassic(CLASSIC[view]);
else if(view==='array') startArrayStage();
else startSingleStage();

function startClassic(anchor){
document.body.className='classic';
document.body.replaceChildren(document.getElementById('classic').content.cloneNode(true));
startSingle(document.getElementById('singlebody'));
// (the array solves live here, a sixth of a second a frame on this thread: only on the full classic page, now that it has its stage view)
if(anchor) document.getElementById('cont')?.remove(); else startContinuous(document.getElementById('contbody'));
startBench();
const legacy = document.getElementById("legacy");
legacy.addEventListener("toggle", function initialize(){ if(legacy.open){startLegacy();legacy.removeEventListener("toggle",initialize)} });
if(anchor) requestAnimationFrame(()=>document.getElementById(anchor)?.scrollIntoView());
}
function startLegacy(){
const $=id=>document.getElementById(id);
const c={...defaults}, mode=$('mode');let mask=0, result;
const preview=new URLSearchParams(location.search).has('preview');
const controls=[['yaw','Yaw',-180,180,1,'°'],['pitch','Pitch',-75,75,1,'°'],['noise','Noise σ',0,20,.5,' µT'],['drift','Common offset',0,100,1,' µT'],['attitude','Attitude error',0,45,1,'°'],['gradient','Sensor mismatch',0,40,1,' µT'],['shift','Ring shift',0,8,.5,' mm'],['moment','Dipole moment',.01,.12,.005,' A·m²'],['range','Sensor limit',100,2000,50,' µT']];
for(const [key,name,min,max,step,unit] of controls){const l=document.createElement('label');l.innerHTML='<span>'+name+' <output></output></span><input type="range">';const inp=l.querySelector('input'),o=l.querySelector('output');Object.assign(inp,{min,max,step,value:c[key]});const update=()=>{c[key]=+inp.value;o.value=c[key]+unit;draw();};inp.oninput=update;inp.onchange=()=>run();$('controls').append(l);o.value=c[key]+unit;}
for(let i=0;i<5;i++){const b=document.createElement('button');b.textContent=NAMES[i];b.onclick=()=>{mask^=1<<i;draw()};$('fingers').append(b);}
$('open').onclick=()=>{mask=0;draw()};$('fist').onclick=()=>{mask=31;draw()};$('random').onclick=()=>{mask=(mask+11)%32;draw()};mode.onchange=draw;
$('bench').onclick=run;
$('reset').onclick=()=>{location.reload()};
const canvas=$('hand'),ctx=canvas.getContext('2d');
const p=v=>[225+v[0]*1740+v[2]*480,292-v[1]*1580-v[2]*780];
function line(a,b,color,width=1){ctx.strokeStyle=color;ctx.lineWidth=width;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(...p(a));ctx.lineTo(...p(b));ctx.stroke()}
function disc(a,r,color){ctx.fillStyle=color;ctx.beginPath();ctx.arc(...p(a),r,0,7);ctx.fill()}
function text(a,t,col='#c1c9c8'){ctx.fillStyle=col;ctx.font='11px monospace';ctx.fillText(t,...p(a))}
function handDraw(){ctx.clearRect(0,0,400,340);
 const h=rig(mask,c.shift/1000,c.moment);
 ctx.strokeStyle='#314249';ctx.lineWidth=1;for(let x=-.07;x<=.071;x+=.02)line([x,-.015,0],[x,.15,0],'#27383d');for(let y=0;y<=.15;y+=.02)line([-.075,y,0],[.075,y,0],'#27383d');
 const palm=[[-.038,0,0],[-.044,.046,0],[-.021,.064,0],[.027,.057,0],[.039,.018,0],[.026,-.012,0]];
 ctx.beginPath();palm.forEach((a,i)=>i?ctx.lineTo(...p(a)):ctx.moveTo(...p(a)));ctx.closePath();ctx.fillStyle='#33454b';ctx.fill();ctx.strokeStyle='#7a8b8c';ctx.stroke();
 h.forEach((f,i)=>{for(let j=0;j<3;j++){line(f.pts[j],f.pts[j+1], '#a1ada7', 11-j*2);disc(f.pts[j],4,'#536966')}const m=f.magnet;line(m.p,m.p.map((x,k)=>x+m.m[k]*.13/c.moment),'#f5bd74',2);disc(m.p,5,'#f5bd74');text(f.pts[3],NAMES[i][0],'#d1d9d4')});
 sensors.forEach((s,i)=>{disc(s,9,i?'#68bbc4':'#e2f3e8');text([s[0]-.008,s[1]-.014,0],i?'B':'A')});
}
function fmt(v){return v.map(x=>x.toFixed(1)).join(' / ')}
function draw(){const o=observe(mask,c),m=mode.value,t=templates(m,c),i=infer(features(o,m),t);handDraw();Array.from($('fingers').children).forEach((b,k)=>{b.classList.toggle('on',!!bits(mask)[k]);b.setAttribute('aria-pressed',String(!!bits(mask)[k]))});
 $('actual').textContent=label(mask);$('inferred').textContent=label(i.mask);$('inferred').className=i.mask===mask?'good':'warn';$('margin').textContent=i.margin.toFixed(1)+' µT';$('nearest').textContent=label(i.second)+' · error '+(i.error+i.margin).toFixed(1)+' µT';
 $('field').textContent=fmt(o.fields[0]);$('earth').textContent=fmt(o.e);$('rawa').textContent=fmt(o.raw[0]);$('rawb').textContent=fmt(o.raw[1]);$('sat').textContent=(m==='differential'?o.saturated:o.raw[0].some(x=>Math.abs(x)>=c.range))?'SATURATED — information lost':'No clipping';
}
function run(){result=benchmark(c);$('results').innerHTML=result.map(r=>'<tr><td>'+({fixed:'Fixed reference',attitude:'Pose correction',differential:'A−B differential'}[r.mode])+'</td><td>'+ (100*r.correct/r.total).toFixed(1)+'%</td><td>'+ (100*r.fingers/(5*r.total)).toFixed(1)+'%</td><td>'+r.closest[2].toFixed(1)+' µT</td></tr>').join('');$('summary').textContent=result[0].total+' synthetic trials / method · '+result[0].saturated+' clipped observations · seed '+c.seed;
 const r=result.find(r=>r.mode===mode.value)||result[0],g=$('confusion').getContext('2d');g.clearRect(0,0,320,320);for(let a=0;a<32;a++)for(let b=0;b<32;b++){let n=r.confusion[a][b];g.fillStyle=n?(a===b?'rgba(110,210,170,'+(.16+.84*n/24)+')':'rgba(245,160,100,'+(.16+.84*n/24)+')'):'#243135';g.fillRect(b*10,a*10,9,9)}$('confcaption').textContent='Confusion: '+mode.options[mode.selectedIndex].text+' · truth rows / predictions columns';
}
mode.addEventListener('change',run);selfTest();draw();run();}
