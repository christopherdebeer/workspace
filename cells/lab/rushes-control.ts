import {createHash} from 'node:crypto';
import {DynamoDBClient} from '@aws-sdk/client-dynamodb';
import {DynamoDBDocumentClient,GetCommand,PutCommand} from '@aws-sdk/lib-dynamodb';
const db=DynamoDBDocumentClient.from(new DynamoDBClient({}));
const send=(statusCode:number,x:unknown)=>({statusCode,headers:{'content-type':'application/json','cache-control':'no-store'},body:JSON.stringify(x)});
export async function control(e:{requestContext?:{http?:{method?:string}},body?:string,isBase64Encoded?:boolean}){
 const TableName=process.env.TABLE_NAME!,Key={pk:'RUSHES#dialogue',sk:'controls-v1'};
 try{
 const old=(await db.send(new GetCommand({TableName,Key,ConsistentRead:true}))).Item;
 const state=old?.settings??{mode:'auto',order:['hold','night','dusk'],version:0};
 const method=e.requestContext?.http?.method||'GET';
 if(method==='GET')return send(200,state);
 if(method!=='POST')return send(405,{});
 let x;try{x=JSON.parse(e.isBase64Encoded?Buffer.from(e.body||'','base64').toString():e.body||'')}catch{return send(400,{})}
 if(typeof x?.key!=='string'||createHash('sha256').update(x.key).digest('hex')!=='5dc67e3aceb7333a222ddb1ef021a056348cb087f91cd16fc50805ef0ec27146')return send(403,{});
 if(x.version!==state.version)return send(409,{});
 if(!['auto','paused','manual'].includes(x.mode)||!Array.isArray(x.order)||x.order.length!==3||!['hold','night','dusk'].every(k=>x.order.includes(k)))return send(400,{});
 const settings={mode:x.mode,order:x.order,version:x.version+1,updated:new Date().toISOString()};
 await db.send(new PutCommand({TableName,Item:{...Key,settings,rev:settings.version},ConditionExpression:old?'rev = :v':'attribute_not_exists(pk)',ExpressionAttributeValues:old?{':v':state.version}:undefined}));
 return send(200,settings)
 }catch(err:any){return send(err.name==='ConditionalCheckFailedException'?409:503,{})}
}