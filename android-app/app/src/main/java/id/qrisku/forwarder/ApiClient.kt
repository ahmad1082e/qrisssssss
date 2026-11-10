package id.qrisku.forwarder

import okhttp3.ConnectionPool
import okhttp3.OkHttpClient
import java.util.concurrent.TimeUnit

/**
 * Singleton HTTP Client berbasis OkHttp 4 dengan Persistent Connection Pooling (Keep-Alive) & HTTP/2.
 * Menjamin transmisi notifikasi mutasi dan verifikasi API Key tetap cepat serta stabil di jaringan seluler.
 */
object ApiClient {
    val client: OkHttpClient by lazy {
        OkHttpClient.Builder()
            .connectionPool(ConnectionPool(10, 5, TimeUnit.MINUTES))
            .connectTimeout(8, TimeUnit.SECONDS)
            .readTimeout(12, TimeUnit.SECONDS)
            .writeTimeout(12, TimeUnit.SECONDS)
            .retryOnConnectionFailure(true)
            .build()
    }
}
