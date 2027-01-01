package com.spendwise

import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

class SpendWiseStorageModule(reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext) {

  private val db = SpendWiseLocalDb.getInstance(reactContext)

  override fun getName(): String = "SpendWiseStorage"

  @ReactMethod
  fun enqueueOfflineMutation(
    id: String,
    action: String,
    payloadJson: String,
    createdAtMs: Double,
    promise: Promise,
  ) {
    try {
      db.enqueueOfflineMutation(id, action, payloadJson, createdAtMs.toLong())
      promise.resolve(true)
    } catch (e: Exception) {
      promise.reject("SQLITE_ENQUEUE_ERROR", e.message, e)
    }
  }

  @ReactMethod
  fun getOfflineQueue(promise: Promise) {
    try {
      promise.resolve(db.getOfflineQueueJson())
    } catch (e: Exception) {
      promise.reject("SQLITE_READ_ERROR", e.message, e)
    }
  }

  @ReactMethod
  fun markOfflineMutationSynced(id: String, promise: Promise) {
    try {
      db.deleteOfflineMutation(id)
      promise.resolve(true)
    } catch (e: Exception) {
      promise.reject("SQLITE_UPDATE_ERROR", e.message, e)
    }
  }

  @ReactMethod
  fun markOfflineMutationFailed(id: String, errorMessage: String, promise: Promise) {
    try {
      db.markOfflineMutationStatus(id, "FAILED", errorMessage)
      promise.resolve(true)
    } catch (e: Exception) {
      promise.reject("SQLITE_UPDATE_ERROR", e.message, e)
    }
  }

  @ReactMethod
  fun clearOfflineQueue(promise: Promise) {
    try {
      db.clearOfflineQueue()
      promise.resolve(true)
    } catch (e: Exception) {
      promise.reject("SQLITE_CLEAR_ERROR", e.message, e)
    }
  }

  @ReactMethod
  fun setCachedSnapshot(key: String, jsonValue: String, promise: Promise) {
    try {
      db.setCachedSnapshot(key, jsonValue)
      promise.resolve(true)
    } catch (e: Exception) {
      promise.reject("SQLITE_CACHE_WRITE_ERROR", e.message, e)
    }
  }

  @ReactMethod
  fun getCachedSnapshot(key: String, promise: Promise) {
    try {
      promise.resolve(db.getCachedSnapshot(key))
    } catch (e: Exception) {
      promise.reject("SQLITE_CACHE_READ_ERROR", e.message, e)
    }
  }

  @ReactMethod
  fun clearAllLocalData(promise: Promise) {
    try {
      db.clearAllUserData()
      promise.resolve(true)
    } catch (e: Exception) {
      promise.reject("SQLITE_WIPE_ERROR", e.message, e)
    }
  }
}
