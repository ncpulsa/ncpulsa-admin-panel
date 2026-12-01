package id.ncpulsa.member

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import org.json.JSONObject

@Composable
internal fun PrepaidConfirmationSheet(
    product: JSONObject,
    token: String,
    destination: String,
    busy: Boolean,
    error: String,
    balance: Long,
    onDeposit: () -> Unit,
    canBuy: Boolean,
    onLater: () -> Unit,
    onBuy: () -> Unit
) {
    val rawName = product.optString("name", "Produk").trim().ifBlank { "Produk" }
    val nominal = listOf("nominal", "amount", "denomination", "product_nominal")
        .firstNotNullOfOrNull { key ->
            if (product.has(key) && !product.isNull(key)) product.optString(key).trim().takeIf { it.isNotBlank() } else null
        }
    val productLabel = nominal ?: Regex("""\d+(?:[.,]\d+)*""").findAll(rawName).lastOrNull()?.value ?: rawName
    var referralBalance by remember(token) { mutableLongStateOf(0L) }
    LaunchedEffect(token) {
        try {
            val referral = NcPulsaApi.referral(token)
            referralBalance = referral.optLong("available_commission", 0L).coerceAtLeast(0L)
        } catch (_: Exception) {
            referralBalance = 0L
        }
    }
    val price = product.optLong("selling_price", 0L)
    val serverInsufficientBalance = error.contains("saldo", true) &&
        (error.contains("cukup", true) || error.contains("kurang", true) || error.contains("insufficient", true))
    // A missing/zero/negative catalog price must never be treated as a free product.
    // Lock the purchase action until the server catalog provides a valid selling price.
    val invalidPrice = price <= 0L
    val insufficientBalance = !invalidPrice && (balance < price || serverInsufficientBalance)
    val shortage = (price - balance).coerceAtLeast(0L)

    Dialog(
        onDismissRequest = { if (!busy) onLater() },
        properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false)
    ) {
        Box(
            Modifier.fillMaxSize()
                .background(Color.Black.copy(alpha = 0.34f))
                .navigationBarsPadding()
                .clickable(enabled = !busy) { onLater() },
            contentAlignment = Alignment.BottomCenter
        ) {
            Column(
                Modifier.fillMaxWidth()
                    .heightIn(max = 620.dp)
                    .background(Color.White, RoundedCornerShape(topStart = 22.dp, topEnd = 22.dp))
                    .clickable(enabled = false) {}
                    .verticalScroll(rememberScrollState())
                    .padding(start = 20.dp, end = 20.dp, top = 14.dp, bottom = 20.dp),
                verticalArrangement = Arrangement.spacedBy(0.dp)
            ) {
                Box(
                    Modifier.align(Alignment.CenterHorizontally)
                        .width(46.dp).height(4.dp)
                        .background(Color(0xFFD4DADD), RoundedCornerShape(8.dp))
                )
                Spacer(Modifier.height(20.dp))
                Text(
                    "Detail Pembelian",
                    color = Color(0xFF263238),
                    fontSize = 20.sp,
                    fontWeight = FontWeight.Bold
                )
                Spacer(Modifier.height(18.dp))
                PrepaidSummaryRow("No. Pengisian", destination)
                Divider(color = Color(0xFFE5E7EB))
                PrepaidSummaryRow("Produk", productLabel)
                HorizontalDivider(color = Color(0xFFE5E7EB))
                PrepaidSummaryRow("Total Bayar", rupiah(price))
                HorizontalDivider(color = Color(0xFFE5E7EB))
                PrepaidSummaryRow("Saldo Tersedia", rupiah(balance))
                if (invalidPrice) {
                    Spacer(Modifier.height(8.dp))
                    Card(colors = CardDefaults.cardColors(containerColor = Color(0xFFFDECEC)), shape = RoundedCornerShape(12.dp)) {
                        Column(Modifier.fillMaxWidth().padding(13.dp), verticalArrangement = Arrangement.spacedBy(5.dp)) {
                            Text("HARGA PRODUK TIDAK VALID", color = Color(0xFFB42318), fontWeight = FontWeight.Bold, fontSize = 13.sp)
                            Text(
                                "Harga jual produk belum tersedia atau tidak valid. Pembelian dikunci agar saldo tidak terpotong dengan nominal yang keliru. Muat ulang katalog atau hubungi admin.",
                                color = Color(0xFFB42318), fontSize = 12.sp
                            )
                        }
                    }
                }
                if (insufficientBalance) {
                    Spacer(Modifier.height(8.dp))
                    Card(colors = CardDefaults.cardColors(containerColor = Color(0xFFFDECEC)), shape = RoundedCornerShape(12.dp)) {
                        Column(Modifier.fillMaxWidth().padding(13.dp), verticalArrangement = Arrangement.spacedBy(5.dp)) {
                            Text("SALDO TIDAK MENCUKUPI", color = Color(0xFFB42318), fontWeight = FontWeight.Bold, fontSize = 13.sp)
                            Text(
                                if (shortage > 0L) "Saldo kurang ${rupiah(shortage)}. Silakan isi saldo sebelum melanjutkan transaksi."
                                else error.ifBlank { "Saldo akun belum mencukupi. Perbarui saldo sebelum mencoba kembali." },
                                color = Color(0xFFB42318), fontSize = 12.sp
                            )
                        }
                    }
                }
                HorizontalDivider(color = Color(0xFFE5E7EB))
                PrepaidSummaryRow("Cashback (Premium)", rupiah(referralBalance))
                if (error.isNotBlank() && !insufficientBalance) {
                    Spacer(Modifier.height(12.dp))
                    Text(error, color = Color(0xFFB42318), fontSize = 12.sp)
                }
                Spacer(Modifier.height(22.dp))
                BoxWithConstraints(Modifier.fillMaxWidth()) {
                    // Keep actions side by side on regular screens. Stack them only
                    // when the available width or system font scale would make taps/text cramped.
                    val stackActions = maxWidth < 380.dp || LocalDensity.current.fontScale > 1.15f
                    if (stackActions) {
                        Column(
                            modifier = Modifier.fillMaxWidth(),
                            verticalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            OutlinedButton(
                                onClick = onLater,
                                enabled = !busy,
                                modifier = Modifier.fillMaxWidth().height(60.dp),
                                shape = RoundedCornerShape(11.dp),
                                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 8.dp),
                                border = androidx.compose.foundation.BorderStroke(1.dp, Color(0xFF17A2B8))
                            ) {
                                Text("Batal", color = Color(0xFF17A2B8), fontSize = 16.sp, maxLines = 1)
                            }
                            Button(
                                onClick = if (insufficientBalance) onDeposit else onBuy,
                                enabled = !busy && !invalidPrice && (insufficientBalance || canBuy),
                                modifier = Modifier.fillMaxWidth().height(60.dp),
                                shape = RoundedCornerShape(11.dp),
                                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 8.dp),
                                colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF17A2B8))
                            ) {
                                if (busy) CircularProgressIndicator(Modifier.size(20.dp), color = Color.White, strokeWidth = 2.dp)
                                else Text(
                                    when {
                                        invalidPrice -> "Harga Tidak Valid"
                                        insufficientBalance -> "Isi Saldo"
                                        else -> "Beli"
                                    },
                                    color = Color.White, fontSize = 16.sp, fontWeight = FontWeight.SemiBold,
                                    maxLines = 1, textAlign = TextAlign.Center
                                )
                            }
                        }
                    } else {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            OutlinedButton(
                                onClick = onLater,
                                enabled = !busy,
                                modifier = Modifier.weight(1f).height(60.dp),
                                shape = RoundedCornerShape(11.dp),
                                contentPadding = PaddingValues(horizontal = 8.dp, vertical = 8.dp),
                                border = androidx.compose.foundation.BorderStroke(1.dp, Color(0xFF17A2B8))
                            ) {
                                Text("Batal", color = Color(0xFF17A2B8), fontSize = 16.sp, maxLines = 1)
                            }
                            Button(
                                onClick = if (insufficientBalance) onDeposit else onBuy,
                                enabled = !busy && !invalidPrice && (insufficientBalance || canBuy),
                                modifier = Modifier.weight(1f).height(60.dp),
                                shape = RoundedCornerShape(11.dp),
                                contentPadding = PaddingValues(horizontal = 8.dp, vertical = 8.dp),
                                colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF17A2B8))
                            ) {
                                if (busy) CircularProgressIndicator(Modifier.size(20.dp), color = Color.White, strokeWidth = 2.dp)
                                else Text(
                                    when {
                                        invalidPrice -> "Harga Tidak Valid"
                                        insufficientBalance -> "Isi Saldo"
                                        else -> "Beli"
                                    },
                                    color = Color.White, fontSize = 15.sp, fontWeight = FontWeight.SemiBold,
                                    maxLines = 1, textAlign = TextAlign.Center
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun PrepaidSummaryRow(label: String, value: String) {
    Row(
        Modifier.fillMaxWidth().padding(vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(label, modifier = Modifier.weight(1f), color = Color(0xFF263238), fontSize = 14.sp)
        Text(
            value,
            modifier = Modifier.weight(1f),
            color = Color(0xFF263238),
            fontSize = 14.sp,
            fontWeight = FontWeight.SemiBold,
            textAlign = TextAlign.End
        )
    }
}
