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
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.remember
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.platform.LocalContext
import java.net.URI
import com.google.mlkit.vision.barcode.BarcodeScanner
import com.google.mlkit.vision.barcode.BarcodeScannerOptions
import com.google.mlkit.vision.barcode.BarcodeScanning
import com.google.mlkit.vision.barcode.common.Barcode
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import java.util.concurrent.atomic.AtomicBoolean

private const val TELKOMSEL_OMNI_URL = "https://www.telkomsel.com/shops/channel/o2o/"

/**
 * OCR is deliberately context-gated: it only accepts a 9-digit sequence found
 * immediately after a payment-code label, never an arbitrary number on screen.
 */
private fun findOmniPaymentCodeFromOcr(text: String): String? {
    val normalized = text.replace('\u00A0', ' ')
    val label = Regex(
        "(?i)(kode\\s*(?:pembayaran|bayar)|gunakan\\s*kode|payment\\s*(?:code|token))"
    ).find(normalized) ?: return null

    val start = (label.range.last + 1).coerceAtLeast(0)
    val end = (start + 450).coerceAtMost(normalized.length)
    if (start >= end) return null

    val nearbyText = normalized.substring(start, end)
    val candidate = Regex("(?<!\\d)(\\d(?:[\\s-]*\\d){8})(?!\\d)")
        .find(nearbyText)?.groupValues?.get(1)
        ?: return null

    return candidate.filter(Char::isDigit).takeIf { it.length == 9 }
}

private class OmniPaymentCodeBridge(
    private val onCode: (String) -> Unit,
    private val onFailure: () -> Unit
) {
    private val lastCode = java.util.concurrent.atomic.AtomicReference<String?>(null)
    private val failureReported = AtomicBoolean(false)
    private val mainHandler = Handler(Looper.getMainLooper())

    @JavascriptInterface
    fun onPaymentCode(value: String) {
        val digits = value.filter(Char::isDigit)
        if (digits.length == 9 && lastCode.getAndSet(digits) != digits) {
            failureReported.set(false)
            mainHandler.post { onCode(digits) }
        }
    }

    @JavascriptInterface
    fun onPaymentCodeFailed() {
        // Temporary page errors must not block a later valid payment code.
        if (failureReported.compareAndSet(false, true)) mainHandler.post { onFailure() }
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
    val bridge = remember(onCodeDetected, onCodeStatus) {
        OmniPaymentCodeBridge(
            onCode = { code ->
                onCodeStatus("success")
                onCodeDetected(code)
            },
            onFailure = {
                onCodeStatus("failed")
            }
        )
    }

    // QR is checked frequently; OCR runs as a slower fallback on every fourth frame.
    // Both ML Kit detectors work locally on-device and share the captured WebView frame.
    DisposableEffect(webViewForQr, bridge) {
        val webView = webViewForQr
        if (webView == null) {
            onDispose { }
        } else {
            val options = BarcodeScannerOptions.Builder()
                .setBarcodeFormats(Barcode.FORMAT_QR_CODE)
                .build()
            val scanner: BarcodeScanner = BarcodeScanning.getClient(options)
            val textRecognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
            val handler = Handler(Looper.getMainLooper())
            var busy = false
            var active = true
            var frameCount = 0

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
                            frameCount += 1
                            val runOcr = frameCount % 5 == 0
                            var pending = if (runOcr) 2 else 1

                            fun finishFrame() {
                                pending -= 1
                                if (pending == 0) {
                                    bitmap.recycle()
                                    busy = false
                                }
                            }

                            val inputImage = InputImage.fromBitmap(bitmap, 0)
                            scanner.process(inputImage)
                                .addOnSuccessListener { barcodes ->
                                    barcodes.asSequence().mapNotNull { it.rawValue }
                                        .mapNotNull { raw -> Regex("(?<!\\d)\\d{9}(?!\\d)").find(raw)?.value }
                                        .firstOrNull()?.let { bridge.onPaymentCode(it) }
                                }
                                .addOnCompleteListener { finishFrame() }

                            if (runOcr) {
                                textRecognizer.process(inputImage)
                                    .addOnSuccessListener { result ->
                                        findOmniPaymentCodeFromOcr(result.text)?.let { bridge.onPaymentCode(it) }
                                    }
                                    .addOnCompleteListener { finishFrame() }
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
                textRecognizer.close()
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

    // The parent screen already provides the Omni header. Keep the Telkomsel
    // WebView edge-to-edge below it so its phone-number field is not pushed down.
    AndroidView(
        modifier = Modifier.fillMaxSize(),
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
                        // Keep Telkomsel's HTTPS payment/CDN redirects inside this WebView.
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
                        if (request.isForMainFrame) bridge.failOnce()
                    }

                    override fun onPageFinished(view: WebView, url: String) {
                        val host = runCatching { URI(url).host.orEmpty().lowercase() }.getOrDefault("")
                        if (host != "telkomsel.com" && !host.endsWith(".telkomsel.com")) return
                        val detector = """
                            (function() {
                              if (window.__ncPulsaOmniWatcher) return;
                              window.__ncPulsaOmniWatcher = true;
                              var lastCode = '';
                              var labelPattern = /(?:kode\\s*(?:pembayaran|bayar)|gunakan\\s*kode|payment\\s*(?:code|token)|billing\\s*code)/i;
                              function emit(code) {
                                code = String(code || '').replace(/\\D/g, '');
                                if (code.length === 9 && code !== lastCode && window.NcPulsaBridge) {
                                  lastCode = code;
                                  window.NcPulsaBridge.onPaymentCode(code);
                                  return true;
                                }
                                return false;
                              }
                              function inspectText(text) {
                                if (!text || typeof text !== 'string') return false;
                                var at = text.search(labelPattern);
                                if (at < 0) return false;
                                var area = text.slice(Math.max(0, at - 80), Math.min(text.length, at + 700));
                                var m = area.match(/(?:^|\\D)(\\d{3})[\\s\\u00a0-]*(\\d{3})[\\s\\u00a0-]*(\\d{3})(?:\\D|$)/);
                                if (!m) m = area.match(/(?:^|\\D)(\\d{9})(?:\\D|$)/);
                                return m ? emit(m.length === 4 ? m[1] + m[2] + m[3] : m[1]) : false;
                              }
                              function inspectStructured(value, depth) {
                                if (depth > 5 || value == null) return false;
                                if (typeof value === 'string') return inspectText(value);
                                if (Array.isArray(value)) {
                                  for (var i = 0; i < value.length; i++) if (inspectStructured(value[i], depth + 1)) return true;
                                } else if (typeof value === 'object') {
                                  for (var key in value) {
                                    if (!Object.prototype.hasOwnProperty.call(value, key)) continue;
                                    var v = value[key];
                                    if (/(payment.?code|bill.?code|payment.?token|bill.?token|kode.?bayar|kode.?pembayaran|pay.?code)/i.test(key)) {
                                      var digits = String(v == null ? '' : v).replace(/\\D/g, '');
                                      if (digits.length === 9 && emit(digits)) return true;
                                    }
                                    if (inspectStructured(v, depth + 1)) return true;
                                  }
                                }
                                return false;
                              }
                              function scanRoot(root) {
                                try {
                                  var t = (root && root.body && root.body.innerText) || '';
                                  inspectText(t);
                                  if (root && root.querySelectorAll) {
                                    var nodes = root.querySelectorAll('[data-payment-code],[data-bill-code],[class*="payment"],[id*="payment"]');
                                    for (var i = 0; i < nodes.length; i++) {
                                      var n = nodes[i];
                                      inspectText((n.innerText || n.textContent || '') + ' ' +
                                        (n.getAttribute('data-payment-code') || '') + ' ' +
                                        (n.getAttribute('data-bill-code') || ''));
                                    }
                                  }
                                  if (/(kode pembayaran (?:tidak ditemukan|gagal dibuat)|gagal membuat kode pembayaran|tidak dapat membuat kode pembayaran)/i.test(t) && window.NcPulsaBridge) {
                                    window.NcPulsaBridge.onPaymentCodeFailed();
                                  }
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
                              window.__ncPulsaOmniTimer = window.setInterval(scan, 900);
                              try {
                                new MutationObserver(scan).observe(document.documentElement, {childList:true,subtree:true,characterData:true,attributes:true});
                              } catch(e) {}
                              document.addEventListener('click', function() {
                                [100, 350, 800, 1500].forEach(function(ms) { setTimeout(scan, ms); });
                              }, true);
                              window.addEventListener('popstate', scan);
                              window.addEventListener('hashchange', scan);
                              try {
                                var originalPushState = history.pushState;
                                history.pushState = function() {
                                  var result = originalPushState.apply(this, arguments);
                                  setTimeout(scan, 100);
                                  return result;
                                };
                              } catch(e) {}
                              // Watch page responses; only labeled payment-code data is accepted.
                              try {
                                if (window.fetch) {
                                  var originalFetch = window.fetch;
                                  window.fetch = function() {
                                    return originalFetch.apply(this, arguments).then(function(response) {
                                      try {
                                        response.clone().text().then(function(body) {
                                          if (!body) return;
                                          try { inspectStructured(JSON.parse(body), 0); } catch(e) { inspectText(body); }
                                        }).catch(function() {});
                                      } catch(e) {}
                                      return response;
                                    });
                                  };
                                }
                              } catch(e) {}
                              try {
                                var originalOpen = XMLHttpRequest.prototype.open;
                                XMLHttpRequest.prototype.open = function() {
                                  this.addEventListener('load', function() {
                                    try {
                                      var body = this.responseText || '';
                                      if (!body) return;
                                      try { inspectStructured(JSON.parse(body), 0); } catch(e) { inspectText(body); }
                                    } catch(e) {}
                                  });
                                  return originalOpen.apply(this, arguments);
                                };
                              } catch(e) {}
                            })();
                        """.trimIndent()
                        view.evaluateJavascript(detector, null)
                        // Keep focused form controls visible when Android opens the keyboard.
                        val keyboardFix = """
                            (function() {
                              if (window.__ncPulsaKeyboardFix) return;
                              window.__ncPulsaKeyboardFix = true;
                              try {
                                var style = document.createElement('style');
                                style.textContent = 'html,body{height:auto!important;min-height:100%!important;overflow-y:auto!important;-webkit-overflow-scrolling:touch!important}input,select,textarea,[contenteditable="true"]{scroll-margin-top:24px!important;scroll-margin-bottom:180px!important}';
                                (document.head || document.documentElement).appendChild(style);
                              } catch (e) {}
                              function keepFocusedFieldVisible() {
                                var el = document.activeElement;
                                if (!el) return;
                                var tag = (el.tagName || '').toLowerCase();
                                if (tag !== 'input' && tag !== 'textarea' && tag !== 'select' && !el.isContentEditable) return;
                                window.setTimeout(function() {
                                  try { el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' }); } catch (e) {}
                                }, 220);
                              }
                              document.addEventListener('focusin', keepFocusedFieldVisible, true);
                              window.addEventListener('resize', keepFocusedFieldVisible);
                              if (window.visualViewport) window.visualViewport.addEventListener('resize', keepFocusedFieldVisible);
                            })();
                        """.trimIndent()
                        view.evaluateJavascript(keyboardFix, null)
                    }
                }
                loadUrl(TELKOMSEL_OMNI_URL)
            }
        },
        update = { }
    )
}
