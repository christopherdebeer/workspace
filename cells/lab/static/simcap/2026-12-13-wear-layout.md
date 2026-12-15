# Independent magnet mounts and wear · 13 December 2026
Executed synthetic study. Each finger has its own axial offset, circumferential angle, disc inclination, centre radius and signed magnetic axis on the marker-bearing phalanx. Circumferential rotation moves the centre and rotates the disc axis together; disc inclination rotates only the axis. Radius is measured from the finger axis. Zero clock is dorsal. Legacy mount inputs remain the default when an explicit mount is absent. The UI edits one digit at a time without resetting the others. It can export 960 enriched training frames at a chosen wear time, with nominal and effective geometry recorded separately. The exported burst uses the corpus rig and moving wrist, with mount geometry held constant over its 32 seconds.

Each virtual ring creeps towards its own displacement with a 45-minute time constant. One slip occurs per ring between minutes 15 and 70. Its displacement relaxes exponentially over a seeded 3–15 minute time constant, retaining 15–60% of the initial slip. The UI scales creep, slip and settling time independently. These are assumed ranges. There is no contact/friction solver, tissue compression, hard axial stop, repeated slip process or measured wear rate. Extreme slider combinations may leave the physically plausible mounting region.

## Mechanical screen
Freeze the 32 clean A-sensor templates separately for each nominal design and each rig. Compare all 32 chords at 15 post-calibration checkpoints over two virtual hours, including slip onsets and one time constant after each slip. Same posture and background, no sensor noise, no neighbouring-finger coupling; independent contributions can be cached. Count transport-rail observations as failures (none on the test panel). Checkpoints deliberately overrepresent slips. These are event-weighted scores, not time-weighted wear probabilities.

Search all 16 thumb-positive polarity patterns at the reference positions. Starting from the best, make two coordinate-search passes over five fingers using ±20° clock, ±2 mm slide or ±10° tilt per step. Radius fixed at 7 mm. Objective is the mean exact-chord accuracy of the lower-scoring half of six search rigs. Use six separate validation rigs to choose between reference, polarity-only and jointly adjusted designs. Score those fixed layouts on 16 additional rigs. This is a local sequential search; polarity was held fixed during positional refinement.

| Layout | Exact / 7680 | Worst rig | Worst checkpoint / 32 |
|---|---:|---:|---:|
| Reference | 5715 | 40.6% | 6 |
| Polarity only | 5789 | 47.7% | 6 |
| Position and polarity | 6849 | 55.0% | 10 |

Selected layout in thumb-to-little order: signs + − − + −; clocks +40, 0, 0, −20, −20 degrees; slides 0, +4, +2, 0, +2 mm; inclinations 0, 0, −10, +10, 0 degrees. The default thumb-positive sign refers to the local disc axis, not an absolute world direction.

## Moving-wrist transfer
Sixteen fresh seeds (901–916), three settled 25 ms exposures per chord at four wear times, same target motions and noise for every candidate. Each case uses the previous synthetic corpus's gain, offset, field gradient, variable endpoints, coupling and wrist trajectory. Freeze one clean template bank per rig and layout at neutral wrist and time zero. Worn geometry stays fixed through each burst. Exact counts per 1536 observations at each checkpoint:

| Layout | 0 min | 30 min | 60 min | 120 min |
|---|---:|---:|---:|---:|
| Reference | 880 | 753 | 599 | 568 |
| Polarity only | 988 | 849 | 700 | 714 |
| Position and polarity | 997 | 937 | 850 | 838 |

At 120 minutes the selected design gains 17.6 percentage points over reference, reaching 54.6%. The time-zero difference shows that some advantage already exists before wear. This benchmark uses nearest templates; the v1 learned decoder was trained on another layout. Future training should group by rig and entire wear history before splitting, and keep design selection separate from decoder evaluation.

Run `node devtools/simcap-wear.mjs > search.json` then `node devtools/simcap-wear-motion.mjs search.json`. Search rerun produced identical results; initial wear equals nominal placement and default explicit mounts match the previous centre/axis geometry. A 390 px browser check verified persistent individual controls, loading the selected design, jumping to slip, and a complete burst export. [Search, layouts and checkpoint counts](/simcap/a/2026-12-13-wear-search.json) · [Transfer counts per rig](/simcap/a/2026-12-13-wear-motion.json).