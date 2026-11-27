package id.ncpulsa.member

import android.annotation.SuppressLint
import android.graphics.Color as AndroidColor
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import java.net.URLDecoder
import java.util.concurrent.atomic.AtomicReference

private const val TELKOMSEL_OMNI_URL = "https://www.telkomsel.com/shops/channel/o2o/"

/**
 * SmartServer-style Omni flow:
 * - watch the Telkomsel finish/success URL
 * - extract the 9-digit payment code from URL path/query only
 * - no QR, OCR, clipboard, DOM polling or response interception
 */
private fun extractSmartServerOmniCode(rawUrl: String): String? {
    val uri = runCatching { Uri.parse(rawUrl) }.getOrNull() ?: return null
    val host = uri.host.orEmpty().lowercase()
    if (host != "telkomsel.com" && !host.endsWith(".telkomsel.com")) return null
    val path = uri.path.orEmpty()
    if (!path.contains("/success", ignoreCase = true)) return null

    val candidates = buildList {
        add(path)
        add(uri.encodedQuery.orEmpty())
        add(uri.query.orEmpty())
        uri.queryParameterNames.forEach { key ->
            add(key)
            add(uri.getQueryParameter(key).orEmpty())
        }
    }
    return candidates.asSequence()
        .flatMap { value ->
            val decoded = runCatching { URLDecoder.decode(value, "UTF-8") }.getOrDefault(value)
            Regex("(?<!\\d)\\d{9}(?!\\d)").findAll(decoded).map { it.value }
        }
        .firstOrNull()
}

private class OmniPaymentCodeBridge(
    private val onCode: (String) -> Unit,
    private val onFailure: () -> Unit,
    private val onProcessing: () -> Unit
) {
    private val lastCode = AtomicReference<String?>(null)
    private val mainHandler = Handler(Looper.getMainLooper())

    @JavascriptInterface
    fun onUrlChanged(url: String) {
        val uri = runCatching { Uri.parse(url) }.getOrNull() ?: return
        val host = uri.host.orEmpty().lowercase()
        if ((host == "telkomsel.com" || host.endsWith(".telkomsel.com")) &&
            uri.path.orEmpty().contains("/success", ignoreCase = true)
        ) {
            mainHandler.post { onProcessing() }
            acceptUrl(url)
        }
    }

    fun acceptUrl(url: String): Boolean {
        val code = extractSmartServerOmniCode(url) ?: return false
        val digits = code.filter(Char::isDigit)
        if (digits.length == 9 && lastCode.getAndSet(digits) != digits) {
            mainHandler.post { onCode(digits) }
            return true
        }
        return false
    }

    fun reportFailure() {
        mainHandler.post { onFailure() }
    }
}

@SuppressLint("SetJavaScriptEnabled")
@Composable
fun OmniPascabayarScreen(
    onCodeDetected: (String) -> Unit,
    onCodeStatus: (String) -> Unit
) {
    var processing by remember { mutableStateOf(false) }
    val bridge = remember(onCodeDetected, onCodeStatus) {
        OmniPaymentCodeBridge(
            onCode = { code ->
                processing = false
                onCodeStatus("success")
                onCodeDetected(code)
            },
            onFailure = {
                processing = false
                onCodeStatus("failed")
            },
            onProcessing = { processing = true }
        )
    }

    Box(modifier = Modifier.fillMaxSize()) {
        AndroidView(
            modifier = Modifier.fillMaxSize(),
            factory = { viewContext ->
                WebView(viewContext).apply {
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
                    addJavascriptInterface(bridge, "NcPulsaBridge")
                    webViewClient = object : WebViewClient() {
                        private var handledUrl = ""

                        private fun inspectFinishUrl(url: String) {
                            val uri = Uri.parse(url)
                            val host = uri.host.orEmpty().lowercase()
                            if (host != "telkomsel.com" && !host.endsWith(".telkomsel.com")) return
                            if (!uri.path.orEmpty().contains("/success", ignoreCase = true)) return
                            processing = true
                            if (handledUrl != url) {
                                handledUrl = url
                                if (!bridge.acceptUrl(url)) {
                                    android.util.Log.w("NcPulsaOmni", "URL Omni success belum mengandung kode 9 digit.")
                                }
                            }
                        }

                        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                            val url = request.url.toString()
                            inspectFinishUrl(url)
                            val scheme = request.url.scheme.orEmpty().lowercase()
                            return scheme != "https" && scheme != "http"
                        }

                        override fun onPageStarted(view: WebView, url: String, favicon: android.graphics.Bitmap?) {
                            inspectFinishUrl(url)
                        }

                        override fun onPageFinished(view: WebView, url: String) {
                            inspectFinishUrl(url)
                            val host = Uri.parse(url).host.orEmpty().lowercase()
                            if (host != "telkomsel.com" && !host.endsWith(".telkomsel.com")) return
                            // Telkomsel Omni may change route with SPA history API without a full page load.
                            // Watch only URL transitions; no QR/OCR or continuous page scanning.
                            val routeWatcher = """
                                (function() {
                                  if (window.__ncOmniRouteWatcher) {
                                    try { window.NcPulsaBridge.onUrlChanged(location.href); } catch(e) {}
                                    return;
                                  }
                                  window.__ncOmniRouteWatcher = true;
                                  function report() {
                                    try { if (window.NcPulsaBridge) window.NcPulsaBridge.onUrlChanged(location.href); } catch(e) {}
                                  }
                                  ['pushState','replaceState'].forEach(function(name) {
                                    var original = history[name];
                                    history[name] = function() {
                                      var result = original.apply(this, arguments);
                                      report();
                                      return result;
                                    };
                                  });
                                  window.addEventListener('popstate', report);
                                  window.addEventListener('hashchange', report);
                                  report();
                                })();
                            """.trimIndent()
                            view.evaluateJavascript(routeWatcher, null)
                        }

                        override fun onReceivedError(
                            view: WebView,
                            request: WebResourceRequest,
                            error: android.webkit.WebResourceError
                        ) {
                            if (request.isForMainFrame) {
                                processing = false
                                bridge.reportFailure()
                            }
                        }
                    }
                    setBackgroundColor(AndroidColor.WHITE)
                    loadUrl(TELKOMSEL_OMNI_URL)
                }
            },
            update = { }
        )

        if (processing) {
            Box(
                modifier = Modifier.fillMaxSize().background(Color(0xFFF7FAFC)),
                contentAlignment = Alignment.Center
            ) {
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(16.dp)
                ) {
                    CircularProgressIndicator(color = Color(0xFF17A2B8), strokeWidth = 3.dp)
                    Text("Memproses pembayaran...", color = Color(0xFF17313A), fontSize = 16.sp)
                    Text(
                        "Mohon tunggu, kode pembayaran sedang disiapkan untuk Review Pembelian.",
                        color = Color(0xFF64748B),
                        fontSize = 12.sp
                    )
                }
            }
        }
    }
}
