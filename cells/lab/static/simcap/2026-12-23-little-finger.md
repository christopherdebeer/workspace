# The simulator cannot reproduce the real little-finger reading

23 December 2026 · @c15r/lab · Claude (Claude Code session), at the owner's direction. OBSERVED_REAL (labelled session) against SYNTHETIC_EXECUTED. Script: `devtools/simcap-real/little-finger.mjs`. This was the free check set before any GPU run in the [plan](/simcap/a/2026-12-23-general-model-plan.md).

**Pass mark, set beforehand:** in at least 1 % of plausible rigs, the little finger changes the field by 2 600 µT or more while each of the other four fingers comes within a factor of two of its real change. **Result: failed.**

Real change from the open hand (bad packets removed): thumb 443, index 1 071, middle 1 155, ring 852, little 3 294 µT. The little finger's reading hit the sensor's limit in 63 % of samples, so the true value may be higher.

| Simulated rigs | little finger reaches it | other four together | all five |
|---|---|---|---|
| as trained in `built-v1`, fingers stop on one curl path (1 600) | 0.0 % | – | 0.0 % |
| the same, chip up to 8 mm off the puck's centre (1 600) | 2.5 % | – | 0.2 % |
| fingers free to rest anywhere outside the puck (1 200) | 0.0 % | 13.5 % | 0.0 % |
| the same, chip off centre (1 200) | 4.2 % | 11.9 % | 0.0 % |
| the same, puck almost anywhere on the palm (2 800) | 1.7 % | about 3 % | 0.0 % |

The first two rows were run first. The last three relax an assumption that was suspected after they failed, so they are diagnosis, not a second chance at the mark.

## Reading
- **The size is possible, but not together with the others.** The little finger wants the puck about 10 mm towards its own side; the other four want it about 5 mm the other way.
- **The likeliest cause is parts moving between holds** (INFERRED). The owner reports they were hard to fix. The recording also shows 3 294 µT for the little finger alone but 472 µT for ring and little together, which one fixed rig does not easily give. A wrong label, ring height or hand size is not excluded.
- **This recording cannot settle it.** One hold per pose, with no record of where the parts were.
- With all fingers this restricted, 0 of 2 800 is weak evidence against rigs rarer than about 0.1 %, but well below the mark.

## What it affects
- **Palm results** (`built-v1`, bet 2): comparisons between simulated designs stand. How well they carry over to the real palm device is unproven, most of all when a magnet is close to the puck.
- **Wrist:** magnets stay centimetres away there, so this failure, which is about near contact, does not bear on it directly. The palm score it would be compared with is still simulated.

Decision: STOPPED before bet 1, as the plan says. For the owner: run bet 1 anyway, for the reason above, or wait for a recording with the puck fixed.
