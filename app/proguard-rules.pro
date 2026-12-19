# WebView callbacks the framework invokes reflectively.
-keepattributes JavascriptInterface
-keepattributes *Annotation*
-keepclassmembers class * extends android.webkit.WebChromeClient {
    public void *(android.webkit.WebView, java.lang.String);
}
