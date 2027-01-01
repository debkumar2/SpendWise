package com.spendwise

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import org.json.JSONArray
import org.json.JSONObject

data class ParsedUpiDraftRecord(
  val id: String,
  val appPackage: String,
  val appName: String,
  val amount: Double,
  val type: String,
  val merchant: String,
  val suggestedCategoryName: String,
  val detectedAt: String,
  val fingerprintHash: String,
)

class SpendWiseLocalDb private constructor(context: Context) :
  SQLiteOpenHelper(context, DB_NAME, null, DB_VERSION) {

  override fun onCreate(db: SQLiteDatabase) {
    db.execSQL(
      """
      CREATE TABLE IF NOT EXISTS offline_queue (
        id TEXT PRIMARY KEY,
        action TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        status TEXT NOT NULL,
        error_message TEXT,
        created_at INTEGER NOT NULL
      )
      """.trimIndent(),
    )
    db.execSQL(
      """
      CREATE TABLE IF NOT EXISTS pending_upi_drafts (
        id TEXT PRIMARY KEY,
        app_package TEXT NOT NULL,
        app_name TEXT NOT NULL,
        amount REAL NOT NULL,
        type TEXT NOT NULL,
        merchant TEXT NOT NULL,
        suggested_category_name TEXT NOT NULL,
        detected_at TEXT NOT NULL,
        fingerprint_hash TEXT NOT NULL UNIQUE
      )
      """.trimIndent(),
    )
    db.execSQL(
      """
      CREATE TABLE IF NOT EXISTS cached_snapshots (
        cache_key TEXT PRIMARY KEY,
        json_value TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      )
      """.trimIndent(),
    )
    db.execSQL(
      """
      CREATE TABLE IF NOT EXISTS app_settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      )
      """.trimIndent(),
    )
  }

  override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) {
    onCreate(db)
  }

  @Synchronized
  fun enqueueOfflineMutation(id: String, action: String, payloadJson: String, createdAt: Long) {
    val values = ContentValues().apply {
      put("id", id)
      put("action", action)
      put("payload_json", payloadJson)
      put("status", "PENDING")
      putNull("error_message")
      put("created_at", createdAt)
    }
    writableDatabase.insertWithOnConflict(
      "offline_queue",
      null,
      values,
      SQLiteDatabase.CONFLICT_REPLACE,
    )
  }

  @Synchronized
  fun getOfflineQueueJson(): String {
    val array = JSONArray()
    readableDatabase.rawQuery(
      "SELECT id, action, payload_json, status, error_message, created_at FROM offline_queue ORDER BY created_at ASC",
      null,
    ).use { cursor ->
      while (cursor.moveToNext()) {
        val item = JSONObject().apply {
          put("id", cursor.getString(0))
          put("action", cursor.getString(1))
          put("payloadJson", cursor.getString(2))
          put("status", cursor.getString(3))
          if (cursor.isNull(4)) put("errorMessage", JSONObject.NULL)
          else put("errorMessage", cursor.getString(4))
          put("createdAt", cursor.getLong(5))
        }
        array.put(item)
      }
    }
    return array.toString()
  }

  @Synchronized
  fun markOfflineMutationStatus(id: String, status: String, errorMessage: String?) {
    val values = ContentValues().apply {
      put("status", status)
      if (errorMessage != null) put("error_message", errorMessage)
      else putNull("error_message")
    }
    writableDatabase.update("offline_queue", values, "id = ?", arrayOf(id))
  }

  @Synchronized
  fun deleteOfflineMutation(id: String) {
    writableDatabase.delete("offline_queue", "id = ?", arrayOf(id))
  }

  @Synchronized
  fun clearOfflineQueue() {
    writableDatabase.delete("offline_queue", null, null)
  }

  @Synchronized
  fun insertUpiDraftIfNew(draft: ParsedUpiDraftRecord): Boolean {
    readableDatabase.rawQuery(
      "SELECT id FROM pending_upi_drafts WHERE fingerprint_hash = ? LIMIT 1",
      arrayOf(draft.fingerprintHash),
    ).use { cursor ->
      if (cursor.moveToFirst()) {
        return false
      }
    }

    val values = ContentValues().apply {
      put("id", draft.id)
      put("app_package", draft.appPackage)
      put("app_name", draft.appName)
      put("amount", draft.amount)
      put("type", draft.type)
      put("merchant", draft.merchant)
      put("suggested_category_name", draft.suggestedCategoryName)
      put("detected_at", draft.detectedAt)
      put("fingerprint_hash", draft.fingerprintHash)
    }
    val rowId = writableDatabase.insertWithOnConflict(
      "pending_upi_drafts",
      null,
      values,
      SQLiteDatabase.CONFLICT_IGNORE,
    )
    // Retain at most 50 recent unconfirmed drafts locally for minimal data retention.
    writableDatabase.execSQL(
      """
      DELETE FROM pending_upi_drafts
      WHERE id NOT IN (
        SELECT id FROM pending_upi_drafts ORDER BY detected_at DESC LIMIT 50
      )
      """.trimIndent(),
    )
    return rowId != -1L
  }

  @Synchronized
  fun getPendingUpiDraftsJson(): String {
    val array = JSONArray()
    readableDatabase.rawQuery(
      """
      SELECT id, app_package, app_name, amount, type, merchant, suggested_category_name, detected_at, fingerprint_hash
      FROM pending_upi_drafts
      ORDER BY detected_at DESC
      """.trimIndent(),
      null,
    ).use { cursor ->
      while (cursor.moveToNext()) {
        val obj = JSONObject().apply {
          put("id", cursor.getString(0))
          put("appPackage", cursor.getString(1))
          put("appName", cursor.getString(2))
          put("amount", cursor.getDouble(3))
          put("type", cursor.getString(4))
          put("merchant", cursor.getString(5))
          put("suggestedCategoryName", cursor.getString(6))
          put("detectedAt", cursor.getString(7))
          put("fingerprintHash", cursor.getString(8))
        }
        array.put(obj)
      }
    }
    return array.toString()
  }

  @Synchronized
  fun dismissUpiDraft(id: String) {
    writableDatabase.delete("pending_upi_drafts", "id = ?", arrayOf(id))
  }

  @Synchronized
  fun clearPendingUpiDrafts() {
    writableDatabase.delete("pending_upi_drafts", null, null)
  }

  @Synchronized
  fun setCachedSnapshot(key: String, jsonValue: String) {
    val values = ContentValues().apply {
      put("cache_key", key)
      put("json_value", jsonValue)
      put("updated_at", System.currentTimeMillis())
    }
    writableDatabase.insertWithOnConflict(
      "cached_snapshots",
      null,
      values,
      SQLiteDatabase.CONFLICT_REPLACE,
    )
  }

  @Synchronized
  fun getCachedSnapshot(key: String): String? {
    readableDatabase.rawQuery(
      "SELECT json_value FROM cached_snapshots WHERE cache_key = ? LIMIT 1",
      arrayOf(key),
    ).use { cursor ->
      return if (cursor.moveToFirst()) cursor.getString(0) else null
    }
  }

  @Synchronized
  fun clearAllUserData() {
    writableDatabase.delete("offline_queue", null, null)
    writableDatabase.delete("pending_upi_drafts", null, null)
    writableDatabase.delete("cached_snapshots", null, null)
  }

  @Synchronized
  fun setSetting(key: String, value: String) {
    val values = ContentValues().apply {
      put("key", key)
      put("value", value)
    }
    writableDatabase.insertWithOnConflict(
      "app_settings",
      null,
      values,
      SQLiteDatabase.CONFLICT_REPLACE,
    )
  }

  @Synchronized
  fun getSetting(key: String): String? {
    readableDatabase.rawQuery(
      "SELECT value FROM app_settings WHERE key = ? LIMIT 1",
      arrayOf(key),
    ).use { cursor ->
      return if (cursor.moveToFirst()) cursor.getString(0) else null
    }
  }

  companion object {
    private const val DB_NAME = "spendwise_local.db"
    private const val DB_VERSION = 1

    @Volatile
    private var instance: SpendWiseLocalDb? = null

    fun getInstance(context: Context): SpendWiseLocalDb {
      return instance ?: synchronized(this) {
        instance ?: SpendWiseLocalDb(context.applicationContext).also { instance = it }
      }
    }
  }
}
