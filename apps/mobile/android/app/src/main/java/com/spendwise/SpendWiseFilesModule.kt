package com.spendwise

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.util.Base64
import androidx.core.content.FileProvider
import com.facebook.react.bridge.BaseActivityEventListener
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.io.ByteArrayOutputStream
import java.io.File

class SpendWiseFilesModule(reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext) {

  private var pendingSavePromise: Promise? = null
  private var pendingSaveBytes: ByteArray? = null

  private val activityListener = object : BaseActivityEventListener() {
    override fun onActivityResult(
      activity: Activity,
      requestCode: Int,
      resultCode: Int,
      data: Intent?,
    ) {
      if (requestCode != REQUEST_CREATE_DOCUMENT) return
      val promise = pendingSavePromise
      val bytes = pendingSaveBytes
      pendingSavePromise = null
      pendingSaveBytes = null

      if (promise == null || bytes == null) return
      if (resultCode != Activity.RESULT_OK || data?.data == null) {
        promise.resolve(false)
        return
      }

      try {
        val uri = data.data!!
        reactApplicationContext.contentResolver.openOutputStream(uri)?.use { out ->
          out.write(bytes)
          out.flush()
        } ?: run {
          promise.reject("FILE_WRITE_ERROR", "Unable to open output stream for selected file")
          return
        }
        promise.resolve(true)
      } catch (e: Exception) {
        promise.reject("FILE_SAVE_ERROR", e.message, e)
      }
    }
  }

  init {
    reactContext.addActivityEventListener(activityListener)
  }

  override fun getName(): String = "SpendWiseFiles"

  override fun invalidate() {
    super.invalidate()
    reactApplicationContext.removeActivityEventListener(activityListener)
  }

  private fun sanitizeFileName(rawName: String): String {
    return rawName.replace(Regex("""[^A-Za-z0-9._-]"""), "_").take(120).ifEmpty { "export.bin" }
  }

  private fun writeExportTempFile(fileName: String, bytes: ByteArray): File {
    val exportsDir = File(reactApplicationContext.cacheDir, "exports")
    if (!exportsDir.exists()) {
      exportsDir.mkdirs()
    }
    val targetFile = File(exportsDir, sanitizeFileName(fileName))
    targetFile.writeBytes(bytes)
    return targetFile
  }

  @ReactMethod
  fun shareBase64File(
    fileName: String,
    mimeType: String,
    base64Data: String,
    promise: Promise,
  ) {
    try {
      val bytes = Base64.decode(base64Data, Base64.DEFAULT)
      val file = writeExportTempFile(fileName, bytes)
      val authority = "${reactApplicationContext.packageName}.fileprovider"
      val contentUri = FileProvider.getUriForFile(reactApplicationContext, authority, file)

      val shareIntent = Intent(Intent.ACTION_SEND).apply {
        type = mimeType
        putExtra(Intent.EXTRA_STREAM, contentUri)
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
      }
      val chooser = Intent.createChooser(shareIntent, "Share $fileName").apply {
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      }
      reactApplicationContext.startActivity(chooser)
      promise.resolve(file.absolutePath)
    } catch (e: Exception) {
      promise.reject("FILE_SHARE_ERROR", e.message, e)
    }
  }

  @ReactMethod
  fun saveBase64File(
    fileName: String,
    mimeType: String,
    base64Data: String,
    promise: Promise,
  ) {
    val activity = reactApplicationContext.currentActivity
    if (activity == null) {
      promise.reject("NO_ACTIVITY", "Current activity is unavailable")
      return
    }
    if (pendingSavePromise != null) {
      promise.reject("SAVE_IN_PROGRESS", "Another file save dialog is already active")
      return
    }

    try {
      val bytes = Base64.decode(base64Data, Base64.DEFAULT)
      pendingSavePromise = promise
      pendingSaveBytes = bytes

      val intent = Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
        addCategory(Intent.CATEGORY_OPENABLE)
        type = mimeType
        putExtra(Intent.EXTRA_TITLE, sanitizeFileName(fileName))
      }
      activity.startActivityForResult(intent, REQUEST_CREATE_DOCUMENT)
    } catch (e: Exception) {
      pendingSavePromise = null
      pendingSaveBytes = null
      promise.reject("FILE_SAVE_LAUNCH_ERROR", e.message, e)
    }
  }

  @ReactMethod
  fun readTextFromUri(uriString: String, promise: Promise) {
    try {
      val uri = Uri.parse(uriString)
      val maxBytes = 5 * 1024 * 1024
      reactApplicationContext.contentResolver.openInputStream(uri)?.use { input ->
        val buffer = ByteArray(8192)
        val out = ByteArrayOutputStream()
        var total = 0
        while (true) {
          val read = input.read(buffer)
          if (read <= 0) break
          total += read
          if (total > maxBytes) {
            promise.reject("FILE_TOO_LARGE", "Selected file exceeds 5 MB limit")
            return
          }
          out.write(buffer, 0, read)
        }
        promise.resolve(out.toString(Charsets.UTF_8.name()))
      } ?: run {
        promise.reject("FILE_READ_ERROR", "Unable to open selected file")
      }
    } catch (e: Exception) {
      promise.reject("FILE_READ_ERROR", e.message, e)
    }
  }

  companion object {
    private const val REQUEST_CREATE_DOCUMENT = 49201
  }
}
