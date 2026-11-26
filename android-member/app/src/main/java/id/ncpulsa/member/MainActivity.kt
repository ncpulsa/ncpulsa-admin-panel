package id.ncpulsa.member

import android.os.Bundle
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Typeface
import android.content.ContentValues
import android.os.Environment
import android.provider.MediaStore
import android.widget.Toast
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Activity
import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import android.provider.Settings
import android.provider.ContactsContract
import android.content.Intent
import android.net.Uri
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.Canvas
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
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.clip
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.Outline
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.layout.ContentScale
import androidx.compose.foundation.Image
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import kotlinx.coroutines.launch
import com.google.firebase.messaging.FirebaseMessaging
import org.json.JSONObject
import java.text.NumberFormat
import java.util.Locale

private val Navy = Color(0xFF17A2B8)
private val Blue = Color(0xFF17A2B8)
private val Page = Color(0xFFF4F7FB)

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // Warna status bar saja; ikon jam, baterai, dan Wi-Fi tetap putih.
        window.statusBarColor = android.graphics.Color.rgb(23, 162, 184)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            window.decorView.systemUiVisibility = window.decorView.systemUiVisibility and
                android.view.View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR.inv()
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                "ncpulsa_transaction_updates",
                "Status Transaksi",
                NotificationManager.IMPORTANCE_HIGH
            ).apply { description = "Pemberitahuan transaksi berhasil atau gagal" }
            (getSystemService(NOTIFICATION_SERVICE) as NotificationManager).createNotificationChannel(channel)
        }
        setContent { NcPulsaApp(openSupportChat = intent?.getBooleanExtra("open_support_chat", false) == true, supportTicketId = intent?.getStringExtra("support_ticket_id")) }
    }
}

@Composable
private fun NcPulsaApp(openSupportChat: Boolean = false, supportTicketId: String? = null) {
    val context = LocalContext.current
    val prefs = remember { context.getSharedPreferences("ncpulsa_member", 0) }
    val sessionPrefs = remember {
        val masterKey = MasterKey.Builder(context)
            .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
            .build()
        EncryptedSharedPreferences.create(
            context,
            "ncpulsa_member_session",
            masterKey,
            EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
            EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
        )
    }
    // Migrate existing plaintext session once, then remove the old copy.
    val legacySessionToken = prefs.getString("session_token", null)
    if (sessionPrefs.getString("session_token", null).isNullOrBlank() && !legacySessionToken.isNullOrBlank()) {
        sessionPrefs.edit().putString("session_token", legacySessionToken).apply()
        prefs.edit().remove("session_token").apply()
    }
    var token by remember { mutableStateOf(sessionPrefs.getString("session_token", null)) }
    var memberName by remember { mutableStateOf("") }
    var memberUsername by remember { mutableStateOf("") }
    var shopName by remember { mutableStateOf("NC PULSA") }
    var balance by remember { mutableLongStateOf(0L) }
    var loading by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    var selectedTab by remember { mutableIntStateOf(if (openSupportChat) 6 else 0) }
    var isCategoryScreen by remember { mutableStateOf(false) }
    var isReceiptPreview by remember { mutableStateOf(false) }
    var homeNavigationRequest by remember { mutableIntStateOf(0) }
    var showContactDialog by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    val notificationPermissionLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        if (granted) NcPulsaMessagingService.showNotification(
            context, "Login berhasil", "Anda berhasil masuk ke akun NcPulsa.", null
        )
    }

    LaunchedEffect(token) {
        val sessionToken = token
        if (!sessionToken.isNullOrBlank()) {
            FirebaseMessaging.getInstance().token
                .addOnSuccessListener { fcmToken ->
                    if (fcmToken.isNotBlank()) {
                        scope.launch {
                            try { NcPulsaApi.registerFcmToken(fcmToken, sessionToken) } catch (_: Exception) { }
                        }
                    }
                }
        }
    }

    LaunchedEffect(token) {
        if (!token.isNullOrBlank()) {
            loading = true
            try {
                var activeToken = token!!
                // Silent renewal is member-only. The server renews only when
                // fewer than 30 days remain, preventing a refresh loop.
                try {
                    val refreshed = NcPulsaApi.refreshSession(activeToken).optString("token", activeToken)
                    if (refreshed.isNotBlank() && refreshed != activeToken) {
                        activeToken = refreshed
                        sessionPrefs.edit().putString("session_token", refreshed).apply()
                        token = refreshed
                    }
                } catch (_: Exception) {
                    // Keep the existing token; the normal authenticated request
                    // below will decide whether the session is still valid.
                }
                val data = NcPulsaApi.dashboard(activeToken)
                memberName = data.optJSONObject("member")?.optString("name").orEmpty()
                memberUsername = data.optJSONObject("member")?.optString("username").orEmpty()
                shopName = prefs.getString("shop_name_" + memberUsername.lowercase(), "NC PULSA") ?: "NC PULSA"
                balance = data.optLong("balance", 0L)
                error = ""
            } catch (e: Exception) {
                error = e.message ?: "Gagal memuat data akun."
                if (error.contains("Sesi member", true) || error.contains("Autentikasi", true)) {
                    sessionPrefs.edit().remove("session_token").apply()
                    token = null
                }
            } finally {
                loading = false
            }
        }
    }

    MaterialTheme(colorScheme = lightColorScheme(primary = Blue, secondary = Color(0xFF17A2B8), background = Page, surface = Color.White)) {
        if (token.isNullOrBlank()) {
            AuthScreen(
                onLogin = { username, password ->
                    scope.launch {
                        loading = true
                        error = ""
                        try {
                            val result = NcPulsaApi.login(username, password)
                            val newToken = result.getString("token")
                            sessionPrefs.edit().putString("session_token", newToken).apply()
                            token = newToken
                            if (Build.VERSION.SDK_INT >= 33 &&
                                ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
                            ) {
                                notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
                            } else {
                                NcPulsaMessagingService.showNotification(
                                    context, "Login berhasil", "Anda berhasil masuk ke akun NcPulsa.", null
                                )
                            }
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
                            sessionPrefs.edit().putString("session_token", newToken).apply()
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
                // Tab Riwayat, Akun, Deposit, dan Referral sudah memiliki header masing-masing.
                // Jangan tampilkan header Scaffold tambahan agar tidak dobel.
                topBar = {},
                bottomBar = {
                    // Navigasi bawah bergaya gradasi NcPulsa. Semua aksi tetap memakai route lama.
                    if (!isReceiptPreview && selectedTab != 6 && !(selectedTab == 0 && isCategoryScreen)) {
                        Box(Modifier.fillMaxWidth().navigationBarsPadding().height(70.dp)) {
                            Surface(
                                modifier = Modifier.align(Alignment.BottomCenter).fillMaxWidth().height(70.dp),
                                shape = RoundedCornerShape(topStart = 22.dp, topEnd = 22.dp),
                                color = Navy,
                                shadowElevation = 0.dp
                            ) {
                                Row(
                                    Modifier.fillMaxWidth().height(70.dp).background(
                                        Brush.horizontalGradient(listOf(Navy, Navy, Navy))
                                    ).padding(horizontal = 7.dp),
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    @Composable
                                    fun NavEntry(icon: androidx.compose.ui.graphics.vector.ImageVector, label: String, tab: Int, action: () -> Unit) {
                                        Column(
                                            Modifier.weight(1f).fillMaxHeight().clickable(onClick = action).padding(top = 8.dp),
                                            horizontalAlignment = Alignment.CenterHorizontally,
                                            verticalArrangement = Arrangement.Center
                                        ) {
                                            Icon(icon, contentDescription = label, tint = if (selectedTab == tab) Color.White else Color(0xFFCAC6E8), modifier = Modifier.size(25.dp))
                                            Spacer(Modifier.height(4.dp))
                                            Text(label, fontSize = 9.sp, fontWeight = if (selectedTab == tab) FontWeight.Bold else FontWeight.Medium, color = Color.White, maxLines = 1)
                                            if (selectedTab == tab) {
                                                Spacer(Modifier.height(3.dp))
                                                Box(Modifier.width(30.dp).height(3.dp).background(Color(0xFF9B35FF), RoundedCornerShape(8.dp)))
                                            }
                                        }
                                    }
                                    NavEntry(Icons.Default.Home, "Home", 0) {
                                        if (selectedTab == 0) homeNavigationRequest++
                                        selectedTab = 0
                                    }
                                    NavEntry(Icons.Default.History, "Riwayat", 1) { selectedTab = 1 }
                                    Spacer(Modifier.weight(1f))
                                    NavEntry(Icons.Default.Chat, "Hubungi", 7) { selectedTab = 7 }
                                    NavEntry(Icons.Default.Person, "Profile", 4) { selectedTab = 4 }
                                }
                            }
                            Box(Modifier.align(Alignment.TopCenter).offset(y = (-26).dp).size(72.dp), contentAlignment = Alignment.Center) {
                                Surface(
                                    onClick = { selectedTab = 2 },
                                    shape = RoundedCornerShape(50),
                                    color = Blue,
                                    shadowElevation = 10.dp,
                                    border = BorderStroke(4.dp, Color.White),
                                    modifier = Modifier.size(66.dp)
                                ) {
                                    Box(
                                        Modifier.background(Brush.linearGradient(listOf(Blue, Navy))),
                                        contentAlignment = Alignment.Center
                                    ) {
                                        Icon(Icons.Default.Groups, contentDescription = "Referral", tint = Color.White, modifier = Modifier.size(29.dp))
                                    }
                                }
                            }
                        }
                    }
                }
            ) { padding ->
                when (selectedTab) {
                    0 -> HomeScreen(token!!, memberName, balance, loading, error, Modifier.padding(padding), homeNavigationRequest = homeNavigationRequest, onCategoryScreenChange = { isCategoryScreen = it }, onDeposit = { selectedTab = 5 }, onOpenHistory = { selectedTab = 1 }, onRefresh = {
                        scope.launch {
                            loading = true
                            try {
                                val data = NcPulsaApi.dashboard(token!!)
                                memberName = data.optJSONObject("member")?.optString("name").orEmpty()
                                memberUsername = data.optJSONObject("member")?.optString("username").orEmpty()
                                shopName = prefs.getString("shop_name_" + memberUsername.lowercase(), "NC PULSA") ?: "NC PULSA"
                                balance = data.optLong("balance", 0L)
                                error = ""
                            } catch (e: Exception) { error = e.message ?: "Gagal memuat saldo." }
                            finally { loading = false }
                        }
                    })
                    1 -> TransactionsScreen(token!!, shopName, Modifier.padding(padding), onReceiptPreviewChange = { isReceiptPreview = it }, onBack = { selectedTab = 0 })
                    2 -> ReferralScreen(token = token!!, modifier = Modifier.padding(padding), onBack = { selectedTab = 0 })
                    4 -> ProfileScreen(token!!, memberUsername, shopName, Modifier.padding(padding), onShopNameChange = { newName ->
                        shopName = newName
                        prefs.edit().putString("shop_name_" + memberUsername.lowercase(), newName).apply()
                    }, onLogout = {
                        sessionPrefs.edit().remove("session_token").apply()
                        token = null
                        selectedTab = 0
                    })
                    5 -> WalletHistoryScreen(token!!, balance, Modifier.padding(padding), onBack = { selectedTab = 0 })
                    6 -> SupportChatScreen(token!!, Modifier.padding(padding), onBack = { selectedTab = 0 }, initialTicketId = supportTicketId)
                    7 -> ContactSupportScreen(
                        modifier = Modifier.padding(padding),
                        onWhatsApp = {
                            context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://wa.me/6285373821225")))
                        },
                        onLiveChat = { selectedTab = 6 },
                        onBack = { selectedTab = 0 }
                    )
                }
            }
        }
    }
}
