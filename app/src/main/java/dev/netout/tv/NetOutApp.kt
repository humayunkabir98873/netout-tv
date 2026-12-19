package dev.netout.tv

import android.app.Application
import android.webkit.WebView

class NetOutApp : Application() {
    override fun onCreate() {
        super.onCreate()
        if (BuildConfig.DEBUG) {
            // Lets you attach chrome://inspect to a TV over adb while developing.
            WebView.setWebContentsDebuggingEnabled(true)
        }
    }
}
