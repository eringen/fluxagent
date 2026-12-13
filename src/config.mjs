import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {createHash} from 'node:crypto';

const id = /^\d{1,24}$/;
export const defaults = {maxQueued:5, maxPrompt:24000, maxResponse:64000, maxOutput:2097152, progressSeconds:120, timeoutSeconds:0};
const fail = message => { throw new Error(message); };
export async function privateFile(file, maxBytes=65536) {
  const info = await fs.lstat(file);
  if (!info.isFile() || (info.mode & 0o077) || info.size > maxBytes) fail('Configuration and secrets must be regular private files (mode 600).');
  return fs.readFile(file, 'utf8');
}
async function canonicalLocation(value) {
  const tail=[];let current=value;
  for(;;) {
    try {return path.join(await fs.realpath(current),...tail);}
    catch(error) {if(error.code!=='ENOENT')throw error;tail.unshift(path.basename(current));current=path.dirname(current);}
  }
}
export async function loadConfig(file) {
  const config = JSON.parse(await privateFile(file));
  const base = path.dirname(path.resolve(file));
  if (!config || typeof config !== 'object' || Array.isArray(config)) fail('Configuration must be a JSON object.');
  const absolute = value => typeof value === 'string' && value && !value.includes('\0') ? path.resolve(base,value) : fail('A required path is missing.');
  const instance = new URL(config.instance);
  if (instance.protocol !== 'https:' || instance.username || instance.password || instance.search || instance.hash || instance.pathname !== '/') fail('instance must be an HTTPS origin.');
  config.instance = instance.origin;
  for (const key of ['allowedUsers','allowedGuilds','allowedChannels']) {
    config[key] ??= [];
    if (!Array.isArray(config[key]) || config[key].some(value => typeof value !== 'string' || !id.test(value))) fail(`${key} must contain string IDs.`);
  }
  if (!config.allowedUsers.length || !config.allowedGuilds.length || !id.test(config.botId || '') || typeof config.botId !== 'string') fail('botId, allowedUsers, and allowedGuilds are required.');
  config.workspace = await fs.realpath(absolute(config.workspace));
  if (!(await fs.stat(config.workspace)).isDirectory()) fail('workspace must be a directory.');
  config.stateDir = await canonicalLocation(absolute(config.stateDir));
  config.tokenFile = await canonicalLocation(absolute(config.tokenFile));
  const key = createHash('sha256').update(config.workspace).digest('hex').slice(0,24);
  config.lockFile = await canonicalLocation(config.lockFile ? absolute(config.lockFile) : path.join(os.homedir(),'.local/state/fluxagent/locks',key+'.lock'));
  for (const target of [config.stateDir,config.tokenFile,config.lockFile]) {
    const relative = path.relative(config.workspace,target);
    if (!relative || !relative.startsWith('..'+path.sep) && relative !== '..' && !path.isAbsolute(relative)) fail('Keep state, token, and lock files outside the agent workspace.');
  }
  const agent = config.agent;
  if (!agent || !['codex','gemini','agy','custom'].includes(agent.type)) fail('agent.type must be codex, gemini, agy, or custom.');
  agent.command ??= agent.type === 'custom' ? '' : agent.type;
  if (typeof agent.command !== 'string' || !agent.command || /[\r\n\0]/.test(agent.command)) fail('agent.command must name one executable.');
  if (agent.command.includes(path.sep)) agent.command = absolute(agent.command);
  agent.args ??= [];
  if (!Array.isArray(agent.args) || agent.args.some(arg=>typeof arg !== 'string' || arg.includes('\0')) || agent.args.length > 100 || (agent.type !== 'custom' && agent.args.length)) fail('Only custom adapters accept an args array.');
  if (agent.model !== undefined && (typeof agent.model !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,159}$/.test(agent.model))) fail('agent.model is invalid.');
  if (agent.type === 'codex') {
    agent.mode ??= 'read-only';
    if (!['read-only','workspace-write','auto-review'].includes(agent.mode)) fail('Unsupported Codex mode.');
  } else if (agent.type === 'gemini') {
    agent.mode ??= 'plan';
    if (!['plan','default','auto_edit'].includes(agent.mode)) fail('Unsupported Gemini approval mode.');
  }
  config.gitPull ??= false;
  if (typeof config.gitPull !== 'boolean') fail('gitPull must be boolean.');
  config.limits = {...defaults,...config.limits};
  const ranges={maxQueued:[1,50],maxPrompt:[100,100000],maxResponse:[100,1000000],maxOutput:[1024,16777216],progressSeconds:[10,3600],timeoutSeconds:[0,86400]};
  for (const [key,[min,max]] of Object.entries(ranges)) if (!Number.isInteger(config.limits[key]) || config.limits[key]<min || config.limits[key]>max) fail(`Invalid limit: ${key}`);
  config.fingerprint = createHash('sha256').update(JSON.stringify({workspace:config.workspace,botId:config.botId,agent})).digest('hex');
  return config;
}
export async function readToken(config) {
  const token = (await privateFile(config.tokenFile,4096)).trim();
  if (!token || /\s/.test(token)) fail('Bot token file is empty or malformed.');
  return token;
}
export function workerEnvironment(source=process.env) {
  return Object.fromEntries(Object.entries(source).filter(([key])=>!/^FLUX(?:ER|AGENT)_/i.test(key) && !['NODE_OPTIONS','NODE_DEBUG'].includes(key)));
}
