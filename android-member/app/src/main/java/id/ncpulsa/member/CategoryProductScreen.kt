package id.ncpulsa.member

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.Contacts
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.Phone
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.foundation.text.KeyboardOptions
import org.json.JSONObject

internal data class CategoryScreenArgs(
    val category: String,
    val brandFilter: String = "",
    val destination: String,
    val destinationConfirmed: Boolean,
    val products: List<JSONObject>,
    val productsLoading: Boolean,
    val productsError: String,
    val purchaseError: String,
    val onBack: () -> Unit,
    val onDestinationChange: (String) -> Unit,
    val onContact: () -> Unit,
    val onVoice: () -> Unit,
    val onContinue: () -> Unit,
    val onEditDestination: () -> Unit,
    val onSelectProduct: (JSONObject) -> Unit
)

internal fun isEWalletCatalogProduct(product: JSONObject): Boolean {
    val category = product.optString("category").lowercase()
    val brand = product.optString("brand").lowercase()
    val name = product.optString("name").lowercase()
    val categoryMatch = listOf("e-money", "emoney", "e-wallet", "ewallet", "uang elektronik").any(category::contains)
    val walletBrandMatch = listOf("dana", "ovo", "gopay", "go pay", "shopeepay", "linkaja", "isaku", "sakuku", "doku").any {
        brand.contains(it) || name.contains(it)
    }
    return categoryMatch || walletBrandMatch
}

private fun productNominal(product: JSONObject): Double? {
    val explicit = listOf("nominal", "amount", "denomination", "product_nominal")
        .firstNotNullOfOrNull { key ->
            if (!product.has(key) || product.isNull(key)) null
            else product.optString(key).filter { it.isDigit() || it == '.' || it == ',' }.takeIf { it.isNotBlank() }
        }
    val source = explicit ?: product.optString("name").ifBlank { product.optString("code") }
    val match = Regex("""\\d+(?:[.,]\\d+)?""").find(source) ?: return null
    val token = match.value
    val separators = token.filter { it == '.' || it == ',' }
    val normalized = when {
        separators.isEmpty() -> token.toDoubleOrNull()
        token.substringAfterLast('.').length == 3 && token.contains('.') -> token.filter(Char::isDigit).toDoubleOrNull()
        token.substringAfterLast(',').length == 3 && token.contains(',') -> token.filter(Char::isDigit).toDoubleOrNull()
        else -> token.replace(',', '.').toDoubleOrNull()
    }
    return normalized
}

private data class DetectedOperator(val name: String, val aliases: List<String>)

private fun detectIndonesianOperator(rawNumber: String): DetectedOperator? {
    var number = rawNumber.filter(Char::isDigit)
    if (number.startsWith("62")) number = "0" + number.drop(2)
    if (!number.startsWith("0")) return null

    val prefixes = listOf(
        "Telkomsel" to (listOf("0811", "0812", "0813", "0821", "0822", "0823", "0851", "0852", "0853") to listOf("telkomsel", "tsel", "by.u", "byu")),
        "XL" to (listOf("0817", "0818", "0819", "0859", "0877", "0878") to listOf("xl")),
        "Axis" to (listOf("0831", "0832", "0833", "0838") to listOf("axis")),
        "Indosat" to (listOf("0814", "0815", "0816", "0855", "0856", "0857", "0858") to listOf("indosat", "im3", "mentari", "matrix")),
        "Tri" to (listOf("0895", "0896", "0897", "0898", "0899") to listOf("tri", "three")),
        "Smartfren" to (listOf("0881", "0882", "0883", "0884", "0885", "0886", "0887", "0888", "0889") to listOf("smartfren"))
    )
    val match = prefixes.firstOrNull { (_, data) -> data.first.any { prefix -> number.startsWith(prefix) } }
    return match?.let { DetectedOperator(it.first, it.second.second) }
}

@Composable
internal fun CategoryProductScreen(args: CategoryScreenArgs) {
    val categoryKey = args.category.lowercase()
    val mobileCategory = categoryKey == "pulsa" || categoryKey == "paket data" || categoryKey == "paket telepon" || categoryKey == "e-wallet"
    val walletCategory = categoryKey == "e-wallet"
    val detectedOperator = if (mobileCategory && !walletCategory) detectIndonesianOperator(args.destination) else null
    val walletNumberReady = args.destination.filter(Char::isDigit).length >= 4
    val categoryProducts = (if ((mobileCategory && !walletCategory && detectedOperator == null) || (walletCategory && !walletNumberReady)) emptyList() else args.products.filter { p ->
        val haystack = "${p.optString("name")} ${p.optString("brand")} ${p.optString("category")} ${p.optString("code")}".lowercase()
        val postpaid = p.optString("product_type") == "postpaid"
        val providerCategory = p.optString("category").lowercase()
        val matchesCategory = when (categoryKey) {
            "pulsa" -> !postpaid && (providerCategory.contains("pulsa") || listOf("pulsa","tsel","telkomsel","axis","xl","indosat","tri","smartfren","by.u","byu").any(haystack::contains))
            "paket data" -> !postpaid && (providerCategory.contains("data") || providerCategory.contains("internet") || listOf("kuota","paket data").any(haystack::contains))
            "paket telepon" -> !postpaid && (listOf("telpon","telepon","sms & tel","sms dan tel","voice").any(providerCategory::contains) || listOf("telpon","telepon","nelpon","voice","combo").any(haystack::contains))
            "voucher" -> !postpaid && (providerCategory.contains("voucher") || listOf("voucher","steam wallet","google play","itunes","garena shell").any(haystack::contains))
            "e-wallet" -> !postpaid && isEWalletCatalogProduct(p) && (args.brandFilter.isBlank() || p.optString("brand").equals(args.brandFilter, true))
            "token pln" -> !postpaid && (providerCategory.contains("pln") || listOf("token","pln").any(haystack::contains))
            "game" -> !postpaid && (providerCategory.contains("game") || listOf("game","free fire","mobile legends","mobile legend","pubg","garena","call of duty","codm").any(haystack::contains))
            "pln pascabayar" -> postpaid && listOf("pln","listrik").any(haystack::contains)
            "internet pascabayar" -> postpaid && listOf("internet","indihome","wifi","first media","biznet").any(haystack::contains)
            "telepon pascabayar" -> postpaid && listOf("telepon","telkom","pascabayar").any(haystack::contains)
            "pascabayar lainnya" -> postpaid
            else -> false
        }
        matchesCategory && (detectedOperator == null || detectedOperator.aliases.any(haystack::contains))
    }).sortedWith(compareBy<JSONObject> { productNominal(it) ?: Double.MAX_VALUE }.thenBy { it.optString("name") })
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            IconButton(onClick = args.onBack) { Icon(Icons.Default.ArrowBack, contentDescription = "Kembali", tint = Color(0xFF0B1F3A)) }
            Text(args.category, color = Color(0xFF0B1F3A), fontSize = 19.sp, fontWeight = FontWeight.Bold)
        }
        if (!args.destinationConfirmed && !mobileCategory) {
            Text(if (args.category == "Game") "Masukkan Player ID" else if (args.category.contains("Pascabayar")) "Masukkan ID pelanggan" else "Masukkan nomor tujuan", color = Color(0xFF0B1F3A), fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
            if (detectedOperator != null) {
                Text("Operator terdeteksi: ${detectedOperator.name}", color = Color(0xFF16803C), fontWeight = FontWeight.SemiBold, fontSize = 12.sp)
            }
            OutlinedTextField(
                value = args.destination,
                onValueChange = args.onDestinationChange,
                modifier = Modifier.fillMaxWidth(), singleLine = true,
                keyboardOptions = KeyboardOptions(keyboardType = if (args.category == "Game") KeyboardType.Text else KeyboardType.Phone),
                label = { Text(if (args.category == "Game") "Player ID / User ID" else if (args.category.contains("Pascabayar")) "ID pelanggan / nomor meter" else "Nomor HP tujuan") },
                leadingIcon = { Icon(Icons.Default.Phone, contentDescription = null, tint = Color(0xFF1677F2)) }
            )
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                if (args.category == "Pulsa" || args.category == "Paket Data" || args.category == "Paket Telepon" || args.category == "E-Wallet") {
                    OutlinedButton(onClick = args.onContact, modifier = Modifier.weight(1f)) {
                        Icon(Icons.Default.Contacts, contentDescription = null); Spacer(Modifier.width(5.dp)); Text("Kontak")
                    }
                }
                OutlinedButton(onClick = args.onVoice, modifier = Modifier.weight(1f)) {
                    Icon(Icons.Default.Mic, contentDescription = null); Spacer(Modifier.width(5.dp)); Text("Suara")
                }
            }
            if (args.purchaseError.isNotBlank()) Text(args.purchaseError, color = Color(0xFFB42318), fontSize = 12.sp)
        } else {
            if (mobileCategory) {
                Text(if (walletCategory) "Masukkan nomor akun ${args.brandFilter}" else "Masukkan nomor tujuan", color = Color(0xFF0B1F3A), fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
                OutlinedTextField(
                    value = args.destination,
                    onValueChange = args.onDestinationChange,
                    modifier = Modifier.fillMaxWidth(), singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone),
                    label = { Text(if (walletCategory) "Nomor HP / ID akun ${args.brandFilter}" else "Nomor HP tujuan") },
                    leadingIcon = { Icon(Icons.Default.Phone, contentDescription = null, tint = Color(0xFF1677F2)) }
                )
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedButton(onClick = args.onContact, modifier = Modifier.weight(1f)) {
                        Icon(Icons.Default.Contacts, contentDescription = null); Spacer(Modifier.width(5.dp)); Text("Kontak")
                    }
                    OutlinedButton(onClick = args.onVoice, modifier = Modifier.weight(1f)) {
                        Icon(Icons.Default.Mic, contentDescription = null); Spacer(Modifier.width(5.dp)); Text("Suara")
                    }
                }
                if (detectedOperator == null) {
                    Text("Masukkan minimal 4 digit awal nomor untuk menampilkan produk sesuai operator.", color = Color(0xFF64748B), fontSize = 12.sp)
                } else {
                    Text("Operator terdeteksi: ${detectedOperator.name}", color = Color(0xFF16803C), fontWeight = FontWeight.SemiBold, fontSize = 12.sp)
                }
            } else {
                Text("Nomor tujuan: ${args.destination}", color = Color(0xFF64748B), fontSize = 12.sp)
                if (detectedOperator != null) {
                    Text("Operator terdeteksi: ${detectedOperator.name}", color = Color(0xFF16803C), fontWeight = FontWeight.SemiBold, fontSize = 12.sp)
                }
                TextButton(onClick = args.onEditDestination) { Text("Ubah nomor tujuan") }
            }
            if (args.productsLoading) CircularProgressIndicator(modifier = Modifier.size(24.dp), strokeWidth = 2.dp)
            if (args.productsError.isNotBlank()) Text(args.productsError, color = Color(0xFFB42318), fontSize = 12.sp)
            if (!args.productsLoading && args.productsError.isBlank() && categoryProducts.isEmpty()) {
                if (walletCategory && !walletNumberReady) {
                    Text("Masukkan minimal 4 digit nomor akun ${args.brandFilter} untuk menampilkan produk.", color = Color(0xFF64748B), fontSize = 12.sp)
                } else {
                    EmptyHistory("Produk belum tersedia", "Produk kategori ini belum tersedia di katalog.")
                }
            }
            categoryProducts.forEachIndexed { index, product ->
                val rawName = product.optString("name", "Produk")
                val brand = product.optString("brand")
                    .replace(Regex("\\bTSEL\\b", RegexOption.IGNORE_CASE), "Telkomsel")
                val cleanName = rawName
                    .replace(Regex("\\bTSEL\\b", RegexOption.IGNORE_CASE), "Telkomsel")
                    .replace(Regex("\\bREGULER\\b", RegexOption.IGNORE_CASE), "")
                    .replace(Regex("(\\d+)\\s*RB\\b", RegexOption.IGNORE_CASE)) { "${it.groupValues[1]}.000" }
                    .replace(Regex("\\s+"), " ")
                    .trim()
                val displayName = when {
                    args.category == "Pulsa" && !cleanName.startsWith("Pulsa", true) ->
                        "Pulsa ${if (brand.isNotBlank() && !cleanName.contains(brand, true)) "$brand " else ""}$cleanName"
                    brand.isNotBlank() && !cleanName.contains(brand, true) -> "$brand $cleanName"
                    else -> cleanName
                }
                Column(Modifier.fillMaxWidth()) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable { args.onSelectProduct(product) }
                            .padding(horizontal = 4.dp, vertical = 14.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(
                            modifier = Modifier.weight(1f),
                            verticalArrangement = Arrangement.spacedBy(5.dp)
                        ) {
                            Text(
                                text = displayName,
                                color = Color(0xFF172B4D),
                                fontWeight = FontWeight.SemiBold,
                                fontSize = 14.sp,
                                maxLines = 2
                            )
                            Text(
                                text = if (product.optString("product_type") == "postpaid") "Cek tagihan dahulu"
                                       else rupiah(product.optLong("selling_price", 0L)),
                                color = Color(0xFF1556A5),
                                fontWeight = FontWeight.Bold,
                                fontSize = 14.sp
                            )
                        }
                        Text(
                            text = "›",
                            color = Color(0xFF64748B),
                            fontSize = 25.sp,
                            fontWeight = FontWeight.Normal
                        )
                    }
                    if (index < categoryProducts.lastIndex) {
                        HorizontalDivider(
                            modifier = Modifier.padding(start = 4.dp),
                            thickness = 0.7.dp,
                            color = Color(0xFFDCE4EE)
                        )
                    }
                }
            }
        }
    }
}
