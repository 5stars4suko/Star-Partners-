import {durationSeconds} from './cooldown-core.js';
import {defaults as aiDefaults,brackets,pings,cloudflareReady} from './autoreview-core.js';
import {types,providerNames} from './scout-sources.js';
import {normalizeWebsite,MAX_WEBSITES} from './scout-websites.js';
import {randomBytes} from 'node:crypto';
export const validId=id=>typeof id==='string'&&/^\d{17,20}$/.test(id);
const yesNo=v=>{if(!['true','false'].includes(v.toLowerCase()))throw Error('Enter true or false.');return v.toLowerCase()==='true';};
const choice=(v,values)=>{if(!values.includes(v))throw Error('Allowed values: '+values.join(', '));return v;};
const integer=(v,min,max)=>{if(!/^\d+$/.test(v)||!Number.isSafeInteger(Number(v))||Number(v)<min||Number(v)>max)throw Error('Enter a whole number between '+min+' and '+max+'.');return Number(v);};
const str=(v,max)=>{if(!v||v.length>max)throw Error('Enter 1–'+max+' characters.');return v;};
const id=(v,nullable=false)=>{if(nullable&&v==='none')return null;if(!validId(v))throw Error('Enter an exact Discord ID.');return v;};
const f=(label,help,key,parse,max=100)=>({label,help,key,parse,max});
export const fields={
 mode:f('Partnership mode','automatic / hybrid / manual / disabled','mode',v=>choice(v,['automatic','hybrid','manual','disabled'])),
 minimum:f('Minimum member count','0 to 10000000','min_members',v=>integer(v,0,10000000)),
 ping:f('Outgoing ping','none / here / everyone','ping',v=>choice(v,pings)),
 advertisement:f('Server advertisement','1–1500 characters','ad',v=>str(v,1500),1500),
 invite:f('Server invite','Permanent Discord invite URL','invite',v=>{if(!/^https:\/\/(discord\.gg|discord\.com\/invite)\/[\w-]+$/.test(v))throw Error('Enter a valid Discord invite URL.');return v;},200),
 format:f('Advertisement format','embed / message','ad_format',v=>choice(v,['embed','message'])),
 leave:f('Leave removal','true / false','leave_removal',yesNo),
 cooldown:f('Re-partnership cooldown','e.g. 6 hours, 2 days, 0 hours','repartner_seconds',v=>{const [n,u,...extra]=v.split(/\s+/);if(extra.length)throw Error('Enter a number and unit.');return durationSeconds(n,u);}),
 announcements:f('Official announcements','true / false','announcements',yesNo),
 channel:f('Advertisement channel','Discord channel ID','channel',v=>id(v)),
 requests:f('Request channel','Private channel ID or none','request_channel',v=>id(v,true)),
 logs:f('Partnership log channel','Private channel ID or none','log_channel',v=>id(v,true)),
 ticketcategory:f('Ticket category','Private category ID','ticket_category',v=>id(v)),
 ticketstaff:f('Ticket staff role','Dedicated staff role ID','ticket_staff',v=>id(v)),
 ticketlogs:f('Ticket log channel','Private channel ID or none','ticket_logs',v=>id(v,true)),
 scoutenabled:f('Scout discovery','true / false','enabled',yesNo),
 scoutinterval:f('Scout scan interval','5–60 minutes','interval',v=>integer(v,5,60)),
 scouttype:f('SMP type','any / lifesteal / creator / vanilla / modded / custom / hardcore / nations / factions','type',v=>choice(v,types)),
 scouttopic:f('Scout keyword','Keyword, or none to clear','topic',v=>v==='none'?'':str(v,100)),
 scoutmin:f('Scout minimum members','0 to 10000000','min',v=>integer(v,0,10000000)),
 scoutmax:f('Scout maximum members','0 means unlimited','max',v=>integer(v,0,10000000)),
 scoutprovider:f('Built-in Scout source','e.g. modrinth true','sources',v=>{const [n,b,...extra]=v.split(/\s+/);if(extra.length||!b)throw Error('Enter provider and true or false.');choice(n,providerNames());const enabled=yesNo(b);if(n==='curseforge'&&enabled&&!process.env.CURSEFORGE_API_KEY)throw Error('CurseForge API key not configured.');return {name:n,enabled};}),
 scoutadd:f('Add Scout website','Public HTTPS listing URL','websites',normalizeWebsite,350),
 scoutremove:f('Remove Scout website','Exact registered website URL','websites',normalizeWebsite,350),
 aienabled:f('AI AutoReview','true / false','enabled',v=>{const enabled=yesNo(v);if(enabled&&!cloudflareReady())throw Error('Cloudflare AI credentials are not configured.');return enabled;}),
 airequirements:f('AI review requirements','Criteria, or none to clear','requirements',v=>v==='none'?'':str(v,500),500),
 aipings:f('AI ping bracket','e.g. 10-250 everyone none','rules',v=>{const [bracket,required,outgoing,...extra]=v.split(/\s+/);if(extra.length)throw Error('Enter bracket, required ping, outgoing ping.');choice(bracket,brackets);choice(required,pings);choice(outgoing,pings);return {bracket,required,outgoing};})
};
export const sections={
 partnerships:{label:'Partnerships',fields:['mode','minimum','ping','advertisement','invite','format','leave','cooldown','announcements']},
 routing:{label:'Channels & Tickets',fields:['channel','requests','logs','ticketcategory','ticketstaff','ticketlogs']},
 scout:{label:'Star Scout (Premium)',fields:['scoutenabled','scoutinterval','scouttype','scouttopic','scoutmin','scoutmax','scoutprovider','scoutadd','scoutremove']},
 ai:{label:'AI AutoReview (Premium)',fields:['aienabled','airequirements','aipings']}
};
export function fieldSection(name){return Object.entries(sections).find(([,s])=>s.fields.includes(name))?.[0];}
export function parseSetting(name,raw){if(!fieldSection(name)||typeof raw!=='string')throw Error('Unsupported setting.');const v=raw.trim();if(!v||v.length>fields[name].max)throw Error('Invalid setting value.');return fields[name].parse(v);}
export function changeConfig(section,name,old,value){
 if(fieldSection(name)!==section||!['scout','ai'].includes(section))throw Error('Invalid configuration field.');
 const config=structuredClone(old??(section==='ai'?aiDefaults():null));
 if(!config||section==='scout'&&!config.category)throw Error('Target server must run /scout setup first.');
 const key=fields[name].key;
 if(name==='scoutprovider')config.sources={...config.sources,[value.name]:value.enabled};
 else if(name==='scoutadd'||name==='scoutremove'){
 const urls=Array.isArray(config.websites)?config.websites:[];
 if(name==='scoutadd'){if(urls.includes(value))throw Error('Website already registered.');if(urls.length>=MAX_WEBSITES)throw Error('Maximum '+MAX_WEBSITES+' custom websites.');config.websites=[...urls,value];}
 else{if(!urls.includes(value))throw Error('Website not registered.');config.websites=urls.filter(u=>u!==value);}
 }else if(name==='aipings')config.rules={...config.rules,[value.bracket]:{required:value.required,outgoing:value.outgoing}};
 else config[key]=value;
 if(section==='scout'&&config.max&&config.min>config.max)throw Error('Maximum must be at least minimum.');
 return {config,key,before:old?.[key]??null,after:config[key]};
}
export function createSessions({now=Date.now,ttl=600000}={}){
 const map=new Map();
 function open(actor,origin,target){for(const [k,s] of map)if(s.expires<=now()||s.actor===actor)map.delete(k);if(map.size>=100)throw Error('Too many developer panels. Try again later.');const token=randomBytes(12).toString('hex');map.set(token,{actor,origin,target,expires:now()+ttl,section:'partnerships',pending:null,busy:false});return token;}
 function get(token,actor,origin){const s=map.get(token);if(!s||s.expires<=now()||s.actor!==actor||s.origin!==origin)throw Error('Panel expired or not yours. Run /dev settings again.');return s;}
 return {open,get,close:token=>map.delete(token)};
}
