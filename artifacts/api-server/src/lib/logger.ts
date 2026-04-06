import pino from "pino";

// Use synchronous output — no worker threads, works in any environment
// including Pterodactyl, Docker, or any single-file deployment.
// In dev, pipe output through pino-pretty manually:
//   pnpm run dev | pnpm exec pino-pretty
export const logger = pino({
  level: process.env.LOG_LEVEL ?? "info",
  redact: [
    "req.headers.authorization",
    "req.headers.cookie",
    "res.headers['set-cookie']",
  ],
});
