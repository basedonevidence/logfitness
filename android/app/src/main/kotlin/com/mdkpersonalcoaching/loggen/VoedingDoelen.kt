// De voedingsdoelen die een Kompas-lid zelf aanpast, geopend vanaf Voeding. Dezelfde velden, grenzen en regels als op web
// (assets/features/client/kompas-targets-model.js) en op de iPhone (VoedingDataPaneel.swift). Elke keer bewaren is een
// nieuwe versie van de doelenrij; de databank bewaakt dat enkel een lid dit mag en dat de velden van de coach blijven.
package com.mdkpersonalcoaching.loggen

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject

object VoedingDoelRegels {
    /** `oud`: de naam waaronder hetzelfde doel vroeger bewaard werd. Staat die er nog, dan gaat ze mee. */
    class Veld(val sleutel: String, val max: Int, val heel: Boolean, val oud: String?)
    val velden = listOf(
        Veld("target_kcal", 15_000, true, null), Veld("target_eiwit_g", 1_500, false, "target_eiwit"), Veld("target_kh_g", 3_000, false, "target_kh"),
        Veld("target_vet_g", 1_000, false, "target_vet"), Veld("target_vezels_g", 300, false, "target_vezels"),
    )
    fun label(sleutel: String) = when (sleutel) {
        "target_kcal" -> t("Energie (kcal per dag)"); "target_eiwit_g" -> t("Eiwit (g per dag)"); "target_kh_g" -> t("Koolhydraten (g per dag)"); "target_vet_g" -> t("Vet (g per dag)"); else -> t("Vezels (g per dag)")
    }

    class Fout(val veld: String?, tekst: String) : Exception(tekst)

    /** Wat er nu in de velden hoort te staan. */
    fun invoer(data: JsonElement?): Map<String, String> = velden.associate { v -> v.sleutel to Getal.veld(data[v.sleutel].getal ?: v.oud?.let { data[it].getal }) }

    /** De nieuwe versie: de doelen uit de velden, en al de rest zoals het was. Een leeg veld is geen doel. */
    fun nieuw(vorige: JsonElement?, invoer: Map<String, String>): JsonObject {
        val data = (vorige as? JsonObject).orEmpty().toMutableMap(); data -= "authored_by"
        var iets = false
        for (v in velden) {
            val tekst = invoer[v.sleutel].orEmpty().trim()
            val waarde = if (tekst.isEmpty()) JsonNull else {
                val n = Getal.lees(tekst)
                if (n == null || n < 0 || n > v.max || v.heel && n != Math.rint(n)) {
                    val grenzen = arrayOf<Pair<String, Any>>("veld" to label(v.sleutel), "max" to Opmaak.getal(v.max.toDouble(), 0))
                    throw Fout(v.sleutel, if (v.heel) t("{veld}: typ een heel getal van 0 tot {max}.", *grenzen) else t("{veld}: typ een getal van 0 tot {max}.", *grenzen))
                }
                iets = true; getalJson(Math.round(n * 10) / 10.0)
            }
            data[v.sleutel] = waarde
            if (v.oud != null && v.oud in data) data[v.oud] = waarde
        }
        if (!iets) throw Fout(null, t("Vul minstens één voedingsdoel in."))
        return JsonObject(data)
    }
}

/** Het blad achter "Doelen aanpassen". Een fout bij een veld staat bij dat veld, en wat je typte blijft staan. */
@Composable
fun VoedingDoelenBlad(model: VoedingModel, sluit: () -> Unit) {
    /** Wat er stond toen het blad openging, en wat er nu staat. */
    var begin by remember { mutableStateOf<Map<String, String>?>(null) }
    var invoer by remember { mutableStateOf<Map<String, String>?>(null) }
    var fout by remember { mutableStateOf<Pair<String?, String>?>(null) }
    var bezig by remember { mutableStateOf(false) }
    var keer by remember { mutableStateOf(0) }
    val open = rememberNogOpen()
    LaunchedEffect(keer) { fout = null; try { begin = VoedingDoelRegels.invoer(model.doelenRij()); invoer = begin } catch (f: AppFout) { fout = null to f.tekst } }
    val nu = invoer
    fun bewaar(invoer: Map<String, String>) {
        bezig = true; fout = null
        model.taak {
            try { model.bewaarDoelen(invoer); if (open()) sluit() }
            catch (f: VoedingDoelRegels.Fout) { fout = f.veld to f.message!! }
            catch (f: AppFout) { if (open()) fout = null to f.tekst else model.terug.toon(f.tekst) } finally { bezig = false }
        }
    }
    InvulBlad(sluit, t("Voedingsdoelen aanpassen"), nu != begin, bezig, laag = true) { kruis ->
        Column(Modifier.fillMaxWidth()) {
            Box(Modifier.weight(1f, fill = false)) {
                VoedingVenster(kruis, t("Voedingsdoelen aanpassen"), laag = true) {
                    Ruimte(6)
                    if (nu == null) { fout?.let { VlakMelding(it.second, t("Opnieuw proberen")) { keer++ } } ?: Stil(t("Laden…"), 0.dp); return@VoedingVenster }
                    Uitleg(t("Laat een veld leeg als je daar geen doel voor hebt. Je coach ziet wat je aanpast."), 0.dp)
                    VoedingDoelRegels.velden.forEach { v ->
                        Column(Modifier.padding(top = 14.dp), Arrangement.spacedBy(6.dp)) {
                            val label = VoedingDoelRegels.label(v.sleutel)
                            VeldLabel(label)
                            VoedingVeld(nu[v.sleutel].orEmpty(), label, hint = t("Geen doel"), soort = if (v.heel) KeyboardType.Number else KeyboardType.Decimal) { invoer = nu + (v.sleutel to Getal.typ(it, v.heel).replace('.', ',')); fout = null }
                            if (fout?.first == v.sleutel) VlakFout(fout!!.second)
                        }
                    }
                }
            }
            // De knop blijft in beeld, ook als het toetsenbord openstaat.
            if (nu != null) Column(Modifier.padding(start = 18.dp, end = 18.dp, top = 8.dp, bottom = 22.dp)) {
                if (fout?.first == null) VlakFout(fout?.second.orEmpty(), Modifier.padding(bottom = 12.dp))
                VlakKnop(if (bezig) t("Doelen bewaren…") else t("Doelen bewaren"), aan = !bezig) { bewaar(nu) }
            }
        }
    }
}
