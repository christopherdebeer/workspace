# ADR-0101 — Native email for cells: readable addresses at parc.land

- **Status:** Accepted 2026-12-14. Phases 1, 1b, 2 and 3 built (`services/mail`,
  `services/auth/email.ts`, `lib/platform-stack.ts` behind `PLATFORM_MAIL_DOMAIN`);
  phases 4–5 not started. Phase 5 is gated on the follow-ups below.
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
3. **A domain has one MX set**, so `@parc.land` addresses mean SES takes over
   the apex MX. (Namecheap's forwarding records looked like they owned it; on
   checking, no forwarding was in use, so nothing had to be carried over: §6.)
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
- Reserved local parts (`postmaster`, `abuse`, `hostmaster` and the rest of
  `RESERVED_LOCALS`) never resolve to anyone.
- Sub-addressing `<id>+<token>@parc.land` carries the thread token (§4).


### 1a. Vanity addresses, from the start

Admin-granted readable names (`drive@`, `alice@`) live in the same table as
random IDs, with no special path:

```
ADDR#<local> → { kind: random | vanity | system | reserved,
                 owner?, cellId?, state: active | retired, grantedBy?, createdAt }
```

- **Identity is never parsed from a local part.** Delivery is one lookup,
  whatever the address looks like. (ADR-0096 is the counter-example: the
  `<owner>-<name>` host label was split in nine places and a vanity host broke
  them all.)
- **Disjoint namespaces by shape.** A vanity name may not match the random
  shape `word-word-xxxx`, so the two never collide.
- **A username's local part belongs to that user alone.** `c15r@parc.land`
  can only be granted to `c15r`; this is a check at grant time, not an address
  minted for every user.
- **Tombstones.** A retired address, of any kind, is never reassigned: mail
  meant for a past owner, above all a recovery link, must not reach a new one.
- **Admin-only grants**, checked against `AUTH_ADMIN_USERNAMES`, with
  `grantedBy` on the row. The policy (`vanityRefusal`) ships in phase 1; the
  grant command ships in phase 3.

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
                       └─ emit mail.received ─▶ workspace writes
                          mail/in/<local>/<sesMessageId>  (type: email)
                       (phase 3: if the cell declares onMail: cells.callCellTool)
```

*As built (phase 2).* The mail service never touches the substrate: it emits
`mail.received {owner, key, value, tags}` and the workspace handler writes the
fact. The route pins `source` to `mail` (IAM-attested) and the handler
re-checks it, accepting only keys under `mail/in/`. This keeps the call graph
acyclic (workspace already reaches auth, auth reaches mail). The key is
`mail/in/<local>/<sesMessageId>`, so a cell's addresses group by local part.
The owner's verified account email (auth's recovery email) reaches mail as
`auth.email.verified` and is the default allowed sender; `mail.verify` for
extra addresses is folded into `mail.allow` for now. The HTML part and
attachments are written to the mail bucket (`bodies/`, `attachments/`) and the
fact carries their refs; `text` is capped at 64 KB (`textTruncated`).
Untrusted is the tag `untrusted` on the fact (`_meta.tags`).

- **A fact is one destination, not a given** (superseded by §3b: the
  address's destinations decide whether a fact is written at all). The
  message value, as a fact or as a cell's `onMail` input:
  `{from, to, subject, text, html?, date, messageId, inReplyTo?, thread?,
  attachments: [{name, type, size, ref}], verdicts}`. `text` falls back to an
  HTML-to-text rendering, because psst crashed on HTML-only mail.
- Every inbound fact is tagged `untrusted`. Mail bodies reach
  agents, so they are a prompt-injection route. Surfaces and agent harnesses
  must present them as data.
- **Default policy: owner-only.** An address accepts mail only from its
  owner's verified addresses (§5) that pass DMARC. Each address has an
  allow-list (exact addresses or `@domain`), edited with `mail.allow` and
  stored in the mail table, not the slice, so a cell can't widen its own
  intake. Refused mail is dropped, never bounced (a bounce to a forged sender
  is backscatter), and never written to the slice. §3a opens this up.
- Spam or virus `FAIL` is always dropped. The SES maximum is 40 MB; we cap at
  10 MB and drop above that.

### 3a. Mail from arbitrary senders (phase 3)

Vanity addresses (`c15r@`) and public-facing cell addresses (newsletters,
forms) need strangers to get through. Each address has an **intake mode**,
set by its owner with `mail.intake` and stored in the mail table, so a cell
never widens its own intake:

| Mode | Known sender | Authenticated stranger | Default for |
|---|---|---|---|
| `owner` | delivered | dropped | minted (random) addresses |
| `screen` | delivered | **held** for approval | vanity addresses |
| `open` | delivered | delivered, within caps | — |

- *Known sender* = the owner's verified email or an allow-list rule, **and**
  the header From is authenticated: DMARC PASS, or, where the domain
  publishes no DMARC policy, SPF alignment (SPF passed for an envelope sender
  in the From domain or a subdomain of it). An explicit DMARC FAIL is never
  aligned. Without alignment a matching From is just a string, so it is
  treated as a stranger.
- *Authenticated stranger* = SPF or DKIM passed and DMARC did not explicitly
  fail. This claims no identity, only that the mail isn't trivially forged.
  Anything less is dropped in every mode.
- *Caps* on strangers (screen and open): 200 a day per address, 20 an hour
  per sender per address, counted in the mail table's TTL'd rate rows. Known
  senders aren't counted.
- *Held mail* (screen): the parsed message is parked in the mail bucket
  (`held/<id>/<local>.json`, 31-day lifecycle), a `HELD#<local>` row records
  it (TTL 30 days), and a small `mail/held/<local>/<id>` fact (sender,
  subject, a 280-character preview, the `mail.approve` call to make; no body)
  is written with a 30-day delete timer. `mail.approve {address, sender}`
  adds the rule to the allow-list and releases every held message it matches:
  each becomes `mail/in/…` (and goes to the cell's `onMail`), and the held
  fact is superseded. Unapproved mail simply expires.
- Every email fact records how its sender got in: `sender: owner | allowed |
  stranger`.

**Vanity addresses.** `mail.claim` lets a user claim their own username's
address (`c15r@parc.land`) themselves; it starts in `screen`. Other names come
from `mail.grantVanity`, admin-only (`MAIL_ADMIN_USERNAMES`). The username rule
needs no lookup into auth: usernames are `[a-z0-9]+`, so a plain alphanumeric
name is held for the user who has, or will register, that username, unless
auth reserves it as a username nobody can register (`RESERVED_USERNAMES`, now
in `platform/runtime/usernames.ts`). Names with a `.` or `-` can never be
usernames and are free to grant. A platform name like `drive@` therefore needs
`drive` added to the reserved usernames first, which is the right gate anyway.

### 3b. Destinations: forward, fact, or the cell (phase 3)

Intake decides *who* gets through; an address's **destinations** decide where
admitted mail goes. Nothing is written by default that the owner didn't ask
for.

| Address | Destination | Default |
|---|---|---|
| not bound to a cell | `forward` and/or `fact` (`mail.deliver`) | vanity → `forward`, minted → `fact` |
| bound to a cell | the cell's `onMail`, which decides what to keep | — |

- **forward.** The mail service rebuilds the message (text, HTML,
  attachments up to 7 MB; larger ones are listed, not attached) and sends it
  to the owner's verified email with `From: "<sender> via parc.land"
  <local@domain>`, a one-line banner, and `Reply-To:
  <local>+r-<token>@domain`. SES only sends as the platform domain, so a
  sender's own From can't be kept, and the original DKIM signature doesn't
  survive forwarding anyway. Capped at 200 forwards an hour per owner.
- **Replies go back through parc.land.** The token maps to `THREAD#<token>` →
  `{owner, local, counterpart, subject, messageId}` (TTL 180 days). Mail to a
  reply address is accepted only from the owner's verified email with an
  aligned From; it is rebuilt from parsed parts (subject, text, HTML,
  attachments; our banner stripped from quoted text) and sent to the
  counterpart from `<local>@domain` with `In-Reply-To`/`References`. Nothing
  from the owner's mail client, their address included, reaches the sender.
  Anyone else writing to a reply address is dropped. Capped at 100 replies an
  hour per owner. This is §4's thread model, scoped to replies on forwarded
  mail; replying to arbitrary recipients stays phase 5.
- **fact.** `mail.received` → the workspace writes `mail/in/<local>/<id>`, as
  before.
- **cell.** The mail service calls `cells.callCellTool {cellId, tool:
  'onMail', args: {address, message}}` itself, as the owner, after ownership
  was checked at mint time. `message` is the parsed value above (text capped
  at 64 KB, attachments by mail-bucket ref). The cell writes a fact, or
  anything else, only if it chooses to. Best-effort: a missing or failing
  `onMail` is logged, not retried.
- **Held mail.** Fact and cell addresses get the `mail/held/…` fact.
  Forwarding addresses instead mail the owner a notice from no-reply@ (at
  most one per sender per address per day). Its link
  (`/auth/mail/approve?t=…`, token stored as its sha256 in the mail table,
  valid for the hold) shows the address and sender, and approves only after
  a passkey sign-in as the owner: auth proves who is asking and calls
  `mail.approveByToken` with that identity. Approving, by link or with
  `mail.approve`, releases held mail to the address's destinations and
  retires any held fact (`mail.held.released`).

**How cells react**, two ways, both optional:
- *Declarative:* a subscription with `match: {type: 'email', keyPrefix:
  'mail/in/<cellId>/'}` invoking a declared action. This needs no platform
  change.
- *Code:* a cell declares an `onMail` tool (slot 5) and the owner binds an
  address to it (`mail.mint {cell}`, ownership checked with
  `cells.resolveCell`). *As built (§3b):* the mail service calls `onMail`
  with the parsed message, as the owner (`x-cell-caller` is the owner, the
  reaction-delivery precedent; no special case in `authorizeAccess`), and
  writes nothing itself. Held mail reaches `onMail` only on release.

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

The account already has SES **production access** in us-east-1 (granted for
psst.im: 10,000 a day, 5 a second), so no phase waits on a sandbox exit. The
grants, caps and suppression list are what protect reputation.

### 4a. Notices from a cell to its users (built ahead of phase 4)

`mail.send` stays unbuilt. What Shelved needed was smaller: tell a reader that
someone has asked for their book. A listed cell emits
`mail.notice.requested {id, user, line}` and the mail service does the rest.

- **Which cells:** only those in `MAIL_NOTICE_CELLS`, set in the platform stack
  (today, Shelved). The event's `source` is IAM-pinned to `cell-<id>`.
- **To whom:** a username. The service looks up that account's verified email;
  the cell never learns the address, or whether there is one.
- **What:** one line of plain text, stripped of control characters and anything
  a mail app would turn into a link, since it can carry another user's words.
  The link comes from the stack, not the event.
- **How many:** 10 a day per recipient and 200 a day per cell, counted apart from
  system mail so notices can't use up the recovery allowance. Each `id` is sent
  at most once.
- **Opting out** is the cell's job. Shelved has a switch on My shelf.

### 5. Verified owner addresses

Owners register their own addresses with `mail.verify`, which sends a
confirmation link through SES. Those addresses do two things: they are
senders allowed to every address the owner holds, and they are recipients that
need no grant.

### 6. DNS, and taking over the apex MX

These records are added once in Namecheap:

| Record | Value |
|---|---|
| `parc.land MX 10` | `inbound-smtp.us-east-1.amazonaws.com` (**replaces** the five `eforward` MX records) |
| `parc.land TXT` | `v=spf1 include:amazonses.com ~all` (replaces the efwd SPF) |
| `<k1..k3>._domainkey.parc.land CNAME` | `<k>.dkim.amazonses.com` (Easy DKIM) |
| `bounce.parc.land MX` / `TXT` | custom MAIL FROM: `feedback-smtp.us-east-1.amazonses.com` / `v=spf1 include:amazonses.com ~all` |
| `_dmarc.parc.land TXT` | `v=DMARC1; p=none; rua=mailto:dmarc@parc.land` (move to `quarantine` once reports are clean) |

parc.land had no MX before this (registrar default, no forwarding in use),
so there is nothing to carry over. The DKIM, MAIL FROM, SPF and DMARC records
can go in at phase 1; the apex MX goes in at phase 2, right before the receipt
rule set is activated. The deploy prints every record as a stack output
(`MailDkim1–3`, `MailFromMx`, `MailFromSpf`, `MailApexSpf`, `MailDmarc`,
`MailInboundMx`).

### 7. Lessons carried over from psst.im

- Never assume `mail.text`; render HTML to text (psst's critical bug).
- Bot commands in subject lines were clever but brittle. Here everything is a
  tool or an act target, and email is just transport.
- No hand-deployed infrastructure: SES identity, receipt rules, bucket and
  rules are all CDK in `PlatformStack`.
- Signature scrubbing and PGP-to-recipient are good *cell* features (a
  `@c15r/psst` cell could be rebuilt on this platform), not platform features.


### 8. Platform mail: auth signup, verification, recovery

The platform itself is the first sender. `mail.sendSystem {to, template, vars}`
sends from `no-reply@parc.land` with fixed templates (`verify`, `recovery`,
`signin`, `notice`), text and HTML both. Guards:

- **Peers only.** The command is reachable by direct invoke from allow-listed
  services (`auth.allow(mail)`); the mail service has no public route, and its
  `httpCommandGuard` hides every command from HTTP.
- **Links must be https on the platform origin** (`MAIL_LINK_ORIGIN`), so a
  bug in a caller can't turn `no-reply@` into a phishing relay.
- **Rate limits:** 5 an hour per recipient, 500 an hour overall.
- **One recipient, never `@parc.land`**, so system mail can't loop into intake.

**Phase 1b (built): auth uses it.**

- *Signup:* an optional recovery email beside the username. After the passkey
  registers, auth mails a `verify` link. Existing accounts start the same
  flow with the `auth.startEmailVerification` tool (`auth.emailStatus` reads
  it back).
- *Binding needs the passkey too.* The link opens `/auth/email/verify`, which
  asks for a passkey sign-in and then posts `/auth/email/confirm {token,
  sessionId}`; the address binds only if the signed-in account is the one the
  link was issued for. Otherwise anyone holding a token (an agent, a cell, a
  leaked credential) could attach their own inbox and "recover" the account —
  turning a narrow token into the whole account.
- *Uniqueness:* one verified address per account and one account per address
  (`EMAIL#<email>` index row, claimed conditionally). Changing it releases the
  old one.
- *Recovery:* "Lost your passkey?" posts `/auth/recover/start {email}`, which
  answers the same way whether or not the address is known, and mails a
  `recovery` link only to a verified address. The link opens
  `/auth/recover?t=`; the page strips the token from the address bar and runs
  `/webauthn/recover/options` → `/webauthn/recover/verify`, which register a
  **new passkey on the existing user** (same user handle, existing passkeys
  excluded). Other passkeys keep working.
- *Tokens:* 32 random bytes, stored only as sha256 (`OTT#<hash>`), TTL'd
  (verify 30 min, recovery 15 min), single-use by an atomic conditional
  delete. The recovery token is peeked at options time and consumed only after
  the passkey verifies, so a failed ceremony doesn't burn the link and a link
  adds at most one passkey.
- *Events:* `auth.email.verified`, `auth.user.recovered`.
- *Not yet:* removing old passkeys after a recovery (a lost device may be a
  stolen one), and a settings surface in home for the recovery address. SES is already in
production in us-east-1, so `sendSystem` reaches any recipient.

## Phases

1. **Infra (built):** SES domain identity with DKIM and MAIL FROM, inactive
   receipt rule set, mail bucket, the `mail` service with `sendSystem` and
   `resolveAddress`, seeded system/reserved rows, the vanity policy, inbound
   summaries (logged, not yet written). *DNS: DKIM, MAIL FROM, SPF, DMARC.*
1b. **Auth mail (built):** verified email on the auth user, verification and
   recovery flows calling `mail.sendSystem`.
2. **Inbound to the slice (built):** `mail.mint`, `mail.addresses`,
   `mail.retire`, `mail.allow` as gateway tools; owner-only intake (DMARC pass
   + owner email or allow-list); `email` facts via `mail.received`. Going live
   is manual: the apex MX record, then activating the rule set
   (`aws ses set-active-receipt-rule-set --rule-set-name parc-mail-production`)
   once no other set is active in us-east-1.
3. **Cells and strangers (built):** intake modes (§3a) with the hold queue and
   `mail.approve`, `mail.claim` and `mail.grantVanity`; destinations (§3b):
   forwarding with replies relayed through parc.land, held-mail notices with
   a passkey approval link, cell-bound addresses whose `onMail` decides what
   to keep; the `email` type and renderer in home.
4. **Outbound to the owner:** `mail.send` plus `mail.send.requested`, rate
   limits, suppression, `mail/out` facts.
5. **Any recipient:** `mail.grant`, threads with sub-address tokens, bounce
   and complaint handling, DMARC to `quarantine`.

## Consequences

- Cells get email without gaining any IAM permission. Authority stays with
  the mail service and is granted by the owner as data.
- The apex MX becomes platform infrastructure. A mail-service outage delays
  inbound mail (senders retry for days), and once recovery runs on email it
  also blocks account recovery, so the service needs an alarm on errors.
- Reputation is shared: one cell's abusive sending hurts every parc.land
  address. Grants, caps, the suppression list and the owner-only default are
  the controls for that.

## Follow-ups (from the Docket review, 2026-12-14)

- **SES suspends the account, not the domain.** Bounces past ~5% or complaints
  past ~0.1% put the whole AWS account under review, which would stop
  `no-reply@` and with it account recovery. *Built:* two configuration sets
  with reputation metrics (`parc-system-*` for the platform's own mail,
  `parc-relay-*` for forwards and replies) and account-level alarms at 3%
  bounces and 0.05% complaints. *Still before phase 5:* third-party sending
  from a separate account. Commerce mail to buyers is out of scope:
  storefronts send from their own domains through their own provider.
- **Cell delivery can lose mail.** A failing `onMail` is logged, not retried.
  *Built:* a cell-bound address can add destinations beside the cell
  (`mail.deliver {to: ['fact']}` keeps a durable copy), and when the call
  fails and there is no fact destination, the message is written as a fact
  anyway, marked `cellError`.
- **Alarms reach the platform owner.** *Built:* every platform alarm (errors
  in each tier-1 service and the substrate's background functions, SES
  reputation) notifies the `PlatformAlarms` topic. The mail service mails each
  state change to the admins' (`MAIL_ADMIN_USERNAMES`) verified emails. An
  alarm about mail or SES itself may not get through that way, so
  `PLATFORM_ALARM_EMAIL` subscribes an out-of-band inbox to the topic.
- **Personal data in mail.** Facts written from mail are indexed and linked
  like any other knowledge. Mail carrying customer data needs a class that is
  kept out of the search index, has a delete timer and a retention policy.
  This is a platform fact class, not a mail feature.
- **Mail-triggered actions.** `untrusted` marks the content; any action an
  agent takes because of mail (refunds, reroutes, spend) stays behind owner
  approval.

## Open questions

- None open. (Settled 2026-12-14: no existing forwarding on parc.land; the
  word list is park/nature-themed.)
