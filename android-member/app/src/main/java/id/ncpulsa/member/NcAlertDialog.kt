package id.ncpulsa.member

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties

/**
 * Shared NcPulsa dialog surface.
 *
 * Keeps the existing dialog content and callbacks intact while giving every
 * app-owned dialog one responsive, branded visual treatment.
 */
@Composable
fun NcAlertDialog(
    onDismissRequest: () -> Unit,
    modifier: Modifier = Modifier,
    confirmButton: @Composable () -> Unit = {},
    dismissButton: @Composable () -> Unit = {},
    icon: (@Composable () -> Unit)? = null,
    title: (@Composable () -> Unit)? = null,
    text: (@Composable () -> Unit)? = null,
    shape: Shape = RoundedCornerShape(22.dp),
    containerColor: Color = Color.White,
    tonalElevation: Dp = 0.dp,
    properties: DialogProperties = DialogProperties(usePlatformDefaultWidth = false)
) {
    val teal = Color(0xFF17A2B8)
    MaterialTheme(
        colorScheme = MaterialTheme.colorScheme.copy(
            primary = teal,
            onPrimary = Color.White,
            secondary = Color(0xFF13899C),
            onSecondary = Color.White,
            surface = containerColor,
            onSurface = Color(0xFF173B45),
            outline = Color(0xFFD7E3E8)
        )
    ) {
        Dialog(onDismissRequest = onDismissRequest, properties = properties) {
            Surface(
                modifier = modifier
                    .fillMaxWidth(0.94f)
                    .widthIn(max = 440.dp),
                shape = shape,
                color = containerColor,
                tonalElevation = tonalElevation,
                shadowElevation = 18.dp,
                border = BorderStroke(1.dp, Color(0xFFE1EDF0))
            ) {
                Column {
                    if (icon != null || title != null) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .background(
                                    Brush.horizontalGradient(
                                        listOf(Color(0xFF0B7182), teal, Color(0xFF17A2B8))
                                    )
                                )
                                .padding(horizontal = 20.dp, vertical = 17.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(12.dp)
                        ) {
                            if (icon != null) icon()
                            if (title != null) {
                                Box(Modifier.weight(1f), contentAlignment = Alignment.CenterStart) {
                                    androidx.compose.runtime.CompositionLocalProvider(
                                        androidx.compose.material3.LocalContentColor provides Color.White
                                    ) {
                                        title()
                                    }
                                }
                            }
                        }
                    }
                    Column(
                        Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 20.dp, vertical = 18.dp)
                    ) {
                        if (text != null) {
                            Box(Modifier.fillMaxWidth()) { text() }
                            Spacer(Modifier.height(18.dp))
                        }
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.End,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            dismissButton()
                            Spacer(Modifier.width(8.dp))
                            confirmButton()
                        }
                    }
                }
            }
        }
    }
}
