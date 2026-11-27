package id.ncpulsa.member.transaction.pulsa

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowDropDown
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/** Pemilih kelompok produk Pulsa/paket seluler setelah nomor tujuan dikonfirmasi. */
@Composable
internal fun PulsaProductPicker(
    productGroups: List<String>,
    productsLoading: Boolean,
    operatorDetected: Boolean,
    destination: String,
    onSelectGroup: (String) -> Unit
) {
    var expanded by remember { mutableStateOf(false) }
    Box(Modifier.fillMaxWidth()) {
        Button(
            onClick = { expanded = true },
            enabled = !productsLoading && operatorDetected && destination.filter(Char::isDigit).length >= 8,
            modifier = Modifier.fillMaxWidth().height(52.dp),
            shape = RoundedCornerShape(12.dp),
            colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF17A2B8))
        ) {
            Text("Pilih Produk", fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
            Spacer(Modifier.width(8.dp))
            Icon(Icons.Default.ArrowDropDown, contentDescription = null)
        }
        DropdownMenu(expanded = expanded, onDismissRequest = { expanded = false }) {
            if (productGroups.isEmpty()) {
                DropdownMenuItem(
                    text = { Text("Produk belum tersedia di katalog") },
                    enabled = false,
                    onClick = {}
                )
            } else {
                DropdownMenuItem(
                    text = { Text("Semua produk") },
                    onClick = {
                        onSelectGroup("__ALL__")
                        expanded = false
                    }
                )
                productGroups.forEach { group ->
                    DropdownMenuItem(
                        text = { Text(group) },
                        onClick = {
                            onSelectGroup(group)
                            expanded = false
                        }
                    )
                }
            }
        }
    }
}
