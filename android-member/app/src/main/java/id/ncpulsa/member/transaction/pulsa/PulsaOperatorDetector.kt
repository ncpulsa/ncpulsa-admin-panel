package id.ncpulsa.member.transaction.pulsa

/** Aturan deteksi operator khusus transaksi Pulsa dan paket seluler. */
internal data class DetectedOperator(val name: String, val aliases: List<String>)

internal fun detectIndonesianOperator(rawNumber: String): DetectedOperator? {
    var number = rawNumber.filter(Char::isDigit)
    if (number.startsWith("62")) number = "0" + number.drop(2)
    if (!number.startsWith("0")) return null

    // By.U uses the 0851 prefix and must not be mixed with Telkomsel products.
    val prefixes = listOf(
        "By.U" to (listOf("0851") to listOf("by.u", "byu")),
        "Telkomsel" to (listOf("0811", "0812", "0813", "0821", "0822", "0823", "0852", "0853") to listOf("telkomsel", "tsel")),
        "XL" to (listOf("0817", "0818", "0819", "0859", "0877", "0878") to listOf("xl")),
        "Axis" to (listOf("0831", "0832", "0833", "0838") to listOf("axis")),
        "Indosat" to (listOf("0814", "0815", "0816", "0855", "0856", "0857", "0858") to listOf("indosat", "im3", "mentari", "matrix")),
        "Tri" to (listOf("0895", "0896", "0897", "0898", "0899") to listOf("tri", "three")),
        "Smartfren" to (listOf("0881", "0882", "0883", "0884", "0885", "0886", "0887", "0888", "0889") to listOf("smartfren"))
    )
    val match = prefixes.firstOrNull { (_, data) -> data.first.any { prefix -> number.startsWith(prefix) } }
    return match?.let { DetectedOperator(it.first, it.second.second) }
}

/** Filter only cellular products matching the detected operator aliases. */
internal fun filterProductsForOperator(
    products: List<org.json.JSONObject>,
    operator: DetectedOperator?
): List<org.json.JSONObject> {
    if (operator == null) return emptyList()
    return products.filter { product ->
        val aliases = operator.aliases.map { it.lowercase().replace(Regex("[^a-z0-9]"), "") }
        val descriptiveFields = listOf(
            product.optString("brand"),
            product.optString("category"),
            product.optString("name")
        )
        val descriptiveMatch = descriptiveFields.any { field ->
            aliases.any { alias ->
                alias.isNotBlank() && Regex(
                    "(^|[^a-z0-9])" + Regex.escape(alias) + "([^a-z0-9]|$)",
                    RegexOption.IGNORE_CASE
                ).containsMatchIn(field)
            }
        }
        // SKU codes are less structured; only accept an operator prefix so an
        // incidental substring (for example "xl" inside another code) cannot
        // leak a different operator's products into this list.
        val normalizedCode = product.optString("code").lowercase().replace(Regex("[^a-z0-9]"), "")
        val codeMatch = aliases.any { alias -> alias.isNotBlank() && normalizedCode.startsWith(alias) }
        descriptiveMatch || codeMatch
    }
}
