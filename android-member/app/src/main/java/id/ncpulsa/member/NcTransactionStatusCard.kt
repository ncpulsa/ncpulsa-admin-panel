package id.ncpulsa.member

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Error
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/** Shared visual treatment for transaction validation and provider status messages. */
@Composable
internal fun NcTransactionStatusCard(
    title: String,
    message: String,
    kind: String = "warning"
) {
    val background = when (kind) {
        "success" -> Color(0xFFE5F7EB)
        "error" -> Color(0xFFFDECEC)
        else -> Color(0xFFFFF4DF)
    }
    val foreground = when (kind) {
        "success" -> Color(0xFF16803C)
        "error" -> Color(0xFFC62828)
        else -> Color(0xFF9A5B0A)
    }
    val icon = when (kind) {
        "success" -> Icons.Default.CheckCircle
        "error" -> Icons.Default.Error
        else -> Icons.Default.Warning
    }

    Card(
        colors = CardDefaults.cardColors(containerColor = background),
        shape = RoundedCornerShape(14.dp)
    ) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(16.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Icon(icon, contentDescription = null, tint = foreground, modifier = Modifier.size(34.dp))
            Text(title, color = foreground, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center, fontSize = 14.sp)
            Text(message, color = foreground, textAlign = TextAlign.Center, fontSize = 12.sp)
        }
    }
}
