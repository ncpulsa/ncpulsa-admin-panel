package id.ncpulsa.member

import android.os.Bundle
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.util.Base64
import java.io.ByteArrayOutputStream
import java.io.File
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Typeface
import android.content.Context
import android.content.ContentValues
import android.content.pm.PackageManager
import android.os.Environment
import android.provider.MediaStore
import android.widget.Toast
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Activity
import android.Manifest
import android.os.Build
import android.provider.Settings
import android.provider.ContactsContract
import android.content.Intent
import android.net.Uri
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import androidx.fragment.app.FragmentActivity
import androidx.activity.compose.setContent
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.FileProvider
import androidx.core.content.ContextCompat
import androidx.core.view.WindowCompat
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import androidx.compose.foundation.BorderStroke
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.animateContentSize
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.basicMarquee
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.slideInVertically
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.material3.LocalMinimumInteractiveComponentSize
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.clip
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.Outline
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.layout.ContentScale
import androidx.compose.foundation.Image
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import kotlinx.coroutines.launch
import kotlinx.coroutines.delay
import com.google.firebase.messaging.FirebaseMessaging
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.GoogleAuthProvider
import com.google.android.gms.auth.api.signin.GoogleSignIn
import com.google.android.gms.auth.api.signin.GoogleSignInOptions
import com.google.android.gms.common.api.ApiException
import com.journeyapps.barcodescanner.ScanContract
import com.journeyapps.barcodescanner.ScanOptions
import org.json.JSONArray
import org.json.JSONObject
import java.text.NumberFormat
import java.util.Locale
import java.net.URL
import java.security.MessageDigest
import kotlin.math.roundToInt

private val Navy = Color(0xFF17A2B8)
private val Blue = Color(0xFF17A2B8)
private val Page = Color(0xFFF4F7FB)

private fun isValidIndonesianMobilePhone(value: String): Boolean {
    val digits = value.filter(Char::isDigit)
    val normalized = if (digits.startsWith("0")) "62" + digits.drop(1) else digits
    return Regex("^628[1-9][0-9]{7,10}$").matches(normalized)
}

private fun decodeKycBitmap(context: Context, uri: Uri): Bitmap? {
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    val boundsStream = context.contentResolver.openInputStream(uri) ?: return null
    boundsStream.use { BitmapFactory.decodeStream(it, null, bounds) }
    if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null
    var sampleSize = 1
    while (bounds.outWidth / sampleSize > 1600 || bounds.outHeight / sampleSize > 1600) sampleSize *= 2
    val options = BitmapFactory.Options().apply { inSampleSize = sampleSize }
    val decoded = context.contentResolver.openInputStream(uri)?.use {
        BitmapFactory.decodeStream(it, null, options)
    } ?: return null
    val orientation = runCatching {
        context.contentResolver.openInputStream(uri)?.use { stream ->
            androidx.exifinterface.media.ExifInterface(stream).getAttributeInt(
                androidx.exifinterface.media.ExifInterface.TAG_ORIENTATION,
                androidx.exifinterface.media.ExifInterface.ORIENTATION_NORMAL
            )
        } ?: androidx.exifinterface.media.ExifInterface.ORIENTATION_NORMAL
    }.getOrDefault(androidx.exifinterface.media.ExifInterface.ORIENTATION_NORMAL)
    val matrix = android.graphics.Matrix()
    when (orientation) {
        androidx.exifinterface.media.ExifInterface.ORIENTATION_FLIP_HORIZONTAL -> matrix.setScale(-1f, 1f)
        androidx.exifinterface.media.ExifInterface.ORIENTATION_ROTATE_180 -> matrix.setRotate(180f)
        androidx.exifinterface.media.ExifInterface.ORIENTATION_FLIP_VERTICAL -> matrix.setScale(1f, -1f)
        androidx.exifinterface.media.ExifInterface.ORIENTATION_TRANSPOSE -> {
            matrix.setRotate(90f)
            matrix.postScale(-1f, 1f)
        }
        androidx.exifinterface.media.ExifInterface.ORIENTATION_ROTATE_90 -> matrix.setRotate(90f)
        androidx.exifinterface.media.ExifInterface.ORIENTATION_TRANSVERSE -> {
            matrix.setRotate(-90f)
            matrix.postScale(-1f, 1f)
        }
        androidx.exifinterface.media.ExifInterface.ORIENTATION_ROTATE_270 -> matrix.setRotate(-90f)
    }
    if (orientation == androidx.exifinterface.media.ExifInterface.ORIENTATION_NORMAL ||
        orientation == androidx.exifinterface.media.ExifInterface.ORIENTATION_UNDEFINED
    ) return decoded
    return Bitmap.createBitmap(decoded, 0, 0, decoded.width, decoded.height, matrix, true).also {
        if (it !== decoded) decoded.recycle()
    }
}

private fun encodeKycBitmap(source: Bitmap): String {
    val maxDimension = 1600
    val largest = maxOf(source.width, source.height)
    val bitmap = if (largest > maxDimension) {
        val ratio = maxDimension.toFloat() / largest.toFloat()
        Bitmap.createScaledBitmap(source, (source.width * ratio).toInt().coerceAtLeast(1), (source.height * ratio).toInt().coerceAtLeast(1), true)
    } else source
    val output = ByteArrayOutputStream()
    bitmap.compress(Bitmap.CompressFormat.JPEG, 78, output)
    if (bitmap !== source) bitmap.recycle()
    return Base64.encodeToString(output.toByteArray(), Base64.NO_WRAP)
}

private fun hasValidatedInternet(context: Context): Boolean {
    val manager = context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
    val network = manager.activeNetwork ?: return false
    val capabilities = manager.getNetworkCapabilities(network) ?: return false
    return capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) &&
        capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)
}

@Composable
private fun OfflineStatusBanner(onRetry: () -> Unit) {
    Surface(
        modifier = Modifier.fillMaxWidth(),
        color = Color(0xFFFFF4E5),
        shadowElevation = 2.dp
    ) {
        Row(
            Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 7.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Icon(Icons.Default.WifiOff, contentDescription = null, tint = Color(0xFFB45309), modifier = Modifier.size(17.dp))
            Text(
                "Tidak ada koneksi internet. Mode offline aktif.",
                color = Color(0xFF92400E),
                fontSize = 11.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.weight(1f)
            )
            TextButton(onClick = onRetry, contentPadding = PaddingValues(horizontal = 6.dp, vertical = 0.dp)) {
                Text("Coba lagi", color = Color(0xFF92400E), fontSize = 11.sp, fontWeight = FontWeight.Bold)
            }
        }
    }
}

@Composable
private fun OfflineScreen(onRetry: () -> Unit) {
    val context = LocalContext.current
    val clipboard = LocalClipboardManager.current
    BackHandler(enabled = true) { }
    Box(
        modifier = Modifier.fillMaxSize().background(Color(0xFFF4F7FB)).padding(24.dp),
        contentAlignment = Alignment.Center
    ) {
        Card(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(24.dp),
            colors = CardDefaults.cardColors(containerColor = Color.White),
            elevation = CardDefaults.cardElevation(defaultElevation = 3.dp)
        ) {
            Column(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 24.dp, vertical = 32.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(16.dp)
            ) {
                Box(
                    modifier = Modifier.size(82.dp).background(Color(0xFFFFF1E8), RoundedCornerShape(50)),
                    contentAlignment = Alignment.Center
                ) {
                    Icon(Icons.Default.WifiOff, contentDescription = null, tint = Color(0xFFE87932), modifier = Modifier.size(42.dp))
                }
                Text("Anda Sedang Offline", color = Color(0xFF172B4D), fontSize = 22.sp, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center)
                Text(
                    "Tidak ada koneksi internet. Periksa jaringan Anda dan coba kembali.",
                    color = Color(0xFF64748B), fontSize = 14.sp, textAlign = TextAlign.Center, lineHeight = 21.sp
                )
                Button(
                    onClick = onRetry,
                    modifier = Modifier.fillMaxWidth().height(50.dp),
                    shape = RoundedCornerShape(12.dp)
                ) {
                    Icon(Icons.Default.Refresh, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(8.dp))
                    Text("Coba Lagi", fontWeight = FontWeight.Bold)
                }
                Text(
                    "Aplikasi akan kembali normal setelah koneksi internet tersedia.",
                    color = Color(0xFF94A3B8), fontSize = 11.sp, textAlign = TextAlign.Center
                )
            }
        }
    }
}


class MainActivity : FragmentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // Standar NcPulsa: latar status bar selalu Teal #17A2B8 pada semua versi Android.
        // Android mengatur glyph baterai, Wi-Fi, sinyal, dan jam; aplikasi hanya memilih
        // ikon terang/gelap. Pada latar teal, gunakan ikon terang agar kontras.
        // Draw teal behind both system bars. The app content itself is inset below them,
        // so status/navigation icons remain readable on Android 15+ edge-to-edge devices.
        WindowCompat.setDecorFitsSystemWindows(window, false)
        window.statusBarColor = android.graphics.Color.TRANSPARENT
        window.navigationBarColor = android.graphics.Color.TRANSPARENT
        WindowCompat.getInsetsController(window, window.decorView).apply {
            isAppearanceLightStatusBars = false
            isAppearanceLightNavigationBars = false
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            window.isStatusBarContrastEnforced = false
            window.isNavigationBarContrastEnforced = false
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                "ncpulsa_transaction_updates",
                "Status Transaksi",
                NotificationManager.IMPORTANCE_HIGH
            ).apply { description = "Pemberitahuan transaksi berhasil atau gagal" }
            (getSystemService(NOTIFICATION_SERVICE) as NotificationManager).createNotificationChannel(channel)
        }
        setContent {
            // Keep the system-bar strips in NcPulsa teal; app content is laid out
            // only inside the safe area so no header or bottom action is obscured.
            Box(Modifier.fillMaxSize().background(Navy)) {
                Box(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding()) {
                    CompositionLocalProvider(LocalMinimumInteractiveComponentSize provides 48.dp) {
                        NcPulsaApp(openSupportChat = intent?.getBooleanExtra("open_support_chat", false) == true, supportTicketId = intent?.getStringExtra("support_ticket_id"))
                    }
                }
            }
        }
    }
}

@Composable
private fun NcPulsaApp(openSupportChat: Boolean = false, supportTicketId: String? = null) {
    val context = LocalContext.current
    var isOnline by remember { mutableStateOf(hasValidatedInternet(context)) }
    DisposableEffect(context) {
        val connectivity = context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        val callback = object : ConnectivityManager.NetworkCallback() {
            override fun onAvailable(network: Network) {
                isOnline = hasValidatedInternet(context)
            }
            override fun onCapabilitiesChanged(network: Network, capabilities: NetworkCapabilities) {
                isOnline = capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) &&
                    capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)
            }
            override fun onLost(network: Network) {
                isOnline = hasValidatedInternet(context)
            }
        }
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                connectivity.registerDefaultNetworkCallback(callback)
            } else {
                val request = NetworkRequest.Builder()
                    .addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
                    .build()
                connectivity.registerNetworkCallback(request, callback)
            }
        } catch (_: Exception) {
            isOnline = hasValidatedInternet(context)
        }
        onDispose {
            try { connectivity.unregisterNetworkCallback(callback) } catch (_: Exception) { }
        }
    }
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
    var startupSplashVisible by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf("") }
    var selectedTab by remember { mutableIntStateOf(if (openSupportChat) 6 else 0) }
    var rootPageBack by remember { mutableStateOf(false) }
    var isCategoryScreen by remember { mutableStateOf(false) }
    var isReceiptPreview by remember { mutableStateOf(false) }
    var isIdentityVerificationOpen by remember { mutableStateOf(false) }
    var showExitDialog by remember { mutableStateOf(false) }
    BackHandler(enabled = selectedTab != 0 && !isReceiptPreview && !isIdentityVerificationOpen) {
        rootPageBack = true
        selectedTab = if (selectedTab == 8 || selectedTab == 9) 4 else 0
    }
    BackHandler(
        enabled = selectedTab == 0 && !isCategoryScreen && !isReceiptPreview &&
            !isIdentityVerificationOpen && !startupSplashVisible
    ) {
        showExitDialog = true
    }
    var homeNavigationRequest by remember { mutableIntStateOf(0) }
    var showContactDialog by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    val openWhatsAppCs: () -> Unit = {
        scope.launch {
            val latestNumber = try {
                NcPulsaApi.whatsappCsNumber()
            } catch (_: Exception) {
                Toast.makeText(context, "Nomor WhatsApp CS tidak dapat dimuat. Silakan gunakan Live Chat.", Toast.LENGTH_LONG).show()
                return@launch
            }
            context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://wa.me/$latestNumber")))
        }
    }
    var showNotificationPermissionDialog by remember { mutableStateOf(false) }
    var showNotificationSettingsDialog by remember { mutableStateOf(false) }
    val notificationPermissionLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        prefs.edit().putBoolean("notification_permission_prompted", true).apply()
        if (!granted) showNotificationSettingsDialog = true
    }

    // Minta izin setelah sesi autentikasi aktif dan Home siap, bukan saat Google Sign-In
    // masih berjalan atau ketika pengguna membuka menu layanan tertentu.
    LaunchedEffect(token) {
        if (!token.isNullOrBlank() &&
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED &&
            !prefs.getBoolean("notification_permission_prompted", false)
        ) {
            delay(900)
            showNotificationPermissionDialog = true
        }
    }

    // Tampilkan splash singkat saat startup untuk sesi baru/offline.
    // Jika sesi tersimpan, splash menunggu pemeriksaan dashboard selesai.
    LaunchedEffect(token, isOnline) {
        if (token.isNullOrBlank() || !isOnline) {
            delay(700)
            startupSplashVisible = false
        }
    }

    LaunchedEffect(token, isOnline) {
        val sessionToken = token
        if (!isOnline) return@LaunchedEffect
        if (!sessionToken.isNullOrBlank()) {
            FirebaseMessaging.getInstance().token
                .addOnSuccessListener { fcmToken ->
                    if (fcmToken.isNotBlank()) {
                        // Simpan token perangkat agar logout dapat mencabut asosiasinya
                        // dari akun member yang sedang aktif.
                        prefs.edit().putString("fcm_token", fcmToken).apply()
                        scope.launch {
                            try { NcPulsaApi.registerFcmToken(fcmToken, sessionToken) } catch (_: Exception) { }
                        }
                    }
                }
        }
    }

    LaunchedEffect(token, isOnline) {
        if (isOnline && !token.isNullOrBlank()) {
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
                    if (memberUsername.isNotBlank()) BiometricPinVault.clear(context, memberUsername)
                    sessionPrefs.edit().remove("session_token").apply()
                    token = null
                }
            } finally {
                loading = false
                startupSplashVisible = false
            }
        }
    }

    MaterialTheme(colorScheme = lightColorScheme(primary = Blue, secondary = Color(0xFF17A2B8), background = Page, surface = Color.White)) {
        if (!isOnline) {
            OfflineScreen(onRetry = { isOnline = hasValidatedInternet(context) })
        } else if (token.isNullOrBlank()) {
            AuthScreen(
                onOtpAuthenticated = { newToken ->
                    sessionPrefs.edit().putString("session_token", newToken).apply()
                    token = newToken
                    NcPulsaMessagingService.showNotification(context, "Login berhasil", "Anda berhasil masuk ke akun NcPulsa.", null)
                },
                onWhatsAppCs = openWhatsAppCs,
                loading = loading,
                error = error,
                onClearError = { error = "" }
            )
        } else {
            Scaffold(
                containerColor = Page,
                // Tab Riwayat, Akun, Deposit, dan Referral sudah memiliki header masing-masing.
                // Jangan tampilkan header Scaffold tambahan agar tidak dobel.
                topBar = {},
                bottomBar = {
                    // Navigasi bawah bergaya gradasi NcPulsa. Semua aksi tetap memakai route lama.
                    if (!isReceiptPreview && selectedTab != 1 && selectedTab != 2 && selectedTab != 5 && selectedTab != 6 && selectedTab != 8 && selectedTab != 9 && !(selectedTab == 0 && isCategoryScreen) && !isIdentityVerificationOpen) {
                        Box(Modifier.fillMaxWidth().height(70.dp)) {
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
                                                Box(Modifier.width(30.dp).height(3.dp).background(Color.White, RoundedCornerShape(8.dp)))
                                            }
                                        }
                                    }
                                    NavEntry(Icons.Default.Home, "Home", 0) {
                                        rootPageBack = false
                                        if (selectedTab == 0) homeNavigationRequest++
                                        selectedTab = 0
                                    }
                                    NavEntry(Icons.Default.History, "Riwayat", 1) { rootPageBack = false; selectedTab = 1 }
                                    Spacer(Modifier.weight(1f))
                                    NavEntry(Icons.Default.Chat, "Hubungi", 7) { rootPageBack = false; selectedTab = 7 }
                                    NavEntry(Icons.Default.Person, "Profile", 4) { rootPageBack = false; selectedTab = 4 }
                                }
                            }
                            Box(Modifier.align(Alignment.TopCenter).offset(y = (-26).dp).size(72.dp), contentAlignment = Alignment.Center) {
                                Surface(
                                    onClick = { rootPageBack = false; selectedTab = 2 },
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
                Column(Modifier.fillMaxSize()) {
                    Box(Modifier.weight(1f).fillMaxWidth()) {
                        HomeScreen(token!!, memberName, memberUsername, balance, loading, error, Modifier.then(if (selectedTab == 0) Modifier else Modifier.size(0.dp)).padding(padding), homeNavigationRequest = homeNavigationRequest, onCategoryScreenChange = { isCategoryScreen = it }, onDeposit = { rootPageBack = false; selectedTab = 5 }, onOpenHistory = { rootPageBack = false; selectedTab = 1 }, onRefresh = {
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
                        if (selectedTab != 0) {
                        AnimatedContent(
                            targetState = selectedTab,
                            transitionSpec = {
                                if (rootPageBack) {
                                    slideInHorizontally(animationSpec = tween(140)) { -it } togetherWith
                                        slideOutHorizontally(animationSpec = tween(140)) { it }
                                } else {
                                    slideInHorizontally(animationSpec = tween(140)) { it } togetherWith
                                        slideOutHorizontally(animationSpec = tween(140)) { -it }
                                }
                            },
                            // v0.5.99: responsive horizontal navigation transition
                            label = "member-root-page-transition"
                        ) { page ->
                        when (page) {
                    1 -> TransactionsScreen(token!!, shopName, Modifier.padding(padding), onReceiptPreviewChange = { isReceiptPreview = it }, onBack = { rootPageBack = true; selectedTab = 0 })
                    2 -> ReferralScreen(token = token!!, modifier = Modifier.padding(padding), onBack = { rootPageBack = true; selectedTab = 0 })
                    4 -> ProfileScreen(token!!, memberUsername, shopName, Modifier.padding(padding), onShopNameChange = { newName ->
                        shopName = newName
                        prefs.edit().putString("shop_name_" + memberUsername.lowercase(), newName).apply()
                    }, onOpenTerms = {
                        rootPageBack = false
                        selectedTab = 8
                    }, onOpenPrivacy = {
                        rootPageBack = false
                        selectedTab = 9
                    }, onLogout = {
                        val activeSession = token
                        val fcmToken = prefs.getString("fcm_token", null)
                        scope.launch {
                            try {
                                // Cabut token di server selagi sesi member masih berlaku.
                                // Jika gagal, pertahankan sesi agar pengguna dapat mencoba lagi.
                                if (!activeSession.isNullOrBlank()) {
                                    if (fcmToken.isNullOrBlank()) {
                                        throw IllegalStateException("Token perangkat belum siap dicabut.")
                                    }
                                    NcPulsaApi.unregisterFcmToken(fcmToken, activeSession)
                                }
                                BiometricPinVault.clear(context, memberUsername)
                                sessionPrefs.edit().remove("session_token").apply()
                                prefs.edit().remove("fcm_token").apply()
                                token = null
                                selectedTab = 0
                            } catch (_: Exception) {
                                Toast.makeText(
                                    context,
                                    "Belum dapat keluar. Periksa koneksi internet lalu coba lagi agar token notifikasi akun ini dicabut.",
                                    Toast.LENGTH_LONG
                                ).show()
                            }
                        }
                    }, onIdentityVerificationVisibilityChange = { isIdentityVerificationOpen = it })
                    8 -> TermsConditionsScreen(
                        modifier = Modifier.padding(padding),
                        onBack = { rootPageBack = true; selectedTab = 4 }
                    )
                    9 -> PrivacyPolicyWebViewScreen(
                        modifier = Modifier.padding(padding),
                        onBack = { rootPageBack = true; selectedTab = 4 }
                    )
                    5 -> WalletHistoryScreen(token!!, balance, Modifier.padding(padding), onBack = { rootPageBack = true; selectedTab = 0 })
                    6 -> SupportChatScreen(token!!, Modifier.padding(padding), onBack = { rootPageBack = true; selectedTab = 0 }, initialTicketId = supportTicketId)
                    7 -> ContactSupportScreen(
                        modifier = Modifier.padding(padding),
                        onWhatsApp = openWhatsAppCs,
                        onLiveChat = { rootPageBack = false; selectedTab = 6 },
                        onBack = { rootPageBack = true; selectedTab = 0 }
                    )
                        }
                        }
                        }
                    }
                }
            }
            if (showNotificationPermissionDialog) {
                AlertDialog(
                    onDismissRequest = {
                        showNotificationPermissionDialog = false
                        prefs.edit().putBoolean("notification_permission_prompted", true).apply()
                    },
                    title = { Text("Aktifkan Notifikasi NcPulsa", fontWeight = FontWeight.Bold) },
                    text = { Text("Izinkan notifikasi agar status transaksi, pembayaran, dan informasi akun dapat diterima tepat waktu.") },
                    confirmButton = {
                        TextButton(onClick = {
                            showNotificationPermissionDialog = false
                            prefs.edit().putBoolean("notification_permission_prompted", true).apply()
                            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                                notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
                            }
                        }) { Text("Aktifkan") }
                    },
                    dismissButton = {
                        TextButton(onClick = {
                            showNotificationPermissionDialog = false
                            prefs.edit().putBoolean("notification_permission_prompted", true).apply()
                        }) { Text("Nanti") }
                    }
                )
            }
            if (showNotificationSettingsDialog) {
                AlertDialog(
                    onDismissRequest = { showNotificationSettingsDialog = false },
                    title = { Text("Izin Notifikasi Belum Aktif", fontWeight = FontWeight.Bold) },
                    text = { Text("Anda dapat mengaktifkan notifikasi NcPulsa melalui Pengaturan aplikasi kapan saja.") },
                    confirmButton = {
                        TextButton(onClick = {
                            showNotificationSettingsDialog = false
                            val settingsIntent = Intent(
                                Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                                Uri.fromParts("package", context.packageName, null)
                            )
                            context.startActivity(settingsIntent)
                        }) { Text("Buka Pengaturan") }
                    },
                    dismissButton = {
                        TextButton(onClick = { showNotificationSettingsDialog = false }) { Text("Nanti") }
                    }
                )
            }
            if (showExitDialog) {
                androidx.compose.ui.window.Dialog(
                    onDismissRequest = { showExitDialog = false }
                ) {
                    Surface(
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(24.dp),
                        color = Color.White,
                        shadowElevation = 18.dp
                    ) {
                        Column(
                            modifier = Modifier.fillMaxWidth().padding(horizontal = 24.dp, vertical = 26.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(13.dp)
                        ) {
                            Box(
                                modifier = Modifier.size(66.dp)
                                    .background(Color(0xFFE7F7F9), RoundedCornerShape(50)),
                                contentAlignment = Alignment.Center
                            ) {
                                Icon(
                                    Icons.Default.ExitToApp,
                                    contentDescription = null,
                                    tint = Color(0xFF17A2B8),
                                    modifier = Modifier.size(31.dp)
                                )
                            }
                            NcPopupHeader("Keluar dari NcPulsa?", light = true, titleColor = Color(0xFF17A2B8))
                            Text(
                                "Apakah Anda yakin ingin menutup aplikasi sekarang?",
                                color = Color(0xFF64748B),
                                fontSize = 13.sp,
                                lineHeight = 19.sp,
                                textAlign = TextAlign.Center
                            )
                            Spacer(Modifier.height(3.dp))
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(10.dp)
                            ) {
                                OutlinedButton(
                                    onClick = { showExitDialog = false },
                                    modifier = Modifier.weight(1f).height(48.dp),
                                    shape = RoundedCornerShape(12.dp),
                                    border = BorderStroke(1.dp, Color(0xFFD8E4E8))
                                ) {
                                    Text("Batal", color = Color(0xFF475569), fontWeight = FontWeight.Bold)
                                }
                                OutlinedButton(
                                    onClick = {
                                        showExitDialog = false
                                        (context as? Activity)?.finish()
                                    },
                                    modifier = Modifier.weight(1f).height(48.dp),
                                    shape = RoundedCornerShape(12.dp),
                                    border = BorderStroke(1.dp, Color(0xFF17A2B8)),
                                    colors = ButtonDefaults.outlinedButtonColors(
                                        containerColor = Color.White,
                                        contentColor = Color(0xFF17A2B8)
                                    )
                                ) {
                                    Text("Keluar", color = Color(0xFF17A2B8), fontWeight = FontWeight.Bold)
                                }
                            }
                        }
                    }
                }
            }
            if (showContactDialog) {
                NcAlertDialog(
                    onDismissRequest = { showContactDialog = false },
                    title = { NcPopupHeader("Hubungi Customer Service") },
                    text = {
                        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            Text("Pilih cara menghubungi tim NcPulsa.")
                            OutlinedButton(
                                onClick = {
                                    showContactDialog = false
                                    openWhatsAppCs()
                                },
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Icon(painterResource(R.drawable.ic_whatsapp_official), contentDescription = "WhatsApp", tint = Color.Unspecified, modifier = Modifier.size(20.dp))
                                Spacer(Modifier.width(8.dp))
                                Text("WhatsApp")
                            }
                            Button(
                                onClick = {
                                    showContactDialog = false
                                    rootPageBack = false
                                    selectedTab = 6
                                },
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Icon(Icons.Default.SupportAgent, contentDescription = null)
                                Spacer(Modifier.width(8.dp))
                                Text("Live Chat NcPulsa")
                            }
                        }
                    },
                    confirmButton = {},
                    dismissButton = { TextButton(onClick = { showContactDialog = false }) { Text("Tutup") } }
                )
            }
        }
        if (startupSplashVisible) {
            NcPulsaStartupScreen()
        }
    }
}

@Composable
private fun NcPulsaStartupScreen() {
    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(
                Brush.verticalGradient(
                    colors = listOf(
                        Color(0xFF063B4A),
                        Color(0xFF006C80),
                        Color(0xFF078DA0)
                    )
                )
            ),
        contentAlignment = Alignment.Center
    ) {
        // Seni background vektor: glow, gelombang cahaya, dan pola digital.
        Canvas(modifier = Modifier.fillMaxSize()) {
            val w = size.width
            val h = size.height
            val topRight = androidx.compose.ui.geometry.Offset(w * 0.96f, h * 0.16f)
            val bottomLeft = androidx.compose.ui.geometry.Offset(w * 0.04f, h * 0.86f)
            drawCircle(
                brush = Brush.radialGradient(
                    colors = listOf(Color(0xFF36D5E5).copy(alpha = 0.22f), Color.Transparent),
                    center = topRight,
                    radius = size.minDimension * 0.72f
                ),
                radius = size.minDimension * 0.72f,
                center = topRight
            )
            drawCircle(
                brush = Brush.radialGradient(
                    colors = listOf(Color(0xFF17A2B8).copy(alpha = 0.34f), Color.Transparent),
                    center = bottomLeft,
                    radius = size.minDimension * 0.62f
                ),
                radius = size.minDimension * 0.62f,
                center = bottomLeft
            )
            val ringColor = Color.White.copy(alpha = 0.17f)
            drawCircle(ringColor, radius = size.minDimension * 0.46f, center = topRight, style = Stroke(width = 1.5.dp.toPx()))
            drawCircle(ringColor.copy(alpha = 0.65f), radius = size.minDimension * 0.35f, center = topRight, style = Stroke(width = 1.dp.toPx()))
            drawCircle(Color.White.copy(alpha = 0.085f), radius = size.minDimension * 0.36f, center = bottomLeft)
            val waveOne = Path().apply {
                moveTo(-w * 0.12f, h * 0.31f)
                cubicTo(w * 0.28f, h * 0.17f, w * 0.62f, h * 0.48f, w * 1.12f, h * 0.29f)
            }
            val waveTwo = Path().apply {
                moveTo(-w * 0.10f, h * 0.35f)
                cubicTo(w * 0.30f, h * 0.21f, w * 0.65f, h * 0.52f, w * 1.10f, h * 0.33f)
            }
            val waveThree = Path().apply {
                moveTo(-w * 0.12f, h * 0.73f)
                cubicTo(w * 0.30f, h * 0.91f, w * 0.68f, h * 0.61f, w * 1.12f, h * 0.80f)
            }
            drawPath(waveOne, Color.White.copy(alpha = 0.10f), style = Stroke(width = 1.4.dp.toPx()))
            drawPath(waveTwo, Color(0xFF8DEAF0).copy(alpha = 0.16f), style = Stroke(width = 1.dp.toPx()))
            drawPath(waveThree, Color.White.copy(alpha = 0.13f), style = Stroke(width = 1.2.dp.toPx()))
            // Titik-titik kecil memberi nuansa teknologi tanpa membuat layar ramai.
            val dotColor = Color.White.copy(alpha = 0.34f)
            listOf(
                androidx.compose.ui.geometry.Offset(w * 0.15f, h * 0.22f),
                androidx.compose.ui.geometry.Offset(w * 0.23f, h * 0.18f),
                androidx.compose.ui.geometry.Offset(w * 0.82f, h * 0.39f),
                androidx.compose.ui.geometry.Offset(w * 0.90f, h * 0.43f),
                androidx.compose.ui.geometry.Offset(w * 0.18f, h * 0.69f),
                androidx.compose.ui.geometry.Offset(w * 0.27f, h * 0.74f),
                androidx.compose.ui.geometry.Offset(w * 0.77f, h * 0.84f)
            ).forEach { drawCircle(dotColor, radius = 2.dp.toPx(), center = it) }
        }
        Column(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 28.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center
        ) {
            Image(
                painter = painterResource(id = R.drawable.ic_ncpulsa_logo),
                contentDescription = "Logo NcPulsa",
                modifier = Modifier.size(112.dp),
                contentScale = ContentScale.Fit
            )
            Spacer(Modifier.height(25.dp))
            Text(
                text = "NcPulsa",
                color = Color.White,
                fontSize = 35.sp,
                fontWeight = FontWeight.ExtraBold,
                letterSpacing = 0.7.sp
            )
            Spacer(Modifier.height(7.dp))
            Text(
                text = "Isi Pulsa • Bayar Tagihan",
                color = Color.White.copy(alpha = 0.86f),
                fontSize = 13.sp,
                fontWeight = FontWeight.Medium,
                letterSpacing = 0.25.sp
            )
            Spacer(Modifier.height(27.dp))
            Surface(
                shape = RoundedCornerShape(50.dp),
                color = Color.White.copy(alpha = 0.10f),
                border = BorderStroke(1.dp, Color.White.copy(alpha = 0.14f))
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 15.dp, vertical = 9.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Icon(Icons.Default.Shield, contentDescription = null, tint = Color.White.copy(alpha = 0.9f), modifier = Modifier.size(14.dp))
                    Text(
                        "TRANSAKSI DIGITAL MUDAH & AMAN",
                        color = Color.White.copy(alpha = 0.9f),
                        fontSize = 9.sp,
                        fontWeight = FontWeight.SemiBold,
                        letterSpacing = 0.65.sp
                    )
                }
            }
            Spacer(Modifier.height(42.dp))
            CircularProgressIndicator(
                modifier = Modifier.size(25.dp),
                color = Color.White,
                strokeWidth = 2.3.dp
            )
            Spacer(Modifier.height(12.dp))
            Text(
                "Menyiapkan aplikasi...",
                color = Color.White.copy(alpha = 0.72f),
                fontSize = 11.sp,
                fontWeight = FontWeight.Medium
            )
        }
    }
}

@Composable
private fun AuthScreen(
    onOtpAuthenticated: (String) -> Unit,
    onWhatsAppCs: () -> Unit,
    loading: Boolean,
    error: String,
    onClearError: () -> Unit
) {
    val context = LocalContext.current
    val authScope = rememberCoroutineScope()
    var authOtpChallengeId by remember { mutableStateOf("") }
    var authOtpFlow by remember { mutableStateOf("") }
    var authOtpChannel by remember { mutableStateOf("email") }
    var authOtpWhatsappAvailable by remember { mutableStateOf(false) }
    var authOtpEmailAvailable by remember { mutableStateOf(true) }
    var authOtpBusy by remember { mutableStateOf(false) }
    var authOtpMessage by remember { mutableStateOf("") }
    var authOtpCode by remember { mutableStateOf("") }
    var authOtpResendSeconds by remember { mutableIntStateOf(0) }
    LaunchedEffect(authOtpChallengeId) { authOtpResendSeconds = if (authOtpChallengeId.isNotBlank()) 60 else 0 }
    LaunchedEffect(authOtpResendSeconds) { if (authOtpResendSeconds > 0) { delay(1000); authOtpResendSeconds -= 1 } }
    var googleFirebaseToken by remember { mutableStateOf("") }
    suspend fun refreshAuthOtpAvailability(phoneValue: String, emailValue: String, usernameValue: String, passwordValue: String) {
        val options = when (authOtpFlow) {
            "register" -> NcPulsaApi.authOtpOptionsForRegister(phoneValue.trim(), emailValue.trim())
            "google_login" -> NcPulsaApi.authOtpOptionsForGoogle(googleFirebaseToken)
            else -> NcPulsaApi.authOtpOptionsForLogin(usernameValue.trim(), passwordValue)
        }
        authOtpWhatsappAvailable = options.optBoolean("whatsapp_enabled", false)
        authOtpEmailAvailable = options.optBoolean("email_enabled", false)
        if (!authOtpWhatsappAvailable && authOtpChannel == "whatsapp" && authOtpEmailAvailable) authOtpChannel = "email"
    }
    var googleError by remember { mutableStateOf("") }
    var googleAccountEmail by remember { mutableStateOf("") }
    var showUnregisteredAccount by remember { mutableStateOf(false) }
    var registerMode by remember { mutableStateOf(false) }
    var termsAccepted by remember { mutableStateOf(false) }
    LaunchedEffect(error) {
        if (!registerMode && error.contains("Akun Google ini belum terdaftar sebagai member NcPulsa", ignoreCase = true)) {
            showUnregisteredAccount = true
            onClearError()
        } else if (!registerMode && error.contains("nomor hp wajib", ignoreCase = true)) {
            registerMode = true
            termsAccepted = false
            onClearError()
        }
    }
    var phone by remember { mutableStateOf("") }
    var name by remember { mutableStateOf("") }
    var email by remember { mutableStateOf("") }
    val googleWebClientId = remember {
        val resourceId = context.resources.getIdentifier("default_web_client_id", "string", context.packageName)
        if (resourceId != 0) context.getString(resourceId) else ""
    }
    val googleSignInLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        // Always surface the activity result. Previously RESULT_CANCELED (including
        // OAuth configuration errors) was silently ignored, making account selection
        // appear to do nothing.
        try {
            val account = GoogleSignIn.getSignedInAccountFromIntent(result.data)
                .getResult(ApiException::class.java)
            val idToken = account.idToken
            if (idToken.isNullOrBlank()) {
                googleError = "Google berhasil dipilih, tetapi ID token kosong. Periksa OAuth Web Client ID Firebase."
            } else {
                googleError = ""
                FirebaseAuth.getInstance().signInWithCredential(
                    GoogleAuthProvider.getCredential(idToken, null)
                ).addOnCompleteListener { authTask ->
                    if (authTask.isSuccessful) {
                        FirebaseAuth.getInstance().currentUser?.getIdToken(true)
                            ?.addOnSuccessListener { tokenResult ->
                                val firebaseToken = tokenResult.token
                                if (!firebaseToken.isNullOrBlank()) {
                                    googleAccountEmail = account.email?.trim().orEmpty()
                                    googleFirebaseToken = firebaseToken
                                    authScope.launch {
                                        authOtpBusy = true
                                        googleError = ""
                                        try {
                                            val options = NcPulsaApi.authOtpOptionsForGoogle(firebaseToken)
                                            authOtpFlow = "google_login"
                                            authOtpEmailAvailable = options.optBoolean("email_enabled", false)
                                            authOtpWhatsappAvailable = options.optBoolean("whatsapp_enabled", false)
                                            if (!authOtpEmailAvailable && !authOtpWhatsappAvailable) throw IllegalStateException("Belum ada saluran OTP yang tersedia untuk akun Google ini.")
                                            authOtpChannel = if (authOtpWhatsappAvailable) "whatsapp" else "email"
                                            val challenge = NcPulsaApi.requestGoogleLoginOtp(firebaseToken, authOtpChannel)
                                            authOtpChallengeId = challenge.getString("challenge_id")
                                            authOtpFlow = "google_login"
                                            authOtpCode = ""
                                            authOtpMessage = challenge.optString("message", "Kode OTP telah dikirim.")
                                        } catch (e: Exception) {
                                            val message = e.message ?: "Gagal mengirim kode OTP Google."
                                            if (message.contains("belum terdaftar", ignoreCase = true)) {
                                                showUnregisteredAccount = true
                                                googleError = ""
                                            } else {
                                                googleError = message
                                                if (message.contains("WhatsApp", ignoreCase = true) || message.contains("saluran OTP", ignoreCase = true)) {
                                                    try { refreshAuthOtpAvailability(phone, email, "", "") } catch (_: Exception) { authOtpWhatsappAvailable = false }
                                                }
                                            }
                                        } finally { authOtpBusy = false }
                                    }
                                } else googleError = "Token autentikasi Firebase kosong."
                            }
                            ?.addOnFailureListener { taskError ->
                                googleError = "Gagal mengambil token Firebase: ${taskError.localizedMessage ?: "coba lagi"}"
                            }
                    } else {
                        googleError = "Verifikasi Firebase gagal: ${authTask.exception?.localizedMessage ?: "coba lagi"}"
                    }
                }
            }
        } catch (e: ApiException) {
            googleError = when (e.statusCode) {
                12501 -> "Proses Google Sign-In dibatalkan atau tidak selesai. Silakan coba lagi."
                10 -> "Konfigurasi OAuth salah (DEVELOPER_ERROR). Periksa SHA-1/SHA-256 dan OAuth Client ID Firebase untuk APK yang terpasang."
                7 -> "Tidak dapat terhubung ke layanan Google. Periksa internet lalu coba lagi."
                else -> "Login Google gagal. Kode: ${e.statusCode} (${e.statusMessage ?: "tanpa keterangan"})."
            }
        } catch (e: Exception) {
            googleError = "Tidak dapat memproses akun Google: ${e.localizedMessage ?: "coba lagi"}"
        }
        if (result.resultCode != Activity.RESULT_OK && googleError.isBlank()) {
            googleError = "Google Sign-In tidak selesai (resultCode ${result.resultCode}). Coba pilih akun lagi."
        }
    }
    var showAuthTerms by remember { mutableStateOf(false) }
    var forgotMode by remember { mutableStateOf(false) }
    var resetStep by remember { mutableStateOf(false) }
    var username by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var showPassword by remember { mutableStateOf(false) }
    var referralCode by remember { mutableStateOf("") }
    var otp by remember { mutableStateOf("") }
    var newPassword by remember { mutableStateOf("") }
    var recoveryBusy by remember { mutableStateOf(false) }
    var recoveryMessage by remember { mutableStateOf("") }
    val recoveryScope = rememberCoroutineScope()

    if (showAuthTerms) {
        TermsConditionsScreen(onBack = { showAuthTerms = false })
        return
    }

    if (showUnregisteredAccount) {
        Box(
            modifier = Modifier.fillMaxSize().background(Color.White).verticalScroll(rememberScrollState()).padding(horizontal = 24.dp, vertical = 28.dp),
            contentAlignment = Alignment.Center
        ) {
            Column(
                modifier = Modifier.fillMaxWidth(),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(16.dp)
            ) {
                AppMark()
                Text("NcPulsa", color = Navy, fontSize = 26.sp, fontWeight = FontWeight.ExtraBold)
                Surface(
                    shape = RoundedCornerShape(50.dp),
                    color = Color(0xFFE2F5F7),
                    modifier = Modifier.size(104.dp)
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        Icon(Icons.Default.AccountCircle, contentDescription = null, tint = Color(0xFF17A2B8), modifier = Modifier.size(58.dp))
                    }
                }
                Text("Akun Belum Terdaftar", color = Navy, fontSize = 21.sp, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center)
                Text(
                    "Email Google ini belum terhubung dengan akun member NcPulsa.",
                    color = Color(0xFF64748B), fontSize = 14.sp, textAlign = TextAlign.Center
                )
                Card(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(16.dp),
                    colors = CardDefaults.cardColors(containerColor = Color.White)
                ) {
                    Column(Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text("Apa yang harus dilakukan?", color = Navy, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                        Text(
                            "Silakan buat akun melalui formulir pendaftaran manual. Isi nama, nomor HP, email, username, dan password. Login Google hanya untuk akun NcPulsa yang sudah terdaftar.",
                            color = Color(0xFF64748B), fontSize = 13.sp
                        )
                    }
                }
                Button(
                    onClick = {
                        showUnregisteredAccount = false
                        registerMode = true
                        termsAccepted = false
                        email = googleAccountEmail
                        username = ""
                        password = ""
                        googleError = ""
                    },
                    modifier = Modifier.fillMaxWidth().height(50.dp),
                    shape = RoundedCornerShape(12.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF17A2B8))
                ) { Text("Daftar Sekarang", fontWeight = FontWeight.Bold) }
                OutlinedButton(
                    onClick = {
                        showUnregisteredAccount = false
                        registerMode = false
                        googleError = ""
                        googleAccountEmail = ""
                        onClearError()
                    },
                    modifier = Modifier.fillMaxWidth().height(50.dp),
                    shape = RoundedCornerShape(12.dp),
                    border = BorderStroke(1.dp, Color(0xFF17A2B8))
                ) { Text("Kembali ke Login", color = Color(0xFF12869A), fontWeight = FontWeight.SemiBold) }
                Text("Pendaftaran aman • NcPulsa Member", color = Color(0xFF64748B), fontSize = 11.sp)
            }
        }
        return
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Color(0xFFF5FBFC))
    ) {
        // Ilustrasi dekoratif native: ornamen gelombang, lingkaran, dan pola digital.
        // Digambar langsung oleh Compose agar ringan dan tidak bergantung pada file gambar.
        Canvas(modifier = Modifier.fillMaxSize()) {
            val w = size.width
            val h = size.height
            val teal = Color(0xFF17A2B8)
            val glowTop = androidx.compose.ui.geometry.Offset(w * 0.94f, h * 0.08f)
            val glowBottom = androidx.compose.ui.geometry.Offset(w * 0.04f, h * 0.78f)
            drawCircle(
                brush = Brush.radialGradient(
                    colors = listOf(Color(0xFF63D7E3).copy(alpha = 0.30f), Color.Transparent),
                    center = glowTop,
                    radius = size.minDimension * 0.78f
                ),
                radius = size.minDimension * 0.78f,
                center = glowTop
            )
            drawCircle(
                brush = Brush.radialGradient(
                    colors = listOf(Color(0xFF17A2B8).copy(alpha = 0.16f), Color.Transparent),
                    center = glowBottom,
                    radius = size.minDimension * 0.72f
                ),
                radius = size.minDimension * 0.72f,
                center = glowBottom
            )
            drawCircle(teal.copy(alpha = 0.07f), radius = size.minDimension * 0.30f, center = glowTop)
            drawCircle(teal.copy(alpha = 0.16f), radius = size.minDimension * 0.30f, center = glowTop, style = Stroke(width = 1.4.dp.toPx()))
            drawCircle(teal.copy(alpha = 0.11f), radius = size.minDimension * 0.22f, center = glowTop, style = Stroke(width = 1.dp.toPx()))
            val waveA = Path().apply {
                moveTo(-w * 0.12f, h * 0.20f)
                cubicTo(w * 0.28f, h * 0.10f, w * 0.65f, h * 0.31f, w * 1.12f, h * 0.16f)
            }
            val waveB = Path().apply {
                moveTo(-w * 0.10f, h * 0.24f)
                cubicTo(w * 0.30f, h * 0.14f, w * 0.68f, h * 0.35f, w * 1.10f, h * 0.20f)
            }
            val waveC = Path().apply {
                moveTo(-w * 0.15f, h * 0.86f)
                cubicTo(w * 0.25f, h * 0.70f, w * 0.70f, h * 0.98f, w * 1.15f, h * 0.79f)
            }
            drawPath(waveA, teal.copy(alpha = 0.17f), style = Stroke(width = 1.8.dp.toPx()))
            drawPath(waveB, teal.copy(alpha = 0.10f), style = Stroke(width = 1.2.dp.toPx()))
            drawPath(waveC, teal.copy(alpha = 0.12f), style = Stroke(width = 1.5.dp.toPx()))
            val dot = teal.copy(alpha = 0.22f)
            for (row in 0..3) {
                for (col in 0..4) {
                    drawCircle(dot, radius = 1.7.dp.toPx(), center = androidx.compose.ui.geometry.Offset(w * (0.72f + col * 0.045f), h * (0.34f + row * 0.018f)))
                }
            }
            drawCircle(Color(0xFF17A2B8).copy(alpha = 0.08f), radius = 22.dp.toPx(), center = androidx.compose.ui.geometry.Offset(w * 0.10f, h * 0.39f))
            drawCircle(Color(0xFF17A2B8).copy(alpha = 0.14f), radius = 22.dp.toPx(), center = androidx.compose.ui.geometry.Offset(w * 0.10f, h * 0.39f), style = Stroke(width = 1.dp.toPx()))
        }
        Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).imePadding().padding(horizontal = 24.dp, vertical = 20.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Top
    ) {
        if (!registerMode) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.End,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Surface(
                    shape = RoundedCornerShape(50.dp),
                    color = Color.White.copy(alpha = 0.94f),
                    border = BorderStroke(1.dp, Color(0xFF17A2B8).copy(alpha = 0.35f))
                ) {
                    IconButton(onClick = onWhatsAppCs, enabled = !loading) {
                        Icon(
                            painter = painterResource(R.drawable.ic_whatsapp_official),
                            contentDescription = "Hubungi WhatsApp CS",
                            tint = Color.Unspecified,
                            modifier = Modifier.size(24.dp)
                        )
                    }
                }
            }
        }
        AppMark()
        Spacer(Modifier.height(12.dp))
        Text("NcPulsa", color = Navy, fontSize = 30.sp, fontWeight = FontWeight.ExtraBold)
        Text("Semua transaksi digital, lebih mudah.", color = Color(0xFF17445A), fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
        Spacer(Modifier.height(28.dp))
        Card(shape = RoundedCornerShape(22.dp), colors = CardDefaults.cardColors(containerColor = Color.White.copy(alpha = 0.94f)), modifier = Modifier.fillMaxWidth()) {
            Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                if (forgotMode) {
                    Text(if (resetStep) "Buat password baru" else "Lupa password?", fontSize = 21.sp, fontWeight = FontWeight.Bold, color = Navy)
                    Text(if (resetStep) "Masukkan kode 6 digit yang dikirim ke email Anda." else "Kami akan mengirim kode pemulihan ke email yang terdaftar.", color = Color.Gray, fontSize = 13.sp)
                    OutlinedTextField(email, { email = it.trim() }, label = { Text("Email terdaftar") }, modifier = Modifier.fillMaxWidth(), singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email))
                    if (resetStep) {
                        OutlinedTextField(otp, { otp = it.filter(Char::isDigit).take(6) }, label = { Text("Kode OTP 6 digit") }, modifier = Modifier.fillMaxWidth(), singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number))
                        OutlinedTextField(newPassword, { newPassword = it }, label = { Text("Password baru (min. 8 karakter)") }, visualTransformation = PasswordVisualTransformation(), modifier = Modifier.fillMaxWidth(), singleLine = true)
                        Button(onClick = {
                            recoveryScope.launch {
                                recoveryBusy = true; recoveryMessage = ""
                                try {
                                    val result = NcPulsaApi.resetPassword(email.trim(), otp, newPassword)
                                    recoveryMessage = result.optString("message", "Password berhasil diperbarui.")
                                    forgotMode = false; resetStep = false; registerMode = false; password = ""; username = email.trim()
                                } catch (e: Exception) { recoveryMessage = e.message ?: "Gagal memperbarui password." }
                                finally { recoveryBusy = false }
                            }
                        }, enabled = !recoveryBusy && email.contains("@") && otp.length == 6 && newPassword.length >= 8, modifier = Modifier.fillMaxWidth().height(50.dp)) {
                            if (recoveryBusy) CircularProgressIndicator(Modifier.size(20.dp), color = Color.White, strokeWidth = 2.dp) else Text("Simpan password baru")
                        }
                        TextButton(enabled = !recoveryBusy, onClick = {
                            recoveryScope.launch {
                                recoveryBusy = true; recoveryMessage = ""
                                try { NcPulsaApi.requestPasswordReset(email.trim()); recoveryMessage = "Jika email terdaftar, kode pemulihan akan dikirim." }
                                catch (e: Exception) { recoveryMessage = e.message ?: "Gagal mengirim kode." }
                                finally { recoveryBusy = false }
                            }
                        }) { Text("Kirim ulang kode OTP") }
                    } else {
                        Button(onClick = {
                            recoveryScope.launch {
                                recoveryBusy = true; recoveryMessage = ""
                                try { NcPulsaApi.requestPasswordReset(email.trim()); resetStep = true; recoveryMessage = "Jika email terdaftar, kode pemulihan akan dikirim." }
                                catch (e: Exception) { recoveryMessage = e.message ?: "Gagal mengirim kode." }
                                finally { recoveryBusy = false }
                            }
                        }, enabled = !recoveryBusy && email.contains("@"), modifier = Modifier.fillMaxWidth().height(50.dp)) {
                            if (recoveryBusy) CircularProgressIndicator(Modifier.size(20.dp), color = Color.White, strokeWidth = 2.dp) else Text("Kirim kode ke email")
                        }
                    }
                    if (recoveryMessage.isNotBlank()) Text(recoveryMessage, color = if (recoveryMessage.contains("berhasil") || recoveryMessage.contains("Jika email")) Color(0xFF15803D) else Color(0xFFB42318), fontSize = 12.sp)
                    TextButton(onClick = { forgotMode = false; resetStep = false; recoveryMessage = "" }) { Text("Kembali ke halaman masuk") }
                } else {
                    Text(if (registerMode) "Buat akun Member" else "Selamat datang di NcPulsa", fontSize = 18.sp, fontWeight = FontWeight.Bold, color = Navy, maxLines = 1, softWrap = false)
                    Text(if (registerMode) "Daftar untuk mulai menggunakan NcPulsa." else "Masuk ke akun NcPulsa Anda.", color = Color.Gray, fontSize = 13.sp)
                    if (registerMode) {
                        OutlinedTextField(name, { name = it }, label = { Text("Nama lengkap") }, modifier = Modifier.fillMaxWidth(), singleLine = true)
                        OutlinedTextField(phone, { phone = it.filter { ch -> ch.isDigit() || ch == '+' || ch == ' ' || ch == '-' }.take(20) }, label = { Text("Nomor HP") }, supportingText = { Text("Gunakan nomor HP Indonesia yang masih aktif.") }, modifier = Modifier.fillMaxWidth(), singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone))
                        OutlinedTextField(email, { email = it.trim() }, label = { Text("Email") }, supportingText = { Text("Wajib diisi untuk menerima kode OTP dan pemulihan akun.") }, modifier = Modifier.fillMaxWidth(), singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email))
                        OutlinedTextField(referralCode, { referralCode = it.filter(Char::isDigit).take(6) }, label = { Text("Kode referral (opsional)", maxLines = 1, softWrap = false) }, supportingText = { Text("Masukkan 6 angka kode dari pengundang") }, modifier = Modifier.fillMaxWidth(), singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number))
                    }
                    OutlinedTextField(username, { username = it }, label = { Text(if (registerMode) "Username" else "Username / HP / Email", maxLines = 1, softWrap = false) }, modifier = Modifier.fillMaxWidth(), singleLine = true)
                    OutlinedTextField(
                        value = password,
                        onValueChange = { password = it },
                        label = { Text("Password") },
                        visualTransformation = if (showPassword) VisualTransformation.None else PasswordVisualTransformation(),
                        trailingIcon = {
                            IconButton(onClick = { showPassword = !showPassword }) {
                                Icon(
                                    imageVector = if (showPassword) Icons.Default.VisibilityOff else Icons.Default.Visibility,
                                    contentDescription = if (showPassword) "Sembunyikan password" else "Tampilkan password"
                                )
                            }
                        },
                        modifier = Modifier.fillMaxWidth(),
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password)
                    )
                    if (registerMode) {
                        Row(Modifier.fillMaxWidth().clickable { termsAccepted = !termsAccepted }, verticalAlignment = Alignment.CenterVertically) {
                            Checkbox(checked = termsAccepted, onCheckedChange = { termsAccepted = it })
                            Text("Saya menyetujui", color = Navy, fontSize = 12.sp)
                            TextButton(onClick = { showAuthTerms = true }) { Text("Syarat dan Ketentuan", fontSize = 12.sp) }
                        }
                    }
                    if (error.isNotBlank()) Text(error, color = Color(0xFFB42318), fontSize = 12.sp)
                    Button(
                        onClick = {
                            authScope.launch {
                                authOtpBusy = true
                                authOtpMessage = ""
                                try {
                                    val flow = if (registerMode) "register" else "login"
                                    authOtpFlow = flow
                                    val options = if (registerMode) NcPulsaApi.authOtpOptionsForRegister(phone.trim(), email.trim())
                                        else NcPulsaApi.authOtpOptionsForLogin(username.trim(), password)
                                    authOtpWhatsappAvailable = options.optBoolean("whatsapp_enabled", false)
                                    authOtpEmailAvailable = options.optBoolean("email_enabled", false)
                                    if (!registerMode && options.optBoolean("demo_login", false)) {
                                        val demoLogin = NcPulsaApi.requestLoginOtp(username.trim(), password, "email")
                                        val demoToken = demoLogin.optString("token").trim()
                                        if (demoToken.isBlank()) throw IllegalStateException("Login akun demo gagal. Silakan coba lagi.")
                                        authOtpChallengeId = ""; authOtpCode = ""; authOtpMessage = ""
                                        onOtpAuthenticated(demoToken)
                                    } else {
                                        if (!authOtpWhatsappAvailable && !authOtpEmailAvailable) throw IllegalStateException("Belum ada saluran OTP yang tersedia untuk akun ini.")
                                        authOtpChannel = if (authOtpWhatsappAvailable) "whatsapp" else "email"
                                        val challenge = if (registerMode) NcPulsaApi.requestRegisterOtp(username.trim(), name.trim(), phone.trim(), email.trim(), password, referralCode.trim(), authOtpChannel)
                                            else NcPulsaApi.requestLoginOtp(username.trim(), password, authOtpChannel)
                                        authOtpChallengeId = challenge.getString("challenge_id")
                                        authOtpFlow = flow
                                        authOtpCode = ""
                                        authOtpMessage = challenge.optString("message", "Kode OTP telah dikirim.")
                                    }
                                } catch (e: Exception) {
                                    authOtpMessage = e.message ?: "Gagal meminta kode OTP."
                                    if (authOtpMessage.contains("WhatsApp", ignoreCase = true) || authOtpMessage.contains("saluran OTP", ignoreCase = true)) {
                                        try { refreshAuthOtpAvailability(phone, email, username, password) } catch (_: Exception) { authOtpWhatsappAvailable = false }
                                    }
                                } finally { authOtpBusy = false }
                            }
                        },
                        enabled = !loading && !authOtpBusy && username.isNotBlank() && password.isNotBlank() && (!registerMode || (name.isNotBlank() && phone.isNotBlank() && android.util.Patterns.EMAIL_ADDRESS.matcher(email.trim()).matches() && termsAccepted)),
                        modifier = Modifier.fillMaxWidth().height(50.dp)
                    ) {
                        if (loading || authOtpBusy) CircularProgressIndicator(Modifier.size(20.dp), color = Color.White, strokeWidth = 2.dp)
                        else Text(if (registerMode) "Daftar sekarang" else "Masuk")
                    }
                    if (!registerMode && !forgotMode) {
                        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                            HorizontalDivider(Modifier.weight(1f), color = Color(0xFFE2E8F0))
                            Text("  ATAU  ", color = Color(0xFF94A3B8), fontSize = 10.sp, fontWeight = FontWeight.SemiBold)
                            HorizontalDivider(Modifier.weight(1f), color = Color(0xFFE2E8F0))
                        }
                        OutlinedButton(
                            onClick = {
                                if (googleWebClientId.isBlank()) {
                                    googleError = "Google Login belum dikonfigurasi di Firebase Console (OAuth Web Client ID)."
                                } else {
                                    googleError = ""
                                    val options = GoogleSignInOptions.Builder(GoogleSignInOptions.DEFAULT_SIGN_IN)
                                        .requestEmail()
                                        .requestIdToken(googleWebClientId)
                                        .build()
                                    googleSignInLauncher.launch(GoogleSignIn.getClient(context, options).signInIntent)
                                }
                            },
                            enabled = !loading && !authOtpBusy,
                            modifier = Modifier.fillMaxWidth().height(50.dp),
                            shape = RoundedCornerShape(12.dp),
                            border = BorderStroke(1.dp, Color(0xFFD7E0EA))
                        ) {
                            Image(painter = painterResource(R.drawable.ic_google_logo), contentDescription = "Logo Google", modifier = Modifier.size(20.dp))
                            Spacer(Modifier.width(9.dp))
                            Text("Masuk dengan Google", color = Color(0xFF263445), fontWeight = FontWeight.SemiBold)
                        }
                        if (googleError.isNotBlank()) Text(googleError, color = Color(0xFFB42318), fontSize = 11.sp)
                    }
                    if (!registerMode) TextButton(onClick = { forgotMode = true; email = ""; recoveryMessage = "" }) { Text("Lupa password?") }
                    TextButton(
                        onClick = {
                            registerMode = !registerMode
                            termsAccepted = false
                            googleError = ""
                            onClearError()
                        }
                    ) {
                        Text(if (registerMode) "Sudah punya akun? Masuk" else "Belum punya akun? Daftar")
                    }
                }
            }
        }
        if (authOtpChallengeId.isNotBlank()) {
            Dialog(
                onDismissRequest = { if (!authOtpBusy) { authOtpChallengeId = ""; authOtpCode = ""; authOtpMessage = "" } },
                properties = DialogProperties(usePlatformDefaultWidth = false, dismissOnBackPress = !authOtpBusy, dismissOnClickOutside = !authOtpBusy)
            ) {
                Surface(
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 18.dp),
                    shape = RoundedCornerShape(24.dp),
                    color = Color.White,
                    shadowElevation = 18.dp
                ) {
                    Column(
                        modifier = Modifier.fillMaxWidth().padding(horizontal = 22.dp, vertical = 20.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(13.dp)
                    ) {
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                            IconButton(onClick = { authOtpChallengeId = ""; authOtpCode = ""; authOtpMessage = "" }, enabled = !authOtpBusy) {
                                Icon(Icons.Default.Close, contentDescription = "Tutup", tint = Color(0xFF64748B))
                            }
                        }
                        Box(
                            modifier = Modifier.size(68.dp).background(Color(0xFFE5F8FA), RoundedCornerShape(22.dp)),
                            contentAlignment = Alignment.Center
                        ) {
                            Icon(Icons.Default.MarkEmailRead, contentDescription = null, tint = Color(0xFF17A2B8), modifier = Modifier.size(34.dp))
                        }
                        NcPopupHeader("Verifikasi OTP")
                        Text(
                            "Masukkan kode 6 digit yang dikirim melalui ${if (authOtpChannel == "whatsapp") "WhatsApp" else "email"}.",
                            color = Color(0xFF64748B), fontSize = 13.sp, textAlign = TextAlign.Center, lineHeight = 19.sp
                        )
                        Text("Kode berlaku selama 10 menit.", color = Color(0xFF94A3B8), fontSize = 11.sp)
                        OutlinedTextField(
                            value = authOtpCode,
                            onValueChange = { authOtpCode = it.filter(Char::isDigit).take(6) },
                            label = { Text("Kode OTP 6 digit") },
                            placeholder = { Text("••••••") },
                            singleLine = true,
                            textStyle = LocalTextStyle.current.copy(textAlign = TextAlign.Center, fontSize = 22.sp, letterSpacing = 8.sp, fontWeight = FontWeight.Bold),
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                            modifier = Modifier.fillMaxWidth(),
                            shape = RoundedCornerShape(14.dp)
                        )
                        if (authOtpWhatsappAvailable || authOtpEmailAvailable) {
                            Text("Pilih metode pengiriman", color = Color(0xFF64748B), fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(9.dp)) {
                                if (authOtpWhatsappAvailable) {
                                    OutlinedButton(
                                        modifier = Modifier.weight(1f),
                                        enabled = !authOtpBusy && authOtpChannel != "whatsapp",
                                        onClick = {
                                            authScope.launch {
                                                authOtpBusy = true
                                                try {
                                                    val challenge = when (authOtpFlow) {
                                                        "register" -> NcPulsaApi.requestRegisterOtp(username.trim(), name.trim(), phone.trim(), email.trim(), password, referralCode.trim(), "whatsapp")
                                                        "google_login" -> NcPulsaApi.requestGoogleLoginOtp(googleFirebaseToken, "whatsapp")
                                                        else -> NcPulsaApi.requestLoginOtp(username.trim(), password, "whatsapp")
                                                    }
                                                    authOtpChallengeId = challenge.getString("challenge_id")
                                                    authOtpChannel = "whatsapp"
                                                    authOtpCode = ""
                                                    authOtpMessage = challenge.optString("message", "Kode OTP dikirim melalui WhatsApp.")
                                                } catch (e: Exception) {
                                                    authOtpMessage = e.message ?: "Gagal mengirim OTP WhatsApp."
                                                    if (authOtpMessage.contains("WhatsApp", ignoreCase = true) || authOtpMessage.contains("saluran OTP", ignoreCase = true)) {
                                                        try { refreshAuthOtpAvailability(phone, email, username, password) } catch (_: Exception) { authOtpWhatsappAvailable = false }
                                                    }
                                                } finally { authOtpBusy = false }
                                            }
                                        }
                                    ) {
                                        Icon(painterResource(R.drawable.ic_whatsapp_official), contentDescription = null, tint = Color.Unspecified, modifier = Modifier.size(16.dp))
                                        Spacer(Modifier.width(5.dp))
                                        Text("WhatsApp", maxLines = 1)
                                    }
                                }
                                if (authOtpEmailAvailable) {
                                    OutlinedButton(
                                        modifier = Modifier.weight(1f),
                                        enabled = !authOtpBusy && authOtpChannel != "email",
                                        onClick = {
                                            authScope.launch {
                                                authOtpBusy = true
                                                try {
                                                    val challenge = when (authOtpFlow) {
                                                        "register" -> NcPulsaApi.requestRegisterOtp(username.trim(), name.trim(), phone.trim(), email.trim(), password, referralCode.trim(), "email")
                                                        "google_login" -> NcPulsaApi.requestGoogleLoginOtp(googleFirebaseToken, "email")
                                                        else -> NcPulsaApi.requestLoginOtp(username.trim(), password, "email")
                                                    }
                                                    authOtpChallengeId = challenge.getString("challenge_id")
                                                    authOtpChannel = "email"
                                                    authOtpCode = ""
                                                    authOtpMessage = challenge.optString("message", "Kode OTP dikirim melalui email.")
                                                } catch (e: Exception) {
                                                    authOtpMessage = e.message ?: "Gagal mengirim OTP email."
                                                } finally { authOtpBusy = false }
                                            }
                                        }
                                    ) {
                                        Icon(Icons.Default.Email, contentDescription = null, modifier = Modifier.size(16.dp))
                                        Spacer(Modifier.width(5.dp))
                                        Text("Email", maxLines = 1)
                                    }
                                }
                            }
                        }
                        if (authOtpMessage.isNotBlank()) {
                            Text(
                                authOtpMessage,
                                color = if (authOtpMessage.contains("gagal", ignoreCase = true) || authOtpMessage.contains("tidak tersedia", ignoreCase = true)) Color(0xFFB42318) else Color(0xFF16803C),
                                fontSize = 12.sp,
                                textAlign = TextAlign.Center
                            )
                        }
                        Button(
                            onClick = {
                                authScope.launch {
                                    authOtpBusy = true
                                    authOtpMessage = ""
                                    try {
                                        val verified = if (authOtpFlow == "register") NcPulsaApi.verifyRegisterOtp(authOtpChallengeId, authOtpCode) else NcPulsaApi.verifyLoginOtp(authOtpChallengeId, authOtpCode)
                                        val newToken = verified.getString("token")
                                        authOtpChallengeId = ""; authOtpCode = ""; authOtpMessage = ""; googleFirebaseToken = ""
                                        onOtpAuthenticated(newToken)
                                    } catch (e: Exception) {
                                        authOtpMessage = e.message ?: "Verifikasi OTP gagal."
                                    } finally { authOtpBusy = false }
                                }
                            },
                            enabled = !authOtpBusy && authOtpCode.length == 6,
                            modifier = Modifier.fillMaxWidth().height(50.dp),
                            shape = RoundedCornerShape(13.dp),
                            colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF17A2B8))
                        ) {
                            if (authOtpBusy) CircularProgressIndicator(Modifier.size(19.dp), color = Color.White, strokeWidth = 2.dp)
                            else Text("Verifikasi", fontWeight = FontWeight.Bold)
                        }
                        TextButton(
                            enabled = !authOtpBusy && authOtpResendSeconds == 0,
                            onClick = {
                                authScope.launch {
                                    authOtpBusy = true
                                    authOtpMessage = ""
                                    try {
                                        val challenge = when (authOtpFlow) {
                                            "register" -> NcPulsaApi.requestRegisterOtp(username.trim(), name.trim(), phone.trim(), email.trim(), password, referralCode.trim(), authOtpChannel)
                                            "google_login" -> NcPulsaApi.requestGoogleLoginOtp(googleFirebaseToken, authOtpChannel)
                                            else -> NcPulsaApi.requestLoginOtp(username.trim(), password, authOtpChannel)
                                        }
                                        authOtpChallengeId = challenge.getString("challenge_id")
                                        authOtpCode = ""
                                        authOtpMessage = challenge.optString("message", "Kode OTP baru telah dikirim.")
                                    } catch (e: Exception) {
                                        authOtpMessage = e.message ?: "Gagal mengirim ulang OTP."
                                    } finally { authOtpBusy = false }
                                }
                            }
                        ) {
                            Text(
                                if (authOtpResendSeconds > 0) "Kirim ulang OTP dalam ${authOtpResendSeconds} detik" else "Kirim ulang OTP",
                                color = Color(0xFF16899D), fontWeight = FontWeight.SemiBold
                            )
                        }
                        TextButton(
                            onClick = { authOtpChallengeId = ""; authOtpCode = ""; authOtpMessage = "" },
                            enabled = !authOtpBusy
                        ) { Text("Batal", color = Color(0xFF64748B)) }
                    }
                }
            }
        }
        Spacer(Modifier.height(16.dp))
        Text("Koneksi aman ke server NcPulsa", color = Color(0xFF17445A), fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
        }
    }
}

@Composable
private fun HomeScreen(token: String, name: String, memberUsername: String, balance: Long, loading: Boolean, error: String, modifier: Modifier = Modifier, homeNavigationRequest: Int, onCategoryScreenChange: (Boolean) -> Unit, onDeposit: () -> Unit, onOpenHistory: () -> Unit, onRefresh: () -> Unit) {
    val context = LocalContext.current
    val homeScrollState = rememberScrollState()
    val isHomeScrolled by remember { derivedStateOf { homeScrollState.value > 56 } }
    var isBalanceVisible by remember { mutableStateOf(true) }
    var availableCommissionLabel by remember { mutableStateOf("Memuat...") }
    var announcement by remember { mutableStateOf<JSONObject?>(null) }
    // Load announcements once when Home opens. Avoid polling every minute
    // from every active member session; the user can reopen Home to refresh.
    LaunchedEffect(token) {
        try {
            announcement = NcPulsaApi.announcements(token).optJSONArray("items")?.optJSONObject(0)
        } catch (_: Exception) {
            // Keep the last successfully loaded announcement if the network is temporarily unavailable.
        }
    }
    LaunchedEffect(token) {
        availableCommissionLabel = try {
            val referralData = NcPulsaApi.referral(token)
            rupiah(referralData.optLong("available_commission", 0L))
        } catch (_: Exception) {
            "—"
        }
    }
    val omniNotificationPermissionLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        if (!granted) android.util.Log.w("NcPulsaFCM", "Izin notifikasi Omni tidak diberikan")
    }

    val purchasePrefs = remember { context.getSharedPreferences("ncpulsa_purchase", 0) }
    var products by remember { mutableStateOf(emptyList<JSONObject>()) }
    var categoryMenuItems by remember { mutableStateOf(emptyList<JSONObject>()) }
    var categoryMenuLoaded by remember { mutableStateOf(false) }
    var productsLoading by remember { mutableStateOf(false) }

    var productsError by remember { mutableStateOf("") }
    var productRefresh by remember { mutableIntStateOf(0) }

    // Refresh kategori bersamaan dengan refresh katalog agar perubahan panel
    // terlihat tanpa pengguna harus logout/login kembali.
    LaunchedEffect(token, productRefresh) {
        try {
            val response = NcPulsaApi.categories(token)
            val rows = response.optJSONArray("items")
            if (rows != null) {
                categoryMenuItems = (0 until rows.length()).mapNotNull { rows.optJSONObject(it) }
                categoryMenuLoaded = true
            }
        } catch (_: Exception) {
            // Keep the last successful category configuration on transient errors.
        }
    }
    var catalogLoadedForToken by remember { mutableStateOf<String?>(null) }
    var catalogLoadedRefresh by remember { mutableIntStateOf(-1) }
    var catalogVersion by remember { mutableStateOf("") }
    var catalogIncludesOmni by remember { mutableStateOf(false) }
    // Derive provider menus only when the catalog changes, not on every
    // recomposition caused by input fields, dialogs, or navigation state.
    val walletBrands = remember(products) {
        products.asSequence()
            .filter { isEWalletCatalogProduct(it) }
            .map { walletProviderName(it) }
            .filter { it.isNotBlank() }
            .distinctBy { it.lowercase() }
            .sorted()
            .toList()
    }
    val gameBrands = remember(products) {
        products.asSequence()
            .filter { isGameCatalogProduct(it) }
            .map { gameProviderName(it) }
            .filter { it.isNotBlank() }
            .distinctBy { it.lowercase() }
            .sorted()
            .toList()
    }

    // Child kategori aktif dari panel menjadi sumber menu utama. Status induk
    // dibaca terpisah agar kategori induk yang sengaja dinonaktifkan tidak muncul
    // kembali melalui fallback katalog lama.
    val walletParent = remember(categoryMenuItems) {
        categoryMenuItems.firstOrNull {
            (it.isNull("parent_id") || it.optString("parent_id").isBlank() || it.optString("parent_id") == "null") &&
                (it.optString("name").equals("E-Wallet", true) || it.optString("slug").equals("e-wallet", true) || it.optString("name").equals("E-Money", true) || it.optString("slug").lowercase() in setOf("e-money", "emoney"))
        }
    }
    val rootCategoryRows = remember(categoryMenuItems) {
        categoryMenuItems.filter {
            it.isNull("parent_id") || it.optString("parent_id").isBlank() || it.optString("parent_id") == "null"
        }
    }
    fun rootCategory(vararg aliases: String): JSONObject? {
        val keys = aliases.map { it.lowercase().replace(Regex("[^a-z0-9]"), "") }.toSet()
        return rootCategoryRows.firstOrNull { row ->
            val name = row.optString("name").lowercase().replace(Regex("[^a-z0-9]"), "")
            val slug = row.optString("slug").lowercase().replace(Regex("[^a-z0-9]"), "")
            name in keys || slug in keys
        }
    }
    fun rootCategoryEnabled(vararg aliases: String): Boolean {
        val row = rootCategory(*aliases)
        return !categoryMenuLoaded || row == null || row.optString("status").equals("active", ignoreCase = true)
    }
    fun rootCategoryLabel(fallback: String, vararg aliases: String): String =
        rootCategory(*aliases)?.optString("name")?.takeIf { it.isNotBlank() } ?: fallback
    fun rootCategoryIcon(vararg aliases: String): String? =
        rootCategory(*aliases)?.optString("icon_url")?.takeIf { it.startsWith("https://", true) }

    val additionalRootCategories = remember(rootCategoryRows) {
        val builtIn = setOf(
            "pulsa", "paketdata", "data", "tokenpln", "pln", "game", "games",
            "ewallet", "emoney", "wallet", "uangelektronik",
            "paketsmstelepon", "paketsmstelpon", "paketsmsdantelpon",
            "pakettelepon", "paketstelpon", "smstelp", "voucher",
            "aktivasivoucher", "aktivasi perdana".replace(" ", ""),
            "tv", "tvkabel", "lainnya"
        )
        rootCategoryRows.filter { row ->
            val nameKey = row.optString("name").lowercase().replace(Regex("[^a-z0-9]"), "")
            val slugKey = row.optString("slug").lowercase().replace(Regex("[^a-z0-9]"), "")
            row.optString("status").equals("active", ignoreCase = true) &&
                nameKey !in builtIn && slugKey !in builtIn &&
                !nameKey.contains("pascabayar") && !slugKey.contains("pascabayar")
        }.sortedWith(compareBy<JSONObject> { it.optInt("sort_order", 0) }.thenBy { it.optString("name") })
            .map { Triple(it.optString("name"), it.optString("slug"), it.optString("icon_url").takeIf { url -> url.startsWith("https://", true) }) }
    }

    val gameParent = remember(categoryMenuItems) {
        categoryMenuItems.firstOrNull {
            (it.isNull("parent_id") || it.optString("parent_id").isBlank() || it.optString("parent_id") == "null") &&
                (it.optString("name").equals("Game", true) || it.optString("name").equals("Games", true) || it.optString("slug").equals("game", true) || it.optString("slug").equals("games", true) || it.optString("slug").startsWith("games-", true))
        }
    }
    val configuredWalletMenus = remember(categoryMenuItems) {
        categoryMenuItems.filter {
            (it.optString("parent_name").equals("E-Wallet", ignoreCase = true) || it.optString("parent_slug").equals("e-wallet", ignoreCase = true) || it.optString("parent_name").equals("E-Money", ignoreCase = true) || it.optString("parent_slug").lowercase() in setOf("e-money", "emoney")) &&
                it.optString("status").equals("active", ignoreCase = true) &&
                it.optString("parent_status").equals("active", ignoreCase = true)
        }.sortedWith(compareBy<JSONObject> { it.optInt("sort_order", 0) }.thenBy { it.optString("name") })
            .map { Triple(it.optString("provider_key").ifBlank { it.optString("name") }, it.optString("name"), it.optString("icon_url").takeIf { url -> url.startsWith("https://", true) }) }
            .filter { it.first.isNotBlank() && it.second.isNotBlank() }
    }
    val configuredGameMenus = remember(categoryMenuItems) {
        categoryMenuItems.filter {
            (it.optString("parent_name").equals("Game", ignoreCase = true) || it.optString("parent_name").equals("Games", ignoreCase = true) || it.optString("parent_slug").equals("game", ignoreCase = true) || it.optString("parent_slug").equals("games", ignoreCase = true) || it.optString("parent_slug").startsWith("games-", ignoreCase = true)) &&
                it.optString("status").equals("active", ignoreCase = true) &&
                it.optString("parent_status").equals("active", ignoreCase = true)
        }.sortedWith(compareBy<JSONObject> { it.optInt("sort_order", 0) }.thenBy { it.optString("name") })
            .map { Triple(it.optString("provider_key").ifBlank { it.optString("name") }, it.optString("name"), it.optString("icon_url").takeIf { url -> url.startsWith("https://", true) }) }
            .filter { it.first.isNotBlank() && it.second.isNotBlank() }
    }
    val hasConfiguredWalletChildren = remember(categoryMenuItems) {
        categoryMenuItems.any {
            it.optString("parent_name").equals("E-Wallet", ignoreCase = true) ||
                it.optString("parent_slug").equals("e-wallet", ignoreCase = true) ||
                it.optString("parent_name").equals("E-Money", ignoreCase = true) ||
                it.optString("parent_slug").lowercase() in setOf("e-money", "emoney")
        }
    }
    val hasConfiguredGameChildren = remember(categoryMenuItems) {
        categoryMenuItems.any {
            it.optString("parent_name").equals("Game", ignoreCase = true) ||
                it.optString("parent_name").equals("Games", ignoreCase = true) ||
                it.optString("parent_slug").equals("game", ignoreCase = true) ||
                it.optString("parent_slug").equals("games", ignoreCase = true) ||
                it.optString("parent_slug").startsWith("games-", ignoreCase = true)
        }
    }

    val walletMenuEntries = when {
        categoryMenuLoaded && walletParent?.optString("status").equals("inactive", ignoreCase = true) -> emptyList()
        categoryMenuLoaded && hasConfiguredWalletChildren -> configuredWalletMenus
        configuredWalletMenus.isNotEmpty() -> configuredWalletMenus
        else -> walletBrands.map { Triple(it, it, null) }
    }
    val gameMenuEntries = when {
        categoryMenuLoaded && gameParent?.optString("status").equals("inactive", ignoreCase = true) -> emptyList()
        categoryMenuLoaded && hasConfiguredGameChildren -> configuredGameMenus
        configuredGameMenus.isNotEmpty() -> configuredGameMenus
        else -> gameBrands.map { Triple(it, it, null) }
    }
    val walletParentEnabled = !categoryMenuLoaded || walletParent == null ||
        walletParent.optString("status").equals("active", ignoreCase = true)
    val gameParentEnabled = !categoryMenuLoaded || gameParent == null ||
        gameParent.optString("status").equals("active", ignoreCase = true)
    // Cache larger catalog-derived menus as well; recompositions from dialogs,
    // text input, or navigation must not regroup the full product list.
    val postpaidCategories = remember(products) {
        products.asSequence()
            .filter { isPostpaidCatalogProduct(it) }
            .map { it.optString("category").trim() }
            .filter { it.isNotBlank() }
            .groupBy { it.lowercase() }
            .map { (_, rows) -> rows.first() to rows.size }
            .sortedBy { it.first.lowercase() }
    }
    val voucherBrands = remember(products) {
        products.asSequence()
            .filter { isVoucherCatalogProduct(it) }
            .map { voucherProviderName(it) }
            .filter { it.isNotBlank() }
            .distinctBy { it.lowercase() }
            .sorted()
            .toList()
    }
    var selectedCategory by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(selectedCategory) {
        if (selectedCategory == "Omni Pascabayar" && Build.VERSION.SDK_INT >= 33 &&
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) omniNotificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
    }
    var showAllCategories by remember { mutableStateOf(true) }
    var selectedWalletBrand by remember { mutableStateOf("") }
    var selectedGameBrand by remember { mutableStateOf("") }
    var selectedVoucherBrand by remember { mutableStateOf("") }
    var destinationConfirmed by remember { mutableStateOf(false) }
    var selectedProduct by remember { mutableStateOf<JSONObject?>(null) }
    var destination by remember { mutableStateOf("") }
    var favoritePage by remember { mutableStateOf("") }
    var favoriteNameInput by remember { mutableStateOf("") }
    var favoritePhoneInput by remember { mutableStateOf("") }
    var favoriteContacts by remember { mutableStateOf(FavoriteContactStore.load(context)) }
    SideEffect {
        onCategoryScreenChange(selectedCategory != null || favoritePage.isNotBlank())
    }
    val homePageDepth = when {
        favoritePage.isNotBlank() -> 1
        selectedCategory == null -> 0
        selectedWalletBrand.isNotBlank() || selectedGameBrand.isNotBlank() || selectedVoucherBrand.isNotBlank() -> 2
        else -> 1
    }
    val homePageKey = listOf(
        homePageDepth.toString(), selectedCategory.orEmpty(), favoritePage,
        selectedWalletBrand, selectedGameBrand, selectedVoucherBrand
    ).joinToString("|")
    BackHandler(enabled = (selectedCategory != null || favoritePage.isNotBlank()) && selectedProduct == null) {
        if (favoritePage.isNotBlank()) favoritePage = ""
        else if (selectedCategory == "E-Wallet" && selectedWalletBrand.isNotBlank()) selectedWalletBrand = ""
        else if (selectedCategory == "Game" && selectedGameBrand.isNotBlank()) selectedGameBrand = ""
        else if (selectedCategory == "Voucher" && selectedVoucherBrand.isNotBlank()) selectedVoucherBrand = ""
        else { selectedCategory = null; selectedWalletBrand = ""; selectedGameBrand = ""; selectedVoucherBrand = ""; destinationConfirmed = false; destination = ""; selectedProduct = null }
    }
    LaunchedEffect(homeNavigationRequest) {
        if (homeNavigationRequest > 0) {
            selectedCategory = null
            selectedWalletBrand = ""
            selectedGameBrand = ""
            selectedVoucherBrand = ""
            destinationConfirmed = false
            destination = ""
            selectedProduct = null
        }
    }
    var inquiry by remember { mutableStateOf<JSONObject?>(null) }
    var plnInquiry by remember { mutableStateOf<JSONObject?>(null) }
    var plnChecking by remember { mutableStateOf(false) }
    var plnDetailsVisible by remember { mutableStateOf(false) }
    var postpaidReviewVisible by remember { mutableStateOf(false) }
    var omniReviewVisible by remember { mutableStateOf(false) }
    var purchaseBusy by remember { mutableStateOf(false) }
    var purchaseError by remember { mutableStateOf("") }
    var purchaseNotice by remember { mutableStateOf("") }
    var notifications by remember { mutableStateOf(emptyList<JSONObject>()) }
    var notificationsLoading by remember { mutableStateOf(false) }
    var showNotifications by remember { mutableStateOf(false) }
    val purchaseScope = rememberCoroutineScope()
    var activePinPrompt by remember { mutableStateOf<kotlinx.coroutines.CompletableDeferred<String>?>(null) }
    var activePinPromptError by remember { mutableStateOf("") }
    var showPinResetDialog by remember { mutableStateOf(false) }
    suspend fun collectTransactionPin(errorMessage: String = ""): String? {
        activePinPromptError = errorMessage
        val status = NcPulsaApi.transactionPinStatus(token)
        // Transaction PIN is optional. If it is not enabled, continue without asking the member to set one.
        if (!status.optBoolean("enabled", false)) {
            BiometricPinVault.clear(context, memberUsername)
            return null
        }
        val lockedUntil = status.optString("locked_until").takeIf { it.isNotBlank() && it != "null" }
        if (lockedUntil != null) {
            throw IllegalStateException("PIN terkunci sementara sampai $lockedUntil. Silakan coba kembali setelah waktu tersebut.")
        }
        val prompt = kotlinx.coroutines.CompletableDeferred<String>()
        activePinPrompt = prompt
        return try {
            prompt.await()
        } finally {
            if (activePinPrompt === prompt) activePinPrompt = null
        }
    }
    suspend fun payPostpaidWithPin(inquiryId: String): JSONObject {
        var pin = collectTransactionPin()
        while (true) {
            try {
                return NcPulsaApi.payPostpaid(inquiryId, token, pin)
            } catch (e: Exception) {
                val message = e.message.orEmpty()
                val pinRejected = message.contains("pin", true) &&
                    (message.contains("salah", true) || message.contains("wrong", true) ||
                     message.contains("invalid", true) || message.contains("tidak sesuai", true))
                if (!pinRejected || pin.isNullOrBlank()) throw e
                BiometricPinVault.clear(context, memberUsername)
                pin = collectTransactionPin(message)
            }
        }
    }
    val plnBarcodeScanner = rememberLauncherForActivityResult(ScanContract()) { result ->
        val raw = result.contents.orEmpty()
        val digits = raw.filter(Char::isDigit)
        if (result.contents != null && digits.length in 10..13) {
            destination = digits
            plnInquiry = null
            plnDetailsVisible = false
            purchaseError = ""
        } else if (result.contents != null) {
            Toast.makeText(context, "Barcode/QR tidak berisi nomor meter atau ID pelanggan PLN yang valid.", Toast.LENGTH_LONG).show()
        }
    }
    fun scanPlnQrCode() {
        val options = ScanOptions()
            .setDesiredBarcodeFormats(ScanOptions.ALL_CODE_TYPES)
            .setCaptureActivity(PortraitCaptureActivity::class.java)
            .setPrompt("MODE POTRET • Posisikan barcode panjang di dalam bingkai")
            .setBeepEnabled(false)
            .setBarcodeImageEnabled(false)
            .setOrientationLocked(true)
        plnBarcodeScanner.launch(options)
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
                        val rawNumber = cursor.getString(0).orEmpty()
                        val digits = rawNumber.filter(Char::isDigit)
                        val selectedNumber = when {
                            digits.startsWith("62") -> "0" + digits.drop(2)
                            digits.startsWith("8") -> "0" + digits
                            else -> digits
                        }
                        if (selectedNumber != destination) {
                            destination = selectedNumber
                            plnInquiry = null
                            plnDetailsVisible = false
                            purchaseError = ""
                        }
                    }
                }
            } catch (_: Exception) {
                purchaseError = "Nomor kontak tidak dapat dibaca."
            }
        }
    }
    // Refresh the member catalogue periodically so provider-health labels stay current.
    // This only reads NcPulsa's cached API data; the APK never calls Digiflazz directly.
    LaunchedEffect(token, selectedCategory) {
        if (token.isNullOrBlank() || selectedCategory == "Omni Pascabayar") return@LaunchedEffect
        while (true) {
            delay(5L * 60L * 1000L)
            productRefresh += 1
        }
    }

    // Keep catalog loading lazy, but make every category entry check a cheap,
    // member-scoped version before deciding whether the full list must be downloaded.
    // Cached rows are only for display; the server still validates every transaction.
    LaunchedEffect(token, productRefresh, selectedCategory == "Omni Pascabayar") {
        val categoryForCatalog = selectedCategory
        // Warm the member catalog as soon as HomeScreen opens. Menu navigation
        // does not restart this job, so a tap can use the already prepared list.
        // Omni keeps its dedicated live loading path below.
        val isOmniSelected = categoryForCatalog == "Omni Pascabayar"

        if (catalogLoadedForToken != null && catalogLoadedForToken != token) {
            products = emptyList()
            catalogVersion = ""
            catalogLoadedForToken = null
            catalogLoadedRefresh = -1
            catalogIncludesOmni = false
        }
        // Preserve Omni Pascabayar's existing uncached catalog-loading path.
        // Its flow is intentionally excluded from this cache change.
        if (isOmniSelected) {
            if (catalogLoadedForToken == token && catalogLoadedRefresh == productRefresh &&
                catalogIncludesOmni && products.isNotEmpty()
            ) {
                productsLoading = false
                return@LaunchedEffect
            }
            productsLoading = true
            productsError = ""
            try {
                val response = NcPulsaApi.products(token)
                val rows = response.optJSONArray("items")
                    ?: throw IllegalStateException("Respons katalog tidak valid.")
                val fetchedProducts = withContext(Dispatchers.Default) {
                    (0 until rows.length()).mapNotNull { rows.optJSONObject(it) }
                }
                if (fetchedProducts.isEmpty()) throw IllegalStateException("Katalog produk belum tersedia.")
                products = fetchedProducts
                catalogLoadedForToken = token
                catalogLoadedRefresh = productRefresh
                catalogIncludesOmni = true
            } catch (e: Exception) {
                productsError = e.message ?: "Katalog produk gagal dimuat."
            } finally {
                productsLoading = false
            }
            return@LaunchedEffect
        }


        val cached = withContext(Dispatchers.IO) { ProductCatalogCache.read(context, token) }
        val cacheAgeMs = cached?.let {
            (System.currentTimeMillis() - it.fetchedAt).coerceAtLeast(0L)
        } ?: Long.MAX_VALUE
        if (products.isEmpty() && cached != null) {
            val cachedProducts = withContext(Dispatchers.Default) {
                (0 until cached.items.length()).mapNotNull { cached.items.optJSONObject(it) }
            }
            products = cachedProducts
            catalogVersion = cached.version
            catalogLoadedForToken = token
            catalogLoadedRefresh = productRefresh
            catalogIncludesOmni = false
        }

        // Cache yang masih segar dipakai langsung tanpa request katalog maupun
        // request versi ke server. Refresh manual tetap memaksa satu pengambilan.
        // TTL 5 menit menjaga label gangguan tetap segar; transaksi tetap divalidasi server.
        if (cached != null && cacheAgeMs < 5L * 60L * 1000L && productRefresh == 0) {
            catalogLoadedForToken = token
            catalogLoadedRefresh = productRefresh
            productsLoading = false
            productsError = ""
            return@LaunchedEffect
        }

        // Cache lama tetap ditampilkan saat satu permintaan pembaruan berjalan.
        productsLoading = products.isEmpty()
        productsError = ""

        try {
            // Hanya satu request katalog saat cache belum ada/kedaluwarsa atau
            // member menekan refresh. Tidak ada request versi tambahan.
            val response = NcPulsaApi.products(token)
            val rows = response.optJSONArray("items")
                ?: throw IllegalStateException("Respons katalog tidak valid.")
            val fetchedProducts = withContext(Dispatchers.Default) {
                (0 until rows.length()).mapNotNull { rows.optJSONObject(it) }
            }
            if (fetchedProducts.isEmpty()) {
                if (products.isEmpty()) throw IllegalStateException("Katalog produk belum tersedia.")
                // Empty/partial responses must never erase the last known-good catalog.
                productsError = ""
                productsLoading = false
                return@LaunchedEffect
            }

            products = fetchedProducts
            catalogIncludesOmni = true

            // Gunakan satu penanda lokal dari waktu pengambilan. Endpoint versi
            // terpisah sengaja tidak dipanggil agar satu refresh cukup satu request.
            val cacheVersion = response.optString("version").trim()
                .ifBlank { System.currentTimeMillis().toString() }
            catalogVersion = cacheVersion
            // Persist only non-Omni rows. Omni Pascabayar keeps its live path.
            val cacheRows = withContext(Dispatchers.Default) {
                JSONArray().also { output ->
                    for (index in 0 until rows.length()) {
                        val item = rows.optJSONObject(index) ?: continue
                        if (!item.optString("category").equals("Omni Pascabayar", ignoreCase = true)) {
                            output.put(item)
                        }
                    }
                }
            }
            withContext(Dispatchers.IO) {
                ProductCatalogCache.write(context, token, cacheVersion, cacheRows)
            }
            catalogLoadedForToken = token
            catalogLoadedRefresh = productRefresh

            // Postpaid services use the explicit flow: enter customer ID, choose
            // the matching product, then check the bill. No provider is auto-selected.
        } catch (e: Exception) {
            if (products.isEmpty()) {
                productsError = e.message ?: "Katalog produk gagal dimuat."
            } else {
                // Preserve the last valid list during network/API failures.
                productsError = ""
            }
        } finally {
            productsLoading = false
        }
    }
    LaunchedEffect(token) {
        try {
            val noticeResponse = NcPulsaApi.notifications(token)
            val noticeRows = noticeResponse.optJSONArray("items")
            notifications = (0 until (noticeRows?.length() ?: 0)).mapNotNull { noticeRows?.optJSONObject(it) }
        } catch (_: Exception) {}
    }
    val currentProduct = selectedProduct
    AnimatedContent(
        targetState = homePageKey,
        transitionSpec = {
            val fromDepth = initialState.substringBefore('|').toIntOrNull() ?: 0
            val toDepth = targetState.substringBefore('|').toIntOrNull() ?: 0
            if (toDepth < fromDepth) {
                slideInHorizontally(animationSpec = tween(240)) { -it } togetherWith
                    slideOutHorizontally(animationSpec = tween(240)) { it }
            } else {
                slideInHorizontally(animationSpec = tween(240)) { it } togetherWith
                    slideOutHorizontally(animationSpec = tween(240)) { -it }
            }
        },
        label = "member-home-page-transition"
    ) { targetState ->
    Column(
        modifier.fillMaxSize().drawBehind {
            if (targetState == homePageKey && selectedCategory == null && favoritePage.isBlank()) {
                val headerHeight = 232.dp.toPx()
                val curveDepth = 58.dp.toPx()
                val headerPath = Path().apply {
                    moveTo(0f, 0f)
                    lineTo(size.width, 0f)
                    lineTo(size.width, headerHeight - curveDepth)
                    cubicTo(size.width, headerHeight - 18.dp.toPx(), size.width - 52.dp.toPx(), headerHeight, size.width / 2f, headerHeight)
                    cubicTo(52.dp.toPx(), headerHeight, 0f, headerHeight - 18.dp.toPx(), 0f, headerHeight - curveDepth)
                    close()
                }
                drawPath(
                    path = headerPath,
                    brush = Brush.linearGradient(listOf(Color(0xFF17A2B8), Color(0xFF17A2B8), Color(0xFF17A2B8)))
                )
            }
        },
        verticalArrangement = Arrangement.spacedBy(0.dp)
    ) {
        if (selectedCategory == null && favoritePage.isBlank()) {
            Card(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(26.dp),
                elevation = CardDefaults.cardElevation(defaultElevation = 0.dp),
                colors = CardDefaults.cardColors(containerColor = Color.Transparent)
            ) {
                Box {
                    Row(
                        Modifier.fillMaxWidth().statusBarsPadding().padding(start = 16.dp, end = 10.dp, top = 12.dp, bottom = 12.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        AppMark()
                        Spacer(Modifier.width(11.dp))
                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                            Text("Halo, " + name.ifBlank { "Member" }, color = Color.White, fontSize = 17.sp, fontWeight = FontWeight.ExtraBold)
                            Text("Selamat datang kembali di NcPulsa", color = Color.White.copy(alpha = 0.82f), fontSize = 10.sp)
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
                        }, modifier = Modifier.size(42.dp)) {
                            val unreadNotifications = notifications.count { it.optString("read_at").isBlank() }
                            Box(
                                modifier = Modifier.size(28.dp),
                                contentAlignment = Alignment.Center
                            ) {
                                Icon(
                                    Icons.Default.Notifications,
                                    contentDescription = if (unreadNotifications > 0) "Notifikasi, $unreadNotifications belum dibaca" else "Notifikasi",
                                    tint = Color.White,
                                    modifier = Modifier.size(24.dp)
                                )
                                if (unreadNotifications > 0) {
                                    Box(
                                        modifier = Modifier
                                            .align(Alignment.TopEnd)
                                            .offset(x = 5.dp, y = (-4).dp)
                                            .sizeIn(minWidth = 18.dp, minHeight = 18.dp)
                                            .clip(RoundedCornerShape(50))
                                            .background(Color(0xFFE53935))
                                            .padding(horizontal = 4.dp, vertical = 1.dp),
                                        contentAlignment = Alignment.Center
                                    ) {
                                        Text(
                                            if (unreadNotifications > 99) "99+" else unreadNotifications.toString(),
                                            color = Color.White,
                                            fontSize = 10.sp,
                                            fontWeight = FontWeight.Bold,
                                            maxLines = 1
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
        if (selectedCategory == null && favoritePage.isBlank()) {
            // Keep the balance card aligned with the Prabayar/Pascabayar content width.
            Box(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 18.dp),
                contentAlignment = Alignment.Center
            ) {
            Card(
                modifier = Modifier.fillMaxWidth().animateContentSize(
                    animationSpec = spring(
                        dampingRatio = Spring.DampingRatioNoBouncy,
                        stiffness = Spring.StiffnessMediumLow
                    )
                ),
                shape = RoundedCornerShape(20.dp),
                colors = CardDefaults.cardColors(containerColor = Navy),
                border = BorderStroke(1.dp, Color.White.copy(alpha = 0.85f)),
                elevation = CardDefaults.cardElevation(defaultElevation = 2.dp)
            ) {
                Box(Modifier.background(Brush.linearGradient(listOf(Color(0xFF17A2B8), Color(0xFF1596B0))))) {
                    if (isHomeScrolled) {
                        Row(
                            Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Icon(Icons.Default.AccountBalanceWallet, contentDescription = null, tint = Color.White, modifier = Modifier.size(19.dp))
                            Spacer(Modifier.width(9.dp))
                            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
                                Text("TOTAL SALDO", color = Color.White.copy(alpha = 0.82f), fontSize = 9.sp, fontWeight = FontWeight.Bold)
                                if (loading) CircularProgressIndicator(color = Color.White, modifier = Modifier.size(17.dp), strokeWidth = 2.dp)
                                else Text(if (isBalanceVisible) rupiah(balance) else "****", color = Color.White, fontSize = 17.sp, fontWeight = FontWeight.ExtraBold, maxLines = 1, softWrap = false)
                            }
                            IconButton(onClick = { isBalanceVisible = !isBalanceVisible }, modifier = Modifier.size(32.dp)) {
                                Icon(if (isBalanceVisible) Icons.Default.Visibility else Icons.Default.VisibilityOff, contentDescription = "Tampilkan/sembunyikan saldo", tint = Color.White, modifier = Modifier.size(18.dp))
                            }
                            Spacer(Modifier.width(3.dp))
                            Button(
                                onClick = onDeposit,
                                colors = ButtonDefaults.buttonColors(containerColor = Color.White, contentColor = Navy),
                                shape = RoundedCornerShape(24.dp),
                                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 5.dp),
                                modifier = Modifier.height(34.dp)
                            ) {
                                Icon(Icons.Default.Add, contentDescription = null, modifier = Modifier.size(15.dp))
                                Spacer(Modifier.width(3.dp))
                                Text("Deposit", fontWeight = FontWeight.Bold, fontSize = 11.sp)
                            }
                        }
                    } else {
                        Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 13.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                                Icon(Icons.Default.AccountBalanceWallet, contentDescription = null, tint = Color.White.copy(alpha = 0.92f), modifier = Modifier.size(18.dp))
                                Spacer(Modifier.width(7.dp))
                                Text("TOTAL SALDO", color = Color.White.copy(alpha = 0.88f), fontSize = 10.sp, fontWeight = FontWeight.Bold)
                                Spacer(Modifier.weight(1f))
                                IconButton(onClick = { isBalanceVisible = !isBalanceVisible }, modifier = Modifier.size(30.dp)) {
                                    Icon(if (isBalanceVisible) Icons.Default.Visibility else Icons.Default.VisibilityOff, contentDescription = "Tampilkan/sembunyikan saldo", tint = Color.White, modifier = Modifier.size(18.dp))
                                }
                                Icon(Icons.Default.VerifiedUser, contentDescription = "Akun terlindungi", tint = Color.White.copy(alpha = 0.9f), modifier = Modifier.size(16.dp))
                                IconButton(onClick = onRefresh, modifier = Modifier.size(30.dp)) {
                                    Icon(Icons.Default.Refresh, contentDescription = "Muat ulang saldo", tint = Color.White, modifier = Modifier.size(18.dp))
                                }
                            }
                            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(9.dp)) {
                                Box(Modifier.weight(1f), contentAlignment = Alignment.CenterStart) {
                                    if (loading) CircularProgressIndicator(color = Color.White, modifier = Modifier.size(21.dp), strokeWidth = 2.dp)
                                    else Text(if (isBalanceVisible) rupiah(balance) else "****", color = Color.White, fontSize = 23.sp, fontWeight = FontWeight.ExtraBold, maxLines = 1, softWrap = false)
                                }
                                Button(
                                    onClick = onDeposit,
                                    colors = ButtonDefaults.buttonColors(containerColor = Color.White, contentColor = Navy),
                                    shape = RoundedCornerShape(24.dp),
                                    contentPadding = PaddingValues(horizontal = 13.dp, vertical = 7.dp),
                                    modifier = Modifier.height(38.dp)
                                ) {
                                    Icon(Icons.Default.Add, contentDescription = null, modifier = Modifier.size(16.dp))
                                    Spacer(Modifier.width(4.dp))
                                    Text("Deposit", fontWeight = FontWeight.Bold, fontSize = 12.sp)
                                }
                            }
                            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
                                    Text("Saldo akun NcPulsa", color = Color.White.copy(alpha = 0.8f), fontSize = 10.sp)
                                    Text("Akun aktif", color = Color.White, fontSize = 10.sp, fontWeight = FontWeight.SemiBold)
                                }
                                Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(1.dp)) {
                                    Text("Komisi tersedia", color = Color.White.copy(alpha = 0.8f), fontSize = 9.sp)
                                    Text(availableCommissionLabel, color = Color.White, fontSize = 10.sp, fontWeight = FontWeight.Bold)
                                }
                            }
                        }
                    }
                }
            }
            }
        }
        Column(
            Modifier.weight(1f).fillMaxWidth()
                // Omni hosts a WebView that needs bounded height. A parent verticalScroll
                // gives it unbounded constraints and collapses its weighted AndroidView.
                .drawBehind {
                    if (selectedCategory == null && favoritePage.isBlank()) {
                        // Latar dimulai setelah area banner dan mengisi seluruh area scroll Beranda.
                        val backgroundStartY = (
                            (if (announcement?.optString("message").orEmpty().isNotBlank()) 44.dp else 0.dp) +
                                110.dp + 36.dp
                            ).toPx()
                        val backgroundHeight = (size.height - backgroundStartY).coerceAtLeast(0f)
                        if (backgroundHeight > 0f) {
                            drawRect(
                                brush = Brush.verticalGradient(
                                    colors = listOf(Color(0xFFD9EFF8), Color(0xFFCBE7F4), Color(0xFFD4ECF6)),
                                    startY = backgroundStartY,
                                    endY = size.height
                                ),
                                topLeft = androidx.compose.ui.geometry.Offset(0f, backgroundStartY),
                                size = androidx.compose.ui.geometry.Size(size.width, backgroundHeight)
                            )
                            val motif = Color(0xFF087FA5).copy(alpha = 0.42f)
                            val dot = Color(0xFF087FA5).copy(alpha = 0.48f)
                            for (row in 0..18) {
                                for (column in 0..7) {
                                    drawCircle(
                                        color = dot,
                                        radius = if ((row + column) % 3 == 0) 3.6.dp.toPx() else 2.6.dp.toPx(),
                                        center = androidx.compose.ui.geometry.Offset(
                                            x = (column * 46 + if (row % 2 == 0) 8 else 25).dp.toPx(),
                                            y = backgroundStartY + (row * 38 + 12).dp.toPx()
                                        )
                                    )
                                }
                            }
                            val waveOne = Path().apply {
                                moveTo(0f, backgroundStartY + backgroundHeight * 0.22f)
                                cubicTo(size.width * 0.28f, backgroundStartY + backgroundHeight * 0.12f, size.width * 0.62f, backgroundStartY + backgroundHeight * 0.34f, size.width, backgroundStartY + backgroundHeight * 0.21f)
                            }
                            val waveTwo = Path().apply {
                                moveTo(0f, backgroundStartY + backgroundHeight * 0.70f)
                                cubicTo(size.width * 0.32f, backgroundStartY + backgroundHeight * 0.56f, size.width * 0.68f, backgroundStartY + backgroundHeight * 0.84f, size.width, backgroundStartY + backgroundHeight * 0.68f)
                            }
                            drawPath(waveOne, color = motif, style = Stroke(width = 12.dp.toPx()))
                            drawPath(waveTwo, color = motif, style = Stroke(width = 9.dp.toPx()))
                        }
                    }
                }
                .then(if (selectedCategory == "Omni Pascabayar") Modifier else Modifier.verticalScroll(homeScrollState))
                .padding(horizontal = if (selectedCategory == null && favoritePage.isBlank()) 18.dp else 0.dp).padding(top = if (selectedCategory == null && favoritePage.isBlank()) 10.dp else 0.dp),
            verticalArrangement = Arrangement.spacedBy(if (selectedCategory == null) 18.dp else 0.dp)
        ) {
        if (selectedCategory == null && favoritePage.isBlank()) {
            val announcementTitle = announcement?.optString("title").orEmpty().trim()
            val announcementMessage = announcement?.optString("message").orEmpty().trim()
            if (announcementMessage.isNotBlank()) {
                Card(
                    modifier = Modifier.fillMaxWidth().height(44.dp),
                    shape = RoundedCornerShape(12.dp),
                    colors = CardDefaults.cardColors(containerColor = Color.White),
                    border = BorderStroke(1.dp, Color(0xFFE2EEF5)),
                    elevation = CardDefaults.cardElevation(defaultElevation = 1.dp)
                ) {
                    Row(
                        Modifier.fillMaxSize().padding(horizontal = 11.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Icon(
                            Icons.Default.Campaign,
                            contentDescription = "Pengumuman NcPulsa",
                            tint = Color(0xFF159DCE),
                            modifier = Modifier.size(19.dp)
                        )
                        Spacer(Modifier.width(9.dp))
                        Box(
                            Modifier.weight(1f).clip(RoundedCornerShape(4.dp))
                        ) {
                            val ticker = listOf(announcementTitle, announcementMessage)
                                .filter { it.isNotBlank() }.joinToString("  •  ")
                            Text(
                                "$ticker     •     $ticker     •     $ticker",
                                modifier = Modifier.fillMaxWidth().basicMarquee(
                                    iterations = Int.MAX_VALUE,
                                    repeatDelayMillis = 0,
                                    velocity = 30.dp
                                ),
                                color = Color(0xFF334155),
                                fontSize = 11.sp,
                                maxLines = 1,
                                softWrap = false
                            )
                        }
                    }
                }
            }
            val bannerScrollState = rememberScrollState()
            LaunchedEffect(bannerScrollState.maxValue) {
                if (bannerScrollState.maxValue > 0) {
                    while (true) {
                        delay(3200)
                        bannerScrollState.animateScrollTo(bannerScrollState.maxValue, animationSpec = tween(900))
                        delay(900)
                        bannerScrollState.animateScrollTo(0, animationSpec = tween(900))
                    }
                }
            }
            val context = LocalContext.current
            val bannerIds = remember(context) {
                listOf("banner1", "banner2", "banner3").map {
                    context.resources.getIdentifier(it, "drawable", context.packageName)
                }.filter { it != 0 }
            }
            if (bannerIds.isNotEmpty()) {
                Row(
                    Modifier.fillMaxWidth().horizontalScroll(bannerScrollState),
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    bannerIds.forEach { PhotoBanner(it) }
                }
            }
        }
        if (error.isNotBlank()) {
            Card(colors = CardDefaults.cardColors(containerColor = Color(0xFFFFF1F0)), shape = RoundedCornerShape(12.dp)) {
                Text(error, color = Color(0xFFB42318), fontSize = 12.sp, modifier = Modifier.padding(12.dp))
            }
        }
        if (selectedCategory == null) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 6.dp, vertical = 10.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp)
            ) {
                // Menu prabayar dipisah dari pascabayar, dengan warna asli NcPulsa.
                Card(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(20.dp),
                    colors = CardDefaults.cardColors(containerColor = Color.White),
                    elevation = CardDefaults.cardElevation(defaultElevation = 2.dp)
                ) {
                    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        Row(
                            Modifier.fillMaxWidth().background(
                                Brush.horizontalGradient(listOf(Navy, Blue)),
                                RoundedCornerShape(topStart = 20.dp, topEnd = 20.dp)
                            ).padding(horizontal = 14.dp, vertical = 12.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Icon(Icons.Default.SimCard, contentDescription = null, tint = Color.White, modifier = Modifier.size(20.dp))
                            Spacer(Modifier.width(9.dp))
                            Text("Prabayar", color = Color.White, fontSize = 16.sp, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                        }
                        Column(Modifier.padding(horizontal = 10.dp).padding(bottom = 12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            // Urutan menu utama mengikuti sort_order dari Admin Panel.
                            // Urutan bawaan hanya dipakai jika kategori belum memiliki metadata.
                            val primaryMenuOrder = remember(rootCategoryRows) {
                                val defaults = listOf("pulsa", "data", "token", "game")
                                defaults.withIndex().sortedWith(
                                    compareBy<IndexedValue<String>> { item ->
                                        val aliases = when (item.value) {
                                            "pulsa" -> setOf("pulsa")
                                            "data" -> setOf("paketdata", "data")
                                            "token" -> setOf("tokenpln", "pln")
                                            else -> setOf("game", "games")
                                        }
                                        val row = rootCategoryRows.firstOrNull { category ->
                                            val name = category.optString("name").lowercase().replace(Regex("[^a-z0-9]"), "")
                                            val slug = category.optString("slug").lowercase().replace(Regex("[^a-z0-9]"), "")
                                            aliases.any { alias -> alias == name || alias == slug }
                                        }
                                        row?.optInt("sort_order", item.index + 1) ?: item.index + 1
                                    }.thenBy { it.index }
                                ).map { it.value }
                            }
                            val visiblePrimaryMenu = primaryMenuOrder.filter { key ->
                                when (key) {
                                    "pulsa" -> rootCategoryEnabled("pulsa")
                                    "data" -> rootCategoryEnabled("paketdata", "data")
                                    "token" -> rootCategoryEnabled("tokenpln", "pln")
                                    "game" -> gameParentEnabled
                                    else -> false
                                }
                            }
                            visiblePrimaryMenu.chunked(4).forEach { categoryRow ->
                                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                    categoryRow.forEach { key ->
                                        when (key) {
                                            "pulsa" -> CategoryShortcut(rootCategoryLabel("Pulsa", "pulsa"), Icons.Default.PhoneAndroid, rootCategoryIcon("pulsa")) {
                                                destination = ""; destinationConfirmed = false; selectedCategory = "Pulsa"
                                            }
                                            "data" -> CategoryShortcut(rootCategoryLabel("Data", "paketdata", "data"), Icons.Default.Language, rootCategoryIcon("paketdata", "data")) {
                                                destination = ""; destinationConfirmed = false; selectedCategory = "Paket Data"
                                            }
                                            "token" -> CategoryShortcut(rootCategoryLabel("Token", "tokenpln", "pln"), Icons.Default.Bolt, rootCategoryIcon("tokenpln", "pln")) {
                                                destination = ""
                                                destinationConfirmed = false
                                                plnInquiry = null
                                                plnDetailsVisible = false
                                                purchaseError = ""
                                                selectedCategory = "Token PLN"
                                            }
                                            "game" -> CategoryShortcut(rootCategoryLabel("Game", "game", "games"), Icons.Default.SportsEsports, rootCategoryIcon("game", "games")) {
                                                destination = ""; selectedGameBrand = ""; destinationConfirmed = false; selectedCategory = "Game"
                                            }
                                        }
                                    }
                                    repeat(4 - categoryRow.size) { Spacer(Modifier.width(72.dp).height(108.dp)) }
                                }
                            }
                            // Provider mengikuti nama, urutan, dan status dari Admin Panel.
                            // Shortcut "Semua" tetap tersedia selama induk E-Wallet aktif.
                            if (walletParentEnabled) {
                                (walletMenuEntries + listOf(Triple("", rootCategoryLabel("E-Wallet", "e-wallet", "e-money", "emoney"), rootCategoryIcon("e-wallet", "e-money", "emoney")))).distinctBy { it.second.trim().lowercase() }.chunked(4).forEach { providers ->
                                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                        providers.forEach { (providerKey, providerLabel, iconUrl) ->
                                            CategoryShortcut(
                                                providerLabel,
                                                if (providerKey.isBlank()) Icons.Default.Wallet else Icons.Default.AccountBalanceWallet,
                                                iconUrl
                                            ) {
                                                destination = ""
                                                destinationConfirmed = false
                                                selectedWalletBrand = providerKey
                                                selectedCategory = "E-Wallet"
                                            }
                                        }
                                        repeat(4 - providers.size) { Spacer(Modifier.width(72.dp).height(108.dp)) }
                                    }
                                }
                            }
                            if (showAllCategories) {
                                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                    if (rootCategoryEnabled("paketsmstelepon", "paketsmstelpon", "paketsmsdantelpon", "pakettelepon", "paketstelpon", "smstelp")) CategoryShortcut(rootCategoryLabel("SMS/Telp", "paketsmstelepon", "paketsmstelpon", "paketsmsdantelpon", "pakettelepon", "paketstelpon", "smstelp"), Icons.Default.PhoneInTalk, rootCategoryIcon("paketsmstelepon", "paketsmstelpon", "paketsmsdantelpon", "pakettelepon", "paketstelpon", "smstelp")) { destination = ""; destinationConfirmed = false; selectedCategory = "Paket SMS & Telepon" } else Spacer(Modifier.width(72.dp).height(108.dp))
                                    if (rootCategoryEnabled("voucher")) CategoryShortcut(rootCategoryLabel("Voucher", "voucher"), Icons.Default.ConfirmationNumber, rootCategoryIcon("voucher")) { destination = ""; selectedVoucherBrand = ""; destinationConfirmed = false; selectedCategory = "Voucher" } else Spacer(Modifier.width(72.dp).height(108.dp))
                                    if (rootCategoryEnabled("aktivasi voucher")) CategoryShortcut(rootCategoryLabel("A Voucher", "aktivasi voucher"), Icons.Default.SimCard, rootCategoryIcon("aktivasi voucher")) { destination = ""; destinationConfirmed = false; selectedCategory = "Aktivasi Voucher" } else Spacer(Modifier.width(72.dp).height(108.dp))
                                    if (rootCategoryEnabled("aktivasi perdana")) CategoryShortcut(rootCategoryLabel("A Perdana", "aktivasi perdana"), Icons.Default.AddCard, rootCategoryIcon("aktivasi perdana")) { destination = ""; destinationConfirmed = false; selectedCategory = "Aktivasi Perdana" } else Spacer(Modifier.width(72.dp).height(108.dp))
                                }
                                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                    if (rootCategoryEnabled("tvkabel", "tv")) {
                                        CategoryShortcut(rootCategoryLabel("TV", "tvkabel", "tv"), Icons.Default.Tv, rootCategoryIcon("tvkabel", "tv")) { destination = ""; destinationConfirmed = false; selectedCategory = "TV Kabel" }
                                    } else {
                                        Spacer(Modifier.width(72.dp).height(108.dp))
                                    }
                                    repeat(3) { Spacer(Modifier.width(72.dp).height(108.dp)) }
                                }

                                // Kategori induk tambahan dari panel tampil otomatis tanpa update APK.
                                additionalRootCategories.distinctBy { it.first.trim().lowercase() }.chunked(4).forEach { categoryRow ->
                                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                        categoryRow.forEach { (name, slug, iconUrl) ->
                                            CategoryShortcut(name, Icons.Default.Category, iconUrl) {
                                                destination = ""
                                                destinationConfirmed = false
                                                selectedCategory = name
                                            }
                                        }
                                        repeat(4 - categoryRow.size) { Spacer(Modifier.width(72.dp).height(108.dp)) }
                                    }
                                }
                            }
                            if (productsLoading && selectedCategory != null) CircularProgressIndicator(modifier = Modifier.size(24.dp), strokeWidth = 2.dp)
                            if (productsError.isNotBlank()) Text(productsError, color = Color(0xFFB42318), fontSize = 12.sp)
                        }
                    }
                }

                Card(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(20.dp),
                    colors = CardDefaults.cardColors(containerColor = Color.White),
                    elevation = CardDefaults.cardElevation(defaultElevation = 2.dp)
                ) {
                    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        Row(
                            Modifier.fillMaxWidth().background(
                                Brush.horizontalGradient(listOf(Navy, Blue)),
                                RoundedCornerShape(topStart = 20.dp, topEnd = 20.dp)
                            ).padding(horizontal = 14.dp, vertical = 12.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Icon(Icons.Default.ReceiptLong, contentDescription = null, tint = Color.White, modifier = Modifier.size(20.dp))
                            Spacer(Modifier.width(9.dp))
                            Text("Pascabayar", color = Color.White, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                        }
                        Column(Modifier.padding(horizontal = 10.dp).padding(bottom = 12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                CategoryShortcut("PLN", Icons.Default.Bolt) { destination = ""; destinationConfirmed = false; selectedCategory = "PLN Pascabayar" }
                                CategoryShortcut("Net Pscbr", Icons.Default.Wifi) { destination = ""; destinationConfirmed = false; selectedCategory = "Internet Pascabayar" }
                                CategoryShortcut("TV Pscbr", Icons.Default.Tv) { destination = ""; destinationConfirmed = false; selectedCategory = "TV" }
                                CategoryShortcut("Telp Pscbr", Icons.Default.Phone) { destination = ""; destinationConfirmed = false; selectedCategory = "Telepon Pascabayar" }
                            }
                            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                CategoryShortcut("GAS Pscbr", Icons.Default.LocalFireDepartment) { destination = ""; destinationConfirmed = false; selectedCategory = "GAS Pascabayar" }
                                CategoryShortcut("BPJS", Icons.Default.HealthAndSafety) { destination = ""; destinationConfirmed = false; selectedCategory = "BPJS Pascabayar" }
                                CategoryShortcut("PDAM", Icons.Default.WaterDrop) { destination = ""; destinationConfirmed = false; selectedCategory = "PDHM Pascabayar" }
                                CategoryShortcut("Omni", Icons.Default.Public) { destination = ""; destinationConfirmed = false; selectedCategory = "Omni Pascabayar" }
                            }
                            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                CategoryShortcut("Lainnya", Icons.Default.MoreHoriz) { destination = ""; destinationConfirmed = false; selectedCategory = "Pascabayar Lainnya" }
                                repeat(3) { Spacer(Modifier.width(72.dp).height(108.dp)) }
                            }
                        }
                    }
                }
            }
        } else {
            val categoryTitle = when (favoritePage) {
                "add" -> "Tambah Favorit"
                "list" -> "Favorit"
                else -> when (selectedCategory) {
                    "Pulsa" -> "Pulsa Isi Ulang"
                    "Paket Data" -> "Paket Data"
                    "Paket Telepon", "Paket SMS & Telepon" -> "Paket Telepon"
                    "Token PLN" -> "Token PLN"
                    "PLN Pascabayar" -> "PLN Pascabayar"
                    "Pascabayar Lainnya" -> "Pascabayar Lainnya"
                    "Telepon Pascabayar" -> "Telepon Pascabayar"
                    "Internet Pascabayar" -> "Internet Pascabayar"
                    "E-Wallet" -> if (selectedWalletBrand.isBlank()) "E-Wallet" else selectedWalletBrand
                    "Game" -> if (selectedGameBrand.isBlank()) "Game" else selectedGameBrand
                    "Voucher" -> if (selectedVoucherBrand.isBlank()) "Voucher" else selectedVoucherBrand
                    "TV" -> "TV"
                    "Aktivasi Voucher" -> "Aktivasi Voucher"
                    "Aktivasi Perdana" -> "Aktivasi Perdana"
                    else -> if (selectedCategory?.startsWith("Pascabayar:") == true)
                        selectedCategory!!.substringAfter(":").trim()
                    else selectedCategory ?: ""
                }
            }
            CategoryHeader(
                title = categoryTitle,
                showRefresh = favoritePage.isBlank(),
                onBack = {
                    if (favoritePage.isNotBlank()) favoritePage = ""
                    else if (selectedCategory == "E-Wallet" && selectedWalletBrand.isNotBlank()) selectedWalletBrand = ""
                    else if (selectedCategory == "Game" && selectedGameBrand.isNotBlank()) selectedGameBrand = ""
                    else if (selectedCategory == "Voucher" && selectedVoucherBrand.isNotBlank()) selectedVoucherBrand = ""
                    else {
                        selectedCategory = null
                        selectedWalletBrand = ""
                        selectedGameBrand = ""
                        selectedVoucherBrand = ""
                        destinationConfirmed = false
                        destination = ""
                    }
                },
                onRefresh = { productRefresh++ }
            )
            if (favoritePage == "add") {
                AddFavoriteScreen(
                    name = favoriteNameInput,
                    phone = favoritePhoneInput,
                    onNameChange = { favoriteNameInput = it },
                    onPhoneChange = { favoritePhoneInput = it.filter { ch -> ch.isDigit() || ch == '+' }.take(16) },
                    onSave = {
                        val normalized = FavoriteContactStore.normalizePhone(favoritePhoneInput)
                        if (favoriteNameInput.isNotBlank() && normalized.length in 10..13) {
                            favoriteContacts = FavoriteContactStore.upsert(favoriteContacts, favoriteNameInput, normalized)
                            FavoriteContactStore.save(context, favoriteContacts)
                            favoritePage = "list"
                            Toast.makeText(context, "Kontak favorit berhasil disimpan.", Toast.LENGTH_SHORT).show()
                            purchaseError = ""
                        } else {
                            purchaseError = "Isi nama dan nomor HP yang valid (10–13 digit)."
                        }
                    },
                    error = purchaseError
                )
            } else if (favoritePage == "list") {
                FavoriteListScreen(
                    contacts = favoriteContacts,
                    onSelect = { phone ->
                        destination = phone
                        destinationConfirmed = false
                        inquiry = null
                        purchaseError = ""
                        favoritePage = ""
                    },
                    onDelete = { phone ->
                        favoriteContacts = favoriteContacts.filterNot { it.phone == phone }
                        FavoriteContactStore.save(context, favoriteContacts)
                    }
                )
            } else if (selectedCategory == "Omni Pascabayar") {
                OmniPascabayarScreen(
                    onCodeStatus = { status ->
                        purchaseScope.launch {
                            val title = if (status == "success") "Kode Telkomsel Omni berhasil terbaca" else "Gagal mengambil kode Telkomsel Omni"
                            val message = if (status == "success") "Kode pembayaran berhasil terbaca. NcPulsa sedang menyiapkan review pembayaran." else "Kode pembayaran tidak berhasil diambil. Pembayaran Omni tidak dapat dilanjutkan melalui NcPulsa."
                            try {
                                val result = NcPulsaApi.notifyOmniCodeStatus(status, token)
                                if (!result.optBoolean("push_sent", false)) {
                                    NcPulsaMessagingService.showNotification(context, title, message, null)
                                }
                            } catch (error: Exception) {
                                android.util.Log.w("NcPulsaOmni", "Gagal mengirim status kode Omni ke Firebase", error)
                                NcPulsaMessagingService.showNotification(context, title, message, null)
                            }
                        }
                    },
                    onCodeDetected = { paymentCode, onReviewOpened ->
                        val omniProduct = products.firstOrNull { product ->
                            isPostpaidCatalogProduct(product) &&
                                (product.optString("name") + " " + product.optString("brand") + " " + product.optString("category")).contains("omni", true)
                        }
                        if (omniProduct == null) {
                            purchaseError = "Produk Telkomsel Omni tidak ditemukan di katalog pascabayar. Hubungi admin untuk memeriksa katalog."
                            onReviewOpened(false)
                        } else if (!purchaseBusy) {
                            destination = paymentCode
                            inquiry = null
                            selectedProduct = null
                            postpaidReviewVisible = true
                            omniReviewVisible = true
                            purchaseError = ""
                            purchaseScope.launch {
                                purchaseBusy = true
                                try {
                                    val response = NcPulsaApi.postpaidInquiry(omniProduct.optString("id"), paymentCode, token)
                                    val saved = response.optJSONObject("inquiry")
                                    if (saved == null) {
                                        purchaseError = response.optString("message").ifBlank { "Kode bayar belum dapat diverifikasi." }
                                    } else {
                                        inquiry = saved
                                        selectedProduct = omniProduct
                                    }
                                } catch (e: Exception) {
                                    purchaseError = e.message ?: "Pengecekan kode bayar gagal."
                                } finally {
                                    purchaseBusy = false
                                    // Remove the WebView cover only after the review dialog
                                    // has been prepared (or the inquiry has failed).
                                    onReviewOpened(selectedProduct != null && inquiry != null)
                                }
                            }
                        } else {
                            onReviewOpened(false)
                        }
                    }
                )
                if (purchaseError.isNotBlank()) {
                    Text(purchaseError, color = Color(0xFFB42318), fontSize = 12.sp)
                }
            } else {
            val categoryArgs = CategoryScreenArgs(
                category = selectedCategory!!,
                brandFilter = when (selectedCategory) {
                    "Game" -> selectedGameBrand
                    "Voucher" -> selectedVoucherBrand
                    "E-Wallet" -> selectedWalletBrand
                    else -> ""
                },
                destination = destination,
                destinationConfirmed = destinationConfirmed,
                products = products,
                productsLoading = productsLoading,
                productsError = productsError,
                purchaseError = purchaseError,
                onBack = {
                    if (selectedCategory == "E-Wallet" && selectedWalletBrand.isNotBlank()) selectedWalletBrand = ""
                    else if (selectedCategory == "Game" && selectedGameBrand.isNotBlank()) selectedGameBrand = ""
                    else if (selectedCategory == "Voucher" && selectedVoucherBrand.isNotBlank()) selectedVoucherBrand = ""
                    else {
                        selectedCategory = null
                        selectedWalletBrand = ""
                        selectedGameBrand = ""
                        selectedVoucherBrand = ""
                        destinationConfirmed = false
                        destination = ""
                        plnInquiry = null
                        plnDetailsVisible = false
                    }
                },
                onDestinationChange = { destination = it; inquiry = null; plnInquiry = null; purchaseError = "" },
                onContact = { contactPicker.launch(Intent(Intent.ACTION_PICK, ContactsContract.CommonDataKinds.Phone.CONTENT_URI)) },
                onFavorite = { favoritePage = "list" },
                onAddFavorite = { favoriteNameInput = ""; favoritePhoneInput = destination; favoritePage = "add" },
                onContinue = { destinationConfirmed = true },
                onEditDestination = { destinationConfirmed = false },
                plnInquiry = plnInquiry,
                plnChecking = plnChecking,
                plnDetailsVisible = plnDetailsVisible,
                onDismissPlnDetails = { plnDetailsVisible = false },
                onScanQr = { scanPlnQrCode() },
                onCheckPln = {
                    val checkedNumber = destination.filter(Char::isDigit)
                    purchaseScope.launch {
                        plnChecking = true
                        purchaseError = ""
                        plnInquiry = null
                        plnDetailsVisible = false
                        try {
                            val checked = NcPulsaApi.plnInquiry(checkedNumber, token)
                            // Do not attach a late inquiry response to a number
                            // that the member has already changed.
                            if (destination.filter(Char::isDigit) == checkedNumber) {
                                if (checked.optString("status") == "success" && checked.optString("customer_name").isNotBlank()) {
                                    plnInquiry = checked
                                    plnDetailsVisible = false
                                } else {
                                    purchaseError = checked.optString("error").ifBlank { "Data pelanggan PLN tidak ditemukan." }
                                }
                            }
                        } catch (e: Exception) {
                            if (destination.filter(Char::isDigit) == checkedNumber) {
                                purchaseError = e.message ?: "Cek nama pelanggan PLN gagal."
                            }
                        } finally { plnChecking = false }
                    }
                },
                onSelectProduct = { product ->
                    // PLN token selection must never depend on optional customer inquiry.
                    // The prepaid confirmation flow and server transaction validation use
                    // the meter/customer ID; inquiry only enriches the optional customer details.
                    selectedProduct = product
                    inquiry = null
                    postpaidReviewVisible = false
                    purchaseError = ""
                    purchaseNotice = ""
                }
            )
            if (selectedCategory == "Pascabayar Lainnya") {

                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    if (productsLoading) CircularProgressIndicator(Modifier.size(24.dp), strokeWidth = 2.dp)
                    if (postpaidCategories.isEmpty() && !productsLoading) {
                        EmptyHistory("Layanan belum tersedia", "Belum ada kategori pascabayar aktif pada katalog.")
                    }
                    postpaidCategories.forEach { (category, count) ->
                        Card(
                            modifier = Modifier.fillMaxWidth().clickable {
                                selectedCategory = "Pascabayar: $category"
                                destination = ""
                                destinationConfirmed = false
                                inquiry = null
                                purchaseError = ""
                            },
                            colors = CardDefaults.cardColors(containerColor = Color.White),
                            shape = RoundedCornerShape(14.dp)
                        ) {
                            Row(Modifier.fillMaxWidth().padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                                Icon(
                                    when {
                                        category.contains("pln", true) || category.contains("listrik", true) -> Icons.Default.Bolt
                                        category.contains("internet", true) || category.contains("wifi", true) || category.contains("indihome", true) -> Icons.Default.Wifi
                                        category.contains("air", true) || category.contains("pdam", true) -> Icons.Default.WaterDrop
                                        category.contains("telepon", true) || category.contains("telkom", true) -> Icons.Default.PhoneInTalk
                                        else -> Icons.Default.ReceiptLong
                                    },
                                    contentDescription = null,
                                    tint = Blue,
                                    modifier = Modifier.size(25.dp)
                                )
                                Spacer(Modifier.width(12.dp))
                                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                    Text(category, color = Navy, fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
                                    Text("$count produk tersedia", color = Color(0xFF64748B), fontSize = 11.sp)
                                }
                                Icon(Icons.Default.ChevronRight, contentDescription = null, tint = Color.Gray)
                            }
                        }
                    }
                }
                        } else if (selectedCategory == "Voucher" && selectedVoucherBrand.isBlank()) {

                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    if (productsLoading) CircularProgressIndicator(Modifier.size(24.dp), strokeWidth = 2.dp)
                    if (voucherBrands.isEmpty() && !productsLoading) EmptyHistory("Voucher belum tersedia", "Produk voucher belum aktif di katalog.")
                    CategoryShortcutGrid(voucherBrands.map { MemberCategoryShortcut(it, Icons.Default.ConfirmationNumber) }) { brand ->
                        selectedVoucherBrand = brand
                        destination = ""
                        destinationConfirmed = false
                    }
                }
                        } else if (selectedCategory == "E-Wallet" && selectedWalletBrand.isBlank()) {
                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    if (productsLoading) CircularProgressIndicator(Modifier.size(24.dp), strokeWidth = 2.dp)
                    if (walletMenuEntries.isEmpty() && !productsLoading) EmptyHistory("E-Wallet belum tersedia", "Produk DANA/OVO atau e-wallet lain belum aktif di katalog.")
                    CategoryShortcutGrid(walletMenuEntries.map { (providerKey, label, iconUrl) -> MemberCategoryShortcut(label, Icons.Default.AccountBalanceWallet, iconUrl) }) { label -> walletMenuEntries.firstOrNull { it.second.equals(label, true) }?.let { (providerKey, _, _) -> selectedWalletBrand = providerKey; destination = ""; destinationConfirmed = false } }
                }
            } else if (selectedCategory == "Game" && selectedGameBrand.isBlank()) {
                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    if (productsLoading) CircularProgressIndicator(Modifier.size(24.dp), strokeWidth = 2.dp)
                    if (gameMenuEntries.isEmpty() && !productsLoading) EmptyHistory("Game belum tersedia", "Produk game belum aktif di katalog.")
                    // Empat shortcut per baris; label dan urutan mengikuti panel.
                    gameMenuEntries.distinctBy { it.second.trim().lowercase() }.chunked(4).forEach { rowMenus ->
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            rowMenus.forEach { (providerKey, label, iconUrl) ->
                                CategoryShortcut(label, Icons.Default.SportsEsports, iconUrl) {
                                    selectedGameBrand = providerKey
                                    destination = ""
                                    destinationConfirmed = false
                                }
                            }
                            repeat(4 - rowMenus.size) { Spacer(Modifier.width(72.dp).height(108.dp)) }
                        }
                    }
                }
            } else when (selectedCategory) {
                "Pulsa" -> PulsaScreen(categoryArgs)
                "Paket Data" -> PaketDataScreen(categoryArgs)
                "Paket Telepon", "Paket SMS & Telepon" -> PaketTeleponScreen(categoryArgs)
                "Game" -> GameScreen(categoryArgs)
                "Token PLN" -> TokenPlnScreen(categoryArgs)
                else -> CategoryProductScreen(categoryArgs)
            }
            }
        }
    }

    }
    if (currentProduct != null && isPostpaidCatalogProduct(currentProduct)) {
        Dialog(
            onDismissRequest = {
                if (!purchaseBusy) {
                    selectedProduct = null
                    inquiry = null
                    postpaidReviewVisible = false
                    omniReviewVisible = false
                    purchaseError = ""
                    if (selectedCategory in setOf("PLN Pascabayar", "Internet Pascabayar", "GAS Pascabayar")) {
                        selectedCategory = null
                        destination = ""
                        destinationConfirmed = false
                    }
                }
            },
            properties = DialogProperties(usePlatformDefaultWidth = false)
        ) {
        if (omniReviewVisible) {
            OmniReviewScreen(
                modifier = Modifier.fillMaxWidth().heightIn(max = LocalConfiguration.current.screenHeightDp.dp * 0.9f)
                    .padding(bottom = WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding()),
                product = currentProduct,
                paymentCode = destination,
                inquiry = inquiry,
                busy = purchaseBusy,
                error = purchaseError,
                balance = balance,
                onDeposit = {
                    if (!purchaseBusy) {
                        selectedProduct = null
                        inquiry = null
                        purchaseError = ""
                        omniReviewVisible = false
                        postpaidReviewVisible = false
                        onDeposit()
                    }
                },
                onBack = { if (!purchaseBusy) { selectedProduct = null; inquiry = null; omniReviewVisible = false; postpaidReviewVisible = false; purchaseError = "" } },
                onRetry = {
                    purchaseScope.launch {
                        if (purchaseBusy) return@launch
                        purchaseBusy = true
                        purchaseError = ""
                        val requestedProductId = currentProduct.optString("id")
                        val requestedDestination = destination.trim()
                        try {
                            val response = NcPulsaApi.postpaidInquiry(requestedProductId, requestedDestination, token)
                            val saved = response.optJSONObject("inquiry")
                            // Ignore a late response if the selected service or payment code changed.
                            if (selectedProduct?.optString("id") == requestedProductId &&
                                destination.trim() == requestedDestination && omniReviewVisible) {
                                if (saved == null) purchaseError = response.optString("message").ifBlank { "Kode pembayaran belum dapat diverifikasi." }
                                else inquiry = saved
                            }
                        } catch (e: Exception) {
                            if (selectedProduct?.optString("id") == requestedProductId &&
                                destination.trim() == requestedDestination && omniReviewVisible) {
                                purchaseError = e.message ?: "Pengecekan kode pembayaran gagal."
                            }
                        } finally { purchaseBusy = false }
                    }
                },
                onPay = {
                    purchaseScope.launch {
                        if (purchaseBusy) return@launch
                        purchaseBusy = true
                        purchaseError = ""
                        try {
                            // Omni uses its own review UI, so enforce the same
                            // server-issued inquiry and balance preflight as other
                            // postpaid services before submitting payment.
                            val payableInquiry = inquiry
                            val amountDue = payableInquiry?.optLong("customer_amount") ?: 0L
                            val recordedTotal = payableInquiry?.optLong("total_amount") ?: 0L
                            val inquiryId = payableInquiry?.optString("id").orEmpty()
                            if (inquiryId.isBlank() || amountDue <= 0L ||
                                recordedTotal <= 0L || amountDue < recordedTotal) {
                                purchaseError = "Nominal tagihan Omni belum valid. Pembayaran dibatalkan; silakan cek ulang kode pembayaran."
                                return@launch
                            }
                            if (balance < amountDue) {
                                purchaseError = "Saldo tidak mencukupi. Total tagihan ${rupiah(amountDue)}, saldo tersedia ${rupiah(balance)}, kekurangan ${rupiah(amountDue - balance)}. Silakan isi saldo terlebih dahulu."
                                return@launch
                            }
                            if (!hasValidatedInternet(context)) {
                                purchaseError = "Koneksi internet terputus. Pembayaran belum dikirim. Sambungkan internet dan periksa Riwayat sebelum mencoba kembali."
                                return@launch
                            }
                            val response = payPostpaidWithPin(inquiryId)
                            val tx = response.optJSONObject("transaction")
                            val status = tx?.optString("status", "pending") ?: "pending"
                            purchaseNotice = when (status.lowercase()) {
                                "success" -> "Pembayaran Omni berhasil dikonfirmasi."
                                "failed" -> "Pembayaran Omni gagal. Periksa Riwayat."
                                else -> "Pembayaran Omni sedang diproses. Periksa Riwayat."
                            }
                            selectedProduct = null
                            inquiry = null
                            omniReviewVisible = false
                            postpaidReviewVisible = false
                            onRefresh()
                            Toast.makeText(context, purchaseNotice, Toast.LENGTH_LONG).show()
                            onOpenHistory()
                        } catch (e: Exception) {
                            if (e is kotlinx.coroutines.CancellationException) return@launch
                            // Server-side insufficient balance is still a failed transaction.
                            // Add a diagnostic marker so the reason is identifiable without
                            // showing the member the local "saldo tidak cukup" review panel.
                            val serverError = (e.message ?: "").lowercase()
                            val serverBalanceInsufficient =
                                serverError.contains("saldo") &&
                                    (serverError.contains("tidak cukup") ||
                                     serverError.contains("kurang") ||
                                     serverError.contains("insufficient"))
                            if (serverBalanceInsufficient) {
                                android.util.Log.w("NcPulsaOmni", "Payment rejected: server balance insufficient")
                            }
                            purchaseError = ""
                            // Keep the reason private; members only see a generic disruption notice.
                            purchaseNotice = "Transaksi gagal. Silakan coba beberapa saat lagi."
                            Toast.makeText(context, purchaseNotice, Toast.LENGTH_LONG).show()
                            onRefresh()
                            onOpenHistory()
                        } finally { purchaseBusy = false }
                    }
                }
            )
        } else PostpaidFlowScreen(
            modifier = Modifier.fillMaxSize(),
            reviewMode = postpaidReviewVisible,
            isDirectPostpaidService = true, // Semua layanan Pascabayar memakai alur input -> cek tagihan -> detail -> bayar/batal.
            product = currentProduct,
            destination = destination,
            inquiry = inquiry,
            busy = purchaseBusy,
            error = purchaseError,
            balance = balance,
            onDeposit = {
                if (!purchaseBusy) {
                    selectedProduct = null
                    inquiry = null
                    purchaseError = ""
                    postpaidReviewVisible = false
                    omniReviewVisible = false
                    onDeposit()
                }
            },
            onBack = {
                if (!purchaseBusy) {
                    selectedProduct = null
                    inquiry = null
                    postpaidReviewVisible = false
                    omniReviewVisible = false
                    purchaseError = ""
                    if (selectedCategory in setOf("PLN Pascabayar", "Internet Pascabayar", "GAS Pascabayar")) {
                        selectedCategory = null
                        destination = ""
                        destinationConfirmed = false
                    }
                }
            },
            onEditNumber = {
                if (!purchaseBusy && !omniReviewVisible) {
                    selectedProduct = null
                    inquiry = null
                    postpaidReviewVisible = false
                    destinationConfirmed = false
                    purchaseError = ""
                }
            },
            onCheck = {
                postpaidReviewVisible = true
                purchaseScope.launch {
                    if (purchaseBusy) return@launch
                    purchaseBusy = true
                    purchaseError = ""
                    val requestedProductId = currentProduct.optString("id")
                    val requestedDestination = destination.trim()
                    try {
                        val current = inquiry
                        val response = if (current == null) {
                            NcPulsaApi.postpaidInquiry(requestedProductId, requestedDestination, token)
                        } else {
                            NcPulsaApi.checkPostpaidInquiry(current.optString("id"), token)
                        }
                        val saved = response.optJSONObject("inquiry")
                        // Do not attach an old response to a different customer or service.
                        if (selectedProduct?.optString("id") == requestedProductId &&
                            destination.trim() == requestedDestination && !omniReviewVisible) {
                            if (saved == null) {
                                purchaseError = response.optString("message").ifBlank { "Data tagihan belum diterima dari server." }
                            } else {
                                inquiry = saved
                                postpaidReviewVisible = true
                            }
                        }
                    } catch (e: Exception) {
                        if (selectedProduct?.optString("id") == requestedProductId &&
                            destination.trim() == requestedDestination && !omniReviewVisible) {
                            purchaseError = e.message ?: "Pengecekan tagihan gagal. Periksa koneksi lalu coba lagi."
                        }
                    } finally { purchaseBusy = false }
                }
            },
            onPay = {
                purchaseScope.launch {
                    // Lock immediately, before validation or network work, so rapid
                    // taps cannot start two payment coroutines for the same inquiry.
                    if (purchaseBusy) return@launch
                    purchaseBusy = true
                    purchaseError = ""
                    try {
                        val payableInquiry = inquiry
                        val inquiryId = payableInquiry?.optString("id").orEmpty()
                        val amountDue = payableInquiry?.optLong("customer_amount") ?: 0L
                        val recordedTotal = payableInquiry?.optLong("total_amount") ?: 0L
                        if (inquiryId.isBlank() || amountDue <= 0L ||
                            recordedTotal <= 0L || amountDue < recordedTotal) {
                            purchaseError = "Nominal tagihan belum valid dari penyedia. Pembayaran dibatalkan; silakan ulangi pengecekan ID pelanggan."
                            return@launch
                        }
                        if (balance < amountDue) {
                            purchaseError = "Saldo tidak mencukupi. Total tagihan ${rupiah(amountDue)}, saldo tersedia ${rupiah(balance)}, kekurangan ${rupiah(amountDue - balance)}. Silakan isi saldo terlebih dahulu."
                            return@launch
                        }
                        if (!hasValidatedInternet(context)) {
                            purchaseError = "Koneksi internet terputus. Pembayaran belum dikirim. Sambungkan internet dan periksa Riwayat sebelum mencoba kembali."
                            return@launch
                        }
                        val response = payPostpaidWithPin(inquiryId)
                        val tx = response.optJSONObject("transaction")
                        val status = tx?.optString("status", "pending") ?: "pending"
                        purchaseNotice = when (status.lowercase()) {
                            "success" -> "Pembayaran berhasil dikonfirmasi."
                            "failed" -> "Pembayaran gagal. Periksa status transaksi melalui Riwayat."
                            else -> "Pembayaran sedang diproses. Periksa kembali melalui Riwayat."
                        }
                        selectedProduct = null
                        inquiry = null
                        onRefresh()
                        Toast.makeText(context, purchaseNotice, Toast.LENGTH_LONG).show()
                        onOpenHistory()
                    } catch (e: Exception) {
                        if (e is kotlinx.coroutines.CancellationException) return@launch
                        val message = e.message ?: "Pembayaran gagal dikirim."
                        purchaseError = message
                        val insufficient = message.contains("saldo", true) &&
                            (message.contains("cukup", true) || message.contains("kurang", true) || message.contains("insufficient", true))
                        if (insufficient) onRefresh() else onOpenHistory()
                    } finally { purchaseBusy = false }
                }
            }
        )
        }
    }
    if (currentProduct != null && !isPostpaidCatalogProduct(currentProduct)) {
        val mobilePurchase = selectedCategory == "Pulsa" || selectedCategory == "Paket Data" || selectedCategory == "Paket Telepon" || selectedCategory == "Paket SMS & Telepon" || selectedCategory == "E-Wallet" || selectedCategory == "Voucher" || selectedCategory == "Aktivasi Voucher" || selectedCategory == "Aktivasi Perdana"
        val mobileNumberValid = destination.filter(Char::isDigit).length in 10..13
        PrepaidConfirmationSheet(
            product = currentProduct,
            token = token,
            memberId = memberUsername,
            destination = destination,
            busy = purchaseBusy,
            error = purchaseError,
            balance = balance,
            onDeposit = {
                if (!purchaseBusy) {
                    selectedProduct = null
                    inquiry = null
                    purchaseError = ""
                    postpaidReviewVisible = false
                    omniReviewVisible = false
                    onDeposit()
                }
            },
            canBuy = destination.isNotBlank() && (!mobilePurchase || mobileNumberValid),
            onLater = {
                if (!purchaseBusy) {
                    selectedProduct = null
                    inquiry = null
                    purchaseError = ""
                }
            },
            onBuy = { transactionPin ->
                purchaseScope.launch {
                    purchaseBusy = true
                    purchaseError = ""
                    purchaseNotice = ""
                    try {
                        val productId = currentProduct.optString("id").trim()
                        val target = destination.trim()
                        val sellingPrice = currentProduct.optLong("selling_price", 0L)
                        if (productId.isBlank() || target.isBlank() || sellingPrice <= 0L) {
                            purchaseError = when {
                                productId.isBlank() -> "ID produk tidak valid. Muat ulang katalog sebelum membeli."
                                target.isBlank() -> "Nomor tujuan belum diisi."
                                else -> "Harga produk tidak valid. Pembelian dibatalkan agar saldo tetap aman."
                            }
                            return@launch
                        }
                        // Use a collision-resistant preference key. Migrate the older
                        // hash-based key so an unresolved request keeps its idempotency key
                        // across an app update instead of accidentally creating a new order.
                        val legacyAttemptKey = "prepaid_" + (productId + "|" + target).hashCode()
                        val attemptDigest = MessageDigest.getInstance("SHA-256")
                            .digest((productId + "|" + target).toByteArray(Charsets.UTF_8))
                            .joinToString("") { byte -> "%02x".format(byte.toInt() and 0xff) }
                        val attemptKey = "prepaid_v2_" + attemptDigest
                        val savedKey = purchasePrefs.getString(attemptKey, null)
                            ?: purchasePrefs.getString(legacyAttemptKey, null)
                        val idempotencyKey = savedKey
                            ?: ("APP_" + java.util.UUID.randomUUID().toString().replace("-", ""))
                        purchasePrefs.edit().putString(attemptKey, idempotencyKey).remove(legacyAttemptKey).apply()
                        if (!hasValidatedInternet(context)) {
                            purchaseError = "Koneksi internet terputus. Transaksi belum dikirim. Sambungkan internet lalu periksa Riwayat sebelum mencoba kembali."
                            return@launch
                        }
                        val response = NcPulsaApi.buyPrepaid(productId, target, idempotencyKey, token, transactionPin)
                        val tx = response.optJSONObject("transaction")
                        val status = tx?.optString("status", "pending") ?: "pending"
                        purchaseNotice = when (status.lowercase()) {
                            "success" -> "Transaksi berhasil dikonfirmasi."
                            "failed" -> "Transaksi gagal. Saldo dikembalikan."
                            else -> "Transaksi masih diproses. Periksa kembali melalui Riwayat."
                        }
                        if (status.equals("success", true) || status.equals("failed", true)) {
                            purchasePrefs.edit().remove(attemptKey).remove("active_product_name").remove("active_destination").apply()
                        }
                        selectedProduct = null
                        inquiry = null
                        onRefresh()
                        onOpenHistory()
                    } catch (e: Exception) {
                        val message = e.message ?: "Permintaan transaksi gagal."
                        val wrongPin = isWrongTransactionPinError(message)
                        if (wrongPin) {
                            BiometricPinVault.clear(context, memberUsername)
                        }
                        purchaseError = message
                        if (!wrongPin) {
                            val insufficient = message.contains("saldo", true) &&
                                (message.contains("cukup", true) || message.contains("kurang", true) || message.contains("insufficient", true))
                            if (insufficient) onRefresh() else onOpenHistory()
                        }
                    } finally {
                        purchaseBusy = false
                    }
                }
            }
        )
    }
    TransactionPinDialog(
        visible = activePinPrompt != null,
        busy = false,
        error = activePinPromptError,
        onDismiss = {
            activePinPrompt?.cancel(kotlinx.coroutines.CancellationException("Transaksi dibatalkan oleh pengguna."))
            activePinPrompt = null
        },
        onSubmit = { pin ->
            activePinPromptError = ""
            activePinPrompt?.complete(pin)
        },
        onForgotPin = { showPinResetDialog = true },
        onBiometricClick = {
            activePinPromptError = ""
            purchaseScope.launch {
                try {
                    if (!BiometricPinVault.hasCredential(context, memberUsername)) {
                        activePinPromptError = "Sidik jari belum diaktifkan. Aktifkan melalui menu PIN Transaksi."
                        return@launch
                    }
                    val activity = context as? FragmentActivity
                        ?: throw IllegalStateException("Layar biometrik tidak tersedia.")
                    val cipher = BiometricPinVault.newDecryptCipher(context, memberUsername)
                    val authenticated = authenticateWithBiometric(
                        activity, cipher, "Konfirmasi pembayaran NcPulsa",
                        "Gunakan sidik jari atau wajah untuk melanjutkan pembayaran."
                    )
                    if (authenticated) {
                        val savedPin = BiometricPinVault.decryptAfterBiometric(cipher, context, memberUsername)
                        activePinPrompt?.complete(savedPin)
                    } else {
                        activePinPromptError = "Autentikasi dibatalkan. Anda dapat memasukkan PIN secara manual."
                    }
                } catch (e: Exception) {
                    BiometricPinVault.clear(context, memberUsername)
                    activePinPromptError = e.message ?: "Sidik jari tidak dapat digunakan. Masukkan PIN secara manual."
                }
            }
        }
    )
    TransactionPinResetDialog(
        token = token,
        visible = showPinResetDialog,
        onDismiss = {
            showPinResetDialog = false
        },
        onSuccess = {
            BiometricPinVault.clear(context, memberUsername)
            showPinResetDialog = false
        }
    )
    if (showNotifications) {
        NcAlertDialog(
            onDismissRequest = { showNotifications = false },
            title = { NcPopupHeader("Notifikasi NcPulsa") },
            text = {
                Column(
                    Modifier.heightIn(max = 420.dp).verticalScroll(rememberScrollState()),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    if (notificationsLoading) CircularProgressIndicator(Modifier.size(22.dp), strokeWidth = 2.dp)
                    if (!notificationsLoading && notifications.isEmpty())
                        Text("Belum ada notifikasi transaksi.", color = Color.Gray, fontSize = 13.sp)
                    notifications.forEach { note ->
                        Card(colors = CardDefaults.cardColors(containerColor = if (note.optString("read_at").isBlank()) Color(0xFFE4F7F9) else Color(0xFFF8FAFC))) {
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
}

@Composable
private fun AppMark() {
    Box(
        Modifier
            .size(54.dp)
            .border(1.5.dp, Color.White.copy(alpha = 0.9f), RoundedCornerShape(50))
            .background(
                Brush.linearGradient(listOf(Color(0xFF17A2B8), Color(0xFF17A2B8))),
                RoundedCornerShape(50)
            ),
        contentAlignment = Alignment.Center
    ) {
        Text("N", color = Color.White, fontSize = 31.sp, fontWeight = FontWeight.Black)
    }
}

@Composable
private fun PhotoBanner(imageRes: Int) {
    Card(shape = RoundedCornerShape(16.dp), modifier = Modifier.width(280.dp).height(110.dp)) {
        Image(
            painter = painterResource(imageRes),
            contentDescription = "Banner promosi NcPulsa",
            contentScale = ContentScale.Crop,
            modifier = Modifier.fillMaxSize()
        )
    }
}

private fun categoryShortcutImage(label: String): String? = when {
    label.contains("Pulsa", true) && !label.contains("SMS", true) -> "pulsa"
    label.equals("Data", true) -> "data"
    (label.equals("Token", true) || label.contains("Token PLN", true)) -> "pln"
    label.equals("Game", true) -> "game"
    label.equals("DANA", true) -> "dana"
    label.equals("OVO", true) -> "ovo"
    label.contains("GoPay", true) -> "go_pay"
    label.contains("E-Wallet", true) -> "wallet"
    label.contains("SMS", true) || label.contains("Telp", true) || label.contains("Telepon", true) -> "smstelp"
    label.equals("Voucher", true) || label.equals("A Voucher", true) || label.contains("Aktivasi Voucher", true) -> "vc"
    label.contains("Perdana", true) -> "menu"
    (label.startsWith("PLN", true) || label.contains("Bayar PLN", true)) -> "pln_pascabayar"
    label.contains("Internet", true) || label.startsWith("Net", true) -> "internetpasca"
    label.contains("TV", true) -> "multif"
    label.startsWith("GAS", true) -> "gas"
    label.equals("BPJS", true) -> "bpjs"
    label.contains("PDHM", true) || label.contains("PDAM", true) -> "pdam"
    label.equals("Omni", true) -> "omni"
    label.contains("Lainnya", true) -> "lainnya"
    else -> null
}

@Composable
private fun CategoryIcon(
    iconUrl: String?,
    label: String,
    fallback: androidx.compose.ui.graphics.vector.ImageVector,
    modifier: Modifier = Modifier
) {
    val context = LocalContext.current
    var bitmap by remember(iconUrl) { mutableStateOf<Bitmap?>(null) }
    LaunchedEffect(iconUrl) {
        bitmap = if (iconUrl.isNullOrBlank()) null else loadCategoryIcon(context, iconUrl)
    }
    if (bitmap != null) {
        Image(
            bitmap = bitmap!!.asImageBitmap(),
            contentDescription = label,
            contentScale = ContentScale.Fit,
            modifier = modifier
        )
    } else {
        val imageName = categoryShortcutImage(label)
        val imageRes = imageName?.let { context.resources.getIdentifier(it, "drawable", context.packageName) } ?: 0
        if (imageRes != 0) {
            Image(painter = painterResource(imageRes), contentDescription = label, contentScale = ContentScale.Fit, modifier = modifier)
        } else {
            Icon(fallback, contentDescription = label, tint = Blue, modifier = modifier)
        }
    }
}

private suspend fun loadCategoryIcon(context: Context, rawUrl: String): Bitmap? =
    withContext(Dispatchers.IO) {
        val iconUrl = rawUrl.trim()
        if (!iconUrl.startsWith("https://", ignoreCase = true)) return@withContext null
        val cacheDirectory = File(context.cacheDir, "category-icons")
        val cacheKey = java.security.MessageDigest.getInstance("SHA-256")
            .digest(iconUrl.toByteArray(Charsets.UTF_8))
            .joinToString("") { "%02x".format(it) }
        val cachedFile = File(cacheDirectory, "$cacheKey.img")
        if (cachedFile.isFile && cachedFile.length() in 1L..1_500_000L) {
            BitmapFactory.decodeFile(cachedFile.absolutePath)?.let { return@withContext it }
        }
        val connection = (URL(iconUrl).openConnection() as? java.net.HttpURLConnection)
            ?: return@withContext null
        try {
            connection.instanceFollowRedirects = false
            connection.connectTimeout = 7000
            connection.readTimeout = 7000
            connection.setRequestProperty("Accept", "image/*")
            if (connection.responseCode !in 200..299) return@withContext null
            if (!connection.contentType.orEmpty().lowercase().startsWith("image/")) return@withContext null
            if (connection.contentLength > 1_500_000) return@withContext null
            val output = ByteArrayOutputStream()
            connection.inputStream.use { input ->
                val buffer = ByteArray(8192)
                var total = 0
                while (true) {
                    val count = input.read(buffer)
                    if (count < 0) break
                    total += count
                    if (total > 1_500_000) return@withContext null
                    output.write(buffer, 0, count)
                }
            }
            val bytes = output.toByteArray()
            val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
            if (bounds.outWidth <= 0 || bounds.outHeight <= 0 ||
                bounds.outWidth > 4096 || bounds.outHeight > 4096
            ) return@withContext null
            var sampleSize = 1
            while (maxOf(bounds.outWidth, bounds.outHeight) / sampleSize > 512) sampleSize *= 2
            val decodeOptions = BitmapFactory.Options().apply { inSampleSize = sampleSize }
            val decoded = BitmapFactory.decodeByteArray(bytes, 0, bytes.size, decodeOptions)
                ?: return@withContext null
            cacheDirectory.mkdirs()
            runCatching { cachedFile.writeBytes(bytes) }
            decoded
        } catch (_: Exception) {
            null
        } finally {
            connection.disconnect()
        }
    }


private data class MemberCategoryShortcut(
    val label: String,
    val icon: androidx.compose.ui.graphics.vector.ImageVector,
    val iconUrl: String? = null
)

@Composable
private fun CategoryShortcutGrid(
    entries: List<MemberCategoryShortcut>,
    onClick: (String) -> Unit
) {
    entries.filter { it.label.isNotBlank() }
        .distinctBy { it.label.trim().lowercase() }
        .chunked(4)
        .forEach { rowEntries ->
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                rowEntries.forEach { entry ->
                    CategoryShortcut(entry.label, entry.icon, entry.iconUrl) {
                        onClick(entry.label)
                    }
                }
                repeat(4 - rowEntries.size) {
                    Spacer(Modifier.width(72.dp).height(108.dp))
                }
            }
        }
}

@Composable
private fun CategoryShortcut(
    label: String,
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    iconUrl: String? = null,
    onClick: () -> Unit
) {
    Surface(
        onClick = onClick,
        shape = RoundedCornerShape(20.dp),
        color = Color.White,
        shadowElevation = 0.dp,
        modifier = Modifier.width(72.dp).heightIn(min = 108.dp)
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .background(Brush.linearGradient(listOf(Color.White, Color(0xFFF2FAFB))))
                .padding(horizontal = 3.dp, vertical = 7.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(5.dp, Alignment.CenterVertically)
        ) {
            CategoryIcon(iconUrl, label, icon, Modifier.size(48.dp))
            Text(
                label.trim(),
                color = Navy,
                fontSize = if (label.length > 18) 8.sp else 9.sp,
                fontWeight = FontWeight.SemiBold,
                softWrap = true,
                textAlign = TextAlign.Center,
                lineHeight = 9.sp
            )
        }
    }
}

private fun receiptValue(transaction: JSONObject, vararg keys: String): String {
    for (key in keys) {
        val value = transaction.optString(key).trim()
        if (value.isNotBlank() && value != "null" && value != "0") return value
    }
    return "-"
}

private fun receiptMoney(transaction: JSONObject, vararg keys: String): Long? {
    for (key in keys) {
        if (transaction.has(key) && !transaction.isNull(key)) {
            val value = transaction.optLong(key, Long.MIN_VALUE)
            if (value != Long.MIN_VALUE) return value
        }
    }
    return null
}

private fun parsePlnNominal(productName: String): Long? {
    val match = Regex("(?<!\\d)(\\d{1,3}(?:[.,]\\d{3})+|\\d{4,})(?!\\d)").find(productName) ?: return null
    return match.value.replace(".", "").replace(",", "").toLongOrNull()
}

private fun formatPlnMoney(value: Long?): String = value?.let {
    "Rp " + NumberFormat.getNumberInstance(Locale("id", "ID")).format(it.coerceAtLeast(0L))
} ?: "-"

private fun formatReceiptDate(raw: String): String {
    return try {
        val input = java.text.SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss", Locale.US)
        input.timeZone = java.util.TimeZone.getTimeZone("UTC")
        val date = input.parse(raw.take(19)) ?: return raw
        java.text.SimpleDateFormat("dd/MM/yyyy HH:mm:ss", Locale.US).format(date) + " (CU)"
    } catch (_: Exception) { raw }
}

private fun formatThermalReceipt(shopName: String, transaction: JSONObject, price: Long, columns: Int, adminFee: Long = 0L): String {
    val finalPrice = (price + adminFee.coerceAtLeast(0L)).coerceAtLeast(0L)
    val width = columns.coerceIn(24, 48)
    val labelWidth = 12
    val valueWidth = (width - labelWidth - 3).coerceAtLeast(8)
    val out = StringBuilder()
    val printedFields = mutableSetOf<String>()
    fun centered(value: String) {
        // Never truncate long centered headings or footer text; wrap them to paper width.
        val wrapped = mutableListOf<String>()
        value.split("\n").forEach { paragraph ->
            var rest = paragraph
            if (rest.isEmpty()) {
                wrapped.add("")
            } else {
                while (rest.length > width) {
                    val splitAt = rest.lastIndexOf(' ', width).let { if (it > 0) it else width }
                    wrapped.add(rest.substring(0, splitAt).trimEnd())
                    rest = rest.substring(splitAt).trimStart()
                }
                wrapped.add(rest)
            }
        }
        wrapped.forEach { line ->
            out.appendLine(" ".repeat(((width - line.length) / 2).coerceAtLeast(0)) + line)
        }
    }
    fun receiptFooter() {
        // One shared footer policy is used by thermal, PNG, and the in-app preview.
        val footerMarkers = listOf(
            "terima kasih", "thank you", "powered by", "call center",
            "customer service", "simpan struk", "tanda bukti pembayaran"
        )
        val renderedReceipt = out.toString().lowercase(Locale.ROOT)
        if (footerMarkers.any { renderedReceipt.contains(it) }) return

        val payloads = listOfNotNull(
            transaction,
            transaction.optJSONObject("provider_receipt"),
            transaction.optJSONObject("desc")
        )
        val footerKeys = listOf(
            "footer", "receipt_footer", "provider_footer",
            "closing", "closing_message", "thank_you"
        )
        var providerFooter = payloads.asSequence()
            .flatMap { payload -> footerKeys.asSequence().map { key -> payload.optString(key).trim() } }
            .firstOrNull { it.isNotBlank() && it != "null" }

        if (providerFooter.isNullOrBlank()) {
            val fields = transaction.optJSONObject("provider_receipt")?.optJSONArray("fields")
            if (fields != null) {
                for (index in 0 until fields.length()) {
                    val item = fields.optJSONObject(index) ?: continue
                    val label = item.optString("label").lowercase(Locale.ROOT)
                    if (label.contains("footer") || label.contains("closing") || label.contains("thank")) {
                        val value = item.optString("value").trim()
                        if (value.isNotBlank() && value != "null") {
                            providerFooter = value
                            break
                        }
                    }
                }
            }
        }

        if (!providerFooter.isNullOrBlank()) {
            out.appendLine()
            centered(providerFooter)
            return
        }

        out.appendLine()
        centered("Terima kasih telah menggunakan")
        centered("layanan " + shopName.ifBlank { "NC PULSA" })
    }
    fun field(label: String, rawValue: String) {
        printedFields.add(label.trim().uppercase())
        // Keep every label, including SN/REFF, in the same fixed-width label column.
        val prefix = label.padEnd(labelWidth) + " : "
        val fieldValueWidth = (width - prefix.length).coerceAtLeast(8)
        val lines = mutableListOf<String>()
        // Provider payloads sometimes include the field label inside serial_number.
        // Strip repeated SN/REFF prefixes so the formatter prints the label only once.
        val displayValue = if (label.trim().equals("SN/REFF", ignoreCase = true)) {
            rawValue.replace(
                Regex("^(?:\\s*SN\\s*/\\s*REFF\\s*[:：-]\\s*)+", RegexOption.IGNORE_CASE),
                ""
            ).trim().ifBlank { "-" }
        } else rawValue
        val paragraphs = displayValue.ifBlank { "-" }.replace("\r\n", "\n").replace('\r', '\n').split('\n')
        paragraphs.forEach { paragraph ->
            var rest = paragraph
            if (rest.isEmpty()) {
                lines.add("")
            } else {
                while (rest.length > fieldValueWidth) {
                    val candidate = rest.lastIndexOf(' ', fieldValueWidth)
                    val splitAt = if (candidate >= fieldValueWidth / 2) candidate else fieldValueWidth
                    lines.add(rest.substring(0, splitAt).trimEnd())
                    rest = rest.substring(splitAt).trimStart()
                }
                lines.add(rest)
            }
        }
        if (lines.isEmpty()) lines.add("-")
        out.appendLine(prefix + lines.first())
        lines.drop(1).forEach { out.appendLine(" ".repeat(prefix.length) + it) }
    }
    fun money(value: Long?): String = formatPlnMoney(value)
    fun receiptRupiah(value: Long): String = formatPlnMoney(value)
    fun providerValue(vararg keys: String): String {
        val direct = receiptValue(transaction, *keys)
        if (direct != "-") return direct
        val desc = transaction.optJSONObject("desc")
        if (desc != null) {
            val nested = receiptValue(desc, *keys)
            if (nested != "-") return nested
        }
        val providerData = transaction.optJSONObject("provider_receipt")
        if (providerData != null) {
            val nested = receiptValue(providerData, *keys)
            if (nested != "-") return nested
        }
        return "-"
    }
    var detailSectionStarted = false
    fun beginDetailSection() {
        if (detailSectionStarted) return
        out.appendLine()
        out.appendLine("-".repeat(width))
        centered("RINCIAN TAGIHAN")
        out.appendLine("-".repeat(width))
        detailSectionStarted = true
    }
    fun formattedDetailValue(label: String, value: String): String {
        return if (label in setOf("DENDA", "TAGIHAN") && value.matches(Regex("[0-9][0-9.,]*"))) {
            val amount = value.replace(Regex("[^0-9]"), "").toLongOrNull()
            if (amount != null) java.text.NumberFormat.getNumberInstance(Locale("id", "ID")).format(amount) else value
        } else value
    }
    fun detailField(label: String, value: String) {
        if (value.isBlank() || value == "-") return
        beginDetailSection()
        field(label, formattedDetailValue(label, value))
    }
    fun optionalDetailProviderField(label: String, vararg keys: String) {
        val value = providerValue(*keys)
        if (value != "-") detailField(label, value)
    }
    fun optionalProviderField(label: String, vararg keys: String) {
        val value = providerValue(*keys)
        if (value != "-") field(label, value)
    }
    fun providerReceiptFields() {
        val fields = transaction.optJSONObject("provider_receipt")?.optJSONArray("fields") ?: return
        val standardLabels = setOf("REFERENSI", "METER", "METER AWAL", "METER AKHIR", "PEMAKAIAN", "DENDA", "TAGIHAN", "PERIODE",
            "ALAMAT", "JATUH TEMPO", "JUMLAH PESERTA", "TAHUN PAJAK", "KELURAHAN",
            "KECAMATAN", "KAB/KOTA", "PROVINSI", "KODE IURAN", "PROGRAM",
            "KANTOR CABANG", "TGL EFEKTIF", "TGL EXPIRED", "NO REGISTRASI",
            "TGL REGISTRASI")
        val seen = mutableSetOf<String>()
        for (index in 0 until fields.length()) {
            val item = fields.optJSONObject(index) ?: continue
            val label = item.optString("label").trim().uppercase()
            val value = item.optString("value").trim()
            val isDetailField = item.optString("key").startsWith("detail_")
            if (label.isBlank() || value.isBlank() || label !in standardLabels ||
                (!isDetailField && (printedFields.contains(label) || !seen.add(label)))) continue
            detailField(label, value)
        }
    }
    val productName = transaction.optString("product_name", "")
    val productType = transaction.optString("product_type", "").lowercase()
    val isPostpaidType = productType in setOf("postpaid", "pascabayar", "pasca-bayar", "post paid")
    val isPlnProduct = productName.contains("pln", true) ||
        productName.contains("listrik", true) ||
        productName.contains("token", true)
    // Pertahankan format khusus untuk Token PLN dan tagihan PLN pascabayar.
    val isPlnPostpaid = isPostpaidType && isPlnProduct
    val isPlnToken = !isPostpaidType && isPlnProduct
    val date = formatReceiptDate(transaction.optString("created_at", "-"))
    centered("** " + (shopName.ifBlank { "NC PULSA" }.uppercase()) + " **")
    centered(date)

    if (isPlnToken) {
        centered("STRUK PEMBELIAN LISTRIK")
        centered("PRABAYAR")
        out.appendLine()
        // Provider SN may contain TOKEN/NAMA/TARIF/DAYA/KWH; print each value in its own field.
        val serialNumber = receiptValue(transaction, "serial_number", "token", "pln_token")
        val serialParts = serialNumber.split('/').map { it.trim() }
        val token = serialParts.firstOrNull().orEmpty().ifBlank { serialNumber }
        val snCustomerName = serialParts.getOrNull(1).orEmpty()
        val snTariffPower = serialParts.drop(2).take(2).filter { it.isNotBlank() }.joinToString("/")
        val snKwh = serialParts.lastOrNull()?.takeIf { it.contains("kwh", true) }.orEmpty()
        fun receiptRupiah(value: Long): String =
            "Rp " + java.text.NumberFormat.getNumberInstance(Locale("id", "ID")).format(value.coerceAtLeast(0L))
        field("IDPEL", receiptValue(transaction, "customer_no", "destination"))
        field("NAMA", receiptValue(transaction, "customer_name", "name").takeUnless { it == "-" } ?: snCustomerName.ifBlank { "-" })
        field("TRF/DAYA", receiptValue(transaction, "segment_power", "tariff", "power", "daya").takeUnless { it == "-" } ?: snTariffPower.ifBlank { "-" })
        val nominal = parsePlnNominal(productName)
            ?: receiptMoney(transaction, "nominal", "token_amount", "product_nominal", "amount")
            ?: price.coerceAtLeast(0L)
        field("NOMINAL", receiptRupiah(nominal))
        field("JML KWH", receiptValue(transaction, "kwh", "kwh_amount", "quantity_kwh").takeUnless { it == "-" } ?: snKwh.ifBlank { "-" })
        if (adminFee > 0L) field("ADMIN PPOB", receiptRupiah(adminFee))
        out.appendLine("-".repeat(width))
        field("TOTAL BAYAR", receiptRupiah(nominal + adminFee.coerceAtLeast(0L)))
        out.appendLine()
        centered("-- TOKEN --")
        out.appendLine()
        val tokenDigits = token.filter { it.isDigit() }
        // Preserve the PLN token's hyphen separators. For a 20-digit token,
        // format five groups of four digits and split after the third group (12+8).
        // The line break replaces only the separator at the wrap boundary.
        val tokenGroups = tokenDigits.chunked(4)
        val tokenParts = when {
            tokenDigits.length == 20 -> listOf(
                tokenGroups.take(3).joinToString("-"),
                tokenGroups.drop(3).joinToString("-")
            )
            tokenDigits.length in 1..12 -> listOf(tokenGroups.joinToString("-"))
            tokenDigits.length in 13..24 -> {
                val splitAt = minOf(3, tokenGroups.size)
                listOf(
                    tokenGroups.take(splitAt).joinToString("-"),
                    tokenGroups.drop(splitAt).joinToString("-")
                )
            }
            tokenDigits.length > 24 -> {
                val splitAt = (tokenGroups.size + 1) / 2
                listOf(
                    tokenGroups.take(splitAt).joinToString("-"),
                    tokenGroups.drop(splitAt).joinToString("-")
                )
            }
            else -> listOf(token.trim())
        }
        tokenParts.take(2).filter { it.isNotBlank() }.forEach { centered(it) }
        out.appendLine()
        centered("Info Hubungi Call Center 123")
        centered("Atau Hubungi PLN Terdekat")
        receiptFooter()
        return out.toString()
    }

    if (isPlnPostpaid) {
        centered("STRUK PEMBAYARAN TAGIHAN")
        centered("LISTRIK")
        out.appendLine()
        field("IDPEL", receiptValue(transaction, "customer_no", "destination"))
        field("NAMA", receiptValue(transaction, "customer_name", "name"))
        field("TRF/DAYA", receiptValue(transaction, "tariff", "segment_power", "power", "daya"))
        field("TAGIHAN", money(receiptMoney(transaction, "bill_amount", "customer_amount")))
        optionalProviderField("PLN REFF", "pln_ref", "pln_reff", "reference_number", "pln_reference")
        field("BL/TH", receiptValue(transaction, "bill_period", "period", "periode"))
        optionalDetailProviderField("STD MTR", "meter_reading", "meter_start_end", "std_mtr")
        optionalDetailProviderField("METER AWAL", "meter_awal", "meter_start")
        optionalDetailProviderField("METER AKHIR", "meter_akhir", "meter_end")
        optionalDetailProviderField("PEMAKAIAN", "usage", "pemakaian")
        optionalDetailProviderField("DENDA", "denda", "penalty")
        providerReceiptFields()
        field("BIAYA ADM", money(receiptMoney(transaction, "admin_fee", "admin")))
        if (adminFee > 0L) field("ADMIN PPOB", receiptRupiah(adminFee))
        field("TOTAL BAYAR", receiptRupiah(finalPrice))
        out.appendLine()
        centered("Info Hubungi Call Center 123")
        centered("Atau Hubungi PLN Terdekat")
        receiptFooter()
        return out.toString()
    }

    // All remaining postpaid services use one aligned bill-receipt layout.
    // Service-specific details are shown only when the API/history payload contains them.
    if (isPostpaidType && !isPlnProduct) {
        centered("STRUK PEMBAYARAN TAGIHAN")
        centered(productName.uppercase())
        out.appendLine()
        field("NO PELANGGAN", receiptValue(transaction, "customer_no", "destination"))
        field("NAMA", receiptValue(transaction, "customer_name", "name"))
        field("PERIODE", receiptValue(transaction, "bill_period", "period", "periode"))
        field("TAGIHAN", money(receiptMoney(transaction, "bill_amount", "customer_amount")))
        field("BIAYA ADM", money(receiptMoney(transaction, "admin_fee", "admin")))
        optionalDetailProviderField("ALAMAT", "alamat", "address")
        optionalDetailProviderField("JATUH TEMPO", "jatuh_tempo", "due_date")
        optionalDetailProviderField("TARIF", "tarif", "tariff")
        optionalDetailProviderField("JUMLAH PESERTA", "jumlah_peserta")
        optionalDetailProviderField("TAHUN PAJAK", "tahun_pajak")
        optionalDetailProviderField("KELURAHAN", "kelurahan")
        optionalDetailProviderField("KECAMATAN", "kecamatan")
        optionalDetailProviderField("KAB/KOTA", "kab_kota", "kabupaten_kota")
        optionalDetailProviderField("PROVINSI", "provinsi")
        optionalDetailProviderField("METER AWAL", "meter_awal", "meter_start")
        optionalDetailProviderField("METER AKHIR", "meter_akhir", "meter_end")
        optionalDetailProviderField("PEMAKAIAN", "usage", "pemakaian")
        optionalDetailProviderField("DENDA", "denda", "penalty")
        optionalDetailProviderField("KODE IURAN", "kode_iuran")
        optionalDetailProviderField("PROGRAM", "kode_program", "program")
        optionalDetailProviderField("KANTOR CABANG", "kantor_cabang")
        optionalDetailProviderField("TGL EFEKTIF", "tgl_efektif")
        optionalDetailProviderField("TGL EXPIRED", "tgl_expired")
        optionalDetailProviderField("NO REGISTRASI", "no_registrasi")
        optionalDetailProviderField("TGL REGISTRASI", "tanggal_registrasi")
        optionalDetailProviderField("NO REFERENSI", "no_ref", "reference_number")
        providerReceiptFields()
        if (adminFee > 0L) field("ADMIN PPOB", receiptRupiah(adminFee))
        field("TOTAL BAYAR", receiptRupiah(finalPrice))
        field("STATUS", transaction.optString("status", "success").uppercase())
        field("NO RESI", receiptValue(transaction, "provider_ref", "inquiry_ref"))
        field("SN/REFF", receiptValue(transaction, "serial_number", "reference_number", "sn"))
        out.appendLine()
        receiptFooter()
        return out.toString()
    }

    centered("STRUK PEMBELIAN")
    out.appendLine("-".repeat(width))
    field("NO RESI", transaction.optString("provider_ref", "-"))
    field("NO TUJUAN", transaction.optString("destination", "-"))
    field("PRODUK", productName.ifBlank { "-" })
    field("KETERANGAN", transaction.optString("provider_message").ifBlank { "Transaksi berhasil" })
    field("STATUS", "SUKSES")
    out.appendLine("-".repeat(width))
    centered("RINCIAN TRANSAKSI")
    out.appendLine("-".repeat(width))
    // Keep long SN/REFF values fully visible and align wrapped lines under the value.
    field("SN/REFF", transaction.optString("serial_number", "-").ifBlank { "-" })
    out.appendLine("-".repeat(width))
    if (adminFee > 0L) field("ADMIN PPOB", receiptRupiah(adminFee))
    field("TOTAL HARGA", receiptRupiah(finalPrice))
    out.appendLine("-".repeat(width))
    centered("Harap Simpan struk ini sebagai")
    centered("tanda bukti pembayaran yang sah")
    receiptFooter()
    return out.toString()
}

 
private fun renderReceiptPng(shopName: String, transaction: JSONObject, price: Long, columns: Int, adminFee: Long = 0L): Bitmap {
    val receipt = formatThermalReceipt(shopName, transaction, price, columns, adminFee)
    val width = if (columns >= 48) 616 else 424
    val padding = 20f
    val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = android.graphics.Color.BLACK
        textSize = 20f
        typeface = Typeface.create(Typeface.MONOSPACE, Typeface.NORMAL)
    }
    val lines = receipt.trimEnd().split("\n")
    val tokenHeading = lines.indexOf("-- TOKEN --")
    val tokenLineStart = if (tokenHeading >= 0) tokenHeading + 2 else lines.size
    val tokenLineIndices = (tokenLineStart until lines.size)
        .takeWhile { lines[it].isNotBlank() }
        .toSet()
    val normalHeight = 29f
    // Give shared PNG exports a token size closer to the enlarged APK preview.
    val tokenHeight = 70f
    val contentHeight = lines.indices.sumOf { if (it in tokenLineIndices) tokenHeight.toDouble() else normalHeight.toDouble() }.toFloat()
    val height = (padding * 2 + contentHeight).toInt().coerceAtLeast(200)
    return Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888).also { bitmap ->
        val canvas = Canvas(bitmap)
        canvas.drawColor(android.graphics.Color.WHITE)
        var y = padding
        lines.forEachIndexed { index, line ->
            val isTokenLine = index in tokenLineIndices && line.isNotBlank()
            paint.typeface = Typeface.create(Typeface.MONOSPACE, if (isTokenLine) Typeface.BOLD else Typeface.NORMAL)
            if (isTokenLine) {
                // Enlarge the token and only reduce it when an unusually long line must fit the paper width.
                paint.textSize = 52f
                while (paint.measureText(line) > width - (padding * 2) && paint.textSize > 28f) {
                    paint.textSize -= 1f
                }
            } else {
                paint.textSize = 20f
                // Fit unusually long Unicode/provider text to the bitmap instead of clipping it.
                val availableWidth = width - (padding * 2)
                while (paint.measureText(line) > availableWidth && paint.textSize > 12f) {
                    paint.textSize -= 1f
                }
            }
            val x = if (isTokenLine) (width - paint.measureText(line)) / 2f else padding
            y += if (isTokenLine) 54f else 24f
            canvas.drawText(line, x.coerceAtLeast(padding), y, paint)
            y += if (isTokenLine) 16f else 5f
        }
    }
}

private fun saveReceiptPng(context: android.content.Context, bitmap: Bitmap): Uri {
    val filename = "NcPulsa_Struk_${System.currentTimeMillis()}.png"
    val values = ContentValues().apply {
        put(MediaStore.Images.Media.DISPLAY_NAME, filename)
        put(MediaStore.Images.Media.MIME_TYPE, "image/png")
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/NcPulsa")
            put(MediaStore.Images.Media.IS_PENDING, 1)
        } else {
            val directory = java.io.File(
                Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_PICTURES),
                "NcPulsa"
            )
            if (!directory.exists()) directory.mkdirs()
            put(MediaStore.Images.Media.DATA, java.io.File(directory, filename).absolutePath)
        }
    }
    val collection = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q)
        MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
    else MediaStore.Images.Media.EXTERNAL_CONTENT_URI
    val uri = context.contentResolver.insert(collection, values)
        ?: throw IllegalStateException("Gagal menyiapkan penyimpanan gambar.")
    try {
        context.contentResolver.openOutputStream(uri)?.use { output ->
            if (!bitmap.compress(Bitmap.CompressFormat.PNG, 100, output))
                throw IllegalStateException("Gagal membuat gambar PNG.")
        } ?: throw IllegalStateException("Tidak dapat membuka file gambar.")
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val ready = ContentValues().apply { put(MediaStore.Images.Media.IS_PENDING, 0) }
            context.contentResolver.update(uri, ready, null, null)
        }
        return uri
    } catch (e: Exception) {
        context.contentResolver.delete(uri, null, null)
        throw e
    }
}

private fun shareReceiptPng(context: android.content.Context, uri: Uri) {
    val intent = Intent(Intent.ACTION_SEND).apply {
        type = "image/png"
        putExtra(Intent.EXTRA_STREAM, uri)
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    }
    context.startActivity(Intent.createChooser(intent, "Bagikan struk NcPulsa"))
}

private class TornReceiptShape : Shape {
    override fun createOutline(
        size: androidx.compose.ui.geometry.Size,
        layoutDirection: androidx.compose.ui.unit.LayoutDirection,
        density: androidx.compose.ui.unit.Density
    ): Outline {
        val path = Path()
        val teeth = (size.width / 12f).toInt().coerceAtLeast(8)
        val depth = 6f
        path.moveTo(0f, depth)
        for (i in 0..teeth) {
            val x = size.width * i / teeth
            path.lineTo(x, if (i % 2 == 0) 0f else depth)
        }
        path.lineTo(size.width, size.height - depth)
        for (i in teeth downTo 0) {
            val x = size.width * i / teeth
            path.lineTo(x, size.height - if (i % 2 == 0) 0f else depth)
        }
        path.close()
        return Outline.Generic(path)
    }
}

@Composable
private fun TransactionsScreen(token: String, shopName: String, modifier: Modifier = Modifier, onReceiptPreviewChange: (Boolean) -> Unit, onBack: () -> Unit) {
    var items by remember { mutableStateOf(emptyList<JSONObject>()) }
    var walletItems by remember { mutableStateOf(emptyList<JSONObject>()) }
    var walletLoading by remember { mutableStateOf(false) }
    var walletError by remember { mutableStateOf("") }
    var selectedHistoryTab by remember { mutableIntStateOf(0) }
    var historySearch by remember { mutableStateOf("") }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf("") }
    var refresh by remember { mutableIntStateOf(0) }
    var printerError by remember { mutableStateOf("") }
    var printingAddress by remember { mutableStateOf("") }
    var pngBusyId by remember { mutableStateOf("") }
    var pngMessage by remember { mutableStateOf("") }
    val context = LocalContext.current
    val clipboard = LocalClipboardManager.current
    var selectedDetailItemId by remember { mutableStateOf("") }
    var selectedDetailItem by remember { mutableStateOf<JSONObject?>(null) }
    var showPrinterSettings by remember { mutableStateOf(false) }
    var receiptPreviewItemId by remember { mutableStateOf("") }
    LaunchedEffect(receiptPreviewItemId) { onReceiptPreviewChange(receiptPreviewItemId.isNotBlank()) }
    BackHandler(enabled = receiptPreviewItemId.isNotBlank()) {
        receiptPreviewItemId = ""
        printerError = ""
        pngMessage = ""
    }
    BackHandler(enabled = selectedDetailItemId.isNotBlank() && receiptPreviewItemId.isBlank()) {
        selectedDetailItemId = ""
        selectedDetailItem = null
    }
    var pairedPrinters by remember { mutableStateOf(emptyList<PairedPrinter>()) }
    var selectedPrinterAddress by remember { mutableStateOf<String?>(null) }
    var printerSettingsMessage by remember { mutableStateOf("") }
    var paperColumns by remember { mutableIntStateOf(32) }
    val printerPrefs = remember { context.getSharedPreferences("ncpulsa_printer", 0) }
    val bluetoothSettingsPermission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) {
            try {
                pairedPrinters = BluetoothReceiptPrinter.pairedDevices(context)
                printerSettingsMessage = if (pairedPrinters.isEmpty()) "Belum ada perangkat yang dipasangkan. Pasangkan printer melalui Bluetooth HP." else "Pilih printer yang akan disimpan."
            } catch (e: Exception) {
                printerSettingsMessage = e.message ?: "Gagal membaca perangkat Bluetooth."
            }
        } else printerSettingsMessage = "Izin Bluetooth diperlukan untuk memilih printer."
    }
    LaunchedEffect(Unit) {
        selectedPrinterAddress = printerPrefs.getString("printer_address", null)
        paperColumns = printerPrefs.getInt("paper_columns", 32).coerceIn(32, 48)
    }
    // Sambungkan ulang otomatis ke printer terakhir saat preview struk dibuka.
    // Alamat dan profil kertas tetap tersimpan meskipun aplikasi ditutup.
    LaunchedEffect(selectedPrinterAddress, receiptPreviewItemId) {
        val address = selectedPrinterAddress
        if (receiptPreviewItemId.isNotBlank() && !address.isNullOrBlank() &&
            !BluetoothReceiptPrinter.isConnected(address)
        ) {
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
                    ContextCompat.checkSelfPermission(context, Manifest.permission.BLUETOOTH_CONNECT) != PackageManager.PERMISSION_GRANTED
                ) {
                    printerError = "Izinkan akses Bluetooth untuk menyambungkan printer tersimpan."
                } else {
                    BluetoothReceiptPrinter.connect(context, address)
                    printerError = "Printer tersimpan siap digunakan."
                }
            } catch (e: Exception) {
                printerError = "Gagal menyambungkan printer tersimpan: ${e.message ?: "periksa Bluetooth"}"
            }
        }
    }
    fun scanPairedPrinters() {
        try {
            pairedPrinters = BluetoothReceiptPrinter.pairedDevices(context)
            printerSettingsMessage = if (pairedPrinters.isEmpty()) "Belum ada perangkat yang dipasangkan. Pasangkan printer melalui Bluetooth HP." else "Pilih printer yang akan disimpan."
        } catch (e: Exception) {
            printerSettingsMessage = e.message ?: "Gagal membaca perangkat Bluetooth."
            pairedPrinters = emptyList()
        }
    }
    val scope = rememberCoroutineScope()
    LaunchedEffect(token, refresh) {
        loading = true
        error = ""
        try {
            val response = NcPulsaApi.transactions(token)
            val rows = response.optJSONArray("items")
            items = (0 until (rows?.length() ?: 0)).mapNotNull { rows?.optJSONObject(it) }
            val attemptPrefs = context.getSharedPreferences("ncpulsa_purchase", 0)
            items.groupBy { it.optString("product_id") + "|" + it.optString("destination") }.values.forEach { matching ->
                val latest = matching.firstOrNull()
                if (latest != null && (latest.optString("status").equals("success", true) || latest.optString("status").equals("failed", true))) {
                    attemptPrefs.edit().remove("prepaid_" + (latest.optString("product_id") + "|" + latest.optString("destination")).hashCode()).apply()
                }
            }
        } catch (e: Exception) {
            error = e.message ?: "Riwayat transaksi gagal dimuat."
        } finally { loading = false }
    }
    LaunchedEffect(token, refresh, selectedHistoryTab) {
        if (selectedHistoryTab == 2) {
            walletLoading = true
            walletError = ""
            try {
                val response = NcPulsaApi.walletLedger(token)
                val rows = response.optJSONArray("items")
                walletItems = (0 until (rows?.length() ?: 0)).mapNotNull { rows?.optJSONObject(it) }
            } catch (e: Exception) {
                walletError = e.message ?: "Mutasi saldo gagal dimuat."
            } finally {
                walletLoading = false
            }
        }
    }
    if (receiptPreviewItemId.isNotBlank()) {
        val receiptItem = items.firstOrNull { it.optString("id") == receiptPreviewItemId }
        if (receiptItem != null) {
            val editedSellingPrice = receiptItem.optLong("selling_price", 0L)
            val receiptProductType = receiptItem.optString("product_type", "").lowercase()
            val isPostpaidReceipt = receiptProductType in setOf("postpaid", "pascabayar", "pasca-bayar", "post paid")
            val isPlnReceipt = receiptItem.optString("product_name", "").let {
                it.contains("pln", true) || it.contains("listrik", true) || it.contains("token", true)
            }
            val receiptKindLabel = when {
                isPlnReceipt && isPostpaidReceipt -> "STRUK PLN PASCABAYAR"
                isPlnReceipt -> "STRUK TOKEN PLN"
                isPostpaidReceipt -> "STRUK PASCABAYAR"
                else -> "STRUK PRABAYAR"
            }
            val adminFeePrefKey = if (isPostpaidReceipt) "receipt_admin_fee_postpaid" else "receipt_admin_fee_prepaid"
            val adminFeeLabel = if (isPostpaidReceipt) "Admin Khusus PPOB Pascabayar" else "Admin Khusus PPOB Prabayar"
            var showAdminFeeDialog by remember(receiptPreviewItemId) { mutableStateOf(false) }
            var selectedAdminFee by remember(receiptPreviewItemId, adminFeePrefKey) {
                mutableIntStateOf(printerPrefs.getInt(adminFeePrefKey, 0).coerceIn(0, 15000))
            }
            val adminFeeOptions = listOf(0, 1000, 1600, 1800, 2000, 2500, 3000, 3500, 4000, 4500, 5000, 6500, 7500, 10000, 12500, 15000)
            val receiptPreviewText = formatThermalReceipt(shopName, receiptItem, editedSellingPrice, paperColumns, selectedAdminFee.toLong())
            val receiptLines = receiptPreviewText.lines()
            val tokenMarkerIndex = receiptLines.indexOfFirst { it.trim() == "-- TOKEN --" }
            val tokenStartIndex = if (tokenMarkerIndex >= 0) tokenMarkerIndex + 2 else -1
            val tokenEndIndex = if (tokenStartIndex >= 0) {
                (tokenStartIndex until receiptLines.size).firstOrNull { receiptLines[it].isBlank() } ?: receiptLines.size
            } else -1
            val previewTokenLines = if (tokenStartIndex >= 0 && tokenEndIndex > tokenStartIndex) {
                receiptLines.subList(tokenStartIndex, tokenEndIndex).filter { it.isNotBlank() }
            } else emptyList()
            val previewBeforeToken = if (previewTokenLines.isNotEmpty()) receiptLines.take(tokenMarkerIndex + 1).joinToString("\n") else receiptPreviewText
            val previewAfterToken = if (previewTokenLines.isNotEmpty()) receiptLines.drop(tokenEndIndex).joinToString("\n").trimStart() else ""
            val receiptLineCount = receiptLines.size.coerceAtLeast(1)
            val receiptLineHeightDp = if (paperColumns >= 48) 14 else 16
            val tokenPreviewLineHeightDp = if (paperColumns >= 48) 35 else 38
            val receiptPaperMinHeight = (
                receiptLineCount * receiptLineHeightDp +
                    previewTokenLines.size * (tokenPreviewLineHeightDp - receiptLineHeightDp) + 44
                ).dp
            Column(modifier.fillMaxSize().background(Page).statusBarsPadding()) {
                Surface(
                    modifier = Modifier.fillMaxWidth(),
                    color = Blue,
                    shape = RoundedCornerShape(bottomStart = 18.dp, bottomEnd = 18.dp),
                    shadowElevation = 4.dp
                ) {
                    Row(Modifier.fillMaxWidth().heightIn(min = 58.dp).padding(horizontal = 10.dp, vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                        IconButton(onClick = { receiptPreviewItemId = ""; printerError = ""; pngMessage = "" }) {
                            Icon(Icons.Default.ArrowBack, contentDescription = "Kembali", tint = Color.White)
                        }
                        Text("Preview Struk", color = Color.White, fontSize = 20.sp, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                        IconButton(onClick = {
                            showPrinterSettings = true
                            printerSettingsMessage = ""
                            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && ContextCompat.checkSelfPermission(context, Manifest.permission.BLUETOOTH_CONNECT) != PackageManager.PERMISSION_GRANTED)
                                bluetoothSettingsPermission.launch(Manifest.permission.BLUETOOTH_CONNECT)
                            else scanPairedPrinters()
                        }) { Icon(Icons.Default.Settings, contentDescription = "Pengaturan printer Bluetooth", tint = Color.White, modifier = Modifier.size(27.dp)) }
                    }
                }
                Column(
                    Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState())
                        .padding(horizontal = 16.dp).padding(top = 14.dp, bottom = 24.dp),
                    verticalArrangement = Arrangement.spacedBy(13.dp)
                ) {
                    Surface(color = Color(0xFFE4F7F9), shape = RoundedCornerShape(12.dp), modifier = Modifier.fillMaxWidth()) {
                        Column(
                            Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 11.dp),
                            verticalArrangement = Arrangement.spacedBy(4.dp)
                        ) {
                            Text(receiptKindLabel, color = Blue, fontWeight = FontWeight.Bold, fontSize = 10.sp)
                            Text(
                                receiptItem.optString("product_name", "Transaksi"),
                                color = Navy,
                                fontWeight = FontWeight.Bold,
                                fontSize = 16.sp
                            )
                        }
                    }
                    Surface(
                        modifier = Modifier.widthIn(max = if (paperColumns >= 48) 280.dp else 220.dp).fillMaxWidth().align(Alignment.CenterHorizontally).heightIn(min = receiptPaperMinHeight),
                        color = Color(0xFFFFFEFC), shape = TornReceiptShape(), shadowElevation = 12.dp
                    ) {
                        Column(
                            modifier = Modifier.fillMaxWidth().padding(horizontal = 7.dp, vertical = 16.dp),
                            horizontalAlignment = Alignment.CenterHorizontally
                        ) {
                            Text(
                                previewBeforeToken,
                                modifier = Modifier.fillMaxWidth(),
                                color = Color(0xFF303030), fontFamily = FontFamily.Monospace,
                                fontSize = if (paperColumns >= 48) 9.sp else 10.sp,
                                lineHeight = if (paperColumns >= 48) 12.sp else 14.sp,
                                softWrap = false
                            )
                            if (previewTokenLines.isNotEmpty()) {
                                Column(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalAlignment = Alignment.CenterHorizontally,
                                    verticalArrangement = Arrangement.spacedBy(2.dp)
                                ) {
                                    previewTokenLines.forEach { tokenLine ->
                                        Text(
                                            tokenLine.trim(),
                                            modifier = Modifier.fillMaxWidth(),
                                            color = Color.Black,
                                            fontFamily = FontFamily.Monospace,
                                            fontSize = if (paperColumns >= 48) 26.sp else 23.sp,
                                            fontWeight = FontWeight.Black,
                                            letterSpacing = (-1.2).sp,
                                            lineHeight = if (paperColumns >= 48) 31.sp else 34.sp,
                                            textAlign = TextAlign.Center,
                                            maxLines = 1,
                                            softWrap = false
                                        )
                                    }
                                }
                                Text(
                                    previewAfterToken,
                                    modifier = Modifier.fillMaxWidth(),
                                    color = Color(0xFF303030),
                                    fontFamily = FontFamily.Monospace,
                                    fontSize = if (paperColumns >= 48) 9.5.sp else 11.sp,
                                    lineHeight = if (paperColumns >= 48) 14.sp else 16.sp,
                                    softWrap = false
                                )
                            }
                        }
                    }
                    Surface(
                        color = Color(0xFFE4F7F9), shape = RoundedCornerShape(16.dp),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Row(
                            Modifier.fillMaxWidth().clickable { showAdminFeeDialog = true }.padding(horizontal = 15.dp, vertical = 15.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                Text(adminFeeLabel, color = Color(0xFF4B5563), fontSize = 14.sp)
                                Text("Rp " + NumberFormat.getNumberInstance(Locale("id", "ID")).format(selectedAdminFee), color = Color(0xFF263238), fontSize = 19.sp, fontWeight = FontWeight.Medium)
                            }
                            IconButton(onClick = { showAdminFeeDialog = true }) {
                                Icon(Icons.Default.Edit, contentDescription = "Ubah admin khusus PPOB", tint = Blue)
                            }
                        }
                    }
                    Surface(
                        color = if (BluetoothReceiptPrinter.isConnected(selectedPrinterAddress)) Color(0xFFE5F7EB) else Color(0xFFFFF4DF),
                        shape = RoundedCornerShape(10.dp),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Row(
                            Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Icon(
                                if (BluetoothReceiptPrinter.isConnected(selectedPrinterAddress)) Icons.Default.CheckCircle else Icons.Default.Bluetooth,
                                contentDescription = null,
                                tint = if (BluetoothReceiptPrinter.isConnected(selectedPrinterAddress)) Color(0xFF16803C) else Color(0xFF9A6500),
                                modifier = Modifier.size(17.dp)
                            )
                            Spacer(Modifier.width(8.dp))
                            Text(
                                if (BluetoothReceiptPrinter.isConnected(selectedPrinterAddress)) "Printer Bluetooth siap digunakan" else "Printer belum terhubung — atur printer terlebih dahulu",
                                color = if (BluetoothReceiptPrinter.isConnected(selectedPrinterAddress)) Color(0xFF16803C) else Color(0xFF9A6500),
                                fontSize = 11.sp,
                                fontWeight = FontWeight.SemiBold
                            )
                        }
                    }
                    if (printerError.isNotBlank()) Text(printerError, color = if (printerError.contains("berhasil") || printerError.contains("terhubung")) Color(0xFF16803C) else Color(0xFFB42318), fontSize = 12.sp)
                    if (pngMessage.isNotBlank()) Text(pngMessage, color = Color(0xFF16803C), fontSize = 12.sp)
                    Row(
                        Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        Button(
                            onClick = {
                                val address = selectedPrinterAddress
                                if (address.isNullOrBlank()) {
                                    printerError = "Pilih printer satu kali melalui Pengaturan printer."
                                } else {
                                    printingAddress = address
                                    val receipt = formatThermalReceipt(shopName, receiptItem, editedSellingPrice, paperColumns, selectedAdminFee.toLong())
                                    scope.launch {
                                        try {
                                            // Pulihkan koneksi ke printer yang sudah disimpan tanpa meminta
                                            // pengguna memilih ulang setiap kali mencetak.
                                            if (!BluetoothReceiptPrinter.isConnected(address)) {
                                                BluetoothReceiptPrinter.connect(context, address)
                                            }
                                            BluetoothReceiptPrinter.print(context, address, receipt)
                                            printerError = "Struk berhasil dicetak."
                                        } catch (e: Exception) {
                                            printerError = e.message ?: "Gagal mencetak struk."
                                        } finally {
                                            printingAddress = ""
                                        }
                                    }
                                }
                            },
                            modifier = Modifier.weight(1f).height(54.dp),
                            shape = RoundedCornerShape(12.dp),
                            enabled = printingAddress.isBlank() && pngBusyId.isBlank()
                        ) {
                            Icon(Icons.Default.Print, contentDescription = null)
                            Spacer(Modifier.width(6.dp))
                            Text(if (printingAddress.isNotBlank()) "MENCETAK..." else "PRINT", fontSize = 13.sp, fontWeight = FontWeight.Bold)
                        }
                        OutlinedButton(
                            onClick = {
                                pngBusyId = receiptItem.optString("id")
                                pngMessage = ""
                                scope.launch {
                                    try {
                                        val uri = withContext(Dispatchers.IO) {
                                            val bitmap = renderReceiptPng(shopName, receiptItem, editedSellingPrice, paperColumns, selectedAdminFee.toLong())
                                            try { saveReceiptPng(context, bitmap) } finally { bitmap.recycle() }
                                        }
                                        shareReceiptPng(context, uri)
                                        pngMessage = "Gambar struk siap dibagikan."
                                    } catch (e: Exception) {
                                        pngMessage = e.message ?: "Gagal membuat gambar untuk dibagikan."
                                    } finally {
                                        pngBusyId = ""
                                    }
                                }
                            },
                            modifier = Modifier.weight(1f).height(54.dp),
                            shape = RoundedCornerShape(12.dp),
                            enabled = pngBusyId.isBlank() && printingAddress.isBlank()
                        ) {
                            Icon(Icons.Default.Share, contentDescription = null)
                            Spacer(Modifier.width(6.dp))
                            Text(if (pngBusyId.isNotBlank()) "MENYIAPKAN..." else "BAGIKAN", fontSize = 13.sp, fontWeight = FontWeight.Bold)
                        }
                    }
                }
            }

            if (showAdminFeeDialog) {
                NcAlertDialog(
                    onDismissRequest = { showAdminFeeDialog = false },
                    title = { NcPopupHeader("Pilih $adminFeeLabel") },
                    text = {
                        Column(
                            Modifier.fillMaxWidth().heightIn(max = 520.dp).verticalScroll(rememberScrollState()),
                            verticalArrangement = Arrangement.spacedBy(0.dp)
                        ) {
                            adminFeeOptions.forEach { amount ->
                                Text(
                                    if (amount == 0) "0" else rupiah(amount.toLong()).removePrefix("Rp").trim(),
                                    modifier = Modifier.fillMaxWidth().clickable {
                                        selectedAdminFee = amount
                                        printerPrefs.edit().putInt(adminFeePrefKey, amount).apply()
                                        showAdminFeeDialog = false
                                    }.padding(horizontal = 2.dp, vertical = 13.dp),
                                    color = Color(0xFF263238), fontSize = 17.sp
                                )
                                if (amount != adminFeeOptions.last()) Divider(color = Color(0xFF303030), thickness = 1.dp)
                            }
                        }
                    },
                    confirmButton = {
                        TextButton(onClick = { showAdminFeeDialog = false }) { Text("Batal", color = Blue) }
                    },
                    containerColor = Color.White
                )
            }
        }


    }
        if (selectedDetailItemId.isNotBlank() && receiptPreviewItemId.isBlank()) {
            val detailItem = selectedDetailItem ?: items.firstOrNull { it.optString("id") == selectedDetailItemId }
            if (detailItem != null) {
                val detailStatus = detailItem.optString("status", "pending").lowercase()
                val detailStatusLabel = when (detailStatus) {
                    "success" -> "BERHASIL"
                    "failed" -> "GAGAL"
                    else -> "SEDANG DIPROSES"
                }
                val detailStatusKind = when (detailStatus) {
                    "success" -> "success"
                    "failed" -> "error"
                    else -> "warning"
                }
                val detailProviderMessage = detailItem.optString("provider_message").trim()
                val transactionId = detailItem.optString("provider_ref").ifBlank { detailItem.optString("id", "-") }
                val detailDestination = detailItem.optString("destination").ifBlank { "-" }
                val detailSn = detailItem.optString("serial_number").ifBlank { "Belum tersedia" }
                Column(modifier.fillMaxSize().background(Page).statusBarsPadding()) {
                    Surface(color = Blue, shape = RoundedCornerShape(bottomStart = 18.dp, bottomEnd = 18.dp), shadowElevation = 4.dp) {
                        Row(Modifier.fillMaxWidth().heightIn(min = 58.dp).padding(horizontal = 10.dp, vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                            IconButton(onClick = { selectedDetailItemId = ""; selectedDetailItem = null }) {
                                Icon(Icons.Default.ArrowBack, contentDescription = "Kembali", tint = Color.White)
                            }
                            Text("Detail Transaksi", color = Color.White, fontSize = 20.sp, fontWeight = FontWeight.Bold)
                        }
                    }
                    Column(Modifier.weight(1f, fill = false).fillMaxWidth().verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(13.dp)) {
                        NcTransactionStatusCard(
                            title = "TRANSAKSI $detailStatusLabel",
                            message = when (detailStatus) {
                                "success" -> "Pesanan telah dikonfirmasi berhasil oleh penyedia layanan."
                                "failed" -> detailProviderMessage.ifBlank { "Pesanan gagal diproses. Periksa informasi transaksi dan pengembalian saldo pada Riwayat." }
                                else -> detailProviderMessage.ifBlank { "Pesanan masih menunggu konfirmasi penyedia layanan. Jangan membuat pesanan yang sama lagi." }
                            },
                            kind = detailStatusKind
                        )
                        Card(colors = CardDefaults.cardColors(containerColor = Color.White), shape = RoundedCornerShape(16.dp)) {
                            Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                                Text(
                                    detailItem.optString("product_name", "Transaksi"),
                                    color = Navy,
                                    fontSize = 16.sp,
                                    fontWeight = FontWeight.Bold
                                )
                                Surface(
                                    color = when (detailStatus) {
                                        "success" -> Color(0xFFE5F7EB)
                                        "failed" -> Color(0xFFFDECEC)
                                        else -> Color(0xFFFFF4DF)
                                    },
                                    shape = RoundedCornerShape(20.dp)
                                ) {
                                    Text(
                                        detailStatusLabel,
                                        color = when (detailStatus) {
                                            "success" -> Color(0xFF16803C)
                                            "failed" -> Color(0xFFB42318)
                                            else -> Color(0xFF9A6500)
                                        },
                                        fontSize = 10.sp,
                                        fontWeight = FontWeight.Bold,
                                        modifier = Modifier.padding(horizontal = 11.dp, vertical = 6.dp)
                                    )
                                }
                                HorizontalDivider(color = Page)
                                BillInfoRow("ID transaksi", transactionId)
                                BillInfoRow("Nomor tujuan", detailDestination)
                                BillInfoRow("Tanggal / jam", detailItem.optString("created_at").ifBlank { "-" })
                                BillInfoRow("Nominal", rupiah(detailItem.optLong("selling_price", 0L)))
                                BillInfoRow("Serial Number (SN)", detailSn)
                            }
                        }
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            OutlinedButton(
                                onClick = {
                                    val detailCreatedAt = detailItem.optString("created_at").ifBlank { "-" }
                                    val copyText = "KOMPLAIN TRANSAKSI NCPULSA\n\n" +
                                        "ID Transaksi: $transactionId\n" +
                                        "Nomor Tujuan: $detailDestination\n" +
                                        "Tanggal/Jam: $detailCreatedAt\n" +
                                        "Serial Number (SN): $detailSn\n\n" +
                                        "Status: ${detailStatus.uppercase()}"
                                    clipboard.setText(AnnotatedString(copyText))
                                    Toast.makeText(context, "Detail transaksi berhasil disalin", Toast.LENGTH_SHORT).show()
                                },
                                modifier = Modifier.weight(1f).height(50.dp),
                                contentPadding = PaddingValues(horizontal = 4.dp),
                                shape = RoundedCornerShape(12.dp)
                            ) {
                                Icon(Icons.Default.ContentCopy, contentDescription = null)
                                Spacer(Modifier.width(5.dp))
                                Text("SALIN", fontWeight = FontWeight.Bold, maxLines = 1)
                            }
                            if (detailStatus == "success") {
                                Button(
                                    onClick = { receiptPreviewItemId = selectedDetailItemId; printerError = ""; pngMessage = "" },
                                    modifier = Modifier.weight(1f).height(50.dp),
                                    contentPadding = PaddingValues(horizontal = 4.dp),
                                    shape = RoundedCornerShape(12.dp)
                                ) {
                                    Icon(Icons.Default.ReceiptLong, contentDescription = null)
                                    Spacer(Modifier.width(5.dp))
                                    Text("PRINT", fontWeight = FontWeight.Bold, maxLines = 1)
                                }
                            }
                        }
                    }
                }
            }

        }
        if (showPrinterSettings) {
            NcAlertDialog(
                onDismissRequest = { showPrinterSettings = false },
                containerColor = Color.White,
                shape = RoundedCornerShape(22.dp),
                icon = {
                    Surface(color = Color(0xFFE4F7F9), shape = RoundedCornerShape(50)) {
                        Icon(Icons.Default.Bluetooth, contentDescription = null, tint = Blue, modifier = Modifier.padding(11.dp).size(25.dp))
                    }
                },
                title = { NcPopupHeader("Pengaturan Printer Bluetooth") },
                text = {
                    Column(Modifier.fillMaxWidth().heightIn(max = 430.dp).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        Text("Pilih printer. Perangkat akan dihubungkan tanpa mencetak otomatis.", color = Color(0xFF64748B), fontSize = 11.sp)
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            FilterChip(modifier = Modifier.weight(1f), selected = paperColumns == 32, onClick = { paperColumns = 32; printerPrefs.edit().putInt("paper_columns", 32).apply() }, label = { Text("Kertas 58 mm", maxLines = 1, softWrap = false, fontSize = 11.sp) })
                            FilterChip(modifier = Modifier.weight(1f), selected = paperColumns == 48, onClick = { paperColumns = 48; printerPrefs.edit().putInt("paper_columns", 48).apply() }, label = { Text("Kertas 80 mm", maxLines = 1, softWrap = false, fontSize = 11.sp) })
                        }
                        pairedPrinters.forEach { printer ->
                            Surface(Modifier.fillMaxWidth().clickable {
                                selectedPrinterAddress = printer.address
                                printerPrefs.edit().putString("printer_address", printer.address).apply()
                                printerSettingsMessage = "Menghubungkan ke ${printer.name}..."
                                scope.launch {
                                    try {
                                        BluetoothReceiptPrinter.connect(context, printer.address)
                                        printerSettingsMessage = "Printer ${printer.name} berhasil terhubung."
                                        printerError = "Printer terhubung. Tekan PRINT jika ingin mencetak."
                                    } catch (e: Exception) {
                                        printerSettingsMessage = e.message ?: "Gagal menghubungkan printer."
                                        printerError = printerSettingsMessage
                                    }
                                }
                            }, color = if (selectedPrinterAddress == printer.address) Color(0xFFE4F7F9) else Color(0xFFF8FAFC), shape = RoundedCornerShape(12.dp)) {
                                Row(Modifier.padding(10.dp), verticalAlignment = Alignment.CenterVertically) {
                                    Column(Modifier.weight(1f)) {
                                        Text(printer.name, color = Navy, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                                        Text(printer.address, color = Color.Gray, fontSize = 10.sp)
                                    }
                                    if (BluetoothReceiptPrinter.isConnected(printer.address)) Icon(Icons.Default.CheckCircle, contentDescription = "Terhubung", tint = Color(0xFF16803C))
                                }
                            }
                        }
                        OutlinedButton(
                            onClick = {
                                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && ContextCompat.checkSelfPermission(context, Manifest.permission.BLUETOOTH_CONNECT) != PackageManager.PERMISSION_GRANTED)
                                    bluetoothSettingsPermission.launch(Manifest.permission.BLUETOOTH_CONNECT)
                                else scanPairedPrinters()
                            },
                            modifier = Modifier.fillMaxWidth().height(48.dp),
                            shape = RoundedCornerShape(12.dp)
                        ) {
                            Icon(Icons.Default.Refresh, contentDescription = null)
                            Spacer(Modifier.width(7.dp))
                            Text("Pindai perangkat", maxLines = 1, softWrap = false, fontSize = 12.sp)
                        }
                        OutlinedButton(
                            onClick = { context.startActivity(Intent(Settings.ACTION_BLUETOOTH_SETTINGS)) },
                            modifier = Modifier.fillMaxWidth().height(48.dp),
                            shape = RoundedCornerShape(12.dp)
                        ) {
                            Icon(Icons.Default.Bluetooth, contentDescription = null)
                            Spacer(Modifier.width(7.dp))
                            Text("Buka Bluetooth HP untuk pairing", maxLines = 1, softWrap = false, fontSize = 11.sp)
                        }
                        if (printerSettingsMessage.isNotBlank()) Text(printerSettingsMessage, color = if (printerSettingsMessage.contains("terhubung")) Color(0xFF16803C) else Color.Gray, fontSize = 11.sp)
                    }
                },
                confirmButton = {
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        OutlinedButton(
                            onClick = {
                                scope.launch { BluetoothReceiptPrinter.disconnect() }
                                selectedPrinterAddress = null
                                printerPrefs.edit().remove("printer_address").apply()
                                printerSettingsMessage = "Printer diputus."
                            },
                            modifier = Modifier.weight(1f).height(46.dp),
                            shape = RoundedCornerShape(12.dp)
                        ) { Text("Putuskan", maxLines = 1, softWrap = false, fontSize = 11.sp) }
                        Button(
                            onClick = { showPrinterSettings = false },
                            modifier = Modifier.weight(1f).height(46.dp),
                            shape = RoundedCornerShape(12.dp),
                            colors = ButtonDefaults.buttonColors(containerColor = Blue)
                        ) { Text("Selesai", maxLines = 1, softWrap = false, fontSize = 12.sp) }
                    }
                },
                dismissButton = { }
            )
        }
    if (receiptPreviewItemId.isBlank() && selectedDetailItemId.isBlank()) {
    Column(modifier.fillMaxSize().background(Page)) {
        Surface(color = Blue, shape = RoundedCornerShape(bottomStart = 18.dp, bottomEnd = 18.dp), shadowElevation = 4.dp, modifier = Modifier.fillMaxWidth()) {
            Row(Modifier.fillMaxWidth().heightIn(min = 58.dp).padding(horizontal = 10.dp, vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                IconButton(onClick = onBack) { Icon(Icons.Default.ArrowBack, contentDescription = "Kembali ke beranda", tint = Color.White) }
                Text("Riwayat transaksi", color = Color.White, fontSize = 21.sp, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                IconButton(onClick = { refresh++ }) { Icon(Icons.Default.Refresh, contentDescription = "Muat ulang", tint = Color.White) }
            }
        }
        Column(Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 16.dp).padding(top = 14.dp, bottom = 24.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(7.dp)) {
            listOf("Prabayar", "Pascabayar", "Mutasi Saldo").forEachIndexed { index, label ->
                val active = selectedHistoryTab == index
                Surface(
                    onClick = { selectedHistoryTab = index; historySearch = "" },
                    modifier = Modifier.weight(1f).height(43.dp),
                    shape = RoundedCornerShape(13.dp),
                    color = if (active) Blue else Color.White,
                    border = if (active) null else BorderStroke(1.dp, Color(0xFFDCE8F0)),
                    shadowElevation = if (active) 3.dp else 0.dp
                ) {
                    Row(Modifier.fillMaxSize().padding(horizontal = 5.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.Center) {
                        if (active) {
                            Icon(
                                when (index) { 0 -> Icons.Default.Smartphone; 1 -> Icons.Default.ReceiptLong; else -> Icons.Default.AccountBalanceWallet },
                                contentDescription = null, tint = Color.White, modifier = Modifier.size(15.dp)
                            )
                            Spacer(Modifier.width(4.dp))
                        }
                        Text(label, maxLines = 1, fontSize = 10.sp, fontWeight = if (active) FontWeight.Bold else FontWeight.SemiBold,
                            color = if (active) Color.White else Color(0xFF557080))
                    }
                }
            }
        }
        OutlinedTextField(
            value = historySearch,
            onValueChange = { historySearch = it },
            modifier = Modifier.fillMaxWidth(),
            singleLine = true,
            placeholder = { Text("Pencairan", fontSize = 12.sp) },
            leadingIcon = { Icon(Icons.Default.Search, contentDescription = "Cari riwayat", tint = Blue) },
            trailingIcon = {
                if (historySearch.isNotBlank()) IconButton(onClick = { historySearch = "" }) {
                    Icon(Icons.Default.Close, contentDescription = "Hapus pencarian", tint = Color.Gray)
                }
            },
            shape = RoundedCornerShape(14.dp),
            colors = OutlinedTextFieldDefaults.colors(
                focusedBorderColor = Blue,
                unfocusedBorderColor = Color(0xFFDCE8F0),
                focusedContainerColor = Color.White,
                unfocusedContainerColor = Color.White
            )
        )
        if (selectedHistoryTab == 2) {
            if (walletLoading) CircularProgressIndicator()
            if (walletError.isNotBlank()) Text(walletError, color = Color(0xFFB42318), fontSize = 13.sp)
            if (!walletLoading && walletError.isBlank() && walletItems.isEmpty()) {
                EmptyHistory("Belum ada mutasi saldo", "Penambahan dan pemakaian saldo akan tercatat di sini.")
            }
            val filteredWalletItems = walletItems.filter { entry ->
                val q = historySearch.trim().lowercase()
                val refType = entry.optString("reference_type").lowercase()
                val safeTitle = when {
                    refType == "transaction_purchase" -> entry.optString("product_name").ifBlank { "Pembelian Produk" }
                    refType.contains("refund") || (entry.optString("direction") == "credit" && refType.contains("transaction")) -> "Pengembalian Dana"
                    refType.contains("deposit") -> "Deposit Saldo"
                    entry.optString("direction").equals("credit", true) -> "Penambahan Saldo"
                    else -> "Pemakaian Saldo"
                }
                q.isBlank() || listOf(safeTitle, entry.optString("destination"), entry.optString("created_at"),
                    rupiah(kotlin.math.abs(entry.optLong("amount", 0L))), entry.optString("reference_id")).any { it.lowercase().contains(q) }
            }
            if (!walletLoading && walletError.isBlank() && walletItems.isNotEmpty() && filteredWalletItems.isEmpty()) {
                EmptyHistory("Mutasi tidak ditemukan", "Coba kata kunci atau nominal yang berbeda.")
            }
            filteredWalletItems.forEach { entry ->
                val positive = entry.optString("direction", "").equals("credit", true)
                val refType = entry.optString("reference_type").lowercase()
                val title = when {
                    refType == "transaction_purchase" -> entry.optString("product_name").ifBlank { "Pembelian Produk" }
                    refType.contains("refund") || (positive && refType.contains("transaction")) -> "Pengembalian Dana"
                    refType.contains("deposit") -> "Deposit Saldo"
                    positive -> "Penambahan Saldo"
                    else -> "Pemakaian Saldo"
                }
                Card(colors = CardDefaults.cardColors(containerColor = Color.White), shape = RoundedCornerShape(17.dp),
                    elevation = CardDefaults.cardElevation(defaultElevation = 1.dp), modifier = Modifier.fillMaxWidth()) {
                    Row(Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 15.dp), verticalAlignment = Alignment.CenterVertically) {
                        Surface(shape = RoundedCornerShape(13.dp), color = if (positive) Color(0xFFE8F7EE) else Color(0xFFE8F1FF), modifier = Modifier.size(43.dp)) {
                            Box(contentAlignment = Alignment.Center) {
                                Icon(if (positive) Icons.Default.ArrowDownward else Icons.Default.ArrowUpward,
                                    contentDescription = null, tint = if (positive) Color(0xFF16803C) else Blue, modifier = Modifier.size(21.dp))
                            }
                        }
                        Spacer(Modifier.width(11.dp))
                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Text(title, color = Navy, fontWeight = FontWeight.Bold, fontSize = 13.sp)
                            if (entry.optString("destination").isNotBlank()) Text("Tujuan: " + entry.optString("destination"), color = Color(0xFF64748B), fontSize = 11.sp)
                            Text(entry.optString("created_at"), color = Color.Gray, fontSize = 10.sp)
                        }
                        Text((if (positive) "+" else "−") + rupiah(kotlin.math.abs(entry.optLong("amount", 0L))),
                            color = if (positive) Color(0xFF16803C) else Color(0xFFB42318), fontWeight = FontWeight.ExtraBold, fontSize = 12.sp)
                    }
                }
            }
        } else {
        // Reuse the filtered history list while unrelated UI state recomposes.
        val visibleItems = remember(items, selectedHistoryTab, historySearch) {
            val q = historySearch.trim().lowercase()
            items.filter { item ->
                val postpaid = isPostpaidCatalogProduct(item)
                val inTab = if (selectedHistoryTab == 1) postpaid else !postpaid
                inTab && (q.isBlank() || listOf(item.optString("product_name"), item.optString("destination"),
                    item.optString("provider_ref"), item.optString("id"), item.optString("customer_name"),
                    item.optString("created_at"), item.optString("status")).any { it.lowercase().contains(q) })
            }
        }
        if (loading) CircularProgressIndicator()
        if (error.isNotBlank()) Text(error, color = Color(0xFFB42318), fontSize = 13.sp)
        if (!loading && error.isBlank() && visibleItems.isEmpty()) {
            EmptyHistory(
                if (historySearch.isNotBlank()) "Riwayat tidak ditemukan" else if (selectedHistoryTab == 1) "Belum ada transaksi pascabayar" else "Belum ada transaksi prabayar",
                if (historySearch.isNotBlank()) "Coba kata kunci atau nomor tujuan yang berbeda." else if (selectedHistoryTab == 1) "Pembayaran tagihan yang Anda lakukan akan muncul di sini." else "Pembelian pulsa dan produk digital Anda akan muncul di sini."
            )
        }
        visibleItems.forEach { item ->
            val status = item.optString("status", "pending").lowercase()
            NcTransactionHistoryCard(
                productName = item.optString("product_name", "Transaksi"),
                status = status,
                reference = item.optString("provider_ref").ifBlank { item.optString("id", "-") },
                destination = item.optString("destination").ifBlank { "-" },
                amount = rupiah(item.optLong("selling_price", 0L)),
                serialNumber = item.optString("serial_number"),
                createdAt = item.optString("created_at").ifBlank { "-" },
                onDetails = { selectedDetailItem = item; selectedDetailItemId = item.optString("id") }
            )
        }
        }
        }
    }
    }
}

@Composable
private fun WalletHistoryScreen(token: String, balance: Long, modifier: Modifier = Modifier, onBack: () -> Unit) {
    val context = LocalContext.current
    var deposits by remember { mutableStateOf(emptyList<JSONObject>()) }
    var bankAccounts by remember { mutableStateOf(emptyList<JSONObject>()) }
    var bankError by remember { mutableStateOf("") }
    var ewallets by remember { mutableStateOf(emptyList<JSONObject>()) }
    var qrisName by remember { mutableStateOf("") }
    var qrisImageUrl by remember { mutableStateOf("") }
    var qrisBitmap by remember { mutableStateOf<Bitmap?>(null) }
    var paymentMethodsError by remember { mutableStateOf("") }
    val hasPaymentMethods = bankAccounts.isNotEmpty() || ewallets.isNotEmpty() || qrisImageUrl.isNotBlank()
    val clipboard = LocalClipboardManager.current
    var amountText by remember { mutableStateOf("") }
    var selectedPaymentMethod by remember { mutableStateOf("") }
    var showPaymentMethodDialog by remember { mutableStateOf(false) }
    var loading by remember { mutableStateOf(true) }
    var creating by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    var notice by remember { mutableStateOf("") }
    var activeDeposit by remember { mutableStateOf<JSONObject?>(null) }
    var showDepositDialog by remember { mutableStateOf(false) }
    var cancellingDeposit by remember { mutableStateOf(false) }
    var cancelError by remember { mutableStateOf("") }
    var refresh by remember { mutableIntStateOf(0) }
    var showHistory by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    val quickAmounts = listOf(25000L, 50000L, 100000L, 200000L, 500000L, 1000000L)
    val selectedPaymentLabel = when {
        selectedPaymentMethod == "qris" -> "QRIS · " + qrisName.ifBlank { "QRIS" }
        selectedPaymentMethod.startsWith("ewallet:") -> ewallets.firstOrNull { selectedPaymentMethod == "ewallet:" + it.optString("accountNumber") }?.optString("name").orEmpty()
        selectedPaymentMethod.startsWith("bank:") -> bankAccounts.firstOrNull { selectedPaymentMethod == "bank:" + it.optString("account_number") }?.optString("bank_name").orEmpty()
        else -> ""
    }

    BackHandler(enabled = showHistory || showPaymentMethodDialog) { if (showPaymentMethodDialog) showPaymentMethodDialog = false else showHistory = false }

    LaunchedEffect(token, refresh) {
        loading = true
        error = ""
        try {
            val depositResponse = NcPulsaApi.deposits(token)
            val depositRows = depositResponse.optJSONArray("items")
            deposits = (0 until (depositRows?.length() ?: 0)).mapNotNull { depositRows?.optJSONObject(it) }
            val pendingDeposit = deposits.firstOrNull { it.optString("status", "").equals("pending", true) }
            activeDeposit = pendingDeposit
            bankAccounts = try {
                val bankResponse = NcPulsaApi.bankAccounts(token)
                val bankRows = bankResponse.optJSONArray("items")
                bankError = ""
                (0 until (bankRows?.length() ?: 0)).mapNotNull { bankRows?.optJSONObject(it) }
            } catch (e: Exception) {
                bankError = e.message ?: "Gagal mengambil metode pembayaran."
                emptyList()
            }
            try {
                val paymentResponse = NcPulsaApi.depositPaymentMethods(token)
                val qris = paymentResponse.optJSONObject("qris")
                qrisName = qris?.optString("name").orEmpty()
                qrisImageUrl = qris?.optString("imageUrl").orEmpty()
                val walletRows = paymentResponse.optJSONArray("ewallets")
                ewallets = (0 until (walletRows?.length() ?: 0)).mapNotNull { walletRows?.optJSONObject(it) }
                paymentMethodsError = ""
            } catch (e: Exception) {
                qrisName = ""
                qrisImageUrl = ""
                ewallets = emptyList()
                paymentMethodsError = e.message ?: "Gagal mengambil metode pembayaran."
            }
        } catch (e: Exception) {
            error = e.message ?: "Data deposit gagal dimuat."
        } finally { loading = false }
    }

    LaunchedEffect(qrisImageUrl) {
        qrisBitmap = if (qrisImageUrl.isBlank()) null else withContext(Dispatchers.IO) {
            runCatching {
                URL(qrisImageUrl).openConnection().apply {
                    connectTimeout = 10000
                    readTimeout = 15000
                }.getInputStream().use { BitmapFactory.decodeStream(it) }
            }.getOrNull()
        }
    }

    Column(modifier.fillMaxSize().background(Page)) {
        Surface(color = Blue, shape = RoundedCornerShape(bottomStart = 18.dp, bottomEnd = 18.dp), shadowElevation = 4.dp, modifier = Modifier.fillMaxWidth()) {
            Row(Modifier.fillMaxWidth().heightIn(min = 58.dp).padding(horizontal = 10.dp, vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                IconButton(onClick = onBack) { Icon(Icons.Default.ArrowBack, contentDescription = "Kembali ke beranda", tint = Color.White) }
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text("Deposit", color = Color.White, fontSize = 21.sp, fontWeight = FontWeight.Bold)
                    Text("Isi Saldo NcPulsa", color = Color.White.copy(alpha = 0.84f), fontSize = 12.sp)
                }
                IconButton(onClick = { refresh++ }) { Icon(Icons.Default.Refresh, contentDescription = "Muat ulang", tint = Color.White) }
            }
        }

        Surface(color = Color(0xFFE8F7F9), shape = RoundedCornerShape(18.dp), modifier = Modifier.fillMaxWidth()) {
            Row(Modifier.padding(5.dp), horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                listOf("ISI SALDO", "RIWAYAT").forEachIndexed { index, label ->
                    val selected = if (index == 0) !showHistory else showHistory
                    Surface(
                        onClick = { showHistory = index == 1 },
                        color = if (selected) Blue else Color.Transparent,
                        shape = RoundedCornerShape(14.dp),
                        modifier = Modifier.weight(1f).height(44.dp)
                    ) {
                        Box(contentAlignment = Alignment.Center) {
                            Text(label, color = if (selected) Color.White else Blue, fontWeight = FontWeight.Bold, fontSize = 13.sp)
                        }
                    }
                }
            }
        }
        val walletScrollState = rememberScrollState()
        Box(Modifier.weight(1f).fillMaxWidth()) {
            Column(
                Modifier.fillMaxSize()
                    .verticalScroll(walletScrollState)
                    .padding(horizontal = 16.dp)
                    .padding(top = 14.dp, bottom = 24.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp)
            ) {
        if (showHistory) {
            if (loading) CircularProgressIndicator()
            if (!loading && deposits.isEmpty()) EmptyHistory("Belum ada deposit", "Permintaan deposit yang dibuat akan tampil di halaman ini.")
            deposits.forEach { item ->
                val code = item.optString("unique_code")
                val status = item.optString("status", "pending").lowercase()
                val statusLabel = when (status) {
                    "approved" -> "BERHASIL"
                    "rejected" -> "DITOLAK"
                    "expired" -> "KEDALUWARSA"
                    "cancelled" -> "DIBATALKAN"
                    else -> "MENUNGGU"
                }
                val statusColor = when (status) {
                    "approved" -> Color(0xFF16803C)
                    "rejected", "expired", "cancelled" -> Color(0xFFB42318)
                    else -> Color(0xFFB7791F)
                }
                Card(colors = CardDefaults.cardColors(containerColor = Color.White), shape = RoundedCornerShape(16.dp), modifier = Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                Text("Deposit saldo", color = Navy, fontWeight = FontWeight.Bold)
                                Text(item.optString("created_at"), color = Color.Gray, fontSize = 11.sp)
                            }
                            Surface(color = statusColor.copy(alpha = 0.10f), shape = RoundedCornerShape(20.dp)) {
                                Text(statusLabel, color = statusColor, fontSize = 10.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp))
                            }
                        }
                        HorizontalDivider(color = Page)
                        Column(verticalArrangement = Arrangement.spacedBy(5.dp)) {
                            Text("Jumlah pembayaran", color = Color.Gray, fontSize = 11.sp)
                            Text(rupiah(item.optLong("transfer_amount")), color = Blue, fontWeight = FontWeight.ExtraBold, fontSize = 18.sp)

                        }
                        if (item.optString("expires_at").isNotBlank() && status == "pending") {
                            Text("Batas pembayaran: " + item.optString("expires_at"), color = Color.Gray, fontSize = 11.sp)
                        }
                        if (item.optString("admin_note").isNotBlank()) Text("Catatan: " + item.optString("admin_note"), color = Color.Gray, fontSize = 12.sp)
                        OutlinedButton(
                            onClick = {
                                activeDeposit = item
                                selectedPaymentMethod = item.optString("method")
                                cancelError = ""
                                showDepositDialog = true
                            },
                            modifier = Modifier.fillMaxWidth(),
                            shape = RoundedCornerShape(12.dp)
                        ) {
                            Icon(Icons.Default.ReceiptLong, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(7.dp))
                            Text("Detail Deposit", fontWeight = FontWeight.Bold)
                        }
                    }
                }
            }
        } else {
        Card(colors = CardDefaults.cardColors(containerColor = Color.White), shape = RoundedCornerShape(18.dp), modifier = Modifier.fillMaxWidth()) {
            Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(13.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("Pilih nominal deposit", color = Navy, fontSize = 17.sp, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                    Text("IDR", color = Blue, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                }
                Column(verticalArrangement = Arrangement.spacedBy(9.dp)) {
                    quickAmounts.chunked(3).forEach { rowAmounts ->
                        Row(horizontalArrangement = Arrangement.spacedBy(9.dp), modifier = Modifier.fillMaxWidth()) {
                            rowAmounts.forEach { value ->
                                val selected = amountText.toLongOrNull() == value
                                Surface(
                                    onClick = { amountText = value.toString(); error = ""; notice = "" },
                                    color = if (selected) Color(0xFFE4F7F9) else Page,
                                    shape = RoundedCornerShape(12.dp),
                                    border = androidx.compose.foundation.BorderStroke(1.dp, if (selected) Blue else Color(0xFFDDECEF)),
                                    modifier = Modifier.weight(1f).height(54.dp)
                                ) {
                                    Box(contentAlignment = Alignment.Center) {
                                        Text(rupiah(value), color = if (selected) Blue else Navy, fontWeight = FontWeight.Bold, fontSize = 12.sp, maxLines = 1, softWrap = false)
                                    }
                                }
                            }
                        }
                    }
                }
                OutlinedTextField(
                    value = amountText,
                    onValueChange = { amountText = it.filter(Char::isDigit).take(9); error = ""; notice = "" },
                    modifier = Modifier.fillMaxWidth(),
                    singleLine = true,
                    label = { Text("Nominal deposit", maxLines = 1, softWrap = false) },
                    placeholder = { Text("Contoh: 75000", maxLines = 1, softWrap = false) },
                    leadingIcon = { Text("Rp", color = Blue, fontWeight = FontWeight.Bold) }
                )
            }
        }

        Column(verticalArrangement = Arrangement.spacedBy(7.dp)) {
            Text("Metode pembayaran", color = Color(0xFF64748B), fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
            Card(onClick = { showPaymentMethodDialog = true }, colors = CardDefaults.cardColors(containerColor = Color(0xFFEAF6FA)), shape = RoundedCornerShape(17.dp), border = BorderStroke(1.dp, Color(0xFFD7E8ED)), modifier = Modifier.fillMaxWidth()) {
                Row(Modifier.fillMaxWidth().padding(15.dp), verticalAlignment = Alignment.CenterVertically) {
                    Surface(color = Color.White, shape = RoundedCornerShape(13.dp)) {
                        Icon(Icons.Default.AccountBalanceWallet, contentDescription = null, tint = Blue, modifier = Modifier.padding(12.dp).size(23.dp))
                    }
                    Spacer(Modifier.width(12.dp))
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                        Text(selectedPaymentLabel.ifBlank { "Pilih Metode Pembayaran" }, color = Navy, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                        Text(if (selectedPaymentLabel.isBlank()) "Ketuk untuk melihat metode pembayaran" else "Metode pembayaran dipilih", color = Color.Gray, fontSize = 11.sp, maxLines = 1)
                    }
                    Text("›", color = Color(0xFF64748B), fontSize = 27.sp)
                }
            }
        }

        val pendingDeposit = deposits.firstOrNull { it.optString("status", "").equals("pending", true) }
        if (pendingDeposit != null) {
            Card(
                colors = CardDefaults.cardColors(containerColor = Color(0xFFFFF7E6)),
                shape = RoundedCornerShape(13.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(Modifier.padding(13.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Masih ada deposit yang menunggu pembayaran", color = Color(0xFF8A5200), fontWeight = FontWeight.Bold, fontSize = 13.sp)
                    Text(
                        "Selesaikan atau batalkan deposit sebelumnya sebelum membuat permintaan deposit baru.",
                        color = Color(0xFF8A5200), fontSize = 11.sp
                    )
                }
            }
        }

        Button(
            onClick = {
                val amount = amountText.toLongOrNull()
                if (amount == null || amount < 1000L || amount > 100000000L) {
                    error = "Masukkan nominal antara Rp1.000 sampai Rp100.000.000."
                } else if (!hasPaymentMethods) {
                    error = "Metode pembayaran belum tersedia. Hubungi admin NcPulsa."
                } else if (selectedPaymentMethod.isBlank()) {
                    error = "Pilih metode pembayaran terlebih dahulu."
                } else {
                    creating = true
                    error = ""
                    notice = ""
                    scope.launch {
                        try {
                            if (!hasValidatedInternet(context)) {
                                error = "Koneksi internet terputus. Permintaan deposit belum dikirim."
                                return@launch
                            }
                            val response = NcPulsaApi.createDeposit(amount, selectedPaymentMethod, token)
                            activeDeposit = response
                            showDepositDialog = true
                            cancelError = ""
                            notice = "Permintaan deposit berhasil dibuat. Silakan gunakan salah satu metode pembayaran di bawah ini."
                            amountText = ""
                            refresh++
                        } catch (e: Exception) {
                            error = e.message ?: "Permintaan deposit gagal dibuat."
                        } finally { creating = false }
                    }
                }
            },
            enabled = !creating && !loading && hasPaymentMethods && selectedPaymentMethod.isNotBlank() && pendingDeposit == null,
            modifier = Modifier.fillMaxWidth().height(52.dp),
            shape = RoundedCornerShape(14.dp)
        ) {
            if (creating) CircularProgressIndicator(Modifier.size(18.dp), color = Color.White, strokeWidth = 2.dp)
            else Text(if (pendingDeposit != null) "Batalkan deposit lama terlebih dahulu" else "⚡ PROSES DEPOSIT", fontWeight = FontWeight.Bold)
        }
        if (notice.isNotBlank()) {
            Card(colors = CardDefaults.cardColors(containerColor = Color(0xFFE8F7EE)), shape = RoundedCornerShape(12.dp)) {
                Text(notice, color = Color(0xFF16803C), fontSize = 12.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(13.dp))
            }
        }
        if (showPaymentMethodDialog) {
            NcAlertDialog(
                onDismissRequest = { showPaymentMethodDialog = false },
                containerColor = Color.White,
                shape = RoundedCornerShape(24.dp),
                title = { NcPopupHeader("Metode Pembayaran") },
                text = {
                    Column(Modifier.fillMaxWidth().heightIn(max = 470.dp).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(13.dp)) {
                        if (qrisImageUrl.isNotBlank()) {
                            Text("QRIS", color = Navy, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                            Surface(onClick = { selectedPaymentMethod = "qris"; showPaymentMethodDialog = false; error = "" }, color = if (selectedPaymentMethod == "qris") Color(0xFFE4F7F9) else Color.White, shape = RoundedCornerShape(16.dp), border = BorderStroke(1.dp, if (selectedPaymentMethod == "qris") Blue else Color(0xFFE3E9ED)), modifier = Modifier.fillMaxWidth()) {
                                Row(Modifier.padding(13.dp), verticalAlignment = Alignment.CenterVertically) {
                                    Surface(color = Color(0xFFE8F8F8), shape = RoundedCornerShape(12.dp)) { Icon(Icons.Default.QrCode, contentDescription = null, tint = Blue, modifier = Modifier.padding(13.dp).size(24.dp)) }
                                    Spacer(Modifier.width(12.dp))
                                    Column(Modifier.weight(1f)) { Text("QRIS " + qrisName.ifBlank { "Pembayaran" }, color = Navy, fontWeight = FontWeight.Bold, fontSize = 14.sp); Text(qrisName.ifBlank { "Scan kode QRIS" }, color = Color.Gray, fontSize = 12.sp) }
                                    if (selectedPaymentMethod == "qris") Icon(Icons.Default.CheckCircle, contentDescription = "Dipilih", tint = Blue)
                                }
                            }
                        }
                        if (ewallets.isNotEmpty()) {
                            Text("E-WALLET", color = Navy, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                            ewallets.forEach { wallet ->
                                val key = "ewallet:" + wallet.optString("accountNumber")
                                Surface(onClick = { selectedPaymentMethod = key; showPaymentMethodDialog = false; error = "" }, color = if (selectedPaymentMethod == key) Color(0xFFE4F7F9) else Color.White, shape = RoundedCornerShape(16.dp), border = BorderStroke(1.dp, if (selectedPaymentMethod == key) Blue else Color(0xFFE3E9ED)), modifier = Modifier.fillMaxWidth()) {
                                    Row(Modifier.padding(13.dp), verticalAlignment = Alignment.CenterVertically) {
                                        Surface(color = Color(0xFFE8F8F8), shape = RoundedCornerShape(12.dp)) { Icon(Icons.Default.AccountBalanceWallet, contentDescription = null, tint = Blue, modifier = Modifier.padding(13.dp).size(24.dp)) }
                                        Spacer(Modifier.width(12.dp))
                                        Column(Modifier.weight(1f)) { Text(wallet.optString("name", "E-Wallet"), color = Navy, fontWeight = FontWeight.Bold, fontSize = 14.sp); Text(wallet.optString("accountName"), color = Color.Gray, fontSize = 12.sp) }
                                        if (selectedPaymentMethod == key) Icon(Icons.Default.CheckCircle, contentDescription = "Dipilih", tint = Blue)
                                    }
                                }
                            }
                        }
                        if (bankAccounts.isNotEmpty()) {
                            Text("BANK TRANSFER", color = Navy, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                            bankAccounts.forEach { bank ->
                                val key = "bank:" + bank.optString("account_number")
                                Surface(onClick = { selectedPaymentMethod = key; showPaymentMethodDialog = false; error = "" }, color = if (selectedPaymentMethod == key) Color(0xFFE4F7F9) else Color.White, shape = RoundedCornerShape(16.dp), border = BorderStroke(1.dp, if (selectedPaymentMethod == key) Blue else Color(0xFFE3E9ED)), modifier = Modifier.fillMaxWidth()) {
                                    Row(Modifier.padding(13.dp), verticalAlignment = Alignment.CenterVertically) {
                                        Surface(color = Color(0xFFE8F8F8), shape = RoundedCornerShape(12.dp)) { Icon(Icons.Default.AccountBalance, contentDescription = null, tint = Blue, modifier = Modifier.padding(13.dp).size(24.dp)) }
                                        Spacer(Modifier.width(12.dp))
                                        Column(Modifier.weight(1f)) { Text(bank.optString("bank_name", "Transfer Bank"), color = Navy, fontWeight = FontWeight.Bold, fontSize = 14.sp); Text(bank.optString("account_name"), color = Color.Gray, fontSize = 12.sp) }
                                        if (selectedPaymentMethod == key) Icon(Icons.Default.CheckCircle, contentDescription = "Dipilih", tint = Blue)
                                    }
                                }
                            }
                        }
                        if (!hasPaymentMethods) Text(paymentMethodsError.ifBlank { "Belum ada metode pembayaran yang aktif." }, color = Color(0xFFB42318), fontSize = 12.sp)
                    }
                },
                confirmButton = { Button(onClick = { showPaymentMethodDialog = false }, modifier = Modifier.fillMaxWidth(), colors = ButtonDefaults.buttonColors(containerColor = Blue)) { Text("Tutup", fontWeight = FontWeight.Bold) } },
                dismissButton = { }
            )
        }


        if (error.isNotBlank()) Text(error, color = Color(0xFFB42318), fontSize = 12.sp)

        if (error.isNotBlank() && loading) Text(error, color = Color(0xFFB42318), fontSize = 12.sp)
            }
        }
        if (activeDeposit != null && showDepositDialog) {
            val deposit = activeDeposit!!
            val transferAmount = deposit.optLong("transfer_amount")
            val status = deposit.optString("status", "pending").lowercase()
            NcAlertDialog(
                onDismissRequest = { if (!cancellingDeposit) showDepositDialog = false },
                containerColor = Color.White,
                title = { NcPopupHeader("Detail Deposit") },
                text = {
                    Column(
                        Modifier.fillMaxWidth().heightIn(max = 460.dp).verticalScroll(rememberScrollState()),
                        verticalArrangement = Arrangement.spacedBy(13.dp)
                    ) {
                        val createdAt = deposit.optString("created_at")
                        val methodLabel = when {
                            selectedPaymentMethod == "qris" -> "QRIS"
                            selectedPaymentMethod.startsWith("ewallet:") -> "E-Wallet"
                            selectedPaymentMethod.startsWith("bank:") -> "Transfer Bank"
                            else -> selectedPaymentLabel.ifBlank { "Metode pembayaran" }
                        }
                        val reference = deposit.optString("transaction_reference")
                            .ifBlank { deposit.optString("reference") }
                            .ifBlank { deposit.optString("payment_reference") }

                        if (status == "approved") {
                            Surface(
                                color = Color(0xFFEAF8EF),
                                shape = RoundedCornerShape(18.dp),
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Column(
                                    Modifier.fillMaxWidth().padding(18.dp),
                                    horizontalAlignment = Alignment.CenterHorizontally,
                                    verticalArrangement = Arrangement.spacedBy(7.dp)
                                ) {
                                    Icon(Icons.Default.CheckCircle, contentDescription = null, tint = Color(0xFF16803C), modifier = Modifier.size(42.dp))
                                    Text("DEPOSIT BERHASIL", color = Color(0xFF16803C), fontSize = 12.sp, fontWeight = FontWeight.Bold)
                                    Text(rupiah(transferAmount), color = Navy, fontSize = 27.sp, fontWeight = FontWeight.ExtraBold)
                                    Text("Saldo deposit telah berhasil diproses.", color = Color(0xFF47745A), fontSize = 11.sp)
                                }
                            }
                            Text("RINCIAN TRANSAKSI", color = Navy, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                            Column(
                                Modifier.fillMaxWidth().background(Page, RoundedCornerShape(14.dp)).padding(13.dp),
                                verticalArrangement = Arrangement.spacedBy(12.dp)
                            ) {
                                HorizontalDivider(color = Color(0xFFDCE5E8))
                                Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                    Text("Tanggal transaksi", color = Color.Gray, fontSize = 10.sp)
                                    Text(createdAt.ifBlank { "-" }, color = Navy, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                                }
                                Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                    Text("Metode pembayaran", color = Color.Gray, fontSize = 10.sp)
                                    Text(methodLabel, color = Navy, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                                }
                                Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                    Text("Nominal deposit", color = Color.Gray, fontSize = 10.sp)
                                    Text(rupiah(deposit.optLong("amount", transferAmount)), color = Navy, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                                }
                                Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                    Text("Total pembayaran", color = Color.Gray, fontSize = 10.sp)
                                    Text(rupiah(transferAmount), color = Navy, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                                }
                                if (reference.isNotBlank()) {
                                    HorizontalDivider(color = Color(0xFFDCE5E8))
                                    Row(verticalAlignment = Alignment.CenterVertically) {
                                        Column(Modifier.weight(1f)) {
                                            Text("Referensi transaksi", color = Color.Gray, fontSize = 10.sp)
                                            Text(reference, color = Navy, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                                        }
                                        TextButton(onClick = { clipboard.setText(AnnotatedString(reference)) }) {
                                            Icon(Icons.Default.ContentCopy, contentDescription = null, modifier = Modifier.size(13.dp))
                                            Spacer(Modifier.width(4.dp))
                                            Text("Copy", fontSize = 11.sp)
                                        }
                                    }
                                }
                            }
                            Text("Simpan bukti transaksi ini. Terima kasih telah menggunakan NcPulsa.", color = Color(0xFF64748B), fontSize = 11.sp)
                        } else {
                            val statusTitle = when (status) {
                                "rejected" -> "DEPOSIT DITOLAK"
                                "expired" -> "DEPOSIT KEDALUWARSA"
                                "cancelled" -> "DEPOSIT DIBATALKAN"
                                else -> "MENUNGGU PEMBAYARAN"
                            }
                            val statusTint = when (status) {
                                "rejected", "expired", "cancelled" -> Color(0xFFB42318)
                                else -> Color(0xFFB7791F)
                            }
                            Surface(color = statusTint.copy(alpha = 0.09f), shape = RoundedCornerShape(16.dp), modifier = Modifier.fillMaxWidth()) {
                                Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(5.dp)) {
                                    Text(statusTitle, color = statusTint, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                                    Text(
                                        when (status) {
                                            "rejected" -> "Permintaan deposit ini ditolak. Lihat catatan admin untuk informasi lebih lanjut."
                                            "expired" -> "Batas waktu pembayaran telah berakhir. Buat permintaan deposit baru jika masih diperlukan."
                                            "cancelled" -> "Permintaan deposit ini telah dibatalkan."
                                            else -> "Selesaikan pembayaran menggunakan nominal dan metode di bawah sebelum batas waktu."
                                        },
                                        color = Navy, fontSize = 11.sp
                                    )
                                }
                            }
                            Text("RINCIAN PEMBAYARAN", color = Navy, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                            Column(Modifier.fillMaxWidth().background(Page, RoundedCornerShape(14.dp)).padding(13.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                Text("Metode pembayaran", color = Color.Gray, fontSize = 10.sp)
                                Text(methodLabel, color = Navy, fontSize = 14.sp, fontWeight = FontWeight.Bold)
                                Text("Nominal yang harus dibayar", color = Color.Gray, fontSize = 10.sp)
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Text(rupiah(transferAmount), color = Blue, fontSize = 23.sp, fontWeight = FontWeight.ExtraBold, modifier = Modifier.weight(1f))
                                    TextButton(onClick = { clipboard.setText(AnnotatedString(transferAmount.toString())) }) {
                                        Icon(Icons.Default.ContentCopy, contentDescription = null, modifier = Modifier.size(13.dp))
                                        Spacer(Modifier.width(3.dp))
                                        Text("Copy", fontSize = 11.sp)
                                    }
                                }
                            }
                            if (status == "pending") {
                                Text(
                                    when {
                                        selectedPaymentMethod == "qris" -> "Pindai kode QRIS di bawah, lalu bayar sesuai nominal yang tertera."
                                        selectedPaymentMethod.startsWith("ewallet:") -> "Kirim pembayaran ke akun e-wallet yang ditampilkan di bawah."
                                        selectedPaymentMethod.startsWith("bank:") -> "Transfer ke rekening bank yang ditampilkan di bawah."
                                        else -> "Selesaikan pembayaran menggunakan metode yang dipilih."
                                    },
                                    color = Color(0xFF64748B), fontSize = 11.sp
                                )
                                if (bankAccounts.isNotEmpty() && (selectedPaymentMethod.isBlank() || selectedPaymentMethod.startsWith("bank:"))) {
                                    Text("TRANSFER BANK", color = Navy, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                                    bankAccounts.filter { selectedPaymentMethod.isBlank() || selectedPaymentMethod == "bank:" + it.optString("account_number") }.forEach { bank ->
                                        Column(Modifier.fillMaxWidth().background(Page, RoundedCornerShape(12.dp)).padding(12.dp), verticalArrangement = Arrangement.spacedBy(5.dp)) {
                                            Text(bank.optString("bank_name", "Transfer bank"), color = Navy, fontWeight = FontWeight.Bold, fontSize = 13.sp)
                                            Row(verticalAlignment = Alignment.CenterVertically) {
                                                Text(bank.optString("account_number"), color = Blue, fontSize = 17.sp, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                                                TextButton(onClick = { clipboard.setText(AnnotatedString(bank.optString("account_number"))) }) { Text("Copy", fontSize = 11.sp) }
                                            }
                                            Text("Atas nama " + bank.optString("account_name"), color = Color.DarkGray, fontSize = 11.sp)
                                        }
                                    }
                                }
                                if (ewallets.isNotEmpty() && (selectedPaymentMethod.isBlank() || selectedPaymentMethod.startsWith("ewallet:"))) {
                                    Text("E-WALLET", color = Navy, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                                    ewallets.filter { selectedPaymentMethod.isBlank() || selectedPaymentMethod == "ewallet:" + it.optString("accountNumber") }.forEach { wallet ->
                                        Column(Modifier.fillMaxWidth().background(Page, RoundedCornerShape(12.dp)).padding(12.dp), verticalArrangement = Arrangement.spacedBy(5.dp)) {
                                            Text(wallet.optString("name"), color = Navy, fontWeight = FontWeight.Bold, fontSize = 13.sp)
                                            Row(verticalAlignment = Alignment.CenterVertically) {
                                                Text(wallet.optString("accountNumber"), color = Blue, fontSize = 16.sp, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                                                TextButton(onClick = { clipboard.setText(AnnotatedString(wallet.optString("accountNumber"))) }) { Text("Copy", fontSize = 11.sp) }
                                            }
                                            Text("Atas nama " + wallet.optString("accountName"), color = Color.DarkGray, fontSize = 11.sp)
                                        }
                                    }
                                }
                                if (qrisImageUrl.isNotBlank() && (selectedPaymentMethod.isBlank() || selectedPaymentMethod == "qris")) {
                                    Text(qrisName.ifBlank { "QRIS" }, color = Navy, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                                    if (qrisBitmap != null) {
                                        Image(bitmap = qrisBitmap!!.asImageBitmap(), contentDescription = "Kode QRIS pembayaran", modifier = Modifier.fillMaxWidth().heightIn(max = 250.dp), contentScale = ContentScale.Fit)
                                    } else {
                                        Text("Gambar QRIS belum dapat dimuat. Periksa koneksi internet atau hubungi admin.", color = Color(0xFFB42318), fontSize = 11.sp)
                                    }
                                }
                                if (deposit.optString("expires_at").isNotBlank()) {
                                    Text("Batas pembayaran: " + deposit.optString("expires_at"), color = Color(0xFF9A6700), fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                                }
                                Text("Saldo akan masuk setelah pembayaran diterima dan diverifikasi admin.", color = Color.Gray, fontSize = 10.sp)
                            }
                            if (deposit.optString("admin_note").isNotBlank()) {
                                Text("Catatan admin: " + deposit.optString("admin_note"), color = Color(0xFF64748B), fontSize = 11.sp)
                            }
                        }
                        if (cancelError.isNotBlank()) Text(cancelError, color = Color(0xFFB42318), fontSize = 11.sp)
                    }
                },
                confirmButton = {
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        if (status == "pending") {
                            OutlinedButton(
                                onClick = {
                                    cancellingDeposit = true
                                    cancelError = ""
                                    scope.launch {
                                        try {
                                            val id = deposit.optString("id")
                                            if (id.isBlank()) throw IllegalStateException("ID deposit tidak ditemukan.")
                                            NcPulsaApi.cancelDeposit(id, token)
                                            activeDeposit = JSONObject(deposit.toString()).put("status", "cancelled")
                                            deposits = deposits.map { row ->
                                                if (row.optString("id") == id) JSONObject(row.toString()).put("status", "cancelled") else row
                                            }
                                            notice = "Permintaan deposit berhasil dibatalkan."
                                            showDepositDialog = false
                                            refresh++
                                        } catch (e: Exception) {
                                            cancelError = e.message ?: "Deposit gagal dibatalkan."
                                        } finally {
                                            cancellingDeposit = false
                                        }
                                    }
                                },
                                enabled = !cancellingDeposit,
                                modifier = Modifier.weight(1.35f).height(46.dp),
                                shape = RoundedCornerShape(12.dp),
                                colors = ButtonDefaults.outlinedButtonColors(contentColor = Color(0xFFB42318)),
                                border = BorderStroke(1.dp, Color(0xFFF2B8B5))
                            ) {
                                if (cancellingDeposit) CircularProgressIndicator(Modifier.size(15.dp), strokeWidth = 2.dp, color = Color(0xFFB42318))
                                else Text("Batalkan Deposit", maxLines = 1, softWrap = false, fontSize = 10.sp, fontWeight = FontWeight.Bold)
                            }
                        }
                        Button(
                            onClick = { showDepositDialog = false },
                            enabled = !cancellingDeposit,
                            modifier = Modifier.weight(1f).height(46.dp),
                            shape = RoundedCornerShape(12.dp),
                            colors = ButtonDefaults.buttonColors(containerColor = Blue)
                        ) { Text("Tutup", maxLines = 1, softWrap = false, fontSize = 12.sp) }
                    }
                },
                dismissButton = { }
            )
        }
    }
}

}

@Composable
private fun ProfileScreen(token: String, memberUsername: String, shopName: String, modifier: Modifier = Modifier, onShopNameChange: (String) -> Unit, onOpenTerms: () -> Unit, onOpenPrivacy: () -> Unit, onLogout: () -> Unit, onIdentityVerificationVisibilityChange: (Boolean) -> Unit) {
    var profile by remember { mutableStateOf<JSONObject?>(null) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf("") }
    var refresh by remember { mutableIntStateOf(0) }
    var editableShopName by remember { mutableStateOf(shopName) }
    var shopNameSaved by remember { mutableStateOf(false) }
    var showShopNameEditor by remember { mutableStateOf(false) }
    var showReferral by remember { mutableStateOf(false) }
    var showIdentityVerification by remember { mutableStateOf(false) }
    var identityVerificationStatus by remember { mutableStateOf("") }
    var showPremiumDialog by remember { mutableStateOf(false) }
    var showLogoutConfirm by remember { mutableStateOf(false) }
    var showAccountDeletionDialog by remember { mutableStateOf(false) }
    var deletionOtpSent by remember { mutableStateOf(false) }
    var deletionOtp by remember { mutableStateOf("") }
    var deletionReason by remember { mutableStateOf("") }
    var deletionBusy by remember { mutableStateOf(false) }
    var deletionMessage by remember { mutableStateOf("") }
    var showPinSettings by remember { mutableStateOf(false) }
    var showPinResetDialog by remember { mutableStateOf(false) }
    var showPinDisableDialog by remember { mutableStateOf(false) }
    var pinDisableBusy by remember { mutableStateOf(false) }
    var pinDisableError by remember { mutableStateOf("") }
    val pinSettingsScope = rememberCoroutineScope()
    var transactionPinConfigured by remember { mutableStateOf(false) }
    var transactionPinEnabled by remember { mutableStateOf(false) }
    var transactionPinStatusError by remember { mutableStateOf("") }
    val profileContext = LocalContext.current
    var biometricPinEnabled by remember(memberUsername) {
        mutableStateOf(BiometricPinVault.hasCredential(profileContext, memberUsername))
    }
    var showBiometricPinDialog by remember { mutableStateOf(false) }
    var biometricPinBusy by remember { mutableStateOf(false) }
    var biometricPinMessage by remember { mutableStateOf("") }
    LaunchedEffect(shopName) { editableShopName = shopName }

    LaunchedEffect(token, refresh) {
        loading = true
        error = ""
        try { profile = NcPulsaApi.me(token).optJSONObject("member") }
        catch (e: Exception) { error = e.message ?: "Profil gagal dimuat." }
        try {
            identityVerificationStatus = NcPulsaApi.identityVerification(token)
                .optJSONObject("verification")?.optString("status").orEmpty()
        } catch (_: Exception) {
            identityVerificationStatus = ""
        }
        try {
            val pinStatus = NcPulsaApi.transactionPinStatus(token)
            transactionPinConfigured = pinStatus.optBoolean("configured", false)
            transactionPinEnabled = pinStatus.optBoolean("enabled", false)
            if (!transactionPinEnabled) {
                BiometricPinVault.clear(profileContext, memberUsername)
                biometricPinEnabled = false
            } else {
                biometricPinEnabled = BiometricPinVault.hasCredential(profileContext, memberUsername)
            }
            transactionPinStatusError = ""
        } catch (e: Exception) {
            transactionPinStatusError = e.message ?: "Status PIN belum dapat dimuat."
        }
        loading = false
    }

    if (showReferral) {
        ReferralScreen(token = token, modifier = modifier, onBack = { showReferral = false })
        return
    }
    if (showIdentityVerification) {
        IdentityVerificationScreen(token = token, modifier = modifier, onBack = {
            showIdentityVerification = false
            onIdentityVerificationVisibilityChange(false)
            refresh++
        })
        return
    }

    if (showPinSettings) {
        BackHandler(enabled = true) {
            when {
                showPinResetDialog -> showPinResetDialog = false
                showPinDisableDialog && !pinDisableBusy -> showPinDisableDialog = false
                !showPinDisableDialog -> showPinSettings = false
            }
            Unit
        }
        Column(modifier.fillMaxSize().background(Page)) {
            Surface(color = Blue, shape = RoundedCornerShape(bottomStart = 18.dp, bottomEnd = 18.dp), shadowElevation = 4.dp, modifier = Modifier.fillMaxWidth()) {
                Row(Modifier.fillMaxWidth().heightIn(min = 58.dp).padding(horizontal = 10.dp, vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                    IconButton(onClick = {
                        when {
                            showPinResetDialog -> showPinResetDialog = false
                            showPinDisableDialog && !pinDisableBusy -> showPinDisableDialog = false
                            !showPinDisableDialog -> showPinSettings = false
                        }
                        Unit
                    }) {
                        Icon(Icons.Default.ArrowBack, contentDescription = "Kembali", tint = Color.White)
                    }
                    Text("Keamanan Akun", color = Color.White, fontSize = 21.sp, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                    IconButton(onClick = { refresh++ }, enabled = !loading) {
                        Icon(Icons.Default.Refresh, contentDescription = "Muat ulang status keamanan", tint = Color.White)
                    }
                }
            }
            Column(
                Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState())
                    .padding(horizontal = 16.dp).padding(top = 14.dp, bottom = 24.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp)
            ) {
                Card(colors = CardDefaults.cardColors(containerColor = Color.White), shape = RoundedCornerShape(18.dp)) {
                    Column(Modifier.fillMaxWidth().padding(18.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                            Surface(color = Color(0xFFE4F7F9), shape = RoundedCornerShape(13.dp)) {
                                Icon(Icons.Default.Shield, contentDescription = null, tint = Blue, modifier = Modifier.padding(12.dp).size(25.dp))
                            }
                            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                Text("PIN Transaksi", color = Navy, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                                Text("Keamanan tambahan untuk transaksi Anda", color = Color(0xFF64748B), fontSize = 11.sp)
                            }
                        }
                        HorizontalDivider(color = Color(0xFFE8EEF3))
                        Text(
                            when {
                                loading -> "Memuat status PIN transaksi..."
                                transactionPinStatusError.isNotBlank() -> transactionPinStatusError
                                !transactionPinConfigured -> "PIN transaksi belum dibuat. Buat PIN 6 digit untuk melindungi pembelian."
                                transactionPinEnabled -> "PIN transaksi aktif. PIN akan diminta saat melakukan pembelian dan pembayaran tagihan."
                                else -> "PIN transaksi sudah dibuat tetapi belum aktif."
                            },
                            color = Color(0xFF64748B), fontSize = 13.sp, lineHeight = 19.sp
                        )
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Icon(
                                if (transactionPinConfigured && transactionPinEnabled) Icons.Default.CheckCircle else Icons.Default.Info,
                                contentDescription = null,
                                tint = if (transactionPinConfigured && transactionPinEnabled) Color(0xFF16803C) else Color(0xFFB7791F)
                            )
                            Text(
                                when {
                                    loading -> "Status sedang diperiksa"
                                    transactionPinStatusError.isNotBlank() -> "Status belum tersedia"
                                    !transactionPinConfigured -> "Belum diatur"
                                    transactionPinEnabled -> "Aktif"
                                    else -> "Belum diaktifkan"
                                },
                                color = Navy, fontSize = 12.sp, fontWeight = FontWeight.SemiBold
                            )
                        }
                        Button(
                            onClick = { showPinResetDialog = true },
                            enabled = !loading && transactionPinStatusError.isBlank(),
                            modifier = Modifier.fillMaxWidth().height(50.dp),
                            shape = RoundedCornerShape(12.dp),
                            colors = ButtonDefaults.buttonColors(containerColor = Blue)
                        ) {
                            Text(if (transactionPinConfigured) "Ubah / Atur Ulang PIN" else "Atur PIN", fontWeight = FontWeight.Bold)
                        }
                        if (transactionPinEnabled) {
                            Text(
                                if (biometricPinEnabled) "Biometrik aktif di perangkat ini. PIN tetap tersedia sebagai cadangan."
                                else "Biometrik bersifat opsional. Aktifkan untuk memakai sidik jari atau wajah saat transaksi.",
                                color = Color(0xFF64748B), fontSize = 12.sp, lineHeight = 18.sp
                            )
                            OutlinedButton(
                                onClick = {
                                    biometricPinMessage = ""
                                    if (biometricPinEnabled) {
                                        BiometricPinVault.clear(profileContext, memberUsername)
                                        biometricPinEnabled = false
                                    } else {
                                        showBiometricPinDialog = true
                                    }
                                },
                                enabled = !loading && transactionPinStatusError.isBlank() && !biometricPinBusy &&
                                    (biometricPinEnabled || BiometricPinVault.canAuthenticate(profileContext)),
                                modifier = Modifier.fillMaxWidth().height(48.dp),
                                shape = RoundedCornerShape(12.dp)
                            ) {
                                Text(if (biometricPinEnabled) "Nonaktifkan Biometrik" else "Aktifkan Sidik Jari / Wajah")
                            }
                            if (!biometricPinEnabled && !BiometricPinVault.canAuthenticate(profileContext)) {
                                Text("Perangkat belum menyediakan biometrik kuat yang didukung. PIN manual tetap dapat digunakan.", color = Color(0xFFB7791F), fontSize = 11.sp)
                            }
                            if (biometricPinMessage.isNotBlank()) {
                                Text(biometricPinMessage, color = Color(0xFFB42318), fontSize = 12.sp)
                            }
                        }
                        if (transactionPinEnabled) {
                            OutlinedButton(
                                onClick = { pinDisableError = ""; showPinDisableDialog = true },
                                enabled = !loading && transactionPinStatusError.isBlank() && !pinDisableBusy,
                                modifier = Modifier.fillMaxWidth().height(48.dp),
                                shape = RoundedCornerShape(12.dp)
                            ) {
                                Text("Nonaktifkan PIN transaksi", fontWeight = FontWeight.Bold)
                            }
                        }
                    }
                }
            }
        }
        TransactionPinDialog(
            visible = showBiometricPinDialog,
            busy = biometricPinBusy,
            error = biometricPinMessage,
            onDismiss = { if (!biometricPinBusy) showBiometricPinDialog = false },
            onSubmit = { pin ->
                showBiometricPinDialog = false
                pinSettingsScope.launch {
                    biometricPinBusy = true
                    biometricPinMessage = ""
                    try {
                        NcPulsaApi.verifyTransactionPin(pin, token)
                        val activity = profileContext as? FragmentActivity
                            ?: throw IllegalStateException("Layar biometrik tidak tersedia. Gunakan PIN manual.")
                        val cipher = BiometricPinVault.newEncryptCipher(memberUsername)
                        val authenticated = authenticateWithBiometric(
                            activity, cipher, "Aktifkan biometrik NcPulsa",
                            "Verifikasi sidik jari atau wajah untuk mengaktifkan konfirmasi transaksi."
                        )
                        if (!authenticated) {
                            BiometricPinVault.clear(profileContext, memberUsername)
                            throw IllegalStateException("Verifikasi biometrik dibatalkan. PIN manual tetap aktif.")
                        }
                        BiometricPinVault.saveAfterBiometric(pin, cipher, profileContext, memberUsername)
                        biometricPinEnabled = true
                    } catch (e: Exception) {
                        biometricPinMessage = e.message ?: "Biometrik belum dapat diaktifkan."
                    } finally {
                        biometricPinBusy = false
                    }
                }
            },
            onForgotPin = { showBiometricPinDialog = false; showPinResetDialog = true },
            onBiometricClick = {
                biometricPinMessage = "Masukkan PIN secara manual untuk mengaktifkan sidik jari."
            }
        )
        TransactionPinResetDialog(
            token = token,
            visible = showPinResetDialog,
            onDismiss = { showPinResetDialog = false },
            onSuccess = {
                BiometricPinVault.clear(profileContext, memberUsername)
                biometricPinEnabled = false
                showPinResetDialog = false
                refresh++
            }
        )
        TransactionPinDisableDialog(
            token = token,
            visible = showPinDisableDialog,
            busy = pinDisableBusy,
            error = pinDisableError,
            onBusyChange = { pinDisableBusy = it },
            onErrorChange = { pinDisableError = it },
            onDismiss = { showPinDisableDialog = false },
            onSuccess = {
                BiometricPinVault.clear(profileContext, memberUsername)
                biometricPinEnabled = false
                transactionPinEnabled = false
                showPinDisableDialog = false
                refresh++
            }
        )
        return
    }

    val data = profile
    val displayName = data?.optString("name").orEmpty().ifBlank { "Member NcPulsa" }
    val username = data?.optString("username").orEmpty().ifBlank { "-" }
    val level = data?.optString("level").orEmpty().ifBlank { "Member" }
    val status = data?.optString("status").orEmpty().ifBlank { "Aktif" }
    val initials = displayName.trim().split(Regex("\\s+")).filter { it.isNotBlank() }
        .take(2).mapNotNull { it.firstOrNull()?.uppercaseChar() }.joinToString("").ifBlank { "N" }

    Column(modifier.fillMaxSize().background(Page)) {
        Surface(color = Blue, shape = RoundedCornerShape(bottomStart = 18.dp, bottomEnd = 18.dp), shadowElevation = 4.dp, modifier = Modifier.fillMaxWidth()) {
            Row(Modifier.fillMaxWidth().heightIn(min = 58.dp).padding(horizontal = 10.dp, vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text("Profil & Akun", color = Color.White, fontSize = 21.sp, fontWeight = FontWeight.ExtraBold)
                    Text("Kelola informasi akun NcPulsa Anda", color = Color.White.copy(alpha = 0.84f), fontSize = 12.sp)
                }
                IconButton(onClick = { refresh++ }, enabled = !loading) {
                    Icon(Icons.Default.Refresh, contentDescription = "Muat ulang profil", tint = Color.White)
                }
            }
        }

        Column(Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 16.dp).padding(top = 14.dp, bottom = 28.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
        Card(
            colors = CardDefaults.cardColors(containerColor = Color.Transparent),
            shape = RoundedCornerShape(22.dp),
            modifier = Modifier.fillMaxWidth()
        ) {
            Box(
                Modifier.fillMaxWidth()
                    .background(Brush.linearGradient(listOf(Color(0xFF17A2B8), Color(0xFF17A2B8), Color(0xFF17A2B8))))
                    .padding(20.dp)
            ) {
                Column(verticalArrangement = Arrangement.spacedBy(13.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Surface(
                            shape = RoundedCornerShape(18.dp),
                            color = Color.White.copy(alpha = 0.18f),
                            modifier = Modifier.size(58.dp)
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                Text(initials, color = Color.White, fontSize = 22.sp, fontWeight = FontWeight.ExtraBold)
                            }
                        }
                        Spacer(Modifier.width(13.dp))
                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                            Text(displayName, color = Color.White, fontSize = 18.sp, fontWeight = FontWeight.Bold)
                            Text("@$username", color = Color(0xFFD6F1F4), fontSize = 12.sp)
                        }
                        Icon(Icons.Default.VerifiedUser, contentDescription = "Akun NcPulsa", tint = Color.White, modifier = Modifier.size(23.dp))
                    }
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Surface(color = Color.White.copy(alpha = 0.17f), shape = RoundedCornerShape(30.dp)) {
                            Row(Modifier.padding(horizontal = 11.dp, vertical = 7.dp), verticalAlignment = Alignment.CenterVertically) {
                                Icon(Icons.Default.Star, contentDescription = null, tint = Color(0xFFFFD76A), modifier = Modifier.size(14.dp))
                                Spacer(Modifier.width(5.dp))
                                Text(level, color = Color.White, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                            }
                        }
                        Surface(color = Color(0x3328C781), shape = RoundedCornerShape(30.dp)) {
                            Row(Modifier.padding(horizontal = 11.dp, vertical = 7.dp), verticalAlignment = Alignment.CenterVertically) {
                                Box(Modifier.size(7.dp).background(Color(0xFF64E6A5), RoundedCornerShape(50)))
                                Spacer(Modifier.width(6.dp))
                                Text(status.replaceFirstChar { it.uppercase() }, color = Color.White, fontSize = 10.sp, fontWeight = FontWeight.SemiBold)
                            }
                        }
                    }
                }
            }
        }

        if (loading && data == null) {
            Card(colors = CardDefaults.cardColors(containerColor = Color.White), shape = RoundedCornerShape(18.dp)) {
                Row(Modifier.fillMaxWidth().padding(20.dp), verticalAlignment = Alignment.CenterVertically) {
                    CircularProgressIndicator(Modifier.size(20.dp), strokeWidth = 2.dp, color = Blue)
                    Spacer(Modifier.width(12.dp))
                    Text("Memuat informasi akun...", color = Color(0xFF64748B), fontSize = 13.sp)
                }
            }
        }
        if (error.isNotBlank()) {
            Card(colors = CardDefaults.cardColors(containerColor = Color(0xFFFFF1F0)), shape = RoundedCornerShape(14.dp)) {
                Row(Modifier.padding(13.dp), verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.Default.Info, contentDescription = null, tint = Color(0xFFB42318))
                    Spacer(Modifier.width(9.dp))
                    Text(error, color = Color(0xFFB42318), fontSize = 12.sp, modifier = Modifier.weight(1f))
                    TextButton(onClick = { refresh++ }) { Text("Coba lagi") }
                }
            }
        }

        Text("INFORMASI PRIBADI", color = Color(0xFF64748B), fontSize = 10.sp, fontWeight = FontWeight.Bold)
        Card(
            colors = CardDefaults.cardColors(containerColor = Color.White),
            shape = RoundedCornerShape(18.dp),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(Modifier.padding(horizontal = 16.dp, vertical = 5.dp)) {
                ProfileDetailRow(Icons.Default.Person, "Nama lengkap", data?.optString("name").orEmpty().ifBlank { "Belum tersedia" })
                HorizontalDivider(color = Color(0xFFF0F3F8))
                ProfileDetailRow(Icons.Default.Badge, "Username", username)
                HorizontalDivider(color = Color(0xFFF0F3F8))
                ProfileDetailRow(Icons.Default.Phone, "Nomor HP", data?.optString("phone").orEmpty().ifBlank { "Belum diisi" })
                HorizontalDivider(color = Color(0xFFF0F3F8))
                ProfileDetailRow(Icons.Default.Email, "Email", data?.optString("email").orEmpty().ifBlank { "Belum diisi" })
            }
        }

        Card(
            modifier = Modifier.fillMaxWidth().clickable {
                if (identityVerificationStatus == "approved") showPremiumDialog = true
                else {
                    onIdentityVerificationVisibilityChange(true)
                    showIdentityVerification = true
                }
            },
            colors = CardDefaults.cardColors(containerColor = Color.White),
            shape = RoundedCornerShape(18.dp),
            elevation = CardDefaults.cardElevation(defaultElevation = 1.dp)
        ) {
            Row(Modifier.fillMaxWidth().padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                Surface(color = Color(0xFFE4F7F9), shape = RoundedCornerShape(12.dp)) {
                    Icon(Icons.Default.VerifiedUser, contentDescription = null, tint = Blue, modifier = Modifier.padding(10.dp).size(24.dp))
                }
                Spacer(Modifier.width(12.dp))
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                    Text(
                        if (identityVerificationStatus == "approved") "Akun sudah premium" else "Verifikasi Identitas",
                        color = Navy, fontSize = 14.sp, fontWeight = FontWeight.Bold
                    )
                    Text(
                        if (identityVerificationStatus == "approved") "Verifikasi identitas berhasil disetujui"
                        else "Kirim foto KTP dan selfie untuk pemeriksaan akun",
                        color = Color(0xFF64748B), fontSize = 11.sp
                    )
                }
                if (identityVerificationStatus == "approved") {
                    Icon(Icons.Default.Star, contentDescription = "Premium", tint = Color(0xFFFFB800))
                } else {
                    Icon(Icons.Default.ChevronRight, contentDescription = null, tint = Blue)
                }
            }
        }

        if (showPremiumDialog) {
            NcAlertDialog(
                onDismissRequest = { showPremiumDialog = false },
                title = { NcPopupHeader("Akun sudah premium") },
                text = { Text("Verifikasi identitas Anda sudah disetujui. Akun ini sudah berstatus premium.") },
                confirmButton = {
                    TextButton(onClick = { showPremiumDialog = false }) { Text("OK") }
                }
            )
        }

        Text("PENGATURAN STRUK TOKO", color = Color(0xFF64748B), fontSize = 10.sp, fontWeight = FontWeight.Bold)
        Card(
            colors = CardDefaults.cardColors(containerColor = Color.White),
            shape = RoundedCornerShape(18.dp),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth().clickable {
                        if (!showShopNameEditor) {
                            editableShopName = shopName
                            shopNameSaved = false
                            showShopNameEditor = true
                        } else {
                            showShopNameEditor = false
                        }
                    },
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Surface(color = Color(0xFFE4F7F9), shape = RoundedCornerShape(11.dp)) {
                        Icon(Icons.Default.Storefront, contentDescription = null, tint = Blue, modifier = Modifier.padding(9.dp))
                    }
                    Spacer(Modifier.width(11.dp))
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Text("Nama toko pada struk", color = Navy, fontSize = 14.sp, fontWeight = FontWeight.Bold)
                        Text(shopName.ifBlank { "NC PULSA" }, color = Color(0xFF64748B), fontSize = 12.sp)
                    }
                    Icon(if (showShopNameEditor) Icons.Default.ExpandLess else Icons.Default.Edit, contentDescription = "Ubah nama toko", tint = Blue)
                }
                if (showShopNameEditor) {
                    OutlinedTextField(
                        value = editableShopName,
                        onValueChange = { editableShopName = it.take(32); shopNameSaved = false },
                        modifier = Modifier.fillMaxWidth(),
                        singleLine = true,
                        label = { Text("Nama toko") },
                        placeholder = { Text("Contoh: NURIZMA CELL", maxLines = 1, softWrap = false) },
                        supportingText = { Text("Maksimal 32 karakter") }
                    )
                    Button(
                        onClick = {
                            val cleanName = editableShopName.trim().ifBlank { "NC PULSA" }
                            editableShopName = cleanName
                            onShopNameChange(cleanName)
                            shopNameSaved = true
                            showShopNameEditor = false
                        },
                        enabled = editableShopName.trim().isNotBlank(),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Icon(Icons.Default.Save, contentDescription = null)
                        Spacer(Modifier.width(8.dp))
                        Text("Simpan nama toko")
                    }
                }
                if (shopNameSaved) {
                    Text("Nama toko berhasil disimpan.", color = Color(0xFF16803C), fontSize = 11.sp)
                }
            }
        }


        Card(colors = CardDefaults.cardColors(containerColor = Color.White), shape = RoundedCornerShape(18.dp), modifier = Modifier.fillMaxWidth().clickable { showReferral = true }) {
            Row(Modifier.fillMaxWidth().padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                Surface(color = Color(0xFFE4F7F9), shape = RoundedCornerShape(12.dp)) { Icon(Icons.Default.GroupAdd, contentDescription = null, tint = Blue, modifier = Modifier.padding(11.dp)) }
                Spacer(Modifier.width(12.dp))
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                    Text("Referral & Komisi", color = Navy, fontWeight = FontWeight.Bold)
                    Text("Bagikan kode, lihat jaringan dan ajukan pencairan komisi", color = Color(0xFF64748B), fontSize = 11.sp)
                }
                Icon(Icons.Default.ChevronRight, contentDescription = null, tint = Blue)
            }
        }
        Text("PREFERENSI & KEAMANAN", color = Color(0xFF64748B), fontSize = 10.sp, fontWeight = FontWeight.Bold)
        Card(
            colors = CardDefaults.cardColors(containerColor = Color.White),
            shape = RoundedCornerShape(18.dp),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp))
                        .clickable { showPinSettings = true }
                        .padding(vertical = 5.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Surface(color = Color(0xFFE4F7F9), shape = RoundedCornerShape(11.dp)) {
                        Icon(Icons.Default.Shield, contentDescription = null, tint = Blue, modifier = Modifier.padding(9.dp))
                    }
                    Spacer(Modifier.width(11.dp))
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Text("Keamanan akun", color = Navy, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                        Text("Atur PIN transaksi dan keamanan akun", color = Color(0xFF64748B), fontSize = 11.sp)
                    }
                    Icon(Icons.Default.ChevronRight, contentDescription = null, tint = Blue)
                }
                HorizontalDivider(color = Color(0xFFF0F3F8))
                Row(
                    modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).clickable(onClick = onOpenTerms).padding(vertical = 5.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Surface(color = Color(0xFFE4F7F9), shape = RoundedCornerShape(11.dp)) {
                        Icon(Icons.Default.Info, contentDescription = null, tint = Blue, modifier = Modifier.padding(9.dp))
                    }
                    Spacer(Modifier.width(11.dp))
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Text("Syarat & Ketentuan", color = Navy, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                        Text("Baca aturan penggunaan layanan NcPulsa", color = Color(0xFF64748B), fontSize = 11.sp)
                    }
                    Icon(Icons.Default.ChevronRight, contentDescription = null, tint = Blue)
                }
                HorizontalDivider(color = Color(0xFFF0F3F8))
                Row(
                    modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp))
                        .clickable(onClick = onOpenPrivacy)
                        .padding(vertical = 5.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Surface(color = Color(0xFFE4F7F9), shape = RoundedCornerShape(11.dp)) {
                        Icon(Icons.Default.PrivacyTip, contentDescription = null, tint = Blue, modifier = Modifier.padding(9.dp))
                    }
                    Spacer(Modifier.width(11.dp))
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Text("Kebijakan Privasi", color = Navy, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                        Text("Pelajari penggunaan dan perlindungan data Anda", color = Color(0xFF64748B), fontSize = 11.sp)
                    }
                    Icon(Icons.Default.ChevronRight, contentDescription = null, tint = Blue)
                }
            }
        }

        Card(
            colors = CardDefaults.cardColors(containerColor = Color.White),
            shape = RoundedCornerShape(18.dp),
            modifier = Modifier.fillMaxWidth().clickable {
                deletionOtp = ""; deletionReason = ""; deletionOtpSent = false; deletionMessage = ""
                showAccountDeletionDialog = true
            }
        ) {
            Row(Modifier.fillMaxWidth().padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                Surface(color = Color(0xFFFFEEEE), shape = RoundedCornerShape(11.dp)) {
                    Icon(Icons.Default.DeleteForever, contentDescription = null, tint = Color(0xFFB42318), modifier = Modifier.padding(9.dp))
                }
                Spacer(Modifier.width(11.dp))
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text("Hapus akun", color = Color(0xFFB42318), fontSize = 13.sp, fontWeight = FontWeight.Bold)
                    Text("Ajukan penghapusan akun dan data pribadi", color = Color(0xFF64748B), fontSize = 11.sp)
                }
                Icon(Icons.Default.ChevronRight, contentDescription = null, tint = Color(0xFFB42318))
            }
        }

        Card(
            colors = CardDefaults.cardColors(containerColor = Color(0xFFE4F7F9)),
            shape = RoundedCornerShape(15.dp),
            modifier = Modifier.fillMaxWidth()
        ) {
            Row(Modifier.padding(14.dp), verticalAlignment = Alignment.Top) {
                Icon(Icons.Default.VerifiedUser, contentDescription = null, tint = Blue, modifier = Modifier.size(19.dp))
                Spacer(Modifier.width(9.dp))
                Text(
                    "Pastikan nomor HP dan email akun selalu benar agar informasi transaksi dapat diterima dengan lancar.",
                    color = Navy, fontSize = 11.sp, lineHeight = 16.sp
                )
            }
        }

        OutlinedButton(
            onClick = { showLogoutConfirm = true },
            modifier = Modifier.fillMaxWidth().height(51.dp),
            shape = RoundedCornerShape(14.dp),
            colors = ButtonDefaults.outlinedButtonColors(contentColor = Color(0xFFB42318)),
            border = androidx.compose.foundation.BorderStroke(1.dp, Color(0xFFF2C7C4))
        ) {
            Icon(Icons.Default.Logout, contentDescription = null)
            Spacer(Modifier.width(9.dp))
            Text("Keluar dari akun", fontWeight = FontWeight.Bold)
        }
        Text("NcPulsa • Akun Anda dilindungi", color = Color(0xFF94A3B8), fontSize = 10.sp, modifier = Modifier.fillMaxWidth(), textAlign = androidx.compose.ui.text.style.TextAlign.Center)
        }
    }


    if (showLogoutConfirm) {
        NcAlertDialog(
            onDismissRequest = { showLogoutConfirm = false },
            icon = {
                Surface(color = Color(0xFFFFEEEE), shape = RoundedCornerShape(50)) {
                    Icon(
                        Icons.Default.Logout,
                        contentDescription = null,
                        tint = Color(0xFFB42318),
                        modifier = Modifier.padding(12.dp).size(28.dp)
                    )
                }
            },
            title = { NcPopupHeader("Keluar dari Akun?") },
            text = {
                Text(
                    "Apakah kamu yakin ingin keluar dari akun NcPulsa ini? Saldo dan riwayat transaksi tetap tersimpan.",
                    color = Color(0xFF334155),
                    textAlign = TextAlign.Center
                )
            },
            confirmButton = {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    OutlinedButton(
                        onClick = { showLogoutConfirm = false },
                        modifier = Modifier.weight(1f).height(48.dp),
                        shape = RoundedCornerShape(12.dp),
                        border = BorderStroke(1.dp, Color(0xFFD7E3EA))
                    ) { Text("Batal", color = Blue, fontWeight = FontWeight.SemiBold, maxLines = 1, softWrap = false, fontSize = 12.sp) }
                    Button(
                        onClick = {
                            showLogoutConfirm = false
                            onLogout()
                        },
                        modifier = Modifier.weight(1.25f).height(48.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = Color(0xFFDC4444)),
                        shape = RoundedCornerShape(12.dp)
                    ) { Text("Ya, Keluar", color = Color.White, fontWeight = FontWeight.Bold, maxLines = 1, softWrap = false, fontSize = 12.sp) }
                }
            },
            dismissButton = { },
            shape = RoundedCornerShape(22.dp),
            containerColor = Color.White
        )
    }

    if (showAccountDeletionDialog) {
        val accountEmail = profile?.optString("email").orEmpty()
        NcAlertDialog(
            onDismissRequest = { if (!deletionBusy) showAccountDeletionDialog = false },
            title = { NcPopupHeader("Ajukan Penghapusan Akun") },
            text = {
                Column(
                    Modifier.fillMaxWidth().heightIn(max = 440.dp).verticalScroll(rememberScrollState()),
                    verticalArrangement = Arrangement.spacedBy(9.dp)
                ) {
                    Text("Permintaan harus diverifikasi melalui email akun. Akun tidak langsung dihapus; tim NcPulsa akan meninjau saldo, komisi, dan transaksi berjalan.", color = Color(0xFF64748B), fontSize = 12.sp, lineHeight = 18.sp)
                    Text("Email akun: " + accountEmail.ifBlank { "Belum tersedia" }, color = Navy, fontWeight = FontWeight.SemiBold, fontSize = 12.sp)
                    if (accountEmail.isBlank()) Text("Tambahkan email aktif pada akun sebelum mengajukan penghapusan.", color = Color(0xFFB42318), fontSize = 12.sp)
                    OutlinedTextField(
                        value = deletionOtp, onValueChange = { deletionOtp = it.filter(Char::isDigit).take(6) },
                        modifier = Modifier.fillMaxWidth(), singleLine = true, label = { Text("Kode OTP 6 digit") }
                    )
                    OutlinedTextField(
                        value = deletionReason, onValueChange = { deletionReason = it.take(500) },
                        modifier = Modifier.fillMaxWidth(), minLines = 2, maxLines = 3, label = { Text("Alasan (opsional)") }
                    )
                    if (deletionMessage.isNotBlank()) Text(deletionMessage, color = if (deletionOtpSent) Color(0xFF16803C) else Color(0xFFB42318), fontSize = 12.sp)
                    OutlinedButton(
                        onClick = {
                            pinSettingsScope.launch {
                                deletionBusy = true; deletionMessage = ""
                                try {
                                    val result = NcPulsaApi.requestAccountDeletionOtp(accountEmail)
                                    deletionOtpSent = true
                                    deletionMessage = result.optString("message", "Jika email terdaftar, kode verifikasi dikirim.")
                                } catch (e: Exception) { deletionMessage = e.message ?: "Kode verifikasi belum dapat dikirim." }
                                finally { deletionBusy = false }
                            }
                        },
                        enabled = !deletionBusy && accountEmail.isNotBlank(),
                        modifier = Modifier.fillMaxWidth()
                    ) { Text(if (deletionBusy) "Memproses…" else if (deletionOtpSent) "Kirim ulang kode OTP" else "Kirim kode OTP ke email") }
                }
            },
            confirmButton = {
                Button(
                    onClick = {
                        pinSettingsScope.launch {
                            deletionBusy = true; deletionMessage = ""
                            try {
                                val result = NcPulsaApi.submitAccountDeletionRequest(accountEmail, deletionOtp, deletionReason)
                                deletionMessage = result.optString("message", "Permintaan penghapusan diterima.")
                                deletionOtpSent = false
                            } catch (e: Exception) { deletionMessage = e.message ?: "Permintaan belum dapat dikirim." }
                            finally { deletionBusy = false }
                        }
                    },
                    enabled = !deletionBusy && deletionOtpSent && deletionOtp.length == 6 && accountEmail.isNotBlank()
                ) { Text(if (deletionBusy) "Mengirim…" else "Kirim permintaan") }
            },
            dismissButton = { TextButton(onClick = { if (!deletionBusy) showAccountDeletionDialog = false }) { Text("Tutup") } },
            shape = RoundedCornerShape(22.dp), containerColor = Color.White
        )
    }
}

@Composable
private fun PrivacyPolicyWebViewScreen(modifier: Modifier = Modifier, onBack: () -> Unit) {
    val context = LocalContext.current
    var loading by remember { mutableStateOf(true) }
    var pageError by remember { mutableStateOf(false) }
    val webView = remember(context) {
        android.webkit.WebView(context).apply {
            // The published privacy page is a trusted, first-party static page.
            // JavaScript is enabled only so its duplicate in-page title can be hidden
            // beneath the native app header after the document loads.
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = false
            settings.allowFileAccess = false
            settings.allowContentAccess = false
            settings.setSupportZoom(false)
            settings.javaScriptCanOpenWindowsAutomatically = false
            settings.setSupportMultipleWindows(false)
            webViewClient = object : android.webkit.WebViewClient() {
                override fun onPageStarted(
                    view: android.webkit.WebView?,
                    url: String?,
                    favicon: android.graphics.Bitmap?
                ) {
                    loading = true
                    pageError = false
                }

                override fun onPageFinished(view: android.webkit.WebView?, url: String?) {
                    loading = false
                    // Keep a single header: the native header matches Syarat dan Ketentuan.
                    // Hide only the duplicate brand/title from the trusted privacy document;
                    // the policy content remains inside the independently scrollable WebView.
                    if (android.net.Uri.parse(url.orEmpty()).host == "ncpulsa-admin-panel.pages.dev") {
                        view?.evaluateJavascript(
                            "(function(){var s=document.createElement('style');s.textContent='.brand,h1{display:none!important}.wrap{margin-top:0!important;padding-top:14px!important}';document.head.appendChild(s);})();",
                            null
                        )
                    }
                }

                override fun onReceivedError(
                    view: android.webkit.WebView?,
                    request: android.webkit.WebResourceRequest?,
                    error: android.webkit.WebResourceError?
                ) {
                    if (request?.isForMainFrame == true) {
                        loading = false
                        pageError = true
                    }
                }

                override fun shouldOverrideUrlLoading(
                    view: android.webkit.WebView?,
                    request: android.webkit.WebResourceRequest?
                ): Boolean {
                    val target = request?.url ?: return true
                    return when {
                        target.scheme?.lowercase() == "https" &&
                            target.host == "ncpulsa-admin-panel.pages.dev" -> false
                        target.scheme?.lowercase() == "mailto" -> {
                            runCatching {
                                context.startActivity(Intent(Intent.ACTION_SENDTO, target))
                            }
                            true
                        }
                        else -> true
                    }
                }
            }
            loadUrl("https://ncpulsa-admin-panel.pages.dev/privacy-policy.html")
        }
    }

    DisposableEffect(webView) {
        onDispose {
            webView.stopLoading()
            webView.destroy()
        }
    }

    BackHandler(enabled = true) {
        if (webView.canGoBack()) webView.goBack() else onBack()
    }

    Column(modifier.fillMaxSize().background(Page)) {
        Surface(
            color = Blue,
            shape = RoundedCornerShape(bottomStart = 18.dp, bottomEnd = 18.dp),
            shadowElevation = 4.dp,
            modifier = Modifier.fillMaxWidth()
        ) {
            Row(
                Modifier.fillMaxWidth().heightIn(min = 58.dp).padding(horizontal = 10.dp, vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                IconButton(onClick = {
                    if (webView.canGoBack()) webView.goBack() else onBack()
                }) {
                    Icon(Icons.Default.ArrowBack, contentDescription = "Kembali ke profil", tint = Color.White)
                }
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text("Kebijakan Privasi", color = Color.White, fontSize = 20.sp, fontWeight = FontWeight.ExtraBold)
                    Text("Penggunaan dan perlindungan data NcPulsa", color = Color.White.copy(alpha = 0.84f), fontSize = 11.sp)
                }
            }
        }
        if (loading) {
            LinearProgressIndicator(
                modifier = Modifier.fillMaxWidth(),
                color = Blue,
                trackColor = Color(0xFFDCECEF)
            )
        }
        Box(Modifier.weight(1f).fillMaxWidth()) {
            androidx.compose.ui.viewinterop.AndroidView(
                factory = { webView },
                modifier = Modifier.fillMaxSize()
            )
            if (pageError) {
                Surface(
                    modifier = Modifier.fillMaxSize(),
                    color = Color.White
                ) {
                    Column(
                        Modifier.fillMaxSize().padding(24.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.Center
                    ) {
                        Icon(Icons.Default.WifiOff, contentDescription = null, tint = Color(0xFFB45309), modifier = Modifier.size(38.dp))
                        Spacer(Modifier.height(10.dp))
                        Text("Halaman kebijakan privasi belum dapat dimuat.", color = Navy, fontWeight = FontWeight.SemiBold, textAlign = TextAlign.Center)
                        Spacer(Modifier.height(12.dp))
                        Button(
                            onClick = {
                                pageError = false
                                loading = true
                                webView.reload()
                            }
                        ) {
                            Icon(Icons.Default.Refresh, contentDescription = null)
                            Spacer(Modifier.width(7.dp))
                            Text("Coba lagi")
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun TermsConditionsScreen(modifier: Modifier = Modifier, onBack: () -> Unit) {
    var expandedSection by remember { mutableIntStateOf(-1) }
    val sections = listOf(
        "1. Ketentuan Umum" to "Dengan menggunakan aplikasi NcPulsa, pengguna dianggap telah membaca dan memahami ketentuan ini. NcPulsa menyediakan fasilitas transaksi produk digital sesuai layanan yang tersedia di aplikasi.",
        "2. Akun dan Keamanan" to "Pengguna wajib memberikan data akun yang benar dan menjaga kerahasiaan username, kata sandi, PIN, serta kode OTP. Segala aktivitas melalui akun menjadi tanggung jawab pengguna. Jangan pernah membagikan kode verifikasi kepada siapa pun, termasuk pihak yang mengaku sebagai petugas.",
        "3. Saldo dan Deposit" to "Deposit diproses setelah pembayaran diterima dan diverifikasi sesuai prosedur. Pastikan nominal dan tujuan pembayaran benar serta gunakan hanya rekening atau metode pembayaran resmi yang ditampilkan di aplikasi. Simpan bukti pembayaran sampai saldo diterima.",
        "4. Transaksi Produk Digital" to "Periksa nomor tujuan, operator, produk, nominal, dan biaya sebelum menekan tombol beli. Transaksi yang telah berhasil diproses ke tujuan yang benar pada umumnya tidak dapat dibatalkan atau dialihkan. Status transaksi mengikuti konfirmasi sistem dan penyedia produk.",
        "5. Harga dan Biaya Layanan" to "Harga jual dan biaya yang ditampilkan pada halaman konfirmasi merupakan acuan sebelum transaksi dilakukan. Harga dapat berubah mengikuti ketersediaan produk dan kebijakan penyedia. Pengguna disarankan memeriksa kembali total pembayaran sebelum menyetujui transaksi.",
        "6. Gangguan dan Pengembalian Dana" to "Gangguan jaringan, sistem, atau penyedia dapat menyebabkan transaksi tertunda. Jangan mengulangi pembayaran untuk transaksi yang masih diproses sebelum memeriksa statusnya. Jika transaksi gagal tetapi saldo terpotong, hubungi bantuan NcPulsa dengan menyertakan ID transaksi dan bukti yang relevan agar dapat diperiksa.",
        "7. Privasi dan Penyalahgunaan" to "Data akun dan informasi transaksi digunakan untuk menjalankan layanan, keamanan, penanganan kendala, dan kebutuhan operasional yang terkait. Pengguna dilarang menyalahgunakan aplikasi, melakukan penipuan, mengganggu sistem, atau menggunakan layanan untuk kegiatan yang melanggar hukum.",
        "8. Perubahan Ketentuan dan Bantuan" to "NcPulsa dapat memperbarui fitur, prosedur, harga, maupun ketentuan layanan sesuai kebutuhan operasional dan aturan yang berlaku. Perubahan akan diinformasikan melalui aplikasi atau kanal resmi bila diperlukan. Untuk pertanyaan atau kendala, gunakan menu Hubungi di aplikasi NcPulsa."
    )

    Column(modifier.fillMaxSize().background(Page)) {
        Surface(color = Blue, shape = RoundedCornerShape(bottomStart = 18.dp, bottomEnd = 18.dp), shadowElevation = 4.dp, modifier = Modifier.fillMaxWidth()) {
            Row(Modifier.fillMaxWidth().heightIn(min = 58.dp).padding(horizontal = 10.dp, vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                IconButton(onClick = onBack) { Icon(Icons.Default.ArrowBack, contentDescription = "Kembali ke profil", tint = Color.White) }
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text("Syarat dan Ketentuan", color = Color.White, fontSize = 20.sp, fontWeight = FontWeight.ExtraBold)
                    Text("Ketentuan penggunaan layanan NcPulsa", color = Color.White.copy(alpha = 0.84f), fontSize = 11.sp)
                }
            }
        }
        Column(
            Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp).padding(top = 14.dp, bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Card(colors = CardDefaults.cardColors(containerColor = Color(0xFFE4F7F9)), shape = RoundedCornerShape(16.dp)) {
                Text(
                    "Mohon baca setiap bagian berikut sebelum menggunakan layanan NcPulsa. Ketuk judul untuk melihat penjelasan.",
                    modifier = Modifier.fillMaxWidth().padding(14.dp),
                    color = Navy, fontSize = 12.sp, lineHeight = 18.sp
                )
            }
            sections.forEachIndexed { index, section ->
                Card(
                    colors = CardDefaults.cardColors(containerColor = Color.White),
                    shape = RoundedCornerShape(15.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(Modifier.fillMaxWidth()) {
                        Row(
                            Modifier.fillMaxWidth().clickable {
                                expandedSection = if (expandedSection == index) -1 else index
                            }.padding(horizontal = 15.dp, vertical = 16.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(section.first, color = Navy, fontSize = 13.sp, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                            Icon(
                                if (expandedSection == index) Icons.Default.ExpandLess else Icons.Default.Add,
                                contentDescription = if (expandedSection == index) "Tutup bagian" else "Buka bagian",
                                tint = Blue
                            )
                        }
                        if (expandedSection == index) {
                            HorizontalDivider(color = Color(0xFFF0F3F8))
                            Text(
                                section.second,
                                modifier = Modifier.fillMaxWidth().padding(horizontal = 15.dp, vertical = 13.dp),
                                color = Color(0xFF475569), fontSize = 12.sp, lineHeight = 19.sp
                            )
                        }
                    }
                }
            }
            Text(
                "Ketentuan ini merupakan informasi penggunaan aplikasi. Hak dan kewajiban pengguna tetap mengikuti peraturan perundang-undangan yang berlaku.",
                color = Color(0xFF64748B), fontSize = 10.sp, lineHeight = 15.sp,
                modifier = Modifier.padding(horizontal = 3.dp, vertical = 5.dp)
            )
        }
    }
}

@Composable
private fun KycCameraCaptureDialog(
    kind: String,
    onDismiss: () -> Unit,
    onCaptured: (File) -> Unit,
    onCameraError: (String) -> Unit
) {
    val context = LocalContext.current
    val lifecycleOwner = androidx.lifecycle.compose.LocalLifecycleOwner.current
    val previewView = remember {
        androidx.camera.view.PreviewView(context).apply {
            scaleType = androidx.camera.view.PreviewView.ScaleType.FILL_CENTER
            implementationMode = androidx.camera.view.PreviewView.ImplementationMode.COMPATIBLE
        }
    }
    var imageCapture by remember { mutableStateOf<androidx.camera.core.ImageCapture?>(null) }
    var cameraReady by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    var cameraError by remember { mutableStateOf("") }

    DisposableEffect(lifecycleOwner, kind) {
        var cameraProvider: androidx.camera.lifecycle.ProcessCameraProvider? = null
        var disposed = false
        val providerFuture = androidx.camera.lifecycle.ProcessCameraProvider.getInstance(context)
        providerFuture.addListener({
            if (disposed) return@addListener
            try {
                val provider = providerFuture.get()
                cameraProvider = provider
                val preview = androidx.camera.core.Preview.Builder().build().also {
                    it.setSurfaceProvider(previewView.surfaceProvider)
                }
                val capture = androidx.camera.core.ImageCapture.Builder()
                    .setCaptureMode(androidx.camera.core.ImageCapture.CAPTURE_MODE_MINIMIZE_LATENCY)
                    .setTargetRotation(previewView.display?.rotation ?: android.view.Surface.ROTATION_0)
                    .build()
                val selector = if (kind == "selfie") {
                    androidx.camera.core.CameraSelector.DEFAULT_FRONT_CAMERA
                } else {
                    androidx.camera.core.CameraSelector.DEFAULT_BACK_CAMERA
                }
                provider.unbindAll()
                provider.bindToLifecycle(lifecycleOwner, selector, preview, capture)
                imageCapture = capture
                cameraReady = true
                cameraError = ""
            } catch (error: Exception) {
                cameraError = error.message ?: "Kamera tidak dapat dibuka pada perangkat ini."
            }
        }, androidx.core.content.ContextCompat.getMainExecutor(context))
        onDispose {
            disposed = true
            cameraProvider?.unbindAll()
            imageCapture = null
            cameraReady = false
        }
    }

    androidx.activity.compose.BackHandler(enabled = true, onBack = onDismiss)
    androidx.compose.ui.window.Dialog(
        onDismissRequest = { if (!busy) onDismiss() },
        properties = androidx.compose.ui.window.DialogProperties(usePlatformDefaultWidth = false)
    ) {
        Surface(
            modifier = Modifier.fillMaxWidth(0.96f).fillMaxHeight(0.88f),
            shape = RoundedCornerShape(20.dp),
            color = Color(0xFF101820)
        ) {
            Column(Modifier.fillMaxSize().padding(12.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        if (kind == "ktp") "Foto KTP" else "Selfie sambil memegang KTP",
                        color = Color.White,
                        fontSize = 16.sp,
                        fontWeight = FontWeight.Bold,
                        modifier = Modifier.weight(1f)
                    )
                    IconButton(onClick = onDismiss, enabled = !busy) {
                        Icon(Icons.Default.Close, contentDescription = "Tutup kamera", tint = Color.White)
                    }
                }
                Box(
                    Modifier.weight(1f).fillMaxWidth()
                        .clip(RoundedCornerShape(14.dp))
                        .background(Color.Black)
                ) {
                    androidx.compose.ui.viewinterop.AndroidView(
                        factory = { previewView },
                        modifier = Modifier.fillMaxSize()
                    )
                    Canvas(Modifier.fillMaxSize()) {
                        val guideColor = Color(0xFF35E0C1)
                        if (kind == "ktp") {
                            val guideWidth = size.width * 0.88f
                            val guideHeight = guideWidth / 1.58f
                            drawRoundRect(
                                color = guideColor,
                                topLeft = androidx.compose.ui.geometry.Offset(
                                    (size.width - guideWidth) / 2f,
                                    (size.height - guideHeight) / 2f
                                ),
                                size = androidx.compose.ui.geometry.Size(guideWidth, guideHeight),
                                cornerRadius = androidx.compose.ui.geometry.CornerRadius(14.dp.toPx()),
                                style = Stroke(width = 3.dp.toPx())
                            )
                        } else {
                            val faceWidth = size.width * 0.57f
                            val faceHeight = size.height * 0.43f
                            drawOval(
                                color = guideColor,
                                topLeft = androidx.compose.ui.geometry.Offset(
                                    (size.width - faceWidth) / 2f,
                                    size.height * 0.12f
                                ),
                                size = androidx.compose.ui.geometry.Size(faceWidth, faceHeight),
                                style = Stroke(width = 3.dp.toPx())
                            )
                            val cardWidth = size.width * 0.42f
                            val cardHeight = cardWidth / 1.58f
                            drawRoundRect(
                                color = guideColor,
                                topLeft = androidx.compose.ui.geometry.Offset(
                                    (size.width - cardWidth) / 2f,
                                    size.height * 0.68f
                                ),
                                size = androidx.compose.ui.geometry.Size(cardWidth, cardHeight),
                                cornerRadius = androidx.compose.ui.geometry.CornerRadius(8.dp.toPx()),
                                style = Stroke(width = 2.dp.toPx())
                            )
                        }
                    }
                    if (!cameraReady && cameraError.isBlank()) {
                        CircularProgressIndicator(
                            modifier = Modifier.align(Alignment.Center),
                            color = Color(0xFF35E0C1)
                        )
                    }
                    if (cameraError.isNotBlank()) {
                        Text(
                            cameraError,
                            color = Color.White,
                            textAlign = TextAlign.Center,
                            modifier = Modifier.align(Alignment.Center).padding(20.dp)
                        )
                    }
                }
                Text(
                    if (kind == "ktp") "Posisikan seluruh KTP di dalam bingkai. Hindari pantulan cahaya dan pastikan tulisan terbaca."
                    else "Posisikan wajah di dalam oval dan pegang KTP pada bingkai kecil di bawah wajah.",
                    color = Color.White.copy(alpha = 0.88f),
                    fontSize = 12.sp,
                    lineHeight = 17.sp
                )
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    OutlinedButton(
                        onClick = onDismiss,
                        enabled = !busy,
                        modifier = Modifier.weight(1f).height(48.dp),
                        colors = ButtonDefaults.outlinedButtonColors(contentColor = Color.White)
                    ) { Text("BATAL") }
                    Button(
                        onClick = {
                            val capture = imageCapture
                            if (capture == null || busy) return@Button
                            val directory = File(context.cacheDir, "kyc_capture")
                            if (!directory.exists() && !directory.mkdirs()) {
                                onCameraError("Penyimpanan sementara kamera tidak tersedia.")
                                return@Button
                            }
                            val outputFile = runCatching { File.createTempFile("ncpulsa_kyc_", ".jpg", directory) }.getOrElse {
                                onCameraError("Gagal menyiapkan file foto sementara.")
                                return@Button
                            }
                            busy = true
                            val options = androidx.camera.core.ImageCapture.OutputFileOptions.Builder(outputFile).build()
                            capture.takePicture(
                                options,
                                androidx.core.content.ContextCompat.getMainExecutor(context),
                                object : androidx.camera.core.ImageCapture.OnImageSavedCallback {
                                    override fun onImageSaved(result: androidx.camera.core.ImageCapture.OutputFileResults) {
                                        busy = false
                                        onCaptured(outputFile)
                                    }
                                    override fun onError(exception: androidx.camera.core.ImageCaptureException) {
                                        busy = false
                                        runCatching { outputFile.delete() }
                                        onCameraError(exception.message ?: "Gagal mengambil foto. Silakan coba lagi.")
                                    }
                                }
                            )
                        },
                        enabled = cameraReady && !busy && cameraError.isBlank(),
                        modifier = Modifier.weight(1f).height(48.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF17A2B8))
                    ) {
                        if (busy) CircularProgressIndicator(Modifier.size(18.dp), color = Color.White, strokeWidth = 2.dp)
                        else {
                            Icon(Icons.Default.CameraAlt, contentDescription = null)
                            Spacer(Modifier.width(7.dp))
                            Text("AMBIL FOTO")
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun IdentityVerificationScreen(token: String, modifier: Modifier = Modifier, onBack: () -> Unit) {
    // Handle system Back here so the parent tab handler cannot leave the nav bar hidden.
    BackHandler(enabled = true, onBack = onBack)
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var ktpBitmap by remember { mutableStateOf<Bitmap?>(null) }
    var selfieBitmap by remember { mutableStateOf<Bitmap?>(null) }
    var verification by remember { mutableStateOf<JSONObject?>(null) }
    var loading by remember { mutableStateOf(true) }
    var submitting by remember { mutableStateOf(false) }
    var privacyConsent by remember { mutableStateOf(false) }
    var nikInput by remember { mutableStateOf("") }
    var ktpNameInput by remember { mutableStateOf("") }
    var message by remember { mutableStateOf("") }
    var refresh by remember { mutableIntStateOf(0) }
    var captureKind by remember { mutableStateOf("ktp") }
    var showCameraCapture by remember { mutableStateOf(false) }
    var showCameraSettingsDialog by remember { mutableStateOf(false) }

    LaunchedEffect(Unit) {
        File(context.cacheDir, "kyc_capture").listFiles()?.forEach { runCatching { it.delete() } }
    }

    LaunchedEffect(token, refresh) {
        loading = true
        try {
            verification = NcPulsaApi.identityVerification(token).optJSONObject("verification")
            verification?.let { saved ->
                if (nikInput.isBlank()) nikInput = saved.optString("nik").orEmpty().filter(Char::isDigit).take(16)
                if (ktpNameInput.isBlank()) ktpNameInput = saved.optString("ktp_name").orEmpty().take(100)
            }
        } catch (e: Exception) { message = e.message ?: "Status verifikasi belum dapat dimuat." }
        finally { loading = false }
    }

    fun openCameraCapture() {
        showCameraCapture = true
    }

    val cameraPermissionLauncher = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) {
            openCameraCapture()
        } else {
            val activity = context as? Activity
            if (activity?.shouldShowRequestPermissionRationale(Manifest.permission.CAMERA) == true) {
                message = "Izin kamera diperlukan untuk mengambil foto KTP dan selfie. Ketuk tombol foto lalu izinkan kamera."
            } else {
                showCameraSettingsDialog = true
            }
        }
    }

    fun capture(kind: String) {
        captureKind = kind
        if (ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            cameraPermissionLauncher.launch(Manifest.permission.CAMERA)
            return
        }
        openCameraCapture()
    }

    if (showCameraCapture) {
        KycCameraCaptureDialog(
            kind = captureKind,
            onDismiss = { showCameraCapture = false },
            onCaptured = { file ->
                showCameraCapture = false
                val bitmap = runCatching { decodeKycBitmap(context, Uri.fromFile(file)) }.getOrNull()
                runCatching { file.delete() }
                if (bitmap != null) {
                    if (captureKind == "ktp") ktpBitmap = bitmap else selfieBitmap = bitmap
                    message = if (captureKind == "ktp") "Foto KTP berhasil diambil." else "Foto selfie berhasil diambil."
                } else {
                    message = "Foto tidak dapat dibaca. Silakan ambil ulang."
                }
            },
            onCameraError = { error ->
                showCameraCapture = false
                message = error
            }
        )
    }

    if (showCameraSettingsDialog) {
        NcAlertDialog(
            onDismissRequest = { showCameraSettingsDialog = false },
            title = { NcPopupHeader("Izin kamera diperlukan") },
            text = { Text("Akses kamera belum diizinkan. Aktifkan izin Kamera melalui Pengaturan aplikasi agar Anda dapat mengambil foto KTP dan selfie.") },
            confirmButton = {
                TextButton(onClick = {
                    showCameraSettingsDialog = false
                    val settingsIntent = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
                        data = Uri.fromParts("package", context.packageName, null)
                    }
                    context.startActivity(settingsIntent)
                }) { Text("Buka Pengaturan") }
            },
            dismissButton = {
                TextButton(onClick = { showCameraSettingsDialog = false }) { Text("Nanti") }
            }
        )
    }

    val status = verification?.optString("status").orEmpty()
    val canSubmit = status != "pending" && status != "approved"
    val statusText = when (status) {
        "approved" -> "Verifikasi disetujui"
        "pending" -> "Menunggu pemeriksaan admin"
        "rejected" -> "Verifikasi ditolak — silakan kirim ulang dokumen"
        else -> "Belum melakukan verifikasi"
    }

    Column(modifier.fillMaxSize().background(Page)) {
        Surface(
            color = Blue,
            shape = RoundedCornerShape(bottomStart = 18.dp, bottomEnd = 18.dp),
            shadowElevation = 4.dp,
            modifier = Modifier.fillMaxWidth()
        ) {
            // Samakan tinggi, padding, tipografi, dan susunan header dengan layar Riwayat.
            Row(
                Modifier.fillMaxWidth().heightIn(min = 58.dp).padding(horizontal = 10.dp, vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                IconButton(onClick = onBack) {
                    Icon(Icons.Default.ArrowBack, contentDescription = "Kembali", tint = Color.White)
                }
                Text(
                    "Verifikasi Identitas",
                    color = Color.White,
                    fontSize = 21.sp,
                    fontWeight = FontWeight.Bold,
                    modifier = Modifier.weight(1f)
                )
                IconButton(onClick = { refresh++ }, enabled = !loading) {
                    Icon(Icons.Default.Refresh, contentDescription = "Muat ulang", tint = Color.White)
                }
            }
        }
        Column(Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(13.dp)) {
            Card(colors = CardDefaults.cardColors(containerColor = Color.White), shape = RoundedCornerShape(16.dp)) {
                Column(Modifier.fillMaxWidth().padding(15.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(statusText, color = if (status == "approved") Color(0xFF16803C) else if (status == "rejected") Color(0xFFB42318) else Navy, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                    if (verification?.optString("nik").orEmpty().isNotBlank()) Text("NIK: " + verification!!.optString("nik"), color = Navy, fontSize = 12.sp)
                    if (verification?.optString("ktp_name").orEmpty().isNotBlank()) Text("Nama KTP: " + verification!!.optString("ktp_name"), color = Navy, fontSize = 12.sp)
                    if (verification?.optString("admin_note").orEmpty().isNotBlank()) Text("Catatan admin: " + verification!!.optString("admin_note"), color = Color(0xFFB42318), fontSize = 12.sp)
                    if (verification != null) Text("Dikirim: " + verification!!.optString("submitted_at").replace('T', ' ').take(16), color = Color(0xFF64748B), fontSize = 10.sp)
                }
            }
            Text("DATA IDENTITAS PADA KTP", color = Color(0xFF64748B), fontSize = 10.sp, fontWeight = FontWeight.Bold)
            OutlinedTextField(
                value = nikInput,
                onValueChange = { nikInput = it.filter(Char::isDigit).take(16) },
                modifier = Modifier.fillMaxWidth(),
                label = { Text("NIK (16 digit)") },
                placeholder = { Text("Masukkan NIK sesuai KTP") },
                singleLine = true,
                enabled = canSubmit && !submitting,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                supportingText = { Text("${nikInput.length}/16 digit") },
                isError = nikInput.isNotBlank() && nikInput.length != 16
            )
            OutlinedTextField(
                value = ktpNameInput,
                onValueChange = { ktpNameInput = it.take(100) },
                modifier = Modifier.fillMaxWidth(),
                label = { Text("Nama lengkap sesuai KTP") },
                placeholder = { Text("Nama wajib diisi sesuai KTP") },
                singleLine = false,
                enabled = canSubmit && !submitting,
                supportingText = { Text("Pastikan nama tidak kosong dan sesuai KTP") },
                isError = ktpNameInput.isNotBlank() && ktpNameInput.trim().length < 2
            )
            Text("1. FOTO KTP", color = Color(0xFF64748B), fontSize = 10.sp, fontWeight = FontWeight.Bold)
            Card(colors = CardDefaults.cardColors(containerColor = Color.White), shape = RoundedCornerShape(16.dp)) {
                Column(Modifier.fillMaxWidth().padding(14.dp), verticalArrangement = Arrangement.spacedBy(9.dp)) {
                    Image(
                        painter = painterResource(id = R.drawable.ktp),
                        contentDescription = "Contoh foto KTP yang benar dan salah",
                        modifier = Modifier.fillMaxWidth().heightIn(max = 180.dp),
                        contentScale = ContentScale.Fit
                    )
                    if (ktpBitmap != null) Image(ktpBitmap!!.asImageBitmap(), contentDescription = "Pratinjau KTP", modifier = Modifier.fillMaxWidth().heightIn(max = 210.dp), contentScale = ContentScale.Fit)
                    else Text("Ambil foto bagian depan KTP dengan tulisan yang jelas dan tidak terpotong.", color = Color(0xFF64748B), fontSize = 12.sp)
                    OutlinedButton(onClick = { capture("ktp") }, enabled = canSubmit && !submitting, modifier = Modifier.fillMaxWidth()) {
                        Icon(Icons.Default.CameraAlt, contentDescription = null); Spacer(Modifier.width(8.dp)); Text(if (ktpBitmap == null) "Ambil Foto KTP" else "Ulangi Foto KTP")
                    }
                }
            }
            Text("2. SELFIE MEMEGANG KTP", color = Color(0xFF64748B), fontSize = 10.sp, fontWeight = FontWeight.Bold)
            Card(colors = CardDefaults.cardColors(containerColor = Color.White), shape = RoundedCornerShape(16.dp)) {
                Column(Modifier.fillMaxWidth().padding(14.dp), verticalArrangement = Arrangement.spacedBy(9.dp)) {
                    Image(
                        painter = painterResource(id = R.drawable.selfi_ktp),
                        contentDescription = "Contoh posisi selfie memegang KTP yang benar dan salah",
                        modifier = Modifier.fillMaxWidth().heightIn(max = 180.dp),
                        contentScale = ContentScale.Fit
                    )
                    if (selfieBitmap != null) Image(selfieBitmap!!.asImageBitmap(), contentDescription = "Pratinjau selfie", modifier = Modifier.fillMaxWidth().heightIn(max = 210.dp), contentScale = ContentScale.Fit)
                    else Text("Pastikan wajah dan KTP terlihat jelas dalam satu foto.", color = Color(0xFF64748B), fontSize = 12.sp)
                    OutlinedButton(onClick = { capture("selfie") }, enabled = canSubmit && !submitting, modifier = Modifier.fillMaxWidth()) {
                        Icon(Icons.Default.CameraAlt, contentDescription = null); Spacer(Modifier.width(8.dp)); Text(if (selfieBitmap == null) "Ambil Foto Selfie" else "Ulangi Foto Selfie")
                    }
                }
            }
            Row(verticalAlignment = Alignment.Top, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Checkbox(checked = privacyConsent, onCheckedChange = { privacyConsent = it }, enabled = canSubmit && !submitting)
                Text("Saya setuju foto KTP diproses oleh Google Gemini untuk membaca NIK/nama jika OCR aktif, dan kedua foto disimpan secara privat di Google Drive NcPulsa agar admin berwenang dapat memeriksanya.", color = Color(0xFF64748B), fontSize = 11.sp, lineHeight = 16.sp)
            }
            if (message.isNotBlank()) Text(message, color = if (message.contains("gagal", true) || message.contains("tidak", true)) Color(0xFFB42318) else Navy, fontSize = 12.sp)
            Button(
                onClick = {
                    val nik = nikInput.filter(Char::isDigit)
                    val ktpName = ktpNameInput.trim().replace(Regex("\\s+"), " ")
                    if (nik.length != 16) {
                        message = "NIK wajib 16 digit. Periksa atau isi NIK secara manual."
                        return@Button
                    }
                    if (ktpName.length < 2) {
                        message = "Nama lengkap sesuai KTP wajib diisi."
                        return@Button
                    }
                    val ktp = ktpBitmap ?: return@Button
                    val selfie = selfieBitmap ?: return@Button
                    scope.launch {
                        submitting = true
                        message = "Mengirim dokumen secara aman…"
                        try {
                            val result = NcPulsaApi.submitIdentityVerification(token, encodeKycBitmap(ktp), encodeKycBitmap(selfie), privacyConsent, nik, ktpName)
                            message = result.optString("message", "Dokumen berhasil dikirim.")
                            ktpBitmap = null
                            selfieBitmap = null
                            privacyConsent = false
                            refresh++
                        } catch (e: Exception) {
                            message = e.message ?: "Pengiriman dokumen gagal."
                        } finally { submitting = false }
                    }
                },
                enabled = canSubmit && !submitting && privacyConsent && nikInput.filter(Char::isDigit).length == 16 && ktpNameInput.trim().length >= 2 && ktpBitmap != null && selfieBitmap != null,
                modifier = Modifier.fillMaxWidth().height(52.dp),
                shape = RoundedCornerShape(12.dp)
            ) {
                if (submitting) CircularProgressIndicator(Modifier.size(18.dp), color = Color.White, strokeWidth = 2.dp)
                else Text("KIRIM UNTUK VERIFIKASI", fontWeight = FontWeight.Bold)
            }
            if (loading) LinearProgressIndicator(Modifier.fillMaxWidth(), color = Blue)
        }
    }
}

@Composable
private fun ReferralScreen(token: String, modifier: Modifier = Modifier, onBack: () -> Unit) {
    val context = LocalContext.current
    val clipboard = LocalClipboardManager.current
    val scope = rememberCoroutineScope()
    var data by remember { mutableStateOf<JSONObject?>(null) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf("") }
    var amountText by remember { mutableStateOf("") }
    var submitting by remember { mutableStateOf(false) }
    var message by remember { mutableStateOf("") }
    var refresh by remember { mutableIntStateOf(0) }
    var selectedReferralTab by remember { mutableIntStateOf(0) }

    LaunchedEffect(token, refresh) {
        loading = true
        error = ""
        try { data = NcPulsaApi.referral(token) }
        catch (e: Exception) { error = e.message ?: "Data referral gagal dimuat." }
        finally { loading = false }
    }

    val code = data?.optString("code").orEmpty()
    val exchangePrefs = remember { context.getSharedPreferences("ncpulsa_member_referral_exchange", Context.MODE_PRIVATE) }
    val exchangeRequestKey = remember(code, token) {
        "pending_exchange_" + code.ifBlank { token.hashCode().toString() }
    }
    var pendingExchangeId by remember(exchangeRequestKey) {
        mutableStateOf(exchangePrefs.getString(exchangeRequestKey + "_id", null).orEmpty())
    }
    var pendingExchangeAmount by remember(exchangeRequestKey) {
        mutableLongStateOf(exchangePrefs.getLong(exchangeRequestKey + "_amount", 0L))
    }
    val downlines = data?.optJSONArray("downlines")
    val commissions = data?.optJSONArray("commissions")
    val withdrawals = data?.optJSONArray("withdrawals")
    val available = data?.optLong("available_commission", 0L) ?: 0L
    val minimumExchange = data?.optLong("minimum_exchange", 500L) ?: 500L
    val commissionTotal = data?.optLong("commission_total", 0L) ?: 0L
    val downlineCount = data?.optLong("downline_count", 0L) ?: 0L

    fun referralDate(value: String): String =
        value.replace('T', ' ').removeSuffix("Z").take(16).ifBlank { "Tanggal tidak tersedia" }

    fun referralStatus(value: String): String = when (value.lowercase()) {
        "approved" -> "Disetujui"
        "pending" -> "Menunggu"
        "paid" -> "Dibayar"
        "rejected" -> "Ditolak"
        else -> value.replaceFirstChar { if (it.isLowerCase()) it.titlecase() else it.toString() }.ifBlank { "Diproses" }
    }

    val teal = Color(0xFF17A2B8)
    val muted = Color(0xFF64748B)

    Column(modifier.fillMaxSize().background(Page)) {
        Surface(color = Blue, shape = RoundedCornerShape(bottomStart = 18.dp, bottomEnd = 18.dp), shadowElevation = 4.dp, modifier = Modifier.fillMaxWidth()) {
            Row(Modifier.fillMaxWidth().heightIn(min = 58.dp).padding(horizontal = 10.dp, vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                IconButton(onClick = onBack) { Icon(Icons.Default.ArrowBack, contentDescription = "Kembali ke profil", tint = Color.White) }
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text("Referral & Komisi", color = Color.White, fontSize = 20.sp, fontWeight = FontWeight.ExtraBold)
                    Text("Kelola jaringan dan pendapatan referral", color = Color.White.copy(alpha = 0.84f), fontSize = 11.sp)
                }
                IconButton(onClick = { refresh++ }, enabled = !loading) {
                    Icon(Icons.Default.Refresh, contentDescription = "Muat ulang referral", tint = Color.White)
                }
            }
        }

        Row(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 10.dp, vertical = 10.dp),
            horizontalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            val tabLabels = listOf("Referral & Komisi", "Riwayat Komisi", "Riwayat Penukaran")
            tabLabels.forEachIndexed { index, label ->
                val selected = selectedReferralTab == index
                val tabModifier = Modifier.weight(1f).heightIn(min = 52.dp)
                if (selected) {
                    Button(
                        onClick = { selectedReferralTab = index },
                        modifier = tabModifier,
                        contentPadding = PaddingValues(horizontal = 3.dp, vertical = 7.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = teal, contentColor = Color.White),
                        shape = RoundedCornerShape(10.dp)
                    ) {
                        Text(label, fontSize = 10.sp, lineHeight = 12.sp, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center, maxLines = 2)
                    }
                } else {
                    OutlinedButton(
                        onClick = { selectedReferralTab = index },
                        modifier = tabModifier,
                        contentPadding = PaddingValues(horizontal = 3.dp, vertical = 7.dp),
                        shape = RoundedCornerShape(10.dp)
                    ) {
                        Text(label, fontSize = 10.sp, lineHeight = 12.sp, fontWeight = FontWeight.SemiBold, textAlign = TextAlign.Center, maxLines = 2)
                    }
                }
            }
        }

        Column(
            Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp).padding(top = 4.dp, bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            if (loading && data == null) {
                Box(Modifier.fillMaxWidth().padding(24.dp), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator(color = teal)
                }
            }
            if (error.isNotBlank()) {
                Text(error, color = Color(0xFFB42318), fontSize = 12.sp)
                TextButton(onClick = { refresh++ }) { Text("Coba lagi") }
            }
            if (data != null) {
                when (selectedReferralTab) {
                    0 -> {
                        Text(
                            "Ajak pengguna bergabung menggunakan kode referral Anda. Komisi mengikuti transaksi yang memenuhi ketentuan.",
                            color = muted, fontSize = 12.sp
                        )
                        Card(
                            colors = CardDefaults.cardColors(containerColor = Color(0xFFE4F7F9)),
                            shape = RoundedCornerShape(16.dp),
                            elevation = CardDefaults.cardElevation(defaultElevation = 4.dp)
                        ) {
                            Column(Modifier.fillMaxWidth().padding(14.dp), verticalArrangement = Arrangement.spacedBy(9.dp)) {
                                Text("KODE REFERRAL ANDA", color = muted, fontSize = 10.sp, fontWeight = FontWeight.Bold)
                                Text(code.ifBlank { "Belum tersedia" }, color = Navy, fontSize = 21.sp, fontWeight = FontWeight.ExtraBold)
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    OutlinedButton(
                                        onClick = { clipboard.setText(AnnotatedString(code)); message = "Kode referral disalin." },
                                        enabled = code.isNotBlank()
                                    ) {
                                        Icon(Icons.Default.ContentCopy, contentDescription = null)
                                        Spacer(Modifier.width(5.dp))
                                        Text("Salin")
                                    }
                                    Button(
                                        onClick = {
                                            val send = Intent(Intent.ACTION_SEND).apply {
                                                type = "text/plain"
                                                putExtra(Intent.EXTRA_TEXT, "Gabung NcPulsa menggunakan kode referral saya: " + code)
                                            }
                                            context.startActivity(Intent.createChooser(send, "Bagikan kode referral"))
                                        },
                                        enabled = code.isNotBlank(),
                                        colors = ButtonDefaults.buttonColors(containerColor = teal)
                                    ) {
                                        Icon(Icons.Default.Share, contentDescription = null)
                                        Spacer(Modifier.width(5.dp))
                                        Text("Bagikan")
                                    }
                                }
                            }
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            ReferralMetric("Total referral", downlineCount.toString() + " anggota", Modifier.weight(1f))
                            ReferralMetric("Total komisi", rupiah(commissionTotal), Modifier.weight(1f))
                        }
                        Card(
                            colors = CardDefaults.cardColors(containerColor = Color(0xFFF2FBF6)),
                            shape = RoundedCornerShape(14.dp),
                            elevation = CardDefaults.cardElevation(defaultElevation = 4.dp)
                        ) {
                            Column(Modifier.fillMaxWidth().padding(14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                Text("KOMISI TERSEDIA UNTUK DITUKAR", color = Color(0xFF47735A), fontSize = 10.sp, fontWeight = FontWeight.Bold)
                                Text(rupiah(available), color = Color(0xFF167A45), fontSize = 22.sp, fontWeight = FontWeight.ExtraBold)
                            }
                        }

                        Text("TUKAR KOMISI KE SALDO UTAMA", color = muted, fontSize = 10.sp, fontWeight = FontWeight.Bold)
                        OutlinedTextField(
                            value = amountText,
                            onValueChange = { amountText = it.filter(Char::isDigit).take(12) },
                            modifier = Modifier.fillMaxWidth(),
                            singleLine = true,
                            label = { Text("Nominal penukaran", maxLines = 1, softWrap = false) },
                            prefix = { Text("Rp ") }
                        )
                        if (pendingExchangeId.isNotBlank()) {
                            Text(
                                "Percobaan penukaran sebelumnya belum terkonfirmasi. Masukkan kembali nominal " +
                                    rupiah(pendingExchangeAmount) + " lalu tekan tombol penukaran untuk memeriksa hasilnya dengan aman.",
                                color = Color(0xFFB7791F),
                                fontSize = 11.sp
                            )
                        }
                        Button(
                            onClick = {
                                val amount = amountText.toLongOrNull() ?: 0L
                                if (pendingExchangeId.isNotBlank() && pendingExchangeAmount != amount) {
                                    message = "Ada percobaan penukaran sebelumnya yang belum terkonfirmasi. Ulangi nominal " + rupiah(pendingExchangeAmount) + " terlebih dahulu."
                                } else {
                                    scope.launch {
                                        submitting = true
                                        message = ""
                                        try {
                                            val requestId = pendingExchangeId.ifBlank {
                                                java.util.UUID.randomUUID().toString().also { id ->
                                                    pendingExchangeId = id
                                                    pendingExchangeAmount = amount
                                                    exchangePrefs.edit()
                                                        .putString(exchangeRequestKey + "_id", id)
                                                        .putLong(exchangeRequestKey + "_amount", amount)
                                                        .apply()
                                                }
                                            }
                                            NcPulsaApi.exchangeCommission(token, amount, requestId)
                                            exchangePrefs.edit()
                                                .remove(exchangeRequestKey + "_id")
                                                .remove(exchangeRequestKey + "_amount")
                                                .apply()
                                            pendingExchangeId = ""
                                            pendingExchangeAmount = 0L
                                            amountText = ""
                                            message = "Komisi berhasil ditukar dan masuk ke saldo utama."
                                            refresh++
                                            selectedReferralTab = 2
                                        } catch (e: Exception) {
                                            val errorMessage = e.message ?: "Penukaran komisi gagal."
                                            if (errorMessage.contains("Saldo komisi tidak mencukupi", ignoreCase = true)) {
                                                exchangePrefs.edit()
                                                    .remove(exchangeRequestKey + "_id")
                                                    .remove(exchangeRequestKey + "_amount")
                                                    .apply()
                                                pendingExchangeId = ""
                                                pendingExchangeAmount = 0L
                                            }
                                            message = errorMessage
                                        } finally {
                                            submitting = false
                                        }
                                    }
                                }
                            },
                            enabled = !submitting && (amountText.toLongOrNull() ?: 0L) >= minimumExchange &&
                                if (pendingExchangeId.isNotBlank()) {
                                    pendingExchangeAmount == (amountText.toLongOrNull() ?: 0L)
                                } else {
                                    (amountText.toLongOrNull() ?: 0L) <= available
                                },
                            modifier = Modifier.fillMaxWidth(),
                            colors = ButtonDefaults.buttonColors(containerColor = teal)
                        ) {
                            if (submitting) CircularProgressIndicator(Modifier.size(18.dp), color = Color.White, strokeWidth = 2.dp)
                            else Text("Tukar ke Saldo Utama")
                        }
                        if (message.isNotBlank()) {
                            Text(message, color = if (message.contains("berhasil")) Color(0xFF16803C) else Color(0xFFB42318), fontSize = 11.sp)
                        }

                        Text("JARINGAN REFERRAL", color = muted, fontSize = 10.sp, fontWeight = FontWeight.Bold)
                        if (downlines == null || downlines.length() == 0) {
                            Text("Belum ada pengguna yang mendaftar melalui kode Anda.", color = muted, fontSize = 12.sp)
                        } else {
                            for (i in 0 until minOf(downlines.length(), 20)) {
                                val item = downlines.optJSONObject(i) ?: continue
                                Column(Modifier.fillMaxWidth().padding(vertical = 4.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                    Text(item.optString("name").ifBlank { item.optString("username") }, color = Navy, fontWeight = FontWeight.SemiBold, fontSize = 12.sp)
                                    Text("@" + item.optString("username") + " • " + item.optString("level"), color = muted, fontSize = 10.sp)
                                }
                                if (i < minOf(downlines.length(), 20) - 1) HorizontalDivider(color = Color(0xFFF0F3F8))
                            }
                        }
                    }
                    1 -> {
                        Text("Daftar komisi dari aktivitas referral Anda.", color = muted, fontSize = 12.sp)
                        if (commissions == null || commissions.length() == 0) {
                            Text("Belum ada komisi tercatat.", color = muted, fontSize = 12.sp)
                        } else {
                            for (i in 0 until commissions.length()) {
                                val item = commissions.optJSONObject(i) ?: continue
                                Card(
                                    modifier = Modifier.fillMaxWidth(),
                                    colors = CardDefaults.cardColors(containerColor = Color.White),
                                    shape = RoundedCornerShape(12.dp),
                                    elevation = CardDefaults.cardElevation(defaultElevation = 2.dp)
                                ) {
                                    Row(
                                        Modifier.fillMaxWidth().padding(12.dp),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                            Text(item.optString("product_name").ifBlank { "Transaksi referral" }, color = Navy, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                                            val destination = item.optString("destination")
                                            if (destination.isNotBlank()) Text(destination, color = muted, fontSize = 10.sp)
                                            Text(referralDate(item.optString("created_at")), color = muted, fontSize = 10.sp)
                                            Text(referralStatus(item.optString("status")), color = muted, fontSize = 10.sp)
                                        }
                                        Text(rupiah(item.optLong("amount")), color = Color(0xFF16803C), fontSize = 12.sp, fontWeight = FontWeight.Bold)
                                    }
                                }
                            }
                        }
                    }
                    else -> {
                        Text("Riwayat penukaran komisi langsung ke saldo utama Anda.", color = muted, fontSize = 12.sp)
                        if (withdrawals == null || withdrawals.length() == 0) {
                            Text("Belum ada penukaran komisi.", color = muted, fontSize = 12.sp)
                        } else {
                            for (i in 0 until withdrawals.length()) {
                                val item = withdrawals.optJSONObject(i) ?: continue
                                val status = item.optString("status")
                                val statusColor = when (status.lowercase()) {
                                    "paid", "approved" -> Color(0xFF16803C)
                                    "rejected" -> Color(0xFFB42318)
                                    else -> Color(0xFFB7791F)
                                }
                                Card(
                                    modifier = Modifier.fillMaxWidth(),
                                    colors = CardDefaults.cardColors(containerColor = Color.White),
                                    shape = RoundedCornerShape(12.dp),
                                    elevation = CardDefaults.cardElevation(defaultElevation = 2.dp)
                                ) {
                                    Column(Modifier.fillMaxWidth().padding(12.dp), verticalArrangement = Arrangement.spacedBy(5.dp)) {
                                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                            Text("Penukaran ke saldo utama", color = Navy, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                                            Text(rupiah(item.optLong("amount")), color = Navy, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                                        }
                                        Text(referralDate(item.optString("created_at")), color = muted, fontSize = 10.sp)
                                        Text(referralStatus(status), color = statusColor, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                                        val note = item.optString("admin_note")
                                        if (note.isNotBlank()) Text(note, color = muted, fontSize = 10.sp)
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}
@Composable
private fun ReferralMetric(label: String, value: String, modifier: Modifier = Modifier) {
    Card(modifier = modifier, colors = CardDefaults.cardColors(containerColor = Color.White), shape = RoundedCornerShape(14.dp), elevation = CardDefaults.cardElevation(defaultElevation = 3.dp)) {
        Column(Modifier.fillMaxWidth().padding(12.dp), verticalArrangement = Arrangement.spacedBy(5.dp)) {
            Text(label, color = Color(0xFF64748B), fontSize = 10.sp)
            Text(value, color = Navy, fontSize = 13.sp, fontWeight = FontWeight.Bold)
        }
    }
}

@Composable
private fun ProfileDetailRow(icon: androidx.compose.ui.graphics.vector.ImageVector, label: String, value: String) {
    Row(
        Modifier.fillMaxWidth().padding(vertical = 13.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Surface(color = Color(0xFFF0FAFB), shape = RoundedCornerShape(11.dp)) {
            Icon(icon, contentDescription = null, tint = Blue, modifier = Modifier.padding(9.dp).size(18.dp))
        }
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            Text(label, color = Color(0xFF8491A5), fontSize = 10.sp)
            Text(value, color = Navy, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
        }
    }
}

@Composable
internal fun EmptyHistory(title: String, description: String) {
    Card(colors = CardDefaults.cardColors(containerColor = Color.White), shape = RoundedCornerShape(16.dp), modifier = Modifier.fillMaxWidth()) {
        Column(Modifier.fillMaxWidth().padding(22.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Icon(Icons.Default.History, contentDescription = null, tint = Blue, modifier = Modifier.size(32.dp))
            Text(title, color = Navy, fontWeight = FontWeight.Bold)
            Text(description, color = Color.Gray, fontSize = 12.sp)
        }
    }
}

internal fun rupiah(amount: Long): String =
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



@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun OmniReviewScreen(
    modifier: Modifier = Modifier,
    product: JSONObject,
    paymentCode: String,
    inquiry: JSONObject?,
    busy: Boolean,
    error: String,
    balance: Long,
    onDeposit: () -> Unit,
    onBack: () -> Unit,
    onRetry: () -> Unit,
    onPay: () -> Unit
) {
    val status = inquiry?.optString("status").orEmpty().lowercase()
    val ready = status == "success"
    val paid = status in listOf("paid", "settled", "completed", "already_paid", "lunas")
    val failed = status in listOf("failed", "invalid", "not_found", "wrong_number")
    val packageName = product.optString("name").ifBlank { "Paket Telkomsel Omni" }
    val paymentId = inquiry?.optString("payment_id").orEmpty()
        .ifBlank { inquiry?.optString("customer_no").orEmpty() }
        .ifBlank { inquiry?.optString("destination").orEmpty() }
        .ifBlank { paymentCode }
    val serviceType = inquiry?.optString("service_type").orEmpty()
        .ifBlank { inquiry?.optString("service_name").orEmpty() }
        .ifBlank { product.optString("category").ifBlank { "Telkomsel Omni" } }
    val total = inquiry?.let { it.optLong("customer_amount", it.optLong("total_amount", it.optLong("bill_amount"))) } ?: 0L
    // Review only shows the local pre-payment balance check. A server rejection
    // during payment is handled as a failed transaction, not as this balance panel.
    val insufficientBalance = inquiry != null && ready && total > balance
    val shortage = (total - balance).coerceAtLeast(0L)

    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    ModalBottomSheet(
        onDismissRequest = { if (!busy) onBack() },
        sheetState = sheetState,
        shape = RoundedCornerShape(topStart = 22.dp, topEnd = 22.dp),
        containerColor = Page,
        scrimColor = Color.Black.copy(alpha = 0.34f),
        dragHandle = { BottomSheetDefaults.DragHandle(color = Color(0xFFD4DADD)) }
    ) {
    Column(
        Modifier.fillMaxWidth().heightIn(max = LocalConfiguration.current.screenHeightDp.dp * 0.9f)
            .padding(horizontal = 16.dp)
            .navigationBarsPadding()
    ) {
        NcPopupHeader("Detail Pembelian", light = true)
        Column(
            Modifier.fillMaxWidth().weight(1f, fill = false)
                .verticalScroll(rememberScrollState())
                .padding(start = 2.dp, end = 2.dp, top = 2.dp, bottom = 64.dp),
            verticalArrangement = Arrangement.spacedBy(0.dp)
        ) {
            if (inquiry == null) {
                if (busy) PostpaidStatusCard("MEMERIKSA KODE", "Mohon tunggu, kode pembayaran sedang diverifikasi.", "warning")
                else PostpaidStatusCard("KODE BELUM TERVERIFIKASI", error.ifBlank { "Kode pembayaran belum dapat diverifikasi." }, "error")
            } else if (paid) {
                PostpaidStatusCard("PEMBAYARAN SUDAH LUNAS", "Kode pembayaran ini sudah digunakan. Saldo tidak akan dipotong lagi.", "success")
            } else if (failed) {
                PostpaidStatusCard("KODE PEMBAYARAN TIDAK VALID", inquiry.optString("provider_message").ifBlank { error.ifBlank { "Kode pembayaran tidak dapat diproses." } }, "error")
            } else if (ready) {
                PostpaidStatusCard("KODE PEMBAYARAN TERVERIFIKASI", "Periksa detail paket sebelum melanjutkan pembayaran.", "success")
                Card(colors = CardDefaults.cardColors(containerColor = Color.White), shape = RoundedCornerShape(18.dp)) {
                    Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        Text("DETAIL PEMBELIAN", color = Navy, fontWeight = FontWeight.Bold, fontSize = 12.sp)
                        BillInfoRow("Nama paket", packageName)
                        BillInfoRow("ID pembayaran", paymentId)
                        BillInfoRow("Jenis layanan", serviceType)
                    }
                }
                Card(colors = CardDefaults.cardColors(containerColor = Color.White), shape = RoundedCornerShape(18.dp)) {
                    Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(11.dp)) {
                        Text("RINCIAN PEMBAYARAN", color = Navy, fontWeight = FontWeight.Bold, fontSize = 12.sp)
                        BillInfoRow("Harga paket", rupiah(inquiry.optLong("bill_amount", total)))
                        if (inquiry.optLong("admin_fee") > 0) BillInfoRow("Biaya admin", rupiah(inquiry.optLong("admin_fee")))
                        Divider(color = Color(0xFFE6EAF0), thickness = 1.dp)
                        BillInfoRow("TOTAL PEMBAYARAN", rupiah(total), total = true)
                    }
                }
                Card(
                    colors = CardDefaults.cardColors(containerColor = Color.White),
                    shape = RoundedCornerShape(18.dp)
                ) {
                    Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text("RINGKASAN SALDO", color = Navy, fontWeight = FontWeight.Bold, fontSize = 12.sp)
                        BillInfoRow("Saldo tersedia", rupiah(balance))
                        BillInfoRow("Total pembayaran", rupiah(total))
                        if (insufficientBalance) {
                            Divider(color = Color(0xFFF3C7C7), thickness = 1.dp)
                            BillInfoRow("Saldo yang kurang", rupiah(shortage), total = true)
                            PostpaidStatusCard(
                                "SALDO TIDAK CUKUP",
                                "Saldo Anda belum mencukupi untuk membayar tagihan ini. Silakan isi saldo sebesar kekurangannya atau lebih.",
                                "error"
                            )
                        } else {
                            PostpaidStatusCard(
                                "SALDO MENCUKUPI",
                                "Saldo tersedia cukup untuk melanjutkan pembayaran.",
                                "success"
                            )
                        }
                    }
                }
                Text(
                    if (insufficientBalance) "Pembayaran belum dapat dilanjutkan sebelum saldo mencukupi."
                    else "Saldo hanya dipotong setelah Anda menekan BAYAR SEKARANG.",
                    color = Color(0xFF64748B),
                    fontSize = 11.sp
                )
            } else {
                PostpaidStatusCard("STATUS BELUM PASTI", inquiry.optString("provider_message").ifBlank { "Status kode pembayaran belum dikonfirmasi." }, "warning")
            }
        }
        Surface(color = Color.White, shadowElevation = 8.dp) {
            Column(Modifier.fillMaxWidth().padding(start = 0.dp, end = 0.dp, top = 9.dp, bottom = 8.dp)) {
                when {
                    inquiry == null && busy -> Button(onClick = {}, enabled = false, modifier = Modifier.fillMaxWidth().height(50.dp)) { CircularProgressIndicator(Modifier.size(18.dp), color = Color.White) }
                    inquiry == null || failed -> Button(onClick = onRetry, enabled = !busy, modifier = Modifier.fillMaxWidth().height(50.dp)) { Text("COBA VERIFIKASI LAGI") }
                    ready && insufficientBalance -> NcTransactionActionRow(
                        secondaryText = "BATAL",
                        primaryText = "ISI SALDO",
                        onSecondary = onBack,
                        onPrimary = onDeposit,
                        enabled = !busy,
                        busy = busy
                    )
                    ready -> NcTransactionActionRow(
                        secondaryText = "BATAL",
                        primaryText = "BAYAR",
                        onSecondary = onBack,
                        onPrimary = onPay,
                        enabled = !busy,
                        busy = busy
                    )
                    else -> NcTransactionActionRow(
                        secondaryText = "KEMBALI",
                        primaryText = "COBA LAGI",
                        onSecondary = onBack,
                        onPrimary = onRetry,
                        enabled = !busy,
                        busy = busy
                    )
                }
            }
        }
    }
    }
}
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun PostpaidFlowScreen(
    modifier: Modifier = Modifier,
    reviewMode: Boolean,
    isDirectPostpaidService: Boolean = false,
    product: JSONObject,
    destination: String,
    inquiry: JSONObject?,
    busy: Boolean,
    error: String,
    balance: Long,
    onDeposit: () -> Unit,
    onBack: () -> Unit,
    onEditNumber: () -> Unit,
    onCheck: () -> Unit,
    onPay: () -> Unit
) {
    val serviceName = product.optString("name", "").lowercase()
    val destinationLabel = when {
        serviceName.contains("pln") || serviceName.contains("listrik") -> "No Pelanggan"
        serviceName.contains("internet") || serviceName.contains("wifi") || serviceName.contains("indihome") || serviceName.contains("speedy") -> "Nomor Pelanggan Internet"
        serviceName.contains("gas") || serviceName.contains("pgas") || serviceName.contains("elpiji") -> "Nomor Pelanggan Gas"
        else -> "Nomor Tujuan / ID Pelanggan"
    }
    val destinationPlaceholder = when {
        destinationLabel.contains("PLN") -> "Masukkan nomor meter PLN"
        destinationLabel.contains("Internet") -> "Masukkan nomor pelanggan internet"
        destinationLabel.contains("Gas") -> "Masukkan nomor pelanggan gas"
        else -> "Masukkan nomor tujuan"
    }
    val status = inquiry?.optString("status").orEmpty().lowercase()
    val detailText = listOf(
        inquiry?.optString("message").orEmpty(),
        inquiry?.optString("description").orEmpty(),
        inquiry?.optString("provider_message").orEmpty(),
        inquiry?.optString("customer_name").orEmpty(),
        error
    ).joinToString(" ").lowercase()
    val isPaid = status in listOf("paid", "settled", "completed", "already_paid", "lunas") ||
        listOf("sudah dibayar", "sudah lunas", "already paid", "already been paid").any { detailText.contains(it) }
    val isSuccess = status == "success"
    val isBillUnavailable = status in listOf("bill_unavailable", "no_bill", "no_outstanding_bill", "not_available", "bill_not_found") ||
        listOf("tagihan belum tersedia", "tagihan tidak tersedia", "belum ada tagihan", "no bill available", "no outstanding bill", "bill not available").any { detailText.contains(it) }
    val isWrongNumber = !isBillUnavailable && (
        status in listOf("invalid", "not_found", "wrong_number", "customer_not_found") ||
            listOf("nomor tidak valid", "id pelanggan tidak valid", "pelanggan tidak ditemukan", "wrong number", "invalid customer", "customer not found").any { detailText.contains(it) }
    )
    val isFailed = status == "failed" && !isWrongNumber && !isBillUnavailable
    val title = if (reviewMode) "Detail Tagihan" else "Cek Tagihan"
    val customerName = inquiry?.optString("customer_name").orEmpty().ifBlank { "-" }
    val customerNo = inquiry?.optString("customer_no").orEmpty()
        .ifBlank { inquiry?.optString("destination").orEmpty().ifBlank { destination } }
    val tariff = inquiry?.optString("tariff").orEmpty().ifBlank { inquiry?.optString("power").orEmpty().ifBlank { inquiry?.optString("daya").orEmpty() } }
    val period = inquiry?.optString("bill_period").orEmpty().ifBlank { inquiry?.optString("period").orEmpty() }
    // Match the backend contract: customer_amount must be positive and at least total_amount.
    // Never expose the Pay action for incomplete or inconsistent inquiry data.
    val customerAmount = inquiry?.optLong("customer_amount") ?: 0L
    val recordedTotal = inquiry?.optLong("total_amount") ?: 0L
    val total = customerAmount
    val validPaymentAmount = inquiry != null &&
        customerAmount > 0L && recordedTotal > 0L && customerAmount >= recordedTotal
    val invalidPaymentAmount = reviewMode && inquiry != null && !validPaymentAmount
    val serverInsufficientBalance = error.contains("saldo", true) &&
        (error.contains("cukup", true) || error.contains("kurang", true) || error.contains("insufficient", true))
    val insufficientBalance = reviewMode && validPaymentAmount && (total > balance || serverInsufficientBalance)
    val shortage = (total - balance).coerceAtLeast(0L)
    // Review panel deliberately uses the same bounded, scrollable geometry as prepaid.
    // Keep the navigation inset at the panel boundary so every footer action remains tappable.

    val postpaidContent: @Composable () -> Unit = {
        Column(
            if (reviewMode) Modifier.fillMaxWidth().heightIn(max = LocalConfiguration.current.screenHeightDp.dp * 0.9f).background(Page)
                .padding(horizontal = 16.dp)
                .navigationBarsPadding()
            else modifier.fillMaxSize().background(Page)
        ) {
        if (!reviewMode) {
            Surface(color = Blue, shadowElevation = 3.dp) {
                Row(
                    Modifier.fillMaxWidth().statusBarsPadding().padding(horizontal = 12.dp, vertical = 12.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    IconButton(onClick = onBack, enabled = !busy) {
                        Icon(Icons.Default.ArrowBack, contentDescription = "Kembali", tint = Color.White)
                    }
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Text(title, color = Color.White, fontSize = 18.sp, fontWeight = FontWeight.Bold)
                        Text("Masukkan ID pelanggan untuk melihat tagihan", color = Color.White.copy(alpha = .82f), fontSize = 11.sp)
                    }
                }
            }
        }

        Column(
            (if (reviewMode) Modifier.fillMaxWidth().weight(1f, fill = false)
                .verticalScroll(rememberScrollState())
                .padding(start = 2.dp, end = 2.dp, top = 2.dp, bottom = 64.dp)
            else Modifier.weight(1f, fill = false).fillMaxWidth()
                .verticalScroll(rememberScrollState()).padding(16.dp)),
            verticalArrangement = if (reviewMode) Arrangement.spacedBy(0.dp) else Arrangement.spacedBy(14.dp)
        ) {
            if (!reviewMode) {
                Card(colors = CardDefaults.cardColors(containerColor = Color.White), shape = RoundedCornerShape(18.dp), elevation = CardDefaults.cardElevation(1.dp)) {
                    Column(Modifier.fillMaxWidth().padding(18.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        Surface(color = Color(0xFFE4F7F9), shape = RoundedCornerShape(12.dp)) {
                            Icon(Icons.Default.ReceiptLong, contentDescription = null, tint = Blue, modifier = Modifier.padding(12.dp).size(28.dp))
                        }
                        Text(product.optString("name", "Pascabayar"), color = Navy, fontSize = 17.sp, fontWeight = FontWeight.Bold)
                        Text("Pastikan ID pelanggan sudah benar. Nomor ini digunakan untuk memeriksa tagihan dan tidak perlu dimasukkan ulang.", color = Color(0xFF64748B), fontSize = 12.sp)
                        Surface(
                            modifier = Modifier.fillMaxWidth(),
                            color = Color(0xFFF4F8FC),
                            shape = RoundedCornerShape(12.dp),
                            border = BorderStroke(1.dp, Color(0xFFE1EAF2))
                        ) {
                            Row(
                                Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 13.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp)
                            ) {
                                Icon(Icons.Default.Badge, contentDescription = null, tint = Blue, modifier = Modifier.size(21.dp))
                                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                    Text(destinationLabel, color = Color(0xFF64748B), fontSize = 10.sp)
                                    Text(destination.ifBlank { "ID pelanggan belum diisi" }, color = Navy, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                                }
                                TextButton(onClick = onEditNumber, enabled = !busy) {
                                    Text("UBAH", fontWeight = FontWeight.Bold)
                                }
                            }
                        }
                        if (isDirectPostpaidService) {
                            Button(
                                onClick = onCheck,
                                enabled = !busy && destination.filter(Char::isDigit).length >= 5,
                                modifier = Modifier.fillMaxWidth().height(50.dp),
                                shape = RoundedCornerShape(12.dp)
                            ) {
                                if (busy) {
                                    CircularProgressIndicator(Modifier.size(18.dp), color = Color.White, strokeWidth = 2.dp)
                                    Spacer(Modifier.width(8.dp))
                                    Text("MEMERIKSA TAGIHAN")
                                } else {
                                    Text("CEK TAGIHAN", fontWeight = FontWeight.Bold)
                                }
                            }
                        }
                    }
                }
                if (error.isNotBlank()) PostpaidStatusCard("CEK TAGIHAN GAGAL", error, "error")
            } else if (inquiry == null) {
                when {
                    busy -> {
                        Card(colors = CardDefaults.cardColors(containerColor = Color.White), shape = RoundedCornerShape(18.dp)) {
                            Column(Modifier.fillMaxWidth().padding(28.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(12.dp)) {
                                CircularProgressIndicator(color = Blue)
                                Text("Sedang mengecek tagihan...", color = Navy, fontWeight = FontWeight.Bold, fontSize = 15.sp)
                                Text("Mohon tunggu, data pelanggan sedang diminta ke penyedia layanan.", color = Color(0xFF64748B), fontSize = 12.sp, textAlign = TextAlign.Center)
                            }
                        }
                    }
                    isPaid -> PostpaidStatusCard("TAGIHAN SUDAH LUNAS", "Tagihan untuk pelanggan ini sudah dibayar. Tidak ada pembayaran yang perlu dilakukan.", "success")
                    isBillUnavailable -> PostpaidStatusCard("TAGIHAN BELUM TERSEDIA", error.ifBlank { "Belum ada tagihan yang dapat ditampilkan untuk ID pelanggan ini. Silakan coba kembali nanti." }, "warning")
                    isWrongNumber -> PostpaidStatusCard("NOMOR PELANGGAN TIDAK SESUAI", error.ifBlank { "Periksa kembali nomor atau ID pelanggan." }, "error")
                    else -> PostpaidStatusCard("PENGECEKAN BELUM BERHASIL", error.ifBlank { "Data tagihan belum diterima. Silakan coba lagi." }, "error")
                }
            } else {
                when {
                    isPaid -> PostpaidStatusCard("TAGIHAN SUDAH LUNAS", "Tagihan untuk pelanggan ini sudah dibayar. Tidak ada pembayaran yang perlu dilakukan.", "success")
                    isBillUnavailable -> PostpaidStatusCard("TAGIHAN BELUM TERSEDIA", "Belum ada tagihan yang dapat ditampilkan untuk ID pelanggan ini. Nomor tetap tersimpan; silakan coba kembali nanti.", "warning")
                    isWrongNumber -> PostpaidStatusCard("NOMOR PELANGGAN TIDAK SESUAI", "Periksa kembali nomor atau ID pelanggan. Kamu bisa mengubah nomor lalu melakukan pengecekan ulang.", "error")
                    isFailed -> PostpaidStatusCard("PENGECEKAN TAGIHAN GAGAL", inquiry.optString("provider_message").ifBlank { "Penyedia layanan gagal memproses pengecekan. Pembayaran belum dapat dilakukan." }, "error")
                    isSuccess -> {
                        Card(colors = CardDefaults.cardColors(containerColor = Color(0xFFE8F7EE)), shape = RoundedCornerShape(16.dp)) {
                            Row(Modifier.fillMaxWidth().padding(15.dp), verticalAlignment = Alignment.CenterVertically) {
                                Icon(Icons.Default.CheckCircle, contentDescription = null, tint = Color(0xFF16803C), modifier = Modifier.size(30.dp))
                                Spacer(Modifier.width(11.dp))
                                Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                    Text("Tagihan Ditemukan", color = Color(0xFF16803C), fontWeight = FontWeight.Bold, fontSize = 15.sp)
                                    Text("Data pelanggan berhasil diverifikasi", color = Color(0xFF267447), fontSize = 11.sp)
                                }
                            }
                        }
                        Card(colors = CardDefaults.cardColors(containerColor = Color.White), shape = RoundedCornerShape(18.dp), elevation = CardDefaults.cardElevation(1.dp)) {
                            Column(Modifier.fillMaxWidth().padding(18.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                                Text("DETAIL PELANGGAN", color = Navy, fontWeight = FontWeight.Bold, fontSize = 12.sp)
                                BillInfoRow("Nama pelanggan", customerName)
                                BillInfoRow("ID pelanggan", customerNo)
                                BillInfoRow("Jenis layanan", product.optString("name", "-"))
                                if (tariff.isNotBlank()) BillInfoRow("Tarif / daya", tariff)
                                if (period.isNotBlank()) BillInfoRow("Periode tagihan", period)
                            }
                        }
                        Card(colors = CardDefaults.cardColors(containerColor = Color.White), shape = RoundedCornerShape(18.dp), elevation = CardDefaults.cardElevation(1.dp)) {
                            Column(Modifier.fillMaxWidth().padding(18.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                                Text("RINCIAN PEMBAYARAN", color = Navy, fontWeight = FontWeight.Bold, fontSize = 12.sp)
                                BillInfoRow("Tagihan", rupiah(inquiry.optLong("bill_amount")))
                                BillInfoRow("Biaya admin", rupiah(inquiry.optLong("admin_fee")))
                                Divider(color = Color(0xFFE6EAF0), thickness = 1.dp)
                                Surface(
                                    modifier = Modifier.fillMaxWidth(),
                                    color = Color(0xFFF0FAFB),
                                    shape = RoundedCornerShape(12.dp)
                                ) {
                                    Row(
                                        Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 13.dp),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        Text("TOTAL PEMBAYARAN", color = Navy, fontWeight = FontWeight.Bold, fontSize = 12.sp)
                                        Text(rupiah(total), color = Blue, fontWeight = FontWeight.ExtraBold, fontSize = 18.sp)
                                    }
                                }
                                BillInfoRow("Saldo tersedia", rupiah(balance))
                            }
                        }
                        if (invalidPaymentAmount) {
                            PostpaidStatusCard(
                                "NOMINAL TAGIHAN TIDAK VALID",
                                "Nominal dari penyedia belum lengkap atau tidak sesuai. Pembayaran dikunci agar saldo tidak terpotong dengan jumlah yang keliru. Ulangi pengecekan menggunakan ID pelanggan.",
                                "error"
                            )
                        } else if (insufficientBalance) {
                            val message = if (shortage > 0L) {
                                "Saldo Anda kurang ${rupiah(shortage)}. Isi saldo terlebih dahulu sebelum membayar."
                            } else {
                                error.ifBlank { "Saldo pada akun belum mencukupi. Muat ulang saldo sebelum mencoba kembali." }
                            }
                            PostpaidStatusCard("SALDO TIDAK MENCUKUPI", message, "error")
                        }
                    }
                    else -> PostpaidStatusCard("TAGIHAN BELUM TERKONFIRMASI", inquiry.optString("provider_message").ifBlank { "Status dari penyedia layanan belum pasti. Jangan lakukan pembayaran sebelum status berhasil dikonfirmasi." }, "warning")
                }
                if (error.isNotBlank() && !insufficientBalance) PostpaidStatusCard("INFORMASI", error, "warning")
            }
        }

        if (!isDirectPostpaidService || reviewMode) Surface(color = Color.White, shadowElevation = 8.dp) {
            Column(Modifier.fillMaxWidth().padding(start = if (reviewMode) 0.dp else 16.dp, end = if (reviewMode) 0.dp else 16.dp, top = if (reviewMode) 9.dp else 13.dp, bottom = if (reviewMode) 8.dp else 13.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                when {
                    !reviewMode -> Button(
                        onClick = onCheck,
                        enabled = !busy && destination.trim().length >= 5,
                        modifier = Modifier.fillMaxWidth().height(54.dp),
                        shape = RoundedCornerShape(12.dp)
                    ) {
                        if (busy) CircularProgressIndicator(Modifier.size(18.dp), color = Color.White, strokeWidth = 2.dp)
                        else Text("CEK TAGIHAN", fontWeight = FontWeight.Bold)
                    }
                    reviewMode && inquiry == null && busy -> Button(onClick = {}, enabled = false, modifier = Modifier.fillMaxWidth().height(54.dp), shape = RoundedCornerShape(12.dp)) { CircularProgressIndicator(Modifier.size(18.dp), color = Color.White, strokeWidth = 2.dp); Spacer(Modifier.width(8.dp)); Text("MEMERIKSA TAGIHAN") }
                    reviewMode && inquiry == null && isPaid -> OutlinedButton(onClick = onEditNumber, enabled = !busy, modifier = Modifier.fillMaxWidth().height(54.dp)) { Text("CEK ID PELANGGAN LAIN") }
                    reviewMode && inquiry == null && isBillUnavailable -> {
                        Button(onClick = onCheck, enabled = !busy, modifier = Modifier.fillMaxWidth().height(54.dp), shape = RoundedCornerShape(12.dp)) { Text("COBA LAGI", fontWeight = FontWeight.Bold) }
                        OutlinedButton(onClick = onEditNumber, enabled = !busy, modifier = Modifier.fillMaxWidth().height(54.dp)) { Text("UBAH ID PELANGGAN") }
                    }
                    reviewMode && inquiry == null && isWrongNumber -> OutlinedButton(onClick = onEditNumber, enabled = !busy, modifier = Modifier.fillMaxWidth().height(54.dp)) { Text("UBAH ID PELANGGAN") }
                    reviewMode && inquiry == null -> {
                        Button(onClick = onCheck, enabled = !busy && destination.isNotBlank(), modifier = Modifier.fillMaxWidth().height(54.dp), shape = RoundedCornerShape(12.dp)) { Text("COBA LAGI", fontWeight = FontWeight.Bold) }
                        OutlinedButton(onClick = onEditNumber, enabled = !busy, modifier = Modifier.fillMaxWidth().height(54.dp)) { Text("UBAH ID PELANGGAN") }
                    }
                    isPaid -> {
                        OutlinedButton(onClick = onEditNumber, enabled = !busy, modifier = Modifier.fillMaxWidth().height(54.dp)) { Text("CEK ID PELANGGAN LAIN") }
                    }
                    isBillUnavailable -> {
                        Button(onClick = onCheck, enabled = !busy, modifier = Modifier.fillMaxWidth().height(54.dp), shape = RoundedCornerShape(12.dp)) { Text("COBA LAGI", fontWeight = FontWeight.Bold) }
                        OutlinedButton(onClick = onEditNumber, enabled = !busy, modifier = Modifier.fillMaxWidth().height(54.dp)) { Text("UBAH ID PELANGGAN") }
                    }
                    isWrongNumber -> {
                        OutlinedButton(onClick = onEditNumber, enabled = !busy, modifier = Modifier.fillMaxWidth().height(54.dp)) { Text("UBAH ID PELANGGAN") }
                    }
                    isSuccess && invalidPaymentAmount -> {
                        OutlinedButton(onClick = onEditNumber, enabled = !busy, modifier = Modifier.fillMaxWidth().height(54.dp)) {
                            Text("ULANGI CEK ID PELANGGAN")
                        }
                        OutlinedButton(onClick = onBack, enabled = !busy, modifier = Modifier.fillMaxWidth()) { Text("BATAL") }
                    }
                    isSuccess && insufficientBalance -> {
                        NcTransactionActionRow(
                            secondaryText = "BATAL",
                            primaryText = "ISI SALDO",
                            onSecondary = onEditNumber,
                            onPrimary = onDeposit,
                            enabled = !busy,
                            busy = busy
                        )
                    }
                    isSuccess -> {
                        NcTransactionActionRow(
                            secondaryText = "BATAL",
                            primaryText = "BAYAR",
                            onSecondary = onEditNumber,
                            onPrimary = onPay,
                            enabled = !busy,
                            busy = busy
                        )
                    }
                    else -> {
                        Button(onClick = onCheck, enabled = !busy, modifier = Modifier.fillMaxWidth().height(54.dp), shape = RoundedCornerShape(12.dp)) {
                            if (busy) CircularProgressIndicator(Modifier.size(18.dp), color = Color.White, strokeWidth = 2.dp)
                            else Text("CEK ULANG TAGIHAN", fontWeight = FontWeight.Bold)
                        }
                        OutlinedButton(onClick = onEditNumber, enabled = !busy, modifier = Modifier.fillMaxWidth().height(54.dp)) { Text("UBAH ID PELANGGAN") }
                    }
                }
            }
        }
    }
    }
    if (reviewMode) {
        val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
        ModalBottomSheet(
            onDismissRequest = { if (!busy) onEditNumber() },
            sheetState = sheetState,
            shape = RoundedCornerShape(topStart = 22.dp, topEnd = 22.dp),
            containerColor = Page,
            scrimColor = Color.Black.copy(alpha = 0.34f),
            dragHandle = { BottomSheetDefaults.DragHandle(color = Color(0xFFD4DADD)) }
        ) { postpaidContent() }
    } else {
        postpaidContent()
    }
}

@Composable
private fun PostpaidStatusCard(title: String, message: String, kind: String) {
    NcTransactionStatusCard(title = title, message = message, kind = kind)
}

@Composable
private fun BillInfoRow(label: String, value: String, total: Boolean = false) {
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
        Text(label, color = if (total) Navy else Color(0xFF64748B), fontSize = if (total) 13.sp else 11.sp, fontWeight = if (total) FontWeight.Bold else FontWeight.Normal)
        Text(value, color = if (total) Blue else Navy, fontSize = if (total) 15.sp else 12.sp, fontWeight = FontWeight.Bold)
    }
}

