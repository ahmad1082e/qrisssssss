/**
 * Single source of truth untuk versi rilis.
 * Web dan APK Factqris Forwarder memakai nomor yang sama supaya merchant tahu
 * APK mana yang cocok dengan license key / server yang sedang berjalan.
 *
 * Kalau versi ini dinaikkan, naikkan juga di android-app/app/build.gradle.kts
 * (versionName = APP_VERSION, versionCode = APP_VERSION_CODE).
 */
export const APP_VERSION = "2.1.0";
export const APP_VERSION_CODE = 12;

/** Versi APK paling lama yang masih didukung server. */
export const MIN_SUPPORTED_APK_VERSION = "1.2.0";
