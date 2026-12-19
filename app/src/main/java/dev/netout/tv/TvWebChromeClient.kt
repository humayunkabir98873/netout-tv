package dev.netout.tv

import android.os.Message
import android.view.View
import android.view.ViewGroup
import android.webkit.ConsoleMessage
import android.webkit.PermissionRequest
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout

/**
 * Handles the two things a TV shell needs from the chrome layer: a real
 * fullscreen surface for `<video>` / player iframes, and load progress.
 */
class TvWebChromeClient(
    private val activity: MainActivity,
    private val fullscreenContainer: FrameLayout,
    private val onProgress: (Int) -> Unit,
) : WebChromeClient() {

    private var customView: View? = null
    private var customViewCallback: CustomViewCallback? = null

    val isFullscreen: Boolean get() = customView != null

    override fun onProgressChanged(view: WebView, newProgress: Int) {
        onProgress(newProgress)
    }

    override fun onShowCustomView(view: View, callback: CustomViewCallback) {
        if (customView != null) {
            callback.onCustomViewHidden()
            return
        }
        customView = view
        customViewCallback = callback

        fullscreenContainer.addView(
            view,
            FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        )
        fullscreenContainer.visibility = View.VISIBLE
        fullscreenContainer.requestFocus()
        activity.goImmersive()
    }

    override fun onHideCustomView() {
        exitFullscreen()
    }

    fun exitFullscreen() {
        val view = customView ?: return
        fullscreenContainer.removeView(view)
        fullscreenContainer.visibility = View.GONE
        customView = null
        customViewCallback?.onCustomViewHidden()
        customViewCallback = null
        activity.goImmersive()
    }

    /**
     * Popups are disabled in WebSettings, so this should never fire. If a
     * WebView build calls it anyway, refuse: a new window here is an ad.
     */
    override fun onCreateWindow(
        view: WebView,
        isDialog: Boolean,
        isUserGesture: Boolean,
        resultMsg: Message
    ): Boolean = false

    /** The shell needs no camera or microphone; never hand them to the page. */
    override fun onPermissionRequest(request: PermissionRequest) {
        request.deny()
    }

    override fun onConsoleMessage(message: ConsoleMessage): Boolean {
        if (BuildConfig.DEBUG) {
            android.util.Log.d(
                "NetOutTV",
                "${message.message()} @${message.sourceId()}:${message.lineNumber()}"
            )
        }
        return true
    }
}
