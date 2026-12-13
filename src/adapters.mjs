import fs from 'node:fs/promises';
import {constants} from 'node:fs';
import {makePrompt} from './policy.mjs';

export function invocation(config,job,finalFile) {
  const a=config.agent, prompt=makePrompt(job);
  let args=[...a.args], input=prompt;
  if(a.type==='codex') {
    args=['exec','--json','--color','never'];
    if(a.mode==='auto-review') args.push('--approve-for-me'); else args.push('--sandbox',a.mode);
    if(a.model) args.push('--model',a.model);
    if(job.sessionId) args.push('resume',job.sessionId);
    args.push('--output-last-message',finalFile,'-');
  } else if(a.type==='gemini') {
    args=['--output-format','json','--approval-mode',a.mode,'--prompt','Respond to the user request provided on stdin.'];
    if(a.model) args.push('--model',a.model);
    if(job.sessionId) args.push('--resume',job.sessionId);
  } else if(a.type==='agy') {
    args=['--output-format','json','--print-timeout','0'];
    if(a.model) args.push('--model',a.model);
    if(job.sessionId) args.push('--conversation',job.sessionId);
    args.push('--print='+prompt); input='';
  } else input=JSON.stringify({protocol:1,prompt,sessionId:job.sessionId||null,context:job.context});
  return {command:a.command,args,input};
}
export async function finalResult(type,stdout,finalFile,maxResponse) {
  let response, sessionId;
  if(type==='codex') {
    // JSONL can contain reasoning/tool events; inspect only the session ID.
    for(const line of stdout.split('\n')) {
      let event; try {event=JSON.parse(line);} catch {continue;}
      if(event.type==='thread.started') sessionId=event.thread_id;
    }
    const file=await fs.open(finalFile,constants.O_RDONLY|constants.O_NOFOLLOW);
    try {
      const stat=await file.stat();
      if(!stat.isFile() || stat.size>maxResponse*4) throw new Error('Invalid final response file.');
      response=await file.readFile('utf8');
    } finally {await file.close();}
  } else {
    const value=JSON.parse(stdout);
    if(!value || value.error || (type==='agy' && value.status!=='SUCCESS')) throw new Error('Agent did not report success.');
    response=value.response;
    sessionId=type==='agy'?value.conversation_id:type==='gemini'?value.session_id:value.sessionId;
  }
  if(typeof response!=='string' || !response.trim() || response.length>maxResponse) throw new Error('Missing or oversized final response.');
  if(sessionId!==undefined && sessionId!==null && (typeof sessionId!=='string' || !/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,199}$/.test(sessionId))) throw new Error('Invalid agent session ID.');
  return {response:response.trim(),sessionId:sessionId||null};
}
