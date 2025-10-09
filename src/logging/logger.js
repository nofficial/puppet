'use strict';
const { createLogger, format, transports } = require('winston');
const { PgTransport } = require('./pgTransport');

function buildLogger({ jobId, jobType } = {}) {
  return createLogger({
    level: process.env.LOG_LEVEL || 'info',
    format: format.combine(
      format.errors({ stack: true }),
      format.splat(),
      format.timestamp()
    ),
    defaultMeta: { jobId, jobType },
    transports: [
      // Console transport prints only the raw message to keep SSE log filters stable
      new transports.Console({
        format: format.printf((info) => {
          // If message is an object, stringify; otherwise use as-is
          if (typeof info.message === 'string') return info.message;
          try { return JSON.stringify(info.message); } catch (_) { return String(info.message); }
        })
      }),
      new PgTransport(),
    ],
  });
}

module.exports = { buildLogger };
