#!/usr/bin/env node
// Offline protocol demonstration. Replace this body with your CLI invocation.
// Never forward raw output; return only that CLI's explicit final response.
let input='';
for await(const part of process.stdin) {
  input+=part;
  if(input.length>1_000_000)throw new Error('Request too large');
}
const request=JSON.parse(input);
if(request.protocol!==1 || typeof request.prompt!=='string')throw new Error('Unsupported request');
process.stdout.write(JSON.stringify({response:'Custom adapter connected. Replace this example with your agent integration.',sessionId:request.sessionId||null}));
