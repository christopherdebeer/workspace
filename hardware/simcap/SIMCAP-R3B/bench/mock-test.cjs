// Node host test of the control flow only. No hardware timing simulation.
const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict');
const src = fs.readFileSync(__dirname+'/r3b-probe.js','utf8');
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
const r=env.r3b;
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
