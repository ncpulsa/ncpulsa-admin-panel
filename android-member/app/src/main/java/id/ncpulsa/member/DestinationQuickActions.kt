package id.ncpulsa.member

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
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
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/**
 * Keep all destination shortcuts in one horizontal row, including on compact phones.
 * Icons sit above short labels so each action keeps a usable width and touch target.
 */
@Composable
internal fun DestinationQuickActions(
    showContact: Boolean,
    onContact: () -> Unit,
    onFavorite: () -> Unit,
    onAddFavorite: () -> Unit
) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(6.dp)
    ) {
        if (showContact) {
            DestinationActionButton(
                Icons.Default.Contacts,
                "Get Kontak",
                Modifier.weight(1f),
                onContact
            )
        }
        DestinationActionButton(
            Icons.Default.Star,
            "Favorit",
            Modifier.weight(1f),
            onFavorite
        )
        DestinationActionButton(
            Icons.Default.PersonAdd,
            "Tambah",
            Modifier.weight(1f),
            onAddFavorite
        )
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
        modifier = modifier.heightIn(min = 56.dp),
        shape = RoundedCornerShape(11.dp),
        contentPadding = PaddingValues(horizontal = 2.dp, vertical = 6.dp),
        border = BorderStroke(1.dp, Color(0xFFD4D9E2))
    ) {
        Column(
            modifier = Modifier.fillMaxWidth(),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(2.dp)
        ) {
            Icon(
                icon,
                contentDescription = null,
                modifier = Modifier.size(18.dp),
                tint = Color(0xFF17A2B8)
            )
            Text(
                label,
                fontSize = 10.sp,
                lineHeight = 12.sp,
                color = Color(0xFF17A2B8),
                textAlign = TextAlign.Center,
                maxLines = 1,
                softWrap = false,
                overflow = TextOverflow.Ellipsis
            )
        }
    }
}
