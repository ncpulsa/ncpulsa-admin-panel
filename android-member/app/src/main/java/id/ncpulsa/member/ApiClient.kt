package id.ncpulsa.member

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

object NcPulsaApi {
    private const val BASE_URL = "https://ncpulsa-api.ncpulsa.workers.dev"

    suspend fun request(path: String, method: String = "GET", body: JSONObject? = null, token: String? = null): JSONObject =
        withContext(Dispatchers.IO) {
            val connection = (URL(BASE_URL + path).openConnection() as HttpURLConnection).apply {
                requestMethod = method
                connectTimeout = 15000
                readTimeout = 20000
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
                val json = if (raw.isBlank()) JSONObject() else JSONObject(raw)
                if (code !in 200..299) throw IllegalStateException(json.optString("error", "Permintaan gagal (HTTP $code)"))
                json
            } finally {
                connection.disconnect()
            }
        }

    suspend fun transcribeVoice(audio: java.io.File, token: String): String = withContext(Dispatchers.IO) {
        val boundary = "NcPulsaVoice" + java.util.UUID.randomUUID().toString().replace("-", "")
        val connection = (URL(BASE_URL + "/api/member/voice/transcribe").openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            connectTimeout = 20000
            readTimeout = 60000
            doOutput = true
            setRequestProperty("Accept", "application/json")
            setRequestProperty("Authorization", "Bearer $token")
            setRequestProperty("Content-Type", "multipart/form-data; boundary=$boundary")
        }
        try {
            connection.outputStream.buffered().use { out ->
                fun write(value: String) { out.write(value.toByteArray(Charsets.UTF_8)) }
                write("--$boundary\\r\\n")
                write("Content-Disposition: form-data; name=\"audio\"; filename=\"voice.m4a\"\\r\\n")
                write("Content-Type: audio/mp4\\r\\n\\r\\n")
                audio.inputStream().use { it.copyTo(out) }
                write("\\r\\n--$boundary--\\r\\n")
            }
            val code = connection.responseCode
            val stream = if (code in 200..299) connection.inputStream else connection.errorStream
            val raw = stream?.bufferedReader()?.use { it.readText() }.orEmpty()
            val json = if (raw.isBlank()) JSONObject() else JSONObject(raw)
            if (code !in 200..299) throw IllegalStateException(json.optString("error", "Pengenalan suara gagal (HTTP $code)"))
            json.optString("text").takeIf { it.isNotBlank() } ?: throw IllegalStateException("Suara tidak menghasilkan teks.")
        } finally { connection.disconnect() }
    }

    suspend fun login(username: String, password: String) =
        request("/api/member/auth/login", "POST", JSONObject().put("username", username).put("password", password))

    suspend fun register(username: String, name: String, phone: String, email: String, password: String) =
        request("/api/member/auth/register", "POST", JSONObject().put("username", username).put("name", name).put("phone", phone).put("email", email).put("password", password))

    suspend fun dashboard(token: String) = request("/api/member/dashboard", token = token)

    suspend fun me(token: String) = request("/api/member/auth/me", token = token)

    suspend fun products(token: String) = request("/api/member/products", token = token)

    suspend fun transactions(token: String) = request("/api/member/transactions", token = token)

    suspend fun walletLedger(token: String) = request("/api/member/wallet/ledger", token = token)
    suspend fun registerFcmToken(fcmToken: String, token: String) =
        request("/api/member/push-token", "POST", JSONObject().put("token", fcmToken).put("platform", "android"), token)

    suspend fun notifications(token: String) = request("/api/member/notifications", token = token)
    suspend fun markNotificationRead(id: String, token: String) = request("/api/member/notifications/$id/read", "POST", JSONObject(), token)
    suspend fun deposits(token: String) = request("/api/member/deposits", token = token)
    suspend fun bankAccounts(token: String) = request("/api/member/bank-accounts", token = token)

    suspend fun createDeposit(amount: Long, token: String) =
        request("/api/member/deposits", "POST", JSONObject().put("amount", amount), token)

    suspend fun buyPrepaid(productId: String, destination: String, token: String, sellingPrice: Long? = null) =
        request("/api/member/transactions", "POST",
            JSONObject().put("product_id", productId).put("destination", destination)
                .put("selling_price", sellingPrice)
                .put("idempotency_key", "APP_" + java.util.UUID.randomUUID().toString().replace("-", "")), token)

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
}
