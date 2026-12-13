import fs from 'node:fs/promises';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {privateFile} from './config.mjs';
export async function atomicJson(file,value) {
  await fs.mkdir(path.dirname(file),{recursive:true,mode:0o700});
  const temp=file+'.'+randomUUID()+'.tmp';
  try {
    const handle=await fs.open(temp,'wx',0o600);
    try { await handle.writeFile(JSON.stringify(value,null,2)+'\n'); await handle.sync(); } finally { await handle.close(); }
    await fs.rename(temp,file);
  } finally { await fs.rm(temp,{force:true}); }
}
export class State {
  constructor(file) { this.file=file; this.data={version:1,seen:[],sessions:{}}; this.writes=Promise.resolve(); }
  async load() {
    try { this.data=JSON.parse(await privateFile(this.file,2<<20)); } catch(error) { if(error.code!=='ENOENT') throw new Error('State cannot be read. Preserve it and inspect locally before starting.'); }
    if(this.data.version!==1 || !Array.isArray(this.data.seen) || this.data.seen.length>1000 || !this.data.sessions || typeof this.data.sessions!=='object' || Array.isArray(this.data.sessions)) throw new Error('Invalid state format.');
    if(this.data.seen.some(id=>typeof id!=='string' || !/^\d{1,24}$/.test(id)) || Object.keys(this.data.sessions).length>500) throw new Error('Invalid state entries.');
    for(const [key,value] of Object.entries(this.data.sessions)) {
      if(!/^\d{1,24}:\d{1,24}:\d{1,24}$/.test(key) || !value || typeof value.id!=='string' || !/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,199}$/.test(value.id) || !/^[a-f0-9]{64}$/.test(value.fingerprint) || !Number.isFinite(value.updatedAt)) throw new Error('Invalid saved session.');
    }
  }
  save() {
    // Capture a snapshot before awaiting any prior write.
    const copy=structuredClone(this.data);
    this.writes=this.writes.catch(()=>{}).then(()=>atomicJson(this.file,copy));
    return this.writes;
  }
}
