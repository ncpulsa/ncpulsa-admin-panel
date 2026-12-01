package id.ncpulsa.member.transaction.pulsa

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Contacts
import androidx.compose.material.icons.filled.PersonAdd
import androidx.compose.material.icons.filled.Star
import androidx.compose.material3.Icon
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/** Compact one-row destination actions shared by prepaid and postpaid screens. */
@Composable
internal fun DestinationQuickActions(
    onContact: () -> Unit,
    onFavorite: () -> Unit,
    onAddFavorite: () -> Unit,
    showContact: Boolean = true
) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(6.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        if (showContact) {
            QuickActionButton("Get Kontak", { Icon(Icons.Default.Contacts, null, Modifier.size(18.dp), tint = ActionTeal) }, onContact, Modifier.weight(1f))
        }
        QuickActionButton("Favorit", { Icon(Icons.Default.Star, null, Modifier.size(18.dp), tint = ActionTeal) }, onFavorite, Modifier.weight(1f))
        QuickActionButton("Tambah", { Icon(Icons.Default.PersonAdd, null, Modifier.size(18.dp), tint = ActionTeal) }, onAddFavorite, Modifier.weight(1f))
    }
}

@Composable
private fun QuickActionButton(
    label: String,
    icon: @Composable () -> Unit,
    onClick: () -> Unit,
    modifier: Modifier
) {
    OutlinedButton(
        onClick = onClick,
        modifier = modifier.height(58.dp),
        shape = RoundedCornerShape(11.dp),
        contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 2.dp, vertical = 4.dp),
        border = BorderStroke(1.dp, Color(0xFFD4D9E2))
    ) {
        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(2.dp)) {
            icon()
            Text(label, maxLines = 1, softWrap = false, overflow = TextOverflow.Ellipsis, fontSize = 10.sp, fontWeight = FontWeight.Medium, color = ActionTeal)
        }
    }
}

private val ActionTeal = Color(0xFF17A2B8)
