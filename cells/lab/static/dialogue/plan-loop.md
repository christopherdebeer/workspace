# A Dialogue: the director–editor loop

*Design, 2 December 2026. Not implemented. The player's side (assemblies as data, alternates visible and swappable)
is designed in [plan-assemblies.md](plan-assemblies.md). It builds on [plan-takes.md](plan-takes.md), which covers the takes ledger,
the shot 19 pilot and body capture. That take and performance work is going ahead separately. This document says
how successive rounds of material become a final edit. Where it names something that already exists in the lab cell
(the cuts, the sheet, the takes ledger, the rig), it says so.*

## 1. What the loop is for

The goal is a final edit whose material supports the dramatic choices we care about. Each generation round is treated
as a set of dailies. From the first usable material onward, we keep a provisional assembly of the whole film alive and
watch it in story order. We never review a shot only on its own.

Every shot, every request and every review answers two questions:

1. **What happens in the shot?**
2. **What should the audience have time to discover for themselves?**

The current materials answer the first question and have lost the second. A Dialogue's freedom comes from being a
passenger before becoming an audience to the conversation. You can follow something in the distance for a long time
before you realise you can also see the man sitting behind you. If the film cuts as soon as the reflection registers,
everyone learns the same thing on cue. If it stays, each viewer can find the two men at a different moment.

The drift is visible in what we have:

| | Opening window | After the window | Platform |
|---|---|---|---|
| Sheet (shot 1, shot 26) | 5 s, "passing lights sweep across it" | the wide, the Stranger watching (2) | 6 s, "William stands still" |
| Cut A | 5 s | 2, the wide | 6 s |
| Cut B | 8 s held | 2 held 9 s: "the Stranger watching William" | three endings |
| Cut C | opens on William reading | n/a (one camera) | follows him off, rests on him |
| Cut G, take g12 | 5 s; prompt: "almost all black glass", lights "every second or so", the man from the reference "barely visible", William alone | 2 (g21) | g262: 4.5 s used of 6; prompt: "never moves" |

Nothing outside the window holds our interest, and the ending has no walk for a longer hold to discover. Both choices
depend on what we shoot. That is why the loop, not the shot list, has to carry the second question.

## 2. Who contributes what

| | Contributes | Owns | Does not |
|---|---|---|---|
| **Editor** | Watches the assembly in story order. Inventories what each take holds, used and unused. Tries material in context, including in another part of the scene. Follows ripples to the beats a change affects. Writes observations. Proposes gaps. | The assembly (versions, variants, the timing of every clip) and the observations | Write generation prompts or give verdicts on direction |
| **Director** | Gives a verdict on each take against its direction. Ranks the gaps. Writes direction an actor and camera could follow. Decides whether to request, accept or leave open. Closes requests. | The choices register and the direction | Re-cut the assembly to make a take work |
| **Engine** (the lab cell) | Renders any clip in any form: generated take, rig (hand-directed or fitted), blockout, still, or a slate saying what is missing. Plays any assembly at phone size, with or without status. Converts between source frames, film time and the recorded lines. Composes the generator's request from the direction. Records everything. | The sheet's records and their links | Decide anything |
| **Generation crew** (the claude.ai session with the Higgsfield connector) | Submits approved requests exactly as written and returns job IDs and results | The queue | Improvise or rewrite a prompt |

People or sessions can hold these roles. A session may draft an editor's pass or a direction. The director's verdicts
and decisions are the user's, and the sheet records who made each one.

## 3. The assembly

**One live cut.** It is an edit decision list in the format the cuts already use: `Clip`, with `src`, `secs`, `hold`,
`picture`, `path`, `video` and `cards` (`client/dialogue/cut.ts`). It is versioned L1, L2 and so on. Each screened
version is frozen in the sheet with its digest, so any note can be replayed against exactly what was seen. It would be
reached as `?cut=live&v=L4`.

**Every clip declares its coverage**, and the engine can show it:

| Status | Meaning |
|---|---|
| `take` | a selected generated take, and which stretch of it |
| `take?` | provisional (for example g32: the thumb is right but the pages are blank) |
| `rig` | the directed rig, hand-keyed or fitted from a take, with the source named |
| `blockout` | grey figures or cards off: blocking only |
| `still` | a held frame |
| `gap` | a slate naming what is missing (performance, angle, action or duration) |

In the reviewing pass, a corner chip and a coverage strip under the timeline show these statuses. Screenings switch
both off, along with the timecode, so a stand-in is judged by what it does in the film.

**Variants.** Any span can hold alternative clip lists, such as "window, then the wide" and "window, then the thumb".
The assembly plays one of them, and the others are one flag away (`&v=opening:thumb`). Cuts A, B and C become sources
of variants: their clips for a span, with their notes, can be lifted in as alternatives. That is how earlier choices
about point of view, timing and the ending are recovered rather than rewritten from memory.

**Rehearsal lengths.** A clip can run longer than its coverage. Beyond the take's end, the engine continues with the
rig or blockout and marks the join. A 30-second opening can be judged before any 30 seconds of footage exist.

## 4. What the sheet keeps between rounds

Six kinds of record, linked by ID in both directions, so that any choice leads down to the frames and any frame leads
up to the choice it serves. The records live as JSON beside `takes.json` (`static/dialogue/loop/*.json`), written by
small devtools scripts and read by the sheet, so every decision is a reviewable diff. The generation queue stays in
parc facts as it is now, and each queue fact carries its request ID. A new **Round** tab in the sheet shows the
register, the ranked gaps and the open requests.

1. **Beats** (the story ledger). Roughly the 26 shots, split where a shot holds more than one beat. For each beat:
   - what happens;
   - what the audience knows after it;
   - whom they are watching;
   - what they might discover, and the window in which they could (earliest, latest);
   - which earlier beats or specific performances it depends on;
   - how the relationship reads, one line each way, e.g. William → Stranger "irritated, curious", Stranger → William
     "patient, appraising".
2. **Choices** (the register). For each choice:
   - the question and its options;
   - its source (a note from cut A, B or C, the director, or a screening);
   - the beats it affects;
   - its status: *plays*, *open by design* (with the conditions that keep it open), *testing*, *unavailable* (with
     exactly what is missing: performance, angle, action or duration), or *declined*;
   - the requests that would unlock it;
   - where it was closed (assembly version and screening).
3. **Observations.** For each observation:
   - the assembly version, film time and source time, and the beat;
   - its kind: join, relationship, discovery, timing or continuity;
   - the text;
   - links to choices and takes.
4. **Requests.** Each request carries a chain:
   - the observation that prompted it, and the choice it would unlock;
   - the rung of the least-work ladder it sits on;
   - the direction (section 6);
   - the composed request (the takes ledger's `request` record: settings, prompt, ordered inputs, exactness);
   - the returned takes, the director's verdicts, and where each take was tried;
   - the outcome.

   A request's status is one of: drafted, approved, queued, returned, trying, closed or withdrawn.
5. **Takes.** The existing ledger, never pruned; superseded takes stay playable, which step 1 already provides. Each
   take gains a back-link to its request and a `review.tried[]` list: `{assembly, beat, use: as directed | elsewhere,
   stretch, result}`. `review.cutSelection` and `review.motionReference` stay separate. A take can be wrong for its
   shot and right as a reference, or for another beat.
6. **Assemblies and screenings.** For each assembly: the version, EDL digest, chosen variants and coverage counts.
   For each screening:
   - who watched;
   - how (phone size, blind or not, chips off);
   - the attention marks: a tap wherever attention changes, with an optional word ("him", "William now", "lost",
     "waiting").

## 5. One round

A round is one screening session and one small batch of new material. The generation budget is small, four to six
takes a round, so each one is judged properly.

| # | Step | Who | Produces |
|---|---|---|---|
| 1 | **Dailies in.** The ledger adds each returned job (status pending); the engine makes reference copies; full takes are playable in the Takes tab. | engine | take records |
| 2 | **Story screening.** The current assembly, in order, at phone size, chips and timecode off, without stopping. Mark attention changes. | director, editor | a screening record |
| 3 | **Recovery.** For each beat, what A, B and C chose about point of view, timing and the ending. Anything not yet in the register becomes a choice. | editor | choices |
| 4 | **Inventory.** From cut G and the full takes, what photographic performances we actually have, beat by beat: each take's available range, what happens outside the stretch we use (`edit.unused`), and its coverage status. | editor, engine | observations |
| 5 | **The relationship pass.** Watch only the two men across the whole film. Update each beat's relationship line. Note where the reading jumps without a performance to carry it, and where a later beat depends on an earlier performance (20's smile depends on 19's half-amused glance). | editor, director | beats, observations |
| 6 | **The discovery pass.** Find where the assembly cuts at the instant the audience has understood something. For each such cut, try a hold at rehearsal length and note what there would be to notice, or that nothing is there yet. | editor | hold candidates |
| 7 | **Dailies review.** Each new take at full length against the direction that produced it: did it do what was asked, and what else is in it? Verdict: select, alternate, reference only, or reject, with the reason. The editor then looks for other uses: another beat, a cutaway (`picture`), a reaction taken from elsewhere. | director, editor | verdicts |
| 8 | **In context.** Drop promising takes in as variants. Watch the span two beats either side, then follow the dependency links forward and back to the beats whose meaning changes. Any choice whose status rested on the old reading goes back to *testing*. | editor | variants, reopened choices |
| 9 | **The register.** Restate each affected choice: plays, open by design, testing or unavailable. | director | choices |
| 10 | **Rank the gaps.** The top three to five only. Rank by what the choice is worth to the film (the opening, the ending and the relationship's turns first), how unsettled it is, and how cheap its least work is. | director | the ranked list |
| 11 | **Least work.** For each ranked gap, the cheapest rung that could settle it (below). | director, editor | requests (drafted) |
| 12 | **Direction.** For any new take, direction written to the template in section 6. | director | requests (approved) |
| 13 | **Queue**, and the next round starts. | crew | jobs |

**The least-work ladder**, cheapest first:

1. An existing alternate, or an unused stretch of a take we already use.
2. A different use of an existing take: in another beat, held, reordered, or as a cutaway under the same sound.
3. Engine editing only: re-time, hold, or cut a different variant.
4. A rig rehearsal: block and direct it in the engine and judge it in the assembly. For timing, camera path and
   blocking, this is usually enough to decide.
5. A new generation. Use it only when the choice needs a photographic performance that the rig cannot stand in for
   in the assembly where it will be judged.

## 6. Direction for a new take

The director writes this first. The engine composes the generator's prompt from it, and the ledger records both,
verbatim.

- **Request, for choice, from observation:** the IDs.
- **The moment:** the beat and its source time; what the audience knows coming in; whom they are watching; what they
  should have time to discover.
- **Reference performance:** a take and a time range, a rig rehearsal at a commit, or a described real-world reference.
- **Carry through** from the adjacent shots: eyelines, the book and the page, the rucksack, the light, screen
  direction, the direction and speed of the train, each man's stillness or restlessness.
- **Change:** one or two things, stated as actions, plus what must not happen.
- **For the actor:** playable beats with times ("his eyes go back to the page; his thumb finds the line").
- **For the camera:** position, lens, locked off or travelling, and its path.
- **Duration and handles:** the length we will judge and the length to generate, with a second of head and tail.
- **Inputs:** frames from which render or rig rehearsal at which commit, and the references in order.
- **Judged in:** the assembly version and variant, at phone size, against which alternative.
- **Closes when:** one sentence that must become true in that assembly.

## 7. Request, accept, or leave open

- **Request more material** when the gap is ranked, every cheaper rung has been tried or plainly cannot settle it, we
  can name the reference performance and the assembly where we will judge it, and the closing sentence can be checked.
- **Accept the coverage** when the choice plays in context at phone size in two consecutive screenings (or wins one
  blind comparison against its alternative), and nothing downstream has reopened it. Imperfect photography (creep,
  soft edges) does not block acceptance if the drama plays. Technical fixes go on a separate list.
- **Leave a choice open by design** when the ambiguity is the point: when the Stranger is first noticed, what he is,
  what William carries off the train. Record the conditions that keep it open, for example "no lighting cue reveals
  either face" or "no return to the Stranger after William leaves". Each later request is checked against those
  conditions.
- **Call a choice unavailable** when a specific performance, angle, action or duration is missing. Say exactly which.
  It is a candidate gap, not a failure.
- **Reopen** when a new take changes a beat's "what the audience knows" or its relationship line. Every choice linked
  to the beats that depend on it goes back to *testing*.
- **Close a request** when the choice it was meant to unlock plays convincingly in context, meaning its closing
  sentence is true in the named assembly. A good take alone does not close a request.
- **The edit is final** when every choice plays, is open by design or is declined, and two whole-film screenings
  produce no gap worth ranking.

## 8. Discovery: the first timing studies

One editorial pass in every round asks a different question: where does the assembly cut at the instant the audience
has understood something, and what might they notice or feel if we stayed?

**The opening.** Give the audience something outside worth following. At night that can be as little as a row of
distant lit windows that stays with us while nearer objects pass quickly. A darker stretch of track lets the carriage
show more clearly in the glass. William and the Stranger are in their proper places from the first frame: William
reading, the Stranger across the aisle and a few seats back. No timed lighting cue unveils either face. On a second
viewing you may realise the Stranger was there much earlier than you first noticed him. Two exits are auditioned as
variants of the same opening:

- the wide (2), which tells us how to read what we have just seen;
- the thumb on the page (3), which leaves the impression uncertain a little longer.

**The ending.** Go straight from William leaving the carriage to the platform. Find him already walking, at the
ordinary pace of someone who has got off a train. For a few seconds the train and William travel in the same direction
at nearly the same speed, so he stays beside our window almost by accident. Then the train gathers speed and the
distance opens. The camera stays aboard. He does not look back, and has time to become an ordinary figure on a
platform again. Then black, with a little train sound before the first credit. The hold changes its subject: first
what William does after the encounter, then what it is to be carried away from him.

**The middle.** Look for quieter opportunities. After William goes back to the top of the page (14), the first second
says he has broken eye contact. A few more might let us feel what it costs the Stranger to stay sitting beside him.
Then some lines may want to come quickly. That variation makes the silences particular to these two people. These
become hold candidates in the register.

**The study.** Try an opening window of roughly half a minute and a walking platform ending of comparable length. The
lengths are deliberately generous. Build them with the existing engine: rough reflections, blocking, the rig's walk
and the train's sound. Watch them in the whole assembly, without a timecode, and mark where attention changes. That
screening determines the camera path, the performance needed and the eventual take lengths before any footage is
commissioned. It also tells us whether a 30-second window is one generated take, several joined under a passing dark
object, or the engine's exterior with a generated reflection laid into the glass.

**What this asks of the engine** (for whoever implements it; not part of this design pass):

- an exterior layer with parallax: distant lights crossing slowly, near objects quickly, and dark stretches;
- reflections showing both men in place from the first frame, without a reveal cue;
- a platform long enough for a walk, the rig walking at an ordinary pace, and the train's speed profile (matching,
  then pulling away);
- clips longer than their coverage (section 3);
- attention marks in the player.

### Built: the first timing study (2 December 2026)

`?screening=passenger-wide` and `?screening=passenger-thumb`: the whole assembly (cut G's takes) with the study's
changes (`client/dialogue/study.ts`), no timeline, no clock, no captions, and a **Mark** button (or the key k) for
each change of attention; at the end the marks are listed to copy (cut second, shot, event second). Rough by design:

- **The window, 30 s, from William's seat**, looking out and a little back. Rows of lit windows across the fields,
  70-130 m out, one in view for longer than the next takes to come; the line's masts passing about every 3 s; a darker
  stretch from 11 to 23 s with no near lights, in which the carriage's reflection strengthens. His own reflection sits
  at the right edge, the Stranger's further back across the aisle, from the first frame; nothing unveils either.
- **The two exits:** to the wide of the Stranger watching (2), or to the thumb on the page (3, with 2 left out).
- **The ending:** straight from 22 to the platform (23-25 left out). William walks along the middle of the platform at
  1.4 m/s, the way the train goes; the train pulls away at 0.15 m/s² (the film's is 0.25), so from about 3 s to 18 s he
  is level with our window, then falls behind. The camera is aboard, at the glass in the middle of his bay's window,
  turning at most 55° to keep him; he leaves the frame at about 23 s. After that the glass fills with the carriage as
  the station goes, and the Stranger's reflection is there. That return to him was not designed; it is a choice for
  the screening. Then black, the train under it, before the first credit (27).
- **What the geometry says:** from a side window, a man on a straight platform can only be kept for so long. He stays
  in view longer the further from the edge he walks (5.2 m out here) and the gentler the departure. Holding him as an
  ordinary figure for longer needs another view: looking back along the train from a door or the rear window, or a
  platform that curves away.
- **Try another camera:** `&ste=x,y,z&stt=x,y,z&stm=mm` (the window), `&spe=…&spt=…&spm=degrees&spmm=mm` (the
  platform). `&pass=beauty` shows the blocking without the photographs.

## 9. One full turn

An illustration. The take IDs, prompts and timings marked † are facts from the ledger and the sheet. The rest (the
round number, the screening marks, the verdicts and decisions) is invented to show how a turn runs.

**Going in.** Assembly L3 is cut G's takes with cut B's choices.

- C-01 *When does the audience first see the Stranger?* Status: unavailable. In L3 the cut decides it: the wide at
  5 s†. Missing: an opening long enough, with something to follow and both men in the glass.
- C-02 *After the window: the wide or the thumb?* Status: not yet a choice.
- C-03 *The ending: the Stranger alone (B), the notebook (A), standing on the platform (G), walking on the platform,
  or the camera stays (C-stay)?* Status: testing.

**Screening L3.** Two observations:

- O-12: the window lasts 5 s on black glass with nothing to follow, and the wide introduces the Stranger at the same
  instant for everyone.
- O-13: on the platform William stands still for 4.5 s, so nothing changes during the hold. g262 was directed "never
  moves"†.

**Try elsewhere first (rung 2).** The editor drops g131†, both men reflected side by side with lights sweeping across
them, into the opening. It is rejected within one viewing. At the opening the Stranger is not yet beside William: he
is across the aisle, a few seats back. Using it would show the end of the brush before the brush. The verdict is
recorded on g131 as "tried at the opening; wrong blocking". C-01 stays unavailable, now with a precise reason: no
reflection with the Stranger across the aisle.

**Rehearse (rung 4).** L4 has a 30-second engine window: distant lit windows, near poles, a dark stretch from about
12 s, and both men in the glass in their places. The two exits are variants. The ending is a 30-second engine walk.
At the screening, the director's first mark ("him") comes at 18 s. A second viewer marks at 9 s. A third marks nothing
until the wide.

- C-01 becomes open by design, with two conditions: the Stranger is present from the first frame, and no cue reveals
  him.
- The ripple, O-19: with the thumb exit, "I've been watching you" (8) means different things to different viewers.
  It confirms what some saw in the glass and surprises the rest. That is the same freedom.
- C-04 is new: *8, surprise or confirmation?* It is open by design. B's two-shot hold through 8 stays, because it
  lets each viewer check the Stranger's face against what they saw in the glass.
- C-02 becomes testing, leaning towards the thumb. The thumb is g32†, still provisional because its pages are blank†.
  That is a technical fix, not a dramatic gap.

**Direction (rung 5) for R-21, the opening window.** It is requested only now, because the rehearsal has settled the
path and the length.

- *For C-01, from O-12.*
- *The moment:* before any line. The audience knows nothing and is watching the night outside. They should have time
  to find William, and later the Stranger, by themselves.
- *Reference:* the L4 rig rehearsal at its commit, 0 to 30 s.
- *Carry through:* the carriage light and seat layout of g21†; William's book and posture from g32† and g141†; the
  Stranger's coat and stillness from g21†; the train travelling right to left as in g12†.
- *Change:* there is a world outside (distant lit windows that stay, near objects that pass), and both men are in the
  glass throughout. Nobody looks at the glass, and no light picks out a face.
- *For the actor:* William reads and turns no page. The Stranger sits and watches him, still.
- *For the camera:* locked off on the window, the same framing as the rehearsal.
- *Duration:* generated as three 10-second segments with handles, joined under the near objects.
- *Judged in:* L5, opening:thumb, against the L4 rehearsal.
- *Closes when:* in L5, viewers find the Stranger at different moments, and nobody is told where to look.

R-22, the walk, is written the same way, with g262's carriage window and William's costume carried through. What
changes: he walks at an ordinary pace, the same way as the train, never looking back.

**Dailies.** R-22 returns two takes. One does what was asked. In it William keeps walking past the end of the platform
lights and becomes a dark shape. The director selects it.

**The take that changes a decision elsewhere.** In L5 the walk now carries the ending by itself. With it, A's notebook
(24), the head shake (25) and the Stranger's look (23) all read as the film explaining itself. B-exit had already
proposed going straight to the platform†. The editor tries 22 → walk.

That ripple runs backwards:

- Without 24's "Waverley 22:47"†, nothing at the end confirms what the Stranger is. "More like an accountant" (20) and
  the ledger speech (18) stop being set-ups for a reveal and become the only evidence.
- So the Stranger's last face is g222†: "staring straight ahead with a still, expressionless face"†. Its direction was
  written for a stranger who will be seen again. Now it is his last word.
- C-05 opens: *Is the Stranger's last face the expressionless stare, or something that admits he lost?* C-06 reopens:
  20's hold (B: stays on William, "who likes the man despite himself"†) now has to carry more.

For the example, say the director decides:

- C-03 plays: 22 → walk, with no return to the Stranger. That becomes a condition on C-03.
- C-05 is ranked first next round. Least work: an unused stretch of g222†, whose last 0.04 s is all that is unused,
  so no. Next: a different use of g251†, the head shake, as a cutaway inside 22 under the same sound. Only if that
  fails does C-05 get a new take, directed as "he watches the space William left; nothing on his face moves until the
  doors close", and judged in L6 against L5.

**What the sheet now holds.** O-13 → C-03 → R-22 → its two takes → the verdict (select one, keep the other as an
alternate) → tried in L5, ending → C-03 plays → R-22 closed. The reopened C-05 and C-06 link back to O-24, the
observation made in L5, so next round's work starts from what the editor saw rather than from a list of shots.

## 10. Between rounds, in short

- **Kept:** every take, superseded ones included; every assembly version screened; the choices register with its
  conditions; every observation, linked; every request's full chain.
- **Carried forward:** the ranked gaps, the open requests, and the hold candidates.
- **Reopened automatically:** choices whose beats depend on a beat whose knowledge or relationship line changed.
- **Asked of every shot:** what happens in it, and what the audience should have time to discover for themselves.
