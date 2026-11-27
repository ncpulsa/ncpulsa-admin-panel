package id.ncpulsa.member.transaction.pulsa

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Contacts
import androidx.compose.material.icons.filled.Phone
import androidx.compose.material.icons.filled.PersonAdd
import androidx.compose.material.icons.filled.Star
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/** Tahap input nomor Pulsa/Paket seluler sebelum katalog produk dibuka. */
@Composable
internal fun PulsaDestinationEntry(
    destination: String,
    operatorName: String?,
    productsLoading: Boolean,
    error: String,
    onDestinationChange: (String) -> Unit,
    onContact: () -> Unit,
    onFavorite: () -> Unit,
    onAddFavorite: () -> Unit,
    onContinue: () -> Unit
) {
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("Masukkan nomor tujuan", color = Color(0xFF17A2B8), fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
        PulsaOperatorStatus(operatorName = operatorName)
        OutlinedTextField(
            value = destination,
            onValueChange = { onDestinationChange(it.filter(Char::isDigit).take(13)) },
            modifier = Modifier.fillMaxWidth().height(62.dp),
            singleLine = true,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone),
            label = { Text("Nomor HP tujuan") },
            leadingIcon = { Icon(Icons.Default.Phone, contentDescription = null, tint = Color(0xFF17A2B8)) },
            shape = RoundedCornerShape(12.dp)
        )
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedButton(
                onClick = onContact, modifier = Modifier.weight(1f).height(54.dp),
                shape = RoundedCornerShape(11.dp), contentPadding = PaddingValues(horizontal = 5.dp, vertical = 8.dp),
                border = BorderStroke(1.dp, Color(0xFFD4D9E2))
            ) {
                Icon(Icons.Default.Contacts, contentDescription = null, modifier = Modifier.size(19.dp), tint = Color(0xFF17A2B8))
                Spacer(Modifier.width(4.dp))
                Text("Get Kontak", maxLines = 1, softWrap = false, fontSize = 11.sp, color = Color(0xFF17A2B8))
            }
            OutlinedButton(
                onClick = onFavorite, modifier = Modifier.weight(1f).height(54.dp),
                shape = RoundedCornerShape(11.dp), contentPadding = PaddingValues(horizontal = 5.dp, vertical = 8.dp),
                border = BorderStroke(1.dp, Color(0xFFD4D9E2))
            ) {
                Icon(Icons.Default.Star, contentDescription = null, modifier = Modifier.size(19.dp), tint = Color(0xFF17A2B8))
                Spacer(Modifier.width(4.dp))
                Text("Favorit", maxLines = 1, softWrap = false, fontSize = 11.sp, color = Color(0xFF17A2B8))
            }
            OutlinedButton(
                onClick = onAddFavorite, modifier = Modifier.weight(1f).height(54.dp),
                shape = RoundedCornerShape(11.dp), contentPadding = PaddingValues(horizontal = 5.dp, vertical = 8.dp),
                border = BorderStroke(1.dp, Color(0xFFD4D9E2))
            ) {
                Icon(Icons.Default.PersonAdd, contentDescription = null, modifier = Modifier.size(19.dp), tint = Color(0xFF17A2B8))
                Spacer(Modifier.width(4.dp))
                Text("Tambah", maxLines = 1, softWrap = false, fontSize = 11.sp, color = Color(0xFF17A2B8))
            }
        }
        Button(
            onClick = onContinue,
            enabled = destination.filter(Char::isDigit).length in 10..13 && !productsLoading,
            modifier = Modifier.fillMaxWidth().height(52.dp),
            shape = RoundedCornerShape(12.dp),
            colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF17A2B8))
        ) {
            Text("Lanjutkan", fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
        }
        if (error.isNotBlank()) Text(error, color = Color(0xFFB42318), fontSize = 12.sp)
    }
}
