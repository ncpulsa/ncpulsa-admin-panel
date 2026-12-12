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

    suspend fun login(username: String, password: String) =
        request("/api/member/auth/login", "POST", JSONObject().put("username", username).put("password", password))

    suspend fun googleLogin(firebaseIdToken: String) =
        request("/api/member/auth/google", "POST", JSONObject().put("id_token", firebaseIdToken))

    suspend fun requestPasswordReset(email: String) =
        request("/api/member/auth/forgot-password", "POST", JSONObject().put("email", email))

    suspend fun resetPassword(email: String, otp: String, password: String) =
        request("/api/member/auth/reset-password", "POST",
            JSONObject().put("email", email).put("otp", otp).put("password", password))

    suspend fun refreshSession(token: String) =
        request("/api/member/auth/refresh", "POST", JSONObject(), token)

    suspend fun customerServiceContact() = request("/api/member/customer-service")

    suspend fun register(username: String, name: String, phone: String, email: String, password: String, referralCode: String = "") =
        request("/api/member/auth/register", "POST", JSONObject().put("username", username).put("name", name).put("phone", phone).put("email", email).put("password", password).put("referral_code", referralCode))

    suspend fun identityVerification(token: String) =
        request("/api/member/identity-verification", token = token)

    suspend fun identityStorageToken(token: String) =
        request("/api/member/identity-verification/storage-token", "POST", JSONObject(), token)

    suspend fun submitIdentityVerification(nik: String, ktpBase64: String, selfieBase64: String, token: String) =
        request("/api/member/identity-verification", "POST",
            JSONObject().put("nik", nik).put("ktp_base64", ktpBase64)
                .put("selfie_base64", selfieBase64), token, 120000)

    suspend fun referral(token: String) = request("/api/member/referral", token = token)

    suspend fun requestCommissionWithdrawal(token: String, amount: Long, requestId: String) =
        request("/api/member/referral/withdrawals", "POST", JSONObject().put("amount", amount).put("request_id", requestId), token)

    suspend fun dashboard(token: String) = request("/api/member/dashboard", token = token)

    suspend fun me(token: String) = request("/api/member/auth/me", token = token)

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

    suspend fun buyPrepaid(productId: String, destination: String, idempotencyKey: String, token: String) =
        request("/api/member/transactions", "POST",
            JSONObject().put("product_id", productId).put("destination", destination)
                .put("idempotency_key", idempotencyKey), token)

    suspend fun postpaidInquiry(productId: String, destination: String, token: String) =
        request("/api/member/postpaid/inquiry", "POST",
            JSONObject().put("product_id", productId).put("destination", destination)
                .put("idempotency_key", "APP_" + java.util.UUID.randomUUID().toString().replace("-", "")), token)

    suspend fun checkPostpaidInquiry(inquiryId: String, token: String) =
        request("/api/member/postpaid/inquiries/$inquiryId/check", "POST", JSONObject(), token)

    suspend fun payPostpaid(inquiryId: String, token: String) =
        request("/api/member/postpaid/inquiries/$inquiryId/pay", "POST", JSONObject(), token)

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
