package id.ncpulsa.member

import android.os.Bundle
import android.app.Activity
import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import android.provider.Settings
import android.provider.ContactsContract
import android.content.Intent
import android.speech.RecognizerIntent
import android.net.Uri
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.layout.ContentScale
import androidx.compose.foundation.Image
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch
import org.json.JSONObject
import java.text.NumberFormat
import java.util.Locale

private val Navy = Color(0xFF0B1F3A)
private val Blue = Color(0xFF1677F2)
private val Page = Color(0xFFF4F7FB)

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent { NcPulsaApp() }
    }
}

@Composable
private fun NcPulsaApp() {
    val context = LocalContext.current
    val prefs = remember { context.getSharedPreferences("ncpulsa_member", 0) }
    var token by remember { mutableStateOf(prefs.getString("session_token", null)) }
    var memberName by remember { mutableStateOf("") }
    var balance by remember { mutableLongStateOf(0L) }
    var loading by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    var selectedTab by remember { mutableIntStateOf(0) }
    val scope = rememberCoroutineScope()

    LaunchedEffect(token) {
        if (!token.isNullOrBlank()) {
            loading = true
            try {
                val data = NcPulsaApi.dashboard(token!!)
                memberName = data.optJSONObject("member")?.optString("name").orEmpty()
                balance = data.optLong("balance", 0L)
                error = ""
            } catch (e: Exception) {
                error = e.message ?: "Gagal memuat data akun."
                if (error.contains("Sesi member", true) || error.contains("Autentikasi", true)) {
                    prefs.edit().remove("session_token").apply()
                    token = null
                }
            } finally {
                loading = false
            }
        }
    }

    MaterialTheme(colorScheme = lightColorScheme(primary = Blue, secondary = Color(0xFF36BFFA), background = Page, surface = Color.White)) {
        if (token.isNullOrBlank()) {
            AuthScreen(
                onLogin = { username, password ->
                    scope.launch {
                        loading = true
                        error = ""
                        try {
                            val result = NcPulsaApi.login(username, password)
                            val newToken = result.getString("token")
                            prefs.edit().putString("session_token", newToken).apply()
                            token = newToken
                        } catch (e: Exception) { error = e.message ?: "Login gagal." }
                        finally { loading = false }
                    }
                },
                onRegister = { username, name, phone, email, password ->
                    scope.launch {
                        loading = true
                        error = ""
                        try {
                            val result = NcPulsaApi.register(username, name, phone, email, password)
                            val newToken = result.getString("token")
                            prefs.edit().putString("session_token", newToken).apply()
                            token = newToken
                        } catch (e: Exception) { error = e.message ?: "Registrasi gagal." }
                        finally { loading = false }
                    }
                },
                loading = loading,
                error = error
            )
        } else {
            Scaffold(
                containerColor = Page,
                bottomBar = {
                    NavigationBar(containerColor = Color.White, tonalElevation = 8.dp) {
                        val tabs = listOf(Icons.Default.Home to "Beranda", Icons.Default.History to "Riwayat", Icons.Default.Chat to "Hubungi", Icons.Default.Person to "Akun")
                        tabs.forEachIndexed { index, item ->
                            NavigationBarItem(
                                selected = selectedTab == index,
                                onClick = {
                                    if (index == 2) {
                                        context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://wa.me/6285373821225")))
                                    } else {
                                        selectedTab = index
                                    }
                                },
                                icon = { Icon(item.first, contentDescription = item.second) },
                                label = { Text(item.second, fontWeight = if (selectedTab == index) FontWeight.Bold else FontWeight.Normal) },
                                colors = NavigationBarItemDefaults.colors(
                                    selectedIconColor = Blue,
                                    selectedTextColor = Navy,
                                    indicatorColor = Color(0xFFEAF2FF),
                                    unselectedIconColor = Color(0xFF94A3B8),
                                    unselectedTextColor = Color(0xFF64748B)
                                )
                            )
                        }
                    }
                }
            ) { padding ->
                when (selectedTab) {
                    0 -> HomeScreen(token!!, memberName, balance, loading, error, Modifier.padding(padding), onDeposit = { selectedTab = 4 }, onRefresh = {
                        scope.launch {
                            loading = true
                            try {
                                val data = NcPulsaApi.dashboard(token!!)
                                memberName = data.optJSONObject("member")?.optString("name").orEmpty()
                                balance = data.optLong("balance", 0L)
                                error = ""
                            } catch (e: Exception) { error = e.message ?: "Gagal memuat saldo." }
                            finally { loading = false }
                        }
                    })
                    1 -> TransactionsScreen(token!!, Modifier.padding(padding))
                    3 -> ProfileScreen(token!!, Modifier.padding(padding), onLogout = {
                        prefs.edit().remove("session_token").apply()
                        token = null
                        selectedTab = 0
                    })
                    4 -> WalletHistoryScreen(token!!, Modifier.padding(padding))
                }
            }
        }
    }
}

@Composable
private fun AuthScreen(
    onLogin: (String, String) -> Unit,
    onRegister: (String, String, String, String, String) -> Unit,
    loading: Boolean,
    error: String
) {
    var registerMode by remember { mutableStateOf(false) }
    var username by remember { mutableStateOf("") }
    var name by remember { mutableStateOf("") }
    var phone by remember { mutableStateOf("") }
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    Column(
        Modifier.fillMaxSize().background(Page).verticalScroll(rememberScrollState()).padding(24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center
    ) {
        AppMark()
        Spacer(Modifier.height(12.dp))
        Text("NcPulsa", color = Navy, fontSize = 30.sp, fontWeight = FontWeight.ExtraBold)
        Text("Semua transaksi digital, lebih mudah.", color = Color(0xFF64748B), fontSize = 13.sp)
        Spacer(Modifier.height(28.dp))
        Card(shape = RoundedCornerShape(22.dp), colors = CardDefaults.cardColors(containerColor = Color.White), modifier = Modifier.fillMaxWidth()) {
            Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text(if (registerMode) "Buat akun Member" else "Selamat datang kembali", fontSize = 21.sp, fontWeight = FontWeight.Bold, color = Navy)
                Text(if (registerMode) "Daftar untuk mulai menggunakan NcPulsa." else "Masuk ke akun NcPulsa Anda.", color = Color.Gray, fontSize = 13.sp)
                if (registerMode) {
                    OutlinedTextField(name, { name = it }, label = { Text("Nama lengkap") }, modifier = Modifier.fillMaxWidth(), singleLine = true)
                    OutlinedTextField(phone, { phone = it }, label = { Text("Nomor HP") }, modifier = Modifier.fillMaxWidth(), singleLine = true)
                    OutlinedTextField(email, { email = it }, label = { Text("Email (opsional)") }, modifier = Modifier.fillMaxWidth(), singleLine = true)
                }
                OutlinedTextField(username, { username = it }, label = { Text(if (registerMode) "Username" else "Username / Nomor HP / Email") }, modifier = Modifier.fillMaxWidth(), singleLine = true)
                OutlinedTextField(password, { password = it }, label = { Text("Password") }, visualTransformation = PasswordVisualTransformation(), modifier = Modifier.fillMaxWidth(), singleLine = true)
                if (error.isNotBlank()) Text(error, color = Color(0xFFB42318), fontSize = 12.sp)
                Button(
                    onClick = { if (registerMode) onRegister(username.trim(), name.trim(), phone.trim(), email.trim(), password) else onLogin(username.trim(), password) },
                    enabled = !loading && username.isNotBlank() && password.isNotBlank() && (!registerMode || (name.isNotBlank() && phone.isNotBlank())),
                    modifier = Modifier.fillMaxWidth().height(50.dp)
                ) {
                    if (loading) CircularProgressIndicator(Modifier.size(20.dp), color = Color.White, strokeWidth = 2.dp)
                    else Text(if (registerMode) "Daftar sekarang" else "Masuk")
                }
                TextButton(onClick = { registerMode = !registerMode }) {
                    Text(if (registerMode) "Sudah punya akun? Masuk" else "Belum punya akun? Daftar")
                }
            }
        }
        Spacer(Modifier.height(16.dp))
        Text("Koneksi aman ke server NcPulsa", color = Color.Gray, fontSize = 11.sp)
    }
}

@Composable
private fun HomeScreen(token: String, name: String, balance: Long, loading: Boolean, error: String, modifier: Modifier = Modifier, onDeposit: () -> Unit, onRefresh: () -> Unit) {
    var products by remember { mutableStateOf(emptyList<JSONObject>()) }
    var productsLoading by remember { mutableStateOf(true) }
    var productsError by remember { mutableStateOf("") }
    var productRefresh by remember { mutableIntStateOf(0) }
    var selectedCategory by remember { mutableStateOf<String?>(null) }
    var destinationConfirmed by remember { mutableStateOf(false) }
    var selectedProduct by remember { mutableStateOf<JSONObject?>(null) }
    var destination by remember { mutableStateOf("") }
    var inquiry by remember { mutableStateOf<JSONObject?>(null) }
    var purchaseBusy by remember { mutableStateOf(false) }
    var purchaseError by remember { mutableStateOf("") }
    var purchaseNotice by remember { mutableStateOf("") }
    var notifications by remember { mutableStateOf(emptyList<JSONObject>()) }
    var notificationsLoading by remember { mutableStateOf(false) }
    var showNotifications by remember { mutableStateOf(false) }
    val purchaseScope = rememberCoroutineScope()
    val context = LocalContext.current
    val speechPicker = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        if (result.resultCode == Activity.RESULT_OK) {
            val spoken = result.data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)?.firstOrNull().orEmpty()
            if (spoken.isNotBlank()) {
                destination = spoken.filter { it.isLetterOrDigit() || it == '+' }.take(80)
                inquiry = null
                purchaseError = ""
            }
        }
    }
    val contactPicker = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        val uri = result.data?.data
        if (result.resultCode == Activity.RESULT_OK && uri != null) {
            try {
                context.contentResolver.query(
                    uri,
                    arrayOf(ContactsContract.CommonDataKinds.Phone.NUMBER),
                    null, null, null
                )?.use { cursor ->
                    if (cursor.moveToFirst()) {
                        destination = cursor.getString(0).orEmpty().filter { ch -> ch.isDigit() || ch == '+' || ch == ',' || ch == '-' }
                    }
                }
            } catch (_: Exception) {
                purchaseError = "Nomor kontak tidak dapat dibaca."
            }
        }
    }
    LaunchedEffect(token, productRefresh) {
        productsLoading = true
        productsError = ""
        try {
            val response = NcPulsaApi.products(token)
            val rows = response.optJSONArray("items")
            products = (0 until (rows?.length() ?: 0)).mapNotNull { rows?.optJSONObject(it) }
            try {
                val noticeResponse = NcPulsaApi.notifications(token)
                val noticeRows = noticeResponse.optJSONArray("items")
                notifications = (0 until (noticeRows?.length() ?: 0)).mapNotNull { noticeRows?.optJSONObject(it) }
            } catch (_: Exception) {}
        } catch (e: Exception) {
            productsError = e.message ?: "Katalog produk gagal dimuat."
        } finally { productsLoading = false }
    }
    Column(
        modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 18.dp).padding(top = 18.dp, bottom = 26.dp),
        verticalArrangement = Arrangement.spacedBy(18.dp)
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            AppMark()
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text("NcPulsa", color = Navy, fontSize = 22.sp, fontWeight = FontWeight.ExtraBold)
                Text("Halo, " + name.ifBlank { "Member" }, color = Color(0xFF64748B), fontSize = 12.sp)
            }
            IconButton(onClick = {
                showNotifications = true
                purchaseScope.launch {
                    notificationsLoading = true
                    try {
                        val response = NcPulsaApi.notifications(token)
                        val rows = response.optJSONArray("items")
                        notifications = (0 until (rows?.length() ?: 0)).mapNotNull { rows?.optJSONObject(it) }
                    } catch (e: Exception) { purchaseError = e.message ?: "Notifikasi gagal dimuat." }
                    finally { notificationsLoading = false }
                }
            }) {
                BadgedBox(badge = {
                    val unread = notifications.count { it.optString("read_at").isBlank() }
                    if (unread > 0) Badge { Text(if (unread > 9) "9+" else unread.toString()) }
                }) { Icon(Icons.Default.Notifications, contentDescription = "Notifikasi", tint = Navy) }
            }
            IconButton(onClick = onRefresh) { Icon(Icons.Default.Refresh, contentDescription = "Muat ulang", tint = Navy) }
        }
        Card(colors = CardDefaults.cardColors(containerColor = Navy), shape = RoundedCornerShape(24.dp), modifier = Modifier.fillMaxWidth()) {
            Box(Modifier.background(Brush.linearGradient(listOf(Color(0xFF102D55), Color(0xFF1677F2), Color(0xFF35A7F5))))) {
                Column(Modifier.fillMaxWidth().padding(20.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Default.AccountBalanceWallet, contentDescription = null, tint = Color.White.copy(alpha = 0.9f))
                        Spacer(Modifier.width(8.dp))
                        Text("TOTAL SALDO", color = Color.White.copy(alpha = 0.85f), fontSize = 11.sp, fontWeight = FontWeight.Bold)
                        Spacer(Modifier.weight(1f))
                        Icon(Icons.Default.VerifiedUser, contentDescription = "Akun terlindungi", tint = Color.White.copy(alpha = 0.9f), modifier = Modifier.size(18.dp))
                    }
                    if (loading) CircularProgressIndicator(color = Color.White, modifier = Modifier.size(25.dp), strokeWidth = 2.dp)
                    else Text(rupiah(balance), color = Color.White, fontSize = 29.sp, fontWeight = FontWeight.ExtraBold)
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                            Text("Saldo akun NcPulsa", color = Color.White.copy(alpha = 0.82f), fontSize = 11.sp)
                            Text("Akun aktif", color = Color.White, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                        }
                        Button(
                            onClick = onDeposit,
                            colors = ButtonDefaults.buttonColors(containerColor = Color.White, contentColor = Navy),
                            shape = RoundedCornerShape(28.dp),
                            contentPadding = PaddingValues(horizontal = 18.dp, vertical = 10.dp)
                        ) {
                            Icon(Icons.Default.Add, contentDescription = null, modifier = Modifier.size(18.dp))
                            Spacer(Modifier.width(6.dp))
                            Text("Deposit", fontWeight = FontWeight.Bold)
                        }
                    }
                }
            }
        }
        if (error.isNotBlank()) {
            Card(colors = CardDefaults.cardColors(containerColor = Color(0xFFFFF1F0)), shape = RoundedCornerShape(12.dp)) {
                Text(error, color = Color(0xFFB42318), fontSize = 12.sp, modifier = Modifier.padding(12.dp))
            }
        }
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("Layanan NcPulsa", color = Navy, fontSize = 17.sp, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                Text("PRAKTIS • AMAN", color = Blue, fontSize = 9.sp, fontWeight = FontWeight.Bold)
            }
            Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                PhotoBanner(R.drawable.banner_pulsa)
                PhotoBanner(R.drawable.banner_pln)
                PhotoBanner(R.drawable.banner_deposit)
            }
        }
        if (selectedCategory == null) {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text("Pilih Layanan", fontSize = 18.sp, fontWeight = FontWeight.Bold, color = Navy)
                Text("Pilih kategori untuk melihat daftar produk.", color = Color(0xFF64748B), fontSize = 12.sp)
                Text("Prabayar", color = Navy, fontSize = 14.sp, fontWeight = FontWeight.Bold)
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    CategoryShortcut("Pulsa", Icons.Default.PhoneAndroid) { destination = ""; destinationConfirmed = false; selectedCategory = "Pulsa" }
                    CategoryShortcut("Paket Data", Icons.Default.Language) { destination = ""; destinationConfirmed = false; selectedCategory = "Paket Data" }
                    CategoryShortcut("Token PLN", Icons.Default.Bolt) { destination = ""; destinationConfirmed = false; selectedCategory = "Token PLN" }
                    CategoryShortcut("Game", Icons.Default.SportsEsports) { destination = ""; destinationConfirmed = false; selectedCategory = "Game" }
                }
                Text("Pascabayar", color = Navy, fontSize = 14.sp, fontWeight = FontWeight.Bold)
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    CategoryShortcut("PLN", Icons.Default.Bolt) { destination = ""; destinationConfirmed = false; selectedCategory = "PLN Pascabayar" }
                    CategoryShortcut("Internet", Icons.Default.Wifi) { destination = ""; destinationConfirmed = false; selectedCategory = "Internet Pascabayar" }
                    CategoryShortcut("Telepon", Icons.Default.Phone) { destination = ""; destinationConfirmed = false; selectedCategory = "Telepon Pascabayar" }
                    CategoryShortcut("Lainnya", Icons.Default.MoreHoriz) { destination = ""; destinationConfirmed = false; selectedCategory = "Pascabayar Lainnya" }
                }
                if (productsLoading) CircularProgressIndicator(modifier = Modifier.size(24.dp), strokeWidth = 2.dp)
                if (productsError.isNotBlank()) Text(productsError, color = Color(0xFFB42318), fontSize = 12.sp)
            }
        } else {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    IconButton(onClick = { selectedCategory = null; destinationConfirmed = false; destination = "" }) {
                        Icon(Icons.Default.ArrowBack, contentDescription = "Kembali", tint = Navy)
                    }
                    Text(selectedCategory!!, color = Navy, fontSize = 19.sp, fontWeight = FontWeight.Bold)
                }
                if (!destinationConfirmed) {
                    Text(if (selectedCategory == "Game") "Masukkan Player ID" else if (selectedCategory!!.contains("Pascabayar")) "Masukkan ID pelanggan" else "Masukkan nomor tujuan", color = Navy, fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
                    OutlinedTextField(
                        value = destination,
                        onValueChange = { destination = it.filter { ch -> ch.isLetterOrDigit() || ch == '+' }.take(80); inquiry = null; purchaseError = "" },
                        modifier = Modifier.fillMaxWidth(), singleLine = true,
                        label = { Text(if (selectedCategory == "Game") "Player ID / User ID" else if (selectedCategory!!.contains("Pascabayar")) "ID pelanggan / nomor meter" else "Nomor HP tujuan") },
                        leadingIcon = { Icon(Icons.Default.Phone, contentDescription = null, tint = Blue) }
                    )
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        if (selectedCategory == "Pulsa" || selectedCategory == "Paket Data") {
                            OutlinedButton(onClick = { contactPicker.launch(Intent(Intent.ACTION_PICK, ContactsContract.CommonDataKinds.Phone.CONTENT_URI)) }, modifier = Modifier.weight(1f)) {
                                Icon(Icons.Default.Contacts, contentDescription = null); Spacer(Modifier.width(5.dp)); Text("Kontak")
                            }
                        }
                        OutlinedButton(onClick = {
                            val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                                putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                                putExtra(RecognizerIntent.EXTRA_LANGUAGE, "id-ID")
                                putExtra(RecognizerIntent.EXTRA_PROMPT, "Ucapkan nomor tujuan atau Player ID")
                            }
                            try { speechPicker.launch(intent) } catch (_: Exception) { purchaseError = "Input suara tidak tersedia." }
                        }, modifier = Modifier.weight(1f)) {
                            Icon(Icons.Default.Mic, contentDescription = null); Spacer(Modifier.width(5.dp)); Text("Suara")
                        }
                    }
                    if (purchaseError.isNotBlank()) Text(purchaseError, color = Color(0xFFB42318), fontSize = 12.sp)
                    Button(
                        onClick = { if (destination.isNotBlank()) destinationConfirmed = true else purchaseError = "Masukkan nomor tujuan terlebih dahulu." },
                        enabled = destination.isNotBlank(), modifier = Modifier.fillMaxWidth(),
                        colors = ButtonDefaults.buttonColors(containerColor = Blue)
                    ) { Text("Lanjut Pilih Produk") }
                } else {
                    Text("Nomor tujuan: $destination", color = Color(0xFF64748B), fontSize = 12.sp)
                    TextButton(onClick = { destinationConfirmed = false }) { Text("Ubah nomor tujuan") }
                }
                if (destinationConfirmed) {
                if (productsLoading) CircularProgressIndicator(modifier = Modifier.size(24.dp), strokeWidth = 2.dp)
                if (productsError.isNotBlank()) Text(productsError, color = Color(0xFFB42318), fontSize = 12.sp)
                val categoryKey = selectedCategory!!.lowercase()
                val categoryProducts = products.filter { p ->
                    val name = p.optString("name")
                    val brand = p.optString("brand")
                    val category = p.optString("category")
                    val haystack = "$name $brand $category ${p.optString("code")}".lowercase()
                    val postpaid = p.optString("product_type") == "postpaid"
                    val matchesCategory = when (categoryKey) {
                        "pulsa" -> !postpaid && (haystack.contains("pulsa") || haystack.contains("tsel") || haystack.contains("telkomsel") || haystack.contains("axis") || haystack.contains("xl") || haystack.contains("indosat") || haystack.contains("tri") || haystack.contains("smartfren"))
                        "paket data" -> !postpaid && (haystack.contains("data") || haystack.contains("internet") || haystack.contains("kuota"))
                        "token pln" -> !postpaid && (haystack.contains("token") || haystack.contains("pln"))
                        "game" -> !postpaid && (haystack.contains("game") || haystack.contains("free fire") || haystack.contains("mobile legends") || haystack.contains("mobile legend") || haystack.contains("pubg") || haystack.contains("garena") || haystack.contains("call of duty") || haystack.contains("codm"))
                        "pln pascabayar" -> postpaid && (haystack.contains("pln") || haystack.contains("listrik"))
                        "internet pascabayar" -> postpaid && (haystack.contains("internet") || haystack.contains("indihome") || haystack.contains("wifi") || haystack.contains("first media") || haystack.contains("biznet"))
                        "telepon pascabayar" -> postpaid && (haystack.contains("telepon") || haystack.contains("telkom") || haystack.contains("pascabayar"))
                        "pascabayar lainnya" -> postpaid
                        else -> false
                    }
                    matchesCategory
                }
                if (!productsLoading && productsError.isBlank() && categoryProducts.isEmpty()) {
                    EmptyHistory("Produk belum tersedia", "Produk kategori ini belum tersedia di katalog.")
                }
                categoryProducts.chunked(2).forEach { rowProducts ->
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        rowProducts.forEach { product ->
                            val rawName = product.optString("name", "Produk")
                            val brand = product.optString("brand").replace(Regex("\\bTSEL\\b", RegexOption.IGNORE_CASE), "Telkomsel")
                            val cleanName = rawName
                                .replace(Regex("\\bTSEL\\b", RegexOption.IGNORE_CASE), "Telkomsel")
                                .replace(Regex("\\bREGULER\\b", RegexOption.IGNORE_CASE), "")
                                .replace(Regex("(\\d+)\\s*RB\\b", RegexOption.IGNORE_CASE)) { "${it.groupValues[1]}.000" }
                                .replace(Regex("\\s+"), " ").trim()
                            val displayName = when {
                                selectedCategory == "Pulsa" && !cleanName.startsWith("Pulsa", true) -> "Pulsa ${if (brand.isNotBlank() && !cleanName.contains(brand, true)) "$brand " else ""}$cleanName"
                                brand.isNotBlank() && !cleanName.contains(brand, true) -> "$brand $cleanName"
                                else -> cleanName
                            }
                            Card(
                                colors = CardDefaults.cardColors(containerColor = Color.White),
                                shape = RoundedCornerShape(16.dp),
                                elevation = CardDefaults.cardElevation(defaultElevation = 2.dp),
                                modifier = Modifier.weight(1f).heightIn(min = 142.dp).clickable {
                                    selectedProduct = product
                                    destination = ""
                                    inquiry = null
                                    purchaseError = ""
                                    purchaseNotice = ""
                                }
                            ) {
                                Column(Modifier.fillMaxSize()) {
                                    Box(Modifier.fillMaxWidth().background(Brush.horizontalGradient(listOf(Navy, Blue))).padding(horizontal = 12.dp, vertical = 8.dp)) {
                                        Text(displayName.take(30), color = Color.White, fontWeight = FontWeight.Bold, fontSize = 11.sp, maxLines = 1)
                                    }
                                    Column(Modifier.weight(1f).fillMaxWidth().padding(12.dp), verticalArrangement = Arrangement.spacedBy(7.dp)) {
                                        Text(displayName, color = Navy, fontWeight = FontWeight.SemiBold, fontSize = 13.sp, maxLines = 3)
                                        Text(if (product.optString("product_type") == "postpaid") "Cek tagihan dahulu" else "Harga jual", color = Color(0xFF64748B), fontSize = 10.sp)
                                        Spacer(Modifier.weight(1f))
                                        Text(
                                            if (product.optString("product_type") == "postpaid") "Cek tagihan" else rupiah(product.optLong("selling_price", 0L)),
                                            color = Blue, fontWeight = FontWeight.ExtraBold, fontSize = 16.sp
                                        )
                                    }
                                }
                            }
                        }
                        if (rowProducts.size == 1) Spacer(Modifier.weight(1f))
                    }
                }
                }
            }
        }
    }

    val currentProduct = selectedProduct
    if (currentProduct != null) {
        val postpaid = currentProduct.optString("product_type") == "postpaid"
        AlertDialog(
            onDismissRequest = { if (!purchaseBusy) selectedProduct = null },
            title = { Text(currentProduct.optString("name", "Pembelian"), color = Navy, fontWeight = FontWeight.Bold) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text(if (postpaid) "Masukkan nomor pelanggan untuk mengecek tagihan." else "Masukkan nomor tujuan pembelian.", color = Color.Gray, fontSize = 13.sp)
                    OutlinedTextField(
                        value = destination,
                        onValueChange = { destination = it.filter { ch -> ch.isLetterOrDigit() || ch == '+' || ch == ',' || ch == '.' || ch == '-' }.take(80); inquiry = null; purchaseError = "" },
                        modifier = Modifier.fillMaxWidth(),
                        singleLine = true,
                        label = { Text(if (postpaid) "Nomor pelanggan / ID" else "Nomor tujuan / Player ID") },
                        leadingIcon = { Icon(if (postpaid) Icons.Default.ReceiptLong else Icons.Default.Phone, contentDescription = null) }
                    )
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedButton(onClick = {
                            contactPicker.launch(Intent(Intent.ACTION_PICK, ContactsContract.CommonDataKinds.Phone.CONTENT_URI))
                        }, modifier = Modifier.weight(1f)) {
                            Icon(Icons.Default.Contacts, contentDescription = null, modifier = Modifier.size(17.dp))
                            Spacer(Modifier.width(5.dp))
                            Text("Kontak", fontSize = 12.sp)
                        }
                        OutlinedButton(onClick = {
                            val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                                putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                                putExtra(RecognizerIntent.EXTRA_LANGUAGE, "id-ID")
                                putExtra(RecognizerIntent.EXTRA_PROMPT, "Ucapkan nomor tujuan atau Player ID")
                            }
                            try { speechPicker.launch(intent) } catch (_: Exception) {
                                purchaseError = "Fitur suara tidak tersedia di perangkat ini."
                            }
                        }, modifier = Modifier.weight(1f)) {
                            Icon(Icons.Default.Mic, contentDescription = null, modifier = Modifier.size(17.dp))
                            Spacer(Modifier.width(5.dp))
                            Text("Suara", fontSize = 12.sp)
                        }
                    }
                    if (inquiry != null) {
                        val bill = inquiry!!
                        Divider()
                        Text("Rincian tagihan", color = Navy, fontWeight = FontWeight.Bold)
                        Text("Nama: " + bill.optString("customer_name", "-"), color = Navy, fontSize = 13.sp)
                        Text("Tagihan: " + rupiah(bill.optLong("bill_amount")), color = Color.DarkGray, fontSize = 13.sp)
                        Text("Biaya admin: " + rupiah(bill.optLong("admin_fee")), color = Color.DarkGray, fontSize = 13.sp)
                        Text("Total tagihan: " + rupiah(bill.optLong("total_amount")), color = Color.DarkGray, fontSize = 13.sp)
                        Text("Total bayar NcPulsa: " + rupiah(bill.optLong("customer_amount")), color = Blue, fontWeight = FontWeight.ExtraBold, fontSize = 16.sp)
                        Text("Berlaku sampai: " + bill.optString("expires_at"), color = Color.Gray, fontSize = 10.sp)
                    }
                    if (purchaseNotice.isNotBlank()) Text(purchaseNotice, color = Color(0xFF16803C), fontSize = 12.sp)
                    if (purchaseError.isNotBlank()) Text(purchaseError, color = Color(0xFFB42318), fontSize = 12.sp)
                    Text("Transaksi dikirim ke server dan status hanya berubah setelah dikonfirmasi provider.", color = Color.Gray, fontSize = 10.sp)
                }
            },
            confirmButton = {
                Button(
                    enabled = !purchaseBusy && destination.isNotBlank() && (!postpaid || inquiry == null || inquiry?.optString("status") == "success" || inquiry?.optString("status") == "pending" || inquiry?.optString("status") == "unknown"),
                    onClick = {
                        purchaseScope.launch {
                            purchaseBusy = true
                            purchaseError = ""
                            purchaseNotice = ""
                            try {
                                if (postpaid && inquiry == null) {
                                    val response = NcPulsaApi.postpaidInquiry(currentProduct.optString("id"), destination.trim(), token)
                                    val saved = response.optJSONObject("inquiry")
                                    if (saved != null) {
                                        inquiry = saved
                                        if (saved.optString("status") != "success")
                                            purchaseError = "Tagihan belum terkonfirmasi. Gunakan cek ulang sebelum membayar."
                                    } else purchaseError = "Data tagihan belum diterima dari server."
                                } else if (postpaid && (inquiry?.optString("status") == "pending" || inquiry?.optString("status") == "unknown")) {
                                    val response = NcPulsaApi.checkPostpaidInquiry(inquiry!!.optString("id"), token)
                                    val saved = response.optJSONObject("inquiry")
                                    if (saved != null) {
                                        inquiry = saved
                                        if (saved.optString("status") != "success")
                                            purchaseError = "Tagihan masih belum terkonfirmasi. Jangan membayar dahulu."
                                    }
                                } else {
                                    val response = if (postpaid) NcPulsaApi.payPostpaid(inquiry!!.optString("id"), token)
                                        else NcPulsaApi.buyPrepaid(currentProduct.optString("id"), destination.trim(), token)
                                    val tx = response.optJSONObject("transaction")
                                    val status = tx?.optString("status", "pending") ?: "pending"
                                    purchaseNotice = when (status) {
                                        "success" -> "Transaksi berhasil dikonfirmasi."
                                        "failed" -> "Transaksi gagal. Saldo dikembalikan."
                                        else -> "Transaksi masih diproses. Periksa kembali melalui Riwayat."
                                    }
                                    selectedProduct = null
                                    onRefresh()
                                }
                            } catch (e: Exception) {
                                purchaseError = e.message ?: "Permintaan transaksi gagal."
                            } finally { purchaseBusy = false }
                        }
                    }
                ) {
                    if (purchaseBusy) CircularProgressIndicator(Modifier.size(18.dp), color = Color.White, strokeWidth = 2.dp)
                    else Text(if (postpaid && inquiry == null) "Cek tagihan" else if (postpaid && (inquiry?.optString("status") == "pending" || inquiry?.optString("status") == "unknown")) "Cek ulang tagihan" else if (postpaid && inquiry?.optString("status") != "success") "Tagihan tidak valid" else if (postpaid) "Bayar tagihan" else "Beli sekarang")
                }
            },
            dismissButton = {
                TextButton(onClick = { selectedProduct = null; inquiry = null }, enabled = !purchaseBusy) { Text("Tutup") }
            },
            containerColor = Color.White
        )
    }

    if (showNotifications) {
        AlertDialog(
            onDismissRequest = { showNotifications = false },
            title = { Text("Notifikasi NcPulsa", color = Navy, fontWeight = FontWeight.Bold) },
            text = {
                Column(
                    Modifier.heightIn(max = 420.dp).verticalScroll(rememberScrollState()),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    if (notificationsLoading) CircularProgressIndicator(Modifier.size(22.dp), strokeWidth = 2.dp)
                    if (!notificationsLoading && notifications.isEmpty())
                        Text("Belum ada notifikasi transaksi.", color = Color.Gray, fontSize = 13.sp)
                    notifications.forEach { note ->
                        Card(colors = CardDefaults.cardColors(containerColor = if (note.optString("read_at").isBlank()) Color(0xFFEAF2FF) else Color(0xFFF8FAFC))) {
                            Column(Modifier.fillMaxWidth().padding(12.dp), verticalArrangement = Arrangement.spacedBy(5.dp)) {
                                Text(note.optString("title"), color = Navy, fontWeight = FontWeight.Bold, fontSize = 13.sp)
                                Text(note.optString("message"), color = Color.DarkGray, fontSize = 12.sp)
                                Text(note.optString("created_at"), color = Color.Gray, fontSize = 10.sp)
                                if (note.optString("read_at").isBlank()) {
                                    TextButton(onClick = {
                                        purchaseScope.launch {
                                            try {
                                                NcPulsaApi.markNotificationRead(note.optString("id"), token)
                                                val response = NcPulsaApi.notifications(token)
                                                val rows = response.optJSONArray("items")
                                                notifications = (0 until (rows?.length() ?: 0)).mapNotNull { rows?.optJSONObject(it) }
                                            } catch (e: Exception) { purchaseError = e.message ?: "Notifikasi gagal diperbarui." }
                                        }
                                    }) { Text("Tandai sudah dibaca") }
                                }
                            }
                        }
                    }
                }
            },
            confirmButton = { TextButton(onClick = { showNotifications = false }) { Text("Tutup") } },
            containerColor = Color.White
        )
    }
 }

@Composable
private fun AppMark() {
    Box(
        Modifier.size(54.dp).background(
            Brush.linearGradient(listOf(Color(0xFF0B1F3A), Color(0xFF1677F2), Color(0xFF35A7F5))),
            RoundedCornerShape(17.dp)
        ),
        contentAlignment = Alignment.Center
    ) {
        Text("N", color = Color.White, fontSize = 34.sp, fontWeight = FontWeight.Black)
    }
}

@Composable
private fun PhotoBanner(imageRes: Int) {
    Card(shape = RoundedCornerShape(16.dp), modifier = Modifier.width(226.dp).height(126.dp)) {
        Image(
            painter = painterResource(imageRes),
            contentDescription = "Banner promosi NcPulsa",
            contentScale = ContentScale.Crop,
            modifier = Modifier.fillMaxSize()
        )
    }
}

@Composable
private fun CategoryShortcut(label: String, icon: androidx.compose.ui.graphics.vector.ImageVector, onClick: () -> Unit) {
    Column(
        modifier = Modifier.width(76.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(6.dp)
    ) {
        Surface(
            onClick = onClick,
            shape = RoundedCornerShape(16.dp),
            color = Color.White,
            shadowElevation = 2.dp,
            modifier = Modifier.size(58.dp)
        ) {
            Box(contentAlignment = Alignment.Center) {
                Icon(icon, contentDescription = label, tint = Blue, modifier = Modifier.size(30.dp))
            }
        }
        Text(label, color = Navy, fontSize = 10.sp, fontWeight = FontWeight.SemiBold, maxLines = 2)
    }
}

@Composable
private fun TransactionsScreen(token: String, modifier: Modifier = Modifier) {
    var items by remember { mutableStateOf(emptyList<JSONObject>()) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf("") }
    var refresh by remember { mutableIntStateOf(0) }
    var checkingId by remember { mutableStateOf("") }
    var checkMessage by remember { mutableStateOf("") }
    var printerForTx by remember { mutableStateOf<JSONObject?>(null) }
    var pairedPrinters by remember { mutableStateOf(emptyList<PairedPrinter>()) }
    var printerError by remember { mutableStateOf("") }
    var printingAddress by remember { mutableStateOf("") }
    var paperColumns by remember { mutableIntStateOf(32) }
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    fun loadPairedPrinters() {
        try {
            pairedPrinters = BluetoothReceiptPrinter.pairedDevices(context)
            printerError = if (pairedPrinters.isEmpty()) "Belum ada printer yang dipasangkan. Pair printer melalui pengaturan Bluetooth." else ""
        } catch (e: Exception) {
            printerError = e.message ?: "Gagal membaca perangkat Bluetooth."
            pairedPrinters = emptyList()
        }
    }
    val bluetoothPermission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) loadPairedPrinters() else printerError = "Izin Bluetooth diperlukan untuk mencetak struk."
    }
    LaunchedEffect(token, refresh) {
        loading = true
        error = ""
        try {
            val response = NcPulsaApi.transactions(token)
            val rows = response.optJSONArray("items")
            items = (0 until (rows?.length() ?: 0)).mapNotNull { rows?.optJSONObject(it) }
        } catch (e: Exception) {
            error = e.message ?: "Riwayat transaksi gagal dimuat."
        } finally { loading = false }
    }
    Column(modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(20.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("Riwayat transaksi", color = Navy, fontSize = 22.sp, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
            IconButton(onClick = { refresh++ }) { Icon(Icons.Default.Refresh, contentDescription = "Muat ulang") }
        }
        Text("Data transaksi akun Anda dari server NcPulsa.", color = Color.Gray, fontSize = 13.sp)
        if (loading) CircularProgressIndicator()
        if (error.isNotBlank()) Text(error, color = Color(0xFFB42318), fontSize = 13.sp)
        if (!loading && error.isBlank() && items.isEmpty()) EmptyHistory("Belum ada transaksi", "Transaksi yang sudah dibuat akan muncul di sini.")
        items.forEach { item ->
            val status = item.optString("status", "pending").lowercase()
            val statusColor = when (status) { "success" -> Color(0xFF16803C); "failed" -> Color(0xFFB42318); else -> Color(0xFFB7791F) }
            Card(colors = CardDefaults.cardColors(containerColor = Color.White), shape = RoundedCornerShape(16.dp), modifier = Modifier.fillMaxWidth()) {
                Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(item.optString("product_name", "Transaksi"), color = Navy, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                        Text(status.uppercase(), color = statusColor, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                    }
                    Text("Tujuan: " + item.optString("destination", "-"), color = Color.DarkGray, fontSize = 13.sp)
                    Text("Nominal: " + rupiah(item.optLong("selling_price", 0L)), color = Navy, fontWeight = FontWeight.SemiBold)
                    if (item.optString("serial_number").isNotBlank()) Text("SN: " + item.optString("serial_number"), color = Color.Gray, fontSize = 12.sp)
                    if (item.optString("provider_message").isNotBlank()) Text(item.optString("provider_message"), color = Color.Gray, fontSize = 12.sp)
                    Text(item.optString("created_at"), color = Color.Gray, fontSize = 11.sp)
                    if (status == "success") {
                        OutlinedButton(
                            onClick = {
                                printerForTx = item
                                printerError = ""
                                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
                                    ContextCompat.checkSelfPermission(context, Manifest.permission.BLUETOOTH_CONNECT) != PackageManager.PERMISSION_GRANTED
                                ) bluetoothPermission.launch(Manifest.permission.BLUETOOTH_CONNECT)
                                else loadPairedPrinters()
                            },
                            modifier = Modifier.fillMaxWidth()
                        ) { Icon(Icons.Default.Print, contentDescription = null); Spacer(Modifier.width(8.dp)); Text("Cetak struk") }
                    }
                    if (status == "pending") {
                        Button(
                            onClick = {
                                checkingId = item.optString("id")
                                checkMessage = ""
                                scope.launch {
                                    try {
                                        if (item.optString("product_type") == "postpaid")
                                            NcPulsaApi.checkPostpaid(checkingId, token)
                                        else NcPulsaApi.checkPrepaid(checkingId, token)
                                        checkMessage = "Status transaksi diperbarui dari server."
                                        refresh++
                                    } catch (e: Exception) {
                                        checkMessage = e.message ?: "Status belum dapat diperiksa."
                                    } finally { checkingId = "" }
                                }
                            },
                            enabled = checkingId.isBlank(),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            if (checkingId == item.optString("id")) CircularProgressIndicator(Modifier.size(16.dp), color = Color.White, strokeWidth = 2.dp)
                            else Text("Cek status transaksi")
                        }
                    }
                    if (checkMessage.isNotBlank()) Text(checkMessage, color = Color.Gray, fontSize = 11.sp)
                }
            }
        }
    }

    val receiptTx = printerForTx
    if (receiptTx != null) {
        AlertDialog(
            onDismissRequest = { if (printingAddress.isBlank()) printerForTx = null },
            title = { Text("Pilih printer Bluetooth", color = Navy, fontWeight = FontWeight.Bold) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Pilih printer thermal yang sudah dipasangkan ke HP.", color = Color.Gray, fontSize = 12.sp)
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        FilterChip(selected = paperColumns == 32, onClick = { paperColumns = 32 }, label = { Text("58 mm") })
                        FilterChip(selected = paperColumns == 48, onClick = { paperColumns = 48 }, label = { Text("80 mm") })
                    }
                    if (printerError.isNotBlank()) Text(printerError, color = Color(0xFFB42318), fontSize = 12.sp)
                    pairedPrinters.forEach { printer ->
                        OutlinedButton(
                            onClick = {
                                printingAddress = printer.address
                                val receipt = buildString {
                                    val separator = "-".repeat(paperColumns)
                                    appendLine("NC PULSA".padStart((paperColumns + 8) / 2))
                                    appendLine("STRUK TRANSAKSI")
                                    appendLine(separator)
                                    appendLine("Produk : " + receiptTx.optString("product_name").take(paperColumns - 9))
                                    appendLine("Tujuan : " + receiptTx.optString("destination").take(paperColumns - 9))
                                    appendLine("Total  : " + rupiah(receiptTx.optLong("selling_price")))
                                    appendLine("Status : BERHASIL")
                                    if (receiptTx.optString("serial_number").isNotBlank()) {
                                        appendLine("SN     :")
                                        appendLine(receiptTx.optString("serial_number"))
                                    }
                                    appendLine("Waktu  : " + receiptTx.optString("created_at"))
                                    appendLine(separator)
                                    appendLine("Terima kasih telah menggunakan")
                                    appendLine("layanan NcPulsa")
                                }
                                scope.launch {
                                    try {
                                        BluetoothReceiptPrinter.print(context, printer.address, receipt)
                                        printerError = "Struk berhasil dikirim ke " + printer.name
                                    } catch (e: Exception) {
                                        printerError = e.message ?: "Gagal mencetak struk."
                                    } finally { printingAddress = "" }
                                }
                            },
                            enabled = printingAddress.isBlank(),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            if (printingAddress == printer.address) CircularProgressIndicator(Modifier.size(16.dp), strokeWidth = 2.dp)
                            else Text(printer.name + " · " + printer.address.takeLast(5))
                        }
                    }
                    TextButton(onClick = { context.startActivity(Intent(Settings.ACTION_BLUETOOTH_SETTINGS)) }) {
                        Text("Buka pengaturan Bluetooth")
                    }
                }
            },
            confirmButton = { TextButton(onClick = { printerForTx = null }, enabled = printingAddress.isBlank()) { Text("Tutup") } },
            containerColor = Color.White
        )
    }
 }

@Composable
private fun WalletHistoryScreen(token: String, modifier: Modifier = Modifier) {
    var items by remember { mutableStateOf(emptyList<JSONObject>()) }
    var deposits by remember { mutableStateOf(emptyList<JSONObject>()) }
    var bankAccounts by remember { mutableStateOf(emptyList<JSONObject>()) }
    var bankError by remember { mutableStateOf("") }
    val clipboard = LocalClipboardManager.current
    var amountText by remember { mutableStateOf("100000") }
    var loading by remember { mutableStateOf(true) }
    var creating by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    var notice by remember { mutableStateOf("") }
    var refresh by remember { mutableIntStateOf(0) }
    val scope = rememberCoroutineScope()

    LaunchedEffect(token, refresh) {
        loading = true
        error = ""
        try {
            val walletResponse = NcPulsaApi.walletLedger(token)
            val walletRows = walletResponse.optJSONArray("items")
            items = (0 until (walletRows?.length() ?: 0)).mapNotNull { walletRows?.optJSONObject(it) }
            val depositResponse = NcPulsaApi.deposits(token)
            val depositRows = depositResponse.optJSONArray("items")
            deposits = (0 until (depositRows?.length() ?: 0)).mapNotNull { depositRows?.optJSONObject(it) }
            bankAccounts = try {
                val bankResponse = NcPulsaApi.bankAccounts(token)
                val bankRows = bankResponse.optJSONArray("items")
                bankError = ""
                (0 until (bankRows?.length() ?: 0)).mapNotNull { bankRows?.optJSONObject(it) }
            } catch (e: Exception) {
                bankError = e.message ?: "Gagal mengambil rekening dari server."
                emptyList()
            }
        } catch (e: Exception) {
            error = e.message ?: "Data deposit dan mutasi saldo gagal dimuat."
        } finally { loading = false }
    }

    Column(modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(20.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("Deposit & saldo", color = Navy, fontSize = 22.sp, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
            IconButton(onClick = { refresh++ }) { Icon(Icons.Default.Refresh, contentDescription = "Muat ulang") }
        }
        Text("Buat permintaan deposit tanpa mengunggah foto bukti transfer.", color = Color.Gray, fontSize = 13.sp)
        Card(colors = CardDefaults.cardColors(containerColor = Color.White), shape = RoundedCornerShape(16.dp), modifier = Modifier.fillMaxWidth()) {
            Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("Rekening resmi NcPulsa", color = Navy, fontWeight = FontWeight.Bold, fontSize = 16.sp)
                if (bankAccounts.isEmpty()) {
                    Text(
                        if (bankError.isNotBlank()) "Rekening gagal dimuat: $bankError" else "Rekening aktif belum tersedia. Jangan melakukan transfer sebelum rekening resmi ditampilkan.",
                        color = Color(0xFFB42318), fontSize = 13.sp, fontWeight = FontWeight.SemiBold
                    )
                } else {
                    bankAccounts.forEach { bank ->
                        Column(Modifier.fillMaxWidth().background(Page, RoundedCornerShape(12.dp)).padding(12.dp), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                            Text(bank.optString("bank_name"), color = Navy, fontWeight = FontWeight.Bold)
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Text(bank.optString("account_number"), color = Blue, fontSize = 19.sp, fontWeight = FontWeight.ExtraBold, modifier = Modifier.weight(1f))
                                TextButton(onClick = { clipboard.setText(AnnotatedString(bank.optString("account_number"))) }) {
                                    Icon(Icons.Default.ContentCopy, contentDescription = null, modifier = Modifier.size(15.dp))
                                    Spacer(Modifier.width(4.dp))
                                    Text("Salin")
                                }
                            }
                            Text("a.n. " + bank.optString("account_name"), color = Color.DarkGray, fontSize = 12.sp)
                        }
                    }
                    Text("Pastikan nama bank, nomor rekening, dan pemilik rekening cocok sebelum transfer.", color = Color.Gray, fontSize = 11.sp)
                }
            }
        }
        Card(colors = CardDefaults.cardColors(containerColor = Color(0xFFEAF2FF)), shape = RoundedCornerShape(14.dp)) {
            Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(5.dp)) {
                Text("Cara kerja kode unik", color = Navy, fontWeight = FontWeight.Bold)
                Text("Kode 3 digit ditambahkan otomatis ke nominal transfer. Masa berlaku permintaan 24 jam. Saldo masuk setelah admin memverifikasi dana diterima.", color = Navy, fontSize = 12.sp)
                Text("Transfer hanya ke rekening resmi NcPulsa. Jangan transfer jika informasi rekening resmi belum diberikan.", color = Color(0xFF9A3412), fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
            }
        }
        Card(colors = CardDefaults.cardColors(containerColor = Color.White), shape = RoundedCornerShape(16.dp), modifier = Modifier.fillMaxWidth()) {
            Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text("Buat permintaan deposit", color = Navy, fontWeight = FontWeight.Bold, fontSize = 16.sp)
                OutlinedTextField(
                    value = amountText,
                    onValueChange = { amountText = it.filter { ch -> ch.isDigit() }.take(9); error = ""; notice = "" },
                    modifier = Modifier.fillMaxWidth(),
                    singleLine = true,
                    label = { Text("Nominal dasar (Rp)") },
                    placeholder = { Text("Contoh: 100000") }
                )
                Text("Minimal Rp1.000 · Maksimal Rp100.000.000 · Kode unik ditambahkan otomatis", color = Color.Gray, fontSize = 11.sp)
                Button(
                    onClick = {
                        val amount = amountText.toLongOrNull()
                        if (amount == null || amount < 1000L || amount > 100000000L) {
                            error = "Masukkan nominal antara Rp1.000 sampai Rp100.000.000."
                        } else {
                            creating = true
                            error = ""
                            notice = ""
                            scope.launch {
                                try {
                                    val response = NcPulsaApi.createDeposit(amount, token)
                                    notice = "Permintaan berhasil dibuat. Total transfer: " + rupiah(response.optLong("transfer_amount"))
                                    amountText = ""
                                    refresh++
                                } catch (e: Exception) {
                                    error = e.message ?: "Permintaan deposit gagal dibuat."
                                } finally { creating = false }
                            }
                        }
                    },
                    enabled = !creating && bankAccounts.isNotEmpty(),
                    modifier = Modifier.fillMaxWidth().height(48.dp)
                ) {
                    if (creating) CircularProgressIndicator(Modifier.size(18.dp), color = Color.White, strokeWidth = 2.dp)
                    else Text("Buat permintaan deposit")
                }
                if (notice.isNotBlank()) Text(notice, color = Color(0xFF16803C), fontSize = 12.sp)
                if (error.isNotBlank()) Text(error, color = Color(0xFFB42318), fontSize = 12.sp)
            }
        }

        Text("Riwayat permintaan deposit", color = Navy, fontSize = 17.sp, fontWeight = FontWeight.Bold)
        if (loading) CircularProgressIndicator()
        if (!loading && deposits.isEmpty()) EmptyHistory("Belum ada permintaan deposit", "Permintaan yang dibuat akan muncul di sini.")
        deposits.forEach { item ->
            val code = item.optString("unique_code")
            val status = item.optString("status", "pending").lowercase()
            val statusLabel = when (status) {
                "approved" -> "DISETUJUI"
                "rejected" -> "DITOLAK"
                else -> "MENUNGGU"
            }
            val statusColor = when (status) {
                "approved" -> Color(0xFF16803C)
                "rejected" -> Color(0xFFB42318)
                else -> Color(0xFFB7791F)
            }
            Card(colors = CardDefaults.cardColors(containerColor = Color.White), shape = RoundedCornerShape(14.dp), modifier = Modifier.fillMaxWidth()) {
                Column(Modifier.padding(15.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text("Deposit", color = Navy, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                        Text(statusLabel, color = statusColor, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                    }
                    Text("Nominal dasar: " + rupiah(item.optLong("base_amount")), color = Color.DarkGray, fontSize = 12.sp)
                    if (code.isNotBlank()) {
                        Text("KODE UNIK", color = Color.Gray, fontSize = 10.sp, fontWeight = FontWeight.SemiBold)
                        Text(code, color = Blue, fontSize = 25.sp, fontWeight = FontWeight.ExtraBold)
                    }
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                            Text("TOTAL TRANSFER", color = Color.Gray, fontSize = 10.sp, fontWeight = FontWeight.Bold)
                            Text(rupiah(item.optLong("transfer_amount")), color = Navy, fontSize = 16.sp, fontWeight = FontWeight.ExtraBold)
                        }
                        TextButton(onClick = { clipboard.setText(AnnotatedString(item.optLong("transfer_amount").toString())) }) {
                            Icon(Icons.Default.ContentCopy, contentDescription = null, modifier = Modifier.size(15.dp))
                            Spacer(Modifier.width(4.dp))
                            Text("Salin nominal")
                        }
                    }
                    Text("Berlaku sampai: " + item.optString("expires_at", "-"), color = Color.Gray, fontSize = 11.sp)
                    if (item.optString("admin_note").isNotBlank()) Text("Catatan admin: " + item.optString("admin_note"), color = Color.Gray, fontSize = 11.sp)
                }
            }
        }

        Text("Mutasi saldo", color = Navy, fontSize = 17.sp, fontWeight = FontWeight.Bold)
        if (!loading && items.isEmpty()) EmptyHistory("Belum ada mutasi saldo", "Penambahan dan pemakaian saldo akan tercatat di sini.")
        items.forEach { item ->
            val positive = item.optString("direction", "").equals("credit", true)
            Card(colors = CardDefaults.cardColors(containerColor = Color.White), shape = RoundedCornerShape(14.dp), modifier = Modifier.fillMaxWidth()) {
                Row(Modifier.fillMaxWidth().padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                    Icon(if (positive) Icons.Default.ArrowDownward else Icons.Default.ArrowUpward, contentDescription = null, tint = if (positive) Color(0xFF16803C) else Color(0xFFB42318))
                    Spacer(Modifier.width(12.dp))
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text(item.optString("description", "Mutasi saldo"), color = Navy, fontWeight = FontWeight.SemiBold)
                        Text(item.optString("created_at"), color = Color.Gray, fontSize = 11.sp)
                    }
                    Text((if (positive) "+" else "-") + rupiah(kotlin.math.abs(item.optLong("amount", 0L))), color = if (positive) Color(0xFF16803C) else Color(0xFFB42318), fontWeight = FontWeight.Bold, fontSize = 13.sp)
                }
            }
        }
    }
}

@Composable
private fun ProfileScreen(token: String, modifier: Modifier = Modifier, onLogout: () -> Unit) {
    var profile by remember { mutableStateOf<JSONObject?>(null) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf("") }
    var refresh by remember { mutableIntStateOf(0) }

    LaunchedEffect(token, refresh) {
        loading = true
        error = ""
        try { profile = NcPulsaApi.me(token).optJSONObject("member") }
        catch (e: Exception) { error = e.message ?: "Profil gagal dimuat." }
        finally { loading = false }
    }

    Column(modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(20.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("Akun saya", color = Navy, fontSize = 22.sp, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
            IconButton(onClick = { refresh++ }) { Icon(Icons.Default.Refresh, contentDescription = "Muat ulang profil") }
        }
        Text("Informasi akun yang tersimpan di server NcPulsa.", color = Color.Gray, fontSize = 13.sp)
        if (loading) CircularProgressIndicator()
        if (error.isNotBlank()) Text(error, color = Color(0xFFB42318), fontSize = 13.sp)
        profile?.let { data ->
            Card(colors = CardDefaults.cardColors(containerColor = Color.White), shape = RoundedCornerShape(18.dp), modifier = Modifier.fillMaxWidth()) {
                Column(Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                    ProfileRow("Nama lengkap", data.optString("name").ifBlank { "-" })
                    ProfileRow("Username", data.optString("username").ifBlank { "-" })
                    ProfileRow("Nomor HP", data.optString("phone").ifBlank { "-" })
                    ProfileRow("Email", data.optString("email").ifBlank { "Belum diisi" })
                    ProfileRow("Level akun", data.optString("level").ifBlank { "Member" })
                }
            }
        }
        Text("Pengubahan data profil akan ditambahkan setelah endpoint pembaruan akun tersedia.", color = Color.Gray, fontSize = 12.sp)
        OutlinedButton(onClick = onLogout, modifier = Modifier.fillMaxWidth().height(48.dp)) {
            Icon(Icons.Default.Logout, contentDescription = null)
            Spacer(Modifier.width(8.dp))
            Text("Keluar akun")
        }
    }
}

@Composable
private fun ProfileRow(label: String, value: String) {
    Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
        Text(label, color = Color.Gray, fontSize = 11.sp)
        Text(value, color = Navy, fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
    }
}

@Composable
private fun EmptyHistory(title: String, description: String) {
    Card(colors = CardDefaults.cardColors(containerColor = Color.White), shape = RoundedCornerShape(16.dp), modifier = Modifier.fillMaxWidth()) {
        Column(Modifier.fillMaxWidth().padding(22.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Icon(Icons.Default.History, contentDescription = null, tint = Blue, modifier = Modifier.size(32.dp))
            Text(title, color = Navy, fontWeight = FontWeight.Bold)
            Text(description, color = Color.Gray, fontSize = 12.sp)
        }
    }
}

private fun rupiah(amount: Long): String =
    NumberFormat.getCurrencyInstance(Locale("id", "ID")).format(amount).replace(",00", "")

@Composable
private fun InfoScreen(title: String, description: String, modifier: Modifier = Modifier, onLogout: (() -> Unit)? = null) {
    Column(modifier.fillMaxSize().padding(24.dp), verticalArrangement = Arrangement.Center, horizontalAlignment = Alignment.CenterHorizontally) {
        Icon(Icons.Default.Construction, contentDescription = null, tint = Blue, modifier = Modifier.size(48.dp))
        Spacer(Modifier.height(16.dp))
        Text(title, fontSize = 22.sp, fontWeight = FontWeight.Bold, color = Navy)
        Spacer(Modifier.height(8.dp))
        Text(description, color = Color.Gray)
        if (onLogout != null) {
            Spacer(Modifier.height(24.dp))
            OutlinedButton(onClick = onLogout) { Text("Keluar akun") }
        }
    }
}
