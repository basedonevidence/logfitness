// De toestemmingen van de klant, zoals in de web-app (assets/features/client/consent-model.js). Elke keuze is een
// nieuwe regel in `consents`; een regel wordt nooit overschreven en de recentste telt. De teksten hieronder zijn
// letterlijk die van de web-app: ze worden mee bewaard als bewijs van wat de klant las.
import Foundation

enum Toestemming {
    // Waar de klant koos. De web-app schrijft hier 'app-meer' of 'app-account'; de iPhone-app heeft haar eigen merkteken.
    static let bron = "ios-app"
    static let context = "MDK Loggen · iPhone-app"

    // MARK: AI-functies (de schakelaars op Meer)

    static let aiVersie = "2026-11-26-anthropic"
    static let aiRonde = 2
    static let minAiVersie: [String: String] = ["ai_maaltijd": "2026-11-26-anthropic", "ai_vraag": "2026-11-26-anthropic"]

    struct Onderwerp: Identifiable { let key: String; let title: String; var text: String = ""; var id: String { key } }

    static let aiOnderwerpen: [Onderwerp] = [
        Onderwerp(key: "ai_maaltijd", title: "AI bekijkt mijn foto’s en schermafbeeldingen (via Anthropic, VS)"),
        Onderwerp(key: "ai_vraag", title: "MDK’tje (ook voor mijn coach) en AI-advies gebruiken mijn logboek (Anthropic, VS)"),
        Onderwerp(key: "mdktje_bewaren", title: "MDK bewaart mijn gesprekken met Jouw MDK’tje zonder mijn naam"),
    ]

    /// De volledige uitleg bij de AI-functies, letterlijk die van de web-app (VENSTER_TEKST in ai-keuze-eens.js). Ze staat
    /// achter "Lees meer" bij de vraag om toestemming en wordt mee bewaard als bewijs.
    static let volledig = "Met AI bekijkt de app je foto’s en schermafbeeldingen (maaltijden, training en gezondheidsgegevens zoals gewicht, stappen en slaap) en beantwoordt Jouw MDK’tje je vragen op basis van je logboek. Met Kompas krijg je er ook AI-advies en een schemavoorstel mee. Dat gebeurt via Claude van Anthropic (VS), zonder je naam of e-mailadres. Je kunt dit altijd wijzigen bij Meer."

    /// De korte vragen (nr. 13 van de werklijst) gaan pas live als Maxime ze nagelezen heeft. Tot dan staat de volledige
    /// uitleg er meteen. Zelfde schakelaar op web (KORTE_VRAAG in ai-keuze-eens.js) en Android (Toestemming.kt).
    static let korteVraag = false

    private static func jaNee(_ rij: JSON, _ key: String) -> String? {
        guard let waarde = rij["data"][key].tekst, waarde == "ja" || waarde == "nee" else { return nil }
        return waarde
    }

    private static func recentsteEerst(_ rijen: [JSON]) -> [JSON] {
        rijen.sorted { ($0["created_at"].tekst ?? "") > ($1["created_at"].tekst ?? "") }
    }

    /// De stand per AI-onderwerp. Zonder (geldige) keuze: uit.
    static func aiStand(_ rijen: [JSON]) -> [String: Bool] {
        let lijst = recentsteEerst(rijen)
        var uit: [String: Bool] = [:]
        for onderwerp in aiOnderwerpen {
            let rij = lijst.first { rij in
                guard jaNee(rij, onderwerp.key) != nil else { return false }
                guard let minimum = minAiVersie[onderwerp.key] else { return true }
                return (rij["data"]["versie"].tekst ?? "") >= minimum
            }
            uit[onderwerp.key] = rij.map { jaNee($0, onderwerp.key) == "ja" } ?? false
        }
        return uit
    }

    /// De regel die een keuze voor een AI-functie vastlegt: dezelfde velden als `aiKeuze` in de web-app.
    static func aiKeuze(_ key: String, aan: Bool, vensterTekst: String? = nil) throws -> JSON {
        guard let onderwerp = aiOnderwerpen.first(where: { $0.key == key }) else { throw AppFout(t("Deze keuze kan niet worden bewaard.")) }
        var uit: JSON = [
            "type": "ai-toestemming",
            key: .tekst(aan ? "ja" : "nee"),
            "versie": .tekst(aiVersie),
            "ronde": .getal(Double(aiRonde)),
            "bron": .tekst(bron),
            "standaard": "uit",
            "client_event_id": .tekst(UUID().uuidString.lowercased()),
            "context": .tekst(context),
            "scope_text": [key: .tekst(onderwerp.title)],
        ]
        if let vensterTekst { uit["venster_tekst"] = .tekst(vensterTekst) }
        return uit
    }

    // MARK: de twee toestemmingen op de accountpagina

    static let versie = "2026-09-09-v2-draft"
    static let bronVersie = "2026-06-10-draft"

    static let onderwerpen: [Onderwerp] = [
        Onderwerp(key: "consent_1", title: "Gegevens voor je coaching", text: "Mijn coach mag mijn voedings-, trainings-, gewichts-, slaap- en welzijnsgegevens, waaronder gezondheidsgegevens, gebruiken voor mijn coaching. Hieronder valt computerondersteuning met AI voor samenvattingen en aandachtspunten. Mijn coach bepaalt de opvolging."),
        Onderwerp(key: "consent_2_export", title: "Gegevens voor systeemverbetering", text: "MDK Coaching BV mag een gepseudonimiseerde kopie van mijn logs gebruiken voor verbetering van het coachingsysteem en algemene statistieken. Deze kopie bevat geen naam, e-mailadres, telefoonnummer, foto’s of vrije tekst. Alleen mijn coach kan de code aan mij koppelen. Deze keuze staat los van mijn coaching."),
    ]

    struct Stand { var waarde: String?; var label: String; var rij: JSON? }

    /// De stand per onderwerp uit de regels, de recentste eerst (zoals `consentState`).
    static func stand(_ rijen: [JSON]) -> [String: Stand] {
        var uit: [String: Stand] = [:]
        for onderwerp in onderwerpen {
            guard let plek = rijen.firstIndex(where: { jaNee($0, onderwerp.key) != nil }) else {
                uit[onderwerp.key] = Stand(waarde: nil, label: t("Je koos nog niet"), rij: nil)
                continue
            }
            let rij = rijen[plek], waarde = jaNee(rij, onderwerp.key)!
            let ingetrokken = waarde == "nee" && (ingetrokkenIn(rij, onderwerp.key) || rijen[(plek + 1)...].contains { jaNee($0, onderwerp.key) == "ja" })
            uit[onderwerp.key] = Stand(waarde: waarde, label: waarde == "ja" ? t("Toegestaan") : ingetrokken ? t("Ingetrokken") : t("Niet toegestaan"), rij: rij)
        }
        return uit
    }

    static func ingetrokkenIn(_ rij: JSON, _ key: String) -> Bool {
        rij["data"]["withdrawn_scopes"].lijst.contains { $0.tekst == key }
    }

    /// De regel die de twee keuzes van de accountpagina vastlegt (zoals `consentEvent`).
    static func keuzes(_ keuzes: [String: String], stand: [String: Stand], eventId: String) throws -> JSON {
        for onderwerp in onderwerpen where keuzes[onderwerp.key] != "ja" && keuzes[onderwerp.key] != "nee" {
            throw AppFout(t("Kies voor beide onderwerpen of je toestemming geeft."))
        }
        var data: JSON = [
            "type": "consent",
            "versie": .tekst(versie),
            "source_versie": .tekst(bronVersie),
            "bron": .tekst(bron),
            "client_event_id": .tekst(eventId),
            "context": .tekst(context),
        ]
        var teksten: [String: JSON] = [:]
        var ingetrokken: [JSON] = []
        for onderwerp in onderwerpen {
            data[onderwerp.key] = .tekst(keuzes[onderwerp.key]!)
            teksten[onderwerp.key] = .tekst(onderwerp.text)
            if stand[onderwerp.key]?.waarde == "ja", keuzes[onderwerp.key] == "nee" { ingetrokken.append(.tekst(onderwerp.key)) }
        }
        data["withdrawn_scopes"] = .lijst(ingetrokken)
        data["scope_text"] = .object(teksten)
        return data
    }

    // MARK: lezen en schrijven

    /// Alle regels van de klant, de recentste eerst.
    @MainActor static func lees(_ sessie: Sessie) async throws -> [JSON] {
        guard let wie = sessie.tokens?.userId else { throw AppFout(t("Log opnieuw in."), status: 401) }
        var alles: [JSON] = []
        var vanaf = 0
        while true {
            let deel = try await Rest(sessie: sessie).lees("consents", ["user_id": "eq.\(wie)", "select": "*", "order": "created_at.desc,id.desc", "limit": "500", "offset": String(vanaf)])
            alles += deel
            if deel.count < 500 { return alles }
            vanaf += 500
        }
    }

    /// De titel van een onderwerp: precies wat bewaard wordt als bewijs van wat de klant koos.
    static func titel(_ key: String) -> String { aiOnderwerpen.first { $0.key == key }?.title ?? "" }

    /// Een keuze als nieuwe regel bewaren. Geeft de bewaarde regel terug.
    @MainActor static func bewaar(_ data: JSON, _ sessie: Sessie) async throws -> JSON {
        guard let wie = sessie.tokens?.userId else { throw AppFout(t("Log opnieuw in."), status: 401) }
        return try await Rest(sessie: sessie).voegToe("consents", ["user_id": .tekst(wie), "data": data])
    }

    /// Mag een foto naar de AI? Kan de keuze niet gelezen worden, dan laat de app door en beslist de server.
    @MainActor static func maaltijdAiAan(_ sessie: Sessie) async -> Bool {
        guard let rijen = try? await lees(sessie) else { return true }
        return aiStand(rijen)["ai_maaltijd"] ?? false
    }
    static var maaltijdAiUit: String { t("AI-herkenning staat uit. Zet ze aan bij Meer, Wat het MDK’tje mag zien.") }

    // MARK: datum en uur zoals op de accountpagina: "11 december, 09:42", met het jaar erbij als het niet dit jaar was

    static func stempel(_ iso: String?) -> String {
        guard let iso, let datum = tijdstip(iso) else { return t("Datum onbekend") }
        let f = DateFormatter(); f.locale = Opmaak.locale; f.timeZone = TimeZone(identifier: "Europe/Brussels"); f.dateFormat = "HH:mm"
        return t("{datum}, {uur}", ["datum": dag(iso), "uur": f.string(from: datum)])
    }

    /// De dag van een tijdstip, in België: "11 december".
    static func dag(_ iso: String?) -> String { iso.flatMap(tijdstip).map { Opmaak.datum(Opmaak.iso($0)) } ?? "" }

    static func tijdstip(_ iso: String) -> Date? {
        // De databank geeft microseconden mee; die leest de standaardlezer niet altijd.
        let schoon = iso.replacingOccurrences(of: #"\.\d+"#, with: "", options: .regularExpression)
        let lezer = ISO8601DateFormatter()
        lezer.formatOptions = [.withInternetDateTime]
        return lezer.date(from: schoon)
    }
}
