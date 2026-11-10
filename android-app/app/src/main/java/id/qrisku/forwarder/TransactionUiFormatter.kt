package id.qrisku.forwarder

import android.content.Context
import android.view.View
import android.widget.TextView
import androidx.appcompat.app.AlertDialog
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Formatter dan binder UI bersama untuk item riwayat transaksi.
 * Menjamin status (Berhasil, Menunggu, Gagal), nominal, waktu, dan referensi
 * tampil konsisten antara Dashboard Utama, Riwayat Transaksi, dan Modal Detail.
 */
object TransactionUiFormatter {

    enum class StatusCategory {
        SUCCESS,
        PENDING,
        FAILED
    }

    data class StatusPresentation(
        val badgeLabel: String,
        val detailLabel: String,
        val backgroundRes: Int,
        val textColorRes: Int,
        val category: StatusCategory
    )

    fun resolveStatus(rawStatus: String): StatusPresentation {
        val norm = rawStatus.trim().uppercase(Locale.ROOT)
        return when {
            norm.contains("MATCHED") || norm.contains("LUNAS") -> StatusPresentation(
                badgeLabel = "Berhasil",
                detailLabel = "Berhasil · Cocok dengan invoice",
                backgroundRes = R.drawable.bg_pill_connected,
                textColorRes = R.color.color_emerald_text,
                category = StatusCategory.SUCCESS
            )
            norm.contains("EVENT_RECEIVED") || norm.contains("SUCCESS") || norm.contains("DELIVERED") -> StatusPresentation(
                badgeLabel = "Berhasil",
                detailLabel = "Berhasil · Diterima server",
                backgroundRes = R.drawable.bg_pill_connected,
                textColorRes = R.color.color_emerald_text,
                category = StatusCategory.SUCCESS
            )
            norm.contains("VERIFICATION") || norm.contains("REVIEW") -> StatusPresentation(
                badgeLabel = "Menunggu",
                detailLabel = "Menunggu · Perlu verifikasi manual",
                backgroundRes = R.drawable.bg_pill_pending,
                textColorRes = R.color.color_amber_text,
                category = StatusCategory.PENDING
            )
            norm.contains("QUEUED") || norm.contains("PENDING") || norm.contains("SENDING") -> StatusPresentation(
                badgeLabel = "Menunggu",
                detailLabel = "Menunggu · Dalam antrean pengiriman",
                backgroundRes = R.drawable.bg_pill_pending,
                textColorRes = R.color.color_amber_text,
                category = StatusCategory.PENDING
            )
            norm.contains("UNMATCHED") -> StatusPresentation(
                badgeLabel = "Gagal",
                detailLabel = "Gagal · Belum cocok dengan invoice aktif",
                backgroundRes = R.drawable.bg_pill_disconnected,
                textColorRes = R.color.color_rose_text,
                category = StatusCategory.FAILED
            )
            norm.contains("ERROR") || norm.contains("FAIL") || norm.contains("IGNORED") -> StatusPresentation(
                badgeLabel = "Gagal",
                detailLabel = "Gagal · Pengiriman gagal atau diabaikan",
                backgroundRes = R.drawable.bg_pill_disconnected,
                textColorRes = R.color.color_rose_text,
                category = StatusCategory.FAILED
            )
            else -> StatusPresentation(
                badgeLabel = "Menunggu",
                detailLabel = "Menunggu · ${rawStatus.ifBlank { "Status tidak diketahui" }}",
                backgroundRes = R.drawable.bg_pill_neutral,
                textColorRes = R.color.color_text_secondary,
                category = StatusCategory.PENDING
            )
        }
    }

    fun formatRupiah(amount: Long, emptyLabel: String = "Nominal tidak terbaca"): String {
        if (amount <= 0L) return emptyLabel
        return "Rp %,d".format(Locale.US, amount).replace(',', '.')
    }

    fun formatTimestamp(timestamp: Long, pattern: String = "dd MMM, HH:mm"): String {
        if (timestamp <= 0L) return "-"
        return SimpleDateFormat(pattern, Locale("id", "ID")).format(Date(timestamp))
    }

    fun resolveReference(item: NotificationHistoryItem): String {
        if (item.reference.isNotBlank()) return item.reference
        val parsed = ModularPaymentParser.extractTransactionReference(item.snippet)
        return parsed.ifBlank { "-" }
    }

    fun bindHistoryCard(
        itemView: View,
        item: NotificationHistoryItem,
        timePattern: String = "dd MMM, HH:mm"
    ) {
        val ctx = itemView.context
        val sourceBadge: TextView = itemView.findViewById(R.id.itemSourceBadge)
        val timeText: TextView = itemView.findViewById(R.id.itemTimeText)
        val statusBadge: TextView = itemView.findViewById(R.id.itemStatusBadge)
        val amountText: TextView = itemView.findViewById(R.id.itemAmountText)
        val refText: TextView? = itemView.findViewById(R.id.itemRefText)
        val snippetText: TextView = itemView.findViewById(R.id.itemSnippetText)

        sourceBadge.text = item.sourceName.ifBlank { item.pkg.substringAfterLast('.') }
        timeText.text = formatTimestamp(item.timestamp, timePattern)
        amountText.text = formatRupiah(item.amount, "Info Notifikasi")

        val status = resolveStatus(item.status)
        statusBadge.text = status.badgeLabel
        statusBadge.setBackgroundResource(status.backgroundRes)
        statusBadge.setTextColor(ctx.getColor(status.textColorRes))

        val ref = resolveReference(item)
        if (refText != null) {
            if (ref != "-") {
                refText.visibility = View.VISIBLE
                refText.text = "Ref: $ref"
            } else {
                refText.visibility = View.GONE
            }
        }

        snippetText.text = item.snippet
    }

    fun showDetailDialog(context: Context, item: NotificationHistoryItem) {
        val dateStr = formatTimestamp(item.timestamp, "EEEE, dd MMM yyyy HH:mm:ss")
        val amtStr = formatRupiah(item.amount, "Tidak ada nominal")
        val status = resolveStatus(item.status)
        val refStr = resolveReference(item)
        val appLabel = item.sourceName.ifBlank { item.pkg.substringAfterLast('.') }

        val message = """
            Nominal: $amtStr
            Status: ${status.detailLabel}
            Aplikasi Sumber: $appLabel (${item.pkg})
            Referensi: $refStr
            Waktu: $dateStr

            Ringkasan Notifikasi:
            ${item.snippet}
        """.trimIndent()

        AlertDialog.Builder(context)
            .setTitle("Detail Transaksi")
            .setMessage(message)
            .setPositiveButton("Tutup", null)
            .show()
    }
}
