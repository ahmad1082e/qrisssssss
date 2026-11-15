module.exports = {
  apps: [
    {
      name: "factqris",
      script: ".output/server/index.mjs",
      env: {
        PORT: 3000,
        NODE_ENV: "production",
        SUPABASE_URL: "https://pnfrxqmvubpjcvleiibm.supabase.co",
        VITE_SUPABASE_URL: "https://pnfrxqmvubpjcvleiibm.supabase.co",
        SUPABASE_PUBLISHABLE_KEY: "sb_publishable_exC2FsYomJcylZaPUIgq1A_8BjkpSjp",
        VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_exC2FsYomJcylZaPUIgq1A_8BjkpSjp",
        SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
        TELEGRAM_BOT_TOKEN:
          process.env.TELEGRAM_BOT_TOKEN ||
          "9181678895:AAEIWcc-pROfAVGHxgJ_hg7BUOiQtVmC83g",
        TELEGRAM_BOT_USERNAME:
          process.env.TELEGRAM_BOT_USERNAME || "lyxegatewaybot",
      },
    },
  ],
};
