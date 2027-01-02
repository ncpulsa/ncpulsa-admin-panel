package id.ncpulsa.member.transaction.pulsa

/** Aturan deteksi operator khusus transaksi Pulsa dan paket seluler. */
internal data class DetectedOperator(val name: String, val aliases: List<String>)

private data class CatalogOperator(val name: String, val aliases: List<String>)

private val catalogOperators = listOf(
    CatalogOperator("By.U", listOf("by.u", "byu")),
    CatalogOperator("Telkomsel", listOf("telkomsel", "tsel")),
    CatalogOperator("XL", listOf("xl")),
    CatalogOperator("Axis", listOf("axis")),
    CatalogOperator("Indosat", listOf("indosat", "im3", "mentari", "matrix")),
    CatalogOperator("Tri", listOf("tri", "three")),
    CatalogOperator("Smartfren", listOf("smartfren"))
)

private fun normalizeOperatorText(value: String): String =
    value.lowercase().replace(Regex("[^a-z0-9]"), " ")

private fun operatorsMentioned(value: String): Set<String> {
    val normalized = normalizeOperatorText(value)
    return catalogOperators.filter { operator ->
        operator.aliases.any { alias ->
            val token = alias.lowercase().replace(Regex("[^a-z0-9]"), "")
            token.isNotBlank() && Regex(
                "(^|\\s)" + Regex.escape(token) + "($|\\s)",
                RegexOption.IGNORE_CASE
            ).containsMatchIn(normalized)
        }
    }.map { it.name }.toSet()
}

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

/**
 * Cellular catalogs must follow the operator inferred from the destination number.
 * Prefer an explicit brand field and reject a conflicting operator mention instead
 * of accepting a product because any unrelated field happens to contain an alias.
 */
internal fun filterProductsForOperator(
    products: List<org.json.JSONObject>,
    operator: DetectedOperator?
): List<org.json.JSONObject> {
    if (operator == null) return emptyList()
    return products.filter { product ->
        val brand = product.optString("brand")
        val brandOperators = operatorsMentioned(brand)

        when {
            // A recognized brand is authoritative, even if the product title or
            // shared category text mentions another network.
            brandOperators.isNotEmpty() -> brandOperators.size == 1 && operator.name in brandOperators
            else -> {
                val descriptiveText = listOf(
                    product.optString("name"),
                    product.optString("category"),
                    product.optString("description")
                ).joinToString(" ")
                val mentionedOperators = operatorsMentioned(descriptiveText)
                if (mentionedOperators.isNotEmpty()) {
                    // Reject mixed/ambiguous labels instead of leaking another
                    // operator's SKU into the destination's catalog.
                    mentionedOperators.size == 1 && operator.name in mentionedOperators
                } else {
                    // SKU codes are less structured; accept only a leading
                    // operator alias, never an incidental substring.
                    val normalizedCode = product.optString("code")
                        .lowercase().replace(Regex("[^a-z0-9]"), "")
                    val aliases = catalogOperators
                        .firstOrNull { it.name == operator.name }
                        ?.aliases.orEmpty()
                        .map { it.lowercase().replace(Regex("[^a-z0-9]"), "") }
                    aliases.any { alias -> alias.isNotBlank() && normalizedCode.startsWith(alias) }
                }
            }
        }
    }
}
