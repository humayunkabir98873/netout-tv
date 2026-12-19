package dev.netout.tv

/** Everything that is specific to the wrapped site lives here. */
object Config {

    /** First page loaded on launch. */
    const val START_URL: String = BuildConfig.SITE_URL

    /** Primary host. Navigations here stay inside the app. */
    const val SITE_HOST: String = BuildConfig.SITE_HOST

    /**
     * Hosts the page legitimately pulls into iframes or sub-resources, which must
     * also render in-app rather than being bounced to an external browser.
     */
    val IN_APP_HOSTS: Set<String> = setOf(
        SITE_HOST,
        // The site's own player, embedded by /watch as #movie-player-iframe.
        "vidout.pages.dev",
        "www.youtube.com",
        "youtube.com",
        "youtube-nocookie.com",
        "www.youtube-nocookie.com",
        "image.tmdb.org",
        "db.hls.lol",
        "api.cinewave.qzz.io",
        "placehold.co",
        "cdnjs.cloudflare.com",
    )

    /**
     * The ONLY hosts this app will ever hand to another app.
     *
     * Everything else that is not in IN_APP_HOSTS is blocked outright. A user
     * gesture is not enough to justify leaving: Blink keeps user activation
     * alive for seconds after a click, so the ad redirect fired by the player
     * chain arrives flagged as gesture-driven and would otherwise launch the
     * TV's browser on a gambling page with the app pushed into the background.
     */
    val EXTERNAL_ALLOWED_HOSTS: Set<String> = setOf(
        "t.me",
        "telegram.me",
    )

    /** Schemes the page itself owns; never routed anywhere. */
    val PAGE_OWNED_SCHEMES: Set<String> = setOf(
        "about", "data", "blob", "javascript", "file",
    )

    /**
     * CSS width the page is laid out at. 1280 clears the site's own
     * `innerWidth >= 1000` desktop breakpoint and gives a readable
     * 10-foot layout on both 1080p and 4K panels.
     */
    const val TARGET_CSS_WIDTH: Int = 1280

    /**
     * The stock WebView user agent contains "; wv)" which some sites use to
     * degrade behaviour. This suffix replaces it and identifies the TV build.
     */
    const val UA_SUFFIX: String = "NetOutTV/1.0 (Android TV)"

    /** Milliseconds within which a second BACK press exits the app. */
    const val EXIT_WINDOW_MS: Long = 2500L
}
