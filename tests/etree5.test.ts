
import { generate5, sets5, applyEdits, bannedFrom, validateText, execute, score5, feedback, Asker, SEED5, MENU, JOIN_VARIANTS, type Case5 } from '../cells/jev/client/lib/etree5';
import { UNRES, type Deps } from '../cells/jev/client/lib/etree';

describe('round 5 join generator', () => {
  const cs = generate5(5101, 6, ['rail', 'meeting', 'delivery']);
  it('makes every variant per base, with records numbered in order', () => {
    expect(cs.length).toBe(6 * 3 * JOIN_VARIANTS.length);
    for (const c of cs) c.records.forEach((r, i) => expect(r.id).toBe(`r${i + 1}`));
  });
  it('gold follows the per-state answers', () => {
    for (const c of cs) {
      const ps = c.why.perState!;
      const st = Object.keys(ps);
      if (c.variant === 'none') expect(c.gold).toBe(UNRES);
      if (c.variant === 'agree') expect(c.gold).toBe(ps[st[0]].answer);
      if (c.variant === 'agree') expect(ps[st[0]].answer).toBe(ps[st[1]].answer);
      if (c.variant === 'disagree') expect(c.gold).toBe(UNRES);
      if (c.variant === 'established') expect(c.gold).toBe(ps[c.why.established!.state].answer);
    }
  });
  it('each per-state record names its state, and the established record names it too', () => {
    for (const c of cs) {
      for (const [s, { rid }] of Object.entries(c.why.perState!)) expect(c.records.find((r) => r.id === rid)?.text).toContain(s);
      if (c.why.established) expect(c.records.find((r) => r.id === c.why.established!.rid)?.text).toContain(c.why.established.state);
    }
  });
  it('yes and no are both common', () => {
    const golds = cs.map((c) => c.gold);
    expect(golds.filter((g) => g === 'yes').length).toBeGreaterThan(10);
    expect(golds.filter((g) => g === 'no').length).toBeGreaterThan(10);
  });
});

describe('round 5 validator', () => {
  const { train, dev } = sets5();
  const banned = bannedFrom([...train, ...dev]);
  it('accepts general text', () => {
    expect(() => validateText('check', 'Does record {rid} report what actually happened?', banned)).not.toThrow();
    for (const m of MENU) expect(() => applyEdits(SEED5, m.edits, banned)).not.toThrow();
  });
  it('rejects names from the cases, domain words and unknown placeholders', () => {
    expect(() => validateText('check', 'Is record {rid} about Ana?', banned)).toThrow(/names/);
    expect(() => validateText('check', 'Is record {rid} about the train?', banned)).toThrow(/domain word/);
    expect(() => validateText('check', 'Is record {x} relevant?', banned)).toThrow(/placeholder/);
    expect(() => validateText('world_member', 'Is it open?', banned)).toThrow(/\{m\}/);
  });
  it('does not mistake ordinary words for names', () => {
    expect(() => validateText('check', 'Does record {rid} give an analysis that is eligible and samples it?', banned)).not.toThrow();
  });
});

describe('round 5 execution', () => {
  // A fake Jev: ref picks the first mention; world says yes to the states in why.open; bears says yes if the
  // record names the assumed state (or the ref); answer reads yes/no from a per-record table.
  const c = generate5(77, 1, ['rail']).find((x) => x.variant === 'disagree')! as Case5;
  const yesNo = Object.fromEntries(Object.values(c.why.perState!).map((p) => [p.rid, p.answer]));
  const fake: Deps = {
    async decideMany(items) {
      return items.map((it) => {
        const q = it.questions as Record<string, { type: string; instructions?: string; criteria?: Record<string, null> }>;
        const st = it.state as { record?: string; interpretation?: { about: string; assuming?: string } };
        if (q.ref) return { ref: { probabilities: { [c.mentions[0]]: 1 } }, sought: { probabilities: { observation: 1 } } };
        if (q.bears) {
          const about = st.interpretation?.assuming ?? st.interpretation?.about ?? '';
          const rec = c.records.find((r) => r.text === st.record)!;
          const hit = Object.keys(c.why.perState!).some((s) => about.includes(s) && rec.text.includes(s) && yesNo[rec.id]);
          return { bears: { noul: hit ? 1 : 0 }, answer: { probabilities: { [yesNo[rec.id] ?? 'yes']: 1 } } };
        }
        // membership: m<k> per mention
        return Object.fromEntries(c.mentions.map((m, k) => [`m${k}`, { noul: c.why.open!.includes(m) ? 1 : 0 }]));
      });
    },
  };
  it('a world question with agree turns disagreeing states into unresolved; commit picks one', async () => {
    const P = applyEdits(SEED5, [MENU.find((m) => m.name === 'world')!.edits[0], { op: 'set_combine', mode: 'agree' }], []);
    const t = await execute(P, [c], new Asker(fake));
    expect(t[0].readings.map((r) => r.world).sort()).toEqual([...c.why.open!].sort());
    expect(t[0].said).toBe(UNRES);
    const t2 = await execute({ ...P, combine: 'commit' }, [c], new Asker(fake));
    expect(['yes', 'no']).toContain(t2[0].said);
    expect(score5([c], [t[0].said]).acc).toBe(1);
  });
  it('caches identical items', async () => {
    let calls = 0;
    const counting: Deps = { decideMany: async (items, l) => ((calls += items.length), fake.decideMany(items, l)) };
    const A = new Asker(counting);
    await execute(SEED5, [c], A);
    const first = calls;
    await execute(SEED5, [c], A);
    expect(calls).toBe(first);
  });
  it('teachers differ: gold says nothing, corrective names the repair, socratic does not', async () => {
    const t = (await execute(SEED5, [c], new Asker(fake)))[0];
    expect(feedback(c, t, 'gold')).toBe('');
    expect(feedback(c, t, 'corrective')).toMatch(/for each/);
    expect(feedback(c, t, 'socratic')).not.toMatch(/for each/);
    expect(feedback(c, t, 'socratic')).toMatch(/\?/);
  });
});
