package id.ncpulsa.member

import android.annotation.SuppressLint
import android.content.ClipboardManager
import android.content.Context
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
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.Alignment
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.viewinterop.AndroidView

private const val TELKOMSEL_OMNI_URL = "https://www.telkomsel.com/shops/channel/o2o/"

/**
 * Omni code capture:
 * - arm capture only after Telkomsel's /success route is reached
 * - observe WebView copy events and Android clipboard changes
 * - never debit balance here; the code is only forwarded to Review Pembelian
 */
private class OmniPaymentCodeBridge(
    private val onCode: (String, (Boolean) -> Unit) -> Unit,
    private val onFailure: () -> Unit,
    private val onProcessingChanged: (Boolean) -> Unit,
    private val onVerificationFailed: () -> Unit,
    private val onReviewOpened: () -> Unit
) {
    private var lastCode: String? = null
    @Volatile private var awaitingCode = false
    // Permanently stop Omni detection once Review Pembayaran takes over.
    @Volatile private var captureCompleted = false
    @Volatile private var attachedWebView: WebView? = null
    private val mainHandler = Handler(Looper.getMainLooper())
    private val captureTimeout = Runnable {
        if (awaitingCode) {
            awaitingCode = false
            reportFailure()
        }
    }

    private fun showProcessing() {
        mainHandler.post {
            onProcessingChanged(true)
            mainHandler.removeCallbacks(captureTimeout)
            mainHandler.postDelayed(captureTimeout, 15_000L)
        }
    }

    fun attachWebView(view: WebView) {
        attachedWebView = view
    }

    fun detachWebView(view: WebView) {
        if (attachedWebView !== view) return
        attachedWebView = null
        awaitingCode = false
        captureCompleted = true
        mainHandler.removeCallbacks(captureTimeout)
    }

    @JavascriptInterface
    fun onUrlChanged(url: String) {
        if (captureCompleted) return
        val reportedUri = runCatching { Uri.parse(url) }.getOrNull() ?: return
        val currentUrl = attachedWebView?.url ?: return
        val currentUri = runCatching { Uri.parse(currentUrl) }.getOrNull() ?: return

        // addJavascriptInterface is visible to frames, so never trust a URL supplied
        // by JavaScript alone. Match it against the actual top-level WebView URL.
        if (reportedUri.host != currentUri.host || reportedUri.path != currentUri.path) return

        val host = currentUri.host.orEmpty().lowercase()
        if ((host == "telkomsel.com" || host.endsWith(".telkomsel.com")) &&
            Regex("""/shops/channel/o2o/\d+/success(?:[?#]|$)""", RegexOption.IGNORE_CASE)
                .containsMatchIn(currentUri.path.orEmpty() + (currentUri.query?.let { "?$it" } ?: ""))
        ) {
            awaitingCode = true
            // Handles Angular history.pushState/replaceState navigation where
            // WebViewClient page callbacks may not fire.
            onTrustedSuccessUrl(currentUrl)
        }
    }

    /**
     * Called only by the native WebViewClient after observing the top-level URL.
     * Telkomsel places the 9-digit Omni payment code in the success URL path:
     * /shops/channel/o2o/{paymentCode}/success
     */
    fun onTrustedSuccessUrl(url: String) {
        if (captureCompleted) return
        val uri = runCatching { Uri.parse(url) }.getOrNull() ?: return
        val host = uri.host.orEmpty().lowercase()
        if (host != "www.telkomsel.com" && host != "telkomsel.com") return

        val paymentCode = Regex(
            """^/shops/channel/o2o/(\d{9})/success/?$""",
            RegexOption.IGNORE_CASE
        ).matchEntire(uri.path.orEmpty())?.groupValues?.getOrNull(1) ?: return

        awaitingCode = true
        showProcessing()
        acceptCandidate(paymentCode)
    }

    @JavascriptInterface
    fun onPaymentCode(raw: String) {
        acceptCandidate(raw)
    }

    @JavascriptInterface
    fun onCopyText(raw: String) {
        acceptCandidate(raw)
    }

    fun onClipboardChanged(raw: String) {
        acceptCandidate(raw)
    }

    private fun acceptCandidate(raw: String) {
        if (!awaitingCode || captureCompleted) return
        val match = Regex("""(?<!\d)(\d{3}[\s -]*\d{3}[\s -]*\d{3})(?!\d)""")
            .find(raw) ?: return
        val digits = match.value.filter(Char::isDigit)
        if (digits.length != 9 || digits == lastCode) return
        lastCode = digits
        awaitingCode = false
        captureCompleted = true
        // Stop the in-page watcher as soon as the review flow takes over.
        attachedWebView?.post {
            attachedWebView?.evaluateJavascript("window.__ncOmniCaptureCompleted = true;", null)
        }
        mainHandler.removeCallbacks(captureTimeout)
        android.util.Log.d("NcPulsaOmni", "Payment code captured (9 digits)")
        // Keep the secure processing cover visible long enough to be rendered
        // before handing the captured code to the Review screen.
        mainHandler.postDelayed({
            onCode(digits) { reviewOpened ->
                mainHandler.post {
                    if (reviewOpened) {
                        // The review screen is ready: remove the Telkomsel WebView
                        // from composition so it cannot remain visible behind the review.
                        onReviewOpened()
                        onProcessingChanged(false)
                    } else {
                        onVerificationFailed()
                    }
                }
            }
        }, 650L)
    }

    fun retryCapture() {
        mainHandler.post {
            lastCode = null
            captureCompleted = false
            awaitingCode = true
            onProcessingChanged(true)
            mainHandler.removeCallbacks(captureTimeout)
            mainHandler.postDelayed(captureTimeout, 15_000L)
            attachedWebView?.evaluateJavascript(
                "window.__ncOmniCaptureCompleted = false; if (window.__ncOmniRetryCapture) window.__ncOmniRetryCapture();",
                null
            )
            // If the trusted URL itself contains the code, re-read it immediately.
            attachedWebView?.url?.let(::onTrustedSuccessUrl)
        }
    }

    fun reportFailure() {
        awaitingCode = false
        mainHandler.removeCallbacks(captureTimeout)
        mainHandler.post {
            onProcessingChanged(true)
            onFailure()
        }
    }
}

@SuppressLint("SetJavaScriptEnabled", "JavascriptInterface")
@Composable
fun OmniPascabayarScreen(
    onCodeDetected: (String, (Boolean) -> Unit) -> Unit,
    onCodeStatus: (String) -> Unit
) {
    val context = LocalContext.current
    var isProcessing by remember { mutableStateOf(false) }
    var verificationFailed by remember { mutableStateOf(false) }
    var webViewClosed by remember { mutableStateOf(false) }
    val bridge = remember(onCodeDetected, onCodeStatus) {
        OmniPaymentCodeBridge(
            onCode = { code, onReviewOpened ->
                verificationFailed = false
                onCodeStatus("success")
                onCodeDetected(code, onReviewOpened)
            },
            onFailure = {
                onCodeStatus("failed")
                verificationFailed = true
                isProcessing = true
            },
            onProcessingChanged = { processing -> isProcessing = processing },
            onVerificationFailed = { verificationFailed = true; isProcessing = true },
            onReviewOpened = { webViewClosed = true }
        )
    }

    DisposableEffect(context, bridge) {
        val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
        val listener = ClipboardManager.OnPrimaryClipChangedListener {
            val text = runCatching {
                val clip = clipboard.primaryClip
                if (clip != null && clip.itemCount > 0) {
                    clip.getItemAt(0).coerceToText(context)?.toString().orEmpty()
                } else ""
            }.getOrDefault("")
            if (text.isNotBlank()) bridge.onClipboardChanged(text)
        }
        clipboard.addPrimaryClipChangedListener(listener)
        onDispose { clipboard.removePrimaryClipChangedListener(listener) }
    }

    Box(modifier = Modifier.fillMaxSize()) {
        if (!webViewClosed) {
            AndroidView(
            modifier = Modifier.fillMaxSize().imePadding(),
            factory = { viewContext ->
                WebView(viewContext).apply {
                    // Keep the embedded Telkomsel form above the Android keyboard.
                    // The Activity uses edge-to-edge; imePadding resizes this viewport
                    // when a customer focuses the phone/customer-number input.
                    isFocusable = true
                    isFocusableInTouchMode = true
                    bridge.attachWebView(this)
                    settings.javaScriptEnabled = true
                    settings.domStorageEnabled = true
                    settings.javaScriptCanOpenWindowsAutomatically = false
                    settings.setSupportMultipleWindows(false)
                    // The Telkomsel Omni page must never load cleartext HTTP content.
                    settings.mixedContentMode = android.webkit.WebSettings.MIXED_CONTENT_NEVER_ALLOW
                    settings.allowFileAccess = false
                    settings.allowContentAccess = false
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
                            bridge.onUrlChanged(url)
                            bridge.onTrustedSuccessUrl(url)
                            if (handledUrl != url) {
                                handledUrl = url
                                android.util.Log.d("NcPulsaOmni", "Omni success URL detected")
                            }
                        }

                        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                            val url = request.url.toString()
                            inspectFinishUrl(url)
                            val scheme = request.url.scheme.orEmpty().lowercase()
                            // Only HTTPS navigation is allowed inside the payment WebView.
                            return scheme != "https"
                        }

                        override fun onPageStarted(view: WebView, url: String, favicon: android.graphics.Bitmap?) {
                            inspectFinishUrl(url)
                        }

                        // Telkomsel Omni is a single-page app. A success URL can be
                        // installed with history.pushState/replaceState without a full
                        // navigation, so WebViewClient page callbacks alone are not enough.
                        // Android reports same-document history changes here; inspect the
                        // native top-level URL directly instead of relying on JS bridge timing.
                        override fun doUpdateVisitedHistory(view: WebView, url: String, isReload: Boolean) {
                            super.doUpdateVisitedHistory(view, url, isReload)
                            inspectFinishUrl(url)
                        }

                        override fun onPageFinished(view: WebView, url: String) {
                            inspectFinishUrl(url)
                            val host = Uri.parse(url).host.orEmpty().lowercase()
                            if (host != "telkomsel.com" && !host.endsWith(".telkomsel.com")) return
                            // Observe the exact copy action used by the Omni payment-code screen.
                            // The native ClipboardManager listener below is the fallback for WebView clipboard writes.
                            val routeWatcher = """
                                (function() {
                                  if (window.__ncOmniWatcherInstalled) return;
                                  window.__ncOmniWatcherInstalled = true;
                                  var copyAttempted = false;
                                  function isSuccess() {
                                    if (window.__ncOmniCaptureCompleted) return false;
                                    return /\\/shops\\/channel\\/o2o\\/\\d+\\/success(?:[?#]|$)/i.test(location.href);
                                  }
                                  function send(text) {
                                    if (!text || !isSuccess() || !window.NcPulsaBridge) return;
                                    if (retryTimer) { clearInterval(retryTimer); retryTimer = null; }
                                    if (scanTimer) { clearTimeout(scanTimer); scanTimer = null; }
                                    if (observer) observer.disconnect();
                                    try { window.NcPulsaBridge.onCopyText(String(text)); } catch(e) {}
                                  }
                                  document.addEventListener('copy', function(event) {
                                    try {
                                      var copied = event.clipboardData && event.clipboardData.getData('text/plain');
                                      if (copied) send(copied);
                                    } catch(e) {}
                                  }, true);
                                  try {
                                    if (navigator.clipboard && navigator.clipboard.writeText) {
                                      var originalWriteText = navigator.clipboard.writeText.bind(navigator.clipboard);
                                      navigator.clipboard.writeText = function(text) {
                                        send(text);
                                        return originalWriteText(text);
                                      };
                                    }
                                  } catch(e) {}
                                  var retryTimer = null;
                                  var scanTimer = null;
                                  var observer = null;
                                  function scheduleScan() {
                                    if (scanTimer || window.__ncOmniCaptureCompleted) return;
                                    scanTimer = setTimeout(function() {
                                      scanTimer = null;
                                      scanPaymentText();
                                    }, 220);
                                  }
                                  function scanPaymentText() {
                                    if (window.__ncOmniCaptureCompleted) return;
                                    if (!isSuccess() || !document.body) return;
                                    var bodyText = document.body.innerText || '';
                                    var patterns = [
                                      /(?:kode(?:\\s+pembayaran)?|kode\\s+bayar|payment\\s*code|payment\\s+number)[^\\d]{0,80}(\\d{3}[\\s\\u00a0-]*\\d{3}[\\s\\u00a0-]*\\d{3})/i,
                                      /(\\d{3}[\\s\\u00a0-]*\\d{3}[\\s\\u00a0-]*\\d{3})[^\\d]{0,80}(?:salin|copy)/i
                                    ];
                                    for (var p = 0; p < patterns.length; p++) {
                                      var match = bodyText.match(patterns[p]);
                                      if (match && match[1]) { send(match[1]); return; }
                                    }
                                    var buttons = document.querySelectorAll('button,[role="button"],input[type="button"]');
                                    for (var i = 0; i < buttons.length; i++) {
                                      var label = ((buttons[i].innerText || buttons[i].textContent || buttons[i].value || '') + '').trim();
                                      if (/^(salin|copy)$/i.test(label) && buttons[i].parentElement) {
                                        var nearby = buttons[i].parentElement.innerText.match(/\\d{3}[\\s\\u00a0-]*\\d{3}[\\s\\u00a0-]*\\d{3}/);
                                        if (nearby) { send(nearby[0]); return; }
                                      }
                                    }
                                  }
                                  function copyLabel(node) {
                                    return [
                                      node.innerText, node.textContent, node.value,
                                      node.getAttribute && node.getAttribute('aria-label'),
                                      node.getAttribute && node.getAttribute('title'),
                                      node.getAttribute && node.getAttribute('data-testid')
                                    ].filter(Boolean).join(' ').trim();
                                  }
                                  function tryCopyButton() {
                                    if (window.__ncOmniCaptureCompleted) return false;
                                    if (!isSuccess()) return false;
                                    scanPaymentText();
                                    if (copyAttempted) return true;
                                    var nodes = document.querySelectorAll(
                                      'button,[role="button"],input[type="button"],a,[aria-label],[title]'
                                    );
                                    for (var i = 0; i < nodes.length; i++) {
                                      var node = nodes[i];
                                      var label = copyLabel(node);
                                      if (!/(^|\\b)(salin|copy)(\\b|$)/i.test(label)) continue;
                                      if (node.disabled || node.getAttribute('aria-disabled') === 'true') continue;
                                      var rect = node.getBoundingClientRect();
                                      if (rect.width <= 0 || rect.height <= 0) continue;
                                      // Search the button and nearby containers for the displayed 9-digit code first.
                                      var parent = node;
                                      for (var depth = 0; depth < 4 && parent; depth++, parent = parent.parentElement) {
                                        var nearbyText = (parent.innerText || parent.textContent || '');
                                        var nearbyCode = nearbyText.match(/(?:^|\\D)(\\d{3}[\\s\\u00a0-]*\\d{3}[\\s\\u00a0-]*\\d{3})(?!\\d)/);
                                        if (nearbyCode) { send(nearbyCode[1]); break; }
                                      }
                                      copyAttempted = true;
                                      try {
                                        node.click();
                                      } catch(e) {}
                                      return true;
                                    }
                                    return false;
                                  }
                                  function routeChanged() {
                                    if (window.__ncOmniCaptureCompleted) return;
                                    if (!isSuccess()) return;
                                    try { window.NcPulsaBridge.onUrlChanged(location.href); } catch(e) {}
                                    if (!copyAttempted) {
                                      var attempts = 0;
                                      if (retryTimer) clearInterval(retryTimer);
                                      retryTimer = setInterval(function() {
                                        attempts++;
                                        var clicked = tryCopyButton();
                                        if (clicked || attempts >= 24 || window.__ncOmniCaptureCompleted) {
                                          clearInterval(retryTimer);
                                          retryTimer = null;
                                        }
                                      }, 450);
                                    }
                                  }
                                  window.__ncOmniRetryCapture = function() {
                                    copyAttempted = false;
                                    if (observer && document.documentElement) {
                                      try { observer.observe(document.documentElement, {childList:true,subtree:true,characterData:true}); } catch(e) {}
                                    }
                                    scheduleScan();
                                    routeChanged();
                                  };
                                  ['pushState','replaceState'].forEach(function(name) {
                                    var original = history[name];
                                    history[name] = function() {
                                      var result = original.apply(this, arguments);
                                      routeChanged();
                                      return result;
                                    };
                                  });
                                  window.addEventListener('popstate', routeChanged);
                                  window.addEventListener('hashchange', routeChanged);
                                  try {
                                    observer = new MutationObserver(function() {
                                      if (isSuccess()) scheduleScan();
                                    });
                                    observer.observe(document.documentElement, {childList:true,subtree:true,characterData:true});
                                  } catch(e) {}
                                  routeChanged();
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
                                bridge.reportFailure()
                            }
                        }
                    }
                    setBackgroundColor(AndroidColor.WHITE)
                    loadUrl(TELKOMSEL_OMNI_URL)
                }
            },
            update = { },
            onRelease = { view ->
                // Explicitly release the embedded browser when the Omni screen
                // leaves composition so its renderer and page resources do not
                // linger while the member navigates elsewhere.
                bridge.detachWebView(view)
                view.stopLoading()
                view.webChromeClient = null
                view.webViewClient = WebViewClient()
                view.removeJavascriptInterface("NcPulsaBridge")
                view.loadUrl("about:blank")
                view.clearHistory()
                view.removeAllViews()
                view.destroy()
            }
            )
        }

        // Keep the Telkomsel page covered while the code is verified.
        if (isProcessing) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(Color(0xFFF1F8FA)),
                contentAlignment = Alignment.Center
            ) {
                Surface(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 26.dp),
                    shape = RoundedCornerShape(22.dp),
                    color = Color.White,
                    shadowElevation = 8.dp
                ) {
                    Column(
                        modifier = Modifier.padding(horizontal = 26.dp, vertical = 30.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.Center
                    ) {
                        if (!verificationFailed) {
                            CircularProgressIndicator(
                                modifier = Modifier.size(44.dp),
                                color = Color(0xFF17A2B8),
                                strokeWidth = 3.5.dp
                            )
                        } else {
                            Text(
                                text = "!",
                                color = Color.White,
                                style = androidx.compose.material3.MaterialTheme.typography.titleLarge,
                                modifier = Modifier
                                    .background(Color(0xFFB42318), RoundedCornerShape(50))
                                    .padding(horizontal = 15.dp, vertical = 7.dp)
                            )
                        }
                        Spacer(modifier = Modifier.height(20.dp))
                        Text(
                            text = if (verificationFailed) "Verifikasi belum berhasil" else "Menyiapkan rincian pembelian",
                            color = Color(0xFF153B45),
                            style = androidx.compose.material3.MaterialTheme.typography.titleMedium,
                            fontWeight = androidx.compose.ui.text.font.FontWeight.Bold,
                            textAlign = androidx.compose.ui.text.style.TextAlign.Center
                        )
                        Spacer(modifier = Modifier.height(9.dp))
                        Text(
                            text = if (verificationFailed) {
                                "Kode pembayaran belum dapat diverifikasi. Silakan coba tangkap ulang kode dari halaman Telkomsel."
                            } else {
                                "Kode berhasil dibaca. Mohon tunggu, kami sedang memeriksa tagihan Anda."
                            },
                            color = Color(0xFF64748B),
                            style = androidx.compose.material3.MaterialTheme.typography.bodyMedium,
                            textAlign = androidx.compose.ui.text.style.TextAlign.Center,
                            lineHeight = 21.sp
                        )
                        if (verificationFailed) {
                            Spacer(modifier = Modifier.height(18.dp))
                            Button(
                                onClick = {
                                    verificationFailed = false
                                    bridge.retryCapture()
                                },
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Text("Coba Lagi")
                            }
                        }
                    }
                }
            }
        }
    }
}