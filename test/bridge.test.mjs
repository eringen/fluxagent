import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {Bridge} from '../src/bridge.mjs';
import {State} from '../src/state.mjs';
import {fixture,message,until} from './helpers.mjs';

test('admission, sessions, duplicates, cancellation and reset are isolated by user/channel',async t=>{
 const {config,root}=await fixture(t);const state=new State(path.join(root,'state.json'));await state.load();
 const calls=[],pending=[];
 const runner=async(_config,job,signal)=>{calls.push(job);return new Promise((resolve,reject)=>{pending.push(()=>resolve({response:'Final synthetic-bot-token answer',sessionId:'session-'+job.context.user}));signal.addEventListener('abort',()=>reject(new Error('aborted')),{once:true});});};
 const bridge=new Bridge(config,state,{runner,token:'synthetic-bot-token',startedAt:0,log:()=>{}});t.after(()=>bridge.close());
 const a=message();await Promise.all([bridge.handle(a,'900'),bridge.handle(a,'900')]);await until(()=>calls.length===1);
 const queued=message();await bridge.handle(queued,'900');
 await bridge.handle(message('<@900> !cancel',{author:{id:'101',bot:false}}),'900');assert.equal(bridge.active.controller.signal.aborted,false);
 pending.shift()();await until(()=>calls.length===2);assert.equal(calls[1].sessionId,'session-100');
 pending.shift()();await until(()=>!bridge.pumping);
 assert.ok(a.replies.some(r=>r.content.includes('[REDACTED]')));assert.ok(a.replies.every(r=>r.allowedMentions.parse.length===0 && r.allowedMentions.repliedUser===false));
 const b=message(undefined,{author:{id:'101',bot:false}});await bridge.handle(b,'900');await until(()=>calls.length===3);assert.equal(calls[2].sessionId,null);
 await bridge.handle(message('<@900> !cancel',{author:{id:'101',bot:false}}),'900');await until(()=>!bridge.pumping);
 await bridge.handle(message('<@900> !new'),'900');assert.equal(state.data.sessions['200:300:100'],undefined);
 const reloaded=new State(state.file);await reloaded.load();assert.ok(reloaded.data.seen.includes(a.id));
});
test('failed state persistence prevents execution and reports a fixed error',async t=>{
 const {config}=await fixture(t);let runs=0;
 const state={data:{seen:[],sessions:{}},save:async()=>{throw new Error('private storage detail');},writes:Promise.resolve()};
 const bridge=new Bridge(config,state,{runner:async()=>{runs++;},startedAt:0,log:()=>{}});
 const m=message();await bridge.handle(m,'900');assert.equal(runs,0);assert.ok(m.replies.some(r=>r.content.includes('could not be accepted')));assert.ok(m.replies.every(r=>!r.content.includes('private storage detail')));await bridge.close();
});

test('queue bounds, safe progress and queued cancellation stay responsive',async t=>{
 const {config,root}=await fixture(t);config.limits.maxQueued=1;config.limits.progressSeconds=0.01;
 const state=new State(path.join(root,'state.json'));await state.load();let runs=0;
 const bridge=new Bridge(config,state,{startedAt:0,log:()=>{},runner:async(_config,_job,signal)=>{runs++;return new Promise((_resolve,reject)=>signal.addEventListener('abort',()=>reject(new Error('aborted')),{once:true}));}});
 t.after(()=>bridge.close());
 const first=message(),second=message(),third=message();
 await bridge.handle(first,'900');await until(()=>runs===1);
 await bridge.handle(second,'900');await bridge.handle(third,'900');
 assert.ok(third.replies.some(r=>r.content.includes('queue is full')));
 await until(()=>first.replies.some(r=>r.content.startsWith('Still ')));
 const reset=message('<@900> !new');await bridge.handle(reset,'900');assert.ok(reset.replies.some(r=>r.content.includes('Finish or cancel')));
 const cancel=message('<@900> !cancel');await bridge.handle(cancel,'900');await until(()=>!bridge.pumping);
 assert.equal(runs,1);assert.equal(bridge.queue.length,0);assert.ok(cancel.replies.some(r=>r.content.includes('Canceled 1 queued')));
 const count=first.replies.length;await new Promise(r=>setTimeout(r,35));assert.equal(first.replies.length,count);
});
