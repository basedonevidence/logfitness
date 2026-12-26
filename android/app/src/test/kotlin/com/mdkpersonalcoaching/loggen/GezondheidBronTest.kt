// Welke Android krijgt welk geval te zien? Health Connect zit vanaf Android 14 in de telefoon, is op Android 9 tot 13 een
// app uit Google Play, en bestaat op Android 8 niet. Het antwoord komt van de bibliotheek van Google zelf.
package com.mdkpersonalcoaching.loggen

import android.content.ComponentName
import android.content.Context
import android.content.ContextWrapper
import android.content.IntentFilter
import android.content.pm.ApplicationInfo
import android.content.pm.PackageInfo
import android.os.Build
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.util.ReflectionHelpers

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], application = android.app.Application::class)
class GezondheidBronTest {
    private val app: Context = RuntimeEnvironment.getApplication()
    private fun android(versie: Int) = ReflectionHelpers.setStaticField(Build.VERSION::class.java, "SDK_INT", versie)
    @After fun terug() = android(35)

    private fun stand(versie: Int, context: Context = app): BronStand { android(versie); return HealthConnectBron(context).stand() }

    private fun installeer(versie: Long) = shadowOf(app.packageManager).run {
        val naam = "com.google.android.apps.healthdata"; val dienst = ComponentName(naam, "$naam.Dienst")
        installPackage(PackageInfo().apply { packageName = naam; longVersionCode = versie; applicationInfo = ApplicationInfo().apply { packageName = naam; enabled = true } })
        addServiceIfNotPresent(dienst); addIntentFilterForService(dienst, IntentFilter("androidx.health.ACTION_BIND_HEALTH_DATA_SERVICE"))
    }

    @Test fun `Android 8 kent Health Connect niet`() { for (versie in 26..27) assertEquals(BronStand.TE_OUD, stand(versie)) }

    @Test fun `op Android 9 tot 13 is het een app uit Google Play`() {
        for (versie in 28..33) assertEquals("Android $versie", BronStand.ONTBREEKT, stand(versie))
        installeer(1); assertEquals("te oud", BronStand.ONTBREEKT, stand(33))
        installeer(200_000); for (versie in 28..33) assertEquals("Android $versie", BronStand.KLAAR, stand(versie))
    }

    @Test fun `vanaf Android 14 zit het in de telefoon`() {
        fun toestel(dienst: Any?) = object : ContextWrapper(app) { override fun getSystemService(naam: String): Any? = if (naam == "healthconnect") dienst else super.getSystemService(naam) }
        for (versie in 34..36) { assertEquals(BronStand.KLAAR, stand(versie, toestel(Any()))); assertEquals(BronStand.KAN_NIET, stand(versie, toestel(null))) }
    }
}
