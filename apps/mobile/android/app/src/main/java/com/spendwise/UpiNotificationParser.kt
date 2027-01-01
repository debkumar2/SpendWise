package com.spendwise

import java.security.MessageDigest
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.UUID

object UpiNotificationParser {
  private val supportedUpiApps = mapOf(
    "com.google.android.apps.nbu.paisa.user" to "Google Pay",
    "com.phonepe.app" to "PhonePe",
    "com.phonepe.app.business" to "PhonePe Business",
    "net.one97.paytm" to "Paytm",
    "com.paytm.business" to "Paytm Business",
    "in.org.npci.upiapp" to "BHIM",
    "in.amazon.mShop.android.shopping" to "Amazon Pay",
    "com.dreamplug.androidapp" to "CRED",
  )

  private val supportedSmsAndBankApps = mapOf(
    "com.google.android.apps.messaging" to "Messages",
    "com.android.mms" to "Messages",
    "com.android.messaging" to "Messages",
    "com.samsung.android.messaging" to "Samsung Messages",
    "com.oneplus.mms" to "Messages",
    "com.oplus.mms" to "Messages",
    "com.miui.sms" to "Messages",
    "com.sbi.lotusintouch" to "SBI YONO",
    "com.snapwork.hdfc" to "HDFC Bank",
    "com.csam.icici.bank.imobile" to "iMobile Pay",
    "com.axis.mobile" to "Axis Mobile",
    "com.kotak.bank.app" to "Kotak Bank",
  )

  private val smsPackages = setOf(
    "com.google.android.apps.messaging",
    "com.android.mms",
    "com.android.messaging",
    "com.samsung.android.messaging",
    "com.oneplus.mms",
    "com.oplus.mms",
    "com.miui.sms",
  )

  private val sensitivePattern = Regex(
    """\b(otp|one[\s-]*time[\s-]*password|verification[\s-]*code|cvv|mpin|upi[\s-]*pin|password|passcode|login[\s-]*code)\b""",
    RegexOption.IGNORE_CASE,
  )

  private val bankOrPaymentContextPattern = Regex(
    """\b(a/c|acct|account|upi|vpa|neft|imps|rtgs|salary|bank|card|ref|utr|credited|debited|gpay|phonepe|paytm)\b""",
    RegexOption.IGNORE_CASE,
  )

  private val amountPattern = Regex(
    """(?:₹|rs\.?|inr)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)""",
    RegexOption.IGNORE_CASE,
  )

  private val explicitIncomeToUserPattern = Regex(
    """\b(?:has\s+)?(?:paid|sent)\s+you\b""",
    RegexOption.IGNORE_CASE,
  )

  private val incomeHintPattern = Regex(
    """\b(received|credited|deposited|cashback|refund|payment\s+from|money\s+received|payment\s+received)\b""",
    RegexOption.IGNORE_CASE,
  )

  private val explicitExpensePattern = Regex(
    """\b(paid\s+to|sent\s+to|transferred\s+to|payment\s+to|purchase\s+at|debited|spent|withdrawn)\b""",
    RegexOption.IGNORE_CASE,
  )

  private val genericExpensePattern = Regex(
    """\b(paid|sent|payment\s+of)\b""",
    RegexOption.IGNORE_CASE,
  )

  private val senderBeforePaidYouPattern = Regex(
    """(?:^|\n)\s*([A-Za-z][A-Za-z0-9 &._'-]{1,40}?)\s+(?:has\s+)?(?:paid|sent)\s+you\b""",
    RegexOption.IGNORE_CASE,
  )

  private val upiSlashPattern = Regex(
    """\bUPI/([A-Za-z][A-Za-z0-9 &._'-]{1,40})""",
    RegexOption.IGNORE_CASE,
  )

  private val merchantPattern = Regex(
    """\b(?:paid\s+to|sent\s+to|transferred\s+to|received\s+from|payment\s+from|payment\s+to|by|at|to|from)\s+([A-Za-z][A-Za-z0-9 &._'/-]{1,45})""",
    RegexOption.IGNORE_CASE,
  )

  private val merchantTrailingNoise = Regex(
    """\b(via|using|on|upi|ref|a/c|acct|account|your|is|was|for|has|have|with|neft|imps|rtgs)\b.*$""",
    RegexOption.IGNORE_CASE,
  )

  private val genericTitleNoise = Regex(
    """^(google\s*pay|gpay|phonepe|paytm|bhim|amazon\s*pay|cred|messages|samsung\s*messages|sbi\s*yono|hdfc\s*bank|imobile\s*pay|axis\s*mobile|kotak\s*bank|payment|money\s+received|payment\s+received|payment\s+successful|transaction|received|paid|sent|credited|debited|alert|bank\s*alert)$""",
    RegexOption.IGNORE_CASE,
  )

  private val genericSmsSenderNoise = Regex(
    """^(?:your|a/c|acct|account|bank|hdfc|sbi|icici|axis|kotak|upi|vpa|info|rs|inr|card|debit|credit)$""",
    RegexOption.IGNORE_CASE,
  )

  private val accountReferenceNoise = Regex(
    """\b(?:a/c|acct|account|card|xx\d+)\b""",
    RegexOption.IGNORE_CASE,
  )

  private val salaryContextPattern = Regex(
    """\b(salary|payroll|stipend)\b""",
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

  private fun cleanCandidate(raw: String?): String? {
    val nonNull = raw ?: return null
    if (accountReferenceNoise.containsMatchIn(nonNull)) {
      return null
    }
    val cleaned = nonNull.replace(merchantTrailingNoise, "").trim()
    if (cleaned.length < 2 || genericSmsSenderNoise.containsMatchIn(cleaned)) {
      return null
    }
    return cleaned
  }

  fun parse(
    packageName: String,
    title: String,
    body: String,
    postTimeMs: Long,
  ): ParsedUpiDraftRecord? {
    val appName = supportedUpiApps[packageName] ?: supportedSmsAndBankApps[packageName] ?: return null
    val trimmedTitle = title.trim()
    val trimmedBody = body.trim()
    val combined = listOf(trimmedTitle, trimmedBody).filter { it.isNotEmpty() }.joinToString("\n")
    if (combined.isEmpty() || sensitivePattern.containsMatchIn(combined)) {
      return null
    }

    if (smsPackages.contains(packageName) && !bankOrPaymentContextPattern.containsMatchIn(combined)) {
      return null
    }

    val amountMatch = amountPattern.find(combined) ?: return null
    val rawAmountStr = amountMatch.groupValues.getOrNull(1)?.replace(",", "") ?: return null
    val parsedAmount = rawAmountStr.toDoubleOrNull() ?: return null
    if (!parsedAmount.isFinite() || parsedAmount <= 0.0) {
      return null
    }

    val hasExplicitIncomeToUser = explicitIncomeToUserPattern.containsMatchIn(combined)
    val hasIncomeHint = incomeHintPattern.containsMatchIn(combined)
    val hasExplicitExpense = explicitExpensePattern.containsMatchIn(combined)
    val hasGenericExpense = genericExpensePattern.containsMatchIn(combined)

    val type = when {
      hasExplicitIncomeToUser -> "INCOME"
      hasIncomeHint && !hasExplicitExpense -> "INCOME"
      hasExplicitExpense || hasGenericExpense -> "EXPENSE"
      else -> return null
    }

    val fromPaidYou = cleanCandidate(senderBeforePaidYouPattern.find(combined)?.groupValues?.getOrNull(1))
    val fromUpiSlash = cleanCandidate(upiSlashPattern.find(combined)?.groupValues?.getOrNull(1))
    val fromKeyword = cleanCandidate(merchantPattern.find(combined)?.groupValues?.getOrNull(1))
    val salaryFallback =
      if (type == "INCOME" && salaryContextPattern.containsMatchIn(combined)) "Salary" else null

    val fallbackTitle = if (
      trimmedTitle.length >= 2 &&
      !genericTitleNoise.containsMatchIn(trimmedTitle) &&
      !amountPattern.containsMatchIn(trimmedTitle) &&
      !genericExpensePattern.containsMatchIn(trimmedTitle) &&
      !incomeHintPattern.containsMatchIn(trimmedTitle)
    ) {
      trimmedTitle.take(40)
    } else {
      null
    }

    val merchant = listOf(fromPaidYou, fromUpiSlash, fromKeyword, salaryFallback, fallbackTitle)
      .firstOrNull { !it.isNullOrEmpty() && it.length >= 2 }
      ?: appName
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
    val windowBucket = postTimeMs / 120_000L
    val fingerprintInput =
      "$istDay|$windowBucket|${String.format(Locale.US, "%.2f", parsedAmount)}|$type|${merchant.lowercase(Locale.ROOT)}"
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
