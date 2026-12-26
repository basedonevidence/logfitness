// De koppeling met Health Connect: aan of uit, en wat er bij het openen van de app gelezen en verstuurd wordt. Broer van
// ios/MDKLoggen/GezondheidKoppeling.swift; het rekenen staat in GezondheidRegels.kt, het lezen in GezondheidBron.kt.
//
//   - Uit tot de klant er uitdrukkelijk mee instemt (GezondheidScherm.kt). Daarna vraagt Android zelf nog wat de app
//     mag lezen.
//   - Lezen bij het openen van de app, hoogstens om het kwartier. Nooit op de achtergrond.
//   - De waarden gaan naar één adres (POST /api/v2/log/gezondheid). Daar komen ze in het dagboek van die dag; wat de
//     klant zelf invulde, blijft staan. Die regel staat op de server.
//   - Uitzetten stopt meteen, ook een lezing die bezig is.
//
// Privacy: op het toestel staan geen metingen, enkel de keuze, wanneer er laatst gelezen is, hoeveel waarden de server
// bewaarde en een controlegetal per verstuurde waarde. Alles hangt aan de gebruiker en gaat weg bij uitloggen: een
// andere klant op hetzelfde toestel begint op "uit".
package com.mdkpersonalcoaching.loggen

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import java.time.Instant
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

class GezondheidKoppeling(private val kern: Kern, val bron: GezondheidBron, private val nu: () -> Long = System::currentTimeMillis) {
    var aan by mutableStateOf(false); private set
    var bezig by mutableStateOf(false); private set
    var fout by mutableStateOf<String?>(null); private set
    var stand by mutableStateOf(BronStand.KLAAR); private set
    /** Wat Health Connect de app laat lezen. Leeg zolang er niet gekeken is. */
    var mag by mutableStateOf<Set<GezondheidSoort>?>(null); private set
    /** Hoe vaak na elkaar de klant het venster van Android sloot zonder iets toe te staan. Na twee keer toont Android het niet meer. */
    var geweigerd by mutableStateOf(0); private set
    /** Wanneer er laatst gelezen is (ms), en wat de server toen met de waarden deed. */
    var laatst by mutableStateOf<Long?>(null); private set
    var uitkomst by mutableStateOf<GezondheidUitkomst?>(null); private set
    /** Per soort de laatste dag met een waarde. Alleen in het geheugen. */
    var cijfers by mutableStateOf<Map<GezondheidSoort, GezondheidCijfer>>(emptyMap()); private set
    var gelezen by mutableStateOf(false); private set

    private var gebruiker: String? = null
    private var poging: Long? = null
    private var taak: Job? = null
    /**
     * De klant stemde in, maar Android liet nog niets toe: komt hij terug uit de instellingen, dan gaat het alsnog aan.
     * Ook als Android de app intussen sloot: zijn ja staat op het toestel.
     */
    private var akkoord = false

    private fun sleutel(naam: String) = "gezondheid-$naam-$gebruiker"
    private fun lees(naam: String) = kern.geheugen.lees(sleutel(naam))
    private fun schrijf(naam: String, waarde: String) = kern.geheugen.schrijf(sleutel(naam), waarde)

    /** De keuze van wie nu aangemeld is. Een andere gebruiker: alles opnieuw. */
    private fun neem() {
        val wie = kern.sessie.tokens?.userId
        if (wie == gebruiker) return
        taak?.cancel(); taak = null
        gebruiker = wie; poging = null
        bezig = false; fout = null; mag = null; cijfers = emptyMap(); gelezen = false
        val rij = if (wie == null) null else lees("stand")?.let(::leesJson)
        aan = rij["aan"].waar == true
        laatst = rij["laatst"].getal?.toLong()
        uitkomst = rij["bewaard"].getal?.let { GezondheidUitkomst(it.toInt(), rij["overgeslagen"].getal?.toInt() ?: 0, rij["ongewijzigd"].getal?.toInt() ?: 0) }
        geweigerd = if (wie == null) 0 else lees("geweigerd")?.toIntOrNull() ?: 0
        akkoord = !aan && wie != null && lees("akkoord")?.let(::leesJson)["tekst"].tekst == INSTEMMING
    }

    private fun bewaarStand() = schrijf("stand", buildJsonObject {
        put("aan", aan); laatst?.let { put("laatst", it) }
        uitkomst?.let { put("bewaard", it.bewaard); put("overgeslagen", it.overgeslagen); put("ongewijzigd", it.ongewijzigd) }
    }.toString())

    // --- voor de app

    /** Bij het openen van de app. Doet niets als de klant de koppeling niet aanzette. */
    fun geopend() = start(false)

    private fun start(gedwongen: Boolean) {
        neem()
        if (!aan || taak?.isActive == true) return
        taak = kern.scope.launch { haalOp(gedwongen) }
    }

    /** Bij uitloggen: niets leest of verstuurt nog. Wat op het toestel stond, wist de sessie zelf. */
    fun stop() {
        taak?.cancel(); taak = null
        gebruiker = null; aan = false; bezig = false; akkoord = false; poging = null
        fout = null; mag = null; laatst = null; uitkomst = null; cijfers = emptyMap(); gelezen = false; geweigerd = 0
    }

    // --- voor het scherm

    /** Bij het openen van het scherm en bij terugkeer uit een ander scherm van Android: hoe staan we ervoor? */
    suspend fun kijk() {
        neem()
        stand = bron.stand()
        if (gebruiker == null || stand != BronStand.KLAAR || !(aan || akkoord)) return
        val wat = try { bron.mag() } catch (f: AppFout) { fout = f.tekst; return }
        val eerder = mag; mag = wat
        // Kwam er nog niets binnen, of liet de klant net iets anders toe, dan wacht de app het kwartier niet af: hij komt
        // misschien net terug uit Health Connect of uit zijn andere app.
        if (akkoord && !aan && wat.isNotEmpty()) zetAan() else if (aan && (cijfers.isEmpty() || eerder != null && wat != eerder)) start(true)
    }

    /**
     * De klant las wat de app leest, waarvoor en wie het ziet, en zei ja. Geeft `true` als Android nog moet vragen wat
     * de app mag lezen; daarna volgt `naVraag`.
     */
    suspend fun stemIn(): Boolean {
        neem()
        if (gebruiker == null) return false
        fout = null; stand = bron.stand()
        if (stand != BronStand.KLAAR) return false
        akkoord = true
        // Wanneer en waarop de klant ja zei.
        schrijf("akkoord", buildJsonObject { put("op", Instant.ofEpochMilli(nu()).toString()); put("tekst", INSTEMMING) }.toString())
        val wat = try { bron.mag() } catch (f: AppFout) { fout = f.tekst; return false }
        mag = wat
        if (wat.size == GezondheidSoort.entries.size) { zetAan(); return false }
        return true
    }

    /** Het venster van Android is dicht. Wat de klant toeliet, telt; liet hij niets toe, dan blijft het uit. */
    suspend fun naVraag() {
        neem()
        if (!akkoord) return
        val wat = try { bron.mag() } catch (f: AppFout) { fout = f.tekst; return }
        mag = wat
        if (wat.isEmpty()) { geweigerd++; schrijf("geweigerd", "$geweigerd") } else zetAan()
    }

    private fun zetAan() {
        akkoord = false; geweigerd = 0; kern.geheugen.wis(sleutel("geweigerd"))
        aan = true; bewaarStand()
        start(true)
    }

    /** Uitzetten: meteen stoppen met lezen en vergeten wat er verstuurd is. Het dagboek blijft zoals het is. */
    fun zetUit() {
        taak?.cancel(); taak = null
        aan = false; bezig = false; akkoord = false; poging = null
        fout = null; laatst = null; uitkomst = null; cijfers = emptyMap(); gelezen = false
        listOf("stand", "akkoord", "merken").forEach { kern.geheugen.wis(sleutel(it)) }
    }

    /** De knop "Nu ophalen". */
    fun nuOphalen() = start(true)

    // --- lezen en versturen

    /** Lezen, en versturen wat veranderde. Vanzelf hoogstens één keer per kwartier. */
    suspend fun haalOp(gedwongen: Boolean = false) {
        neem()
        val wie = gebruiker ?: return
        if (!aan || bezig) return
        (poging ?: laatst)?.let { if (!gedwongen && nu() - it in 0 until PAUZE) return }
        fun gestopt() = !aan || wie != gebruiker || wie != kern.sessie.tokens?.userId
        bezig = true; poging = nu(); fout = null
        try {
            stand = bron.stand()
            if (stand != BronStand.KLAAR) return
            val wat = bron.mag()
            if (gestopt()) return
            mag = wat
            if (wat.isEmpty()) return
            val vandaag = GezondheidRegels.dag(Instant.ofEpochMilli(nu()))
            val dagen = GezondheidRegels.dagen(bron.lees(vandaag, wat), vandaag)
            if (gestopt()) return
            cijfers = GezondheidRegels.laatste(dagen); gelezen = true
            val eerder = lees("merken")?.let(::leesJson).let { it as? JsonObject }.orEmpty().mapValues { it.value.tekst.orEmpty() }
            var telling = GezondheidUitkomst()
            GezondheidRegels.gewijzigd(dagen, eerder, wie).chunked(GezondheidRegels.MAX_DAGEN).forEach { deel ->
                telling += GezondheidRegels.uitkomst(Api(kern.sessie).post("log/gezondheid", GezondheidRegels.verzoek(deel)))
                if (gestopt()) return
            }
            schrijf("merken", JsonObject(GezondheidRegels.merken(dagen, wie).mapValues { JsonPrimitive(it.value) }).toString())
            laatst = nu(); uitkomst = telling; bewaarStand()
            // Er kwam iets bij in het dagboek: een scherm dat open staat, leest opnieuw.
            if (telling.bewaard > 0) kern.ververs.tryEmit(Unit)
        } catch (f: AppFout) {
            if (!gestopt()) fout = f.tekst
        } finally {
            if (wie == gebruiker) bezig = false
        }
    }

    companion object {
        const val PAUZE = 15 * 60 * 1000L
        /** De versie van de tekst waar de klant ja op zegt (GezondheidScherm.kt). Wijzigt de inhoud, wijzig dan ook dit. */
        const val INSTEMMING = "2026-12-22"
    }
}
