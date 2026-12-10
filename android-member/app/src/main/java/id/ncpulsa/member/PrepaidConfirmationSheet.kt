package id.ncpulsa.member

import androidx.compose.foundation.background
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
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
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import org.json.JSONObject

@OptIn(ExperimentalMaterial3Api::class)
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
    val invalidPrice = price <= 0L
    val insufficientBalance = !invalidPrice && (balance < price || serverInsufficientBalance)
    val shortage = (price - balance).coerceAtLeast(0L)

    val maxPopupHeight = LocalConfiguration.current.screenHeightDp.dp * 0.9f
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)

    ModalBottomSheet(
        onDismissRequest = { if (!busy) onLater() },
        sheetState = sheetState,
        shape = RoundedCornerShape(topStart = 22.dp, topEnd = 22.dp),
        containerColor = Color.White,
        scrimColor = Color.Black.copy(alpha = 0.34f),
        dragHandle = { BottomSheetDefaults.DragHandle(color = Color(0xFFD4DADD)) }
    ) {
        Column(
            Modifier
                .fillMaxWidth()
                .heightIn(max = maxPopupHeight)
                .padding(horizontal = 16.dp)
                .navigationBarsPadding()
        ) {
            Column(
                Modifier
                    .fillMaxWidth()
                    .weight(1f, fill = false)
                    .verticalScroll(rememberScrollState())
                    .padding(start = 2.dp, end = 2.dp, top = 2.dp, bottom = 64.dp),
                verticalArrangement = Arrangement.spacedBy(0.dp)
            ) {
                Text(
                    "Detail Pembelian",
                    color = Color(0xFF263238),
                    fontSize = 18.sp,
                    fontWeight = FontWeight.Bold
                )
                Spacer(Modifier.height(10.dp))
                PrepaidSummaryRow("No. Pengisian", destination)
                HorizontalDivider(color = Color(0xFFE5E7EB))
                PrepaidSummaryRow("Produk", productLabel)
                HorizontalDivider(color = Color(0xFFE5E7EB))
                PrepaidSummaryRow("Total Bayar", rupiah(price), highlight = true)
                HorizontalDivider(color = Color(0xFFE5E7EB))
                PrepaidSummaryRow("Saldo Tersedia", rupiah(balance))
                if (invalidPrice) {
                    Spacer(Modifier.height(8.dp))
                    NcTransactionStatusCard(
                        title = "HARGA PRODUK TIDAK VALID",
                        message = "Harga jual produk belum tersedia atau tidak valid. Pembelian dikunci agar saldo tidak terpotong dengan nominal yang keliru. Muat ulang katalog atau hubungi admin.",
                        kind = "error"
                    )
                }
                if (insufficientBalance) {
                    Spacer(Modifier.height(8.dp))
                    NcTransactionStatusCard(
                        title = "SALDO TIDAK MENCUKUPI",
                        message = if (shortage > 0L) "Saldo kurang ${rupiah(shortage)}. Silakan isi saldo sebelum melanjutkan transaksi."
                            else error.ifBlank { "Saldo akun belum mencukupi. Perbarui saldo sebelum mencoba kembali." },
                        kind = "error"
                    )
                }
                HorizontalDivider(color = Color(0xFFE5E7EB))
                PrepaidSummaryRow("Cashback (Premium)", rupiah(referralBalance))
                if (error.isNotBlank() && !insufficientBalance) {
                    Spacer(Modifier.height(12.dp))
                    Text(error, color = Color(0xFFB42318), fontSize = 12.sp)
                }
            }
            Column(
                Modifier
                    .fillMaxWidth()
                    .padding(start = 0.dp, end = 0.dp, top = 9.dp, bottom = 8.dp)
            ) {
                NcTransactionActionRow(
                    secondaryText = "BATAL",
                    primaryText = when {
                        invalidPrice -> "HARGA TIDAK VALID"
                        insufficientBalance -> "ISI SALDO"
                        else -> "BELI"
                    },
                    onSecondary = onLater,
                    onPrimary = if (insufficientBalance) onDeposit else onBuy,
                    enabled = !busy,
                    primaryEnabled = !invalidPrice && (insufficientBalance || canBuy),
                    busy = busy
                )
            }
        }
    }
}

@Composable
private fun PrepaidSummaryRow(label: String, value: String, highlight: Boolean = false) {
    val rowContent: @Composable () -> Unit = {
        Row(
            Modifier.fillMaxWidth().padding(horizontal = if (highlight) 10.dp else 0.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(
                label,
                modifier = Modifier.weight(1f),
                color = if (highlight) Color(0xFF172B4D) else Color(0xFF64748B),
                fontSize = if (highlight) 13.sp else 12.sp,
                fontWeight = if (highlight) FontWeight.Bold else FontWeight.Normal
            )
            Text(
                value,
                modifier = Modifier.weight(1f),
                color = if (highlight) Color(0xFF087EAA) else Color(0xFF263238),
                fontSize = if (highlight) 16.sp else 13.sp,
                fontWeight = FontWeight.Bold,
                textAlign = TextAlign.End
            )
        }
    }
    if (highlight) {
        Surface(
            modifier = Modifier.fillMaxWidth(),
            color = Color(0xFFF0FAFB),
            shape = RoundedCornerShape(12.dp)
        ) { rowContent() }
    } else {
        rowContent()
    }
}
