// Waar de gezondheidsgegevens vandaan komen: Health Connect, de plek op Android waar Google Health, Samsung Health,
// Garmin, Oura en andere apps hun cijfers delen. De app leest alleen; ze vraagt geen schrijfrecht, leest niet op de
// achtergrond en vraagt geen geschiedenis van langer dan dertig dagen.
//
// Health Connect zit vanaf Android 14 in de telefoon zelf. Op Android 9 tot 13 is het een app uit Google Play, op
// Android 8 bestaat het niet. Al wat van Android of Google is, staat in dit bestand; de tests gebruiken een
// nagebootste bron.
package com.mdkpersonalcoaching.loggen

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.activity.result.contract.ActivityResultContract
import androidx.core.net.toUri
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.PermissionController
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.HeartRateVariabilityRmssdRecord
import androidx.health.connect.client.records.Record
import androidx.health.connect.client.records.RestingHeartRateRecord
import androidx.health.connect.client.records.SleepSessionRecord
import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.records.WeightRecord
import androidx.health.connect.client.request.AggregateRequest
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import java.time.Instant
import java.time.LocalDate
import kotlin.coroutines.cancellation.CancellationException
import kotlin.reflect.KClass
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * ONTBREEKT: nog niet geïnstalleerd of te oud (Android 9 tot 13). TE_OUD: Android 8 kent het niet. KAN_NIET: het toestel
 * heeft het niet, of de app draait in een werkprofiel of een privéruimte.
 */
enum class BronStand { KLAAR, ONTBREEKT, TE_OUD, KAN_NIET }

interface GezondheidBron {
    fun stand(): BronStand
    /** Wat de app vraagt te mogen lezen. */
    val rechten: Set<String>
    /** Het venster van Health Connect dat de toestemming vraagt. */
    val vraag: ActivityResultContract<Set<String>, Set<String>>
    /** Wat de klant nu toelaat. Hij kan dat altijd wijzigen, dus vóór elke lezing opnieuw. */
    suspend fun mag(): Set<GezondheidSoort>
    suspend fun lees(vandaag: LocalDate, wat: Set<GezondheidSoort>): GezondheidRuw
}

/** Voor een toestel of een test zonder Health Connect. */
object GeenBron : GezondheidBron {
    override fun stand() = BronStand.KAN_NIET
    override val rechten = emptySet<String>()
    override val vraag get() = PermissionController.createRequestPermissionResultContract()
    override suspend fun mag() = emptySet<GezondheidSoort>()
    override suspend fun lees(vandaag: LocalDate, wat: Set<GezondheidSoort>) = GezondheidRuw()
}

class HealthConnectBron(private val context: Context) : GezondheidBron {
    private val client by lazy { HealthConnectClient.getOrCreate(context) }

    override fun stand() = when (HealthConnectClient.getSdkStatus(context)) {
        HealthConnectClient.SDK_AVAILABLE -> BronStand.KLAAR
        HealthConnectClient.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED -> BronStand.ONTBREEKT
        else -> if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) BronStand.TE_OUD else BronStand.KAN_NIET
    }

    override val rechten = RECHT.values.toSet()
    override val vraag = PermissionController.createRequestPermissionResultContract()

    override suspend fun mag(): Set<GezondheidSoort> = metHealthConnect {
        val gegeven = client.permissionController.getGrantedPermissions()
        RECHT.filterValues { it in gegeven }.keys
    }

    override suspend fun lees(vandaag: LocalDate, wat: Set<GezondheidSoort>): GezondheidRuw = metHealthConnect {
        val dagen = GezondheidRegels.venster(vandaag)
        val van = GezondheidRegels.begin(dagen.first()); val nu = Instant.now()
        suspend fun <T> als(soort: GezondheidSoort, leeg: T, werk: suspend () -> T) = if (soort in wat) werk() else leeg
        GezondheidRuw(
            // Per dag laten samentellen door Health Connect zelf, zonder filter op de bron: tellen twee apps dezelfde
            // stappen, dan telt Health Connect ze één keer. Zo komen ook de stappen van de telefoon zelf mee.
            stappen = als(GezondheidSoort.STAPPEN, emptyMap()) {
                buildMap {
                    dagen.forEach { dag ->
                        val begin = GezondheidRegels.begin(dag); val einde = minOf(GezondheidRegels.begin(dag.plusDays(1)), nu)
                        if (einde > begin) client.aggregate(AggregateRequest(setOf(StepsRecord.COUNT_TOTAL), TimeRangeFilter.between(begin, einde)))[StepsRecord.COUNT_TOTAL]?.let { put(dag, it) }
                    }
                }
            },
            gewicht = als(GezondheidSoort.GEWICHT, emptyList()) { alles(WeightRecord::class, van, nu).map { Meting(it.time, it.weight.inKilograms) } },
            rusthartslag = als(GezondheidSoort.RUSTHARTSLAG, emptyList()) { alles(RestingHeartRateRecord::class, van, nu).map { Meting(it.time, it.beatsPerMinute.toDouble()) } },
            hrv = als(GezondheidSoort.HRV, emptyList()) { alles(HeartRateVariabilityRmssdRecord::class, van, nu).map { Meting(it.time, it.heartRateVariabilityMillis) } },
            slaap = als(GezondheidSoort.SLAAP, emptyList()) {
                alles(SleepSessionRecord::class, GezondheidRegels.slaapBegin(dagen.first()), nu).map { nacht ->
                    Slaap(nacht.startTime, nacht.endTime, nacht.stages.filter { it.stage in WAKKER }.map { it.startTime to it.endTime })
                }
            },
        )
    }

    /** Health Connect geeft hoogstens duizend metingen per keer: doorgaan tot het laatste blad. */
    private suspend fun <T : Record> alles(soort: KClass<T>, van: Instant, tot: Instant): List<T> = buildList {
        var blad: String? = null
        do {
            val uit = client.readRecords(ReadRecordsRequest(soort, TimeRangeFilter.between(van, tot), pageToken = blad))
            addAll(uit.records)
            blad = uit.pageToken
        } while (!blad.isNullOrEmpty())
    }

    /** Health Connect gooit van alles (geen recht, dienst weg, te veel vragen): voor de klant is het één boodschap. */
    private suspend fun <T> metHealthConnect(werk: suspend () -> T): T = withContext(Dispatchers.IO) {
        try { werk() } catch (f: CancellationException) { throw f } catch (_: Exception) { throw AppFout(t("Health Connect gaf geen antwoord. Open Health Connect één keer en probeer opnieuw.")) }
    }

    private companion object {
        val RECHT = mapOf(
            GezondheidSoort.STAPPEN to HealthPermission.getReadPermission(StepsRecord::class),
            GezondheidSoort.SLAAP to HealthPermission.getReadPermission(SleepSessionRecord::class),
            GezondheidSoort.GEWICHT to HealthPermission.getReadPermission(WeightRecord::class),
            GezondheidSoort.RUSTHARTSLAG to HealthPermission.getReadPermission(RestingHeartRateRecord::class),
            GezondheidSoort.HRV to HealthPermission.getReadPermission(HeartRateVariabilityRmssdRecord::class),
        )
        val WAKKER = setOf(SleepSessionRecord.STAGE_TYPE_AWAKE, SleepSessionRecord.STAGE_TYPE_OUT_OF_BED, SleepSessionRecord.STAGE_TYPE_AWAKE_IN_BED)
    }
}

// --- naar een ander scherm van Android

private const val HEALTH_CONNECT = "com.google.android.apps.healthdata"

/** Het eerste scherm dat Android kan openen. Geeft `false` als geen enkel lukt. */
private fun Context.openEerste(vararg keuzes: Intent): Boolean = keuzes.any { keuze ->
    try { startActivity(keuze.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); true } catch (_: ActivityNotFoundException) { false } catch (_: SecurityException) { false }
}

/** Google Play, op de pagina van Health Connect. Daarna gaat Health Connect verder met de eerste uitleg. */
fun Context.openWinkelHealthConnect(): Boolean = openEerste(
    Intent(Intent.ACTION_VIEW, "market://details?id=$HEALTH_CONNECT&url=healthconnect%3A%2F%2Fonboarding".toUri()).setPackage("com.android.vending").putExtra("overlay", true).putExtra("callerId", packageName),
    Intent(Intent.ACTION_VIEW, "https://play.google.com/store/apps/details?id=$HEALTH_CONNECT".toUri()),
)

/** De instellingen van Health Connect: vanaf Android 14 meteen wat deze app mag lezen, anders het beginscherm ervan. */
fun Context.openHealthConnect(): Boolean = openEerste(
    *listOfNotNull(
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) Intent("android.health.connect.action.MANAGE_HEALTH_PERMISSIONS").putExtra(Intent.EXTRA_PACKAGE_NAME, packageName) else null,
        Intent(HealthConnectClient.ACTION_HEALTH_CONNECT_SETTINGS),
    ).toTypedArray(),
)
