/** Tool catalog + implementations for @c15r/docket. */
import {
  unitEconomics, sensitivity, evaluate, type Criterion, type EconInput, type Observation,
} from '../shared/econ';
import { keys, NS, put, get, list, newId, nowIso, supersede, listKeys } from './store';
import {
  HYP_TX, EXP_TX, SEED_HYPOTHESES, PLAYBOOKS,
  type Hypothesis, type Product, type Experiment, type Level, type Money, type Sourcing,
} from './model';
import {
  intake, fetchListing, listImages, getImage, saveImage, deleteImage, readBytes, publishable, imagePath, rightsProblem,
  SOURCES, RIGHTS, STATUSES, type ImageSource, type ImageRights, type ImageStatus, type ProductImage,
} from './images';
import { deskKeys, type Supplier } from './desk';
import { whitespaceScore, draftTargetingSpec, type Whitespace } from '../shared/whitespace';
import { deskCall, DESK_TOOLS } from './desk';
import { STORE_NAME, type Landing } from './landing';
import { listSignups, countSignups } from './signups';
import { toBase, inCurrency, localPlan, validCurrency, BASE, type ExperimentCurrency } from '../shared/fx';
import { usdPerUnit } from './fx';

type Args = Record<string, unknown>;
type Out = { statusCode: number; body: unknown };
const ok = (body: unknown): Out => ({ statusCode: 200, body });
const err = (statusCode: number, error: string, extra: Record<string, unknown> = {}): Out => ({ statusCode, body: { error, ...extra } });
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const strOpt = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
const numOpt = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const strArr = (v: unknown) => (Array.isArray(v) ? v.map(str).filter(Boolean) : undefined);
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);

const writeHyp = (h: Hypothesis) => put(keys.hyp(h.id), h, 'docket-hypothesis', ['hypothesis', `status:${h.status}`], 'docket.hypothesis');
const writeProduct = (p: Product) => put(keys.product(p.id), p, 'docket-product', ['product', `status:${p.status}`], 'docket.product');
const writeExp = (e: Experiment) =>
  put(keys.exp(e.id), e, 'docket-experiment', ['experiment', `status:${e.status}`, `level:${e.level}`, ...(e.hypothesis ? [`hyp:${e.hypothesis}`] : [])], 'docket.experiment');

function transition(tx: Record<string, string[]>, from: string, to: string): string | null {
  if (!tx[to]) return `unknown status "${to}"; allowed: ${Object.keys(tx).join(', ')}`;
  if (from !== to && !(tx[from] ?? []).includes(to)) return `illegal ${from} → ${to}; allowed: ${(tx[from] ?? []).join(', ')}`;
  return null;
}

function econInputFrom(args: Args): EconInput {
  const src = (typeof args.econ === 'object' && args.econ ? args.econ : args) as Args;
  const fields = ['price', 'productCost', 'shippingCost', 'dutyRate', 'otherPerOrder', 'vatRate', 'paymentPct', 'paymentFixed',
    'refundRate', 'chargebackRate', 'chargebackFee', 'cpc', 'cvr', 'cpm', 'ctr'] as const;
  const out: Record<string, number> = {};
  for (const f of fields) {
    const v = numOpt(src[f]);
    if (v !== undefined) out[f] = v;
  }
  return out as unknown as EconInput;
}

function parseCriteria(v: unknown): Criterion[] | undefined {
  if (!Array.isArray(v)) return undefined;
  return v.filter((c): c is Criterion => !!c && typeof c === 'object' && typeof (c as Criterion).metric === 'string'
    && typeof (c as Criterion).op === 'string' && typeof (c as Criterion).value === 'number');
}

function parseWhitespace(v: unknown): Whitespace | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const w = v as Whitespace;
  if (!w.ratings || typeof w.ratings !== 'object') return undefined;
  return w;
}

const LEVELS: Level[] = ['L0', 'L1', 'L2', 'L3'];
const PRODUCT_ID = /^(_inbox|[a-z0-9-]{1,60})$/;

/** A quoted amount → Money, converted to USD at the day's ECB rate (or a given usdPerUnit). */
async function moneyFrom(v: unknown): Promise<Money | undefined> {
  if (!v || typeof v !== 'object') return undefined;
  const o = v as Args;
  const amount = numOpt(o.amount);
  if (amount === undefined || amount < 0) throw new Error('amount must be a number ≥ 0');
  const currency = (strOpt(o.currency) ?? 'USD').toUpperCase();
  if (!validCurrency(currency)) throw new Error(`bad currency ${currency}`);
  const given = numOpt(o.usdPerUnit);
  const r = given ? { usdPerUnit: given, rateDate: nowIso().slice(0, 10) } : await usdPerUnit(currency);
  return { amount, currency, usd: Math.round(amount * r.usdPerUnit * 100) / 100, usdPerUnit: r.usdPerUnit, rateDate: r.rateDate };
}

const imageView = (i: ProductImage) => ({ ...i, publishable: publishable(i), path: imagePath(i) });

export async function toolCall(name: string, args: Args): Promise<Out> {
  switch (name) {
    /* ── pure economics ───────────────────────────────────────────── */
    case 'unit_economics': {
      try {
        const input = econInputFrom(args);
        const result = unitEconomics(input);
        const grid = Array.isArray(args.cpcs) && Array.isArray(args.cvrs)
          ? sensitivity(input, (args.cpcs as unknown[]).filter((x): x is number => typeof x === 'number'),
            (args.cvrs as unknown[]).filter((x): x is number => typeof x === 'number'))
          : undefined;
        return ok({ input, result, ...(grid ? { sensitivity: grid } : {}) });
      } catch (e) {
        return err(400, (e as Error).message);
      }
    }
    case 'playbooks': {
      return ok({
        playbooks: LEVELS.map((l) => {
          const p = PLAYBOOKS[l];
          return { level: l, name: p.name, design: p.design, defaultBudget: p.defaultBudget, ethics: p.ethics, defaultCriteria: p.criteria() };
        }),
      });
    }

    /* ── hypotheses ───────────────────────────────────────────────── */
    case 'seed': {
      const existing = new Set((await list<Hypothesis>(`${NS}/hyp/`)).map((h) => h.id));
      const created: string[] = [];
      for (const s of SEED_HYPOTHESES) {
        if (existing.has(s.id)) continue;
        await writeHyp({ ...s, status: 'open', createdAt: nowIso(), updatedAt: nowIso() });
        created.push(s.id);
      }
      return ok({ created, skipped: SEED_HYPOTHESES.length - created.length });
    }
    case 'create_hypothesis': {
      const title = str(args.title);
      const statement = str(args.statement);
      if (!title || !statement) return err(400, 'title and statement are required');
      const h: Hypothesis = {
        id: strOpt(args.id) ?? `${slug(title)}-${newId().slice(-4)}`, title, statement,
        metric: strOpt(args.metric), threshold: strOpt(args.threshold), cheapestTest: strOpt(args.cheapestTest),
        status: 'open', createdAt: nowIso(), updatedAt: nowIso(),
      };
      await writeHyp(h);
      return ok({ ok: true, key: keys.hyp(h.id), hypothesis: h });
    }
    case 'set_hypothesis_status': {
      const id = str(args.id);
      const h = id ? await get<Hypothesis>(keys.hyp(id)) : null;
      if (!h) return err(404, `no hypothesis ${id}`);
      const to = str(args.status);
      const bad = transition(HYP_TX, h.status, to);
      if (bad) return err(409, bad);
      h.status = to;
      if (args.verdictNote !== undefined) h.verdictNote = strOpt(args.verdictNote);
      h.updatedAt = nowIso();
      await writeHyp(h);
      return ok({ ok: true, hypothesis: h });
    }
    case 'list_hypotheses': {
      const status = strOpt(args.status);
      let hs = await list<Hypothesis>(`${NS}/hyp/`);
      if (status) hs = hs.filter((h) => h.status === status);
      hs.sort((a, b) => a.id.localeCompare(b.id));
      return ok({ hypotheses: hs, count: hs.length });
    }

    /* ── products ─────────────────────────────────────────────────── */
    case 'add_product': {
      const name = str(args.name);
      if (!name) return err(400, 'name is required');
      const input = econInputFrom(args);
      let econ;
      try {
        econ = unitEconomics(input);
      } catch (e) {
        return err(400, (e as Error).message);
      }
      const p: Product = {
        id: strOpt(args.id) ?? `${slug(name)}-${newId().slice(-4)}`, name,
        sourceUrl: strOpt(args.sourceUrl), supplier: strOpt(args.supplier), category: strOpt(args.category),
        signals: typeof args.signals === 'object' && args.signals ? (args.signals as Record<string, unknown>) : undefined,
        econInput: input, econ, notes: strOpt(args.notes), status: 'candidate', createdAt: nowIso(), updatedAt: nowIso(),
      };
      const ws = parseWhitespace(args.whitespace);
      if (ws) {
        p.whitespace = ws;
        p.whitespaceScore = whitespaceScore(ws, econ);
      }
      await writeProduct(p);
      return ok({ ok: true, key: keys.product(p.id), product: p });
    }
    case 'update_product': {
      const id = str(args.id);
      const p = id ? await get<Product>(keys.product(id)) : null;
      if (!p) return err(404, `no product ${id}`);
      const patch = econInputFrom(args);
      if (Object.keys(patch).length) {
        p.econInput = { ...p.econInput, ...patch };
        p.econ = unitEconomics(p.econInput);
      }
      if (args.signals && typeof args.signals === 'object') p.signals = { ...(p.signals ?? {}), ...(args.signals as Record<string, unknown>) };
      if (args.notes !== undefined) p.notes = strOpt(args.notes);
      if (args.sourceUrl !== undefined) p.sourceUrl = strOpt(args.sourceUrl);
      if (args.supplier !== undefined) p.supplier = strOpt(args.supplier);
      const st = strOpt(args.status);
      if (st) {
        if (!['candidate', 'testing', 'rejected', 'live'].includes(st)) return err(400, `bad status ${st}`);
        p.status = st as Product['status'];
      }
      if (p.whitespace) p.whitespaceScore = whitespaceScore(p.whitespace, p.econ);
      p.updatedAt = nowIso();
      await writeProduct(p);
      return ok({ ok: true, product: p });
    }
    case 'list_products': {
      const status = strOpt(args.status);
      const cvr = numOpt(args.assumedCvr) ?? 0.015;
      let ps = await list<Product>(`${NS}/product/`);
      if (status) ps = ps.filter((p) => p.status === status);
      const ranked = ps
        .map((p) => ({
          id: p.id, name: p.name, status: p.status, price: p.econInput.price,
          contribution: p.econ.contribution, margin: p.econ.contributionMargin,
          breakEvenROAS: p.econ.breakEvenROAS,
          maxCPCAtAssumedCvr: Math.round(Math.max(p.econ.contribution, 0) * cvr * 1000) / 1000,
          signals: p.signals,
        }))
        .sort((a, b) => b.maxCPCAtAssumedCvr - a.maxCPCAtAssumedCvr);
      return ok({ assumedCvr: cvr, products: ranked, count: ranked.length, note: 'Ranked by the highest CPC each product can afford at the assumed CVR — the bar the ad channel must beat.' });
    }
    case 'set_whitespace': {
      // Patch semantics: ratings and audience merge; other fields replace.
      const id = str(args.id);
      const p = id ? await get<Product>(keys.product(id)) : null;
      if (!p) return err(404, `no product ${id}`);
      const patch = (typeof args.whitespace === 'object' && args.whitespace ? args.whitespace : {}) as Partial<Whitespace>;
      const prev: Whitespace = p.whitespace ?? { ratings: { demand: 0, supply: 0, adWhitespace: 0, targetability: 0, economics: 0, risk: 5 } };
      const next: Whitespace = {
        ...prev,
        ...patch,
        ratings: { ...prev.ratings, ...(patch.ratings ?? {}) },
        audience: patch.audience ? { ...(prev.audience ?? {}), ...patch.audience } : prev.audience,
      };
      p.whitespace = next;
      p.whitespaceScore = whitespaceScore(next, p.econ);
      p.updatedAt = nowIso();
      await writeProduct(p);
      return ok({ ok: true, id: p.id, whitespaceScore: p.whitespaceScore });
    }
    case 'rank_whitespace': {
      const cvr = numOpt(args.assumedCvr) ?? 0.015;
      const ps = (await list<Product>(`${NS}/product/`)).filter((p) => p.whitespace && p.status !== 'rejected');
      const rows = ps.map((p) => {
        const s = whitespaceScore(p.whitespace as Whitespace, p.econ, cvr);
        return {
          id: p.id, name: p.name, score: s.score, gates: s.gates, effective: s.effective, adjustments: s.adjustments,
          price: p.econInput.price, contribution: p.econ.contribution,
          maxCPC: Math.round(Math.max(p.econ.contribution, 0) * cvr * 100) / 100,
          audience: p.whitespace?.audience?.who, reach: p.whitespace?.audience?.reach,
          whyUnmarketed: p.whitespace?.whyUnmarketed, creativeAngle: p.whitespace?.creativeAngle,
        };
      }).sort((a, b) => b.score - a.score);
      return ok({ assumedCvr: cvr, products: rows, count: rows.length,
        note: 'Score = weighted geometric mean of 0–5 ratings (adWhitespace ×1.5, targetability ×1.25); economics derived from unit economics; reach and ad-library checks override proxies when present.' });
    }
    case 'targeting_spec': {
      const id = str(args.id);
      const p = id ? await get<Product>(keys.product(id)) : null;
      if (!p) return err(404, `no product ${id}`);
      if (!p.whitespace?.audience) return err(400, `product ${id} has no whitespace audience`);
      const spec = draftTargetingSpec(p.whitespace.audience);
      return ok({ id, spec, unresolved: (spec._unresolved as { interests?: string[] } | undefined)?.interests ?? [],
        next: 'Resolve interest names via Meta targeting search (adinterest), store ids with set_whitespace {audience:{metaInterests}}, then reach_estimate and store {audience:{reach}}.' });
    }
    case 'get_product': {
      const id = str(args.id);
      const p = id ? await get<Product>(keys.product(id)) : null;
      return p ? ok({ product: p }) : err(404, `no product ${id}`);
    }

    case 'set_landing': {
      const id = str(args.id);
      const p = id ? await get<Product>(keys.product(id)) : null;
      if (!p) return err(404, `no product ${id}`);
      const l = (typeof args.landing === 'object' && args.landing ? args.landing : {}) as Partial<Landing>;
      const next: Landing = { ...(p.landing ?? { published: false, headline: p.name }), ...l };
      if (!str(next.headline)) return err(400, 'headline required');
      if (/!/.test([next.headline, next.sub ?? '', ...(next.points ?? [])].join(' '))) return err(400, 'buyer copy takes no exclamation marks');
      p.landing = next;
      p.updatedAt = nowIso();
      await writeProduct(p);
      const url = `https://parc.land/@c15r/docket/w/${p.id}`;
      return ok({ ok: true, landing: next, store: STORE_NAME, url: next.published ? url : undefined, adUrls: next.published ? { A: `${url}?v=A`, B: `${url}?v=B` } : undefined });
    }
    case 'signups': {
      const id = str(args.product);
      if (!id) return err(400, 'product required');
      const rows = await listSignups(id);
      return ok({ product: id, ...countSignups(rows, strOpt(args.since)), note: 'Counts only; emails stay in the cell table and are never returned by tools.' });
    }

    /* ── sourcing + images ────────────────────────────────────────── */
    case 'set_sourcing': {
      const id = str(args.id);
      const p = id ? await get<Product>(keys.product(id)) : null;
      if (!p) return err(404, `no product ${id}`);
      const src = (typeof args.sourcing === 'object' && args.sourcing ? args.sourcing : {}) as Args;
      const prev = p.sourcing;
      let unitCost: Money | undefined;
      let shipCost: Money | undefined;
      try {
        unitCost = src.unitCost !== undefined ? await moneyFrom(src.unitCost) : prev?.unitCost;
        const ship = (typeof src.shipping === 'object' && src.shipping ? src.shipping : undefined) as Args | undefined;
        shipCost = ship?.cost !== undefined ? await moneyFrom(ship.cost) : prev?.shipping?.cost;
      } catch (e) {
        return err(400, (e as Error).message);
      }
      const supplierId = src.supplierId !== undefined ? strOpt(src.supplierId) : prev?.supplierId;
      let supplier: Supplier | null = null;
      if (supplierId) {
        supplier = await get<Supplier>(deskKeys.supplier(supplierId));
        if (!supplier) return err(404, `no supplier ${supplierId}; add it with upsert_supplier first`);
      }
      const ship = (typeof src.shipping === 'object' && src.shipping ? src.shipping : {}) as Args;
      const to = strOpt(ship.to)?.toUpperCase() ?? prev?.shipping?.to;
      const next: Sourcing = {
        ...prev,
        supplierId,
        listingUrl: src.listingUrl !== undefined ? strOpt(src.listingUrl) : prev?.listingUrl,
        sku: src.sku !== undefined ? strOpt(src.sku) : prev?.sku,
        variant: src.variant !== undefined ? strOpt(src.variant) : prev?.variant,
        moq: src.moq !== undefined ? numOpt(src.moq) : prev?.moq,
        unitCost,
        shipping: (shipCost || ship.method || ship.daysMin || ship.daysMax || to || prev?.shipping) ? {
          ...prev?.shipping,
          cost: shipCost,
          method: ship.method !== undefined ? strOpt(ship.method) : prev?.shipping?.method,
          daysMin: ship.daysMin !== undefined ? numOpt(ship.daysMin) : prev?.shipping?.daysMin,
          daysMax: ship.daysMax !== undefined ? numOpt(ship.daysMax) : prev?.shipping?.daysMax,
          to,
        } : undefined,
        quoteRef: src.quoteRef !== undefined ? strOpt(src.quoteRef) : prev?.quoteRef,
        quotedAt: strOpt(src.quotedAt) ?? (src.unitCost !== undefined || ship.cost !== undefined ? nowIso() : prev?.quotedAt),
        notes: src.notes !== undefined ? strOpt(src.notes) : prev?.notes,
        updatedAt: nowIso(),
      };
      if (next.shipping?.to && !/^[A-Z]{2}$/.test(next.shipping.to)) return err(400, 'shipping.to is an ISO country code, e.g. GB');
      // Apply the quote to the economics (default): unit cost and shipping replace the estimate.
      const apply = args.apply !== false;
      const before = p.econ.contribution;
      if (apply && (unitCost || shipCost)) {
        next.estimateWas ??= { productCost: p.econInput.productCost, shippingCost: p.econInput.shippingCost };
        if (unitCost) p.econInput.productCost = unitCost.usd;
        if (shipCost) p.econInput.shippingCost = shipCost.usd;
        p.econ = unitEconomics(p.econInput);
        if (p.whitespace) p.whitespaceScore = whitespaceScore(p.whitespace, p.econ);
      }
      p.sourcing = next;
      if (supplier) p.supplier = supplier.name;
      if (next.listingUrl && !p.sourceUrl) p.sourceUrl = next.listingUrl;
      p.updatedAt = nowIso();
      await writeProduct(p);
      if (supplier && !supplier.products.includes(p.id)) {
        await put(deskKeys.supplier(supplier.id), { ...supplier, products: [...supplier.products, p.id], updatedAt: nowIso() }, 'docket-supplier', ['supplier', `status:${supplier.status}`], 'docket.supplier');
      }
      return ok({ ok: true, id: p.id, sourcing: next, applied: apply && !!(unitCost || shipCost),
        contribution: { before, after: p.econ.contribution }, maxCPCAt1_5pct: Math.round(Math.max(p.econ.contribution, 0) * 0.015 * 1000) / 1000,
        note: apply ? 'Experiment criteria are not re-derived automatically; re-plan any experiment still in planned if the break-even CPC moved.' : undefined });
    }
    case 'add_image': {
      const product = str(args.product);
      if (!PRODUCT_ID.test(product) || !(await get<Product>(keys.product(product)))) return err(404, `no product ${product}`);
      const source = (strOpt(args.source) ?? 'supplier-listing') as ImageSource;
      if (!SOURCES.includes(source)) return err(400, `source is one of ${SOURCES.join(', ')}`);
      const rights = strOpt(args.rights) as ImageRights | undefined;
      if (rights && !RIGHTS.includes(rights)) return err(400, `rights is one of ${RIGHTS.join(', ')}`);
      const derivedFrom = strArr(args.derivedFrom);
      const base = { product, source, supplierId: strOpt(args.supplierId), rights, rightsNote: strOpt(args.rightsNote), alt: strOpt(args.alt) };
      try {
        if (typeof args.content === 'string' && args.content) {
          const b64 = args.content.replace(/^data:[^,]*,/, '');
          const r = await intake(Buffer.from(b64, 'base64'), { ...base, provenance: { derivedFrom, tool: strOpt(args.tool), note: strOpt(args.note), url: strOpt(args.url) } });
          return ok({ ok: true, duplicate: r.duplicate, image: imageView(r.image) });
        }
        const url = strOpt(args.url);
        if (!url) return err(400, 'url (an image or a listing page) or content (base64) is required');
        const f = await fetchListing(url);
        if (f.kind === 'page') {
          return ok({ ok: false, page: f.url, found: f.links,
            next: f.links.length ? 'This is a page, not an image. Call add_image again with one of `found` as url and page set to this page.' : 'This page offers no image links Docket can read (it may need a browser). Download the image and pass content instead.' });
        }
        const r = await intake(f.bytes, { ...base, provenance: { url: f.url, page: strOpt(args.page), derivedFrom, tool: strOpt(args.tool), note: strOpt(args.note) } });
        return ok({ ok: true, duplicate: r.duplicate, image: imageView(r.image) });
      } catch (e) {
        return err(400, (e as Error).message);
      }
    }
    case 'list_images': {
      const product = str(args.product);
      if (!PRODUCT_ID.test(product)) return err(400, 'product required');
      const all = await listImages(product);
      const st = strOpt(args.status);
      const rows = (st ? all.filter((i) => i.status === st) : all).map(imageView);
      return ok({ product, images: rows, count: rows.length, publishable: rows.filter((i) => i.publishable).length,
        rule: 'Shown on pages and offered for ads only when approved and rights are permitted or ours.' });
    }
    case 'set_image': {
      const product = str(args.product);
      const id = str(args.image);
      const i = PRODUCT_ID.test(product) && id ? await getImage(product, id) : null;
      if (!i) return err(404, `no image ${id} on ${product}`);
      const status = strOpt(args.status) as ImageStatus | undefined;
      if (status && !STATUSES.includes(status)) return err(400, `status is one of ${STATUSES.join(', ')}`);
      const rights = strOpt(args.rights) as ImageRights | undefined;
      if (rights && !RIGHTS.includes(rights)) return err(400, `rights is one of ${RIGHTS.join(', ')}`);
      const next: ProductImage = {
        ...i,
        status: status ?? i.status,
        rights: rights ?? i.rights,
        rightsNote: args.rightsNote !== undefined ? strOpt(args.rightsNote) : i.rightsNote,
        alt: args.alt !== undefined ? strOpt(args.alt) : i.alt,
        primary: typeof args.primary === 'boolean' ? args.primary : i.primary,
        updatedAt: nowIso(),
      };
      // Rights withdrawn (set back to unknown) with no explicit status: the image comes off pages.
      // An explicit request to approve with unknown rights is refused below.
      if (!status && rights === 'unknown' && next.status === 'approved') next.status = 'candidate';
      const problem = rightsProblem(next);
      if (problem) return err(400, problem);
      if (next.primary && next.status !== 'approved') return err(400, 'only an approved image can be primary');
      const move = strOpt(args.moveTo);
      if (move) {
        if (!PRODUCT_ID.test(move) || !(await get<Product>(keys.product(move)))) return err(404, `no product ${move}`);
        if (await getImage(move, id)) return err(409, `${move} already has image ${id}`);
        await saveImage({ ...next, product: move, primary: false });
        await deleteImage(product, id, [move]);
        return ok({ ok: true, moved: { from: product, to: move }, image: imageView({ ...next, product: move, primary: false }) });
      }
      if (next.primary && !i.primary) {
        for (const o of await listImages(product)) if (o.primary && o.id !== id) await saveImage({ ...o, primary: false, updatedAt: nowIso() });
      }
      await saveImage(next);
      return ok({ ok: true, image: imageView(next) });
    }
    case 'image_preview': {
      const product = str(args.product);
      const id = str(args.image);
      const i = PRODUCT_ID.test(product) && id ? await getImage(product, id) : null;
      if (!i) return err(404, `no image ${id} on ${product}`);
      const bytes = await readBytes(i.id);
      if (!bytes) return err(410, 'image bytes are missing');
      return ok({ image: imageView(i), mime: i.mime, base64: bytes.toString('base64') });
    }
    case 'delete_image': {
      const product = str(args.product);
      const id = str(args.image);
      const i = PRODUCT_ID.test(product) && id ? await getImage(product, id) : null;
      if (!i) return err(404, `no image ${id} on ${product}`);
      const others = (await list<Product>(`${NS}/product/`)).map((p) => p.id);
      await deleteImage(product, id, [...others, '_inbox']);
      return ok({ ok: true, deleted: id });
    }

    /* ── experiments ──────────────────────────────────────────────── */
    case 'create_experiment': {
      const title = str(args.title);
      const level = (str(args.level) || 'L1') as Level;
      if (!title) return err(400, 'title is required');
      if (!LEVELS.includes(level)) return err(400, `level must be one of ${LEVELS.join(', ')}`);
      const products = strArr(args.products);
      const hypothesis = strOpt(args.hypothesis);
      if (hypothesis && !(await get<Hypothesis>(keys.hyp(hypothesis)))) return err(404, `no hypothesis ${hypothesis}`);
      const firstProduct = products?.[0] ? await get<Product>(keys.product(products[0])) : null;
      if (products?.[0] && !firstProduct) return err(404, `no product ${products[0]}`);
      const pb = PLAYBOOKS[level];
      const defaults = pb.criteria(firstProduct?.econ, numOpt(args.assumedCvr));
      const e: Experiment = {
        id: strOpt(args.id) ?? `${slug(title)}-${newId().slice(-4)}`, title, hypothesis, products, level,
        channel: strOpt(args.channel), design: strOpt(args.design) ?? pb.design, variants: strArr(args.variants),
        budgetCap: numOpt(args.budgetCap) ?? pb.defaultBudget,
        kill: parseCriteria(args.kill) ?? defaults.kill, success: parseCriteria(args.success) ?? defaults.success,
        status: 'planned', createdAt: nowIso(), updatedAt: nowIso(),
      };
      await writeExp(e);
      return ok({ ok: true, key: keys.exp(e.id), experiment: e, ethics: pb.ethics });
    }
    case 'set_experiment_status': {
      const id = str(args.id);
      const e = id ? await get<Experiment>(keys.exp(id)) : null;
      if (!e) return err(404, `no experiment ${id}`);
      const to = str(args.status);
      const bad = transition(EXP_TX, e.status, to);
      if (bad) return err(409, bad);
      e.status = to;
      if (args.learnings !== undefined) e.learnings = strOpt(args.learnings);
      e.updatedAt = nowIso();
      await writeExp(e);
      return ok({ ok: true, experiment: e });
    }
    case 'log_observation': {
      const exp = str(args.experiment);
      const e = exp ? await get<Experiment>(keys.exp(exp)) : null;
      if (!e) return err(404, `no experiment ${exp}`);
      const batch = Array.isArray(args.observations) ? (args.observations as Args[]) : [args];
      const written: string[] = [];
      const fxWarnings: string[] = [];
      for (const a of batch) {
        const o: Observation = { at: strOpt(a.at) ?? nowIso() };
        for (const f of ['impressions', 'clicks', 'spend', 'sessions', 'addToCart', 'signups', 'orders', 'revenue'] as const) {
          const v = numOpt(a[f]);
          if (v !== undefined) o[f] = v;
        }
        o.channel = strOpt(a.channel) ?? e.channel;
        o.variant = strOpt(a.variant);
        o.note = strOpt(a.note);
        // Money is recorded as the platform charged it, with that day's rate.
        const cur = (strOpt(a.currency) ?? e.currency?.account ?? BASE).toUpperCase();
        if (!validCurrency(cur)) return err(400, `bad currency ${cur}`);
        if (cur !== BASE && (o.spend !== undefined || o.revenue !== undefined)) {
          o.currency = cur;
          const given = numOpt(a.usdPerUnit);
          if (given !== undefined && given > 0) {
            o.usdPerUnit = given;
            o.fxSource = 'given';
          } else {
            try {
              const r = await usdPerUnit(cur, o.at.slice(0, 10));
              o.usdPerUnit = r.usdPerUnit;
              o.fxSource = `${r.source} ${r.rateDate}`;
            } catch (x) {
              fxWarnings.push(`no ${cur} rate for ${o.at.slice(0, 10)} (${(x as Error).message}); evaluation uses the pinned rate`);
            }
          }
        }
        const id = newId();
        await put(keys.obs(e.id, id), o, 'docket-observation', ['observation', `exp:${e.id}`], 'docket.observe');
        written.push(keys.obs(e.id, id));
      }
      return ok({ ok: true, written, ...(fxWarnings.length ? { fxWarnings } : {}), note: 'Writes are applied asynchronously; evaluate a moment later.' });
    }
    case 'evaluate': {
      const id = str(args.experiment);
      const e = id ? await get<Experiment>(keys.exp(id)) : null;
      if (!e) return err(404, `no experiment ${id}`);
      const all = await list<Observation>(`${NS}/obs/${e.id}/`);
      // Verdicts are judged in USD at the PINNED launch rate, so FX moves cannot flip them.
      const pinned = toBase(all, 'pinned', e.currency);
      const obs = pinned.observations;
      const variant = strOpt(args.variant);
      const scoped = variant ? obs.filter((o) => o.variant === variant) : obs;
      const product = e.products?.[0] ? await get<Product>(keys.product(e.products[0])) : null;
      const ev = evaluate(scoped, { kill: e.kill, success: e.success, budgetCap: e.budgetCap, contribution: product?.econ.contribution });
      // Per-variant breakdown so creative tests (H2/H3) read directly.
      const variants = [...new Set(obs.map((o) => o.variant).filter((v): v is string => !!v))];
      const byVariant = variant ? undefined : Object.fromEntries(variants.map((v) => [v,
        evaluate(obs.filter((o) => o.variant === v), { contribution: product?.econ.contribution }).metrics]));
      // Research view: USD at each day's observed rate; platform view: as charged.
      const rawScoped = variant ? all.filter((o) => o.variant === variant) : all;
      const observed = toBase(rawScoped, 'observed', e.currency);
      const currency = e.currency || all.some((o) => (o.currency ?? BASE) !== BASE)
        ? {
            base: BASE,
            verdictsAt: e.currency ? `pinned ${e.currency.account}→USD ${e.currency.usdPerUnit} (${e.currency.rateDate})` : 'no pinned rate',
            metricsAtObservedRates: evaluate(observed.observations, { contribution: product?.econ.contribution }).metrics,
            ...(e.currency ? { metricsAsCharged: { currency: e.currency.account, ...evaluate(inCurrency(rawScoped, e.currency.account), {}).metrics } } : {}),
            warnings: [...new Set([...pinned.warnings, ...observed.warnings])],
            unconverted: pinned.unconverted,
          }
        : undefined;
      if (!variant && args.record !== false) {
        e.lastEvaluation = { at: nowIso(), decision: ev.decision, reasons: ev.reasons, budgetUsed: ev.budgetUsed, metrics: ev.metrics };
        e.updatedAt = nowIso();
        await writeExp(e);
      }
      return ok({ experiment: e.id, observations: scoped.length, ...ev, ...(byVariant ? { byVariant } : {}), ...(currency ? { currency } : {}),
        note: 'Metrics and decision are in USD. Decision is a recommendation; spend changes stay human-approved.' });
    }
    case 'set_currency': {
      const id = str(args.experiment);
      const e = id ? await get<Experiment>(keys.exp(id)) : null;
      if (!e) return err(404, `no experiment ${id}`);
      const account = str(args.account).toUpperCase();
      if (!validCurrency(account)) return err(400, 'account must be an ISO 4217 code, e.g. GBP');
      // Re-pinning mid-test would move the thresholds under a running test.
      if (e.status !== 'planned' && args.force !== true) return err(409, `experiment is ${e.status}; the rate is pinned at launch (pass force:true to re-pin anyway)`);
      let pin: ExperimentCurrency;
      const given = numOpt(args.usdPerUnit);
      if (given !== undefined) {
        if (!(given > 0)) return err(400, 'usdPerUnit must be > 0');
        pin = { account, usdPerUnit: given, rateDate: strOpt(args.date) ?? nowIso().slice(0, 10), source: 'given', pinnedAt: nowIso() };
      } else {
        try {
          const r = await usdPerUnit(account, strOpt(args.date));
          pin = { account, usdPerUnit: r.usdPerUnit, rateDate: r.rateDate, source: r.source, pinnedAt: nowIso() };
        } catch (x) {
          return err(502, `${(x as Error).message}; pass usdPerUnit to pin a rate by hand`);
        }
      }
      e.currency = pin;
      const markets = strArr(args.markets)?.map((m) => m.toUpperCase()).filter((m) => /^[A-Z]{2}$/.test(m));
      if (markets?.length) e.markets = markets;
      e.updatedAt = nowIso();
      await writeExp(e);
      return ok({ ok: true, experiment: e.id, currency: pin, markets: e.markets, local: localPlan(e, pin),
        note: `Criteria stay in USD and are judged at this rate. Use the local figures to configure the ad account in ${account}. Log spend as charged (currency defaults to ${account}); each observation is stamped with its day's rate.` });
    }
    case 'list_experiments': {
      const status = strOpt(args.status);
      const hyp = strOpt(args.hypothesis);
      let es = await list<Experiment>(`${NS}/exp/`);
      if (status) es = es.filter((e) => e.status === status);
      if (hyp) es = es.filter((e) => e.hypothesis === hyp);
      es.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
      return ok({ experiments: es, count: es.length });
    }
    case 'get_experiment': {
      const id = str(args.id);
      const e = id ? await get<Experiment>(keys.exp(id)) : null;
      if (!e) return err(404, `no experiment ${id}`);
      const obs = await list<Observation>(`${NS}/obs/${e.id}/`);
      return ok({ experiment: e, ...(e.currency ? { local: localPlan(e, e.currency) } : {}), observations: obs.sort((a, b) => (a.at < b.at ? -1 : 1)) });
    }
    case 'overview': {
      const [hs, ps, es] = await Promise.all([
        list<Hypothesis>(`${NS}/hyp/`), list<Product>(`${NS}/product/`), list<Experiment>(`${NS}/exp/`),
      ]);
      const count = <T>(xs: T[], f: (x: T) => string) => xs.reduce<Record<string, number>>((m, x) => ((m[f(x)] = (m[f(x)] ?? 0) + 1), m), {});
      return ok({
        hypotheses: hs.sort((a, b) => a.id.localeCompare(b.id)).map((h) => ({ id: h.id, title: h.title, status: h.status, verdictNote: h.verdictNote })),
        products: { count: ps.length, byStatus: count(ps, (p) => p.status) },
        experiments: es.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1)).map((e) => ({
          id: e.id, title: e.title, level: e.level, status: e.status, hypothesis: e.hypothesis,
          decision: e.lastEvaluation?.decision, spend: e.lastEvaluation?.metrics.spend, budgetCap: e.budgetCap,
        })),
      });
    }
    case 'retire': {
      // Supersede (reversible — history is kept) a docket fact, e.g. a fixture.
      // Retiring an experiment also retires its observations.
      const key = str(args.key);
      if (!key.startsWith(`${NS}/`)) return err(400, `key must start with ${NS}/`);
      if (!(await get<unknown>(key))) return err(404, `no fact ${key}`);
      const retired = [key];
      const m = key.match(/^docket\/exp\/([^/]+)$/);
      if (m) for (const r of await listKeys(`${NS}/obs/${m[1]}/`)) retired.push(r);
      for (const k of retired) await supersede(k);
      return ok({ ok: true, retired });
    }
    default:
      return (await deskCall(name, args)) ?? err(404, `unknown tool ${name}`);
  }
}

/* ── catalog ──────────────────────────────────────────────────────── */
const econProps = {
  price: { type: 'number', description: 'gross price the customer pays' },
  productCost: { type: 'number' }, shippingCost: { type: 'number' },
  dutyRate: { type: 'number', description: 'fraction of product cost' },
  otherPerOrder: { type: 'number' }, vatRate: { type: 'number', description: 'VAT included in price that you remit, e.g. 0.2' },
  paymentPct: { type: 'number', description: 'default 0.029' }, paymentFixed: { type: 'number', description: 'default 0.30' },
  refundRate: { type: 'number', description: 'default 0.05' }, chargebackRate: { type: 'number', description: 'default 0.005' },
  chargebackFee: { type: 'number', description: 'default 15' },
  cpc: { type: 'number' }, cvr: { type: 'number', description: 'click→order, e.g. 0.02' },
  cpm: { type: 'number' }, ctr: { type: 'number' },
};
const criteriaSchema = {
  type: 'array',
  items: {
    type: 'object',
    properties: {
      metric: { type: 'string', enum: ['impressions', 'clicks', 'spend', 'sessions', 'addToCart', 'signups', 'orders', 'revenue', 'ctr', 'cpc', 'cpm', 'cvr', 'signupRate', 'atcRate', 'cpa', 'costPerSignup', 'roas', 'profit'] },
      op: { type: 'string', enum: ['<', '<=', '>', '>='] }, value: { type: 'number' },
      minSpend: { type: 'number' }, minClicks: { type: 'number' }, minImpressions: { type: 'number' }, label: { type: 'string' },
    },
    required: ['metric', 'op', 'value'],
  },
};
const obsProps = {
  at: { type: 'string' }, channel: { type: 'string' }, variant: { type: 'string' },
  impressions: { type: 'number' }, clicks: { type: 'number' }, spend: { type: 'number' }, sessions: { type: 'number' },
  addToCart: { type: 'number' }, signups: { type: 'number' }, orders: { type: 'number' }, revenue: { type: 'number' }, note: { type: 'string' },
  currency: { type: 'string', description: "ISO 4217 currency of spend/revenue as charged (default: the experiment's account currency, else USD)" },
  usdPerUnit: { type: 'number', description: "USD per 1 unit of currency; omitted → that day's ECB reference rate" },
};

export const TOOLS = [
  { name: 'overview', kind: 'read', description: 'The programme at a glance: hypotheses + status, product counts, experiments with their last decision.', inputSchema: { type: 'object', properties: {} } },
  { name: 'unit_economics', kind: 'read', description: 'Pure calculator: contribution per order, break-even CPA/ROAS, and (with cpc+cvr or cpm+ctr) max CPC, min CVR, profit per order. Optional cpcs[]×cvrs[] sensitivity grid.',
    inputSchema: { type: 'object', properties: { ...econProps, cpcs: { type: 'array', items: { type: 'number' } }, cvrs: { type: 'array', items: { type: 'number' } } }, required: ['price', 'productCost'] } },
  { name: 'playbooks', kind: 'read', description: 'Experiment designs per level (L0 desk, L1 smoke test, L2 capped real sale, L3 agent loop) with default criteria and ethics notes.', inputSchema: { type: 'object', properties: {} } },
  { name: 'seed', kind: 'act', description: 'Seed the opening hypothesis programme (h0–h6). Idempotent.', inputSchema: { type: 'object', properties: {} } },
  { name: 'create_hypothesis', kind: 'act', description: 'Add a hypothesis: a falsifiable statement with the metric and threshold that would decide it.',
    inputSchema: { type: 'object', properties: { id: { type: 'string' }, title: { type: 'string' }, statement: { type: 'string' }, metric: { type: 'string' }, threshold: { type: 'string' }, cheapestTest: { type: 'string' } }, required: ['title', 'statement'] } },
  { name: 'set_hypothesis_status', kind: 'act', description: 'open→testing→(supported|refuted|inconclusive), parked. Attach a verdictNote with the evidence.',
    inputSchema: { type: 'object', properties: { id: { type: 'string' }, status: { type: 'string', enum: Object.keys(HYP_TX) }, verdictNote: { type: 'string' } }, required: ['id', 'status'] } },
  { name: 'list_hypotheses', kind: 'read', description: 'List hypotheses, optionally by status.', inputSchema: { type: 'object', properties: { status: { type: 'string', enum: Object.keys(HYP_TX) } } } },
  { name: 'add_product', kind: 'act', description: 'Add a candidate product with its cost inputs (economics computed and stored) and any demand signals.',
    inputSchema: { type: 'object', properties: { id: { type: 'string' }, name: { type: 'string' }, sourceUrl: { type: 'string' }, supplier: { type: 'string' }, category: { type: 'string' }, signals: { type: 'object' }, notes: { type: 'string' }, whitespace: { type: 'object', description: 'optional ad-whitespace profile (see set_whitespace)' }, ...econProps }, required: ['name', 'price', 'productCost'] } },
  { name: 'update_product', kind: 'act', description: 'Patch a product: cost inputs (economics recomputed), signals (merged), notes, status (candidate|testing|rejected|live).',
    inputSchema: { type: 'object', properties: { id: { type: 'string' }, status: { type: 'string' }, signals: { type: 'object' }, notes: { type: 'string' }, sourceUrl: { type: 'string' }, supplier: { type: 'string' }, ...econProps }, required: ['id'] } },
  { name: 'list_products', kind: 'read', description: 'Products ranked by the max CPC they can afford at an assumed CVR (default 1.5%, Meta ecom median).', inputSchema: { type: 'object', properties: { status: { type: 'string' }, assumedCvr: { type: 'number' } } } },
  { name: 'set_whitespace', kind: 'act', description: 'Attach/patch a product\'s ad-whitespace profile: ratings (0–5: demand, supply, adWhitespace, targetability, economics, risk), whyUnmarketed, sellers, adSaturationEvidence, audience (who, ageMin/ageMax, countries, metaInterestProxies, metaInterests, reach), complianceFlags, creativeAngle, sources, adLibraryCheck. Ratings and audience merge.',
    inputSchema: { type: 'object', properties: { id: { type: 'string' }, whitespace: { type: 'object' } }, required: ['id', 'whitespace'] } },
  { name: 'rank_whitespace', kind: 'read', description: 'Products with a whitespace profile ranked by score (0–100), with gates (compliance, negative economics) and the adjustments made from measured economics/reach/ad-library data.',
    inputSchema: { type: 'object', properties: { assumedCvr: { type: 'number' } } } },
  { name: 'targeting_spec', kind: 'read', description: 'Draft a Meta targeting spec from a product\'s modelled audience (resolved interest ids if stored, else names to resolve).',
    inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] } },
  { name: 'get_product', kind: 'read', description: 'One product with full economics.', inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] } },
  { name: 'set_landing', kind: 'act', description: 'Set the buyer-facing waitlist page for a product (merge). Published pages are served at /w/<id>; ?v=A|B tags the ad variant, ?c=GB shows the GBP price.',
    inputSchema: { type: 'object', properties: { id: { type: 'string' }, landing: { type: 'object', properties: { published: { type: 'boolean' }, headline: { type: 'string' }, sub: { type: 'string' }, points: { type: 'array', items: { type: 'string' } }, priceUsd: { type: 'number' }, priceGbp: { type: 'number' } } } }, required: ['id', 'landing'] } },
  { name: 'signups', kind: 'read', description: 'Waitlist signup counts for a product by variant and country (never emails). Feed into log_observation signups.',
    inputSchema: { type: 'object', properties: { product: { type: 'string' }, since: { type: 'string', description: 'ISO time; count only signups at or after it' } }, required: ['product'] } },
  { name: 'set_sourcing', kind: 'act', description: "Record where a product would come from: supplierId (a desk supplier), listingUrl, sku, variant, moq, unitCost {amount, currency}, shipping {cost {amount, currency}, method, daysMin, daysMax, to}, quoteRef, notes. Merges. Quoted costs are converted to USD at the day's ECB rate and, unless apply is false, replace productCost/shippingCost in the economics (the estimate they replaced is kept).",
    inputSchema: { type: 'object', properties: { id: { type: 'string' }, sourcing: { type: 'object' }, apply: { type: 'boolean' } }, required: ['id', 'sourcing'] } },
  { name: 'add_image', kind: 'act', description: 'Take in a product image: url (an image, or a listing page, which returns the image links it offers) or content (base64). Bytes are checked (JPEG/PNG/WebP, short edge ≥ 300px, ≤ 3 MB), metadata (EXIF/XMP/text) stripped, and stored in Docket\'s own table as a candidate. Rights default to unknown (ours for sample-photo).',
    inputSchema: { type: 'object', properties: { product: { type: 'string' }, url: { type: 'string' }, content: { type: 'string', description: 'base64 image bytes' }, page: { type: 'string', description: 'the listing page the image was found on' }, source: { type: 'string', enum: SOURCES }, supplierId: { type: 'string' }, rights: { type: 'string', enum: RIGHTS }, rightsNote: { type: 'string' }, alt: { type: 'string' }, derivedFrom: { type: 'array', items: { type: 'string' } }, tool: { type: 'string' }, note: { type: 'string' } }, required: ['product'] } },
  { name: 'list_images', kind: 'read', description: "A product's images with provenance, rights, status and whether each is publishable (approved and rights permitted or ours). Product _inbox holds supplier-mail images not yet assigned.",
    inputSchema: { type: 'object', properties: { product: { type: 'string' }, status: { type: 'string', enum: STATUSES } }, required: ['product'] } },
  { name: 'set_image', kind: 'act', description: 'Review an image: status (candidate|approved|rejected), rights (unknown|permitted|ours; permitted needs rightsNote with the evidence), primary (the page image), alt, moveTo (assign to another product). Approval requires known rights.',
    inputSchema: { type: 'object', properties: { product: { type: 'string' }, image: { type: 'string' }, status: { type: 'string', enum: STATUSES }, rights: { type: 'string', enum: RIGHTS }, rightsNote: { type: 'string' }, primary: { type: 'boolean' }, alt: { type: 'string' }, moveTo: { type: 'string' } }, required: ['product', 'image'] } },
  { name: 'image_preview', kind: 'read', description: 'The stored (stripped) bytes of one image as base64, for review before approval.',
    inputSchema: { type: 'object', properties: { product: { type: 'string' }, image: { type: 'string' } }, required: ['product', 'image'] } },
  { name: 'delete_image', kind: 'act', description: 'Delete an image record (and its bytes when no other product uses them).',
    inputSchema: { type: 'object', properties: { product: { type: 'string' }, image: { type: 'string' } }, required: ['product', 'image'] } },
  { name: 'create_experiment', kind: 'act', description: 'Plan an experiment against a hypothesis. Kill/success criteria default from the level\'s playbook, derived from the first product\'s economics.',
    inputSchema: { type: 'object', properties: { id: { type: 'string' }, title: { type: 'string' }, hypothesis: { type: 'string' }, products: { type: 'array', items: { type: 'string' } }, level: { type: 'string', enum: LEVELS }, channel: { type: 'string' }, design: { type: 'string' }, variants: { type: 'array', items: { type: 'string' } }, budgetCap: { type: 'number' }, assumedCvr: { type: 'number' }, kill: criteriaSchema, success: criteriaSchema }, required: ['title'] } },
  { name: 'set_experiment_status', kind: 'act', description: 'planned→running→(paused|done|killed). Record learnings when closing.',
    inputSchema: { type: 'object', properties: { id: { type: 'string' }, status: { type: 'string', enum: Object.keys(EXP_TX) }, learnings: { type: 'string' } }, required: ['id', 'status'] } },
  { name: 'set_currency', kind: 'act', description: "Pin an experiment's ad-account currency and its USD rate at launch (ECB reference rate unless usdPerUnit is given). Criteria stay in USD and are judged at the pinned rate; returns the budget cap and thresholds in the account currency for setting up the ad account. Optional markets: target countries. Only while planned unless force.",
    inputSchema: { type: 'object', properties: { experiment: { type: 'string' }, account: { type: 'string', description: 'e.g. GBP' }, usdPerUnit: { type: 'number' }, date: { type: 'string', description: 'YYYY-MM-DD rate date (default latest)' }, markets: { type: 'array', items: { type: 'string' } }, force: { type: 'boolean' } }, required: ['experiment', 'account'] } },
  { name: 'log_observation', kind: 'act', description: 'Log metrics for an experiment (one, or a batch via observations[]). Counts are increments, not cumulative totals. Money is logged as charged, in the ad account currency (default: the pinned one); each observation is stamped with that day\u2019s USD rate.',
    inputSchema: { type: 'object', properties: { experiment: { type: 'string' }, ...obsProps, observations: { type: 'array', items: { type: 'object', properties: obsProps } } }, required: ['experiment'] } },
  { name: 'evaluate', kind: 'act', description: 'Aggregate observations, check kill/success criteria (with 95% intervals on CTR/CVR), recommend kill|scale|continue|stop-budget, break down by variant, and record the decision on the experiment.',
    inputSchema: { type: 'object', properties: { experiment: { type: 'string' }, variant: { type: 'string' }, record: { type: 'boolean' } }, required: ['experiment'] } },
  { name: 'list_experiments', kind: 'read', description: 'Experiments, newest activity first; filter by status or hypothesis.', inputSchema: { type: 'object', properties: { status: { type: 'string' }, hypothesis: { type: 'string' } } } },
  { name: 'retire', kind: 'act', description: 'Retire (supersede, reversible) a docket/… fact such as a test fixture; an experiment takes its observations with it.',
    inputSchema: { type: 'object', properties: { key: { type: 'string' } }, required: ['key'] } },
  { name: 'get_experiment', kind: 'read', description: 'One experiment with its observations.', inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] } },
  ...DESK_TOOLS,
];
