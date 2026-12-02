package id.ncpulsa.member.transaction.pulsa

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/** Status operator yang dipakai pada tahap input nomor dan daftar produk Pulsa. */
@Composable
internal fun PulsaOperatorStatus(operatorName: String?) {
    val detected = !operatorName.isNullOrBlank()
    Surface(
        modifier = Modifier,
        color = if (detected) Color(0xFFEAF7EF) else Color(0xFFFFF4E5),
        shape = RoundedCornerShape(9.dp)
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 11.dp, vertical = 7.dp),
            horizontalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            Text(
                text = if (detected) "OPERATOR" else "OPERATOR BELUM DIKENALI",
                color = if (detected) Color(0xFF16803C) else Color(0xFF9A5B0A),
                fontWeight = FontWeight.Bold,
                fontSize = 10.sp
            )
            if (detected) {
                Text(
                    text = operatorName.orEmpty(),
                    color = Color(0xFF166534),
                    fontWeight = FontWeight.SemiBold,
                    fontSize = 12.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
            } else {
                Text(
                    text = "Periksa kembali nomor tujuan",
                    color = Color(0xFF9A5B0A),
                    fontSize = 11.sp
                )
            }
        }
    }
}
