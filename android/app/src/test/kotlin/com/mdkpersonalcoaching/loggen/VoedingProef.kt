package com.mdkpersonalcoaching.loggen

import android.Manifest
import android.app.Activity
import android.content.pm.PackageManager
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsNode
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.text.TextLayoutResult
import com.mdkpersonalcoaching.loggen.Nep.Companion.json
import java.time.LocalDate
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import mockwebserver3.MockResponse
import mockwebserver3.RecordedRequest
import mockwebserver3.SocketEffect
import org.junit.Assert.assertEquals
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.util.ReflectionHelpers

/**
 * Voor elke test van Voeding: een nagebootste server met een dag, gisteren, de voedingslijst, de maten en Mijn maaltijden.
 * De dag wordt uitgerekend met dezelfde regels als op de server. Alle namen en cijfers zijn verzonnen.
 */
abstract class VoedingProef : SchermProef() {
    protected val gisteren: String = LocalDate.parse(vandaag).minusDays(1).toString()
    protected val rijen = CopyOnWriteArrayList<JsonObject>()
    protected val maaltijden = CopyOnWriteArrayList<String>()
    /** Wat er vroeg om te verdwijnen: de id's van log/delete. */
    protected val verwijderd = CopyOnWriteArrayList<String?>()
    /** Elke rij die log/save kreeg. */
    protected val gelogd get() = geschreven("nutrition_logs save")
    protected var doelen = """{"kcal":2300,"eiwit":165,"kh":240,"vet":72,"vezels":30}"""
    /** Het antwoord van log/eten-vaak; leeg: een oudere server die het adres niet kent. */
    @Volatile protected var vaak: String? = null
    /** Geen verbinding: alles wat naar de server gaat, valt weg. */
    @Volatile protected var zonder = false
    /** De server antwoordt wel, maar kan de dag niet lezen. */
    @Volatile protected var dagStuk = false
    /** Na zoveel bewaarde rijen weigert log/save de volgende. */
    @Volatile protected var weigerNa: Int? = null
    @Volatile private var teller = 100
    /** De server neemt aan wat bewaard wordt, maar antwoordt pas na `verder`. */
    @Volatile private var slot: CountDownLatch? = null
    protected fun wachtMetBewaren() { slot = CountDownLatch(1) }
    protected fun verder() { slot?.countDown(); slot = null }

    protected fun eten(naam: String, gram: Number?, kcal: Number, eiwit: Number = 0, vet: Number = 0, kh: Number = 0, vezels: Number = 0, bron: String = "mdk") =
        """{"name":"$naam",${gram?.let { """"grams":$it,""" }.orEmpty()}"kcal":$kcal,"eiwit":$eiwit,"vet":$vet,"kh":$kh,"vezels":$vezels,"source":"$bron","confidence":"high","edited":false}"""
    protected val havermout = eten("Havermout", 60, 222, 8, 4.2, 36, 6); protected val kwark = eten("Magere kwark", 250, 156, 27, 0.5, 10); protected val banaan = eten("Banaan", 120, 105, 1.3, 0.4, 27, 3.1)
    protected val brood = eten("Volkoren brood (sneetje)", 120, 280, 13, 3, 46, 9.6); protected val kip = eten("Kipfilet gerookt (vleeswaren, plak)", 80, 88, 18, 1.6, 0.8)
    protected fun zet(id: Int, dag: String, maaltijd: String, vararg items: String, extra: String = "") {
        rijen += leesJson("""{"id":$id,"user_id":"u1","log_date":"$dag","request_id":"r-$id","data":{"datum":"$dag","maaltijd":"$maaltijd","photoUrl":null$extra,"items":[${items.joinToString(",")}]}}""") as JsonObject
    }

    /** Zonder verbinding valt ook dat antwoord pas weg na `verder`: anders kan het er al zijn terwijl het blad nog dichtgaat. */
    protected fun adres(pad: String, antwoord: (RecordedRequest) -> MockResponse) = nep.bij(pad) { r -> if (zonder) { slot?.await(8, TimeUnit.SECONDS); MockResponse.Builder().onResponseStart(SocketEffect.CloseSocket()).build() } else antwoord(r) }
    private fun RecordedRequest.inhoud(): JsonElement? = body?.utf8()?.takeIf { it.isNotEmpty() }?.let(::leesJson)
    /** Een adres van de app-server: `antwoord` geeft wat er in `data` staat. */
    protected fun dienst(pad: String, antwoord: (JsonElement?) -> String) = adres("/api/v2/$pad") { r -> json("""{"ok":true,"data":${antwoord(r.inhoud())}}""") }
    protected fun weigert(pad: String, code: String, tekst: String, status: Int) = adres("/api/v2/$pad") { json("""{"ok":false,"error":{"code":"$code","message":"$tekst"}}""", status) }

    /** Een aangemelde klant met een gewone dag: ontbijt en lunch staan er, gisteren ook. */
    protected fun voeding(vul: () -> Unit = { zet(1, vandaag, "ontbijt", havermout, kwark, banaan); zet(2, vandaag, "lunch", brood, kip); zet(3, gisteren, "diner", eten("Witte rijst, gekookt", 180, 234, 4.9, 0.5, 50, 0.7), eten("Kipfilet", 150, 165, 34.5, 2.3)) }): Kern {
        val k = kern(); vul()
        adres("/data/voedingsmiddelen.json") { json("""{"items":[
            {"name":"Kipfilet","aliases":["kippenborst"],"portie":{"grams":150,"unit":"g","display":"150g"},"macros":{"kcal":165,"eiwit":34.5,"vet":2.3,"kh":0,"vezels":0}},
            {"name":"Kippenbouillon","aliases":[],"portie":{"grams":250,"unit":"ml","display":"1 kom (250 ml)"},"macros":{"kcal":15,"eiwit":1,"vet":0.5,"kh":1,"vezels":0}},
            {"name":"Kipfilet gerookt (vleeswaren, plak)","aliases":[],"portie":{"grams":20,"unit":"g","display":"1 plak"},"macros":{"kcal":22,"eiwit":4.5,"vet":0.4,"kh":0.2,"vezels":0}},
            {"name":"Volkoren brood (sneetje)","aliases":["boterham"],"portie":{"grams":30,"unit":"g","display":"1 sneetje"},"macros":{"kcal":70,"eiwit":3.3,"vet":0.8,"kh":11.5,"vezels":2.4}},
            {"name":"Banaan","aliases":[],"portie":{"grams":120,"unit":"g","display":"1 stuk"},"macros":{"kcal":105,"eiwit":1.3,"vet":0.4,"kh":27,"vezels":3.1}},
            {"name":"Witte rijst, gekookt","aliases":["rijst nat"],"portie":{"grams":150,"unit":"g","display":"150g"},"macros":{"kcal":195,"eiwit":4,"vet":0.5,"kh":43,"vezels":0.6}},
            {"name":"Tomaat","aliases":[],"portie":{"grams":100,"unit":"g","display":"100g"},"macros":{"kcal":18,"eiwit":0.9,"vet":0.2,"kh":3.9,"vezels":1.2}}]}""") }
        adres("/data/voeding-maten.json") { json("""{"versie":1,"producten":{"Banaan":[{"nl":"stuk","nl_meer":"stuks","en":"piece","en_meer":"pieces","g":120}],"Volkoren brood (sneetje)":[{"nl":"sneetje","nl_meer":"sneetjes","en":"slice","en_meer":"slices","g":30}],
            "Kipfilet gerookt (vleeswaren, plak)":[{"nl":"plak","nl_meer":"plakjes","en":"slice","en_meer":"slices","g":20}],"Tomaat":[{"nl":"stuk","nl_meer":"stuks","en":"piece","en_meer":"pieces","g":100}]}}""") }
        adres("/db/rest/v1/custom_foods") { json("""[{"id":3,"data":{"name":"Kip curry van de coach","portie":{"grams":350,"unit":"g","display":"1 bord"},"macros":{"kcal":520,"eiwit":42,"vet":14,"kh":55,"vezels":5}}}]""") }
        dienst("kookboek/recepten") { """{"recepten":[{"id":"kip-wrap","titel":"Kip wrap","categorie":"lunch","porties":{"small":{"kcal":410,"eiwit":33,"vet":11,"kh":42},"medium":{"kcal":520,"eiwit":42,"vet":14,"kh":54},"large":{"kcal":640,"eiwit":52,"vet":17,"kh":66}}}]}""" }
        adres("/db/rest/v1/nutrition_logs") { json("[${rijen.joinToString(",")}]") }
        adres("/api/v2/log/voeding-dag") { r ->
            if (dagStuk) return@adres json("""{"ok":false,"error":{"code":"DATA_UNAVAILABLE","message":"De databank antwoordt niet."}}""", 503)
            val dag = r.url.queryParameter("datum")!!; val van = rijen.filter { it["log_date"].tekst == dag }; val d = leesJson(doelen)
            val s = VoedingReken.stand(VoedingReken.somVanRijen(van), VoedingDoelen(d["kcal"].getal, d["eiwit"].getal, d["kh"].getal, d["vet"].getal, d["vezels"].getal))
            fun m(x: MacroStand) = """{"gegeten":${x.gegeten},"doel":${x.doel},"procent":${x.procent},"toon":"${x.toon}"}"""
            json("""{"ok":true,"data":{"datum":"$dag","doelen":$doelen,"stand":{"kcal":{"gegeten":${s.kcal.gegeten},"doel":${s.kcal.doel},"rest":${s.kcal.rest},"deel":${s.kcal.deel},"toon":"${s.kcal.toon}"},"eiwit":${m(s.eiwit)},"kh":${m(s.kh)},"vet":${m(s.vet)},"vezels":${m(s.vezels)}},"rijen":[${van.joinToString(",")}]}}""")
        }
        adres("/api/v2/log/eten-vaak") { vaak?.let { json("""{"ok":true,"data":$it}""") } ?: json("""{"ok":false,"error":{"code":"NOT_FOUND","message":"Niet gevonden."}}""", 404) }
        adres("/api/v2/log/save") { r ->
            slot?.await(8, TimeUnit.SECONDS)
            if (weigerNa?.let { rijen.size >= it } == true) return@adres json("""{"ok":false,"error":{"code":"RATE_LIMITED","message":"Even wachten."}}""", 429)
            val b = r.inhoud(); val rij = b["row"] as JsonObject; bewaard += "${b["table"].tekst} save" to rij
            val oud = rij["id"]?.let { i -> rijen.indexOfFirst { it["id"].id == i.id } } ?: -1
            // Een rij met id past die rij aan; dezelfde aanvraag geeft de eerst bewaarde rij terug.
            val uit = if (oud >= 0) JsonObject(rijen[oud] + ("data" to rij["data"]!!)).also { rijen[oud] = it }
                else rijen.firstOrNull { it["request_id"] == rij["request_id"] } ?: JsonObject(rij + ("id" to JsonPrimitive(++teller))).also { rijen += it }
            json("""{"ok":true,"data":$uit}""")
        }
        adres("/api/v2/log/delete") { r ->
            val id = r.inhoud()["id"].id; verwijderd += id
            if (rijen.removeIf { it["id"].id == id }) json("""{"ok":true,"data":{"id":$id}}""") else json("""{"ok":false,"error":{"code":"WRITE_UNCONFIRMED","message":"Niet bevestigd."}}""", 409)
        }
        maaltijden += """{"id":7,"data":{"name":"Ontbijtbowl","items":[$havermout,$kwark]}}"""
        adres("/db/rest/v1/personal_meals") { r -> if (r.method == "DELETE") maaltijden.removeIf { m -> r.target.contains("id=eq.${leesJson(m)["id"].id}&") }; json("[${maaltijden.joinToString(",")}]") }
        adres("/db/rest/v1/rpc/save_personal_meal") { r -> slot?.await(8, TimeUnit.SECONDS); val d = r.inhoud()["p_data"]!!; bewaard += "personal_meals save" to d; maaltijden.add(0, """{"id":${++teller},"data":$d}"""); json("""{"id":$teller}""") }
        keuzes("[]"); return k
    }
    /** De toestemmingen die er al stonden, en wat de klant in deze test kiest. */
    private fun keuzes(eerder: String) = tabel("consents") {
        (leesJson(eerder).lijst.map { "$it" } + geschreven("consents POST").mapIndexed { i, r -> """{"created_at":"2026-12-22T10:00:0${i}Z","data":${r["data"]}}""" }).joinToString(",", "[", "]")
    }
    protected fun magAI() = keuzes("""[{"created_at":"2026-12-01T10:00:00Z","data":{"ai_maaltijd":"ja","versie":"2026-11-26-anthropic"}}]""")
    /** Wat de klant antwoordt op de vraag van Android om de camera te gebruiken. */
    protected fun antwoordCamera(mag: Boolean) {
        val vraag = shadowOf(regel.activity).lastRequestedPermission!!; assertEquals(listOf(Manifest.permission.CAMERA), vraag.requestedPermissions.toList())
        if (mag) shadowOf(RuntimeEnvironment.getApplication()).grantPermissions(Manifest.permission.CAMERA)
        // Anders denkt de Activity dat de vraag nog openstaat, en weigert ze de volgende.
        ReflectionHelpers.setField(Activity::class.java, regel.activity, "mHasCurrentPermissionsRequest", false)
        regel.runOnUiThread { @Suppress("DEPRECATION") regel.activity.onRequestPermissionsResult(vraag.requestCode, arrayOf(Manifest.permission.CAMERA), intArrayOf(if (mag) PackageManager.PERMISSION_GRANTED else PackageManager.PERMISSION_DENIED)) }
    }

    protected fun toonVoeding(kern: Kern): Kern { toon(kern); menu("Voeding"); tot("de dag") { !staat("Laden…") }; return kern }
    protected fun menu(naam: String) { doe(hasText(naam, ignoreCase = true) and hasClickAction()).performClick() }
    /** Het blad van een maaltijd, en wachten tot "Vaak bij je …" er staat (of de zin die zegt dat er nog niets is). */
    protected fun plus(maaltijd: String) { tikNaam("Toevoegen aan $maaltijd"); wacht("Zoek een product") }
    protected fun ring(tekst: String) = tot("ring: $tekst") { staat(hasContentDescription(tekst, substring = true)) }
    protected fun naam(tekst: String, deel: Boolean = false) = hasContentDescription(tekst, substring = deel, ignoreCase = true)
    protected fun staatNaam(tekst: String, deel: Boolean = true) = staat(naam(tekst, deel), false)
    /** Een rij of een knop met deze naam; niet het veld waarin de klant net hetzelfde typte. */
    protected fun tikRij(tekst: String, deel: Boolean = false) = doe(hasText(tekst, substring = deel, ignoreCase = true) and hasClickAction() and hasSetTextAction().not()).let { runCatching { it.performScrollTo() }; it.performClick() }
    /** Een zin waarin een getal vasthangt aan het woord ervoor. */
    protected fun vast(zin: String) = zin.replace(Regex(" (?=[0-9])"), "\u00A0")
    /** Staat er op het beeld ook echt iets op de plaats van deze knoop? Semantiek alleen ziet geen leeg veld. */
    protected fun getekend(beeld: String, wat: SemanticsMatcher) {
        val bestand = java.io.File("build/schermen/$beeld.png").takeIf { it.exists() } ?: return
        val plaat = javax.imageio.ImageIO.read(bestand); val vak = regel.onNode(wat).fetchSemanticsNode().boundsInRoot
        var licht = 0
        for (x in vak.left.toInt() until vak.right.toInt()) for (y in vak.top.toInt() until vak.bottom.toInt()) if (plaat.getRGB(x, y) and 0xff > 0xc0) licht++
        org.junit.Assert.assertTrue("$beeld: op de plaats van het getal staat niets", licht > 50)
    }
    protected fun zoekveld() = doe(hasContentDescription("Voedingsmiddel of recept zoeken") and hasSetTextAction())
    protected fun namen(items: JsonElement?) = items["data"]["items"].lijst.map { it["name"].tekst }

    /**
     * Een beeld, en meteen nakijken wat op elk scherm geldt: niets valt links of rechts weg, geen letter onder 13, geen tekst
     * afgekapt (behalve in `kort`), en elke knop is minstens 44 hoog en heeft een naam. Een dichte maaltijd toont met opzet
     * maar één regel: die mag altijd afgekapt zijn.
     */
    protected fun bekijk(beeld: String, vararg kort: String) {
        beeld(beeld)
        val breed = regel.onRoot().fetchSemanticsNode().size.width; val dp = regel.density.density; val fouten = mutableListOf<String>()
        fun wie(n: SemanticsNode) = n.config.getOrNull(SemanticsProperties.Text)?.joinToString { it.text } ?: n.config.getOrNull(SemanticsProperties.ContentDescription)?.joinToString()
        val alles = SemanticsMatcher("alles") { true }
        regel.onAllNodes(alles, useUnmergedTree = true).fetchSemanticsNodes().forEach { n ->
            val naam = wie(n) ?: return@forEach
            if (gedeeld(naam)) return@forEach
            if (n.positionInRoot.x < -1 || n.positionInRoot.x + n.size.width > breed + 1) fouten += "buiten beeld: $naam"
            val uit = mutableListOf<TextLayoutResult>(); n.config.getOrNull(SemanticsActions.GetTextLayoutResult)?.action?.invoke(uit)
            uit.firstOrNull()?.let { l ->
                // Zoals het op het scherm staat: het menu houdt zijn letters bewust even groot, ook bij grote letters.
                val maat = l.layoutInput.style.fontSize; val echt = if (maat.isSp) with(l.layoutInput.density) { maat.toDp().value } else 99f
                if (echt < 12.95f) fouten += "te kleine letters ($echt): $naam"
                if (l.hasVisualOverflow && (kort.toList() + DICHT).none { naam.startsWith(it) }) fouten += "afgekapt: $naam"
            }
        }
        regel.onAllNodes(hasClickAction()).fetchSemanticsNodes().forEach { n ->
            val naam = wie(n)
            if (naam != null && gedeeld(naam)) return@forEach
            if (naam.isNullOrBlank()) fouten += "knop zonder naam op ${n.positionInRoot}"
            if (n.size.height / dp < 43.9f || n.size.width / dp < 43.9f) fouten += "te kleine knop (${(n.size.width / dp).toInt()}×${(n.size.height / dp).toInt()}): $naam"
        }
        assertEquals("$beeld:\n${fouten.joinToString("\n")}", 0, fouten.size)
    }
    private companion object {
        /** De kop, het menu en de Kookboek-kaart: die blijven wat ze zijn. */
        val GEDEELD = listOf("PERSONAL", "COACHING", "Kookboek", "MAKKELIJK", "DOELGERICHT", "MDK")
        /** Wat er in een dichte maaltijd zit, op één regel (de gewone dag van `voeding`). */
        val DICHT = listOf("Havermout, ", "Volkoren brood, ")
        // De twee taalknoppen bovenaan zijn 48 hoog en met opzet smal: ze staan naast elkaar in de balk.
        fun gedeeld(naam: String) = GEDEELD.any { naam.contains(it, true) } || naam in setOf("NL", "EN", "NL, Nederlands", "EN, English")
    }
}
