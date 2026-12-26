package com.mdkpersonalcoaching.loggen

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.view.ViewGroup
import androidx.activity.ComponentActivity
import androidx.compose.runtime.remember
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.ComposeTimeoutException
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.SemanticsNodeInteraction
import androidx.compose.ui.test.TouchInjectionScope
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.unit.toSize
import com.github.takahirom.roborazzi.captureRoboImage
import com.mdkpersonalcoaching.loggen.Nep.Companion.json
import java.util.concurrent.CopyOnWriteArrayList
import kotlin.math.abs
import kotlin.math.roundToInt
import kotlinx.serialization.json.JsonElement
import mockwebserver3.MockResponse
import mockwebserver3.RecordedRequest
import mockwebserver3.SocketEffect
import org.junit.After
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Een smal toestel met grote letters: daar valt tekst het eerst van het scherm. */
const val SMAL = "w320dp-h640dp-320dpi"

/** Wat er bij de vraag om toestemming staat: de korte vraag, of meteen de volledige uitleg (Toestemming.korteVraag). */
fun vraagt(kort: String) = if (Toestemming.korteVraag) kort else "Met AI bekijkt de app je foto"

/**
 * Wat elke schermtest van versie 1.1 nodig heeft: een nagebootste server, een aangemelde (verzonnen) klant, en korte
 * hulpjes om te tikken, te wachten en een beeld te maken. Een tabel leest `rijen` en onthoudt wat de app schrijft.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = "w412dp-h915dp-420dpi", application = android.app.Application::class)
abstract class SchermProef {
    @get:Rule val regel = createAndroidComposeRule<ComponentActivity>()
    protected val nep = Nep()
    @After fun sluitServer() = nep.close()

    protected val map: java.io.File = testMap()
    protected val geheugen = GeheugenInGeheugen()
    protected val vandaag = Opmaak.vandaag()
    /** Wat de app schreef: "consents POST" met de rij, "workout_logs save" via de logweg, ... */
    protected val bewaard = CopyOnWriteArrayList<Pair<String, JsonElement>>()
    protected fun geschreven(soort: String) = bewaard.filter { it.first == soort }.map { it.second }

    // De kolommen uit supabase/migrations. Vraagt een scherm er een die niet bestaat, dan weigert de echte databank alles, en
    // deze dus ook: anders is een test groen terwijl het scherm bij elke klant leeg blijft (22/12/2026, "Vorige trainingen").
    private val kolommen = listOf("workout_logs", "daily_logs", "body_metrics", "nutrition_logs").associateWith { "id,user_id,log_date,data,request_id,updated_at" } + mapOf(
        "targets" to "id,user_id,valid_from,data,set_by,updated_at", "programs" to "id,user_id,data,created_by,created_at",
        "feedback" to "id,user_id,log_date,source,status,data,author_id,updated_at", "consents" to "id,user_id,data,created_at",
    )
    private fun onbekend(naam: String, r: RecordedRequest): String? = kolommen[naam]?.split(",")?.let { ken ->
        (r.url.queryParameter("select").orEmpty().split(",").map { it.substringAfter(":").substringBefore("->") } + r.url.queryParameter("order").orEmpty().split(",").map { it.substringBefore(".") })
            .firstOrNull { it.isNotEmpty() && it != "*" && it !in ken }
    }

    protected fun tabel(naam: String, lees: (RecordedRequest) -> String = { "[]" }) = nep.bij("/db/rest/v1/$naam") { r ->
        when (r.method) {
            "GET" -> onbekend(naam, r)?.let { json("""{"code":"42703","message":"column $naam.$it does not exist"}""", 400) } ?: json(lees(r))
            "DELETE" -> { bewaard += "$naam DELETE" to js(r.target); json("""[{"id":"1"}]""") }
            else -> { val b = leesJson(r.body!!.utf8())!!; bewaard += "$naam ${r.method}" to b; json("""[{"id":"9","created_at":"2026-12-22T09:00:00Z","data":${b["data"] ?: "null"}}]""", 201) }
        }
    }
    protected fun api(pad: String, status: Int = 200, antwoord: (JsonElement?) -> String) = nep.bij("/api/v2/$pad") { r -> json(antwoord(r.body?.utf8()?.takeIf { it.isNotEmpty() }?.let(::leesJson)), status) }
    protected fun weg(pad: String) = nep.bij(pad) { MockResponse.Builder().onResponseStart(SocketEffect.CloseSocket()).build() }

    /** Een aangemelde klant (Sam, verzonnen) met lege tabellen; een test vult aan wat ze nodig heeft voor `toon`. */
    protected fun kern(): Kern {
        val http = Http(nep.basis()); eersteFoto()
        nep.bij("/db/") { json("[]") }; nep.bij("/api/v2/log/") { json("""{"ok":false,"error":{"message":"niet in deze test"}}""", 404) }
        nep.bij("/db/auth/v1/logout") { json("{}") }
        nep.bij("/db/rest/v1/profiles") { json("""[{"voornaam":"Sam"}]""") }
        nep.bij("/api/v2/log/save") { r -> val b = leesJson(r.body!!.utf8()); bewaard += "${b["table"].tekst} save" to b["row"]!!; json("""{"ok":true,"data":{"id":12,"log_date":"$vandaag","data":${b["row"]["data"]}}}""") }
        return Kern(Sessie(http, OpslagInGeheugen(Tokens("a", "r", Long.MAX_VALUE, "u1", "sam@mdk.example.test").alsJson()), geheugen), geheugen, Statisch(http, map.resolve("statisch")), Kopie(map.resolve("kopie")))
    }
    /** De eerste foto hoort uitgepakt op de hoofddraad: gebeurt dat op een andere, dan valt het testproces soms om ("JniConstants: Class not found"). */
    private fun eersteFoto() = map.resolve("eerste.png").let { f -> f.outputStream().use { Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888).compress(Bitmap.CompressFormat.PNG, 100, it) }; BitmapFactory.decodeFile(f.path) }
    protected fun toon(kern: Kern): Kern { regel.setContent { Wortel(remember { kern }) }; return kern }

    protected fun beeld(naam: String) { regel.waitForIdle(); regel.onRoot().captureRoboImage("build/schermen/$naam.png") }
    protected fun tot(wat: String, klaar: () -> Boolean) = try { regel.waitUntil(10_000) { regel.waitForIdle(); klaar() } } catch (f: ComposeTimeoutException) {
        runCatching { beeld("fout-" + wat.take(24).replace(Regex("[^A-Za-z0-9]"), "_")) }; throw AssertionError("Niet gehaald: $wat", f)
    }
    protected fun staat(wat: SemanticsMatcher, los: Boolean = true) = regel.onAllNodes(wat, los).fetchSemanticsNodes().isNotEmpty()
    /** Deze tekst, ergens. "85 kg" staat met een harde spatie op het scherm (`samen`): die telt hier als een gewone. */
    protected fun staat(tekst: String) = staat(hasText(tekst, substring = true, ignoreCase = true) or hasText(samen(tekst), substring = true, ignoreCase = true))
    protected fun wacht(tekst: String) = tot(tekst) { staat(tekst) }
    protected fun wachtWeg(tekst: String) = tot("weg: $tekst") { !staat(tekst) }
    protected fun doe(wat: SemanticsMatcher, los: Boolean = false): SemanticsNodeInteraction { tot(wat.description) { staat(wat, los) }; return regel.onNode(wat, los) }
    /** Tikken op iets met deze tekst, waar het ook staat op de pagina. */
    protected fun tik(tekst: String, deel: Boolean = false) = doe(hasText(tekst, substring = deel, ignoreCase = true) and hasClickAction()).let { runCatching { it.performScrollTo() }; it.performClick() }
    protected fun tikNaam(naam: String, deel: Boolean = false) = doe(hasContentDescription(naam, substring = deel, ignoreCase = true) and hasClickAction()).let { runCatching { it.performScrollTo() }; it.performClick() }
    protected fun veld(naam: String) = doe(hasContentDescription(naam) and androidx.compose.ui.test.hasSetTextAction())

    /** Een getalvak van een set zoals het echt getekend staat, los van wat de code bedoelt: `punt` geeft de kleur op een plek. */
    private fun <T> meet(naam: String, lees: (vak: Rect, dp: Float, punt: (Float, Float) -> Color) -> T): T {
        val knoop = doe(hasContentDescription(naam)); runCatching { knoop.performScrollTo() }; regel.waitForIdle()
        val vak = knoop.fetchSemanticsNode().let { Rect(it.positionInRoot, it.size.toSize()) }; val dp = regel.density.density
        val beeld = regel.runOnUiThread { regel.activity.findViewById<ViewGroup>(android.R.id.content).getChildAt(0).let { v -> Bitmap.createBitmap(v.width, v.height, Bitmap.Config.ARGB_8888).also { v.draw(Canvas(it)) } } }
        val punt = { x: Float, y: Float -> Color(beeld.getPixel(x.toInt(), y.toInt())) }
        assertTrue("$naam staat in beeld", lijkt(punt(vak.left + 8 * dp, vak.top + 6 * dp), TrainingKleur.vak))
        return lees(vak, dp, punt)
    }
    private fun lijkt(a: Color, b: Color) = abs(a.red - b.red) < 0.03f && abs(a.green - b.green) < 0.03f && abs(a.blue - b.blue) < 0.03f
    /** Hoe dik de gele rand om dit vak is, in dp: 0 is geen gele rand. */
    protected fun geleRand(naam: String) = meet(naam) { vak, dp, punt -> ((-5 * dp).toInt()..(8 * dp).toInt()).count { lijkt(punt(vak.left + it, vak.center.y), Kleur.accent) }.let { (it / dp).roundToInt() } }
    /** Hoeveel zachter dan wit is wat er in dit vak staat (de contrastformule van WCAG)? Een getypt cijfer is 1, geel 1,4, #9A9A9A 2,8 en #757575 4,6. */
    protected fun zachter(naam: String) = meet(naam) { vak, dp, punt ->
        val licht = ((vak.left + 4 * dp).toInt()..(vak.right - 4 * dp).toInt()).maxOf { x -> ((vak.center.y - 12 * dp).toInt()..(vak.center.y + 12 * dp).toInt()).maxOf { y -> punt(x.toFloat(), y.toFloat()).luminance() } }
        1.05f / (licht + 0.05f)
    }

    /** De drie wegen terug: de knop bovenaan, een veeg, en de knop van het toestel. `y`: waar de veeg begint. */
    protected fun wegenTerug(naar: String, y: Float = 0.5f) = listOf("de knop" to { tikNaam("Terug naar $naar") }, "een veeg" to { veeg(y = y) }, "de knop van het toestel" to { systeemTerug() })
    /** Op het hele scherm. Staat er een cursor in een veld, dan heeft die zijn eigen venstertje. */
    protected fun vinger(doe: TouchInjectionScope.() -> Unit) = regel.onAllNodes(isRoot()).onFirst().performTouchInput(doe)
    protected fun veeg(deel: Float = 0.6f, traag: Boolean = false, y: Float = 0.5f, los: Boolean = true) { regel.waitForIdle(); vinger { naarRechts(deel, traag, y = y, los = los) }; if (los) regel.waitForIdle() }
    protected fun systeemTerug() { regel.waitForIdle(); regel.runOnUiThread { regel.activity.onBackPressedDispatcher.onBackPressed() }; regel.waitForIdle() }
    /** Het streepje bovenaan het blad `naam` naar beneden trekken. */
    protected fun trekNeer(naam: String) {
        val top = doe(SemanticsMatcher.expectValue(SemanticsProperties.PaneTitle, naam)).fetchSemanticsNode().positionInRoot.y
        vinger { val dp = density; down(Offset(centerX, top + 11 * dp)); repeat(10) { moveBy(Offset(0f, 20 * dp), 16) }; up() }; regel.waitForIdle()
    }
}
