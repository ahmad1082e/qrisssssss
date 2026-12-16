#!/usr/bin/env bash
# Instalasi operasional keamanan FALYZX di server produksi (jalankan sebagai
# root dari folder aplikasi): webhook secret Telegram, cron backup harian,
# cron probe status 5 menit, cron worker antrean webhook, cron retensi
# teks notifikasi harian, lalu jalankan sekali untuk verifikasi (retensi
# hanya --dry-run). Idempoten: aman dijalankan ulang.
# Tidak pernah mencetak nilai token/secret.
set -uo pipefail

APP_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$APP_DIR"
NODE_BIN="$(command -v node || echo /usr/bin/node)"
WEBHOOK_URL="https://falyzxgateway.foxcloud.my.id/api/public/telegram/webhook"
TELEGRAM_STATUS="belum dijalankan"

if [ ! -f .env ]; then
  echo "ERROR: .env tidak ditemukan di $APP_DIR" >&2
  exit 1
fi

# Baca .env ke environment shell ini saja (nilai tidak dicetak).
set -a
# shellcheck disable=SC1091
. ./.env
set +a

echo "== Folder data =="
install -d -m 700 /var/backups/falyzx
install -d -m 755 /var/lib/falyzx
touch /var/log/falyzx-backup.log /var/log/falyzx-status-probe.log /var/log/falyzx-webhook-worker.log /var/log/falyzx-notification-retention.log
chmod 600 /var/log/falyzx-backup.log /var/log/falyzx-status-probe.log /var/log/falyzx-webhook-worker.log /var/log/falyzx-notification-retention.log
if [ -d /etc/logrotate.d ]; then
  cat > /etc/logrotate.d/falyzx <<'LOGROTATE'
/var/log/falyzx-backup.log /var/log/falyzx-status-probe.log /var/log/falyzx-webhook-worker.log /var/log/falyzx-notification-retention.log {
    weekly
    rotate 4
    compress
    missingok
    notifempty
    copytruncate
    su root root
}
LOGROTATE
fi
echo "ok: /var/backups/falyzx (700), /var/lib/falyzx (755), logrotate mingguan"

echo "== Cron =="
CRON_TMP="$(mktemp)"
crontab -l 2>/dev/null | grep -vE 'falyzx-(backup|status-probe|webhook-worker|notification-retention)\.mjs' > "$CRON_TMP" || true
{
  echo "17 2 * * * cd $APP_DIR && flock -n /tmp/falyzx-backup.lock $NODE_BIN scripts/falyzx-backup.mjs >> /var/log/falyzx-backup.log 2>&1"
  echo "*/5 * * * * cd $APP_DIR && flock -n /tmp/falyzx-status-probe.lock $NODE_BIN scripts/falyzx-status-probe.mjs >> /var/log/falyzx-status-probe.log 2>&1"
  echo "* * * * * cd $APP_DIR && flock -n /tmp/falyzx-webhook-worker.lock $NODE_BIN scripts/falyzx-webhook-worker.mjs >> /var/log/falyzx-webhook-worker.log 2>&1"
  echo "47 2 * * * cd $APP_DIR && flock -n /tmp/falyzx-notification-retention.lock $NODE_BIN scripts/falyzx-notification-retention.mjs >> /var/log/falyzx-notification-retention.log 2>&1"
} >> "$CRON_TMP"
crontab "$CRON_TMP"
rm -f "$CRON_TMP"
echo "ok: backup harian 02:17, probe status tiap 5 menit, worker webhook tiap menit, retensi notifikasi harian 02:47"

echo "== Webhook secret Telegram =="
if [ -z "${TELEGRAM_BOT_TOKEN:-}" ]; then
  TELEGRAM_STATUS="TELEGRAM_BOT_TOKEN kosong di .env; dilewati"
  echo "PERINGATAN: $TELEGRAM_STATUS"
else
  EXISTING_SECRET="${TELEGRAM_WEBHOOK_SECRET:-}"
  if [ -n "$EXISTING_SECRET" ]; then
    WEBHOOK_SECRET="$EXISTING_SECRET"
    echo "TELEGRAM_WEBHOOK_SECRET sudah ada di .env; daftarkan ulang ke Telegram."
  else
    WEBHOOK_SECRET="$(openssl rand -hex 32)"
    echo "Secret baru dibuat di server (tidak ditampilkan)."
  fi

  # Daftarkan setWebhook DULU: aplikasi lama mengabaikan header secret,
  # jadi tidak ada jeda webhook ditolak. Baru setelah itu secret dipasang
  # ke .env dan aplikasi di-reload untuk menegakkannya.
  SETWEBHOOK_OK="$(
    curl -sS -m 20 -X POST "https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/setWebhook" \
      --data-urlencode "url=${WEBHOOK_URL}" \
      --data-urlencode "secret_token=${WEBHOOK_SECRET}" \
      | "$NODE_BIN" -e 'let d="";process.stdin.on("data",c=>d+=c).on("end",()=>{try{console.log(JSON.parse(d).ok===true?"ok":"gagal")}catch{console.log("gagal")}})'
  )"

  if [ "$SETWEBHOOK_OK" != "ok" ]; then
    TELEGRAM_STATUS="setWebhook gagal (token mungkin tidak valid); .env tidak diubah"
    echo "PERINGATAN: $TELEGRAM_STATUS"
  else
    if [ -z "$EXISTING_SECRET" ]; then
      ENV_BACKUP=".env.bak-$(date +%Y%m%d%H%M%S)"
      cp -p .env "$ENV_BACKUP"
      chmod 600 "$ENV_BACKUP"
      # Pastikan file berakhir newline sebelum append.
      [ -n "$(tail -c 1 .env)" ] && echo >> .env
      printf 'TELEGRAM_WEBHOOK_SECRET=%s\n' "$WEBHOOK_SECRET" >> .env
      chmod 600 .env
      echo "Secret tersimpan ke .env (backup: $ENV_BACKUP, chmod 600)."
      export TELEGRAM_WEBHOOK_SECRET="$WEBHOOK_SECRET"
    fi
    pm2 reload ecosystem.config.cjs --update-env >/dev/null
    HEALTH="gagal"
    for _ in $(seq 1 30); do
      if [ "$(curl -s -o /dev/null -w '%{http_code}' -m 5 http://127.0.0.1:3000/ || true)" = "200" ]; then
        HEALTH="ok"
        break
      fi
      sleep 1
    done
    echo "PM2 reload selesai; health check lokal: $HEALTH"
    curl -sS -m 20 "https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/getWebhookInfo" \
      | "$NODE_BIN" -e 'let d="";process.stdin.on("data",c=>d+=c).on("end",()=>{try{const r=JSON.parse(d).result||{};console.log(`getWebhookInfo: url=${r.url||"-"} pending=${r.pending_update_count??"-"} last_error=${r.last_error_message||"-"}`)}catch{console.log("getWebhookInfo: tidak terbaca")}})'
    if [ "$HEALTH" = "ok" ]; then
      TELEGRAM_STATUS="beres (secret aktif, setWebhook terdaftar, app HTTP 200)"
    else
      TELEGRAM_STATUS="setWebhook terdaftar tapi health check lokal gagal; periksa pm2 logs factqris"
    fi
  fi
  unset WEBHOOK_SECRET EXISTING_SECRET
fi

echo "== Backup pertama + verifikasi =="
if "$NODE_BIN" scripts/falyzx-backup.mjs; then
  LATEST_BACKUP="$(ls -t /var/backups/falyzx/falyzx-backup-*.json.gz 2>/dev/null | head -n 1)"
  [ -n "$LATEST_BACKUP" ] && "$NODE_BIN" scripts/falyzx-backup.mjs --verify "$LATEST_BACKUP"
else
  echo "PERINGATAN: backup pertama gagal; lihat pesan di atas."
fi

echo "== Probe status pertama =="
"$NODE_BIN" scripts/falyzx-status-probe.mjs || echo "PERINGATAN: probe status gagal."

echo "== Worker antrean webhook (sekali) =="
"$NODE_BIN" scripts/falyzx-webhook-worker.mjs || echo "PERINGATAN: worker webhook gagal."

echo "== Retensi teks notifikasi (dry-run) =="
"$NODE_BIN" scripts/falyzx-notification-retention.mjs --dry-run || echo "PERINGATAN: dry-run retensi notifikasi gagal."

echo "== Ringkasan =="
echo "Telegram webhook secret: $TELEGRAM_STATUS"
echo "App lokal: HTTP $(curl -s -o /dev/null -w '%{http_code}' -m 5 http://127.0.0.1:3000/ || echo gagal)"
