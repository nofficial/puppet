'use strict';
require('dotenv').config();
const cron = require('node-cron');
const { spawn } = require('child_process');

function runNodeScript(scriptPath, name, onDone) {
  console.log(`[scheduler] Starting ${name} -> ${scriptPath}`);
  const child = spawn(process.execPath, [scriptPath], { stdio: 'inherit' });
  child.on('close', (code) => {
    console.log(`[scheduler] ${name} exited with code ${code}`);
    if (onDone) onDone(code);
  });
  child.on('error', (err) => {
    console.error(`[scheduler] ${name} failed to start:`, err && (err.stack || err.message || err));
    if (onDone) onDone(1);
  });
}

let runningExtract = false;
let runningDownload = false;

// Run extractor at the top of every hour
cron.schedule('0 * * * *', () => {
  if (runningExtract) {
    console.log('[scheduler] Extract already running, skipping this tick.');
    return;
  }
  runningExtract = true;
  runNodeScript(require('path').resolve(__dirname, 'extractLinks.js'), 'extract', () => { runningExtract = false; });
}, { timezone: process.env.TZ || 'UTC' });

// Run download worker 10 minutes after every hour
cron.schedule('10 * * * *', () => {
  if (runningDownload) {
    console.log('[scheduler] Download worker already running, skipping this tick.');
    return;
  }
  runningDownload = true;
  runNodeScript(require('path').resolve(__dirname, 'workers/downloadWorker.js'), 'downloadWorker', () => { runningDownload = false; });
}, { timezone: process.env.TZ || 'UTC' });

console.log('[scheduler] Cron jobs scheduled:');
console.log('- Extract: 0 * * * *');
console.log('- Download: 10 * * * *');
