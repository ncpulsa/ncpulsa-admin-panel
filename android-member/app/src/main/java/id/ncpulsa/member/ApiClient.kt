package id.ncpulsa.member

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

object NcPulsaApi {
    private const val BASE_URL = "https://ncpulsa-api.ncpulsa.workers.dev"

    suspend fun request(path: String, method: String = "GET", body: JSONObject? = null, token: String? = null, readTimeoutMs: Int = 20000): JSONObject =
        withContext(Dispatchers.IO) {
            val connection = (URL(BASE_URL + path).openConnection() as HttpURLConnection).apply {
                // Never follow a server redirect to a different scheme or host.
                instanceFollowRedirects = false
                requestMethod = method
                connectTimeout = 15000
                readTimeout = readTimeoutMs
                setRequestProperty("Accept", "application/json")
                if (body != null) {
                    doOutput = true
                    setRequestProperty("Content-Type", "application/json; charset=utf-8")
                }
                if (!token.isNullOrBlank()) setRequestProperty("Authorization", "Bearer $token")
            }
            try {
                if (body != null) connection.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
                val code = connection.responseCode
                val stream = if (code in 200..299) connection.inputStream else connection.errorStream
                val raw = stream?.bufferedReader()?.use { it.readText() }.orEmpty()
                    .replace("https://ncpulsa-api.ncpulsa.workers.dev", "server NcPulsa", ignoreCase = true)
                    .replace("http://ncpulsa-api.ncpulsa.workers.dev", "server NcPulsa", ignoreCase = true)
                    .replace("ncpulsa-api.ncpulsa.workers.dev", "server NcPulsa", ignoreCase = true)
                val json = if (raw.isBlank()) JSONObject() else JSONObject(raw)
                if (code !in 200..299) {
                    val serverMessage = json.optString("error", "Permintaan gagal (HTTP $code)")
                    throw IllegalStateException(sanitizeMemberError(serverMessage, code))
                }
                json
            } catch (error: Exception) {
                val message = error.message.orEmpty()
                if (message.contains("ncpulsa-api.ncpulsa.workers.dev", ignoreCase = true)) {
                    throw IllegalStateException("Layanan NcPulsa sedang sulit dijangkau. Periksa koneksi lalu coba lagi.")
                }
                throw error
            } finally {
                connection.disconnect()
            }
        }

    private fun sanitizeMemberError(message: String, httpCode: Int): String {
        val safeMessage = message
            .replace(
                Regex("(?i)https?://ncpulsa-api\\.ncpulsa\\.workers\\.dev(?:/[^\\s\\\"']*)?"),
                "server NcPulsa"
            )
            .replace(Regex("(?i)ncpulsa-api\\.ncpulsa\\.workers\\.dev"), "server NcPulsa")
            .trim()
        return safeMessage.ifBlank { "Permintaan gagal (HTTP $httpCode)" }
    }

    suspend fun authOtpOptionsForLogin(username: String, password: String) =
        request("/api/member/auth/otp-options", "POST",
            JSONObject().put("flow", "login").put("username", username).put("password", password))

    suspend fun authOtpOptionsForRegister(phone: String, email: String) =
        request("/api/member/auth/otp-options", "POST",
            JSONObject().put("flow", "register").put("phone", phone).put("email", email))

    // OTP authentication endpoints. Legacy login/register methods remain available
    // until the complete OTP UI and Google flow are enabled in a coordinated APK release.
    suspend fun requestLoginOtp(username: String, password: String, channel: String = "email") =
        request("/api/member/auth/login/request-otp", "POST",
            JSONObject().put("username", username).put("password", password).put("channel", channel))

    suspend fun verifyLoginOtp(challengeId: String, otp: String) =
        request("/api/member/auth/login/verify-otp", "POST",
            JSONObject().put("challenge_id", challengeId).put("otp", otp.trim()))

    suspend fun requestRegisterOtp(username: String, name: String, phone: String, email: String, password: String, referralCode: String = "", channel: String = "email") =
        request("/api/member/auth/register/request-otp", "POST",
            JSONObject().put("username", username).put("name", name).put("phone", phone).put("email", email)
                .put("password", password).put("referral_code", referralCode).put("channel", channel))

    suspend fun verifyRegisterOtp(challengeId: String, otp: String) =
        request("/api/member/auth/register/verify-otp", "POST",
            JSONObject().put("challenge_id", challengeId).put("otp", otp.trim()))

    suspend fun login(username: String, password: String) =
        request("/api/member/auth/login", "POST", JSONObject().put("username", username).put("password", password))

    suspend fun authOtpOptionsForGoogle(firebaseIdToken: String) =
        request("/api/member/auth/google/otp-options", "POST",
            JSONObject().put("id_token", firebaseIdToken))

    suspend fun requestGoogleLoginOtp(firebaseIdToken: String, channel: String = "email") =
        request("/api/member/auth/google/request-otp", "POST",
            JSONObject().put("id_token", firebaseIdToken).put("channel", channel))

    suspend fun googleLogin(firebaseIdToken: String, phone: String = "", name: String = "") =
        request("/api/member/auth/google", "POST", JSONObject().put("id_token", firebaseIdToken).put("phone", phone.trim()).put("name", name.trim()))

    suspend fun requestPasswordReset(email: String) =
        request("/api/member/auth/forgot-password", "POST", JSONObject().put("email", email))

    suspend fun resetPassword(email: String, otp: String, password: String) =
        request("/api/member/auth/reset-password", "POST",
            JSONObject().put("email", email).put("otp", otp).put("password", password))

    suspend fun refreshSession(token: String) =
        request("/api/member/auth/refresh", "POST", JSONObject(), token)

    suspend fun register(username: String, name: String, phone: String, email: String, password: String, referralCode: String = "") =
        request("/api/member/auth/register", "POST", JSONObject().put("username", username).put("name", name).put("phone", phone).put("email", email).put("password", password).put("referral_code", referralCode))

    suspend fun referral(token: String) = request("/api/member/referral", token = token)

    suspend fun requestCommissionWithdrawal(token: String, amount: Long) =
        request("/api/member/referral/withdrawals", "POST", JSONObject().put("amount", amount), token)

    suspend fun dashboard(token: String) = request("/api/member/dashboard", token = token)

    // Read the current WhatsApp CS contact from the public backend endpoint.
    // The backend returns phone_number; do not cache or hardcode a fallback number.
    suspend fun whatsappCsNumber(): String {
        val response = request("/api/public/whatsapp-cs", readTimeoutMs = 10000)
        val phone = response.optString("phone_number", "").filter(Char::isDigit)
        if (!response.optBoolean("configured", false) ||
            !phone.matches(Regex("62[0-9]{8,13}"))) {
            throw IllegalStateException("Nomor WhatsApp CS belum tersedia. Silakan gunakan Live Chat.")
        }
        return phone
    }

    suspend fun me(token: String) = request("/api/member/auth/me", token = token)

    suspend fun requestAccountDeletionOtp(email: String) =
        request("/api/member/account-deletion/request-otp", "POST", JSONObject().put("email", email.trim()))

    suspend fun submitAccountDeletionRequest(email: String, otp: String, reason: String) =
        request("/api/member/account-deletion/request", "POST",
            JSONObject().put("email", email.trim()).put("otp", otp.trim()).put("reason", reason.trim()))

    suspend fun identityVerification(token: String) = request("/api/member/verification/status", token = token)

    suspend fun submitIdentityVerification(token: String, ktpBase64: String, selfieBase64: String, privacyConsent: Boolean, nik: String, ktpName: String) =
        request("/api/member/verification/submit", "POST", JSONObject()
            .put("ktp_base64", ktpBase64).put("selfie_base64", selfieBase64)
            .put("ktp_mime_type", "image/jpeg").put("selfie_mime_type", "image/jpeg")
            .put("nik", nik.trim()).put("ktp_name", ktpName.trim())
            .put("privacy_consent", privacyConsent), token, 120000)

    suspend fun pricingSettings(token: String) = request("/api/member/pricing-settings", token = token)

    suspend fun savePricingSettings(prepaidProfit: Long, postpaidProfit: Long, token: String) =
        request("/api/member/pricing-settings", "PUT",
            JSONObject().put("prepaid_profit", prepaidProfit).put("postpaid_profit", postpaidProfit), token)

    suspend fun products(token: String) = request("/api/member/products", token = token)
    suspend fun productCatalogVersion(token: String) = request("/api/member/products/version", token = token)

    suspend fun transactions(token: String) = request("/api/member/transactions", token = token)

    suspend fun walletLedger(token: String) = request("/api/member/wallet/ledger", token = token)
    suspend fun registerFcmToken(fcmToken: String, token: String) =
        request("/api/member/push-token", "POST", JSONObject().put("token", fcmToken).put("platform", "android"), token)

    suspend fun unregisterFcmToken(fcmToken: String, token: String) =
        request("/api/member/push-token", "DELETE", JSONObject().put("token", fcmToken), token)

    suspend fun notifyOmniCodeStatus(status: String, token: String) =
        request("/api/member/omni/code-status", "POST", JSONObject().put("status", status), token)

    suspend fun notifications(token: String) = request("/api/member/notifications", token = token)
    suspend fun announcements(token: String) = request("/api/member/announcements", token = token)
    suspend fun markNotificationRead(id: String, token: String) = request("/api/member/notifications/$id/read", "POST", JSONObject(), token)
    suspend fun deposits(token: String) = request("/api/member/deposits", token = token)
    suspend fun bankAccounts(token: String) = request("/api/member/bank-accounts", token = token)

    suspend fun createDeposit(amount: Long, token: String) =
        request("/api/member/deposits", "POST", JSONObject().put("amount", amount), token)

    suspend fun cancelDeposit(depositId: String, token: String) =
        request("/api/member/deposits/$depositId/cancel", "POST", JSONObject(), token)

    suspend fun plnInquiry(customerNo: String, token: String) =
        request("/api/member/pln/inquiry", "POST", JSONObject().put("customer_no", customerNo), token)

    // Transaction PIN is sent only in the authenticated payment request body.
    // The PIN is never stored in preferences or written to logs.
    suspend fun verifyTransactionPin(pin: String, token: String) =
        request("/api/member/transaction-pin/verify", "POST", JSONObject().put("pin", pin), token)

    suspend fun transactionPinStatus(token: String) =
        request("/api/member/transaction-pin/status", token = token)

    suspend fun transactionPinOtpOptions(token: String) =
        request("/api/member/transaction-pin/otp-options", token = token)

    suspend fun requestTransactionPinOtp(token: String, channel: String = "email", purpose: String = "") =
        request("/api/member/transaction-pin/request-otp", "POST",
            JSONObject().put("channel", channel).apply { if (purpose.isNotBlank()) put("purpose", purpose) }, token)

    suspend fun setTransactionPin(otp: String, pin: String, confirmPin: String, token: String) =
        request("/api/member/transaction-pin/set", "POST",
            JSONObject().put("otp", otp).put("pin", pin).put("confirm_pin", confirmPin), token)

    suspend fun enableTransactionPin(pin: String, token: String) =
        request("/api/member/transaction-pin/enable", "POST", JSONObject().put("pin", pin), token)

    suspend fun disableTransactionPin(otp: String, token: String) =
        request("/api/member/transaction-pin/disable", "POST", JSONObject().put("otp", otp), token)

    suspend fun buyPrepaid(
        productId: String,
        destination: String,
        idempotencyKey: String,
        token: String,
        transactionPin: String? = null
    ) = request("/api/member/transactions", "POST",
        JSONObject().put("product_id", productId).put("destination", destination)
            .put("idempotency_key", idempotencyKey).apply {
                if (!transactionPin.isNullOrBlank()) put("transaction_pin", transactionPin)
            }, token)

    suspend fun postpaidInquiry(productId: String, destination: String, token: String) =
        request("/api/member/postpaid/inquiry", "POST",
            JSONObject().put("product_id", productId).put("destination", destination)
                .put("idempotency_key", "APP_" + java.util.UUID.randomUUID().toString().replace("-", "")), token)

    suspend fun checkPostpaidInquiry(inquiryId: String, token: String) =
        request("/api/member/postpaid/inquiries/$inquiryId/check", "POST", JSONObject(), token)

    suspend fun payPostpaid(inquiryId: String, token: String, transactionPin: String? = null) =
        request("/api/member/postpaid/inquiries/$inquiryId/pay", "POST",
            JSONObject().apply {
                if (!transactionPin.isNullOrBlank()) put("transaction_pin", transactionPin)
            }, token)

    suspend fun checkPrepaid(transactionId: String, token: String) =
        request("/api/member/transactions/$transactionId/check", "POST", JSONObject(), token)

    suspend fun checkPostpaid(transactionId: String, token: String) =
        request("/api/member/postpaid/transactions/$transactionId/check", "POST", JSONObject(), token)

    // Live chat member endpoints; authorization is attached by the shared request client.
    suspend fun supportTickets(token: String) = request("/api/member/support/tickets", token = token)

    suspend fun createSupportTicket(subject: String, message: String, token: String) =
        request("/api/member/support/tickets", "POST",
            JSONObject().put("subject", subject).put("message", message), token)

    suspend fun supportMessages(ticketId: String, token: String) =
        request("/api/member/support/tickets/${java.net.URLEncoder.encode(ticketId, "UTF-8")}/messages", token = token)

    suspend fun sendSupportMessage(ticketId: String, message: String, token: String) =
        request("/api/member/support/tickets/${java.net.URLEncoder.encode(ticketId, "UTF-8")}/messages",
            "POST", JSONObject().put("message", message), token)
}
