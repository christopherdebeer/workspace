# The generated takes: records and tools

What the Higgsfield trial run used and produced (research.md section 8; plan-takes.md), saved out of the session
that ran it. The takes ledger (plan-takes.md, step 1) will be built from these.

- `channel.json`: a snapshot of the generation channel's facts in parc.land (`dialogue/gen/*`): the protocol, the
  board (the first jobs and their verdicts), every queue entry (the exact params sent: prompt, settings, ordered media
  IDs), the verdicts and verdict notes, and all messages between the two sessions. `export.mjs` refreshes it.
- `first-requests.md`: the exact requests for the first four jobs (51, 52, 61, 62), sent by hand from claude.ai
  before the channel existed.
- `media-ids.tsv`: each uploaded file and its Higgsfield media ID (name, media ID, upload status). The queue entries
  refer to inputs by media ID only; this is the way back to the file.
- `stored.jsonl`: every file put in the lab cell's data store (`takes/raw/` the raw clips as returned, with their
  generated audio; `takes/inputs/frames/` the blocked-out and card frames and the identity references sent;
  `takes/inputs/audio/` the audio guides), with its size and sha256. `store.mjs` puts more.
- `tools/`: the run's working tools, as they were used (paths from `TAKES_DIR` and `WORK_DIR`):
  `block.mjs` renders blocked-out frames (cards off) through a shot's camera; `measure.sh` downloads a take and runs
  dialogue-clip.mjs plus an 8-frame grid; `ourvoice.py` finds the generated speech segments and lays recordings in;
  `mouth.py` times lip movement from motion around the mouth; `put.sh` uploads files to Higgsfield; `roto-probe.py`
  is the MediaPipe pose and face probe on four takes.

The muted takes the film plays are in `static/dialogue/take-g*.mp4`, listed in `TAKES_G` (client/dialogue/cut.ts).
