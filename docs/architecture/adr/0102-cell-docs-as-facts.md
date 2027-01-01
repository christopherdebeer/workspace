# ADR-0102 — Cell docs as facts: a deploy indexes what the cell wrote down

- **Status:** Accepted 2027-01-01. Increment 1, the lab pilot, is built
  (`services/workspace/cell-docs.ts`, `cell-docs-plan.ts`; `cells.sourceDocs`) and
  not yet switched on. A retrieval test decides whether it goes further.
- **Depends on:** ADR-0027 (files as facts), ADR-0081/0083 (typed ingestion,
  chunked decomposition), ADR-0099 (deploys are facts), ADR-0098 (System One),
  ADR-0045 (synthesis must not become spam).
- **Grounded in:** a read of the repo and the live slice on 2027-01-01.

---

## Context

The work moved. In July most changes were in `docs/` and `cells/home`; since
October most are in `cells/lab`. Its experiments keep their reasoning in
markdown beside their code: what was tried, what it showed, what stands now.

The workspace captures two kinds of markdown and misses the third:

| Where the markdown is | What the workspace holds |
|---|---|
| `docs/**` in the repo | full text, split into blocks (docs-sync, then `@c15r/lit`) |
| cell **data** (`cells.putData`) | full text, split into blocks — 10 files so far |
| cell **source** (`cells/<id>/src/**`) | file names only: the source manifest and each deploy's `changes` |

What that costs, measured:

- **Notes cannot be found by meaning.** Eight questions whose answers are in lab
  notes were put to `workspace.query`. None returned the note in its top six;
  most of what came back was deploy records, which say that a README changed.
- **Partial capture misleads.** Both questions about SIMCAP led with two side
  studies of 13 December, because only those had been saved as cell data. The
  current summary, `standing.md`, was absent, with nothing to say so.
- **The git default branch is not the cell.** The deployed `standing.md` cites a
  note of 29 December; `main` stopped at 28 December. Capture that runs from
  `main`, as docs-sync does, would index an older cell than the one running.

### The corpus

Measured on the lab, the largest. `cells/lab/static/` holds 198 markdown files.
Leaving out 15 generated picture lists (`views.md`) and one running log gives
**182 documents, 2.5 MB, 1,494 sections** at heading levels 1–3.

- Search embeds the first 8,000 characters of a fact (`MAX_EMBED_CHARS`). With
  one fact per file, over half of the lab's markdown would never be embedded.
- 24 sections are themselves longer than that; the longest is 85,000 characters.
- No document repeats a heading.
- Edits are small and frequent. Commits on `main` in December made 504 file
  versions. Rewriting each whole document would have written 4,854 sections;
  1,337 had changed.

## Decision

**The cell stays the source. A landed deploy projects an index of its docs into
the owner's slice: one fact per document, one per section, and only what
changed is written.**

### 1. Every cell, every markdown file

A cell's markdown is captured because it is there. Every `*.md` in the deployed
tree is indexed, less what `cell-sync` already ignores: `node_modules/`, a root
`native/`, and dot-folders. The projector uses that same rule, not a copy of it.

There is no per-cell configuration and no special case for logs, generated lists
or `devtools/`. (Owner direction, 2027-01-01. Earlier drafts had an opt-in, then
a `docs.json` of exceptions.) Each would be something to remember, and a note
left out by a forgotten setting is the fault this ADR is about: missing, with
nothing to say so. What is dull is left to ranking (§5).

### 2. Two types

**`cell-doc`** — `file/cells/<cellId>/src/<path>`

```ts
{ cell,                                // the cell fact's key, `cells/<cellId>`
  path, title, summary,
  outline,                             // its headings, so a search can match them
  references,                          // captured documents it links to
  contentVersion,                      // sha256 of the deployed file
  deploy,                              // version of the deploy last projected from
  bytes,
  sections: [{ slug, heading, sha,     // what was written, for the next diff
               body }] }               // text alone: finds a renamed heading
```

**`cell-doc-section`** — `file/cells/<cellId>/src/<path>/<slug>`

```ts
{ title,      // "SIMCAP: where it stands › What holds people back"
  content,    // the section as written
  doc,        // the document fact's key
  slug, sha }
```

- **Not a second original.** ADR-0027 asked for "a thin pointer, never a copy of
  the bytes", and allowed small text inline so that it can be searched. Sections
  use that allowance. They are read-only projections: an edit belongs in the
  cell, and the next deploy would overwrite one made here.
- **The title carries its context.** `title` leads the embedded text, so a
  section called "Results" is embedded as a named experiment's results.
  Anthropic measured 35% fewer failed retrievals from giving chunks their
  context, using a generated sentence per chunk; a title path is a cheaper form
  of the idea and may gain less.
- **Keyed by heading, not by position.** Lit's blocks are numbered, so inserting
  one renumbers and rewrites all that follow. Here an insertion writes one
  section. Renaming a heading retires one key and adds another. A repeated
  heading takes `-2`; the text under the document's own title takes `_top`. Slugs
  match the lab's page anchors.
- **A heading with no text of its own is not a section.** It lives on in the
  titles of the sections below it. Splitting is at heading levels 1–3.
- **Long sections split** at paragraph breaks, near 7,000 characters, as
  `<slug>/2`, `<slug>/3`.
- **Chart data is left out.** A fenced `chart` block is replaced by its title and
  note; its numbers are not language.

**Not `type: markdown`.** That type starts lit's decomposition by itself. Lit's
continuation facts each carry the whole document, its blocks are numbered, and
it would write a second copy of everything.

### 3. Projection happens on a landed deploy

The lifecycle projection writes the cell's pointer, then asks for the docs with an
event of their own, `workspace.celldocs.requested`. A slow or failed projection
then cannot delay the pointer, the deploy fact or the capabilities.

1. Ask `cells` for the documents of the deployed `treeVersion`: path and content
   version. Compare with a per-cell manifest, `_index/cell-docs/<cellId>`, and read
   only files that differ. A redeploy that touched no docs ends here.
2. Split, hash, and compare with the stored `sections`. Write changed sections,
   retire missing ones, then write the document fact **last**, so that a run
   that dies is repeated and not mistaken for finished. The document fact, not the
   manifest, is the record of which sections exist.
3. Retire the facts of files that were removed. Deleting the cell retires them
   all.

Three rules follow from how deploys behave:

- **Read the pinned tree.** `cells.readFile` and `readFiles` read the working
  tree, which may have moved on since the deploy. This needs a new internal
  `cells` command that reads from the snapshot.
- **Do not trust `changes`.** Its lists are clipped at 50 paths. Content versions
  are complete.
- **An older deploy never overwrites a newer one.** The event names a cell, not a
  version. Every run aims at the version in the cell's pointer, so a late event can
  neither roll a note back nor revive one that was removed.

Work is capped per run, at about 200 writes or 45 seconds, and always stops between
documents. What is left continues by another event. It carries no cursor: the next
run compares again and finds what is missing, so a repeated or lost event does no
harm. A lease keeps one run at a time per cell, and a run that ends looks for a
deploy that landed meanwhile. The first load is paced the same way, one write at a
time: docs-sync records what a bulk import does to a slice whose writes share one
partition.

### 4. Updates, retirement and deletion

These are ordinary facts, with the store's ordinary rules.

- **A change is a revision.** A changed section is written to the same key and its
  `revision` goes up. The live fact holds the current text; earlier text is in
  the analytics lake and in the cell's snapshots. The store counts every write as
  a revision, even an identical one, so the projector compares hashes first.
- **A removal is a supersession.** When a section, a file or the cell goes, its
  facts are marked `superseded`: out of search and recall, still readable by key.
- **A move keeps its links.** If a retired section's body, or a retired file,
  reappears unchanged under a new key in the same deploy, the old fact is
  superseded **by** the new one with `migrateLinks`. A claim citing it then
  follows a renamed heading or a moved file.
- **Coming back revives.** Writing to a superseded key makes it live again and
  continues its revisions.
- **The projector does not erase.** Supersession is how this store retires a fact.
  A true delete exists only as a delete timer: the fact vanishes when it expires
  and its row goes about a day later. That remains available by hand. Removing a
  secret from a note would also have to cover the lake and the cell's snapshots,
  which is a separate job.
- **Superseding one by hand lasts until its text next changes in the cell.** The
  lasting way to remove a note is to remove it there.

### 5. Findable, and quiet

- **Private.** Facts land in the owner's slice and nothing is shared, including
  where the cell serves the same note publicly.
- **Ranked below conclusions.** `_config/salience` pins `cell-doc` at 0.5 and
  `cell-doc-section` at 0.4, to start. A claim or decision should win over the
  paragraph it came from.
- **One source, one slot.** `degeneracyOf` recognises sibling blocks by a numeric
  tail. It must also learn that everything under `<path>.md/` is that document,
  or sections of one note will fill `suggestions`, `contested` and the recall
  overview.
- **System One stays out.** Its subscription already excludes keys under `file/`,
  so no section costs a judgment.
- **Edges:** section `partOf` document, document `partOf` cell, and `references`
  for links between captured notes. All three derive at read time from `ref`
  fields, so they cost no writes and the sections do not arrive unlinked. A link
  written as a route of the cell's site counts when only one document has that
  file name.

### 6. Findings are a separate step

An index makes notes findable. It does not say what we now believe, and that is
the larger gap: new `claim` facts fell from 87–99 a month in July–September to
under 15 in December.

The intended shape is a few claims per study, written by whoever concludes it,
each carrying:

- its **status**: measured, simulated, or judged;
- the **evidence**: a section key and the content version it was read at;
- what it **supersedes**.

Two things are ruled out. Claims are not generated from every section, which is
the spam ADR-0045 avoids. Status is not dropped in the summary, because that is
how a guess turns into a fact. SIMCAP's `standing.md` already does this by hand
and is the place to try it.

## Increments

1. **Lab pilot.** The `cells` read command, the projector, both types, the
   `degeneracyOf` rule, and a paced first load. Until the test passes, the
   projector acts only on cells named in a `_config/cell-docs` fact. That list is
   scaffolding for the rollout and goes with increment 2.
2. **Every cell.** Remove the list, then make one paced pass over the cells that
   exist, since a cell nobody redeploys would otherwise never be read.
3. **Findings**, tried on SIMCAP. Independent of 2, and worth its own decision
   once there is something to look at.

### The test for increment 1

The same eight questions, with the expected notes written down before the load.

| | Before | To pass |
|---|---|---|
| Expected note in the top five | 0 of 8 | at least 6 of 8 |
| Both SIMCAP questions | side studies of 13 December | a current note above them |
| Eight control questions about `docs/`, claims and decisions | recorded before the load | no expected answer leaves the top five |
| Redeploy with no doc change | — | no section or document writes |
| A one-section edit | — | one section and one document written, each one revision on |
| A removed section, then the same text restored | — | superseded and out of search, then live again |
| A renamed heading with a link to it | — | the link points at the new section |

**The questions, and the notes that should answer them** (under `static/`; written
down before the load):

| Question | Expected, any of |
|---|---|
| does telling the model where the sensor sits on the hand improve finger pose prediction | `simcap/2026-12-26-fixed-place-v1.md`, `simcap/standing.md` |
| how well does one magnetometer hand model work on real people it never trained on | `simcap/2026-12-28-live-thirds-v1.md`, `simcap/standing.md` |
| how do we stop a running character's feet from sliding when using motion capture | `roofjumps.md`, `roofjumps-log.md` |
| how to render ink washes and brush strokes with gaussian splats | `splats.md` |
| what did we learn about making speed feel fast in a drawn bike racing game | `switchback.md` |
| how far should a jelly skin stretch before it looks wrong and how does honey hold | `squishy.md` |
| keeping two characters consistent across shots in an AI generated film | `dialogue.md`, or anything in `dialogue/` |
| what makes a generated handwriting or signature look like one person wrote it | `autograph.md` |

**The controls**, run on 1 January 2027 before the load. Each answer came first.

| Question | Answer that must stay in the top five |
|---|---|
| why are deploys recorded as facts | ADR-0099 |
| how does inbound email reach a cell and who can send to it | ADR-0101 |
| what is the commons manifesto and how is the levy pooled | `decision/commons-levy-through-shared-rails` |
| tactile handheld controller hypotheses about multimodal sensing | `experiment/tactile-hid/hypotheses-v1` |
| second-order thinking mental model | `model/second-order-thinking` |
| can the form of a prompt carry intention better than plain prose | `kb/proj_poetics` |
| what does System One do on each settled write | the `system1` cell |
| e-paper dev board hardware arrival and bring-up | `kb/hardware-waveshare-esp32-s3-epaper-169-er2-2026-12-22` |

The eight questions were written by someone who had read the notes, so passing
shows that the index works, not that it is good. If it fails on relevance, the
lab comes off the list and its facts are retired.

## Consequences

- "What did we learn about X?" can reach an experiment's own notes, with the cell
  and deploy they came from.
- **Size.** Run over the repo, the splitter makes 2,015 facts for the lab: 219
  documents and 1,796 sections. Every cell in this repo comes to 2,891: 284
  documents and 2,607 sections, 595 of them Drive's. Cells whose source is not in the repo are not counted.
- **Upkeep.** December's lab commits, replayed through the splitter as if each were
  a deploy, write 1,462 sections and 558 documents, where whole rewrites would
  write 5,763 sections. The cost has not been priced;
  each write also causes an embedding and a place in the map refresh, so the
  first loads should be watched.
- **Some of it will be dull.** Picture lists, probe instructions and image prompts
  come in along with the reviews. The low type priors are there for that. If they
  are not enough, the fix is in ranking, for every cell at once.
- The index is as current as the last deploy. Undeployed edits are not in it.
- Markdown saved through `putData` keeps its present path, so for now there are
  two. Moving it onto this one is a later simplification.

## Alternatives considered

- **Opt-in, or exceptions, per cell.** Quieter. Rejected by the owner: see §1.
- **Extend docs-sync to `cells/**`.** Least code. Rejected: it reads a git branch
  and not the cell, and it brings lit's numbering and whole-document
  continuations to files of 130 KB edited many times a month.
- **Search the cell on demand** (`cells.searchFiles`). Exact, always current,
  costs nothing to keep, and remains the right tool once the cell is known. It
  needs the right words and the right cell, and it cannot link or rank a note
  beside a decision.
- **One fact per file.** Simple, and blind past 8,000 characters.
- **Claims only.** Less to store, but it depends on a habit that has lapsed, and
  would leave claims with nothing to point at.

## Open questions

- Do living documents need a settling delay? December's numbers say no; a cell
  that deploys every few minutes might say otherwise.

## Sources

- [Contextual Retrieval](https://anthropic.com/news/contextual-retrieval),
  Anthropic — failed retrievals in the top 20 fell from 5.7% to 3.7% with context
  added to embeddings, and to 2.9% with keyword search as well. Their own tests.
- [Notes2Skills](https://huggingface.co/papers/2606.11897) — on distilled lab
  notes losing the author's certainty.
- [Negative Knowledge as Failure-aware Shared Memory](https://arxiv.org/abs/2606.21024)
  — short typed records of failed attempts helped research agents. Abstract only
  was read.
- [TechDocs architecture](https://backstage.io/docs/features/techdocs/architecture),
  Backstage — docs live with the code and are built and published from it.
