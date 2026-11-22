package id.ncpulsa.member

import android.os.Bundle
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
                    NavigationBar(containerColor = Color.White) {
                        val tabs = listOf(Icons.Default.Home to "Beranda", Icons.Default.ReceiptLong to "Transaksi", Icons.Default.AccountBalanceWallet to "Deposit", Icons.Default.Person to "Akun")
                        tabs.forEachIndexed { index, item ->
                            NavigationBarItem(selected = selectedTab == index, onClick = { selectedTab = index }, icon = { Icon(item.first, contentDescription = item.second) }, label = { Text(item.second) })
                        }
                    }
                }
            ) { padding ->
                when (selectedTab) {
                    0 -> HomeScreen(memberName, balance, loading, error, Modifier.padding(padding), onRefresh = {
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
                    1 -> InfoScreen("Riwayat transaksi", "Riwayat transaksi akan ditampilkan dari server setelah fitur ini disambungkan.", Modifier.padding(padding))
                    2 -> InfoScreen("Deposit saldo", "Pengajuan deposit dengan nominal kode unik sedang disiapkan. Saldo belum dapat ditambah dari aplikasi pada tahap ini.", Modifier.padding(padding))
                    else -> InfoScreen("Akun saya", "Masuk sebagai $memberName", Modifier.padding(padding), onLogout = {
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
private fun HomeScreen(name: String, balance: Long, loading: Boolean, error: String, modifier: Modifier = Modifier, onRefresh: () -> Unit) {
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
        Text("Layanan", fontSize = 18.sp, fontWeight = FontWeight.Bold, color = Navy)
        val services = listOf("Pulsa", "Paket Data", "Token PLN", "E-Wallet", "Voucher Game", "Tagihan")
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            services.chunked(3).forEach { group ->
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    group.forEach { service ->
                        Card(modifier = Modifier.weight(1f), colors = CardDefaults.cardColors(containerColor = Color.White), shape = RoundedCornerShape(14.dp)) {
                            Box(Modifier.fillMaxWidth().padding(vertical = 18.dp), contentAlignment = Alignment.Center) { Text(service, color = Navy, fontSize = 12.sp, fontWeight = FontWeight.SemiBold) }
                        }
                    }
                    repeat(3 - group.size) { Spacer(Modifier.weight(1f)) }
                }
            }
        }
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
