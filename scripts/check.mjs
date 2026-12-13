import {execFileSync} from 'node:child_process';
import fs from 'node:fs/promises';
for(const dir of ['src','scripts','test','examples']) {
  for(const file of await fs.readdir(dir)) if(file.endsWith('.mjs')) execFileSync(process.execPath,['--check',`${dir}/${file}`],{stdio:'inherit'});
}
execFileSync('python3',['-c','import ast,pathlib; ast.parse(pathlib.Path("scripts/locked-run.py").read_text())'],{stdio:'inherit'});
console.log('JavaScript and Python syntax passed.');
