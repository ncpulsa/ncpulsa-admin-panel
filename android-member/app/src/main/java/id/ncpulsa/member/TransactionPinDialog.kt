package id.ncpulsa.member

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Backspace
import androidx.compose.material.icons.filled.Fingerprint
import androidx.compose.material.icons.filled.Shield
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.OutlinedTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.foundation.layout.width
import androidx.compose.ui.draw.clip
import kotlinx.coroutines.launch
import androidx.compose.runtime.rememberCoroutineScope

internal fun isWrongTransactionPinError(message: String): Boolean {
    val normalized = message.lowercase()
    return normalized.contains("pin") && listOf(
        "salah", "wrong", "invalid", "tidak sesuai", "keliru",
        "incorrect", "not match", "tidak benar"
    ).any { normalized.contains(it) }
}

/**
 * Full-screen six-digit transaction PIN keypad with explicit biometric action.
 * PIN is kept only in Compose memory and returned to the caller after six digits.
 */
@Composable
fun TransactionPinDialog(
    visible: Boolean,
    busy: Boolean,
    error: String,
    onDismiss: () -> Unit,
    onSubmit: (String) -> Unit,
    onForgotPin: () -> Unit,
    onBiometricClick: () -> Unit
) {
    if (!visible) return
    var pin by remember { mutableStateOf("") }
    val hapticFeedback = LocalHapticFeedback.current
    val shakeX = remember { Animatable(0f) }

    LaunchedEffect(visible, error) {
        if (visible) {
            pin = ""
            if (isWrongTransactionPinError(error)) {
                hapticFeedback.performHapticFeedback(HapticFeedbackType.LongPress)
                repeat(2) {
                    shakeX.animateTo(-10f, animationSpec = tween(45))
                    shakeX.animateTo(10f, animationSpec = tween(45))
                }
                shakeX.animateTo(0f, animationSpec = tween(45))
            } else {
                shakeX.snapTo(0f)
            }
        }
    }
    LaunchedEffect(pin) {
        if (pin.length == 6 && !busy) onSubmit(pin)
    }

    Dialog(
        onDismissRequest = { if (!busy) onDismiss() },
        properties = DialogProperties(
            usePlatformDefaultWidth = false,
            dismissOnBackPress = !busy,
            dismissOnClickOutside = false
        )
    ) {
        Surface(
            modifier = Modifier.fillMaxSize().graphicsLayer { translationX = shakeX.value },
            shape = RoundedCornerShape(0.dp),
            color = Color.White,
            shadowElevation = 0.dp
        ) {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .background(Color.White)
                    .padding(horizontal = 24.dp, vertical = 10.dp),
                verticalArrangement = Arrangement.SpaceBetween,
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.End,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    IconButton(onClick = { if (!busy) onDismiss() }, enabled = !busy) {
                        Icon(Icons.Default.Close, contentDescription = "Tutup dan batalkan pembayaran", tint = Color(0xFF64748B))
                    }
                }

                Column(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    Box(
                        modifier = Modifier
                            .size(104.dp)
                            .clip(RoundedCornerShape(50))
                            .background(Color(0xFFE6F7FA)),
                        contentAlignment = Alignment.Center
                    ) {
                        Icon(
                            imageVector = Icons.Default.Shield,
                            contentDescription = "Keamanan PIN NcPulsa",
                            tint = Color(0xFF17A2B8),
                            modifier = Modifier.size(58.dp)
                        )
                    }
                    Text("Masukkan PIN Pembayaran", fontSize = 21.sp, fontWeight = FontWeight.Bold, color = Color(0xFF18343D))
                    Text(
                        "Demi keamanan, masukkan 6 digit PIN Anda",
                        fontSize = 13.sp,
                        color = Color(0xFF718096),
                        textAlign = TextAlign.Center
                    )
                    Spacer(Modifier.height(8.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        repeat(6) { index ->
                            Surface(
                                modifier = Modifier.size(13.dp),
                                shape = RoundedCornerShape(50),
                                color = if (index < pin.length) Color(0xFF17A2B8) else Color(0xFFD9E3E7)
                            ) {}
                        }
                    }
                    Spacer(Modifier.height(12.dp))
                    Column(
                        modifier = Modifier.fillMaxWidth(),
                        verticalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        listOf(listOf("1", "2", "3"), listOf("4", "5", "6"), listOf("7", "8", "9")).forEach { row ->
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(12.dp)
                            ) {
                                row.forEach { key ->
                                    Button(
                                        onClick = { if (pin.length < 6 && !busy) pin += key },
                                        enabled = !busy && pin.length < 6,
                                        modifier = Modifier.weight(1f).height(62.dp),
                                        shape = RoundedCornerShape(18.dp),
                                        colors = ButtonDefaults.buttonColors(
                                            containerColor = Color(0xFFF5F8FA),
                                            contentColor = Color(0xFF18343D),
                                            disabledContainerColor = Color(0xFFF5F8FA),
                                            disabledContentColor = Color(0xFFB7C2C8)
                                        )
                                    ) {
                                        Text(key, fontSize = 25.sp, fontWeight = FontWeight.Medium)
                                    }
                                }
                            }
                        }
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Button(
                                onClick = onBiometricClick,
                                enabled = !busy,
                                modifier = Modifier.weight(1f).height(62.dp),
                                shape = RoundedCornerShape(18.dp),
                                colors = ButtonDefaults.buttonColors(
                                    containerColor = Color(0xFFE6F7FA),
                                    contentColor = Color(0xFF159EB2)
                                )
                            ) {
                                Icon(Icons.Default.Fingerprint, contentDescription = "Gunakan sidik jari", modifier = Modifier.size(30.dp))
                            }
                            Button(
                                onClick = { if (pin.length < 6 && !busy) pin += "0" },
                                enabled = !busy && pin.length < 6,
                                modifier = Modifier.weight(1f).height(62.dp),
                                shape = RoundedCornerShape(18.dp),
                                colors = ButtonDefaults.buttonColors(
                                    containerColor = Color(0xFFF5F8FA),
                                    contentColor = Color(0xFF18343D)
                                )
                            ) {
                                Text("0", fontSize = 25.sp, fontWeight = FontWeight.Medium)
                            }
                            Button(
                                onClick = { if (pin.isNotEmpty() && !busy) pin = pin.dropLast(1) },
                                enabled = !busy && pin.isNotEmpty(),
                                modifier = Modifier.weight(1f).height(62.dp),
                                shape = RoundedCornerShape(18.dp),
                                colors = ButtonDefaults.buttonColors(
                                    containerColor = Color(0xFFE6F7FA),
                                    contentColor = Color(0xFF159EB2)
                                )
                            ) {
                                Icon(Icons.Default.Backspace, contentDescription = "Hapus satu digit PIN", modifier = Modifier.size(26.dp))
                            }
                        }
                    }
                    if (error.isNotBlank()) {
                        Text(error, color = Color(0xFFB42318), fontSize = 12.sp, textAlign = TextAlign.Center)
                    }
                }

                TextButton(onClick = { pin = ""; onForgotPin() }, enabled = !busy) {
                    Text("Lupa PIN?", color = Color(0xFF16899D), fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
                }
                Canvas(modifier = Modifier.fillMaxWidth().height(54.dp)) {
                    val wave = Path().apply {
                        moveTo(0f, size.height * 0.48f)
                        cubicTo(size.width * 0.22f, size.height * 0.08f, size.width * 0.42f, size.height * 0.95f, size.width * 0.66f, size.height * 0.48f)
                        cubicTo(size.width * 0.82f, size.height * 0.18f, size.width * 0.92f, size.height * 0.25f, size.width, size.height * 0.08f)
                        lineTo(size.width, size.height)
                        lineTo(0f, size.height)
                        close()
                    }
                    drawPath(wave, color = Color(0xFFE6F8FA))
                }
            }
        }
    }
}

/**
 * Email OTP recovery for the transaction PIN. OTP and PIN values remain only
 * in Compose state and are submitted directly to the authenticated API.
 */
@Composable
fun TransactionPinResetDialog(
    token: String,
    visible: Boolean,
    onDismiss: () -> Unit,
    onSuccess: () -> Unit
) {
    if (!visible) return
    val scope = rememberCoroutineScope()
    var otp by remember { mutableStateOf("") }
    var newPin by remember { mutableStateOf("") }
    var confirmPin by remember { mutableStateOf("") }
    var otpRequested by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    var message by remember { mutableStateOf("") }
    var whatsappEnabled by remember { mutableStateOf(false) }
    var emailEnabled by remember { mutableStateOf(false) }
    var selectedChannel by remember { mutableStateOf("email") }
    LaunchedEffect(visible) {
        if (visible) {
            otp = ""
            newPin = ""
            confirmPin = ""
            otpRequested = false
            error = ""
            message = ""
            whatsappEnabled = false
            emailEnabled = false
            selectedChannel = "email"
            try {
                val options = NcPulsaApi.transactionPinOtpOptions(token)
                whatsappEnabled = options.optBoolean("whatsapp_enabled", false)
                emailEnabled = options.optBoolean("email_enabled", false)
                if (!emailEnabled && whatsappEnabled) selectedChannel = "whatsapp"
            } catch (_: Exception) {
                // Fail closed: WhatsApp choice remains hidden until server availability is confirmed.
            }
        }
    }

    AlertDialog(
        onDismissRequest = { if (!busy) onDismiss() },
        containerColor = Color.White,
        shape = RoundedCornerShape(22.dp),
        title = {
            Text("Atur Ulang PIN Transaksi", color = Color(0xFF17324D), fontWeight = FontWeight.Bold, fontSize = 18.sp)
        },
        text = {
            Column(
                modifier = Modifier.fillMaxWidth().heightIn(max = 430.dp).verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Text(
                    if (otpRequested) "Masukkan kode OTP yang dikirim, lalu buat PIN baru 6 digit."
                    else "Pilih saluran pengiriman kode OTP.",
                    fontSize = 12.sp,
                    color = Color(0xFF64748B)
                )
                if (!otpRequested) {
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        if (whatsappEnabled) {
                            TextButton(onClick = { selectedChannel = "whatsapp" }, enabled = !busy) {
                                Text(if (selectedChannel == "whatsapp") "✓ Kirim ke WhatsApp" else "Kirim ke WhatsApp")
                            }
                        }
                        if (emailEnabled) {
                            TextButton(onClick = { selectedChannel = "email" }, enabled = !busy) {
                                Text(if (selectedChannel == "email") "✓ Kirim ke Email" else "Kirim ke Email")
                            }
                        }
                    }
                }
                if (otpRequested) {
                    OutlinedTextField(
                        value = otp,
                        onValueChange = { otp = it.filter(Char::isDigit).take(6) },
                        label = { Text("Kode OTP") },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        modifier = Modifier.fillMaxWidth()
                    )
                    OutlinedTextField(
                        value = newPin,
                        onValueChange = { newPin = it.filter(Char::isDigit).take(6) },
                        label = { Text("PIN Baru (6 digit)") },
                        singleLine = true,
                        visualTransformation = PasswordVisualTransformation(),
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        modifier = Modifier.fillMaxWidth()
                    )
                    OutlinedTextField(
                        value = confirmPin,
                        onValueChange = { confirmPin = it.filter(Char::isDigit).take(6) },
                        label = { Text("Ulangi PIN Baru") },
                        singleLine = true,
                        visualTransformation = PasswordVisualTransformation(),
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        modifier = Modifier.fillMaxWidth()
                    )
                }
                if (message.isNotBlank()) Text(message, color = Color(0xFF16803C), fontSize = 12.sp)
                if (error.isNotBlank()) Text(error, color = Color(0xFFB42318), fontSize = 12.sp)
            }
        },
        confirmButton = {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                androidx.compose.material3.OutlinedButton(
                    onClick = onDismiss,
                    enabled = !busy,
                    modifier = Modifier.weight(1f).height(46.dp),
                    shape = RoundedCornerShape(12.dp),
                    border = androidx.compose.foundation.BorderStroke(1.dp, Color(0xFFD7E3EA))
                ) {
                    Text("Batal", maxLines = 1, softWrap = false, fontSize = 12.sp, color = Color(0xFF17A2B8))
                }
                Button(
                modifier = Modifier.weight(1.35f).height(46.dp),
                shape = RoundedCornerShape(12.dp),
                colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF17A2B8)),
                enabled = !busy && if (otpRequested) otp.length == 6 && newPin.length == 6 && confirmPin.length == 6 else true,
                onClick = {
                    scope.launch {
                        busy = true
                        error = ""
                        message = ""
                        try {
                            if (!otpRequested) {
                                if (selectedChannel == "whatsapp" && !whatsappEnabled) {
                                    val options = NcPulsaApi.transactionPinOtpOptions(token)
                                    whatsappEnabled = options.optBoolean("whatsapp_enabled", false)
                                    emailEnabled = options.optBoolean("email_enabled", false)
                                    if (!whatsappEnabled) selectedChannel = "email"
                                    error = "Pilihan OTP telah diperbarui. Silakan pilih saluran yang tersedia."
                                    return@launch
                                }
                                val sent = NcPulsaApi.requestTransactionPinOtp(token, selectedChannel)
                                otpRequested = true
                                message = if (sent.optBoolean("delivery_uncertain", false)) sent.optString("message", "Status pengiriman WhatsApp belum dapat dipastikan. Jika kode diterima, masukkan kode tersebut.") else "OTP berhasil dikirim melalui " + sent.optString("delivery", selectedChannel) + "."
                            } else {
                                if (newPin != confirmPin) {
                                    error = "Konfirmasi PIN tidak sama."
                                    return@launch
                                }
                                NcPulsaApi.setTransactionPin(otp, newPin, confirmPin, token)
                                NcPulsaApi.enableTransactionPin(newPin, token)
                                onSuccess()
                            }
                        } catch (e: Exception) {
                            val detail = e.message ?: "Permintaan reset PIN gagal. Silakan coba lagi."
                            if (detail.contains("OTP WhatsApp sedang tidak tersedia", ignoreCase = true)) {
                                try {
                                    val options = NcPulsaApi.transactionPinOtpOptions(token)
                                    whatsappEnabled = options.optBoolean("whatsapp_enabled", false)
                                    emailEnabled = options.optBoolean("email_enabled", false)
                                    if (!whatsappEnabled && selectedChannel == "whatsapp") selectedChannel = "email"
                                    error = "Ketersediaan OTP berubah. Pilihan saluran telah diperbarui."
                                } catch (_: Exception) {
                                    whatsappEnabled = false
                                    error = "WhatsApp OTP tidak tersedia. Silakan coba lagi atau gunakan email."
                                }
                            } else {
                                error = detail
                            }
                        } finally {
                            busy = false
                        }
                    }
                }
                ) {
                    Text(
                        when {
                            busy -> "Memproses..."
                            otpRequested -> "Simpan PIN Baru"
                            else -> if (selectedChannel == "whatsapp") "Kirim ke WhatsApp" else "Kirim ke Email"
                        },
                        maxLines = 1,
                        softWrap = false,
                        fontSize = 11.sp
                    )
                }
            }
        },
        dismissButton = { }
    )
}


/**
 * Disabling transaction PIN requires a fresh email OTP.
 */
@Composable
fun TransactionPinDisableDialog(
    token: String,
    visible: Boolean,
    busy: Boolean,
    error: String,
    onBusyChange: (Boolean) -> Unit,
    onErrorChange: (String) -> Unit,
    onDismiss: () -> Unit,
    onSuccess: () -> Unit
) {
    if (!visible) return
    val scope = rememberCoroutineScope()
    var otpRequested by remember { mutableStateOf(false) }
    var otp by remember { mutableStateOf("") }
    var message by remember { mutableStateOf("") }
    var whatsappEnabled by remember { mutableStateOf(false) }
    var emailEnabled by remember { mutableStateOf(false) }
    var selectedChannel by remember { mutableStateOf("email") }

    LaunchedEffect(visible) {
        if (visible) {
            otpRequested = false
            otp = ""
            message = ""
            whatsappEnabled = false
            emailEnabled = false
            selectedChannel = "email"
            onErrorChange("")
            try {
                val options = NcPulsaApi.transactionPinOtpOptions(token)
                whatsappEnabled = options.optBoolean("whatsapp_enabled", false)
                emailEnabled = options.optBoolean("email_enabled", false)
                if (!emailEnabled && whatsappEnabled) selectedChannel = "whatsapp"
            } catch (_: Exception) {
                // Fail closed: hide WhatsApp until backend confirms availability.
            }
        }
    }

    Dialog(
        onDismissRequest = { if (!busy) onDismiss() },
        properties = DialogProperties(
            usePlatformDefaultWidth = false,
            dismissOnBackPress = !busy,
            dismissOnClickOutside = !busy
        )
    ) {
        Surface(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp),
            shape = RoundedCornerShape(24.dp),
            color = Color.White,
            shadowElevation = 18.dp
        ) {
            Column(
                modifier = Modifier.padding(horizontal = 20.dp, vertical = 16.dp),
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.End,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    IconButton(onClick = onDismiss, enabled = !busy) {
                        Icon(Icons.Default.Close, contentDescription = "Tutup", tint = Color(0xFF64748B))
                    }
                }
                Text(
                    "Nonaktifkan PIN Transaksi",
                    fontSize = 19.sp,
                    fontWeight = FontWeight.Bold,
                    color = Color(0xFF12313A),
                    textAlign = TextAlign.Center
                )
                Spacer(Modifier.height(8.dp))
                Text(
                    if (otpRequested) "Masukkan kode OTP 6 digit untuk mengonfirmasi penonaktifan PIN."
                    else "Pilih saluran pengiriman OTP untuk mengonfirmasi penonaktifan PIN.",
                    fontSize = 12.sp,
                    color = Color(0xFF718096),
                    textAlign = TextAlign.Center
                )
                if (!otpRequested) {
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.Center) {
                        if (whatsappEnabled) TextButton(onClick = { selectedChannel = "whatsapp" }, enabled = !busy) {
                            Text(if (selectedChannel == "whatsapp") "✓ Kirim ke WhatsApp" else "Kirim ke WhatsApp")
                        }
                        if (emailEnabled) TextButton(onClick = { selectedChannel = "email" }, enabled = !busy) {
                            Text(if (selectedChannel == "email") "✓ Kirim ke Email" else "Kirim ke Email")
                        }
                    }
                }
                if (otpRequested) {
                    Spacer(Modifier.height(16.dp))
                    OutlinedTextField(
                        value = otp,
                        onValueChange = { otp = it.filter(Char::isDigit).take(6) },
                        label = { Text("Kode OTP") },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        modifier = Modifier.fillMaxWidth()
                    )
                }
                if (message.isNotBlank()) {
                    Spacer(Modifier.height(8.dp))
                    Text(message, color = Color(0xFF16803C), fontSize = 12.sp, textAlign = TextAlign.Center)
                }
                if (error.isNotBlank()) {
                    Spacer(Modifier.height(8.dp))
                    Text(error, color = Color(0xFFB42318), fontSize = 12.sp, textAlign = TextAlign.Center)
                }
                Spacer(Modifier.height(18.dp))
                Button(
                    onClick = {
                        scope.launch {
                            onBusyChange(true)
                            onErrorChange("")
                            message = ""
                            try {
                                if (!otpRequested) {
                                    if (selectedChannel == "whatsapp" && !whatsappEnabled) {
                                        val options = NcPulsaApi.transactionPinOtpOptions(token)
                                        whatsappEnabled = options.optBoolean("whatsapp_enabled", false)
                                        emailEnabled = options.optBoolean("email_enabled", false)
                                        if (!whatsappEnabled) selectedChannel = "email"
                                        onErrorChange("Pilihan OTP telah diperbarui. Silakan pilih saluran yang tersedia.")
                                        return@launch
                                    }
                                    val sent = NcPulsaApi.requestTransactionPinOtp(token, selectedChannel)
                                    otpRequested = true
                                    message = if (sent.optBoolean("delivery_uncertain", false)) sent.optString("message", "Status pengiriman WhatsApp belum dapat dipastikan. Jika kode diterima, masukkan kode tersebut.") else "OTP berhasil dikirim melalui " + sent.optString("delivery", selectedChannel) + "."
                                } else {
                                    NcPulsaApi.disableTransactionPin(otp, token)
                                    onSuccess()
                                }
                            } catch (e: Exception) {
                                val detail = e.message ?: "Permintaan gagal. Silakan coba lagi."
                                if (detail.contains("OTP WhatsApp sedang tidak tersedia", ignoreCase = true)) {
                                    try {
                                        val options = NcPulsaApi.transactionPinOtpOptions(token)
                                        whatsappEnabled = options.optBoolean("whatsapp_enabled", false)
                                        emailEnabled = options.optBoolean("email_enabled", false)
                                        if (!whatsappEnabled && selectedChannel == "whatsapp") selectedChannel = "email"
                                        onErrorChange("Ketersediaan OTP berubah. Pilihan saluran telah diperbarui.")
                                    } catch (_: Exception) {
                                        whatsappEnabled = false
                                        onErrorChange("WhatsApp OTP tidak tersedia. Silakan coba lagi atau gunakan email.")
                                    }
                                } else {
                                    onErrorChange(detail)
                                }
                            } finally {
                                onBusyChange(false)
                            }
                        }
                    },
                    enabled = !busy && (!otpRequested || otp.length == 6),
                    modifier = Modifier.fillMaxWidth().height(48.dp),
                    shape = RoundedCornerShape(14.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF17A2B8))
                ) {
                    Text(
                        when {
                            busy -> "Memproses..."
                            otpRequested -> "Konfirmasi Nonaktifkan PIN"
                            else -> if (selectedChannel == "whatsapp") "Kirim ke WhatsApp" else "Kirim ke Email"
                        },
                        fontWeight = FontWeight.Bold
                    )
                }
                if (otpRequested) {
                    TextButton(
                        onClick = {
                            scope.launch {
                                onBusyChange(true)
                                onErrorChange("")
                                message = ""
                                try {
                                    val sent = NcPulsaApi.requestTransactionPinOtp(token, selectedChannel)
                                    otp = ""
                                    message = if (sent.optBoolean("delivery_uncertain", false)) sent.optString("message", "Status pengiriman WhatsApp belum dapat dipastikan. Jika kode diterima, masukkan kode tersebut.") else "OTP baru berhasil dikirim melalui " + sent.optString("delivery", selectedChannel) + "."
                                } catch (e: Exception) {
                                    val detail = e.message ?: "OTP baru gagal dikirim."
                                    if (detail.contains("OTP WhatsApp sedang tidak tersedia", ignoreCase = true)) {
                                        try {
                                            val options = NcPulsaApi.transactionPinOtpOptions(token)
                                            whatsappEnabled = options.optBoolean("whatsapp_enabled", false)
                                            emailEnabled = options.optBoolean("email_enabled", false)
                                            if (!whatsappEnabled && selectedChannel == "whatsapp") selectedChannel = "email"
                                            onErrorChange("Ketersediaan OTP berubah. Pilihan saluran telah diperbarui.")
                                        } catch (_: Exception) {
                                            whatsappEnabled = false
                                            onErrorChange("WhatsApp OTP tidak tersedia. Silakan coba lagi atau gunakan email.")
                                        }
                                    } else {
                                        onErrorChange(detail)
                                    }
                                } finally {
                                    onBusyChange(false)
                                }
                            }
                        },
                        enabled = !busy
                    ) {
                        Text("Kirim ulang OTP", color = Color(0xFF16899D))
                    }
                }
                TextButton(onClick = onDismiss, enabled = !busy) {
                    Text("Batal", color = Color(0xFF16899D))
                }
            }
        }
    }
}
