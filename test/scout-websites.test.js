import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {readFileSync} from 'node:fs';
import {normalizeWebsite,publicIPv4,pinnedAddress,publicPage,robotsAllows,extractWebsiteRows,detailLinks,discoverWebsite} from '../scout-websites.js';
const origin='https://list.example.com';
test('website normalizer rejects credentials, non-HTTPS, private names, custom ports and IP literals',()=>{
 assert.equal(normalizeWebsite(origin+'/smp#section'),origin+'/smp');
 for(const url of ['http://example.com','https://user:secret@example.com/','https://example.com:8080/','https://127.0.0.1/','https://2130706433/','https://[::1]/','https://foo.internal/','https://localhost/'])assert.throws(()=>normalizeWebsite(url),/public|HTTPS/);
});
test('DNS only permits publicly routable IPv4 and rejects mixed public/private records',async()=>{
 assert.equal(publicIPv4('8.8.8.8'),true);
 for(const ip of ['0.0.0.0','10.0.0.1','100.64.0.1','127.0.0.1','169.254.169.254','172.16.0.1','192.168.0.1','192.0.0.1','192.0.2.1','198.18.0.1','198.51.100.1','203.0.113.1','224.0.0.1','::1'])assert.equal(publicIPv4(ip),false,ip);
 await assert.rejects(pinnedAddress(origin,async()=>['8.8.8.8','127.0.0.1']),/non-public/);
 assert.equal(await pinnedAddress(origin,async()=>['8.8.8.8']),'8.8.8.8');
});
test('request pins DNS, disables redirects by returning status, and sends no credentials',async()=>{
 let lookups=0;
 const result=await publicPage(origin,{resolve4:async()=>{lookups++;return ['8.8.8.8'];},request:(url,opts,callback)=>{
 assert.equal(url.hostname,'list.example.com');assert.equal(opts.servername,'list.example.com');assert.equal(opts.agent,false);assert.equal(opts.headers.Authorization,undefined);assert.equal(opts.headers.Cookie,undefined);
 opts.lookup('list.example.com',{all:false},(e,ip,family)=>{assert.ifError(e);assert.equal(ip,'8.8.8.8');assert.equal(family,4);});
 const req=new EventEmitter();req.destroy=()=>{};req.end=()=>{const res=new EventEmitter();res.statusCode=302;res.headers={location:'http://127.0.0.1'};res.destroy=()=>{};callback(res);};return req;
 }});
 assert.equal(result.status,302);assert.equal(lookups,1);
});
test('robots rules prefer specific agent and longest matching path; disallowed pages not fetched',async()=>{
 const robots='User-agent: *\nDisallow: /\nUser-agent: StarPartnersScout\nDisallow: /servers/*\nAllow: /servers/public$';
 assert.equal(robotsAllows(robots,origin+'/servers/private'),false);
 assert.equal(robotsAllows(robots,origin+'/servers/public'),true);
 assert.equal(robotsAllows(robots,origin+'/servers/public?x=1'),false);
 let calls=0;await assert.rejects(discoverWebsite(origin+'/servers/private',{read:async()=>{calls++;return {status:200,contentType:'text/plain',text:robots};}}),/disallows/);assert.equal(calls,1);
});
test('extracts Minecraft context and valid discord invites, ignores scripts and non-Minecraft pages',()=>{
 const html='<title>Minecraft Lifesteal SMP List</title><script>https://discord.gg/fake</script><article>Vanilla SMP <a href="https://discord.gg/star">Join</a><a href="//discord.gg/star">Again</a></article>';
 const rows=extractWebsiteRows(html,'text/html',origin);
 assert.equal(rows.length,1);assert.equal(rows[0].invite,'https://discord.gg/star');assert.match(rows[0].title,/Minecraft/);
 assert.deepEqual(extractWebsiteRows('<title>Books</title> Join https://discord.gg/books','text/html',origin),[]);
 const json=JSON.stringify([{title:'Minecraft SMP',description:'Vanilla',invite:'https://discord.gg/mc'},{title:'Books',invite:'https://discord.gg/books'}]);
 assert.equal(extractWebsiteRows(json,'application/json',origin).length,1);
});
test('only follows a bounded number of same-origin listing details and respects robots',async()=>{
 const links='<a href="/server/a">A</a><a href="/server/b">B</a><a href="https://evil.example.com/server/x">X</a><a href="/server/c">C</a><a href="/server/d">D</a>';
 assert.deepEqual(detailLinks(links,origin),[origin+'/server/a',origin+'/server/b',origin+'/server/c']);
 const seen=[];const result=await discoverWebsite(origin,{read:async url=>{seen.push(url);if(url.endsWith('robots.txt'))return {status:200,contentType:'text/plain',text:'User-agent: *\nDisallow: /server/b'};return {status:200,contentType:'text/html',text:url===origin+'/'?links:'<title>Minecraft SMP</title><a href="https://discord.gg/valid">Join</a>'};}});
 assert.equal(result.length,1);assert.ok(!seen.includes(origin+'/server/b'));assert.ok(!seen.some(url=>url.includes('evil')));assert.equal(seen.length,4);
});
test('source commands are wired through existing premium, manager and scan safeguards',()=>{
 const s=readFileSync(new URL('../scout.js',import.meta.url),'utf8'),i=readFileSync(new URL('../index.js',import.meta.url),'utf8');
 assert.match(s,/setName\('source'\)/);assert.match(s,/setName\('website'\)/);assert.match(i,/commands.push\(scoutCommand,sourceCommand/);assert.match(i,/'scout','source','autoreview'/);
 assert.match(s,/await requireScoutPremium\(q,id\);\n const r=await get/);assert.match(s,/&&\!manager\(i,r\)\)throw Error/);
 assert.match(s,/await requireScoutPremium\(q,g.id\);\n let label='website'/);assert.match(s,/s.websites=\[\.\.\.websites,url\];await save\(id,s\)/);
});
