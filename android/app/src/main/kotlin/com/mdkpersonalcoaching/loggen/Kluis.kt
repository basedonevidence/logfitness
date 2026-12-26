// Waar de aanmelding staat. De sleutel zit in de Android Keystore en verlaat het toestel nooit; in het gewone
// bestand van de app staat alleen de versleutelde tekst. Back-ups staan uit (AndroidManifest.xml).
package com.mdkpersonalcoaching.loggen

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import androidx.core.content.edit
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

interface Opslag {
    fun lees(): String?
    fun schrijf(tekst: String)
    fun wis()
}

class Kluis(context: Context, host: String) : Opslag {
    private val bestand = context.getSharedPreferences("mdk-sessie", Context.MODE_PRIVATE)
    private val veld = "sessie.$host"

    private fun sleutel(): SecretKey {
        val winkel = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (winkel.getKey(NAAM, null) as? SecretKey)?.let { return it }
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").run {
            init(
                KeyGenParameterSpec.Builder(NAAM, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                    .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build()
            )
            generateKey()
        }
    }

    // Onleesbaar (andere sleutel na een herstel van het toestel, beschadigd): dan gewoon opnieuw aanmelden.
    override fun lees(): String? = runCatching {
        val (iv, data) = bestand.getString(veld, null)!!.split('.').map { Base64.decode(it, Base64.NO_WRAP) }
        val cipher = Cipher.getInstance(VORM).apply { init(Cipher.DECRYPT_MODE, sleutel(), GCMParameterSpec(128, iv)) }
        String(cipher.doFinal(data), Charsets.UTF_8)
    }.getOrNull()

    override fun schrijf(tekst: String) {
        runCatching {
            val cipher = Cipher.getInstance(VORM).apply { init(Cipher.ENCRYPT_MODE, sleutel()) }
            val data = cipher.doFinal(tekst.toByteArray())
            val waarde = listOf(cipher.iv, data).joinToString(".") { Base64.encodeToString(it, Base64.NO_WRAP) }
            bestand.edit(commit = true) { putString(veld, waarde) }
        }.onFailure { wis() }
    }

    override fun wis() = bestand.edit(commit = true) { remove(veld) }

    private companion object {
        const val NAAM = "mdk-sessie"
        const val VORM = "AES/GCM/NoPadding"
    }
}
