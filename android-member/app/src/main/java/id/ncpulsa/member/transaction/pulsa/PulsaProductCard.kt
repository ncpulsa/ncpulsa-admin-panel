package id.ncpulsa.member.transaction.pulsa

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import id.ncpulsa.member.NcCatalogProductCard

/** Kartu produk seluler memakai komponen katalog bersama. */
@Composable
internal fun PulsaProductCard(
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
    NcCatalogProductCard(
        title = title,
        price = price,
        description = description,
        showDescription = showDescription,
        availabilityStatus = availabilityStatus,
        availabilityMessage = availabilityMessage,
        purchaseEnabled = purchaseEnabled,
        isPromo = isPromo,
        onClick = onClick
    )
}
