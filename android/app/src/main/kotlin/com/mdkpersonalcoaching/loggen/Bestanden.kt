// Wat de app op het toestel bewaart, in haar eigen map (geen andere app kan erbij, geen back-up).
//   - Statisch: de vaste bestanden van de web-app (oefenlijst, video's). Voor elke gebruiker hetzelfde.
//   - Kopie: het laatst gelezen antwoord per gebruiker, zodat trainen ook zonder verbinding kan. Weg bij uitloggen.
package com.mdkpersonalcoaching.loggen

import java.io.File
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.JsonElement
import okhttp3.Request

internal fun veilig(naam: String) = naam.map { if (it.isLetterOrDigit() || it == '.' || it == '-') it else '_' }.joinToString("")

/** Eerst naast het bestand schrijven, dan wisselen: een onderbroken schrijfactie laat nooit een half bestand achter. */
internal fun File.schrijfGoed(data: ByteArray) {
    parentFile?.mkdirs()
    val nieuw = File.createTempFile("nieuw", null, parentFile)
    nieuw.writeBytes(data)
    if (!nieuw.renameTo(this)) nieuw.delete()
}

class Statisch(private val http: Http, private val map: File) {
    private val sloten = mutableMapOf<String, Mutex>()

    /**
     * Een vast bestand van de server, bv. "data/exercises.json". Een kopie van minder dan twaalf uur oud (`vers`, in ms)
     * komt meteen terug; anders eerst de server, en lukt dat niet de kopie, hoe oud ook.
     */
    suspend fun haal(pad: String, vers: Long = VERS): File? = withContext(Dispatchers.IO) {
        synchronized(sloten) { sloten.getOrPut(pad) { Mutex() } }.withLock {
            // De server hoort bij de naam: testgegevens en de live app delen nooit een kopie.
            val bestand = File(map, veilig("${http.basis.host}-$pad"))
            if (bestand.length() > 0 && System.currentTimeMillis() - bestand.lastModified() < vers) return@withLock bestand
            try {
                http.bytes(Request.Builder().url(http.basis.newBuilder().addPathSegments(pad).build()).build())?.let { if (it.isNotEmpty()) bestand.schrijfGoed(it) }
            } catch (_: AppFout) { /* zonder verbinding volstaat de kopie */ }
            bestand.takeIf { it.length() > 0 }
        }
    }

    private companion object { const val VERS = 12 * 3600 * 1000L }
}

class Kopie(val map: File) {
    /** Lezen met een kopie als vangnet. Alleen als de server niet bereikt wordt, niet als hij iets weigert. */
    suspend fun met(wie: String, sleutel: String, laad: suspend () -> JsonElement): Gelezen = withContext(Dispatchers.IO) {
        val bestand = File(File(map, veilig(wie)), veilig(sleutel) + ".json")
        try {
            laad().also { runCatching { bestand.schrijfGoed(it.toString().toByteArray()) } }.let { Gelezen(it, null) }
        } catch (fout: AppFout) {
            if (fout.status != null && fout.status < 500) throw fout
            val oud = runCatching { leesJson(bestand.readText()) }.getOrNull() ?: throw fout
            Gelezen(oud, bestand.lastModified())
        }
    }

    /** De laatst bewaarde kopie onder een sleutel, met haar tijdstip, of niets. */
    suspend fun lees(wie: String, sleutel: String): Gelezen? = withContext(Dispatchers.IO) {
        val bestand = bestand(wie, sleutel)
        runCatching { leesJson(bestand.readText()) }.getOrNull()?.let { Gelezen(it, bestand.lastModified()) }
    }

    /** Een waarde op het toestel bewaren, bv. de doelen van de laatst geladen dag. */
    suspend fun bewaar(wie: String, sleutel: String, waarde: JsonElement) = withContext(Dispatchers.IO) { runCatching { bestand(wie, sleutel).schrijfGoed(waarde.toString().toByteArray()) }; Unit }

    private fun bestand(wie: String, sleutel: String) = File(File(map, veilig(wie)), veilig(sleutel) + ".json")

    fun wisAlles() { map.deleteRecursively() }
}

/** `standVan` is leeg als het antwoord vers van de server komt. */
class Gelezen(val waarde: JsonElement, val standVan: Long?)
