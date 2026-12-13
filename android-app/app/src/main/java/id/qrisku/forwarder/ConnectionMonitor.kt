package id.qrisku.forwarder

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import android.os.Handler
import android.os.Looper
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.util.UUID
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.concurrent.thread

/**
 * Pemantau konektivitas jaringan real-time dan pengukur latensi gateway melalui HTTPS POST JSON.
 */
object ConnectionMonitor {

    interface ConnectionListener {
        fun onNetworkChanged(isConnected: Boolean, networkType: String)
        fun onPingCompleted(latencyMs: Long, isSuccess: Boolean)
    }

    private val JSON_MEDIA_TYPE = "application/json; charset=utf-8".toMediaType()
    private val listeners = CopyOnWriteArrayList<ConnectionListener>()
    private var isConnected = false
    private var networkType = "Memeriksa..."
    private val isRegistered = AtomicBoolean(false)
    private val mainHandler = Handler(Looper.getMainLooper())

    fun addListener(listener: ConnectionListener) {
        listeners.add(listener)
        listener.onNetworkChanged(isConnected, networkType)
    }

    fun removeListener(listener: ConnectionListener) {
        listeners.remove(listener)
    }

    fun register(context: Context) {
        if (!isRegistered.compareAndSet(false, true)) return
        val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager ?: run {
            isRegistered.set(false)
            return
        }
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
                    pingServer(context)
                    if (Prefs.isCaptureEnabled(context) &&
                        OfflineQueue.countForKey(
                            context, QueueIdentity.keyHash(Prefs.getLicense(context))
                        ) > 0 && Prefs.isSessionValid(context)
                    ) {
                        QueueSyncWorker.enqueue(context)
                    }
                }

                override fun onLost(network: Network) {
                    isConnected = false
                    networkType = "Terputus (Offline)"
                    notifyNetworkChanged(false, networkType)
                }
            })
        } catch (_: Exception) {
            isRegistered.set(false)
        }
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
     * Mengukur latensi jaringan ke server FALYZX Gateway menggunakan POST JSON & Bearer Auth.
     */
    fun pingServer(context: Context, callback: ((Long, Boolean) -> Unit)? = null) {
        val base = NotificationDeliveryManager.normalizeBaseUrl(Prefs.getBaseUrl(context))
        val license = Prefs.getLicense(context)
        if (base.isBlank()) {
            notifyPing(-1L, false)
            callback?.invoke(-1L, false)
            return
        }

        thread {
            val start = System.currentTimeMillis()
            val (latency, success) = try {
                val corrId = "ping_" + UUID.randomUUID().toString()
                val jsonBody = JSONObject().apply {
                    put("source", "PING")
                    put("text", "PING")
                    put("device_id", DeviceManager.getDeviceId(context))
                    put("correlation_id", corrId)
                }

                val builder = Request.Builder()
                    .url("$base/api/public/ingest/notification")
                    .post(jsonBody.toString().toRequestBody(JSON_MEDIA_TYPE))
                    .header("User-Agent", "Falyzx-Forwarder")
                    .header("X-Correlation-Id", corrId)
                    .header("Content-Type", "application/json")

                if (license.isNotBlank()) {
                    builder.header("Authorization", "Bearer $license")
                    builder.header("X-License-Key", license)
                }

                ApiClient.client.newCall(builder.build()).execute().use { response ->
                    val lat = System.currentTimeMillis() - start
                    val ok = response.code in 200..499
                    NotificationDiagnostics.setServerReachable(context, ok)
                    if (license.isNotBlank()) {
                        if (response.code == 401 || response.code == 403) {
                            Prefs.setSessionValid(
                                context,
                                false,
                                "API Key ditolak server saat ping (HTTP ${response.code})."
                            )
                        } else if (response.isSuccessful) {
                            Prefs.setSessionValid(context, true)
                        }
                    }
                    lat to ok
                }
            } catch (e: Exception) {
                NotificationDiagnostics.setServerReachable(context, false, e.message ?: "Ping timeout")
                -1L to false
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
