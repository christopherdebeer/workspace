// SIMCAP Rev 3C. Load into RAM on a clean Puck.js 2.1 runtime. B on D1, D2 and D31.
// Use r3c.start() for 5 seconds. r3c.stop() stops it early.
// No save(), no GAMBIT packet changes. Run while the normal app is idle.
// A time is the JS event callback time. B time is the D31 edge captured
// by setWatch. The two clocks describe delivery, not matched conversion.
var r3c = (function () {
  var bus, watch, timer, listening = false, active = false;
  var addr = 0x1e, a, b, ta, tb, na, nb, over, lag;
  function read(reg, n) {
    bus.writeTo(addr, reg);
    var res = bus.readFrom(addr, n);
    if (!res || res.length !== n) throw new Error("short LIS2MDL read");
    return res;
  }
  function write(reg, val) { bus.writeTo(addr, [reg, val]); }
  function int16(lo, hi) { return ((lo | (hi << 8)) << 16) >> 16; }
  function fromA(v) {
    if (!active) return;
    ta = getTime();
    a = [v.x, v.y, v.z];
    na++;
  }
  function fromB(e) {
    if (!active) return;
    try {
      var v = read(0x67, 7);
      if (!(v[0] & 8)) return;
      if (v[0] & 128) over++;
      tb = e.time;
      lag = Math.max(lag, getTime() - tb);
      b = [int16(v[1], v[2]), int16(v[3], v[4]), int16(v[5], v[6])];
      nb++;
    } catch (err) {
      stop();
      print("LIS2MDL error", err);
    }
  }
  function report() {
    return {A_callbacks:na, B_edgesRead:nb, B_overruns:over,
            maxBServiceMs:lag*1000, lastAraw:a, lastBraw:b,
            lastACallbackSec:ta, lastBEdgeSec:tb};
  }
  function stop() {
    if (!active) return;
    active = false;
    if (timer !== undefined) { clearTimeout(timer); timer = undefined; }
    if (watch !== undefined) { clearWatch(watch); watch = undefined; }
    if (listening) {
      Puck.removeListener("mag", fromA);
      listening = false;
      Puck.magOff();
    }
    try { write(0x60, 0x83); write(0x62, 0x10); }
    catch (err) { print("Check B power state", err); }
    print(report());
    if (!na || !nb) print("FAIL: missing data from one or both sensors");
  }
  function start() {
    if (active) throw new Error("probe already running");
    if (typeof Puck === "undefined" || Number(process.env.HWVERSION) !== 2.1)
      throw new Error("requires PUCKJS runtime reporting HWVERSION 2.1");
    bus = new I2C();
    bus.setup({scl:D1, sda:D2, bitrate:100000});
    if (read(0x4f, 1)[0] !== 0x40) throw new Error("B missing or unexpected WHO_AM_I");
    na = nb = over = lag = 0;
    a = b = ta = tb = undefined;
    active = true;
    try {
      write(0x60, 0x83);   // idle with temperature compensation
      write(0x61, 0x02);   // continuous offset cancellation
      write(0x62, 0x11);   // block data update + DRDY
      read(0x68, 6);       // release any stale data-ready flag
      pinMode(D31, "input");
      watch = setWatch(fromB, D31, {edge:"rising", repeat:true});
      Puck.on("mag", fromA);
      listening = true;
      Puck.magOn(40);
      write(0x60, 0x88);   // 50 Hz, continuous
      timer = setTimeout(function () { timer = undefined; stop(); }, 5000);
    } catch (err) { stop(); throw err; }
  }
  return {start:start, stop:stop, report:report};
})();
