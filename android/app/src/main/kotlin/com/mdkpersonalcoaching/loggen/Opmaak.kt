// Getallen en datums zoals in de web-app: komma als decimaalteken, "10 dec" als korte datum, dagen volgens Brussel.
package com.mdkpersonalcoaching.loggen

import java.text.NumberFormat
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

object Opmaak {
    private val taal: Locale get() = Taal.locale
    private val zone = ZoneId.of("Europe/Brussels")

    fun vandaag(): String = LocalDate.now(zone).toString()

    fun getal(waarde: Double, decimalen: Int = 1): String =
        NumberFormat.getNumberInstance(taal).apply { maximumFractionDigits = decimalen }.format(waarde)

    /** Het teken achter een getal: "20,2 %", in het Engels "20.2%". */
    val procent get() = if (Taal.engels) "%" else " %"

    fun waarde(waarde: Double?, eenheid: String?): String =
        if (waarde == null) "–" else getal(waarde) + if (eenheid.isNullOrEmpty()) "" else " $eenheid"

    fun kortDatum(iso: String?): String =
        runCatching { LocalDate.parse(iso!!.take(10)).format(DateTimeFormatter.ofPattern("d MMM", taal)).replace(".", "") }.getOrDefault("")

    /** "Vrijdag 11 december". */
    fun dagVoluit(iso: String): String = LocalDate.parse(iso).format(DateTimeFormatter.ofPattern("EEEE d MMMM", taal)).replaceFirstChar(Char::uppercase)

    private fun schrijf(iso: String, patroon: String) = LocalDate.parse(iso.take(10)).format(DateTimeFormatter.ofPattern(patroon, taal)).replace(".", "")
    /** "vrijdag 11 december". */
    fun dagLang(iso: String): String = schrijf(iso, "EEEE d MMMM")
    /** "11 dec 2026". */
    fun datum(iso: String): String = schrijf(iso, "d MMM yyyy")
    /** "December 2026". */
    fun maand(maand: java.time.YearMonth): String = schrijf(maand.atDay(1).toString(), "LLLL yyyy").replaceFirstChar(Char::uppercase)

    // Datums voluit (22/12/2026, nr. 5 van de werklijst), met dezelfde namen als in Stijl.swift.
    /** "22 december"; in een ander jaar "22 december 2025". Leeg zonder geldige dag. */
    fun dagMaand(iso: String?): String {
        val dag = lees(iso) ?: return ""
        return dag.format(DateTimeFormatter.ofPattern(if (dag.year == LocalDate.now(zone).year) "d MMMM" else "d MMMM yyyy", taal))
    }
    /** Voor midden in een zin: "vandaag", "gisteren" of "22 december". */
    fun datumInZin(iso: String?): String = when (lees(iso)) { null -> ""; LocalDate.now(zone) -> t("vandaag"); LocalDate.now(zone).minusDays(1) -> t("gisteren"); else -> dagMaand(iso) }
    private fun lees(iso: String?): LocalDate? = runCatching { LocalDate.parse(iso!!.take(10)) }.getOrNull()

    /** Van wanneer een kopie op het toestel is: "vandaag om 14:05", "gisteren om 21:30" of "14 december om 09:12". */
    fun moment(ms: Long): String {
        val op = java.time.Instant.ofEpochMilli(ms).atZone(zone)
        return t("{dag} om {uur}", "dag" to datumInZin("${op.toLocalDate()}"), "uur" to op.format(DateTimeFormatter.ofPattern("HH:mm")))
    }
}
