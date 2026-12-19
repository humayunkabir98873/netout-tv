package dev.netout.tv

import android.graphics.Bitmap
import android.net.Uri
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.webkit.WebViewFeature

/**
 * Keeps the site and its embedded players inside the shell, pushes anything
 * else out to the system, and injects the TV navigation layer on every
 * document when document-start injection is not available.
 */
class TvWebViewClient(
    private val activity: MainActivity,
    private val injectedScript: String,
    private val onPageReady: () -> Unit,
) : WebViewClient() {

    private val hasDocumentStart =
        WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)

    override fun shouldOverrideUrlLoading(
        view: WebView,
        request: WebResourceRequest
    ): Boolean = route(request.url, request.isForMainFrame, request.hasGesture())

    /**
     * Decides what may leave the shell. The default is: nothing.
     *
     * The streaming chain injects redirect advertising. Handing unrecognised
     * hosts to the system turned those redirects into "launch the TV's browser
     * on a gambling site", with this app pushed to the background and no way
     * back using a remote. Requiring a user gesture did not help: Blink keeps
     * user activation alive for seconds after a click, so a redirect fired
     * shortly after the viewer pressed Play still counts as gesture-driven.
     *
     * Only an explicit, short list of outbound hosts may start another app.
     */
    private fun route(uri: Uri, isMainFrame: Boolean, hasGesture: Boolean): Boolean {
        val scheme = uri.scheme?.lowercase().orEmpty()
        if (scheme in Config.PAGE_OWNED_SCHEMES) return false

        val host = uri.host?.lowercase().orEmpty()
        if ((scheme == "http" || scheme == "https") &&
            Config.IN_APP_HOSTS.any { host == it || host.endsWith(".$it") }
        ) {
            return false
        }

        val outboundAllowed =
            Config.EXTERNAL_ALLOWED_HOSTS.any { host == it || host.endsWith(".$it") }
        if (isMainFrame && hasGesture && outboundAllowed) {
            activity.openExternally(uri)
            return true
        }

        logBlocked(uri, if (isMainFrame) "not an allowed destination" else "sub-frame navigation")
        return true
    }

    private fun logBlocked(uri: Uri, why: String) {
        if (BuildConfig.DEBUG) {
            android.util.Log.i("NetOutTV", "blocked ($why): ${uri.host}${uri.path}")
        }
    }

    override fun onPageStarted(view: WebView, url: String, favicon: Bitmap?) {
        super.onPageStarted(view, url, favicon)
        if (!hasDocumentStart) inject(view)
    }

    override fun onPageFinished(view: WebView, url: String) {
        super.onPageFinished(view, url)
        // Idempotent: tv.js bails out if it already installed itself on this document.
        inject(view)
        onPageReady()
    }

    private fun inject(view: WebView) {
        view.evaluateJavascript(injectedScript, null)
    }

    override fun onReceivedError(
        view: WebView,
        request: WebResourceRequest,
        error: WebResourceError
    ) {
        super.onReceivedError(view, request, error)
        if (!request.isForMainFrame) return
        view.loadUrl("file:///android_asset/error.html")
    }

    override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail?): Boolean {
        // The renderer died (usually OOM in a player). Rebuilding beats a blank screen.
        activity.reloadSite()
        return true
    }
}
