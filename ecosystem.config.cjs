module.exports = {
  apps: [
    {
      name: "factqris",
      script: ".output/server/index.mjs",
      env: {
        PORT: 3000,
        NODE_ENV: "production",
        SUPABASE_URL: process.env.SUPABASE_URL,
        VITE_SUPABASE_URL: process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL,
        SUPABASE_PUBLISHABLE_KEY: process.env.SUPABASE_PUBLISHABLE_KEY,
        VITE_SUPABASE_PUBLISHABLE_KEY:
          process.env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_PUBLISHABLE_KEY,
        SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
        TELEGRAM_BOT_TOKEN: process.env.TELEGRAM_BOT_TOKEN,
        TELEGRAM_WEBHOOK_SECRET: process.env.TELEGRAM_WEBHOOK_SECRET,
        CHECKOUT_TOKEN_SECRET: process.env.CHECKOUT_TOKEN_SECRET,
        TELEGRAM_BOT_USERNAME:
          process.env.TELEGRAM_BOT_USERNAME || "lyxegatewaybot",
        STATUS_HISTORY_FILE:
          process.env.STATUS_HISTORY_FILE || "/var/lib/falyzx/status-history.jsonl",
        TELEGRAM_TOKEN_ENCRYPTION_KEY: process.env.TELEGRAM_TOKEN_ENCRYPTION_KEY,
        SESSION_SECRET: process.env.SESSION_SECRET,
        GEMINI_API_KEY: process.env.GEMINI_API_KEY,
        FALYZX_BACKUP_INDEX_FILE: process.env.FALYZX_BACKUP_INDEX_FILE,
        SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY,
        VITE_SUPABASE_ANON_KEY: process.env.VITE_SUPABASE_ANON_KEY,
      },
    },
  ],
};
