# Growing questions — a model that is only a tree of questions

> Research programme for jev·lab experiment 11 ("Growing questions",
> `cells/jev/client/lib/qtree.ts`). This is an experiment, not a substrate
> change. Status: first two rounds run, 2026-12-15.

## The idea in one paragraph

What if a "model" was nothing but a loop over a growing set of hierarchical
questions? Each question is a calibrated Jev decision (noul / choice / score).
Answering a query means walking a tree: every internal node asks "which of
these describes the query?", and every leaf either picks a typed output from a
closed list, hands off to an open-answer engine, or abstains. The model starts
almost empty, one leaf at the root. "Training" never touches weights. It
**grows the tree**: it remembers answers, adds branches, splits leaves by the
question that separates their examples best, and rewrites descriptions when
queries go the wrong way. The research question is how far a minimally seeded
system of this kind can grow toward handling arbitrary queries, and what it
costs to get there.

## Why this is worth trying

- **Jev is cheap and calibrated, but narrow.** At $0.042 per million input
  tokens with free output, one decision costs a fraction of a cent, and it
  returns a probability rather than prose. It can't generate open text. A tree
  of decisions is the obvious way to compose many narrow judgments into a broad
  one.
- **The model is legible.** Every node is a sentence a person can read, edit or
  delete. A wrong answer points at one node on one path. There is no hidden
  state.
- **Learning is an edit log.** Every change to the tree is a typed op with an
  author (code or teacher), so you can replay, revert or compare how the model
  grew.
- **It mirrors the substrate.** `@c15r/system1` already does this by hand: fixed
  question stems, reversibility classes and learned thresholds over Jev
  (ADR-0097, ADR-0098). The experiment asks whether the question set itself can
  be grown rather than authored, before anything like that goes near the
  substrate.

## The model

```
query ──► root (router: "which describes this?")
            ├── fact question ──► domain? ──► region? ──► pick leaf (answer)
            ├── assistant request ──► life area? ──► pick leaf (intent label)
            └── (none) ──► abstain / solve
```

**Inference** (`infer`):

- Beam routing, width 3. Each level is one `decide_many` call: a choice over the
  children's descriptions plus a `(none)` option.
- Leaves come in three types:
  - **pick**: a choice over at most 254 typed candidates (an answer, a label or
    an action), with optional per-leaf instructions.
  - **solve**: hands off to experiment 01's open-answer engine.
  - **abstain**.
- Answers are checked with a strict verify noul, and the combined confidence is
  `p = sqrt(p_pick · p_verify)`.
- Below the gate (0.15), the model abstains. An abstention counts as correct
  only for out-of-scope queries.

**Parameters**: beam 3, floor 0.12, gate 0.15, at most 48 candidates shown, 120
remembered examples per node, verify on the top 3.

## How it grows

Learning is **prequential**: for each item, answer it, score it, then learn from
it. Training accuracy therefore always measures a tree that hadn't yet seen that
item.

1. **Code grower** (cheap and automatic):
   - **Memo**: put the right answer into the leaf the query actually reached.
   - **Kind**: create the "fact question" or "assistant request" branch at the
     root the first time each kind appears.
   - **Split**: once a leaf remembers 12 or more examples, try every question in
     the seed *genome* (`ans_type`, `domain`, `era`, `region`, `life_area`,
     `speech`, `object`). Score each by soft information gain over Jev's answers
     to it. Split on the best one if it clears 0.3 bits with at least 0.5
     decisive. Candidates are copied to every child that holds 0.2 or more of
     their mass.
   - **Residue**: anything code can't settle is logged by kind: escape,
     misroute, wrong-kind, wrong-pick, new, or split-failed.
2. **Teacher** (when code stalls): a stronger model, or a person, reads a brief
   (`teacherBrief`): the tree, the residue and sample failures. It replies with
   typed ops:
   - `add_child`, `set_describe`, `set_router`, `set_instructions`
   - `add_candidates`, `remove_candidates`, `set_leaf`
   - `add_genome`, `split`, `move`, `remove`
   - `set_params`, `clear_residue`

   Ops are validated and applied atomically, and every one lands in the edit
   log.

The hybrid is the point. Code does the volume work at Jev prices, and the
teacher is paid only for structural insight code can't reach.

## Setup

- **Stream** (`cells/jev/static/qtree-stream.json`, seed 20261215):
  - Training: 960 items. These are 660 CLINC150 "plus" intents at 4 per intent,
    60 out-of-scope requests, and 300 TriviaQA no-context questions.
  - Held-out: 470 items. These are 300 intents at 2 per intent, 50
    out-of-scope, and 120 TriviaQA.
  - Licences: CLINC150 is CC BY 3.0 and TriviaQA is Apache-2.0.
- **Store**: the `@c15r/jev` cell keeps the tree as gzip parts with a
  compare-and-swap head. Teacher ops can be queued in an inbox.
- **Bench**: `cells/jev/devtools/qtree-run.ts` runs `train`, `eval`, `ask`,
  `brief`, `ops` and `reset` against a cell or a local file. The lab page runs
  the same loop in the browser.

## Results so far

Held-out accuracy on 470 items:

| Run | Overall | Intents | Out of scope | Trivia | Tokens/query | Nodes |
|---|---:|---:|---:|---:|---:|---:|
| Code-only, 1 pass | 48.3% | 62% | 84% | 0% | 1,679 | 26 |
| Code-only, 2 passes | 47.9% | 61% | 82% | 0% | 1,676 | 26 |
| Teacher round (28 ops), before retraining | 65.5% | 88% | 80% | 3% | 2,112 | 27 |
| Teacher round, then 1 more pass | 65.5% | 88% | 82% | 3% | 2,123 | 27 |

Training-stream accuracy in the second pass was 72.5% for code-only and 90.3%
for the teacher tree. Both are inflated by memo: the second pass replays items
the tree has already seen.

What this says:

1. **Code grows structure that makes sense.** Unprompted, it split the request
   branch by life area (2.73 bits) and the fact branch by domain (2.67 bits),
   then by region and by answer type.
2. **Code stalls fast.** A second pass over the same data added no splits and
   didn't change held-out accuracy. Growing from memo plus a fixed genome
   saturates after one epoch.
3. **The teacher is where the gain is, and it's cheap.** 28 ops moved held-out
   accuracy from 48% to 66% and intents from 62% to 88%, and the gain held
   through retraining. Half of all misroutes were at the root: personal-account
   requests ("what's my routing number") were being sent to the trivia branch.
   Two better descriptions fixed most of that.
4. **Closed lists don't answer open questions.** Even with country, element,
   planet, president and monarch vocabularies, trivia went from 0 to 3%. Open
   answers need a solve leaf, not a longer candidate list.
5. **Cost.** A full train-and-eval round costs about 2M Jev tokens, roughly
   $0.08. Inference costs about 1,700–2,100 tokens per query, about $0.00008.

## Research programme

Each phase poses one question, and each has a measurement that decides it.

### Phase 1: can code grow more on its own?

The genome is fixed, so code runs out of questions to split on. The phase asks
whether code can also **propose** questions.

- Generate candidate genome questions from residue clusters (Jev choice over
  templates, or n-gram contrasts between confused labels). Keep a question only
  if it beats the best existing one on information gain.
- Let code also rewrite descriptions, by choosing the misroute's true sibling
  and appending a contrast clause, and check the result on a probe set before
  accepting it.
- **Measure**: held-out accuracy after N passes with no teacher, compared with
  the 48% plateau. **Success**: code alone closes half the teacher gap.

### Phase 2: how much teacher is enough?

- Vary the teacher budget: 0, 5, 10, 25 and 50 ops, plus repeated rounds at 10
  ops each.
- Compare teachers: a frontier model, a small model, and a person reading the
  brief in the lab.
- **Measure**: held-out gain per op and per teacher dollar. Find where each
  extra op stops paying for itself.

### Phase 3: open answers

Pick leaves can only answer from a closed list, which is why trivia sits at 0–3%.

- Route fact questions to **solve** leaves (experiment 01's engine) and give
  those leaves teachable instructions.
- Try *generated* candidates: a cheap generator proposes K answers and Jev picks
  and verifies one. This tests whether the tree's value is routing and
  verification rather than knowledge.
- **Measure**: trivia accuracy and tokens per query, and whether verify-noul
  calibration holds (abstain when unsure).

### Phase 4: open-world arrival

So far the stream is two benchmarks with known label sets.

- Feed new intents or domains in mid-stream (hold out 30 intents and release
  them in step 600) and measure how many items it takes until the tree handles
  each one.
- Add live workspace queries (`@c15r/system1` perceive inputs, user asks from
  the lab) with feedback from the Ask panel.
- **Measure**: time-to-competence per new concept, and forgetting on old
  concepts.

### Phase 5: compactness and maintenance

- Pruning: merge siblings Jev can't tell apart, and drop dead leaves and stale
  candidates.
- **Measure**: accuracy against node count and tokens per query. The target is a
  tree that grows sub-linearly with the concepts it covers.

### Phase 6: toward the substrate, only if the earlier phases earn it

- Re-express System One's fixed stems as a seed tree and let it grow on
  perceive traffic in shadow mode, never acting.
- Compare against the hand-authored stems on the substrate's own labels
  (reversibility class, salience).
- This would need an ADR before anything goes live.

## Measurements kept throughout

- Held-out accuracy by kind (label, out of scope, answer), on a frozen tree.
- Prequential curve, tokens per query, escape rate, node count. All of these
  are already charted on the lab page.
- Calibration: reliability of `p` against correctness, and abstention precision.
- Edit log by author (code or teacher), so each gain can be attributed to who
  made it.
- Cost per round, in Jev tokens and teacher tokens.

## Risks and open questions

- **Description drift.** The model's meaning lives in English descriptions that
  Jev reads. A new model version (the pin is `jev-1.13.0`) could reroute
  everything. Re-run the held-out evaluation whenever the pin changes.
- **Beam width against cost.** Wider beams help recall but multiply calls.
  Calls per query grow with depth times beam.
- **Candidate ceiling.** At most 254 options per choice forces deep trees for
  large label spaces. That may be a feature (forced hierarchy) or a tax.
- **Benchmark bias.** CLINC150 labels are tidy, and real queries aren't. Phase 4
  is the honest test.
- **Overlap with Jeveration.** The Jeveration paper (arXiv 2611.24738) makes
  generation coherent with a trained model and a shared random state. That isn't
  available through the hosted API. It explains why open generation by repeated
  Jev choices is noisy, which supports keeping open answers in solve leaves
  rather than spelling them out one choice at a time.

## Where things are

| What | Where |
|---|---|
| Model (pure, no I/O) | `cells/jev/client/lib/qtree.ts` |
| Lab page | `cells/jev/client/experiments/qtree.tsx` (experiment 11) |
| Store and teacher inbox | `cells/jev/index.ts` (`qtree_get/put/teach/inbox/reset`) |
| Data stream | `cells/jev/static/qtree-stream.json` |
| Bench runner | `cells/jev/devtools/qtree-run.ts` |
| Tests | `tests/qtree.test.ts` |
