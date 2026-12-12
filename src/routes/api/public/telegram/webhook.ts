import { createFileRoute } from "@tanstack/react-router";

/**
 * Webhook penerima update dari Bot Telegram (@lyxegatewaybot).
 * Memproses perintah /start <linkToken> secara otomatis sehingga merchant
 * yang membuka bot via deep link langsung terhubung tanpa perlu menyalin Chat ID manual.
 */
function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

export const Route = createFileRoute("/api/public/telegram/webhook")({
  server: {
    handlers: {
      GET: async () => {
        return Response.json({ ok: true, service: "telegram-webhook" });
      },
      POST: async ({ request }) => {
        try {
          const webhookSecret = process.env["TELEGRAM_WEBHOOK_SECRET"]?.trim();
          if (webhookSecret) {
            const { timingSafeEqual } = await import("node:crypto");
            const providedSecret =
              request.headers.get("x-telegram-bot-api-secret-token")?.trim() ?? "";
            const expectedBuf = Buffer.from(webhookSecret, "utf8");
            const providedBuf = Buffer.from(providedSecret, "utf8");
            if (
              providedBuf.length === 0 ||
              expectedBuf.length !== providedBuf.length ||
              !timingSafeEqual(expectedBuf, providedBuf)
            ) {
              return Response.json(
                { ok: false, error: "Unauthorized: invalid Telegram webhook secret token." },
                { status: 401 },
              );
            }
          } else {
            console.warn(
              "[telegram-webhook] TELEGRAM_WEBHOOK_SECRET belum diset; verifikasi header webhook dilewati.",
            );
          }

          const body = (await request.json().catch(() => ({}))) as {
            message?: {
              chat?: { id?: number | string };
              text?: string;
              from?: { first_name?: string; username?: string };
            };
          };

          const message = body.message;
          const chatId = message?.chat?.id;
          const text = (message?.text ?? "").trim();

          if (!chatId) {
            return Response.json({ ok: true });
          }

          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { getBotToken } = await import("@/lib/telegram.server");
          const botToken = getBotToken();

          async function reply(html: string) {
            if (!botToken) return;
            try {
              await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  chat_id: chatId,
                  text: html,
                  parse_mode: "HTML",
                  disable_web_page_preview: true,
                }),
                signal: AbortSignal.timeout(8_000),
              });
            } catch (err) {
              console.error("[telegram-webhook] Failed to send reply:", err);
            }
          }

          // Case 1: /start <linkToken> (Deep link pairing)
          if (text.startsWith("/start") || text.startsWith("/connect")) {
            const parts = text.split(/\s+/);
            const token = parts[1]?.trim() || (text.length > 7 ? text.replace(/^\/start/, "").trim() : "");

            if (token) {
              const { data: merchant, error } = await supabaseAdmin
                .from("merchants")
                .select("id, store_name, telegram_chat_id")
                .eq("telegram_link_token", token)
                .maybeSingle();

              if (!error && merchant) {
                await supabaseAdmin
                  .from("merchants")
                  .update({ telegram_chat_id: String(chatId) })
                  .eq("id", merchant.id);

                const safeStoreName = escapeHtml(String(merchant.store_name ?? ""));
                const safeChatId = escapeHtml(String(chatId));

                await reply(
                  `<b>BOT TELEGRAM BERHASIL TERHUBUNG!</b>\n\n` +
                    `Toko: <b>${safeStoreName}</b>\n` +
                    `Chat ID: <code>${safeChatId}</code>\n` +
                    `Status: <b>AKTIF</b>\n\n` +
                    `Setiap transaksi QRIS yang terverifikasi akan otomatis dikirimkan ke chat ini secara real-time.`,
                );
                return Response.json({ ok: true, matched: true, merchantId: merchant.id });
              } else {
                const safeChatId = escapeHtml(String(chatId));
                await reply(
                  `<b>Token pairing tidak ditemukan atau sudah kedaluwarsa.</b>\n\n` +
                    `Chat ID Anda: <code>${safeChatId}</code>\n\n` +
                    `Buka dashboard web menu <b>Integrasi Bot Telegram</b> untuk menghubungkan secara manual menggunakan Chat ID di atas.`,
                );
                return Response.json({ ok: true, matched: false });
              }
            } else {
              const safeChatId = escapeHtml(String(chatId));
              await reply(
                `<b>Halo! Ini adalah Bot Notifikasi FALYZX GATEWAY.</b>\n\n` +
                  `Chat ID Anda: <code>${safeChatId}</code>\n\n` +
                  `Untuk menghubungkan notifikasi toko ke bot ini:\n` +
                  `1. Buka dashboard web menu <b>Integrasi Bot Telegram</b>\n` +
                  `2. Masukkan Chat ID <code>${safeChatId}</code> di kolom Chat ID lalu klik <b>Hubungkan Langsung</b>.`,
              );
              return Response.json({ ok: true });
            }
          }

          // Case 2: User sends Chat ID query or help
          if (text.toLowerCase() === "/id" || text.toLowerCase() === "id" || text.toLowerCase() === "/help") {
            await reply(`Chat ID Anda: <code>${escapeHtml(String(chatId))}</code>`);
            return Response.json({ ok: true });
          }

          return Response.json({ ok: true });
        } catch (err) {
          console.error("[telegram-webhook] Error:", err);
          return Response.json({ ok: true });
        }
      },
    },
  },
});
