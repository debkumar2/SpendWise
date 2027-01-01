package com.spendwise

import android.app.Notification
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification

class SpendWiseNotificationListenerService : NotificationListenerService() {

  override fun onNotificationPosted(sbn: StatusBarNotification?) {
    if (sbn == null) return
    val db = SpendWiseLocalDb.getInstance(applicationContext)
    if (db.getSetting(SpendWiseUpiModule.SETTING_UPI_ENABLED) != "true") {
      return
    }

    val extras = sbn.notification?.extras ?: return
    val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString().orEmpty()
    val bigText = extras.getCharSequence(Notification.EXTRA_BIG_TEXT)?.toString()
    val text = extras.getCharSequence(Notification.EXTRA_TEXT)?.toString()
    val body = (bigText ?: text).orEmpty()

    val parsed = UpiNotificationParser.parse(
      packageName = sbn.packageName.orEmpty(),
      title = title,
      body = body,
      postTimeMs = sbn.postTime,
    ) ?: return

    val inserted = db.insertUpiDraftIfNew(parsed)
    if (inserted) {
      SpendWiseUpiModule.emitDraftDetected(parsed)
    }
  }
}
