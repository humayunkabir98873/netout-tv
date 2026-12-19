package dev.netout.tv

import android.annotation.SuppressLint
import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.view.KeyEvent
import android.view.View
import android.view.Gravity
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.CookieManager
import android.webkit.WebView
import android.widget.FrameLayout
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.core.view.WindowCompat
import androidx.core.view.doOnLayout
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import dev.netout.tv.databinding.ActivityMainBinding

class MainActivity : AppCompatActivity() {

    private lateinit var binding: ActivityMainBinding
    private lateinit var webView: WebView
    private lateinit var chromeClient: TvWebChromeClient

    private var lastBackPressAt = 0L
    private var contentReady = false

    override fun onCreate(savedInstanceState: Bundle?) {
        val splash = installSplashScreen()
        super.onCreate(savedInstanceState)

        binding = ActivityMainBinding.inflate(layoutInflater)
        setContentView(binding.root)

        // Hold the splash until the page has actually painted something.
        splash.setKeepOnScreenCondition { !contentReady }

        goImmersive()
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

        webView = createWebView()
        binding.webHost.addView(
            webView,
            FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        )
        applyTenFootViewport()

        installBackHandling()

        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState)
        } else {
            webView.loadUrl(Config.START_URL)
        }
    }

    /**
     * Gives the page a resolution-independent CSS canvas.
     *
     * A WebView's CSS width is `widthInPixels / displayDensity`. A 720p TV at
     * 213dpi therefore reports 961 CSS px, which falls under the site's own
     * `innerWidth >= 1000` desktop breakpoint, so it renders its compact phone
     * layout. The site ships three <meta name="viewport"> tags, so overriding
     * them from JavaScript does not help.
     *
     * Instead the WebView is laid out larger than the panel, in device pixels,
     * and then uniformly scaled down by the compositor. The page measures the
     * larger size while the viewer sees it fit the screen exactly.
     *
     * Panels that are already wide enough (1080p and 4K at typical densities)
     * are left untouched, so they keep rendering at native resolution.
     */
    private fun applyTenFootViewport() {
        val host = binding.webHost
        host.doOnLayout {
            val hostW = host.width
            val hostH = host.height
            if (hostW <= 0 || hostH <= 0) return@doOnLayout

            val density = resources.displayMetrics.density
            val nativeCssWidth = hostW / density

            if (nativeCssWidth >= Config.TARGET_CSS_WIDTH) {
                // Already a wide enough canvas: never upscale, it only costs sharpness.
                webView.scaleX = 1f
                webView.scaleY = 1f
                return@doOnLayout
            }

            val desiredW = (Config.TARGET_CSS_WIDTH * density).toInt()
            val scale = hostW.toFloat() / desiredW.toFloat()
            val desiredH = (hostH / scale).toInt()

            val lp = webView.layoutParams as FrameLayout.LayoutParams
            if (lp.width == desiredW && lp.height == desiredH) return@doOnLayout
            lp.width = desiredW
            lp.height = desiredH
            lp.gravity = Gravity.TOP or Gravity.START
            webView.layoutParams = lp

            webView.pivotX = 0f
            webView.pivotY = 0f
            webView.scaleX = scale
            webView.scaleY = scale
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun createWebView(): WebView {
        val wv = WebView(this)

        wv.settings.apply {
            javaScriptEnabled = true
            javaScriptCanOpenWindowsAutomatically = false
            domStorageEnabled = true
            loadsImagesAutomatically = true

            // Trailers and embedded players must be able to start on their own;
            // a TV remote has no "tap to play" gesture.
            mediaPlaybackRequiresUserGesture = false

            // Lay the page out wide, then let the WebView scale it to the panel.
            // Combined with the viewport override in tv.js this yields a stable
            // 1280 CSS-pixel canvas on 1080p and 4K alike.
            useWideViewPort = true
            loadWithOverviewMode = true

            builtInZoomControls = false
            displayZoomControls = false
            setSupportZoom(false)

            // No popups. window.open() is how the player's ad layer tries to
            // escape; with multiple windows off, a target="_blank" link loads
            // in this WebView instead and goes through the normal routing.
            setSupportMultipleWindows(false)

            mixedContentMode = android.webkit.WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
            cacheMode = android.webkit.WebSettings.LOAD_DEFAULT

            userAgentString = buildUserAgent(userAgentString)
        }

        wv.isFocusable = true
        wv.isFocusableInTouchMode = true
        wv.setBackgroundColor(android.graphics.Color.parseColor("#0B0B0F"))
        wv.overScrollMode = View.OVER_SCROLL_NEVER
        wv.isVerticalScrollBarEnabled = false
        wv.isHorizontalScrollBarEnabled = false

        CookieManager.getInstance().setAcceptCookie(true)
        CookieManager.getInstance().setAcceptThirdPartyCookies(wv, true)

        val tvScript = assets.open("tv.js").bufferedReader().use { it.readText() }

        chromeClient = TvWebChromeClient(
            activity = this,
            fullscreenContainer = binding.fullscreenContainer,
            onProgress = { progress ->
                binding.progress.visibility = if (progress >= 100) View.GONE else View.VISIBLE
                if (progress >= 60) markContentReady()
            }
        )
        wv.webChromeClient = chromeClient
        wv.webViewClient = TvWebViewClient(
            activity = this,
            injectedScript = tvScript,
            onPageReady = { markContentReady() }
        )

        // Preferred path: the script runs before any page script, so the viewport
        // and media-query shims are in place before the site measures the window.
        if (WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            runCatching {
                WebViewCompat.addDocumentStartJavaScript(
                    wv,
                    tvScript,
                    setOf("https://${Config.SITE_HOST}")
                )
            }
        }

        return wv
    }

    /** Strips the "; wv" WebView marker and tags the build as a TV client. */
    private fun buildUserAgent(default: String?): String {
        val base = (default ?: "Mozilla/5.0 (Linux; Android ${Build.VERSION.RELEASE})")
            .replace("; wv)", ")")
            .replace(" wv)", ")")
        return "$base ${Config.UA_SUFFIX}"
    }

    private fun markContentReady() {
        if (!contentReady) {
            contentReady = true
            binding.progress.visibility = View.GONE
        }
    }

    // ---------------------------------------------------------------- back key

    private fun installBackHandling() {
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                // 1. A fullscreen <video> always swallows BACK first.
                if (chromeClient.isFullscreen) {
                    chromeClient.exitFullscreen()
                    return
                }
                // 2. Give the page a chance (close a modal, leave the player page).
                webView.evaluateJavascript(
                    "(function(){try{return window.NetOutTV&&NetOutTV.handleBack()?'1':'0'}catch(e){return '0'}})()"
                ) { result ->
                    if (result?.contains("1") == true) return@evaluateJavascript
                    // 3. Normal history.
                    if (webView.canGoBack()) {
                        webView.goBack()
                        return@evaluateJavascript
                    }
                    // 4. Double press to leave the app.
                    val now = System.currentTimeMillis()
                    if (now - lastBackPressAt < Config.EXIT_WINDOW_MS) {
                        finish()
                    } else {
                        lastBackPressAt = now
                        Toast.makeText(
                            this@MainActivity,
                            R.string.exit_hint,
                            Toast.LENGTH_SHORT
                        ).show()
                    }
                }
            }
        })
    }

    /** Media remote keys are routed to whatever the page is currently playing. */
    override fun onKeyDown(keyCode: Int, event: KeyEvent): Boolean {
        val js = when (keyCode) {
            KeyEvent.KEYCODE_MEDIA_PLAY -> "NetOutTV.media('play')"
            KeyEvent.KEYCODE_MEDIA_PAUSE -> "NetOutTV.media('pause')"
            KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE, KeyEvent.KEYCODE_HEADSETHOOK ->
                "NetOutTV.media('toggle')"
            KeyEvent.KEYCODE_MEDIA_FAST_FORWARD -> "NetOutTV.media('ff')"
            KeyEvent.KEYCODE_MEDIA_REWIND -> "NetOutTV.media('rw')"
            KeyEvent.KEYCODE_MEDIA_STOP -> "NetOutTV.media('stop')"
            else -> null
        }
        if (js != null) {
            webView.evaluateJavascript("try{$js}catch(e){}", null)
            return true
        }
        return super.onKeyDown(keyCode, event)
    }

    // ------------------------------------------------------------- navigation

    /** Opens a link that does not belong in the shell, if anything can handle it. */
    fun openExternally(uri: Uri) {
        try {
            startActivity(Intent(Intent.ACTION_VIEW, uri).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        } catch (_: ActivityNotFoundException) {
            Toast.makeText(this, uri.toString(), Toast.LENGTH_LONG).show()
        }
    }

    fun reloadSite() {
        contentReady = false
        webView.loadUrl(Config.START_URL)
    }

    // ------------------------------------------------------------- system ui

    fun goImmersive() {
        WindowCompat.setDecorFitsSystemWindows(window, false)
        WindowInsetsControllerCompat(window, window.decorView).apply {
            hide(WindowInsetsCompat.Type.systemBars())
            systemBarsBehavior =
                WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        }
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) goImmersive()
    }

    // -------------------------------------------------------------- lifecycle

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        webView.saveState(outState)
    }

    override fun onPause() {
        webView.onPause()
        webView.pauseTimers()
        super.onPause()
    }

    override fun onResume() {
        super.onResume()
        webView.resumeTimers()
        webView.onResume()
        goImmersive()
        applyTenFootViewport()
    }

    override fun onDestroy() {
        binding.webHost.removeAllViews()
        webView.stopLoading()
        webView.destroy()
        super.onDestroy()
    }
}
