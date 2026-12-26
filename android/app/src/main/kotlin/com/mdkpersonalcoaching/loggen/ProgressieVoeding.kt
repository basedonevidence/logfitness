// Progressie, Voeding (nrs. 16 en 26, bijgestuurd door Max op 23/12/2026): kies een periode, tik op een tegel en je ziet die
// waarde als staven, met je doel als stippellijn. Daaronder je macro's als vier lijnen, elk in haar eigen kleur. Een dag boven
// je caloriedoel is roze, dezelfde kleur als de ring bij Voeding. Een dag zonder log telt niet mee, en vandaag ook niet: die
// dag is nog niet om. Voor een Kompas-lid staat eronder zijn data per dag.
package com.mdkpersonalcoaching.loggen

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.graphics.Color
import kotlinx.serialization.json.JsonElement

/** Wat je van je eten kan volgen. Elke waarde heeft overal dezelfde kleur: in de tegel, de staven en de lijnen. */
enum class PStof(val id: String, val kleur: Color, val van: (PMacros) -> Double) {
    KCAL("kcal", Kleur.accent, PMacros::kcal), EIWIT("eiwit", Color(0xFF3A8DF0), PMacros::eiwit), KH("kh", Color(0xFFEC6C2A), PMacros::kh), VET("vet", Color(0xFFC56BE0), PMacros::vet), VEZELS("vezels", Color(0xFF00A888), PMacros::vezels);
    val naam get() = ProgressieDetail.macro(id)
    fun tekst(waarde: Double) = "${ProgressieDetail.heel(waarde)} ${ProgressieDetail.eenheid(id)}"
    companion object { val macros = entries - KCAL }
}

@Composable
fun VoedingPagina(kern: Kern, model: ProgressieModel, weg: Weg) = ProgPagina(t("Voeding"), weg, listOf(model.voeding), listOf(model.doelRij)) {
    val rijen = model.voeding.waarde ?: return@ProgPagina; val vandaag = model.vandaag; val dagen = model.voedingDagen
    var stof by rememberSaveable { mutableStateOf(PStof.KCAL) }
    val inhoud = @Composable {
        ProgKeuzes(t("Periode"), listOf(30, 90, 0).map { it to ProgressieDetail.periode(it) }, dagen) { model.voedingDagen = it }
        if (dagen > 0) Eten(model, rijen, dagen, stof) { stof = it }
        else Geladen(weg, listOf(model.voedingHeel)) { val heel = model.voedingHeel.waarde.orEmpty(); Eten(model, heel, remember(heel, vandaag) { Progressie.voedingDagen(heel, vandaag) }, stof) { stof = it } }
    }
    // Staat er niets in de laatste 90 dagen, dan kijkt de app of er vroeger wel iets staat.
    if (remember(rijen, vandaag) { Progressie.voedingDagen(rijen, vandaag) } > 0) inhoud()
    else Geladen(weg, listOf(model.voedingHeel)) {
        if (Progressie.voedingDagen(model.voedingHeel.waarde.orEmpty(), vandaag) > 0) inhoud()
        else LeegScherm(t("Log je eerste maaltijd, dan zie je hier wat je gemiddeld eet."), t("Naar je voeding")) { weg.naar(Tab.VOEDING) }
    }
    if (model.lid) VoedingData(kern, model, weg)
}

/** Je gemiddelde over `dagen` dagen: de staven van de gekozen stof, een tegel per stof en de lijnen van je macro's. */
@Composable
private fun Eten(model: ProgressieModel, rijen: List<JsonElement>, dagen: Int, stof: PStof, kies: (PStof) -> Unit) {
    val vandaag = model.vandaag; val data = model.doelRij.waarde
    val gemiddeld = remember(rijen, vandaag, dagen) { if (dagen > 0) Progressie.voedingGemiddeld(rijen, vandaag, dagen) else null }
    if (gemiddeld == null) { Stil(t("Geen eten gelogd in deze periode.")); return }
    val staven = remember(rijen, vandaag, dagen) { Progressie.voedingStaven(rijen, vandaag, dagen) }; val stap = Progressie.voedingStap(dagen)
    fun doel(s: PStof) = ProgressieDetail.voedingsdoel(data, s.id)
    /** De dag, de week of de maand van een staaf, zoals ze in het vakje staat. */
    fun wanneer(s: PVoedingStaaf) = when (stap) {
        PStap.DAG -> if (s.nu) t("vandaag") else ProgressieDetail.kort(s.start); PStap.WEEK -> ProgressieDetail.week(s.start, s.nu); PStap.MAAND -> ProgressieDetail.maand(s.start, vandaag)
    }
    val links = staven.first().start.let { if (stap == PStap.MAAND) ProgressieDetail.maand(it, vandaag) else Opmaak.datumInZin(it) }
    val rechts = when (stap) { PStap.DAG -> t("vandaag"); PStap.WEEK -> t("deze week"); PStap.MAAND -> t("deze maand") }

    val streef = doel(stof)
    val titel = when (stap) { PStap.DAG -> t("{naam} per dag", "naam" to stof.naam); PStap.WEEK -> t("{naam} per dag, week per week", "naam" to stof.naam); PStap.MAAND -> t("{naam} per dag, maand per maand", "naam" to stof.naam) }
    // Je onderhoud staat nergens anders op deze pagina; je doel wel, in de tegel.
    val onderhoud = if (stof == PStof.KCAL) data["onderhoud_kcal"].getal?.takeIf { it > 0 && it <= 15000 }?.let(Progressie::rond) else null
    Kopje(titel)
    GroteStaven(
        // Enkel bij calorieën krijgt boven je doel een andere kleur: meer eiwit of vezels is geen teveel.
        staven.map { s -> val w = stof.van(s.macros); Staaf(w, if (s.gelogd) stof.tekst(w) else if (s.nogNiet) t("vandaag telt nog niet mee") else t("niets gelogd"), wanneer(s), nu = s.nu, over = stof == PStof.KCAL && streef != null && w > streef) },
        listOfNotNull(titel, t("gemiddeld {n}", "n" to stof.tekst(stof.van(gemiddeld))), streef?.let { t("doel {doel}", "doel" to stof.tekst(it)) }).joinToString(", "),
        links, rechts, doel = streef, onderhoud = onderhoud, kleur = stof.kleur,
    )
    if (onderhoud != null) OnderhoudUitleg(t("onderhoud {kcal} kcal", "kcal" to ProgressieDetail.heel(onderhoud)))

    // Je calorieën over de volle breedte, daaronder je vier macro's. De gekozen tegel bepaalt de staven en licht haar lijn op.
    fun tegel(s: PStof) = Tegel(s.naam, s.tekst(s.van(gemiddeld)), doel(s)?.let { t("doel {doel}", "doel" to ProgressieDetail.heel(it)) }.orEmpty(), s.kleur, s == stof) { kies(if (s == stof) PStof.KCAL else s) }
    Tegels(PStof.macros.map(::tegel), tegel(PStof.KCAL))

    val reeksen = PStof.macros.map { s -> Reeks(s.id, s.naam, s.kleur, staven.map { if (it.gelogd) s.van(it.macros) else null }) }
    if (staven.count { it.gelogd } > 1 && reeksen.any { r -> r.waarden.any { (it ?: 0.0) > 0 } }) {
        Kopje(t("Je macro’s"))
        GroteLijnen(reeksen, staven.map(::wanneer), "g", t("Je macro’s: eiwit, koolhydraten, vet en vezels in gram per dag"), links, rechts, uitgelicht = stof.id.takeIf { stof != PStof.KCAL }) { "${ProgressieDetail.heel(it)} g" }
    }
}
