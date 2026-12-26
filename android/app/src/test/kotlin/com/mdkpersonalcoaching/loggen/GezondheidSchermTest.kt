// De pagina Gezondheidsgegevens in al haar toestanden, met een nagebootst Health Connect. De beelden komen in
// build/schermen/ (./gradlew :app:recordRoborazziDebug).
package com.mdkpersonalcoaching.loggen

import android.content.ComponentName
import android.content.Intent
import android.content.pm.PackageManager
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import com.github.takahirom.roborazzi.captureRoboImage
import com.mdkpersonalcoaching.loggen.Nep.Companion.json
import java.time.Instant
import java.time.LocalDate
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = "w412dp-h915dp-420dpi", application = android.app.Application::class)
class GezondheidSchermTest {
    @get:Rule val regel = createComposeRule()
    private val nep = Nep()
    @After fun klaar() = nep.close()

    private val map = testMap()
    private val geheugen = GeheugenInGeheugen()
    private val vandaag = LocalDate.parse(Opmaak.vandaag())
    private val alles = GezondheidSoort.entries.toSet()
    private fun om(dag: LocalDate, uur: Int, min: Int = 0): Instant = dag.atTime(uur, min).atZone(GezondheidRegels.ZONE).toInstant()
    private val ruw = GezondheidRuw(
        stappen = mapOf(vandaag to 8123L, vandaag.minusDays(1) to 10480L),
        gewicht = listOf(Meting(om(vandaag.minusDays(2), 7), 81.3)),
        rusthartslag = listOf(Meting(om(vandaag, 4), 54.0)), hrv = listOf(Meting(om(vandaag, 4), 61.0)),
        slaap = listOf(Slaap(om(vandaag.minusDays(1), 23), om(vandaag, 6, 45), listOf(om(vandaag, 3) to om(vandaag, 3, 13)))),
    )

    private fun kern(bron: NepBron): Kern {
        val http = Http(nep.basis()); val tokens = Tokens("a", "r", Long.MAX_VALUE, "u1", "sam@mdk.example.test").alsJson()
        return Kern(Sessie(http, OpslagInGeheugen(tokens), geheugen), geheugen, Statisch(http, map.resolve("statisch")), Kopie(map.resolve("kopie")), bron = bron)
    }

    /** De server bewaart alles, op het gewicht van eergisteren na: dat vulde de klant zelf in. */
    private fun server() = nep.bij("/api/v2/log/gezondheid") { v ->
        json("""{"ok":true,"data":{"dagen":[${leesJson(v.body!!.utf8())["dagen"].lijst.joinToString(",") { d ->
            val velden = (d as Map<*, *>).keys.map { "$it" }.filter { it != "log_date" }
            fun lijst(v: List<String>) = v.joinToString(",", "[", "]") { "\"$it\"" }
            """{"log_date":${d["log_date"]},"bewaard":${lijst(velden - "gewicht")},"overgeslagen":${lijst(velden.filter { it == "gewicht" })},"ongewijzigd":[]}"""
        }}]}}""")
    }

    private fun beeld(naam: String) { regel.waitForIdle(); regel.onRoot().captureRoboImage("build/schermen/$naam.png") }
    private fun zodra(wat: SemanticsMatcher, los: Boolean = false) = try { regel.waitUntil(10_000) { regel.waitForIdle(); regel.onAllNodes(wat, los).fetchSemanticsNodes().isNotEmpty() }; regel.onNode(wat, los) }
        catch (f: androidx.compose.ui.test.ComposeTimeoutException) { beeld("fout-gezondheid"); throw AssertionError("Niet gevonden: ${wat.description}", f) }
    private fun wacht(tekst: String) { zodra(hasText(tekst, substring = true), true) }
    /** Een knop die vast onderaan staat, scrolt niet mee. */
    private fun tik(tekst: String) { val knop = zodra(hasText(tekst), true); runCatching { knop.performScrollTo() }; knop.performClick() }
    private fun scherm(bron: NepBron, naarDagboek: () -> Unit = { }): Kern {
        val k = kern(bron)
        kotlinx.coroutines.runBlocking { k.sessie.start() }
        regel.setContent { BladenPlek { GezondheidScherm(k, { }, naarDagboek) } }
        return k
    }
    private fun koppel() { tik("Health Connect koppelen"); tik("Ja, dat mag") }

    @Test fun `vanaf Meer koppelen, zien wat er binnenkwam, en weer uitzetten`() {
        server()
        val bron = NepBron(ruw = ruw); val k = kern(bron)
        regel.setContent { Wortel(androidx.compose.runtime.remember { k }) }
        zodra(hasText("Meer") and androidx.compose.ui.test.hasClickAction()).performClick()
        tik("Gezondheidsgegevens"); wacht("Dat is de plek op je telefoon"); beeld("60-gezondheid-uit")
        // Eerst de uitleg; pas na een ja vraagt Android wat de app mag lezen.
        tik("Health Connect koppelen"); wacht("Wat al in je dagboek staat, blijft staan tot je het zelf wist."); assertEquals(0, bron.gevraagd); beeld("61-gezondheid-instemmen")
        tik("Nu niet"); wacht("Dat is de plek op je telefoon"); assertFalse(k.gezondheid.aan); assertEquals(0, bron.gelezen)
        koppel()
        wacht("8.123"); wacht("7u32"); wacht("54 slagen per minuut"); wacht("5 waarden in je dagboek gezet. 1 waarde overgeslagen, want die vulde je zelf in."); assertEquals(1, bron.gevraagd); beeld("62-gezondheid-aan")
        // Uitzetten: meteen weg, en Android houdt zijn eigen toestemming tot de klant ze daar intrekt.
        zodra(androidx.compose.ui.test.isToggleable()).performClick(); wacht("Dat is de plek op je telefoon"); assertFalse(k.gezondheid.aan)
        // De terugweg gaat naar Meer.
        zodra(hasContentDescription("Terug naar Meer")).performClick(); wacht("Stappen, slaap en gewicht uit Health Connect")
    }

    @Test fun `de klant kiest zelf wat hij deelt`() {
        server(); scherm(NepBron(ruw = ruw).apply { toelaten = setOf(GezondheidSoort.STAPPEN, GezondheidSoort.SLAAP) })
        koppel(); wacht("8.123"); wacht("Niet toegestaan"); beeld("63-gezondheid-deels")
        assertEquals(3, regel.onAllNodes(hasText("Niet toegestaan"), true).fetchSemanticsNodes().size)
    }

    @Test fun `Health Connect ontbreekt`() {
        scherm(NepBron().apply { staat = BronStand.ONTBREEKT }); wacht("Zet eerst Health Connect op je telefoon"); beeld("64-gezondheid-ontbreekt")
        tik("Open Google Play")
        val weg = shadowOf(RuntimeEnvironment.getApplication()).nextStartedActivity
        assertEquals(Intent.ACTION_VIEW, weg.action); assertTrue("com.google.android.apps.healthdata" in weg.dataString!!)
    }

    @Test fun `twee keer geweigerd gaat naar de instellingen van Health Connect`() {
        scherm(NepBron().apply { toelaten = emptySet() })
        koppel(); wacht("Je liet nog niets toe"); beeld("65-gezondheid-een-keer-nee")
        koppel(); wacht("Android vraagt het niet meer"); beeld("66-gezondheid-twee-keer-nee")
        regel.onNodeWithText("Health Connect koppelen").assertDoesNotExist()
        tik("Open Health Connect"); assertTrue(shadowOf(RuntimeEnvironment.getApplication()).nextStartedActivity != null)
    }

    @Test fun `alles staat aan maar er komt niets binnen`() {
        scherm(NepBron()); koppel(); wacht("Er komt nog niets binnen"); wacht("Garmin Connect"); beeld("67-gezondheid-niets-binnen")
    }

    @Test fun `in Health Connect staat alles weer uit`() {
        server(); val bron = NepBron(ruw = ruw); val k = scherm(bron); koppel(); wacht("8.123")
        bron.mag = emptySet(); bron.toelaten = emptySet()
        k.gezondheid.nuOphalen(); wacht("De app mag niets lezen"); beeld("68-gezondheid-mag-niets")
        regel.onNodeWithText("Nu ophalen").assertDoesNotExist()
    }

    @Test fun `een fout zegt wat er scheelt`() {
        nep.bij("/api/v2/log/gezondheid") { json("""{"ok":false,"error":{"message":"De gegevens van je toestel zijn niet bewaard. Probeer opnieuw."}}""", 409) }
        scherm(NepBron(ruw = ruw)); koppel(); wacht("Probeer opnieuw."); beeld("69-gezondheid-fout")
    }

    @Test fun `op Android 8 kan het niet`() {
        var weg = false
        scherm(NepBron().apply { staat = BronStand.TE_OUD }) { weg = true }; wacht("Dit werkt vanaf Android 9"); beeld("70-gezondheid-android-8")
        tik("Naar Dagboek"); assertTrue(weg)
    }

    @Test fun `in een werkprofiel kan het niet`() { scherm(NepBron().apply { staat = BronStand.KAN_NIET }); wacht("Dit werkt hier niet"); wacht("in een werkprofiel"); beeld("76-gezondheid-werkprofiel") }

    @Test @Config(qualifiers = "w320dp-h568dp-320dpi", fontScale = 1.3f) fun `op een smal toestel met grote letters`() {
        server(); scherm(NepBron(ruw = ruw)); wacht("Dat is de plek"); beeld("71-gezondheid-smal-uit")
        tik("Health Connect koppelen"); wacht("Wie ze ziet"); beeld("72-gezondheid-smal-instemmen")
        tik("Ja, dat mag"); wacht("8.123"); beeld("73-gezondheid-smal-aan")
        zodra(hasText("Hartslagvariatie", substring = true), true).performScrollTo(); beeld("74-gezondheid-smal-aan-onder")
        zodra(hasText("Wat er met je gegevens gebeurt"), true).performScrollTo(); beeld("75-gezondheid-smal-aan-einde")
    }

    @Test fun `het uitlegscherm dat Health Connect opent, met de weg naar de privacytekst`() {
        val scherm = Robolectric.buildActivity(GezondheidUitleg::class.java).setup().get()
        zodra(hasText("Wat de app leest"), true)
        zodra(hasText("Lees de privacytekst")).performClick()
        assertEquals("https://app.example.com/privacy.html", shadowOf(scherm).nextStartedActivity.dataString)
        zodra(hasText("Sluiten")).performClick(); assertTrue(scherm.isFinishing)
    }

    @Test fun `het uitlegscherm als beeld`() {
        regel.setContent { GezondheidUitlegPagina({ }, { }) }; wacht("Weer uitzetten"); beeld("76-gezondheid-uitleg")
    }

    /** Android 13 en lager opent het uitlegscherm met de actie van Health Connect, Android 14 en hoger met die van het systeem. */
    @Test fun `Health Connect vindt het uitlegscherm, op elke versie van Android`() {
        val app = RuntimeEnvironment.getApplication(); val pm = app.packageManager
        fun wie(i: Intent) = pm.queryIntentActivities(i.setPackage(app.packageName), PackageManager.MATCH_ALL).map { it.activityInfo }
        assertEquals(listOf(GezondheidUitleg::class.java.name), wie(Intent("androidx.health.ACTION_SHOW_PERMISSIONS_RATIONALE")).map { it.name })
        val alias = wie(Intent("android.intent.action.VIEW_PERMISSION_USAGE").addCategory("android.intent.category.HEALTH_PERMISSIONS")).single()
        assertEquals("android.permission.START_VIEW_PERMISSION_USAGE", alias.permission); assertTrue(alias.exported)
        assertEquals(GezondheidUitleg::class.java.name, pm.getActivityInfo(ComponentName(app, alias.name), 0).targetActivity)
    }

    @Test fun `de app vraagt enkel deze vijf rechten, en niets op de achtergrond`() {
        val app = RuntimeEnvironment.getApplication()
        val gezondheid = app.packageManager.getPackageInfo(app.packageName, PackageManager.GET_PERMISSIONS).requestedPermissions!!.filter { "health" in it }
        assertEquals(listOf("READ_HEART_RATE_VARIABILITY", "READ_RESTING_HEART_RATE", "READ_SLEEP", "READ_STEPS", "READ_WEIGHT").map { "android.permission.health.$it" }, gezondheid.sorted())
        assertEquals(gezondheid.toSet(), HealthConnectBron(app).rechten)
    }
}
