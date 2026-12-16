/* ---------------------------------------------------------------------------
 * The experiment library. Adding one = one file in this folder + one entry
 * here. `status: 'idea'` entries are open prompts — cards with no code yet —
 * so the library doubles as the backlog of unusual things to try with Jev.
 * ------------------------------------------------------------------------- */
import type * as React from 'react';
import FreeText from './freetext';
import Program from './program';
import ImageCS from './image-cs';
import Playtest from './playtest';
import QTree from './qtree';
import ETree from './etree';

export interface Experiment {
  id: string;
  n: string;
  title: string;
  blurb: string;
  /** What about Jev it leans on (parallelism, latency, 255-way choice, calibration…). */
  exploits: string[];
  status: 'live' | 'idea';
  component?: () => React.JSX.Element;
  /** The lab notebook: what live runs actually showed (dated, model-pinned). */
  findings?: string[];
}

export const EXPERIMENTS: Experiment[] = [
  {
    id: 'free-text',
    n: '01',
    title: 'Free text',
    blurb: 'Short answers to open questions from a model that cannot write a word: code builds candidate answers, Jev recognises the right one — hundreds of judgments per round trip. 61/61 across a dev set and two held-out sets.',
    exploits: ['recognition over generation', 'width over depth', 'verification as the discriminator'],
    status: 'live',
    component: FreeText,
    findings: [
      'Jev cannot spell: the first letter is right (c 0.43 for canberra), later positions are noise (≤0.09, relative or absolute framing). Letter-by-letter decoding is a dead end.',
      'It recognises on sight: canberra 0.99 inside a 254-word list; a list without it abstains ((none) 0.76). So decode by RECOGNITION over candidate spaces code builds.',
      'Latency is flat in width: 64 nouls ≈ 1.1 s, 16 lexicon shards ≈ 1.7 s, the whole 20k lexicon as one decide_many ≈ 3.0 s. Tokens are cheap; round trips are the cost. Spend width to save depth.',
      'Bag → compose → verify: one scan collects the answer\'s words ("leonardo", "da", "vinci"), code composes every ordering of ≤3 (≈400), one call verifies them all. 3 round trips regardless of word order; word-by-word beams lost "da" and wandered ("carbon oxide carbon od…").',
      'Verification wording decides: "correct and complete?" scored the invented "alexander thomas bell" 0.86 over the true answer; "EXACTLY right — every word correct, nothing invented?" drops it to 0.54.',
      'Slots beat open additions: "ANOTHER word of the answer?" → graham 0.08; "the middle name?" → graham 0.88. So near-misses get a cloze pass — insertion AND substitution blanks ("alexander ___ bell") — then verification. Telephone: alexander graham bell 0.83.',
      'Numbers: coarse-to-fine recognition over ranges (≤254 buckets per level, top-2 kept) — 1989, 366, 1969 at 0.98–0.99 in 3–4 calls.',
      'Dev eval (31 mixed questions, all concurrent): 31/31 after the fixes above — most answers in 3–4 round trips, ~5 s each; the whole set in 9.7 s of wall time.',
      'Held-out #1 (16 unseen): 13/16 — every miss out-of-vocabulary (austen, michelangelo, cheetah; it composed "jane austin", "michael angelo"). Fix: a tier-2 lexicon (~30k rarer words) scanned in the SAME round trip as the cloze, verified together → 16/16, ≤6 calls.',
      'Held-out #2 (14 fresh, after all fixes): 14/14 in 8.8 s wall — nairobi, homer, poseidon, avocado, 206, blue whale, isaac newton.',
      'Cost: a 3-call answer ≈ 150–200k input tokens (~$0.008); a repaired one (cloze + tier 2) ≈ 1–1.5M (~$0.05). Tokens are the budget; latency stays ~5–10 s.',
    ],
  },
  {
    id: 'interface-00a',
    n: '02',
    title: 'Program',
    blurb: 'Describe an app; Jev designs it from typed building blocks, then runs inside it — every sentence becomes one typed operation, and the program itself changes by sentence too.',
    exploits: ['type-masked decoding', 'code enumerates, Jev chooses', 'Jev in the runtime loop'],
    status: 'live',
    component: Program,
    findings: [
      'A program = typed data (fields, counters, timers, budgets, stats, actions) + a pure reducer. Jev never writes code: at every step code enumerates only type-valid candidates from what exists, and Jev picks — so the program is well-typed by construction.',
      'Synthesis is two parallel passes (~1.7 s): shape, item noun, fields, title, mood; then only for what was chosen — category options, goals, and stats/actions GENERATED from the types (a sum needs a number, "clear done" a bool).',
      'Joint beats independent: separate "needs a list?" / "needs a counter?" nouls over-included (a water tally grew a list of glasses); one choice over whole-app SHAPES fixed it.',
      'Type-masked decoding: the op is the argmax of Jev\'s distribution RESTRICTED to ops the app can execute. "add 2 glasses" in a counter app → +2, not a list item. The model proposes; the types dispose.',
      'Numbers never come from Jev\'s guesses: code parses them from the text; Jev only says which field they belong to (coffee 4.50 → amount).',
      'Eval (5 apps, 20 commands, 7 program edits): all correct after the fixes; ~0.7 s per command, all five sessions in 6.6 s.',
    ],
  },
  {
    id: 'image-cs',
    n: '03',
    title: 'Image CS',
    blurb: 'Prompt → 8×8 picture. Three modes: recognise (typed scenes, default), search (recognise, then procedural refinement beyond its templates), pixels (the original per-cell baseline).',
    exploits: ['recognition over generation', 'parallel questions', 'contrastive choice', 'procedural search'],
    status: 'live',
    component: ImageCS,
    findings: [
      'Contributed by client:grok (deploy fact cells/jev-30e878c9/deploy/1790378464784): every free pixel a palette choice, committed at θ and local consistency, iterated — diffusion as discrete classification.',
      'Measured: per-pixel choice is positional generation — the spelling failure again. "Yellow smiley on black", round 1: mostly WHITE, mean confidence 0.39, 1/32 cells above θ=0.55. The loop stalls.',
      'Whole-picture recognition is sharp: shown complete grids, "a yellow smiley?" → smiley 0.82, square/cross/random 0.01; "a white cross?" → cross 0.84, others ≤0.04.',
      '→ recognise: one call picks a typed scene (background + ≤3 layers of shape/colour); code renders every placement (≤256); one decide_many scores whole pictures; mutations of the best 6 are re-scored; a contrastive final (one choice over 12) decides only when decisive. 5 prompts in 4.8 s wall, ~60k tokens total.',
      'Rules found by failure: a face implies a head beneath it; a layer in the background colour erases (dropped); duplicate layers add nothing; a head carrying a face keeps radius ≥ 3 (shrunk heads became ink blots); discs/squares get corner placements (the sun).',
      'Independent nouls are lenient for pictures (a blob scored 0.82 as "a white cross"); comparison is sharper but only trusted when decisive (p ≥ 0.4) — an unsure final once swapped a 0.71 smiley for a 0.59.',
      'Unseen prompt, no tuning: "a purple heart on white" → a clean heart, 0.80. Hardest: the smiley — 8×8 leaves ~2 cells per feature.',
      'search mode (client:grok): population of grids + procedural operators (blob, recolor component, shift, stripe, flip). Jev only scores. Radius anneals explore→exploit. Diversity via Hamming. Added for less-templated iterative comparison.',
      'Measured, head-to-head (Jev judging both orders, 6 prompts): unseeded search LOST every prompt — judge preferred recognise 69–99%, best scores plateaued 39–65%. ~12 random-palette children × 7 sequential generations spends depth where Jev\'s width is free, in a space that ignores the prompt.',
      'Kept the operators, changed the economics: seeded with recognise\'s finalists, mutations restricted to the scene\'s colours, ≤96 children per generation, 3 generations. Refined beats recognise on 4/6 (cross 77%, heart 72→80%), one tie, one narrow loss (tree 44%); +~130k tokens, ~8 s wall for all six. search mode now runs this.',
    ],
  },
  {
    id: 'playtest',
    n: '10',
    title: 'Playtest',
    blurb: 'A board-game definition in; the real playtest engine plays it with Jev choosing every move, then judges the session — the game log, per-turn metadata, and what the engine is missing or System One cannot play yet.',
    exploits: ['code enumerates, the engine validates, Jev chooses', 'width over depth', 'recognition over generation'],
    status: 'live',
    component: Playtest,
    findings: [
      'The engine is christopherdebeer/playtest vendored unchanged (scripts/vendor-playtest.mjs) and run in the page over an in-memory fs — the lab imports the same mechanics the CLI runs.',
      'Each move: code expands the engine\'s advertised actions (examples × cards × targets), the engine\'s own validateAction masks them, Jev picks one label (≤255). Forced moves never reach Jev. Validation was checked side-effect-free across all 18 catalogue games.',
      'Classification is one call: the rules prose against all 209 catalogue mechanics as parallel nouls plus a few rule facts (≈12k tokens, <$0.001).',
      'First run, markovs-chains (2026-09-29): Jev judged the session "degenerate: one move dominates" (0.53) — player-1 made 120 moves in turn 1. Root cause in the engine, not the player: board-state\'s move returns advanceTurn:false expecting game.ts to auto-advance, but game.ts reads false as "never advance"; and probability_movement is read by nothing, so every move succeeds. Random play wins in round 1 the same way.',
      'Also surfaced on markovs-chains: 4 card effects with no handler (auto_success, force_retarget, swap_positions, reroll_failed) and 2 declared mechanics nothing reads (probability-movement, card-boosts).',
    ],
  },
  {
    id: 'qtree',
    n: '11',
    title: 'Growing questions',
    blurb: 'A "model" that is only a loop over a tree of Jev questions: route a query down typed choices to a leaf that picks an answer, a label or an action. It starts as one fallback leaf and grows from its own mistakes — code memoises and splits by measured information, a teacher names what code cannot.',
    exploits: ['hierarchical choice', 'width over depth', 'growth from residue', 'System One + System Two as teacher'],
    status: 'live',
    component: QTree,
    findings: [
      'Seed (jev-1.13.0, 2026-12-15): one solve leaf at the root plus a 7-question genome. Stream: 960 prequential items (660 CLINC150 intents incl. out-of-scope, 300 TriviaQA), held-out 120. The whole run cost 1.96M tokens ≈ $0.08.',
      'Code grew the tree to 26 nodes / 22 leaves / 470 candidates with no teacher: a kind branch per output type, then splits chosen by measured gain — requests by life_area (2.73 bits × 0.93 decisive, over object 2.08 and speech 1.01), fact questions by domain (2.67 bits), then history by region and screen by answer type.',
      'Closed label spaces learn: assistant-request leaves reached 60–82% prequential accuracy (travel 32/39, money 64/105); held-out intents 46% at gate 0.3, 59% at gate 0.15, with every out-of-scope query abstaining correctly. ~1.7k tokens a query (≈ $0.00007).',
      'Open answers do not: TriviaQA held-out 0/29. Memoised answers are almost all unique, so a leaf holds the answer to last week’s question, not this one. Growth by memo only pays where the answer space is closed — open questions need the generator (the solve leaf) or a teacher-supplied vocabulary.',
      'Residue after the run: 203 escapes, 120 misroutes, 61 wrong picks — misroutes (target known, wrong branch) are the router descriptions the teacher should rewrite.',
      'Teacher round (28 typed ops, mostly descriptions): full held-out 470 went from 48.3% to 65.5% (intents 62% → 88%, out-of-scope 84% → 80%, trivia 0% → 3%) for ~25% more tokens a query. Half the misroutes were at the root — "my routing number" sent to the trivia branch — and two rewritten descriptions fixed most of them. Closed vocabularies (countries, elements, presidents, monarchs) barely moved trivia.',
      'Second training pass: code-only stayed at 47.9% with no new splits — growth from memo plus a fixed genome saturates after one epoch. The teacher tree held 65.5%. The live tree is now the teacher tree. Programme: docs/research/qtree.md.',
      'Control (the run that should have come first): ONE flat Jev choice over all 151 bare intent names + (none) scores 89% on held-out intents and 88% on out-of-scope — the teacher tree\u2019s 89% / 82% — in a single call at 1,457 tokens vs ~2,110. Paired, each wins 13 intents the other loses; the code-grown tree loses 94 to flat for 11. With 150 labels the hierarchy buys nothing: the teacher\u2019s ops repaired routing damage. Rich label descriptions push flat to 91% but out-of-scope to 20%.',
      'Benchmark audit: only 7/120 held-out trivia answers exist anywhere in the fact leaves (closed-list ceiling 5.8%); "ends in ?" alone identifies the source dataset on 454/470. Next: an epistemic tree — questions that establish reference, modality, relevant evidence, value and support against a shared interpretation (the Jeveration lesson), tested by changing, removing and adding records. See docs/research/qtree.md.',
    ],
  },
  {
    id: 'etree',
    n: '12',
    title: 'Establishing questions',
    blurb: 'The epistemic tree: answer an evidence question by establishing, in turn, which one is meant, what is sought (plan, expectation or what actually happened), which records bear on it and what they say — every question conditioned on one shared interpretation. Tested by changing, removing, contradicting and padding the evidence: the answer should move exactly when the evidence does.',
    exploits: ['shared interpretation', 'erotetic decomposition', 'value by reference into evidence', 'abstention'],
    status: 'live',
    component: ETree,
    findings: [
      'Setup (jev-1.13.0, 2026-12-15): generated cases in rail, meetings and deliveries (held out), 30 base cases per domain × 5 variants (base, change, remove, distractor, conflict) = 450; with indirect reference ("Ana Ruiz\u2019s train", bound through a booking record, plus a relink variant) 540. Every condition sees the same records and candidate spans.',
      'Direct (one choice) invents an answer when the deciding record is removed: overclaim 28% on direct references, 39% on indirect — it reads the plan as fact. Writing the decomposition into the instructions ("guided", same one call, ~640 tokens) cuts that to 3% and reaches 97–98%, but gets every variant of a case right only 83–93% of the time.',
      'Independent component questions (each record judged alone) score 98% when the question names the entity, and collapse to 18% when the reference is indirect: a departure log about “the 06:15 to Hull” cannot be recognised as Ana Ruiz\u2019s train without the binding. Decisions that do not share what is established do not cohere — the Jeveration failure, in miniature.',
      'Shared interpretation (establish reference + sought modality, then ask each record under it) recovers to 96% on indirect cases, 92% fully consistent. Its failures are lookalikes (“Wednesday budget review” taken for “Wednesday retro”). Re-asking the whole judgment as a check fixed those but dropped genuine second witnesses (conflict 66%); the smallest distinguishing question — “which one is record rN about?”, all records in view — fixed the lookalikes and kept the conflicts.',
      'Shared + check: 100% on all 990 cases (every variant, every domain), and again 100% on 990 fresh-seed cases nobody had looked at (guided: 98% / 97%, consistent 93% / 81%). Cost ~4,100–5,250 tokens a case over 3 calls (≈ $0.0002) vs ~640 for guided. Caveats: templated synthetic records, one link of indirection, a hand-authored question set — the check question was grown by hand from a contrastive failure, which is the growth rule the next round has to automate.',
      'Round 3 (harder evidence): several phrasings per kind of record, noise records that name values but no entity, hedged observations, references through 0, 1 or 2 links (person → booking reference → service), and two new variants — hedge (only a “probably” left → unresolved) and ambiguous (the person is linked to two services: agree → that answer, differ → unresolved). Grown on rail + meetings (440 cases), tested on 660 fresh-seed cases in all three domains.',
      'Growth, automated: from a genome of six check questions, code considered only those that flipped a current failure and accepted on measured improvement. It rediscovered the hand-found “which one is record rN about?” (75.9% → 93.9% on training), added “does it bear on the question at all?” (+0.6), and rejected the two plausible-sounding ones — “is it first-hand?” and “is it superseded?” — which drop genuine second witnesses (training consistency 68% → 35% and → 2%).',
      'Held out: grown 93% (consistent 62%) vs guided+, the best hand-written single call, 85% (41%), at ~7,300 vs ~770 tokens a case. Independent per-record questions 41%. What growth could not fix: ambiguity (58%) — “which one, exactly?” is a choice, and a choice can only commit. A teacher question did: a reference set (“do the records tie the question to X?”, one noul per entity, every member carried as a reading). With it ambiguous 85%, consistency 76%, deliveries 100% on every variant of every case — at one point of accuracy (spurious readings say “unresolved” on some plain cases).',
      'The acceptance rule (accuracy must rise) would have rejected the teacher\u2019s question on training data (−0.9 accuracy, +3.4 consistency). The programme\u2019s target is consistency, so the rule should be too. Also found and fixed in round 3: a generator bug (a text replace missed capitalised phrasings, so some ambiguous cases said one platform and were scored as another) — a test now checks that every record\u2019s text names its own truth.',
      'Round 4 (the decisive transfer test): a learner over generic answer forms (choice/set, commit/agree, checks), proposing only edits that flip a training failure and accepting only on dev consistency. With a well-posed membership question (4b) it learned entity → relevant → set + agree on its own (a pair edit), dev 85% / 51% consistent, ambiguous 50% → 71%, ablations as predicted. An equal-budget single-prompt reviser matched it on dev (88% / 44–50%) and wrote down the same idea in words.',
      'On 124 independently written producer-change cases (frozen first), every claim failed: learned 29% / 5% consistent (says unresolved 99% of the time), worse than the seed (48% / 25%); removing set or agree improved it; re-growing from the frozen learner needed more examples than from the seed. The revised prompt was no better (54% / 25%). Cause: the ambiguity there is a latent world state (which consumer version is live) and the answer needs a join across records; the round-4 blocks offer neither. Next: round 5 adds those blocks and reuses the frozen set.',
      'Round 5 (generation): proposer agents wrote the questions themselves, under three teachers (gold answer only, Socratic questions, corrective repairs), with names and domain nouns banned. On dev they beat my hand-written menu (Socratic 85% / 63% consistent, corrective 50%, gold 46%, menu 46%; seed 17%).',
      'On the frozen transfer set every learned program fell below the seed (3–13% consistent vs 25%; underclaim 60–83%): the checks that paid in training (states the value, reports the kind of fact sought, not just a link) remove the records a join needs. No arm kept a world question: selection on a dev set that is three-quarters lookups rejected it each time. Only the revised single prompt improved on transfer (60% / 38%). Verdict for rounds 4–5: grown question trees overfit their home domain; useful as inspectable workflows, not as learners.',
      'Round 6 (representation check, no learning): a hand-written typed vocabulary — modality, supersedes, still_possible, answer_if, with would_change in code. Each term alone scored 94–100% on contrast pairs, including two domains written independently (clinic, warehouse).',
      'Composed on the frozen transfer set it scored 55% / 18% consistent, below the seed: still_possible found no alternatives in 84 of 124 cases, because the open dimension (which consumer version is live) is never stated and Jev, a judge over given options, cannot name it. The meanings transfer; naming what is open needs a proposer. Next, if pursued: one generative call to name the open dimension, Jev to judge, code to compose.',
      'Meta-question check (can Jev choose the decisive question?): six general question kinds × the case’s mentions gave 42–144 candidates per case, and one Jev choice ranked them. Against independent labels on 107 transfer cases, top-1 was 41% (heuristic 36%, chance 4.5%) and top-3 71%; correction cases scored 88% top-3 where the heuristic scored 0%. Jev never ranked "does it apply to this consumer" first. 17 plan/forecast cases had no decisive kind, so a modality kind is missing. Verdict: a ranker, not a picker, which suits online learning over a top-k frontier.',
      'Top-3 end to end: asking the chosen questions and composing one final answer. Consistency 38% in every arm (plain, Jev top-1, top-3, oracle top-3), so asking did not help consistency. The plain general answer call alone matched round 5’s best prompt (56% / 38%, seed 48% / 25%). The right questions raised accuracy to 66% and cut underclaim from 18% to 6%, but overclaim stayed about 70%: even told “live version not established”, the final call says “no” where gold is unresolved. The failing step is would_change, so next: findings name the open dimension, and would_change goes in code.',
      'Findings + would_change: as designed, the trigger (a “which version holds now” finding of “not established”) almost never fired, because a choice commits to a version. Post hoc: branching over code-named versions fixed “depends which version is live” (0 → 9/14) but broke “a later record settles it” (11 → 2/14); Jev pruning split the difference (meta-top3 64% accurate, the best yet) with consistency still about 38%. Both cases turn on one judgment, whether the records still leave a version possible, so that term needs its own contrast suite before composing again.',
      'Ceiling check: a small and a mid language model, given exactly what Jev’s plain call sees, scored 93% / 80% consistent and 95% / 85% on the transfer set (Jev: 56–64% / 38%). No gold answer was wrong and 3 of 124 were arguable. The set is sound and the hardest family for Jev (which version is live) is easy for a language model, so the question narrows to coverage: which share of cases can Jev take at language-model accuracy, handing the rest over?',
      'Coverage check: Jev’s top probability separates its right answers from its wrong ones (AUROC 0.77; agreement across arms 0.79). At probability ≥ 0.9 it is 93% accurate on 30 of 124 cases, the small language model’s accuracy, but those are the direct lookups: only 6 of the 70 join cases. Held out, about 28% coverage at 90% accuracy. Jev knows its lookups and is rightly unsure of its joins, so a cascade saves about a quarter of language-model calls on this mix and needs only the top probability, not a question library.',
      'Closed 2026-12-16. Question structure works in its home domain with hand- or teacher-written questions, but nothing learned or composed carried to independent cases, where a plain single Jev call tied every structured method and a small language model scored 93%. Jev’s measured job is direct lookups and routing with a 0.9 probability cut-off, handing the rest to a language model. Full summary: docs/research/qtree.md.',
      'Reopened the same day on operations over questions (a typed grammar with an exact oracle; code in lib/qops.ts). Outcome 1, 1,399 items: Jev judging relations between questions directly scored 56–77% and accepted 128 of 342 false refinements; Jev answering each question on each situation, with code computing the relations, scored 85–91% (95–97% and no false refinements without conditional questions), level with a small language model.',
      'Outcome 2, building questions by closed Jev decisions with promoted operations: on 24 held-out targets Jev resolved 29% against 0–1% for random and enumeration at the same budget, with no wrong resolutions, but learning was 0 points above no vocabulary and a perfect vocabulary added one world. Targets of four or more edits: 0 of 24. A language model wrote the construction in one go at 96%. Jev steers one or two steps from the description and does not track a construction; a fix to stop the builder repeating itself moved one or two worlds. Verdict: Jev supplies cells; relations, roles and sequence need code or a language model.',
      'Seeded inquiry (lib/inquiry.ts): two runs of a process differ, seven candidate explanations, exact replays, Jev reading each candidate and code choosing replays by information gain. Three learners: unaided, a teacher’s catalogue, a teacher’s worked examples. At two replays all three were right in 73–79% of 48 held-out cases (no reading 17%, base rates 67%, fair guessing 58%, a small language-model reader 69%); three replays settle everything with no reading. The seed neither helped nor crowded out composed candidates. Calibrating on experience did the narrowing: common causes rose to 92–100% and no pair was ever ranked first. A never-seen pair kind was resolved in 88–100% because composed candidates were expressible from day one. Jev did not read a fact that defeats a cue; the language model did.',
      'Sets of questions and parallel construction (lib/qsets.ts, lib/qops.ts), Jev the only learner. A: given the candidate observations, can a set of them settle a decision? Jev reading one fact per case with exact code searching its table settled 91% of 32 solvable trials and declared all 16 "cannot know" and "over budget" trials correctly, with valid witnesses; judging contrasts between two cases one observation at a time settled 69% and never chose a wrong set; judging a whole set at once was worse (55%) at twice the calls; direct judgements of worth and of "can it be settled" followed the items the decision names (22–26%). B: building the question from parts, 24 tests. Parallel 25%, sequential 38%, a given vocabulary 38%, random proposals 3%; retained equal to reset. In 31 of 48 unsolved worlds a needed part was never proposed. Jev’s confident proposals pay (41% at 0.8 and over) but nine in ten sit under 0.6. A works and B stalls: the bottleneck is discovery.',
    ],
  },
  {
    id: 'bisect',
    n: '04',
    title: 'Twenty questions',
    blurb: 'Decode a number by bisection (log₂ n sequential nouls) and race it against one-call digit decoding — which wins on accuracy per millisecond?',
    exploits: ['latency', 'noul calibration'],
    status: 'idea',
  },
  {
    id: 'paraphrase-jury',
    n: '05',
    title: 'Paraphrase jury',
    blurb: 'Ask the same question under ten paraphrases in one call; disagreement across the jury is an uncertainty signal the single answer hides.',
    exploits: ['parallel questions', 'calibration'],
    status: 'idea',
  },
  {
    id: 'keystroke',
    n: '06',
    title: 'Keystroke oracle',
    blurb: 'On every keypress, a next-word distribution over a 255-word vocabulary — autocomplete at typing speed, with the probabilities on screen.',
    exploits: ['latency', '255-way choice'],
    status: 'idea',
  },
  {
    id: 'emoji',
    n: '07',
    title: 'Emoji transliteration',
    blurb: 'Every word of a sentence mapped to one of 255 emoji, all words in a single call — translation as parallel classification.',
    exploits: ['parallel questions', '255-way choice'],
    status: 'idea',
  },
  {
    id: 'crossword',
    n: '08',
    title: 'Constraint crossword',
    blurb: 'Each grid cell a letter choice conditioned on its across and down clues; re-ask only cells whose crossings disagree until the grid settles.',
    exploits: ['parallel questions', 'iterated refinement'],
    status: 'idea',
  },
  {
    id: 'router',
    n: '09',
    title: 'Capability router',
    blurb: 'Route a request to the substrate capability that should handle it, as one choice over the live $catalog — System One as dispatcher.',
    exploits: ['255-way choice', 'latency'],
    status: 'idea',
  },
];
