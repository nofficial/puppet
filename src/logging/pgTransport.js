'use strict';
const Transport = require('winston-transport');
const { pool } = require('../db/client');
const { ensureLogsTable } = require('../db/ensureLogsTable');

class PgTransport extends Transport {
  constructor(opts = {}) {
    super(opts);
    this.pool = opts.pool || pool;
    this._ensured = false;
  }

  async _ensure() {
    if (this._ensured) return;
    try { await ensureLogsTable(); this._ensured = true; } catch (_) {}
  }

  async log(info, callback) {
    setImmediate(() => this.emit('logged', info));
    try {
      await this._ensure();
      const { level, jobId, jobType, ...rest } = info;
      let rawMessage = '';
      // Winston ensures message is a string; but guard just in case
      if (typeof info.message === 'string') rawMessage = info.message;
      else {
        try { rawMessage = JSON.stringify(info.message); } catch (_) { rawMessage = String(info.message); }
      }
      let parsed = null;
      try { parsed = JSON.parse(rawMessage); } catch (_) {}
      const meta = parsed ? { ...rest, ...parsed } : (Object.keys(rest).length ? rest : null);
      await this.pool.query(
        'INSERT INTO job_logs (job_id, job_type, level, message, meta) VALUES ($1, $2, $3, $4, $5)',
        [jobId || null, jobType || null, level, rawMessage, meta]
      );
    } catch (e) {
      // If DB insert fails, we do not crash; console will still have logs via console transport
      // eslint-disable-next-line no-console
      console.warn('[logs] insert failed:', e && (e.message || e));
    }
    if (callback) callback();
  }
}

module.exports = { PgTransport };
