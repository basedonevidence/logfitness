import Foundation
import SwiftUI

/// Taal van de app (22/12/2026), zelfde afspraak als `assets/ui/taal.js` op web: de Nederlandse zin is de sleutel.
/// `t("Uitloggen")` geeft in het Nederlands letterlijk "Uitloggen" terug. Kiest de klant Engels, dan komt de vertaling
/// uit `en.json` in de app (zelfde woordenboek als web, plus de zinnen die enkel hier staan). Ontbreekt een zin, dan
/// blijft ze Nederlands. Plaatshouders als `{naam}` worden in beide talen ingevuld.
final class Taal: ObservableObject {
    static let nu = Taal()
    static let sleutel = "mdk2-taal"

    @Published private(set) var code: String
    private var boek: [String: String] = [:]

    private init() {
        code = UserDefaults.standard.string(forKey: Self.sleutel) == "en" ? "en" : "nl"
        laad()
    }

    var engels: Bool { code == "en" }
    var locale: Locale { Locale(identifier: engels ? "en_GB" : "nl_BE") }

    func zet(_ nieuw: String) {
        guard nieuw != code, nieuw == "nl" || nieuw == "en" else { return }
        UserDefaults.standard.set(nieuw, forKey: Self.sleutel)
        code = nieuw
        laad()
    }

    /// Na het uitloggen terug naar het Nederlands, zoals op web: de taal van de klant staat bij zijn account.
    func wis() {
        UserDefaults.standard.removeObject(forKey: Self.sleutel)
        code = "nl"
        boek = [:]
    }

    func zoek(_ nl: String) -> String { boek[nl] ?? nl }

    private func laad() {
        guard engels, let pad = Bundle.main.url(forResource: "en", withExtension: "json"),
              let inhoud = try? Data(contentsOf: pad),
              let lijst = try? JSONDecoder().decode([String: String].self, from: inhoud) else { boek = [:]; return }
        boek = lijst
    }
}

/// De zin in de gekozen taal: `t("Nog {n} dagen", ["n": 3])`.
func t(_ nl: String, _ waarden: [String: CustomStringConvertible] = [:]) -> String {
    var tekst = Taal.nu.zoek(nl)
    for (naam, waarde) in waarden { tekst = tekst.replacingOccurrences(of: "{\(naam)}", with: "\(waarde)") }
    return tekst
}

/// Enkelvoud of meervoud naargelang `n`; `{n}` is het aantal: `meervoud(3, "{n} set", "{n} sets")`.
func meervoud(_ n: Int, _ een: String, _ meer: String, _ waarden: [String: CustomStringConvertible] = [:]) -> String {
    t(n == 1 ? een : meer, waarden.merging(["n": n]) { eigen, _ in eigen })
}
