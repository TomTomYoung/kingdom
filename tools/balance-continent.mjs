// node tools/balance-continent.mjs --help
import { parseArgs } from 'node:util';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { simulate } from './balance/match.mjs';
import { summarize } from './balance/report.mjs';
import { profiles } from './balance/policies.mjs';

function schedule(args) {
  const list = x => x.split(',');
  const seeds = list(args.seeds).map(Number);
  const limits = list(args.limits).map(Number);
  const sets = list(args.sets);
  const maps = list(args.maps);
  if (seeds.some(s=>!Number.isInteger(s)||s<1||s>999999) ||
      maps.some(m=>!/^(18|24)x[46]$/.test(m)) ||
      sets.some(p=>!profiles.includes(p) && !['mixed','race'].includes(p)) ||
      [seeds,maps,sets].some(a=>new Set(a).size!==a.length)) throw Error('Invalid or duplicate experiment. See --help');
  const experiments = [];
  for (const map of maps) for (const seed of seeds) for (const set of sets) {
    const [radius,n] = map.split('x').map(Number);
    const base = set==='mixed' ? ['city','econ','hunt','last','city','hunt'].slice(0,n)
      : set==='race' ? ['last',...Array(n-1).fill('hunt')] : Array(n).fill(set);
    const rotations = args.rotate && new Set(base).size>1 ? n : 1;
    for (let offset=0; offset<rotations; offset++) {
      const lineup = base.slice(offset).concat(base.slice(0,offset));
      experiments.push({seed,radius,lineup,set,offset,limits});
    }
  }
  return experiments;
}

async function play(job) {
  return {...await simulate(job), set:job.set, offset:job.offset};
}

function parallel(job) {
  return new Promise((resolve,reject)=>{
    const worker = new Worker(new URL(import.meta.url),
      {workerData:job});
    worker.once('message',resolve);
    worker.once('error',reject);
    worker.once('exit',code=>{ if (code) reject(Error('worker exit '+code)); });
  });
}

async function main() {
  const {values} = parseArgs({options:{
    seeds:{type:'string',default:'117'}, maps:{type:'string',default:'18x4,24x6'},
    sets:{type:'string',default:'city,mixed'}, rotate:{type:'boolean'},
    limits:{type:'string',default:'120'}, jobs:{type:'string',default:'1'},
    out:{type:'string'}, help:{type:'boolean'},
  }});
  if (values.help) return console.log([
    'node tools/balance-continent.mjs [options]',
    '--seeds 117,271,503   --maps 18x4,24x6   --limits 60,90,120,150,180',
    '--sets city,econ,hunt,last,switch,mixed,race   --rotate   --jobs 1   --out NEW_DIRECTORY',
    'Default: seed 117, both maps, city and mixed, fixed seats, 120 turns, one job.',
    'See doc/CONTINENT-BALANCE.md for policies and measurement boundaries.',
  ].join('\n'));
  const jobs = Number(values.jobs);
  if (!Number.isInteger(jobs) || jobs<1 || jobs>32) throw Error('--jobs must be 1..32');
  const queue = schedule(values), games = [];
  if (values.out) await mkdir(values.out);
  let next = 0;
  async function consume() {
    while (next<queue.length) {
      const index = next++, job = queue[index];
      const g = games[index] = await (jobs===1 ? play(job) : parallel(job));
      const name = [g.set,g.radius+'x'+g.lineup.length,g.seed,g.offset].join('-');
      if (values.out) await writeFile(join(values.out,name+'.json'),JSON.stringify(g)+'\n');
      const result = g.results[g.limits.at(-1)];
      console.error(name, result.reason, result.turn, result.winnerId??'-', 'forced',g.forced);
    }
  }
  await Promise.all(Array.from({length:Math.min(jobs,queue.length)},consume));
  const report = JSON.stringify(summarize(games),null,2);
  if (values.out) await writeFile(join(values.out,'summary.json'),report+'\n');
  console.log(report);
}

if (isMainThread) await main();
else parentPort.postMessage(await play(workerData));
