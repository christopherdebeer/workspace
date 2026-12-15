import { createHash } from 'node:crypto';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand, PutCommand } from '@aws-sdk/lib-dynamodb';

const db = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const headers = { 'cache-control': 'private, no-store', vary: 'Authorization', 'x-content-type-options': 'nosniff' };
const hashes: Record<string,string> = {"manifest":"3203b0f895d2f2160245effcbe9b4b8bd5cb6bef182e17935c737501ae5c34ce","p-00":"055994bf89aaea6da2913be458551b9b92c4c46cfc42826c07f37f0749b0c457","p-01":"5a20456a7ad18b6f80ccde6ddf81c5eee30795fa3a6ffa81e1a99d40fe3109b1","p-02":"83e1b7afa5794755397d15a54d9818786ac7df7594aaed61e1214744a8965c08","p-03":"e0de6522935ea4274813696806018787b77db3e378d9a59bca372f899f85afe1","p-04":"7fd7cbf4281a56ffaeb79e1b24cee7a47b9c793cb9c53c07d8221b001c1458cf","p-05":"e1f2c6ed19dd869ff172179c71d1dde1db8ca642fa5161e24186bceb2d159858","p-06":"1c411c4463419fb9078fbd195552194c0bc3dd1220c51b3e3d818e1180b541a3","p-07":"46e286d1d48ecb831f937e571c39d948b2b25abbe9b769b3c6047682e41ad686","p-08":"824e84aed1e99ab8e80da5e5d837dda4d81fd2c0c2b5f0886108e2a337131455","p-09":"df69f6c25da316189ae8e593ac30d9003d4ed4d8b311a5a4cf104e15f1b3e193","p-10":"87702bfe091aabe384ba35440d41723c13065c0d3d00c69c99adc92759d817b8","p-11":"d0574d7ab9be1323da1fe152742da92d4554b6af50b4e293a6c121da74522d75","p-12":"426c8c7dba21c3c3c828f8e0003f3a51b084b26537ff99353c48ed9a92949a8f","p-13":"fe4562e3144e81375f095893e0d731edf2a8c1d02c91c1bd286b41239c3c2e2e","p-14":"51cc8e2c3d7614561aa0b1197c046a6de108c1301ee57f596b038fbdfea1c4d9","p-15":"a4e7d2c5cab9ff37b06fecd7215e0dcf284f228b1e62f65473861315e7360725","p-16":"98103764ae9d7a68e1d4cc41c5dcc0bdb953272fde28ca7e4467ac0395dcf9d3"};
const respond = (statusCode:number) => ({statusCode, headers, body:''});
export async function goldbergPrivate(event: { headers?: Record<string,string|undefined>, requestContext?: { http?: {method?:string} }, body?: string, isBase64Encoded?: boolean }, part: string) {
  const owner = process.env.CELL_OWNER || 'c15r';
  const caller = event.headers?.['x-cell-caller'];
  if (caller !== owner) return respond(caller && caller !== 'anonymous' ? 403 : 401);
  if (!Object.hasOwn(hashes,part)) return respond(404);
  const method = event.requestContext?.http?.method ?? 'GET';
  const TableName = process.env.TABLE_NAME!, Key={pk:'RUSHES#goldberg#rehearsal-v1',sk:part};
  try {
    if (method === 'POST') {
      if (!/^application\/json(?:\s*;|$)/i.test(event.headers?.['content-type']||'')) return respond(415);
      const input = JSON.parse(event.isBase64Encoded?Buffer.from(event.body||'','base64').toString():event.body||'{}');
      if(typeof input.data!=='string'||input.data.length>456000)return respond(400);
      const bytes = Buffer.from(input.data,'base64');
      if(createHash('sha256').update(bytes).digest('hex')!==hashes[part])return respond(422);
      try {
        await db.send(new PutCommand({TableName,Item:{...Key,bytes},ConditionExpression:'attribute_not_exists(pk)'}));
      } catch(e:any) {
        if(e.name!=='ConditionalCheckFailedException')throw e;
      }
      return respond(204);
    }
    if(method!=='GET')return respond(405);
    const item=(await db.send(new GetCommand({TableName,Key,ConsistentRead:true}))).Item;
    if(!item?.bytes)return respond(404);
    const file=Buffer.from(item.bytes), isManifest=part==='manifest';
    return {statusCode:200,headers:{...headers,'content-type':isManifest?'application/json; charset=utf-8':'application/octet-stream'}, isBase64Encoded:!isManifest, body:file.toString(isManifest?'utf8':'base64')};
  } catch(e) {
    console.error('Goldberg private media',e);
    return respond(503);
  }
}
