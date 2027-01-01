/**
 * ADR-0102 — a cell's markdown as facts. The planner is pure; the projector runs
 * against the in-memory store with the `cells` service faked at the client seam.
 */
import { createCellDocsHandler, cellDocsManifestKey, CELL_DOCS_CONFIG_KEY, CELL_DOCS_EVENT } from '../services/workspace/cell-docs';
import { cellDocKey, diffSections, planCellDoc, resolveLinks, splitLong, SECTION_MAX_CHARS } from '../services/workspace/cell-docs-plan';
import { createMemoryGrantStore } from '../services/workspace/grants';
import { contentHash, createMemoryStateStore, createObservedState, embeddableText } from '../platform/runtime';
import type { ServiceContext } from '../platform/runtime';
import * as client from '../platform/runtime/service-client';

const NOTE = ['# Bet 16', '', 'Opening line, long enough to be a summary.', '', '## Method', '', 'How it was run.', '', '## Results', '', '### People', '', 'People are harder to read than hands we made.', ''].join('\n');

describe('planCellDoc', () => {
  const slugs = (md: string, path = 'static/x.md') => planCellDoc(path, md).sections.map((s) => s.slug);

  it('keys sections by heading and carries the headings above in the title', () => {
    const p = planCellDoc('static/simcap/bet.md', NOTE);
    expect(p.title).toBe('simcap · Bet 16');
    expect(p.summary).toBe('Opening line, long enough to be a summary.');
    expect(p.outline).toBe('Method · Results · People');
    // "Results" has nothing of its own, so it is a label and not a section.
    expect(p.sections.map((s) => [s.slug, s.title])).toEqual([
      ['_top', 'simcap · Bet 16'],
      ['method', 'simcap · Bet 16 › Method'],
      ['people', 'simcap · Bet 16 › Results › People'],
    ]);
  });

  it('ignores headings in code fences, numbers repeats, and reads CRLF alike', () => {
    const md = '# T\n\n## Run\n\n```sh\n# not a heading\n```\n\n## Run\n\nagain\n';
    expect(slugs(md)).toEqual(['run', 'run-2']);
    expect(planCellDoc('a.md', md.replace(/\n/g, '\r\n'))).toEqual(planCellDoc('a.md', md));
  });

  it('keeps what a chart says and drops its numbers', () => {
    const md = '# T\n\n```chart\n{"title":"One score","note":"Bet 13 is left out.","series":[[1,2],[3,4]]}\n```\n';
    expect(planCellDoc('a.md', md).sections[0].content).toBe('(Chart: One score. Bet 13 is left out.)');
  });

  it('splits what is too long to embed, losing nothing', () => {
    const para = (n: number, c: string): string => c.repeat(n);
    const text = [para(5000, 'a'), para(5000, 'b'), `${para(6000, 'c')}\n${para(6000, 'd')}`, para(20000, 'e')].join('\n\n');
    const parts = splitLong(text);
    expect(Math.max(...parts.map((p) => p.length))).toBeLessThanOrEqual(SECTION_MAX_CHARS);
    expect(parts.join('').replace(/\s/g, '')).toBe(text.replace(/\s/g, ''));
    expect(slugs(`# T\n\n## Long\n\n${text}`).slice(0, 3)).toEqual(['long', 'long/2', 'long/3']);
  });

  it('an inserted section is one write; a renamed heading points at its successor', () => {
    const before = planCellDoc('a.md', NOTE).sections;
    const inserted = planCellDoc('a.md', NOTE.replace('## Method', '## Why\n\nBecause.\n\n## Method')).sections;
    expect(diffSections(before, inserted).write.map((s) => s.slug)).toEqual(['why']);
    expect(diffSections(before, inserted).retire).toEqual([]);
    const renamed = diffSections(before, planCellDoc('a.md', NOTE.replace('## Method', '## How')).sections);
    expect(renamed.write.map((s) => s.slug)).toEqual(['how']);
    expect(renamed.retire).toEqual([{ slug: 'method', by: 'how' }]);
  });

  it('resolves relative links, and rooted ones only when the name is unambiguous', () => {
    const paths = ['static/s/a.md', 'static/s/b.md', 'static/c.md', 'static/t/README.md', 'static/u/README.md'];
    const from = 'static/s/a.md';
    expect(resolveLinks(from, ['./b.md', '../c.md', 'gone.md', 'a.md'], paths)).toEqual(['static/c.md', 'static/s/b.md']);
    expect(resolveLinks(from, ['/s/a/b.md', '/x/README.md'], paths)).toEqual(['static/s/b.md']);
    expect(planCellDoc(from, '[x](b.md#y) [z](https://e.org/q.md)').links).toEqual(['b.md']);
  });
});

describe('createCellDocsHandler', () => {
  const ID = 'lab-1';
  const OWNER = 'alice';
  const store = () => createObservedState(createMemoryStateStore());
  let state: ReturnType<typeof store>;
  let trees: Record<string, Record<string, string>>;
  let emitted: Array<Record<string, unknown>>;
  let reads: string[][];
  let onRead: (() => Promise<void>) | undefined;

  const key = (path: string, slug?: string): string => cellDocKey(ID, path) + (slug ? `/${slug}` : '');
  const peek = async (k: string) => (await state.getMany(OWNER, [k]))[k];
  const ctx = {
    config: { registry: {} },
    correlationId: 't',
    events: { emit: async (type: string, d: Record<string, unknown>) => { if (type === CELL_DOCS_EVENT) emitted.push(d); } },
    logger: { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} },
  } as unknown as ServiceContext;
  const wake = (detail: Record<string, unknown> = {}, source = 'workspace'): Promise<void> =>
    Promise.resolve(createCellDocsHandler(() => ({ state, grants: createMemoryGrantStore() }))({ cellId: ID, owner: OWNER, ...detail }, ctx, { source, detailType: CELL_DOCS_EVENT }));
  /** Run passes until none is asked for; returns how many it took. */
  const settle = async (): Promise<number> => {
    let n = 0;
    for (let next: Record<string, unknown> | undefined = {}; next; next = emitted.shift()) {
      await wake(next);
      if (++n > 50) throw new Error('never settles');
    }
    return n;
  };
  const point = (version: string, files: Record<string, string>, extra: Record<string, unknown> = {}) => {
    trees[version] = files;
    return state.put({ scope: OWNER, key: `cells/${ID}`, value: { cellId: ID, name: 'lab', address: '/@alice/lab', status: 'ACTIVE', version, treeVersion: version, ...extra }, type: 'cell' });
  };
  const deploy = async (version: string, files: Record<string, string>): Promise<number> => {
    await point(version, files);
    return settle();
  };

  beforeEach(async () => {
    state = store();
    trees = {};
    emitted = [];
    reads = [];
    onRead = undefined;
    jest.spyOn(client, 'createServiceClient').mockImplementation(((opts: { user?: string }) => () => ({
      command: async (name: string, p: { treeVersion: string; paths?: string[] }) => {
        expect([name, opts.user]).toEqual(['sourceDocs', OWNER]);
        const tree = trees[p.treeVersion];
        if (!tree) return { docs: null };
        const all = Object.entries(tree).map(([path, content]) => ({ path, version: contentHash(content), bytes: content.length, content }));
        if (!p.paths) return { docs: all.map(({ content: _c, ...d }) => d) };
        reads.push(p.paths);
        await onRead?.();
        return { docs: all.filter((d) => p.paths!.includes(d.path)) };
      },
    })) as unknown as typeof client.createServiceClient);
    await state.put({ scope: OWNER, key: CELL_DOCS_CONFIG_KEY, value: { cells: ['lab'] } });
  });
  afterEach(() => jest.restoreAllMocks());

  it('writes a document and its sections, searchable by their place in it', async () => {
    await deploy('1', { 'static/simcap/bet.md': NOTE, 'static/simcap/b.md': '# B\n\n[the bet](bet.md)\n' });
    const doc = await peek(key('static/simcap/bet.md'));
    expect(doc?._meta).toMatchObject({ type: 'cell-doc', writer: 'platform/cells', revision: 1 });
    expect(doc?.value).toMatchObject({ title: 'simcap · Bet 16', cell: `cells/${ID}`, deploy: '1' });
    const s = await peek(key('static/simcap/bet.md', 'people'));
    expect(s?._meta.type).toBe('cell-doc-section');
    expect(embeddableText('file/x', s?.value)).toBe('simcap · Bet 16 › Results › People\nPeople are harder to read than hands we made.');
    expect((await peek(key('static/simcap/b.md')))?.value).toMatchObject({ references: [key('static/simcap/bet.md')] });
  });

  it('a redeploy with no doc change writes and reads nothing', async () => {
    await deploy('1', { 'a.md': NOTE });
    reads = [];
    await deploy('2', { 'a.md': NOTE });
    expect(reads).toEqual([]);
    for (const k of [key('a.md'), key('a.md', 'method'), cellDocsManifestKey(ID)]) expect((await peek(k))?._meta.revision).toBe(1);
  });

  it('an edit is a revision of the section and the document, and of nothing else', async () => {
    await deploy('1', { 'a.md': NOTE });
    await deploy('2', { 'a.md': NOTE.replace('How it was run.', 'How it was rerun.') });
    const s = await peek(key('a.md', 'method'));
    expect(s?._meta.revision).toBe(2);
    expect(s?.value).toMatchObject({ content: 'How it was rerun.' });
    expect((await peek(key('a.md')))?._meta.revision).toBe(2);
    expect((await peek(key('a.md', 'people')))?._meta.revision).toBe(1);
  });

  it('a removed section is superseded, and comes back as the same fact', async () => {
    await deploy('1', { 'a.md': NOTE });
    await deploy('2', { 'a.md': NOTE.replace('## Method\n\nHow it was run.\n', '') });
    expect((await peek(key('a.md', 'method')))?._meta).toMatchObject({ superseded: true, supersededBy: null });
    await deploy('3', { 'a.md': NOTE });
    expect((await peek(key('a.md', 'method')))?._meta).toMatchObject({ superseded: false, revision: 2 });
  });

  it('a renamed heading and a moved file take their links with them', async () => {
    await deploy('1', { 'a.md': NOTE });
    await state.link(OWNER, 'claim/1', 'evidence', key('a.md', 'method'), null);
    const cites = async (): Promise<string[]> => {
      const out: string[] = [];
      for (const k of [key('a.md', 'method'), key('a.md', 'how'), key('b.md', 'how')]) {
        if ((await state.neighbors(OWNER, k)).inbound.some((e) => e.from === 'claim/1')) out.push(k);
      }
      return out;
    };
    const renamed = NOTE.replace('## Method', '## How');
    await deploy('2', { 'a.md': renamed });
    expect((await peek(key('a.md', 'method')))?._meta.supersededBy).toBe(key('a.md', 'how'));
    expect(await cites()).toEqual([key('a.md', 'how')]);
    await deploy('3', { 'b.md': renamed });
    expect((await peek(key('a.md')))?._meta).toMatchObject({ superseded: true, supersededBy: key('b.md') });
    expect(await cites()).toEqual([key('b.md', 'how')]);
  });

  it('a large load is spread over passes and never leaves a document half written', async () => {
    const big = `# Big\n\n${Array.from({ length: 300 }, (_, i) => `## S${i}\n\ntext ${i}\n`).join('\n')}`;
    const files: Record<string, string> = { 'z-big.md': big };
    for (let i = 0; i < 90; i++) files[`n${i}.md`] = NOTE.replace('16', `${i}`);
    const passes = await deploy('1', files);
    expect(passes).toBeGreaterThan(2);
    expect(passes).toBeLessThan(6);
    for (const p of Object.keys(files)) expect((await peek(key(p)))?._meta.revision).toBe(1);
    expect((await peek(key('z-big.md', 's299')))?._meta.revision).toBe(1);
  });

  it('a pass that fails part-way keeps what it finished, and the retry does the rest', async () => {
    const real = state.put.bind(state);
    let boom = true;
    jest.spyOn(state, 'put').mockImplementation(async (w, id) => {
      if (boom && w.key === key('b.md', 'people')) { boom = false; throw new Error('throttled'); }
      return real(w, id);
    });
    await point('1', { 'a.md': NOTE, 'b.md': NOTE });
    await expect(wake()).rejects.toThrow('throttled');
    expect(await peek(key('b.md'))).toBeNull();
    await settle();
    expect((await peek(key('a.md')))?._meta.revision).toBe(1);
    expect((await peek(key('b.md', 'people')))?._meta.superseded).toBe(false);
  });

  it('a deploy that lands during a pass is picked up, and two passes never overlap', async () => {
    await point('1', { 'a.md': NOTE });
    onRead = async () => {
      onRead = undefined;
      await point('2', { 'a.md': NOTE.replace('How it was run.', 'Newer.') });
      await wake(); // its event arrives while the first pass holds the lease
      expect(reads).toHaveLength(1);
    };
    await settle();
    expect((await peek(key('a.md', 'method')))?.value).toMatchObject({ content: 'Newer.' });
  });

  it('retires everything when the cell is deleted or comes off the list', async () => {
    await deploy('1', { 'a.md': NOTE });
    await point('1', {}, { status: 'DELETED' });
    await settle();
    for (const k of [key('a.md'), key('a.md', 'people'), cellDocsManifestKey(ID)]) expect((await peek(k))?._meta.superseded).toBe(true);
    // And all of it returns with the cell, sections included.
    await deploy('2', { 'a.md': NOTE });
    for (const k of [key('a.md'), key('a.md', 'people')]) expect((await peek(k))?._meta.superseded).toBe(false);
    await state.put({ scope: OWNER, key: CELL_DOCS_CONFIG_KEY, value: { cells: [] } });
    await settle();
    expect((await peek(key('a.md')))?._meta.superseded).toBe(true);
  });

  it('does nothing for a cell not on the list, a tree with no snapshot, or a stranger', async () => {
    await deploy('1', { 'a.md': NOTE });
    await point('2', {});
    delete trees['2'];
    await settle();
    expect((await peek(key('a.md')))?._meta.superseded).toBe(false);

    await state.put({ scope: OWNER, key: 'cells/other', value: { cellId: 'other', name: 'other', status: 'ACTIVE', version: '1', treeVersion: '1' } });
    await wake({ cellId: 'other' });
    expect(await peek(cellDocKey('other', 'a.md'))).toBeNull();

    state = store();
    await point('1', { 'a.md': NOTE });
    await wake({}, 'cell-evil');
    expect(await peek(key('a.md'))).toBeNull();
  });
});
