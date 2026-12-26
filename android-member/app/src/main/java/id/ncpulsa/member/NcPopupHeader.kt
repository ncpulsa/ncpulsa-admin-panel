package id.ncpulsa.member

import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/**
 * Shared title bar for Member app dialogs.
 * The light variant is used by purchase-detail screens; other dialogs retain teal styling.
 */
@Composable
internal fun NcPopupHeader(title: String, light: Boolean = false) {
    Surface(
        modifier = Modifier.fillMaxWidth(),
        color = if (light) Color.White else Color(0xFF17A2B8),
        shape = RoundedCornerShape(12.dp)
    ) {
        Text(
            text = title,
            modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 13.dp),
            color = if (light) Color(0xFF111827) else Color.White,
            fontWeight = FontWeight.Bold,
            fontSize = 16.sp,
            lineHeight = 21.sp
        )
    }
}
