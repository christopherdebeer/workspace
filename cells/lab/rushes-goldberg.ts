import { createHash } from 'node:crypto';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand, PutCommand } from '@aws-sdk/lib-dynamodb';

const db = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const headers = { 'cache-control': 'private, no-store', vary: 'Authorization', 'x-content-type-options': 'nosniff' };
const hashes: Record<string,string> = {"manifest":"3203b0f895d2f2160245effcbe9b4b8bd5cb6bef182e17935c737501ae5c34ce","p-00":"055994bf89aaea6da2913be458551b9b92c4c46cfc42826c07f37f0749b0c457","p-01":"5a20456a7ad18b6f80ccde6ddf81c5eee30795fa3a6ffa81e1a99d40fe3109b1","p-02":"83e1b7afa5794755397d15a54d9818786ac7df7594aaed61e1214744a8965c08","p-03":"e0de6522935ea4274813696806018787b77db3e378d9a59bca372f899f85afe1","p-04":"7fd7cbf4281a56ffaeb79e1b24cee7a47b9c793cb9c53c07d8221b001c1458cf","p-05":"e1f2c6ed19dd869ff172179c71d1dde1db8ca642fa5161e24186bceb2d159858","p-06":"1c411c4463419fb9078fbd195552194c0bc3dd1220c51b3e3d818e1180b541a3","p-07":"46e286d1d48ecb831f937e571c39d948b2b25abbe9b769b3c6047682e41ad686","p-08":"824e84aed1e99ab8e80da5e5d837dda4d81fd2c0c2b5f0886108e2a337131455","p-09":"df69f6c25da316189ae8e593ac30d9003d4ed4d8b311a5a4cf104e15f1b3e193","p-10":"87702bfe091aabe384ba35440d41723c13065c0d3d00c69c99adc92759d817b8","p-11":"d0574d7ab9be1323da1fe152742da92d4554b6af50b4e293a6c121da74522d75","p-12":"426c8c7dba21c3c3c828f8e0003f3a51b084b26537ff99353c48ed9a92949a8f","p-13":"fe4562e3144e81375f095893e0d731edf2a8c1d02c91c1bd286b41239c3c2e2e","p-14":"51cc8e2c3d7614561aa0b1197c046a6de108c1301ee57f596b038fbdfea1c4d9","p-15":"a4e7d2c5cab9ff37b06fecd7215e0dcf284f228b1e62f65473861315e7360725","p-16":"98103764ae9d7a68e1d4cc41c5dcc0bdb953272fde28ca7e4467ac0395dcf9d3"};
const sheetHashes: Record<string,string> = {
  "sheet-cafe-0": "f0385b54af92feb954a7b61872ec5a14475f80691177b4d2393130ae8f40ec09",
  "sheet-cafe-1": "dcb6dcc38dbe2ae08d0cc0deaee916f6546e8e91976326fbdea91e5c474aa3de",
  "sheet-cafe-2": "4769dc031d75405a34e44c7e94bf9ee87fc5692eed509d6b7a6282e9b419c19a",
  "sheet-cafe-3": "5685577b6f7ac80afb187279189fae84857e51d7510c178d96bbfb5af064a6ce",
  "sheet-cafe-4": "7ece64e8f8058927c6cd412860256cbec9b670eb516c7b159fa85184fe0f2697",
  "sheet-cafe-5": "c366654e4d95f54e9918661e8c41ec6167f3cc902752323c628176386fbac3c6",
  "sheet-cafe-6": "c4dfb85722a93b5a04f14b957bd54c2d10f4e34b384e86e82f82d7f13274fecc",
  "sheet-cafe-7": "67d828724b21c56d6600b6409d8767d60b49dc75750add001be3d2f2f1ed844a",
  "sheet-cafe-8": "6b23bdaa03b41c772c6d09c4a38d0dda927c19067b73f1bce75b6b333c4cee33",
  "sheet-courier-0": "e1091fbbe39f4c830a2f88a2786c461952f36a638a7577d06d55e85faea00ec6",
  "sheet-courier-1": "613026b1ddac40a8edb46ef014b0ece115f3dda3097a884088fef354f79699d8",
  "sheet-courier-2": "0276c95be91cc258006cb2dd634c3445fab1671f5b19659674fcc88691f28ea3",
  "sheet-dot-0": "bd65271f9ca02485d3f160543330d79461982807fe6015e4ec76509adb3d26f6",
  "sheet-dot-1": "6f15e2be45076ebe2cae7e739a699efcf37752eaf71a6ee7edfbd4d80912f254",
  "sheet-dot-2": "d7027f2616d5b5ebc8960a037849fac7744b1f95b196e6efb23c77a11c40f470",
  "sheet-mrs-pike-0": "3dc189a7e570200867c10573e878db7ed1a2c7c3986482e455ba96b7129f772f",
  "sheet-mrs-pike-1": "653f8cc4c96185c5b8b6bd5bf9f6568480ab58942ac5e35ee425d347ae161039",
  "sheet-mrs-pike-2": "ae6dacfa69ac8a24b1dff4fe9e43b22def92ea5000a75a25e5bbae7d6931314f",
  "sheet-mrs-pike-3": "e7c7528da16521b63afabff5281a0dffc75c3f50d2b5f5a288aba4b38558ede9",
  "sheet-owner-0": "9ba23dd6a1aad03c35ea8614beaac5bf473d840315310489ab06adb42033da5a",
  "sheet-owner-1": "ec11ec9697f2b29a3806c3b889cd61a0b66d4b011f5ffedebb098b0d6b5e4e98",
  "sheet-owner-2": "c1444bee5270a07eb2bc62c84c3e55601ab7794939196942c7d1092e09adf537",
  "sheet-owner-3": "902fa39913e278d4387b80eb633c9f6c807cdc0cc05b983932777f21cd8f50b1",
  "sheet-reg-0": "2bbd827400bb8285625031703d3fcfe4a03f21a13406a4b31996dc9f84d2d9fd",
  "sheet-reg-1": "adfddeea97050f69942bb07cbdc24157b04b118d2e75d2db40d0fde478a281f7",
  "sheet-reg-2": "9853b3c7a56b631c99228413f7b96bfff693b6d63c42f6e837fc153b10cab968",
  "sheet-reg-3": "1898c6dc69a42f74b0cc383961b23e44946638738e64bad59a57027e83f96c7a",
  "reference-index": "76017e83d2b4a7415e222f0b8d2deb714efae20adc968ac43070c79f8e020875"
};
Object.assign(hashes, sheetHashes);
const respond = (statusCode:number) => ({statusCode, headers, body:''});
export async function goldbergPrivate(event: { headers?: Record<string,string|undefined>, requestContext?: { http?: {method?:string} }, body?: string, isBase64Encoded?: boolean }, part: string) {
  const owner = process.env.CELL_OWNER || 'c15r';
  const caller = event.headers?.['x-cell-caller'];
  if (caller !== owner) return respond(caller && caller !== 'anonymous' ? 403 : 401);
  if (/^sheet-(cafe|courier|dot|mrs-pike|owner|reg)$/.test(part)) {
    if ((event.requestContext?.http?.method ?? 'GET') !== 'GET') return respond(405);
    const parts = Object.keys(sheetHashes).filter(key => key.startsWith(part+'-'))
      .sort((a,b) => Number(a.split('-').pop()) - Number(b.split('-').pop()));
    const rows = await Promise.all(parts.map(sk => db.send(new GetCommand({
      TableName: process.env.TABLE_NAME!, Key: {pk:'RUSHES#goldberg#rehearsal-v1',sk}, ConsistentRead:true
    }))));
    if (!rows.length || rows.some(row => !row.Item?.bytes)) return respond(404);
    return {statusCode:200, headers:{...headers,'content-type':'image/jpeg'}, isBase64Encoded:true,
      body:Buffer.concat(rows.map(row => Buffer.from(row.Item!.bytes))).toString('base64')};
  }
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
    const file=Buffer.from(item.bytes), isManifest=part==='manifest'||part==='reference-index';
    return {statusCode:200,headers:{...headers,'content-type':isManifest?'application/json; charset=utf-8':'application/octet-stream'}, isBase64Encoded:!isManifest, body:file.toString(isManifest?'utf8':'base64')};
  } catch(e) {
    console.error('Goldberg private media',e);
    return respond(503);
  }
}
