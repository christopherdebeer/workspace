import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand, PutCommand } from '@aws-sdk/lib-dynamodb';
import { cleanLayout, FIRST_SHELF } from '../shared/shelves';
import type { ShelfLayout } from '../shared/types';

const TABLE = process.env.TABLE_NAME ?? '';
const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}), { marshallOptions: { removeUndefinedValues: true } });
const keyFor = (caller: string) => ({ pk: `USER#${caller}`, sk: 'SHELVES' });

export async function getShelves(caller: string): Promise<ShelfLayout> {
  const row = await ddb.send(new GetCommand({ TableName: TABLE, Key: keyFor(caller) }));
  return (row.Item?.value as ShelfLayout | undefined) ?? { version: 0, shelves: [{ ...FIRST_SHELF, books: [] }], pose: {} };
}

/** Lands only on the arrangement it was made from, so a phone left open cannot
 *  undo an afternoon's tidying done on another one. */
export async function saveShelves(caller: string, raw: unknown): Promise<ShelfLayout> {
  const layout = cleanLayout(raw);
  const next = { ...layout, version: layout.version + 1 };
  try {
    await ddb.send(new PutCommand({
      TableName: TABLE, Item: { ...keyFor(caller), entity: 'shelves', value: next },
      ...(layout.version ? { ConditionExpression: '#v.#version = :seen', ExpressionAttributeNames: { '#v': 'value', '#version': 'version' }, ExpressionAttributeValues: { ':seen': layout.version } }
        : { ConditionExpression: 'attribute_not_exists(pk)' }),
    }));
  } catch (err) {
    if ((err as Error).name === 'ConditionalCheckFailedException') throw Object.assign(new Error('Your shelves were rearranged somewhere else, so that last change wasn’t kept.'), { statusCode: 409 });
    throw err;
  }
  return next;
}
