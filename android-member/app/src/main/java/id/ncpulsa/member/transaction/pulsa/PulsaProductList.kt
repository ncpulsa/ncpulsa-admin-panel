package id.ncpulsa.member.transaction.pulsa

import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.unit.dp
import org.json.JSONObject

/** Model tampilan item katalog khusus Pulsa dan paket seluler. */
internal data class PulsaProductItem(
    val key: String,
    val title: String,
    val price: String,
    val description: String,
    val showDescription: Boolean,
    val availabilityStatus: String,
    val availabilityMessage: String,
    val purchaseEnabled: Boolean,
    val product: JSONObject
)

/** Daftar produk seluler dengan lazy rendering dan key stabil per produk. */
@Composable
internal fun PulsaProductList(
    items: List<PulsaProductItem>,
    onSelectProduct: (JSONObject) -> Unit
){
    val maxListHeight = (LocalConfiguration.current.screenHeightDp.dp * 0.52f)
        .coerceAtMost(560.dp)
        .coerceAtLeast(220.dp)
    LazyColumn(
        modifier = Modifier.fillMaxWidth().heightIn(max = maxListHeight),
        contentPadding = PaddingValues(vertical = 2.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        items(items, key = { it.key }) { item ->
            PulsaProductCard(
                title = item.title,
                price = item.price,
                description = item.description,
                showDescription = item.showDescription,
                availabilityStatus = item.availabilityStatus,
                availabilityMessage = item.availabilityMessage,
                purchaseEnabled = item.purchaseEnabled,
                onClick = { if (item.purchaseEnabled) onSelectProduct(item.product) }
            )
        }
    }
}
