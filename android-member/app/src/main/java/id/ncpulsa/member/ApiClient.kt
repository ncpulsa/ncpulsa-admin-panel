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

    suspend fun login(username: String, password: String) =
        request("/api/member/auth/login", "POST", JSONObject().put("username", username).put("password", password))

    suspend fun register(username: String, name: String, phone: String, email: String, password: String, referralCode: String = "") =
        request("/api/member/auth/register", "POST", JSONObject().put("username", username).put("name", name).put("phone", phone).put("email", email).put("password", password).put("referral_code", referralCode))

    suspend fun dashboard(token: String) = request("/api/member/dashboard", token = token)

    suspend fun me(token: String) = request("/api/member/auth/me", token = token)

    suspend fun products(token: String) = request("/api/member/products", token = token)

    suspend fun transactions(token: String) = request("/api/member/transactions", token = token)

    suspend fun walletLedger(token: String) = request("/api/member/wallet/ledger", token = token)

    suspend fun referral(token: String) = request("/api/member/referral", token = token)

    suspend fun requestCommissionWithdrawal(token: String, amount: Long) =
        request("/api/member/referral/withdrawals", "POST", JSONObject().put("amount", amount), token)
}
