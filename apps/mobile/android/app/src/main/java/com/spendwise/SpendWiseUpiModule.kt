package com.spendwise

import android.content.ComponentName
import android.content.Intent
import android.provider.Settings
import androidx.core.app.NotificationManagerCompat
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.modules.core.DeviceEventManagerModule
import java.lang.ref.WeakReference

class SpendWiseUpiModule(reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext) {

  private val db = SpendWiseLocalDb.getInstance(reactContext)

  init {
    activeReactContext = WeakReference(reactContext)
  }

  override fun getName(): String = "SpendWiseUpi"

  override fun invalidate() {
    super.invalidate()
    activeReactContext = WeakReference(null)
  }

  @ReactMethod
  fun isNotificationAccessGranted(promise: Promise) {
    try {
      val enabledPackages = NotificationManagerCompat.getEnabledListenerPackages(reactApplicationContext)
      if (enabledPackages.contains(reactApplicationContext.packageName)) {
        promise.resolve(true)
        return
      }
      val component = ComponentName(
        reactApplicationContext,
        SpendWiseNotificationListenerService::class.java,
      )
      val flat = Settings.Secure.getString(
        reactApplicationContext.contentResolver,
        "enabled_notification_listeners",
      ).orEmpty()
      promise.resolve(flat.contains(component.flattenToString()))
    } catch (e: Exception) {
      promise.reject("UPI_PERMISSION_CHECK_ERROR", e.message, e)
    }
  }

  @ReactMethod
  fun openNotificationAccessSettings(promise: Promise) {
    try {
      val intent = Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS).apply {
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      }
      reactApplicationContext.startActivity(intent)
      promise.resolve(true)
    } catch (e: Exception) {
      promise.reject("UPI_SETTINGS_OPEN_ERROR", e.message, e)
    }
  }

  @ReactMethod
  fun isDetectionEnabled(promise: Promise) {
    try {
      promise.resolve(db.getSetting(SETTING_UPI_ENABLED) == "true")
    } catch (e: Exception) {
      promise.reject("UPI_SETTING_READ_ERROR", e.message, e)
    }
  }

  @ReactMethod
  fun setDetectionEnabled(enabled: Boolean, promise: Promise) {
    try {
      db.setSetting(SETTING_UPI_ENABLED, if (enabled) "true" else "false")
      promise.resolve(enabled)
    } catch (e: Exception) {
      promise.reject("UPI_SETTING_WRITE_ERROR", e.message, e)
    }
  }

  @ReactMethod
  fun isAutoRecordEnabled(promise: Promise) {
    try {
      val stored = db.getSetting(SETTING_AUTO_RECORD_ENABLED)
      promise.resolve(stored != "false")
    } catch (e: Exception) {
      promise.reject("UPI_SETTING_READ_ERROR", e.message, e)
    }
  }

  @ReactMethod
  fun setAutoRecordEnabled(enabled: Boolean, promise: Promise) {
    try {
      db.setSetting(SETTING_AUTO_RECORD_ENABLED, if (enabled) "true" else "false")
      promise.resolve(enabled)
    } catch (e: Exception) {
      promise.reject("UPI_SETTING_WRITE_ERROR", e.message, e)
    }
  }

  @ReactMethod
  fun getPendingDrafts(promise: Promise) {
    try {
      promise.resolve(db.getPendingUpiDraftsJson())
    } catch (e: Exception) {
      promise.reject("UPI_DRAFTS_READ_ERROR", e.message, e)
    }
  }

  @ReactMethod
  fun dismissDraft(id: String, promise: Promise) {
    try {
      db.dismissUpiDraft(id)
      promise.resolve(true)
    } catch (e: Exception) {
      promise.reject("UPI_DRAFT_DISMISS_ERROR", e.message, e)
    }
  }

  @ReactMethod
  fun clearDrafts(promise: Promise) {
    try {
      db.clearPendingUpiDrafts()
      promise.resolve(true)
    } catch (e: Exception) {
      promise.reject("UPI_DRAFTS_CLEAR_ERROR", e.message, e)
    }
  }

  @ReactMethod
  fun addListener(@Suppress("UNUSED_PARAMETER") eventName: String) {
    // Required by React Native NativeEventEmitter
  }

  @ReactMethod
  fun removeListeners(@Suppress("UNUSED_PARAMETER") count: Int) {
    // Required by React Native NativeEventEmitter
  }

  companion object {
    const val SETTING_UPI_ENABLED = "upi_detection_enabled"
    const val SETTING_AUTO_RECORD_ENABLED = "upi_auto_record_enabled"
    const val EVENT_DRAFT_DETECTED = "SpendWiseUpiDraftDetected"

    @Volatile
    private var activeReactContext = WeakReference<ReactApplicationContext>(null)

    fun emitDraftDetected(draft: ParsedUpiDraftRecord) {
      val ctx = activeReactContext.get() ?: return
      if (!ctx.hasActiveReactInstance()) return
      try {
        val params = Arguments.createMap().apply {
          putString("id", draft.id)
          putString("appPackage", draft.appPackage)
          putString("appName", draft.appName)
          putDouble("amount", draft.amount)
          putString("type", draft.type)
          putString("merchant", draft.merchant)
          putString("suggestedCategoryName", draft.suggestedCategoryName)
          putString("detectedAt", draft.detectedAt)
          putString("fingerprintHash", draft.fingerprintHash)
        }
        ctx
          .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
          .emit(EVENT_DRAFT_DETECTED, params)
      } catch (_: Exception) {
        // Ignore if JS bridge is tearing down
      }
    }
  }
}
