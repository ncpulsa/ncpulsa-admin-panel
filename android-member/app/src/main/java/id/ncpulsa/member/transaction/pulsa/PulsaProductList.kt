package id.ncpulsa.member.transaction.pulsa

import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import org.json.JSONObject
import id.ncpulsa.member.isPromoCatalogProduct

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

/** Daftar produk seluler dengan key unik agar SKU katalog ganda tidak menjatuhkan Compose. */
@Composable
internal fun PulsaProductList(
    items: List<PulsaProductItem>,
    onSelectProduct: (JSONObject) -> Unit,
    modifier: Modifier = Modifier
) {
    LazyColumn(
        // Bound the nested lazy list so it is safe inside the screen's scrolling column.
        modifier = modifier.fillMaxWidth().heightIn(max = 520.dp),
        contentPadding = PaddingValues(vertical = 4.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        // Provider catalog can contain repeated IDs/codes. Include the row index
        // so duplicate source keys cannot trigger a LazyColumn duplicate-key crash.
        itemsIndexed(items, key = { index, item -> "${index}:${item.key}" }) { _, item ->
            PulsaProductCard(
                title = item.title,
                price = item.price,
                description = item.description,
                showDescription = item.showDescription,
                availabilityStatus = item.availabilityStatus,
                availabilityMessage = item.availabilityMessage,
                purchaseEnabled = item.purchaseEnabled,
                isPromo = isPromoCatalogProduct(item.product),
                onClick = { if (item.purchaseEnabled) onSelectProduct(item.product) }
            )
        }
    }
}
