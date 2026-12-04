// Runs in a worker thread: loads the canvas library and draws cards, so the main server never waits on it.
const { parentPort } = require('worker_threads');
let Cards = null;
try { Cards = require('./cards'); parentPort.postMessage({ ready: true }); }
catch (e) { parentPort.postMessage({ ready: false, error: e.message }); }
parentPort.on('message', async (job) => {
  try {
    if (!Cards) { throw new Error('cards unavailable'); }
    const buf = job.kind === 'box' ? await Cards.boxJpeg(job.st) : job.kind === 'chan' ? await Cards.chanJpeg(job.st) : job.kind === 'picker' ? await Cards.pickerJpeg(job.locked) : job.kind === 'fonts' ? await Cards.fontsJpeg(job.st, job.labels) : await Cards.cardJpeg(job.st);
    parentPort.postMessage({ id: job.id, buf: new Uint8Array(buf) });
  } catch (e) { parentPort.postMessage({ id: job.id, error: e.message }); }
});
