import { readFileSync } from 'node:fs';
import { join } from 'node:path';
const reply=(statusCode:number,type:string,body:string,extra={})=>({statusCode,headers:{'content-type':type,'cache-control':'no-cache',...extra},body});
export async function handler(event:any){
 const path=event.rawPath||'/';
 if(!['GET','HEAD'].includes(event.requestContext?.http?.method||'GET'))return reply(405,'text/plain','GET only');
 // Fixed upstream, bounded public dataset routes. No credentials forwarded.
 const m=path.match(/^\/data\/(dem\/v1|cover\/v1|osm\/v5|eco\/v1)\/(\d{1,2})\/(\d{1,7})\/(\d{1,7})$/);
 if(m){
  const z=+m[2],x=+m[3],y=+m[4]; if(z>(m[1].startsWith('osm')?19:15)||x>=2**z||y>=2**z)return reply(400,'text/plain','Invalid tile');
  try{const r=await fetch('https://c15r-drive.on.parc.land/~/'+path.slice(6),{signal:AbortSignal.timeout(24000)});
   const b=Buffer.from(await r.arrayBuffer()); if(b.length>5e6)return reply(502,'text/plain','Tile too large');
   return {statusCode:r.status,headers:{'content-type':r.headers.get('content-type')||'application/octet-stream','cache-control':r.ok?'public, max-age=3600':'no-store'},body:b.toString('base64'),isBase64Encoded:true};
  }catch(e){return reply(502,'application/json',JSON.stringify({error:String(e)}));}
 }
 // Fixed CC0 material sources; never accepts an arbitrary upstream URL.
 const materials:Record<string,string>={
 '/material/bark-colour.jpg':'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/bark_brown_01/bark_brown_01_diff_1k.jpg',
 '/material/bark-normal.jpg':'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/bark_brown_01/bark_brown_01_nor_gl_1k.jpg'};
 if(materials[path]){try{const r=await fetch(materials[path],{signal:AbortSignal.timeout(24000)});if(!r.ok)return reply(502,'text/plain','Material upstream unavailable');const b=Buffer.from(await r.arrayBuffer());return {statusCode:200,headers:{'content-type':'image/jpeg','cache-control':'public, max-age=604800'},body:b.toString('base64'),isBase64Encoded:true};}catch{return reply(502,'text/plain','Material unavailable');}}
 const files:any={'/':['index.html','text/html; charset=utf-8'],'/style.css':['style.css','text/css'],'/world.frag':['world.frag','text/plain'],'/present.frag':['present.frag','text/plain']};
 try{if(path==='/app.js')return reply(200,'application/javascript',readFileSync(join(__dirname,'app.js'),'utf8'));
 if(files[path]){const [f,t]=files[path];return reply(200,t,readFileSync(join(__dirname,'static',f),'utf8'),{'content-security-policy':"default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' blob: data:; object-src 'none'; base-uri 'none'"});}
 }catch(e){return reply(500,'text/plain',String(e));}
 return reply(404,'text/plain','Not found');
}
