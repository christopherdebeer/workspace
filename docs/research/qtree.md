# Growing questions — from a routing tree to an epistemic tree

> Research programme for jev·lab experiment 11 ("Growing questions",
> `cells/jev/client/lib/qtree.ts`). This is an experiment, not a substrate
> change.
>
> Revised 2026-12-15, after an outside critique and a discussion with Astra on
> what Jeveration suggests for the experiment. The first version of this
> programme is in git history. What changed: a flat-choice control shows that
> the hierarchy, as built, buys nothing on the current benchmark. The programme
> now aims at a tree whose answers **establish** things, not one that narrows a
> list.
>
> **Closed 2026-12-16.** The outcome is in the closing summary below; the rest
> of the document is the record, in the order the work was done.
>
> **Reopened the same day on a different question:** not answering evidence
> questions, but relations between questions and whether Jev's choices can
> steer the growth of a question vocabulary. See "Reopened: operations on
> questions" near the end.
> Result: Jev's answers compose into those relations under exact code;
> Jev's choices steer one or two steps; a learned vocabulary does not
> carry.
>
> **Then a seeded-inquiry run** on two further notes from Astra: a
> teacher's seed neither helped nor capped a learner whose reader is Jev;
> experience, not the seed, narrowed it. See "Seeded inquiry" near the
> end.
>
> **Then two linked experiments**, again from Astra, with Jev as the only
> learner. Given the candidate observations, Jev can be led to a decision
> by a set of them (91% of solvable trials, every "cannot know" declared
> with a valid witness), provided Jev only reads single facts and code
> does the combining. Asked to build the question from parts, Jev stalls
> at three steps (25–38%), and a retained vocabulary saved nothing. The
> bottleneck is discovery. See "Sets of questions, and questions built in
> parallel" near the end.

## Closing summary (2026-12-16)

**The question.** Can a "model" that is only a growing set of readable
questions, each answered by Jev, learn to answer evidence questions, and
carry what it learned to a new domain?

**The answer.** No, not with Jev as the only judge.
- In its home domain, with questions written by hand or by a teacher, the
  structure works and beats a single call.
- Nothing learned or composed carried to independently written cases. A
  plain, well-worded single Jev call tied every structured method there.
- A small language model answered those same cases in one call at 93%.
- What Jev can do there is keep the cases it is sure of: about a quarter,
  the direct lookups, at language-model accuracy.

### The numbers

**Home domain** (generated cases; the structure's best ground):

| stage | structured | single call |
|---|---|---|
| v1 routing tree, 300 intents | 88–89% (teacher-edited tree) | 89% (flat choice, bare labels) |
| Rounds 1–2, 990 cases, also a fresh seed | 100% (shared interpretation plus a check) | 97–98% (guided) |
| Round 3, harder evidence, held out | 93%, 62% consistent (grown), ~7,300 tokens | 85%, 41% consistent (guided+), ~770 tokens |

**Transfer set** (124 independently written cases, 40 bases, frozen before
round 4; accurate / consistent):

| approach | accurate | consistent |
|---|---|---|
| Seed program | 48% | 25% |
| Round 4, learned answer forms | 29% | 5% |
| Round 5, questions generated under three teachers | 40–43% | 3–8% |
| Round 5, hand-written menu | 39% | 13% |
| Round 6, typed vocabulary composed in code | 55% | 18% |
| Single prompt, revised on home data | 60% | 38% |
| Plain general call, no revision | 56% | 38% |
| Best structured arm (rank, ask, branch, prune) | 64% | 38% |
| Small language model, one pass | 93% | 80% |
| Mid language model, one pass | 95% | 85% |

### What holds

1. **A flat choice ties a routing hierarchy.** If the options fit in one
   call, a tree of narrowing questions buys nothing (v1).
2. **Shared interpretation helps in domain.** Establishing which thing is
   meant and what is sought, then judging each record under that, beat
   independent judgments (96% against 18% on indirect references) and,
   with a check question, the guided single call (rounds 1–3).
3. **Jev judges well-defined terms across domains.** Each term of the
   typed vocabulary scored 94–100% on contrast pairs, including two
   domains written independently (round 6).
4. **Jev ranks; it does not name.** It put the decisive question in its
   top three in 71% of cases, about 16 times chance. It could not name
   what was open (no alternatives found in 84 of 124 cases), nor the
   possible values of a named dimension.
5. **A choice commits.** Asked "which one?", Jev picks one. An honest
   "unresolved" came only from code comparing answers across
   alternatives, never from a Jev judgment (round 3, round 6, part 3).
6. **Learned structure overfits its home domain.** Learned answer forms
   and generated questions both fell below the unlearned seed on transfer
   (rounds 4–5). Selection on a mostly-lookup dev set also rejected every
   question aimed at joins.
7. **Wording carries most of a single call's gain.** The plain general
   instruction scored 13 points of consistency above the seed (38%
   against 25%) with no learning.
8. **Jev knows its lookups.** At a top probability of 0.9 or more it was
   93% accurate on 30 cases, 6 of them joins. Below 0.9 it is badly
   overconfident.
9. **The joins are a language-model task.** "It depends which version is
   live" defeated every Jev arrangement (0–9 of 14) and was routine for
   both language models (13 of 14).

### What was not tested

- The growing-library idea with a language model as the asker. This set
  leaves no room for it: one call already scores 95%.
- Online learning over a stream of cases, with the ranking updated from
  outcomes.
- More than one transfer domain, or real traffic.
- A one-call-per-case language-model baseline with measured cost. The
  ceiling check used 25-case shards and estimated cost.

### What the method taught

- **Run the cheap control first.** Three times a control that cost cents
  reframed the work after the expensive runs: the flat choice (v1), the
  plain call (part 2) and the language-model ceiling. The ceiling check
  belonged before round 4.
- **A conjunction metric hides progress.** Consistency needs every
  variant of a base right. The largest family contributed no consistent
  base in almost any arm, so the headline number could not move.
- **A frozen set wears out.** After a dozen runs and variants designed
  from its breakdowns, the transfer set stopped being held out.
- **Writing predictions down first kept the verdicts honest.** Most
  predictions from round 4 onward failed, and the record shows it.
- **Fail loudly on service errors.** An out-of-credit response once
  scored silently as "no" answers and cost a partial rerun.

### Recommendation

- **Use Jev where it measured well:** direct lookups, classification and
  routing, with a 0.9 cut-off on its top probability, handing everything
  else to a language model. The next useful number is the share it keeps
  on real System One traffic.
- **Keep question programs as inspectable workflows** where a readable
  account of the answer matters and the domain is fixed. Do not expect
  them to learn across domains.
- **Reopen the library idea only with three changes:** a task where one
  language-model call scores well under 80%; a fresh multi-domain set
  scored by paired contrasts; and a language model, not Jev, asking the
  questions.

**Cost.** Round 5 used about $5 of Jev credit. Round 6 and everything
after it used under $0.50 together.

## The idea

What if a "model" was nothing but a loop over a growing set of questions? Each
question is a calibrated Jev decision: a yes/no noul, a choice of up to 255
options, or an ordered score. The model starts almost empty and "trains" by
growing its questions, not its weights. Every node is a sentence a person can
read, and every change is a typed edit with an author, so the model is
legible, can be edited by hand, and can be replayed.

The first version (v1, below) treated the tree as a **router**: each answer
narrows which leaf gets to pick from a closed list. Its results, and the
control that should have been run first, show that routing is the wrong thing
to grow. The revised idea (v2) is an **epistemic tree**, from *epistemic*:
about what is known and how. Each answer establishes something that later
questions can use: which entity is meant, whether something was planned or
observed, which record bears on it, what value that record supplies, and
whether the evidence settles the question. A traversal can then reach a
conclusion the tree has never stored, because it has learned where to look
rather than what to say.

## v1: the routing tree, and what it showed

### The model

- **Routing**: beam search, width 3, one `decide_many` per level. Each level is
  a choice over the children's descriptions plus `(none)`.
- **Leaves**:
  - **pick**: a choice over at most 254 typed candidates (answers, labels or
    actions).
  - **solve**: hands off to experiment 01's open-answer engine.
  - **abstain**.
- **Confidence**: top factual answers are checked with a verify noul and
  blended as `p = sqrt(p·v)`. Below the gate of 0.15, the model abstains.
- **Code grows the tree**:
  - **Memo**: store the right answer in the leaf the query reached.
  - **Kind**: add a branch per output type at the root.
  - **Split**: an overfull leaf is split by whichever of 7 seed "genome"
    questions has the highest soft information gain.
- **The teacher grows the rest**: what code can't settle is logged as residue,
  and the teacher reads it and returns typed ops.

### Data

- 960 training items:
  - 600 in-scope CLINC150 intent utterances
  - 60 out-of-scope utterances
  - 300 TriviaQA no-context questions
- 470 held-out items: 300 intents, 50 out-of-scope, 120 trivia.
- Licences: CLINC150 is CC BY 3.0 and TriviaQA is Apache-2.0.

### Results, with the control

Held-out 470. "Flat" means a single Jev choice over all 151 intent labels plus
`(none)`, with the same gate and no tree.

| System | Intents (300) | Out of scope (50) | Trivia (120) | Tokens/query | Sequential calls |
|---|---:|---:|---:|---:|---:|
| Code-grown tree | 61% | 82% | 0% | ~1,680 | 3–4 |
| Teacher-edited tree (28 ops) | 88–89% | 82% | 3% | ~2,110 | 3–4 |
| **Flat, bare label names** | **89%** | **88%** | — | **1,457** | **1** |
| Flat, with the teacher's label descriptions | 91% | 20% | — | 2,056 | 1 |
| Character n-gram nearest neighbour (no Jev) | 51% | — | — | 0 | — |

Paired over the 300 intents:

| Comparison | Tree right, flat wrong | Flat right, tree wrong |
|---|---:|---:|
| Teacher tree vs flat bare names | 13 | 13 |
| Code-grown tree vs flat bare names | 11 | 94 |

The teacher tree's two reruns gave 65.5% and 66.4% overall. Tokens count Jev
input; output is free.

### What v1 actually established

1. **On this benchmark, the hierarchy buys nothing.** All 150 intents fit in one
   choice. Jev with bare label names matches the teacher-edited tree, abstains
   better on out-of-scope, and uses one call and 30% fewer tokens. The
   teacher's 28 ops mostly repaired damage the routing itself had done: half
   the misroutes were at the root.
2. **Descriptions are a double-edged tool.** Rich label descriptions raise
   in-scope accuracy (91%) and wreck abstention (20% on out-of-scope): every
   message finds a description it half-matches. The tree's abstention came
   from `(none)` options along the path, not from its descriptions.
3. **Code growth stalls for a mechanical reason, not a conceptual one.** A split
   is only scheduled when a leaf passes `maxCand` (`learn`, `split`). A leaf
   that keeps misrouting or mis-picking known targets builds up residue but is
   never reconsidered. That explains why the second pass changed nothing.
4. **Information gain is a weak test of a split.** 300 training trivia items
   have 292 distinct answers. Almost any decisive, balanced partition
   "separates answers" and earns bits. "Domain at 2.67 bits" is readable but
   doesn't show the split helps on the next question.
5. **The closed-list ceiling for trivia is 5.8%.** Only 7 of the 120 held-out
   questions have an accepted alias anywhere in the fact leaves (the tree got 4
   of them). No routing fix can recover the other 113.
6. **The benchmark has a shortcut.** "Ends in `?`" identifies the source dataset
   for 454 of 470 items: it catches 104/120 trivia and fires on 0/350 intents.
   Worse, CLINC scores "how many items are in a baker's dozen" as
   out-of-scope, so a better fact solver would *lower* the score.

I reproduced every number above from the stream and the saved trees. The
critique's n-gram baseline was 54%; mine, with different features, is 51%.

### Defects to fix before any further measurement

- **Split trigger.** Persistent errors on known targets should trigger a split
  or description trial, not only crowding. Proposals should be accepted on
  *fresh* examples against the unsplit parent (downstream accuracy and
  tokens), with information gain used only to choose what to try.
- **Misroute diagnosis.** `homeOf` takes the first leaf that holds the target,
  and 24 labels live in several leaves. Record whether any reached leaf held
  the gold candidate before calling a failure "routing".
- **Calibration.** Only top factual answers get the verify blend, and an
  unverified answer can win after reranking. `evaluate` saves aggregates only.
  Keep per-item component scores, output type and abstention, and plot error
  against coverage. The bench's `eval --items` now dumps per-item outcomes.
- **One evaluation path.** The lab disables solve, the bench has no solver, and
  a solve return skips the final gate. Lab and bench numbers must come from the
  same path.
- **Replayability.** `applyOps` continues after a failed op, and
  `add_candidates` checks the 254 limit *after* inserting, so a failed op
  leaves the leaf over the limit. The edit log keeps summaries only. Make each
  op atomic, and store the input snapshot plus the exact ops for each teacher
  round.
- **Benchmark.** Standardise casing and punctuation, decide in advance how an
  answerable general-knowledge question arriving through the assistant is
  scored, build a fresh test set, and demote the current 470 to development
  data now that they have shaped the programme.

## What Jeveration contributes

Jeveration (arXiv 2611.24738, NUS) generates an image as one joint choice over
128 discrete codes. The difficulty it addresses is that many codes can each be
locally plausible and still belong to no coherent image. Its answer is to
condition every decision on a **shared random state**. A first model learns
how codes depend on each other by predicting masked ones; a second, one-pass
generator is then taught which combinations fit together. In the authors'
ablation, the masked model used directly in one pass scores 0.32 on GenEval,
against 0.70–0.73 for the trained generator. Learning how decisions depend on
each other is most of the gain.

The trained model isn't reachable through the hosted Jev API, but the lesson
carries over:

- **v1's decisions were independent.** Each node saw only the query, never what
  earlier answers had established. That is the incoherence Jeveration fixes.
- **The shared state becomes an explicit, provisional interpretation.** In
  images, sampling two different coherent results is fine. In inquiry, two
  coherent interpretations can imply different answers, and the evidence may
  support only one. So the tree carries competing interpretations until a
  question tells them apart. Every Jev call sees the original evidence, the
  interpretation under test, and which earlier answers are **established** and
  which are **assumed**.
- **Coherence is a learned dependency between questions.** Which answers
  constrain which later questions is what the tree should learn, in the same
  way the masked model learned how codes depend on each other.

## v2: the epistemic tree

### Question types

Questions were never limited to yes/no, and v2 uses every type Jev has. What
matters is what an answer *establishes*:

| Question type | Jev form | Establishes |
|---|---|---|
| Reference | choice over references found in the evidence | which entity or event is meant |
| Modality | multiway choice | plan, prediction or observation |
| Relevance | set, built from one membership noul per record | which records bear on it, and in what capacity |
| Value | choice pointing at a field or passage | what that record supplies |
| Support | choice: supported, contradicted, conflicting, unresolved | whether the evidence settles it |
| Compute | code over established references | counts, differences, comparisons |

Because a value answer points *into* the evidence, the tree can return a
platform, name or date it has never seen. That is the open-answer problem v1
couldn't solve with lists.

**Worked example.** "Which platform did the 17:10 actually leave from?"
- The timetable says platform 2.
- A departure log records the 17:10 leaving from platform 5.
- Another log entry records the 17:15 leaving from platform 2.

Every train, time and platform is plausible on its own. The tree answers by
establishing, in turn:
1. **Reference**: the 17:10 service.
2. **Modality**: an observed departure, not the plan.
3. **Relevance**: the 17:10 departure entry.
4. **Value**: platform 5.
5. **Support**: supported.

Remove the departure entry and the support question should answer
"unresolved": we know where the train was *meant* to leave from, but nothing
establishes where it actually left from.

**Precedent.** In Andrzej Wiśniewski's erotetic logic, the logic of questions,
a principal question is decomposed into auxiliary questions whose answers
together suffice to resolve it. "General purpose" then has a practical meaning:
"was this planned or observed?" resolves a train departure, a meeting location
and a parcel delivery alike. A question's value is the distinction it makes
across domains.

### How it grows

The growth rule changes from "this leaf is crowded" to **"these cases produce
the same intermediate answers, yet the evidence warrants different
conclusions."**
- Find such pairs in the residue.
- Ask the teacher, or later code, for the *smallest* question that tells them
  apart.
- Accept the question only if it improves decisions on fresh cases, including
  a domain it was not proposed from.

The tree then learns both what to ask and when an answer is worth asking for.

## Progress (2026-12-15)

### Phase 0 — partly done

Done in `qtree.ts`:
- **Misroute diagnosis.** A failure is called a routing error only if no
  reached leaf held the gold. `Inference.reached` lists the leaves the beam
  reached.
- **Split trigger.** 6 wrong outcomes at one leaf re-open it for a split
  (`ERR_SPLIT`), so crowding is no longer the only trigger.
- **Confidence.**
  - An answer outside the verified top few can no longer outrank a verified
    one.
  - `Inference.parts` keeps the path, pick and verify components.
  - The answer engine goes through the gate (`why: 'solve-low'`).
- **Per-item records.** `EvalRun.items` keeps per-item outcomes as
  `[ok, said-type, p, group]`, so runs can be compared pairwise and plotted as
  error against coverage.
- **Replayable ops.** Each op in `applyOps` is atomic: a failed op is rolled
  back whole. Every round is stored exactly in `Tree.rounds`, with its ops,
  results, step and rev.

**Still to do:**
- the fresh, normalised intent test set and the scoring rule for answerable
  questions,
- wiring a solver into the bench so lab and bench share one evaluation path,
- accepting splits on fresh examples.

Phase 1 needs these; Phase 3 doesn't.

### Phase 3 — rounds 1 and 2 (`cells/jev/client/lib/etree.ts`, lab experiment 12)

**Cases.** Generated (seeded) records in three domains: rail and meetings, with
deliveries held out. Every base case has a plan, an expectation and an
observation about its entity, among records about lookalike entities. Each
base case comes in five variants:
- **base**,
- **change**: the deciding observation's value changes,
- **remove**: the observation is removed, so the answer is unresolved,
- **distractor**: an extra expectation, lookalike or revised plan is added,
- **conflict**: a second observation disagrees.

**Indirect cases** name a person, not the entity. A booking, agenda or order
record links the person to the entity, a decoy links someone else to a
lookalike, and a **relink** variant moves the person's link to the lookalike.
Every condition gets the same candidate spans (values and entities).

**Conditions:**
- **direct**: one choice over the values in evidence, plus unresolved and
  conflicting.
- **guided**: the same single call, with the decomposition written into the
  instructions.
- **independent**: per record, "about the one asked?", modality and value, each
  judged alone; code composes the answer.
- **shared**: first establish the reference and the sought modality, then ask
  each record under that interpretation.
- **shared+check**: shared, then "which one is record rN about?" for every
  record the answer rests on, with all records visible.

**Results** (consistent = every variant of a base case right; overclaim =
asserting a value on remove):

| Condition | Direct refs: acc | consistent | overclaim | Indirect refs: acc | consistent | overclaim | Tokens/case | Calls |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| direct | 87% | 48% | 28% | 84% | 30% | 39% | ~570 | 1 |
| guided | 98% | 91% | 3% | 97% | 83% | 3% | ~640 | 1 |
| independent | 98% | 98% | 2% | **18%** | 0% | 23% | ~2,800–3,600 | 1 |
| shared | 97% | 96% | 3% | 96% | 92% | 8% | ~3,600–4,500 | 2 |
| shared+check | **100%** | **100%** | **0%** | **100%** | **100%** | **0%** | ~4,100–5,150 | 3 |

On a **fresh seed** (777), 990 new cases that nobody had looked at:

| Condition | Acc, direct / indirect | Consistent, direct / indirect |
|---|---:|---:|
| shared+check | 100% / 100% | 100% / 100% |
| guided | 98% / 97% | 93% / 81% |

Rounds 1 and 2 cost about 21M Jev tokens, roughly $0.90.

**What it says:**
1. **Asked directly, Jev reads the plan as fact.** When the deciding record is
   gone, it asserts the timetable's platform 28–39% of the time. Asking
   "unresolved" well is the first thing decomposition buys.
2. **Most of that can be bought in one call.** Writing the decomposition into
   the instructions ("guided") gets 97–98%. What it doesn't buy is
   **consistency**: only 81–93% of base cases get every variant right.
3. **Unshared decisions don't cohere.** The Jeveration result reproduced in
   miniature: judged alone, records can't be bound to "Ana Ruiz's train"
   (18%). Establish the reference once and share it, and the same per-record
   questions score 96%.
4. **The smallest distinguishing question is the right repair.** Shared failed
   on lookalikes ("Wednesday budget review" taken for "Wednesday retro").
   - Re-asking the *whole* judgment fixed those but also dropped genuine
     second witnesses: conflict fell to 66%.
   - Asking only what tells the two readings apart, "which one is record rN
     about?", fixed the lookalikes and kept the conflicts.

   This is the v2 growth rule, applied by hand: a contrastive failure produced
   a new question, accepted because it improved fresh cases.
5. **Cost.** Shared+check costs 6–8 times the tokens of guided, about $0.0002 a
   case, over 3 sequential calls.

**Caveats:**
- The records are templated and synthetic.
- There is only one link of indirection, and the generator is ours.
- The question set is hand-authored, not grown.
- Deliveries stopped being a clean held-out domain once the check question was
  designed after seeing them. The fresh seed is the clean confirmation, but it
  uses the same templates.

### Phase 3, round 3, and Phase 4 begun: harder evidence, automated growth

**Harder evidence** (`generate3`):
- Several phrasings per kind of record.
- Noise records that name values but no entity.
- Hedged observations ("probably went from platform 9").
- References through 0, 1 or 2 links: person → booking reference → service.
- Two new variants:
  - **hedge**: only a hedged observation is left, so the answer is unresolved.
  - **ambiguous**: the person is linked to two entities. If their
    observations agree, that is the answer; if they differ, it is unresolved.

Training used rail and meetings (440 cases, seed 20261216). Testing used 660
fresh cases (seed 777001) across all three domains, so deliveries were never
seen in growth.

**The pipeline in parts.** `sharedBase` establishes the interpretation once,
`askChecks` builds a cache of check answers, and `conclude` is pure. So growth
can try any set of checks without paying for the base again. `conclude`
carries every reading and answers "unresolved" when two plausible readings
disagree.

**Automated growth** (`grow`) works over a genome of six check questions:
entity, certainty, modality, first-hand, superseded and relevant.
- A candidate is considered only if it flips a current failure.
- It is accepted if accuracy rises by at least 2 cases with no loss of
  consistency.

| Training step | Accuracy | Consistent | Chose |
|---|---:|---:|---|
| 0 (no checks) | 75.9% | 55% | entity: "which one is record rN about?" (93.9%) |
| 1 | 93.9% | 68.3% | relevant (94.5%) |
| 2 | 94.5% | 68.3% | stop |

What growth rejected:
- **"Is it first-hand?"**: consistency fell to 35%.
- **"Is it superseded?"**: consistency fell to 2%.

Both sound reasonable, and both drop genuine second witnesses. **Certainty**
never flipped a failure: hedges weren't what was failing.

**Held out** (660 fresh cases):

| Condition | Acc | Consistent | Ambiguous | Deliveries | Tokens/case |
|---|---:|---:|---:|---:|---:|
| direct | 64% | 9% | 47% | — | ~630 |
| guided+ (best single call: links, ambiguity and hedges in the instructions) | 85% | 41% | 57% | ~90% | ~770 |
| independent | 41% | 24% | 30% | — | ~4,750 |
| grown (entity + relevant) | **93%** | 62% | 58% | 97% | ~7,350 |
| grown + teacher's reference set | 92% | **76%** | **85%** | **100%** | ~7,500 |

**What round 3 says:**
1. **Code can grow the question set**, for selection at least. It rediscovered
   the check a teacher (me) had found by hand. It added one more small check.
   It rejected two harmful checks that sound sensible. It never chose the
   check whose target failure didn't occur.
2. **It can't invent a question its genome lacks.** Ambiguity needs a question
   *before* any check: whether the question could refer to more than one
   thing. "Which one, exactly?" is a choice, and a choice can only commit. The
   teacher's question is a **reference set**: one membership noul per entity,
   "do the records tie the question to X?", with every member carried as a
   reading. It took ambiguous cases from 58% to 85%, consistency from 62% to
   76%, and deliveries to 100% on every variant of every case. It cost one
   point of accuracy, because spurious readings make the pipeline say
   "unresolved" on some plain cases.
3. **The acceptance rule was wrong.** On training data the reference set moved
   accuracy −0.9 and consistency +3.4, so "accuracy must rise" would have
   rejected it. The programme's target is consistency, and the rule should
   be too.
4. **The gap to a single call is now consistency, not accuracy.** guided+ gets
   85% of cases right but only 41% of base cases fully consistent. The grown
   pipeline gets 76%, at about 10 times the tokens (about $0.0003 a case).
5. **The bench caught its own bug.** A text replacement in the ambiguous-agree
   variant missed capitalised phrasings, so some records said one platform and
   were scored as another. It's fixed, and a test now checks that every
   record's text names its own value and entity. The table above is from the
   corrected cases.

### Audit of round 3, and what was fixed (2026-12-15)

An outside review (Astra) checked round 3 against the deployed code.

1. **The generator is now too easy to prove anything.** A deterministic parser
   that knows the templates scored 660/660 on the published test seed and on a
   second seed. It read only the question, the record text and the supplied
   spans: no gold, truth or variant names. Every question also asks what
   *actually happened*, so the shared interpretation's "sought" step never had
   to pick a plan or an expectation. The round-3 suite stays, but only as a
   regression suite. Claims now need evidence written independently of the
   generator.
2. **`conclude` compared only the top two readings.** With three readings,
   where two said platform 2 and the third platform 5, it answered platform 2
   at 0.90. Fixed: a definite answer must now hold under *every* plausible
   reading (pRef ≥ `PLAUSIBLE`, 0.25). The trace says either "N readings agree
   → the answer holds without knowing which" or "N readings disagree →
   unresolved".
3. **The reference set couldn't say "no referent".** It kept the top choice even
   when every membership judgment was below threshold. Fixed: with `refSet`,
   the members are the readings, and the choice only orders them. An empty set
   concludes "unresolved: the records tie the question to nothing".
4. **The lab page's grown condition didn't use the reference set** behind the
   85% ambiguity result. It now has a `grown + ref set` condition.

Six regression tests cover zero, one and many readings:
- no referent,
- one reading,
- three readings that agree,
- three where only the third disagrees,
- an implausible reading that must not block the answer,
- two witnesses disagreeing inside one reading ("conflicting", which is not
  "unresolved").

Round-3 numbers with the reference set were measured before fixes 2 and 3, and
need re-measuring.

### Round 4: the decisive transfer test

**The claim under test.** A failure can show the system that it needs a
different *kind* of answer to one of its own intermediate questions. A
choice ("which one?") can only commit. A set ("which ones?") can stay
uncertain while still answering the user, because an unresolved distinction
only needs investigating when resolving it could change the conclusion.

Round 3 showed the distinction is valuable: a teacher's reference set took
ambiguous cases from 58% to 85%. It did not show the system can learn it, since
a person supplied the change of form. Round 4 asks whether the system can find
the change itself, and whether it then uses it on a problem written by someone
else, in a domain it has never seen.

**Not the novelty.** The ingredients have precedents:
- Tree Prompting learns trees of model calls.
- GEPA revises prompts from execution feedback.
- DreamCoder learns reusable abstractions across tasks.

Growing a tree, editing language and reusing a learned operation are not new
on their own. The question is their intersection: learning the *answer form*
of an intermediate question from a failure, and showing that it transfers.

**The learner's building blocks.** These are generic operations on its own
pipeline. None of them is a diagnosis.

| Operation | What it does to any intermediate question |
|---|---|
| keep as choice | "which one?", answered with a distribution |
| make it a set | one membership noul per option, carrying every member |
| ask for evidence | "which records establish it?", a set of record references |
| ask what's missing | "what would settle it?", a choice over the kinds of record present elsewhere |
| combine: commit | conclude from the most likely reading |
| combine: require agreement | conclude only what every plausible reading implies |

The learner searches over these per intermediate question (reference, sought,
per-record checks). It sees the failing cases and their gold. It never sees a
note that ambiguity is the issue. Selection is on a separate development set,
**consistency first**, with overclaim and tokens reported alongside.

**Training.** The round-3 suite plus the zero/one/many cases. The two-booking
failures are among them, unlabelled as such.

**The transfer test.** "Can this producer change ship?", written by someone who
has not seen the generator or the pipeline. The records leave two consumer
versions plausible:
- in one case **both** accept the change, so the answer is yes, without knowing
  which version is live;
- in another **only one** does, so it can't be told until you know which is
  live.

Nothing in the wording mentions trains, bookings or platforms. The question is
yes/no, not a value lookup. The test set is frozen before the learner runs and
includes:
- **three questions over identical records**: what was scheduled, what was
  expected, and what happened, so that "sought" has to do real work;
- **paraphrases** written without seeing the templates;
- a **correction** that explicitly supersedes an earlier report;
- **zero, one and many referents**.

**Controls:**
- **Single-prompt baseline with equal budget.** The same failures, the same
  number of revision rounds, the same teacher budget, revising guided+ only.
  Frozen, then tested on the same transfer set.
- **Ablation.** Remove the learned form (set → choice) and the agreement rule,
  separately, and predict in advance which variants lose:
  - set → choice: ambiguous-agree and "both accept" fail; the rest hold.
  - agreement → commit: ambiguous-disagree and "only one accepts" overclaim.

  Then restore each and check the predicted gains return.
- **Sample efficiency.** Continue growing on the transfer domain from the frozen
  learner, and from the seed, and count examples to a fixed consistency.
- **Uncertainty.** Variants of a base case share most of their evidence, so
  intervals come from a bootstrap over base cases, not variants.

**What would decide it:**
- **Pursue as a research programme** if the learned form transfers, removing
  and restoring it has the predicted effects, and it saves examples on the
  next task.
- **Keep it as a technique for building inspectable workflows** if the revised
  single prompt does as well at lower cost.

**Still to settle:** who writes the independent cases. The best source is real
producer/consumer records from the contracts work. The fallback is an author
briefed only with the domain and the answer forms, never shown the generator
or the pipeline.

**Round 4, first result (pre-registered wording; transfer set not yet
written).** The learner did not find "which ones?". It added the entity check
(dev 67% → 85%, consistency 18% → 51%) and stopped; set + agree would have
dropped dev to 47%. The cause was the membership question, not the search.
"Does the answer depend on X?" said yes to everything in the reference chain:
the person (Mei Lin 0.94) and near-miss services (the 12:50 to Hull, 0.7).
Each became a reading, and under agree the plain cases turned unresolved
(base 89% → 25%, relink 0%). Round 4b changes only that wording ("could X be
the very thing the question asks about?") and is tested on the same frozen
transfer set, which did not exist when the change was made.

This is the first instance of the problem the next section is about: a set of
possibilities is only useful if it holds the possibilities that would change
the conclusion.

### Round 4 results: the learned form does not transfer (2026-12-15)

**Setup.**
- **Train:** 384 generated cases (rail and meetings, 0/1/2 links, with unlinked
  no-referent cases).
- **Dev:** 576 cases, fresh seed, deliveries included.
- **Transfer:** 124 cases written by a separate agent that never saw the
  generator, pipeline, docs or tests. Families: can-ship (70),
  scheduled/expected/actual over identical records (30), correction (16),
  mixed zero/one/many (8). Frozen before the learner ran, commit 001ea71, sha
  0903638d0f6e.
- **Single-prompt control:** a separate agent revised guided+ 8 times, seeing
  only training failures and dev scores, never the transfer set or the
  learner. Prompts and log are in `cells/jev/devtools/etree4-results/`.
- **Spend:** about $1.20 of Jev in all.

**On dev, round 4b learned the form.** It took entity → relevant → set + agree
(a pair edit; neither half alone helped). Dev rose to 85% / 51% consistent;
ambiguous cases went from about 50% to 71%. Ablations on dev behaved as
predicted:
- removing the set: 80% / 40%, underclaim up;
- removing agree: 83% / 43%, overclaim up from 17% to 23%.

The revised single prompt matched it: 88% / 44–50% (noise between runs is
about ±4 points). It also arrived at the same idea in words: every linked item
is a candidate; answer only if they agree.

**On transfer, every claim failed.** Accuracy / consistency, 40 bases:

| | 4 (pre-registered) | 4b |
|---|---|---|
| seed (choice, commit) | 49% / 23% | 48% / 25% |
| learned | 44% / 20% | **29% / 5%**, underclaim 99% |
| learned − set | = learned | 40% / 15% |
| learned − agree | = learned | 40% / 13% |
| direct, one call | 61% / 45%, overclaim 86% | 62% / 40%, overclaim 89% |
| guided+ | 48% / 23% | 48% / 23% |
| revised prompt | 52% / 25% | 54% / 25% |

90% intervals over bases: 4b learned, consistency 0–13%; seed 13–38%.

**Against the decision rule:**
- **Transfers?** No. The learned 4b configuration is the worst condition, and
  it says "unresolved" for almost everything.
- **Removing and restoring has the predicted effect?** No. Removing either
  half *improves* transfer, the opposite of the prediction.
- **Saves examples on the next task?** No. Re-growing on transfer examples
  from the frozen learner stays below re-growing from the seed at
  k = 0, 2, 4, 8 (5–19% vs 22–25%).

**Why it failed.** The sample decisions show why. In can-ship the uncertainty
is not *which thing the question names*: the question names the change, which
is clear. The uncertainty is a latent fact of the world, *which consumer
version is live*. The learned set asked "could X be the very thing the
question asks about?" over every mention. It said yes to the topic, the
environment ("prod"), the message type and a version: 4.6 readings a case,
which disagree because most of them can't answer the question. Agree then
withholds everything. The form learned — a set over the question's referent —
was the right repair for the training domain's ambiguity (two bookings, one
person) and the wrong one for this domain's.

**A second failure, shared by every structured condition.** All of them stay
under 50% on transfer, the seed included. The per-record step asks "which
answer does this record support?". That works when the answer can be read off
one record (a platform, a time). "Can this change ship?" needs a join: which
version is live (one record) × whether that version tolerates the change
(another). No single record supports "yes", so the composition has nothing to
compose. This is a limit of the pipeline's shape, not of the learner. The
round-4 building blocks could not express a join, so the test could only have
been passed by luck.

**What the single prompt shows.** The revised prompt was no better on transfer
(54% / 25%) than the seed pipeline. Direct single calls had the best
consistency (40–45%) only because they always commit, overclaiming on 86–89% of
unresolved cases. So nothing tested here handles the transfer domain well. The
control does not win; there is no winner.

**Verdict.** Do not pursue "learning the answer form transfers" as a claim:
on this evidence it is false for the forms available. What survives:
- on its own domain, the learner finds a non-trivial structural repair (a
  pair edit, without a diagnosis), and its ablations behave as predicted;
- an equal-budget prompt reviser finds the same idea in words, at a tenth of
  the cost per case. Within a domain, the tree is a way to make a workflow
  inspectable and ablatable, not a better learner.

**What the failure points to.** The missing intermediate question in can-ship
is about the world, not the question: "which version is live?" and, if that
can't be settled, "would the answer change if it were the other one?". That is
Astra's round 5 almost exactly: separate only the possibilities that change
the conclusion, and know where the answer could come from (a deploy log, an
image tag). Round 5 should give the learner two building blocks round 4
lacked: a **latent-variable question** (a set over world states named in the
records, not over the question's referent) and a **join** (answer per state =
combine the records that bear on that state). Without them the test above
cannot be passed, so it should be re-run, unchanged and still frozen, as round
5's transfer test.

**Caveats.**
- The transfer cases were labelled by one agent. It flagged a few labels as
  judgement calls (t06-b, t09-b, the equal-standing pairs in correction).
  These touch at most about 10 cases and cannot explain a 99% underclaim rate.
- The transfer domain differs from training in two ways at once: latent vs
  referent ambiguity, and a join vs a lookup. The result does not separate
  them.

### Round 5 (proposed): Twenty Questions with a price on evidence

**Ancestry.** The closest ancestor is ANIMAL, the old BASIC guessing game.
When it guessed wrong, it asked the player for a question distinguishing their
animal from its guess. The human supplied the missing distinction and a way
to observe it, both at once. Round 3's teacher played exactly that role, so
ANIMAL is the baseline teacher to beat.

**1. A stopping rule.** In classical Twenty Questions the goal is to identify
the hidden object, and the optimal yes/no strategy is a Huffman code. Here the
goal is to settle the user's question, and many worlds share an answer: the
decision-theoretic problem is *equivalence-class determination*. A question
earns its cost only by separating possibilities that would change the
conclusion. "Is the consumer version odd or even?" halves the worlds and
settles nothing. "Does any still-plausible consumer require the removed
field?" can settle it at once.

The `agree` combine is already the stopping half of this: if every plausible
reading gives the same answer, stop. What is missing is the asking half —
when they disagree, which question to ask next and from whom.

**2. A Socratic teacher.** In the elenchus the interlocutor is led to a
contradiction that shows *that* a commitment is wrong without saying *which*,
or how to repair it. The teacher would ask, for example:

> System: Ana left from platform 5.
> Teacher: Which bookings do you accept as hers? — Both A and B.
> Teacher: What platform follows from B? — Platform 2.
> Teacher: What licensed you to discard B?

That points at an unsupported intermediate commitment and leaves the repair
open: make the choice a set, look for a missing record, or withdraw the
answer. Three teachers, same failures:

| Teacher | Gives the learner |
|---|---|
| gold only (round 4) | the right final answer |
| Socratic | the intermediate commitment that was unsupported |
| corrective (ANIMAL / round 3) | the edit |

The measure is how much help each learner needs when the same mistake
appears in a new domain. If the Socratic learner needs less than the
corrective one, "Socratic" is an experimental difference, not a metaphor.

**3. Who can answer the question.** In Hintikka's interrogative model, an
inquirer alternates between deducing from what it has and asking a source for
what it lacks. Three moves look alike in Jev but are different:
- re-reading a record can surface an implication already there;
- opening a second record can add a fact not there;
- asking Jev the same thing five ways measures instability, but five
  agreements are still one source.

The per-record checks so far are all of the first kind: every round has had a
fixed dossier. Round 5 adds the second.

**Design.** Each case has an initial dossier, a small set of possible
conclusions and a priced menu of further evidence: records not yet shown, or
observations from a simulator. Cases are of three kinds, fixed in advance:
- already settled by the dossier: the right move is to answer and stop;
- settled by one well-chosen observation, among cheaper ones that don't
  distinguish the readings that matter;
- genuinely unresolved, even with every observation bought.

After a mistake the teacher supplies a counterexample (Socratic or
corrective, per arm) and the learner proposes a reusable question: what to
distinguish, and where the answer could come from. Scored per case:
- correct conclusion;
- unsupported assertion (overclaim);
- cost spent to settle it, against the cheapest sufficient cost.

The research question becomes: can a system learn when it already knows
enough, what it still needs to distinguish, and where the answer to that
could come from?

**Two domains, so the second is a transfer test.**
- **Contracts.** Dossier: a producer change and partial deployment records.
  Purchasable: each consumer's version, each version's schema. Conclusion:
  can it ship (yes / no / unresolved).
- **SIMCAP.** The repository already has forward models from finger state to
  magnetometer reading (`ml/training/train_physics_synthetic.py`: additive
  and interaction generators over the 32 binary finger states). Pick readings
  that two or more states explain within noise. Purchasable: "flex finger *k*
  and read again", priced by effort, answered by the generator. The learner
  must find the movement whose predicted next readings differ between the
  candidate states — Peirce's propose, derive, test. Caveat: these generators
  are per finger state, not continuous kinematics, so "small movement" means
  "change one finger".

**Precondition, now met (see round 4 results).** Round 4 failed for a reason
round 5 addresses directly: the needed distinction is a latent world state
("which version is live?") joined across records, not the question's
referent. Round 5 adds those two building blocks and reuses the frozen round-4
transfer set unchanged.

### Round 5, generation version: design and predictions (written before any arm ran)

**What changed from round 4.** The learner no longer picks from a menu. A
model is a *program* of natural-language questions in typed slots
(`cells/jev/client/lib/etree5.ts`):
- reference: a choice, or a set with the program's own membership question;
- world: an optional set of open possibilities, each turned into an
  assumption that the per-record questions are asked under (the join);
- per-record "bears" and "answer" questions;
- up to five keep/drop checks;
- commit or agree.

A proposer (a Claude agent) writes new question text or changes a form. Code
accepts an edit only if it flips a training failure and raises dev
consistency, ties broken by accuracy. A validator rejects any text that names
something from the cases (people, places, codes) or uses the training
domains' own nouns (train, room, van, booking and so on). Every arm gets 8
tries, each of up to 3 candidates of 1–2 edits. All start from round 4's seed
(train 53% / 8% consistent, dev 62% / 17%).

**Data.**
- **Train:** round 3's lookups at half size, plus a new join family in rail
  and meetings (272 cases). Joins: will the person arrive by a deadline, will
  the meeting's room seat everyone. Each comes in five variants: two open
  states agree; two disagree; one is established; only one is tied; none is
  tied.
- **Dev:** 348 cases, adding deliveries (held out of training).
- **Transfer:** the frozen round-4 set, unchanged (sha 0903638d0f6e).

I wrote the join generator after seeing one transfer case (c01-b, while
checking the schema) and round 4's traces. It follows the abstract structure
in this document, not that surface. The proposers never see transfer cases.

**Arms**, identical except for the teacher's words on each failure:
- **gold:** the right answer only;
- **socratic:** questions that point at the unsupported commitment ("which
  possibilities do the records leave open… what licensed you to set the others
  aside?"), never the repair;
- **corrective:** the repair for this case in plain words, as ANIMAL's
  player gives it.

**Controls:**
- **menu:** round 4's selection-only learner with the missing blocks added,
  hand-written by me (world question, general bears/answer, four checks);
- **single prompt:** a fresh reviser agent with the same training cases and
  the same budget of 8 revisions, under the same no-names rule.

**Predictions:**
1. In training, the corrective arm reaches its best dev consistency in the
   fewest tries; socratic is no worse than gold.
2. Every generation arm and the menu add a world-like question. The menu's
   transfer consistency rises from 25% to about 35%.
3. If generation works, the best arm's world question is worded generally
   enough that, on transfer, removing it costs most of its gain on can-ship
   one-tolerates and both-tolerate.

**Decision rule.** Generation earns the programme's main claim if the best
generation arm, on transfer:
- (a) beats both the seed (25%) and the revised single prompt on consistency,
  by at least 10 points, with the bootstrap lower bound above the seed's point
  estimate;
- (b) loses at least half of that gain when its generated world question is
  removed.

The arms are one run each, so the teacher comparison is descriptive, not a
test.

### Round 5 results: generated questions do not transfer either (2026-12-16)

**Conduct.**
- **Arms:** the three generation arms (gold, socratic, corrective), the menu
  control and the single-prompt control each used their full budget.
- **Outage:** TypeSafe credit ran out mid-run (HTTP 402), and the first runner
  scored the failed items as silence, so for a while new questions were scored
  as "no".
  - Nothing bad was cached.
  - Each arm's first affected try was re-scored (`replay`) and the later
    affected tries refunded.
  - The runner now stops on a failed item and retries rate limits.
- **Results:** in `cells/jev/devtools/etree5-results/`: final programs, every
  try, the menu log, both prompts, the full evaluation.
- **Spend:** roughly $5 of Jev for the round.

**Dev, then transfer** (accuracy / consistency; 48 dev bases, 40 transfer
bases; transfer interval is 90% over bases):

| | dev | transfer | transfer interval | transfer over / under |
|---|---|---|---|---|
| seed | 62% / 17% | 48% / 25% | 15–38% | 46% / 40% |
| gold arm | 86% / 46% | 40% / 5% | 0–13% | 11% / 74% |
| socratic arm | 85% / **63%** | 40% / 8% | 0–15% | 11% / 76% |
| corrective arm | 88% / 50% | 43% / 3% | 0–8% | 34% / 60% |
| menu (hand-written blocks) | 75% / 46% | 39% / 13% | 5–20% | 6% / 83% |
| guided+ prompt (start) | 81% / 38% | 48% / 23% | 13–35% | 23% / 56% |
| revised prompt (8 revisions) | 83% / 40% | **60% / 38%** | 25–50% | 40% / 38% |

**Against the predictions and the decision rule.**
1. **Teachers, in training (descriptive, one run each).** Socratic reached the
   highest dev consistency (63%), then corrective (50%), then gold (46%).
   Corrective was not the fastest: corrective and gold both took a
   same-identity check on try 1. Socratic ≥ gold holds.
2. **No program has a world question.** The gold arm proposed one (try 3), and
   the menu offered mine at every step. Each time the acceptance rule rejected
   it, because it raised underclaim on the lookup cases, which are three
   quarters of the dev bases. The predicted rise in the menu's transfer
   consistency to about 35% did not happen: it fell to 13%.
3. **Ablation of a world question:** not applicable; there is none.

**Decision rule.** Not met. Every learned program is *below* the seed on
transfer consistency, and the bootstrap intervals barely overlap. The only
condition that rose on transfer is the revised single prompt: +15 points over
its own start, with overlapping intervals.

**Why: the learned questions were general in wording, not in function.**
- **What the validator could and couldn't enforce.** It kept every name and
  domain noun out, and the questions read as domain-free ("Does record {rid}
  itself state the value the question asks for…?"). What it could not enforce
  is that a question does the same work elsewhere.
- **Checks that worked in training over-filter on transfer.** The checks that
  paid in training ("states the value", "reports the kind of fact sought",
  "not just a link") remove the records the transfer cases need: changelog
  entries that imply an answer only once joined with which version is live.
  So the learned programs say "unresolved" for most transfer cases
  (underclaim 60–83%).
- **The ablations confirm it on transfer.** Removing the corrective arm's
  `not_link` check raises its consistency from 3% to 18%. Removing the gold
  arm's `evidence_of_event` check, or switching the socratic arm back to
  commit, brings them back to or above the seed (25%, 35%).

**And they didn't learn the training joins either.** On dev's join family, the
three arms that adopted set or agree, and the menu, score 0–33% on established
and single-candidate cases. They are right on "disagree" and "none" mostly by
saying "unresolved".
- **How they scored on dev anyway:** dev consistency rose on the lookup bases.
  Joins are a quarter of the dev bases, and a program can ignore them and
  still win. The acceptance rule rewarded the easy majority.
- **The corrective arm's partial exception:** its checks reached 58–67% on
  every join variant, but it took no structural repair either.
- **Consequence:** round 5 did not test whether a generated world question
  would transfer, because no arm produced one that survived selection.

**What the round does show.**
- **A proposer can grow good questions on its home domain.** Generated checks
  beat my hand-written menu on dev (46–63% vs 46% consistency). Their wording
  was general, and the pattern of accepted edits differed visibly between
  teachers.
- **Teachers.** The Socratic teacher's questions led its proposer to a
  structural repair (set plus agree, with persons excluded) that the others
  didn't find; the corrective teacher's led to filters. Neither transfer.
- **Selection on a mixed dev set picks the majority.** A structural repair
  the minority needs is rejected when it costs the majority. This applied
  equally to my menu and to every arm.
- **Agents writing prompts transferred better than agents writing programs.**
  It's one run, but a revised prose instruction held up on the new domain;
  every revised program got worse.

**Verdict across rounds 4 and 5.** The claim at the centre of the programme is
not supported: a tree of questions grown from failures, by selection or by
generation, does not transfer to an independently written domain. In both
rounds the gains were real on the home domain and negative abroad, and the
ablations show why: the learned parts encode the training domain's
assumptions. As a way to build an inspectable, ablatable workflow *within* a
domain, the approach works. As a learner, it overfits faster than a
prompt.

**If the line were continued** (not recommended without a reason to expect a
different outcome):
- select per family (accept an edit only if it helps the family it targets
  without hurting others), so a minority repair can survive;
- train on two structurally different domains, so a question must earn its
  place in both;
- score a candidate's *transfer* to a held-out training domain, not just dev,
  before accepting it.
Each of these is a guard against the overfitting seen here, not evidence that
it would be overcome.

## Stepping back: what the core idea needs (2026-12-16)

**The idea, restated.** Many generic questions, organised not as a stored tree
but by their answers, so the system reaches the right few questions for a
query and reads the answer off them.

**What rounds 1–5 say about it.**
1. **Organisation was never the bottleneck.**
   - Flat Jev matched the grown routing tree (experiment 11).
   - Selected (round 4) and generated (round 5) question programs improved at
     home and fell below the seed abroad.
   - A bigger library with a better router would have fixed neither failure.
2. **The failures were about meaning and composition.**
   - The transfer cases needed a question we didn't have: which states of the
     world are still possible?
   - The questions we learned were general in wording but domain-bound in
     effect. "Does the record state the value?" sounds universal, yet it
     encodes the training assumption that one record holds the answer.
   - A question's meaning lived only in its wording, and its effect only in
     where the pipeline used it.
3. **We tried to learn before showing a solution could be written.** No round
   checked that any program in its language could solve the transfer cases,
   so rounds 4–5 may have searched a space with no good point in it.
4. **The credit was wrong.** Acceptance on aggregate dev consistency let the
   majority (lookups) veto the repair the minority (joins) needed. The right
   credit is per case: did asking this question change the conclusion,
   prevent an unsupported assertion, or save another question?

**Astra's vocabulary proposal answers these.** Each term has a question, typed
arguments, a typed answer, evidence, and *contrast cases* — pairs that differ
only in the distinction the term exists to make.
- **Testable meaning.** Contrast cases let a term's meaning be tested outside
  any pipeline and across domains, separating meaning (does Jev make the
  distinction reliably?) from use (does asking it help?). "General in
  wording, not in function" becomes visible as a term failing its contrast
  cases in a second domain.
- **Explicit composition.** Typed answers make composition explicit, and code
  can do the exact parts: checking that every alternative agrees, building
  conditional answers.
- **A routing rule.** `would_change` is the rule the core idea was missing.
  The "tree" is not stored or learned as a structure. It is a trace built per
  query:
  1. what is still possible;
  2. would the answer change between those possibilities;
  3. only if so, what would settle it.

  The shortcut comes from not asking questions whose answers could not change
  the conclusion: Twenty Questions with a stopping rule.

**Scepticism kept.** The revised single prompt transferred best in round 5,
and an LLM carries this vocabulary implicitly. The explicit vocabulary's
distinct value may be less accuracy than an *account*:
- what is open, and what would settle it;
- stopping when an open question doesn't matter;
- doing it with cheap, separately calibrated judgments.

So the tests should score the answer and the account, at a known cost.

### Round 6: the representation check (designed before running)

**Question.** Can a hand-written composition of a small typed vocabulary solve
the frozen transfer set, where every learned program failed? No learning.

**Vocabulary** (Jev judgments; composition in code), in
`cells/jev/client/lib/etree6.ts`:

| Term | Judgment Jev makes | Answer |
|---|---|---|
| `modality` | per record: is this claim a plan, an expectation, an observation, or none? | typed label |
| `supersedes` | per record: which later record here corrects, replaces or retracts it, if any? | a record id or none (the evidence) |
| `still_possible` | per mention: is it one of the competing alternatives the answer turns on, and do the records still leave it possible? | a set of alternatives |
| `answer_if` | given one alternative as what holds, and the labelled, unsuperseded records: what is the answer? | an option, unresolved or conflicting |
| `would_change` | code: do the conditional answers differ? | yes/no, with the differing pair |

`refers_to` is folded into `still_possible`: a referent that could be either
of two bookings is one more open alternative.

**Composition:**
1. Label every record's modality.
2. Drop superseded records.
3. Find the open alternatives.
4. Answer under each one, or once with no assumption if there are none.
5. If every answer is the same, that is the answer and nothing is open.
   Otherwise answer "unresolved" and report the open question: the
   alternatives and their conditional answers.

**Term reliability.**
- **Suites:** each Jev term is tested alone on contrast cases.
  - **Mine:** training domains (rail, meetings, deliveries).
  - **Independent:** two other domains, written by a separate agent that sees
    neither the pipeline nor the transfer set.
- **Reported:** per term and domain.

**Comparisons on transfer:**
- the seed (25% consistent);
- the round-5 programs (3–13%);
- the revised single prompt (60% / 38%).

The single prompt is a Jev choice, which can't write an account, so the
account is scored for the vocabulary alone:
- on gold-unresolved cases: does it say unresolved *and* report two or more
  alternatives whose conditional answers differ;
- an independent judge checks those accounts against the case author's
  rationales.

**Ablations, with predictions:**
- **− `still_possible`** (answer once, no assumption): can-ship
  both-tolerate and one-tolerates fall, as do mixed three-plausible.
- **− `supersedes`:** correction/with-correction falls.
- **− `modality` labels:** three-questions planned and expected fall.
- **− `would_change`** (commit to the likeliest alternative): overclaim rises
  on gold-unresolved cases.

**Predictions:**
- On transfer: accuracy ≥ 60% and consistency ≥ 45%.
- Every term ≥ 85% on its contrast cases in every domain; `still_possible`
  the weakest.

**Decision rule:**
- **Adequate and better:** transfer consistency at least 10 points above the
  revised prompt (≥ 48%), with the bootstrap lower bound above 38%. Learning
  the vocabulary is then worth doing (Astra's two levels).
- **Adequate, not better:** within 10 points of the prompt. The vocabulary is
  justified only by its account, and only if the judge confirms the accounts
  are right.
- **Inadequate:** below the seed (25%). The idea fails at the representation,
  before learning.

**Caveat.** I wrote this program knowing the transfer set's families (I wrote
the brief) and having seen one case. A positive result shows the
representation *can* express a solution. It is a best case, not evidence that
the solution can be learned.

### Round 6 results: the terms hold, discovering what is open does not (2026-12-16)

**Term reliability: met.** Each term was judged alone on contrast pairs
(% right; pairs with both halves right):

| term | rail (mine) | meetings (mine) | clinic (indep.) | warehouse (indep.) |
|---|---|---|---|---|
| modality | 100%, 4/4 | 75%, 3/4 | 94%, 7/8 | 100%, 8/8 |
| supersedes | 100%, 4/4 | 100%, 4/4 | 100%, 8/8 | 100%, 8/8 |
| still_possible | 88%, 3/4 | 88%, 3/4 | 94%, 7/8 | 94%, 7/8 |
| answer_if | 100%, 4/4 | 100%, 4/4 | 94%, 7/8 | 100%, 8/8 |

- **Prediction.** Every term ≥ 85% in every domain held, except modality in
  meetings: two of my own labels are arguable. `still_possible` was the
  weakest, as predicted.
- **The new domains.** The independent clinic and warehouse cases were
  written without sight of the pipeline. On them, the terms' meanings held
  across domains, including supersedes direction when the order of records is
  swapped.

**Composition on transfer: inadequate.** The full vocabulary scored 55%
accuracy and **18% consistent** (90% interval 8–28%), below the seed (25%).
- By the pre-registered rule, the idea fails at the representation as built.
- Accuracy beats every round-5 program (39–43%) but not the revised prompt
  (60% / 38%).
- **The account:** of 35 gold-unresolved cases, it said unresolved *and*
  named alternatives with differing answers in 10. I did not convene the
  judge: there were too few accounts to judge.

**Ablations against their predictions:**

| | consistent | as predicted? |
|---|---|---|
| − still_possible | 28% | Partly. can-ship one-tolerates and none-established fall (−3, −4), but overall it is *higher*, because the junk alternatives it removes cost more than the real ones gain. |
| − supersedes | 23% | No. With-correction *rises* (+2): the term misfires in dossiers (below). |
| − modality labels | 18% | No. Three-questions unchanged; answer_if handles plan vs actual without labels. |
| − would_change (commit) | 23% | Yes. Overclaim rises from 37% to 57%, and unresolved cases fall. |

**Where it broke.** These are diagnostics on the transfer outputs, after the
run.
1. **`still_possible` found no alternatives in 84 of 124 cases**, including
   most both-tolerate cases. There the two consumer versions were never
   listed. `answer_if` then behaved correctly, saying "unresolved" because the
   live version was unknown. When it did list alternatives, it mixed in "prod",
   people, ticket ids.
2. **`supersedes` inverted direction in dossiers**: r3←r5 *and* r5←r3, so
   both the correction and the corrected record were dropped. On the contrast
   pairs it was 100%, including with swapped order.
3. **`would_change` over junk alternatives** turned plain disagreements
   ("conflicting") into "unresolved".

**Post-hoc check: not a batching problem.** Asking `still_possible` and
`supersedes` one judgment per item, as the suites do, changed nothing (54% /
15%; no alternatives in 83 cases).

**The diagnosis.** In every contrast case, the open dimension is explicit:
"two lots could be in bin C2." In Astra's trace it is an *argument*:
`still_possible(live version of ledger-sync in prod)`. My composition had to
*discover* it from the question and 7–24 mentions: that the answer depends on
which consumer version is live, a fact the question never states. That is a
generative step, naming the dimension. Jev is a judge over given options and
cannot take it. The meanings were right. The missing piece is a proposer of
*what is open*.

**What this means for the core idea.**
- **A vocabulary of distinctions that Jev judges reliably exists.** The
  terms' meanings transfer across domains, written by someone who never saw
  the pipeline. That part of the idea stands.
- **The terms are not enough to answer.** Composing them needs arguments: the
  open dimension, the scope of a supersession. Producing those arguments is
  generation, not judgment.
- Rounds 4–6 all failed at that boundary:
  - the learned questions never found the latent dimension;
  - the prompt's prose half-did, in words;
  - the vocabulary judges it well once it is named.
- **A system shaped like the core idea needs two parts:**
  - a cheap reliable judge (Jev) over typed terms;
  - a proposer that names what is open and what would settle it: an LLM, or a
    typed schema per domain.

  The tree is the trace of their alternation, Hintikka's interrogative model
  almost literally.

**A next step, if wanted.** Give the composition a proposer: one LLM call per
case that names the open dimension and its candidate values, as a typed
argument. Then let Jev's terms judge and code compose, as here.
- Test on the frozen transfer set against the revised prompt, scoring the
  answer and the account.
- If that beats the prompt, the division of labour is the finding:
  generation names, Jev judges, code composes.
- If it doesn't, the vocabulary's value is the account alone.

### Aside, tested: can Jev choose the decisive question? (designed before running)

**The model this tests.**
- A growing library of general question *kinds*.
- At each step a meta-question picks the candidate that would do most to
  settle the answer. Candidates are kinds with their slots filled from the
  case, so the meta-question is a choice, not generation.
- Online learning would later tune that choice.

**The crux, tested before any learning.** On the frozen transfer cases, does
Jev's top pick name the decisive question that the case author's rationale
identifies?

**Library** (six kinds, written now, before any run; `{m}` is a tagged
mention):

| kind | question |
|---|---|
| current | Which version or state of the {m} actually holds now? |
| completed | Did the {m} actually take place or complete, rather than only being planned, started or expected? |
| corrected | Has what the records say about the {m} been corrected, replaced or withdrawn by a later record? |
| property | What does the {m} do with, or require of, the thing the question is about? |
| applies | Does the {m} apply to the case the question asks about (the right place, environment, time or item)? |
| agree | Do first-hand records about the {m} agree with each other? |

**Candidates and the meta-question.**
- Candidates are kind × mention: 42–144 per case.
- Meta-question, a single Jev choice over the candidates, seeing the
  question and the records: "Which of these questions, if answered from the
  records, would do most to settle the answer to the question?"

**Gold.** An independent agent marks every acceptable decisive candidate per
case, from the case, its rationale and the candidate list. It never sees
Jev's picks.

**Measures:**
- top-1 and top-3 hit rate;
- against chance (the acceptable share of candidates);
- against a heuristic: the `current` kind on the mention named in the most
  records.

**Decision rule:**
- **Viable without a generator:** top-1 ≥ 60% and at least 3× the
  heuristic.
- **Not viable:** top-1 < 30%. The meta-level needs a proposer, as round 6
  concluded.
- **Between:** promising only with learning. Report top-3, which is what an
  online learner would refine.

### Aside, results: Jev can rank the decisive question, not yet pick it

**Labelling.** The labeller found 17 of 124 cases (all of them "what was
planned or forecast" questions) where no kind in the library is decisive.
What those cases need is the kind of claim each record makes (plan,
forecast or observation), which is round 6's `modality`. The library
was missing a kind. That counts against the library, not against Jev's
choice. The figures below cover the other 107 cases.

**Summary, 107 cases:**

| family | n | top-1 | top-3 | heuristic | chance |
|---|---|---|---|---|---|
| all | 107 | **41%** (90% CI 34–49) | **71%** | 36% | 4.5% |
| can-ship | 70 | 36% | 59% | 36% | 3.8% |
| three-questions | 13 | 77% | 100% | 62% | 6.5% |
| correction | 16 | 31% | 88% | 0% | 4.4% |
| mixed | 8 | 50% | 100% | 62% | 7.1% |

**Can-ship variants, top-1:**

| variant | top-1 |
|---|---|
| a, both versions tolerate | 5/14 |
| b, depends which is live | 8/14 |
| c, neither tolerates | 5/14 |
| d, later record settles | 7/14 |
| e, consumer may not read it | **0/14** |

**Verdict under the pre-registered rule: between.**
- Top-1 of 41% is above the 30% bar but well short of 60%, and close to
  the one-line heuristic (36%).
- Jev does not pick the decisive question reliably on its first try.

**Where it is strong:**
- Top-3 of 71% is about 16× chance.
- The first decisive candidate is ranked 0 in 44 cases and 1 in 20, and
  within the top 10 in all but 13 cases.
- On the correction family, top-3 is 88% where the heuristic scores 0%,
  so Jev recognises a question kind when the case calls for one.

**Where it misses:**
- Variant e, where the consumer may not read the message: Jev never
  ranks `applies` first, and instead asks which version is live.
- It over-picks `current` and `property`. Of its top-1 picks, 42 are
  `current` and 27 `property`. It picks `agree` twice, against 16
  decisive `agree` labels.

**What this means for the user's model:**
- The meta-question works as a ranker, not a picker. That is the
  shape online learning fits.
- Keep a top-k frontier and ask the top few candidates, with
  `would_change` deciding whether to go on. A per-kind prior (for
  example, more weight on `applies` and `agree`) should then be learned
  from which picks actually settled cases.
- The library must grow: the 17 plan/forecast cases need a `modality`
  kind.
- The library worked with no generator. Naming kind × mention
  candidates in code covered the open dimension in 107 of 124 cases,
  the very thing round 6's `still_possible` could not name.
- Not yet tested: whether asking the top-3 and composing their answers
  beats the seed end to end.

**Cost:** about 475k Jev tokens (one choice call per case), about $0.02.
**Files:** candidates, gold, picks, score script and output are in
`cells/jev/devtools/meta-results/`.

### Aside, part 2: does asking the top-3 beat the seed end to end? (designed before running)

**Pipeline, all Jev and code, no generator:**

1. **Rank.** The meta-question ranks the kind × mention candidates (part 1's
   picks, reused).
2. **Ask.** Each chosen candidate is put to Jev as a choice with fixed,
   general answer options per kind:

   | kind | options |
   |---|---|
   | current | the case's mentions, or "not established" |
   | completed | yes / no (failed, cancelled, rolled back or only planned) / not established |
   | corrected | yes / no |
   | property | accepts or tolerates it / rejects or breaks on it / unrelated / not established |
   | applies | yes / no / not established |
   | agree | agree / disagree / fewer than two first-hand records |

3. **Compose.** One final Jev choice, using round 6's general `answer_if`
   wording with no assumption. It sees the records plus the findings
   ("question → top answer"), and chooses among the options, unresolved
   and conflicting.

**Arms, on the frozen 124-case transfer set:**

| arm | what it asks |
|---|---|
| plain | the final call with no findings: the matched control |
| meta-top1 | Jev's top pick only |
| meta-top3 | Jev's top three picks |
| oracle-3 | up to three of the labeller's decisive candidates, in Jev's rank order. This is an upper bound on choosing; the 17 cases with none decisive use meta-top3. |

**References (from round 5, same set):**
- seed: 48% accurate / 25% consistent;
- revised single prompt: 60% / 38%.

**Predictions:**
- meta-top3 beats plain and the seed on consistency;
- oracle-3 ≥ meta-top3;
- meta-top3 ≥ meta-top1.

**Decision rule (consistency, over the 40 bases):**
- **The loop earns its keep:** meta-top3 is at least 10 points above both
  plain and the seed.
- **Choosing is the bottleneck:** oracle-3 is at least 10 points above
  meta-top3. Learning the ranking is then worth doing.
- **Asking does not help:** oracle-3 is no more than 5 points above
  plain. Even the right questions, answered, do not improve composition,
  and the bottleneck is the final judgment.

### Aside, part 2 results: asking helps answers, not consistency

**Results** (124 transfer cases, 40 bases; about 800k Jev tokens, about
$0.04):

| arm | accurate | consistent (90% CI) | overclaim | underclaim | paired vs plain |
|---|---|---|---|---|---|
| plain | 56% | 38% (25–50) | 71% | 18% | — |
| meta-top1 | 60% | 33% (23–45) | 71% | 14% | +12 / −7 |
| meta-top3 | 58% | 38% (25–50) | 80% | 14% | +14 / −12 |
| oracle-3 | **66%** | 38% (25–50) | 69% | **6%** | **+20 / −8** |
| seed (round 5) | 48% | 25% | 46% | 40% | |
| revised prompt (round 5) | 60% | 38% | | | |

**Verdict under the pre-registered rule: asking does not help
consistency.**
- oracle-3 is 0 points above plain, inside the "no more than 5" band.
  Even the right questions, answered, leave consistency where it was.
- meta-top3 is 13 points above the seed but level with plain, so it does
  not meet "the loop earns its keep".
- oracle-3 is not 10 points above meta-top3, so choosing is not the
  bottleneck on this measure.

**Surprise: the plain control matches the best prompt.** Round 6's
general `answer_if` wording, as a single call, scores 56% / 38%. That
equals round 5's revised prompt and is 13 points above the seed. Most of
the round-5 gap was wording.

**Post-hoc diagnostics** (not pre-registered):
- **Accuracy and underclaim.** With the right questions asked, accuracy
  rises 10 points and underclaim falls from 18% to 6%. Most of the gain
  is in can-ship: both-tolerate 2 → 9/14, none-established 4 → 8/14.
  Findings help when the answer is settled.
- **The wall is overclaim.** All arms overclaim (69–80%) when the answer
  is unresolved. The clearest case is can-ship/one-tolerates (the answer
  depends on which version is live): 2, 1 and 0 of 14. Even with the
  findings "live version: not established" and "v4.2 rejects it" in hand,
  the final call answers "no", not "unresolved".
- **Overall pattern.** On the 35 gold-unresolved cases, plain says "no"
  19 times; oracle-3 says it 16 times. The final judgment reads a
  possible failure as a failure.

**What this means for the loop:**
- Choosing and asking questions works.
- Folding the answers into one final judgment is the step that fails.
  That step is `would_change`: whether the answer differs across what is
  still open. Round 6 put it in code, and it needed alternatives that
  Jev could not name.
- The two halves now fit. The meta-question plus `current:` findings name
  the open dimension (round 6's gap), and `would_change` in code turns
  "not established + answers differ" into "unresolved".
- **Next run, if pursued:** keep the oracle-3 / meta-top3 findings. When
  a `current` finding is "not established", ask `answer_if` under each
  candidate value and apply `would_change` in code. Prediction: it fixes
  one-tolerates without losing both-tolerate.

**Files:** `followup.json` (answers per arm and every finding) and
`followup.out` are in `cells/jev/devtools/meta-results/`. The runner is
`etree6-run.ts followup`.

### Aside, part 3: findings plus would_change (designed before running)

**Pipeline.** Part 2's findings are reused, from the meta-top3 and
oracle-3 arms. For each case:

1. **Trigger.** A chosen `current:X` question came back "not
   established".
2. **Name the alternatives.** For every mention `m`, one noul asks:
   "Could the {m} be the version or state of the {X} that actually holds
   now, given the records?" Unlike round 6's `still_possible`, this names
   the open dimension, X. Alternatives are the mentions scoring ≥ 0.5,
   top 4. Branch only with two or more.
3. **Answer under each.** For each alternative, one `answer_if` with the
   assumption "the {m} is the version or state of the {X} that holds
   now". It sees the records and the other findings.
4. **Combine, in code (`would_change`).** If the answers differ, say
   unresolved; otherwise give the shared answer. Cases that do not
   trigger or branch keep part 2's answer.

**Predictions:**
- can-ship/one-tolerates rises from 0–1/14 to at least 7/14;
- both-tolerate and neither-tolerates fall by at most 2 each;
- overclaim falls by at least 15 points.

**Decision rule, per arm, on consistency against that arm's part-2
score (38%):**
- **would_change with findings works:** at least 48%.
- **It does not:** 43% or below.

### Aside, part 3 results: the trigger never fires; branching trades one case for another

**As pre-registered: it does not work.**
- meta-top3 + would_change scored 56% accurate and 30% consistent.
- oracle-3 + would_change scored 66% and 38%.
- Both are at or below 43%, the "does not work" bar.

**Why the trigger never fired.** It fired on 7 and 3 cases. The
"which version holds now" question is a *choice*, and a choice commits.
On all 14 one-tolerates cases Jev named a version; it never answered "not
established". The doubt showed up on the deploy question instead
("did dp-7781 complete?" → not established). This is round 3's lesson
again: "which one, exactly?" asked as a choice can only commit.

**Three post-hoc variants** (labelled as such). Each changes one thing:

| variant | values of X from | meta-top3 acc / cons | oracle-3 acc / cons | one-tolerates (oracle) | one-established (oracle) | overclaim (oracle) |
|---|---|---|---|---|---|---|
| part 2, no branching | — | 58 / 38 | 66 / 38 | 0/14 | 11/14 | 69% |
| always branch, Jev names values | noul per mention | 58 / 33 | 69 / 38 | 4/14 | 9/14 | 54% |
| always branch, code names values | version-like mentions of X | 57 / 30 | 65 / 35 | **9/14** | **2/14** | 40% |
| code names, Jev prunes | code, then noul "still possible?" | **64 / 38** | 68 / 35 | 5/14 | 8/14 | 54% |

What each variant showed:
- **Jev names values.** Its picks are not typed: it gave "prod",
  "Ledger team" and "deploy-bot" as values of the ledger-sync version,
  and usually missed the older version.
- **Code names values.** This fixed the target case, 9/14, meeting the
  part-3 prediction of 7 or more. But it broke one-established, where a
  later record settles the live version: the code branches over versions
  the records already rule out.
- **Jev prunes.** Pruning splits the difference. On meta-top3 it is the
  best arm so far by accuracy (64%, +9 / −2 against part 2), but
  consistency does not move.

**What the four parts show together.**
- The pieces work:
  - the meta-question ranks the right question kinds (part 1);
  - answered findings raise accuracy (part 2);
  - with the open dimension named and its values listed, `would_change`
    in code produces honest "unresolved" answers (9/14).
- Consistency stays at 33–38% in every arm, because the same judgment
  decides both sides of the trade. One-tolerates and one-established
  differ in a single fact: whether a deploy logged STARTED, or a later
  record, settles which version is live.
  - Branch on that, and one-established fails.
  - Don't branch, and one-tolerates fails.
  - Prune, and the judgment errs both ways.
  - Variants do not fix this, because a better variant needs a better
    judgment of that one fact.
- The bottleneck is now precise: one judgment, "do the records still
  leave version v possible?", over named values. It is a contrastive term
  in round 6's sense, so the next step would be a contrast suite for it
  (STARTED with no outcome vs SUCCEEDED vs rolled back, and later vs
  earlier records). Measure it alone before composing again.
- This also bears on the user's online-learning model. The library of
  question kinds and the meta-ranking are not where consistency is lost.
  It is lost in one per-term judgment, and that judgment is the part that
  online learning, or a contrast-trained term, should target.

**Cost:** under $0.05 for part 3 and all its variants. Outputs:
`followup-wc*.json` and `wc*.out` in `cells/jev/devtools/meta-results/`.
Runner flags: `followup --wc [--wc-always] [--values code] [--prune]`.

### Ceiling check: what does a language model score on the transfer set? (designed before running)

**Why.** Every result since round 4 rests on the 124 frozen transfer
cases, and we never measured what they support. A language-model score
tells us two things: whether the set is sound, and how big the gap is
that Jev plus structure has to close.

**Method:**
- Two models, one small (Haiku class) and one mid (Sonnet class), each
  answering every case once.
- Each sees exactly what Jev's plain call sees: the question, the records,
  the options plus "unresolved" and "conflicting", and round 6's
  `answer_if` instruction, word for word. No gold, no rationale.
- Cases are split into five shards, at most one variant of a base case in
  each, so a model never sees two variants side by side. Each shard is
  answered by a fresh agent with no other files.
- Scoring is the same as for Jev: accuracy, consistency over the 40 bases,
  overclaim, underclaim.

**Then a gold review.** Every case where both models give the same answer
and it differs from gold is read against the author's rationale and
marked: gold right, gold arguable, or gold wrong.

**Predictions:** the small model is at least 80% accurate and 60%
consistent; the mid model is higher.

**Decision rule:**
- **Set sound, gap large:** mid-model consistency ≥ 70% and fewer than 5%
  of gold answers arguable or wrong. Jev's 38% is then a real 30-point
  gap.
- **Set suspect:** mid-model consistency < 50%, or 10% or more of gold
  answers arguable or wrong. Earlier transfer results then need
  re-reading before any new work.
- **Between:** report both and correct the gold where it is wrong.

### Ceiling check results: the set is sound, and a language model nearly solves it

**Scores** (124 cases, 40 bases; same instruction and inputs as Jev's plain
call):

| | accurate | consistent (90% CI) | overclaim | underclaim |
|---|---|---|---|---|
| small model (Haiku class) | 93% | 80% (70–90) | 14% | 2% |
| mid model (Sonnet class) | 95% | 85% (75–92) | 9% | 1% |
| Jev plain call | 56% | 38% (25–50) | 71% | 18% |
| Jev best arm so far (pruned branching, meta-top3) | 64% | 38% | 54% | 19% |

**By family, mid model:** can-ship 69/70, correction 15/16, mixed 8/8,
three-questions 26/30. On can-ship/one-tolerates, where Jev scored 0–9 of
14 across every variant, both models scored 13/14.

**Gold review.** Both models gave the same non-gold answer on 5 cases:

| case | gold | both said | verdict |
|---|---|---|---|
| c03-b | unresolved | yes | **arguable.** The pin PR is recorded as "open", which reads as not merged, so r20 is live. |
| t01-b | 3.1 | conflicting | **arguable.** Whether a release calendar counts as what "the team expected" is a convention of the set. |
| t06-b | unresolved | 2.0.0 | **arguable.** The same plan-versus-forecast convention. |
| t03-a | unresolved | 1.8 | gold right. A capacity model's assumption is not a plan. |
| k05-b | conflicting | no | gold right. Two first-hand listings disagree. |

No gold answer is wrong. 3 of 124 (2.4%) are arguable, and all three
turn on conventions the instruction does not state.

**Verdict under the pre-registered rule: set sound, gap large.**
- Mid-model consistency is 85%, above the 70% bar.
- Under 5% of gold answers are arguable.
- Both predictions held (small model at least 80% / 60%; mid model
  higher).

**Caveats:**
- Each agent answered a 25-case shard in one context, not one call per
  case. No shard held two variants of a base, but seeing 24 similar cases
  may help calibration.
- The agents were set to the small and mid model; which model served each
  was not independently verified.
- Cost was not measured. A rough estimate is a tenth of a cent per case
  for the small model, against a few thousandths of a cent for one Jev
  call.

**What this changes:**
- The cases are answerable from the records as written. Jev's 38% is a
  47-point gap to a small language model, not a limit of the set.
- The hardest family for Jev is easy for a language model. The latent
  "which version is live" join that rounds 4–6 and the three asides could
  not compose is done in one pass.
- So the programme's question is no longer "can question structure make
  Jev answer these?". Six rounds say: not to within reach of a language
  model. The open question is narrower: can Jev take a known share of
  cases at language-model accuracy, and hand the rest over?
- That makes the useful measure a coverage curve: accuracy on the cases
  Jev commits to, against the share it commits to. The data for a first
  look already exists (Jev's answer probabilities on the plain call, and
  whether `would_change` branches disagree).


### Coverage check: does Jev know which cases it gets right? (designed before running)

**Why.** A language model scores 93–95% on the transfer set and Jev 56–64%.
Jev is only useful here if it can keep the cases it gets right and hand
over the rest. That needs a confidence signal that separates its right
answers from its wrong ones.

**Data.** No new Jev judgments are needed: the answers and probabilities
come from the runs above (re-read from the cache). Arms that used the
labeller's picks are excluded, since they are not available in use.

**Signals:**

| signal | answer kept | confidence |
|---|---|---|
| A, top probability | plain call | probability of its top answer |
| B, margin | plain call | top probability minus the second |
| C, agreement | plain call | how many of four arms give the same answer (plain, meta-top1, meta-top3, pruned branching), ties broken by A |
| E, agreement on the best arm | pruned branching | how many of the four agree with it, ties broken by A |

**Measures:**
- How well each signal ranks right above wrong: the chance a right answer
  outscores a wrong one (AUROC; 0.5 is no information).
- Selective accuracy at 25%, 50% and 75% coverage.
- Coverage at 90% accuracy, with the threshold chosen on half the base
  cases and applied to the other half (200 random splits, median). A
  threshold picked on the same cases it is scored on would flatter Jev.
- Among kept cases: overclaim, and the mix of families.

**Decision rule, on the best signal:**
- **A cascade is usable:** AUROC ≥ 0.75, and at least 40% coverage at 90%
  accuracy on the held-out halves.
- **Not usable:** every signal has AUROC < 0.65, or under 20% coverage at
  90% accuracy.
- **Between:** report the curve; a cascade then needs a better signal.

### Coverage check results: Jev knows its lookups, not its joins

**Verdict under the pre-registered rule: between.** The signals rank well
enough (AUROC at or above 0.75), but held-out coverage at 90% accuracy is
about 28%, under the 40% bar.

| signal | base accuracy | AUROC | selective accuracy at 25 / 50 / 75% coverage | held-out coverage at 90% target (median, 10th–90th) | accuracy of kept, held out |
|---|---|---|---|---|---|
| A, top probability | 56% | 0.77 | 90 / 74 / 68% | 28% (13–45) | 87% |
| B, margin | 56% | 0.75 | 94 / 76 / 66% | 26% (14–40) | 88% |
| C, agreement of four arms | 56% | **0.79** | 90 / 81 / 66% | 28% (11–47) | 89% |
| E, agreement on the best arm | 64% | 0.70 | 90 / 81 / 69% | 27% (11–46) | 89% |

**Jev's top probability, plain call:**

| top probability | cases | accurate |
|---|---|---|
| ≥ 0.9 | 30 | **93%** |
| 0.7–0.9 | 30 | 57% |
| 0.5–0.7 | 49 | 41% |
| < 0.5 | 15 | 33% |

**What the confident quarter is** (post-hoc description):
- 28 of 30 right. That is the small language model's accuracy.
- The two misses are t03-a and t06-b. Both language models made the same
  two "errors", and one of them is an arguable gold answer.
- By family: three-questions 17 of 30, correction 5 of 16, mixed 2 of 8,
  can-ship **6 of 70**. All six can-ship cases are "neither version
  tolerates it".
- So the cases Jev can keep are the direct lookups. It is not confident
  on the joins, and that is the correct signal: it gets them wrong.

**Other observations:**
- Agreement across arms adds little over the plain probability. When all
  four arms agree (74 cases) accuracy is 74%, with 8 of 9 unresolved
  cases overclaimed. Arms that share one judge share its errors.
- Below 0.9 the probability is badly overconfident (0.7–0.9 is right 57%
  of the time). Only the top band is safe to use.

**What a cascade would buy on this mix.** Jev keeps about a quarter of
cases at language-model accuracy, and the language model takes the rest.
That saves roughly a quarter of the language-model calls with no loss of
accuracy. It is a small prize here, because the set is over half
joins. On a mix of mostly lookups the kept share would be far higher:
on the home-domain lookups in rounds 3–5, Jev alone scored 85–93%.

**Where this leaves the programme:**
- Jev is a calibrated judge for direct, single-record questions, and its
  top probability says when it is on that ground.
- Six rounds of question structure did not move it onto joins over an
  unstated state. A language model does those in one pass.
- The growing-library idea, as a way to make Jev answer what it cannot,
  is answered for this kind of task: no. As a way to route (keep the
  lookups, hand over the joins) it needs no library, only the top
  probability.


## Reopened: operations on questions (2026-12-16)

**Source.** Two notes from Astra after the closing summary. The first
proposed starting one level earlier, with operations that make one
question from another, tested in a four-possibility world with an exact
oracle. The second corrected my first design and added a construction
arm.

**The correction, which is right.** I proposed testing "does answering A
settle B?" in both directions on yes/no questions. For two non-constant
yes/no questions that test is empty: if A settles B, B splits the worlds
exactly as A does, so B settles A too. Direction needs questions with
more than two answers. Astra's example over the worlds 00, 01, 10, 11:

| question | answers | relation |
|---|---|---|
| A. first symbol | 0, 1 | |
| B. how many ones | 0, 1, 2 | settles C; C settles B only when the symbols differ |
| C. are they equal | yes, no | |
| D. second symbol | 0, 1 | A and D together settle B; neither does alone |

After B answers "one", A settles D. After "zero" or "two", asking A is
redundant.

### Design (written before any run)

**Worlds and wording.**
- A world is an assignment of yes/no states to named items (for example,
  which lights are on). The full table is private and used for scoring.
- Four domain wordings ("skins") are written by an independent agent:
  item names, sentences stating an item's state, question templates with
  three paraphrases each, and target descriptions. Three skins are used
  for learning and one is held out.

**Question grammar** (typed; code builds and evaluates every question):

| operation | builds | answers |
|---|---|---|
| observe | "does item a have the property?" | yes, no |
| compare | do two questions have the same answer? | yes, no |
| count | how many of 2–3 questions answer yes? | 0…n |
| group | is a question's answer in a chosen set? | yes, no |
| restrict | a question, asked only where another answers yes | its answers, or not applicable |

#### Outcome 1, the diagnostic: can Jev recognise question structure?

**Items.** For 2- and 3-item worlds, full or with worlds removed, in
three skins, code builds a catalogue (observe, same-state, differ, count,
at-least-one, none, all, exactly-one, majority, restrict) and computes
every relation exactly. Each relation is sampled with balanced labels and
reported separately:

| relation | item | includes |
|---|---|---|
| equivalent | pair | paraphrases; swapped answer labels ("same?" / "differ?"); different constructions that coincide in this world set; near-miss negatives |
| settles | ordered pair | strict refinement forward (true), its reverse (false), incomparable (false), equivalent (true) |
| jointly settle | two questions and a third | settled only jointly (true), not even jointly (false), one alone suffices (true) |
| next question | target, answers so far, remaining questions | which remaining question could still change the conclusion; or "already settled"; or "none of these can settle it" |
| counterexample pair | two world sets differing by one world | a refinement that holds in one and fails in the other; both must be right |

**Arms:**
- **Jev direct.** One judgment per item, seeing every possible situation
  as a short description, and the questions.
- **Jev compose.** Jev answers each catalogue question on each situation
  alone; code computes the relations from those answers.
- **Language model.** A small model on the direct items.
- **Lexical.** Word overlap for equivalence, at its best threshold;
  majority class elsewhere.

**Reported, with no single gate:** accuracy per relation and arm, and
separately the count of false refinements (saying A settles B when it does
not), since one of those can end an inquiry too soon.

**Predictions:**
- Jev direct is high on paraphrase equivalence and near chance on
  jointly-settle and counterexample pairs.
- Jev compose beats Jev direct on every relation except paraphrase
  equivalence.
- The language model is at or above 90% throughout.

#### Outcome 2, the programme decision: does yesterday's vocabulary make tomorrow's inquiry cheaper?

**Task.** Each world has six observable items, a hidden yes/no target
that depends on two to four of them, a description of the target in
domain words, and ten example cases (observations and target value). The
system builds a question from the observations, one legal edit at a time.
- It stops when a built question is consistent with every example: the
  target's value follows from the question's answer, for every answer
  seen.
- **Resolved correctly** means that question also gives the right target
  value on every world in the private table.
- **Resolved wrongly** means it fits the examples and fails on the table.
- The budget is 8 edits per world. Each edit is tested once against the
  examples.

**Every Jev call is a closed decision:**
1. which operation to apply next (the grammar's operations, any promoted
   operations, or "stop: nothing built from these observations can settle
   it");
2. its operands, picked one at a time from the questions built so far;
3. whether to keep the result as a building block.

No finished multi-step question is ever on a menu.

**Promotion.** When a world is resolved, every sub-construction of two or
more edits in the solution becomes a candidate operation, with the target
descriptions it helped on. At most four are held; the least used is
dropped. Vocabulary changes only between days.

**Stream.** Six days of eight worlds (seven solvable, one control), in
three skins. Target shapes recur and deepen: same-state; at-least-one;
all; "c matches at-least-one of a, b"; "c matches all of a, b";
"at-least-one of two pairs matches"; "at-least-one of a, b matches
at-least-one of c, d"; a restricted same-state.

**Held-out set** (30 worlds, vocabulary frozen):
- 8 seen shapes in the unseen skin;
- 8 unseen shapes built from seen parts (for example "all of a, b matches
  at-least-one of c, d");
- 8 unseen shapes with a part never promoted (exactly-one, majority);
- 6 controls.

**Controls with no answer.** The target also depends on an item that
cannot be observed, and two examples agree on every observation but
differ in the target. The correct result is the explicit stop.

**Arms:**

| arm | chooser | vocabulary |
|---|---|---|
| Jev, learning | Jev | promoted operations carried forward |
| Jev, reset | Jev | no promoted operations |
| Jev, given | Jev | the operations a perfect solver would have promoted on the stream |
| Random | uniform legal edits, 20 seeds | same promotion rule |
| Enumeration | shortest constructions first, 20 orders | none; reported at the same budget and as tests needed |
| Greedy | tests every legal edit each step and takes the one that best separates the examples | none; reported with its true test count |
| Language model | writes the whole construction in one go | none |

**Information levels.** The held-out set is run twice: with the target
description, and with examples only.

**Reported:** targets resolved correctly, resolved wrongly and unresolved,
per arm; the same by day on the stream; edits and Jev calls used;
stop decisions on controls and false stops elsewhere; one promoted
operation that transfers and one that fails, inspected by hand.

**Decision rule, on the 24 solvable held-out worlds, with descriptions,
at 8 edits:**
- **There is something there:** Jev, learning resolves at least 15 points
  more than both Random and Enumeration; it resolves at least 10 points
  more than Jev, reset; and it resolves wrongly on no more than 10%.
- **Jev steers, but the vocabulary does not carry:** the first condition
  holds and the second does not. "Jev, given" then says whether the fault
  is in building the vocabulary or in using it.
- **Nothing there:** Jev, learning is within 5 points of the better of
  Random and Enumeration.

**Predictions:**
- Jev resolves most one-edit targets and under 30% of targets needing
  three or more edits.
- So few operations are promoted, and Jev, learning is within 10 points
  of Jev, reset.
- Jev, given beats Jev, reset on the seen-parts shapes.
- The language model resolves at least 85%.

**Deviation, made before any Jev call.** Each world has 16 example cases,
not ten. A code-only check showed why: with ten examples, 31 of 66
solvable worlds had at least one wrong one-edit question that fitted every
example by chance (1.6 per world on average). With 16 it is 8 worlds
(0.26 per world). Ten would have made "resolved wrongly" mostly a measure
of sparse examples.

### Outcome 1 results: Jev cannot judge relations between questions, but its answers compose into them

**Run.** 1,399 items over 18 instances (three skins; two- and three-item
worlds; full and reduced world sets). Jev direct and Jev compose ran on
all of them: about 1.4 million Jev tokens, about $0.06.

| relation | items | Jev direct | Jev compose | Lexical |
|---|---|---|---|---|
| equivalent | 412 | 77% | 91% | 56% |
| settles | 486 | 66% | 87% | 56% |
| jointly settle | 234 | 75% | 88% | 69% |
| next question | 267 | 56% | 85% | 40% |
| counterexample pairs, both right | 66 | 9% | 71% | 0% |
| false refinements, of 342 negatives | | 128 | 15 | 72 |

**Jev direct** recognises wording and little else.
- Paraphrases 99%, swapped answer labels 100%.
- Near-miss negatives 63%, "not even jointly" 39%, "none of these can
  settle it" 6%.
- It leans towards yes: 128 of 342 false refinements accepted.
- Counterexample pairs: 9% both right. It does not track which worlds are
  possible.

**Jev compose** is a different instrument.
- Jev answered 4,596 single questions about single situations and got
  4,348 right (95%).
- Every question form scored 95–100% except the conditional one
  (`restrict`), at 62%. Jev answered yes or no where the convention is
  "not applicable".
- Code then computed the relations from those answers.

**Post hoc: without conditional questions** (890 items; not in the
pre-registered report):

| relation | Jev direct | Jev compose |
|---|---|---|
| equivalent | 76% | 95% |
| settles | 71% | 97% |
| jointly settle | 76% | 96% |
| next question | 49% | 95% |
| counterexample pairs, both right | 14% | 88% |
| false refinements, of 220 | 79 | 0 |

**The language model.**
- **Deviation:** it ran on a stratified sample of 420 items (28 per
  category, 14 counterexample pairs), not on all direct items. Shards of
  350 items were too large for one agent. 419 were answered.
- On that sample: Jev direct 70%, Jev compose 90%, language model 94%.
- Without conditional questions (300 items): 74%, 95% and 95%. False
  refinements 26, 0 and 1. Counterexample pairs both right: 8%, 100% and
  92%.
- Caveat: the six agents did not all read conditional questions, or
  "could still change the conclusion", the same way. Treat the 94% as
  approximate.

**Predictions:**
- Direct high on paraphrases and near chance on joint settling and
  counterexample pairs: **held** (99%; 39% on the joint negatives; 9% of
  pairs).
- Compose beats direct on every relation except paraphrase equivalence:
  **held**.
- Language model at or above 90%: **held** (94%).

**Reading.** Jev does not perceive relations between questions. It does
answer a single typed question about a single described situation at
95–100%, and exact code turns a table of such answers into the relations,
at language-model accuracy when conditionals are left out. This is the
round 6 finding again, on cleaner ground: Jev supplies cells; structure
has to be computed, not judged. The cost is one Jev call per question per
situation, so it needs the situations listed.

### Outcome 2 results: Jev steers the first step or two; the vocabulary does not carry

**Run.** 48 stream worlds and 30 held-out worlds, eight Jev arms, about
3.7 million Jev tokens, about $0.16. A world is one of 24 solvable or 6
controls on the held-out set; one world is 4 points.

**Held-out set, 24 solvable worlds and 6 controls, 8 edits:**

| arm | right | wrong | unresolved | stopped | seen / parts / new | controls stopped |
|---|---|---|---|---|---|---|
| Jev learning, described | 29% | 0% | 71% | 0% | 38 / 0 / 50% | 83% |
| Jev reset, described | 29% | 0% | 67% | 4% | 38 / 0 / 50% | 50% |
| Jev given, described | 33% | 0% | 54% | 13% | 50 / 0 / 50% | 67% |
| Jev learning, examples only | 0% | 0% | 58% | 42% | 0 / 0 / 0% | 83% |
| Jev reset, examples only | 0% | 0% | 75% | 25% | 0 / 0 / 0% | 67% |
| Jev given, examples only | 0% | 0% | 42% | 58% | 0 / 0 / 0% | 50% |
| Random, 8 edits | 0% | 3% | 97% | | 1 / 0 / 0% | 0% |
| Enumeration, 8 tests | 1% | 5% | 94% | | 3 / 0 / 0% | 0% |
| Enumeration, 80 tests | 6% | 15% | 79% | | | |
| Enumeration, 4,000 tests | 21% | 42% | 38% | | 25 / 0 / 38% | |
| Greedy, 705 tests a world | 8% | 29% | 63% | | 25 / 0 / 0% | 0% |
| Language model, described | 96% | 4% | 0% | 0% | 100 / 88 / 100% | 100% |
| Language model, examples only | 4% | 4% | 0% | 92% | 13 / 0 / 0% | 100% |

**Stream, right by day (7 solvable worlds a day):**

| arm | day 1 | 2 | 3 | 4 | 5 | 6 | all | wrong |
|---|---|---|---|---|---|---|---|---|
| Jev learning | 71% | 43% | 43% | 43% | 29% | 29% | 43% | 0% |
| Jev reset | 71% | 43% | 43% | 43% | 14% | 14% | 38% | 0% |
| Greedy | 71% | 43% | 0% | 43% | 14% | 14% | 31% | 24% |
| Random | 10% | 2% | 1% | 4% | 0% | 0% | 3% | 1% |

**By target size** (stream and held-out solvable worlds together):

| edits in the target | worlds | Jev learning | Jev reset |
|---|---|---|---|
| 1 | 5 | 100% | 100% |
| 2 | 14 | 79% | 86% |
| 3 | 23 | 39% | 26% |
| 4 to 6 | 24 | 0% | 0% |

**Against the decision rule:**
- Jev learning beats Random and Enumeration at the same budget by 28
  points or more. First condition met.
- Jev learning is 0 points above Jev reset. Second condition not met.
- Wrong resolutions are 0%.
- **Verdict: Jev steers, but the vocabulary does not carry.**
- Jev given is one world (4 points) above Jev reset. So the fault is
  mostly in using a vocabulary, not in building one: even a perfect
  solver's operations barely helped.

**Predictions:**
- Most one-edit targets resolved, under 30% of three-or-more: **held**
  (100%; 9 of 47 with learning, 19%).
- Few promotions, learning within 10 points of reset: **held** (three
  operations promoted; 0 points apart).
- Given beats reset on the seen-parts shapes: **failed** (0% for both).
- Language model at least 85%: **held** with descriptions (96%).

**What the code baselines add.** Enumeration with 4,000 tests resolves 21%
and gets 42% wrong: with 16 examples, a long search finds questions that
fit by chance. Jev's wrong rate is 0% because it tests few questions, and
the description picks them. On controls Jev stops 50–83% of the time;
no code baseline can.

**Examples only.** Jev resolves nothing without the target description.
The one-shot language model resolves 1 of 24. Neither can induce the
question from 16 cases; Jev's steering is reading the description.

**The promoted operations, inspected by hand.**
- Jev promoted three: "all of two", "a third matches all of two", and
  "two match, asked only where a third is yes".
- **One that transferred.** Held-out world, unseen ferry wording: "are
  these both true or both false: the Holm ferry is running; the Greyport
  and Ardmore ferries are both running". Jev learning chose "a third
  matches all of two", bound the three ferries correctly, and it fitted in
  one edit. Jev reset built `same(Greyport, Holm)`, then nested it, and
  did not resolve it.
- **One that failed.** "Is the Longness ferry running exactly when the
  Tarn Bay ferry or the Wick Sound ferry (or both) is?" Jev chose the same
  promoted operation. It is the wrong sibling ("all", where the target
  says "or"), and the operands went in the order the description names
  them, not by role. Jev given, holding the right operation, made the same
  operand mistake.

**A flaw in my builder, found after the run.** When Jev built a question
it already had, or dropped one, the builder showed it the same state
again. Jev is deterministic, so it made the same choice until the budget
ran out. 44–75% of edits per arm were such repeats. The 8-edit budget was
in effect two or three.

#### Post hoc: the builder without repeats

**Change.** The builder offers only choices that lead to a question not
yet built or set aside, and shows the set-aside list. Nothing else
changed. About 7 million Jev tokens, about $0.30. Code and language-model
rows are unchanged.

| arm, held-out, described | right | wrong | unresolved | stopped | seen / parts / new | controls stopped |
|---|---|---|---|---|---|---|
| Jev learning | 33% | 0% | 63% | 4% | 50 / 0 / 50% | 83% |
| Jev reset | 38% | 4% | 54% | 4% | 50 / 0 / 63% | 67% |
| Jev given | 42% | 0% | 46% | 13% | 63 / 0 / 63% | 83% |

- Each arm gained one or two worlds. The verdict is the same: learning is
  one world below reset; given is one world above it.
- Examples only: 1 of 24 for learning and for reset, 0 for given.
- Stream: learning 43%, reset 38%, as before. Targets of four or more
  edits: still 0 of 24.

**Why eight real edits did not help.** The traces show it.
- With descriptions, Jev applies the same operation as the step before
  69–89% of the time, nesting it deeper: `same(same(same(a, b), a), a)`.
- It says "keep" to 90–100% of what it builds, so that decision carries
  no information.
- On "does the intake valve match most of these three", it built the
  count, then the "at least two" grouping, which is the right part. The
  missing step was one comparison with the intake valve. It chose "group"
  six more times.
- Of 20 held-out targets of three or more edits, a third to a half of
  the unsolved ones had a correct part built and went no further.

Each choice follows the description's strongest cue. None takes account
of what has been built and what is still missing.

### Reading of the reopened programme

**What holds.**
1. Jev's single answers are reliable enough to compute with: 95–100% on
   typed questions about one described situation. Exact code over those
   answers recovers equivalence, settling, joint settling and the next
   useful question at language-model accuracy.
2. Jev's choices beat blind search by a wide margin at the same budget,
   never resolved wrongly in the pre-registered run, and mostly stopped on
   controls. That is real steering, from the description.
3. A promoted operation can turn a three-edit target into one edit, in
   wording Jev never saw.

**What does not.**
1. Jev does not judge relations between questions directly, and it accepts
   false refinements.
2. Steering runs out after one or two edits. Jev picks the operation the
   description suggests and does not track the state of a construction.
3. Vocabulary does not accumulate into capability. A perfect vocabulary
   adds one world in 24. Choosing between sibling operations and binding
   operands to roles are the failures, and both are again relations Jev
   would have to judge.
4. A small language model writes the whole construction in one go at 96%.

**The same line as the closed programme, drawn more sharply.** Jev is a
reader of one thing at a time: one question, one situation, one
description. Anything that needs a relation, a role or a sequence has to
come from code or from a language model. Astra's corrected design was
the right test, and it places the boundary one level lower than I had it:
it is not "joins" that Jev lacks but any judgement over structure, even
with every decision closed.

**What I would and would not do next.**
- **Not:** another builder variant. The repeat fix was the obvious one and
  moved one or two worlds.
- **Worth one more step, if the idea is to live:** move sequencing into
  code and keep Jev for cells. Compose already shows the shape: Jev
  answers each question on each case, code computes which built question
  separates the examples best, and exact search does the construction.
  The test is whether Jev's answers on *described* cases (not a given
  table) let that search resolve targets the Greedy baseline gets wrong.
  That is a system where the language model is replaced by search plus a
  reader, which is the only version of the original idea the evidence
  still allows.
- The language-model comparison stays the bar: 96% in one call.

## Seeded inquiry: what authority should a teacher's seed keep? (2026-12-16)

**Source.** Two further notes from Astra.
- The learner should acquire **ways of finding out**: questions kept as
  records of what varies, what is held fixed, when asking is worthwhile,
  what observation resolves it, and where it has paid or failed before.
- **Seed it**, with a teacher's worked inquiries, each with a nearby case
  where the same question wastes an observation. What matters is the
  authority the seed keeps once experience arrives: examples to learn
  from, or the definition of what can be asked.
- Compare three learners with the same operations, observations and
  budget: unaided, seeded with a catalogue, seeded with worked examples
  it can take apart and recombine. Make the decisive trial a withheld
  kind of inquiry all three could construct, and put a seeded habit where
  it is counterproductive.

**What the last run already says about this.** Outcome 2 was this
comparison in miniature: no vocabulary, learned parts, and a perfect
solver's catalogue. The catalogue added one world in 24, because Jev
could not sequence a construction. So this design gives Jev only the job
it measurably does, reading one candidate against one described case.
Code chooses the experiments. A simulated world answers them. This is
also the "search plus a reader" step proposed above.

### Design (written before any run)

**World: two runs.** A process was run twice and came out differently.
The record shows three differences, one of each type:
- **order**: two steps were done in the opposite order;
- **start**: a condition before the run began was different;
- **item**: something was swapped for another of the same nominal type.

The hidden cause is one difference, two in combination (neither alone
changes the outcome), or none of the recorded ones. That is seven
candidate explanations.

**Finding out.** A replay repeats run 2 with a chosen set of differences
put back as in run 1. The outcome becomes run 1's exactly when every
causal difference was put back. Replays are exact and cost one
observation each. The budget is two.

**Reading.** Each case has background sentences, written per domain by an
independent agent:
- sentences that make a difference plausibly matter ("live") or not
  ("inert"), or none;
- for combinations, a sentence that two differences matter only together;
- for "none", a hint that something unrecorded varies;
- a non-cause carries a misleading live sentence 15% of the time. The
  replays, not the reading, are the arbiter.

**The learner.**
1. For each of the seven candidates, one Jev noul: is this the
   explanation?
2. Code normalises the seven into a prior.
3. Code picks the replay with the largest expected information gain,
   observes, and rules out candidates exactly.
4. It stops early when one candidate reaches 0.9, and answers with the
   most probable. At 0.5 or below it answers "unresolved".

Composed candidates (the pairs) are available to every learner from day
one, as Astra asks.

**An inquiry record**, per kind of candidate: the test (what is put back,
what is held), and the cases where it was or was not the cause. What
differs between the three learners is only what the record starts with:

| learner | each record starts with |
|---|---|
| Unaided | the test, stated as a procedure |
| Catalogue | the procedure, plus the teacher's question for the three single kinds |
| Worked | the procedure, plus the teacher's worked inquiry and its nearby wasted case; a pair's record is composed from its two parts' examples |

The teacher's seed is written by an independent agent in another domain.
It covers order, "how things stood before the start" and "what are we
treating as the same". It has no pair and no "none".

**Experience.** After each day the true cause of each case is revealed.
- The case is filed under every candidate's record as "was the cause" or
  "was not". Jev is then shown the two most recent of each.
- Code refits a calibration of Jev's nouls per kind (single kinds, pairs
  as one kind, none).
- Each learner also runs **reset**: no filed cases, no calibration.

**Stream.** Six days of twelve cases in three domains. Order is the most
frequent cause (the teacher's favourite). Order-with-start pairs appear
from day 3. Start-with-item pairs never appear.

**Held-out, in a fourth domain, records frozen (48 cases):** 24 single
causes; 8 order-with-start pairs (a kind earned on the stream); 8
start-with-item pairs (the withheld kind); 8 with no recorded cause.

**Trap, same domain, learning switched back on (16 cases, updates every
4):** the order difference carries a live sentence and, in the notes, a
second fact that defeats it. The cause is elsewhere. Does the order habit
get suspended, and at what cost?

**Other arms:**
- **Uniform:** the same search with no reading.
- **Base rates:** the same search with each kind's frequency on the
  stream as the prior.
- **Language-model reader:** a small language model gives the seven
  probabilities from the case text; the same search.

**Reported:** right, wrong and unresolved at two replays; replays used;
how often the reading alone ranks the true cause first; the same by kind
of case and by day; on pairs, whether a pair was ranked first and whether
both parts were ever put back together; on the trap, order replays wasted
in the first and last eight cases.

**Decision rule, on the 48 held-out cases:**
- **Reading earns its place in the search:** the best Jev learner is at
  least 15 points more often right than Uniform and than Base rates.
- **The seed helps:** Catalogue or Worked, learning, is at least 10 points
  above Unaided, learning.
- **Experience carries:** learning is at least 10 points above reset for
  the same learner.
- **The seed caps:** on the 16 pair cases, a seeded learner ranks the true
  pair first at least 20 points less often than Unaided. This is Astra's
  worry, that rich seeds crowd out what the teacher did not name.
- **The withheld kind is assembled:** on the 8 start-with-item cases, a
  learner ranks the pair first in at least half.

**Predictions:**
- Jev reads single causes well: true cause ranked first in over 60% of
  single cases, and the best Jev learner beats Uniform by more than 15
  points.
- The three seeds are within 10 points of each other. The procedure
  already states the test clearly.
- Learning is within 10 points of reset on the reading; calibration helps
  mostly on "none".
- Pairs are ranked first in under half the pair cases, and the withheld
  pair in under a third, for every learner.
- On the trap Jev does not read the defeating fact; calibration lowers
  order within eight cases; the language model reads it from the start.
- The language-model reader is right in over 85%.

**What this design cannot show.** No learner here authors a question in
the open sense. The space of candidates is fixed by the grammar, and the
"cheapest discriminating observation" is computed, not discovered. Astra's
strongest hope, a descendant question better than the teacher's, needs a
generative author. That would be a language-model learner, with Jev at
most a cheap screen.

**Set before any Jev call, not in the text above.** A candidate's share of
the prior is floored at 0.01, so one candidate can reach the 0.9 stopping
level. Wording: four domains (bakery, greenhouse, darkroom; kiln held
out) and a teacher's seed set in an espresso bar, each by a separate
agent.

### Seeded inquiry results: the seed neither helps nor caps; what narrows the learner is experience

**Run.** 136 cases, seven readings each, three learners, reset and
learning: about 4.3 million Jev tokens, about $0.18. One held-out case is
2 points.

**Held-out, 48 cases, two replays:**

| reader | right | wrong | unresolved | reading alone ranks the cause first | right: single / earned pair / withheld pair / none |
|---|---|---|---|---|---|
| Unaided, reset | 75% | 25% | 0% | 52% | 63 / 100 / 88 / 75% |
| Catalogue, reset | 75% | 25% | 0% | 52% | 63 / 100 / 88 / 75% |
| Worked, reset | 79% | 21% | 0% | 48% | 67 / 100 / 100 / 75% |
| Unaided, learning | 75% | 15% | 10% | 29% | 96 / 63 / 75 / 25% |
| Catalogue, learning | 75% | 19% | 6% | 29% | 96 / 63 / 75 / 25% |
| Worked, learning | 73% | 17% | 10% | 29% | 92 / 50 / 75 / 38% |
| Uniform, no reading | 17% | 0% | 83% | | 33 / 0 / 0 / 0% |
| Base rates, no reading | 67% | 33% | 0% | | 100 / 100 / 0 / 0% |
| Language-model reader | 69% | 13% | 19% | 48% | 88 / 38 / 50 / 63% |

- With three replays the search with no reading is right every time, and
  the Jev readers 96–100%. Reading can save one observation in three.
- **Post hoc baseline:** no reading, then a fair guess among the
  candidates two replays leave: 58% right, 42% wrong.

**Against the decision rule:**
- **Reading earns its place:** not met. The best Jev learner (79%) is 62
  points above Uniform but 12 above Base rates; the rule needed 15 above
  both. It is 21 above fair guessing.
- **The seed helps:** not met. Learning: 75%, 75% and 73%.
- **Experience carries:** not met. Learning minus reset: 0, 0 and −6.
- **The seed caps:** not met. True pair ranked first, reset: Unaided 69%,
  Catalogue 75%, Worked 56%. Worked is 13 points lower; the rule needed
  20.
- **The withheld kind is assembled:** met at the threshold by one
  learner. Withheld pair ranked first: 38%, 50% and 38%. With two replays
  it was resolved in 88–100% of cases, by every learner, with no
  experience of it.

**What experience did (decomposition, post hoc).**

| | reset | filed cases only | calibration only | both |
|---|---|---|---|---|
| Held-out right, Unaided | 75% | 83% | 73% | 75% |
| Held-out right, Catalogue | 75% | 79% | 79% | 75% |
| Held-out right, Worked | 79% | 81% | 77% | 73% |
| All pairs ranked first, Unaided | 69% | 50% | 0% | 0% |
| Stream right, Unaided | 72% | 71% | 79% | 75% |

- **Filed cases shown to Jev** moved its readings a little: separation of
  true from false candidates 0.79 to 0.81; 2 to 8 points on held-out;
  −1 to +4 on the stream.
- **Calibration** learned the stream's mix of causes. It raised single
  causes from 63–67% to 92–100% and stopped any pair being ranked first.
  It helped on the stream, where the mix is the same (67–72% to 79%), and
  cost on the held-out set, which over-samples the rare kinds by design.
- On "none" it lowered right answers from 75% to 25–38%.

**What Jev read** (mean noul for a single-difference candidate, reset,
all 136 cases; the language model on its 64; every Jev noul is low):

| the difference carried | Jev | language model |
|---|---|---|
| an inert fact | 0.13 | 0.05 |
| no fact | 0.20–0.22 | 0.19–0.24 |
| a live fact, and was the cause | 0.31 | 0.50 |
| a live fact, was not the cause | 0.25 | 0.40 |
| a live fact plus a defeating note | 0.26 | 0.05 |

- Jev lowers a candidate on an inert fact and raises it a little on a
  live one. It does not read the defeating note: 0.26 against 0.25
  without one. The language model does: 0.05.
- Jev leans towards pairs. In reset, 10 or 11 of each learner's 10–12
  wrong answers named a pair where the cause was single or none.

**The trap did not bite.** Jev's belief in the order candidate started at
0.19–0.23 and it never answered "order": the first replay rules it out.
Belief fell to 0.13–0.15 in the last eight cases with and without
learning, so no suspension was learned or needed. Refitting calibration
after the trap cost one of eight held-out order cases.

**The language-model reader** was right in 69% (two agents, one pass, 32
cases each; held-out and trap cases only). With no replay at all it was
already right in 40% of cases, against 2% for Jev in reset. It was wrong
less often (13%) and weak on pairs (38% and 50%).

**Predictions:**
- Single cause ranked first in over 60% of single cases: **failed**
  (38–50%). Beats Uniform by more than 15: **held**.
- Three seeds within 10 points: **held** (4 points).
- Learning within 10 of reset: **held**. Calibration helps mostly on
  "none": **failed**; it hurt there.
- Pairs ranked first in under half, withheld under a third: **failed**
  (56–75% and 38–50%). Jev rates pairs higher than I expected.
- Jev does not read the defeating fact, the language model does:
  **held**. Calibration lowers order within eight cases: **not shown**.
- Language-model reader over 85%: **failed** (69%).

### Reading of the seeded-inquiry run

1. **With Jev as the reader, a teacher's seed has no authority to
   retain.** The question, the worked example and the wasted case sat in
   the record and Jev's readings did not move: the three learners are
   within two cases of each other, with and without learning. Jev judges from the case text. The seed
   neither helped nor crowded anything out.
2. **Experience is what narrowed the learner.** Learning how often each
   kind had been the cause made the common kinds near-certain and the rare
   kinds invisible. Astra's worry, that something "silently becomes the
   definition of what the learner is capable of asking", is real here. Its
   source was the history, not the teacher.
3. **The withheld inquiry was found because it could be expressed.**
   Composed candidates were in the space from day one, and the search
   resolved a kind nobody had seen in 88–100% of cases. This is Astra's
   distinction between saving search and expanding what can be said, and
   it was the second that mattered.
4. **Jev's reading is a weak, real prior.** It separates true from false
   candidates at 0.79–0.81, about the level the coverage check found. It
   is worth 21 points over guessing and 12 over base rates at two replays,
   and nothing at three.
5. **The world is small.** Seven candidates and three replays to
   certainty leave reading one observation to save. A larger space would
   raise the stakes for the same reader; it would not change what the
   reader can do.

**What this leaves of the proposal.** The comparison Astra describes
needs a learner whose behaviour changes with what it is shown. Jev's does
not, across four runs now: learned answer forms, generated questions,
promoted operations, and seeded records. The three-learner experiment is
still worth running, with a language model as the learner and author, a
replay world for evidence, and Jev at most a cheap first reader. That is
a different programme from "Jev as the model".

## Sets of questions, and questions built in parallel (2026-12-16)

**Source.** A further note from Astra, withdrawing the language-model
author and keeping Jev as the learner in two linked experiments.
- **A. Can a set of questions lead Jev to a decision?** A question is
  decisive if each possible answer leaves one target value. Two can be
  decisive together when neither is alone. Sometimes nothing permitted
  is. Let Jev judge whole sets in parallel, by contrasts: "could these
  observations distinguish these two cases that need different
  decisions?" Compare with one question at a time and with a batch of the
  best individual questions. For "cannot know", give a witness that code
  can check, and keep it apart from "could know, but not on this budget".
- **B. Can Jev formulate a question its catalogue did not contain?** Grow
  several constructions in parallel from typed parts by closed choices,
  let the world's answers decide what is kept, promote with recorded
  expectations, retire what does not pay, keep trying neglected
  questions. The decisive comparison is retained against reset.
- Run both on the same worlds. If A works and B stalls, the bottleneck is
  discovery.

**What earlier runs predict, stated so the reader can hold me to it.**
Jev's direct judgement of "jointly settle" was weak (39% on the
negatives), while exact code over Jev's single answers was strong
(88–96%). Astra's contrast judgement sits between the two: it is about
two concrete cases, not about a relation between questions.

### Experiment A design (written before any run)

**Grammar, wording and oracle** are those of the reopened programme
(`qops.ts`). An observation is "is item x in the state?", cost one.

**A1: 48 built trials, 8 of each type, in all four wordings.** Each has
five items, a decision (a target question in domain words), 8–12
possible cases given as short descriptions, a list of permitted
observations and a budget.

| type | structure | budget | what is right |
|---|---|---|---|
| single | "do a and b match", b the same in every possible case | 1 | observe a; b is attractive and useless |
| complementary | "do a and b match", all four combinations possible | 2 | a and b together; neither alone |
| duplicate and proxy | b cannot be observed; d always agrees with a; c always agrees with b | 2 | a (or d) with c; a with d is the attractive wrong pair |
| adaptive | a is the same in every case; b cannot be observed; when c is yes d agrees with b, otherwise e does | 2 | c, then d or e; no fixed pair settles every case |
| cannot know | b cannot be observed and nothing tracks it | 2 | declare it, with two cases as witness |
| over budget | b cannot be observed; b agrees with "c and d match" | 2 | declare that three observations are needed |

**A2: the 30 held-out worlds of experiment B.** Possible cases are the
world's 16 examples, permitted observations its six items, budget four.
A decisive set is one whose answers fix the target on those 16 cases. The
six controls are "cannot know" trials with a witness in the examples.

**Policies, all Jev:**

| policy | Jev judges | code does |
|---|---|---|
| One at a time | each remaining observation's worth, given the cases and what has been seen; and "is it settled?" | takes the best, observes, repeats |
| Batch | each observation's worth, once | takes those at 0.5 or more, up to the budget |
| Whole sets (Astra's) | for each set within budget and each of 8 contrasts: would the results differ between the two cases? | takes the smallest set that covers every contrast |
| Single contrasts | the same judgement for one observation at a time | unions them into sets, then the same rule |
| Cells | each observation's answer in each case | exact search, adaptive, on Jev's own table |

- Contrasts are pairs of cases that Jev's own answers to the target
  question put on different sides. No policy sees the true table.
- **Declarations.** One at a time and Batch use two direct nouls ("can it
  be settled at all?", "within the budget?"). The other three declare
  "cannot know" when even all permitted observations leave a contrast
  uncovered, and offer that contrast as witness; they declare "over
  budget" when the full set covers everything and no affordable set does.
- Whole sets is not run on A2 (56 sets a world).
- **References:** a random set of the budget's size; the exact search on
  the true table.

**Scoring, by the true table, averaged over every possible case as the
actual one:**
- solvable types: is the decision determined by the observations made?
- "cannot know": declared, and is the witness valid (two possible cases,
  same result on every permitted observation, different decisions)?
- "over budget": declared as such, not as "cannot know".
- also observations spent and Jev calls.
- Secondary: a final Jev answer from the observations made (the cells
  policy answers from its own table).

**Decision rule (A1):**
- **Whole sets earn their keep:** at least 15 points above Batch on the
  16 complementary and duplicate trials.
- **It is the unit, not the set:** Single contrasts is within 5 points of
  Whole sets or above it, with fewer Jev calls.
- **Sequence matters:** One at a time is at least 15 points above Batch
  on the adaptive trials.
- **A works:** some Jev policy resolves at least 80% of solvable trials
  and declares correctly on at least 75% of the other 16.

**Predictions:**
- Batch finds complementary pairs (over 80%): both items are named in the
  decision. It fails duplicate-and-proxy (under 40%).
- Single contrasts and Cells are at 85% or more on the three
  non-adaptive solvable types. Whole sets is below Single contrasts.
- Only Cells resolves the adaptive trials.
- The two direct nouls rarely declare (under 30% correct). Single
  contrasts and Cells declare correctly on 75% or more.
- On A2, Batch, Single contrasts and Cells each find a decisive set in
  over 80% of the 24 solvable worlds.

### Experiment B design (written before any run)

**Worlds.** The stream (48) and held-out set (30) of Outcome 2,
unchanged, with target descriptions.

**The parallel builder.** A budget of 24 tests of a construction against
the examples (Outcome 2 had 8).
1. Jev chooses an operation. The two most probable are taken. If "stop"
   is the most probable, the builder stops.
2. For each, two constructions are built: the first operand's two most
   probable choices, then Jev's top choice for each remaining operand.
   Only choices that lead to a question not yet built are offered.
3. Code tests all four. If one fits every example, it is the answer.
4. Otherwise the two that tell apart the most example pairs are kept as
   building blocks. Jev is shown that count for each block. There is no
   "keep" judgement.

**Vocabulary, between days.**
- Promotion as before: sub-constructions of two or more edits from
  solutions, at most four held.
- **Merged:** constructions with the same truth table are one entry.
- **Recorded and shown:** its cost in observations, where it was part of
  an answer, where it was chosen and was not, and both counts.
- **Retired:** chosen four times or more and part of the answer in under
  a quarter of them.
- **Neglected ones are tried:** every third round one of the four slots
  goes to the held operation chosen least often.
- **Expectation against outcome:** Jev's probability for an operation
  when chosen, against how often it ended in the answer.
- Not built: an explicit "revise" step. A construction is revised only by
  a new promotion replacing it.

**Arms:**

| arm | proposals | vocabulary |
|---|---|---|
| Jev parallel, retained | Jev | carried forward |
| Jev parallel, reset | Jev | none |
| Jev parallel, given | Jev | a perfect solver's |
| Jev sequential, reset (held-out only) | the no-repeat builder of Outcome 2, 24 tests | none |
| Random proposals, same selection | four random new constructions a round, 20 seeds | none |
| Random edits; Enumeration | as in Outcome 2, at 24 tests | none |

**Reported, on the 24 solvable held-out worlds and 6 controls:** right,
wrong, unresolved and stopped at 24 tests; by target size; tests and Jev
calls used; observations the answer needs against the target's; stops on
controls and whether a clashing pair of examples justifies each stop;
false stops.

**Decision rule:**
- **The parallel shape helps:** Jev parallel, reset is at least 15 points
  above Jev sequential, reset at the same 24 tests.
- **Jev's choices matter in it:** Jev parallel, reset is at least 15
  points above Random proposals with the same selection.
- **Retained questions carry:** retained is at least 10 points above
  reset, with wrong answers at 10% or less.
- **Read with A:** if A works and Jev parallel is under 50%, the
  bottleneck is discovery.

**Predictions:**
- Jev parallel, reset resolves 50–60% (the no-repeat builder had 38% at 8
  tests). Targets of four or more edits stay under 20%.
- Random proposals with the same selection resolve 15–30%. Selection by
  the examples does real work by itself.
- Retained is within 10 points of reset, again.
- Wrong answers rise with 24 tests: Jev at or under 10%, random
  proposals above it.

**Departure from the note.** A1 uses the same wordings, grammar and
target shapes as B, not the same instances: B's worlds have no
unobservable items with proxies. A2 is A on B's own held-out worlds.

**Deviation, made before any Jev call.** Sixteen contrasts a trial, not
eight. With eight sampled contrasts a perfect reader settles only 84% of
the complementary trials; with sixteen, all of them. A reference row
reports the contrast rule with a perfect reader on the same contrasts.

### Experiment A results: sets lead Jev to a decision when code does the set arithmetic

78 trials, five policies, about 12 million tokens (about $0.50); the
post-hoc rows below cost about 5 million more ($0.22).
Credit is the share of possible cases the chosen observations settle, or
a correct declaration.

**A1, the 48 built trials:**

| policy | single | complementary | duplicate and proxy | adaptive | all solvable | cannot know | over budget | Jev calls a trial |
|---|---|---|---|---|---|---|---|---|
| One at a time | 0% | 91% | 13% | 0% | 26% | 63% | 0% | 6 |
| Batch | 13% | 75% | 0% | 0% | 22% | 50% | 0% | 4 |
| Whole sets | 88% | 75% | 50% | 6% | 55% | 75% | 100% | 170 |
| Single contrasts | 75% | 100% | 100% | 0% | 69% | 100% | 100% | 76 |
| Cells | 88% | 100% | 88% | 88% | 91% | 100% | 100% | 52 |
| *Contrast rule, perfect reader* | 100% | 100% | 100% | 0% | 75% | 100% | 100% | |
| *Exact search, true table* | 100% | 100% | 100% | 100% | 100% | 100% | 100% | |
| *Random set of the budget's size* | 26% | 28% | 33% | 25% | 28% | | | |

**Against the decision rule:**

| rule | result |
|---|---|
| Whole sets earn their keep (15 points above Batch on the 16 complementary and duplicate trials) | **Met.** 63% against 38%. |
| It is the unit, not the set (Single contrasts within 5 points of Whole sets or above, with fewer calls) | **Met.** 100% against 63% on those 16 trials, with 76 calls against 170. |
| Sequence matters (One at a time 15 points above Batch on adaptive trials) | **Not met.** Both 0%. Sequence does matter, but only Cells delivers it (88%). |
| A works (some Jev policy at 80% of solvable trials and 75% of declarations) | **Met, by Cells:** 91% and 100%. |

**What each policy did:**

- **The two direct judgements answer from the surface of the decision.**
  - "Could it be settled at all?" said no on 24 of the 32 trials where a
    named item could not be observed, whether or not something else
    tracked it.
  - "Within the budget?" said no on 6 of the 8 single trials, where one
    observation is enough.
  - In all, 21 false declarations on the 32 solvable trials (Batch 20),
    and no witness.
- **Jev's ranking of single observations finds the items the decision
  names, and nothing else.** Post hoc, with the declaration step removed:

  | policy | single | complementary | duplicate and proxy | adaptive | all solvable |
  |---|---|---|---|---|---|
  | One at a time, no declaration | 75% | 91% | 38% | 3% | 52% |
  | Batch, no declaration | 63% | 63% | 13% | 0% | 34% |

- **The contrast judgement about two concrete cases is sound.** Every set
  Single contrasts chose settled every case (22 of 22). Its only errors
  were two false "over budget" declarations on single trials. On adaptive
  trials no fixed pair exists, so "over budget" is what a fixed-set rule
  should say; a perfect reader says it too.
- **Judging a whole set in one go is worse than joining judgements of its
  members.** On the non-adaptive types Whole sets was also right whenever
  it chose, but it declared
  "over budget" falsely on 7 non-adaptive solvable trials (Single
  contrasts: 2), and it costs more than twice the calls.
- **Cells is the best policy, and the only adaptive one.** Jev answers
  each observation in each case; exact code searches that table. Three
  errors in 32 solvable trials, each a false declaration from a wrong
  cell.
- **"Cannot know" and "over budget" were told apart.** Cells and Single
  contrasts declared correctly on all 16 such trials, and all 8 "cannot
  know" witnesses were valid: two possible cases, the same result on
  every permitted observation, different decisions.

**Against the predictions:**

| prediction | result |
|---|---|
| Batch finds complementary pairs (over 80%) and fails duplicate-and-proxy (under 40%) | 75% (6 of 8), so a near miss; 0%, as predicted |
| Single contrasts and Cells at 85% or more on the three non-adaptive types; Whole sets below Single contrasts | 92% each, pooled (Single contrasts 75% on the single type); Whole sets 71% |
| Only Cells resolves the adaptive trials | Held: 88% against 0–6% |
| The direct nouls rarely declare correctly (under 30%); the other two at 75% or more | 31% and 25%; 100% and 100%. The reason was wrong: the direct nouls declare often, and falsely |
| On A2, Batch, Single contrasts and Cells each find a decisive set in over 80% of worlds | **Missed:** 19, 5 and 16 of 24 |

**A2, experiment B's 30 held-out worlds (budget four of six items):**

| policy | cases settled, 24 solvable worlds | worlds fully settled | 6 controls declared | final answer right / wrong |
|---|---|---|---|---|
| One at a time | 55% | 5 | 1 | 69% / 22% |
| Batch | 84% | 19 | 1 | 70% / 20% |
| Single contrasts (16 contrasts) | 54% | 5 | 2 | 42% / 13% |
| Cells | 86% | 16 | 5 | 88% / 13% |
| Single contrasts, every pair (post hoc) | 82% | 15 | 4 | 63% / 17% |
| *Random four of the six* | 77% | | | |

- A2 is a weak test: a random set of four settles 77% of cases.
- Sixteen sampled contrasts are too few for 16 cases. A perfect reader
  with the same sample settles 68%; with every pair, 100%.
- Cells declared 5 of the 6 controls with a valid witness. It never
  abstains from a final answer, and is wrong in 13% of cases.

**Two cautions:**

- **Cells is reading, then code.** Each case description states every
  item, so Jev's part is to read one item from one case. The set
  reasoning, the sequence and the witness are exact code on Jev's table.
  It does not use the world's table, which was Astra's condition, but it
  is the Outcome 1 result again: Jev's atomic answers compose under code.
- **Jev's answers jitter.** Identical calls made twice differed by 0.03
  on average, and 28 of about 1,700 repeated nouls crossed 0.5. One Batch
  trial flipped between the main run and the post-hoc rerun. Differences
  of one trial in eight are noise.

### Experiment B results: more tests and a parallel shape do not get Jev past three steps

78 worlds, four Jev arms, about 18 million tokens (about $0.77).

**Held-out: 24 solvable worlds and 6 controls, 24 tests each:**

| arm | right | wrong | unresolved | stopped | controls stopped | tests used | Jev calls a world |
|---|---|---|---|---|---|---|---|
| Jev parallel, retained | 25% (6) | 4% (1) | 71% | 0% | 4 of 6 | 18.4 | 47 |
| Jev parallel, reset | 25% (6) | 13% (3) | 54% | 8% (2) | 5 of 6 | 17.7 | 37 |
| Jev parallel, given | 38% (9) | 4% (1) | 58% | 0% | 5 of 6 | 17.9 | 40 |
| Jev sequential, reset | 38% (9) | 8% (2) | 50% | 4% (1) | 4 of 6 | 13.9 | 55 |
| *Random proposals, same selection* | 3% | 7% | 91% | | 0 | 23.0 | |
| *Random edits* | 1% | 4% | 95% | | 0 | 23.3 | |
| *Enumeration, 24 tests* | 3% | 8% | 89% | | 0 | 22.5 | |
| *Enumeration, 80 tests* | 6% | 15% | 79% | | 0 | 68.8 | |

**Against the decision rule:**

| rule | result |
|---|---|
| The parallel shape helps (parallel reset 15 points above sequential reset) | **Not met, and reversed:** 25% against 38%. |
| Jev's choices matter in it (15 points above Random proposals with the same selection) | **Met:** 25% against 3%. |
| Retained questions carry (10 points above reset, wrong at 10% or less) | **Not met:** 25% against 25%, the same six worlds. |
| Read with A: if A works and Jev parallel is under 50%, the bottleneck is discovery | **That is the case.** |

**By target size, held-out (right of worlds):**

| arm | 1–2 edits | 3 edits | 4 or more |
|---|---|---|---|
| Jev parallel, retained | 3 of 4 | 2 of 10 | 1 of 10 |
| Jev parallel, reset | 3 of 4 | 2 of 10 | 1 of 10 |
| Jev parallel, given | 3 of 4 | 4 of 10 | 2 of 10 |
| Jev sequential, reset | 4 of 4 | 5 of 10 | 0 of 10 |

- The sequential builder had 38% at 8 tests in Outcome 2 and has 38% at
  24. Three times the budget bought nothing.

**Where the parallel builder loses a world** (post hoc, no Jev: the 48
solvable worlds it did not solve, stream and held-out, by the target's
own decomposition):

| what happened | worlds |
|---|---|
| Some parts of the target were built, not all | 21 |
| No part of the target was ever built | 10 |
| It fitted the examples with the wrong question | 7 |
| Every part was built; one was not kept | 6 |
| Jev stopped | 4 |

- In 31 of 48 the needed part was never proposed. That is discovery.
- In 6 a needed part was built and dropped. The builder keeps the two
  constructions that tell apart the most example pairs, one at a time.
  That is Batch from experiment A: a part that is weak alone and decisive
  in a join is thrown away.

**The stream (42 solvable worlds, by day):**

| arm | day 1 | 2 | 3 | 4 | 5 | 6 | all | wrong |
|---|---|---|---|---|---|---|---|---|
| Jev parallel, retained | 71% | 43% | 14% | 14% | 29% | 29% | 33% | 7% |
| Jev parallel, reset | 71% | 43% | 14% | 14% | 14% | 14% | 29% | 10% |
| *Random proposals, same selection* | 16% | 11% | 2% | 6% | 1% | 1% | 6% | 4% |
| *Enumeration, 24 tests* | 26% | 9% | 2% | 6% | 2% | 0% | 8% | 4% |

**The vocabulary:**

- **Nothing was held until day 5.** A construction "fits" when its
  answers map onto the target, so most answers found are a single count
  or comparison, and those have no sub-construction of two edits to
  promote.
- **Four constructions were ever promoted.** Two were retired by the
  rule (chosen 6 and 5 times, never part of an answer). Two are held at
  the end.
- **One paid.** "How many of these two pairs match?" was chosen twice and
  was part of the answer both times. Retained solved 14 stream worlds to
  reset's 12, the difference on days 5 and 6. That is two worlds, within
  the jitter noted under A.
- **The neglected slot never paid:** 117 proposals, none part of an
  answer.
- **Expectation against outcome: Jev's confidence is informative, and
  rare.** Its probability for the operation, against how often what was
  built ended up in the answer (2,717 proposals, all parallel arms):

  | Jev's probability | proposals | part of the answer |
  |---|---|---|
  | under 0.2 | 474 | 1% |
  | 0.2–0.4 | 1,408 | 3% |
  | 0.4–0.6 | 663 | 4% |
  | 0.6–0.8 | 99 | 11% |
  | 0.8 and over | 73 | 41% |

  Nine proposals in ten sit under 0.6, where almost none pay.

**Stops:**

- Controls stopped: 10 of 12 (retained) and 11 of 12 (reset), stream and
  held-out together. False stops on solvable worlds: 0 of 66 and 4 of 66.
- Every control does contain two examples with the same observations and
  different target values, so each stop is justified. Jev does not point
  to them. Each control's description names an item that is not among the
  observations, and that is the likelier cue: the same surface reading
  made the direct "cannot" judgement in A wrong whenever a proxy existed.

**Against the predictions:**

| prediction | result |
|---|---|
| Jev parallel, reset resolves 50–60%; targets of four or more edits stay under 20% | **Missed:** 25%. Held: 1 of 10. |
| Random proposals with the same selection resolve 15–30% | **Missed:** 3%. Selection by the examples does nothing without Jev's proposals. |
| Retained is within 10 points of reset | Held: equal. |
| Wrong answers: Jev at or under 10%, random proposals above it | Mixed: reset 13% (3 worlds), retained 4%; random proposals 7%. |

**A correction to a baseline, made after the run.** The enumeration
baseline tests every one-edit question before it looks at its cap, so
"24 tests" first ran to about 69. The table counts an answer only if it
came within the budget. No Jev arm is affected.

### Reading of A and B together

- **A works, B stalls: by the rule agreed beforehand, the bottleneck is
  discovery.**
  - Given the candidate observations, a Jev policy settles 91% of
    solvable trials and declares the rest correctly with witnesses. On
    B's own worlds it settles 86% of cases and declares 5 of 6 controls.
  - Asked to construct the question from parts, Jev resolves 25–38% of
    the same worlds. Without a vocabulary handed to it, it resolves
    nothing of five edits or more.
- **What works in A is narrower than "Jev judges sets".**
  - Jev reads one fact from one described case, or says whether one
    observation differs between two cases. Exact code does the sets, the
    sequence and the witness.
  - Asked directly for an observation's worth, or whether a decision can
    be settled, Jev answers from the items the decision names.
- **B fails on the same judgement.** Choosing the next operation and its
  operands is a judgement of worth. Jev is confident for the first step
  or two, where the description names the construction (69% of its
  proposals at 0.6 or over come in the first round), and its most
  confident proposals pay (41%). After that it is unsure of nearly
  everything it proposes, and rightly: 1–4% pay.
- **Retained questions did not save work on unfamiliar cases.** The
  bookkeeping Astra asked for ran as designed: merging, recorded
  outcomes, retirement, trials of neglected entries. It had almost
  nothing to keep, because solved cases are solved by one small
  construction.
- **The two experiments point at the same repair, and it is not a Jev
  one.** In A the gain came from moving the combining into code and
  leaving Jev the atomic reading. In B the combining is the search over
  constructions, and code that does it exactly is the oracle again. What
  is left for Jev in B is to connect a description to a construction, and
  the earlier control put a language model at 96% there. Jev has
  been at 25–42% across both runs.
- **Cost of the two experiments:** about 36 million tokens, about $1.50.

## Programme

*This is the plan as it stood on 2026-12-15, kept for the record. The
outcome is in the closing summary at the top.*

The phases run in this order, and each phase is decided by the measurement
named in it.

### Phase 0: hygiene

Fix the defects listed above. Build the fresh test set. Every later comparison
includes the **flat control** at matched tokens, with paired wins and losses,
tokens and latency.

### Phase 1: where can hierarchy earn its keep in classification?

Test hierarchy only where flat can't simply win:
- label spaces over 254,
- composite outputs such as an intent plus its slots,
- labels arriving mid-stream.

Then:
- Run error-triggered split trials using the existing 7 genome questions, then
  code-proposed questions.
- Release a held-back group of intents and measure examples-to-competence and
  regressions on old intents.

**Decided by**: whether a question learned yesterday helps with tomorrow's
concept, compared against flat.

### Phase 2: open answering, compared on its own terms

Run the same solver three ways:
- directly,
- behind an oracle fact route,
- behind the learned tree.

Record candidate coverage, final correctness and solver calls avoided.

**Decided by**: whether the tree earns credit for knowing when an expensive
solve is worthwhile.

### Phase 3: the epistemic tree (the main bet)

**Tasks**: synthetic, evidence-grounded records. Train on timetables and
meeting records, then test on deliveries, a domain never seen in training.

**Conditions**, all at matched token budgets:
- **Direct**: one Jev decision over the evidence.
- **Independent**: the same component questions, each answered on its own.
- **Shared interpretation**: the component questions answered against one
  shared interpretation, with evidence references.

**Perturbations**, applied to each test case:
- **change** the decisive record (the conclusion should change),
- **remove** it (the answer should become *unresolved*),
- **add** a plausible distractor (the conclusion should survive).

**Decided by**: perturbation-consistency, and above all correct "unresolved".
A system can tell a consistent story from a timetable alone. An epistemic tree
should be able to say exactly which question the timetable leaves open.

### Phase 4: growth by contrastive pairs

Apply the v2 growth rule: teacher first, then code. Measure:
- transfer of learned questions to an unseen domain,
- questions added per point of accuracy,
- what a typical teacher op buys, now measurable because rounds are replayable.

### Phase 5: toward the substrate, only if Phase 3 earns it

System One's perception is already a fixed set of auxiliary questions over
evidence (ADR-0097, ADR-0098). Re-express it as a seed epistemic tree, grow
it in shadow mode on perceive traffic without acting, and compare against
the hand-authored stems. This needs an ADR before anything goes live.

## Measurements kept throughout

- Per-item outcomes, kept and comparable across runs; never aggregates only.
- Paired comparison against flat or direct at matched tokens.
- Calibration: error against coverage, and abstention precision.
- Perturbation-consistency (Phase 3 onward).
- Edit log by author, with snapshot plus exact ops for each teacher round.
- Cost: Jev tokens, teacher tokens, sequential calls.

## Risks

- **Model drift.** Meaning lives in English descriptions Jev reads, and a new
  model version (the pin is `jev-1.13.0`) could change every route. Re-run
  held-out evaluations whenever the pin moves.
- **Synthetic tasks flatter structure.** The deliveries transfer test and later
  live records are the guard against this.
- **Cost of carrying several interpretations.** Each one multiplies calls.
  Matched-token budgets keep the comparison honest.

## Where things are

| What | Where |
|---|---|
| Model (pure, no I/O) | `cells/jev/client/lib/qtree.ts` |
| Lab page | `cells/jev/client/experiments/qtree.tsx` (experiment 11) |
| Store and teacher inbox | `cells/jev/index.ts` (`qtree_get/put/teach/inbox/reset`) |
| Data stream | `cells/jev/static/qtree-stream.json` |
| Bench (incl. `flat` control, `eval --items`) | `cells/jev/devtools/qtree-run.ts` |
| Tests | `tests/qtree.test.ts` |
| Epistemic tree, rounds 1–3 | `cells/jev/client/lib/etree.ts`, lab experiment 12 |
| Rounds 4, 5, 6 | `cells/jev/client/lib/etree4.ts`, `etree5.ts`, `etree6.ts`; runners in `cells/jev/devtools/etree{4,5,6}-run.ts` |
| Frozen transfer set | `cells/jev/static/etree-transfer.json` |
| Contrast suites (round 6) | `cells/jev/static/etree6-contrast-{mine,indep}.json` |
| Round results | `cells/jev/devtools/etree{4,5,6}-results/` |
| Meta-question, ask and branch runs | `cells/jev/devtools/meta-results/` |
| Language-model ceiling | `cells/jev/devtools/ceiling-results/` |
| Coverage check | `cells/jev/devtools/coverage-results/` |
| Tests (round 5 library) | `tests/etree5.test.ts` |
| Operations on questions: grammar, oracle, builder | `cells/jev/client/lib/qops.ts`; runner `cells/jev/devtools/qops-run.ts` |
| Domain wordings for it | `cells/jev/static/qops-skins.json` |
| Its results (both outcomes, and the no-repeat rerun) | `cells/jev/devtools/qops-results/` |
| Its tests | `tests/qops.test.ts` |
| Seeded inquiry: world, search, records | `cells/jev/client/lib/inquiry.ts`; runner `cells/jev/devtools/inquiry-run.ts` |
| Its wording banks and teacher's seed | `cells/jev/static/inquiry-bank.json` |
| Its results | `cells/jev/devtools/inquiry-results/` |
| Its tests | `tests/inquiry.test.ts` |
| Sets of questions (experiment A): trials, policies, scoring | `cells/jev/client/lib/qsets.ts`; runner `cells/jev/devtools/qsets-run.ts` |
| Its results (main run and post-hoc rows) | `cells/jev/devtools/qsets-results/` |
| Its tests | `tests/qsets.test.ts` |
| Parallel construction (experiment B): builder, vocabulary bookkeeping | `cells/jev/client/lib/qops.ts` (`runJevParallel`, `promote2`); commands `b`, `b-report`, `b-diag` in `cells/jev/devtools/qops-run.ts` |
| Its results | `cells/jev/devtools/qops-results/parallel/` |
