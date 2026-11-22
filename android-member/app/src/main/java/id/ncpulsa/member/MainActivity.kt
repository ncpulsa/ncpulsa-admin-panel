package id.ncpulsa.member

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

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
    var selectedTab by remember { mutableIntStateOf(0) }
    MaterialTheme(
        colorScheme = lightColorScheme(
            primary = Blue,
            secondary = Color(0xFF36BFFA),
            background = Page,
            surface = Color.White
        )
    ) {
        Scaffold(
            containerColor = Page,
            bottomBar = {
                NavigationBar(containerColor = Color.White) {
                    listOf(
                        Icons.Default.Home to "Beranda",
                        Icons.Default.ReceiptLong to "Transaksi",
                        Icons.Default.AccountBalanceWallet to "Deposit",
                        Icons.Default.Person to "Akun"
                    ).forEachIndexed { index, item ->
                        NavigationBarItem(
                            selected = selectedTab == index,
                            onClick = { selectedTab = index },
                            icon = { Icon(item.first, contentDescription = item.second) },
                            label = { Text(item.second) }
                        )
                    }
                }
            }
        ) { padding ->
            when (selectedTab) {
                0 -> HomeScreen(Modifier.padding(padding))
                1 -> PlaceholderScreen("Riwayat transaksi", "Riwayat transaksi akan terhubung ke server NcPulsa.", Modifier.padding(padding))
                2 -> PlaceholderScreen("Deposit saldo", "Deposit dengan kode unit unik akan menggunakan backend NcPulsa.", Modifier.padding(padding))
                else -> PlaceholderScreen("Akun saya", "Pengaturan profil, keamanan, dan printer Bluetooth.", Modifier.padding(padding))
            }
        }
    }
}

@Composable
private fun HomeScreen(modifier: Modifier = Modifier) {
    val services = listOf(
        "Pulsa" to Icons.Default.PhoneAndroid,
        "Paket Data" to Icons.Default.Wifi,
        "Token PLN" to Icons.Default.Bolt,
        "E-Wallet" to Icons.Default.AccountBalanceWallet,
        "Voucher Game" to Icons.Default.SportsEsports,
        "Tagihan" to Icons.Default.Receipt
    )
    Column(
        modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 20.dp).padding(top = 22.dp).padding(bottom = 20.dp),
        verticalArrangement = Arrangement.spacedBy(18.dp)
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text("NcPulsa", color = Blue, fontSize = 25.sp, fontWeight = FontWeight.ExtraBold)
                Text("Solusi transaksi digital Anda", color = Color(0xFF718096), fontSize = 12.sp)
            }
            IconButton(onClick = { }) {
                Icon(Icons.Default.NotificationsNone, contentDescription = "Notifikasi", tint = Navy)
            }
        }
        Card(
            colors = CardDefaults.cardColors(containerColor = Navy),
            shape = RoundedCornerShape(22.dp),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text("SALDO MEMBER", color = Color(0xFFB9CBE2), fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                Text("Rp •••••••", color = Color.White, fontSize = 28.sp, fontWeight = FontWeight.Bold)
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Button(onClick = { }, colors = ButtonDefaults.buttonColors(containerColor = Blue)) {
                        Icon(Icons.Default.Add, contentDescription = null)
                        Spacer(Modifier.width(6.dp))
                        Text("Isi Saldo")
                    }
                    Spacer(Modifier.width(10.dp))
                    OutlinedButton(onClick = { }) {
                        Text("Mutasi", color = Color.White)
                    }
                }
            }
        }
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("Layanan", fontSize = 18.sp, fontWeight = FontWeight.Bold, color = Navy)
            Spacer(Modifier.weight(1f))
            Text("Semua layanan", color = Blue, fontSize = 12.sp)
        }
        LazyVerticalGrid(
            columns = GridCells.Fixed(3),
            modifier = Modifier.height(210.dp),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            items(services) { service ->
                Card(
                    shape = RoundedCornerShape(16.dp),
                    colors = CardDefaults.cardColors(containerColor = Color.White)
                ) {
                    Column(
                        Modifier.fillMaxWidth().padding(vertical = 15.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Box(
                            Modifier.size(42.dp).background(Color(0xFFEAF3FF), CircleShape),
                            contentAlignment = Alignment.Center
                        ) { Icon(service.second, contentDescription = null, tint = Blue) }
                        Text(service.first, fontSize = 11.sp, fontWeight = FontWeight.Medium, color = Navy)
                    }
                }
            }
        }
        Text("Aktivitas terbaru", fontSize = 18.sp, fontWeight = FontWeight.Bold, color = Navy)
        Card(colors = CardDefaults.cardColors(containerColor = Color.White), shape = RoundedCornerShape(16.dp)) {
            Row(Modifier.fillMaxWidth().padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Default.History, contentDescription = null, tint = Blue)
                Spacer(Modifier.width(12.dp))
                Column(Modifier.weight(1f)) {
                    Text("Belum ada transaksi", fontWeight = FontWeight.SemiBold, color = Navy)
                    Text("Transaksi Anda akan muncul di sini", fontSize = 12.sp, color = Color.Gray)
                }
            }
        }
    }
}

@Composable
private fun PlaceholderScreen(title: String, description: String, modifier: Modifier = Modifier) {
    Column(
        modifier.fillMaxSize().padding(24.dp),
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Icon(Icons.Default.Construction, contentDescription = null, tint = Blue, modifier = Modifier.size(48.dp))
        Spacer(Modifier.height(16.dp))
        Text(title, fontSize = 22.sp, fontWeight = FontWeight.Bold, color = Navy)
        Spacer(Modifier.height(8.dp))
        Text(description, color = Color.Gray)
        Spacer(Modifier.height(12.dp))
        Text("Tahap awal — belum terhubung ke transaksi nyata.", color = Color(0xFF9A6700), fontSize = 12.sp)
    }
}
