package id.ncpulsa.member

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ReceiptLong
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

@Composable
internal fun NcTransactionHistoryCard(
    productName: String,
    status: String,
    reference: String,
    destination: String,
    amount: String,
    serialNumber: String,
    createdAt: String,
    onDetails: () -> Unit
) {
    val normalizedStatus = status.lowercase()
    val statusLabel = when (normalizedStatus) {
        "success", "approved" -> "BERHASIL"
        "failed", "rejected" -> "GAGAL"
        else -> "PENDING"
    }
    val statusColor = when (normalizedStatus) {
        "success", "approved" -> Color(0xFF16803C)
        "failed", "rejected" -> Color(0xFFB42318)
        else -> Color(0xFF9A6500)
    }
    val statusBackground = when (normalizedStatus) {
        "success", "approved" -> Color(0xFFE5F7EB)
        "failed", "rejected" -> Color(0xFFFDECEC)
        else -> Color(0xFFFFF4DF)
    }

    Card(
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(containerColor = Color.White),
        shape = RoundedCornerShape(16.dp)
    ) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    productName.ifBlank { "Transaksi" },
                    color = Color(0xFF17324D),
                    fontSize = 14.sp,
                    fontWeight = FontWeight.Bold,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f)
                )
                Spacer(Modifier.width(8.dp))
                Surface(color = statusBackground, shape = RoundedCornerShape(20.dp)) {
                    Text(
                        statusLabel,
                        color = statusColor,
                        fontSize = 10.sp,
                        fontWeight = FontWeight.Bold,
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp)
                    )
                }
            }
            Text(
                "ID transaksi: $reference",
                color = Color(0xFF2873A8),
                fontSize = 11.sp,
                fontWeight = FontWeight.SemiBold,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
            HistoryInfoRow("Nomor tujuan", destination)
            HistoryInfoRow("Nominal", amount, emphasized = true)
            if (serialNumber.isNotBlank()) {
                Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                    Text("SERIAL NUMBER (SN)", color = Color(0xFF64748B), fontSize = 9.sp, fontWeight = FontWeight.Bold)
                    Text(serialNumber, color = Color(0xFF17324D), fontSize = 13.sp, fontWeight = FontWeight.Bold)
                }
            }
            Text(createdAt, color = Color(0xFF94A3B8), fontSize = 10.sp)
            OutlinedButton(
                onClick = onDetails,
                modifier = Modifier.fillMaxWidth().height(44.dp),
                shape = RoundedCornerShape(11.dp)
            ) {
                Icon(Icons.Default.ReceiptLong, contentDescription = null, modifier = Modifier.size(17.dp))
                Spacer(Modifier.width(7.dp))
                Text("LIHAT DETAIL TRANSAKSI", fontSize = 11.sp, fontWeight = FontWeight.Bold)
            }
        }
    }
}

@Composable
private fun HistoryInfoRow(label: String, value: String, emphasized: Boolean = false) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(label, color = Color(0xFF64748B), fontSize = 11.sp)
        Text(
            value,
            color = Color(0xFF17324D),
            fontSize = if (emphasized) 13.sp else 11.sp,
            fontWeight = if (emphasized) FontWeight.Bold else FontWeight.Medium,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis
        )
    }
}
