package id.ncpulsa.member

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

@Composable
internal fun AddFavoriteScreen(
    name: String,
    phone: String,
    onNameChange: (String) -> Unit,
    onPhoneChange: (String) -> Unit,
    onSave: () -> Unit,
    error: String
) {
    Column(
        Modifier.fillMaxWidth().background(Color(0xFFEAF8FA)).padding(18.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        OutlinedTextField(
            value = name, onValueChange = onNameChange,
            modifier = Modifier.fillMaxWidth(), singleLine = true,
            label = { Text("Nama Kontak *", maxLines = 1, softWrap = false) },
            placeholder = { Text("Contoh: Pulsa Ibu", maxLines = 1, softWrap = false) }
        )
        OutlinedTextField(
            value = phone, onValueChange = onPhoneChange,
            modifier = Modifier.fillMaxWidth(), singleLine = true,
            label = { Text("Nomor HP *", maxLines = 1, softWrap = false) },
            placeholder = { Text("Masukkan nomor HP", maxLines = 1, softWrap = false) },
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone)
        )
        if (error.isNotBlank()) Text(error, color = Color(0xFFB42318), fontSize = 12.sp)
        Button(
            onClick = onSave,
            enabled = name.isNotBlank() && phone.filter(Char::isDigit).length >= 10,
            modifier = Modifier.fillMaxWidth().height(52.dp),
            shape = RoundedCornerShape(14.dp),
            colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF17A2B8))
        ) {
            Text("Simpan Favorit", fontSize = 16.sp, fontWeight = FontWeight.Bold)
        }
        Text(
            "Kontak tersimpan dapat digunakan kembali di menu Pulsa, Paket Data, Paket Telepon, dan Token PLN.",
            color = Color(0xFF64748B), fontSize = 12.sp
        )
    }
}
