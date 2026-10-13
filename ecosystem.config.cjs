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
        SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY || "sb_secret_vxzPhMXMAPx58xAuF-4Y0A_EhU7Djzk",
      },
    },
  ],
};
