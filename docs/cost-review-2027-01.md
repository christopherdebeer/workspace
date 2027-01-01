# December 2026 DynamoDB cost and the vector indexer alarms: one root cause

Measured 2027-01-01 from CloudWatch (`workspace.metrics`), the archive
(`workspace.athena`) and `platform.logs`, over 18 Dec to 1 Jan. Cost Explorer
was not available, so dollar figures are request units at on-demand prices
(reads $0.125 and writes $0.625 per million), not the bill.

## Root cause

`state.get` and `state.put` return the fact with a salience score. To compute
that score for ONE fact, `wrap()` fell back to listing the whole scope partition:
about 3,600 read units and a few seconds per call, growing with the workspace.

The scheduled map refresh (2026-12-15) does a get and a put for each of the 16
map shards. That is over 30 whole-partition reads, which no longer fit in the
indexer's 120-second limit. Then it fed itself:

1. The queue was cleared only at the very end, so a timed-out refresh left
   everything queued. No row was cleared in 14 days.
2. Lambda retries async invocations twice, timeouts included, so each refresh
   ran three times.
3. So saving one fact cost about 300,000 read units and three indexer errors.

Busy spells overlap several refreshes and cross "5 errors in 5 minutes": those
are the alarms. Quieter failures stayed under the threshold and were silent.

| 18 Dec to 1 Jan | |
|---|---|
| Substrate reads | 126.1M units, about $15.80 |
| ...from failing refreshes (estimate) | about 85M, $10.60 |
| ...from one hour of docs decomposition, 28 Dec | 31.8M, $4.00 |
| Indexer errors | 906; its longest run hit 120 s every day |
| Idle hours | tens of units: there is no steady leak |

The decomposition hour and the workspace's own 120-second timeouts on 27 to 29
Dec fit the same cause (many single-fact writes in one run), but that is
inferred from the code, not traced.

## What changed

- **Scoring one fact reads nothing.** `signalsFor` now requires the records, so
  the fallback cannot come back. Authored links still count (`degW`, on the
  record). Links derived from OTHER facts (a type anchor's instances, a view's
  members) no longer count in the score returned by a single get or put. Ranked
  reads (`recall`, `query`) are unchanged.
- **The indexer reads map items without recording a touch.** Each touch was a
  write billed at the shard's full ~38 KB, and again on `gsi-type`.
- **The refresh keeps its progress.** It works in steps of 200 rows, clears each
  step once written, stops when time is short and schedules the remainder.
- **No Lambda retries for a failed refresh.** Its rows stay queued for the next.
- **Two alarms:** indexer errors in 3 of the last 6 hours, and 4M+ substrate
  read units in a day. Revisit the 4M once a normal week has been measured.

## Looked at and left alone

Each of these is under about $1 a month at December's volume:

- Map shard writes (~38 KB each, copied to `gsi-type`): roughly halved by
  dropping the touches. More shards or an untyped item would cut them further.
- The lab cell's pointer fact (~138 KB, rewritten on each deploy and first
  edit): most of it is the static file list, which its manifest could hold.
- `decompose-run` facts that carry the whole document (150 KB) at every step.
- Capability touches (tens of thousands a fortnight on a few `_caps/*` facts).
- Stream filters, to skip invocations for non-fact rows.

## Worth doing next, for other reasons

Node 20 to 22 on the Lambdas. AWS SDK v3 releases after the first week of January
2027 require Node 22, and with no committed lockfile a deploy picks up the newest
SDK. Lambda itself stops accepting updates to Node 20 functions on 2027-08-31
(reported by `cdk synth`).
