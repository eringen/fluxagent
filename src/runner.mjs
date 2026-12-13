import {spawn} from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {workerEnvironment} from './config.mjs';
const wrapper=fileURLToPath(new URL('../scripts/locked-run.py',import.meta.url));
const worker=fileURLToPath(new URL('./worker.mjs',import.meta.url));

export async function runJob(config,job,signal) {
  await fs.mkdir(path.dirname(config.lockFile),{recursive:true,mode:0o700});
  if(signal?.aborted) throw new Error('Turn canceled.');
  return new Promise((resolve,reject)=>{
    const child=spawn('python3',[wrapper,config.lockFile,process.execPath,worker],{cwd:config.workspace,env:workerEnvironment(),detached:true,stdio:['pipe','pipe','pipe']});
    const parts=[]; let bytes=0,overflow=false,timedOut=false,killTimer;
    const kill=signal=>{try {process.kill(-child.pid,signal);} catch {}};
    const abort=()=>{kill('SIGTERM');killTimer??=setTimeout(()=>kill('SIGKILL'),5000);};
    signal?.addEventListener('abort',abort,{once:true});
    if(signal?.aborted) abort();
    const timeout=config.limits.timeoutSeconds?setTimeout(()=>{timedOut=true;abort();},config.limits.timeoutSeconds*1000):null;
    child.stdout.on('data',part=>{
      bytes+=part.length;
      if(bytes>config.limits.maxResponse*6+4096) {overflow=true;abort();return;}
      parts.push(part);
    });
    child.stderr.resume();
    child.stdin.on('error',()=>{});
    // Do not pass token files, allowlists, state paths, or gateway credentials.
    child.stdin.end(JSON.stringify({config:{workspace:config.workspace,agent:config.agent,gitPull:config.gitPull,limits:config.limits},job}));
    const cleanup=()=>{clearTimeout(killTimer);clearTimeout(timeout);signal?.removeEventListener('abort',abort);};
    child.once('error',()=>{cleanup();reject(new Error('Worker could not start. Check Python 3 and CLI installation.'));});
    child.once('close',code=>{
      cleanup();
      if(signal?.aborted) return reject(new Error('Turn canceled.'));
      if(timedOut) return reject(new Error('Turn reached the configured time limit.'));
      if(code!==0 || overflow) return reject(new Error('Agent failed. Check CLI login, permissions, workspace state, and output format locally. Use !new for an expired session.'));
      try { const result=JSON.parse(Buffer.concat(parts).toString('utf8')); if(typeof result.response!=='string') throw new Error();resolve(result); }
      catch {reject(new Error('Worker returned an invalid final response.'));}
    });
  });
}
