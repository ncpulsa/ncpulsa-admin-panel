package id.ncpulsa.member

import android.annotation.SuppressLint
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.os.Handler
import android.os.Looper
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.weight
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import java.net.URI
import java.util.concurrent.atomic.AtomicBoolean

private const val TELKOMSEL_OMNI_URL = "https://www.telkomsel.com/shops/channel/o2o/"

private class OmniPaymentCodeBridge(
    private val onCode: (String) -> Unit
) {
    private val delivered = AtomicBoolean(false)
    private val mainHandler = Handler(Looper.getMainLooper())

    @JavascriptInterface
    fun onPaymentCode(value: String) {
        val digits = value.filter(Char::isDigit)
        if (digits.length == 9 && delivered.compareAndSet(false, true)) {
            mainHandler.post { onCode(digits) }
        }
    }

    fun deliverManual(value: String) {
        val digits = value.filter(Char::isDigit)
        if (digits.length == 9 && delivered.compareAndSet(false, true)) onCode(digits)
    }
}

@SuppressLint("SetJavaScriptEnabled")
@Composable
fun OmniPascabayarScreen(onCodeDetected: (String) -> Unit) {
    var manualCode by remember { mutableStateOf("") }
    var pageMessage by remember { mutableStateOf("Pilih paket Telkomsel sampai kode pembayaran ditampilkan.") }
    val bridge = remember(onCodeDetected) {
        OmniPaymentCodeBridge { code ->
            pageMessage = "Kode bayar terdeteksi. NcPulsa sedang memeriksa tagihan…"
            onCodeDetected(code)
        }
    }

    Column(
        modifier = Modifier.fillMaxSize().background(Color(0xFFF5F8FC)),
        verticalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        Column(
            modifier = Modifier.fillMaxWidth().background(Color.White).padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp)
        ) {
            Text("Telkomsel Omni", style = MaterialTheme.typography.titleLarge, color = Color(0xFF123047))
            Text(pageMessage, style = MaterialTheme.typography.bodySmall, color = Color(0xFF526477))
        }

        AndroidView(
            modifier = Modifier.fillMaxWidth().weight(1f),
            factory = { context ->
                WebView(context).apply {
                    settings.javaScriptEnabled = true
                    settings.domStorageEnabled = true
                    settings.javaScriptCanOpenWindowsAutomatically = false
                    settings.setSupportMultipleWindows(false)
                    webViewClient = object : WebViewClient() {
                        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                            val host = request.url.host.orEmpty().lowercase()
                            return !(host == "telkomsel.com" || host.endsWith(".telkomsel.com"))
                        }

                        override fun onPageStarted(view: WebView, url: String, favicon: android.graphics.Bitmap?) {
                            val host = runCatching { URI(url).host.orEmpty().lowercase() }.getOrDefault("")
                            if (host == "telkomsel.com" || host.endsWith(".telkomsel.com")) {
                                view.addJavascriptInterface(bridge, "NcPulsaBridge")
                            } else {
                                view.removeJavascriptInterface("NcPulsaBridge")
                            }
                        }

                        override fun onPageFinished(view: WebView, url: String) {
                            val host = runCatching { URI(url).host.orEmpty().lowercase() }.getOrDefault("")
                            if (host != "telkomsel.com" && !host.endsWith(".telkomsel.com")) return
                            val detector = """
                                (function() {
                                  if (window.__ncPulsaOmniWatcher) return;
                                  window.__ncPulsaOmniWatcher = true;
                                  function scan() {
                                    try {
                                      var t = (document.body && document.body.innerText) || '';
                                      if (!/Gunakan kode di bawah/i.test(t) || !/Berlaku Sampai/i.test(t)) return;
                                      var m = t.match(/(^|\\D)(\\d{3})\\s+(\\d{3})\\s+(\\d{3})(\\D|$)/);
                                      if (m && window.NcPulsaBridge) window.NcPulsaBridge.onPaymentCode(m[2] + m[3] + m[4]);
                                    } catch(e) {}
                                  }
                                  scan();
                                  window.__ncPulsaOmniTimer = window.setInterval(scan, 900);
                                  new MutationObserver(scan).observe(document.documentElement, {childList:true,subtree:true,characterData:true});
                                })();
                            """.trimIndent()
                            view.evaluateJavascript(detector, null)
                        }
                    }
                    loadUrl(TELKOMSEL_OMNI_URL)
                }
            },
            update = { }
        )

        Column(
            modifier = Modifier.fillMaxWidth().background(Color.White).padding(12.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            Text("Jika kode tidak terdeteksi otomatis", color = Color(0xFF123047), style = MaterialTheme.typography.labelLarge)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(
                    value = manualCode,
                    onValueChange = { manualCode = it.filter(Char::isDigit).take(9) },
                    modifier = Modifier.weight(1f),
                    singleLine = true,
                    label = { Text("Masukkan 9 digit kode bayar") },
                    placeholder = { Text("337096155") }
                )
                Button(
                    onClick = { bridge.deliverManual(manualCode) },
                    enabled = manualCode.filter(Char::isDigit).length == 9,
                    modifier = Modifier.height(56.dp),
                    shape = RoundedCornerShape(12.dp)
                ) { Text("Cek") }
            }
            Text("Kode hanya digunakan untuk pengecekan tagihan. Saldo NcPulsa belum dipotong sampai kamu menekan Lanjut Pembayaran.", color = Color(0xFF526477), style = MaterialTheme.typography.bodySmall)
        }
    }
}
