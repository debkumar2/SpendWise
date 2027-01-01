package com.spendwise

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.modules.core.PermissionAwareActivity
import com.facebook.react.modules.core.PermissionListener

class SpendWiseNotificationsModule(reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext) {

  override fun getName(): String = "SpendWiseNotifications"

  private fun ensureChannels() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val manager =
        reactApplicationContext.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      val alerts = NotificationChannel(
        CHANNEL_ALERTS,
        "Budget & Financial Alerts",
        NotificationManager.IMPORTANCE_HIGH,
      ).apply {
        description = "Budget threshold warnings and large transaction alerts"
      }
      val reminders = NotificationChannel(
        CHANNEL_REMINDERS,
        "Recurring & Sync Reminders",
        NotificationManager.IMPORTANCE_DEFAULT,
      ).apply {
        description = "Recurring payment reminders and statement import notifications"
      }
      manager.createNotificationChannel(alerts)
      manager.createNotificationChannel(reminders)
    }
  }

  @ReactMethod
  fun hasNotificationPermission(promise: Promise) {
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        val granted = ContextCompat.checkSelfPermission(
          reactApplicationContext,
          Manifest.permission.POST_NOTIFICATIONS,
        ) == PackageManager.PERMISSION_GRANTED
        promise.resolve(granted)
      } else {
        promise.resolve(
          NotificationManagerCompat.from(reactApplicationContext).areNotificationsEnabled(),
        )
      }
    } catch (e: Exception) {
      promise.reject("NOTIF_PERMISSION_ERROR", e.message, e)
    }
  }

  @ReactMethod
  fun requestNotificationPermission(promise: Promise) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
      promise.resolve(
        NotificationManagerCompat.from(reactApplicationContext).areNotificationsEnabled(),
      )
      return
    }

    val alreadyGranted = ContextCompat.checkSelfPermission(
      reactApplicationContext,
      Manifest.permission.POST_NOTIFICATIONS,
    ) == PackageManager.PERMISSION_GRANTED
    if (alreadyGranted) {
      promise.resolve(true)
      return
    }

    val activity = reactApplicationContext.currentActivity as? PermissionAwareActivity
    if (activity == null) {
      promise.resolve(false)
      return
    }

    activity.requestPermissions(
      arrayOf(Manifest.permission.POST_NOTIFICATIONS),
      REQUEST_POST_NOTIFICATIONS,
      PermissionListener { requestCode, _, grantResults ->
        if (requestCode == REQUEST_POST_NOTIFICATIONS) {
          val granted =
            grantResults.isNotEmpty() && grantResults[0] == PackageManager.PERMISSION_GRANTED
          promise.resolve(granted)
          true
        } else {
          false
        }
      },
    )
  }

  @ReactMethod
  fun showLocalNotification(
    title: String,
    body: String,
    channelId: String?,
    notificationId: Int,
    promise: Promise,
  ) {
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        val granted = ContextCompat.checkSelfPermission(
          reactApplicationContext,
          Manifest.permission.POST_NOTIFICATIONS,
        ) == PackageManager.PERMISSION_GRANTED
        if (!granted) {
          promise.resolve(false)
          return
        }
      }

      ensureChannels()
      val resolvedChannel =
        if (channelId == CHANNEL_REMINDERS) CHANNEL_REMINDERS else CHANNEL_ALERTS

      val notification = NotificationCompat.Builder(reactApplicationContext, resolvedChannel)
        .setSmallIcon(R.mipmap.ic_launcher)
        .setContentTitle(title)
        .setContentText(body)
        .setStyle(NotificationCompat.BigTextStyle().bigText(body))
        .setPriority(NotificationCompat.PRIORITY_HIGH)
        .setAutoCancel(true)
        .build()

      NotificationManagerCompat.from(reactApplicationContext).notify(notificationId, notification)
      promise.resolve(true)
    } catch (e: Exception) {
      promise.reject("NOTIF_DISPLAY_ERROR", e.message, e)
    }
  }

  companion object {
    const val CHANNEL_ALERTS = "spendwise_alerts"
    const val CHANNEL_REMINDERS = "spendwise_reminders"
    private const val REQUEST_POST_NOTIFICATIONS = 49102
  }
}
