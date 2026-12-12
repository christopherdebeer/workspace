# Dropship lab (`@c15r/dropship`)

*Started 2026-12-12. This is an instrument for testing hypotheses about dropshipping. It is not a store.*

## The one inequality

> **cost to acquire a customer (CPC ÷ CVR) < contribution per order before ads**

Storefronts, suppliers and fulfilment are all off the shelf. Everything we test should feed one side of this inequality, at the lowest possible cost, before any commitment.

Worked example, using live tool output:
- A $35 item with $8 product cost, $4 shipping and 10% duty leaves a **contribution of $18.88**.
- At Meta-typical CPC $1.20 and 1.5% CVR, **CPA is $80**.
- So the max affordable CPC is $0.28, or the minimum CVR needed is 6.3%.

That is why low-price-point dropshipping mostly fails. The lab bakes this check into every experiment's criteria.

## Cell

| | |
|---|---|
| Source | `cells/dropship/` (`index.ts`, `lib/{store,model,tools}.ts`, `shared/econ.ts`, `client/main.tsx`) |
| Page | https://parc.land/@c15r/dropship/ with two tabs: **Calculator** (offline, runs `shared/econ`) and **Lab** (sign in) |
| Tests | `tests/dropship-econ.test.ts` |
| Facts | `dropship/hyp/<id>`, `dropship/product/<id>`, `dropship/exp/<id>`, `dropship/obs/<exp>/<id>` (types `ds-*`, `types.json`) |
| Writes | Organ path (asynchronous), with `@c15r/dropship` provenance |

**Tools** (`@c15r/dropship.*`):

- **Read-only:**
  - `overview`
  - `unit_economics` (public, pure; optional `cpcs[]×cvrs[]` sensitivity grid)
  - `playbooks` (public)
  - `list_hypotheses`, `list_products` (ranked by the max CPC each product can afford at an assumed CVR)
  - `get_product`, `list_experiments`, `get_experiment`
- **Changes data:**
  - `seed` (opening programme h0–h6)
  - `create_hypothesis`, `set_hypothesis_status`
  - `add_product`, `update_product`
  - `create_experiment`: kill and success criteria default from the level's playbook and are *derived from the first product's economics*
  - `set_experiment_status`
  - `log_observation`: increments; batch via `observations[]`
  - `evaluate`: aggregates observations; Wilson 95% intervals on CTR and CVR; decision `kill | scale | continue | stop-budget`; per-variant breakdown; records the decision
  - `retire`: reversible supersede; an experiment cascades to its observations

**Experiment ladder:**

| Level | Name | What it is |
|---|---|---|
| L0 | Desk model | No spend |
| L1 | Smoke test | Honest waitlist; no payment taken |
| L2 | Capped real sale | 20–50 orders |
| L3 | Agent loop | Agent runs it; a human approves every spend |

Decisions are recommendations: spend changes stay human-approved.

## Opening hypotheses (seeded)

- **h0-core:** the inequality holds for some product/channel pair at small scale.
- **h1-signals:** trend signals predict CTR (Spearman ρ ≥ 0.5 over ≥ 8 products).
- **h2-creative:** creative explains more CTR variance than product choice.
- **h3-ai-creative:** AI creative CPC is ≤ 1.2× the baseline creative's.
- **h4-hidden-costs:** realised contribution is ≥ 0.75× the modelled contribution over 20+ orders.
- **h5-agent-loop:** under 30 human minutes per product tested, with ≥ 80% decision agreement between agent and human.
- **h6-organic:** organic cost per signup is below paid.

## Landscape notes (research pass, 2026-12-12)

Vendor benchmarks, directional only.

**Ad benchmarks:**
- Meta e-commerce:
  - CPM about $13–15, rising about 13–20% YoY.
  - CPC about $0.9–1.4.
  - CTR 1–1.7%.
  - Click→purchase about 1.5%.
- TikTok: CPM median about $4–9, CPC about $1, CTR 0.6–0.85%.
- Q4 CPMs run 22–30% higher.
- Shopify store conversion is about 1.3–1.8%. Paid-channel AOV median is about $61.

**Fees and dispute limits:**
- Card fees: 2.9% + 30¢ (Shopify Basic, Stripe US).
- Stripe charges $15 per dispute.
- Visa's VAMP "excessive" threshold has been 1.5% since 1 Apr 2026. Some acquirers set lower limits.

**Customs and tariffs:**
- **US:** de minimis suspended since 29 Aug 2025, made indefinite for post on 24 Jun 2026, and ends by statute 1 Jul 2027. Section 301 tariffs replaced the IEEPA tariffs after the 20 Feb 2026 Supreme Court ruling. China-to-US direct shipping needs DDP pricing with duty included, or US-warehoused stock.
- **EU:** €3 duty per item on consignments ≤ €150 since 1 Jul 2026. The €150 threshold is abolished from Jul 2028.
- **UK:** £135 duty relief removed by Oct 2028.

**Suppliers with real APIs:**
- **CJ Dropshipping:** points-based quota since 1 Jun 2026. **API access is revoked after 30 days with no transactions**, which matters for experiments that run intermittently.
- **AliExpress DS:** app category approval required.
- **Printful / Printify:** the cleanest all-API option.
- **AutoDS:** paid API with approval.
- **Zendrop / Spocket:** effectively no API.

**Demand signals:**
- Official access is sparse:
  - Google Trends API is still alpha.
  - Meta Ad Library API covers EU or political ads only.
  - TikTok Creative Center has no API.
  - Amazon PA-API was retired May 2026.
  - Reddit requires approval.
- FastMoss has a real API (TikTok Shop data, MCP available).
- **Implication:** first-party signals (our own CTR/CPC from L1 tests) are the primary signal. Third-party trend data only proposes candidates.

**Ad APIs:**
- Meta Marketing API: Advantage+ Shopping campaign creation via API is deprecated (v25). New sales campaigns use `OUTCOME_SALES` + `advantage_state_info`.
- TikTok minimums: **$50/day per campaign, $20/day per ad group**.
- New accounts get banned often. Verify the business, warm the account up, cap budget changes, and never create new accounts to get around a ban.

**Legal:**
- FTC Mail Order Rule: you need a reasonable basis for stated ship times, otherwise the 30-day default applies.
- UK/EU: 30-day default delivery and 14-day cancellation for distance sales.
- Fake or AI-made reviews are banned (FTC 2024 rule; UK DMCC Act).
- AI ad labels:
  - TikTok's AI toggle **resets when you duplicate a campaign**, so automation must set it on every new ad.
  - EU AI Act Art. 50 transparency obligations apply from 2 Aug 2026.

**Channel changes:**
- Shopify product data now flows to ChatGPT, Gemini and Copilot (Agentic Storefronts and the Universal Commerce Protocol, UCP). That argues for Shopify over plain Stripe once past smoke tests.
- Meta's Andromeda ad engine rewards creative *diversity* over targeting.

**Most-cited failure modes:**
1. CPA greater than contribution.
2. Landed-cost surprises: duty, DDP fees.
3. Slow shipping leading to refunds and chargebacks.
4. Account bans.
5. Too few or too similar creatives.
6. Copied "winning products".
7. Underpowered tests: telling 1% CVR from 3% takes about 300–500+ clicks per variant.
8. Supplier or API churn.
9. Compliance gaps.

**Sources:**
- Ad and store benchmarks: [Triple Whale](https://www.triplewhale.com/blog/facebook-ads-benchmarks), [WordStream](https://wordstream.com/blog/facebook-ads-benchmarks-2025), [Shopify CVR](https://www.shopify.com/blog/ecommerce-conversion-rate)
- Fees and disputes: [Shopify fees](https://help.shopify.com/en/manual/markets/pricing/fees), [Stripe pricing](https://stripe.com/us/payments/pricing), [Visa VAMP](https://corporate.visa.com/content/dam/VCOM/corporate/visa-perspectives/security-and-trust/documents/visa-acquirer-monitoring-program-fact-sheet-2025.pdf)
- Customs and tariffs: [Fed. Register de minimis](https://www.federalregister.gov/documents/2026/06/24/2026-12669/indefinite-suspension-of-the-de-minimis-exemption-for-mail-shipments-and-new-postal-informal-entry), [EU €3 duty](https://trade.ec.europa.eu/access-to-markets/en/news/eu-applies-eu3-customs-duty-item-low-value-e-commerce-consignments), [UK low-value imports](https://www.gov.uk/government/publications/reforming-customs-rules-for-low-value-imports)
- Suppliers: [CJ points](https://developers.cjdropshipping.com/en/api/api2/standard/points.html), [Printful API](https://developers.printful.com/docs/v2-beta/)
- Signals: [Google Trends API](https://developers.google.com/search/blog/2025/07/trends-api), [Meta Ad Library tools](https://transparency.meta.com/researchtools/ad-library-tools/), [FastMoss API](https://developers.fastmoss.com/api/overview.html)
- Ad APIs and budgets: [TikTok budgets](https://ads.tiktok.com/resources/help/article/budget), [Meta v25 changelog](https://developers.facebook.com/documentation/ads-commerce/marketing-api/marketing-api-changelog/version25.0)
- Legal: [FTC mail order rule](https://ftc.gov/business-guidance/resources/business-guide-ftcs-mail-internet-or-telephone-order-merchandise-rule)
- Channels: [Shopify AI commerce](https://www.shopify.com/news/ai-commerce-at-scale)

## Next increments

1. **L0 signal ingestion:** a `scan_signals` tool that fetches from legitimate sources only (FastMoss API, Google Trends via BigQuery, Meta Ad Library for the EU) and attaches the results to products as `signals`.
2. **L1 page generator:** a `generate_page` tool that serves a per-experiment honest waitlist page, with signups landing as observations.
3. **Creative:** generate ad variants through the Higgsfield connector, tagging each as `variant` so `evaluate.byVariant` answers h2 and h3 directly.
4. **Metrics ingestion:** pull Meta and TikTok insights into `log_observation`, read-only first. Any spend writes go through a human gate.
