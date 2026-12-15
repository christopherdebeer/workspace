import {sessionRows,header} from './corpus.mjs';
import {NAMES,bits,rng} from './model.js';
import {rigDefaults,plant,closest} from './physics.mjs';
import {neutral,wearSession,worn} from './wear.mjs';

export function wearPanel(parent,draw,assetRoot){
  const panel=document.createElement('details');panel.className='panel full';
  panel.innerHTML='<summary>Ring placement and wear</summary><div class="layout"><canvas width="440" height="320" aria-label="Current magnet placement"></canvas><div><div class="vcontrols"></div><p class="pose"></p></div></div><button class="candidate">Load tested layout</button><button class="resetMount">Reference layout</button><button class="slip">Jump to selected ring slip</button><button class="exportWear">Export training burst at this wear time</button><output class="wearStatus"></output>';
  parent.prepend(panel);
  const controls=panel.querySelector('.vcontrols'),status=panel.querySelector('.wearStatus');
  let design=neutral(),finger=0,minutes=0,seed=251,chord=31;
  const options={},sliders={},outputs={};
  function choose(name,items,value,change){
    const label=document.createElement('label'),select=document.createElement('select');
    label.append(name,select);for(const [v,t] of items)select.add(new Option(t,v));select.value=value;
    select.onchange=()=>{change(+select.value);refresh()};controls.append(label);return select;
  }
  choose('Edit finger',NAMES.map((n,i)=>[i,n]),0,v=>{finger=v});
  const polarity=choose('Polarity',[[1,'+'],[-1,'−']],1,v=>design[finger].sign=v);
  choose('Commanded chord',Array.from({length:32},(_,m)=>[m,m===0?'Open':NAMES.filter((_,i)=>bits(m)[i]).join(' + ')]),31,v=>chord=v);
  function slider(key,name,min,max,step,value,change){
    const label=document.createElement('label'),input=document.createElement('input'),out=document.createElement('output');
    input.type='range';Object.assign(input,{min,max,step,value});input.setAttribute('aria-label',name);label.append(name,out,input);controls.append(label);
    input.oninput=()=>{change(+input.value);refresh()};sliders[key]=input;outputs[key]=out;
  }
  for(const [k,name,lo,hi,step] of [['slide','Axial slide (mm)',-6,6,.1],['clock','Ring rotation (°)',-180,180,.5],['tilt','Disc tilt (°)',-80,80,.5],['radius','Centre radius (mm)',5,12,.1]]){
    slider(k,name,lo,hi,step,design[0][k],v=>design[finger][k]=v);
  }
  slider('time','Wear time (min)',0,120,.1,0,v=>minutes=v);
  slider('seed','Wear trajectory seed',251,299,1,251,v=>seed=v);
  for(const [k,name,lo,hi] of [['drift','Creep amplitude',0,2],['slip','Slip amplitude',0,2],['settleScale','Settling time multiplier',.1,3]]){
    slider(k,name,lo,hi,.1,1,v=>options[k]=v);
  }
  function refresh(){
    for(const key of ['slide','clock','tilt','radius'])sliders[key].value=design[finger][key];
    polarity.value=design[finger].sign;sliders.time.value=minutes;
    for(const k of Object.keys(outputs))outputs[k].value=sliders[k].value;
    const events=wearSession(seed),mounts=worn(design,events,minutes,options),m=mounts[finger],r=rng(seed+7300);
    const cfg={...rigDefaults,closure:.94+.12*r(),sensorY:30+6*r(),sensorZ:8+4*r()};
    try{
      const bank=Array.from({length:32},(_,mask)=>plant(bits(mask),{...cfg,mounts:design}).field[0]);
      const current=plant(bits(chord),{...cfg,mounts});draw(panel.querySelector('canvas'),current,bits(chord));
      const winner=closest(current.field[0],bank)[0];
      const label=winner.mask===0?'Open':NAMES.filter((_,i)=>bits(winner.mask)[i]).join(' + ');
      status.value='Minute '+minutes.toFixed(1)+' · '+NAMES[finger]+' effective slide '+m.slide.toFixed(2)+' mm, rotation '+m.clock.toFixed(1)+'°, tilt '+m.tilt.toFixed(1)+'°, radius '+m.radius.toFixed(2)+' mm. Predicted '+label+' using the time-zero calibration.';
    }catch(e){status.value=e.message}
  }
  panel.querySelector('.slip').onclick=()=>{minutes=wearSession(seed)[finger].event;refresh()};
  panel.querySelector('.resetMount').onclick=()=>{design=neutral();refresh()};
  panel.querySelector('.candidate').onclick=async()=>{try{const response=await fetch(assetRoot+'2026-12-13-wear-search.json');if(!response.ok)throw Error('Layout unavailable');const result=await response.json();design=result.designs[result.chosen];refresh()}catch(e){status.value=e.message}};
  panel.querySelector('.exportWear').onclick=()=>{
    try{
      const mounts=worn(design,wearSession(seed),minutes,options);
      const payload={schema:'simcap-wear-burst-1',seed,minutes,options,nominal:design,effective:mounts,columns:header.split(','),rows:sessionRows(seed,true,2,mounts)};
      const url=URL.createObjectURL(new Blob([JSON.stringify(payload)],{type:'application/json'}));
      const a=document.createElement('a');a.href=url;a.download='simcap-wear-'+seed+'-'+minutes.toFixed(1)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    }catch(e){status.value=e.message}
  };
  panel.addEventListener('toggle',()=>{if(panel.open)refresh()});
}
