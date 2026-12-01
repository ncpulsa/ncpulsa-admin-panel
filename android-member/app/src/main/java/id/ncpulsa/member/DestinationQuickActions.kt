package id.ncpulsa.member

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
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
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/**
 * Destination actions remain comfortably tappable on compact phones.
 * On narrow widths, the third action moves to its own row instead of squeezing
 * three labels into tiny buttons. Labels can wrap when system font scaling grows.
 */
@Composable
internal fun DestinationQuickActions(
    showContact: Boolean,
    onContact: () -> Unit,
    onFavorite: () -> Unit,
    onAddFavorite: () -> Unit
) {
    BoxWithConstraints(Modifier.fillMaxWidth()) {
        if (maxWidth < 380.dp && showContact) {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Row(
                    Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    DestinationActionButton(Icons.Default.Contacts, "Get Kontak", Modifier.weight(1f), onContact)
                    DestinationActionButton(Icons.Default.Star, "Favorit", Modifier.weight(1f), onFavorite)
                }
                DestinationActionButton(
                    Icons.Default.PersonAdd,
                    "Tambah Favorit",
                    Modifier.fillMaxWidth(),
                    onAddFavorite
                )
            }
        } else {
            Row(
                Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                if (showContact) {
                    DestinationActionButton(Icons.Default.Contacts, "Get Kontak", Modifier.weight(1f), onContact)
                }
                DestinationActionButton(Icons.Default.Star, "Favorit", Modifier.weight(1f), onFavorite)
                DestinationActionButton(Icons.Default.PersonAdd, "Tambah", Modifier.weight(1f), onAddFavorite)
            }
        }
    }
}

@Composable
private fun DestinationActionButton(
    icon: ImageVector,
    label: String,
    modifier: Modifier,
    onClick: () -> Unit
) {
    OutlinedButton(
        onClick = onClick,
        modifier = modifier.heightIn(min = 54.dp),
        shape = RoundedCornerShape(11.dp),
        contentPadding = PaddingValues(horizontal = 6.dp, vertical = 6.dp),
        border = BorderStroke(1.dp, Color(0xFFD4D9E2))
    ) {
        Row(
            Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(4.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Icon(icon, contentDescription = null, modifier = Modifier.size(18.dp), tint = Color(0xFF17A2B8))
            Text(
                label,
                modifier = Modifier.weight(1f),
                fontSize = 11.sp,
                lineHeight = 13.sp,
                color = Color(0xFF17A2B8),
                textAlign = TextAlign.Center,
                maxLines = 2,
                softWrap = true
            )
        }
    }
}
