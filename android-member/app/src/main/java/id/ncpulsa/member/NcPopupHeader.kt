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
internal fun NcPopupHeader(title: String, light: Boolean = false, titleColor: Color? = null) {
    Surface(
        modifier = Modifier.fillMaxWidth(),
        color = if (light) Color.White else Color(0xFF17A2B8),
        shape = RoundedCornerShape(12.dp)
    ) {
        Text(
            text = title,
            modifier = Modifier.fillMaxWidth().padding(horizontal = if (light) 2.dp else 14.dp, vertical = if (light) 10.dp else 13.dp),
            color = titleColor ?: if (light) Color(0xFF111827) else Color.White,
            fontWeight = if (light) FontWeight.SemiBold else FontWeight.Bold,
            fontSize = if (light) 14.sp else 16.sp,
            lineHeight = if (light) 20.sp else 21.sp
        )
    }
}
