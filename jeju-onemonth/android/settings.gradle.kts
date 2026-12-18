// 살암시민 안드로이드 앱: 배포된 주소(salamsimin.vercel.app)를 앱 화면으로 보여 줘요.
pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}
rootProject.name = "salamsimin"
include(":app")
