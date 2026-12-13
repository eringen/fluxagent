import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {loadConfig} from '../src/config.mjs';
export async function fixture(t,type='custom') {
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'fluxagent-test-'));
  t.after(()=>fs.rm(root,{recursive:true,force:true}));
  await fs.mkdir(path.join(root,'workspace'));
  const file=path.join(root,'config.json');
  const raw={instance:'https://chat.example.org',botId:'900',allowedUsers:['100','101'],allowedGuilds:['200'],allowedChannels:[],workspace:path.join(root,'workspace'),stateDir:path.join(root,'state'),tokenFile:path.join(root,'token'),lockFile:path.join(root,'workspace.lock'),agent:{type,command:process.execPath,args:type==='custom'?[path.resolve('test/fake-agent.mjs')]:[]}};
  await fs.writeFile(file,JSON.stringify(raw),{mode:0o600});
  await fs.writeFile(raw.tokenFile,'synthetic-bot-token',{mode:0o600});
  return {root,file,raw,config:await loadConfig(file)};
}
let serial=0;
export function message(content='<@900> inspect the project',patch={}) {
  const replies=[];
  return {id:String(++serial),createdTimestamp:Date.now(),guildId:'200',channelId:'300',author:{id:'100',bot:false},content,replies,reply:async value=>{replies.push(value);},...patch};
}
export async function until(predicate,ms=10000) {
  const end=Date.now()+ms;
  while(Date.now()<end){if(await predicate())return;await new Promise(r=>setTimeout(r,20));}
  throw new Error('Condition did not become true.');
}
