// Eten toevoegen in één blad (22/12/2026, nrs. 2, 10 en 25). De plus van een maaltijd opent het: zoeken, vier knoppen, wat
// de klant gisteren at en wat hij vaak eet. Wat hij daar kiest, komt er als een stap bovenop, en terug gaat altijd één stap:
// zo staat hij na elke keuze weer bij de vier knoppen (Max, 23/12/2026). Dit bestand weet waar hij staat en wat hij al
// koos; de schermen staan in VoedingEtenBlad.kt, VoedingPortieBlad.kt, VoedingZoekBlad.kt, StreepjescodeScherm.kt en
// FotoScherm.kt. Zoals VoedingFlow in VoedingZoekBlad.swift.
package com.mdkpersonalcoaching.loggen

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.delay
import kotlinx.serialization.json.JsonObject

/** Hoort bij het model: wijzigt de lettergrootte terwijl het blad openstaat, dan staat alles er nog. */
class VoedingFlow(private val model: VoedingModel, kern: Kern, scope: CoroutineScope) {
    enum class Stap { ETEN, PORTIE, RECEPT, EIGEN, STREEPJESCODE, SCANNER, MAALTIJDEN, FOTO, TEKST, KLOPT }
    /** Eén scherm van het blad: het hoeveelste het is, en welk. Nummer 0 is het eerste scherm, met de vier knoppen. */
    data class Trede(val nummer: Int, val stap: Stap)

    /** Een maaltijd in opbouw: meerdere producten die samen als één maaltijd in de dag komen. */
    class Opbouw(val items: List<JsonObject>, val naam: String = "", val bewaren: Boolean = true) {
        val kcal get() = VoedingReken.som(items).kcal
        /** Zonder eigen naam: de producten achter elkaar. */
        val volleNaam get() = naam.trim().ifEmpty { items.joinToString(", ") { it["name"].tekst.orEmpty() }.take(200) }
    }

    /** Een recept uit het kookboek waar de klant een portie van kiest. `bewaard`: het staat ook in Mijn maaltijden. */
    class ReceptKeuze(val recept: VoedingRecept, portie: String) {
        var portie by mutableStateOf(portie)
        var bewaard by mutableStateOf(false)
    }

    /** Wat de klant bij "Eigen maaltijd" invult. Het blijft staan tot het bewaard is, ook als hij terugveegt of het blad sluit. */
    class Eigen {
        var nu by mutableStateOf(Etiket())
        /** Zo staat ze al in Mijn maaltijden: wie van de portie terugkomt en niets wijzigt, bewaart geen tweede. */
        var bewaard: Etiket? = null
        fun leeg() { nu = Etiket(); bewaard = null }
    }

    /** Merkproducten bij een zoekterm: pas na een tik, nooit tijdens het typen. */
    sealed interface Merk {
        data object Bezig : Merk
        class Fout(val tekst: String) : Merk
        class Klaar(val items: List<Voedingsmiddel>, val status: String?) : Merk
    }

    /** Eén zoekresultaat zoals het op het scherm staat: met de portie van vorige keer, klaar om toe te voegen. */
    class Aanbod(val product: Voedingsmiddel, val naam: String, val onder: String, val item: JsonObject, val vorige: JsonObject?)

    /** Wat een plusje toont: bezig, of even een vinkje. */
    class Plus(val klaar: Boolean)

    var open by mutableStateOf(false); private set
    /** De stappen bovenop het eerste scherm. */
    private var pad by mutableStateOf<List<Stap>>(emptyList())
    /** Alles waar de klant nog naar terug kan, het scherm van nu als laatste. Een foto die openstaat, ligt altijd bovenaan. */
    val tredes get() = (listOf(Stap.ETEN) + pad + if (model.foto.open) listOf(Stap.FOTO) else emptyList()).mapIndexed(::Trede)
    val trede get() = tredes.last()
    val vorige get() = tredes.dropLast(1).lastOrNull()
    var maaltijd by mutableStateOf(Maaltijd.nu())
    /** Wat de klant zocht, blijft staan als hij iets anders kiest en terugkomt. Een ingrediënt voor zijn lijst zoekt hij apart. */
    private var vraagDag by mutableStateOf(""); private var vraagLijst by mutableStateOf("")
    var vraag: String
        get() = if (voorLijst) vraagLijst else vraagDag
        set(nieuw) { if (voorLijst) vraagLijst = nieuw else vraagDag = nieuw }
    val merk = mutableStateMapOf<String, Merk>()
    val plusjes = mutableStateMapOf<String, Plus>()
    var opbouw by mutableStateOf<Opbouw?>(null); private set
    /** Zoekt de klant een ingrediënt voor de lijst die hij nakijkt ("Klopt dit?")? Dan komt wat hij kiest daarin. */
    val voorLijst get() = Stap.ETEN in pad
    /** Gewoon iets bij de dag zetten: geen maaltijd in opbouw en geen lijst. */
    val los get() = opbouw == null && !voorLijst

    /** "Zelfde als gisteren" en "Vaak bij je lunch"; leeg zolang ze nog onderweg zijn. */
    var eten by mutableStateOf<VoedingVaak?>(null); private set
    /** De dagen op dit toestel: daaruit komt de portie van vorige keer. */
    private var dagen by mutableStateOf<List<VoedingVaak.Dag>>(emptyList())

    var keuze by mutableStateOf<VoedingKeuze?>(null); private set
    var hoeveel by mutableStateOf(1.0)
    /** Kan de klant van dit product een maaltijd maken? Niet van een maaltijd die hij al bewaard had. */
    var vanProduct by mutableStateOf(true); private set
    var recept by mutableStateOf<ReceptKeuze?>(null); private set
    val eigen = Eigen()

    /** Wat er nu bewaard wordt: de keuze, het recept, de maaltijd in opbouw, het etiket of de lijst van "Klopt dit?". */
    private val onderweg = mutableStateListOf<Any>()
    fun bewaart(wat: Any?) = onderweg.any { it === wat }
    /** Wat het scherm van nu kan bewaren. */
    private val hier: Any? get() = when (trede.stap) {
        Stap.ETEN -> opbouw.takeIf { !voorLijst }; Stap.PORTIE -> keuze; Stap.RECEPT -> recept; Stap.EIGEN -> eigen; Stap.KLOPT -> beschrijving.nakijk; else -> null
    }
    /** Het scherm van nu bewaart net iets: tot dat klaar is, gaat het geen stap terug. Het kruisje werkt wel. */
    val bezig get() = bewaart(hier)
    /** De hoeveelste keer het blad opengaat. */
    private var beurt = 0
    var fout by mutableStateOf<String?>(null)

    // Veegde de klant intussen terug, dan blijft hij waar hij is: zijn lijst wacht achter dezelfde beschrijving.
    val beschrijving = VoedingBeschrijving(kern, scope, "maaltijdtekst-dag-${kern.sessie.tokens?.userId.orEmpty()}") { if (trede.stap == Stap.TEKST) naar(Stap.KLOPT) }
    val code = StreepjescodeStand(model) { if (trede.stap == Stap.STREEPJESCODE) kiesProduct(it) }

    // --- openen, sluiten, terug

    fun start(m: Maaltijd) {
        pad = emptyList(); maaltijd = m; vraagDag = ""; vraagLijst = ""; fout = null; plusjes.clear(); beschrijving.vers(); beurt++; open = true
        eten = null
        val keer = beurt
        model.taak { dagen = model.dagenOpToestel() }
        model.taak { model.eten(m) { if (keer == beurt && maaltijd == m) eten = it } }
    }
    fun sluit() { open = false }
    /** Het kruisje: wie een ingrediënt zocht voor zijn lijst, komt weer bij die lijst uit. Een foto gaat mee dicht, en blijft klaarstaan. */
    fun kruis() { if (model.foto.open) model.foto.sluit(); if (voorLijst) naarLijst(null) else sluit() }
    /** Eén stap terug. Op het eerste scherm sluit het blad (Blad.kt). */
    fun terug() {
        if (bezig) return
        fout = null
        if (model.foto.open) model.foto.sluit() else pad = pad.dropLast(1)
    }
    /** Een stap verder. Ligt dat scherm al onder dit, dan gaat het daarnaar terug. */
    fun naar(nieuw: Stap) {
        fout = null
        val plaats = pad.indexOf(nieuw)
        if (plaats >= 0) { pad = pad.take(plaats + 1); return }
        if (nieuw == Stap.STREEPJESCODE) code.begin()
        if (nieuw == Stap.EIGEN && eigen.nu == eigen.bewaard) eigen.leeg()
        pad = pad + nieuw
    }
    /** Terug bij het eerste scherm, met een leeg zoekveld: het volgende product voor de maaltijd in opbouw. */
    private fun vooraan() { pad = emptyList(); vraagDag = ""; fout = null }

    /** Hoe het scherm onder `dit` heet, voor de knop "‹ Lunch"; op het eerste scherm is er geen. */
    fun terugNaam(dit: Trede): String? = tredes.getOrNull(dit.nummer - 1)?.let { onder ->
        when (onder.stap) {
            Stap.ETEN -> if (onder.nummer > 0) t("Ingrediënt toevoegen") else if (opbouw != null) t("Maaltijd samenstellen") else maaltijd.label
            Stap.MAALTIJDEN -> t("Mijn maaltijden"); Stap.STREEPJESCODE -> t("Streepjescode"); Stap.EIGEN -> t("Eigen maaltijd")
            Stap.TEKST -> t("Wat heb je gegeten?"); Stap.KLOPT -> t("Klopt dit?"); else -> t("Terug")
        }
    }

    // --- zoeken

    /** Een product zoals het in de lijst staat, met de portie die de klant er de vorige keer van nam. */
    fun aanbod(p: Voedingsmiddel): Aanbod {
        val maten = model.maten; val inGram = model.portie.inGram; val vorige = VoedingVaak.vorigeKeer(p, dagen, eten?.vaak.orEmpty())
        p.recept?.let { r -> val item = vorige ?: r.item(r.standaard); return Aanbod(p, p.naam, t("Recept, {kcal} kcal", "kcal" to VoedingTekst.heel(Macro.van(item).kcal)), item, vorige) }
        val maat = maten.van(p); val gram = maten.startGram(p, vorige, inGram); val item = VoedingBasis.vanProduct(p).met(gram)
        return Aanbod(p, VoedingMaten.naamZonderMaat(p.naam, maat), "${VoedingMaten.portieTekst(gram, maat, inGram, p.eenheid)}, ${VoedingTekst.kcal(Macro.van(item).kcal)}", item, vorige)
    }

    private fun term(tekst: String) = tekst.trim().lowercase()
    fun merkVoor(tekst: String) = merk[term(tekst)]
    fun zoekMerk(tekst: String) {
        val k = term(tekst)
        if (k.length < 2 || merk[k] is Merk.Bezig) return
        merk[k] = Merk.Bezig
        model.taak { merk[k] = try { model.zoekMerk(tekst.trim()).let { (items, status) -> Merk.Klaar(items, status) } } catch (f: AppFout) { Merk.Fout(f.alleenMetInternet()) } }
    }

    // --- een tik op een plusje: meteen toegevoegd

    /** Een tweede tik terwijl de eerste nog bezig is, telt niet. Lukt het, dan staat er even een vinkje. */
    private fun plus(sleutel: String, werk: suspend () -> Boolean) {
        if (plusjes[sleutel]?.klaar == false) return
        plusjes[sleutel] = Plus(false)
        model.taak {
            if (!werk()) { plusjes.remove(sleutel); return@taak }
            val klaar = Plus(true); plusjes[sleutel] = klaar
            delay(VINKJE)
            if (plusjes[sleutel] === klaar) plusjes.remove(sleutel)
        }
    }

    fun plusProduct(a: Aanbod) = plus(a.product.id) { voeg(listOf(a.item)) }
    fun plusVaak(plaats: Int, rij: VoedingVaak.Rij) = plus("vaak-$plaats") { bijDag(listOf(rij.data)) }
    fun plusGisteren(g: VoedingVaak.Gisteren) = plus("gisteren") { bijDag(g.rijen) }
    /** Een maaltijd uit Mijn maaltijden: één portie. */
    fun plusBewaard(m: BewaardeMaaltijd) = plus("bewaard-${m.id}") { voeg(m.itemsVoorDag(1.0), m.naam) }

    /** Registraties van eerder, opnieuw op de gekozen dag. */
    private suspend fun bijDag(rijen: List<JsonObject>) = model.zetErbij(rijen.map { VoedingVaak.klaarOmTeBewaren(it, model.datum, maaltijd) }).also { if (it) dagen = model.dagenOpToestel() }

    private suspend fun voeg(items: List<JsonObject>, naam: String? = null): Boolean = when {
        voorLijst -> { naarLijst(items.first()); true }
        opbouw != null -> inOpbouw(items)
        else -> model.zetErbij(listOf(model.rij(items, maaltijd, naam))).also { if (it) dagen = model.dagenOpToestel() }
    }

    // --- de hoeveelheid kiezen

    fun kiesProduct(p: Voedingsmiddel) {
        val vorige = VoedingVaak.vorigeKeer(p, dagen, eten?.vaak.orEmpty()); val r = p.recept
        if (r == null) { kies(VoedingKeuze.product(p, model.maten, model.portie.inGram, vorige)); return }
        recept = ReceptKeuze(r, vorige["sourceId"].tekst?.substringAfterLast(':')?.takeIf { it in r.porties } ?: r.standaard); naar(Stap.RECEPT)
    }
    fun kiesVaak(rij: VoedingVaak.Rij) = kies(VoedingKeuze.eerder(rij, model.maten))
    fun kiesBewaard(m: BewaardeMaaltijd) = kies(VoedingKeuze.bewaard(m), product = false)
    private fun kies(k: VoedingKeuze, product: Boolean = true) { keuze = k; hoeveel = k.basis.start; vanProduct = product; naar(Stap.PORTIE) }

    /** De knop van het portieblad. */
    fun voegKeuzeToe() { val k = keuze ?: return; voegItemsToe(k, k.items(hoeveel), k.maaltijdNaam) }
    fun voegReceptToe() { val r = recept ?: return; voegItemsToe(r, listOf(r.recept.item(r.portie)), null) }
    private fun voegItemsToe(wat: Any, items: List<JsonObject>, naam: String?) {
        if (voorLijst) naarLijst(items.first())
        else if (opbouw == null) zetInDag(wat, model.rij(items, maaltijd, naam))
        else if (inOpbouw(items, melden = false)) vooraan()
    }

    /** Een recept bewaren in Mijn maaltijden, zonder het bij de dag te zetten. */
    fun bewaarRecept() {
        val r = recept ?: return
        if (!r.bewaard) werk(r, { it.alleenMetInternet() }) { model.bewaarMaaltijd(r.recept.item(r.portie)["name"].tekst, listOf(r.recept.ingredient(r.portie))); r.bewaard = true }
    }

    // --- bewaren

    /**
     * Bewaart `wat`. Het loopt door als de klant het blad sluit. `staat` zegt of hij er nog naar kijkt: deed hij intussen iets
     * anders, dan blijft dat zoals het is, en leest hij in de balk onderaan dat het niet lukte.
     */
    private fun werk(wat: Any, mislukt: (AppFout) -> String, meld: (String) -> Unit = { fout = it }, doe: suspend (staat: () -> Boolean) -> Unit) {
        if (bewaart(wat)) return
        // Een maaltijd in opbouw staat op het eerste scherm: wie het blad intussen opnieuw opende, kwam voor iets anders.
        val keer = beurt; val staat = { open && hier === wat && (keer == beurt || wat !is Opbouw) }
        onderweg += wat; fout = null
        model.taak {
            try { doe(staat) }
            catch (f: AppFout) { mislukt(f).let { if (staat()) meld(it) else model.terug.toon(it) } }
            finally { onderweg.removeAll { it === wat } }
        }
    }

    private fun zetInDag(wat: Any, rij: JsonObject, mislukt: (AppFout) -> String = { t("Opslaan mislukt: {fout}", "fout" to it.tekst) }, meld: (String) -> Unit = { fout = it }, klaar: () -> Unit = {}) =
        werk(wat, mislukt, meld) { staat ->
            val (bij, f) = model.voegToe(listOf(rij))
            if (f != null) throw f
            val nog = staat()
            klaar(); if (nog) sluit()
            model.meldToegevoegd(bij)
        }

    // --- een maaltijd in opbouw

    fun maakMaaltijd() { val k = keuze ?: return; opbouw = Opbouw(k.items(hoeveel)); vooraan() }
    private fun inOpbouw(items: List<JsonObject>, melden: Boolean = true): Boolean {
        val o = opbouw?.takeIf { !bewaart(it) } ?: return false
        if (o.items.size + items.size > VoedingNakijkRegels.HOOGSTENS) { t("Een maaltijd telt hoogstens {n} producten.", "n" to VoedingNakijkRegels.HOOGSTENS).let { if (melden) model.terug.toon(it) else fout = it }; return false }
        opbouw = Opbouw(o.items + items, o.naam, o.bewaren)
        if (melden) model.terug.toon(t("Toegevoegd")) { haalUitOpbouw(items) }
        return true
    }
    /** "Zet terug": van elk product dat net bijkwam gaat het laatste weg. Wat de klant intussen zelf weghaalde, telt niet mee. */
    private fun haalUitOpbouw(items: List<JsonObject>) = zetOpbouw { o ->
        val rest = o.items.toMutableList()
        for (item in items.reversed()) rest.indexOfLast { vingerafdruk(it) == vingerafdruk(item) }.let { if (it >= 0) rest.removeAt(it) }
        Opbouw(rest, o.naam, o.bewaren)
    }
    /** Zonder producten is er geen maaltijd meer. Terwijl ze bewaard wordt, wijzigt er niets aan. */
    private fun zetOpbouw(nieuw: (Opbouw) -> Opbouw) { opbouw?.takeIf { !bewaart(it) }?.let { o -> opbouw = nieuw(o).takeIf { it.items.isNotEmpty() } } }
    fun haalUitOpbouw(plaats: Int) = zetOpbouw { o -> Opbouw(o.items.filterIndexed { i, _ -> i != plaats }, o.naam, o.bewaren) }
    fun noemOpbouw(naam: String) = zetOpbouw { Opbouw(it.items, naam.take(200), it.bewaren) }
    fun bewarenOpbouw(aan: Boolean) = zetOpbouw { Opbouw(it.items, it.naam, aan) }
    fun stopOpbouw() { opbouw = null; fout = null }
    fun voegOpbouwToe() { val o = opbouw ?: return; zetInDag(o, model.rij(o.items, maaltijd, o.volleNaam, o.bewaren)) { opbouw = null } }

    // --- "Klopt dit?"

    fun zoekVoorLijst() { vraagLijst = ""; naar(Stap.ETEN) }
    private fun naarLijst(item: JsonObject?) { item?.let { beschrijving.nakijk?.voegBij(it) }; naar(Stap.KLOPT) }
    fun bewaarLijst(lijst: VoedingNakijk) {
        if (bewaart(lijst)) return
        val rij = try { lijst.rij(model.datum, maaltijd) } catch (f: AppFout) { lijst.fout = f.tekst; return }
        lijst.fout = null
        zetInDag(lijst, rij, VoedingTekst::nietOpgeslagen, { lijst.fout = it }) { beschrijving.bewaard(lijst) }
    }

    // --- een eigen maaltijd (het etiket overtypen)

    /** Bewaren in Mijn maaltijden. `loggen`: daarna meteen het portieblad ervan. */
    fun bewaarEigen(naam: String, gram: Double, m: Macro, loggen: Boolean) {
        val invoer = eigen.nu
        werk(eigen, { it.alleenMetInternet() }) { staat ->
            if (eigen.bewaard != invoer) { model.bewaarMaaltijd(naam, listOf(VoedingEigen.item(naam, gram, m))); eigen.bewaard = invoer }
            val product = if (loggen && staat()) Voedingsmiddel.lees(VoedingEigen.product(naam, gram, m), "zelf-$naam") else null
            if (product != null) { kies(VoedingKeuze.product(product, model.maten, true)); return@werk }
            if (staat()) sluit()
            if (eigen.nu == invoer) eigen.leeg()
            model.terug.toon(t("{naam} staat nu in Mijn maaltijden.", "naam" to naam))
        }
    }

    private companion object { const val VINKJE = 1600L }
}

/** Wat er op het etiket staat, zoals de klant het typte: voor één portie. */
data class Etiket(val naam: String = "", val portie: String = "", val kcal: String = "", val eiwit: String = "", val kh: String = "", val vet: String = "", val vezels: String = "")

/** Een eigen maaltijd zoals ze bewaard wordt, en als product om er een portie van te loggen. */
object VoedingEigen {
    private fun macros(m: Macro) = listOf("kcal" to m.kcal, "eiwit" to m.eiwit, "vet" to m.vet, "kh" to m.kh, "vezels" to m.vezels).associate { (veld, n) -> veld to getalJson(n) }
    fun item(naam: String, gram: Double, m: Macro) = JsonObject(mapOf("name" to js(naam), "grams" to getalJson(gram)) + macros(m))
    fun product(naam: String, gram: Double, m: Macro) = JsonObject(mapOf("name" to js(naam), "portie" to JsonObject(mapOf("grams" to getalJson(gram), "unit" to js("g"))), "macros" to JsonObject(macros(m))))
}
