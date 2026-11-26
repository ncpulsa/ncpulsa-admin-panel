package id.ncpulsa.member

import android.annotation.SuppressLint
import android.content.ClipboardManager
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.webkit.WebChromeClient
import android.webkit.CookieManager
import android.os.Handler
import android.os.Looper
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.remember
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.platform.LocalContext
import java.net.URI
import com.google.mlkit.vision.barcode.BarcodeScanner
import com.google.mlkit.vision.barcode.BarcodeScannerOptions
import com.google.mlkit.vision.barcode.BarcodeScanning
import com.google.mlkit.vision.barcode.common.Barcode
import com.google.mlkit.vision.common.InputImage
import java.util.concurrent.atomic.AtomicBoolean

private const val TELKOMSEL_OMNI_URL = "https://www.telkomsel.com/shops/channel/o2o/"

private class OmniPaymentCodeBridge(
    private val onCode: (String) -> Unit,
    private val onFailure: () -> Unit
) {
    private val completed = AtomicBoolean(false)
    private val mainHandler = Handler(Looper.getMainLooper())

    @JavascriptInterface
    fun onPaymentCode(value: String) {
        val digits = value.filter(Char::isDigit)
        if (digits.length == 9 && completed.compareAndSet(false, true)) {
            mainHandler.post { onCode(digits) }
        }
    }

    @JavascriptInterface
    fun onPaymentCodeFailed() {
        if (completed.compareAndSet(false, true)) mainHandler.post { onFailure() }
    }

    fun failOnce() = onPaymentCodeFailed()
}

@SuppressLint("SetJavaScriptEnabled")
@Composable
fun OmniPascabayarScreen(
    onCodeDetected: (String) -> Unit,
    onCodeStatus: (String) -> Unit
) {
    val context = LocalContext.current
    var webViewForQr by remember { mutableStateOf<WebView?>(null) }
    var pageMessage by remember { mutableStateOf("Pilih paket Telkomsel sampai kode pembayaran ditampilkan. Kode akan dikirim otomatis ke review NcPulsa.") }
    val bridge = remember(onCodeDetected, onCodeStatus) {
        OmniPaymentCodeBridge(
            onCode = { code ->
                pageMessage = "Kode bayar terdeteksi. NcPulsa sedang memeriksa tagihan…"
                onCodeStatus("success")
                onCodeDetected(code)
            },
            onFailure = {
                pageMessage = "Gagal mengambil kode pembayaran. Pembayaran Omni tidak dapat dilanjutkan."
                onCodeStatus("failed")
            }
        )
    }

    // Scan the rendered WebView surface for QR codes (not only DOM text).
    // The scanner runs locally on-device and forwards only a valid 9-digit token.
    DisposableEffect(webViewForQr, bridge) {
        val webView = webViewForQr
        if (webView == null) {
            onDispose { }
        } else {
            val options = BarcodeScannerOptions.Builder()
                .setBarcodeFormats(Barcode.FORMAT_QR_CODE)
                .build()
            val scanner: BarcodeScanner = BarcodeScanning.getClient(options)
            val handler = Handler(Looper.getMainLooper())
            var busy = false
            var active = true
            val scanTask = object : Runnable {
                override fun run() {
                    if (!active) return
                    if (!busy && webView.width > 0 && webView.height > 0) {
                        val bitmap = runCatching {
                            Bitmap.createBitmap(webView.width, webView.height, Bitmap.Config.ARGB_8888).also {
                                webView.draw(Canvas(it))
                            }
                        }.getOrNull()
                        if (bitmap != null) {
                            busy = true
                            scanner.process(InputImage.fromBitmap(bitmap, 0))
                                .addOnSuccessListener { barcodes ->
                                    barcodes.asSequence().mapNotNull { it.rawValue }
                                        .mapNotNull { raw -> Regex("(?<!\\d)\\d{9}(?!\\d)").find(raw)?.value }
                                        .firstOrNull()?.let { bridge.onPaymentCode(it) }
                                }
                                .addOnCompleteListener {
                                    bitmap.recycle()
                                    busy = false
                                }
                        }
                    }
                    handler.postDelayed(this, 1200)
                }
            }
            handler.post(scanTask)
            onDispose {
                active = false
                handler.removeCallbacks(scanTask)
                scanner.close()
            }
        }
    }

    // Capture the payment token when the customer taps Telkomsel's Copy button.
    DisposableEffect(context, bridge) {
        val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
        val listener = ClipboardManager.OnPrimaryClipChangedListener {
            runCatching {
                val clip = clipboard.primaryClip
                val copied = if (clip != null && clip.itemCount > 0) clip.getItemAt(0).coerceToText(context).toString() else ""
                Regex("(?<!\\d)\\d{9}(?!\\d)").find(copied)?.value?.let { bridge.onPaymentCode(it) }
            }
        }
        clipboard.addPrimaryClipChangedListener(listener)
        onDispose { clipboard.removePrimaryClipChangedListener(listener) }
    }

    Column(
        modifier = Modifier.fillMaxSize().background(Color(0xFFF5F8FC)),
        verticalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        Column(
            modifier = Modifier.fillMaxWidth().background(Color.White).padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp)
        ) {
            androidx.compose.material3.Text("Telkomsel Omni", style = androidx.compose.material3.MaterialTheme.typography.titleLarge, color = Color(0xFF123047))
            androidx.compose.material3.Text(pageMessage, style = androidx.compose.material3.MaterialTheme.typography.bodySmall, color = Color(0xFF526477))
        }

        AndroidView(
            modifier = Modifier.fillMaxWidth().weight(1f),
            factory = { context ->
                WebView(context).apply {
                    webViewForQr = this
                    settings.javaScriptEnabled = true
                    settings.domStorageEnabled = true
                    settings.javaScriptCanOpenWindowsAutomatically = false
                    settings.setSupportMultipleWindows(false)
                    settings.loadsImagesAutomatically = true
                    settings.useWideViewPort = true
                    settings.loadWithOverviewMode = true
                    CookieManager.getInstance().setAcceptCookie(true)
                    CookieManager.getInstance().setAcceptThirdPartyCookies(this, true)
                    webChromeClient = WebChromeClient()
                    webViewClient = object : WebViewClient() {
                        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                            // Telkomsel's purchase flow may redirect through HTTPS payment/CDN hosts.
                            // Keep web navigation inside this WebView, but block non-web schemes.
                            val scheme = request.url.scheme.orEmpty().lowercase()
                            return scheme != "https" && scheme != "http"
                        }

                        override fun onPageStarted(view: WebView, url: String, favicon: android.graphics.Bitmap?) {
                            val host = runCatching { URI(url).host.orEmpty().lowercase() }.getOrDefault("")
                            if (host == "telkomsel.com" || host.endsWith(".telkomsel.com")) {
                                view.addJavascriptInterface(bridge, "NcPulsaBridge")
                            } else {
                                view.removeJavascriptInterface("NcPulsaBridge")
                            }
                        }

                        override fun onReceivedError(
                            view: WebView,
                            request: WebResourceRequest,
                            error: android.webkit.WebResourceError
                        ) {
                            if (request.isForMainFrame) {
                                pageMessage = "Halaman Omni gagal dimuat (${error.errorCode}: ${error.description}). Periksa koneksi internet lalu coba muat ulang."
                                bridge.failOnce()
                            }
                        }

                        override fun onPageFinished(view: WebView, url: String) {
                            val host = runCatching { URI(url).host.orEmpty().lowercase() }.getOrDefault("")
                            if (host != "telkomsel.com" && !host.endsWith(".telkomsel.com")) return
                            val detector = """
                                (function() {
                                  if (window.__ncPulsaOmniWatcher) return;
                                  window.__ncPulsaOmniWatcher = true;
                                  var lastCode = '';
                                  function scanRoot(root) {
                                    try {
                                      var t = (root && root.body && root.body.innerText) || '';
                                      if (!t) return;
                                      var label = /(?:kode\s*(?:pembayaran|bayar)|gunakan\s*kode|payment\s*code|payment\s*token)/i;
                                      var at = t.search(label);
                                      var expiry = /berlaku\s*sampai|valid\s*until|expired/i.test(t);
                                      if (at < 0 && !expiry) return;
                                      var area = at >= 0 ? t.slice(Math.max(0, at - 100), Math.min(t.length, at + 600)) : t.slice(0, 1200);
                                      var m = area.match(/(?:^|\D)(\d{3})[\s\u00a0-]*(\d{3})[\s\u00a0-]*(\d{3})(?:\D|$)/);
                                      if (!m) m = area.match(/(?:^|\D)(\d{9})(?:\D|$)/);
                                      if (m && window.NcPulsaBridge) {
                                        var code = m.length === 4 ? m[1] + m[2] + m[3] : m[1];
                                        if (code.length === 9 && code !== lastCode) {
                                          lastCode = code;
                                          window.NcPulsaBridge.onPaymentCode(code);
                                          return;
                                        }
                                      }
                                      if (/(kode pembayaran (?:tidak ditemukan|gagal dibuat)|gagal membuat kode pembayaran|tidak dapat membuat kode pembayaran|terjadi kesalahan saat membuat kode)/i.test(t) && window.NcPulsaBridge) window.NcPulsaBridge.onPaymentCodeFailed();
                                    } catch(e) {}
                                  }
                                  function scan() {
                                    scanRoot(document);
                                    try {
                                      Array.prototype.forEach.call(document.querySelectorAll('iframe'), function(f) {
                                        try { if (f.contentDocument) scanRoot(f.contentDocument); } catch(e) {}
                                      });
                                    } catch(e) {}
                                  }
                                  scan();
                                  window.__ncPulsaOmniTimer = window.setInterval(scan, 500);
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
            androidx.compose.material3.Text(
                "Kode pembayaran harus terbaca otomatis oleh NcPulsa. Jika gagal terdeteksi, pembayaran Omni tidak dapat dilanjutkan melalui aplikasi.",
                color = Color(0xFF526477),
                style = androidx.compose.material3.MaterialTheme.typography.bodySmall
            )
        }
    }
}
