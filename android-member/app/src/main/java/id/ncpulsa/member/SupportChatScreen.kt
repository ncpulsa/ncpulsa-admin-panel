package id.ncpulsa.member

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.Send
import androidx.compose.material.icons.filled.Add
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

@Composable
fun SupportChatScreen(token: String, modifier: Modifier = Modifier, onBack: () -> Unit, initialTicketId: String? = null) {
    var tickets by remember { mutableStateOf(emptyList<JSONObject>()) }
    var selectedTicket by remember { mutableStateOf<JSONObject?>(null) }
    var messages by remember { mutableStateOf(emptyList<JSONObject>()) }
    var draft by remember { mutableStateOf("") }
    var loading by remember { mutableStateOf(true) }
    var sending by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    var showNewTicket by remember { mutableStateOf(false) }
    var subject by remember { mutableStateOf("Bantuan NcPulsa") }
    var firstMessage by remember { mutableStateOf("") }
    val scope = rememberCoroutineScope()
    val messageListState = rememberLazyListState()
    var followLatestMessage by remember { mutableStateOf(true) }

    suspend fun loadTickets() {
        try {
            val response = NcPulsaApi.supportTickets(token)
            val rows = response.optJSONArray("items")
            tickets = (0 until (rows?.length() ?: 0)).mapNotNull { rows?.optJSONObject(it) }
            if (selectedTicket != null) {
                selectedTicket = tickets.firstOrNull { it.optString("id") == selectedTicket?.optString("id") } ?: selectedTicket
            }
            error = ""
        } catch (e: Exception) { error = e.message ?: "Gagal memuat percakapan." }
        finally { loading = false }
    }

    suspend fun loadMessages(ticketId: String) {
        try {
            val response = NcPulsaApi.supportMessages(ticketId, token)
            val rows = response.optJSONArray("items")
            val updatedMessages = (0 until (rows?.length() ?: 0)).mapNotNull { rows?.optJSONObject(it) }
            val oldIds = messages.map { it.optString("id") }
            val newIds = updatedMessages.map { it.optString("id") }
            val hasNewMessages = newIds.any { it !in oldIds }
            val layout = messageListState.layoutInfo
            val lastVisible = layout.visibleItemsInfo.lastOrNull()?.index ?: -1
            val wasNearBottom = layout.totalItemsCount == 0 || lastVisible >= layout.totalItemsCount - 2
            if (hasNewMessages && wasNearBottom) followLatestMessage = true
            messages = updatedMessages
            error = ""
        } catch (e: Exception) { error = e.message ?: "Gagal memuat pesan." }
    }

    LaunchedEffect(token, initialTicketId) {
        loadTickets()
        if (!initialTicketId.isNullOrBlank()) {
            selectedTicket = tickets.firstOrNull { it.optString("id") == initialTicketId }
        }
        while (true) {
            delay(10000)
            loadTickets()
        }
    }
    LaunchedEffect(selectedTicket?.optString("id")) {
        val id = selectedTicket?.optString("id").orEmpty()
        if (id.isNotBlank()) {
            loadMessages(id)
            while (true) {
                delay(4000)
                loadMessages(id)
            }
        } else messages = emptyList()
    }
    LaunchedEffect(selectedTicket?.optString("id"), messages.size, followLatestMessage) {
        if (selectedTicket != null && messages.isNotEmpty() && followLatestMessage) {
            messageListState.animateScrollToItem(messages.lastIndex)
        }
    }
    BackHandler(enabled = selectedTicket != null) { selectedTicket = null }

    Column(modifier.fillMaxSize().imePadding().background(Color(0xFFF4F7FB))) {
        Row(
            Modifier.fillMaxWidth().background(Color(0xFF17A2B8)).statusBarsPadding().padding(horizontal = 16.dp, vertical = 14.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            IconButton(onClick = { if (selectedTicket != null) selectedTicket = null else onBack() }) {
                Icon(Icons.Default.ArrowBack, contentDescription = "Kembali", tint = Color.White)
            }
            Column(Modifier.weight(1f)) {
                Text(if (selectedTicket == null) "Live Chat NcPulsa" else selectedTicket?.optString("subject", "Live Chat") ?: "Live Chat",
                    color = Color.White, fontSize = 18.sp, fontWeight = FontWeight.Bold, maxLines = 1)
                Text(if (selectedTicket == null) "Customer Service" else "Percakapan dengan admin",
                    color = Color.White.copy(alpha = .8f), fontSize = 11.sp)
            }
            if (selectedTicket == null) {
                IconButton(onClick = { showNewTicket = true }) {
                    Icon(Icons.Default.Add, contentDescription = "Buat percakapan", tint = Color.White)
                }
            }
        }

        if (error.isNotBlank()) {
            Text(error, color = Color(0xFFB42318), fontSize = 12.sp, modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp))
        }

        if (selectedTicket == null) {
            Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 14.dp), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text("Bantuan & percakapan", color = Color(0xFF17A2B8), fontSize = 19.sp, fontWeight = FontWeight.ExtraBold)
                    
                }
                Button(onClick = { showNewTicket = true }, shape = RoundedCornerShape(12.dp)) { Text("Chat baru") }
            }
            if (loading) {
                Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
            } else if (tickets.isEmpty()) {
                Box(Modifier.fillMaxSize().padding(24.dp), contentAlignment = Alignment.Center) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        Text("Belum ada percakapan", color = Color(0xFF17A2B8), fontWeight = FontWeight.Bold, fontSize = 17.sp)
                        Spacer(Modifier.height(6.dp))
                        Text("Tekan Chat baru untuk menghubungi Customer Service.", color = Color(0xFF64748B), fontSize = 12.sp)
                        Spacer(Modifier.height(14.dp))
                        Button(onClick = { showNewTicket = true }) { Text("Mulai Live Chat") }
                    }
                }
            } else {
                LazyColumn(Modifier.fillMaxSize().padding(horizontal = 14.dp), contentPadding = PaddingValues(bottom = 24.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    items(tickets, key = { it.optString("id") }) { ticket ->
                        Card(onClick = { selectedTicket = ticket }, shape = RoundedCornerShape(16.dp), colors = CardDefaults.cardColors(containerColor = Color.White)) {
                            Column(Modifier.fillMaxWidth().padding(15.dp), verticalArrangement = Arrangement.spacedBy(5.dp)) {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Text(ticket.optString("subject", "Bantuan NcPulsa"), modifier = Modifier.weight(1f), color = Color(0xFF17A2B8), fontWeight = FontWeight.Bold)
                                    Text(if (ticket.optString("status") == "closed" || ticket.optString("status") == "resolved") "SELESAI" else ticket.optString("status", "new").uppercase(), color = Color(0xFF17A2B8), fontSize = 9.sp, fontWeight = FontWeight.Bold)
                                }
                                Text(ticket.optString("last_message", "Belum ada pesan"), color = Color(0xFF64748B), fontSize = 12.sp, maxLines = 2)
                                Text(ticket.optString("updated_at").take(16).replace("T", " "), color = Color(0xFF94A3B8), fontSize = 10.sp)
                            }
                        }
                    }
                }
            }
        } else {
            LazyColumn(
                state = messageListState,
                modifier = Modifier.weight(1f).fillMaxWidth().padding(horizontal = 14.dp),
                contentPadding = PaddingValues(vertical = 14.dp),
                verticalArrangement = Arrangement.spacedBy(9.dp)
            ) {
                items(messages, key = { it.optString("id") }) { message ->
                    val mine = message.optString("sender_type") == "member"
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = if (mine) Arrangement.End else Arrangement.Start) {
                        Column(
                            Modifier.widthIn(max = 300.dp).background(
                                if (mine) Color(0xFFD6F1F4) else Color.White,
                                RoundedCornerShape(14.dp)
                            ).padding(12.dp)
                        ) {
                            Text(message.optString("message"), color = Color(0xFF17A2B8), fontSize = 13.sp)
                            Spacer(Modifier.height(4.dp))
                            Text(if (mine) "Anda" else "Customer Service", color = Color(0xFF64748B), fontSize = 9.sp)
                        }
                    }
                }
            }
            if (selectedTicket?.optString("status") == "closed" || selectedTicket?.optString("status") == "resolved") {
                Box(Modifier.fillMaxWidth().background(Color.White).navigationBarsPadding().padding(16.dp), contentAlignment = Alignment.Center) {
                    Text("Percakapan selesai. Pesan telah dibersihkan. Tekan Chat baru untuk menghubungi Customer Service kembali.", color = Color(0xFF64748B), fontSize = 12.sp)
                }
            } else {
                Row(
                    Modifier.fillMaxWidth().background(Color.White).navigationBarsPadding().padding(10.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    OutlinedTextField(
                        value = draft, onValueChange = { draft = it.take(5000) },
                        modifier = Modifier.weight(1f), placeholder = { Text("Tulis pesan…") },
                        maxLines = 4, keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences),
                        shape = RoundedCornerShape(18.dp)
                    )
                    Spacer(Modifier.width(8.dp))
                    IconButton(
                        enabled = draft.isNotBlank() && !sending,
                        onClick = {
                            val text = draft.trim()
                            val id = selectedTicket?.optString("id").orEmpty()
                            if (text.isNotBlank() && id.isNotBlank()) scope.launch {
                                sending = true
                                try {
                                    followLatestMessage = true
                                    NcPulsaApi.sendSupportMessage(id, text, token)
                                    draft = ""
                                    loadMessages(id)
                                    loadTickets()
                                } catch (e: Exception) { error = e.message ?: "Pesan gagal dikirim." }
                                finally { sending = false }
                            }
                        }
                    ) { if (sending) CircularProgressIndicator(Modifier.size(22.dp), strokeWidth = 2.dp) else Icon(Icons.Default.Send, contentDescription = "Kirim", tint = Color(0xFF17A2B8)) }
                }
            }
        }
    }

    if (showNewTicket) {
        AlertDialog(
            onDismissRequest = { showNewTicket = false },
            title = { Text("Mulai Live Chat") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    OutlinedTextField(subject, { subject = it.take(120) }, label = { Text("Judul bantuan") }, singleLine = true)
                    OutlinedTextField(firstMessage, { firstMessage = it.take(5000) }, label = { Text("Pesan") }, minLines = 3, maxLines = 5)
                }
            },
            confirmButton = {
                TextButton(enabled = subject.trim().length >= 3 && firstMessage.isNotBlank() && !sending, onClick = {
                    scope.launch {
                        sending = true
                        try {
                            val result = NcPulsaApi.createSupportTicket(subject.trim(), firstMessage.trim(), token)
                            firstMessage = ""
                            subject = "Bantuan NcPulsa"
                            showNewTicket = false
                            loadTickets()
                            val id = result.optString("id")
                            if (id.isNotBlank()) {
                                val rows = NcPulsaApi.supportTickets(token).optJSONArray("items")
                                val created = (0 until (rows?.length() ?: 0)).mapNotNull { rows?.optJSONObject(it) }.firstOrNull { it.optString("id") == id }
                                selectedTicket = created ?: JSONObject().put("id", id).put("subject", "Bantuan NcPulsa")
                            }
                        } catch (e: Exception) { error = e.message ?: "Percakapan gagal dibuat." }
                        finally { sending = false }
                    }
                }) { Text("Kirim") }
            },
            dismissButton = { TextButton(onClick = { showNewTicket = false }) { Text("Batal") } }
        )
    }
}
