package id.ncpulsa.member.transaction.pulsa

import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

/** Status operator yang dipakai pada tahap input nomor dan daftar produk Pulsa. */
@Composable
internal fun PulsaOperatorStatus(operatorName: String?) {
    Text(
        text = "Operator terdeteksi: ${operatorName ?: "Tidak dikenali"}",
        color = if (operatorName != null) Color(0xFF16803C) else Color(0xFFB42318),
        fontWeight = FontWeight.SemiBold,
        fontSize = 12.sp
    )
}
