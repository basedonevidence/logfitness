// Aanmelden, net als in de web-app: een code per mail of een wachtwoord, via Supabase. De app maakt nooit
// zelf een account aan. De sessie staat in de sleutelhanger van de iPhone, niet in een gewoon bestand.
import Foundation
import Security

struct Tokens: Codable {
    var access: String
    var refresh: String
    var verlooptOp: Date
    var userId: String
    var email: String
    /// user_metadata.wachtwoord_tijdelijk: aangemeld met een tijdelijk wachtwoord van de beheerder. Ontbreekt bij
    /// een sessie die nog van voor deze regel in de sleutelhanger staat (geldt dan als false).
    var tijdelijk: Bool? = nil
}

@MainActor
final class Sessie: ObservableObject {
    enum Stand { case laden, uit, aan }

    @Published private(set) var stand: Stand = .laden
    @Published private(set) var voornaam: String = ""
    /// Na een tijdelijk wachtwoord komt eerst het scherm om een eigen wachtwoord te kiezen (zoals app/login.html).
    @Published private(set) var moetWachtwoordKiezen = false
    private(set) var tokens: Tokens? { didSet { moetWachtwoordKiezen = tokens?.tijdelijk == true } }
    private var vernieuwen: Task<Tokens, Error>?
    private var gestart = false

    func start() async {
        guard !gestart else { return }
        gestart = true
        tokens = Sleutelhanger.lees()
        guard tokens != nil else { stand = .uit; return }
        // De voornaam van de vorige keer, zodat het beginscherm ze ook zonder verbinding toont.
        if let id = tokens?.userId { voornaam = UserDefaults.standard.string(forKey: "mdk2-voornaam-\(id)") ?? "" }
        do {
            _ = try await geldigToken()
            stand = .aan
            await laadProfiel()
        } catch let fout as AppFout where fout.status == 401 {
            wis()
        } catch {
            // Geen verbinding bij het starten: de sessie blijft, de schermen melden zelf dat laden niet lukt.
            stand = .aan
        }
    }

    // MARK: aanmelden

    func vraagCode(email: String) async throws {
        let adres = try Self.adres(email)
        do {
            _ = try await auth("otp", body: ["email": adres, "create_user": false])
        } catch let fout as AppFout {
            // Eén code per minuut per adres: de vorige is dan net verstuurd. Dat antwoord komt enkel voor een adres dat
            // bekend is, dus het scherm gaat door naar de code, zonder melding, zoals bij elk ander adres.
            if fout.code == CodeOnderweg.code { return }
            if fout.status == 429 { throw AppFout("Te veel pogingen. Wacht even en probeer opnieuw.") }
            if let status = fout.status, status >= 500 { throw AppFout("De mailservice kan je code nu niet versturen. Probeer later opnieuw.") }
            if fout.status == nil { throw fout }
            // Of een adres bij ons bekend is, blijft privé: het scherm gaat gewoon door naar de code.
        }
    }

    func bevestigCode(email: String, code: String) async throws {
        let adres = try Self.adres(email)
        let cijfers = code.filter(\.isNumber)
        // Zelfde regel als otpCode in assets/services/auth-core.js: 6 tot 8 cijfers.
        guard (6...8).contains(cijfers.count) else { throw AppFout("Vul de code uit je mail in (6 tot 8 cijfers).") }
        do {
            try await neem(auth("verify", body: ["type": "email", "email": adres, "token": cijfers]), email: adres)
        } catch let fout as AppFout {
            if fout.status == nil { throw fout }
            throw AppFout("Code onjuist of verlopen. Vraag zo nodig een nieuwe code aan.")
        }
    }

    func meldAan(email: String, wachtwoord: String) async throws {
        let adres = try Self.adres(email)
        guard !wachtwoord.isEmpty else { throw AppFout("Vul je wachtwoord in.") }
        do {
            try await neem(auth("token?grant_type=password", body: ["email": adres, "password": wachtwoord]), email: adres)
        } catch let fout as AppFout {
            if fout.status == nil { throw fout }
            if fout.status == 429 { throw AppFout("Te veel pogingen. Wacht even en probeer opnieuw.") }
            throw AppFout("E-mailadres of wachtwoord klopt niet.")
        }
    }

    /// Het eigen wachtwoord is bewaard (AccountAuth.kiesWachtwoord): het merkteken van het tijdelijke is weg.
    func wachtwoordGekozen() {
        guard var nieuw = tokens else { return }
        nieuw.tijdelijk = false
        bewaar(nieuw)
    }

    func meldAf() async {
        let wie = tokens?.userId
        if let tokens, let config = try? await RuntimeConfig.haal(), let url = URL(string: config.supabaseUrl + "/auth/v1/logout?scope=local") {
            var vraag = URLRequest(url: url)
            vraag.httpMethod = "POST"
            vraag.setValue(config.supabasePublishableKey, forHTTPHeaderField: "apikey")
            vraag.setValue("Bearer \(tokens.access)", forHTTPHeaderField: "Authorization")
            _ = try? await URLSession.shared.data(for: vraag)
        }
        Self.ruimOp(userId: wie)
        wis()
    }

    /// Wat de web-app bij uitloggen wist (signOut in assets/services/core.js): alles op het toestel met een sleutel
    /// die begint met "mdk2:", "mdk-", "mdk_" of "mdk2-". Dat zijn de concepten (check-in, weekreflectie, meting,
    /// training, foto), de beurten en het "gezien" van het MDK'tje, de keuzes per pagina. De keuze voor Apple Health
    /// ("gezondheid.<naam>.<gebruiker>") blijft per gebruiker bewaard. Ook weg: de wachtrij zonder verbinding van
    /// deze gebruiker (Wachtrij.swift), de antwoorden in de cache van het netwerk en tijdelijke deelbestanden.
    static func ruimOp(userId: String?) {
        let opslag = UserDefaults.standard
        let voorvoegsels = ["mdk2:", "mdk-", "mdk_", "mdk2-"]
        for sleutel in opslag.dictionaryRepresentation().keys where voorvoegsels.contains(where: { sleutel.hasPrefix($0) }) {
            opslag.removeObject(forKey: sleutel)
        }
        if let userId { Wachtrij.wis(voor: userId) }
        // De taal staat bij het account; wie zich hierna aanmeldt, begint in het Nederlands.
        Taal.nu.wis()
        // De koppeling met Apple Health laat deze gebruiker los; zijn keuze blijft bewaard voor een volgende keer.
        GezondheidKoppeling.gedeeld.stop()
        URLCache.shared.removeAllCachedResponses()
        let tijdelijk = FileManager.default.temporaryDirectory
        for naam in ["mdk-export", "mdk-deelkaart"] { try? FileManager.default.removeItem(at: tijdelijk.appendingPathComponent(naam, isDirectory: true)) }
    }

    // MARK: token

    /// Een token dat nog minstens een minuut geldt; anders eerst vernieuwen. Gelijktijdige vragen delen één vernieuwing.
    func geldigToken() async throws -> String {
        guard let tokens else { throw AppFout("Log opnieuw in.", status: 401) }
        if tokens.verlooptOp.timeIntervalSinceNow > 60 { return tokens.access }
        return try await vernieuw().access
    }

    func vernieuw() async throws -> Tokens {
        if let vernieuwen { return try await vernieuwen.value }
        guard let huidig = tokens else { throw AppFout("Log opnieuw in.", status: 401) }
        let taak = Task { [weak self] () -> Tokens in
            guard let self else { throw AppFout("Log opnieuw in.", status: 401) }
            do {
                let data = try await self.auth("token?grant_type=refresh_token", body: ["refresh_token": huidig.refresh])
                return try self.lees(data, email: huidig.email)
            } catch let fout as AppFout {
                if let status = fout.status, (400...403).contains(status) { throw AppFout("Log opnieuw in.", status: 401) }
                throw fout
            }
        }
        vernieuwen = taak
        defer { vernieuwen = nil }
        do {
            let nieuw = try await taak.value
            bewaar(nieuw)
            return nieuw
        } catch let fout as AppFout where fout.status == 401 {
            wis()
            throw fout
        }
    }

    // MARK: intern

    private func laadProfiel() async {
        guard let tokens, let config = try? await RuntimeConfig.haal(),
              var delen = URLComponents(string: config.supabaseUrl + "/rest/v1/profiles") else { return }
        delen.queryItems = [URLQueryItem(name: "id", value: "eq.\(tokens.userId)"), URLQueryItem(name: "select", value: "voornaam")]
        guard let url = delen.url, let token = try? await geldigToken() else { return }
        var vraag = URLRequest(url: url)
        vraag.setValue(config.supabasePublishableKey, forHTTPHeaderField: "apikey")
        vraag.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        struct Rij: Decodable { let voornaam: String? }
        if let (data, _) = try? await URLSession.shared.data(for: vraag), let rijen = try? JSONDecoder().decode([Rij].self, from: data) {
            voornaam = (rijen.first?.voornaam ?? "").split(separator: " ").first.map(String.init) ?? ""
            UserDefaults.standard.set(voornaam, forKey: "mdk2-voornaam-\(tokens.userId)")
        }
    }

    private func neem(_ data: Data, email: String) async throws {
        bewaar(try lees(data, email: email))
        stand = .aan
        await laadProfiel()
    }

    private func bewaar(_ nieuw: Tokens) {
        tokens = nieuw
        Sleutelhanger.schrijf(nieuw)
    }

    private func wis() {
        tokens = nil
        voornaam = ""
        Sleutelhanger.wis()
        stand = .uit
    }

    private nonisolated func lees(_ data: Data, email: String) throws -> Tokens {
        struct Antwoord: Decodable {
            struct Meta: Decodable {
                let wachtwoord_tijdelijk: Bool?
                enum Sleutel: String, CodingKey { case wachtwoord_tijdelijk }
                // Een onverwachte vorm van dit veld mag het aanmelden nooit doen mislukken.
                init(from decoder: Decoder) throws {
                    wachtwoord_tijdelijk = try? decoder.container(keyedBy: Sleutel.self).decodeIfPresent(Bool.self, forKey: .wachtwoord_tijdelijk)
                }
            }
            struct Gebruiker: Decodable { let id: String; let email: String?; let user_metadata: Meta? }
            let access_token: String
            let refresh_token: String
            let expires_in: Double
            let user: Gebruiker
        }
        guard let a = try? JSONDecoder().decode(Antwoord.self, from: data) else { throw AppFout("Aanmelden is mislukt. Probeer opnieuw.", status: 502) }
        return Tokens(access: a.access_token, refresh: a.refresh_token, verlooptOp: Date().addingTimeInterval(a.expires_in), userId: a.user.id, email: a.user.email ?? email,
                      tijdelijk: a.user.user_metadata?.wachtwoord_tijdelijk == true)
    }

    private nonisolated func auth(_ pad: String, body: [String: Any]) async throws -> Data {
        let config = try await RuntimeConfig.haal()
        guard let url = URL(string: config.supabaseUrl + "/auth/v1/" + pad) else { throw AppFout("De app kan de server niet bereiken. Probeer opnieuw.") }
        var vraag = URLRequest(url: url)
        vraag.httpMethod = "POST"
        vraag.timeoutInterval = 20
        vraag.setValue("application/json", forHTTPHeaderField: "Content-Type")
        vraag.setValue(config.supabasePublishableKey, forHTTPHeaderField: "apikey")
        vraag.httpBody = try JSONSerialization.data(withJSONObject: body)
        let data: Data, antwoord: URLResponse
        do { (data, antwoord) = try await URLSession.shared.data(for: vraag) }
        catch { throw AppFout("Geen verbinding. Kijk je internet na en probeer opnieuw.") }
        let status = (antwoord as? HTTPURLResponse)?.statusCode ?? 0
        guard (200..<300).contains(status) else {
            throw AppFout("Aanmelden is mislukt. Probeer opnieuw.", status: status, code: CodeOnderweg.klopt(data) ? CodeOnderweg.code : nil)
        }
        return data
    }

    private static func adres(_ invoer: String) throws -> String {
        let adres = invoer.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard adres.count <= 254, adres.range(of: #"^[^@\s]+@[^@\s]+\.[^@\s]+$"#, options: .regularExpression) != nil else { throw AppFout("Vul een geldig e-mailadres in.") }
        return adres
    }
}

/// Het antwoord van de aanmeldserver als er voor dit adres net een code vertrok ("... after 43 seconds"): dezelfde regel
/// als `onderweg` in assets/services/auth-core.js. Een algemene limiet ("te veel pogingen") hoort er niet bij.
private enum CodeOnderweg {
    static let code = "CODE_ONDERWEG"
    static func klopt(_ data: Data) -> Bool {
        guard let fout = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { return false }
        // Naargelang de versie van de aanmeldserver heten de velden anders.
        let soort = fout["error_code"] as? String ?? fout["code"] as? String
        let uitleg = fout["msg"] as? String ?? fout["message"] as? String ?? ""
        return soort == "over_email_send_rate_limit" && uitleg.range(of: #"after \d+ seconds?"#, options: [.regularExpression, .caseInsensitive]) != nil
    }
}

/// De sessie in de sleutelhanger: alleen op dit toestel, pas leesbaar nadat het een eerste keer ontgrendeld is.
enum Sleutelhanger {
    private static let basis: [String: Any] = [
        kSecClass as String: kSecClassGenericPassword,
        kSecAttrService as String: "com.mdkpersonalcoaching.loggen.sessie",
        kSecAttrAccount as String: Omgeving.basis.host ?? "sessie",
    ]

    static func lees() -> Tokens? {
        var vraag = basis
        vraag[kSecReturnData as String] = true
        vraag[kSecMatchLimit as String] = kSecMatchLimitOne
        var uit: CFTypeRef?
        guard SecItemCopyMatching(vraag as CFDictionary, &uit) == errSecSuccess, let data = uit as? Data else { return nil }
        return try? JSONDecoder().decode(Tokens.self, from: data)
    }

    static func schrijf(_ tokens: Tokens) {
        guard let data = try? JSONEncoder().encode(tokens) else { return }
        SecItemDelete(basis as CFDictionary)
        var nieuw = basis
        nieuw[kSecValueData as String] = data
        nieuw[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        SecItemAdd(nieuw as CFDictionary, nil)
    }

    static func wis() { SecItemDelete(basis as CFDictionary) }
}
