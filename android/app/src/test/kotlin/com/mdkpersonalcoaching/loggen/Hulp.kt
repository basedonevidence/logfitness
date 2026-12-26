package com.mdkpersonalcoaching.loggen

import java.io.File
import java.nio.file.Files
import java.util.concurrent.ConcurrentLinkedQueue
import java.util.concurrent.CopyOnWriteArrayList
import mockwebserver3.Dispatcher
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import mockwebserver3.RecordedRequest

private val mappen = ConcurrentLinkedQueue<File>().also { alle -> Runtime.getRuntime().addShutdownHook(Thread { alle.forEach { it.deleteRecursively() } }) }
/** Een lege map voor een test. Ze gaat weg als alle testen gelopen hebben: anders kost elke keer testen een paar honderd MB schijf. */
fun testMap(naam: String = "mdk"): File = Files.createTempDirectory(naam).toFile().also { mappen += it }

class OpslagInGeheugen(@Volatile var tekst: String? = null) : Opslag {
    override fun lees() = tekst
    override fun schrijf(tekst: String) { this.tekst = tekst }
    override fun wis() { tekst = null }
}

class GeheugenInGeheugen : Geheugen {
    val alles = mutableMapOf<String, String>()
    override fun lees(sleutel: String) = alles[sleutel]
    override fun schrijf(sleutel: String, waarde: String) { alles[sleutel] = waarde }
    override fun wis(sleutel: String) { alles.remove(sleutel) }
    override fun sleutels() = alles.keys.toSet()
    override fun wisAlles() = alles.clear()
}

/** Een nagebootste server: het pad bepaalt het antwoord. Alleen verzonnen gegevens. */
class Nep : AutoCloseable {
    val server = MockWebServer()
    val vragen = CopyOnWriteArrayList<RecordedRequest>()
    val antwoorden = linkedMapOf<String, (RecordedRequest) -> MockResponse>()

    init {
        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse {
                vragen += request
                val pad = request.target
                if (pad == "/runtime-config.json") return json("""{"supabaseUrl":"${server.url("/db")}","supabasePublishableKey":"publiek"}""")
                return antwoorden.entries.lastOrNull { pad.startsWith(it.key) }?.value?.invoke(request) ?: json("{}", 404)
            }
        }
        server.start()
    }

    fun bij(pad: String, antwoord: (RecordedRequest) -> MockResponse) { antwoorden[pad] = antwoord }
    fun aantal(pad: String) = vragen.count { it.target.startsWith(pad) }
    fun basis() = server.url("/").toString()
    override fun close() = server.close()

    companion object {
        fun json(tekst: String, status: Int = 200) = MockResponse(status, body = tekst)
        fun tokens(nr: Int = 1, tijdelijk: Boolean = false, duur: Int = 3600) =
            """{"access_token":"a$nr","refresh_token":"r$nr","expires_in":$duur,"user":{"id":"u1","email":"sam@mdk.example.test","user_metadata":{"wachtwoord_tijdelijk":$tijdelijk}}}"""
    }
}
