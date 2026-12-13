import {Client,Events} from '@fluxerjs/core';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import fs from 'node:fs/promises';
import {loadConfig,readToken} from './config.mjs';
import {State} from './state.mjs';
import {Bridge} from './bridge.mjs';

export async function start(file) {
  const startedAt=Date.now(),config=await loadConfig(file),token=await readToken(config);
  await fs.mkdir(config.stateDir,{recursive:true,mode:0o700});
  const state=new State(path.join(config.stateDir,'sessions.json'));await state.load();
  const bridge=new Bridge(config,state,{token,startedAt});
  const client=await Client.fromDiscovery(config.instance,{waitForGuilds:true,defaultAllowedMentions:{parse:[],repliedUser:false},presence:{status:'online',afk:false}});
  let verified=false,closing=false;
  const stop=async()=>{if(closing)return;closing=true;await bridge.close();await client.destroy();};
  client.on(Events.Ready,()=>{
    if(client.user?.id!==config.botId) {console.error('Bot identity does not match config; shutting down.');process.exitCode=1;void stop();return;}
    verified=true;console.log('FluxAgent connected; waiting for authorized mentions.');
  });
  client.on(Events.MessageCreate,message=>{if(verified)void bridge.handle(message,client.user?.id);});
  client.on(Events.Error,()=>console.error('Fluxer connection error; inspect connectivity and bot configuration.'));
  client.on(Events.ShardError,()=>console.error('Fluxer gateway error; reconnecting when supported.'));
  for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>{void stop();});
  try {await client.login(token);} catch {await stop();throw new Error('Fluxer login failed. Check the instance and bot token.');}
  return {client,bridge,stop};
}

if(process.argv[1] && (await fs.realpath(process.argv[1]).catch(()=>null)) === fileURLToPath(import.meta.url)) {
  start(process.argv[2]).catch(()=>{console.error('Bridge startup failed. Check private configuration, state, CLI setup, and Fluxer connectivity.');process.exitCode=1;});
}
