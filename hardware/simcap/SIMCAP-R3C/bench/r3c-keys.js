// SIMCAP Rev 3C edge buttons and power. Puck.js 2.1 runtime, load into RAM. Not for an original Puck.
// SW2 is D16, SW3 is D27. Both read 1 when pressed.
// SW3 also switches the board on, in hardware. Hold it 2 s (red light), let go, and the board switches itself off.
// The board may only be cut after SW3 is let go: while it is pressed it keeps the power on by itself.
var r3cKeys = (function () {
  var HOLD = 2, OFF = D30, down = {}, handler, arm, watches = [];
  function off() {
    digitalWrite(LED1, 0);
    pinMode(OFF, "output");
    digitalWrite(OFF, 0);      // U7 opens within a few ms. Nothing after this line can be relied on.
  }
  function edge(name, e) {
    if (e.state) {
      if (down[name] !== undefined) return;
      down[name] = e.time;
      if (name === "SW3") arm = setTimeout(function () { arm = undefined; digitalWrite(LED1, 1); }, HOLD * 1000);
      return;
    }
    if (down[name] === undefined) return;   // the press that switched the board on has no start here
    var held = e.time - down[name];
    down[name] = undefined;
    if (name === "SW3") {
      if (arm !== undefined) { clearTimeout(arm); arm = undefined; }
      if (held >= HOLD) return off();
    }
    if (handler) handler(name, held);
  }
  function start(fn) {
    if (watches.length) throw new Error("already running");
    if (Number(process.env.HWVERSION) !== 2.1) throw new Error("requires a PUCKJS 2.1 runtime");
    handler = fn;
    [["SW2", D16], ["SW3", D27]].forEach(function (k) {
      pinMode(k[1], "input_pulldown");
      watches.push(setWatch(function (e) { edge(k[0], e); }, k[1], {edge:"both", repeat:true, debounce:20}));
    });
  }
  function stop() { watches.forEach(function (w) { clearWatch(w); }); watches = []; down = {}; if (arm !== undefined) { clearTimeout(arm); arm = undefined; } digitalWrite(LED1, 0); }
  return {start:start, stop:stop, off:off};
})();
