package id.qrisku.forwarder

import android.annotation.SuppressLint
import android.content.Context
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import androidx.recyclerview.widget.RecyclerView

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
        fun bind(item: NotificationHistoryItem) {
            TransactionUiFormatter.bindHistoryCard(itemView, item)
        }
    }

    companion object {
        fun showDetailDialog(context: Context, item: NotificationHistoryItem) {
            TransactionUiFormatter.showDetailDialog(context, item)
        }
    }
}
