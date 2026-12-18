const toString = (v: unknown): string =>
  v instanceof Error ? [v.name, v.message, v.stack, v.cause].join("\n") : String(v);

const timestamp = () => new Date().toISOString();

/**
 * Zero-dependency console logger with ISO timestamps and explicit levels.
 * `debug` output is gated behind LOG_DEBUG=1 to keep production logs clean.
 */
export const logger = {
  info: (text: string) => console.log(`[${timestamp()}] INFO: ${text}`),
  error: (err: unknown) => console.error(`[${timestamp()}] ERR: ${toString(err)}`),
  warn: (text: string) => console.warn(`[${timestamp()}] WRN: ${text}`),
  debug: (text: string) => {
    if (process.env.LOG_DEBUG === "1") {
      console.warn(`[${timestamp()}] DBUG: ${text}`);
    }
  },
};
