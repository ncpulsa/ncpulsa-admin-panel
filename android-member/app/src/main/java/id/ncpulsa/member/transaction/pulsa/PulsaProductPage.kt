package id.ncpulsa.member.transaction.pulsa

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import org.json.JSONObject

/**
 * Halaman katalog Pulsa/paket seluler setelah nomor tujuan dikonfirmasi.
 * Komponen ini hanya mengelola tampilan pemilihan produk; tidak menjalankan
 * pembayaran, mengubah saldo, atau memanggil API transaksi.
 */
@Composable
internal fun PulsaProductPage(
    destination: String,
    operatorName: String?,
    productGroups: List<String>,
    selectedProductGroup: String,
    productsLoading: Boolean,
    productsError: String,
    products: List<PulsaProductItem>,
    onSelectGroup: (String) -> Unit,
    onEditDestination: () -> Unit,
    onSelectProduct: (JSONObject) -> Unit
) {
    Column(
        modifier = Modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Text("Nomor tujuan", color = Color(0xFF64748B), fontSize = 11.sp)
            Text(destination, color = Color(0xFF263238), fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
            PulsaOperatorStatus(operatorName = operatorName)
            OutlinedButton(onClick = onEditDestination, modifier = Modifier.fillMaxWidth()) {
                Text("Ubah Nomor")
            }
        }

        PulsaProductPicker(
            productGroups = productGroups,
            productsLoading = productsLoading,
            operatorDetected = !operatorName.isNullOrBlank(),
            destination = destination,
            onSelectGroup = onSelectGroup
        )

        Surface(
            color = Color(0xFFEAF8FA),
            shape = RoundedCornerShape(topStart = 18.dp, topEnd = 18.dp),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(
                modifier = Modifier.fillMaxWidth().padding(14.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                if (productsLoading) {
                    Text("Memuat produk…", color = Color(0xFF64748B), fontSize = 12.sp)
                }
                if (productsError.isNotBlank()) {
                    Text(productsError, color = Color(0xFFB42318), fontSize = 12.sp)
                }
                if (!productsLoading && productsError.isBlank() && selectedProductGroup.isNotBlank() && products.isEmpty()) {
                    Text("Produk untuk operator/nomor ini belum tersedia di katalog aktif.", color = Color(0xFF64748B), fontSize = 12.sp)
                }
                if (selectedProductGroup.isBlank() && !productsLoading && productsError.isBlank()) {
                    Text(
                        if (operatorName.isNullOrBlank())
                            "Operator belum dikenali. Periksa kembali nomor tujuan; produk belum dapat dipilih agar tidak salah operator."
                        else
                            "Pilih kelompok produk untuk melihat nominal yang tersedia.",
                        color = Color(0xFF64748B),
                        fontSize = 12.sp
                    )
                }
                PulsaProductList(items = products, onSelectProduct = onSelectProduct)
                Spacer(Modifier.padding(bottom = 2.dp))
            }
        }
    }
}
