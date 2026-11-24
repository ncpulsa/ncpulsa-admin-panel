package id.ncpulsa.member

import androidx.compose.foundation.clickable
import androidx.compose.foundation.background
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.draw.shadow
import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.Contacts
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.Phone
import androidx.compose.material.icons.filled.QrCodeScanner
import androidx.compose.material.icons.filled.ReceiptLong
import androidx.compose.material.icons.filled.SportsEsports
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
    val onScanQr: () -> Unit,
    val onContinue: () -> Unit,
    val onEditDestination: () -> Unit,
    val onSelectProduct: (JSONObject) -> Unit
)

private val walletProviders = listOf("DANA", "OVO", "GoPay", "ShopeePay", "LinkAja", "i.saku", "Sakuku", "DOKU")
private val nonWalletBrands = listOf("axis", "xl", "indosat", "im3", "telkomsel", "tsel", "tri", "smartfren", "by.u", "byu")

internal fun walletProviderName(product: JSONObject): String {
    val brand = product.optString("brand").trim()
    val source = "$brand ${product.optString("name")}".lowercase()
    val compact = source.replace(Regex("[^a-z0-9]"), "")
    if (nonWalletBrands.any { Regex("(^|[^a-z0-9])" + Regex.escape(it) + "([^a-z0-9]|$)").containsMatchIn(source) }) return ""
    return walletProviders.firstOrNull { compact.contains(it.lowercase().replace(Regex("[^a-z0-9]"), "")) }
        ?: brand.takeIf {
            it.isNotBlank() &&
                !listOf("e-money", "emoney", "e-wallet", "ewallet", "uang elektronik").any { generic -> it.equals(generic, true) } &&
                listOf("e-money", "emoney", "e-wallet", "ewallet", "uang elektronik").any(product.optString("category").lowercase()::contains)
        }.orEmpty()
}

internal fun isEWalletCatalogProduct(product: JSONObject): Boolean =
    product.optString("category").trim().equals("E-Money", true) && walletProviderName(product).isNotBlank()

internal fun isVoucherCatalogProduct(product: JSONObject): Boolean =
    !product.optString("product_type").equals("postpaid", true) &&
        product.optString("category").trim().equals("Voucher", true)

internal fun voucherProviderName(product: JSONObject): String =
    product.optString("brand").trim().ifBlank { product.optString("category").trim() }

private val knownGameProviders = listOf("Mobile Legends", "Free Fire", "PUBG Mobile", "Call of Duty Mobile", "Valorant", "Roblox", "Genshin Impact", "Honkai Star Rail", "Garena Shell", "Steam Wallet", "Riot Points")

internal fun gameProviderName(product: JSONObject): String {
    val source = "${product.optString("brand")} ${product.optString("name")} ${product.optString("category")}".lowercase()
    return knownGameProviders.firstOrNull { provider ->
        val key = provider.lowercase()
        source.contains(key) || (key == "mobile legends" && source.contains("mobile legend")) || (key == "call of duty mobile" && source.contains("codm"))
    } ?: product.optString("brand").trim().takeIf { it.isNotBlank() }.orEmpty()
}

internal fun isGameCatalogProduct(product: JSONObject): Boolean =
    !product.optString("product_type").equals("postpaid", true) &&
        product.optString("category").trim().equals("Games", true)
private fun productNominal(product: JSONObject): Double? {
    val explicit = listOf("nominal", "amount", "denomination", "product_nominal")
        .firstNotNullOfOrNull { key ->
            if (!product.has(key) || product.isNull(key)) null
            else product.optString(key).filter { it.isDigit() || it == '.' || it == ',' }.takeIf { it.isNotBlank() }
        }
    val source = explicit ?: product.optString("name").ifBlank { product.optString("code") }
    val match = Regex("""\d+(?:[.,]\d+)?""").find(source) ?: return null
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
    val mobileCategory = categoryKey == "pulsa" || categoryKey == "paket data" || categoryKey == "paket telepon" || categoryKey == "paket sms & telepon" || categoryKey == "e-wallet"
    val walletCategory = categoryKey == "e-wallet"
    val gameCategory = categoryKey == "game"
    val detectedOperator = if (mobileCategory && !walletCategory) detectIndonesianOperator(args.destination) else null
    val categoryProducts = (if ((mobileCategory && !walletCategory && detectedOperator == null)) emptyList() else args.products.filter { p ->
        val haystack = "${p.optString("name")} ${p.optString("brand")} ${p.optString("category")} ${p.optString("code")}".lowercase()
        val postpaid = p.optString("product_type").equals("postpaid", true)
        val providerCategory = p.optString("category").trim()
        val matchesCategory = when (categoryKey) {
            "pulsa" -> !postpaid && providerCategory.equals("Pulsa", true)
            "paket data" -> !postpaid && providerCategory.equals("Data", true)
            "paket telepon", "paket sms & telepon" -> !postpaid && providerCategory.equals("Paket SMS & Telpon", true)
            "voucher" -> !postpaid && isVoucherCatalogProduct(p) && (args.brandFilter.isBlank() || voucherProviderName(p).equals(args.brandFilter, true))
            "aktivasi voucher" -> !postpaid && providerCategory.equals("Aktivasi Voucher", true)
            "aktivasi perdana" -> !postpaid && providerCategory.equals("Aktivasi Perdana", true)
            "e-wallet" -> !postpaid && isEWalletCatalogProduct(p) && walletProviderName(p).equals(args.brandFilter, true)
            "token pln" -> !postpaid && providerCategory.equals("PLN", true)
            "game" -> !postpaid && isGameCatalogProduct(p) && (args.brandFilter.isBlank() || gameProviderName(p).equals(args.brandFilter, true))
            "tv" -> !postpaid && providerCategory.equals("TV", true)
            "pln pascabayar" -> postpaid && providerCategory.equals("Pascabayar", true) && listOf("pln", "listrik").any(haystack::contains)
            "internet pascabayar" -> postpaid && providerCategory.equals("Pascabayar", true) && listOf("internet", "indihome", "speedy", "wifi", "tv kabel").any(haystack::contains)
            "telepon pascabayar" -> postpaid && providerCategory.equals("Pascabayar", true) && listOf("telepon", "telkom", "speedy").any(haystack::contains)
            "pascabayar lainnya" -> postpaid && providerCategory.equals("Pascabayar", true)
            else -> if (categoryKey.startsWith("pascabayar:")) {
                postpaid && providerCategory.equals(args.category.substringAfter(":", "").trim(), true)
            } else false
        }
        matchesCategory && (detectedOperator == null || detectedOperator.aliases.any(haystack::contains))
    }).sortedWith(compareBy<JSONObject> { productNominal(it) ?: Double.MAX_VALUE }.thenBy { it.optString("name") })
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            IconButton(onClick = args.onBack) { Icon(Icons.Default.ArrowBack, contentDescription = "Kembali", tint = Color(0xFF0B1F3A)) }
            Text(args.category, color = Color(0xFF0B1F3A), fontSize = 19.sp, fontWeight = FontWeight.Bold)
        }
        if (!args.destinationConfirmed && !mobileCategory && !gameCategory && categoryKey.contains("pascabayar")) {
            Text(if (args.category == "Game") "Masukkan Player ID" else if (args.category.contains("Pascabayar")) "Masukkan ID pelanggan" else "Masukkan nomor tujuan", color = Color(0xFF0B1F3A), fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
            if (detectedOperator != null) {
                Text("Operator terdeteksi: ${detectedOperator.name}", color = Color(0xFF16803C), fontWeight = FontWeight.SemiBold, fontSize = 12.sp)
            }
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                OutlinedTextField(
                    value = args.destination,
                    onValueChange = args.onDestinationChange,
                    modifier = Modifier.weight(1f), singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = if (args.category == "Game") KeyboardType.Text else KeyboardType.Phone),
                    label = { Text(if (args.category == "Game") "Player ID / User ID" else if (args.category.contains("Pascabayar")) "ID pelanggan / nomor meter" else "Nomor HP tujuan") },
                    leadingIcon = { Icon(Icons.Default.Phone, contentDescription = null, tint = Color(0xFF1677F2)) }
                )
                IconButton(onClick = args.onScanQr, modifier = Modifier.size(50.dp)) {
                    Icon(Icons.Default.QrCodeScanner, contentDescription = "Scan QR", tint = Color(0xFF1677F2), modifier = Modifier.size(27.dp))
                }
            }
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                if (args.category == "Pulsa" || args.category == "Paket Data" || args.category == "Paket Telepon" || args.category == "E-Wallet" || args.category == "Token PLN") {
                    OutlinedButton(onClick = args.onContact, modifier = Modifier.weight(1f)) {
                        Icon(Icons.Default.Contacts, contentDescription = null); Spacer(Modifier.width(5.dp)); Text("Kontak")
                    }
                }
                OutlinedButton(onClick = args.onVoice, modifier = Modifier.weight(1f)) {
                    Icon(Icons.Default.Mic, contentDescription = null); Spacer(Modifier.width(5.dp)); Text("Suara")
                }
            }
            if (args.category.lowercase().contains("pascabayar")) {
                Text(
                    "Isi nomor pelanggan, lalu tekan Cek tagihan untuk memilih layanan yang akan diperiksa.",
                    color = Color(0xFF64748B),
                    fontSize = 12.sp
                )
                Button(
                    onClick = args.onContinue,
                    enabled = args.destination.isNotBlank() && !args.productsLoading,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Icon(Icons.Default.ReceiptLong, contentDescription = null)
                    Spacer(Modifier.width(8.dp))
                    Text("Cek tagihan")
                }
            }
            if (args.purchaseError.isNotBlank()) Text(args.purchaseError, color = Color(0xFFB42318), fontSize = 12.sp)
        } else {
            if (mobileCategory) {
                Text(if (walletCategory) "Masukkan nomor akun ${args.brandFilter}" else "Masukkan nomor tujuan", color = Color(0xFF0B1F3A), fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    OutlinedTextField(
                        value = args.destination,
                        onValueChange = args.onDestinationChange,
                        modifier = Modifier.weight(1f), singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone),
                        label = { Text(if (walletCategory) "Nomor HP / ID akun ${args.brandFilter}" else "Nomor HP tujuan") },
                        leadingIcon = { Icon(Icons.Default.Phone, contentDescription = null, tint = Color(0xFF1677F2)) }
                    )
                    IconButton(onClick = args.onScanQr, modifier = Modifier.size(50.dp)) {
                        Icon(Icons.Default.QrCodeScanner, contentDescription = "Scan QR", tint = Color(0xFF1677F2), modifier = Modifier.size(27.dp))
                    }
                }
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
            } else if (gameCategory) {
                Text("Masukkan Player ID / User ID", color = Color(0xFF0B1F3A), fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    OutlinedTextField(value = args.destination, onValueChange = args.onDestinationChange, modifier = Modifier.weight(1f), singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Text), label = { Text("Player ID / User ID") }, leadingIcon = { Icon(Icons.Default.SportsEsports, contentDescription = null, tint = Color(0xFF1677F2)) })
                    IconButton(onClick = args.onScanQr, modifier = Modifier.size(50.dp)) {
                        Icon(Icons.Default.QrCodeScanner, contentDescription = "Scan QR", tint = Color(0xFF1677F2), modifier = Modifier.size(27.dp))
                    }
                }
            } else if (categoryKey.contains("pascabayar")) {
                Text("Nomor tujuan: ${args.destination}", color = Color(0xFF64748B), fontSize = 12.sp)
                TextButton(onClick = args.onEditDestination) { Text("Ubah nomor tujuan") }
            } else {
                Text("Masukkan nomor tujuan", color = Color(0xFF0B1F3A), fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    OutlinedTextField(
                        value = args.destination,
                        onValueChange = args.onDestinationChange,
                        modifier = Modifier.weight(1f), singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone),
                        label = { Text("Nomor HP / ID tujuan") },
                        leadingIcon = { Icon(Icons.Default.Phone, contentDescription = null, tint = Color(0xFF1677F2)) }
                    )
                    IconButton(onClick = args.onScanQr, modifier = Modifier.size(50.dp)) {
                        Icon(Icons.Default.QrCodeScanner, contentDescription = "Scan QR", tint = Color(0xFF1677F2), modifier = Modifier.size(27.dp))
                    }
                }
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    if (categoryKey in listOf("voucher", "aktivasi voucher", "aktivasi perdana", "tv", "token pln")) {
                        OutlinedButton(onClick = args.onContact, modifier = Modifier.weight(1f)) {
                            Icon(Icons.Default.Contacts, contentDescription = null); Spacer(Modifier.width(5.dp)); Text("Kontak")
                        }
                    }
                    OutlinedButton(onClick = args.onVoice, modifier = Modifier.weight(1f)) {
                        Icon(Icons.Default.Mic, contentDescription = null); Spacer(Modifier.width(5.dp)); Text("Suara")
                    }
                }
            }
            if (args.purchaseError.isNotBlank()) Text(args.purchaseError, color = Color(0xFFB42318), fontSize = 12.sp)
            if (args.productsLoading) CircularProgressIndicator(modifier = Modifier.size(24.dp), strokeWidth = 2.dp)
            if (args.productsError.isNotBlank()) Text(args.productsError, color = Color(0xFFB42318), fontSize = 12.sp)
            if (!args.productsLoading && args.productsError.isBlank() && categoryProducts.isEmpty()) {
                if (walletCategory) {
                    Text("Produk untuk ${args.brandFilter} belum tersedia di katalog aktif.", color = Color(0xFF64748B), fontSize = 12.sp)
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
                            .shadow(7.dp, RoundedCornerShape(15.dp))
                            .background(Color.White, RoundedCornerShape(15.dp))
                            .clickable { args.onSelectProduct(product) }
                            .padding(horizontal = 14.dp, vertical = 14.dp),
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
                            val description = product.optString("description").trim()
                            if (description.isNotBlank()) {
                                Text(
                                    text = description,
                                    color = Color(0xFF64748B),
                                    fontSize = 11.sp,
                                    lineHeight = 15.sp,
                                    maxLines = 3
                                )
                            } else if (args.category == "Paket Data") {
                                Text(
                                    text = "Masa aktif belum dicantumkan oleh penyedia.",
                                    color = Color(0xFF94A3B8),
                                    fontSize = 10.sp,
                                    lineHeight = 14.sp,
                                    maxLines = 2
                                )
                            }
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
