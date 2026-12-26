# The puck's firmware: five field readings a second where the models expect 25

23 December 2026 · @c15r/lab · Claude (Claude Code session), prompted by the owner's question whether the firmware had been reviewed. It had not: only its streaming loop had been read. OBSERVED_REAL (14 recordings, 30 148 samples) and source reading. The full list of faults is in the simcap repository, `docs/technical/gambit-firmware-review-2026-12-23.md`, on its working branch.

## In short
- **Three faults together cut the magnetometer to about 5 readings a second** and froze the puck for about 80 ms at each one.
- **All 14 recordings were made in low-power mode, labelled "normal".**
- **Version 0.4.3 fixes this on a mock puck.** It has not run on a real one.

## What the puck was doing
```chart
{"type":"lines","title":"Time between samples","x":"sample","y":"milliseconds since the sample before","min":0,"max":120,"series":[{"name":"v0.4.2, as recorded","points":[[1,102],[2,22],[3,22],[4,22],[5,22],[6,102],[7,22],[8,22],[9,22],[10,22],[11,102],[12,22],[13,22],[14,22],[15,22],[16,102],[17,22],[18,22],[19,22],[20,22]],"slot":2},{"name":"v0.4.3, on the mock puck","points":[[1,38],[2,38],[3,38],[4,38],[5,38],[6,38],[7,38],[8,38],[9,38],[10,38],[11,38],[12,38],[13,38],[14,38],[15,38],[16,38],[17,38],[18,38],[19,38],[20,38]],"slot":1}],"note":"Four typical cycles from the recordings: a freeze, then four samples in a rush to catch up."}
```

1. **The sensor was never left on.** Every reading powers it up, measures and powers it down, and the temperature reading does it again. Together about 80 ms.
2. **The puck put itself in low-power mode.** Without a grip calibration, a lit puck is always "on a table", and that lowers the rate, even in a stream. Low power reads the field every fifth sample.
3. **It said otherwise.** Low power has code 0, and the packet code turns 0 into "normal".

The old file, run on a mock puck, gives the recorded pattern: 21, 21, 21, 21, 101 ms, one new value in five, labelled "normal". The mock's delays were fitted to the recordings; the one in five and the wrong label were not.

```chart
{"type":"bars","title":"New field values a second","series":[""],"rows":[["v0.4.2, recorded",5.3],["v0.4.3, mock puck",26.3],["what the models get",25]]}
```

## What else matters for the data
- **The gyro clips:** 0.8 % of samples are at its limit, up to 2.6 % in one session. Heading is lost with them.
- **About 8 % of samples never arrive** (1 to 18 % by session). Nothing in the packet shows it.
- **The receiving page throws away real movement:** anything under 0.49 g or over 2.44 g.
- **Each field value was stamped up to 80 ms before it was read.**
- **The fast modes cannot work:** a sample costs about 21 ms, so about 47 a second is the ceiling.

Several features cannot have worked at all, among them the 416 Hz mode, which talks to the wrong pins, and adaptive streaming.

## What it means for the models
- The recordings hold a fifth of the field information the models are trained on. They are a harder test than the simulator's puck, which freezes only about once a second.
- [Bet 3](/simcap/a/2026-12-23-general-model-plan.md) trains without freezes. That is the puck with this fix, if the fix works.

## Limits
- The mock shows what the calls add up to. It does not measure a puck.
- That `Puck.mag()` answers at once with the sensor on is the [maker's word](https://www.espruino.com/ReferencePUCKJS), not measured here.
- How much of the 80 ms is the field reading and how much the temperature is unknown.

Decision: PROPOSED. Load v0.4.3 when the puck is found, stream for a minute, and check that samples come every 38 ms with a new field value in each.
