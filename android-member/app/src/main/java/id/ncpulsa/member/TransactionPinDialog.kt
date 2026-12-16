package id.ncpulsa.member

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.runtime.Composable
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties

/**
 * Secure six-digit transaction PIN keypad.
 * The value stays in Compose memory and is returned only to the caller on submit.
 */
@Composable
fun TransactionPinDialog(
    visible: Boolean,
    busy: Boolean,
    error: String,
    onDismiss: () -> Unit,
    onSubmit: (String) -> Unit,
    onForgotPin: () -> Unit
) {
    if (!visible) return
    var pin by remember { mutableStateOf("") }
    LaunchedEffect(visible) {
        if (visible) pin = ""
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
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(26.dp),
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
                    IconButton(
                        onClick = { if (!busy) onDismiss() },
                        enabled = !busy
                    ) {
                        Icon(
                            imageVector = Icons.Default.Close,
                            contentDescription = "Tutup",
                            tint = Color(0xFF64748B)
                        )
                    }
                }
                Surface(
                    modifier = Modifier.size(48.dp),
                    shape = CircleShape,
                    color = Color(0xFFE6F7FA)
                ) {
                    androidx.compose.foundation.layout.Box(contentAlignment = Alignment.Center) {
                        Text("N", color = Color(0xFF17A2B8), fontSize = 24.sp, fontWeight = FontWeight.Bold)
                    }
                }
                Spacer(Modifier.height(14.dp))
                Text("Masukkan PIN Transaksi", fontSize = 19.sp, fontWeight = FontWeight.Bold, color = Color(0xFF12313A))
                Spacer(Modifier.height(5.dp))
                Text(
                    "Masukkan 6 angka PIN untuk melanjutkan transaksi.",
                    fontSize = 12.sp,
                    color = Color(0xFF718096),
                    textAlign = TextAlign.Center
                )
                Spacer(Modifier.height(22.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(13.dp)) {
                    repeat(6) { index ->
                        Surface(
                            modifier = Modifier.size(width = 34.dp, height = 42.dp),
                            shape = RoundedCornerShape(10.dp),
                            color = if (index < pin.length) Color(0xFFE4F7FA) else Color(0xFFF2F5F7),
                            border = androidx.compose.foundation.BorderStroke(
                                1.dp,
                                if (index < pin.length) Color(0xFF17A2B8) else Color(0xFFDCE4E8)
                            )
                        ) {
                            androidx.compose.foundation.layout.Box(contentAlignment = Alignment.Center) {
                                Text(
                                    if (index < pin.length) "•" else "",
                                    fontSize = 24.sp,
                                    color = Color(0xFF17A2B8),
                                    fontWeight = FontWeight.Bold
                                )
                            }
                        }
                    }
                }
                Spacer(Modifier.height(18.dp))
                val keys = listOf("1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "⌫")
                keys.chunked(3).forEach { row ->
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        val keyButtonModifier = Modifier.weight(1f).height(48.dp)
                        row.forEach { key ->
                            Button(
                                onClick = {
                                    when (key) {
                                        "⌫" -> if (pin.isNotEmpty()) pin = pin.dropLast(1)
                                        "" -> Unit
                                        else -> if (pin.length < 6) pin += key
                                    }
                                },
                                enabled = !busy && key.isNotEmpty(),
                                modifier = keyButtonModifier,
                                shape = RoundedCornerShape(13.dp),
                                colors = ButtonDefaults.buttonColors(
                                    containerColor = if (key == "⌫") Color(0xFFF0F4F6) else Color(0xFFF5F8FA),
                                    contentColor = Color(0xFF18343D),
                                    disabledContainerColor = Color(0xFFF5F8FA),
                                    disabledContentColor = Color(0xFFB7C2C8)
                                )
                            ) {
                                Text(key, fontSize = if (key == "⌫") 20.sp else 21.sp, fontWeight = FontWeight.SemiBold)
                            }
                        }
                    }
                    Spacer(Modifier.height(9.dp))
                }
                if (error.isNotBlank()) {
                    Text(error, color = Color(0xFFB42318), fontSize = 12.sp, textAlign = TextAlign.Center)
                    Spacer(Modifier.height(8.dp))
                }
                Button(
                    onClick = { if (pin.length == 6 && !busy) onSubmit(pin) },
                    enabled = pin.length == 6 && !busy,
                    modifier = Modifier.fillMaxWidth().height(48.dp),
                    shape = RoundedCornerShape(14.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF17A2B8))
                ) {
                    Text(if (busy) "Memeriksa..." else "Lanjutkan", fontWeight = FontWeight.Bold)
                }
                TextButton(onClick = { pin = ""; onForgotPin() }, enabled = !busy) {
                    Text("Lupa PIN?", color = Color(0xFF16899D), fontWeight = FontWeight.SemiBold)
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
    LaunchedEffect(visible) {
        if (visible) {
            otp = ""
            newPin = ""
            confirmPin = ""
            otpRequested = false
            error = ""
            message = ""
        }
    }

    AlertDialog(
        onDismissRequest = { if (!busy) onDismiss() },
        title = { Text("Atur Ulang PIN Transaksi", fontWeight = FontWeight.Bold) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(
                    if (otpRequested) "Masukkan OTP dari email terdaftar, lalu buat PIN baru 6 digit."
                    else "Kami akan mengirim kode OTP ke email akun NcPulsa Anda.",
                    fontSize = 12.sp,
                    color = Color(0xFF64748B)
                )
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
            Button(
                enabled = !busy && if (otpRequested) otp.length == 6 && newPin.length == 6 && confirmPin.length == 6 else true,
                onClick = {
                    scope.launch {
                        busy = true
                        error = ""
                        message = ""
                        try {
                            if (!otpRequested) {
                                NcPulsaApi.requestTransactionPinOtp(token)
                                otpRequested = true
                                message = "OTP berhasil diminta. Periksa email terdaftar Anda."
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
                            error = e.message ?: "Permintaan reset PIN gagal. Silakan coba lagi."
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
                        else -> "Kirim OTP"
                    }
                )
            }
        },
        dismissButton = {
            androidx.compose.material3.TextButton(onClick = onDismiss, enabled = !busy) {
                Text("Batal")
            }
        }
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

    LaunchedEffect(visible) {
        if (visible) {
            otpRequested = false
            otp = ""
            message = ""
            onErrorChange("")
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
                    if (otpRequested) "Masukkan kode OTP 6 digit yang dikirim ke email akun Anda untuk mengonfirmasi penonaktifan PIN."
                    else "Untuk keamanan akun, kami akan mengirim OTP ke email terdaftar sebelum PIN transaksi dinonaktifkan.",
                    fontSize = 12.sp,
                    color = Color(0xFF718096),
                    textAlign = TextAlign.Center
                )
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
                                    NcPulsaApi.requestTransactionPinOtp(token)
                                    otpRequested = true
                                    message = "OTP berhasil dikirim. Periksa email terdaftar Anda."
                                } else {
                                    NcPulsaApi.disableTransactionPin(otp, token)
                                    onSuccess()
                                }
                            } catch (e: Exception) {
                                onErrorChange(e.message ?: "Permintaan gagal. Silakan coba lagi.")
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
                            else -> "Kirim OTP"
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
                                    NcPulsaApi.requestTransactionPinOtp(token)
                                    otp = ""
                                    message = "OTP baru berhasil dikirim. Periksa email Anda."
                                } catch (e: Exception) {
                                    onErrorChange(e.message ?: "OTP baru gagal dikirim.")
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
