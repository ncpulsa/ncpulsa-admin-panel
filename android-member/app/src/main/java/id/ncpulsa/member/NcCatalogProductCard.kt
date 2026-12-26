package id.ncpulsa.member

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowDropDown
import androidx.compose.material.icons.filled.ReceiptLong
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/** Shared product card used by cellular and other transaction categories. */
@Composable
internal fun NcCatalogProductCard(
    title: String,
    price: String,
    description: String,
    showDescription: Boolean,
    availabilityStatus: String = "normal",
    availabilityMessage: String = "",
    purchaseEnabled: Boolean = true,
    isPromo: Boolean = false,
    onClick: () -> Unit
) {
    // Promo replaces the ordinary Normal badge and uses the NcPulsa teal brand color.
    // Availability warnings retain priority so promo cannot hide an outage or empty stock.
    val statusLabel = when (availabilityStatus) {
        "gangguan" -> "Gangguan"
        "stok_habis" -> "Stok habis"
        "normal" -> if (isPromo) "PROMO" else "Normal"
        else -> "Belum diperiksa"
    }
    val statusColor = when {
        availabilityStatus == "normal" && isPromo -> Color(0xFF17A2B8)
        availabilityStatus == "gangguan" || availabilityStatus == "stok_habis" -> Color(0xFFB42318)
        availabilityStatus == "normal" -> Color(0xFF16803C)
        else -> Color(0xFFB7791F)
    }
    Card(
        modifier = Modifier.fillMaxWidth().clickable(enabled = purchaseEnabled, onClick = onClick),
        shape = RoundedCornerShape(14.dp),
        border = BorderStroke(1.dp, Color(0xFFE2E8F0)),
        colors = CardDefaults.cardColors(containerColor = Color.White),
        elevation = CardDefaults.cardElevation(defaultElevation = 0.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 11.dp),
            horizontalArrangement = Arrangement.spacedBy(11.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Surface(
                modifier = Modifier.size(40.dp),
                shape = RoundedCornerShape(11.dp),
                color = Color(0xFFE4F7F9)
            ) {
                Box(contentAlignment = Alignment.Center) {
                    Icon(
                        Icons.Default.ReceiptLong,
                        contentDescription = null,
                        tint = Color(0xFF087EAA),
                        modifier = Modifier.size(20.dp)
                    )
                }
            }
            Column(
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        title,
                        modifier = Modifier.weight(1f),
                        color = Color(0xFF1E293B),
                        fontSize = 14.sp,
                        lineHeight = 19.sp,
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 2
                    )
                }
                if (showDescription && description.isNotBlank()) {
                    Text(
                        description,
                        color = Color(0xFF64748B),
                        fontSize = 11.sp,
                        lineHeight = 15.sp,
                        maxLines = 2
                    )
                }
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        price,
                        color = Color(0xFF087EAA),
                        fontSize = 14.sp,
                        fontWeight = FontWeight.Bold,
                        maxLines = 1
                    )
                    Surface(
                        color = when {
                            availabilityStatus == "normal" && isPromo -> Color(0xFFE4F7F9)
                            availabilityStatus == "gangguan" || availabilityStatus == "stok_habis" -> Color(0xFFFEECEB)
                            availabilityStatus == "normal" -> Color(0xFFE8F7EE)
                            else -> Color(0xFFFFF4DF)
                        },
                        shape = RoundedCornerShape(50)
                    ) {
                        Text(
                            statusLabel,
                            modifier = Modifier.padding(horizontal = 9.dp, vertical = 4.dp),
                            color = statusColor,
                            fontSize = 10.sp,
                            fontWeight = FontWeight.SemiBold,
                            maxLines = 1
                        )
                    }
                }
                if (availabilityStatus != "normal" && availabilityMessage.isNotBlank()) {
                    Text(availabilityMessage, color = Color(0xFF64748B), fontSize = 10.sp, lineHeight = 14.sp, maxLines = 2)
                }
            }
            Icon(
                Icons.Default.ArrowDropDown,
                contentDescription = null,
                tint = Color(0xFF94A3B8),
                modifier = Modifier.size(19.dp)
            )
        }
    }
}
