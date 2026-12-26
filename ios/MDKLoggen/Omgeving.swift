// Waar de app mee praat. De simulator praat met de server op deze Mac (testgegevens), een echte iPhone met
// de live app. Het adres en de publieke sleutel van de databank staan niet in de app: ze komen bij het
// starten uit /runtime-config.json van de server, net als bij de web-app.
import Foundation

enum Omgeving {
    static let basis: URL = {
        if let eigen = ProcessInfo.processInfo.environment["MDK_BASE_URL"], let url = URL(string: eigen) { return url }
        #if targetEnvironment(simulator)
        return URL(string: "http://127.0.0.1:4173")!
        #else
        return URL(string: "https://app.example.com")!
        #endif
    }()

    static var isLokaal: Bool { basis.host == "127.0.0.1" || basis.host == "localhost" }

    /// Alleen bij het maken van schermafbeeldingen voor de winkelpagina (simulator met testgegevens): het label
    /// "LOKAAL · TESTDATA" in de merkbalk weglaten. Bestaat niet in een releaseversie.
    static var zonderLabel: Bool {
        #if DEBUG
        return ProcessInfo.processInfo.environment["MDK_ZONDER_LABEL"] == "1"
        #else
        return false
        #endif
    }
}

struct RuntimeConfig: Decodable {
    let supabaseUrl: String
    let supabasePublishableKey: String

    private static var bewaard: RuntimeConfig?

    static func haal() async throws -> RuntimeConfig {
        if let bewaard { return bewaard }
        var vraag = URLRequest(url: Omgeving.basis.appendingPathComponent("runtime-config.json"))
        vraag.cachePolicy = .reloadIgnoringLocalCacheData
        vraag.timeoutInterval = 15
        do {
            let (data, antwoord) = try await URLSession.shared.data(for: vraag)
            guard (antwoord as? HTTPURLResponse)?.statusCode == 200,
                  let config = try? JSONDecoder().decode(RuntimeConfig.self, from: data),
                  URL(string: config.supabaseUrl) != nil, !config.supabasePublishableKey.isEmpty
            else { throw AppFout("De app kan de server niet bereiken. Probeer opnieuw.") }
            bewaard = config
            return config
        } catch let fout as AppFout { throw fout } catch { throw AppFout("Geen verbinding. Kijk je internet na en probeer opnieuw.") }
    }
}

struct AppFout: LocalizedError {
    let tekst: String
    var status: Int? = nil
    /// De code van de server (VALIDATION, VRAAG_TOESTEMMING, ...), als die er een meegaf.
    var code: String? = nil
    init(_ tekst: String, status: Int? = nil, code: String? = nil) { self.tekst = tekst; self.status = status; self.code = code }
    /// Een zin die nog niet door `t()` ging (aanmelden, verbinding), krijgt hier haar vertaling, zoals `t(error.message)` op web.
    var errorDescription: String? { t(tekst) }
}
