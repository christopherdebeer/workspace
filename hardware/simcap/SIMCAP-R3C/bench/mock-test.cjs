// Node host test of the control flow only. No hardware timing simulation.
const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict');
const src = fs.readFileSync(__dirname+'/r3c-probe.js','utf8');
let reg, id=0x40, edge, callback, end, stopped=false, writes=[];
let frame=[0x88,255,255,0,128,255,127];
class FakeBus {
  setup({scl,sda}){ assert.equal(scl,1);assert.equal(sda,2); }
  writeTo(addr,arg) {
    assert.equal(addr,0x1e);
    if (typeof arg==='number') reg=arg;
    else writes.push(Array.from(arg));
  }
  readFrom(addr,n){return reg===0x4f?[id]:reg===0x68?Array(6).fill(0):frame;}
}
const env = {process:{env:{HWVERSION:2.1}},I2C:FakeBus, D1:1,D2:2,D31:31,
  Puck:{on:(k,f)=>callback=f,removeListener:(k,f)=>{assert.equal(callback,f);callback=null;},
        magOn:x=>assert.equal(x,40),magOff:()=>stopped=true},
  pinMode:()=>{},setWatch:(f,p,o)=>{assert.equal(p,31);edge=f;return 0;},
  clearWatch:()=>edge=null,getTime:()=>1.1,print:()=>{},
  setTimeout:(f,n)=>{assert.equal(n,5000);end=f;return 0;},clearTimeout:()=>end=null};
vm.runInNewContext(src,env);
const r=env.r3c;
id=0; assert.throws(()=>r.start(),/WHO_AM_I/);assert.equal(writes.length,0);
id=64;r.start();assert.throws(()=>r.start(),/already running/);
callback({x:7,y:2,z:1});edge({time:1});
assert.deepEqual(Array.from(r.report().lastBraw),[-1,-32768,32767]);
assert.equal(r.report().B_overruns,1);assert.equal(r.report().A_callbacks,1);
frame=[0,0,0,0,0,0,0];edge({time:1});assert.equal(r.report().B_edgesRead,1);
end();assert(stopped);assert.equal(callback,null);assert.equal(edge,null);
assert.deepEqual(writes.slice(-2),[[0x60,0x83],[0x62,0x10]]);
r.start();frame=[0];edge({time:2});assert.equal(edge,null);assert.equal(end,null);
r.start();r.stop();assert.equal(end,null);assert.equal(callback,null);
env.process.env.HWVERSION=2;assert.throws(()=>r.start(),/HWVERSION/);
console.log("Mock checks passed. Hardware untested.");

// The edge buttons
{
  const pins={}, modes={}, seen=[], w={}; let timer, id=0;
  const e2={process:{env:{HWVERSION:2.1}},D16:16,D27:27,D30:30,LED1:5,pinMode:(p,m)=>modes[p]=m,digitalWrite:(p,v)=>pins[p]=v,
    setWatch:(f,p)=>{w[p]=f;return ++id;},clearWatch:()=>{},setTimeout:(f,n)=>{assert.equal(n,2000);timer=f;return 1;},clearTimeout:()=>timer=null};
  vm.runInNewContext(fs.readFileSync(__dirname+'/r3c-keys.js','utf8'),e2); const k=e2.r3cKeys; k.start((n,h)=>seen.push([n,h>1]));
  w[27]({state:0,time:0}); assert.equal(seen.length,0); assert.equal(pins[30],undefined);        // let go after switching on: nothing
  w[16]({state:1,time:1}); w[16]({state:0,time:1.1}); w[27]({state:1,time:2}); w[27]({state:0,time:2.2});
  assert.deepEqual(seen,[['SW2',false],['SW3',false]]); assert.equal(pins[30],undefined); assert.equal(timer,null);   // short presses never cut power
  w[27]({state:1,time:5}); timer(); assert.equal(pins[5],1); assert.equal(pins[30],undefined);    // red, still on while held
  w[27]({state:0,time:7.5}); assert.equal(pins[30],0); assert.equal(modes[30],'output'); assert.equal(seen.length,2); // cut only after letting go
}
console.log('Button checks passed. Hardware untested.');
