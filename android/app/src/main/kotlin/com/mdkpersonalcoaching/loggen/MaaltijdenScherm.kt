// Mijn maaltijden (22/12/2026, nr. 27): de eigen bibliotheek van de klant, zoals MaaltijdenScherm.swift en
// app/maaltijden.html. Elke kaart toont de naam, de kcal en één knop: "Toevoegen aan dag". De bestanddelen, delen met een
// QR-code en verwijderen staan er pas na een tik op de kaart.
package com.mdkpersonalcoaching.loggen

import android.content.ClipData
import android.graphics.Bitmap
import android.util.Base64
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.FilterQuality
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.platform.ClipEntry
import androidx.compose.ui.platform.LocalClipboard
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.google.zxing.BarcodeFormat
import com.google.zxing.EncodeHintType
import com.google.zxing.qrcode.QRCodeWriter
import com.google.zxing.qrcode.decoder.ErrorCorrectionLevel
import java.time.LocalDate
import java.util.UUID
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.add
import kotlinx.serialization.json.addJsonArray
import kotlinx.serialization.json.buildJsonArray

@Composable
fun MaaltijdenScherm(model: VoedingModel, terug: () -> Unit) {
    var zoek by rememberSaveable { mutableStateOf("") }
    var open by rememberSaveable { mutableStateOf(setOf<String>()) }
    var gebruik by remember { mutableStateOf<BewaardeMaaltijd?>(null) }
    var weg by remember { mutableStateOf<BewaardeMaaltijd?>(null) }
    var deel by remember { mutableStateOf<BewaardeMaaltijd?>(null) }
    var samenstellen by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) { model.laadMaaltijden() }
    val lijst = model.maaltijden; val fout = model.maaltijdenFout

    PaginaMetTerug(t("Mijn maaltijden"), t("Voeding"), terug) {
        Ruimte(4)
        GeleKnop(t("Maaltijd samenstellen")) { samenstellen = true }
        when {
            lijst == null && fout != null -> { Ruimte(4); PaginaFout(fout) { model.taak { model.laadMaaltijden() } } }
            lijst == null -> VoedingUitleg(t("Je maaltijden laden…"), Modifier.padding(top = 10.dp))
            lijst.isEmpty() -> VoedingUitleg(t("Nog geen maaltijden bewaard. Stel er een samen, of zet bij het loggen ‘Bewaar in Mijn maaltijden’ aan."), Modifier.padding(top = 10.dp))
            else -> {
                val zoekbaar = lijst.size >= ZOEKEN_VANAF; val zichtbaar = if (zoekbaar) lijst.filter { it.past(zoek) } else lijst
                if (zoekbaar) VoedingZoekVeld(zoek, t("Zoek in je maaltijden"), t("Zoek in je maaltijden"), Modifier.padding(top = 4.dp)) { zoek = it.take(80) }
                if (zichtbaar.isEmpty()) VoedingUitleg(t("Geen maaltijd gevonden."), Modifier.padding(top = 10.dp).semantics { liveRegion = LiveRegionMode.Polite })
                zichtbaar.forEach { m -> Kaart(m, model.maten, m.id in open, { open = if (m.id in open) open - m.id else open + m.id }, { gebruik = m }, { deel = m }) { weg = m } }
            }
        }
        // Zo dekt de balk met "Zet terug" de laatste knop niet af.
        Ruimte(40)
    }

    gebruik?.let { m -> val dicht = { gebruik = null }; Blad(dicht, m.opScherm) { GebruikBlad(model, m, dicht) } }
    deel?.let { m -> val dicht = { deel = null }; Blad(dicht, t("Deel je maaltijd")) { DeelBlad(model, m, dicht) } }
    if (samenstellen) SamenstelBlad(model) { samenstellen = false }
    weg?.let { m ->
        val dicht = { weg = null }
        VraagBlad(dicht, t("Maaltijd verwijderen?")) {
            VoedingUitleg(t("‘{naam}’ verdwijnt uit je bibliotheek. Eerdere registraties in je dagboek blijven bestaan.", "naam" to m.opScherm))
            Knop(t("Uit mijn bibliotheek verwijderen"), rood = true) {
                dicht()
                model.taak {
                    try { model.verwijderMaaltijd(m); model.terug.toon(t("{naam} verwijderd", "naam" to m.opScherm)) }
                    catch (f: AppFout) { model.terug.toon(t("Verwijderen mislukt: {fout}", "fout" to f.tekst)) }
                }
            }
            StilleKnop(t("Annuleren"), tik = dicht)
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Kaart(m: BewaardeMaaltijd, maten: VoedingMaten, isOpen: Boolean, wissel: () -> Unit, gebruik: () -> Unit, deel: () -> Unit, weg: () -> Unit) = Column(Modifier.fillMaxWidth().kaart().padding(start = 16.dp, end = 16.dp, top = 6.dp, bottom = 14.dp)) {
    val totaal = m.totalen(1.0)
    Row(
        Modifier.fillMaxWidth().clickable(onClickLabel = if (isOpen) t("Sluiten") else t("Bestanddelen, delen en verwijderen"), role = Role.Button, onClick = wissel)
            .semantics { stateDescription = if (isOpen) t("open") else t("dicht") }.heightIn(min = 56.dp),
        Arrangement.spacedBy(12.dp), Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f).padding(vertical = 6.dp)) {
            Tekst(m.opScherm, 18.sp, Modifier.semantics { heading() }, gewicht = FontWeight.SemiBold, regel = 23.sp)
            Tekst(VoedingTekst.kcal(totaal.kcal), 15.sp, kleur = Kleur.dim, regel = 20.sp)
        }
        Pijl(isOpen)
    }
    if (isOpen) Column(Modifier.padding(bottom = 12.dp)) {
        Tekst(VoedingTekst.macros(totaal), 15.sp, Modifier.padding(bottom = 8.dp), Kleur.dim, regel = 21.sp)
        m.items.forEach { item ->
            Row(Modifier.fillMaxWidth().lijnBoven().padding(vertical = 8.dp), Arrangement.spacedBy(12.dp)) {
                Tekst(maten.vanItem(item["name"].tekst.orEmpty()), 15.sp, Modifier.weight(1f), regel = 20.sp)
                Tekst(maten.portie(item, false), 15.sp, kleur = Kleur.dim, regel = 20.sp)
            }
        }
    }
    VoedingKnop(t("Toevoegen aan dag"), Modifier.fillMaxWidth(), label = t("{naam} toevoegen aan dag", "naam" to m.opScherm), tik = gebruik)
    if (isOpen) FlowRow(Modifier.fillMaxWidth().padding(top = 4.dp), Arrangement.SpaceBetween) {
        PaginaLink(t("Deel met een QR-code"), tik = deel)
        Box(Modifier.clip(RoundedCornerShape(8.dp)).clickable(role = Role.Button, onClick = weg).heightIn(min = 48.dp).semantics { contentDescription = t("Verwijder {naam}", "naam" to m.opScherm) }, Alignment.CenterStart) { Tekst(t("Verwijderen"), 16.sp, kleur = Kleur.stil, regel = 21.sp) }
    }
}

/** Opnieuw toevoegen aan een dag: hoeveel porties, welke dag, welke maaltijd. */
@Composable
private fun GebruikBlad(model: VoedingModel, m: BewaardeMaaltijd, sluit: () -> Unit) {
    val k = remember(m) { VoedingKeuze.bewaard(m) }
    var porties by remember { mutableStateOf(1.0) }
    var dag by remember { mutableStateOf(model.datum) }
    var moment by remember { mutableStateOf(Maaltijd.nu()) }
    var bezig by remember { mutableStateOf(false) }
    var fout by remember { mutableStateOf<String?>(null) }
    // Na een poging ligt alles vast: opnieuw proberen is dan dezelfde registratie, en maakt niets dubbel.
    var vast by remember { mutableStateOf(false) }
    val open = rememberNogOpen()
    val macro = k.macro(porties)
    VoedingVenster(sluit, m.opScherm, VoedingTekst.kcal(macro.kcal)) {
        Ruimte(20)
        HoeveelheidKiezer(k.basis, null, porties, false, {}) { if (!vast) porties = it }
        Tekst(VoedingTekst.macros(macro), 15.sp, Modifier.padding(top = 8.dp).fillMaxWidth(), Kleur.dim, regel = 21.sp, midden = true)
        VoedingLabel(t("Dag"), Modifier.padding(top = 20.dp, bottom = 6.dp))
        // Verleden vrij, tot en met morgen.
        Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(8.dp), Alignment.CenterVertically) {
            VoedingKnop(t("Vorige"), Modifier, !vast, t("Vorige dag")) { dag = LocalDate.parse(dag).minusDays(1).toString() }
            Tekst(VoedingTekst.dagLabel(dag), 16.sp, Modifier.weight(1f).semantics { liveRegion = LiveRegionMode.Polite }, midden = true, regel = 21.sp)
            VoedingKnop(t("Volgende"), Modifier, !vast && dag < VoedingTekst.morgen(), t("Volgende dag")) { dag = LocalDate.parse(dag).plusDays(1).toString() }
        }
        VoedingLabel(t("Maaltijd"), Modifier.padding(top = 16.dp, bottom = 6.dp))
        Pillen(Maaltijd.entries.map { it to it.label }, moment, t("Maaltijd")) { if (!vast) moment = it }
        MeldingRegel(fout, Modifier.padding(top = 14.dp))
        Ruimte(22)
        GeleKnop(when { bezig -> t("Bezig…"); vast -> t("Opnieuw proberen"); else -> t("Toevoegen aan dag") }, !bezig) {
            bezig = true; fout = null
            model.taak {
                val (bij, f) = model.voegToe(listOf(VoedingVaak.rij(k.items(porties), dag, moment, m.naam)))
                bezig = false
                if (f != null) VoedingTekst.nietOpgeslagen(f).let { if (open()) { fout = it; vast = true } else model.terug.toon(it) }
                else { if (open()) sluit(); model.meldToegevoegd(bij) }
            }
        }
    }
}

/** Een maaltijd delen: de code draagt enkel de naam, de ingrediënten en hun waarden (meal-model.js). */
object MaaltijdDelen {
    const val HOOGSTENS = 2200

    /** `[1, naam, [[naam, gram, kcal, eiwit, vet, kh, vezels], …]]`, als tekst die in een adres mag. */
    fun code(m: BewaardeMaaltijd): String {
        val inhoud = buildJsonArray { add(1); add(m.naam); addJsonArray { m.items.forEach { i -> addJsonArray { add(i["name"].tekst); BewaardeMaaltijd.VELDEN.forEach { v -> add(i[v] ?: JsonNull) } } } } }
        val code = Base64.encodeToString(inhoud.toString().toByteArray(), Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING)
        if (code.length > HOOGSTENS) throw AppFout(t("Deze maaltijd is te groot voor één QR-code. Deel een maaltijd met minder ingrediënten."))
        return code
    }

    fun link(basis: String, m: BewaardeMaaltijd) = "${basis.trimEnd('/')}/app/maaltijden.html#meal=${code(m)}"

    /** Zwart op wit, met een witte rand van vier vakjes: zo leest elke camera hem. Eén punt per vakje; het scherm vergroot. */
    fun qr(tekst: String): Bitmap {
        val m = QRCodeWriter().encode(tekst, BarcodeFormat.QR_CODE, 0, 0, mapOf(EncodeHintType.ERROR_CORRECTION to ErrorCorrectionLevel.M, EncodeHintType.MARGIN to 4))
        val punten = IntArray(m.width * m.height) { i -> if (m.get(i % m.width, i / m.width)) android.graphics.Color.BLACK else android.graphics.Color.WHITE }
        return Bitmap.createBitmap(punten, m.width, m.height, Bitmap.Config.ARGB_8888)
    }
}

@Composable
private fun DeelBlad(model: VoedingModel, m: BewaardeMaaltijd, sluit: () -> Unit) {
    val klembord = LocalClipboard.current; val scope = rememberCoroutineScope()
    var gekopieerd by remember { mutableStateOf(false) }
    val link = remember(m) { runCatching { MaaltijdDelen.link(model.webAdres, m) } }
    VoedingVenster(sluit, t("Deel je maaltijd"), m.opScherm) {
        VoedingUitleg(t("Wie deze code scant krijgt een kopie van de maaltijdnaam, ingrediënten en voedingswaarden. Je account, dagboek en foto blijven privé."), Modifier.padding(top = 12.dp, bottom = 18.dp))
        link.fold({ adres ->
            val beeld = remember(adres) { MaaltijdDelen.qr(adres).asImageBitmap() }
            Box(Modifier.fillMaxWidth(), Alignment.Center) {
                Image(beeld, t("QR-code om deze maaltijd te delen"), Modifier.widthIn(max = 340.dp).fillMaxWidth().aspectRatio(1f).clip(RoundedCornerShape(12.dp)).background(Color.White), filterQuality = FilterQuality.None)
            }
            Ruimte(18)
            VoedingKnop(t("Kopieer deellink"), Modifier.fillMaxWidth()) { scope.launch { klembord.setClipEntry(ClipEntry(ClipData.newPlainText(m.naam, adres))); gekopieerd = true } }
            if (gekopieerd) VoedingUitleg(t("Deellink gekopieerd."), Modifier.padding(top = 10.dp).fillMaxWidth().semantics { liveRegion = LiveRegionMode.Polite }, midden = true)
        }, { MeldingRegel((it as? AppFout)?.tekst ?: t("Delen lukt niet. Probeer het opnieuw.")) })
    }
}

/** Een nieuwe maaltijd samenstellen uit de voedingslijst, met een hoeveelheid per ingrediënt. */
@Composable
private fun SamenstelBlad(model: VoedingModel, sluit: () -> Unit) {
    class Gekozen(val keuze: VoedingKeuze) { val sleutel = UUID.randomUUID().toString(); var hoeveel by mutableStateOf(keuze.basis.start) }
    var naam by remember { mutableStateOf("") }
    var zoek by remember { mutableStateOf("") }
    val gekozen = remember { mutableStateListOf<Gekozen>() }
    var fout by remember { mutableStateOf<String?>(null) }
    var bezig by remember { mutableStateOf(false) }
    val focus = LocalFocusManager.current; val lijst = model.lijst; val inGram = model.portie.inGram; val maten = model.maten
    val open = rememberNogOpen()
    LaunchedEffect(Unit) { if (!model.laadLijst()) fout = t("De voedingslijst kon niet laden. Probeer opnieuw.") }
    // Een recept heeft geen gewicht: dat hoort hier niet tussen. Merkproducten zoekt de klant in het blad van Voeding.
    val treffers = remember(zoek, lijst) { if (zoek.trim().length < 2) emptyList() else VoedingZoek.zoek(lijst.orEmpty().filter { it.recept == null }, zoek, 8) }
    fun voegBij(p: Voedingsmiddel) { gekozen += Gekozen(VoedingKeuze.product(p, maten, inGram)); zoek = ""; fout = null; focus.clearFocus() }

    InvulBlad(sluit, t("Maaltijd samenstellen"), gekozen.isNotEmpty() || naam.isNotBlank(), bezig) { kruis -> VoedingVenster(kruis, t("Maaltijd samenstellen")) {
        VoedingLabel(t("Naam van de maaltijd"), Modifier.padding(top = 12.dp, bottom = 6.dp))
        VoedingVeld(naam, t("Naam van de maaltijd"), hint = t("Bv. {voorbeeld}", "voorbeeld" to t("havermout met kwark"))) { naam = it.take(80); fout = null }
        VoedingLabel(t("Ingrediënt zoeken"), Modifier.padding(top = 14.dp, bottom = 6.dp))
        VoedingZoekVeld(zoek, t("Bv. {voorbeeld}", "voorbeeld" to t("kipfilet")), t("Ingrediënt zoeken"), zoek = { treffers.firstOrNull()?.let(::voegBij) }) { zoek = it.take(80) }
        if (zoek.trim().length >= 2 && lijst != null) {
            if (treffers.isEmpty()) VoedingUitleg(t("Niets gevonden."), Modifier.padding(top = 10.dp))
            treffers.forEachIndexed { i, p ->
                val k = VoedingKeuze.product(p, maten, inGram)
                val onder = "${VoedingMaten.portieTekst(k.basis.start, k.maat, inGram, p.eenheid)}, ${VoedingTekst.kcal(k.macro(k.basis.start).kcal)}"
                VoedingRij(k.naam, onder, i > 0, bezig = false, klaar = false, plus = { voegBij(p) }) { voegBij(p) }
            }
        }
        gekozen.forEach { g ->
            androidx.compose.runtime.key(g.sleutel) {
                Column(Modifier.padding(top = 12.dp).fillMaxWidth().clip(RoundedCornerShape(14.dp)).border(1.dp, Color(0xFF333333), RoundedCornerShape(14.dp)).padding(start = 14.dp, end = 6.dp, top = 6.dp, bottom = 12.dp)) {
                    Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(8.dp), Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Tekst(g.keuze.naam, 16.sp, gewicht = FontWeight.SemiBold, regel = 21.sp)
                            Tekst(VoedingTekst.kcal(g.keuze.macro(g.hoeveel).kcal), 15.sp, kleur = Kleur.dim, regel = 20.sp)
                        }
                        VoedingWegKnop(t("Verwijder {naam}", "naam" to g.keuze.naam)) { gekozen.remove(g) }
                    }
                    Box(Modifier.padding(top = 6.dp, end = 8.dp)) { HoeveelheidKiezer(g.keuze.basis, g.keuze.maat, g.hoeveel, inGram, model.portie::kies) { g.hoeveel = it } }
                }
            }
        }
        val samen = VoedingReken.som(gekozen.flatMap { it.keuze.items(it.hoeveel) })
        if (gekozen.isNotEmpty()) VoedingUitleg(t("Samen {kcal} kcal en {eiwit} g eiwit", "kcal" to VoedingTekst.heel(samen.kcal), "eiwit" to VoedingTekst.komma(samen.eiwit)), Modifier.padding(top = 14.dp).semantics { liveRegion = LiveRegionMode.Polite })
        MeldingRegel(fout, Modifier.padding(top = 14.dp))
        Ruimte(18)
        GeleKnop(if (bezig) t("Bezig…") else t("Bewaar in Mijn maaltijden"), gekozen.isNotEmpty() && !bezig) {
            val titel = naam.trim()
            if (titel.isEmpty()) { fout = t("Geef je maaltijd eerst een naam."); return@GeleKnop }
            bezig = true; fout = null
            val items: List<JsonObject> = gekozen.flatMap { it.keuze.items(it.hoeveel) }
            model.taak {
                try { model.bewaarMaaltijd(titel, items); if (open()) sluit(); model.terug.toon(t("{naam} staat nu in Mijn maaltijden.", "naam" to titel)) }
                catch (f: AppFout) { f.alleenMetInternet().let { if (open()) fout = it else model.terug.toon(it) } } finally { bezig = false }
            }
        }
    } }
}
