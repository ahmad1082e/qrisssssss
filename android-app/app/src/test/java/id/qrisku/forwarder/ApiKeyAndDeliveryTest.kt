package id.qrisku.forwarder

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Unit Test JVM untuk Bagian A, G, & H (API Key Verification, Masking, Response Parsing, Offline Queue Safety).
 */
class ApiKeyAndDeliveryTest {

    @Test
    fun `1_valid_api_key_verification_returns_merchant_identity`() {
        val body = """
            {
              "ok": true,
              "saved": true,
              "status": "EVENT_RECEIVED",
              "action": "heartbeat",
              "merchant_id": "merch_9988",
              "store_name": "Kopi Falyzx Nusantara"
            }
        """.trimIndent()

        val result = DeliveryResponseParser.parseKeyVerification(200, body)
        assertTrue(result.isValid)
        assertFalse(result.isNetworkError)
        assertEquals("merch_9988", result.merchantId)
        assertEquals("Kopi Falyzx Nusantara", result.storeName)
    }

    @Test
    fun `2_invalid_api_key_returns_401_and_does_not_pass_validation`() {
        val body = """
            {
              "ok": false,
              "saved": false,
              "status": "DELIVERY_FAILED",
              "error": "License key tidak valid atau merchant dinonaktifkan."
            }
        """.trimIndent()

        val result = DeliveryResponseParser.parseKeyVerification(401, body)
        assertFalse(result.isValid)
        assertFalse(result.isNetworkError)
        assertEquals(401, result.httpCode)
        assertTrue(result.errorMessage.contains("tidak valid"))
    }

    @Test
    fun `3_server_unavailable_or_timeout_flags_network_error`() {
        val timeoutResult = DeliveryResponseParser.parseKeyVerification(-1, "SocketTimeoutException")
        assertFalse(timeoutResult.isValid)
        assertTrue(timeoutResult.isNetworkError)

        val err503 = DeliveryResponseParser.parseKeyVerification(503, """{"error":"Service Unavailable"}""")
        assertFalse(err503.isValid)
        assertTrue(err503.isNetworkError)
    }

    @Test
    fun `4_http_200_without_merchant_id_is_rejected`() {
        val body = """{"ok": true, "status": "EVENT_RECEIVED"}"""
        val result = DeliveryResponseParser.parseKeyVerification(200, body)
        assertFalse(result.isValid)
    }

    @Test
    fun `5_mask_license_key_never_exposes_full_secret`() {
        val secret = "csk_live_0123456789abcdef9988"
        val masked = Prefs.maskLicenseKey(secret)
        assertFalse(masked.contains("0123456789abcdef"))
        assertTrue(masked.startsWith("csk_live_"))
        assertTrue(masked.endsWith("9988"))
        assertTrue(masked.contains("••••"))
    }

    @Test
    fun `6_corrupted_keystore_ciphertext_returns_empty_not_raw_enc`() {
        // Simulasikan teks ENC: korup ketika keystore gagal dekripsi di JVM/perangkat
        val decoded = KeystoreManager.decrypt("ENC:invalid_base64_@@@")
        assertEquals("", decoded)
    }

    @Test
    fun `7_ingest_http_200_unmatched_is_never_treated_as_matched_or_lunas`() {
        val body = """
            {
              "ok": true,
              "saved": true,
              "status": "UNMATCHED",
              "matched": false,
              "invoice_ref": null,
              "event_id": "evt_1001",
              "correlation_id": "corr_abc",
              "message": "Tidak ada invoice yang cocok"
            }
        """.trimIndent()

        val resp = DeliveryResponseParser.parseIngestResponse(200, body, "corr_fallback")
        assertTrue(resp.saved)
        assertEquals("UNMATCHED", resp.status)
        assertFalse(resp.matched)
        assertEquals("evt_1001", resp.eventId)
        assertEquals("corr_abc", resp.correlationId)
    }

    @Test
    fun `8_ingest_matched_and_needs_verification_and_delivery_failed_are_distinguished`() {
        val matchedJson = """
            {
              "ok": true,
              "saved": true,
              "status": "MATCHED",
              "matched": true,
              "invoice_ref": "INV-123",
              "amount": 25412,
              "event_id": "evt_2",
              "correlation_id": "corr_2"
            }
        """.trimIndent()
        val m = DeliveryResponseParser.parseIngestResponse(200, matchedJson, "corr_2")
        assertTrue(m.saved)
        assertTrue(m.matched)
        assertEquals("MATCHED", m.status)
        assertEquals("INV-123", m.invoiceRef)

        val reviewJson = """
            {
              "ok": true,
              "saved": true,
              "status": "NEEDS_VERIFICATION",
              "matched": false,
              "event_id": "evt_3"
            }
        """.trimIndent()
        val r = DeliveryResponseParser.parseIngestResponse(200, reviewJson, "corr_3")
        assertTrue(r.saved)
        assertFalse(r.matched)
        assertEquals("NEEDS_VERIFICATION", r.status)

        val failJson = """
            {
              "ok": false,
              "saved": false,
              "status": "DELIVERY_FAILED",
              "error": "Database error"
            }
        """.trimIndent()
        val f = DeliveryResponseParser.parseIngestResponse(500, failJson, "corr_4")
        assertFalse(f.saved)
        assertFalse(f.matched)
        assertEquals("DELIVERY_FAILED", f.status)
        assertFalse(f.isAuthFailure)
    }

    @Test
    fun `9_401_is_classified_as_recoverable_auth_failure_while_400_is_permanent`() {
        val r401 = DeliveryResponseParser.parseIngestResponse(401, """{"error":"Invalid key"}""", "c1")
        assertTrue(r401.isAuthFailure)
        assertFalse(r401.isPermanentBadRequest)
        assertFalse(r401.saved)

        val r400 = DeliveryResponseParser.parseIngestResponse(400, """{"error":"Bad text"}""", "c2")
        assertFalse(r400.isAuthFailure)
        assertTrue(r400.isPermanentBadRequest)
        assertFalse(r400.saved)
    }

    @Test
    fun `10_https_gateway_url_validation_blocks_cleartext_http_and_credentials`() {
        assertTrue(DeliveryResponseParser.isAllowedGatewayUrl("https://qristest.foxcloud.my.id"))
        assertFalse(DeliveryResponseParser.isAllowedGatewayUrl("http://qristest.foxcloud.my.id"))
        assertFalse(DeliveryResponseParser.isAllowedGatewayUrl("https://user:pass@qristest.foxcloud.my.id"))
        assertFalse(DeliveryResponseParser.isAllowedGatewayUrl("javascript:alert(1)"))
        assertFalse(DeliveryResponseParser.isAllowedGatewayUrl("file:///etc/passwd"))
        assertFalse(DeliveryResponseParser.isAllowedGatewayUrl(""))
    }

    @Test
    fun `11_html_error_page_response_is_formatted_cleanly_without_raw_html`() {
        val html500 = """<!doctype html><html lang="en"><head><title>This page didn't load</title></head></html>"""
        val msg = DeliveryResponseParser.extractReadableHttpError(500, html500)
        assertFalse(msg.contains("<!doctype", ignoreCase = true))
        assertFalse(msg.contains("<html", ignoreCase = true))
        assertTrue(msg.contains("500"))

        val jsonErr = DeliveryResponseParser.extractReadableHttpError(500, """{"error":"Konfigurasi SUPABASE_SERVICE_ROLE_KEY tidak valid"}""")
        assertEquals("Konfigurasi SUPABASE_SERVICE_ROLE_KEY tidak valid", jsonErr)
    }
}
