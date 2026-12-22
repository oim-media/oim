/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
plugins {
  alias(libs.plugins.android.library)
  alias(libs.plugins.kotlin.compose)
  alias(libs.plugins.maven.publish)
}

// One version for every OIM package: the contract's (packages/core/src/compatibility.ts).
val contractVersion = Regex("""CONTRACT_VERSION = "([\d.]+)"""")
  .find(rootDir.resolve("../../packages/core/src/compatibility.ts").readText())!!.groupValues[1]

group = "media.oim"
version = contractVersion

mavenPublishing {
  publishToMavenCentral()
  // Signs only when a key is given (ORG_GRADLE_PROJECT_signingInMemoryKey): local publishes stay unsigned.
  if (providers.gradleProperty("signingInMemoryKey").isPresent) signAllPublications()
  coordinates("media.oim", "oim-sdk", contractVersion)
  pom {
    name.set("OIM Android SDK")
    description.set("Show, verify and cache .oim files in Jetpack Compose.")
    inceptionYear.set("2026")
    url.set("https://oim.media/docs/players/android")
    licenses {
      license {
        name.set("Apache-2.0")
        url.set("https://www.apache.org/licenses/LICENSE-2.0.txt")
      }
    }
    developers {
      developer {
        id.set("xue-studios")
        name.set("Xue Studios LLC")
        url.set("https://oim.media")
      }
    }
    scm {
      url.set("https://github.com/oim-media/oim")
      connection.set("scm:git:https://github.com/oim-media/oim.git")
      developerConnection.set("scm:git:ssh://git@github.com/oim-media/oim.git")
    }
  }
}

// The spec package in this repository: the tests read its vectors in place.
val specDir = rootDir.resolve("../../packages/spec").canonicalFile

android {
  namespace = "media.oim.sdk"
  compileSdk { version = release(36) { minorApiLevel = 1 } }

  defaultConfig {
    minSdk = 24
    consumerProguardFiles("consumer-rules.pro")
  }

  buildTypes {
    release {
      isMinifyEnabled = false
      proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
    }
  }

  compileOptions {
    sourceCompatibility = JavaVersion.VERSION_11
    targetCompatibility = JavaVersion.VERSION_11
  }

  buildFeatures { compose = true }

  if (project.hasProperty("oimEnableNdk")) {
    externalNativeBuild {
      cmake {
        path = file("src/main/cpp/CMakeLists.txt")
        version = "3.22.1"
      }
    }
  }

  testOptions {
    unitTests {
      isIncludeAndroidResources = true
      all {
        it.systemProperty("oim.spec.dir", specDir.path)
        // OIM_PARITY=1 turns on VisualParityTest (renders, never compares).
        System.getenv("OIM_PARITY")?.let { v -> it.systemProperty("oim.parity", v) }
        val parityOut = layout.buildDirectory.dir("parity/android")
        it.systemProperty("oim.parity.out", parityOut.get().asFile.path)
        // The renders are an output: a build-cache hit (CI caches ~/.gradle) restores them too.
        it.outputs.dir(parityOut)
        it.inputs.dir(specDir.resolve("vectors"))
        it.inputs.dir(specDir.resolve("vectors-2"))
        it.inputs.dir(specDir.resolve("vectors-tampered"))
        it.inputs.file(specDir.resolve("canonical-cases.json"))
        it.inputs.file(specDir.resolve("states-cases.json"))
      }
    }
  }
}

dependencies {
  api(libs.kotlinx.coroutines.android)
  api(libs.kotlinx.coroutines.core)
  // WOFF2 fonts embedded by the editor are Brotli-compressed (Woff2.kt).
  implementation(libs.brotli.dec)
  implementation(libs.lottie.compose)

  implementation(platform(libs.androidx.compose.bom))
  api(libs.androidx.compose.ui)
  api(libs.androidx.compose.ui.graphics)
  // Foundation only: the SDK draws its own few labels and icons, so no design library reaches the host app.
  api(libs.androidx.compose.foundation)

  testImplementation(libs.junit)
  testImplementation(libs.androidx.junit)
  testImplementation(libs.androidx.test.core)
  testImplementation(libs.kotlinx.coroutines.test)
  testImplementation(libs.robolectric)
  testImplementation(platform(libs.androidx.compose.bom))
  testImplementation(libs.androidx.compose.ui.test.junit4)
  debugImplementation(libs.androidx.compose.ui.test.manifest)
}
