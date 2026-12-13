import {spawn,execFileSync} from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {invocation,finalResult} from './adapters.mjs';
import {workerEnvironment} from './config.mjs';

let temp;
try {
  let incoming='';
  for await(const part of process.stdin) { incoming+=part; if(incoming.length>1000000) throw new Error(); }
  const {config,job}=JSON.parse(incoming);
  if(config.gitPull) {
    const git=(...args)=>execFileSync('git',['-c','core.hooksPath=/dev/null',...args],{cwd:config.workspace,env:workerEnvironment(),encoding:'utf8',timeout:30000,maxBuffer:1<<20,stdio:['ignore','pipe','pipe']}).trim();
    if(git('status','--porcelain')) throw new Error();
    git('pull','--ff-only','--no-rebase','--no-recurse-submodules');
  }
  temp=await fs.mkdtemp(path.join(os.tmpdir(),'fluxagent-'));
  const finalFile=path.join(temp,'final.txt');
  const spec=invocation(config,job,finalFile);
  const child=spawn(spec.command,spec.args,{cwd:config.workspace,env:workerEnvironment(),stdio:['pipe','pipe','pipe']});
  const parts=[]; let overflow=false,bytes=0;
  child.stdout.on('data',part=>{
    bytes+=part.length;
    if(bytes>config.limits.maxOutput) {overflow=true;process.kill(-process.ppid,'SIGTERM');return;}
    parts.push(part);
  });
  // Never publish stderr or intermediate model events, including on errors.
  child.stderr.resume();
  child.stdin.on('error',()=>{}); child.stdin.end(spec.input);
  const code=await new Promise((resolve,reject)=>{child.once('error',reject);child.once('close',resolve);});
  if(code!==0 || overflow) throw new Error();
  const result=await finalResult(config.agent.type,Buffer.concat(parts).toString('utf8'),finalFile,config.limits.maxResponse);
  process.stdout.write(JSON.stringify(result));
} catch {
  process.stderr.write('Agent failed. Check CLI login, permissions, workspace state, and output format locally. Use !new for an expired session.');
  process.exitCode=1;
} finally { if(temp) await fs.rm(temp,{recursive:true,force:true}); }
