package id.ncpulsa.member

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.runtime.Composable

@Composable
internal fun FavoriteListScreen(
    contacts: List<FavoriteContact>,
    onSelect: (String) -> Unit,
    onDelete: (String) -> Unit
) {
    Column(
        Modifier.fillMaxWidth().padding(18.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Text("Pilih kontak untuk mengisi nomor tujuan.", color = Color(0xFF64748B), fontSize = 13.sp)
        if (contacts.isEmpty()) {
            Text("Belum ada favorit. Gunakan Add Favorit untuk menyimpan nama dan nomor kontak.", color = Color(0xFF64748B))
        }
        contacts.forEach { contact ->
            Card(
                modifier = Modifier.fillMaxWidth().clickable { onSelect(contact.phone) },
                colors = CardDefaults.cardColors(containerColor = Color.White),
                shape = RoundedCornerShape(14.dp)
            ) {
                Row(Modifier.fillMaxWidth().padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                        Text(contact.name, color = Color(0xFF0B1F3A), fontWeight = FontWeight.Bold, fontSize = 14.sp)
                        Text(contact.phone, color = Color(0xFF64748B), fontSize = 12.sp)
                    }
                    TextButton(onClick = { onDelete(contact.phone) }) {
                        Text("Hapus", color = Color(0xFFB42318))
                    }
                }
            }
        }
    }
}
