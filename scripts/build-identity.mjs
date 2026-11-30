import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
const commit=process.env.GITHUB_SHA||execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
if(!/^[a-f0-9]{40}$/.test(commit))throw Error('Invalid Hub build identity');
fs.writeFileSync('src/build-id.js','export const HUB_BUILD = '+JSON.stringify(commit)+'\n');
fs.writeFileSync('build-info.json',JSON.stringify({product:'liann-hub',buildId:commit,commit,channel:'production',version:'Web · '+commit.slice(0,12),builtAt:new Date().toISOString()})+'\n');

