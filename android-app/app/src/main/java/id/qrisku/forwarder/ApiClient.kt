package id.qrisku.forwarder

import okhttp3.ConnectionPool
import okhttp3.OkHttpClient
import java.util.concurrent.TimeUnit

/**
 * Singleton HTTP Client berbasis OkHttp 4 dengan Persistent Connection Pooling (Keep-Alive) & HTTP/2.
 * Meniru arsitektur Casaku agar transmisi notifikasi mutasi berlangsung instan (sub-100ms)
 * tanpa overhead handshake TCP/TLS berulang.
 */
object ApiClient {
    val client: OkHttpClient by lazy {
        OkHttpClient.Builder()
            .connectionPool(ConnectionPool(10, 5, TimeUnit.MINUTES))
            .connectTimeout(6, TimeUnit.SECONDS)
            .readTimeout(8, TimeUnit.SECONDS)
            .writeTimeout(8, TimeUnit.SECONDS)
            .retryOnConnectionFailure(true)
            .build()
    }
}
