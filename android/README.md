# MDK Loggen voor Android

Een echte app in Kotlin en Jetpack Compose, naast de iPhone-app in `ios/`. Zelfde server, zelfde regels, zelfde ontwerp: de bestanden dragen waar het kan de naam van hun Swift-broer (Sessie, Net, BeginScherm, Schil).

- Bouwen: `./gradlew :app:assembleDebug` (Java 21 en de Android SDK 36; zet `JAVA_HOME` en `ANDROID_HOME`).
- Testen en schermafbeeldingen: `./gradlew :app:recordRoborazziDebug`, beelden in `app/build/schermen/`.
- Een testbouw praat met `http://10.0.2.2:4173` (de server op de Mac, vanuit een emulator). Andere server: `-PmdkBasis=https://...`. De winkelbouw praat altijd met de live app.
- Er staan geen sleutels in deze map. De sleutel voor Google Play bewaar je buiten Git; zonder die sleutel bouwt de release niet. Zie `app/build.gradle.kts` voor waar de bouw ze zoekt.
- Winkelversie: `./gradlew :app:bundleRelease` geeft `app/build/outputs/bundle/release/app-release.aab`. Verhoog eerst `versionCode` in `app/build.gradle.kts`: Google neemt elk nummer één keer aan. Nakijken met testgegevens: `:app:assembleDebug -PmdkKlein=true` (zelfde verkleining), winkelbeelden met `-PmdkBeeld=true`.
- De tests draaien op een gewone Java, niet op Android. Open elk nieuw scherm ook op de telefoon.
