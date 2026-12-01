package id.ncpulsa.member.transaction.pln

import id.ncpulsa.member.CategoryProductScreen
import id.ncpulsa.member.CategoryScreenArgs

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow

@Composable
internal fun PlnTransactionScreen(args: CategoryScreenArgs) {
    Box(Modifier.fillMaxSize()) {
        CategoryProductScreen(args)
        val detail = args.plnInquiry
        if (detail != null && args.plnDetailsVisible) {
            Dialog(
                onDismissRequest = { args.onDismissPlnDetails() },
                properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false)
            ) {
                Box(
                    Modifier.fillMaxSize().background(Color.Black.copy(alpha = 0.35f)).clickable { args.onDismissPlnDetails() },
                    contentAlignment = Alignment.BottomCenter
                ) {
                    Column(
                        Modifier.fillMaxWidth().background(Color.White, RoundedCornerShape(topStart = 24.dp, topEnd = 24.dp))
                            .clickable(enabled = false) {}.padding(start = 22.dp, end = 0.dp, top = 14.dp, bottom = 28.dp),
                        verticalArrangement = Arrangement.spacedBy(14.dp)
                    ) {
                        Box(Modifier.align(Alignment.CenterHorizontally).width(48.dp).height(4.dp).background(Color(0xFFD7E0E0), RoundedCornerShape(4.dp)))
                        Text("Detail Nomor", modifier = Modifier.padding(end = 22.dp), color = Color(0xFF263238), fontSize = 20.sp, fontWeight = FontWeight.Bold)
                        PlnDetailRow("No. Pengisian", detail.optString("customer_no", args.destination))
                        Divider(modifier = Modifier.padding(end = 22.dp), color = Color(0xFFE5E7EB))
                        PlnDetailRow("Nama Pelanggan", detail.optString("customer_name", "-"))
                        Divider(modifier = Modifier.padding(end = 22.dp), color = Color(0xFFE5E7EB))
                        PlnDetailRow("Tarif Daya", detail.optString("segment_power", "-"))
                        Spacer(Modifier.height(4.dp))
                        Button(onClick = { args.onDismissPlnDetails() }, modifier = Modifier.fillMaxWidth().padding(end = 22.dp).height(56.dp), shape = RoundedCornerShape(12.dp)) {
                            Text("Ok, Mengerti", fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun PlnDetailRow(label: String, value: String) {
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Text(
            label,
            modifier = Modifier.width(120.dp),
            color = Color(0xFF263238),
            fontSize = 14.sp,
            maxLines = 1,
            softWrap = false
        )
        Spacer(Modifier.width(8.dp))
        Box(
            modifier = Modifier.weight(1f).fillMaxWidth(),
            contentAlignment = Alignment.CenterEnd
        ) {
            Text(
                value,
                modifier = Modifier.fillMaxWidth(),
                color = Color(0xFF263238),
                fontSize = 14.sp,
                fontWeight = FontWeight.SemiBold,
                textAlign = TextAlign.End,
                maxLines = 1,
                softWrap = false,
                overflow = TextOverflow.Ellipsis
            )
        }
    }
}
