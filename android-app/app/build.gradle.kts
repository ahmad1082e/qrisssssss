plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "id.qrisku.forwarder"
    compileSdk = 34

    defaultConfig {
        applicationId = "id.qrisku.forwarder"
        minSdk = 24
        targetSdk = 34
        versionCode = 22
        versionName = "2.3.8"
    }

    val keystorePath = System.getenv("ANDROID_KEYSTORE_PATH")?.trim().orEmpty()
    val keystorePassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")?.trim().orEmpty()
    val releaseKeyAlias = System.getenv("ANDROID_KEY_ALIAS")?.trim().orEmpty()
    val releaseKeyPassword = System.getenv("ANDROID_KEY_PASSWORD")?.trim().orEmpty()
    val hasReleaseSigning = keystorePath.isNotEmpty() &&
        keystorePassword.isNotEmpty() &&
        releaseKeyAlias.isNotEmpty() &&
        releaseKeyPassword.isNotEmpty() &&
        file(keystorePath).exists()

    signingConfigs {
        if (hasReleaseSigning) {
            create("release") {
                storeFile = file(keystorePath)
                storePassword = keystorePassword
                keyAlias = releaseKeyAlias
                keyPassword = releaseKeyPassword
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
            if (hasReleaseSigning) {
                signingConfig = signingConfigs.getByName("release")
            } else {
                // Di CI, release tanpa signing secret wajib GAGAL,
                // bukan diam-diam debug-signed (APK seperti itu tidak
                // bisa dipasang sebagai update dan bisa ditandatangani
                // siapa pun). Lokal tetap boleh untuk pengembangan.
                val requireReleaseSigning =
                    System.getenv("FALYZX_REQUIRE_RELEASE_SIGNING") == "true" ||
                        System.getenv("CI") == "true"
                val isReleaseTask = gradle.startParameter.taskNames.any {
                    it.contains("Release")
                }
                if (requireReleaseSigning && isReleaseTask) {
                    throw GradleException(
                        "Signing secret release tidak lengkap di CI " +
                            "(ANDROID_KEYSTORE_PATH/PASSWORD, ANDROID_KEY_ALIAS, " +
                            "ANDROID_KEY_PASSWORD). Build release dibatalkan agar " +
                            "tidak menghasilkan APK debug-signed."
                    )
                }
                println("WARNING: Release signing secrets belum diset atau file keystore tidak ditemukan. APK release lokal ditandatangani dengan debug key.")
                signingConfig = signingConfigs.getByName("debug")
            }
        }
    }

    testOptions {
        unitTests.isReturnDefaultValues = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("com.google.android.material:material:1.12.0")
    implementation("androidx.cardview:cardview:1.0.0")
    implementation("androidx.recyclerview:recyclerview:1.3.2")
    implementation("androidx.swiperefreshlayout:swiperefreshlayout:1.1.0")
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    implementation("androidx.work:work-runtime-ktx:2.9.0")
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20240303")
}
