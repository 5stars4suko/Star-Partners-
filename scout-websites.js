// Public, bounded source discovery. No cookies, authentication, redirects, scripts or private IPs.
import https from 'node:https';
import {Resolver} from 'node:dns/promises';
import {isIP} from 'node:net';
import {inviteCode,inviteLinks,matches} from './scout-sources.js';
export const MAX_WEBSITES=5;
const agent='StarPartnersScout';
const MAX_BYTES=1024*1024;
const cache=new Map();let inFlight=0;
export function normalizeWebsite(input){
 let u;try{u=new URL(input);}catch{throw Error('Enter a complete public HTTPS website URL.');}
 if(u.protocol!=='https:'||u.username||u.password||u.port||u.href.length>350)throw Error('Use public HTTPS, without credentials or a custom port (max 350 characters).');
 const host=u.hostname.toLowerCase();
 if(isIP(host)||!host.includes('.')||!/^[a-z0-9.-]+$/.test(host)||host.endsWith('.')||/(?:^|\.)(?:localhost|local|internal|home|lan|test|invalid|onion)$/.test(host))throw Error('Use a public website domain, not a local address or IP.');
 u.hash='';return u.href;
}
export function publicIPv4(ip){
 if(isIP(ip)!==4)return false;
 const [a,b,c]=ip.split('.').map(Number);
 // Block reserved, non-global, private, carrier-grade NAT, link-local, and documentation ranges.
 return !(a===0||a===10||a===127||a>=224||a===100&&b>=64&&b<=127||a===169&&b===254||a===172&&b>=16&&b<=31||a===192&&(b===168||b===0&&(c===0||c===2)||b===88&&c===99)||a===198&&(b===18||b===19||b===51&&c===100)||a===203&&b===0&&c===113);
}
const resolve=hostname=>new Resolver({timeout:2500,tries:1}).resolve4(hostname);
export async function pinnedAddress(url,resolve4=resolve){
 const u=new URL(normalizeWebsite(url));let addresses;
 try{addresses=await resolve4(u.hostname);}catch{throw Error('Website DNS unavailable (public IPv4 required).');}
 if(!Array.isArray(addresses)||!addresses.length||addresses.some(ip=>!publicIPv4(ip)))throw Error('Website DNS includes a non-public address.');
 return addresses[0];
}
export async function publicPage(url,{resolve4=resolve,request=https.request,timeout=6000}={}){
 const u=new URL(normalizeWebsite(url)),ip=await pinnedAddress(u.href,resolve4);
 return new Promise((resolve,reject)=>{
 let timer,req;
 const finish=(err,value)=>{clearTimeout(timer);if(err)reject(err);else resolve(value);};
 try{
 req=request(u,{method:'GET',agent:false,family:4,autoSelectFamily:false,servername:u.hostname,
  lookup:(_host,options,cb)=>options?.all?cb(null,[{address:ip,family:4}]):cb(null,ip,4),
  headers:{'User-Agent':agent+'/1.12.8','Accept':'text/html, application/xhtml+xml, application/json, text/plain','Accept-Encoding':'identity'}},res=>{
  const status=res.statusCode||0,contentType=String(res.headers['content-type']||'').split(';')[0].toLowerCase();
  if(status<200||status>=300){res.destroy();finish(null,{status,contentType,text:''});return;}
  if((res.headers['content-encoding']||'identity')!=='identity'||Number(res.headers['content-length'])>MAX_BYTES){res.destroy();finish(Error('Website response is compressed or too large.'));return;}
  let size=0;const chunks=[];
  res.on('data',chunk=>{size+=chunk.length;if(size>MAX_BYTES){finish(Error('Website response exceeds 1 MB.'));res.destroy();req.destroy();}else chunks.push(chunk);});
  res.on('end',()=>finish(null,{status,contentType,text:Buffer.concat(chunks).toString('utf8')}));
  res.on('error',()=>finish(Error('Website response interrupted.')));
  res.on('aborted',()=>finish(Error('Website response interrupted.')));
 });
 req.on('error',()=>finish(Error('Website request failed or timed out.')));
 timer=setTimeout(()=>{finish(Error('Website request timed out.'));req.destroy();},timeout);req.end();
 }catch{finish(Error('Website request failed.'));}
 });
}
export function robotsAllows(text,url){
 const groups=[];let group=null;
 for(const raw of text.split(/\r?\n/)){
 const m=raw.replace(/#.*$/,'').trim().match(/^([^:]+):\s*(.*)$/);if(!m)continue;
 const k=m[1].trim().toLowerCase(),v=m[2].trim();
 if(k==='user-agent'){if(!group||group.rules.length){group={agents:[],rules:[]};groups.push(group);}group.agents.push(v.toLowerCase());}
 else if(group&&['allow','disallow'].includes(k)){group.rules.push({allow:k==='allow',path:v});}
 }
 let best=-1,selected=[];
 for(const g of groups){const score=Math.max(-1,...g.agents.map(a=>a==='*'?0:a&&agent.toLowerCase().includes(a)?a.length:-1));if(score<0)continue;if(score>best){best=score;selected=[];}if(score===best)selected.push(...g.rules);}
 const target=new URL(url);const path=target.pathname+target.search;
 let strongest=-1,allowed=true;
 if(selected.length>2000)return false;
 for(const r of selected){if(!r.path)continue;if(r.path.length>400)return false;
 const end=r.path.endsWith('$'),pattern=(end?r.path.slice(0,-1):r.path+'*');
 let i=0,j=0,star=-1,back=0;
 while(i<path.length){if(j<pattern.length&&pattern[j]===path[i]&&pattern[j]!=='*'){i++;j++;}
 else if(pattern[j]==='*'){star=j++;back=i;}
 else if(star>=0){j=star+1;i=++back;}else break;}
 while(pattern[j]==='*')j++;
 if(i===path.length&&j===pattern.length){const n=r.path.replace(/[*$]/g,'').length;if(n>strongest||n===strongest&&r.allow){strongest=n;allowed=r.allow;}}}
 return allowed;
}
const entities=s=>String(s).replace(/&amp;|&#38;|&#x26;/gi,'&').replace(/&quot;|&#34;/gi,'"').replace(/&#39;|&apos;/gi,"'").replace(/&#47;|&#x2f;/gi,'/').replace(/&nbsp;/gi,' ');
const clean=s=>entities(String(s).replace(/<[^>]*>/g,' ')).replace(/\s+/g,' ').trim();
const strip=s=>String(s).replace(/<!--[\s\S]*?-->/g,' ').replace(/<(script|style|noscript|template)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,' ');
const attrLinks=s=>[...s.matchAll(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi)].map(m=>entities(m[1]??m[2]??m[3]));
export function extractWebsiteRows(text,contentType,url){
 const results=[],seen=new Set();
 const add=(title,description,category,invite)=>{if(results.length>=100||!inviteCode(invite)||seen.has(inviteCode(invite)))return;
 const row={title:String(title||'').slice(0,200),description:String(description||'').slice(0,2000),category:String(category||'').slice(0,200),invite};
 if(!matches(row,{type:'any'}))return;seen.add(inviteCode(invite));results.push(row);};
 if(contentType==='application/json'||contentType.endsWith('+json')){
 let rows;try{rows=JSON.parse(text);}catch{throw Error('Invalid JSON listing.');}if(!Array.isArray(rows))throw Error('JSON source must return an array of listings.');
 for(const r of rows.slice(0,100)){if(!r||typeof r!=='object')continue;add(r.title,r.description,r.category,r.invite);}return results;
 }
 if(!['text/html','application/xhtml+xml','text/plain'].includes(contentType))throw Error('Website must return public HTML, text or a JSON listing.');
 const html=entities(strip(text)),title=clean(html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1]||new URL(url).hostname);
 // Extract invites in listing-sized text windows; filter on visible Minecraft context.
 for(const m of html.matchAll(/(?:https:\/\/|(?<![\w./:@-])(?:\/\/)?)(?:discord\.gg\/|(?:www\.)?discord\.com\/invite\/)[\w-]+/gi)){
 const before=html.slice(Math.max(0,m.index-1800),m.index),after=html.slice(m.index, m.index+700);
 const description=clean(before+' '+after);
 add(title,description,'','https://'+m[0].replace(/^(?:https:)?\/\//i,''));
 if(results.length>=100)break;
 }
 return results;
}
export function detailLinks(text,url){
 const base=new URL(url),out=new Set();
 for(const href of attrLinks(strip(text))){
 let u;try{u=new URL(href,base);}catch{continue;}
 if(u.origin!==base.origin||u.href===base.href||!/(?:\/(?:server|servers|smp|listing|listings|community)\/[^/]+\/?$)/i.test(u.pathname))continue;
 try{out.add(normalizeWebsite(u.href));}catch{}if(out.size>=3)break;
 }
 return [...out];
}
export async function discoverWebsite(input,{read=publicPage}={}){
 const url=normalizeWebsite(input),robotUrl=new URL('/robots.txt',url).href;
 const robots=await read(robotUrl);
 if(![404,410].includes(robots.status)&&(robots.status!==200||!robots.contentType.startsWith('text/')))throw Error('Robots.txt unavailable or access denied; source was not fetched.');
 const rules=[404,410].includes(robots.status)?'':robots.text;
 if(!robotsAllows(rules,url))throw Error('Website robots.txt disallows discovery.');
 const root=await read(url);if(root.status!==200)throw Error('Website returned HTTP '+root.status+'; use the final public URL (redirects are not followed).');
 const rows=extractWebsiteRows(root.text,root.contentType,url),seen=new Set(rows.map(r=>inviteCode(r.invite)));
 if(['text/html','application/xhtml+xml'].includes(root.contentType)){
 for(const link of detailLinks(root.text,url)){
 if(!robotsAllows(rules,link))continue;
 try{const p=await read(link);if(p.status!==200)continue;for(const row of extractWebsiteRows(p.text,p.contentType,link)){const code=inviteCode(row.invite);if(!seen.has(code)&&rows.length<100){seen.add(code);rows.push(row);}}}catch{}
 }
 }
 return rows;
}
export function websiteRows(url){
 const key=normalizeWebsite(url),old=cache.get(key);
 if(old&&Date.now()-old.at<300000)return old.promise;
 for(const [k,v] of cache)if(Date.now()-v.at>=300000)cache.delete(k);
 if(cache.size>=128)throw Error('Website discovery cache is busy; retry shortly.');
 if(inFlight>=4)throw Error('Website discovery is busy; retry shortly.');
 inFlight++;const promise=discoverWebsite(key).finally(()=>{inFlight--;});cache.set(key,{at:Date.now(),promise});return promise;
}
