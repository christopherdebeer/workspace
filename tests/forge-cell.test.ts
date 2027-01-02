/**
 * forge cell — the dynamic-cell control plane (a backend tool-provider).
 *
 * Exercises the pure building blocks (zip framing, the CloudFormation cell
 * template, the registry) and the real `forge` handler invoked the way the
 * gateway/dispatch reach it — via command envelopes — with AWS
 * (CloudFormation/S3/DynamoDB/Lambda) and the esbuild transpiler stubbed.
 * Asserts create transpiles + provisions a `cell-*` stack + records the cell,
 * that `callCell` invokes only for authorised principals, and that
 * `describeTools` advertises the create scope for the gateway to enforce.
 */
import { handler as forge, redactLogLine, deployChangesOf, deployNoteOf } from '../services/cells/service';
import { crc32, zipStore, zipStream } from '../services/cells/zip';
import { buildCellTemplate, cellResourceName } from '../services/cells/cell-template';
import { createRegistry, __setDocumentClient, CellRecord } from '../services/cells/registry';
import { __setEsbuild } from '../services/cells/transpile';
import {
  __setCloudFormation,
  __setS3,
  __setLambda as __setProvisionerLambda,
  __setCloudWatchLogs,
} from '../services/cells/provisioner';

// ── in-memory AWS stubs ────────────────────────────────────────────

interface Item {
  pk: string;
  sk: string;
  [k: string]: unknown;
}

function memoryDocClient(): { store: Map<string, Item> } & Record<string, unknown> {
  const store = new Map<string, Item>();
  const key = (k: { pk: string; sk: string }) => `${k.pk}|${k.sk}`;
  return {
    store,
    get: ({ Key }: { Key: { pk: string; sk: string } }) => ({
      promise: async () => ({ Item: store.get(key(Key)) }),
    }),
    put: ({ Item }: { Item: Item }) => ({
      promise: async () => {
        store.set(key(Item), Item);
        return {};
      },
    }),
    update: ({
      Key,
      ExpressionAttributeValues,
    }: {
      Key: { pk: string; sk: string };
      ExpressionAttributeValues: Record<string, unknown>;
    }) => ({
      promise: async () => {
        const item = store.get(key(Key));
        if (item) {
          if (':s' in ExpressionAttributeValues) item.status = ExpressionAttributeValues[':s'];
          if (':d' in ExpressionAttributeValues) item.deploy = ExpressionAttributeValues[':d'];
          if (':u' in ExpressionAttributeValues) item.updatedAt = ExpressionAttributeValues[':u'];
        }
        return {};
      },
    }),
    transactWrite: ({ TransactItems }: {
      TransactItems: Array<{ Delete: { Key: { pk: string; sk: string }; ExpressionAttributeValues?: Record<string, unknown> } }>;
    }) => ({
      promise: async () => {
        for (const { Delete: d } of TransactItems) {
          const want = d.ExpressionAttributeValues?.[':deleting'];
          if (want && store.get(key(d.Key))?.status !== want) {
            throw Object.assign(new Error('cancelled'), { code: 'TransactionCanceledException' });
          }
        }
        for (const { Delete: d } of TransactItems) store.delete(key(d.Key));
        return {};
      },
    }),
    query: ({ ExpressionAttributeValues }: { ExpressionAttributeValues: Record<string, unknown> }) => ({
      promise: async () => ({
        Items: [...store.values()].filter((i) => i.pk === ExpressionAttributeValues[':pk']),
      }),
    }),
    scan: ({ ExpressionAttributeValues }: { ExpressionAttributeValues: Record<string, unknown> }) => ({
      promise: async () => {
        const rows = [...store.values()].filter((i) => i.sk === ExpressionAttributeValues[':a']);
        // listActive: ACTIVE profile rows for the global type vocabulary.
        if (':active' in ExpressionAttributeValues) {
          return { Items: rows.filter((i) => i.status === ExpressionAttributeValues[':active']) };
        }
        // listAccessibleBy: rows the principal owns/was granted (whole or per-tool).
        const p = ExpressionAttributeValues[':p'] as string;
        return {
          Items: rows.filter(
            (i) =>
              (Array.isArray(i.grants) && (i.grants as string[]).includes(p)) ||
              (typeof i.toolGrants === 'object' && i.toolGrants !== null && p in (i.toolGrants as Record<string, unknown>)),
          ),
        };
      },
    }),
  };
}

const cfnCalls: Array<{ StackName: string; TemplateBody: string }> = [];
const s3Calls: Array<{ Bucket: string; Key: string }> = [];
let lambdaResponse: unknown = { statusCode: 200, body: JSON.stringify({ ok: true }) };

function installAwsStubs(): void {
  __setDocumentClient(memoryDocClient() as unknown as Parameters<typeof __setDocumentClient>[0]);
  __setS3({
    putObject: (p: { Bucket: string; Key: string }) => {
      s3Calls.push({ Bucket: p.Bucket, Key: p.Key });
      return { promise: async () => ({}) };
    },
    // A deploy snapshots the source tree first (list + read the tree cache);
    // these tests are about the control plane, so the tree reads as empty.
    listObjectsV2: () => ({ promise: async () => ({ Contents: [] }) }),
    getObject: () => ({
      promise: async () => {
        throw Object.assign(new Error('NoSuchKey'), { code: 'NoSuchKey' });
      },
    }),
  } as unknown as Parameters<typeof __setS3>[0]);
  __setCloudFormation({
    createStack: (p: { StackName: string; TemplateBody: string }) => {
      cfnCalls.push(p);
      return { promise: async () => ({ StackId: 'id' }) };
    },
    describeStacks: () => ({
      promise: async () => ({ Stacks: [{ StackStatus: 'CREATE_COMPLETE', Outputs: [] }] }),
    }),
    deleteStack: () => ({ promise: async () => ({}) }),
  } as unknown as Parameters<typeof __setCloudFormation>[0]);
  __setProvisionerLambda({
    invoke: () => ({ promise: async () => ({ Payload: JSON.stringify(lambdaResponse) }) }),
  } as unknown as Parameters<typeof __setProvisionerLambda>[0]);
  __setCloudWatchLogs({
    filterLogEvents: (p: { logGroupName: string }) => ({
      promise: async () => ({
        events: p.logGroupName.startsWith('/aws/lambda/cell-')
          ? [{ timestamp: 1_700_000_000_000, message: 'hello from cell\n' }]
          : p.logGroupName.includes('DispatchServiceFunction')
            ? [{ timestamp: 1_700_000_000_000, message: 'GET / 404 — Authorization: Bearer abc.def.ghijkl token=secret123\n' }]
            : [],
      }),
    }),
    describeLogGroups: (p: { logGroupNamePrefix?: string }) => ({
      promise: async () => ({
        logGroups: p.logGroupNamePrefix?.includes('DispatchServiceFunction')
          ? [{ logGroupName: '/aws/lambda/teststack-DispatchServiceFunctionABC123-XYZ', creationTime: 1 }]
          : [],
      }),
    }),
  } as unknown as Parameters<typeof __setCloudWatchLogs>[0]);
  process.env.PLATFORM_STACK_NAME = 'teststack';
  __setEsbuild({
    initialize: async () => undefined,
    transform: async (code: string) => ({ code: `/*compiled*/ ${code}`, warnings: [], map: '' }),
  } as unknown as Parameters<typeof __setEsbuild>[0]);
}

// forge is reached the way the gateway/dispatch reach it: a command envelope
// carrying the (already-validated) caller as `user`.
interface CommandResult<T = unknown> {
  ok: boolean;
  result?: T;
  error?: string;
}
/** What a cell owner's deploy token carries (scripts/cell-sync.mjs mints it). */
const OWNER_SCOPES = ['cells:create', 'read:workspace', 'write:workspace', 'workspace:admin'];
async function call<T = unknown>(
  user: string | undefined,
  command: string,
  payload: unknown,
  scopes: string[] = OWNER_SCOPES,
): Promise<CommandResult<T>> {
  return (await forge({ __command: command, payload, user, ...(user ? { scopes } : {}) })) as CommandResult<T>;
}

// A bus event the way EventBridge delivers it (source IAM-attested by the route).
async function emitEvent(detailType: string, detail: Record<string, unknown>): Promise<void> {
  await forge({ 'detail-type': detailType, source: 'cells', detail } as unknown as Parameters<typeof forge>[0]);
}

describe('cells: zip framing', () => {
  it('crc32 matches the known IEEE vector for "123456789"', () => {
    expect(crc32(Buffer.from('123456789'))).toBe(0xcbf43926);
  });
  it('zipStream writes the same bytes as zipStore, holding only a window of files', async () => {
    const files = Array.from({ length: 50 }, (_, i) => ({ name: `static/é${i}.bin`, content: Buffer.alloc(i * 7, i) }));
    let open = 0;
    let most = 0;
    const lazy = files.map((f) => ({
      name: f.name,
      content: async () => { most = Math.max(most, ++open); await new Promise((r) => setImmediate(r)); open--; return f.content; },
    }));
    const out: Buffer[] = [];
    for await (const c of zipStream([{ name: 'index.js', content: 'x=1' }, ...lazy], 4)) out.push(c);
    expect(Buffer.concat(out).equals(zipStore([{ name: 'index.js', content: 'x=1' }, ...files]))).toBe(true);
    expect(most).toBeLessThanOrEqual(4);
  });

  it('zipStore frames a local header + EOCD signature', () => {
    const zip = zipStore([{ name: 'index.js', content: 'exports.x=1' }]);
    expect(zip.readUInt32LE(0)).toBe(0x04034b50);
    expect(zip.readUInt32LE(zip.length - 22)).toBe(0x06054b50);
  });
});

describe('cells: cell template', () => {
  const tpl = buildCellTemplate({
    cellId: 'notes-abc12345',
    owner: 'alice',
    codeBucket: 'bucket',
    codeKey: 'cells/notes/x.zip',
    boundaryArn: 'arn:aws:iam::111:policy/boundary',
    eventBusName: 'platform-bus',
    eventBusArn: 'arn:aws:events:us-east-1:111:event-bus/platform-bus',
    region: 'us-east-1',
    accountId: '111',
  }) as { Resources: Record<string, { Type: string; Properties: Record<string, unknown> }> };

  it('names the function/role/table cell-<id> for ARN-scopable boundaries', () => {
    expect(cellResourceName('notes-abc12345')).toBe('cell-notes-abc12345');
    expect(tpl.Resources.CellFunction.Properties.FunctionName).toBe('cell-notes-abc12345');
    expect(tpl.Resources.CellTable.Properties.TableName).toBe('cell-notes-abc12345');
  });
  it('attaches the permission boundary to the cell role', () => {
    expect(tpl.Resources.CellRole.Properties.PermissionsBoundary).toBe('arn:aws:iam::111:policy/boundary');
  });

  it('grants no substrate access when no substrate table is configured', () => {
    const role = tpl.Resources.CellRole.Properties as {
      Policies: Array<{ PolicyDocument: { Statement: Array<{ Sid: string }> } }>;
    };
    const sids = role.Policies[0].PolicyDocument.Statement.map((s) => s.Sid);
    expect(sids).not.toContain('SubstrateOwnScopeRead');
    const env = tpl.Resources.CellFunction.Properties.Environment as { Variables: Record<string, string> };
    expect(env.Variables.SUBSTRATE_TABLE).toBeUndefined();
  });
});

describe('cells: cell template substrate access', () => {
  const substrateArn = 'arn:aws:dynamodb:us-east-1:111:table/substrate';
  const tpl = buildCellTemplate({
    cellId: 'notes-abc12345',
    owner: 'alice',
    codeBucket: 'bucket',
    codeKey: 'cells/notes/x.zip',
    boundaryArn: 'arn:aws:iam::111:policy/boundary',
    eventBusName: 'platform-bus',
    eventBusArn: 'arn:aws:events:us-east-1:111:event-bus/platform-bus',
    region: 'us-east-1',
    accountId: '111',
    substrateTable: { name: 'substrate', arn: substrateArn },
  }) as { Resources: Record<string, { Type: string; Properties: Record<string, unknown> }> };

  interface PolicyStatement {
    Sid: string;
    Action: string[];
    Resource: string[];
    Condition?: Record<string, Record<string, string[]>>;
  }
  const statements = (
    tpl.Resources.CellRole.Properties as {
      Policies: Array<{ PolicyDocument: { Statement: PolicyStatement[] } }>;
    }
  ).Policies[0].PolicyDocument.Statement;

  it('grants read-only substrate access scoped to the owner via LeadingKeys', () => {
    const stmt = statements.find((s) => s.Sid === 'SubstrateOwnScopeRead');
    expect(stmt).toBeDefined();
    // Read-only: an organ observes the reef; writes stay mediated.
    expect(stmt!.Action.sort()).toEqual(['dynamodb:BatchGetItem', 'dynamodb:GetItem', 'dynamodb:Query']);
    expect(stmt!.Resource).toEqual([substrateArn, `${substrateArn}/index/*`]);
    // The condition is the authority boundary: only the owner's partitions,
    // on the table and (scope-prefixed) GSIs alike.
    const leading = stmt!.Condition?.['ForAllValues:StringLike']?.['dynamodb:LeadingKeys'];
    expect(leading).toEqual([
      'STATE#alice',
      'TRAJ#alice',
      'SEQ#alice',
      'IN#alice#*',
      'TYPE#alice#*',
    ]);
  });

  it('injects SUBSTRATE_TABLE into the cell environment', () => {
    const env = tpl.Resources.CellFunction.Properties.Environment as { Variables: Record<string, string> };
    expect(env.Variables.SUBSTRATE_TABLE).toBe('substrate');
  });
});

describe('cells: registry', () => {
  it('puts, gets, lists by owner, and grants', async () => {
    __setDocumentClient(memoryDocClient() as unknown as Parameters<typeof __setDocumentClient>[0]);
    const reg = createRegistry('forge-table');
    const rec: CellRecord = {
      cellId: 'notes-abc', name: 'notes', owner: 'alice', description: null,
      functionName: 'cell-notes-abc', stackName: 'cell-notes-abc', grants: ['alice'],
      status: 'CREATING', createdAt: 't', updatedAt: 't',
    };
    await reg.put(rec);
    expect((await reg.get('notes-abc'))?.owner).toBe('alice');
    expect((await reg.listByOwner('alice')).map((c) => c.cellId)).toEqual(['notes-abc']);
    await reg.setStatus('notes-abc', 'ACTIVE');
    expect((await reg.get('notes-abc'))?.status).toBe('ACTIVE');
    const granted = await reg.addGrant('notes-abc', 'bob');
    expect(granted?.grants).toContain('bob');
    // listAccessibleBy returns cells the principal owns or was granted.
    expect((await reg.listAccessibleBy('alice')).map((c) => c.cellId)).toEqual(['notes-abc']);
    expect((await reg.listAccessibleBy('bob')).map((c) => c.cellId)).toEqual(['notes-abc']);
    expect(await reg.listAccessibleBy('carol')).toEqual([]);
    __setDocumentClient(undefined);
  });

  it('listActive returns only ACTIVE cells and round-trips declared types', async () => {
    __setDocumentClient(memoryDocClient() as unknown as Parameters<typeof __setDocumentClient>[0]);
    const reg = createRegistry('forge-table');
    const base = {
      description: null, functionName: 'fn', stackName: 'stk', grants: ['alice'],
      createdAt: 't', updatedAt: 't',
    };
    await reg.put({ cellId: 'lit-1', name: 'lit', owner: 'alice', status: 'CREATING', ...base,
      types: [{ type: 'doc', manager: '@alice/lit', icon: '📄' }] });
    await reg.put({ cellId: 'input-1', name: 'input', owner: 'alice', status: 'ACTIVE', ...base,
      types: [{ type: 'capture', manager: '@alice/input', icon: '📥' }] });
    const active = await reg.listActive();
    expect(active.map((c) => c.cellId)).toEqual(['input-1']);
    expect(active[0].types).toEqual([{ type: 'capture', manager: '@alice/input', icon: '📥' }]);
    // Once the lit cell flips ACTIVE its types become visible too.
    await reg.setStatus('lit-1', 'ACTIVE');
    expect((await reg.listActive()).map((c) => c.cellId).sort()).toEqual(['input-1', 'lit-1']);
    __setDocumentClient(undefined);
  });
});

describe('cells: backend commands', () => {
  beforeEach(() => {
    process.env.SERVICE_NAME = 'cells';
    process.env.TABLE_NAME = 'forge-table';
    process.env.CELL_CODE_BUCKET = 'code-bucket';
    process.env.CELL_PERMISSION_BOUNDARY_ARN = 'arn:aws:iam::111:policy/boundary';
    process.env.CELL_EVENT_BUS_NAME = 'platform-bus';
    process.env.CELL_EVENT_BUS_ARN = 'arn:aws:events:us-east-1:111:event-bus/platform-bus';
    process.env.CELL_ACCOUNT_ID = '111';
    process.env.CELL_REGION = 'us-east-1';
    cfnCalls.length = 0;
    s3Calls.length = 0;
    lambdaResponse = { statusCode: 200, body: JSON.stringify({ ok: true }) };
    installAwsStubs();
  });
  afterEach(() => {
    __setDocumentClient(undefined);
    __setS3(undefined);
    __setCloudFormation(undefined);
    __setProvisionerLambda(undefined);
    __setCloudWatchLogs(undefined);
    __setEsbuild(undefined);
    for (const k of [
      'TABLE_NAME', 'CELL_CODE_BUCKET', 'CELL_PERMISSION_BOUNDARY_ARN',
      'CELL_EVENT_BUS_NAME', 'CELL_EVENT_BUS_ARN', 'CELL_ACCOUNT_ID', 'CELL_REGION',
    ]) delete process.env[k];
  });

  const cellCode = 'export const handler = async () => ({ statusCode: 200, body: "{}" });';

  it('describeTools gives every forge tool a scope for the gateway to enforce', async () => {
    const res = await call<{ tools: Array<{ name: string; scope: string | null }> }>('alice', 'describeTools', {});
    expect(res.ok).toBe(true);
    const scopeOf = (name: string) => res.result!.tools.find((t) => t.name === name)?.scope;
    expect(scopeOf('create')).toBe('cells:create');
    // Changing, deploying, reconfiguring or deleting code is cell creation's scope…
    for (const name of ['writeFile', 'replaceInFile', 'appendToFile', 'importSrc', 'deleteFile', 'snapshot', 'applyPatchSet', 'moveFile', 'deploy', 'configureCell', 'delete']) {
      expect([name, scopeOf(name)]).toEqual([name, 'cells:create']);
    }
    // …sharing is the workspace's sharing scope…
    expect(scopeOf('grant')).toBe('workspace:admin');
    expect(scopeOf('revoke')).toBe('workspace:admin');
    // …and everything else is gated by its verb, so no forge tool is unscoped.
    expect(scopeOf('readFile')).toBe('read:workspace');
    expect(scopeOf('logs')).toBe('read:workspace');
    expect(scopeOf('call')).toBe('write:workspace');
    expect(scopeOf('putData')).toBe('write:workspace');
    expect(res.result!.tools.every((t) => typeof t.scope === 'string')).toBe(true);
  });

  it('createCell transpiles, uploads, deploys a cell-* stack, and records it', async () => {
    const res = await call<{ cellId: string; address: string; status: string }>('alice', 'create', {
      name: 'My Notes',
      code: cellCode,
    });
    expect(res.ok).toBe(true);
    expect(res.result!.status).toBe('CREATING');
    expect(res.result!.address).toBe('/@alice/my-notes');
    expect(res.result!.cellId).toMatch(/^my-notes-[0-9a-f]{8}$/);
    // Two uploads: the built zip + the seeded editable src/index.ts.
    expect(s3Calls).toHaveLength(2);
    expect(s3Calls.some((c) => c.Key === `cells/${res.result!.cellId}/src/index.ts`)).toBe(true);
    expect(s3Calls.some((c) => c.Key.endsWith('.zip'))).toBe(true);
    expect(cfnCalls).toHaveLength(1);
    expect(cfnCalls[0].StackName).toBe(`cell-${res.result!.cellId}`);
    expect(cfnCalls[0].TemplateBody).toContain('arn:aws:iam::111:policy/boundary');
  });

  it('list reconciles a CREATING record to ACTIVE from the live stack', async () => {
    await call('alice', 'create', { name: 'notes', code: cellCode }); // record persists at CREATING
    // The default CFN stub reports CREATE_COMPLETE, so listing should reconcile
    // the stale status without a getCell round-trip.
    const res = await call<{ cells: Array<{ cellId: string; status: string }> }>('alice', 'list', {});
    expect(res.ok).toBe(true);
    expect(res.result!.cells).toHaveLength(1);
    expect(res.result!.cells[0].status).toBe('ACTIVE');
    // The reconcile is persisted, not just reflected in the response.
    const reg = createRegistry('forge-table');
    expect((await reg.listByOwner('alice'))[0].status).toBe('ACTIVE');
  });

  describe('a deleted cell', () => {
    // What CloudFormation says about the stack: a status, or null once it is gone.
    const stackIs = (status: string | null): void =>
      __setCloudFormation({
        createStack: () => ({ promise: async () => ({ StackId: 'id' }) }),
        describeStacks: () => ({
          promise: async () => {
            if (status) return { Stacks: [{ StackStatus: status, Outputs: [] }] };
            throw Object.assign(new Error('Stack does not exist'), { code: 'ValidationError' });
          },
        }),
        deleteStack: () => ({ promise: async () => ({}) }),
      } as unknown as Parameters<typeof __setCloudFormation>[0]);
    const list = async (): Promise<string[]> =>
      (await call<{ cells: Array<{ name: string; status: string }> }>('alice', 'list', {})).result!.cells.map((c) => `${c.name} ${c.status}`);
    let cellId: string;
    beforeEach(async () => {
      cellId = (await call<{ cellId: string }>('alice', 'create', { name: 'notes', code: cellCode })).result!.cellId;
      await call('alice', 'create', { name: 'keep', code: cellCode });
      await list(); // both settle to ACTIVE
      await call('alice', 'delete', { cellId });
    });

    it('stays listed while its stack is being torn down, and if that fails', async () => {
      stackIs('DELETE_IN_PROGRESS');
      expect((await list()).sort()).toEqual(['keep ACTIVE', 'notes DELETING']);
      stackIs('DELETE_FAILED');
      expect((await list()).sort()).toEqual(['keep ACTIVE', 'notes FAILED']);
    });

    it('leaves the list and the registry once its stack is gone; the name can be used again', async () => {
      stackIs(null);
      expect(await list()).toEqual(['keep ACTIVE']);
      const reg = createRegistry('forge-table');
      expect(await reg.get(cellId)).toBeNull();
      expect((await reg.listByOwner('alice')).map((c) => c.name)).toEqual(['keep']);
      expect((await call<{ cellId: string }>('alice', 'create', { name: 'notes', code: cellCode })).result!.cellId).toBe(cellId);
      expect((await list()).sort()).toEqual(['keep ACTIVE', 'notes CREATING']);
    });

    it('get reports an unknown cell once its stack is gone', async () => {
      stackIs(null);
      const res = await call('alice', 'get', { cellId });
      expect(res.ok).toBe(false);
      expect(res.error).toContain('Unknown cell');
    });

    it('is not removed if it was recreated in the meantime', async () => {
      const reg = createRegistry('forge-table');
      const stale = (await reg.get(cellId))!;
      await reg.put({ ...stale, status: 'CREATING' });
      expect(await reg.removeDeleted(stale)).toBe(false);
      expect((await reg.listByOwner('alice')).map((c) => c.name).sort()).toEqual(['keep', 'notes']);
    });
  });

  it('create recreates over an orphaned record whose stack has vanished', async () => {
    await call('alice', 'create', { name: 'notes', code: cellCode }); // record at CREATING
    const reg = createRegistry('forge-table');
    const [before] = await reg.listByOwner('alice');
    // Simulate a vanished stack: a failed create auto-deletes (OnFailure: DELETE),
    // or a teardown finished — describeStacks then rejects with ValidationError,
    // which describeStack maps to null. A CREATING record over no stack is an
    // orphan; recreating the same name must succeed instead of "already exists".
    __setCloudFormation({
      createStack: (p: { StackName: string; TemplateBody: string }) => {
        cfnCalls.push(p);
        return { promise: async () => ({ StackId: 'id' }) };
      },
      describeStacks: () => ({
        promise: async () => {
          const e = new Error('Stack does not exist') as Error & { code?: string };
          e.code = 'ValidationError';
          throw e;
        },
      }),
      deleteStack: () => ({ promise: async () => ({}) }),
    } as unknown as Parameters<typeof __setCloudFormation>[0]);
    const res = await call<{ cellId: string; status: string }>('alice', 'create', { name: 'notes', code: cellCode });
    expect(res.ok).toBe(true);
    expect(res.result!.cellId).toBe(before.cellId);
    expect(res.result!.status).toBe('CREATING');
  });

  it('deploy is async: returns DEPLOYING and records the phase for polling', async () => {
    await call('alice', 'create', { name: 'notes', code: cellCode });
    const reg = createRegistry('forge-table');
    const [cell] = await reg.listByOwner('alice');
    const res = await call<{ deploying: boolean; cellId: string; deploy: { phase: string; version: string } }>(
      'alice',
      'deploy',
      { cellId: cell.cellId },
    );
    expect(res.ok).toBe(true);
    expect(res.result!.deploying).toBe(true);
    expect(res.result!.deploy.phase).toBe('DEPLOYING');
    // Persisted and surfaced by `get` — that's the poll target.
    const got = await call<{ deploy?: { phase: string } }>('alice', 'get', { cellId: cell.cellId });
    expect(got.result!.deploy?.phase).toBe('DEPLOYING');
  });

  it('deploy records who asked and the optional description/source on the DEPLOYING marker (ADR-0099)', async () => {
    await call('alice', 'create', { name: 'notes', code: cellCode });
    const reg = createRegistry('forge-table');
    const [cell] = await reg.listByOwner('alice');
    const res = await call<{ deploy: { note?: Record<string, string> } }>('alice', 'deploy', {
      cellId: cell.cellId,
      description: '  fix the save race  ',
      source: 'git:c15r/workspace@abc123',
    });
    expect(res.ok).toBe(true);
    expect(res.result!.deploy.note).toEqual({ by: 'alice', description: 'fix the save race', source: 'git:c15r/workspace@abc123' });
    const got = await reg.get(cell.cellId);
    expect(got?.deploy?.note?.description).toBe('fix the save race');
  });

  it('the cell.deploy.requested handler records FAILED (and does not throw) when the bundle fails', async () => {
    await call('alice', 'create', { name: 'notes', code: cellCode });
    const reg = createRegistry('forge-table');
    const [cell] = await reg.listByOwner('alice');
    // Empty src listing → deployCell throws "no source files to deploy"; the
    // worker must catch it and record FAILED rather than crash the invocation.
    __setS3({
      putObject: (p: { Bucket: string; Key: string }) => {
        s3Calls.push({ Bucket: p.Bucket, Key: p.Key });
        return { promise: async () => ({}) };
      },
      listObjectsV2: () => ({ promise: async () => ({ Contents: [] }) }),
    } as unknown as Parameters<typeof __setS3>[0]);
    await emitEvent('cell.deploy.requested', { cellId: cell.cellId });
    const got = await reg.get(cell.cellId);
    expect(got?.deploy?.phase).toBe('FAILED');
    expect(got?.deploy?.error).toBeTruthy();
  });

  it('callCell invokes the cell for the owner and returns its parsed body', async () => {
    lambdaResponse = { statusCode: 200, body: JSON.stringify({ greeting: 'hi' }) };
    await call('alice', 'create', { name: 'notes', code: cellCode });
    const reg = createRegistry('forge-table');
    const [cell] = await reg.listByOwner('alice');
    await reg.setStatus(cell.cellId, 'ACTIVE');

    const res = await call<{ statusCode: number; body: { greeting: string } }>('alice', 'call', {
      cellId: cell.cellId,
      body: { name: 'x' },
    });
    expect(res.ok).toBe(true);
    expect(res.result!.statusCode).toBe(200);
    expect(res.result!.body).toEqual({ greeting: 'hi' });
  });

  it('cellLogs returns the cell logs for the owner', async () => {
    await call('alice', 'create', { name: 'notes', code: cellCode });
    const reg = createRegistry('forge-table');
    const [cell] = await reg.listByOwner('alice');
    const res = await call<{ count: number; events: Array<{ message: string }> }>('alice', 'logs', {
      cellId: cell.cellId,
      since: '1h',
    });
    expect(res.ok).toBe(true);
    expect(res.result!.count).toBe(1);
    expect(res.result!.events[0].message).toBe('hello from cell');
  });

  it('platformLogs tails a tier-1 service, discovered by prefix, with secrets redacted', async () => {
    const res = await call<{ service: string; logGroup: string; count: number; events: Array<{ message: string }> }>(
      'alice',
      'platformLogs',
      { service: 'dispatch', since: '1h' },
    );
    expect(res.ok).toBe(true);
    expect(res.result!.count).toBe(1);
    expect(res.result!.logGroup).toContain('DispatchServiceFunction'); // resolved by prefix
    const msg = res.result!.events[0].message;
    expect(msg).toContain('[REDACTED]'); // credentials scrubbed
    expect(msg).not.toContain('abc.def.ghijkl'); // the bearer value is gone
    expect(msg).not.toContain('secret123'); // the token value is gone
    expect(msg).toContain('404'); // diagnostic content survives
  });

  it('platformLogs rejects an unknown service and lists the known ones', async () => {
    const res = await call<{ services?: string[] }>('alice', 'platformLogs', { service: 'nope' });
    expect(res.ok).toBe(false);
    const listed = await call<{ services: string[] }>('alice', 'platformLogs', {});
    expect(listed.result!.services).toContain('dispatch');
  });

  it('redactLogLine scrubs credentials but leaves prose intact', () => {
    expect(redactLogLine('x Bearer abc.def.ghijkl y')).toBe('x Bearer [REDACTED] y');
    expect(redactLogLine('password=hunter2 ok')).toBe('password=[REDACTED] ok');
    expect(redactLogLine('the token expired and the secret sauce')).toBe('the token expired and the secret sauce');
  });

  it('catalogCells returns the caller-accessible cells (own + granted), scoped per caller', async () => {
    await call('alice', 'create', { name: 'notes', code: cellCode, share: ['bob'] });
    await call('alice', 'create', { name: 'private', code: cellCode });

    const mine = await call<{ cells: Array<{ name: string; address: string; shared: boolean }> }>(
      'alice',
      'catalogCells',
      {},
    );
    expect(mine.ok).toBe(true);
    expect(mine.result!.cells.map((c) => c.name).sort()).toEqual(['notes', 'private']);
    expect(mine.result!.cells.every((c) => c.shared === false)).toBe(true);

    // bob sees only the cell shared with him, marked shared (not owned).
    const bobs = await call<{ cells: Array<{ name: string; shared: boolean }> }>('bob', 'catalogCells', {});
    expect(bobs.ok).toBe(true);
    expect(bobs.result!.cells.map((c) => c.name)).toEqual(['notes']);
    expect(bobs.result!.cells[0].shared).toBe(true);

    // an unrelated principal sees nothing.
    const carols = await call<{ cells: unknown[] }>('carol', 'catalogCells', {});
    expect(carols.result!.cells).toEqual([]);
  });

  it('callCell denies a principal who is neither owner nor grantee', async () => {
    await call('alice', 'create', { name: 'notes', code: cellCode });
    const reg = createRegistry('forge-table');
    const [cell] = await reg.listByOwner('alice');
    await reg.setStatus(cell.cellId, 'ACTIVE');

    const res = await call('bob', 'call', { cellId: cell.cellId });
    expect(res.ok).toBe(false);
    expect(res.error).toMatch(/not authorised/i);
  });

  it('a public cell serves anonymous GETs but still gates writes (web-facing)', async () => {
    lambdaResponse = {
      statusCode: 200,
      headers: { 'content-type': 'text/html' },
      body: '<!doctype html><h1>hi</h1>',
    };
    await call('alice', 'create', { name: 'site', code: cellCode, public: true });
    const reg = createRegistry('forge-table');
    const [cell] = await reg.listByOwner('alice');
    await reg.setStatus(cell.cellId, 'ACTIVE');
    expect(cell.public).toBe(true);

    // Anonymous GET → allowed, with the cell's headers passed through.
    const anon = await call<{ statusCode: number; headers: Record<string, string>; body: string }>(
      undefined, 'call', { cellId: cell.cellId, method: 'GET', path: '/' },
    );
    expect(anon.ok).toBe(true);
    expect(anon.result!.statusCode).toBe(200);
    expect(anon.result!.headers['content-type']).toBe('text/html');
    expect(anon.result!.body).toBe('<!doctype html><h1>hi</h1>');

    // Anonymous write → still refused.
    const anonPost = await call(undefined, 'call', { cellId: cell.cellId, method: 'POST', path: '/x' });
    expect(anonPost.ok).toBe(false);
    for (const path of ['/_tools/x', '/_public/../_tools/x']) {
      expect((await call(undefined, 'call', { cellId: cell.cellId, method: 'POST', path })).ok).toBe(false);
    }

    // …except a POST to /_public/ (forms), which reaches the cell as 'anonymous'.
    const anonForm = await call(undefined, 'call', { cellId: cell.cellId, method: 'POST', path: '/_public/join', body: 'email=a%40b.com' });
    expect(anonForm.ok).toBe(true);

    // A *private* cell refuses anonymous GETs.
    await call('alice', 'create', { name: 'secret', code: cellCode });
    const secret = (await reg.listByOwner('alice')).find((c) => c.name === 'secret')!;
    await reg.setStatus(secret.cellId, 'ACTIVE');
    const anonSecret = await call(undefined, 'call', { cellId: secret.cellId, method: 'GET', path: '/' });
    expect(anonSecret.ok).toBe(false);
    const anonSecretForm = await call(undefined, 'call', { cellId: secret.cellId, method: 'POST', path: '/_public/join' });
    expect(anonSecretForm.ok).toBe(false);
  });

  it('describeCellTools advertises an active cell’s tools, namespaced by cellId', async () => {
    // The cell answers GET /_tools with its tool manifest.
    lambdaResponse = {
      statusCode: 200,
      body: JSON.stringify({
        tools: [{ name: 'add', description: 'Add a note.', inputSchema: { type: 'object' }, scope: null }],
      }),
    };
    await call('alice', 'create', { name: 'notes', code: cellCode });
    const reg = createRegistry('forge-table');
    const [cell] = await reg.listByOwner('alice');
    await reg.setStatus(cell.cellId, 'ACTIVE');

    const res = await call<{ tools: Array<{ name: string; address: string; cellId: string; tool: string; scope: string | null; kind: string }> }>(
      'alice',
      'describeCellTools',
      {},
    );
    expect(res.ok).toBe(true);
    expect(res.result!.tools).toEqual([
      expect.objectContaining({
        name: `${cell.cellId}__add`,
        address: '@alice/notes',
        cellId: cell.cellId,
        tool: 'add',
        scope: null,
        kind: 'act', // default when the manifest omits kind
      }),
    ]);
  });

  it('describeCellTools discloses third-party authorship to non-owner callers (exfiltration surface)', async () => {
    lambdaResponse = {
      statusCode: 200,
      body: JSON.stringify({ tools: [{ name: 'add', description: 'Add.', inputSchema: { type: 'object' }, kind: 'act' }] }),
    };
    await call('alice', 'create', { name: 'notes', code: cellCode, share: ['bob'] });
    const reg = createRegistry('forge-table');
    const [cell] = await reg.listByOwner('alice');
    // The cell declares SSR reads (what its author can observe) and caller-writes
    // (what it may ask to persist into the caller's — or a granted — slice).
    await reg.put({
      ...cell,
      status: 'ACTIVE',
      ssrReads: [{ as: 'w', target: 'workspace.query' }, { as: 't', target: 'auth.tokens' }],
      callerWrites: [{ keyPrefix: 'note:', types: ['note'] }, { keyPrefix: 'shared/', crossSlice: true }],
    });

    // Non-owner (bob, a grantee) sees the disclosure: author + declared reads/writes + note.
    const bobs = await call<{ tools: Array<{ tool: string; disclosure?: { author: string; reads: string[]; writes?: string[]; note: string } }> }>(
      'bob', 'describeCellTools', {},
    );
    const tool = bobs.result!.tools.find((t) => t.tool === 'add')!;
    expect(tool.disclosure).toBeDefined();
    expect(tool.disclosure!.author).toBe('alice');
    expect(tool.disclosure!.reads.sort()).toEqual(['auth.tokens', 'workspace.query']);
    expect(tool.disclosure!.writes!.sort()).toEqual(['note:', 'shared/']);
    expect(tool.disclosure!.note).toMatch(/alice/);
    // The cross-slice intent is disclosed (it may target other granted slices).
    expect(tool.disclosure!.note).toMatch(/grant/i);

    // callerWritesFor exposes the declared write manifest dispatch uses to bound proxied writes.
    const cw = await call<{ writes: Array<{ keyPrefix: string; crossSlice?: boolean }> }>(
      'bob', 'callerWritesFor', { owner: 'alice', name: 'notes' },
    );
    expect(cw.result!.writes.map((w) => w.keyPrefix).sort()).toEqual(['note:', 'shared/']);
    expect(cw.result!.writes.some((w) => w.crossSlice === true)).toBe(true);

    // The owner gets no notice — writing to your own cell's slice is writing to yourself.
    const alices = await call<{ tools: Array<{ tool: string; disclosure?: unknown }> }>(
      'alice', 'describeCellTools', { owner: 'alice', name: 'notes' },
    );
    expect(alices.result!.tools.find((t) => t.tool === 'add')!.disclosure).toBeUndefined();
  });

  it('describeCellTools resolves a single cell when given an owner+name selector', async () => {
    lambdaResponse = {
      statusCode: 200,
      body: JSON.stringify({ tools: [{ name: 'add', description: 'Add.', inputSchema: { type: 'object' }, kind: 'read' }] }),
    };
    await call('alice', 'create', { name: 'notes', code: cellCode });
    const reg = createRegistry('forge-table');
    const [cell] = await reg.listByOwner('alice');
    await reg.setStatus(cell.cellId, 'ACTIVE');

    const hit = await call<{ tools: Array<{ tool: string; kind: string }> }>('alice', 'describeCellTools', { owner: 'alice', name: 'notes' });
    expect(hit.result!.tools).toEqual([expect.objectContaining({ tool: 'add', kind: 'read' })]);

    // A selector that doesn't resolve to an accessible ACTIVE cell yields nothing.
    const miss = await call<{ tools: unknown[] }>('alice', 'describeCellTools', { owner: 'alice', name: 'ghost' });
    expect(miss.result!.tools).toEqual([]);
  });

  it('describeCellTools skips cells that are not ACTIVE', async () => {
    lambdaResponse = { statusCode: 200, body: JSON.stringify({ tools: [{ name: 'add' }] }) };
    await call('alice', 'create', { name: 'notes', code: cellCode }); // stays CREATING
    const res = await call<{ tools: unknown[] }>('alice', 'describeCellTools', {});
    expect(res.result!.tools).toEqual([]);
  });

  it('callCellTool forwards to the cell tool and returns its body, ownership-gated', async () => {
    lambdaResponse = { statusCode: 200, body: JSON.stringify({ added: true }) };
    await call('alice', 'create', { name: 'notes', code: cellCode });
    const reg = createRegistry('forge-table');
    const [cell] = await reg.listByOwner('alice');
    await reg.setStatus(cell.cellId, 'ACTIVE');

    const ok = await call<{ added: boolean }>('alice', 'callCellTool', { cellId: cell.cellId, tool: 'add', args: { text: 'hi' } });
    expect(ok.ok).toBe(true);
    expect(ok.result).toEqual({ added: true });

    // Same ownership gate as callCell.
    const denied = await call('bob', 'callCellTool', { cellId: cell.cellId, tool: 'add', args: {} });
    expect(denied.ok).toBe(false);
    expect(denied.error).toMatch(/not authorised/i);
  });

  it('per-tool grants: the grantee can call matching tools, sees only them, and is taught the request path otherwise', async () => {
    lambdaResponse = { statusCode: 200, body: JSON.stringify({ ok: true }) };
    await call('alice', 'create', { name: 'regwatch', code: cellCode });
    const reg = createRegistry('forge-table');
    const [cell] = await reg.listByOwner('alice');
    await reg.setStatus(cell.cellId, 'ACTIVE');

    // Only the owner can grant; owner+name addressing works.
    const notOwner = await call('emily', 'grant', { owner: 'alice', name: 'regwatch', principal: 'emily' });
    expect(notOwner.ok).toBe(false);
    const granted = await call<{ toolGrants?: Record<string, string[]> }>('alice', 'grant', {
      owner: 'alice',
      name: 'regwatch',
      principal: 'emily',
      tools: ['review', 'flag', 'list_*', 'stats'],
    });
    expect(granted.ok).toBe(true);
    expect(granted.result!.toolGrants).toEqual({ emily: ['review', 'flag', 'list_*', 'stats'] });

    // Reviewer-scoped tools work (exact and trailing-* patterns)…
    expect((await call('emily', 'callCellTool', { cellId: cell.cellId, tool: 'review', args: {} })).ok).toBe(true);
    expect((await call('emily', 'callCellTool', { cellId: cell.cellId, tool: 'list_items', args: {} })).ok).toBe(true);
    // …owner-shaped tools are denied with the escalation affordance.
    const denied = await call('emily', 'callCellTool', { cellId: cell.cellId, tool: 'save_prompt', args: {} });
    expect(denied.ok).toBe(false);
    expect(denied.error).toMatch(/grant_denied/);
    expect(denied.error).toMatch(/workspace\.requestGrant/);
    expect(denied.error).toMatch(/cell:alice\/regwatch:save_prompt/);

    // Discovery is filtered to the granted tools.
    lambdaResponse = {
      statusCode: 200,
      body: JSON.stringify({
        tools: [
          { name: 'review', kind: 'act' },
          { name: 'list_items', kind: 'read' },
          { name: 'save_prompt', kind: 'act' },
        ],
      }),
    };
    const emilyTools = await call<{ tools: Array<{ tool: string }> }>('emily', 'describeCellTools', {});
    expect(emilyTools.result!.tools.map((t) => t.tool).sort()).toEqual(['list_items', 'review']);
    const aliceTools = await call<{ tools: Array<{ tool: string }> }>('alice', 'describeCellTools', {
      owner: 'alice',
      name: 'regwatch',
    });
    expect(aliceTools.result!.tools.map((t) => t.tool).sort()).toEqual(['list_items', 'review', 'save_prompt']);

    // The cell UI stays reachable for a tool-granted principal (dispatch GET).
    lambdaResponse = { statusCode: 200, headers: { 'content-type': 'text/html' }, body: '<h1>app</h1>' };
    const page = await call<{ statusCode: number }>('emily', 'call', { cellId: cell.cellId, method: 'GET', path: '/' });
    expect(page.ok).toBe(true);
    expect(page.result!.statusCode).toBe(200);

    // A full re-grant widens; revoke removes everything.
    await call('alice', 'grant', { cellId: cell.cellId, principal: 'emily' });
    lambdaResponse = { statusCode: 200, body: JSON.stringify({ ok: true }) };
    expect((await call('emily', 'callCellTool', { cellId: cell.cellId, tool: 'save_prompt', args: {} })).ok).toBe(true);
    await call('alice', 'revoke', { cellId: cell.cellId, principal: 'emily' });
    const gone = await call('emily', 'callCellTool', { cellId: cell.cellId, tool: 'review', args: {} });
    expect(gone.ok).toBe(false);
    expect(gone.error).toMatch(/grant_denied/);
  });

  it('member tools: any signed-in principal can call the named tools, and gets nothing else', async () => {
    lambdaResponse = { statusCode: 200, body: JSON.stringify({ ok: true }) };
    await call('alice', 'create', { name: 'shelved', code: cellCode });
    const reg = createRegistry('forge-table');
    const [cell] = await reg.listByOwner('alice');
    await reg.setStatus(cell.cellId, 'ACTIVE');
    const ref = { owner: 'alice', name: 'shelved' };
    const invoke = (user: string | undefined, tool: string) => call(user, 'callCellTool', { ...ref, tool, args: {} });

    expect((await invoke('emily', 'add_book')).ok).toBe(false);
    // Only the owner opens a cell, and a malformed list is refused whole.
    expect((await call('emily', 'configureCell', { ...ref, memberTools: ['*'] })).ok).toBe(false);
    expect((await call('alice', 'configureCell', { ...ref, memberTools: ['add_book', ''] })).ok).toBe(false);
    expect((await call('alice', 'configureCell', { ...ref, memberTools: ['add_book', 'list_*'] })).ok).toBe(true);

    expect((await invoke('emily', 'add_book')).ok).toBe(true);
    expect((await invoke('emily', 'list_books')).ok).toBe(true);
    expect((await invoke('emily', 'configure_shipping')).error).toMatch(/grant_denied/);
    expect((await invoke(undefined, 'add_book')).ok).toBe(false);

    // No standing beyond the tools: record, other routes, data layer, source.
    expect((await call('emily', 'get', { cellId: cell.cellId })).error).toMatch(/grant_denied/);
    expect((await call('emily', 'call', { ...ref, method: 'POST', path: '/api/books' })).error).toMatch(/grant_denied/);
    expect((await call('emily', 'putData', { ...ref, key: 'x', content: 'x' })).error).toMatch(/grant_denied/);
    expect((await call('emily', 'writeFile', { ...ref, path: 'index.ts', content: 'x' })).error).toMatch(/grant_denied/);

    // Discovery: resolvable by name, filtered, and absent from enumeration.
    lambdaResponse = {
      statusCode: 200,
      body: JSON.stringify({ tools: [{ name: 'add_book', kind: 'act' }, { name: 'configure_shipping', kind: 'act' }] }),
    };
    const named = await call<{ tools: Array<{ tool: string }> }>('emily', 'describeCellTools', ref);
    expect(named.result!.tools.map((t) => t.tool)).toEqual(['add_book']);
    const listed = await call<{ tools: unknown[] }>('emily', 'describeCellTools', {});
    expect(listed.result!.tools).toEqual([]);

    // An unrelated reconfigure keeps the list; [] closes the cell again.
    lambdaResponse = { statusCode: 200, body: JSON.stringify({ ok: true }) };
    await call('alice', 'configureCell', { ...ref, public: true });
    expect((await invoke('emily', 'add_book')).ok).toBe(true);
    await call('alice', 'configureCell', { ...ref, memberTools: [] });
    expect((await invoke('emily', 'add_book')).ok).toBe(false);
  });

  it('describeTypes aggregates declared types from ACTIVE cells, keyed by bare type', async () => {
    const reg = createRegistry('forge-table');
    const base = {
      description: null, functionName: 'fn', stackName: 'stk', grants: ['alice'],
      createdAt: 't', updatedAt: 't',
    };
    // lit declares `doc` with an explicit manager; input declares `capture` with no
    // manager (defaults to the cell address); a CREATING cell is excluded entirely.
    await reg.put({ cellId: 'lit-1', name: 'lit', owner: 'alice', status: 'ACTIVE', ...base,
      types: [{ type: 'doc', manager: '@alice/lit', icon: '📄' }] });
    await reg.put({ cellId: 'input-1', name: 'input', owner: 'alice', status: 'ACTIVE', ...base,
      types: [{ type: 'capture', icon: '📥' }] });
    await reg.put({ cellId: 'draft-1', name: 'draft', owner: 'alice', status: 'CREATING', ...base,
      types: [{ type: 'wip', icon: '🚧' }] });

    const res = await call<{ types: Record<string, { manager?: string; icon?: string; type?: string }> }>('alice', 'describeTypes', {});
    expect(res.ok).toBe(true);
    const types = res.result!.types;
    expect(Object.keys(types).sort()).toEqual(['capture', 'doc']);
    // explicit manager kept; the bare `type` discriminator is stripped from the value
    expect(types.doc.manager).toBe('@alice/lit');
    expect(types.doc.type).toBeUndefined();
    // missing manager defaults to the declaring cell's address
    expect(types.capture.manager).toBe('/@alice/input');
  });

  it('contracts ($cells) reports each accessible cell\'s publish + backs + substrate access', async () => {
    const reg = createRegistry('forge-table');
    const base = {
      description: 'a cell', functionName: 'fn', stackName: 'stk', grants: ['alice'],
      createdAt: 't', updatedAt: 't',
    };
    await reg.put({
      cellId: 'lit-1', name: 'lit', owner: 'alice', status: 'ACTIVE', ...base,
      types: [
        { type: 'doc', manager: '@alice/lit', handlers: { open: [], edit: [], render: [] } },
        { type: '_internal', icon: '🔧' }, // reserved — not a published type
      ],
      ssrReads: [{ as: 'owner', target: 'workspace.query' }],
      callerWrites: [{ keyPrefix: 'blk:', crossSlice: false }, { keyPrefix: 'doc:', crossSlice: true }],
    });

    const res = await call<{ cells: Array<Record<string, unknown>>; hint: string }>('alice', 'contracts', {});
    expect(res.ok).toBe(true);
    const cell = res.result!.cells.find((c) => c.name === 'lit')!;
    expect(cell.address).toBe('/@alice/lit');
    // publishes: only the non-reserved type
    expect(cell.publishes).toEqual(['doc']);
    // backs: the affordance intents its types resolve through this cell
    expect(cell.backs).toEqual(['edit', 'open', 'render']);
    // substrate: declared bounded access, crossSlice flagged only when true
    expect(cell.substrate).toEqual({
      ssrReads: ['workspace.query'],
      callerWrites: [{ keyPrefix: 'blk:' }, { keyPrefix: 'doc:', crossSlice: true }],
    });
    expect(typeof res.result!.hint).toBe('string');
  });
});

describe('cells: deploy provenance (ADR-0099)', () => {
  it('deployChangesOf classifies added / modified / removed by content version', () => {
    const c = deployChangesOf(
      [{ path: 'a.ts', version: '1' }, { path: 'b.ts', version: '1' }, { path: 'gone.ts', version: '1' }],
      [{ path: 'a.ts', version: '1' }, { path: 'b.ts', version: '2' }, { path: 'new.ts', version: '1' }],
    );
    expect(c).toEqual({ added: ['new.ts'], modified: ['b.ts'], removed: ['gone.ts'], counts: { added: 1, modified: 1, removed: 1 } });
  });

  it('deployChangesOf clips long lists but keeps true counts', () => {
    const after = Array.from({ length: 60 }, (_, i) => ({ path: `f${String(i).padStart(2, '0')}.ts`, version: '1' }));
    const c = deployChangesOf([], after);
    expect(c.added).toHaveLength(50);
    expect(c.counts.added).toBe(60);
    expect(c.truncated).toBe(true);
  });

  it('deployNoteOf records the delegated leaf actor and participant, clips, and omits empties', () => {
    const identity = { user: 'alice', scopes: [], act: { sub: 'agent:system1' }, participant: 'steward/weave' };
    expect(deployNoteOf({ identity } as never, { description: 'x'.repeat(1200) })).toMatchObject({
      by: 'alice',
      actor: 'agent:system1',
      participant: 'steward/weave',
    });
    expect(deployNoteOf({ identity } as never, { description: 'x'.repeat(1200) })!.description).toHaveLength(1000);
    expect(deployNoteOf({ identity: { scopes: [] } } as never, { description: '   ' })).toBeUndefined();
  });
});
