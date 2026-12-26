import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.plugin.compose")
    id("io.github.takahirom.roborazzi")
}

// De sleutel waarmee de winkelbouw ondertekend wordt, staat buiten Git. Zonder dat bestand bouwt de release gewoon
// verder, maar niet ondertekend.
val sleutel = file(providers.gradleProperty("mdkSleutel").getOrElse("${System.getProperty("user.home")}/Developer/mdk-loggen2/.local/android/upload.properties"))

android {
    namespace = "com.mdkpersonalcoaching.loggen"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.mdkpersonalcoaching.loggen"
        minSdk = 26
        targetSdk = 36
        versionCode = 5
        versionName = "1.1.1"
    }

    signingConfigs {
        if (sleutel.exists()) create("winkel") {
            val p = Properties().apply { sleutel.inputStream().use(::load) }
            storeFile = sleutel.resolveSibling(p.getProperty("bestand")); storePassword = p.getProperty("wachtwoord")
            keyAlias = p.getProperty("naam"); keyPassword = p.getProperty("wachtwoord")
        }
    }

    buildTypes {
        // Een testbouw praat met de server op deze Mac (vanuit de emulator is dat 10.0.2.2), een echte bouw met de
        // live app. Een testbouw op een echt toestel tegen de live app: -PmdkBasis=https://app.example.com
        debug {
            applicationIdSuffix = ".test"
            // Dezelfde verkleining als de winkelbouw, om die op de emulator met testgegevens na te kijken: -PmdkKlein=true
            if (providers.gradleProperty("mdkKlein").isPresent) { isMinifyEnabled = true; isShrinkResources = true; proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt")) }
            buildConfigField("String", "BASIS", "\"${providers.gradleProperty("mdkBasis").getOrElse("http://10.0.2.2:4173")}\"")
            // Voor schermafbeeldingen in de winkel: zonder het merkje "LOKAAL · TESTDATA". -PmdkBeeld=true
            buildConfigField("boolean", "BEELD", providers.gradleProperty("mdkBeeld").getOrElse("false"))
        }
        release {
            buildConfigField("String", "BASIS", "\"https://app.example.com\"")
            buildConfigField("boolean", "BEELD", "false")
            signingConfig = signingConfigs.findByName("winkel")
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
        }
    }
    buildFeatures { compose = true; buildConfig = true }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    testOptions { unitTests { isIncludeAndroidResources = true } }
    packaging { resources.excludes += setOf("META-INF/{AL2.0,LGPL2.1}") }
}

dependencies {
    val bom = platform("androidx.compose:compose-bom:2026.05.00")
    implementation(bom)
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.foundation:foundation")
    implementation("androidx.core:core-ktx:1.17.0")
    implementation("androidx.activity:activity-compose:1.11.0")
    // De streepjescode op een verpakking (Streepjescode*.kt): CameraX geeft het camerabeeld, ZXing leest het op het
    // toestel zelf, zonder Google-diensten. Beide Apache-2.0. ZXing tekent ook de QR-code om een maaltijd te delen.
    implementation("androidx.camera:camera-camera2:1.7.0")
    implementation("androidx.camera:camera-lifecycle:1.7.0")
    implementation("androidx.camera:camera-view:1.7.0")
    implementation("com.google.zxing:core:3.6.0")
    implementation("androidx.lifecycle:lifecycle-viewmodel-compose:2.9.4")
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.9.4")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.10.2")
    implementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.9.0")
    implementation("com.squareup.okhttp3:okhttp:5.3.2")
    // Stappen, slaap, gewicht, rusthartslag en HRV lezen uit Health Connect (GezondheidBron.kt).
    implementation("androidx.health.connect:connect-client:1.1.0")

    testImplementation(bom)
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.jetbrains.kotlinx:kotlinx-coroutines-test:1.10.2")
    testImplementation("com.squareup.okhttp3:mockwebserver3:5.3.2")
    testImplementation("org.robolectric:robolectric:4.18.1")
    testImplementation("androidx.compose.ui:ui-test-junit4")
    testImplementation("androidx.test.ext:junit:1.3.0")
    testImplementation("io.github.takahirom.roborazzi:roborazzi:1.82.0")
    testImplementation("io.github.takahirom.roborazzi:roborazzi-compose:1.82.0")
    debugImplementation("androidx.compose.ui:ui-test-manifest")
}
