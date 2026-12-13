#!/usr/bin/env node
import {parseArgs} from 'node:util';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import fs from 'node:fs/promises';
import os from 'node:os';
import {spawn,spawnSync} from 'node:child_process';
import {loadConfig,readToken} from './config.mjs';
import {atomicJson} from './state.mjs';

export async function main(args=process.argv.slice(2)) {
  const {values,positionals}=parseArgs({args,allowPositionals:true,options:{config:{type:'string'},name:{type:'string'},workspace:{type:'string'},agent:{type:'string'},output:{type:'string'},help:{type:'boolean'}}});
  const command=positionals[0]||'help';
  if(values.help || command==='help') {
    console.log('FluxAgent 0.1.0\n\ninit --name NAME --workspace PATH [--agent codex|gemini|agy|custom]\ndoctor --config FILE\nstart --config FILE\nservice --config FILE [--name NAME] [--output FILE]\n\nConfiguration and bot tokens stay outside the repository. See README.md.');return;
  }
  if(positionals.length!==1) throw new Error('Unexpected positional argument.');
  if(command==='init') {
    const name=values.name;
    if(!/^[a-z][a-z0-9-]{0,39}$/.test(name||''))throw new Error('Use a lowercase name, e.g. coder.');
    const type=values.agent||'codex';if(!['codex','gemini','agy','custom'].includes(type))throw new Error('Unsupported agent.');
    if(!values.workspace)throw new Error('--workspace is required.');
    const workspace=await fs.realpath(values.workspace);
    const directory=values.output?path.dirname(path.resolve(values.output)):path.join(os.homedir(),'.config/fluxagent',name);
    await fs.mkdir(directory,{recursive:true,mode:0o700});
    const file=values.output?path.resolve(values.output):path.join(directory,'config.json');
    // Exclusive creation preserves an existing bot's config and token.
    const handle=await fs.open(file,'wx',0o600);
    try {await handle.writeFile(JSON.stringify({instance:'https://chat.example.org',botId:'REPLACE_WITH_BOT_ID',allowedUsers:['REPLACE_WITH_YOUR_USER_ID'],allowedGuilds:['REPLACE_WITH_COMMUNITY_ID'],allowedChannels:[],workspace,stateDir:path.join(os.homedir(),'.local/state/fluxagent',name),tokenFile:path.join(directory,'bot-token'),agent:{type,...(type==='custom'?{command:'/absolute/path/to/adapter',args:[]}: {})},gitPull:false},null,2)+'\n');}finally{await handle.close();}
    console.log(`Created ${file}\nEdit the instance and IDs. Save the bot token separately as ${directory}/bot-token with mode 600. Then run doctor.`);return;
  }
  if(!values.config)throw new Error('--config is required.');
  const config=await loadConfig(values.config);
  if(command==='start') {
    await readToken(config);
    await fs.mkdir(config.stateDir,{recursive:true,mode:0o700});
    const wrapper=fileURLToPath(new URL('../scripts/locked-run.py',import.meta.url));
    const server=fileURLToPath(new URL('./index.mjs',import.meta.url));
    const child=spawn('python3',[wrapper,'--try',path.join(config.stateDir,'bridge.lock'),process.execPath,server,path.resolve(values.config)],{detached:true,stdio:'inherit'});
    const stop=()=>{try{process.kill(-child.pid,'SIGTERM');}catch{}};
    process.once('SIGTERM',stop);process.once('SIGINT',stop);
    process.exitCode=await new Promise((resolve,reject)=>{child.once('error',reject);child.once('close',code=>resolve(code??1));});
    process.removeListener('SIGTERM',stop);process.removeListener('SIGINT',stop);return;
  }
  if(command==='doctor') {
    const python=spawnSync('python3',['-c','import fcntl'],{stdio:'ignore'});if(python.status!==0)throw new Error('Python 3 with Unix fcntl support is required.');
    const executable=config.agent.command;
    const candidates=executable.includes(path.sep)?[executable]:(process.env.PATH||'').split(path.delimiter).map(dir=>path.join(dir,executable));
    let found=false;for(const file of candidates){try{await fs.access(file,fs.constants.X_OK);if((await fs.stat(file)).isFile()){found=true;break;}}catch{}}
    if(!found)throw new Error('Configured agent executable was not found on PATH.');
    await readToken(config);
    await fs.mkdir(config.stateDir,{recursive:true,mode:0o700});
    const probe=path.join(config.stateDir,`.doctor-${process.pid}.json`);await atomicJson(probe,{ok:true});await fs.rm(probe);
    console.log('Configuration, private token, Python, executable, and state storage passed. No network request or agent turn was run. Authenticate the CLI separately before starting.');return;
  }
  if(command==='service') {
    const name=values.name||'bot';if(!/^[a-z][a-z0-9-]{0,39}$/.test(name))throw new Error('Invalid service name.');
    const quote=value=>'"'+value.replaceAll('\\','\\\\').replaceAll('"','\\"').replaceAll('%','%%').replaceAll('$','$$').replaceAll('\n','\\n')+'"';
    const cli=fileURLToPath(import.meta.url),repo=path.dirname(path.dirname(cli));
    const unit=`[Unit]\nDescription=FluxAgent ${name}\nAfter=network-online.target\nWants=network-online.target\n\n[Service]\nType=simple\nWorkingDirectory=${repo.replaceAll('%','%%').replaceAll(' ',String.fromCharCode(92)+'x20')}\nExecStart=${quote(process.execPath)} ${quote(cli)} start --config ${quote(path.resolve(values.config))}\nEnvironment=${quote('PATH='+(process.env.PATH||'/usr/local/bin:/usr/bin:/bin'))}\nRestart=on-failure\nRestartSec=5\nKillMode=control-group\nTimeoutStopSec=15\nUMask=0077\nNoNewPrivileges=yes\n\n[Install]\nWantedBy=default.target\n`;
    if(values.output){await fs.writeFile(values.output,unit,{flag:'wx',mode:0o600});console.log('Service file written. Review it before installing; no service was started.');}else process.stdout.write(unit);
    return;
  }
  throw new Error('Unknown command. Use --help.');
}
if(process.argv[1] && (await fs.realpath(process.argv[1]).catch(()=>null))===fileURLToPath(import.meta.url)) {
  main().catch(error=>{console.error(error.code==='EEXIST'?'File already exists; preserved without changes.':error instanceof SyntaxError?'Configuration must be valid JSON.':error.message);process.exitCode=1;});
}
