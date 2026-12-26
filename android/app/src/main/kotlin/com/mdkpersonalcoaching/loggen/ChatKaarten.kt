// De kaarten in een antwoord van het MDK'tje (vraag.js in de web-app, ChatKaarten.swift op de iPhone):
//   - een voorstel voor de voedingsdoelen of een eigen Kompas-schema, met Toepassen en Niet nu;
//   - voeding klaargezet: de porties nakijken (ChatVoeding.kt) of een foto van je eten (ChatMaaltijdfoto.kt);
//   - een training (ChatTraining.kt) of gegevens uit een schermafbeelding (ChatOvername.kt).
// Er staat pas iets in het logboek als de klant daar zelf op tikt.
package com.mdkpersonalcoaching.loggen

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject

private val kaartVorm = RoundedCornerShape(12.dp)
private val knopVorm = RoundedCornerShape(10.dp)

fun onderstreept(tekst: String): AnnotatedString = buildAnnotatedString { withStyle(SpanStyle(textDecoration = TextDecoration.Underline)) { append(tekst) } }

/** Het vak van een kaart. Zolang de klant nog moet kiezen, heeft het een gele rand. */
@Composable
fun KaartVak(open: Boolean, inhoud: @Composable ColumnScope.() -> Unit) =
    Column(Modifier.padding(top = 10.dp).fillMaxWidth().clip(kaartVorm).background(Kleur.bg).border(1.dp, if (open) Kleur.accent else Kleur.lijn, kaartVorm).padding(12.dp), Arrangement.spacedBy(8.dp), content = inhoud)

@Composable fun KaartKop(tekst: String) = Tekst(tekst, 15.sp, gewicht = FontWeight.SemiBold, regel = 20.sp)
@Composable fun KaartTekst(tekst: String) = Tekst(tekst, 15.sp, kleur = Kleur.dim, regel = 21.sp)
/** Hoe het afliep, of een kleine opmerking. */
@Composable fun KaartStil(tekst: String) = Tekst(tekst, 14.sp, kleur = Kleur.dim, regel = 20.sp)
@Composable fun KaartLink(tekst: String, tik: () -> Unit) =
    Box(Modifier.clickable(role = Role.Button, onClick = tik).heightIn(min = 48.dp), Alignment.CenterStart) { Tekst(onderstreept(tekst), 15.sp, kleur = Kleur.dim, regel = 20.sp) }

/** Wat er misging op een kaart, zoals een schermlezer het ook hoort. */
@Composable
fun KaartFout(tekst: String?) {
    if (!tekst.isNullOrEmpty()) Tekst(tekst, 14.sp, Modifier.semantics { liveRegion = LiveRegionMode.Polite; contentDescription = t("Fout: {tekst}", "tekst" to tekst) }, Kleur.fout, regel = 20.sp)
}

/** De gele knop op een kaart. */
@Composable
fun KleineKnop(tekst: String, aan: Boolean, modifier: Modifier = Modifier, tik: () -> Unit) = Box(
    modifier.alpha(if (aan) 1f else 0.5f).clip(knopVorm).background(Kleur.accent).clickable(aan, role = Role.Button, onClick = tik).heightIn(min = 48.dp).padding(12.dp, 6.dp), Alignment.Center,
) { Tekst(tekst, 16.sp, kleur = Kleur.opGeel, gewicht = FontWeight.Bold, midden = true, regel = 21.sp) }

/** De knop met een rand ernaast. */
@Composable
fun KaartNee(tekst: String, aan: Boolean = true, modifier: Modifier = Modifier, tik: () -> Unit) = Box(
    modifier.alpha(if (aan) 1f else 0.5f).clip(knopVorm).border(1.dp, Kleur.lijn, knopVorm).clickable(aan, role = Role.Button, onClick = tik).heightIn(min = 48.dp).padding(16.dp, 6.dp), Alignment.Center,
) { Tekst(tekst, 16.sp, midden = true, regel = 21.sp) }

/** Ja naast "Niet nu". Bij grote letters op een smal toestel staan ze onder elkaar. */
@Composable
fun JaNee(ja: String, bezig: Boolean, doe: () -> Unit, nee: () -> Unit) {
    val tekst = if (bezig) t("Bezig…") else ja
    if (krap()) Column(Modifier.padding(top = 4.dp).fillMaxWidth(), Arrangement.spacedBy(8.dp)) { KleineKnop(tekst, !bezig, Modifier.fillMaxWidth(), doe); KaartNee(t("Niet nu"), !bezig, Modifier.fillMaxWidth(), nee) }
    else Row(Modifier.padding(top = 4.dp).fillMaxWidth(), Arrangement.spacedBy(8.dp), Alignment.CenterVertically) { KleineKnop(tekst, !bezig, Modifier.weight(1f), doe); KaartNee(t("Niet nu"), !bezig, tik = nee) }
}

/** Een naam met zijn waarde rechts. Past dat niet op één lijn, dan komt de waarde eronder. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun KaartRegel(naam: String, waarde: String) = FlowRow(Modifier.fillMaxWidth().semantics(mergeDescendants = true) { }, Arrangement.SpaceBetween) {
    Tekst(naam, 15.sp, Modifier.padding(end = 12.dp), Kleur.dim, regel = 21.sp); Tekst(waarde, 15.sp, regel = 21.sp)
}

/** De kaart van een voorstel: wat er verandert, waarom, en de knop Toepassen. */
@Composable
fun ChatVoorstelKaart(model: ChatModel, plek: Kaartplek, v: JsonObject) {
    val stand = v["stand"].tekst ?: "open"; val doelen = v["soort"].tekst == "doelen"
    fun g(j: JsonElement?) = j.getal?.let { Opmaak.getal(it) } ?: t("geen")
    KaartVak(stand == "open") {
        KaartKop(if (doelen) t("Voorstel: voedingsdoelen") else t("Voorstel: {schema}, {training}", "schema" to v["schema"].tekst.orEmpty(), "training" to v["workout"].tekst.orEmpty()))
        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
            v["regels"].lijst.forEach { r ->
                val van = r["van"].tekst.orEmpty(); val naar = r["naar"].tekst.orEmpty(); val door = r["vervangen_door"].tekst
                if (doelen) KaartRegel(t(r["label"].tekst.orEmpty()), "${g(r["van"])} → ${g(r["naar"])} ${r["eenheid"].tekst.orEmpty()}")
                else KaartRegel(r["oefening"].tekst.orEmpty() + (door?.let { " → $it" } ?: ""), if (door != null && van == naar) naar else "$van → $naar")
            }
        }
        v["reden"].tekst?.ifEmpty { null }?.let { KaartTekst(it) }
        if (stand == "open") {
            JaNee(t("Toepassen"), model.kaartBezig == plek, { model.pasToe(plek) }, { model.weiger(plek) })
            KaartFout(model.kaartFout[plek])
        } else KaartStil(when (stand) { "toegepast" -> t("Toegepast."); "geweigerd" -> t("Niet toegepast."); else -> t("Niet meer geldig: er is intussen iets gewijzigd. Vraag het opnieuw.") })
    }
}

/** Voeding klaargezet: "Porties nakijken" opent het blad; na het toevoegen staat hier wat er in de dag kwam. */
@Composable
fun ChatVoedingKaart(a: JsonObject, open: () -> Unit, nietNu: () -> Unit, naarVoeding: () -> Unit) {
    val stand = a["stand"].tekst; val r = a["resultaat"]; val tekst = a["tekst"].tekst.orEmpty(); val foto = a["foto"].waar == true
    KaartVak(stand == "open") {
        if (stand == "gelogd") {
            KaartKop(t("Toegevoegd aan je dag"))
            KaartTekst(t(
                "{maaltijd}: {naam}, {kcal} kcal, {eiwit} g eiwit", "maaltijd" to t(Maaltijd.van(r["maaltijd"].tekst).label), "naam" to r["naam"].tekst.orEmpty(),
                "kcal" to Opmaak.getal(r["kcal"].getal ?: 0.0, 0), "eiwit" to Opmaak.getal(r["eiwit"].getal ?: 0.0, 0),
            ))
            KaartLink(t("Bekijk je dag"), naarVoeding)
            return@KaartVak
        }
        KaartKop(t("Voeding loggen"))
        if (foto) KaartTekst(t("Foto van je eten")) else if (tekst.isNotEmpty()) KaartTekst(tekst)
        if (stand == "gesloten") KaartStil(t("Niet toegevoegd."))
        else JaNee(if (foto || tekst.isNotEmpty()) t("Porties nakijken") else t("Beschrijven"), false, open, nietNu)
    }
}
