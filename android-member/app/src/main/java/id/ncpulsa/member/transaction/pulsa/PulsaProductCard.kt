package id.ncpulsa.member.transaction.pulsa

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/** Kartu produk untuk katalog Pulsa dan paket seluler. */
@Composable
internal fun PulsaProductCard(
    title: String,
    price: String,
    description: String,
    showDescription: Boolean,
    availabilityStatus: String = "normal",
    availabilityMessage: String = "",
    purchaseEnabled: Boolean = true,
    onClick: () -> Unit
) {
    Card(
        modifier = Modifier.fillMaxWidth().clickable(enabled = purchaseEnabled, onClick = onClick),
        shape = RoundedCornerShape(14.dp),
        border = BorderStroke(1.dp, Color(0xFFE5E8F0)),
        colors = CardDefaults.cardColors(containerColor = Color.White),
        elevation = CardDefaults.cardElevation(defaultElevation = 0.dp)
    ) {
        Column(
            Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp)
        ) {
            Text(
                text = title,
                color = Color(0xFF263238),
                fontSize = 16.sp,
                fontWeight = FontWeight.Medium,
                maxLines = 2
            )
            Text(
                text = price,
                color = Color(0xFF17A2B8),
                fontWeight = FontWeight.SemiBold,
                fontSize = 15.sp
            )
            val statusLabel = when (availabilityStatus) {
                "gangguan" -> "Gangguan"
                "stok_habis" -> "Stok habis"
                "normal" -> "Normal"
                else -> "Belum diperiksa"
            }
            val statusColor = when (availabilityStatus) {
                "gangguan", "stok_habis" -> Color(0xFFB42318)
                "normal" -> Color(0xFF16803C)
                else -> Color(0xFFB7791F)
            }
            Text(
                text = statusLabel,
                color = statusColor,
                fontWeight = FontWeight.SemiBold,
                fontSize = 11.sp
            )
            if (availabilityStatus != "normal" && availabilityMessage.isNotBlank()) {
                Text(
                    text = availabilityMessage,
                    color = Color(0xFF64748B),
                    fontSize = 10.sp,
                    maxLines = 2
                )
            }
            if (showDescription) {
                Text(
                    text = description,
                    color = Color(0xFF64748B),
                    fontSize = 11.sp,
                    lineHeight = 15.sp,
                    maxLines = 2
                )
            }
        }
    }
}
