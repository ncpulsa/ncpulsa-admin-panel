package id.ncpulsa.member

import android.os.Bundle
import android.content.Intent
import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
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
import androidx.compose.ui.platform.LocalContext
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
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
            checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) != PackageManager.PERMISSION_GRANTED
        ) {
            requestPermissions(arrayOf(Manifest.permission.BLUETOOTH_CONNECT), 4101)
        }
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
                onRegister = { username, name, phone, email, password, referralCode ->
                    scope.launch {
                        loading = true
                        error = ""
                        try {
                            val result = NcPulsaApi.register(username, name, phone, email, password, referralCode)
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
                    NavigationBar(containerColor = Color.White) {
                        val tabs = listOf(Icons.Default.Home to "Beranda", Icons.Default.ReceiptLong to "Transaksi", Icons.Default.AccountBalanceWallet to "Deposit", Icons.Default.Person to "Akun")
                        tabs.forEachIndexed { index, item ->
                            NavigationBarItem(selected = selectedTab == index, onClick = { selectedTab = index }, icon = { Icon(item.first, contentDescription = item.second) }, label = { Text(item.second) })
                        }
                    }
                }
            ) { padding ->
                when (selectedTab) {
                    0 -> HomeScreen(token!!, memberName, balance, loading, error, Modifier.padding(padding), onRefresh = {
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
                    2 -> WalletHistoryScreen(token!!, Modifier.padding(padding))
                    else -> ProfileScreen(token!!, Modifier.padding(padding), onLogout = {
                        prefs.edit().remove("session_token").apply()
                        token = null
                        selectedTab = 0
                    })
                }
            }
        }
    }
}

@Composable
private fun AuthScreen(
    onLogin: (String, String) -> Unit,
    onRegister: (String, String, String, String, String, String) -> Unit,
    loading: Boolean,
    error: String
) {
    var registerMode by remember { mutableStateOf(false) }
    var username by remember { mutableStateOf("") }
    var name by remember { mutableStateOf("") }
    var phone by remember { mutableStateOf("") }
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var referralCode by remember { mutableStateOf("") }
    Column(
        Modifier.fillMaxSize().background(Page).verticalScroll(rememberScrollState()).padding(24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center
    ) {
        Text("NcPulsa", color = Blue, fontSize = 32.sp, fontWeight = FontWeight.ExtraBold)
        Text("Solusi transaksi digital Anda", color = Color.Gray, fontSize = 13.sp)
        Spacer(Modifier.height(28.dp))
        Card(shape = RoundedCornerShape(22.dp), colors = CardDefaults.cardColors(containerColor = Color.White), modifier = Modifier.fillMaxWidth()) {
            Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text(if (registerMode) "Buat akun Member" else "Selamat datang kembali", fontSize = 21.sp, fontWeight = FontWeight.Bold, color = Navy)
                Text(if (registerMode) "Daftar untuk mulai menggunakan NcPulsa." else "Masuk ke akun NcPulsa Anda.", color = Color.Gray, fontSize = 13.sp)
                if (registerMode) {
                    OutlinedTextField(name, { name = it }, label = { Text("Nama lengkap") }, modifier = Modifier.fillMaxWidth(), singleLine = true)
                    OutlinedTextField(phone, { phone = it }, label = { Text("Nomor HP") }, modifier = Modifier.fillMaxWidth(), singleLine = true)
                    OutlinedTextField(email, { email = it }, label = { Text("Email (opsional)") }, modifier = Modifier.fillMaxWidth(), singleLine = true)
                    OutlinedTextField(referralCode, { referralCode = it.uppercase().filter { ch -> ch.isLetterOrDigit() } }, label = { Text("Kode referral (opsional)") }, modifier = Modifier.fillMaxWidth(), singleLine = true)
                }
                OutlinedTextField(username, { username = it }, label = { Text(if (registerMode) "Username" else "Username / Nomor HP / Email") }, modifier = Modifier.fillMaxWidth(), singleLine = true)
                OutlinedTextField(password, { password = it }, label = { Text("Password") }, visualTransformation = PasswordVisualTransformation(), modifier = Modifier.fillMaxWidth(), singleLine = true)
                if (error.isNotBlank()) Text(error, color = Color(0xFFB42318), fontSize = 12.sp)
                Button(
                    onClick = { if (registerMode) onRegister(username.trim(), name.trim(), phone.trim(), email.trim(), password, referralCode.trim()) else onLogin(username.trim(), password) },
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
private fun HomeScreen(token: String, name: String, balance: Long, loading: Boolean, error: String, modifier: Modifier = Modifier, onRefresh: () -> Unit) {
    var products by remember { mutableStateOf(emptyList<JSONObject>()) }
    var productsLoading by remember { mutableStateOf(true) }
    var productsError by remember { mutableStateOf("") }
    var productRefresh by remember { mutableIntStateOf(0) }
    var productSearch by remember { mutableStateOf("") }
    LaunchedEffect(token, productRefresh) {
        productsLoading = true
        productsError = ""
        try {
            val response = NcPulsaApi.products(token)
            val rows = response.optJSONArray("items")
            products = (0 until (rows?.length() ?: 0)).mapNotNull { rows?.optJSONObject(it) }
        } catch (e: Exception) {
            productsError = e.message ?: "Katalog produk gagal dimuat."
        } finally { productsLoading = false }
    }
    val rupiah = remember(balance) { NumberFormat.getCurrencyInstance(Locale("id", "ID")).format(balance).replace(",00", "") }
    Column(modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 20.dp).padding(top = 22.dp, bottom = 24.dp), verticalArrangement = Arrangement.spacedBy(18.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text("NcPulsa", color = Blue, fontSize = 25.sp, fontWeight = FontWeight.ExtraBold)
                Text("Halo, $name", color = Color(0xFF718096), fontSize = 13.sp)
            }
            IconButton(onClick = onRefresh) { Icon(Icons.Default.Refresh, contentDescription = "Muat ulang", tint = Navy) }
        }
        Card(colors = CardDefaults.cardColors(containerColor = Navy), shape = RoundedCornerShape(22.dp), modifier = Modifier.fillMaxWidth()) {
            Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text("SALDO MEMBER", color = Color(0xFFB9CBE2), fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                if (loading) CircularProgressIndicator(color = Color.White, modifier = Modifier.size(24.dp))
                else Text(rupiah, color = Color.White, fontSize = 28.sp, fontWeight = FontWeight.Bold)
                Text("Saldo ditampilkan langsung dari server", color = Color(0xFFB9CBE2), fontSize = 11.sp)
            }
        }
        if (error.isNotBlank()) Text(error, color = Color(0xFFB42318), fontSize = 12.sp)
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("Katalog produk", fontSize = 18.sp, fontWeight = FontWeight.Bold, color = Navy, modifier = Modifier.weight(1f))
            IconButton(onClick = { productRefresh++ }) { Icon(Icons.Default.Refresh, contentDescription = "Muat ulang produk") }
        }
        OutlinedTextField(
            value = productSearch,
            onValueChange = { productSearch = it },
            modifier = Modifier.fillMaxWidth(),
            singleLine = true,
            label = { Text("Cari produk atau kategori") },
            leadingIcon = { Icon(Icons.Default.Search, contentDescription = null) }
        )
        Text("Harga dan daftar produk dibaca dari server. Pembelian belum diaktifkan.", color = Color.Gray, fontSize = 12.sp)
        if (productsLoading) CircularProgressIndicator(modifier = Modifier.size(24.dp))
        if (productsError.isNotBlank()) Text(productsError, color = Color(0xFFB42318), fontSize = 12.sp)
        val visibleProducts = products.filter {
            val q = productSearch.trim().lowercase()
            q.isBlank() || it.optString("name").lowercase().contains(q) ||
                it.optString("brand").lowercase().contains(q) ||
                it.optString("category").lowercase().contains(q)
        }.take(30)
        if (!productsLoading && productsError.isBlank() && visibleProducts.isEmpty()) {
            EmptyHistory("Produk belum tersedia", "Coba kata kunci lain atau muat ulang katalog.")
        }
        visibleProducts.forEach { product ->
            Card(colors = CardDefaults.cardColors(containerColor = Color.White), shape = RoundedCornerShape(14.dp), modifier = Modifier.fillMaxWidth()) {
                Column(Modifier.fillMaxWidth().padding(14.dp), verticalArrangement = Arrangement.spacedBy(5.dp)) {
                    Text(product.optString("name", "Produk"), color = Navy, fontWeight = FontWeight.Bold)
                    Text(listOf(product.optString("brand"), product.optString("category")).filter { it.isNotBlank() }.joinToString(" • "), color = Color.Gray, fontSize = 11.sp)
                    Text(rupiah(product.optLong("selling_price", 0L)), color = Blue, fontWeight = FontWeight.Bold, fontSize = 15.sp)
                }
            }
        }
        if (visibleProducts.size == 30) Text("Menampilkan 30 hasil pertama. Persempit pencarian untuk hasil lainnya.", color = Color.Gray, fontSize = 11.sp)
        Text("Aktivitas terbaru", fontSize = 18.sp, fontWeight = FontWeight.Bold, color = Navy)
        Card(colors = CardDefaults.cardColors(containerColor = Color.White), shape = RoundedCornerShape(16.dp)) {
            Row(Modifier.fillMaxWidth().padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Default.History, contentDescription = null, tint = Blue)
                Spacer(Modifier.width(12.dp))
                Column(Modifier.weight(1f)) {
                    Text("Belum ada aktivitas ditampilkan", fontWeight = FontWeight.SemiBold, color = Navy)
                    Text("Riwayat akan dimuat pada tahap berikutnya", fontSize = 12.sp, color = Color.Gray)
                }
            }
        }
    }
}


@Composable
private fun TransactionsScreen(token: String, modifier: Modifier = Modifier) {
    val context = LocalContext.current
    val prefs = remember { context.getSharedPreferences(BluetoothThermalPrinter.PREFS_NAME, 0) }
    val scope = rememberCoroutineScope()
    var items by remember { mutableStateOf(emptyList<JSONObject>()) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf("") }
    var printMessage by remember { mutableStateOf("") }
    var printingId by remember { mutableStateOf("") }
    var showPrinterSettings by remember { mutableStateOf(false) }
    var refresh by remember { mutableIntStateOf(0) }
    LaunchedEffect(token, refresh) {
        loading = true; error = ""
        try {
            val response = NcPulsaApi.transactions(token)
            val rows = response.optJSONArray("items")
            items = (0 until (rows?.length() ?: 0)).mapNotNull { rows?.optJSONObject(it) }
        } catch (e: Exception) { error = e.message ?: "Riwayat transaksi gagal dimuat." }
        finally { loading = false }
    }
    Column(modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(20.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("Riwayat transaksi", color = Navy, fontSize = 22.sp, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
            IconButton(onClick = { showPrinterSettings = true }) { Icon(Icons.Default.Settings, contentDescription = "Pengaturan printer", tint = Navy) }
            IconButton(onClick = { refresh++ }) { Icon(Icons.Default.Refresh, contentDescription = "Muat ulang") }
        }
        Text("Gunakan ikon pengaturan untuk memilih printer dan ukuran kertas.", color = Color.Gray, fontSize = 12.sp)
        if (printMessage.isNotBlank()) Text(printMessage, color = if (printMessage.startsWith("Gagal")) Color(0xFFB42318) else Blue, fontSize = 12.sp)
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
                    if (item.optString("serial_number").isNotBlank()) Text("SN: " + item.optString("serial_number"), color = Navy, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                    if (item.optString("provider_message").isNotBlank()) Text(item.optString("provider_message"), color = Color.Gray, fontSize = 12.sp)
                    Text(item.optString("created_at"), color = Color.Gray, fontSize = 11.sp)
                    Button(onClick = {
                        val mac = prefs.getString(BluetoothThermalPrinter.KEY_PRINTER_MAC, null)
                        val name = prefs.getString(BluetoothThermalPrinter.KEY_PRINTER_NAME, null)
                        if (mac.isNullOrBlank()) { printMessage = "Printer belum diatur. Buka Akun > Pengaturan > Printer Bluetooth." }
                        else {
                            val id = item.optString("ref_id").ifBlank { item.optString("id", "-") }
                            val receipt = BluetoothThermalPrinter.buildReceipt(id, item.optString("product_name", "Transaksi"), item.optString("destination", "-"), rupiah(item.optLong("selling_price", 0L)), status, item.optString("serial_number"), item.optString("created_at"), prefs.getInt(BluetoothThermalPrinter.KEY_PAPER_WIDTH, 58))
                            printingId = id; printMessage = ""
                            scope.launch {
                                try { BluetoothThermalPrinter.print(context, mac, receipt); printMessage = "Struk berhasil dikirim ke " + (name ?: "printer Bluetooth") + "." }
                                catch (e: Exception) { printMessage = "Gagal mencetak: " + (e.message ?: "Periksa printer dan koneksi Bluetooth.") }
                                finally { printingId = "" }
                            }
                        }
                    }, enabled = printingId.isBlank(), modifier = Modifier.fillMaxWidth()) {
                        if (printingId.isNotBlank()) CircularProgressIndicator(Modifier.size(16.dp), color = Color.White, strokeWidth = 2.dp) else Icon(Icons.Default.Print, contentDescription = null)
                        Spacer(Modifier.width(8.dp)); Text(if (printingId == item.optString("ref_id").ifBlank { item.optString("id", "-") }) "Mengirim..." else "Cetak / Cetak ulang struk")
                    }
                }
            }
        }
    }
    if (showPrinterSettings) {
        AlertDialog(
            onDismissRequest = { showPrinterSettings = false },
            title = { Text("Pengaturan printer") },
            text = { PrinterSettingsSection() },
            confirmButton = { TextButton(onClick = { showPrinterSettings = false }) { Text("Selesai") } }
        )
    }
}
@Composable
private fun WalletHistoryScreen(token: String, modifier: Modifier = Modifier) {
    var items by remember { mutableStateOf(emptyList<JSONObject>()) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf("") }
    var refresh by remember { mutableIntStateOf(0) }
    LaunchedEffect(token, refresh) {
        loading = true
        error = ""
        try {
            val response = NcPulsaApi.walletLedger(token)
            val rows = response.optJSONArray("items")
            items = (0 until (rows?.length() ?: 0)).mapNotNull { rows?.optJSONObject(it) }
        } catch (e: Exception) {
            error = e.message ?: "Mutasi saldo gagal dimuat."
        } finally { loading = false }
    }
    Column(modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(20.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("Saldo & mutasi", color = Navy, fontSize = 22.sp, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
            IconButton(onClick = { refresh++ }) { Icon(Icons.Default.Refresh, contentDescription = "Muat ulang") }
        }
        Text("Riwayat perubahan saldo yang tercatat di server.", color = Color.Gray, fontSize = 13.sp)
        Card(colors = CardDefaults.cardColors(containerColor = Color(0xFFEAF2FF)), shape = RoundedCornerShape(14.dp)) {
            Text("Pengajuan deposit belum diaktifkan. Jangan transfer sebelum permintaan deposit tersedia di aplikasi.", Modifier.padding(14.dp), color = Navy, fontSize = 12.sp)
        }
        if (loading) CircularProgressIndicator()
        if (error.isNotBlank()) Text(error, color = Color(0xFFB42318), fontSize = 13.sp)
        if (!loading && error.isBlank() && items.isEmpty()) EmptyHistory("Belum ada mutasi saldo", "Penambahan dan pemakaian saldo akan tercatat di sini.")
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
    var showReferral by remember { mutableStateOf(false) }

    LaunchedEffect(token, refresh) {
        loading = true
        error = ""
        try { profile = NcPulsaApi.me(token).optJSONObject("member") }
        catch (e: Exception) { error = e.message ?: "Profil gagal dimuat." }
        finally { loading = false }
    }

    if (showReferral) {
        ReferralScreen(
            modifier = modifier,
            token = token,
            onBack = { showReferral = false }
        )
        return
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
        Card(colors = CardDefaults.cardColors(containerColor = Color.White), shape = RoundedCornerShape(16.dp), modifier = Modifier.fillMaxWidth()) {
            Row(Modifier.fillMaxWidth().padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Default.GroupAdd, contentDescription = null, tint = Blue, modifier = Modifier.size(28.dp))
                Spacer(Modifier.width(12.dp))
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                    Text("Referral Saya", color = Navy, fontWeight = FontWeight.Bold)
                    Text("Undang teman dan pantau jaringan referral Anda.", color = Color.Gray, fontSize = 11.sp)
                }
                IconButton(onClick = { showReferral = true }) {
                    Icon(Icons.Default.ChevronRight, contentDescription = "Buka Referral", tint = Blue)
                }
            }
        }
        OutlinedButton(onClick = onLogout, modifier = Modifier.fillMaxWidth().height(48.dp)) {
            Icon(Icons.Default.Logout, contentDescription = null)
            Spacer(Modifier.width(8.dp))
            Text("Keluar akun")
        }
    }
}

@Composable
private fun ReferralScreen(
    modifier: Modifier = Modifier,
    token: String,
    onBack: () -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var data by remember { mutableStateOf<JSONObject?>(null) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf("") }
    var amountText by remember { mutableStateOf("") }
    var actionMessage by remember { mutableStateOf("") }
    var refresh by remember { mutableIntStateOf(0) }

    LaunchedEffect(token, refresh) {
        loading = true
        error = ""
        try { data = NcPulsaApi.referral(token) }
        catch (e: Exception) { error = e.message ?: "Data referral gagal dimuat." }
        finally { loading = false }
    }

    val code = data?.optString("code").orEmpty()
    val available = data?.optLong("available_commission", 0L) ?: 0L
    Column(modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(20.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            IconButton(onClick = onBack) { Icon(Icons.Default.ArrowBack, contentDescription = "Kembali", tint = Navy) }
            Text("Referral Saya", color = Navy, fontSize = 22.sp, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
            IconButton(onClick = { refresh++ }) { Icon(Icons.Default.Refresh, contentDescription = "Muat ulang referral", tint = Navy) }
        }
        Card(colors = CardDefaults.cardColors(containerColor = Navy), shape = RoundedCornerShape(20.dp), modifier = Modifier.fillMaxWidth()) {
            Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Icon(Icons.Default.Groups, contentDescription = null, tint = Color.White, modifier = Modifier.size(32.dp))
                Text("Ajak teman bergabung di NcPulsa", color = Color.White, fontSize = 19.sp, fontWeight = FontWeight.Bold)
                Text("Bagikan kode Anda. Teman yang mendaftar memakai kode ini akan masuk ke jaringan referral Anda.", color = Color(0xFFD7E5F7), fontSize = 12.sp)
            }
        }
        if (loading) CircularProgressIndicator()
        if (error.isNotBlank()) Text(error, color = Color(0xFFB42318), fontSize = 12.sp)
        if (data != null) {
            Card(colors = CardDefaults.cardColors(containerColor = Color.White), shape = RoundedCornerShape(16.dp), modifier = Modifier.fillMaxWidth()) {
                Column(Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text("KODE REFERRAL", color = Color.Gray, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                    Text(code, color = Navy, fontSize = 20.sp, fontWeight = FontWeight.ExtraBold)
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                        OutlinedButton(onClick = {
                            val clipboard = context.getSystemService(android.content.Context.CLIPBOARD_SERVICE) as android.content.ClipboardManager
                            clipboard.setPrimaryClip(android.content.ClipData.newPlainText("Kode referral NcPulsa", code))
                            actionMessage = "Kode referral berhasil disalin."
                        }, modifier = Modifier.weight(1f)) { Icon(Icons.Default.ContentCopy, contentDescription = null); Spacer(Modifier.width(6.dp)); Text("Salin kode") }
                        Button(onClick = {
                            val share = Intent(Intent.ACTION_SEND).apply {
                                type = "text/plain"
                                putExtra(Intent.EXTRA_TEXT, "Daftar NcPulsa dan masukkan kode referral saya: $code")
                            }
                            context.startActivity(Intent.createChooser(share, "Bagikan referral NcPulsa"))
                        }, modifier = Modifier.weight(1f)) { Icon(Icons.Default.Share, contentDescription = null); Spacer(Modifier.width(6.dp)); Text("Bagikan") }
                    }
                }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Card(Modifier.weight(1f), colors = CardDefaults.cardColors(containerColor = Color.White)) {
                    Column(Modifier.padding(14.dp)) {
                        Text("Downline", color = Color.Gray, fontSize = 11.sp)
                        Text(data?.optInt("downline_count", 0).toString(), color = Navy, fontSize = 22.sp, fontWeight = FontWeight.Bold)
                    }
                }
                Card(Modifier.weight(1f), colors = CardDefaults.cardColors(containerColor = Color.White)) {
                    Column(Modifier.padding(14.dp)) {
                        Text("Komisi tersedia", color = Color.Gray, fontSize = 11.sp)
                        Text(rupiah(available), color = Blue, fontSize = 17.sp, fontWeight = FontWeight.Bold)
                    }
                }
            }
            Card(colors = CardDefaults.cardColors(containerColor = Color.White), shape = RoundedCornerShape(16.dp), modifier = Modifier.fillMaxWidth()) {
                Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Ajukan penarikan komisi", color = Navy, fontWeight = FontWeight.Bold)
                    Text("Minimal Rp10.000. Pengajuan akan diperiksa admin.", color = Color.Gray, fontSize = 11.sp)
                    OutlinedTextField(value = amountText, onValueChange = { amountText = it.filter(Char::isDigit) }, label = { Text("Nominal penarikan (Rp)") }, modifier = Modifier.fillMaxWidth(), singleLine = true)
                    Button(onClick = {
                        val amount = amountText.toLongOrNull() ?: 0L
                        scope.launch {
                            actionMessage = ""
                            try {
                                NcPulsaApi.requestCommissionWithdrawal(token, amount)
                                actionMessage = "Permintaan penarikan berhasil diajukan."
                                amountText = ""
                                refresh++
                            } catch (e: Exception) { actionMessage = e.message ?: "Penarikan gagal diajukan." }
                        }
                    }, enabled = amountText.toLongOrNull()?.let { it >= 10000 && it <= available } == true, modifier = Modifier.fillMaxWidth()) {
                        Text("Ajukan penarikan")
                    }
                }
            }
            val downlines = data?.optJSONArray("downlines")
            Text("Jaringan downline", color = Navy, fontSize = 17.sp, fontWeight = FontWeight.Bold)
            if (downlines == null || downlines.length() == 0) {
                EmptyHistory("Belum ada downline", "Bagikan kode referral agar jaringan Anda mulai bertambah.")
            } else {
                for (i in 0 until downlines.length()) {
                    val item = downlines.optJSONObject(i) ?: continue
                    Card(colors = CardDefaults.cardColors(containerColor = Color.White), shape = RoundedCornerShape(12.dp), modifier = Modifier.fillMaxWidth()) {
                        Row(Modifier.padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
                            Icon(Icons.Default.Person, contentDescription = null, tint = Blue)
                            Spacer(Modifier.width(10.dp))
                            Column {
                                Text(item.optString("name", item.optString("username")), color = Navy, fontWeight = FontWeight.SemiBold)
                                Text(item.optString("username") + " • " + item.optString("level"), color = Color.Gray, fontSize = 11.sp)
                            }
                        }
                    }
                }
            }
            val commissions = data?.optJSONArray("commissions")
            Text("Riwayat komisi", color = Navy, fontSize = 17.sp, fontWeight = FontWeight.Bold)
            if (commissions == null || commissions.length() == 0) {
                EmptyHistory("Belum ada komisi", "Komisi akan tercatat setelah transaksi downline berhasil dan aturan komisi aktif.")
            } else {
                for (i in 0 until commissions.length()) {
                    val item = commissions.optJSONObject(i) ?: continue
                    Card(colors = CardDefaults.cardColors(containerColor = Color.White), shape = RoundedCornerShape(12.dp), modifier = Modifier.fillMaxWidth()) {
                        Row(Modifier.padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
                            Column(Modifier.weight(1f)) {
                                Text(item.optString("product_name", "Komisi referral"), color = Navy, fontWeight = FontWeight.SemiBold)
                                Text(item.optString("status"), color = Color.Gray, fontSize = 11.sp)
                            }
                            Text(rupiah(item.optLong("amount")), color = Blue, fontWeight = FontWeight.Bold)
                        }
                    }
                }
            }
        }
        if (actionMessage.isNotBlank()) Text(actionMessage, color = if (actionMessage.contains("gagal", true)) Color(0xFFB42318) else Blue, fontSize = 12.sp)
    }
}

@Composable
private fun PrinterSettingsSection() {
    val context = LocalContext.current
    val prefs = remember { context.getSharedPreferences(BluetoothThermalPrinter.PREFS_NAME, 0) }
    var mac by remember { mutableStateOf(prefs.getString(BluetoothThermalPrinter.KEY_PRINTER_MAC, null)) }
    var name by remember { mutableStateOf(prefs.getString(BluetoothThermalPrinter.KEY_PRINTER_NAME, null)) }
    var width by remember { mutableIntStateOf(prefs.getInt(BluetoothThermalPrinter.KEY_PAPER_WIDTH, 58)) }
    var picker by remember { mutableStateOf(false) }
    var devices by remember { mutableStateOf(emptyList<android.bluetooth.BluetoothDevice>()) }
    var message by remember { mutableStateOf("") }
    Card(colors = CardDefaults.cardColors(containerColor = Color.White), shape = RoundedCornerShape(16.dp), modifier = Modifier.fillMaxWidth()) {
        Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Default.Print, contentDescription = null, tint = Blue); Spacer(Modifier.width(10.dp))
                Column(Modifier.weight(1f)) { Text("Pengaturan printer", color = Navy, fontWeight = FontWeight.Bold); Text("Atur printer sekali untuk cetak dan cetak ulang.", color = Color.Gray, fontSize = 11.sp) }
            }
            Text(if (mac.isNullOrBlank()) "Printer belum dipilih" else "Printer aktif: " + (name ?: "Printer Bluetooth"), color = if (mac.isNullOrBlank()) Color(0xFFB7791F) else Color(0xFF16803C), fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
            if (!mac.isNullOrBlank()) Text("Alamat: " + mac, color = Color.Gray, fontSize = 11.sp)
            Text("Ukuran kertas", color = Navy, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                FilterChip(selected = width == 58, onClick = { width = 58; prefs.edit().putInt(BluetoothThermalPrinter.KEY_PAPER_WIDTH, 58).apply() }, label = { Text("58 mm") })
                FilterChip(selected = width == 80, onClick = { width = 80; prefs.edit().putInt(BluetoothThermalPrinter.KEY_PAPER_WIDTH, 80).apply() }, label = { Text("80 mm") })
            }
            Button(onClick = {
                try { devices = BluetoothThermalPrinter.pairedDevices(); message = if (devices.isEmpty()) "Belum ada printer dipasangkan. Pair printer dari pengaturan Bluetooth HP." else ""; picker = true }
                catch (e: Exception) { message = e.message ?: "Bluetooth tidak dapat dibaca."; picker = true }
            }, modifier = Modifier.fillMaxWidth()) { Icon(Icons.Default.Bluetooth, contentDescription = null); Spacer(Modifier.width(8.dp)); Text(if (mac.isNullOrBlank()) "Pilih printer Bluetooth" else "Ganti printer") }
            if (!mac.isNullOrBlank()) OutlinedButton(onClick = { prefs.edit().remove(BluetoothThermalPrinter.KEY_PRINTER_MAC).remove(BluetoothThermalPrinter.KEY_PRINTER_NAME).apply(); mac = null; name = null; message = "Printer tersimpan dilepas." }, modifier = Modifier.fillMaxWidth()) { Text("Lepas printer") }
            if (message.isNotBlank()) Text(message, color = if (message.startsWith("Belum") || message.startsWith("Bluetooth")) Color(0xFFB42318) else Blue, fontSize = 11.sp)
        }
    }
    if (picker) AlertDialog(onDismissRequest = { picker = false }, title = { Text("Pilih printer Bluetooth") }, text = {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            if (message.isNotBlank()) Text(message, color = Color(0xFFB42318), fontSize = 12.sp)
            devices.forEach { device -> OutlinedButton(onClick = {
                mac = device.address; name = device.name ?: "Printer Bluetooth"
                prefs.edit().putString(BluetoothThermalPrinter.KEY_PRINTER_MAC, device.address).putString(BluetoothThermalPrinter.KEY_PRINTER_NAME, name).apply()
                message = "Printer tersimpan. Cetak berikutnya langsung menggunakan printer ini."; picker = false
            }, modifier = Modifier.fillMaxWidth()) { Column(Modifier.fillMaxWidth()) { Text(device.name ?: "Printer Bluetooth", fontWeight = FontWeight.SemiBold); Text(device.address, fontSize = 10.sp, color = Color.Gray) } } }
        }
    }, confirmButton = { TextButton(onClick = { picker = false }) { Text("Tutup") } })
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
