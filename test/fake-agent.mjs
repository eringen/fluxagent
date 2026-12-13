import fs from 'node:fs/promises';
const args=process.argv.slice(2),mode=args[0]||'json';
let input='';for await(const part of process.stdin)input+=part;
if(mode==='hold') {
  await fs.writeFile(args[1],String(process.pid));
  process.on('SIGTERM',()=>{});
  setInterval(()=>void fs.appendFile(args[1]+'.heartbeat','x'),30);
} else if(mode==='overflow') {
  process.stdout.write('x'.repeat(3<<20));
} else if(mode==='malformed') {
  process.stdout.write('raw reasoning fixture; never publish');
  process.stderr.write('raw secret-like diagnostic fixture; never publish');
} else {
  const at=args.indexOf('--output-last-message');
  const response='Verified final answer ✅';
  if(at>=0) {
    process.stdout.write(JSON.stringify({type:'thread.started',thread_id:'session-fixture'})+'\n');
    process.stdout.write(JSON.stringify({type:'reasoning',text:'intermediate fixture; never publish'})+'\n');
    await fs.writeFile(args[at+1],response);
  } else {
    const payload=mode==='json'?JSON.parse(input):{};
    if(mode==='json' && payload.protocol!==1)process.exit(1);
    const forbidden=Object.keys(process.env).filter(key=>/^FLUX(ER|AGENT)_/.test(key));
    if(forbidden.length) process.exit(2);
    if(mode==='record') await fs.writeFile(args[1],String(Date.now()));
    process.stdout.write(JSON.stringify({response,sessionId:payload.sessionId||'session-fixture',session_id:'gemini-session',conversation_id:'agy-session',status:'SUCCESS'}));
  }
}
