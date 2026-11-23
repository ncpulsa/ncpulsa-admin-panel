package id.ncpulsa.member

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.Contacts
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.Phone
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.text.font.FontWeight
import org.json.JSONObject

internal data class CategoryScreenArgs(
    val category: String,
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

@Composable
internal fun CategoryProductScreen(args: CategoryScreenArgs) {
    val categoryKey = args.category.lowercase()
    val categoryProducts = args.products.filter { p ->
        val haystack = "${p.optString("name")} ${p.optString("brand")} ${p.optString("category")} ${p.optString("code")}".lowercase()
        val postpaid = p.optString("product_type") == "postpaid"
        when (categoryKey) {
            "pulsa" -> !postpaid && listOf("pulsa","tsel","telkomsel","axis","xl","indosat","tri","smartfren").any(haystack::contains)
            "paket data" -> !postpaid && listOf("data","internet","kuota").any(haystack::contains)
            "token pln" -> !postpaid && listOf("token","pln").any(haystack::contains)
            "game" -> !postpaid && listOf("game","free fire","mobile legends","mobile legend","pubg","garena","call of duty","codm").any(haystack::contains)
            "pln pascabayar" -> postpaid && listOf("pln","listrik").any(haystack::contains)
            "internet pascabayar" -> postpaid && listOf("internet","indihome","wifi","first media","biznet").any(haystack::contains)
            "telepon pascabayar" -> postpaid && listOf("telepon","telkom","pascabayar").any(haystack::contains)
            "pascabayar lainnya" -> postpaid
            else -> false
        }
    }
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            IconButton(onClick = args.onBack) { Icon(Icons.Default.ArrowBack, contentDescription = "Kembali", tint = Color(0xFF0B1F3A)) }
            Text(args.category, color = Color(0xFF0B1F3A), fontSize = 19.sp, fontWeight = FontWeight.Bold)
        }
        if (!args.destinationConfirmed) {
            Text(if (args.category == "Game") "Masukkan Player ID" else if (args.category.contains("Pascabayar")) "Masukkan ID pelanggan" else "Masukkan nomor tujuan", color = Color(0xFF0B1F3A), fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
            OutlinedTextField(
                value = args.destination,
                onValueChange = args.onDestinationChange,
                modifier = Modifier.fillMaxWidth(), singleLine = true,
                label = { Text(if (args.category == "Game") "Player ID / User ID" else if (args.category.contains("Pascabayar")) "ID pelanggan / nomor meter" else "Nomor HP tujuan") },
                leadingIcon = { Icon(Icons.Default.Phone, contentDescription = null, tint = Color(0xFF1677F2)) }
            )
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                if (args.category == "Pulsa" || args.category == "Paket Data") {
                    OutlinedButton(onClick = args.onContact, modifier = Modifier.weight(1f)) {
                        Icon(Icons.Default.Contacts, contentDescription = null); Spacer(Modifier.width(5.dp)); Text("Kontak")
                    }
                }
                OutlinedButton(onClick = args.onVoice, modifier = Modifier.weight(1f)) {
                    Icon(Icons.Default.Mic, contentDescription = null); Spacer(Modifier.width(5.dp)); Text("Suara")
                }
            }
            if (args.purchaseError.isNotBlank()) Text(args.purchaseError, color = Color(0xFFB42318), fontSize = 12.sp)
            Button(onClick = args.onContinue, enabled = args.destination.isNotBlank(), modifier = Modifier.fillMaxWidth(), colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF1677F2))) {
                Text("Lanjut Pilih Produk")
            }
        } else {
            Text("Nomor tujuan: ${args.destination}", color = Color(0xFF64748B), fontSize = 12.sp)
            TextButton(onClick = args.onEditDestination) { Text("Ubah nomor tujuan") }
            if (args.productsLoading) CircularProgressIndicator(modifier = Modifier.size(24.dp), strokeWidth = 2.dp)
            if (args.productsError.isNotBlank()) Text(args.productsError, color = Color(0xFFB42318), fontSize = 12.sp)
            if (!args.productsLoading && args.productsError.isBlank() && categoryProducts.isEmpty()) {
                EmptyHistory("Produk belum tersedia", "Produk kategori ini belum tersedia di katalog.")
            }
            categoryProducts.chunked(2).forEach { rowProducts ->
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    rowProducts.forEach { product ->
                        val rawName = product.optString("name", "Produk")
                        val brand = product.optString("brand").replace(Regex("\\bTSEL\\b", RegexOption.IGNORE_CASE), "Telkomsel")
                        val cleanName = rawName.replace(Regex("\\bTSEL\\b", RegexOption.IGNORE_CASE), "Telkomsel")
                            .replace(Regex("\\bREGULER\\b", RegexOption.IGNORE_CASE), "")
                            .replace(Regex("(\\d+)\\s*RB\\b", RegexOption.IGNORE_CASE)) { "${it.groupValues[1]}.000" }
                            .replace(Regex("\\s+"), " ").trim()
                        val displayName = when {
                            args.category == "Pulsa" && !cleanName.startsWith("Pulsa", true) -> "Pulsa ${if (brand.isNotBlank() && !cleanName.contains(brand, true)) "$brand " else ""}$cleanName"
                            brand.isNotBlank() && !cleanName.contains(brand, true) -> "$brand $cleanName"
                            else -> cleanName
                        }
                        Card(colors = CardDefaults.cardColors(containerColor = Color.White), shape = RoundedCornerShape(16.dp),
                            elevation = CardDefaults.cardElevation(defaultElevation = 2.dp),
                            modifier = Modifier.weight(1f).heightIn(min = 142.dp).clickable { args.onSelectProduct(product) }) {
                            Column(Modifier.fillMaxSize()) {
                                Box(Modifier.fillMaxWidth().background(Brush.horizontalGradient(listOf(Color(0xFF0B1F3A), Color(0xFF1677F2)))).padding(horizontal = 12.dp, vertical = 8.dp)) {
                                    Text(displayName.take(30), color = Color.White, fontWeight = FontWeight.Bold, fontSize = 11.sp, maxLines = 1)
                                }
                                Column(Modifier.weight(1f).fillMaxWidth().padding(12.dp), verticalArrangement = Arrangement.spacedBy(7.dp)) {
                                    Text(displayName, color = Color(0xFF0B1F3A), fontWeight = FontWeight.SemiBold, fontSize = 13.sp, maxLines = 3)
                                    Text(if (product.optString("product_type") == "postpaid") "Cek tagihan dahulu" else "Harga jual", color = Color(0xFF64748B), fontSize = 10.sp)
                                    Spacer(Modifier.weight(1f))
                                    Text(if (product.optString("product_type") == "postpaid") "Cek tagihan" else rupiah(product.optLong("selling_price", 0L)),
                                        color = Color(0xFF1677F2), fontWeight = FontWeight.ExtraBold, fontSize = 16.sp)
                                }
                            }
                        }
                    }
                    if (rowProducts.size == 1) Spacer(Modifier.weight(1f))
                }
            }
        }
    }
}
