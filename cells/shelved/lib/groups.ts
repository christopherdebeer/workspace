/**
 * Groups: who can see whom.
 *
 * Everything one reader sees of another goes through `circleOf`. A group's own
 * MEMBER rows are what count; the row under each reader only says where to look.
 */
import { randomBytes, randomUUID } from 'node:crypto';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand, TransactWriteCommand, type TransactWriteCommandInput } from '@aws-sdk/lib-dynamodb';
import type { GroupView, InviteView } from '../shared/types';
import { text } from '../shared/books';
import { currentProfiles, ensureProfile, profileIdFor, queryAll, updateProfile } from './social';

const TABLE = process.env.TABLE_NAME ?? '';
const OWNER = process.env.CELL_OWNER ?? 'c15r';
const MOST_GROUPS = 20;
const MOST_MEMBERS = 50;
const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}), { marshallOptions: { removeUndefinedValues: true } });

/** `creator` and members are parc.land usernames. */
interface Group { id: string; name: string; creator: string; code: string; createdAt: string; updatedAt: string }
interface Member { account: string; joinedAt: string }
interface Loaded { group: Group; members: Member[] }
type Items = NonNullable<TransactWriteCommandInput['TransactItems']>;

const refuse = (statusCode: number, message: string): Error => Object.assign(new Error(message), { statusCode });
const metaKey = (id: string) => ({ pk: `GROUP#${id}`, sk: 'META' });
const memberKey = (id: string, account: string) => ({ pk: `GROUP#${id}`, sk: `MEMBER#${profileIdFor(account)}` });
const mineKey = (id: string, account: string) => ({ pk: `USER#${account}`, sk: `GROUP#${id}` });
const inviteKey = (code: string) => ({ pk: 'INVITE', sk: code });
/** 128 bits, so a link cannot be guessed, only passed on. */
const newCode = (): string => randomBytes(16).toString('base64url');

const put = (Item: Record<string, unknown>, condition = {}) => ({ Put: { TableName: TABLE, Item, ...condition } });
const drop = (Key: { pk: string; sk: string }, condition = {}) => ({ Delete: { TableName: TABLE, Key, ...condition } });
/** Every change to a group, its members included, saves the group over the version it read. */
const unchanged = (group: Group) => ({ ConditionExpression: '#v.#updatedAt = :seen', ExpressionAttributeNames: { '#v': 'value', '#updatedAt': 'updatedAt' }, ExpressionAttributeValues: { ':seen': group.updatedAt } });
const saveGroup = (group: Group, from?: Group) => put({ ...metaKey(group.id), entity: 'group', value: group }, from ? unchanged(from) : {});
const addMember = (id: string, account: string, joinedAt: string): Items => [
  put({ ...memberKey(id, account), entity: 'group-member', value: { account, joinedAt } satisfies Member }),
  put({ ...mineKey(id, account), entity: 'my-group', value: { joinedAt } }),
];
const dropMember = (id: string, account: string): Items => [drop(memberKey(id, account)), drop(mineKey(id, account))];
const saveInvite = (group: Group) => put({ ...inviteKey(group.code), entity: 'invite', value: { groupId: group.id } });

async function commit(items: Items): Promise<void> {
  try { await ddb.send(new TransactWriteCommand({ TransactItems: items })); }
  catch (err) {
    if ((err as Error).name === 'TransactionCanceledException') throw refuse(409, 'The group just changed. Please try again.');
    throw err;
  }
}
const stampAfter = (group: Group): string => new Date(Math.max(Date.now(), Date.parse(group.updatedAt) + 1)).toISOString();

async function load(id: string): Promise<Loaded | null> {
  const rows = await queryAll({ KeyConditionExpression: 'pk = :pk', ExpressionAttributeValues: { ':pk': `GROUP#${id}` } });
  const group = rows.find((row) => row.sk === 'META')?.value as Group | undefined;
  const members = rows.filter((row) => String(row.sk).startsWith('MEMBER#')).map((row) => row.value as Member).sort((a, b) => a.joinedAt.localeCompare(b.joinedAt));
  return group ? { group, members } : null;
}
async function groupsOf(account: string): Promise<Loaded[]> {
  const rows = await queryAll({ KeyConditionExpression: 'pk = :pk AND begins_with(sk, :prefix)', ExpressionAttributeValues: { ':pk': `USER#${account}`, ':prefix': 'GROUP#' } });
  const loaded = await Promise.all(rows.map((row) => load(String(row.sk).slice('GROUP#'.length))));
  return loaded.filter((one): one is Loaded => !!one?.members.some((member) => member.account === account));
}
/** One of the caller's groups. To anyone else it does not exist. */
async function mine(caller: string, id: string, creatorOnly = false): Promise<Loaded> {
  const loaded = await load(id);
  if (!loaded?.members.some((member) => member.account === caller)) throw refuse(404, 'That group couldn’t be found.');
  if (creatorOnly && loaded.group.creator !== caller) throw refuse(403, 'Only the person who runs the group can do that.');
  return loaded;
}

/** The people this reader shares a group with, themselves included: account by profile id. */
export async function circleOf(account: string): Promise<Map<string, string>> {
  const members = (await groupsOf(account)).flatMap((one) => one.members.map((member) => member.account));
  return new Map([account, ...members].map((name) => [profileIdFor(name), name]));
}

const invited = new Set<string>();
/** Shelved is by invitation. Joining a group is what makes the profile, and
 *  someone who later leaves every group still keeps their own shelf. */
export async function isReader(account: string): Promise<boolean> {
  if (account === OWNER || invited.has(account)) return true;
  const row = await ddb.send(new GetCommand({ TableName: TABLE, Key: { pk: `USER#${account}`, sk: 'PROFILE' } }));
  if (row.Item) invited.add(account);
  return !!row.Item;
}

export async function listGroups(caller: string): Promise<GroupView[]> {
  const groups = await groupsOf(caller);
  const people = await currentProfiles(groups.flatMap((one) => one.members.map((member) => profileIdFor(member.account))));
  return groups.map(({ group, members }) => ({
    id: group.id, name: group.name, code: group.code, mine: group.creator === caller, runBy: profileIdFor(group.creator),
    members: members.flatMap((member) => people.get(profileIdFor(member.account)) ?? []),
  })).sort((a, b) => a.name.localeCompare(b.name));
}
const viewOf = async (caller: string, id: string): Promise<GroupView> => (await listGroups(caller)).find((group) => group.id === id)!;

const nameFrom = (raw: unknown): string => { const name = text(raw, 60); if (!name) throw refuse(400, 'Give the group a name.'); return name; };

export async function createGroup(caller: string, rawName: unknown): Promise<GroupView> {
  const name = nameFrom(rawName);
  await ensureProfile(caller);
  if ((await groupsOf(caller)).length >= MOST_GROUPS) throw refuse(409, `You can be in ${MOST_GROUPS} groups at most.`);
  const stamp = new Date().toISOString();
  const group: Group = { id: randomUUID(), name, creator: caller, code: newCode(), createdAt: stamp, updatedAt: stamp };
  await commit([saveGroup(group), saveInvite(group), ...addMember(group.id, caller, stamp)]);
  return viewOf(caller, group.id);
}

async function byCode(raw: unknown): Promise<Loaded> {
  const code = typeof raw === 'string' && /^[\w-]{22}$/.test(raw) ? raw : '';
  const row = code ? await ddb.send(new GetCommand({ TableName: TABLE, Key: inviteKey(code) })) : undefined;
  const loaded = row?.Item ? await load((row.Item.value as { groupId: string }).groupId) : null;
  if (!loaded || loaded.group.code !== code) throw refuse(404, 'This invitation no longer works. Ask for a new link.');
  return loaded;
}

/** What someone holding the link may know before they join. */
export async function previewInvite(code: unknown): Promise<InviteView> {
  const { group, members } = await byCode(code);
  const id = profileIdFor(group.creator);
  return { name: group.name, runBy: (await currentProfiles([id])).get(id)?.displayName ?? 'A reader', members: members.length };
}

export async function joinGroup(caller: string, code: unknown, displayName?: string): Promise<GroupView> {
  const { group, members } = await byCode(code);
  if (!members.some((member) => member.account === caller)) {
    if (members.length >= MOST_MEMBERS) throw refuse(409, `This group is full. It has ${MOST_MEMBERS} people.`);
    if ((await groupsOf(caller)).length >= MOST_GROUPS) throw refuse(409, `You can be in ${MOST_GROUPS} groups at most.`);
    await ensureProfile(caller);
    // Saving the group again, unchanged but for its stamp, fails if the link
    // was replaced or someone was removed while this was on its way.
    await commit([saveGroup({ ...group, updatedAt: stampAfter(group) }, group), ...addMember(group.id, caller, new Date().toISOString())]);
  }
  if (displayName?.trim()) await updateProfile(caller, { displayName });
  return viewOf(caller, group.id);
}

export async function renameGroup(caller: string, id: string, rawName: unknown): Promise<GroupView> {
  const name = nameFrom(rawName);
  const { group } = await mine(caller, id, true);
  await commit([saveGroup({ ...group, name, updatedAt: stampAfter(group) }, group)]);
  return viewOf(caller, id);
}

/** A new link, and the end of the old one. */
export async function renewInvite(caller: string, id: string): Promise<GroupView> {
  const { group } = await mine(caller, id, true);
  await commit(replaceCode(group));
  return viewOf(caller, id);
}
function replaceCode(group: Group): Items {
  const next = { ...group, code: newCode(), updatedAt: stampAfter(group) };
  return [saveGroup(next, group), drop(inviteKey(group.code)), saveInvite(next)];
}

/** Takes the link with them, or they could walk straight back in. */
export async function removeMember(caller: string, id: string, profileId: string): Promise<GroupView> {
  const { group, members } = await mine(caller, id, true);
  const gone = members.find((member) => profileIdFor(member.account) === profileId);
  if (!gone) throw refuse(404, 'They aren’t in this group.');
  if (gone.account === caller) throw refuse(400, 'To go yourself, leave the group.');
  await commit([...replaceCode(group), ...dropMember(id, gone.account)]);
  return viewOf(caller, id);
}

/** If the person running it goes, whoever has been there longest takes over. */
export async function leaveGroup(caller: string, id: string): Promise<void> {
  const { group, members } = await mine(caller, id);
  const next = members.find((member) => member.account !== caller);
  if (!next) { await commit([drop(metaKey(id), unchanged(group)), drop(inviteKey(group.code)), ...dropMember(id, caller)]); return; }
  await commit([saveGroup({ ...group, creator: group.creator === caller ? next.account : group.creator, updatedAt: stampAfter(group) }, group), ...dropMember(id, caller)]);
}
