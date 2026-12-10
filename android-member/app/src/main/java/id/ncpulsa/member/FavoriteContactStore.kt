package id.ncpulsa.member

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

internal data class FavoriteContact(val name: String, val phone: String)

internal object FavoriteContactStore {
    private const val PREFS = "ncpulsa_member"
    private const val KEY = "favorite_contacts"

    fun load(context: Context): List<FavoriteContact> {
        val raw = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .getString(KEY, "[]") ?: "[]"
        return try {
            val json = JSONArray(raw)
            buildList {
                for (i in 0 until json.length()) {
                    val item = json.optJSONObject(i) ?: continue
                    val name = item.optString("name").trim()
                    val phone = item.optString("phone").trim()
                    if (name.isNotBlank() && phone.isNotBlank()) add(FavoriteContact(name, phone))
                }
            }
        } catch (_: Exception) {
            emptyList()
        }
    }

    fun save(context: Context, contacts: List<FavoriteContact>) {
        val json = JSONArray()
        contacts.forEach { contact ->
            json.put(JSONObject().put("name", contact.name).put("phone", contact.phone))
        }
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit().putString(KEY, json.toString()).apply()
    }

    fun normalizePhone(raw: String): String {
        val digits = raw.filter(Char::isDigit)
        return when {
            digits.startsWith("62") -> "0" + digits.drop(2)
            digits.startsWith("8") -> "0$digits"
            else -> digits
        }
    }

    fun upsert(contacts: List<FavoriteContact>, name: String, phone: String): List<FavoriteContact> {
        val cleanPhone = normalizePhone(phone)
        return contacts.filterNot { it.phone == cleanPhone } + FavoriteContact(name.trim(), cleanPhone)
    }
}
