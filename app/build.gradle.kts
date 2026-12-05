plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// versionCode 由 GitHub Actions 的 run_number 傳入，每次建置自動遞增，
// 搭配固定簽章金鑰，新版 APK 可直接覆蓋安裝，不需先解除安裝。
val buildNumber = (project.findProperty("versionCode") as String?)?.toIntOrNull() ?: 1

android {
    namespace = "app.caselog"
    compileSdk = 34

    defaultConfig {
        applicationId = "app.caselog"
        minSdk = 28
        targetSdk = 34
        versionCode = buildNumber
        versionName = "1.0.$buildNumber"
    }

    signingConfigs {
        create("fixed") {
            storeFile = file("release.keystore")
            storePassword = "caselog"
            keyAlias = "caselog"
            keyPassword = "caselog"
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.getByName("fixed")
        }
    }

    lint {
        abortOnError = false
        checkReleaseBuilds = false
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.activity:activity-ktx:1.9.2")
    implementation("androidx.webkit:webkit:1.11.0")
    implementation("com.google.mlkit:text-recognition-chinese:16.0.1")
}
