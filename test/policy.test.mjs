import test from 'node:test';
import assert from 'node:assert/strict';
import {decide,chunks} from '../src/policy.mjs';
import {message,fixture} from './helpers.mjs';
import {workerEnvironment,loadConfig,readToken} from '../src/config.mjs';
import fs from 'node:fs/promises';

test('all requests and controls require a literal authorized mention',async t=>{
 const {config}=await fixture(t);const start=Date.now()-1000;
 assert.ok(decide(message(),config,'900',start).prompt);
 assert.equal(decide(message('<@!900> !status'),config,'900',start).command,'status');
 for(const patch of [{content:'bot please work'},{content:'!status'},{content:'reply without explicit mention',mentions:{users:new Map([['900',{}]])}},{author:{id:'100',bot:true}},{author:{id:'999'}},{guildId:null},{guildId:'999'},{webhookId:'777'},{createdTimestamp:start-1},{createdTimestamp:NaN}])assert.equal(decide(message(undefined,patch),config,'900',start),null);
 assert.equal(decide(message(),config,'901',start),null);
 config.allowedChannels=['400'];assert.equal(decide(message(),config,'900',start),null);
 config.allowedChannels=[];assert.equal(decide(message('<@900> !arbitrary shell'),config,'900',start).command,'unknown');
});
test('reply chunks preserve Unicode within the limit',()=>{
 const value=('hello ✅🙂 '.repeat(600));const result=chunks(value,100);
 assert.equal(result.join(''),value);assert.ok(result.every(chunk=>chunk.length<=100));
});
test('credentials and unsafe configuration fail closed',async t=>{
 const {file,raw,config}=await fixture(t);
 assert.equal(await readToken(config),'synthetic-bot-token');
 assert.deepEqual(workerEnvironment({PATH:'/bin',FLUXER_BOT_TOKEN:'private',FLUXAGENT_SECRET:'private',NODE_OPTIONS:'preload',GEMINI_API_KEY:'agent credential'}),{PATH:'/bin',GEMINI_API_KEY:'agent credential'});
 for(const update of [{allowedUsers:[]},{instance:'http://chat.example.org'},{agent:{type:'codex',mode:'danger-full-access'}},{botId:'900|.*'},{stateDir:raw.workspace},{limits:{maxQueued:0}}]){
  await fs.writeFile(file,JSON.stringify({...raw,...update}));await assert.rejects(loadConfig(file));
 }
 await fs.writeFile(file,JSON.stringify(raw));await fs.chmod(file,0o644);await assert.rejects(loadConfig(file));
});
