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
 * Baris riwayat selalu: nominal, status kirim, sumber, jam.
 * Hijau hanya untuk Lunas, biru untuk Terkirim, kuning Menunggu, merah Gagal.
 * Semua teks dari strings.xml.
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

    enum class StatusKind {
        PAID, SENT, WAITING_REVIEW, WAITING_QUEUE, UNMATCHED, FAILED, UNKNOWN
    }

    /**
     * Cocokkan status secara eksak. "UNMATCHED" mengandung "MATCHED",
     * jadi pencarian substring membuat pembayaran tidak cocok tampil
     * Lunas. Fungsi murni ini diuji unit test tanpa Context.
     */
    fun resolveStatusKind(rawStatus: String): StatusKind {
        return when (rawStatus.trim().uppercase(Locale.ROOT)) {
            "MATCHED", "LUNAS", "PAID", "SETTLED" -> StatusKind.PAID
            "EVENT_RECEIVED", "SUCCESS", "DELIVERED", "SENT" -> StatusKind.SENT
            "NEEDS_VERIFICATION", "NEEDS_REVIEW", "REVIEW", "VERIFICATION" ->
                StatusKind.WAITING_REVIEW
            "QUEUED", "PENDING", "SENDING" -> StatusKind.WAITING_QUEUE
            "UNMATCHED" -> StatusKind.UNMATCHED
            "DELIVERY_FAILED", "FAILED", "FAILED_PERMANENT", "DECRYPT_FAILED",
            "ERROR", "IGNORED", "DEVICE_REVOKED" -> StatusKind.FAILED
            else -> StatusKind.UNKNOWN
        }
    }

    fun resolveStatus(context: Context, rawStatus: String): StatusPresentation {
        return when (resolveStatusKind(rawStatus)) {
            StatusKind.PAID -> StatusPresentation(
                badgeLabel = context.getString(R.string.status_paid),
                detailLabel = context.getString(R.string.detail_paid),
                backgroundRes = R.drawable.bg_pill_connected,
                textColorRes = R.color.color_emerald_text,
                category = StatusCategory.SUCCESS
            )
            StatusKind.SENT -> StatusPresentation(
                badgeLabel = context.getString(R.string.status_sent),
                detailLabel = context.getString(R.string.detail_sent),
                backgroundRes = R.drawable.bg_pill_neutral,
                textColorRes = R.color.color_blue_text,
                category = StatusCategory.SUCCESS
            )
            StatusKind.WAITING_REVIEW -> StatusPresentation(
                badgeLabel = context.getString(R.string.status_waiting),
                detailLabel = context.getString(R.string.detail_waiting_review),
                backgroundRes = R.drawable.bg_pill_pending,
                textColorRes = R.color.color_amber_text,
                category = StatusCategory.PENDING
            )
            StatusKind.WAITING_QUEUE -> StatusPresentation(
                badgeLabel = context.getString(R.string.status_waiting),
                detailLabel = context.getString(R.string.detail_waiting_queue),
                backgroundRes = R.drawable.bg_pill_pending,
                textColorRes = R.color.color_amber_text,
                category = StatusCategory.PENDING
            )
            StatusKind.UNMATCHED -> StatusPresentation(
                badgeLabel = context.getString(R.string.status_failed),
                detailLabel = context.getString(R.string.detail_failed_unmatched),
                backgroundRes = R.drawable.bg_pill_disconnected,
                textColorRes = R.color.color_rose_text,
                category = StatusCategory.FAILED
            )
            StatusKind.FAILED -> StatusPresentation(
                badgeLabel = context.getString(R.string.status_failed),
                detailLabel = context.getString(R.string.detail_failed_send),
                backgroundRes = R.drawable.bg_pill_disconnected,
                textColorRes = R.color.color_rose_text,
                category = StatusCategory.FAILED
            )
            StatusKind.UNKNOWN -> StatusPresentation(
                badgeLabel = context.getString(R.string.status_waiting),
                detailLabel = context.getString(
                    R.string.detail_waiting_unknown,
                    rawStatus.ifBlank { context.getString(R.string.status_unknown) }
                ),
                backgroundRes = R.drawable.bg_pill_neutral,
                textColorRes = R.color.color_text_secondary,
                category = StatusCategory.PENDING
            )
        }
    }

    fun formatRupiah(context: Context, amount: Long, emptyLabel: String): String {
        if (amount <= 0L) return emptyLabel
        val grouped = "%,d".format(Locale.US, amount).replace(',', '.')
        return context.getString(R.string.amount_rupiah, grouped)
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
        amountText.text = formatRupiah(ctx, item.amount, ctx.getString(R.string.amount_info))

        val status = resolveStatus(ctx, item.status)
        statusBadge.text = status.badgeLabel
        statusBadge.setBackgroundResource(status.backgroundRes)
        statusBadge.setTextColor(ctx.getColor(status.textColorRes))

        val ref = resolveReference(item)
        if (refText != null) {
            if (ref != "-") {
                refText.visibility = View.VISIBLE
                refText.text = ctx.getString(R.string.ref_label, ref)
            } else {
                refText.visibility = View.GONE
            }
        }

        snippetText.text = item.snippet
    }

    fun showDetailDialog(context: Context, item: NotificationHistoryItem) {
        val dateStr = formatTimestamp(item.timestamp, "EEEE, dd MMM yyyy HH:mm:ss")
        val amtStr = formatRupiah(context, item.amount, context.getString(R.string.amount_none))
        val status = resolveStatus(context, item.status)
        val refStr = resolveReference(item)
        val appLabel = item.sourceName.ifBlank { item.pkg.substringAfterLast('.') }

        val message = context.getString(
            R.string.dialog_detail_message,
            amtStr,
            status.detailLabel,
            appLabel,
            item.pkg,
            refStr,
            dateStr,
            item.snippet
        )

        AlertDialog.Builder(context)
            .setTitle(R.string.dialog_detail_title)
            .setMessage(message)
            .setPositiveButton(R.string.action_close, null)
            .show()
    }
}
