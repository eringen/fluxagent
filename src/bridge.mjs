import {decide,conversationKey,chunks} from './policy.mjs';
import {runJob} from './runner.mjs';

const help='Mention this bot with a request. Controls: !status, !settings, !new (or !reset), !cancel, !help. Every control also requires an explicit mention. Sessions and cancellation are scoped to you in this channel.';
export class Bridge {
  constructor(config,state,{runner=runJob,token='',startedAt=Date.now(),log=console.log}={}) {
    Object.assign(this,{config,state,runner,token,startedAt,log});
    this.queue=[]; this.active=null; this.incoming=Promise.resolve(); this.pumping=null; this.stopping=false; this.faulted=false;
  }
  async reply(message,text) {
    const safe=this.token?text.replaceAll(this.token,'[REDACTED]'):text;
    for(const content of chunks(safe)) await message.reply({content,allowedMentions:{parse:[],repliedUser:false}});
  }
  handle(message,botId) {
    const accepted=decide(message,this.config,botId,this.startedAt);
    if(!accepted || this.stopping) return Promise.resolve();
    // Serialize admission and controls; executing jobs never block this chain.
    this.incoming=this.incoming.catch(()=>{}).then(()=>this.accept(message,accepted)).catch(()=>{this.log('Message handling failed; no raw event or error was logged.');return this.reply(message,'Request could not be accepted. Check bridge state storage and permissions locally.').catch(()=>{});});
    return this.incoming;
  }
  async persist() {
    try {await this.state.save();} catch {this.faulted=true;throw new Error('State storage failed. Jobs are paused until the operator repairs it and restarts the bridge.');}
  }
  async accept(message,decision) {
    if(this.stopping) return;
    if(this.faulted) return this.reply(message,'State storage is unavailable; no new work can start. Contact the operator.');
    if(this.state.data.seen.includes(message.id)) return;
    this.state.data.seen.push(message.id);this.state.data.seen=this.state.data.seen.slice(-1000);
    await this.persist(); // Durable acceptance before any agent execution.
    const key=conversationKey(message);
    const command=decision.command;
    if(command) {
      if(command==='help' || command==='unknown') return this.reply(message,help);
      if(command==='too-long') return this.reply(message,`Request exceeds ${this.config.limits.maxPrompt} characters. Please shorten it.`);
      if(command==='status') return this.reply(message,`${this.active?.key===key?'Your turn is running or waiting for the workspace lock.':'No active turn for you in this channel.'} ${this.queue.filter(j=>j.key===key).length} of your turns queued; ${this.queue.length} queued in total.`);
      if(command==='settings') return this.reply(message,`Agent: ${this.config.agent.type}. Model: ${this.config.agent.model||'CLI default'}. Mode: ${this.config.agent.mode||'CLI policy'}. Git pull: ${this.config.gitPull?'enabled':'disabled'}. Change these in the operator config and restart.`);
      if(command==='cancel') {
        const canceled=this.queue.filter(j=>j.key===key);
        this.queue=this.queue.filter(j=>j.key!==key);
        for(const job of canceled) await job.stopProgress();
        if(this.active?.key===key) this.active.controller.abort();
        return this.reply(message,`Canceled ${canceled.length} queued turn(s). ${this.active?.key===key?'Active turn cancellation requested.':'No matching active turn.'}`);
      }
      if(command==='new' || command==='reset') {
        if(this.active?.key===key || this.queue.some(j=>j.key===key)) return this.reply(message,'Finish or cancel your turns in this channel before resetting.');
        delete this.state.data.sessions[key];await this.persist();
        return this.reply(message,'Your next mention in this channel will start a new session.');
      }
      return;
    }
    if(this.queue.length>=this.config.limits.maxQueued) return this.reply(message,'The queue is full. Please try again after a turn finishes.');
    await this.reply(message,'Request accepted. Waiting for the shared workspace, then starting the agent.');
    const job={key,message,prompt:decision.prompt,controller:new AbortController(),started:Date.now(),phase:'queued'};
    let updates=Promise.resolve();
    const timer=setInterval(()=>{
      const seconds=Math.floor((Date.now()-job.started)/1000);
      updates=updates.then(()=>this.reply(message,`Still ${job.phase==='queued'?'queued':'working or waiting for the workspace lock'} (${seconds}s elapsed). Use !cancel with a mention to stop your turn.`)).catch(()=>{this.log('Progress delivery failed.');});
    },this.config.limits.progressSeconds*1000);
    timer.unref();
    job.stopProgress=async()=>{clearInterval(timer);await updates;};
    this.queue.push(job);this.pump();
  }
  pump() {
    if(this.pumping) return;
    this.pumping=this.drain().finally(()=>{this.pumping=null;if(this.queue.length && !this.stopping && !this.faulted)this.pump();});
  }
  async drain() {
    while(this.queue.length && !this.stopping && !this.faulted) {
      const job=this.queue.shift();this.active=job;job.phase='active';
      try {
        const previous=this.state.data.sessions[job.key];
        const sessionId=previous?.fingerprint===this.config.fingerprint?previous.id:null;
        const result=await this.runner(this.config,{prompt:job.prompt,sessionId,context:{guild:job.message.guildId,channel:job.message.channelId,user:job.message.author.id,message:job.message.id}},job.controller.signal);
        if(job.controller.signal.aborted) throw new Error('Turn canceled.');
        if(result.sessionId) {
          this.state.data.sessions[job.key]={id:result.sessionId,fingerprint:this.config.fingerprint,updatedAt:Date.now()};
          const sessions=Object.entries(this.state.data.sessions).sort((a,b)=>b[1].updatedAt-a[1].updatedAt).slice(0,500);
          this.state.data.sessions=Object.fromEntries(sessions);
          await this.persist();
        }
        await job.stopProgress();
        await this.reply(job.message,result.response);
        this.log(`Completed request ${job.message.id}.`);
      } catch(error) {
        await job.stopProgress();
        // The runner emits fixed errors only; never pass SDK, tool, or agent errors through.
        const text=job.controller.signal.aborted?'Turn canceled.':this.faulted?'State storage failed; jobs are paused. Contact the operator.':'Agent or reply delivery failed. Check CLI login, permissions, output format, and workspace state locally. Use !new if the saved session expired.';
        await this.reply(job.message,text).catch(()=>this.log('Final reply delivery failed.'));
      } finally {await job.stopProgress();this.active=null;}
    }
    if(this.faulted) {
      for(const job of this.queue) {await job.stopProgress();await this.reply(job.message,'Queued turn stopped because state storage failed.').catch(()=>{});}
      this.queue=[];
    }
  }
  async close() {
    this.stopping=true;
    await this.incoming;
    for(const job of this.queue) await job.stopProgress();
    this.queue=[];this.active?.controller.abort();
    await this.pumping;await this.state.writes.catch(()=>{});
  }
}
