import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {spawn,execFileSync} from 'node:child_process';
import {runJob} from '../src/runner.mjs';
import {fixture,until} from './helpers.mjs';
const job={prompt:'Inspect the fixture',context:{guild:'200',channel:'300',user:'100',message:'1'}};

test('custom adapter receives JSON and only returns its final envelope',async t=>{
 const {config}=await fixture(t);const result=await runJob(config,job);
 assert.equal(result.response,'Verified final answer ✅');assert.equal(result.sessionId,'session-fixture');
 const malformed=structuredClone(config);malformed.agent.args.push('malformed');
 await assert.rejects(runJob(malformed,job),error=>!error.message.includes('reasoning fixture') && !error.message.includes('diagnostic fixture'));
});
test('built-in adapters extract only the final response and exact session',async t=>{
 const {config,root}=await fixture(t);
 const executable=path.join(root,'fixture-agent');
 await fs.writeFile(executable,`#!${process.execPath}\nawait import(${JSON.stringify(path.resolve('test/fake-agent.mjs'))});\n`,{mode:0o700});
 for(const type of ['codex','gemini','agy']) {
  const c=structuredClone(config);c.agent={type,command:executable,args:[],mode:type==='codex'?'read-only':'plan'};
  const result=await runJob(c,job);assert.equal(result.response,'Verified final answer ✅');
  assert.equal(result.sessionId,type==='codex'?'session-fixture':type==='gemini'?'gemini-session':'agy-session');
 }
});
test('shared lock stays held until cancellation kills the complete process group',async t=>{
 const {config,root}=await fixture(t);const marker=path.join(root,'hold'),second=path.join(root,'second');
 const holding=structuredClone(config);holding.agent.args.push('hold',marker);
 const abort=new AbortController();t.after(()=>abort.abort());
 const first=runJob(holding,job,abort.signal);const rejected=assert.rejects(first,/canceled/);
 await until(async()=>{try{await fs.access(marker);return true;}catch{return false;}});
 const next=structuredClone(config);next.agent.args.push('record',second);
 const following=runJob(next,job);
 await new Promise(r=>setTimeout(r,150));await assert.rejects(fs.access(second));
 const canceled=Date.now();abort.abort();await rejected;await following;
 assert.ok(Number(await fs.readFile(second,'utf8'))-canceled>=1800,'next worker started before cancellation completed');
 const before=(await fs.readFile(marker+'.heartbeat')).length;await new Promise(r=>setTimeout(r,120));assert.equal((await fs.readFile(marker+'.heartbeat')).length,before);
});
test('output limits and failed git pulls cannot leak diagnostics or run work',async t=>{
 const {config}=await fixture(t);const overflow=structuredClone(config);overflow.agent.args.push('overflow');
 await assert.rejects(runJob(overflow,job),/Agent failed/);
 const guarded=structuredClone(config);guarded.gitPull=true;
 execFileSync('git',['init','-q',config.workspace]);await fs.writeFile(path.join(config.workspace,'draft.md'),'keep this');
 await assert.rejects(runJob(guarded,job),/Agent failed/);
 assert.equal(await fs.readFile(path.join(config.workspace,'draft.md'),'utf8'),'keep this');
});
test('lock launcher refuses duplicate bridge instances without waiting',async t=>{
 const {root}=await fixture(t);const file=path.join(root,'instance.lock'),script=path.resolve('scripts/locked-run.py');
 const first=spawn('python3',[script,'--try',file,process.execPath,'-e','console.log("ready");setInterval(()=>{},1000)'],{detached:true,stdio:['ignore','pipe','ignore']});
 const closed=new Promise(resolve=>first.once('close',resolve));
 t.after(async()=>{try{process.kill(-first.pid,'SIGTERM');}catch{}await closed;});
 await new Promise((resolve,reject)=>{first.stdout.once('data',resolve);first.once('error',reject);});
 const second=spawn('python3',[script,'--try',file,process.execPath,'-e','process.exit(0)'],{detached:true,stdio:'ignore'});
 assert.equal(await new Promise(resolve=>second.once('close',resolve)),73);
});

test('opt-in Git pull advances clean work and preserves divergent local commits',async t=>{
 const {config,root}=await fixture(t);const writer=path.join(root,'writer'),origin=path.join(root,'origin.git');await fs.mkdir(writer);
 const git=(cwd,...args)=>execFileSync('git',['-C',cwd,...args],{encoding:'utf8',stdio:'pipe'}).trim();
 git(writer,'init','-q','-b','main');
 const identity=dir=>{git(dir,'config','user.name','Fixture');git(dir,'config','user.email','fixture@example.invalid');git(dir,'config','commit.gpgsign','false');};
 identity(writer);await fs.writeFile(path.join(writer,'task.md'),'initial');git(writer,'add','.');git(writer,'commit','-qm','initial fixture');
 git(root,'clone','--bare',writer,origin);git(writer,'remote','add','origin',origin);
 git(root,'clone',origin,config.workspace);identity(config.workspace);
 await fs.writeFile(path.join(writer,'task.md'),'published');git(writer,'add','.');git(writer,'commit','-qm','published fixture');git(writer,'push','origin','main');
 config.gitPull=true;await runJob(config,job);assert.equal(await fs.readFile(path.join(config.workspace,'task.md'),'utf8'),'published');
 await fs.writeFile(path.join(config.workspace,'local.md'),'preserve');git(config.workspace,'add','.');git(config.workspace,'commit','-qm','local fixture');const before=git(config.workspace,'rev-parse','HEAD');
 await fs.writeFile(path.join(writer,'other.md'),'remote');git(writer,'add','.');git(writer,'commit','-qm','remote fixture');git(writer,'push','origin','main');
 await assert.rejects(runJob(config,job),/Agent failed/);assert.equal(git(config.workspace,'rev-parse','HEAD'),before);assert.equal(await fs.readFile(path.join(config.workspace,'local.md'),'utf8'),'preserve');
});
