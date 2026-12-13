export function decide(message, config, botId, startedAt) {
  if (botId !== config.botId || !message.id || message.author?.bot || message.webhookId ||
      !config.allowedUsers.includes(message.author?.id) || !config.allowedGuilds.includes(message.guildId) ||
      config.allowedChannels.length && !config.allowedChannels.includes(message.channelId)) return null;
  // Only new gateway messages are accepted; reconnects/restarts do not replay history.
  if (!Number.isFinite(message.createdTimestamp) || message.createdTimestamp < startedAt || message.createdTimestamp > Date.now()+60000) return null;
  const mention = new RegExp(`<@!?${botId}>`,'g');
  if (typeof message.content !== 'string' || !mention.test(message.content)) return null;
  const prompt = message.content.replace(mention,'').trim();
  if (prompt.length > config.limits.maxPrompt) return {command:'too-long'};
  if (!prompt) return {command:'help'};
  if (prompt.startsWith('!')) {
    const command = prompt.slice(1).toLowerCase();
    return {command: ['help','status','new','reset','cancel','settings'].includes(command) ? command : 'unknown'};
  }
  return {prompt};
}
export function conversationKey(message) { return `${message.guildId}:${message.channelId}:${message.author.id}`; }
export function chunks(text, size=1900) {
  const result=[];
  while (text.length) {
    let end=Math.min(text.length,size);
    if (end<text.length && /[\uD800-\uDBFF]/.test(text[end-1])) end--;
    const newline=text.lastIndexOf('\n',end);
    if(end<text.length && newline>size/2) end=newline+1;
    result.push(text.slice(0,end)); text=text.slice(end);
  }
  return result;
}
export function makePrompt(job) {
  return `You are a CLI agent responding to an explicitly authorized Fluxer mention.
Follow the workspace's instructions and the user's requested scope. This turn holds
a shared workspace lock. Do not start another agent or send other chat messages
unless the user asks. Do not reveal credentials, private reasoning, or raw tool logs.
Your final response will be posted to the originating channel. Report concrete
approval or authentication blockers; do not bypass them. Git commits, pushes,
deployments, and other actions require the user's request or workspace authorization.
Conversation metadata: ${JSON.stringify(job.context)}
Current user request:
${job.prompt}`;
}
