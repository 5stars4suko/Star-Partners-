import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseSetting,changeConfig,createSessions,fieldSection,sections} from '../dev-settings-core.js';
const guild='123456789012345678',actor='987654321012345678',origin='123456789012345679';
test('remote settings parser has an explicit field allowlist and validates values',()=>{
 assert.equal(parseSetting('mode','hybrid'),'hybrid');assert.equal(parseSetting('cooldown','6 hours'),21600);
 assert.equal(parseSetting('minimum','0'),0);assert.equal(parseSetting('leave','false'),false);assert.equal(parseSetting('requests','none'),null);
 assert.equal(parseSetting('ticketstaff',guild),guild);
 for(const [field,v] of [['premium_until','true'],['mode','admin'],['minimum','-5'],['ping','role'],['cooldown','999 days'],['channel','other'],['format','html'],['scoutinterval','4'],['scoutinterval','61'],['aipings','10-250 everyone role'],['scoutadd','http://localhost']])assert.throws(()=>parseSetting(field,v));
 assert.equal(fieldSection('aipings'),'ai');assert.equal(fieldSection('premium_until'),undefined);
 assert.ok(Object.values(sections).every(s=>s.fields.length<=25));
});
test('session is actor- and invoking-guild-bound, expires, and old panel is invalidated on reopen',()=>{
 let clock=0;const sessions=createSessions({now:()=>clock,ttl:10});
 const a=sessions.open(actor,origin,guild);assert.equal(sessions.get(a,actor,origin).target,guild);
 assert.throws(()=>sessions.get(a,'other',origin),/expired or not yours/);
 assert.throws(()=>sessions.get(a,actor,'other'),/expired or not yours/);
 const b=sessions.open(actor,origin,guild);assert.throws(()=>sessions.get(a,actor,origin));
 clock=10;assert.throws(()=>sessions.get(b,actor,origin));
});
test('Scout config mutations preserve unrelated fields, enforce website cap and filter bounds',()=>{
 const old={category:'123',min:10,max:100,websites:[],sources:{directory:true},interval:60,roles:['staff']};
 const changed=changeConfig('scout','scoutinterval',old,5);assert.equal(changed.config.interval,5);assert.equal(old.interval,60);assert.deepEqual(changed.config.roles,['staff']);
 const custom=changeConfig('scout','scoutadd',old,'https://example.com/');assert.deepEqual(custom.config.websites,['https://example.com/']);assert.deepEqual(old.websites,[]);
 assert.throws(()=>changeConfig('scout','scoutadd',custom.config,'https://example.com/'),/already/);
 assert.throws(()=>changeConfig('scout','scoutmin',old,200),/Maximum/);
 assert.throws(()=>changeConfig('scout','scoutinterval',null,10),/setup/);
 assert.throws(()=>changeConfig('ai','scoutinterval',old,10),/Invalid/);
 const full={...old,websites:Array.from({length:5},(_,i)=>'https://example.com/'+i)};
 assert.throws(()=>changeConfig('scout','scoutadd',full,'https://example.com/new'),/Maximum/);
});
test('AI configuration uses normal ping schema and preserves unrelated rules',()=>{
 const v=parseSetting('aipings','10-250 everyone here');
 const changed=changeConfig('ai','aipings',null,v);
 assert.deepEqual(changed.config.rules['10-250'],{required:'everyone',outgoing:'here'});
 assert.deepEqual(changed.config.rules['251-750'],{required:'none',outgoing:'none'});assert.equal(changed.config.enabled,false);
});
test('developer-only remote handler checks session and target, uses transaction and premium gates',()=>{
 const d=readFileSync(new URL('../dev.js',import.meta.url),'utf8'),r=readFileSync(new URL('../dev-settings.js',import.meta.url),'utf8');
 assert.match(d,/settings:\['server'\]/);assert.match(d,/if\(!isDev\(i.user.id\)\)/);assert.match(d,/openSettings\(i,v.server\)/);
 assert.match(r,/requireDev\(i\);const \[,token,action,challenge\]/);
 assert.match(r,/sessions.get\(token,i.user.id,i.guildId\)/);
 assert.match(r,/if\(!s.pending\|\|s.pending.nonce!==challenge\)/);
 assert.match(r,/SELECT \* FROM servers WHERE id=\$1 FOR UPDATE/);
 assert.match(r,/if\(premium\)await requireScoutPremium\(q,id\)/);
 assert.match(r,/await q\('BEGIN'\)/);assert.match(r,/INSERT INTO developer_settings_audit/);assert.match(r,/await q\('COMMIT'\)/);assert.match(r,/await q\('ROLLBACK'\)/);
 assert.match(r,/c.guildId!==g.id/);assert.match(r,/withScoutConfigLock\(id,work\)/);
 assert.doesNotMatch(r,/ManageGuild/);
});
