package com.spendwise

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test

class UpiNotificationParserTest {
  @Test
  fun parsesSupportedGooglePayDebit() {
    val draft = UpiNotificationParser.parse(
      packageName = "com.google.android.apps.nbu.paisa.user",
      title = "Paid ₹450.00 to Zomato",
      body = "Debited from HDFC Bank",
      postTimeMs = 1_786_500_000_000L,
    )
    assertNotNull(draft)
    assertEquals("Google Pay", draft!!.appName)
    assertEquals(450.0, draft.amount, 0.001)
    assertEquals("EXPENSE", draft.type)
    assertEquals("Zomato", draft.merchant)
    assertEquals("Food", draft.suggestedCategoryName)
  }

  @Test
  fun ignoresOtpAndSensitiveNotifications() {
    val otpDraft = UpiNotificationParser.parse(
      packageName = "net.one97.paytm",
      title = "Paytm OTP",
      body = "123456 is your OTP for Rs. 5000 paid to Uber",
      postTimeMs = 1_786_500_000_000L,
    )
    assertNull(otpDraft)
  }

  @Test
  fun ignoresUnsupportedApps() {
    val draft = UpiNotificationParser.parse(
      packageName = "com.whatsapp",
      title = "Friend",
      body = "Paid Rs 500 to Swiggy",
      postTimeMs = 1_786_500_000_000L,
    )
    assertNull(draft)
  }
}
