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
  fun parsesIncomingGooglePayPaidYouNotificationAsIncome() {
    val draft = UpiNotificationParser.parse(
      packageName = "com.google.android.apps.nbu.paisa.user",
      title = "Rahul Sharma",
      body = "Paid you ₹500.00",
      postTimeMs = 1_786_500_000_000L,
    )
    assertNotNull(draft)
    assertEquals("Google Pay", draft!!.appName)
    assertEquals(500.0, draft.amount, 0.001)
    assertEquals("INCOME", draft.type)
    assertEquals("Rahul Sharma", draft.merchant)
    assertEquals("Other Income", draft.suggestedCategoryName)

    val sentYou = UpiNotificationParser.parse(
      packageName = "com.phonepe.app",
      title = "Money Received",
      body = "Amit Kumar sent you Rs. 1,250.00 via PhonePe",
      postTimeMs = 1_786_500_000_000L,
    )
    assertNotNull(sentYou)
    assertEquals("INCOME", sentYou!!.type)
    assertEquals(1250.0, sentYou.amount, 0.001)
    assertEquals("Amit Kumar", sentYou.merchant)
  }

  @Test
  fun parsesBankSmsSalaryAndExpenseAndBucketsDuplicatesCleanly() {
    val salarySms = UpiNotificationParser.parse(
      packageName = "com.google.android.apps.messaging",
      title = "HDFCBK",
      body = "Salary of Rs. 20,000.00 credited to HDFC A/c XX1234",
      postTimeMs = 1_786_500_000_000L,
    )
    assertNotNull(salarySms)
    assertEquals("INCOME", salarySms!!.type)
    assertEquals(20000.0, salarySms.amount, 0.001)
    assertEquals("Salary", salarySms.merchant)
    assertEquals("Salary", salarySms.suggestedCategoryName)

    val smsDebit = UpiNotificationParser.parse(
      packageName = "com.samsung.android.messaging",
      title = "SBIBK",
      body = "Rs. 450.00 debited from A/c XX1234 to UPI/ZOMATO",
      postTimeMs = 1_786_500_000_000L,
    )
    assertNotNull(smsDebit)
    assertEquals("EXPENSE", smsDebit!!.type)
    assertEquals(450.0, smsDebit.amount, 0.001)
    assertEquals("ZOMATO", smsDebit.merchant)
    assertEquals("Food", smsDebit.suggestedCategoryName)

    val morningTea = UpiNotificationParser.parse(
      packageName = "com.google.android.apps.nbu.paisa.user",
      title = "Paid ₹50 to Chai Point",
      body = "Debited from HDFC Bank",
      postTimeMs = 1_786_500_000_000L,
    )
    val eveningTea = UpiNotificationParser.parse(
      packageName = "com.google.android.apps.nbu.paisa.user",
      title = "Paid ₹50 to Chai Point",
      body = "Debited from HDFC Bank",
      postTimeMs = 1_786_500_000_000L + 3_600_000L,
    )
    assertNotNull(morningTea)
    assertNotNull(eveningTea)
    assertEquals(false, morningTea!!.fingerprintHash == eveningTea!!.fingerprintHash)
  }

  @Test
  fun ignoresCollectRequestsOtpsCasualSmsAndUnsupportedApps() {
    val collectRequest = UpiNotificationParser.parse(
      packageName = "com.google.android.apps.nbu.paisa.user",
      title = "Rahul Sharma",
      body = "Requested ₹500.00 from you",
      postTimeMs = 1_786_500_000_000L,
    )
    assertNull(collectRequest)

    val casualSms = UpiNotificationParser.parse(
      packageName = "com.google.android.apps.messaging",
      title = "Friend",
      body = "Hey I paid Rs 500 for lunch today",
      postTimeMs = 1_786_500_000_000L,
    )
    assertNull(casualSms)

    val balanceOnlySms = UpiNotificationParser.parse(
      packageName = "com.google.android.apps.messaging",
      title = "HDFCBK",
      body = "Available balance in A/c XX1234 is Rs. 20,000.00",
      postTimeMs = 1_786_500_000_000L,
    )
    assertNull(balanceOnlySms)

    val otpDraft = UpiNotificationParser.parse(
      packageName = "net.one97.paytm",
      title = "Paytm OTP",
      body = "123456 is your OTP for Rs. 5000 paid to Uber",
      postTimeMs = 1_786_500_000_000L,
    )
    assertNull(otpDraft)

    val unsupported = UpiNotificationParser.parse(
      packageName = "com.whatsapp",
      title = "Friend",
      body = "Paid Rs 500 to Swiggy",
      postTimeMs = 1_786_500_000_000L,
    )
    assertNull(unsupported)
  }
}
