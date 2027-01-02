import {DynamoDBClient} from '@aws-sdk/client-dynamodb'
import {DynamoDBDocumentClient,GetCommand,PutCommand,QueryCommand,DeleteCommand} from '@aws-sdk/lib-dynamodb'
import {randomUUID,randomBytes,createHash} from 'node:crypto'
import {first,cleanSet,wave,totals,draw} from './core.mjs'
import {page} from './page'
const db=DynamoDBDocumentClient.from(new DynamoDBClient({})),TableName=process.env.TABLE_NAME
const get=async(pk,sk)=>(await db.send(new GetCommand({TableName,Key:{pk,sk},ConsistentRead:true}))).Item
async function rows(pk){let out=[],key;do{let r=await db.send(new QueryCommand({TableName,KeyConditionExpression:'pk = :p',ExpressionAttributeValues:{':p':pk},ConsistentRead:true,ExclusiveStartKey:key}));out.push(...r.Items);key=r.LastEvaluatedKey}while(key);return out}
const put=(Item,extra={})=>db.send(new PutCommand({TableName,Item,...extra}))
const reply=(statusCode,data,html=false)=>({statusCode,headers:{'content-type':html?'text/html; charset=utf-8':'application/json; charset=utf-8','cache-control':'private, no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer'},body:html?data:JSON.stringify(data)})
export async function handler(e){
 const who=e.headers?.['x-cell-caller'],method=e.requestContext?.http?.method||'GET',path=e.rawPath||'/'
 if(!who||who==='anonymous')return reply(401,{error:'Sign in to Parc with access to this private cell.'})
 if(path==='/'&&method==='GET')return reply(200,page,true)
 if(path!=='/api')return reply(404,{error:'Unknown route'})
 const me=createHash('sha256').update(who).digest('hex'),owner=who==='c15r'
 try{
 let sets=[first,...(await rows('sets')).filter(x=>!x.personal||x.creator===me).map(x=>x.set)]
 if(method==='POST'){
 const origin=e.headers?.origin
 if(origin&&!['https://c15r-incommon.on.parc.land','https://parc.land','https://www.parc.land','https://app.parc.land'].includes(origin))return reply(403,{error:'Open the cell directly in Parc.'})
 if(origin&&e.headers?.['content-type']&&!e.headers['content-type'].toLowerCase().startsWith('application/json'))return reply(415,{error:'Expected JSON'})
 let b;try{b=JSON.parse(e.isBase64Encoded?Buffer.from(e.body,'base64').toString():e.body)}catch{return reply(400,{error:'Expected JSON'})}
 if(b?.op==='create'){
 let id=randomUUID().slice(0,8),set;try{set=cleanSet(b,id)}catch(err){return reply(400,{error:err.message})}
 await put({pk:'sets',sk:id,creator:me,personal:set.kind==='Personal',set,at:new Date().toISOString()},{ConditionExpression:'attribute_not_exists(pk)'})
 return reply(200,{id})
 }
 if(b?.op==='draw'&&owner){
 let ids=draw(60,()=>randomBytes(4).readUInt32BE(0));await put({pk:'simulation',sk:me,ids,at:new Date().toISOString()});return reply(200,{ok:true})
 }
 let s=sets.find(s=>s.id===b?.id)
 if(!s)return reply(404,{error:'Unknown set'})
 const pk='answers#'+s.id,sk=me,old=await get(pk,sk)
 if((old?.rev||'')!==b.rev)return reply(409,{error:'Your profile changed elsewhere. Reload before editing.'})
 const lock=old?{ConditionExpression:'rev = :r',ExpressionAttributeValues:{':r':old.rev}}:{ConditionExpression:'attribute_not_exists(pk)'}
 if(b.op==='erase'){if(old)await db.send(new DeleteCommand({TableName,Key:{pk,sk},...lock}));return reply(200,{ok:true})}
 if(b.op!=='save')return reply(400,{error:'Unknown operation'})
 let w;try{w=wave(s,b.answers)}catch(err){return reply(400,{error:err.message})}
 await put({pk,sk,rev:randomUUID(),history:[...(old?.history||[]),w]},lock)
 return reply(200,{ok:true})
 }
 if(method!=='GET')return reply(405,{error:'Method unavailable'})
 const data=await Promise.all(sets.map(async s=>{let all=await rows('answers#'+s.id),mine=all.find(x=>x.sk===me)
 return {...s,history:mine?.history||[],rev:mine?.rev||'',counts:totals(s,all)}}))
 let sim=owner?await get('simulation',me):null
 return reply(200,{who,owner,sets:data,sim:sim?{ids:sim.ids,at:sim.at}:null})
 }catch(err){console.warn(err.name);return reply(err.name==='ConditionalCheckFailedException'?409:500,{error:err.name==='ConditionalCheckFailedException'?'Changed elsewhere. Reload and try again.':'Could not access cell storage. Please retry.'})}
}
