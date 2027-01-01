package com.mdkpersonalcoaching.loggen

import androidx.compose.ui.test.click
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasStateDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTouchInput
import com.mdkpersonalcoaching.loggen.Nep.Companion.json
import java.io.File
import mockwebserver3.RecordedRequest

/** Een toestel van gewone breedte dat hoog genoeg is om een hele pagina in één beeld te zien. */
const val LANG = "w412dp-h2300dp-420dpi"

/** Wat elke test van Progressie nodig heeft: een server met de gegevens van Sam. Alle gegevens zijn verzonnen. */
abstract class ProgressieProef : SchermProef() {
    private val data = File("../../data")
    protected fun dag(n: Int) = Progressie.terug(vandaag, n)
    protected fun ok(data: String) = """{"ok":true,"data":$data}"""

    protected var lid = true
    protected var verborgen = false
    protected val trainingsdagen = (0..88 step 1).filter { it % 7 in listOf(0, 2, 5) }

    private fun set(id: String, naam: String, reps: Int, kg: Double, bij: String = "") = """{"exercise_id":"$id","exercise_name":"$naam","reps":$reps,"weight_kg":$kg$bij}"""
    /** Drie keer per week, om de beurt A en B; de squat gaat traag vooruit, het bankdrukken staat stil. */
    protected fun training(n: Int): String {
        val squat = 87.5 - 2.5 * (n / 18); val i = trainingsdagen.indexOf(n)
        val sets = if (i % 2 == 0) listOf(
            set("ex_025", "Back Squat (barbell)", 7, squat, ""","rpe":8"""), set("ex_025", "Back Squat (barbell)", 7, squat - 2.5, ""","rpe":8,"notes":"Knieën goed naar buiten"""" ), set("ex_025", "Back Squat (barbell)", 8, squat - 7.5),
            set("ex_001", "Bench Press (Barbell)", 8, 60.0, ""","notes":"[Gewisseld van: Push-up]""""), set("ex_001", "Bench Press (Barbell)", 8, 60.0),
        ) else listOf(set("ex_002", "Deadlift (Barbell)", 5, 100.0 + 2.5 * (i % 3)), set("ex_002", "Deadlift (Barbell)", 5, 100.0), """{"exercise_id":"ex_cardio","exercise_name":"Roeien","duration_min":12.5,"distance_km":2.4,"rpe":6}""")
        return """{"id":"t$n","log_date":"${dag(n)}","data":{"workout_id":"w${i % 2}","workout_name":"Full Body ${if (i % 2 == 0) "A" else "B"}","sets":${sets.joinToString(",", "[", "]")}}}"""
    }
    protected fun eten(n: Int): String {
        val kcal = 1900 + (n * 137) % 700
        return """{"id":"o$n","log_date":"${dag(n)}","data":{"maaltijd":"ontbijt","items":[{"name":"Havermout","grams":60,"kcal":228,"eiwit":8.1,"kh":36,"vet":4.2,"vezels":6},{"name":"Skyr","grams":200,"kcal":126,"eiwit":22,"kh":8,"vet":0.4}]}},
            {"id":"a$n","log_date":"${dag(n)}","data":{"maaltijd":"diner","items":[{"name":"Kip met rijst","grams":450,"kcal":${kcal - 354},"eiwit":112,"kh":160,"vet":48,"vezels":14}]}}"""
    }
    /** Vraagt de app alles op ("All time"), of enkel de laatste 90 dagen? */
    protected fun alles(r: RecordedRequest) = r.url.queryParameter("and") == null
    protected fun rijen(lijst: List<Any>) = lijst.joinToString(",", "[", "]")

    protected val doelRij get() = """{"id":4,"valid_from":"${dag(30)}","data":{"doel_gewicht_kg":78.2,"doel_vet_pct":18,"doel_oefening":"Back Squat (barbell)","doel_oefening_kg":100,"doel_workouts_jaar":150,"target_stappen":10000,"onderhoud_kcal":2500,"target_kcal":2300,"target_eiwit_g":165,"target_kh_g":240,"target_vet_g":75,"target_vezels_g":30,"adherence":{"workouts_per_week":3},"authored_by":"coach"}}"""
    protected fun kaarten() = """{"vandaag":"$vandaag","nieuw":false,"coach":{"id":1,"datum":"${dag(2)}","regel":"Sterke week, Sam. Hou de squat nog twee keer op 87,5 kg."},
        "zin":{"soort":"kracht","tekst":"Je back squat ging in drie maanden van 75 naar 87,5 kg."},"gewicht_verborgen":$verborgen,"kaarten":{
        "gewicht":{"getal":"81,3 kg","zin":"1,6 kg minder, doel 78,2","grafiek":{"vorm":"lijn","punten":[82.9,82.8,82.9,82.6,82.4,82.5,82.2,82,82.1,81.8,81.6,81.5,81.3],"doel":78.2}},
        "kracht":{"getal":"Gaat vooruit","zin":"5 van je 9 oefeningen","grafiek":{"vorm":"lijn","punten":[75,75,77.5,77.5,80,80,82.5,82.5,85,85,87.5],"doel":null}},
        "training":{"getal":"3 per week","zin":"zoals afgesproken","grafiek":{"vorm":"staaf","punten":[2,3,3,2,3,3,3,1,3,3,4,3,2],"doel":3}},
        "voeding":{"getal":"142 g eiwit","zin":"gemiddeld per dag, doel 165","grafiek":{"vorm":"staaf","punten":[120,131,128,140,150,138,144,155,139,142,148,146],"doel":165}}}}"""
    private fun weging(n: Int) = 81.3 + n * 0.018 + listOf(0.4, -0.3, 0.1, -0.5, 0.2)[n % 5]

    protected fun start(leeg: Boolean = false): Kern = toon(server(leeg))
    /** De server met de gegevens van Sam; `leeg` is een klant die net begint. */
    protected fun server(leeg: Boolean = false): Kern {
        val kern = kern()
        nep.bij("/db/rest/v1/rpc/kompas_access_state") { json("""{"enabled":$lid}""") }
        nep.bij("/db/auth/v1/user") { r ->
            if (r.method == "PUT") { val nieuw = leesJson(r.body!!.utf8()); bewaard += "user PUT" to nieuw!!; nieuw["data"]["gewicht_verborgen"].waar?.let { verborgen = it } }
            json("""{"id":"u1","user_metadata":{"gewicht_verborgen":$verborgen}}""")
        }
        nep.bij("/data/exercises.json") { json(data.resolve("exercises.json").readText()) }
        for (w in listOf("man", "vrouw")) nep.bij("/data/spierkaart/$w.json") { json(data.resolve("spierkaart/$w.json").readText()) }
        if (leeg) {
            api("log/progressie") { ok("""{"vandaag":"$vandaag","nieuw":true,"coach":null,"zin":null,"kaarten":{"gewicht":null,"kracht":null,"training":null,"voeding":null},"gewicht_verborgen":false}""") }
            api("log/progressie-gewicht") { ok("""{"getal":null,"zin":null,"punten":[],"doel":null,"aantal":0}""") }; api("log/progressie-kracht") { ok("""{"oefeningen":[],"te_weinig":[],"aantal":0,"records":0,"trainingen":0}""") }
            api("log/doelen") { ok("""{"doelen":[]}""") }
            return kern
        }
        api("log/progressie") { ok(kaarten()) }
        api("log/progressie-gewicht") {
            val reeks = (0..88 step 4).reversed().map { Punt(dag(it), Progressie.rond1(weging(it))) }
            ok("""{"getal":"81,3 kg","zin":"1,6 kg minder in 90 dagen","doel":78.2,"aantal":41,"punten":${rijen(ProgressieDetail.metGemiddelde(reeks).map { """{"datum":"${it.datum}","kg":${it.kg},"gemiddelde":${it.gemiddelde}}""" })}}""")
        }
        api("log/progressie-kracht") {
            fun o(id: String, naam: String, groep: String, tekst: String) = """{"id":"$id","naam":"$naam","groep":"$groep","tekst":"$tekst","punten":[]}"""
            ok("""{"oefeningen":${rijen(listOf(
                o("ex_025", "Back Squat (barbell)", "vooruit", "87,5 kg × 7, op 21 december"), o("ex_002", "Deadlift (Barbell)", "vooruit", "105 kg × 5, op 19 december"), o("ex_040", "Lat Pulldown", "vooruit", "62,5 kg × 9, op 19 december"),
                o("ex_001", "Bench Press (Barbell)", "gelijk", "60 kg × 8, op 21 december"), o("ex_050", "Leg Curl", "minder", "40 kg × 10, op 16 december")))},
                "te_weinig":[{"id":"ex_060","naam":"Face Pull","tekst":"20 kg × 15, op 2 december","punten":[]}],"aantal":6,"records":3,"trainingen":${trainingsdagen.size}}""")
        }
        api("log/doelen") { ok("""{"doelen":[{"soort":"gewicht","eenheid":"kg","doel":78.2,"huidig":81.3,"datum":"${dag(1)}","rest":3.1,"richting":"omlaag"},
            {"soort":"oefening","naam":"Back Squat (barbell)","eenheid":"kg","doel":100,"huidig":87.5,"datum":"${dag(0)}","rest":12.5,"richting":"omhoog","deel":0.875},
            {"soort":"workouts","jaar":"${vandaag.take(4)}","eenheid":"","doel":150,"huidig":${trainingsdagen.size},"rest":${150 - trainingsdagen.size},"richting":"omhoog","deel":0.26},{"soort":"stappen","eenheid":"","doel":10000,"huidig":null}]}""") }
        tabel("workout_logs") { rijen(trainingsdagen.map(::training)) }
        tabel("nutrition_logs") { r -> rijen((0..60).filter { it % 9 != 4 }.map(::eten) + if (alles(r)) (130..410 step 3).map(::eten) else emptyList()) }
        tabel("daily_logs") { rijen((0..88 step 4).map { """{"id":$it,"log_date":"${dag(it)}","data":{"gewicht":"${Progressie.rond1(weging(it))}","slaap":"7u10","slaapScore":"82","stappen":"9120","energie":"6","stress":"4","training":"Ja, krachttraining","notities":"Goed geslapen."}}""" }) }
        tabel("body_metrics") { """[{"id":1,"log_date":"${dag(2)}","data":{"weight":81.1,"fat_pct":20.2,"muscle":62,"waist_cm":84}},{"id":2,"log_date":"${dag(60)}","data":{"weight":82.6,"fat_pct":21.4,"muscle":62,"waist_cm":86.5}},{"id":3,"log_date":"${dag(200)}","data":{"weight":85.2,"fat_pct":23}}]""" }
        nep.bij("/db/rest/v1/targets") { r -> if (r.method == "POST") { bewaard += "targets POST" to leesJson(r.body!!.utf8())!!; json("""[{"id":5}]""", 201) } else json("[$doelRij]") }
        tabel("feedback") { """[{"id":1,"log_date":"${dag(2)}","status":"published","data":{"text":"Sterke week, Sam. Hou de squat nog twee keer op 87,5 kg.\n\nLet onderaan de beweging op je knieën.","actions":"Drie trainingen deze week."}},{"id":2,"log_date":"${dag(11)}","status":"published","data":{"algemeen":"Goed begin."}}]""" }
        return kern
    }
    protected fun naarProgressie() { tik("Progressie") }
    /** Wat de app vooraf ophaalt, is binnen en bewaard. Naar je doelen vraagt ze als laatste: pas als kracht, gewicht, trainingen en metingen er zijn. */
    protected fun allesGelezen() = tot("alles gelezen") { nep.vragen.any { it.target.startsWith("/db/rest/v1/targets") } }
    /** Naar Progressie, tot ook alles onder de vier kaarten er staat. Eerder schuift wat daar staat nog weg onder de vinger. */
    protected fun naarOnder() { naarProgressie(); wacht("Van begin tot nu"); wacht("Alle spieren"); tot("de deelkaarten") { staat(hasContentDescription("Spieren delen")) } }
    /** Tikken op een grafiek, op een deel van haar breedte (van 0 tot 1). Nog eens op dezelfde plek, en het vakje is weg. */
    protected fun tikGrafiek(naam: String, x: Float, y: Float = 0.6f) = doe(hasContentDescription(naam, substring = true)).also { runCatching { it.performScrollTo() } }.performTouchInput { click(percentOffset(x, y)) }
    /** Wat er in het vakje staat: een schermlezer leest hetzelfde. */
    protected fun wachtVakje(naam: String, tekst: String) = tot("$naam: $tekst") { staat(hasContentDescription(naam, substring = true) and hasStateDescription(tekst)) }
    /** Een kaart op het hoofdscherm: haar naam staat ook in het menu, dus haar getal hoort erbij. */
    protected fun kaart(naam: String, getal: String) = doe(hasText(naam) and hasText(getal) and hasClickAction()).performScrollTo().performClick()
    protected fun terug(naar: String) = tikNaam("Terug naar $naar")
    /** Een blad gaat dicht met de terugknop van het toestel (of een veeg, of een tik ernaast). */
    protected fun dicht() { regel.waitForIdle(); regel.runOnUiThread { regel.activity.onBackPressedDispatcher.onBackPressed() }; regel.waitForIdle() }
}
