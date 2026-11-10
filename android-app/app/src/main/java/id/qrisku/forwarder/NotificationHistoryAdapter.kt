package id.qrisku.forwarder

import android.annotation.SuppressLint
import android.content.Context
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.TextView
import androidx.appcompat.app.AlertDialog
import androidx.recyclerview.widget.RecyclerView
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

class NotificationHistoryAdapter(
    private val onItemClick: ((NotificationHistoryItem) -> Unit)? = null
) : RecyclerView.Adapter<NotificationHistoryAdapter.ViewHolder>() {

    private val items = mutableListOf<NotificationHistoryItem>()

    @SuppressLint("NotifyDataSetChanged")
    fun submitList(newItems: List<NotificationHistoryItem>) {
        items.clear()
        items.addAll(newItems)
        notifyDataSetChanged()
    }

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): ViewHolder {
        val view = LayoutInflater.from(parent.context)
            .inflate(R.layout.item_notification_history, parent, false)
        return ViewHolder(view)
    }

    override fun onBindViewHolder(holder: ViewHolder, position: Int) {
        val item = items[position]
        holder.bind(item)
        holder.itemView.setOnClickListener {
            if (onItemClick != null) {
                onItemClick.invoke(item)
            } else {
                showDetailDialog(holder.itemView.context, item)
            }
        }
    }

    override fun getItemCount(): Int = items.size

    class ViewHolder(itemView: View) : RecyclerView.ViewHolder(itemView) {
        private val sourceBadge: TextView = itemView.findViewById(R.id.itemSourceBadge)
        private val timeText: TextView = itemView.findViewById(R.id.itemTimeText)
        private val statusBadge: TextView = itemView.findViewById(R.id.itemStatusBadge)
        private val amountText: TextView = itemView.findViewById(R.id.itemAmountText)
        private val snippetText: TextView = itemView.findViewById(R.id.itemSnippetText)

        fun bind(item: NotificationHistoryItem) {
            sourceBadge.text = item.sourceName.ifBlank { item.pkg.substringAfterLast('.') }

            // Waktu transaksi
            val timeFmt = SimpleDateFormat("dd/MM HH:mm", Locale.getDefault())
            timeText.text = timeFmt.format(Date(item.timestamp))

            // Nominal Rupiah
            if (item.amount > 0) {
                amountText.text = "Rp %,d".format(item.amount).replace(',', '.')
                amountText.visibility = View.VISIBLE
            } else {
                amountText.text = "Info Notifikasi"
            }

            // Status Badge
            when {
                item.status.contains("MATCHED", ignoreCase = true) || item.status.contains("LUNAS", ignoreCase = true) -> {
                    statusBadge.text = "LUNAS"
                    statusBadge.setBackgroundResource(R.drawable.bg_pill_connected)
                    statusBadge.setTextColor(itemView.context.getColor(R.color.color_emerald_text))
                }
                item.status.contains("VERIFICATION", ignoreCase = true) || item.status.contains("REVIEW", ignoreCase = true) -> {
                    statusBadge.text = "VERIFIKASI"
                    statusBadge.setBackgroundResource(R.drawable.bg_pill_pending)
                    statusBadge.setTextColor(itemView.context.getColor(R.color.color_amber_text))
                }
                item.status.contains("UNMATCHED", ignoreCase = true) -> {
                    statusBadge.text = "TIDAK COCOK"
                    statusBadge.setBackgroundResource(R.drawable.bg_button_outline)
                    statusBadge.setTextColor(itemView.context.getColor(R.color.color_text_muted))
                }
                item.status.contains("EVENT_RECEIVED", ignoreCase = true) || item.status.contains("SUCCESS", ignoreCase = true) || item.status.contains("DELIVERED", ignoreCase = true) -> {
                    statusBadge.text = "TERSIMPAN"
                    statusBadge.setBackgroundResource(R.drawable.bg_pill_connected)
                    statusBadge.setTextColor(itemView.context.getColor(R.color.color_emerald_text))
                }
                item.status.contains("QUEUED", ignoreCase = true) || item.status.contains("PENDING", ignoreCase = true) || item.status.contains("SENDING", ignoreCase = true) -> {
                    statusBadge.text = "ANTREAN"
                    statusBadge.setBackgroundResource(R.drawable.bg_pill_pending)
                    statusBadge.setTextColor(itemView.context.getColor(R.color.color_amber_text))
                }
                item.status.contains("ERROR", ignoreCase = true) || item.status.contains("FAIL", ignoreCase = true) -> {
                    statusBadge.text = "GAGAL KIRIM"
                    statusBadge.setBackgroundResource(R.drawable.bg_pill_disconnected)
                    statusBadge.setTextColor(itemView.context.getColor(R.color.color_rose_text))
                }
                else -> {
                    statusBadge.text = item.status.take(12)
                    statusBadge.setBackgroundResource(R.drawable.bg_button_outline)
                    statusBadge.setTextColor(itemView.context.getColor(R.color.color_text_muted))
                }
            }

            // Snippet privasi
            snippetText.text = item.snippet
        }
    }

    companion object {
        fun showDetailDialog(context: Context, item: NotificationHistoryItem) {
            val dateStr = SimpleDateFormat("EEEE, dd MMMM yyyy HH:mm:ss", Locale("id", "ID"))
                .format(Date(item.timestamp))
            val amtStr = if (item.amount > 0) "Rp %,d".format(item.amount).replace(',', '.') else "Tidak Ada Nominal"

            val message = """
                Aplikasi Sumber: ${item.sourceName} (${item.pkg})
                Nominal: $amtStr
                Status: ${item.status}
                Waktu: $dateStr

                Isi Notifikasi:
                ${item.snippet}
            """.trimIndent()

            AlertDialog.Builder(context)
                .setTitle("Detail Transaksi Mutasi")
                .setMessage(message)
                .setPositiveButton("Tutup", null)
                .show()
        }
    }
}
