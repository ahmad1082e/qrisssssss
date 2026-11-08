package id.qrisku.forwarder

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import android.os.Handler
import android.os.Looper
import okhttp3.Request
import java.net.URLEncoder
import java.util.concurrent.CopyOnWriteArrayList
import kotlin.concurrent.thread

/**
 * Pemantau konektivitas jaringan real-time dan pengukur latensi gateway.
 */
object ConnectionMonitor {

    interface ConnectionListener {
        fun onNetworkChanged(isConnected: Boolean, networkType: String)
        fun onPingCompleted(latencyMs: Long, isSuccess: Boolean)
    }

    private val listeners = CopyOnWriteArrayList<ConnectionListener>()
    private var isConnected = false
    private var networkType = "Memeriksa..."
    private val mainHandler = Handler(Looper.getMainLooper())

    fun addListener(listener: ConnectionListener) {
        listeners.add(listener)
        listener.onNetworkChanged(isConnected, networkType)
    }

    fun removeListener(listener: ConnectionListener) {
        listeners.remove(listener)
    }

    fun register(context: Context) {
        val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager ?: return
        val builder = NetworkRequest.Builder()

        try {
            cm.registerNetworkCallback(builder.build(), object : ConnectivityManager.NetworkCallback() {
                override fun onAvailable(network: Network) {
                    val caps = cm.getNetworkCapabilities(network)
                    val type = when {
                        caps?.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) == true -> "WiFi"
                        caps?.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) == true -> "Seluler / Data"
                        caps?.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET) == true -> "Ethernet"
                        else -> "Online"
                    }
                    isConnected = true
                    networkType = type
                    notifyNetworkChanged(true, type)
                    // Picu ping otomatis saat jaringan pulih
                    pingServer(context)
                }

                override fun onLost(network: Network) {
                    isConnected = false
                    networkType = "Terputus (Offline)"
                    notifyNetworkChanged(false, networkType)
                }
            })
        } catch (_: Exception) {}
    }

    private fun notifyNetworkChanged(connected: Boolean, type: String) {
        mainHandler.post {
            for (listener in listeners) {
                listener.onNetworkChanged(connected, type)
            }
        }
    }

    private fun notifyPing(latency: Long, success: Boolean) {
        mainHandler.post {
            for (listener in listeners) {
                listener.onPingCompleted(latency, success)
            }
        }
    }

    /**
     * Mengukur latensi jaringan ke server Factqris Gateway dalam satuan milidetik (ms).
     */
    fun pingServer(context: Context, callback: ((Long, Boolean) -> Unit)? = null) {
        val base = Prefs.getBaseUrl(context).trim().trimEnd('/')
        val license = Prefs.getLicense(context)
        if (base.isBlank()) {
            notifyPing(-1L, false)
            callback?.invoke(-1L, false)
            return
        }

        thread {
            val start = System.currentTimeMillis()
            var success = false
            var latency = -1L
            try {
                var urlStr = base
                if (!urlStr.startsWith("http://") && !urlStr.startsWith("https://")) {
                    urlStr = "https://$urlStr"
                }
                urlStr += "/api/public/ingest/notification?key=" +
                        URLEncoder.encode(license.ifBlank { "csk_test" }, "UTF-8") +
                        "&source=PING&text=PING"

                val request = Request.Builder()
                    .url(urlStr)
                    .header("User-Agent", "Factqris-Connection-Monitor")
                    .build()

                ApiClient.client.newCall(request).execute().use { response ->
                    latency = System.currentTimeMillis() - start
                    // Server merespons (baik 200, 401, dll) membuktikan host hidup
                    success = response.code in 200..499
                }
            } catch (_: Exception) {
                latency = -1L
                success = false
            }

            if (success && latency >= 0) {
                Prefs.setLastPingMs(context, latency)
            }

            notifyPing(latency, success)
            mainHandler.post {
                callback?.invoke(latency, success)
            }
        }
    }
}
