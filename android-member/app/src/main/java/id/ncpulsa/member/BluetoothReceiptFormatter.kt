package id.ncpulsa.member

import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.nio.charset.Charset
import java.text.NumberFormat
import java.util.Locale

/** ESC/POS receipt layout for common 58 mm (32 columns) and 80 mm (48 columns) printers. */
object BluetoothReceiptFormatter {
    private val charset = Charset.forName("CP437")

    fun format(tx: JSONObject, columns: Int): ByteArray {
        val width = if (columns >= 48) 48 else 32
        val out = ByteArrayOutputStream()
        fun command(vararg bytes: Int) {
            out.write(ByteArray(bytes.size) { bytes[it].toByte() })
        }
        fun raw(value: String) {
            val clean = value.map { if (it.code in 32..126) it else ' ' }.joinToString("")
            out.write(clean.toByteArray(charset))
        }
        fun line(value: String = "") {
            raw(value.take(width))
            command(0x0A)
        }
        fun centered(value: String) {
            command(0x1B, 0x61, 0x01)
            line(value)
            command(0x1B, 0x61, 0x00)
        }
        fun wrapped(label: String, value: String) {
            val prefix = "$label: "
            val clean = value.ifBlank { "-" }.map { if (it.code in 32..126) it else ' ' }.joinToString("")
            val words = clean.trim().split(" ").filter { it.isNotBlank() }
            var current = prefix
            for (word in words) {
                if (current.length > prefix.length && current.length + 1 + word.length > width) {
                    line(current)
                    current = " ".repeat(prefix.length) + word
                } else {
                    current += if (current.endsWith(" ")) word else " $word"
                }
                if (current.length > width) {
                    line(current.take(width))
                    current = " ".repeat(prefix.length)
                }
            }
            if (current.trim().isNotEmpty()) line(current)
        }
        fun money(value: Long): String =
            "Rp" + NumberFormat.getNumberInstance(Locale("in", "ID")).format(value.coerceAtLeast(0L))
        fun separator() = line("-".repeat(width))

        command(0x1B, 0x61, 0x01)
        command(0x1B, 0x45, 0x01)
        line("NC PULSA")
        command(0x1B, 0x45, 0x00)
        line("BUKTI TRANSAKSI")
        command(0x1B, 0x61, 0x00)
        separator()

        wrapped("ID", tx.optString("provider_ref").ifBlank { tx.optString("id") })
        wrapped("Produk", tx.optString("product_name"))
        wrapped("Tujuan", tx.optString("destination"))
        separator()

        val total = money(tx.optLong("selling_price", 0L))
        line("TOTAL".padEnd((width - total.length).coerceAtLeast(1)) + total)
        if (tx.has("profit") && !tx.isNull("profit")) {
            val profit = money(tx.optLong("profit", 0L))
            line("LABA".padEnd((width - profit.length).coerceAtLeast(1)) + profit)
        }
        separator()

        val status = when (tx.optString("status").lowercase()) {
            "success" -> "BERHASIL"
            "failed" -> "GAGAL"
            "pending" -> "MENUNGGU"
            else -> tx.optString("status").uppercase().ifBlank { "TIDAK DIKETAHUI" }
        }
        wrapped("Status", status)
        if (tx.optString("serial_number").isNotBlank()) wrapped("SN", tx.optString("serial_number"))
        if (tx.optString("provider_message").isNotBlank()) wrapped("Info", tx.optString("provider_message"))
        wrapped("Waktu", tx.optString("created_at"))
        separator()

        centered("Terima kasih")
        centered("Telah menggunakan NcPulsa")
        centered("Simpan struk ini sebagai bukti")
        line()
        return out.toByteArray()
    }
}
