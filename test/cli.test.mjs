import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync,spawnSync} from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fixture} from './helpers.mjs';
const cli=path.resolve('src/cli.mjs');
const run=(...args)=>execFileSync(process.execPath,[cli,...args],{encoding:'utf8'});

test('setup preserves files and doctor and service generation do not connect bots',async t=>{
 const {root,file,config}=await fixture(t);
 const output=path.join(root,'new','bot.json');
 assert.match(run('init','--name','test-bot','--workspace',config.workspace,'--output',output),/Created/);
 const initial=await fs.readFile(output,'utf8');
 const duplicate=spawnSync(process.execPath,[cli,'init','--name','test-bot','--workspace',config.workspace,'--output',output],{encoding:'utf8'});
 assert.equal(duplicate.status,1);assert.equal(await fs.readFile(output,'utf8'),initial);assert.equal((await fs.stat(output)).mode&0o777,0o600);
 assert.match(run('doctor','--config',file),/No network request or agent turn/);
 const unit=path.join(root,'bot.service');run('service','--config',file,'--name','test-bot','--output',unit);
 const text=await fs.readFile(unit,'utf8');assert.match(text,/KillMode=control-group/);assert.match(text,/NoNewPrivileges=yes/);assert.ok(!text.includes('synthetic-bot-token'));
 assert.equal(spawnSync(process.execPath,[cli,'service','--config',file,'--output',unit],{stdio:'ignore'}).status,1);
});

test('server entrypoint runs from repository paths containing spaces',async t=>{
 const {root}=await fixture(t);const repo=path.join(root,'source with spaces');
 await fs.mkdir(repo);await fs.cp(path.resolve('src'),path.join(repo,'src'),{recursive:true});
 await fs.symlink(path.resolve('node_modules'),path.join(repo,'node_modules'));
 const result=spawnSync(process.execPath,[path.join(repo,'src/index.mjs'),path.join(root,'missing-config.json')],{encoding:'utf8'});
 assert.equal(result.status,1);assert.match(result.stderr,/Bridge startup failed/);
});
