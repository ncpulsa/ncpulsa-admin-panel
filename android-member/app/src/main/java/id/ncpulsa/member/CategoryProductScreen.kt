package id.ncpulsa.member

import id.ncpulsa.member.transaction.pulsa.detectIndonesianOperator
import id.ncpulsa.member.transaction.pulsa.filterProductsForOperator
import id.ncpulsa.member.transaction.pulsa.PulsaDestinationEntry
import id.ncpulsa.member.transaction.pulsa.PulsaProductList
import id.ncpulsa.member.transaction.pulsa.PulsaOperatorStatus
import id.ncpulsa.member.transaction.pulsa.PulsaProductPage

import androidx.compose.foundation.basicMarquee
import androidx.compose.foundation.clickable
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.ArrowDropDown
import androidx.compose.material.icons.filled.Contacts
import androidx.compose.material.icons.filled.Phone
import androidx.compose.material.icons.filled.ReceiptLong
import androidx.compose.material.icons.filled.Star
import androidx.compose.material.icons.filled.PersonAdd
import androidx.compose.material.icons.filled.QrCodeScanner
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.SportsEsports
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.foundation.text.KeyboardOptions
import org.json.JSONObject

internal data class CategoryScreenArgs(
    val category: String,
    val brandFilter: String = "",
    val destination: String,
    val destinationConfirmed: Boolean,
    val products: List<JSONObject>,
    val productsLoading: Boolean,
    val productsError: String,
    val purchaseError: String,
    val onBack: () -> Unit,
    val onDestinationChange: (String) -> Unit,
    val onContact: () -> Unit,
    val onFavorite: () -> Unit,
    val onAddFavorite: () -> Unit,
    val onContinue: () -> Unit,
    val onEditDestination: () -> Unit,
    val onSelectProduct: (JSONObject) -> Unit,
    val plnInquiry: JSONObject? = null,
    val plnChecking: Boolean = false,
    val plnDetailsVisible: Boolean = false,
    val onCheckPln: () -> Unit = {},
    val onDismissPlnDetails: () -> Unit = {},
    val onScanQr: () -> Unit = {}
)

private fun normalizeCatalogKey(value: String): String =
    value.trim().lowercase().replace(Regex("[^a-z0-9]"), "")

/**
 * Provider feeds may label postpaid products as postpaid, post-paid, pasca,
 * or pascabayar. Keep one shared detector so category filters and price labels
 * never disagree about whether a product is prepaid or postpaid.
 */
internal fun isPostpaidCatalogProduct(product: JSONObject): Boolean {
    val type = normalizeCatalogKey(product.optString("product_type"))
    return type in setOf("postpaid", "pasca", "pascabayar", "postpaidproduct")
}

/**
 * Catalog matching is deliberately tolerant of provider naming variations.
 * Match both the provider category name and its stable catalog slug. Slugs may
 * carry a generated suffix, so compare the normalized prefix as well. This keeps
 * products visible when provider labels differ only by punctuation/spelling.
 */
private fun catalogCategoryIs(product: JSONObject, expected: String): Boolean {
    val expectedKey = normalizeCatalogKey(expected)
    return listOf(product.optString("category"), product.optString("category_slug"))
        .map(::normalizeCatalogKey)
        .any { key -> key == expectedKey || key.startsWith(expectedKey) }
}

private fun catalogCategoryIsAny(product: JSONObject, vararg expected: String): Boolean =
    expected.any { catalogCategoryIs(product, it) }

private val walletProviders = listOf("DANA", "OVO", "GoPay", "ShopeePay", "LinkAja", "i.saku", "Sakuku", "DOKU")
private val nonWalletBrands = listOf("axis", "xl", "indosat", "im3", "telkomsel", "tsel", "tri", "smartfren", "by.u", "byu")

internal fun walletProviderName(product: JSONObject): String {
    val brand = product.optString("brand").trim()
    val source = listOf(
        brand, product.optString("name"), product.optString("category"),
        product.optString("description"), product.optString("code")
    ).joinToString(" ").lowercase()
    val compact = source.replace(Regex("[^a-z0-9]"), "")
    if (nonWalletBrands.any { Regex("(^|[^a-z0-9])" + Regex.escape(it) + "([^a-z0-9]|$)").containsMatchIn(source) }) return ""
    return walletProviders.firstOrNull { compact.contains(it.lowercase().replace(Regex("[^a-z0-9]"), "")) }
        ?: brand.takeIf {
            it.isNotBlank() &&
                !listOf("e-money", "emoney", "e-wallet", "ewallet", "uang elektronik", "wallet", "lainnya").any { generic -> it.equals(generic, true) } &&
                listOf("e-money", "emoney", "e-wallet", "ewallet", "uang elektronik", "wallet").any(product.optString("category").lowercase()::contains)
        }.orEmpty()
}

internal fun isEWalletCatalogProduct(product: JSONObject): Boolean {
    val category = product.optString("category").trim().lowercase().replace(Regex("[^a-z0-9]"), "")
    val walletCategory = catalogCategoryIsAny(product, "E-Money", "E-Wallet", "Wallet", "Uang Elektronik") ||
        category.contains("emoney") || category.contains("ewallet") ||
        category.contains("wallet") || category.contains("uangelektronik")
    val provider = walletProviderName(product)
    // Provider may be present in brand, name, description, or SKU code depending on feed format.
    // walletProviderName already rejects known cellular operators.
    return provider.isNotBlank() && (
        walletCategory || walletProviders.any { provider.equals(it, true) }
    )
}

internal fun isVoucherCatalogProduct(product: JSONObject): Boolean =
    !isPostpaidCatalogProduct(product) && catalogCategoryIsAny(product, "Voucher", "Voucher Game")

internal fun voucherProviderName(product: JSONObject): String =
    product.optString("brand").trim().ifBlank { product.optString("category").trim() }

private val knownGameProviders = listOf("Mobile Legends", "Free Fire", "PUBG Mobile", "Call of Duty Mobile", "Valorant", "Roblox", "Genshin Impact", "Honkai Star Rail", "Garena Shell", "Steam Wallet", "Riot Points")

internal fun gameProviderName(product: JSONObject): String {
    val source = "${product.optString("brand")} ${product.optString("name")} ${product.optString("category")}".lowercase()
    return knownGameProviders.firstOrNull { provider ->
        val key = provider.lowercase()
        source.contains(key) || (key == "mobile legends" && source.contains("mobile legend")) || (key == "call of duty mobile" && source.contains("codm"))
    } ?: product.optString("brand").trim().takeIf { it.isNotBlank() }.orEmpty()
}

internal fun isGameCatalogProduct(product: JSONObject): Boolean =
    !isPostpaidCatalogProduct(product) && catalogCategoryIsAny(product, "Games", "Game")
private fun productNominal(product: JSONObject): Double? {
    // Prefer provider-supplied denomination fields; fall back to the product name/code.
    val explicit = listOf("nominal", "amount", "denomination", "product_nominal")
        .firstNotNullOfOrNull { key ->
            if (!product.has(key) || product.isNull(key)) null
            else product.optString(key).trim().takeIf { it.isNotBlank() }
        }
    val source = explicit ?: product.optString("name").ifBlank { product.optString("code") }
    // Accept grouped values such as 10.000 / 10,000 as well as decimals such as 1.5.
    val token = Regex("""\d+(?:[.,]\d+)*""").find(source)?.value ?: return null
    val groups = token.split(Regex("[.,]"))
    val normalized = when {
        groups.size > 1 && groups.drop(1).all { it.length == 3 } ->
            token.filter(Char::isDigit).toDoubleOrNull()
        groups.size == 2 ->
            token.replace(',', '.').toDoubleOrNull()
        else ->
            token.filter(Char::isDigit).toDoubleOrNull()
    }
    return normalized?.takeIf { it.isFinite() && it >= 0.0 }
}

private data class ProductCardPresentation(
    val product: JSONObject,
    val title: String,
    val price: String,
    val description: String,
    val showDescription: Boolean,
    val availabilityStatus: String,
    val availabilityMessage: String,
    val purchaseEnabled: Boolean
)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun CategoryProductScreen(incomingArgs: CategoryScreenArgs) {
    // Keep keystrokes local to this screen. Updating MainActivity's destination on
    // every character caused the entire home screen to recompose while typing.
    var localDestination by remember(incomingArgs.category, incomingArgs.brandFilter) {
        androidx.compose.runtime.mutableStateOf(incomingArgs.destination)
    }
    androidx.compose.runtime.LaunchedEffect(incomingArgs.destination) {
        if (incomingArgs.destination != localDestination) {
            localDestination = incomingArgs.destination
        }
    }
    val args = incomingArgs.copy(
        destination = localDestination,
        onDestinationChange = { localDestination = it },
        onContact = {
            incomingArgs.onDestinationChange(localDestination)
            incomingArgs.onContact()
        },
        onFavorite = {
            incomingArgs.onDestinationChange(localDestination)
            incomingArgs.onFavorite()
        },
        onAddFavorite = {
            incomingArgs.onDestinationChange(localDestination)
            incomingArgs.onAddFavorite()
        },
        onContinue = {
            incomingArgs.onDestinationChange(localDestination)
            incomingArgs.onContinue()
        },
        onCheckPln = {
            incomingArgs.onDestinationChange(localDestination)
            incomingArgs.onCheckPln()
        },
        onSelectProduct = { product ->
            incomingArgs.onDestinationChange(localDestination)
            incomingArgs.onSelectProduct(product)
        }
    )
    val categoryKey = args.category.lowercase()
    // Operator detection is only for cellular products. E-wallet still uses a phone number,
    // but its provider is chosen from the product catalog, never inferred from the prefix.
    val mobileCategory = categoryKey == "pulsa" || categoryKey == "paket data" || categoryKey == "paket telepon" || categoryKey == "paket sms & telepon"
    // Admin catalog labels this category "E-Money" in some deployments and
    // "E-Wallet" in others. Treat all known labels as the same member flow.
    val walletCategory = categoryKey in setOf("e-wallet", "e-money", "emoney", "wallet", "uang elektronik")
    // TV cable prepaid and TV postpaid use an explicit destination-first picker:
    // enter the subscriber phone/ID, then reveal the available TV products.
    val tvProductCategory = categoryKey in setOf("tv", "tv kabel", "tv pascabayar")
    val phoneNumberCategory = mobileCategory || walletCategory || tvProductCategory
    val gameCategory = categoryKey == "game"
    // Resolve the operator only when the normalized four-digit prefix changes.
    // Further digits must not trigger another full catalog filter while typing.
    val operatorPrefix = remember(args.destination) {
        var digits = args.destination.filter(Char::isDigit)
        if (digits.startsWith("62")) digits = "0" + digits.drop(2)
        digits.take(4)
    }
    val detectedOperator = remember(operatorPrefix, mobileCategory, walletCategory) {
        if (mobileCategory && !walletCategory && operatorPrefix.length == 4)
            detectIndonesianOperator(operatorPrefix) else null
    }
    var productMenuExpanded by remember { androidx.compose.runtime.mutableStateOf(false) }
    val productPickerSheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    var selectedProductGroup by remember(args.category, args.brandFilter, detectedOperator?.name, args.destination, args.destinationConfirmed) {
        // Pulsa and mobile-data products appear inline once the destination number
        // is complete and the detected operator is known; no product-picker popup.
        androidx.compose.runtime.mutableStateOf(
            if (mobileCategory && detectedOperator != null &&
                args.destination.filter(Char::isDigit).length in 10..13
            ) "__ALL__" else ""
        )
    }

    // Cache category filtering and sorting until the catalog inputs change.
    // Phone typing only filters this prepared list; it no longer sorts the full catalog.
    // Catalog filtering/sorting can take a noticeable slice of the first frame on
    // low-memory phones. Keep the screen composable responsive and prepare this
    // derived list on Default instead of blocking the main/UI thread.
    val categoryProductsState by androidx.compose.runtime.produceState<List<JSONObject>?>(
        initialValue = null,
        args.category, args.brandFilter, args.products, args.plnInquiry,
        detectedOperator, mobileCategory, walletCategory
    ) {
        value = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.Default) {
                    args.products.filter { p ->
                        val haystack = "${p.optString("name")} ${p.optString("brand")} ${p.optString("category")} ${p.optString("code")} ${p.optString("description")}".lowercase()
                        val postpaid = isPostpaidCatalogProduct(p)
                        val dedicatedPostpaidService = listOf(
                            "pln", "listrik", "internet", "indihome", "speedy", "wifi",
                            "tv kabel", "telepon", "telkom", "gas", "elpiji", "pgas",
                            "bpjs", "kesehatan", "ketenagakerjaan", "pdhm", "pdam", "omni"
                        ).any { service ->
                            haystack.replace(Regex("[^a-z0-9]"), "")
                                .contains(service.replace(Regex("[^a-z0-9]"), ""))
                        }
                        val providerCategory = p.optString("category").trim()
                        val normalizedProviderCategory = normalizeCatalogKey(providerCategory)
                        // TV products in the supplier catalog are not always labeled "TV";
                        // some feeds use the provider/service name as the category or product name.
                        val tvKeywords = listOf(
                            "televisi", "tv kabel", "cable tv", "indovision", "mnc vision", "mncvision",
                            "matrix tv", "k-vision", "kvision", "top tv", "toptv", "transvision",
                            "nex parabola", "nexparabola", "mola tv", "molatv", "orange tv", "orangetv",
                            "first media", "firstmedia", "biznet home", "biznet tv", "aora tv",
                            "skynindo", "okevision", "yes tv", "parabola"
                        )
                        val normalizedTvSource = haystack.replace(Regex("[^a-z0-9]"), "")
                        val tvRelated = providerCategory.contains("tv", true) ||
                            providerCategory.contains("televisi", true) ||
                            tvKeywords.any { keyword ->
                                haystack.contains(keyword) ||
                                    normalizedTvSource.contains(keyword.replace(Regex("[^a-z0-9]"), ""))
                            }
                        val matchesCategory = when (categoryKey) {
                            "pulsa" -> !postpaid && catalogCategoryIsAny(p, "Pulsa")
                            "paket data" -> !postpaid && catalogCategoryIsAny(p, "Data", "Paket Data", "Internet")
                            "paket telepon", "paket sms & telepon" -> !postpaid &&
                                catalogCategoryIsAny(p, "Paket SMS & Telpon", "Paket SMS & Telepon", "Paket Telepon", "SMS & Telepon")
                            "voucher" -> !postpaid && isVoucherCatalogProduct(p) && (args.brandFilter.isBlank() || voucherProviderName(p).equals(args.brandFilter, true))
                            "aktivasi voucher" -> !postpaid && catalogCategoryIsAny(p, "Aktivasi Voucher")
                            "aktivasi perdana" -> !postpaid && catalogCategoryIsAny(p, "Aktivasi Perdana")
                            in setOf("e-wallet", "e-money", "emoney", "wallet", "uang elektronik") -> !postpaid && isEWalletCatalogProduct(p) && (args.brandFilter.isBlank() || walletProviderName(p).equals(args.brandFilter, true))
                            "token pln" -> !postpaid && catalogCategoryIsAny(p, "PLN", "Token PLN")
                            "game" -> !postpaid && isGameCatalogProduct(p) && (args.brandFilter.isBlank() || gameProviderName(p).equals(args.brandFilter, true))
                            "tv", "tv pascabayar" -> postpaid && tvRelated
                            "tv kabel" -> !postpaid && tvRelated
                            "pln pascabayar" -> postpaid && listOf("pln", "listrik").any(haystack::contains)
                            "internet pascabayar" -> postpaid && listOf("internet", "indihome", "speedy", "wifi", "tv kabel").any(haystack::contains)
                            "telepon pascabayar" -> postpaid && listOf("telepon", "telkom").any(haystack::contains)
                            "pascabayar lainnya" -> postpaid && !dedicatedPostpaidService
                            "gas pascabayar" -> postpaid && listOf("gas", "elpiji", "pgas").any(haystack::contains)
                            "bpjs pascabayar" -> postpaid && listOf("bpjs", "kesehatan", "ketenagakerjaan").any(haystack::contains)
                            "pdhm pascabayar" -> postpaid && listOf("pdhm", "pdam", "air").any(haystack::contains)
                            "omni pascabayar" -> postpaid && listOf("omni", "omnipayment").any(haystack::contains)
                            else -> if (categoryKey.startsWith("pascabayar:")) {
                                val selectedCategoryName = args.category.substringAfter(":", "").trim()
                                postpaid && (
                                    normalizedProviderCategory == normalizeCatalogKey(selectedCategoryName) ||
                                        haystack.contains(selectedCategoryName.lowercase())
                                )
                            } else false
                        }
                        matchesCategory
                    }.sortedWith(compareBy<JSONObject> { productNominal(it) ?: Double.MAX_VALUE }.thenBy { it.optString("name") })
                        .let { prepared ->
                            when {
                                mobileCategory && !walletCategory && detectedOperator == null -> emptyList()
                                detectedOperator == null -> prepared
                                else -> filterProductsForOperator(prepared, detectedOperator)
                            }
                        }
        }
    }
    // null means background preparation is still running; don't briefly show
    // an empty catalog or allow opening a product picker before it is ready.
    val categoryProducts = categoryProductsState.orEmpty()
    fun groupName(product: JSONObject): String {
        val brand = product.optString("brand").trim()
        val source = listOf(
            brand, product.optString("name"), product.optString("category"), product.optString("code")
        ).joinToString(" ")
        val compactSource = source.lowercase().replace(Regex("[^a-z0-9]"), "")
        val name = product.optString("name").replace(Regex("\\d[\\d.,]*"), " ")
            .replace(Regex("\\s+"), " ").trim()

        // Cellular products are grouped by provider, not by package title.
        // Telkomsel-network catalog entries may contain both Telkomsel and By.U.
        if (mobileCategory) {
            return when {
                Regex("byu").containsMatchIn(compactSource) -> "By.U"
                Regex("telkomsel|tsel").containsMatchIn(compactSource) -> "Telkomsel"
                brand.isNotBlank() -> brand
                else -> "Operator lainnya"
            }
        }
        if (walletCategory) return walletProviderName(product).ifBlank { "E-Wallet lainnya" }
        if (categoryKey == "voucher") return voucherProviderName(product).ifBlank { "Voucher lainnya" }
        if (gameCategory) return gameProviderName(product).ifBlank { "Game lainnya" }
        if (categoryKey == "pascabayar lainnya") {
            val providerCategory = product.optString("category").trim()
            val genericCategory = normalizeCatalogKey(providerCategory) in setOf("pascabayar", "postpaid", "postpaidproduct")
            return brand
                .ifBlank { providerCategory.takeUnless { genericCategory }.orEmpty() }
                .ifBlank { name }
                .ifBlank { "Layanan lainnya" }
        }
        // Other prepaid services use the catalog brand/provider when available;
        // only fall back to product name when the provider field is absent.
        return brand.ifBlank { name }.ifBlank { "Produk lainnya" }
    }
    // Group-name extraction can run regular expressions across the entire catalog.
    // Keep that work off the UI thread as well, so the category screen can render promptly.
    val productGroupsState by androidx.compose.runtime.produceState<List<String>?>(
        initialValue = null,
        categoryProducts
    ) {
        value = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.Default) {
            categoryProducts.map(::groupName).distinct().sorted()
        }
    }
    val productGroups = productGroupsState.orEmpty()
    // Never expose the product list until the user explicitly chooses a group.
    // Filtering a large group can also be CPU-heavy, so prepare it off the UI thread.
    val visibleProductsState by androidx.compose.runtime.produceState<List<JSONObject>?>(
        initialValue = null,
        categoryProducts, selectedProductGroup, mobileCategory, walletCategory, categoryKey
    ) {
        value = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.Default) {
            // E-Wallet follows the same explicit product-selection flow as Aktivasi Voucher:
            // enter the destination number, tap "Pilih Produk", then show the selected
            // provider's available denominations. The provider filter is applied upstream.
            when {
                selectedProductGroup.isBlank() -> emptyList()
                selectedProductGroup == "__ALL__" -> categoryProducts
                else -> categoryProducts.filter { groupName(it) == selectedProductGroup }
            }
        }
    }
    val visibleProducts = visibleProductsState.orEmpty()

    // Formatting each catalog row (including regex cleanup and localized nominal
    // formatting) is CPU work. Prepare cards away from the UI thread.
    val productCardsState by androidx.compose.runtime.produceState<List<ProductCardPresentation>?>(
        initialValue = null,
        visibleProducts, args.category
    ) {
        value = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.Default) {
            visibleProducts.map { product ->
                val rawName = product.optString("name", "Produk")
                val brand = product.optString("brand")
                    .replace(Regex("\\bTSEL\\b", RegexOption.IGNORE_CASE), "Telkomsel")
                val cleanName = rawName
                    .replace(Regex("\\bTSEL\\b", RegexOption.IGNORE_CASE), "Telkomsel")
                    .replace(Regex("\\bREGULER\\b", RegexOption.IGNORE_CASE), "")
                    .replace(Regex("(\\d+)\\s*RB\\b", RegexOption.IGNORE_CASE)) { "${it.groupValues[1]}.000" }
                    .replace(Regex("\\s+"), " ")
                    .trim()
                val displayName = when {
                    args.category == "Pulsa" && !cleanName.startsWith("Pulsa", true) ->
                        "Pulsa ${if (brand.isNotBlank() && !cleanName.contains(brand, true)) "$brand " else ""}$cleanName"
                    brand.isNotBlank() && !cleanName.contains(brand, true) -> "$brand $cleanName"
                    else -> cleanName
                }
                val nominalText = productNominal(product)?.let {
                    java.text.NumberFormat.getIntegerInstance(java.util.Locale("id", "ID")).format(it.toLong())
                } ?: displayName
                ProductCardPresentation(
                    product = product,
                    title = if (args.category == "Pulsa" || args.category == "Token PLN") nominalText else displayName,
                    price = if (isPostpaidCatalogProduct(product)) "Cek tagihan dahulu"
                        else rupiah(product.optLong("selling_price", 0L)),
                    description = product.optString("description").trim(),
                    showDescription = product.optString("description").isNotBlank() && args.category != "Pulsa" && args.category != "Token PLN",
                    availabilityStatus = product.optString("availability_status", "tidak_diketahui").ifBlank { "tidak_diketahui" },
                    availabilityMessage = product.optString("availability_message"),
                    purchaseEnabled = product.optInt("provider_active", 1) == 1 && product.optString("availability_status", "normal") !in setOf("gangguan", "stok_habis")
                )
            }
        }
    }
    val categoryPreparing = categoryProductsState == null || productGroupsState == null ||
        (selectedProductGroup.isNotBlank() && (visibleProductsState == null || productCardsState == null))
    val productCards = productCardsState.orEmpty()
    val pulsaProductItems = remember(productCards) {
        productCards.mapIndexed { index, card ->
            id.ncpulsa.member.transaction.pulsa.PulsaProductItem(
                key = card.product.optString("id").ifBlank {
                    card.product.optString("code").ifBlank { "${card.title}-$index" }
                },
                title = card.title,
                price = card.price,
                description = card.description,
                showDescription = card.showDescription,
                availabilityStatus = card.availabilityStatus,
                availabilityMessage = card.availabilityMessage,
                purchaseEnabled = card.purchaseEnabled,
                product = card.product
            )
        }
    }
    Column(
        Modifier.fillMaxWidth().padding(horizontal = 18.dp, vertical = 18.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        if (!args.destinationConfirmed && categoryKey != "token pln") {
            if (mobileCategory) {
                PulsaDestinationEntry(
                    destination = args.destination,
                    operatorName = detectedOperator?.name,
                    error = args.purchaseError,
                    onDestinationChange = args.onDestinationChange,
                    onContact = args.onContact,
                    onFavorite = args.onFavorite,
                    onAddFavorite = args.onAddFavorite
                )
                if (selectedProductGroup == "__ALL__" && detectedOperator != null &&
                    args.destination.filter(Char::isDigit).length in 10..13
                ) {
                    Text(
                        "Produk ${detectedOperator.name}",
                        color = Color(0xFF172B4D),
                        fontSize = 16.sp,
                        fontWeight = FontWeight.Bold
                    )
                    when {
                        args.productsLoading || categoryPreparing -> Row(
                            Modifier.fillMaxWidth().padding(vertical = 8.dp),
                            horizontalArrangement = Arrangement.spacedBy(9.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp)
                            Text("Memuat produk...", color = Color(0xFF64748B), fontSize = 12.sp)
                        }
                        pulsaProductItems.isEmpty() -> EmptyHistory(
                            "Produk belum tersedia",
                            "Belum ada produk aktif untuk operator ${detectedOperator.name}."
                        )
                        else -> PulsaProductList(
                            items = pulsaProductItems,
                            onSelectProduct = args.onSelectProduct
                        )
                    }
                }
            } else {
                Text(if (args.category == "Game") "Masukkan Player ID" else if (args.category.contains("Pascabayar")) "Masukkan ID pelanggan" else "Masukkan nomor tujuan", color = Color(0xFF17A2B8), fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
                OutlinedTextField(
                    value = args.destination,
                    onValueChange = args.onDestinationChange,
                    modifier = Modifier.fillMaxWidth().height(62.dp),
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = if (args.category == "Game") KeyboardType.Text else KeyboardType.Phone),
                    label = { Text(if (args.category == "Game") "Player ID / User ID" else if (args.category.contains("Pascabayar")) "ID pelanggan / nomor meter" else "Nomor HP tujuan", maxLines = 1, softWrap = false) },
                    leadingIcon = { Icon(Icons.Default.Phone, contentDescription = null, tint = Color(0xFF17A2B8)) },
                    shape = RoundedCornerShape(12.dp)
                )
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    if (phoneNumberCategory || categoryKey in listOf("voucher", "aktivasi voucher", "aktivasi perdana", "tv", "tv kabel", "token pln") || categoryKey.contains("pascabayar")) {
                        OutlinedButton(
                            onClick = args.onContact, modifier = Modifier.weight(1f).height(54.dp),
                            shape = RoundedCornerShape(11.dp), contentPadding = PaddingValues(horizontal = 5.dp, vertical = 8.dp),
                            border = BorderStroke(1.dp, Color(0xFFD4D9E2))
                        ) {
                            Icon(Icons.Default.Contacts, contentDescription = null, modifier = Modifier.size(19.dp), tint = Color(0xFF17A2B8))
                            Spacer(Modifier.width(4.dp)); Text("Get Kontak", maxLines = 1, softWrap = false, fontSize = 11.sp, color = Color(0xFF17A2B8))
                        }
                    }
                    OutlinedButton(
                        onClick = args.onFavorite, modifier = Modifier.weight(1f).height(54.dp),
                        shape = RoundedCornerShape(11.dp), contentPadding = PaddingValues(horizontal = 5.dp, vertical = 8.dp),
                        border = BorderStroke(1.dp, Color(0xFFD4D9E2))
                    ) {
                        Icon(Icons.Default.Star, contentDescription = null, modifier = Modifier.size(19.dp), tint = Color(0xFF17A2B8))
                        Spacer(Modifier.width(4.dp)); Text("Favorit", maxLines = 1, softWrap = false, fontSize = 11.sp, color = Color(0xFF17A2B8))
                    }
                    OutlinedButton(
                        onClick = args.onAddFavorite, modifier = Modifier.weight(1f).height(54.dp),
                        shape = RoundedCornerShape(11.dp), contentPadding = PaddingValues(horizontal = 5.dp, vertical = 8.dp),
                        border = BorderStroke(1.dp, Color(0xFFD4D9E2))
                    ) {
                        Icon(Icons.Default.PersonAdd, contentDescription = null, modifier = Modifier.size(19.dp), tint = Color(0xFF17A2B8))
                        Spacer(Modifier.width(4.dp)); Text("Tambah", maxLines = 1, softWrap = false, fontSize = 11.sp, color = Color(0xFF17A2B8))
                    }
                }
                Button(
                    onClick = args.onContinue,
                    enabled = (
                        if (gameCategory) args.destination.isNotBlank()
                        else if (walletCategory || categoryKey in setOf("voucher", "aktivasi voucher", "aktivasi perdana"))
                            args.destination.filter(Char::isDigit).length in 10..13
                        else if (tvProductCategory || (categoryKey.contains("pascabayar") && categoryKey != "omni pascabayar"))
                            args.destination.trim().length >= 5
                        else args.destination.filter(Char::isDigit).length >= 8
                    ) && !args.productsLoading,
                    modifier = Modifier.fillMaxWidth().height(52.dp),
                    shape = RoundedCornerShape(12.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF17A2B8))
                ) {
                    Text(
                        when {
                            categoryKey == "pln pascabayar" -> "PILIH PRODUK PLN"
                            categoryKey.contains("pascabayar") && categoryKey != "omni pascabayar" -> "PILIH PRODUK"
                            tvProductCategory -> "PILIH PRODUK TV"
                            else -> "Lanjutkan"
                        },
                        fontSize = 15.sp,
                        fontWeight = FontWeight.SemiBold
                    )
                }
                if (categoryKey.contains("pascabayar") && categoryKey != "omni pascabayar") {
                    Text(
                        "Masukkan ID pelanggan satu kali. Setelah itu pilih produk/layanan yang sesuai, lalu cek tagihan.",
                        color = Color(0xFF64748B),
                        fontSize = 12.sp
                    )
                    if (args.productsLoading) {
                        Row(
                            modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp),
                            horizontalArrangement = Arrangement.spacedBy(9.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp)
                            Text("Menyiapkan layanan…", color = Color(0xFF64748B), fontSize = 12.sp)
                        }
                    }
                }
                if (args.purchaseError.isNotBlank()) Text(args.purchaseError, color = Color(0xFFB42318), fontSize = 12.sp)
            }
        } else if (mobileCategory) {
            // The Pulsa product catalog is a dedicated page component. It only
            // receives prepared catalog data and selection callbacks; payment
            // remains in the existing confirmation flow after an explicit tap.
            PulsaProductPage(
                destination = args.destination,
                operatorName = detectedOperator?.name,
                productGroups = productGroups,
                selectedProductGroup = selectedProductGroup,
                productsLoading = args.productsLoading,
                productsError = args.productsError,
                products = pulsaProductItems,
                onSelectGroup = { selectedProductGroup = it },
                onEditDestination = {
                    selectedProductGroup = ""
                    args.onEditDestination()
                },
                onSelectProduct = args.onSelectProduct
            )
        } else {
            if (phoneNumberCategory) {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("Nomor tujuan", color = Color(0xFF64748B), fontSize = 11.sp)
                    Text(args.destination, color = Color(0xFF263238), fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                    if (mobileCategory) {
                        PulsaOperatorStatus(operatorName = detectedOperator?.name)
                    }
                    OutlinedButton(onClick = args.onEditDestination, modifier = Modifier.fillMaxWidth()) {
                        Text("Ubah Nomor")
                    }
                }
            } else if (gameCategory) {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("User ID: ${args.destination}", color = Color(0xFF263238), fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
                    OutlinedButton(onClick = args.onEditDestination, modifier = Modifier.fillMaxWidth()) {
                        Text("Ubah User ID")
                    }
                }
            } else if (categoryKey == "pln pascabayar") {
                Text(
                    args.productsError.ifBlank {
                        if (args.productsLoading) "Menyiapkan pilihan produk PLN Pascabayar..."
                        else "Pilih produk PLN Pascabayar yang sesuai sebelum mengecek tagihan."
                    },
                    color = if (args.productsError.isBlank()) Color(0xFF64748B) else Color(0xFFB42318),
                    fontSize = 12.sp
                )
            } else if (categoryKey == "pascabayar lainnya") {
                Text(
                    "Pilih layanan pascabayar yang ingin dibayar. Setelah layanan dipilih, masukkan ID pelanggan dan cek tagihan.",
                    color = Color(0xFF64748B),
                    fontSize = 12.sp
                )
            } else if (categoryKey.contains("pascabayar")) {
                Text(
                    "Pilih layanan pascabayar. Setelah itu masukkan ID pelanggan dan tekan Cek Tagihan.",
                    color = Color(0xFF64748B),
                    fontSize = 12.sp
                )
            } else {
                val phoneTargetCategory = categoryKey in listOf("voucher", "aktivasi voucher", "aktivasi perdana")
                val tvTargetCategory = categoryKey == "tv" || categoryKey == "tv kabel"
                if (categoryKey != "token pln") Text(
                    if (phoneTargetCategory) "Masukkan nomor HP tujuan" else if (tvTargetCategory) "Masukkan nomor pelanggan TV" else "Masukkan nomor tujuan",
                    color = Color(0xFF17A2B8), fontWeight = FontWeight.SemiBold, fontSize = 14.sp
                )
                if (phoneTargetCategory || tvTargetCategory) {
                    OutlinedTextField(
                        value = args.destination,
                        onValueChange = { value -> args.onDestinationChange(if (phoneTargetCategory) value.filter(Char::isDigit).take(13) else value.take(40)) },
                        modifier = Modifier.fillMaxWidth().height(62.dp),
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone),
                        label = { Text(if (tvTargetCategory) "Nomor pelanggan TV *" else "Nomor HP tujuan *", maxLines = 1, softWrap = false) },
                        leadingIcon = { Icon(Icons.Default.Phone, contentDescription = null, tint = Color(0xFF17A2B8)) },
                        shape = RoundedCornerShape(12.dp)
                    )
                }
                if (categoryKey == "token pln") {
                    Column(
                        modifier = Modifier.fillMaxWidth(),
                        verticalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        OutlinedTextField(
                            value = args.destination,
                            onValueChange = { args.onDestinationChange(it.filter(Char::isDigit).take(13)) },
                            modifier = Modifier.fillMaxWidth().height(62.dp),
                            singleLine = true,
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                            label = { Text("Nomor Pengisian *", maxLines = 1, softWrap = false) },
                            trailingIcon = {
                                IconButton(onClick = args.onScanQr) {
                                    Icon(Icons.Default.QrCodeScanner, contentDescription = "Scan QR PLN", tint = Color(0xFF17A2B8))
                                }
                            },
                            shape = RoundedCornerShape(12.dp)
                        )
                        Button(
                            onClick = args.onCheckPln,
                            enabled = args.destination.filter(Char::isDigit).length in 10..13 && !args.plnChecking,
                            modifier = Modifier.fillMaxWidth().height(54.dp),
                            shape = RoundedCornerShape(12.dp),
                            colors = ButtonDefaults.buttonColors(
                                containerColor = Color(0xFF17A2B8),
                                contentColor = Color.White,
                                disabledContainerColor = Color(0xFFE2E8F0),
                                disabledContentColor = Color(0xFF94A3B8)
                            ),
                            contentPadding = PaddingValues(horizontal = 18.dp, vertical = 0.dp)
                        ) {
                            if (args.plnChecking) CircularProgressIndicator(
                                Modifier.size(18.dp), strokeWidth = 2.dp, color = Color.White
                            ) else Text("CEK TAGIHAN", fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                        }
                    }
                } else if (!phoneTargetCategory && !tvTargetCategory) {
                    OutlinedTextField(
                        value = args.destination,
                        onValueChange = args.onDestinationChange,
                        modifier = Modifier.fillMaxWidth(), singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone),
                        label = { Text("Nomor Pengisian *", maxLines = 1, softWrap = false) },
                        leadingIcon = { Icon(Icons.Default.Phone, contentDescription = null, tint = Color(0xFF17A2B8)) },
                        shape = RoundedCornerShape(12.dp)
                    )
                }
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    if (categoryKey in listOf("voucher", "aktivasi voucher", "aktivasi perdana", "tv", "tv kabel", "token pln")) {
                        OutlinedButton(
                            onClick = args.onContact, modifier = Modifier.weight(1f).height(54.dp),
                            shape = RoundedCornerShape(11.dp), contentPadding = PaddingValues(horizontal = 5.dp, vertical = 8.dp),
                            border = BorderStroke(1.dp, Color(0xFFD4D9E2))
                        ) {
                            Icon(Icons.Default.Contacts, contentDescription = null, modifier = Modifier.size(19.dp), tint = Color(0xFF17A2B8))
                            Spacer(Modifier.width(4.dp)); Text("Get Kontak", maxLines = 1, softWrap = false, fontSize = 11.sp, color = Color(0xFF17A2B8))
                        }
                    }
                    OutlinedButton(
                        onClick = args.onFavorite, modifier = Modifier.weight(1f).height(54.dp),
                        shape = RoundedCornerShape(11.dp), contentPadding = PaddingValues(horizontal = 5.dp, vertical = 8.dp),
                        border = BorderStroke(1.dp, Color(0xFFD4D9E2))
                    ) {
                        Icon(Icons.Default.Star, contentDescription = null, modifier = Modifier.size(19.dp), tint = Color(0xFF17A2B8))
                        Spacer(Modifier.width(4.dp)); Text("Favorit", maxLines = 1, softWrap = false, fontSize = 11.sp, color = Color(0xFF17A2B8))
                    }
                    OutlinedButton(
                        onClick = args.onAddFavorite, modifier = Modifier.weight(1f).height(54.dp),
                        shape = RoundedCornerShape(11.dp), contentPadding = PaddingValues(horizontal = 5.dp, vertical = 8.dp),
                        border = BorderStroke(1.dp, Color(0xFFD4D9E2))
                    ) {
                        Icon(Icons.Default.PersonAdd, contentDescription = null, modifier = Modifier.size(19.dp), tint = Color(0xFF17A2B8))
                        Spacer(Modifier.width(4.dp)); Text("Tambah", maxLines = 1, softWrap = false, fontSize = 11.sp, color = Color(0xFF17A2B8))
                    }
                }
            }
            if (categoryKey in listOf("pulsa", "paket data", "paket telepon", "paket sms & telepon", "token pln", "game", "voucher", "aktivasi voucher", "aktivasi perdana", "tv", "tv kabel") || walletCategory || (categoryKey.contains("pascabayar") && categoryKey != "omni pascabayar")) {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    if (walletCategory) {
                        Text(
                            "Masukkan nomor HP, lalu tekan tombol Pilih Produk untuk melihat daftar nominal.",
                            color = Color(0xFF64748B), fontSize = 12.sp
                        )
                    }
                    if (!mobileCategory) {
                        Box(Modifier.fillMaxWidth()) {
                            Button(
                                onClick = {
                                    if (
                                        walletCategory || tvProductCategory ||
                                        (categoryKey.contains("pascabayar") &&
                                            categoryKey != "pascabayar lainnya" &&
                                            categoryKey != "omni pascabayar")
                                    ) {
                                        // Standalone postpaid services open their product list directly.
                                        // Only "Pascabayar Lainnya" exposes category/provider grouping.
                                        selectedProductGroup = "__ALL__"
                                    } else {
                                        productMenuExpanded = true
                                    }
                                },
                                enabled = !args.productsLoading && !categoryPreparing &&
                                    (!phoneNumberCategory || args.destination.filter(Char::isDigit).length >= 8) &&
                                    (categoryKey != "token pln" || args.destination.filter(Char::isDigit).length >= 8),
                                modifier = Modifier.fillMaxWidth().height(52.dp),
                                shape = RoundedCornerShape(12.dp),
                                colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF17A2B8))
                            ) {
                                Text(
                                    when {
                                        categoryKey == "pascabayar lainnya" -> "Pilih Layanan"
                                        categoryKey == "pln pascabayar" -> "Pilih Produk PLN"
                                        else -> "Pilih Produk"
                                    },
                                    fontSize = 15.sp,
                                    fontWeight = FontWeight.SemiBold
                                )
                                if (!walletCategory) {
                                    Spacer(Modifier.width(8.dp))
                                    Icon(Icons.Default.ArrowDropDown, contentDescription = null)
                                }
                            }
                            DropdownMenu(expanded = productMenuExpanded && !walletCategory && !tvProductCategory, onDismissRequest = { productMenuExpanded = false }) {
                                if (productGroups.isEmpty()) {
                                    DropdownMenuItem(
                                        text = { Text(if (categoryKey == "pascabayar lainnya") "Layanan belum tersedia di katalog" else "Produk belum tersedia di katalog") },
                                        enabled = false,
                                        onClick = {}
                                    )
                                } else {
                                    if (categoryKey != "pascabayar lainnya") {
                                        DropdownMenuItem(
                                            text = { Text(if (walletCategory) "Lihat semua nominal" else "Semua produk") },
                                            onClick = { selectedProductGroup = "__ALL__"; productMenuExpanded = false }
                                        )
                                    }
                                    if (!walletCategory) {
                                        productGroups.forEach { groupName ->
                                            DropdownMenuItem(
                                                text = { Text(groupName) },
                                                onClick = {
                                                    val serviceProducts = categoryProducts.filter { groupName(it) == groupName }
                                                    if (categoryKey == "pascabayar lainnya" && serviceProducts.size == 1) {
                                                        args.onSelectProduct(serviceProducts.first())
                                                    } else {
                                                        selectedProductGroup = groupName
                                                    }
                                                    productMenuExpanded = false
                                                }
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
            if (args.productsLoading || categoryPreparing || args.productsError.isNotBlank()) {
                Surface(
                    color = Color(0xFFF5F8FC),
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Row(
                        Modifier.fillMaxWidth().padding(14.dp),
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        if (args.productsLoading || categoryPreparing) {
                            CircularProgressIndicator(modifier = Modifier.size(20.dp), strokeWidth = 2.dp)
                            Text(if (categoryPreparing && !args.productsLoading) "Menyiapkan katalog produk..." else "Memuat katalog produk...", color = Color(0xFF64748B), fontSize = 12.sp)
                        } else {
                            Text(args.productsError, color = Color(0xFFB42318), fontSize = 12.sp)
                        }
                    }
                }
            }
        }
    }

    if (selectedProductGroup.isNotBlank() && !mobileCategory) {
        ModalBottomSheet(
            onDismissRequest = { selectedProductGroup = "" },
            sheetState = productPickerSheetState,
            containerColor = Color.White,
            dragHandle = {
                Surface(
                    modifier = Modifier.padding(top = 10.dp, bottom = 6.dp).size(width = 38.dp, height = 4.dp),
                    shape = RoundedCornerShape(50),
                    color = Color(0xFFCBD5E1)
                ) {}
            }
        ) {
            Column(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 18.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column(
                        modifier = Modifier.weight(1f),
                        verticalArrangement = Arrangement.spacedBy(3.dp)
                    ) {
                        Text(
                            if (categoryKey == "pascabayar lainnya") "Pilih kategori layanan"
                            else if (mobileCategory || walletCategory || categoryKey == "token pln") "Pilih nominal"
                            else "Pilih produk",
                            color = Color(0xFF172B4D),
                            fontSize = 19.sp,
                            fontWeight = FontWeight.Bold
                        )
                        Text(
                            listOfNotNull(
                                args.destination.takeIf { it.isNotBlank() },
                                detectedOperator?.name,
                                "${visibleProducts.size} produk tersedia"
                            ).joinToString(" • "),
                            color = Color(0xFF64748B),
                            fontSize = 11.sp,
                            maxLines = 1,
                            softWrap = false
                        )
                    }
                    IconButton(onClick = { selectedProductGroup = "" }) {
                        Icon(Icons.Default.Close, contentDescription = "Tutup pilihan produk", tint = Color(0xFF64748B))
                    }
                }
                if (args.productsLoading) {
                    Box(
                        modifier = Modifier.fillMaxWidth().height(150.dp),
                        contentAlignment = Alignment.Center
                    ) {
                        CircularProgressIndicator(color = Color(0xFF17A2B8))
                    }
                } else if (args.productsError.isNotBlank()) {
                    Text(args.productsError, color = Color(0xFFB42318), fontSize = 12.sp)
                } else if (visibleProducts.isEmpty()) {
                    EmptyHistory("Produk belum tersedia", "Belum ada produk aktif untuk pilihan ini.")
                } else if (mobileCategory) {
                    PulsaProductList(
                        items = pulsaProductItems,
                        onSelectProduct = args.onSelectProduct
                    )
                } else {
                    LazyColumn(
                        modifier = Modifier.fillMaxWidth().heightIn(max = 640.dp),
                        contentPadding = PaddingValues(bottom = 28.dp, top = 2.dp),
                        verticalArrangement = Arrangement.spacedBy(9.dp)
                    ) {
                        itemsIndexed(
                            items = productCards,
                            key = { index, card ->
                                card.product.optString("id").ifBlank {
                                    card.product.optString("code").ifBlank { "${card.title}-$index" }
                                }
                            }
                        ) { _, card ->
                            Card(
                                modifier = Modifier.fillMaxWidth().clickable(enabled = card.purchaseEnabled) { if (card.purchaseEnabled) args.onSelectProduct(card.product) },
                                shape = RoundedCornerShape(15.dp),
                                border = BorderStroke(1.dp, Color(0xFFE2E8F0)),
                                colors = CardDefaults.cardColors(containerColor = Color.White),
                                elevation = CardDefaults.cardElevation(defaultElevation = 0.dp)
                            ) {
                                Row(
                                    modifier = Modifier.fillMaxWidth().padding(horizontal = 15.dp, vertical = 13.dp),
                                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Surface(
                                        modifier = Modifier.size(42.dp),
                                        shape = RoundedCornerShape(12.dp),
                                        color = Color(0xFFE4F7F9)
                                    ) {
                                        Box(contentAlignment = Alignment.Center) {
                                            Icon(
                                                Icons.Default.ReceiptLong,
                                                contentDescription = null,
                                                tint = Color(0xFF087EAA),
                                                modifier = Modifier.size(21.dp)
                                            )
                                        }
                                    }
                                    Column(
                                        modifier = Modifier.weight(1f),
                                        verticalArrangement = Arrangement.spacedBy(4.dp)
                                    ) {
                                        Text(
                                            card.title,
                                            color = Color(0xFF1E293B),
                                            fontSize = 14.sp,
                                            fontWeight = FontWeight.SemiBold,
                                            maxLines = 1,
                                            softWrap = false
                                        )
                                        if (card.showDescription) {
                                            Text(
                                                card.description,
                                                color = Color(0xFF64748B),
                                                fontSize = 11.sp,
                                                lineHeight = 15.sp,
                                                maxLines = 1,
                                                softWrap = false
                                            )
                                        }
                                        Text(
                                            card.price,
                                            color = Color(0xFF087EAA),
                                            fontSize = 14.sp,
                                            fontWeight = FontWeight.Bold
                                        )
                                        val statusLabel = when (card.availabilityStatus) {
                                            "gangguan" -> "Gangguan"
                                            "stok_habis" -> "Stok habis"
                                            "normal" -> "Normal"
                                            else -> "Belum diperiksa"
                                        }
                                        val statusColor = when (card.availabilityStatus) {
                                            "gangguan", "stok_habis" -> Color(0xFFB42318)
                                            "normal" -> Color(0xFF16803C)
                                            else -> Color(0xFFB7791F)
                                        }
                                        Text(statusLabel, color = statusColor, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                                        if (card.availabilityStatus != "normal" && card.availabilityMessage.isNotBlank()) {
                                            Text(card.availabilityMessage, color = Color(0xFF64748B), fontSize = 10.sp, maxLines = 2)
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
                    }
                }
            }
        }
    if (args.plnDetailsVisible && args.plnInquiry != null) {
        ModalBottomSheet(
            onDismissRequest = args.onDismissPlnDetails,
            sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
            containerColor = Color.White,
            dragHandle = {
                Surface(
                    modifier = Modifier.padding(top = 10.dp, bottom = 8.dp).size(width = 38.dp, height = 4.dp),
                    shape = RoundedCornerShape(50),
                    color = Color(0xFFCBD5E1)
                ) {}
            }
        ) {
            val inquiry = args.plnInquiry
            val customerName = inquiry.optString("customer_name").ifBlank { "-" }
            val customerNumber = args.destination.filter(Char::isDigit)
            val tariff = inquiry.optString("segment_power").ifBlank { "-" }
            val billAmount = listOf("bill_amount", "amount", "tagihan", "nominal")
                .firstNotNullOfOrNull { key ->
                    inquiry.optString(key).takeIf { it.isNotBlank() && it != "null" && it != "0" }
                }
            val adminFee = listOf("admin_fee", "fee", "biaya_admin")
                .firstNotNullOfOrNull { key ->
                    inquiry.optString(key).takeIf { it.isNotBlank() && it != "null" }
                }
            Column(
                modifier = Modifier.fillMaxWidth().navigationBarsPadding()
                    .padding(horizontal = 20.dp).padding(bottom = 24.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp)
            ) {
                Text("Detail pelanggan PLN", color = Color(0xFF172B4D), fontSize = 19.sp, fontWeight = FontWeight.Bold)
                Surface(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(14.dp),
                    color = Color(0xFFF1FAFB)
                ) {
                    Column(Modifier.padding(15.dp), verticalArrangement = Arrangement.spacedBy(9.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(7.dp)) {
                            Icon(Icons.Default.CheckCircle, contentDescription = null, tint = Color(0xFF16803C), modifier = Modifier.size(18.dp))
                            Text("Nomor pelanggan terverifikasi", color = Color(0xFF16803C), fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                        }
                        Text(customerName, color = Color(0xFF172B4D), fontSize = 18.sp, fontWeight = FontWeight.Bold)
                        HorizontalDivider(color = Color(0xFFDCE8EA))
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text("ID pelanggan", color = Color(0xFF64748B), fontSize = 12.sp)
                            Text(customerNumber, color = Color(0xFF263238), fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                        }
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text("Tarif / daya", color = Color(0xFF64748B), fontSize = 12.sp)
                            Text(tariff, color = Color(0xFF263238), fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                        }
                        if (billAmount != null) {
                            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                Text("Tagihan", color = Color(0xFF64748B), fontSize = 12.sp)
                                Text(billAmount, color = Color(0xFF263238), fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                            }
                        }
                        if (adminFee != null) {
                            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                Text("Biaya admin", color = Color(0xFF64748B), fontSize = 12.sp)
                                Text(adminFee, color = Color(0xFF263238), fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                            }
                        }
                    }
                }
                Button(
                    onClick = args.onDismissPlnDetails,
                    modifier = Modifier.fillMaxWidth().height(54.dp),
                    shape = RoundedCornerShape(12.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF17A2B8))
                ) {
                    Text("TUTUP", fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                }
            }
        }
    }

    }
}