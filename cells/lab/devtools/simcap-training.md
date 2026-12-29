# SIMCAP training: how to run it, repeat it and extend it

One job file describes a whole experiment: the data, the arms (one arm = one model) and the training settings. The same
code runs it on Modal, a Mac, any GPU machine or CPU.

| File | Role |
|---|---|
| `simcap-jobs/*.json` | job files; `current.json` is the one the workflow runs |
| `simcap-seqbench-gen.mjs` | simulated sessions. `SIMCAP_RIG=built` is the device as built |
| `simcap-seqbench-train.py` | trains and scores one model |
| `simcap-built-run.py` | data then every arm, on this machine; also the functions Modal calls |
| `simcap-modal.py` | the same on Modal: data on small CPU machines, one L4 GPU per model, four at a time |
| `simcap-models.py`, `simcap-models.json` | every trained model, kept for good on Modal's volume, with its SHA-256 |
| `simcap-built-score.py` | paired comparison of the arms |
| `simcap-setup-eval.py` | scores saved models on tests that change one thing about the set-up; free, on a CPU |
| `simcap-built-plot.py` | loss and error curves, results and settling plots |
| `.github/workflows/simcap-train.yml` | runs `current.json` on Modal when it changes, keeps the results as an artifact |

## Run a job
**From any session, through GitHub Actions** (needs `MODAL_TOKEN_ID` and `MODAL_TOKEN_SECRET` in the repository's Actions
secrets; never in a file, a fact or a cell):
1. Copy a job over `simcap-jobs/current.json`, commit and push. The push is the request, and it spends Modal credit.
2. When the run ends, download the artifact `simcap-models` from it.
3. The artifact holds the models, the plots and `report.json`. To redo them: `python3 devtools/simcap-built-plot.py <dir>/<job name>` and
   `python3 devtools/simcap-built-score.py <dir>/<job name> report.json`

To run the same job again, change its `name`: the workflow only starts when the file changes.

**From a Mac, on Modal:** `pip install modal`, `modal token set`, then
`modal run devtools/simcap-modal.py --job devtools/simcap-jobs/built-v1.json --out out`

**On the machine itself** (Node 22.7+, Python with numpy and torch):
`SIMCAP_DEVICE=mps python3 devtools/simcap-built-run.py devtools/simcap-jobs/built-v1.json out` (`cuda` or `cpu` elsewhere)

A cloud session cannot start Modal itself: its proxy does not carry gRPC. That is why the workflow exists.

## What makes a run repeatable
- Every session is drawn from its seed. Train, validation and test use separate seed ranges.
- Arms that share a polarity share every session. Across polarities the hands, motion, puck and noise draws are the same
  and only the ring signs differ. So arms are compared session by session.
- Data is cached under a key made from the job's data settings and the generator's and simulator's source. Change either
  and new data is made; old data is never reused by mistake.
- Without `SIMCAP_RIG` the generator's output is byte for byte what it was for earlier notes.
- GPU training is not bit-exact between runs. Use three seeds, and do not rank differences smaller than the spread between them.

## Checkpoints, and going on from one
Since 26 December 2026 nothing trained is thrown away. On Modal's volume `simcap-data`, under `models/<job>/<arm>/`:

| File | Holds | For |
|---|---|---|
| `pass-NN.pt` | the weights after pass NN, and that pass's scores | scoring any moment of a run later |
| `full-NN.pt` (every fifth pass and the last) | also the optimiser, the learning-rate schedule and the random state | branching off while the steps are still large |
| `last.pt` | the same, for the newest pass | a stopped run goes on by itself when the same job is started again, and ends on the same weights |
| `still.pt` | the weights a run ended with | all there is of the 41 models before that date, bet 14 included |

- **Go on from any of them:** `"from": "<job>/aligned-1s-seed{seed}/still.pt"` in a new job. It keeps the scales the model's outputs were trained in. The learning rate starts a new rise and fall, so set `lr` lower than from nothing (.001) and `warm` short (.1).
- **Compare changes from one start:** `"branches": [{"name", "why", "still_weight", "mix", "whole", …}]`. They run one after another on data loaded once and see the same batches, unless one changes the mix. Always include a `control` with nothing changed: more passes help by themselves.
- **New hands without starting over:** `"first": {"train": 51200}` numbers the sessions from there.
- **Each pass now logs** the share of validation readings with all five right (`val_all5`, and by kind of session), the worst finger, and the parts of the loss. `"pick": "all5"` keeps the pass that is best by it.
- **After a run,** `python3 devtools/simcap-models.py catalogue`, commit and push. The `simcap-models` workflow then checks and stores what is missing. It starts no machine on Modal. To bring files back here, name them under `fetch` in the catalogue; they arrive as the artifact `simcap-fetched`.
- **Checked by** `python3 devtools/simcap-checkpoints.test.py`, about a minute on a CPU.

## Training on hands made as we train (bet 16)
No stored set, no data machines: the graphics card makes each batch and trains on it.
- **Job:** `"live": "train"`, as in `simcap-jobs/live-thirds-v1.json`: `from`, `seeds`, `passes`, `steps`, `batch`, `make` (hands made at once), `kinds` and `limit`. `"live": "pace"` only times it, for a few cents (`live-thirds-pace.json`). Do that first after changing the simulator.
- **Trainer:** `simcap-live-train.py`. It times 60 steps and stops if the whole run would pass `limit` seconds. A new seed is new hands; the validation set of 120 minutes is made once and kept with the models.
- **Small free pilots first:** `simcap-wearing-pilot.py` trains several versions side by side on this processor, on the same hands in the same order, with a fixed validation set (three versions, two models each, 600 steps: about 100 minutes).
- **Before paying for a run, ask what the readings can hold:** `simcap-tell.py tell` works out about the best possible on our own movements, for any set of magnets (`MAGNETS=1,.33,1,1,3`), in about three minutes. It is hopeful about the wearing. `simcap-tell.py fit` checks that with a blind search, one to three minutes a recording.
- **Cost:** 20 passes of 533 steps took 65 minutes a model on an A10, $1.20 each. Two thirds of that is making the hands.
- **Stopped part-way:** Modal may take a machine back. It did in bet 16, and the model went on from its last pass by itself.
- **Afterwards:** score the kept passes on the fixed tests, but let the last pass be the model.
- **New people:** Ninapro is one large file on a slow server. Read its directory once, then ask for each person's file in one long request. Many small ones time out.

## Following a run
Each pass prints one line: `train_loss`, `val_loss`, `val_median` (median flexion error on validation hands) and
`train_median` (the same error on a fixed sample of training sessions). It shows live in the run's Modal page and the
workflow's log, is kept in each model's JSON (`trainingLogs`) and is drawn in `curves.png`.
- Both errors falling: still learning. Flat together: more passes will not help.
- Training error falling while validation error rises: overfitting. More varied data helps, more passes do not.
- The weights kept are those of the pass with the lowest `val_median`. The test set is never used to choose.

## Before spending money
1. `node devtools/simcap-seqbench-gen.test.mjs` and `node devtools/simcap-built-gen.test.mjs`
2. A tiny job on CPU: 8/2/4 sessions, 60 s (the trainer needs at least 30 s), 1 epoch, batch 2, every arm.
3. After changing `simcap-modal.py` or `simcap-built-run.py`, load them in a Python that has only `modal` installed. The
   machine that launches the run has no numpy or torch.

Limits: 15 min per data shard, 2 h per GPU, no retries, 3 h for the workflow. A GPU gives up if its data takes over 3 minutes to load.

## Extend it
- **New setting of an existing kind** (more sessions, seeds, epochs): a new job file. Nothing else.
- **New variation in the data** (Earth's field, wear, another placement): draw it in `builtSession` from the session's own
  random stream, **always drawing the number even when the option is off**, or every later draw shifts and arms stop being
  paired. Record it in the shard's session list, so errors can be split by it. Add it to the test.
  `setupOf` holds the existing ones (`SIMCAP_SETUP`, job key `"setup"`): Earth's field, metal, puck position, puck upside down, walking.
  Then run every training set-up through the generator with short sessions first: bet 1's first run crashed on one session in 3 800.
- **New input stream** (another sensor): write `<shard>.<name>.f32`, `[sessions, steps, 3]` in µT, and name it in
  `SIMCAP_EXTRA`. Then add the choice to `train()` in `simcap-built-run.py`.
- **New kind of arm:** add its field to `arms()` and to the result file's name, and a comparison in `simcap-built-score.py`.
- **Hold something out.** A claim that a model generalises needs a test set drawn from outside the training range.

## Write it up
A dated note in `static/simcap/` with its result JSON, a line in `research-index.md` and a section in
`research-programme.md`. Failures included; earlier dated notes are not rewritten.

## Writing the note
Notes are markdown in `static/simcap/`, shown as pages at `/simcap/notes` (`notes.ts`); the raw file stays at `/simcap/a/<name>.md`.

- **Charts:** a fenced block marked `chart` with JSON (`chart.ts` lists the fields): `bars` or `lines`. Every run's note should have the error by test, the error after each pass (new hands and training hands) and the training loss. Per-pass numbers are in `<job>/<model>.json` under `trainingLogs.still`.
- **What the list opens with** is `static/simcap/standing.md`. Update it when a result changes what stands.
- **Check:** `node cells/lab/devtools/simcap-notes.test.mjs` (every page, chart and link, and the width on a phone).

## Putting a model in the scene
The One sensor scene simulates the device with the same code as the training data, `client/simcap/built.mjs`. To swap its model:
1. Export: `SIMCAP_RIG=built SIMCAP_EXPORT_SEED=<seed> SIMCAP_EXPORT_NOTE=/simcap/a/<note>.md SIMCAP_EXPORT_DATA="<what it trained on>" python3 devtools/simcap-seqbench-export.py <test data dir> <model.pt> static/simcap/<date>-seqbench-gru-<name>.json still`. The scaling comes from the checkpoint.
   A 384-unit model is over the 6 MB the lab can send: store it with `devtools/simcap-half.py` (half-precision weights).
2. Name the file under `worn` in `MODEL_ASSETS` (`client/simcap/single-worker.mjs`) and add it to `devtools/simcap-seqmodel.test.mjs`, which checks the browser code against PyTorch.
3. Set `GATE.worn` in `client/simcap/single-stage.mjs` to the model's median and 98.6 % stated uncertainty on its own test data.

## Getting the data to the GPU
A GPU can be very slow to read files on Modal's volume, about 11 MB/s. The 17 runs with 6 400 sessions or more (the first two, smaller, are left out):

| Sessions | Files | Loading on the GPU |
|---|---|---|
| 51 200 | made just before (bets 10, 14) | 1 320 to 1 385 s |
| 12 800 | made just before (bets 5, 6, 7) | 327 to 738 s |
| 6 400 | made just before (bets 1, 2, 3) | 149 to 361 s |
| 6 400 to 51 200 | 44 min old or more, and read to the end by a GPU before (7 runs) | 5 to 33 s |
| 51 200 | made just before, and read through by a cheap machine in 66 s (step 2, first try) | not done after 600 s |
| 51 200 | 51 min old, never read to the end by a GPU (step 2, second try) | not done after 180 s |

- **Age is not the reason.** This guide said so for a few hours on 27 December, and the second try was launched on it. Files 48 min old loaded in 25 s and files 51 min old did not load in 180 s. The difference is that a GPU had read the first lot to the end.
- **Being read by any machine is not enough either:** the cheap machine's reading did not help the GPUs.
- **It is mostly where the machine is.** Runs now print it. On the third try 113 of the 160 pieces were read in Azure's US east at 17 MB/s each and one in Amazon's at 33, but Google's US east gave 5 MB/s, and the west coast, Europe and Asia 0 to 6. The GPUs were in Google's US east. Modal's documentation says nothing about where a volume is kept.
- **So the GPU no longer reads the volume.** `simcap-modal.py` has up to 80 cheap machines read a piece each and hand it to the GPU's own disk. It rehearses first without a GPU, and stops there if reading takes over 2 minutes. A GPU gives up after 4 minutes of waiting. `simcap-modal.test.py` runs the whole job on this machine, and the files and the model are the same, bit for bit.
- **It works** (27 December, 51 200 sessions, 12 890 files, 16.2 GB): the rehearsal took 92 s, the two GPUs had their files after 135 and 155 s, and loading them took 9.5 s more. Before, the same data took 22 minutes.

- **Modal takes graphics cards back whenever it likes** (29 December: four times in 20 minutes, then it lost the job: "Input failed after 8 attempts"). [Its page](https://modal.com/docs/guide/preemption) says a GPU job cannot be spared this. Training goes on from the last whole pass, so each time costs up to a pass and about a minute of starting. `simcap-modal.py` now sends a job Modal lost again by itself, until the job's own time limit. To go on by hand, push the same job written differently (a run starts when `current.json` changes).

## Reporting a run (from 27 December)
1. **One score first:** the share of readings with all five fingers within .2, on four fixed tests (28 December): people in daily activities, people in new movements, every hand (`simcap-tests.py`), and the 19 gestures (`simcap-history-data.mjs`). The 240 mixed sessions are the old test, for comparing with earlier bets.
2. **Curves:** loss, error and score pass by pass, on trained and on new hands, back to the first pass from scratch (`simcap-review.py curves`).
3. **If the loss changes,** log the old one as well, with the same parts on both sets of hands. Not in the trainer yet: `val_loss` leaves out the whole-hand part.
4. **One change a run.**

## Choosing what to practise on (since 29 December)
The [training plan](/simcap/a/2026-12-29-training-plan-v1.md) has the questions and their rules. `simcap-honest.py tests` builds the four choosing tests, `pilot` goes on from a finished model for 300 small steps in several ways on the same hands (about 50 minutes on a processor), `look` and `half-minutes` score them, and `report` applies the written rules. `simcap-several.py` asks whether several possible hands would beat one. `simcap_life.py` makes movements closer to a person's from a page of dials; `simcap-likeness.py` sets the dials on half of the choosing people (`fit`), asks a small network about the other half (`tell`), and applies the pilot's rule (`verdict`); `simcap-people.py` tries to break a gain on people: by person, without the thumb, on another's readings, against one fixed hand. Count each person once when saying how sure a gain is: many minutes from few people look far surer than they are. Movement recordings are not in the repository: `simcap-kinmus-export.py` and `simcap-tests.py ninapro` make them from the public archives.
