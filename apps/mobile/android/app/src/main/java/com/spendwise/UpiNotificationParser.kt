package com.spendwise

import java.security.MessageDigest
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.UUID

object UpiNotificationParser {
  private val supportedApps = mapOf(
    "com.google.android.apps.nbu.paisa.user" to "Google Pay",
    "com.phonepe.app" to "PhonePe",
    "net.one97.paytm" to "Paytm",
    "in.org.npci.upiapp" to "BHIM",
    "in.amazon.mShop.android.shopping" to "Amazon Pay",
  )

  private val sensitivePattern = Regex(
    """\b(otp|one[\s-]*time[\s-]*password|verification[\s-]*code|cvv|mpin|upi[\s-]*pin|password|passcode|login[\s-]*code)\b""",
    RegexOption.IGNORE_CASE,
  )

  private val amountPattern = Regex(
    """(?:₹|rs\.?|inr)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)""",
    RegexOption.IGNORE_CASE,
  )

  private val expenseHintPattern = Regex(
    """\b(paid|sent|debited|spent|payment\s+to|transferred\s+to|purchase\s+at)\b""",
    RegexOption.IGNORE_CASE,
  )

  private val incomeHintPattern = Regex(
    """\b(received|credited|deposited|cashback|refund|payment\s+from)\b""",
    RegexOption.IGNORE_CASE,
  )

  private val merchantPattern = Regex(
    """\b(?:paid\s+to|sent\s+to|transferred\s+to|received\s+from|payment\s+to|at|to|from)\s+([A-Za-z0-9][A-Za-z0-9 &._'-]{1,40})""",
    RegexOption.IGNORE_CASE,
  )

  private val merchantTrailingNoise = Regex(
    """\b(via|using|on|upi|ref|a/c|account|your|is|was|for)\b.*$""",
    RegexOption.IGNORE_CASE,
  )

  fun suggestCategory(text: String, type: String): String {
    val lower = text.lowercase(Locale.ROOT)
    if (type == "INCOME") {
      return when {
        Regex("""(salary|payroll|stipend)""").containsMatchIn(lower) -> "Salary"
        Regex("""(freelance|consulting|invoice)""").containsMatchIn(lower) -> "Freelance"
        Regex("""(dividend|interest|mutual\s*fund|zerodha|groww)""").containsMatchIn(lower) ->
          "Investment"
        Regex("""(business|settlement|merchant\s*payout)""").containsMatchIn(lower) -> "Business"
        else -> "Other Income"
      }
    }

    return when {
      Regex("""(swiggy|zomato|restaurant|cafe|coffee|food|biryani|pizza|grocer|blinkit|zepto|bigbasket|dmart)""")
        .containsMatchIn(lower) -> "Food"
      Regex("""(uber|ola|rapido|metro|irctc|flight|indigo|air\s*india|petrol|fuel|bus|rail|redbus|travel)""")
        .containsMatchIn(lower) -> "Travel"
      Regex("""(amazon|flipkart|myntra|ajio|meesho|nykaa|shopping|mall|store)""")
        .containsMatchIn(lower) -> "Shopping"
      Regex("""(electricity|water|gas|broadband|jio|airtel|\bvi\b|recharge|bill|rent|wifi|dth)""")
        .containsMatchIn(lower) -> "Bills"
      Regex("""(netflix|spotify|bookmyshow|pvr|inox|prime|hotstar|movie|game)""")
        .containsMatchIn(lower) -> "Entertainment"
      Regex("""(pharmacy|apollo|medplus|hospital|clinic|doctor|1mg|pharmeasy|health)""")
        .containsMatchIn(lower) -> "Health"
      Regex("""(udemy|coursera|school|college|tuition|books|exam|education)""")
        .containsMatchIn(lower) -> "Education"
      Regex("""(salon|grooming|personal|gym|fitness)""")
        .containsMatchIn(lower) -> "Personal"
      else -> "Others"
    }
  }

  fun parse(
    packageName: String,
    title: String,
    body: String,
    postTimeMs: Long,
  ): ParsedUpiDraftRecord? {
    val appName = supportedApps[packageName] ?: return null
    val combined = listOf(title.trim(), body.trim()).filter { it.isNotEmpty() }.joinToString("\n")
    if (combined.isEmpty() || sensitivePattern.containsMatchIn(combined)) {
      return null
    }

    val amountMatch = amountPattern.find(combined) ?: return null
    val rawAmountStr = amountMatch.groupValues.getOrNull(1)?.replace(",", "") ?: return null
    val parsedAmount = rawAmountStr.toDoubleOrNull() ?: return null
    if (!parsedAmount.isFinite() || parsedAmount <= 0.0) {
      return null
    }

    val hasIncome = incomeHintPattern.containsMatchIn(combined)
    val hasExpense = expenseHintPattern.containsMatchIn(combined)
    val type = when {
      hasIncome && !hasExpense -> "INCOME"
      hasExpense -> "EXPENSE"
      hasIncome -> "INCOME"
      else -> return null
    }

    val rawMerchant = merchantPattern.find(combined)
      ?.groupValues
      ?.getOrNull(1)
      ?.replace(merchantTrailingNoise, "")
      ?.trim()

    val merchant = if (!rawMerchant.isNullOrEmpty() && rawMerchant.length >= 2) rawMerchant else appName
    val suggestedCategoryName = suggestCategory("$merchant $combined", type)

    val istTz = TimeZone.getTimeZone("Asia/Kolkata")
    val isoFormat = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US).apply {
      timeZone = TimeZone.getTimeZone("UTC")
    }
    val istDayFormat = SimpleDateFormat("yyyy-MM-dd", Locale.US).apply {
      timeZone = istTz
    }
    val detectedDate = Date(postTimeMs)
    val istDay = istDayFormat.format(detectedDate)
    val fingerprintInput =
      "$istDay|${String.format(Locale.US, "%.2f", parsedAmount)}|$type|${merchant.lowercase(Locale.ROOT)}"
    val hash = sha256Hex(fingerprintInput).take(24)

    return ParsedUpiDraftRecord(
      id = UUID.randomUUID().toString(),
      appPackage = packageName,
      appName = appName,
      amount = Math.round(parsedAmount * 100.0) / 100.0,
      type = type,
      merchant = merchant,
      suggestedCategoryName = suggestedCategoryName,
      detectedAt = isoFormat.format(detectedDate),
      fingerprintHash = "upi:$hash",
    )
  }

  private fun sha256Hex(input: String): String {
    val digest = MessageDigest.getInstance("SHA-256").digest(input.toByteArray(Charsets.UTF_8))
    return digest.joinToString("") { "%02x".format(it) }
  }
}
