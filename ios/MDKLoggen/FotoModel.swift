// Een maaltijd loggen met een foto, zoals assets/features/client/photo-flow.js: de foto gaat naar de eigen opslag
// (reserveren, uploaden, laten nakijken), de AI herkent de maaltijd, de klant bevestigt de porties, en de maaltijd
// komt in zijn dag met de foto eraan gekoppeld. Elke stap kan opnieuw zonder dat er iets dubbel komt: het concept
// staat op het toestel tot de maaltijd bevestigd is.
import SwiftUI
import UIKit

extension Notification.Name {
    /// Een maaltijd met foto is bewaard; het object is de datum (jjjj-mm-dd). De voedingspagina kan hierop herladen.
    static let fotoMaaltijdBewaard = Notification.Name("mdk.foto.maaltijd.bewaard")
}

struct FotoItem: Codable, Identifiable, Equatable {
    var id = UUID()
    var name: String
    var grams: Double
    var kcal: Double
    var eiwit: Double
    var vet: Double
    var kh: Double
    var vezels: Double
    /// De waarden van voor het typen of schuiven: een ander gewicht vertrekt altijd daarvan (zie VoedingNakijkRegels.schaal).
    var basis: [String: Double]? = nil

    static let velden = ["kcal", "eiwit", "vet", "kh", "vezels"]

    func waarde(_ veld: String) -> Double {
        switch veld { case "grams": return grams; case "kcal": return kcal; case "eiwit": return eiwit; case "vet": return vet; case "kh": return kh; default: return vezels }
    }
    mutating func zet(_ veld: String, _ waarde: Double) {
        switch veld { case "grams": grams = waarde; case "kcal": kcal = waarde; case "eiwit": eiwit = waarde; case "vet": vet = waarde; case "kh": kh = waarde; default: vezels = waarde }
    }

    /// De regel met de macro's onder een ingrediënt: "6,5 g eiwit, 27 g koolhydraten, 1,2 g vet, 3 g vezels".
    var macroRegel: String { VoedingTekst.macros(Macro(kcal: kcal, eiwit: eiwit, vet: vet, kh: kh, vezels: vezels)) }
}

enum FotoGetal {
    /// Een getal zonder nullen achteraan, met een komma: "71,3".
    static func toon(_ waarde: Double) -> String { Getal.veld(waarde) }
    static func rond1(_ waarde: Double) -> Double { (waarde * 10).rounded() / 10 }
}

/// Het concept van één foto, bewaard op het toestel tot de maaltijd bevestigd is.
struct FotoConcept: Codable {
    var version = 1
    var userId: String
    var requestId = UUID().uuidString.lowercased()
    var assetId: String?
    var assetPath: String?
    var assetState: String?
    var aiRequestId: String?
    var naam = ""
    var confidence = "medium"
    var items: [FotoItem]?
    var datum: String
    var maaltijd: String
    var remember = true
    var payload: JSON?
    var mealId: JSON?
    var attached = false

    var wacht: Bool { assetId != nil && !attached }
}

@MainActor
final class FotoModel: ObservableObject {
    static let maxBytes = 10 * 1024 * 1024

    enum Fase: String { case geen = "", uploaden = "Uploaden…", herkennen = "Herkennen…", opslaan = "Opslaan…", verwijderen = "Verwijderen…" }

    @Published private(set) var concept: FotoConcept
    @Published private(set) var bezig = false
    @Published private(set) var fase: Fase = .geen
    @Published var fout: String?
    @Published private(set) var voorbeeld: UIImage?
    @Published var bladOpen = false
    @Published var bevestigVerwijderen = false
    /// De klant gaf nog geen toestemming om foto's door AI te laten bekijken: het blad vraagt het eerst (nr. 13).
    @Published private(set) var vraagAi = false
    /// Het bewaarde concept is onleesbaar: de knop blijft dicht en de pagina zegt waarom.
    @Published private(set) var kapot: String?

    let sessie: Sessie
    private let datum: () -> String
    private let maaltijd: () -> String?
    private let klaar: (String) -> Void
    private var bytes: Data?
    private let sleutel: String

    /// `datum` en `maaltijd`: de pagina kan een gekozen dag en maaltijd meegeven. `klaar`: na het bewaren, met de datum.
    init(sessie: Sessie, datum: @escaping () -> String = { Opmaak.iso(Date()) }, maaltijd: @escaping () -> String? = { nil }, klaar: @escaping (String) -> Void = { _ in }) {
        self.sessie = sessie
        self.datum = datum
        self.maaltijd = maaltijd
        self.klaar = klaar
        let wie = sessie.tokens?.userId ?? ""
        sleutel = "mdk2-photo-\(wie)-draft"
        concept = FotoConcept(userId: wie, datum: datum(), maaltijd: maaltijd() ?? Self.standaardMaaltijd())
        if let data = UserDefaults.standard.data(forKey: sleutel) {
            if let bewaard = try? JSONDecoder().decode(FotoConcept.self, from: data), bewaard.version == 1, bewaard.userId == wie { concept = bewaard }
            else { kapot = t("Je fotoconcept kan niet worden hersteld. Kies je foto opnieuw.") }
        }
    }

    /// Welke maaltijd hoort bij dit uur.
    static func standaardMaaltijd(_ nu: Date = Date()) -> String {
        var kalender = Calendar(identifier: .gregorian)
        kalender.timeZone = TimeZone(identifier: "Europe/Brussels") ?? .current
        let uur = kalender.component(.hour, from: nu)
        return uur < 11 ? "ontbijt" : uur < 16 ? "lunch" : uur < 21 ? "diner" : "snack"
    }

    private func vers() -> FotoConcept { FotoConcept(userId: sessie.tokens?.userId ?? "", datum: datum(), maaltijd: maaltijd() ?? Self.standaardMaaltijd()) }
    private func bewaarConcept() { if let data = try? JSONEncoder().encode(concept) { UserDefaults.standard.set(data, forKey: sleutel) } }

    /// Het onleesbare concept weggooien, zodat de klant opnieuw kan beginnen.
    func wisKapot() { UserDefaults.standard.removeObject(forKey: sleutel); kapot = nil; concept = vers() }

    // MARK: wat het scherm toont

    var nakijken: Bool { concept.items != nil && !bezig && concept.payload == nil && concept.mealId == nil }
    var titel: String {
        if bezig { return t(fase.rawValue) }
        if concept.mealId != nil { return t("Foto koppelen") }
        if concept.payload != nil { return t("Opslag bevestigen") }
        if concept.items != nil { return t("Bevestig porties") }
        return fout != nil ? t("Foto verwerken") : t("Even geduld")
    }
    /// De regel onder de titel: hoe ver de foto staat, of wat er op staat.
    var onderTitel: String? {
        if nakijken, let n = concept.items?.count { return meervoud(n, "{n} product herkend", "{n} producten herkend") }
        if bezig, fase == .uploaden { return t("Stap 1 / 3") }
        if bezig, fase == .herkennen { return t("Stap 2 / 3") }
        return nil
    }
    var bezigTekst: String {
        switch fase {
        case .uploaden: return t("Je foto wordt geüpload…")
        case .herkennen: return t("Je foto wordt herkend…")
        case .verwijderen: return t("Je foto wordt verwijderd…")
        default: return t("Je foto wordt opgeslagen…")
        }
    }
    var magFotoActies: Bool { !bezig && concept.payload == nil && concept.mealId == nil }
    var heeftFoto: Bool { concept.assetId != nil || voorbeeld != nil }
    var totaal: [String: Double] {
        var uit: [String: Double] = [:]
        for veld in ["grams"] + FotoItem.velden { uit[veld] = FotoGetal.rond1((concept.items ?? []).reduce(0) { $0 + $1.waarde(veld) }) }
        return uit
    }

    // MARK: de lijst aanpassen

    /// Een grotere portie betekent evenredig meer voedingswaarde. Alleen grammen schalen mee.
    func zet(_ id: UUID, _ veld: String, _ waarde: Double) {
        guard var items = concept.items, let i = items.firstIndex(where: { $0.id == id }) else { return }
        if veld == "grams" {
            let van = items[i].basis ?? Dictionary(uniqueKeysWithValues: (["grams"] + FotoItem.velden).map { ($0, items[i].waarde($0)) })
            items[i].basis = van
            if waarde > 0, let oud = van["grams"], oud > 0 {
                for v in FotoItem.velden { items[i].zet(v, FotoGetal.rond1((van[v] ?? 0) * waarde / oud)) }
            }
        } else { items[i].basis = nil }
        items[i].zet(veld, waarde)
        concept.items = items
        bewaarConcept()
    }
    func zetNaam(_ id: UUID, _ naam: String) {
        guard let i = concept.items?.firstIndex(where: { $0.id == id }) else { return }
        concept.items?[i].name = naam
        bewaarConcept()
    }
    func verwijder(_ id: UUID) {
        guard let items = concept.items else { return }
        if items.count == 1 { fout = t("Houd minstens één ingrediënt over of neem de foto opnieuw."); return }
        concept.items = items.filter { $0.id != id }
        bewaarConcept()
    }
    func kiesMaaltijd(_ sleutel: String) { concept.maaltijd = sleutel; bewaarConcept() }
    func zetOnthoud(_ aan: Bool) { concept.remember = aan; bewaarConcept() }

    // MARK: de stroom

    /// Tik op de knop van de pagina: een foto die klaarstaat gaat verder; anders mag de klant kiezen (geeft true).
    func tik() -> Bool {
        if kapot != nil { return false }
        if bezig { bladOpen = true; return false }
        if concept.wacht { Task { await hervat() }; return false }
        return true
    }

    /// Een gekozen of genomen foto. De app maakt er een JPEG van (ook van HEIC) en verkleint ze tot 2000 punten.
    func kies(_ beeld: UIImage) async {
        guard !bezig else { return }
        guard let data = Self.jpeg(beeld), !data.isEmpty, data.count <= Self.maxBytes else {
            fout = t("Deze foto kan niet gebruikt worden. Kies een andere foto."); bladOpen = true; return
        }
        if concept.payload != nil, !concept.attached { fout = t("Bevestig eerst de opslag van je vorige maaltijd."); bladOpen = true; return }
        bezig = true
        do {
            // De vorige, nog niet bevestigde foto gaat pas weg nu er een nieuwe is.
            if let oud = concept.assetId, !concept.attached { try await media("delete", ["asset_id": .tekst(oud)]) }
            concept = vers()
            bytes = data
            voorbeeld = UIImage(data: data)
            bewaarConcept()
            fout = nil; bezig = false; fase = .uploaden; bevestigVerwijderen = false
            bladOpen = true
            await verwerk()
        } catch { bezig = false; fout = error.localizedDescription; bladOpen = true }
    }

    func kiesMislukt() { fout = t("Deze foto kan niet gebruikt worden. Kies een andere foto."); bladOpen = true }

    func hervat() async {
        fout = nil
        bladOpen = true
        await laadVoorbeeld()
        if concept.items == nil, concept.payload == nil, concept.mealId == nil { await verwerk() }
    }

    func opnieuw() async {
        if concept.payload != nil || concept.mealId != nil { await bewaar() } else { await verwerk() }
    }

    func verwerk() async {
        guard !bezig else { return }
        bezig = true; fout = nil
        defer { bezig = false }
        do {
            // Gaf de klant nog geen toestemming, dan wordt de foto niet geüpload en niet verstuurd: eerst de vraag.
            if concept.items == nil, !(await Toestemming.maaltijdAiAan(sessie)) { vraagAi = true; return }
            if concept.assetId == nil {
                fase = .uploaden
                guard let bytes else { throw AppFout(t("Kies eerst een foto.")) }
                let asset = try await upload(bytes)
                guard let id = asset["id"].tekst, let pad = asset["path"].tekst, let staat = asset["state"].tekst, ["ready", "attached"].contains(staat) else {
                    throw AppFout(t("De upload is nog niet bevestigd."))
                }
                concept.assetId = id; concept.assetPath = pad; concept.assetState = staat
                bewaarConcept()
            }
            if concept.items == nil, let assetId = concept.assetId {
                fase = .herkennen
                if concept.aiRequestId == nil { concept.aiRequestId = UUID().uuidString.lowercased() }
                bewaarConcept()
                let ai = try await herken(assetId)
                let items = ai["items"].lijst.compactMap { rij -> FotoItem? in
                    guard let naam = rij["name"].tekst, let gram = rij["grams"].getal, let kcal = rij["kcal"].getal, let eiwit = rij["eiwit"].getal,
                          let vet = rij["vet"].getal, let kh = rij["kh"].getal, let vezels = rij["vezels"].getal else { return nil }
                    return FotoItem(name: naam, grams: gram, kcal: kcal, eiwit: eiwit, vet: vet, kh: kh, vezels: vezels)
                }
                guard !items.isEmpty, items.count == ai["items"].lijst.count else { throw AppFout(t("De AI gaf geen bruikbaar voorstel. Probeer opnieuw."), status: 422) }
                concept.items = items
                concept.naam = ai["name"].tekst ?? items[0].name
                concept.confidence = ai["confidence"].tekst ?? "medium"
                bewaarConcept()
            }
        } catch {
            let app = error as? AppFout
            if app?.code == "AI_RESTART" || (app?.status != nil && app?.status != 409) { concept.aiRequestId = nil }
            bewaarConcept()
            fout = error.localizedDescription
        }
    }

    /// "Aanzetten": de keuze is bewaard, de foto gaat verder.
    func aiAan() async { vraagAi = false; await verwerk() }

    /// "Niet nu": er wordt niets bewaard over de keuze. Een foto die nog nergens staat, verdwijnt met het blad.
    func nietNu() {
        vraagAi = false; bladOpen = false
        guard concept.assetId == nil else { return }
        concept = vers(); bytes = nil; voorbeeld = nil
        UserDefaults.standard.removeObject(forKey: sleutel)
    }

    func bewaar() async {
        guard !bezig, !concept.attached else { return }
        bezig = true; fase = .opslaan; fout = nil
        do {
            // Eerst helemaal opbouwen, dan pas vastleggen: klopt een ingrediënt niet, dan blijft de lijst open.
            if concept.payload == nil { concept.payload = try bouwPayload(); bewaarConcept() }
            guard let payload = concept.payload, let assetId = concept.assetId, let wie = sessie.tokens?.userId, let dag = payload["datum"].tekst else { throw AppFout(t("Upload en controleer eerst je foto.")) }
            if concept.mealId == nil {
                let rijen = try await Rest(sessie: sessie).lees("nutrition_logs", ["user_id": "eq.\(wie)", "log_date": "eq.\(dag)", "select": "id,data"])
                let rij: JSON
                if let bestaand = rijen.first(where: { $0["data"]["asset_id"].tekst == assetId }) { rij = bestaand }
                else {
                    switch try await API(sessie: sessie).bewaarOfWacht(tabel: "nutrition_logs", rij: ["user_id": .tekst(wie), "log_date": .tekst(dag), "request_id": .tekst(concept.requestId), "data": payload]) {
                    case .bewaard(let bewaard): rij = bewaard
                    case .wacht:
                        // Geen verbinding: de maaltijd staat in de wachtrij en gaat later mee. De foto koppelen kan pas
                        // als de server de maaltijd heeft; het concept blijft staan, opnieuw proberen maakt niets dubbel.
                        bezig = false
                        fout = Wachtrij.wachtTekst("nutrition_logs")
                        NotificationCenter.default.post(name: .voedingGewijzigd, object: dag)
                        return
                    }
                }
                guard !rij["id"].isNull else { throw AppFout(t("Opslaan werd niet bevestigd. Probeer opnieuw.")) }
                concept.mealId = rij["id"]
                concept.payload = rij["data"]
                bewaarConcept()
            }
            try await media("attach", ["asset_id": .tekst(assetId), "nutrition_log_id": concept.mealId ?? .null])
            concept.attached = true
            bezig = false
            bladOpen = false
            voorbeeld = nil; bytes = nil
            UserDefaults.standard.removeObject(forKey: sleutel)
            concept = vers()
            NotificationCenter.default.post(name: .fotoMaaltijdBewaard, object: dag)
            klaar(dag)
        } catch {
            bezig = false
            fout = t("Opslaan nog niet volledig bevestigd: {fout}. Probeer opnieuw; je maaltijd wordt niet dubbel toegevoegd.", ["fout": Self.zonderPunt(error)])
        }
    }

    /// Alleen een foto die nog niet bewaard is, kan hier weg.
    func gooiWeg() async {
        guard !bezig, concept.payload == nil, concept.mealId == nil else { return }
        bezig = true; fase = .verwijderen; fout = nil
        do { if let id = concept.assetId { try await media("delete", ["asset_id": .tekst(id)]) } }
        catch {
            bezig = false; bevestigVerwijderen = false
            fout = t("Foto verwijderen mislukt: {fout}. Je foto is nog niet weg; probeer opnieuw.", ["fout": Self.zonderPunt(error)])
            return
        }
        concept = vers(); bytes = nil; voorbeeld = nil; bevestigVerwijderen = false; bezig = false
        UserDefaults.standard.removeObject(forKey: sleutel)
        bladOpen = false
    }

    // MARK: de maaltijd zoals ze bewaard wordt (mealPhotoPayload + fotoItems)

    private func bouwPayload() throws -> JSON {
        guard Maaltijd(rawValue: concept.maaltijd) != nil else { throw AppFout(t("Kies een maaltijdtype.")) }
        guard concept.datum.range(of: #"^\d{4}-\d{2}-\d{2}$"#, options: .regularExpression) != nil, Opmaak.dag(concept.datum) != nil else { throw AppFout(t("Kies een geldige datum.")) }
        guard let assetId = concept.assetId, let pad = concept.assetPath, let items = concept.items else { throw AppFout(t("Upload en controleer eerst je foto.")) }
        let naam = concept.naam.trimmingCharacters(in: .whitespacesAndNewlines)
        if naam.isEmpty { throw AppFout(t("Geef je maaltijd een naam.")) }
        let labels = ["grams": t("gewicht"), "kcal": t("kcal"), "eiwit": t("eiwit"), "vet": t("vet"), "kh": t("koolhydraten"), "vezels": t("vezels")]
        for veld in ["grams"] + FotoItem.velden {
            let waarde = totaal[veld] ?? .nan
            if !waarde.isFinite || waarde < 0 || (veld == "grams" && waarde == 0) {
                throw AppFout(t("Kijk {veld} na: vul een getal in, bijvoorbeeld 120.", ["veld": labels[veld] ?? veld]))
            }
        }
        let lijst: [JSON] = try items.map { item in
            let itemNaam = item.name.trimmingCharacters(in: .whitespacesAndNewlines)
            if itemNaam.isEmpty || itemNaam.count > 200 { throw AppFout(t("Geef elk product een naam van maximaal 200 tekens.")) }
            for veld in ["grams"] + FotoItem.velden {
                let waarde = item.waarde(veld)
                if !waarde.isFinite || waarde < 0 || waarde > 50000 || (veld == "grams" && waarde == 0) { throw AppFout(t("Controleer de porties en voedingswaarden voor je toevoegt.")) }
            }
            return ["name": .tekst(itemNaam), "grams": .getal(item.grams), "kcal": .getal(item.kcal), "eiwit": .getal(item.eiwit), "vet": .getal(item.vet),
                    "kh": .getal(item.kh), "vezels": .getal(item.vezels), "source": "openai", "confidence": .tekst(concept.confidence), "edited": true]
        }
        return ["asset_id": .tekst(assetId), "photoPath": .tekst(pad), "items": .lijst(lijst), "maaltijd": .tekst(concept.maaltijd), "datum": .tekst(concept.datum),
                "name": .tekst(naam), "remember": .bool(concept.remember)]
    }

    /// Een melding die in een langere zin komt te staan, zonder haar eigen punt.
    private static func zonderPunt(_ fout: Error) -> String {
        let tekst = fout.localizedDescription
        return tekst.hasSuffix(".") ? String(tekst.dropLast()) : tekst
    }

    // MARK: server

    @discardableResult
    private func media(_ actie: String, _ body: JSON) async throws -> JSON {
        do { return try await API(sessie: sessie).post("media/\(actie)", body, wacht: 45) }
        catch let fout as AppFout {
            if fout.status == nil { throw AppFout(t("De fotoactie is niet bevestigd. Controleer je verbinding en probeer opnieuw.")) }
            if fout.code == nil, fout.status != 401 { throw AppFout(t("De fotoactie kon niet worden voltooid. Probeer opnieuw."), status: fout.status) }
            throw fout
        }
    }

    private func herken(_ assetId: String) async throws -> JSON {
        do { return try await API(sessie: sessie).post("ai/meal", ["request_id": .tekst(concept.aiRequestId ?? ""), "asset_id": .tekst(assetId), "consent": true], wacht: 60) }
        catch let fout as AppFout {
            if fout.status == nil { throw AppFout(t("De AI-aanvraag is niet bevestigd. Controleer je verbinding en probeer opnieuw.")) }
            if fout.code == nil, fout.status != 401 { throw AppFout(t("De AI kon geen voorstel maken. Probeer opnieuw."), status: fout.status) }
            throw fout
        }
    }

    /// Reserveren, de bytes naar de opslag sturen, en de server laten nakijken (zoals uploadMealPhoto).
    private func upload(_ data: Data) async throws -> JSON {
        guard let wie = sessie.tokens?.userId else { throw AppFout(t("Log opnieuw in."), status: 401) }
        let asset = try await media("reserve", ["request_id": .tekst(concept.requestId), "content_type": "image/jpeg", "byte_size": .getal(Double(data.count))])
        guard let id = asset["id"].tekst, asset["owner_id"].tekst == wie, let pad = asset["path"].tekst, pad.hasPrefix(wie + "/"), !pad.contains("..") else {
            throw AppFout(t("De uploadbestemming kon niet veilig bevestigd worden."))
        }
        if ["ready", "attached"].contains(asset["state"].tekst ?? "") { return asset }
        if asset["state"].tekst == "reserved" {
            // Alleen toevoegen: na een verloren antwoord kan het bestand er al staan. De controle hieronder beslist.
            try? await stuurBytes(data, pad: pad)
        }
        let af = try await media("complete", ["asset_id": .tekst(id), "request_id": .tekst(concept.requestId)])
        guard ["ready", "attached"].contains(af["state"].tekst ?? "") else { throw AppFout(t("Je foto wordt nog verwerkt. Probeer de status opnieuw.")) }
        return af
    }

    private func stuurBytes(_ data: Data, pad: String) async throws {
        let config = try await RuntimeConfig.haal()
        guard let url = URL(string: config.supabaseUrl + "/storage/v1/object/nutrition-photos/" + pad) else { return }
        var vraag = URLRequest(url: url)
        vraag.httpMethod = "POST"
        vraag.timeoutInterval = 60
        vraag.setValue(config.supabasePublishableKey, forHTTPHeaderField: "apikey")
        vraag.setValue("Bearer \(try await sessie.geldigToken())", forHTTPHeaderField: "Authorization")
        vraag.setValue("image/jpeg", forHTTPHeaderField: "Content-Type")
        vraag.setValue("max-age=0", forHTTPHeaderField: "Cache-Control")
        vraag.setValue("false", forHTTPHeaderField: "x-upsert")
        _ = try await URLSession.shared.upload(for: vraag, from: data)
    }

    /// Het voorbeeld van een foto die al in de opslag staat (na het heropenen van een concept).
    private func laadVoorbeeld() async {
        guard voorbeeld == nil, let id = concept.assetId else { return }
        guard let uit = try? await media("preview", ["asset_id": .tekst(id)]), let adres = uit["url"].tekst, let url = URL(string: adres) else { return }
        var vraag = URLRequest(url: url)
        vraag.cachePolicy = .reloadIgnoringLocalCacheData
        guard let (data, antwoord) = try? await URLSession.shared.data(for: vraag), (antwoord as? HTTPURLResponse)?.statusCode == 200,
              !data.isEmpty, data.count <= Self.maxBytes, let beeld = UIImage(data: data) else { return }
        voorbeeld = beeld
    }

    /// Een JPEG van hoogstens 2000 punten aan de lange kant, rechtop gezet en zonder gegevens van de camera.
    static func jpeg(_ beeld: UIImage) -> Data? {
        let lang = max(beeld.size.width, beeld.size.height)
        guard lang > 0 else { return nil }
        let schaal = min(1, 2000 / lang)
        let maat = CGSize(width: (beeld.size.width * schaal).rounded(), height: (beeld.size.height * schaal).rounded())
        let vorm = UIGraphicsImageRendererFormat()
        vorm.scale = 1
        vorm.opaque = true
        let klein = UIGraphicsImageRenderer(size: maat, format: vorm).image { _ in
            UIColor.white.setFill()
            UIRectFill(CGRect(origin: .zero, size: maat))
            beeld.draw(in: CGRect(origin: .zero, size: maat))
        }
        return klein.jpegData(compressionQuality: 0.85)
    }
}
