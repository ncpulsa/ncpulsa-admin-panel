package id.ncpulsa.member.transaction.pulsa

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/** Pemilih operator berbentuk kartu setelah nomor tujuan terdeteksi. */
@Composable
internal fun PulsaProductPicker(
    productGroups: List<String>,
    productsLoading: Boolean,
    operatorDetected: Boolean,
    destination: String,
    onSelectGroup: (String) -> Unit
) {
    val validGroups = productGroups.filter { it.isNotBlank() && it != "Operator lainnya" }
    BoxWithConstraints(modifier = Modifier.fillMaxWidth()) {
        // Use one full-width card on narrow phones to avoid squeezed operator choices.
        val columnsPerRow = if (maxWidth < 360.dp) 1 else 2
        Column(
            modifier = Modifier.fillMaxWidth(),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
        Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
            Text(
                "Pilih operator",
                color = Color(0xFF172B4D),
                fontSize = 16.sp,
                fontWeight = FontWeight.Bold
            )
            Text(
                if (operatorDetected) "Nomor $destination terdeteksi. Pilih operator untuk melihat produknya."
                else "Masukkan nomor tujuan yang valid untuk mendeteksi operator.",
                color = Color(0xFF64748B),
                fontSize = 11.sp
            )
        }

        if (productsLoading) {
            Surface(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(14.dp),
                color = Color(0xFFF4F8FB)
            ) {
                Row(
                    modifier = Modifier.padding(14.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    CircularProgressIndicator(
                        modifier = Modifier.size(18.dp),
                        strokeWidth = 2.dp,
                        color = Color(0xFF087EAA)
                    )
                    Text("Memuat pilihan operator…", color = Color(0xFF64748B), fontSize = 12.sp)
                }
            }
        } else if (!operatorDetected || destination.filter(Char::isDigit).length < 8) {
            Surface(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(14.dp),
                color = Color(0xFFF4F8FB)
            ) {
                Text(
                    "Operator akan muncul otomatis setelah nomor tujuan dikenali.",
                    modifier = Modifier.padding(14.dp),
                    color = Color(0xFF64748B),
                    fontSize = 12.sp
                )
            }
        } else if (validGroups.isEmpty()) {
            Surface(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(14.dp),
                color = Color(0xFFFFF7ED)
            ) {
                Text(
                    "Produk untuk operator ini belum tersedia.",
                    modifier = Modifier.padding(14.dp),
                    color = Color(0xFF9A3412),
                    fontSize = 12.sp
                )
            }
        } else {
            validGroups.chunked(columnsPerRow).forEach { pair ->
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    pair.forEach { group ->
                        val accent = when (group.lowercase()) {
                            "telkomsel" -> Color(0xFFE53935)
                            "by.u", "byu" -> Color(0xFF673AB7)
                            "xl" -> Color(0xFF1976D2)
                            "axis" -> Color(0xFF673AB7)
                            "indosat" -> Color(0xFFE0A000)
                            "tri" -> Color(0xFF6D3BBF)
                            "smartfren" -> Color(0xFFB3261E)
                            else -> Color(0xFF087EAA)
                        }
                        Surface(
                            modifier = Modifier.weight(1f)
                                .heightIn(min = 76.dp)
                                .clickable { onSelectGroup(group) },
                            shape = RoundedCornerShape(15.dp),
                            color = Color.White,
                            border = androidx.compose.foundation.BorderStroke(1.dp, Color(0xFFE1E8F0)),
                            shadowElevation = 1.dp
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 12.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp)
                            ) {
                                Surface(
                                    modifier = Modifier.size(40.dp),
                                    shape = CircleShape,
                                    color = accent.copy(alpha = 0.10f)
                                ) {
                                    Box(contentAlignment = Alignment.Center) {
                                        Text(
                                            group.take(2).uppercase(),
                                            color = accent,
                                            fontSize = 12.sp,
                                            fontWeight = FontWeight.ExtraBold
                                        )
                                    }
                                }
                                Column(
                                    modifier = Modifier.weight(1f),
                                    verticalArrangement = Arrangement.spacedBy(2.dp)
                                ) {
                                    Text(
                                        group,
                                        color = Color(0xFF172B4D),
                                        fontSize = 13.sp,
                                        fontWeight = FontWeight.Bold,
                                        maxLines = 1
                                    )
                                    Text(
                                        "Lihat produk",
                                        color = Color(0xFF64748B),
                                        fontSize = 10.sp
                                    )
                                }
                            }
                        }
                    }
                    if (columnsPerRow == 2 && pair.size == 1) {
                        Box(Modifier.weight(1f))
                    }
                }
            }
        }
        }
    }
}
