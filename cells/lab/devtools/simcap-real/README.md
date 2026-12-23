# Real GAMBIT recordings against the simulator (2026-12-18 real-recordings note)

The recordings live on the simcap repository's `data` branch (`GAMBIT/*.json`). Extract them to a directory of their
own and run every script with `python3 -I`:

```
git -C <simcap> fetch origin data && git -C <simcap> archive FETCH_HEAD GAMBIT | tar -x -C <raw>
python3 -I sensor.py <raw>/GAMBIT sensor.json        # timing, still-window noise, gyro bias, motion rates
python3 -I sphere.py <raw>/GAMBIT sphere.json        # ambient field magnitude and hard-iron centre per session
python3 -I poses.py <raw>/GAMBIT/2025-12-31T14_06_18.270Z.json poses.json   # the labelled five-magnet holds
node simposes.mjs simposes.json 300 current          # the simulator's field for the same poses, 300 rigs, 4 placements
python3 -I compare.py poses.json simposes.json compare.json
```

2026-12-23 real-fit note (numpy and scipy; run from a scratch directory, outputs land there):

```
python3 -I fit_run.py <raw>/GAMBIT/2025-12-31T14_06_18.270Z.json tight.json 30          # geometry fit, 30 shuffles
python3 -I fit_run.py <raw>/GAMBIT/2025-12-31T14_06_18.270Z.json loose.json 16 loose    # puck and rings free to turn
python3 -I streams.py <raw>/GAMBIT && python3 -I replay_models.py current && python3 -I replay_models.py aligned && python3 -I replay_score.py
python3 -I wrist.py; python3 -I wristbend.py
```

2026-12-23 little-finger note: see the header of `little-finger.mjs` (no recording needed).

2026-12-23 puck-internals note: `python3 -I puck_steel.py <raw>/GAMBIT matrix.json`.
