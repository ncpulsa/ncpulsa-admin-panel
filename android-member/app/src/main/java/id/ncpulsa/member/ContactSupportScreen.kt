package id.ncpulsa.member

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.ArrowForward
import androidx.compose.material.icons.filled.Chat
import androidx.compose.material.icons.filled.Security
import androidx.compose.material.icons.filled.SupportAgent
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

@Composable
fun ContactSupportScreen(
    modifier: Modifier = Modifier,
    onWhatsApp: () -> Unit,
    onLiveChat: () -> Unit,
    onBack: () -> Unit
) {
    BackHandler(onBack = onBack)
    Column(
        modifier.fillMaxSize().background(Color(0xFFF4F7FB))
    ) {
        Surface(
            color = Color(0xFF17A2B8),
            shape = RoundedCornerShape(bottomStart = 18.dp, bottomEnd = 18.dp),
            shadowElevation = 4.dp
        ) {
            Row(
                Modifier.fillMaxWidth().statusBarsPadding().heightIn(min = 58.dp).padding(horizontal = 10.dp, vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                IconButton(onClick = onBack) {
                    Icon(Icons.Default.ArrowBack, contentDescription = "Kembali", tint = Color.White)
                }
                Text("Hubungi", color = Color.White, fontSize = 20.sp, fontWeight = FontWeight.Bold)
            }
        }
        Column(
            Modifier.weight(1f).fillMaxWidth().padding(horizontal = 16.dp, vertical = 16.dp).verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(18.dp)
        ) {
        Column(
            Modifier.fillMaxWidth()
                .background(
                    Brush.linearGradient(listOf(Color(0xFF087F9B), Color(0xFF17A2B8))),
                    RoundedCornerShape(22.dp)
                )
                .padding(horizontal = 20.dp, vertical = 22.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Text("PUSAT BANTUAN", color = Color.White.copy(alpha = .82f), fontSize = 10.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.2.sp)
            Text("Ada yang bisa kami bantu?", color = Color.White, fontSize = 21.sp, fontWeight = FontWeight.ExtraBold)
            Text("Pilih layanan bantuan yang paling nyaman untuk Anda. Tim NcPulsa siap membantu.", color = Color.White.copy(alpha = .9f), fontSize = 12.sp, lineHeight = 18.sp)
        }

        Column(verticalArrangement = Arrangement.spacedBy(11.dp)) {
            Text("Pilih layanan bantuan", color = Color(0xFF17324D), fontSize = 16.sp, fontWeight = FontWeight.Bold)
            SupportOptionCard(
                icon = { Icon(Icons.Default.Chat, contentDescription = null, tint = Color(0xFF159B57), modifier = Modifier.size(27.dp)) },
                iconBackground = Color(0xFFE7F7EE),
                title = "Hubungi WhatsApp",
                description = "Konsultasi langsung dengan admin NcPulsa.",
                actionLabel = "Chat melalui WhatsApp",
                actionColor = Color(0xFF159B57),
                onClick = onWhatsApp
            )
            SupportOptionCard(
                icon = { Icon(Icons.Default.SupportAgent, contentDescription = null, tint = Color(0xFF1687C5), modifier = Modifier.size(27.dp)) },
                iconBackground = Color(0xFFE8F4FC),
                title = "Live Chat",
                description = "Kirim pertanyaan melalui percakapan di aplikasi.",
                actionLabel = "Mulai percakapan",
                actionColor = Color(0xFF1687C5),
                onClick = onLiveChat
            )
        }

        Card(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(17.dp),
            colors = CardDefaults.cardColors(containerColor = Color.White),
            elevation = CardDefaults.cardElevation(defaultElevation = 1.dp)
        ) {
            Row(
                Modifier.fillMaxWidth().padding(15.dp),
                verticalAlignment = Alignment.Top,
                horizontalArrangement = Arrangement.spacedBy(11.dp)
            ) {
                Icon(Icons.Default.Security, contentDescription = null, tint = Color(0xFF17A2B8), modifier = Modifier.size(23.dp))
                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text("Bantuan aman dan terpercaya", color = Color(0xFF17324D), fontSize = 13.sp, fontWeight = FontWeight.Bold)
                    Text("Jangan pernah memberikan PIN, kata sandi, atau kode OTP kepada siapa pun, termasuk pihak yang mengaku sebagai admin.", color = Color(0xFF64748B), fontSize = 11.sp, lineHeight = 16.sp)
                }
            }
        }
        }
    }
}

@Composable
private fun SupportOptionCard(
    icon: @Composable () -> Unit,
    iconBackground: Color,
    title: String,
    description: String,
    actionLabel: String,
    actionColor: Color,
    onClick: () -> Unit
) {
    Card(
        modifier = Modifier.fillMaxWidth().clickable(onClick = onClick),
        shape = RoundedCornerShape(18.dp),
        colors = CardDefaults.cardColors(containerColor = Color.White),
        elevation = CardDefaults.cardElevation(defaultElevation = 2.dp)
    ) {
        Column(Modifier.fillMaxWidth().padding(15.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Box(
                    Modifier.size(48.dp).background(iconBackground, RoundedCornerShape(15.dp)),
                    contentAlignment = Alignment.Center
                ) { icon() }
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(title, color = Color(0xFF17324D), fontSize = 15.sp, fontWeight = FontWeight.Bold)
                    Text(description, color = Color(0xFF64748B), fontSize = 11.sp, lineHeight = 16.sp)
                }
                Icon(Icons.Default.ArrowForward, contentDescription = null, tint = Color(0xFF94A3B8), modifier = Modifier.size(19.dp))
            }
            Divider(color = Color(0xFFEEF2F6))
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(actionLabel, modifier = Modifier.weight(1f), color = actionColor, fontSize = 12.sp, fontWeight = FontWeight.Bold, maxLines = 2, softWrap = true)
                Spacer(Modifier.weight(1f))
                Text("BUKA", color = actionColor, fontSize = 10.sp, fontWeight = FontWeight.ExtraBold)
            }
        }
    }
}
