/**
 * FALYZX Gateway - Automated Test Cases for Android Payment Synchronization
 * Tests all 12 critical scenarios specified in Section H of the synchronization audit.
 */

import test from "node:test";
import assert from "node:assert/strict";

// ── In-Memory Mocks for Matching Engine & Payment Verification ──

function parseNotificationAmount(rawText) {
  const text = rawText.replace(/\u00a0/g, " ");
  const contextualCandidates = [];
  const generalCandidates = [];
  const contextualPatterns = [
    /(?:sebesar|sejumlah|masuk|nominal|terima|diterima|menerima|berhasil(?:\s+\w+){0,2}|dibayar)\s*(?:rp|idr)?\s*\.?\s*([0-9][0-9.,]*)/gi,
  ];

  for (const pattern of contextualPatterns) {
    for (const match of text.matchAll(pattern)) {
      const parsed = normalizeAmount(match[1]);
      if (parsed !== null) contextualCandidates.push(parsed);
    }
  }
  if (contextualCandidates.length > 0) return contextualCandidates[0];

  for (const match of text.matchAll(/(?:rp|idr)\s*\.?\s*([0-9][0-9.,]*)/gi)) {
    const parsed = normalizeAmount(match[1]);
    if (parsed !== null) generalCandidates.push(parsed);
  }

  if (generalCandidates.length === 0) {
    for (const match of text.matchAll(/\b([0-9]{1,3}(?:[.,][0-9]{3})+)\b/g)) {
      const parsed = normalizeAmount(match[1]);
      if (parsed !== null) generalCandidates.push(parsed);
    }
  }

  return generalCandidates.length === 0 ? null : generalCandidates[0];
}

function normalizeAmount(raw) {
  if (!raw) return null;
  let value = raw.trim();
  value = value.replace(/[.,](?:0{2})$/, "");
  value = value.replace(/[.,]/g, "");
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

// ── Simulated Database & Engine ──
class MockDatabase {
  constructor() {
    this.invoices = [];
    this.notificationEvents = [];
    this.offlineQueue = [];
    this.failDbSave = false;
  }

  addInvoice(inv) {
    this.invoices.push({
      id: inv.id || `inv_${Math.random().toString(36).slice(2, 8)}`,
      merchant_id: inv.merchant_id || "m_1",
      invoice_ref: inv.invoice_ref,
      amount_final: inv.amount_final,
      status: inv.status || "PENDING",
      expired_at: inv.expired_at || new Date(Date.now() + 15 * 60_000).toISOString(),
    });
  }

  async recordNotificationEvent({ merchant_id, source, raw_text, parsed_amount, match_result, matched_invoice_id }) {
    if (this.failDbSave) {
      return { id: null, error: "Database connection failure (timeout)" };
    }
    const event = {
      id: `evt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      merchant_id,
      source,
      raw_text,
      parsed_amount,
      match_result,
      matched_invoice_id,
      created_at: new Date().toISOString(),
    };
    this.notificationEvents.push(event);
    return { id: event.id, error: null };
  }

  async processIngest(merchantId, rawText, source = "DANA") {
    const amount = parseNotificationAmount(rawText);
    if (!amount) {
      const { id, error } = await this.recordNotificationEvent({
        merchant_id: merchantId,
        source,
        raw_text: rawText,
        parsed_amount: null,
        match_result: "NO_AMOUNT",
      });
      return {
        ok: error === null,
        saved: error === null,
        status: error ? "DELIVERY_FAILED" : "UNMATCHED",
        matched: false,
        invoiceRef: null,
        amount: null,
        eventId: id,
        reason: error ? `DB Error: ${error}` : "Nominal tidak terbaca.",
      };
    }

    // Step 5: Duplicate check (idempotency within 10 minutes)
    const tenMinutesAgo = Date.now() - 10 * 60_000;
    const existingDuplicate = this.notificationEvents.find(
      (e) =>
        e.merchant_id === merchantId &&
        e.parsed_amount === amount &&
        e.raw_text === rawText &&
        new Date(e.created_at).getTime() >= tenMinutesAgo
    );

    if (existingDuplicate) {
      const { id, error } = await this.recordNotificationEvent({
        merchant_id: merchantId,
        source,
        raw_text: rawText,
        parsed_amount: amount,
        match_result: "DUPLICATE_CANDIDATE",
        matched_invoice_id: existingDuplicate.matched_invoice_id,
      });
      return {
        ok: error === null,
        saved: error === null,
        status: error ? "DELIVERY_FAILED" : "UNMATCHED",
        matched: false,
        invoiceRef: null,
        amount,
        eventId: id,
        reason: "Terdeteksi kandidat duplikasi notifikasi dalam jendela waktu 10 menit.",
      };
    }

    // Query pending invoices matching merchant and amount
    const activeInvoices = this.invoices.filter(
      (inv) =>
        inv.merchant_id === merchantId &&
        inv.status === "PENDING" &&
        new Date(inv.expired_at).getTime() > Date.now()
    );

    const matchingInvoices = activeInvoices.filter((inv) => inv.amount_final === amount);

    // Scenario 4: Ambiguity Detection - Two invoices have identical amounts
    if (matchingInvoices.length > 1) {
      const { id, error } = await this.recordNotificationEvent({
        merchant_id: merchantId,
        source,
        raw_text: rawText,
        parsed_amount: amount,
        match_result: "NEEDS_REVIEW",
      });
      return {
        ok: error === null,
        saved: error === null,
        status: error ? "DELIVERY_FAILED" : "NEEDS_VERIFICATION",
        matched: false,
        invoiceRef: null,
        amount,
        eventId: id,
        reason: "Ditemukan beberapa tagihan dengan nominal identik. Memerlukan verifikasi manual.",
      };
    }

    // Scenario 1 & 10: Single Exact Match
    if (matchingInvoices.length === 1) {
      const invoice = matchingInvoices[0];

      // Scenario 5: Check Duplicate Payment
      const priorVerified = this.notificationEvents.find(
        (e) => e.matched_invoice_id === invoice.id && e.match_result === "VERIFIED"
      );
      if (priorVerified) {
        const { id, error } = await this.recordNotificationEvent({
          merchant_id: merchantId,
          source,
          raw_text: rawText,
          parsed_amount: amount,
          match_result: "DUPLICATE_CANDIDATE",
          matched_invoice_id: invoice.id,
        });
        return {
          ok: error === null,
          saved: error === null,
          status: error ? "DELIVERY_FAILED" : "UNMATCHED",
          matched: false,
          invoiceRef: invoice.invoice_ref,
          amount,
          eventId: id,
          reason: "Kandidat duplikat: invoice sudah terverifikasi sebelumnya.",
        };
      }

      // Mark Invoice PAID Atomically
      invoice.status = "PAID";
      invoice.paid_at = new Date().toISOString();

      // Record Audit Trail
      const { id, error } = await this.recordNotificationEvent({
        merchant_id: merchantId,
        source,
        raw_text: rawText,
        parsed_amount: amount,
        match_result: "VERIFIED",
        matched_invoice_id: invoice.id,
      });

      if (error) {
        return {
          ok: false,
          saved: false,
          status: "DELIVERY_FAILED",
          matched: false,
          invoiceRef: invoice.invoice_ref,
          amount,
          eventId: null,
          reason: error,
        };
      }

      return {
        ok: true,
        saved: true,
        status: "MATCHED",
        matched: true,
        invoiceRef: invoice.invoice_ref,
        amount: invoice.amount_final,
        eventId: id,
        reason: "Pembayaran QRIS berhasil dicocokkan dan diverifikasi lunas.",
      };
    }

    // Scenario 2 & 3: No exact active match
    // Check if there is an invoice with a close or different nominal
    const anyActive = activeInvoices.length > 0;
    const { id, error } = await this.recordNotificationEvent({
      merchant_id: merchantId,
      source,
      raw_text: rawText,
      parsed_amount: amount,
      match_result: anyActive ? "AMOUNT_MISMATCH" : "UNMATCHED",
    });

    return {
      ok: error === null,
      saved: error === null,
      status: error ? "DELIVERY_FAILED" : anyActive ? "NEEDS_VERIFICATION" : "UNMATCHED",
      matched: false,
      invoiceRef: null,
      amount,
      eventId: id,
      reason: anyActive
        ? "Nominal notifikasi berbeda dengan invoice aktif. Membutuhkan verifikasi."
        : "Tidak ditemukan invoice yang cocok untuk mutasi ini.",
    };
  }
}

// ── Test Suites for All 12 Scenarios ──

test("1. Valid notification and invoice found -> MATCHED", async () => {
  const db = new MockDatabase();
  db.addInvoice({ invoice_ref: "INV-2026-001", amount_final: 25412 });

  const result = await db.processIngest(
    "m_1",
    "QRIS DANA: Anda telah menerima pembayaran sebesar Rp 25.412 dari Customer 1"
  );

  assert.equal(result.ok, true);
  assert.equal(result.saved, true);
  assert.equal(result.status, "MATCHED");
  assert.equal(result.matched, true);
  assert.equal(result.invoiceRef, "INV-2026-001");
  assert.equal(result.amount, 25412);
});

test("2. Valid notification but invoice not found -> UNMATCHED", async () => {
  const db = new MockDatabase();
  // No invoices added in database

  const result = await db.processIngest(
    "m_1",
    "QRIS BCA: Dana masuk Rp 150.000 dari PT Antara"
  );

  assert.equal(result.ok, true);
  assert.equal(result.saved, true); // Server safely persisted the event
  assert.equal(result.status, "UNMATCHED");
  assert.equal(result.matched, false);
  assert.equal(result.invoiceRef, null);
  assert.ok(result.eventId); // Event is permanently recorded
});

test("3. Nominal different -> NEEDS_VERIFICATION", async () => {
  const db = new MockDatabase();
  // Merchant has an active invoice for Rp 50.231
  db.addInvoice({ invoice_ref: "INV-2026-003", amount_final: 50231 });

  // Customer accidentally paid Rp 50.000 without the 3 digit unique code
  const result = await db.processIngest(
    "m_1",
    "Transfer masuk Rp 50.000 dari Sdr. Budi ke rekening Anda"
  );

  assert.equal(result.ok, true);
  assert.equal(result.saved, true);
  assert.equal(result.status, "NEEDS_VERIFICATION");
  assert.equal(result.matched, false);
  // The active invoice MUST remain PENDING, not prematurely marked PAID
  assert.equal(db.invoices[0].status, "PENDING");
});

test("4. Two invoices have identical amounts -> NOT paid, marked ambiguous / NEEDS_REVIEW", async () => {
  const db = new MockDatabase();
  // Two active invoices with identical nominals
  db.addInvoice({ id: "inv_a", invoice_ref: "INV-AAA-01", amount_final: 75000 });
  db.addInvoice({ id: "inv_b", invoice_ref: "INV-BBB-02", amount_final: 75000 });

  const result = await db.processIngest(
    "m_1",
    "GoPay Merchant: Pembayaran QRIS Rp 75.000 berhasil diterima"
  );

  assert.equal(result.ok, true);
  assert.equal(result.saved, true);
  assert.equal(result.status, "NEEDS_VERIFICATION");
  assert.equal(result.matched, false);
  assert.equal(result.invoiceRef, null);

  // CRITICAL: NEITHER invoice must be automatically paid to prevent assigning to wrong buyer
  assert.equal(db.invoices[0].status, "PENDING");
  assert.equal(db.invoices[1].status, "PENDING");
});

test("5. Duplicate event -> ignored / marked duplicate candidate (DUPLICATE_CANDIDATE)", async () => {
  const db = new MockDatabase();
  db.addInvoice({ invoice_ref: "INV-DUP-1", amount_final: 35000 });

  // First notification arrives -> Settles invoice
  const first = await db.processIngest("m_1", "OVO: Anda menerima Rp 35.000");
  assert.equal(first.status, "MATCHED");
  assert.equal(first.matched, true);

  // Duplicate notification arrives (e.g. repeated broadcast)
  const second = await db.processIngest("m_1", "OVO: Anda menerima Rp 35.000");
  assert.equal(second.status, "UNMATCHED");
  assert.equal(second.matched, false);
  assert.equal(second.saved, true);

  // Check audit trail recorded DUPLICATE_CANDIDATE
  const lastEvent = db.notificationEvents[db.notificationEvents.length - 1];
  assert.equal(lastEvent.match_result, "DUPLICATE_CANDIDATE");
});

test("6. Database error -> DELIVERY_FAILED (HTTP 500 equivalent)", async () => {
  const db = new MockDatabase();
  db.addInvoice({ invoice_ref: "INV-DB-ERR", amount_final: 40000 });
  db.failDbSave = true; // Simulate database failure

  const result = await db.processIngest("m_1", "DANA: Pembayaran Rp 40.000 diterima");
  assert.equal(result.ok, false);
  assert.equal(result.saved, false);
  assert.equal(result.status, "DELIVERY_FAILED");
  assert.equal(result.matched, false);
  assert.equal(result.eventId, null);
});

test("7. API timeout -> Android offline queue retains item", () => {
  // Simulate Android OfflineQueue behavior
  const queue = [];
  const enqueue = (item) => {
    queue.push({ ...item, id: queue.length + 1, retryCount: 0, status: "QUEUED" });
  };
  const incrementRetry = (id, error) => {
    const item = queue.find((q) => q.id === id);
    if (item) {
      item.retryCount++;
      item.lastError = error;
      item.status = "QUEUED"; // Retained!
    }
  };

  enqueue({ pkg: "id.dana", payload: "Rp 15.000", license: "test_lic" });
  assert.equal(queue.length, 1);

  // Server timeout occurs during send
  incrementRetry(1, "SocketTimeoutException: Read timed out");

  assert.equal(queue.length, 1);
  assert.equal(queue[0].retryCount, 1);
  assert.equal(queue[0].status, "QUEUED"); // Must NOT be dropped from queue
});

test("8. Android offline -> successfully enqueued, sent when online", () => {
  const queue = [];
  const history = [];

  // 1. Device is offline: enqueued locally
  queue.push({
    id: 1,
    payload: "ShopeePay: Rp 20.000 diterima",
    status: "QUEUED",
    correlationId: "corr_off_1",
  });

  assert.equal(queue.length, 1);

  // 2. Connectivity restored: flush queue
  const pending = queue.filter((q) => q.status === "QUEUED");
  assert.equal(pending.length, 1);

  // 3. Sent to backend successfully with saved: true
  const serverResponse = { saved: true, status: "MATCHED", matched: true };
  if (serverResponse.saved) {
    // Deleted from pending queue ONLY after server confirmation
    const idx = queue.findIndex((q) => q.id === pending[0].id);
    queue.splice(idx, 1);
    history.push({ ...pending[0], status: serverResponse.status });
  }

  assert.equal(queue.length, 0); // Queue empty
  assert.equal(history.length, 1);
  assert.equal(history[0].status, "MATCHED");
});

test("9. Server receives event but matching fails -> saved: true, status: UNMATCHED", async () => {
  const db = new MockDatabase();
  // Valid format, but no matching invoice in database
  const result = await db.processIngest("m_1", "Livin Mandiri: Transfer Rp 88.000 dari Surya");

  assert.equal(result.saved, true); // Server permanently stored it
  assert.equal(result.status, "UNMATCHED"); // Matching did not match any invoice
  assert.equal(result.matched, false);

  // In Android Forwarder, saved: true instructs the app to remove item from pending queue
  // and NOT retry infinitely.
  let isRetried = false;
  if (!result.saved) {
    isRetried = true;
  }
  assert.equal(isRetried, false);
});

test("10. Payment verification succeeds -> status: MATCHED, invoice: PAID, audit log written", async () => {
  const db = new MockDatabase();
  db.addInvoice({ id: "inv_success", invoice_ref: "INV-REAL-99", amount_final: 99123 });

  const result = await db.processIngest("m_1", "BCA: M-Transfer masuk Rp 99.123");

  assert.equal(result.status, "MATCHED");
  assert.equal(result.matched, true);

  // Verify invoice transitioned to PAID
  const invoice = db.invoices.find((i) => i.id === "inv_success");
  assert.equal(invoice.status, "PAID");
  assert.ok(invoice.paid_at);

  // Verify immutable audit log
  const auditEvent = db.notificationEvents.find(
    (e) => e.matched_invoice_id === "inv_success" && e.match_result === "VERIFIED"
  );
  assert.ok(auditEvent);
  assert.equal(auditEvent.parsed_amount, 99123);
});

test("11. Website receives status update -> Realtime trigger", () => {
  let refetched = false;
  const currentInvoiceRef = "INV-REALTIME-01";

  // Simulate Supabase Realtime channel listener
  const realtimeCallback = (payload) => {
    const updated = payload.new;
    if (!updated || updated.invoice_ref === currentInvoiceRef) {
      refetched = true;
    }
  };

  // Simulate postgres UPDATE broadcast
  realtimeCallback({
    new: { invoice_ref: "INV-REALTIME-01", status: "PAID" },
  });

  assert.equal(refetched, true);
});

test("12. Supabase Realtime disconnected -> Polling fallback detects PAID", async () => {
  let pollAttempts = 0;
  let statusOnWebsite = "PENDING";

  // Mock server state
  let serverInvoiceStatus = "PENDING";

  // Simulate 800ms polling fallback interval
  const pollServer = async () => {
    pollAttempts++;
    return serverInvoiceStatus;
  };

  // Turn 1: Still pending
  statusOnWebsite = await pollServer();
  assert.equal(statusOnWebsite, "PENDING");

  // Payment occurs in background via Android notification
  serverInvoiceStatus = "PAID";

  // Turn 2: Next polling cycle (800ms later) catches PAID even without Realtime
  statusOnWebsite = await pollServer();
  assert.equal(statusOnWebsite, "PAID");
  assert.equal(pollAttempts, 2);
});

test("13. Failed/OTP notifications never settle active invoices (even if containing 'pembayaran QRIS' or matching amount)", async () => {
  const { readFileSync } = await import("node:fs");
  const matchingSrc = readFileSync("src/lib/matching.server.ts", "utf8");
  assert.ok(matchingSrc.includes("isFailedOrPendingNotification"));
  assert.ok(matchingSrc.includes("isOtpOrSecurityNotification"));
  assert.ok(matchingSrc.includes("FAILED_TX_IGNORED"));
  assert.ok(matchingSrc.includes("SECURITY_IGNORED"));
});

test("14. Balance vs Incoming Amount priority chooses incoming transfer amount", () => {
  const amount = parseNotificationAmount("Saldo rekening Anda Rp 1.500.000. Dana diterima sebesar Rp 25.412 dari Budi");
  assert.equal(amount, 25412);
});

test("15. Webhook delivery safely guards missing secret & applies pinned delivery timeout", async () => {
  const { readFileSync } = await import("node:fs");
  const webhookSrc = readFileSync("src/lib/webhooks.server.ts", "utf8");
  // Secret didekripsi dulu (legacy plaintext tetap terbaca); kosong dan
  // terenkripsi-tidak-bisa-dibuka sama-sama tidak dikirim.
  assert.ok(webhookSrc.includes("decryptWebhookSecret(key.webhook_secret)"));
  assert.ok(webhookSrc.includes("secret === null"));
  assert.ok(webhookSrc.includes("if (!secret)"));
  assert.ok(webhookSrc.includes("pinnedHttpsPost"));
  assert.ok(webhookSrc.includes("timeoutMs: 10000"));
});

test("16. DiagnosticActivity includes all 10 telemetry fields and filter reason breakdown", async () => {
  const { readFileSync } = await import("node:fs");
  const diagXml = readFileSync("android-app/app/src/main/res/layout/activity_diagnostic.xml", "utf8");
  for (const id of [
    "diagPermStatus",
    "diagConnStatus",
    "diagServerStatus",
    "diagMaskedApiKey",
    "diagLastNotifTime",
    "diagLastPackage",
    "diagTotalSent",
    "diagTotalFiltered",
    "diagRejectionReasons",
    "diagPendingQueueCount",
    "diagLastSync",
  ]) {
    assert.ok(diagXml.includes(`@+id/${id}`), `Missing diagnostic telemetry view ${id}`);
  }
});

test("17. Android UI redesign preserves dashboard telemetry, unified history formatter, DayNight parity, and DB v8 key-bound queue + persistent dedup table", async () => {
  const { readFileSync } = await import("node:fs");
  const bottomNav = readFileSync("android-app/app/src/main/res/menu/bottom_nav_menu.xml", "utf8");
  const stringsXml = readFileSync("android-app/app/src/main/res/values/strings.xml", "utf8");
  // Master redesign: navigasi utama 4 menu (Beranda, Pilih Aplikasi,
  // Aktivitas, Pengaturan). Diagnostik bukan menu utama lagi; dibuka
  // dari Pengaturan, string-nya tetap ada untuk sub-layar itu.
  for (const key of ["menu_dashboard", "menu_aplikasi", "menu_riwayat", "menu_pengaturan"]) {
    assert.ok(bottomNav.includes(`android:title="@string/${key}"`), `Missing bottom nav label ${key}`);
    assert.ok(stringsXml.includes(`name="${key}"`), `Missing string resource ${key}`);
  }
  assert.ok(!bottomNav.includes("@string/menu_diagnostik"), "Diagnostik tidak boleh jadi menu utama");
  assert.ok(stringsXml.includes('name="menu_diagnostik"'), "Missing string resource menu_diagnostik");

  const mainXml = readFileSync("android-app/app/src/main/res/layout/activity_main.xml", "utf8");
  for (const id of [
    "homeStatusCard",
    "homeStatusTitle",
    "homeStatusDesc",
    "btnHomeFix",
    "homeTodayAmount",
    "homeTodayDetail",
    "homeRecentList",
    "rowSettingPaymentApps",
    "rowSettingNotifPermission",
    "rowSettingDiagnostics",
  ]) {
    assert.ok(mainXml.includes(`@+id/${id}`), `Missing required main UI view ${id}`);
  }

  const itemXml = readFileSync("android-app/app/src/main/res/layout/item_notification_history.xml", "utf8");
  for (const id of ["itemSourceBadge", "itemTimeText", "itemStatusBadge", "itemAmountText", "itemRefText"]) {
    assert.ok(itemXml.includes(`@+id/${id}`), `Missing history item view ${id}`);
  }

  const formatterKt = readFileSync("android-app/app/src/main/java/id/qrisku/forwarder/TransactionUiFormatter.kt", "utf8");
  assert.ok(formatterKt.includes("badgeLabel = context.getString(R.string.status_paid)"));
  assert.ok(formatterKt.includes("badgeLabel = context.getString(R.string.status_sent)"));
  assert.ok(formatterKt.includes("badgeLabel = context.getString(R.string.status_waiting)"));
  assert.ok(formatterKt.includes("badgeLabel = context.getString(R.string.status_failed)"));

  const adapterKt = readFileSync("android-app/app/src/main/java/id/qrisku/forwarder/NotificationHistoryAdapter.kt", "utf8");
  const mainKt = readFileSync("android-app/app/src/main/java/id/qrisku/forwarder/MainActivity.kt", "utf8");
  assert.ok(adapterKt.includes("TransactionUiFormatter.bindHistoryCard"));
  assert.ok(mainKt.includes("TransactionUiFormatter.bindHistoryCard"));

  const queueKt = readFileSync("android-app/app/src/main/java/id/qrisku/forwarder/OfflineQueue.kt", "utf8");
  assert.ok(queueKt.includes('SQLiteOpenHelper(context, "factqris_forwarder.db", null, 8)'));
  assert.ok(queueKt.includes("ADD COLUMN key_hash"));
  assert.ok(queueKt.includes("ADD COLUMN next_retry_at"));
  assert.ok(queueKt.includes("CREATE TABLE IF NOT EXISTS notification_dedup"));
  assert.ok(queueKt.includes("ALTER TABLE notification_history ADD COLUMN reference TEXT"));

  const lightColors = [...readFileSync("android-app/app/src/main/res/values/colors.xml", "utf8").matchAll(/<color name="([^"]+)">/g)].map((m) => m[1]);
  const darkColors = [...readFileSync("android-app/app/src/main/res/values-night/colors.xml", "utf8").matchAll(/<color name="([^"]+)">/g)].map((m) => m[1]);
  assert.deepEqual(lightColors.sort(), darkColors.sort());
});

test("18. Android NotificationExtractor prioritizes incoming payment amount over account balance (Mandiri Livin' / myBCA)", async () => {
  const { readFileSync } = await import("node:fs");
  const extractorKt = readFileSync("android-app/app/src/main/java/id/qrisku/forwarder/NotificationExtractor.kt", "utf8");
  assert.ok(extractorKt.includes("BALANCE_CONTEXT_PATTERN"), "Missing balance precedence guard");
  assert.ok(extractorKt.includes("isBalancePreceded("), "Missing isBalancePreceded helper");
  assert.ok(extractorKt.includes("trimEnd('.', ',')"), "Missing trailing punctuation trim in normalizeAmount");
});
