import {ActionRowBuilder,StringSelectMenuBuilder,ButtonBuilder,ButtonStyle,ModalBuilder,TextInputBuilder,TextInputStyle,PermissionFlagsBits as P,ChannelType as T,MessageFlags} from 'discord.js';
import {fields,sections,fieldSection,parseSetting,changeConfig,createSessions,validId} from './dev-settings-core.js';
import {withScoutConfigLock} from './scout.js';
import {withAutoReviewConfigLock} from './autoreview.js';
import {websiteRows} from './scout-websites.js';
import {requireScoutPremium,scoutPremium} from './scout-premium.js';
import {defaults as aiDefaults} from './autoreview-core.js';
import {durationText} from './cooldown-core.js';
import {randomBytes} from 'node:crypto';
const safe={parse:[]},row=(...items)=>new ActionRowBuilder().addComponents(...items);
const privateChannel=(c,g)=>{const permissions=c.permissionsFor(g.roles.everyone);return !!permissions&&!permissions.has(P.ViewChannel);};
export async function initDevSettings(q){
 await q(`CREATE TABLE IF NOT EXISTS developer_settings_audit(id bigserial PRIMARY KEY,guild text NOT NULL,actor text NOT NULL,section text NOT NULL,field text NOT NULL,before_value jsonb,after_value jsonb,reason text NOT NULL,created timestamptz NOT NULL DEFAULT now());CREATE INDEX IF NOT EXISTS developer_settings_audit_guild ON developer_settings_audit(guild,id DESC);`);
}
async function targetGuild(client,id){if(!validId(id))throw Error('Invalid Discord server ID.');const g=client.guilds.cache.get(id);if(!g||g.available===false)throw Error('Bot must be in the target server and available.');return g;}
async function targetRow(q,id){const s=(await q('SELECT * FROM servers WHERE id=$1',[id])).rows[0];if(!s)throw Error('Target server is not registered.');return s;}
async function validateChannel(g,id,{category=false,privateOnly=false,mention=false}={}){
 if(!id)return;
 const c=await g.channels.fetch(id,{force:true}).catch(()=>null),me=g.members.me??await g.members.fetchMe();
 if(!c||c.guildId!==g.id||c.type!==(category?T.GuildCategory:T.GuildText))throw Error('Channel ID must belong to the target server and match the required type.');
 const needed=category?[P.ViewChannel,P.ManageChannels,P.ManageRoles]:[P.ViewChannel,P.SendMessages,P.ReadMessageHistory,P.EmbedLinks];
 if(!c.permissionsFor(me)?.has(mention?[...needed,P.MentionEveryone]:needed))throw Error('Bot is missing required permissions in the target channel.');
 if(privateOnly&&!privateChannel(c,g))throw Error('Choose a private staff channel/category.');
}
async function validateServerChange(client,g,s,name,value){
 if(name==='invite'&&(await client.fetchInvite(value)).guild?.id!==s.id)throw Error('Invite must belong to the target server.');
 if(name==='ping'&&value!=='none')await validateChannel(g,s.channel,{mention:true});
 if(name==='channel')await validateChannel(g,value,{mention:(s.ping??'none')!=='none'});
 if(['requests','logs','ticketlogs'].includes(name))await validateChannel(g,value,{privateOnly:true});
 if(name==='ticketcategory')await validateChannel(g,value,{category:true,privateOnly:true});
 if(name==='ticketstaff'){const role=await g.roles.fetch(value).catch(()=>null);if(!role||role.guild.id!==g.id||role.id===g.id||role.managed)throw Error('Choose a dedicated role from the target server.');}
}
async function auditTransaction({db,client,isDev,actor,id,name,value,reason}){
 const section=fieldSection(name);if(!section)throw Error('Unsupported setting.');
 const premium=['scout','ai'].includes(section);
 const work=async()=>{
 if(!isDev(actor))throw Error('Developer only.');
 const g=await targetGuild(client,id);
 if(name==='scoutadd'){await requireScoutPremium((s,p)=>db.query(s,p),id);await websiteRows(value);}
 const conn=await db.connect();const q=(s,p=[])=>conn.query(s,p);
 try{await q('BEGIN');
 const s=(await q('SELECT * FROM servers WHERE id=$1 FOR UPDATE',[id])).rows[0];if(!s)throw Error('Target server is not registered.');
 if(premium)await requireScoutPremium(q,id);
 let before,after,key;
 if(premium){
 const table=section==='scout'?'scout_config':'autoreview_config';
 const old=(await q('SELECT config FROM '+table+' WHERE guild=$1 FOR UPDATE',[id])).rows[0]?.config;
 if(name==='aipings'&&value.outgoing!=='none')await validateChannel(g,s.channel,{mention:true});
 const change=changeConfig(section,name,old,value);({key,before,after}=change);
 await q('INSERT INTO '+table+'(guild,config) VALUES($1,$2::jsonb) ON CONFLICT(guild) DO UPDATE SET config=EXCLUDED.config',[id,JSON.stringify(change.config)]);
 }else{
 key=fields[name].key;await validateServerChange(client,g,s,name,value);before=s[key]??null;after=value;
 // key can only be selected from the fixed fields/sections allowlist.
 await q('UPDATE servers SET '+key+'=$2 WHERE id=$1',[id,value]);
 }
 if(!isDev(actor))throw Error('Developer only.');
 await q('INSERT INTO developer_settings_audit(guild,actor,section,field,before_value,after_value,reason) VALUES($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7)',[id,actor,section,name,JSON.stringify(before??null),JSON.stringify(after??null),reason]);
 await q('COMMIT');
 return {section,name};
 }catch(e){await q('ROLLBACK').catch(()=>{});throw e;}finally{conn.release();}
 };
 return section==='scout'?withScoutConfigLock(id,work):section==='ai'?withAutoReviewConfigLock(id,work):work();
}
export function installDevSettings({client,q,db,isDev}){
 const sessions=createSessions();
 const button=(token,action,label,style=ButtonStyle.Secondary)=>new ButtonBuilder().setCustomId('devcfg:'+token+':'+action).setLabel(label).setStyle(style);
 const select=(token,action,options,placeholder)=>new StringSelectMenuBuilder().setCustomId('devcfg:'+token+':'+action).setPlaceholder(placeholder).addOptions(options);
 const rootButtons=token=>row(button(token,'audit','Recent Audit'),button(token,'refresh','Refresh'),button(token,'close','Close'));
 const payload=(content,components=[])=>({content:String(content).slice(0,1900),components,allowedMentions:safe});
 function requireDev(i){if(!isDev(i.user.id))throw Error('Developer only.');}
 async function display(token,s,notice=''){
 const g=await targetGuild(client,s.target),server=await targetRow(q,s.target),paid=await scoutPremium(q,s.target);
 let detail;
 if(s.section==='partnerships')detail='Mode: '+server.mode+' • Minimum: '+server.min_members+' • Ping: '+(server.ping??'none')+'\nFormat: '+(server.ad_format||'embed')+' • Cooldown: '+durationText(server.repartner_seconds)+'\nLeave removal: '+!!server.leave_removal+' • Announcements: '+!!server.announcements+'\nInvite: '+server.invite;
 else if(s.section==='routing')detail=['channel','request_channel','log_channel','ticket_category','ticket_staff','ticket_logs'].map(k=>k+': '+(server[k]||'Not set')).join('\n');
 else if(s.section==='scout'){
 const v=(await q('SELECT config FROM scout_config WHERE guild=$1',[s.target])).rows[0]?.config;
 detail=v?.category?'Enabled: '+v.enabled+' • Interval: '+v.interval+' min\nType: '+v.type+' • Keyword: '+(v.topic||'Any')+' • Members: '+v.min+'–'+(v.max||'unlimited')+'\nBuilt-ins: '+Object.entries(v.sources||{}).map(([k,b])=>k+' '+(b?'On':'Off')).join(', ')+'\nWebsites: '+(v.websites||[]).map(u=>new URL(u).hostname).join(', '):'Scout is not installed.';
 }else{
 const v=(await q('SELECT config FROM autoreview_config WHERE guild=$1',[s.target])).rows[0]?.config||aiDefaults();
 detail='AI enabled: '+v.enabled+'\n'+Object.entries(v.rules||{}).map(([k,r])=>k+': required '+r.required+' / outgoing '+r.outgoing).join('\n')+'\nAdditional criteria: '+(v.requirements||'None');
 }
 const content='**Star Partners • Remote developer settings**\nTarget: **'+g.name+'** ('+s.target+') • '+(paid?'Premium':'Free')+'\n**'+sections[s.section].label+'**\n'+detail+'\n\n'+(notice?notice+'\n':'')+'Edits require a reason and are audited.';
 const options=sections[s.section].fields.map(value=>({label:fields[value].label,value}));
 return payload(content,[row(select(token,'section',Object.entries(sections).map(([value,v])=>({label:v.label,value,default:value===s.section})),'Choose section')), ...(paid||!['scout','ai'].includes(s.section)?[row(select(token,'field',options,'Choose setting to edit'))]:[]),rootButtons(token)]);
 }
 async function open(i,id){requireDev(i);await targetGuild(client,id);await targetRow(q,id);const token=sessions.open(i.user.id,i.guildId,id),s=sessions.get(token,i.user.id,i.guildId);return i.editReply(await display(token,s));}
 client.on('interactionCreate',async i=>{
 if(!(i.isButton()||i.isStringSelectMenu()||i.isModalSubmit())||!i.customId?.startsWith('devcfg:'))return;
 let s,locked=false;
 try{
 requireDev(i);const [,token,action,challenge]=i.customId.split(':');s=sessions.get(token,i.user.id,i.guildId);if(s.busy)throw Error('This panel is applying another change.');
 if(i.isStringSelectMenu()&&action==='field'){
 const name=i.values[0];if(fieldSection(name)!==s.section)throw Error('Invalid setting.');
 // One-use challenge binds the submission to this exact actor, target and field.
 const nonce=randomBytes(8).toString('hex');s.pending={name,nonce};
 const field=fields[name];const m=new ModalBuilder().setCustomId('devcfg:'+token+':apply:'+nonce).setTitle(field.label.slice(0,45));
 m.addComponents(row(new TextInputBuilder().setCustomId('value').setLabel(field.help.slice(0,45)).setPlaceholder(field.help.slice(0,100)).setStyle(field.max>200?TextInputStyle.Paragraph:TextInputStyle.Short).setMaxLength(field.max).setRequired(true)),row(new TextInputBuilder().setCustomId('reason').setLabel('Reason for remote change').setStyle(TextInputStyle.Paragraph).setMaxLength(200).setRequired(true)));
 return await i.showModal(m);
 }
 if(i.isModalSubmit()&&action==='apply'){
 if(!s.pending||s.pending.nonce!==challenge)throw Error('Expired or already applied edit.');
 const name=s.pending.name;s.pending=null;s.busy=true;locked=true;
 await i.deferUpdate();requireDev(i);
 const reason=i.fields.getTextInputValue('reason').trim();if(!reason||reason.length>200)throw Error('Enter a reason for the edit.');
 const value=parseSetting(name,i.fields.getTextInputValue('value'));
 await auditTransaction({db,client,isDev,actor:i.user.id,id:s.target,name,value,reason});
 return await i.editReply(await display(token,s,'✅ '+fields[name].label+' updated and audited.'));
 }
 await i.deferUpdate();
 if(action==='close'){sessions.close(token);return await i.editReply(payload('Remote settings panel closed.'));}
 if(action==='audit'){
 const entries=(await q('SELECT actor,field,reason,created FROM developer_settings_audit WHERE guild=$1 ORDER BY id DESC LIMIT 8',[s.target])).rows;
 return await i.editReply(payload('**Remote settings audit • '+s.target+'**\n'+(entries.map(e=>e.field+' • Developer '+e.actor+' • '+new Date(e.created).toISOString()+'\n'+String(e.reason).slice(0,120)).join('\n')||'No remote edits yet.'),[rootButtons(token)]));
 }
 if(action==='section'&&i.isStringSelectMenu()){if(!Object.hasOwn(sections,i.values[0]))throw Error('Invalid section.');s.section=i.values[0];s.pending=null;}
 else if(action!=='refresh')throw Error('Invalid panel action.');
 return await i.editReply(await display(token,s));
 }catch(e){const msg=payload('Unable to complete: '+String(e.message).slice(0,280));if(i.deferred||i.replied)await i.followUp({...msg,flags:MessageFlags.Ephemeral}).catch(()=>{});else await i.reply({...msg,flags:MessageFlags.Ephemeral}).catch(()=>{});}
 finally{if(locked)s.busy=false;}
 });
 return open;
}
