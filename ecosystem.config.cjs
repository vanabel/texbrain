/** PM2: static TeXbrain site (serve-prod-ctan.mjs: CTAN same-origin paths) + optional Git CORS proxy. */
const corsPort = process.env.GIT_CORS_PROXY_PORT || '9999';
const corsAllowOrigin = process.env.GIT_CORS_ALLOW_ORIGIN || 'https://tex.vanabel.cn';

module.exports = {
  apps: [
    {
      name: 'texbrain',
      cwd: __dirname,
      script: 'pnpm',
      args: 'run serve:prod',
      autorestart: true,
      watch: false,
      max_memory_restart: '512M',
      env: {
        NODE_ENV: 'production',
        PORT: process.env.PORT || '19903',
        // Cloudflare TURN: prefer repo-root `.env` (loaded by serve-prod).
        // Only forward non-empty values so empty PM2 stubs do not block `.env`.
        ...(process.env.TEXBRAIN_TURN_KEY_ID
          ? { TEXBRAIN_TURN_KEY_ID: process.env.TEXBRAIN_TURN_KEY_ID }
          : {}),
        ...(process.env.TEXBRAIN_TURN_KEY_API_TOKEN
          ? { TEXBRAIN_TURN_KEY_API_TOKEN: process.env.TEXBRAIN_TURN_KEY_API_TOKEN }
          : {}),
        ...(process.env.TEXBRAIN_TURN_TTL
          ? { TEXBRAIN_TURN_TTL: process.env.TEXBRAIN_TURN_TTL }
          : {})
      }
    },
    {
      name: 'texbrain-cors-proxy',
      cwd: __dirname,
      script: 'pnpm',
      args: `exec cors-proxy run -p ${corsPort}`,
      autorestart: true,
      watch: false,
      max_memory_restart: '256M',
      env: {
        ALLOW_ORIGIN: corsAllowOrigin,
        PORT: corsPort
      }
    }
  ]
};
