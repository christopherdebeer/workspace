# ADR-0101 — Native email for cells: readable addresses at parc.land

- **Status:** Proposed 2026-12-14. Nothing is built yet.
- **Depends on:** the cell contract (`docs/cell-contract.md`: slot 2 writes,
  slot 5 tools), reactions (§3.4.x of `docs/architecture.md`), granular consent
  (`docs/capability-consent.md`), the cell permission boundary
  (`platform/infra/dynamic-cell-control-plane.ts`).
- **Prior art:** `christopherdebeer/psst.im` (2016–2020), an SES → S3 → Lambda
  → DynamoDB email proxy with bot commands, masked addresses, IN/OUT threads,
  signature scrubbing and optional PGP. It was hand-deployed in eu-west-1 with
  no IaC. Its domain is now parked at EuroDNS.

---

## Context

Cells can take HTTP requests and serve tools to agents. They can't send or
receive email. Email is the one channel every person and service already
speaks, and many cells want it: capture/intake (input, regwatch), digests and
alerts from headless tool cells, and agents working a thread for their owner.

Four facts constrain the design:

1. **A cell can't reach SES.** The permission boundary allows logs, its own
   DynamoDB table, `events:PutEvents` (with source pinned to `cell-<id>`),
   `lambda:InvokeFunction` and S3. That is deliberate: cells get authority
   through IAM, never through credentials of their own. Email therefore has to
   be a **platform service** that cells reach through the two audited routes
   that already exist: gateway tools and source-attested bus events.
2. **DNS is on Namecheap**, not Route 53. Records are added by hand, once.
3. **The apex MX belongs to Namecheap email forwarding** today
   (`eforward1–5.registrar-servers.com`, SPF `include:spf.efwd.registrar-servers.com`).
   A domain has one MX set, so `@parc.land` addresses mean SES takes over the
   apex MX, and the mail service must carry on any forwarding that's in use.
4. **`*.on.parc.land` is a wildcard CNAME to CloudFront**, which also captures
   MX lookups, so per-cell mail domains under it are impossible. (This no
   longer matters given decision 1, but it rules out the alternative.)

## Decision

### 1. Addresses: readable random IDs at the apex

A cell's address is a **readable, random, unguessable ID at `parc.land`**:
`quiet-heron-7f3k@parc.land`. Two dictionary words plus four base32 characters
give about 2^34 combinations at a 2k-word list. That is easy to read aloud and
type, and hard to enumerate.

- The address carries no owner or cell name. The mapping lives only in the
  mail service's table: `ADDR#<local>` → `{owner, cellId, label, createdAt, state}`.
- A cell can hold several addresses, one per purpose ("newsletter intake",
  "alerts to Bob"), as psst's `NEW` did. Each one can be retired
  independently. A retired address bounces; it is never reused.
- An owner can also mint addresses that land in their own slice with no cell
  attached (an inbox).
- Reserved local parts (`postmaster`, `abuse`, `hostmaster`, plus any
  addresses carried over from Namecheap forwarding, see §6) never resolve to
  an ID.
- Sub-addressing `<id>+<token>@parc.land` carries the thread token (§4).

### 2. The `mail` service (tier-1)

A new `HttpServiceCell` named `mail`, wired in `lib/platform-stack.ts`, with
its own table (addresses, threads, rate counters, suppression list) and an S3
prefix for raw messages and attachments. It uses SDK v2 with the lazy
`__setX` seam, like every platform module. Region is **us-east-1**: the stack
lives there and SES receiving is supported there.

Commands (gateway targets `mail.*`):

| Command | Kind | Scope | Purpose |
|---|---|---|---|
| `mail.addresses` | read | `mail:read` | list your addresses (cell, label, state) |
| `mail.mint` | act | `mail:manage` | new address for a cell or for your inbox |
| `mail.retire` | act | `mail:manage` | retire an address |
| `mail.allow` | act | `mail:manage` | edit who may send *to* an address |
| `mail.send` | act | `mail:send` | send from one of your addresses |
| `mail.grant` | act | `mail:manage` | let a cell send to recipients beyond your own addresses |

The new granular scopes go through the existing consent screen and
incremental authorization. `mail:send` from a cell-redirect token is capped by
`cellCeiling`, as for every scope.

### 3. Inbound

```
sender ─SMTP─▶ SES (us-east-1, receipt rule set)
                 ├─ S3: mail/raw/<messageId>
                 └─ invoke mail service (event)
                       ├─ verdicts: SPF / DKIM / DMARC / spam / virus
                       ├─ resolve local part → {owner, cellId}
                       ├─ sender allow-list check
                       ├─ parse (mailparser), attachments → S3
                       ├─ write fact mail/in/<cellId|inbox>/<id>  (type: email)
                       └─ if the cell declares onMail: cells.callCellTool
```

- **The fact is always written first** ("reference, not copy"). Value:
  `{from, to, subject, text, html?, date, messageId, inReplyTo?, thread?,
  attachments: [{name, type, size, ref}], verdicts}`. `text` falls back to an
  HTML-to-text rendering, because psst crashed on HTML-only mail.
- Every inbound fact carries `_meta.untrusted: true`. Mail bodies reach
  agents, so they are a prompt-injection route. Surfaces and agent harnesses
  must present them as data.
- **Default policy: owner-only.** An address accepts mail only from its
  owner's verified addresses (§5) that pass DMARC. Each address has an
  allow-list (exact addresses or `@domain`), edited with `mail.allow` and
  stored in the mail table, not the slice, so a cell can't widen its own
  intake. Mail that is refused gets a quiet SES bounce, or is dropped when it
  is spam. It is never written to the slice.
- Spam or virus `FAIL` is always dropped. The SES maximum is 40 MB; we cap at
  10 MB and reject above that.

**How cells react**, two ways, both optional:
- *Declarative:* a subscription with `match: {type: 'email', keyPrefix:
  'mail/in/<cellId>/'}` invoking a declared action. This needs no platform
  change.
- *Code:* a cell declares an `onMail` tool (slot 5). The mail service calls it
  through `cells.callCellTool` with `x-cell-caller: platform/mail` and the
  fact key. The cell reads the fact through its own `LeadingKeys`-scoped
  reader, so the body never travels in the invoke.

### 4. Outbound and threads

- **From agents and the UI:** `act("mail.send", {from, to, subject, text|html,
  replyTo?, inReplyTo?})`.
- **From cells:** a `mail.send.requested` bus event. The event rule pins
  `source` to the `cell-` prefix. The service resolves the cell's owner
  through `cells.resolveCell` and never trusts the event body. The send goes
  out from one of that cell's addresses.

Policy, checked in order:
1. `from` must be an active address belonging to the caller, or to the cell.
2. Recipients must be the owner's own verified addresses, **or** covered by a
   `mail.grant` the owner issued to that cell. A grant names recipients
   (exact, `@domain` or `*`), has an expiry, and has a daily cap.
3. Rate limits per cell and per owner (default 50 a day for a cell, 200 a day
   for an owner), plus a suppression list fed by SES bounce and complaint
   notifications.
4. Every send is recorded as `mail/out/<id>`, type `email`, with
   `direction: 'out'` and the SES message id.

**Threads.** An outbound message carries `Reply-To: <id>+<token>@parc.land`,
where the token maps to `THREAD#<token>` → `{owner, cellId, counterpart}`.
Replies route back to the same cell and are linked to the thread
(`link(mail/in/…, mail/out/…, 'replyTo')`). A thread admits its counterpart
past the owner-only allow-list, but only for replies on that token. This is
psst's IN/OUT thread model, kept as substrate facts and edges instead of a
private table.

SES leaves the **sandbox** only after a production-access request on the
account, which is needed for any recipient who is not verified. Phase 4 sends
only to the owner's addresses, which are verified as SES identities, so it
works in the sandbox. Phase 5 needs the request.

### 5. Verified owner addresses

Owners register their own addresses with `mail.verify`, which sends a
confirmation link through SES. Those addresses do three things: they are
senders allowed to every address the owner holds, they are recipients that
need no grant, and (while in the sandbox) they are SES-verified identities.

### 6. DNS, and taking over the apex MX

These records are added once in Namecheap:

| Record | Value |
|---|---|
| `parc.land MX 10` | `inbound-smtp.us-east-1.amazonaws.com` (**replaces** the five `eforward` MX records) |
| `parc.land TXT` | `v=spf1 include:amazonses.com ~all` (replaces the efwd SPF) |
| `<k1..k3>._domainkey.parc.land CNAME` | `<k>.dkim.amazonses.com` (Easy DKIM) |
| `bounce.parc.land MX` / `TXT` | custom MAIL FROM: `feedback-smtp.us-east-1.amazonses.com` / `v=spf1 include:amazonses.com ~all` |
| `_dmarc.parc.land TXT` | `v=DMARC1; p=none; rua=mailto:dmarc@parc.land` (move to `quarantine` once reports are clean) |

**Namecheap forwarding stops when the MX moves.** Before the cut-over, every
alias in use is copied into the mail table as a *forward* entry,
`ADDR#<alias>` → `{forward: '<destination>'}`, which the service re-sends
through SES. The rewrite keeps `From` on parc.land and puts the original
sender in `Reply-To`, so DMARC still passes. Those local parts are reserved.
The cut-over sequence:
1. Verify the domain and DKIM in SES (the DKIM records can go in alongside the
   old MX).
2. Deploy the mail service with the forward entries.
3. Swap the MX and SPF records.
4. Test each forwarded alias.
5. Leave Namecheap forwarding configured, unused, for a week as a fallback
   (switching back is just restoring the MX records).

### 7. Lessons carried over from psst.im

- Never assume `mail.text`; render HTML to text (psst's critical bug).
- Bot commands in subject lines were clever but brittle. Here everything is a
  tool or an act target, and email is just transport.
- No hand-deployed infrastructure: SES identity, receipt rules, bucket and
  rules are all CDK in `PlatformStack`.
- Signature scrubbing and PGP-to-recipient are good *cell* features (a
  `@c15r/psst` cell could be rebuilt on this platform), not platform features.

## Phases

1. **Infra:** SES domain identity with DKIM and MAIL FROM, receipt rule set,
   raw bucket prefix, the `mail` service skeleton, scopes registered.
   *No DNS change except DKIM.*
2. **Inbound to the slice:** forward entries, MX cut-over, `mail.mint`,
   `mail.verify`, owner-only intake, `email` facts and type, subscriptions
   work.
3. **Cells:** cell-bound addresses, `onMail` delivery, an `email` type
   renderer in home.
4. **Outbound to the owner:** `mail.send` plus `mail.send.requested`, rate
   limits, suppression, `mail/out` facts. Works in the SES sandbox.
5. **Any recipient:** `mail.grant`, threads with sub-address tokens, SES
   production access, bounce and complaint handling, DMARC to `quarantine`.

## Consequences

- Cells get email without gaining any IAM permission. Authority stays with
  the mail service and is granted by the owner as data.
- The apex MX becomes platform infrastructure. A mail-service outage now
  delays personal forwarded mail (SES retries for up to 14 days), so
  forwarding needs a CloudWatch alarm on delivery failures.
- Reputation is shared: one cell's abusive sending hurts every parc.land
  address. Grants, caps, the suppression list and the owner-only default are
  the controls for that.

## Open questions

- Which Namecheap forwarding aliases are in use, and where do they go?
  (They're visible only in the Namecheap dashboard.)
- Should the word list be themed (park/nature, to match the "parc" name) or
  neutral?
