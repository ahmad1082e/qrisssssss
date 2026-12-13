import { useEffect, useRef, useState } from "react";

import { supabase } from "@/integrations/supabase/client";
import { createRealtimeDedupe, realtimeBackoffDelayMs } from "@/lib/device-shared";

export type RealtimeStatus = "connecting" | "connected" | "disconnected";

/**
 * Langganan realtime tagihan terfilter merchant kamu sendiri.
 *
 * - Filter postgres_changes `merchant_id=eq.<id>` (sebelumnya tanpa
 *   filter; RLS memang membatasi, tapi tetap boros).
 * - Event dobel (id + updated_at sama, mis. terkirim ulang setelah
 *   reconnect) diabaikan.
 * - Putus koneksi disambung ulang otomatis dengan backoff
 *   1s/2s/4s/… maks 30s. Polling query yang sudah ada tetap jalan
 *   sebagai penopang, jadi data tidak berhenti saat realtime putus.
 * - Tabel perangkat dan log notifikasi sengaja server-only (RLS
 *   tahap 2/3), jadi tidak dilangganan dari klien; halaman
 *   Perangkat dan tab log memakai polling.
 */
export function useMerchantInvoiceRealtime(
  merchantId: string | null | undefined,
  onChange: () => void,
): RealtimeStatus {
  const [status, setStatus] = useState<RealtimeStatus>("connecting");
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    if (!merchantId) {
      setStatus("connecting");
      return;
    }

    let disposed = false;
    let attempt = 0;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let channel: ReturnType<typeof supabase.channel> | null = null;
    const dedupe = createRealtimeDedupe();

    const scheduleReconnect = () => {
      if (disposed || reconnectTimer) return;
      setStatus("disconnected");
      const delay = realtimeBackoffDelayMs(attempt);
      attempt += 1;
      reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        if (disposed) return;
        if (channel) void supabase.removeChannel(channel);
        channel = null;
        subscribe();
      }, delay);
    };

    const subscribe = () => {
      if (disposed) return;
      setStatus((prev) => (prev === "connected" ? prev : "connecting"));
      const current = supabase
        .channel(`invoices-merchant-${merchantId}-${attempt}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "invoices",
            filter: `merchant_id=eq.${merchantId}`,
          },
          (payload) => {
            const row = (payload.new ?? payload.old ?? {}) as {
              id?: string;
              updated_at?: string;
            };
            const shouldProcess = dedupe.shouldProcess({
              table: "invoices",
              eventType: payload.eventType,
              id: row.id ?? null,
              updatedAt: row.updated_at ?? null,
              commitTimestamp: payload.commit_timestamp ?? null,
            });
            if (shouldProcess) onChangeRef.current();
          },
        );
      channel = current;
      current.subscribe((subscribeStatus) => {
          // Abaikan callback channel lama yang sudah diganti saat
          // reconnect (mis. CLOSED dari removeChannel).
          if (disposed || channel !== current) return;
          if (subscribeStatus === "SUBSCRIBED") {
            attempt = 0;
            setStatus("connected");
            // Samakan data setelah (re)connect: perubahan selama
            // koneksi putus tidak terkirim sebagai event.
            onChangeRef.current();
          } else if (
            subscribeStatus === "CHANNEL_ERROR" ||
            subscribeStatus === "TIMED_OUT" ||
            subscribeStatus === "CLOSED"
          ) {
            scheduleReconnect();
          }
        });
    };

    subscribe();

    return () => {
      disposed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (channel) void supabase.removeChannel(channel);
    };
  }, [merchantId]);

  return status;
}
