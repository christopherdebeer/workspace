// Live controls for the Rushes production queue (static/rushes/queue.json): the mode, the order of waiting items, and
// which items may be paid for with credits (and up to how many). GET is public; POST requires the cell owner.
// With no stored record the controls read as paused: losing the record must stop submissions, never allow them.
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {DynamoDBClient} from '@aws-sdk/client-dynamodb';
import {DynamoDBDocumentClient,GetCommand,PutCommand} from '@aws-sdk/lib-dynamodb';
const db=DynamoDBDocumentClient.from(new DynamoDBClient({}));
const send=(statusCode:number,x:unknown)=>({statusCode,headers:{'content-type':'application/json','cache-control':'no-store'},body:JSON.stringify(x)});
/** the queue's item keys, from the queue file deployed with this code */
const keys=():string[]=>JSON.parse(readFileSync(join(__dirname,'static/rushes/queue.json'),'utf8')).jobs.map((j:{key:string})=>j.key);
/** the most credits one paid item may be allowed (a 30 s Seedance 2.5 take at 720p is 210 at list price) */
const MAX_PAID=1000;
export async function control(e:{headers?:Record<string,string|undefined>,requestContext?:{http?:{method?:string}},body?:string,isBase64Encoded?:boolean}){
 const TableName=process.env.TABLE_NAME!,Key={pk:'RUSHES#dialogue',sk:'controls-v1'};
 try{
 const known=keys();
 const old=(await db.send(new GetCommand({TableName,Key,ConsistentRead:true}))).Item;
 const stored=old?.settings;
 // (items added to the queue since the controls were saved wait at the end, unpaid)
 const state=stored?{...stored,order:[...stored.order.filter((k:string)=>known.includes(k)),...known.filter(k=>!stored.order.includes(k))],paid:stored.paid??{}}
  :{mode:'paused',order:known,paid:{},version:0,unset:true};
 const method=e.requestContext?.http?.method||'GET';
 // Parc dispatch supplies the verified caller, as in the canonical starter cell.
 const caller=e.headers?.['x-cell-caller'];
 const viewer=caller && caller!=='anonymous'?caller:null;
 const canManage=!!viewer && viewer===(process.env.CELL_OWNER||'c15r');
 if(method==='GET')return send(200,{budget:0,...state,viewer,canManage});
 if(method!=='POST')return send(405,{});
 if(!viewer)return send(401,{});
 if(!canManage)return send(403,{});
 if(!/^application\/json(?:\s*;|$)/i.test(e.headers?.['content-type']||''))return send(415,{});
 let x;try{x=JSON.parse(e.isBase64Encoded?Buffer.from(e.body||'','base64').toString():e.body||'')}catch{return send(400,{})}
 if(x.version!==state.version)return send(409,{});
 const paid=x.paid??{};
 if(!['auto','paused','manual'].includes(x.mode)||!Array.isArray(x.order)||x.order.length!==known.length||!known.every(k=>x.order.includes(k))
  ||typeof paid!=='object'||Array.isArray(paid)||!Object.entries(paid).every(([k,v])=>known.includes(k)&&Number.isInteger(v)&&(v as number)>0&&(v as number)<=MAX_PAID))return send(400,{});
 const budget=x.budget===undefined?0:x.budget;
 if(!Number.isSafeInteger(budget)||budget<0)return send(400,{});
 const settings={budget,mode:x.mode,order:x.order,paid,version:x.version+1,updated:new Date().toISOString()};
 await db.send(new PutCommand({TableName,Item:{...Key,settings,rev:settings.version},ConditionExpression:old?'rev = :v':'attribute_not_exists(pk)',ExpressionAttributeValues:old?{':v':state.version}:undefined}));
 return send(200,settings)
 }catch(err:any){return send(err.name==='ConditionalCheckFailedException'?409:503,{})}
}
