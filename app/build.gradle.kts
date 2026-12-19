import java.io.File
import java.io.FileInputStream
import java.util.Properties

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
}

// Release signing is driven by keystore.properties in the project root, which
// is gitignored along with the .jks itself. When it is absent the project still
// configures and builds; only `assembleRelease` output is left unsigned.
val keystorePropertiesFile = rootProject.file("keystore.properties")
val keystoreProperties = Properties().apply {
    if (keystorePropertiesFile.exists()) {
        FileInputStream(keystorePropertiesFile).use { load(it) }
    }
}
val hasReleaseKey = keystorePropertiesFile.exists()

android {
    namespace = "dev.netout.tv"
    compileSdk = 35

    defaultConfig {
        applicationId = "dev.netout.tv"
        // Android 11 (API 30) and later, as required.
        minSdk = 30
        targetSdk = 35
        versionCode = 1
        versionName = "1.0.0"

        // The site this shell wraps. Change here to re-point the app.
        buildConfigField("String", "SITE_URL", "\"https://netout.pages.dev/home?from=tv\"")
        buildConfigField("String", "SITE_HOST", "\"netout.pages.dev\"")
    }

    signingConfigs {
        if (hasReleaseKey) {
            create("release") {
                storeFile = rootProject.file(keystoreProperties.getProperty("storeFile"))
                storePassword = keystoreProperties.getProperty("storePassword")
                keyAlias = keystoreProperties.getProperty("keyAlias")
                keyPassword = keystoreProperties.getProperty("keyPassword")

                // AGP picks the schemes that minSdk actually requires. At
                // minSdk 30 that is v3 alone; v1/v2 are redundant there and
                // are dropped from the output even when enabled here.
                enableV2Signing = true
                enableV3Signing = true
            }
        }
    }

    buildTypes {
        debug {
            applicationIdSuffix = ".debug"
            isMinifyEnabled = false
        }
        release {
            if (hasReleaseKey) {
                signingConfig = signingConfigs.getByName("release")
            }
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }

    buildFeatures {
        buildConfig = true
        viewBinding = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    packaging {
        resources.excludes += setOf("META-INF/*.kotlin_module")
    }
}

dependencies {
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.appcompat)
    implementation(libs.androidx.webkit)
    implementation(libs.androidx.lifecycle.runtime.ktx)
    implementation(libs.androidx.core.splashscreen)
}

/**
 * Ship the release build as `netout.apk` rather than `app-release.apk`.
 *
 * Done as a rename after packaging on purpose: the current Variant API has no
 * supported hook for the output file name, and the old `applicationVariants`
 * API that did is deprecated in AGP 8.
 */
afterEvaluate {
    tasks.named("assembleRelease") {
        doLast {
            val outputDir = layout.buildDirectory.dir("outputs/apk/release").get().asFile
            val built = File(outputDir, "app-release.apk")
            val target = File(outputDir, "netout.apk")
            if (built.exists()) {
                target.delete()
                if (built.renameTo(target)) {
                    logger.lifecycle("Release APK: ${target.absolutePath}")
                } else {
                    logger.warn("Could not rename ${built.name} to ${target.name}")
                }
            }
        }
    }
}
