// Where the server's one core goes. Two parts:
//  - once a minute: how long the event loop froze (p50/p99/max), how much of the minute went to memory clean-up
//    (garbage collection) and its longest pause, the heap size and the CPU used by the whole process;
//  - /prof <seconds> (admins): a CPU profile of the running server for a few seconds, summed by function,
//    so the evening slowness can be pinned to the code that causes it instead of guessed.
// Both are cheap: the loop and GC numbers come from Node's own counters, and the profiler samples only while asked.
const { monitorEventLoopDelay, PerformanceObserver, constants } = require('perf_hooks');
const inspector = require('inspector');
const path = require('path');

// Node's histogram counts the timer's own 10 ms period in every reading, so it is taken off below
const RES = 10, loop = monitorEventLoopDelay({ resolution: RES });
loop.enable();

const gc = { ms: 0, n: 0, worst: 0, major: 0 };
try {
  const obs = new PerformanceObserver((list) => {
    for (const e of list.getEntries()) {
      gc.ms += e.duration; gc.n++;
      if (e.duration > gc.worst) { gc.worst = e.duration; }
      const kind = e.detail ? e.detail.kind : e.kind;
      if (kind === constants.NODE_PERFORMANCE_GC_MAJOR) { gc.major++; }
    }
  });
  obs.observe({ entryTypes: ['gc'] });
} catch (e) { console.warn('[prof] gc observer', e.message); }

let cpuAt = process.cpuUsage(), wallAt = Date.now();
// how busy the main thread itself was (process CPU above also counts the picture-drawing thread and compression)
const { performance } = require('perf_hooks');
let eluAt = performance.eventLoopUtilization();
// how many cores this box really lets us use: the CPU count, and the container's limit if it has one
const os = require('os'), fs = require('fs');
const BOX = (() => {
  let quota = '';
  try { const [max, per] = fs.readFileSync('/sys/fs/cgroup/cpu.max', 'utf8').trim().split(/\s+/); quota = max === 'max' ? 'no limit' : (Number(max) / Number(per)).toFixed(2) + ' cores'; } catch (e) {
    try { const q = Number(fs.readFileSync('/sys/fs/cgroup/cpu/cpu.cfs_quota_us', 'utf8')), per = Number(fs.readFileSync('/sys/fs/cgroup/cpu/cpu.cfs_period_us', 'utf8')); quota = q > 0 ? (q / per).toFixed(2) + ' cores' : 'no limit'; } catch (e2) { quota = '?'; }
  }
  return `box ${os.cpus().length} cpus, limit ${quota}`;
})();
console.log('[core] ' + BOX);
/** One line for the minute's log, then starts counting again. */
function line() {
  const mb = (b) => Math.round(b / 1048576);
  const m = process.memoryUsage(), cpu = process.cpuUsage(cpuAt), wall = Date.now() - wallAt;
  const ms = (ns) => Math.max(0, Math.round(ns / 1e6) - RES);
  const elu = performance.eventLoopUtilization(eluAt); eluAt = performance.eventLoopUtilization();
  const out = `[core] cpu ${Math.round((cpu.user + cpu.system) / 1000 / wall * 100)}% of one core · main thread busy ${Math.round(elu.utilization * 100)}% · loop froze p50 ${ms(loop.percentile(50))}ms p99 ${ms(loop.percentile(99))}ms max ${ms(loop.max)}ms`
    + ` · memory clean-up ${Math.round(gc.ms)}ms in ${gc.n} runs (${gc.major} big, longest ${Math.round(gc.worst)}ms)`
    + ` · heap ${mb(m.heapUsed)}/${mb(m.heapTotal)} MB · outside heap ${mb(m.external)} MB · total ${mb(m.rss)} MB`;
  loop.reset(); Object.assign(gc, { ms: 0, n: 0, worst: 0, major: 0 });
  cpuAt = process.cpuUsage(); wallAt = Date.now();
  return out;
}

let busy = false;
/** Samples the CPU for `sec` seconds and returns the functions with the most time of their own. */
function profile(sec) {
  if (busy) { return Promise.reject(new Error('already profiling')); }
  busy = true;
  const s = new inspector.Session();
  s.connect();
  const post = (m, p) => new Promise((res, rej) => s.post(m, p || {}, (e, r) => (e ? rej(e) : res(r))));
  return post('Profiler.enable')
    .then(() => post('Profiler.setSamplingInterval', { interval: 1000 }))
    .then(() => post('Profiler.start'))
    .then(() => new Promise((r) => setTimeout(r, sec * 1000)))
    .then(() => post('Profiler.stop'))
    .then(({ profile: p }) => summarize(p))
    .finally(() => { s.disconnect(); busy = false; });
}

const ROOT = path.join(__dirname, '..');
function summarize(p) {
  const byId = new Map(p.nodes.map((n) => [n.id, n]));
  const parent = new Map();
  for (const n of p.nodes) { for (const c of n.children || []) { parent.set(c, n.id); } }
  // the nearest of our own functions on the stack: what part of Archa asked for the work, library time included
  const ours = new Map();
  const ourFrame = (id) => {
    if (ours.has(id)) { return ours.get(id); }
    let k = null;
    for (let x = id; x != null; x = parent.get(x)) {
      const f = byId.get(x).callFrame;
      if (f.url && f.url.includes('/src/')) { k = `${f.functionName || '(anonymous)'} ${f.url.replace('file://', '').replace(ROOT + '/', '')}:${f.lineNumber + 1}`; break; }
    }
    ours.set(id, k); return k;
  };
  const mine = new Map();
  const self = new Map(); // node id → samples
  for (const id of p.samples) { self.set(id, (self.get(id) || 0) + 1); }
  const total = p.samples.length || 1;
  const fn = new Map(); // "name file:line" → samples
  const file = new Map(); // file → samples
  let idle = 0, gcs = 0, prog = 0;
  for (const [id, n] of self) {
    const f = byId.get(id).callFrame;
    if (f.functionName === '(idle)') { idle += n; continue; }
    if (f.functionName === '(garbage collector)') { gcs += n; continue; }
    if (f.functionName === '(program)') { prog += n; continue; }
    const where = f.url ? f.url.replace('file://', '').replace(ROOT + '/', '') : '(native)';
    const k = `${f.functionName || '(anonymous)'} ${where}:${f.lineNumber + 1}`;
    fn.set(k, (fn.get(k) || 0) + n);
    const o = ourFrame(id) || '(not from our code: ' + (where.startsWith('node:') ? 'node internals' : where) + ')';
    mine.set(o, (mine.get(o) || 0) + n);
    const fk = where.startsWith('node_modules/') ? where.split('/').slice(0, 2).join('/') : where.startsWith('node:') ? 'node internals' : where;
    file.set(fk, (file.get(fk) || 0) + n);
  }
  const pc = (n) => (n / total * 100).toFixed(1) + '%';
  const top = (m, k) => [...m].filter((x) => x[1] / total >= 0.001).sort((a, b) => b[1] - a[1]).slice(0, k);
  return {
    seconds: Math.round((p.endTime - p.startTime) / 1e6),
    busy: pc(total - idle), idle: pc(idle), gc: pc(gcs), program: pc(prog),
    ours: top(mine, 15).map(([k, n]) => `${pc(n)}  ${k}`),
    files: top(file, 12).map(([k, n]) => `${pc(n)}  ${k}`),
    functions: top(fn, 25).map(([k, n]) => `${pc(n)}  ${k}`)
  };
}

/** The text for the admin's chat (and the log). */
function report(r) {
  return [`🔬 ${r.seconds}s profile: busy ${r.busy} · idle ${r.idle} · memory clean-up ${r.gc} · other ${r.program}`, '', 'By our code (with what it calls):', ...r.ours, '', 'By file:', ...r.files, '', 'By function (own time):', ...r.functions].join('\n');
}

module.exports = { line, profile, report };
