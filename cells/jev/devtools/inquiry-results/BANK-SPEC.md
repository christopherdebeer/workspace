# Wording bank for a "two runs" diagnosis experiment

You are writing realistic wording for one domain. Output ONE JSON file, nothing else.

## The situation every case describes
A process was run twice. Run 1 came out well; run 2 came out badly. The record shows exactly
three differences between the runs, one of each type:

- **order**: two specific steps were done in the opposite order in run 2.
- **start**: one condition that held *before the run began* was different in run 2.
- **item**: one piece of equipment or material was swapped for another of the *same nominal
  type or model* in run 2 (the record treats the two as the same thing).

A reader will be shown the differences plus some background sentences, and must judge which
difference (or which pair of differences in combination, or none of them) made the outcome differ.

## What to write
For your domain write 4 instances of each difference type (so 12 instances), and index them 1..4.
Instance i of order, start and item will sometimes appear together, so make order[i], start[i]
and item[i] things that could plausibly interact in pairs.

For EVERY instance:
- `label`: a short noun phrase naming the difference (e.g. "the order of salting and adding the starter").
- `run1`: a clause saying how it was in run 1 (e.g. "the starter went in before the salt").
- `run2`: a clause saying how it was in run 2.
- `live`: 2 background sentences. Each states a general fact about this process that makes it
  mechanistically plausible that THIS difference changes the outcome.
- `inert`: 2 background sentences. Each states a general fact that makes it implausible that
  THIS difference changes the outcome in this setup.

For every ORDER instance additionally:
- `defeat`: 2 sentences. defeat[k] must be readable alongside live[k]: live[k] remains true, but
  defeat[k] states a separate specific fact about these two runs or this setup that means the
  order could not have mattered this time. It must not simply contradict live[k].

`joint`: for each pair type and each index i, 2 sentences stating a general fact that the two
differences matter only in combination: neither one alone would change the outcome, both together would.
- `joint.order_start[i]` is about order[i] and start[i]
- `joint.order_item[i]` is about order[i] and item[i]
- `joint.start_item[i]` is about start[i] and item[i]

`unrecorded`: 3 sentences, each saying that something the record does not capture varies from
run to run in this process and is known to affect the outcome.

Also: `id` (given below), `setting` (1-2 sentences: what the process is and what a run is),
`good` (clause: how run 1 came out), `bad` (clause: how run 2 came out).

## Rules for the sentences
- Background facts only. Never say outright that something "was the cause", "explains the
  difference", "is irrelevant to the difference" or "did not cause it". The reader must infer.
- Each sentence stands alone, names the things concretely, and is at most 35 words.
- live/inert/defeat sentences mention only their own difference. joint sentences mention exactly their two.
- Vary the sentence openings and structure. Do not use a formula. Do not start inert sentences
  all with "Because" or all with a negation.
- Be technically plausible for the domain. Plain English, no bullet points inside strings.
- Do not use the words "run 1" or "run 2" inside live, inert, joint or unrecorded sentences.
  defeat sentences may refer to "both runs".

## Output format (exact keys)
{
 "id": "...", "setting": "...", "good": "...", "bad": "...",
 "order": [ {"label":"","run1":"","run2":"","live":["",""],"inert":["",""],"defeat":["",""]}, x4 ],
 "start": [ {"label":"","run1":"","run2":"","live":["",""],"inert":["",""]}, x4 ],
 "item":  [ {"label":"","run1":"","run2":"","live":["",""],"inert":["",""]}, x4 ],
 "joint": { "order_start": [["",""],["",""],["",""],["",""]], "order_item": [ x4 ], "start_item": [ x4 ] },
 "unrecorded": ["","",""]
}
Write valid JSON (check it parses) to the output path you are given.
