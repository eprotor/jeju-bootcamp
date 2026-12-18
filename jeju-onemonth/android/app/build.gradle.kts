import java.util.Properties

plugins {
    id("com.android.application")
}

// 서명 키 정보는 GitHub에 올리지 않아요.
// 1) GitHub에서 만들 때: 저장소 Secrets가 환경 변수로 들어와요 (.github/workflows/android-apk.yml)
// 2) 내 컴퓨터에서 만들 때: android/keystore.properties 파일 (.gitignore에 들어 있어요)
val keyProps = Properties().apply {
    val f = rootProject.file("keystore.properties")
    if (f.exists()) f.inputStream().use { load(it) }
}
fun secret(env: String, prop: String): String? =
    System.getenv(env)?.takeIf { it.isNotBlank() } ?: keyProps.getProperty(prop)?.takeIf { it.isNotBlank() }

val storeFilePath = secret("SALAM_KEYSTORE_FILE", "storeFile")
val canSign = storeFilePath != null && file(storeFilePath).exists()

android {
    namespace = "app.salamsimin"
    compileSdk = 37

    defaultConfig {
        applicationId = "app.salamsimin"
        minSdk = 26
        targetSdk = 36
        versionCode = (System.getenv("GITHUB_RUN_NUMBER") ?: "1").toInt()
        versionName = "1.0"
    }

    signingConfigs {
        if (canSign) {
            create("release") {
                storeFile = file(storeFilePath!!)
                storePassword = secret("SALAM_KEYSTORE_PASSWORD", "storePassword")
                keyAlias = secret("SALAM_KEY_ALIAS", "keyAlias")
                keyPassword = secret("SALAM_KEY_PASSWORD", "keyPassword")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            if (canSign) signingConfig = signingConfigs.getByName("release")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}
