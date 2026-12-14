#!/usr/bin/env node
/**
 * Load a whitespace research batch into @c15r/dropship via the parc.land
 * gateway (/mcp → act @c15r/dropship.add_product). Idempotent by id: an
 * existing product is patched with set_whitespace + update_product instead.
 *
 *   node scripts/dropship-load-candidates.mjs docs/dropship-research/whitespace-2026-12.json
 *
 * Economics assumptions (stated per product in `notes`):
 *   price      = retail low + 40% of the range (conservative mid)
 *   shipping   = by weight class: light 5, medium 10, heavy 18, bulky 35, freight (10kg+) 60 (+4 lithium battery)
 *   duty       = US: 25% (China→US Section 301, conservative — verify HTS); GB: 4% + 20% VAT in price
 *   refundRate = 5%, or 10% where fitment/fragility/quality risk is flagged
 */
import { readFileSync } from 'node:fs';

const BASE = process.env.PARC_BASE ?? 'https://parc.land';
const token = process.env.PARC_TOKEN ?? JSON.parse(readFileSync('/tmp/parc-token.json', 'utf8')).access_token;
const SHIP = { light: 5, medium: 10, heavy: 18, bulky: 35, freight: 60 };

async function call(verb, target, input) {
  const res = await fetch(`${BASE}/mcp`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}`, accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: Date.now(), method: 'tools/call', params: { name: verb, arguments: { target, input } } }),
  });
  const text = await res.text();
  const body = text.startsWith('{') ? JSON.parse(text) : JSON.parse(text.split('\n').find((l) => l.startsWith('data:')).slice(5));
  const out = body.result?.content?.[0]?.text ?? JSON.stringify(body.error ?? body);
  try { return { ok: !body.result?.isError, value: JSON.parse(out) }; } catch { return { ok: !body.result?.isError, value: out }; }
}

const batch = JSON.parse(readFileSync(process.argv[2], 'utf8'));
for (const c of batch) {
  const market = c.market ?? 'US';
  const price = Math.round(c.retail[0] + 0.4 * (c.retail[1] - c.retail[0]));
  const shippingCost = SHIP[c.weight] + (c.battery ? 4 : 0);
  const econ = {
    price, productCost: c.cost, shippingCost,
    dutyRate: c.duty ?? (market === 'GB' ? 0.04 : 0.25),
    vatRate: market === 'GB' ? 0.2 : 0,
    refundRate: c.riskyReturns ? 0.1 : 0.05,
  };
  const whitespace = {
    ratings: c.ratings,
    whyUnmarketed: c.why,
    sellers: c.sellers,
    adSaturationEvidence: c.adEvidence,
    audience: {
      who: c.who, ageMin: c.age[0], ageMax: c.age[1], genderSkew: c.gender,
      countries: c.countries ?? [market], whereTheyGather: c.gather, metaInterestProxies: c.interests,
    },
    complianceFlags: c.flags,
    creativeAngle: c.angle,
    sources: c.sources,
  };
  const notes = `Market model: ${market}. Price ${price} = conservative mid of retail ${c.retail.join('–')}; shipping ${shippingCost} (${c.weight}${c.battery ? ' + lithium' : ''}); duty ${econ.dutyRate * 100}%${econ.vatRate ? `, VAT ${econ.vatRate * 100}% in price` : ''}; refunds ${econ.refundRate * 100}%. Supplier cost ${c.cost} from ${c.supplier}. Research batch ${c.batch}.`;
  const add = await call('act', '@c15r/dropship.add_product', {
    id: c.id, name: c.name, supplier: c.supplier, sourceUrl: c.sourceUrl, category: c.cluster,
    signals: { research: c.batch, retailRangeUSD: c.retail }, notes, whitespace, ...econ,
  });
  const s = add.value?.product?.whitespaceScore;
  console.log(`${add.ok ? '✓' : '✗'} ${c.id.padEnd(28)} price ${String(price).padStart(4)}  contrib ${String(add.value?.product?.econ?.contribution ?? '?').padStart(7)}  score ${s?.score ?? '?'}${s?.gates?.length ? '  GATED ' + s.gates.join('; ') : ''}${add.ok ? '' : '  ' + JSON.stringify(add.value).slice(0, 200)}`);
}
