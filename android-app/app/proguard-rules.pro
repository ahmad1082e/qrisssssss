# Keep attributes needed for reflection, annotations, and readable stack traces
-keepattributes Signature,*Annotation*,SourceFile,LineNumberTable

# Manifest-referenced Android components (Activities, Services, BroadcastReceivers)
-keep public class id.qrisku.forwarder.LoginActivity
-keep public class id.qrisku.forwarder.MainActivity
-keep public class id.qrisku.forwarder.DiagnosticActivity
-keep public class id.qrisku.forwarder.PaymentNotificationListener
-keep public class id.qrisku.forwarder.BootReceiver
-keep public class id.qrisku.forwarder.RestartReceiver

# WorkManager & app Worker classes instantiated via reflection
-keep class id.qrisku.forwarder.HeartbeatWorker {
    public <init>(android.content.Context, androidx.work.WorkerParameters);
}
-keep class id.qrisku.forwarder.QueueSyncWorker {
    public <init>(android.content.Context, androidx.work.WorkerParameters);
}
-keep class * extends androidx.work.Worker {
    public <init>(android.content.Context, androidx.work.WorkerParameters);
}
-keep class * extends androidx.work.CoroutineWorker {
    public <init>(android.content.Context, androidx.work.WorkerParameters);
}
-keep class * extends androidx.work.ListenableWorker {
    public <init>(android.content.Context, androidx.work.WorkerParameters);
}
-keepclassmembers class * extends androidx.work.WorkerParameters { *; }

# OkHttp / Okio
-dontwarn okhttp3.**
-dontwarn okio.**
-dontwarn javax.annotation.**
-dontwarn org.conscrypt.**
-keepnames class okhttp3.internal.publicsuffix.PublicSuffixDatabase
