// Progressie, zoals app/progressie.html in de web-app: de feedback van de coach, de cijfers van de laatste 30 dagen,
// je doelen, je gewicht, je trainingen en volume, je voeding, de spierkaart, je records, je oefeningen en de deelkaarten.
// De gegevens komen uit dezelfde tabellen als in de web-app; de rekenregels staan in ProgressieRekenen.swift.
import SwiftUI

@MainActor
final class ProgressieModel: ObservableObject {
    @Published var geladen = false
    @Published var fout: String?
    @Published var alleTrainingen: [JSON] = []
    @Published var recenteTrainingen: [JSON] = []
    @Published var ingecheckt = 0
    @Published var records: [PRecord] = []
    @Published var oefeningen: [POverzicht] = []
    @Published var doelen: DoelenStand?
    @Published var doelData: JSON = .null
    @Published var lid = false
    @Published var gewicht: [PPunt] = []
    @Published var vet: [PPunt] = []
    @Published var spier: [PPunt] = []
    @Published var voeding: [JSON] = []
    @Published var catalogus: [String: POefenInfo] = [:]
    @Published var kaarten: [String: ProgressieKaart] = [:]
    @Published var lichaam = ProgressieLichaam.lokaal()
    var vandaag = Opmaak.iso(Date())

    private static var vasteLijst: [POefenInfo]?

    var afspraakWorkouts: Int? {
        guard let n = doelData["adherence"]["workouts_per_week"].getal, n == n.rounded(), n > 0 else { return nil }
        return Int(n)
    }
    var doelGewicht: Double? { doelData["doel_gewicht_kg"].getal.flatMap { $0 >= 20 && $0 <= 400 ? $0 : nil } }
    var onderhoudKcal: Double? { doelData["onderhoud_kcal"].getal.flatMap { $0 > 0 && $0 <= 15_000 ? $0.rounded() : nil } }
    var kcalDoel: Double? { doelData["target_kcal"].getal.flatMap { $0 > 0 ? $0 : nil } }
    var eiwitDoel: Double? { (doelData["target_eiwit_g"].getal ?? doelData["target_eiwit"].getal).flatMap { $0 > 0 ? $0 : nil } }

    func laad(_ sessie: Sessie) async {
        guard let wie = sessie.tokens?.userId else { return }
        vandaag = Opmaak.iso(Date())
        let rest = Rest(sessie: sessie), nu = vandaag
        let vanaf30 = PDag.terug(nu, 29), vanaf90 = PDag.terug(nu, 89)
        @Sendable @MainActor func alles(_ tabel: String, _ vraag: [String: String]) async throws -> [JSON] {
            var uit: [JSON] = [], offset = 0
            while true {
                var v = vraag; v["user_id"] = "eq.\(wie)"; v["limit"] = "500"; v["offset"] = String(offset)
                let pagina = try await rest.lees(tabel, v)
                uit += pagina
                if pagina.count < 500 { return uit }
                offset += 500
            }
        }
        @Sendable func bereik(_ van: String) -> [String: String] { ["select": "*", "and": "(log_date.gte.\(van),log_date.lte.\(nu))", "order": "log_date.desc,id.desc"] }
        do {
            // De trainingen, het dagboek en de metingen zijn nodig; de rest is extra en mag ontbreken.
            async let dagboekT = alles("daily_logs", bereik(vanaf90))
            async let trainingenT = alles("workout_logs", ["select": "*", "log_date": "lte.\(nu)", "order": "log_date.desc,id.desc"])
            async let metingenT = alles("body_metrics", bereik(vanaf90))
            async let doelRijT = try? rest.lees("targets", ["select": "id,valid_from,data", "user_id": "eq.\(wie)", "valid_from": "lte.\(nu)", "order": "valid_from.desc,id.desc", "limit": "1"])
            async let kompasT = try? rest.roep("kompas_access_state", ["p_user_id": .tekst(wie)])
            async let etenT = try? alles("nutrition_logs", bereik(vanaf30))
            async let standT: DoelenStand? = try? LogAPI(sessie: sessie).lees("doelen", ["vandaag": nu])
            async let lichaamT = ProgressieLichaam.lees(sessie)
            let dagboek = try await dagboekT, trainingen = try await trainingenT, metingen = try await metingenT

            doelData = (await doelRijT)?.first?["data"] ?? .null
            lid = (await kompasT)?["enabled"].bool == true
            voeding = await etenT ?? []
            doelen = await standT
            lichaam = await lichaamT

            alleTrainingen = trainingen
            recenteTrainingen = trainingen.filter { PRekenen.datumVan($0) >= vanaf30 }
                .sorted { a, b in
                    let da = PRekenen.datumVan(a), db = PRekenen.datumVan(b)
                    return da != db ? da > db : (a["created_at"].tekst ?? "") > (b["created_at"].tekst ?? "")
                }
            let perOefening = PRekenen.sessiesPerOefening(trainingen)
            oefeningen = PRekenen.overzicht(perOefening, vandaag: nu)
            records = PRekenen.nieuweRecords(perOefening, vandaag: nu)
            gewicht = PRekenen.reeks("gewicht", metingen: metingen, dagboek: dagboek, vandaag: nu)
            vet = PRekenen.reeks("vet", metingen: metingen, dagboek: dagboek, vandaag: nu)
            spier = PRekenen.reeks("spier", metingen: metingen, dagboek: dagboek, vandaag: nu)
            ingecheckt = Set(dagboek.compactMap { $0["log_date"].tekst }.filter { $0 >= vanaf30 }).count
            fout = nil
            geladen = true
            // De spierkaart is extra: lukt de oefenlijst of de tekening niet, dan staat de rest van de pagina er gewoon.
            if !trainingen.isEmpty {
                async let lijstT = Self.laadLijst()
                async let eigenT = try? rest.lees("custom_exercises", ["select": "id,data", "order": "id.asc"])
                await laadKaart(lichaam)
                var op: [String: POefenInfo] = [:]
                if let lijst = await lijstT {
                    for o in lijst where !o.id.isEmpty { op[o.id] = o }
                    for rij in await eigenT ?? [] {
                        if let data = try? JSONEncoder().encode(rij["data"]), let o = try? JSONDecoder().decode(POefenInfo.self, from: data), !o.id.isEmpty { op[o.id] = o }
                    }
                }
                catalogus = op
            }
        } catch let f as AppFout where f.status == 401 {
            return
        } catch {
            fout = error.localizedDescription
            geladen = true
        }
    }

    private static func laadLijst() async -> [POefenInfo]? {
        if let vasteLijst { return vasteLijst }
        struct Bestand: Decodable { let exercises: [POefenInfo] }
        guard let data = await Statisch.haal("data/exercises.json", wacht: 30) else { return nil }
        let lijst = await Task.detached(priority: .utility) { (try? JSONDecoder().decode(Bestand.self, from: data))?.exercises }.value
        vasteLijst = lijst
        return lijst
    }

    @discardableResult func laadKaart(_ model: String) async -> Bool {
        if kaarten[model] != nil { return true }
        guard let data = await Statisch.haal("data/spierkaart/\(model).json"), let kaart = ProgressieKaart.lees(data) else { return false }
        kaarten[model] = kaart
        return true
    }
}

/// Welk lichaam de spierfiguur toont. Zelfde regel als de web-app (lichaam-model.js): de eigen keuze bij het account,
/// anders het geslacht van "Over jou", anders een oude keuze op dit toestel, anders man.
@MainActor
enum ProgressieLichaam {
    private static let sleutel = "mdk2-spierkaart-lichaam", wachtSleutel = "mdk2-spierkaart-lichaam-wacht"
    private static func geldig(_ w: String?) -> Bool { w == "man" || w == "vrouw" }

    static func lokaal() -> String {
        let w = UserDefaults.standard.string(forKey: sleutel)
        return geldig(w) ? w! : "man"
    }

    static func lees(_ sessie: Sessie) async -> String {
        let opslag = UserDefaults.standard, hier = opslag.string(forKey: sleutel)
        // Een keuze die nog niet bij het account raakte: ze geldt, en gaat nu alsnog mee.
        if opslag.bool(forKey: wachtSleutel), geldig(hier) { Task { await stuur(hier!, sessie) }; return hier! }
        if let gebruiker = try? await auth(sessie, methode: "GET", body: nil), let voorkeur = gebruiker["user_metadata"]["lichaam"].tekst, geldig(voorkeur) {
            opslag.set(voorkeur, forKey: sleutel)
            return voorkeur
        }
        if let wie = sessie.tokens?.userId, let rij = try? await Rest(sessie: sessie).lees("klant_kenmerken", ["select": "geslacht", "user_id": "eq.\(wie)", "limit": "1"]).first,
           let geslacht = rij["geslacht"].tekst, geldig(geslacht) { return geslacht }
        return lokaal()
    }

    /// De klant kiest zelf: meteen op dit toestel, en bij zijn account zodat de keuze op elk toestel geldt.
    static func bewaar(_ waarde: String, _ sessie: Sessie) async {
        guard geldig(waarde) else { return }
        UserDefaults.standard.set(waarde, forKey: sleutel)
        UserDefaults.standard.set(true, forKey: wachtSleutel)
        await stuur(waarde, sessie)
    }

    private static func stuur(_ waarde: String, _ sessie: Sessie) async {
        guard (try? await auth(sessie, methode: "PUT", body: ["data": ["lichaam": .tekst(waarde)]])) != nil else { return }
        if UserDefaults.standard.string(forKey: sleutel) == waarde { UserDefaults.standard.removeObject(forKey: wachtSleutel) }
    }

    /// De gebruiker bij de aanmelddienst lezen of zijn voorkeuren aanpassen (zoals supabase.auth.updateUser in de web-app).
    private static func auth(_ sessie: Sessie, methode: String, body: JSON?) async throws -> JSON {
        let config = try await RuntimeConfig.haal()
        guard let url = URL(string: config.supabaseUrl + "/auth/v1/user") else { throw AppFout("De app kan de server niet bereiken. Probeer opnieuw.") }
        var verzoek = URLRequest(url: url)
        verzoek.httpMethod = methode
        verzoek.timeoutInterval = 8
        verzoek.setValue(config.supabasePublishableKey, forHTTPHeaderField: "apikey")
        verzoek.setValue("Bearer \(try await sessie.geldigToken())", forHTTPHeaderField: "Authorization")
        if let body { verzoek.setValue("application/json", forHTTPHeaderField: "Content-Type"); verzoek.httpBody = try JSONEncoder().encode(body) }
        let (data, antwoord) = try await URLSession.shared.data(for: verzoek)
        guard (antwoord as? HTTPURLResponse)?.statusCode == 200 else { throw AppFout("Je keuze is niet bewaard. Probeer het zo opnieuw.") }
        return try JSONDecoder().decode(JSON.self, from: data)
    }
}

/// Wat er in het venster onderaan open staat.
enum ProgressieVenster: Identifiable {
    case oefening(POverzicht), spier(PSpier, Int)
    var id: String {
        switch self {
        case .oefening(let o): return "o-" + o.sleutel
        case .spier(let s, let dagen): return "s-\(s.spier)-\(dagen)"
        }
    }
}

struct ProgressieScherm: View {
    @EnvironmentObject private var sessie: Sessie
    @EnvironmentObject private var navigatie: Navigatie
    @StateObject private var model = ProgressieModel()
    @State private var venster: ProgressieVenster?
    @State private var doelenOpen = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                Eyebrow(tekst: "Jouw ontwikkeling")
                PaginaKop(titel: "Elke stap telt.", terug: nil).padding(.top, 6)
                if !model.geladen {
                    Text("Progressie laden…").font(.tekst(14)).foregroundStyle(Kleur.dim).padding(.top, 24)
                } else if let fout = model.fout {
                    Text(fout).font(.tekst(15)).foregroundStyle(Kleur.fout).padding(14).frame(maxWidth: .infinity, alignment: .leading)
                        .background(Color(hex: 0x351d1c)).clipShape(RoundedRectangle(cornerRadius: 10))
                        .overlay(RoundedRectangle(cornerRadius: 10).stroke(Color(hex: 0x8c4b48), lineWidth: 1)).padding(.top, 20)
                        .accessibilityLabel("Fout: \(fout)")
                    Button("Opnieuw proberen") { Task { await model.laad(sessie) } }.buttonStyle(ProgressieStilleKnop()).padding(.top, 12)
                } else {
                    inhoud
                }
            }
            .padding(.horizontal, 20).padding(.top, 18).padding(.bottom, 40)
        }
        .refreshable { await model.laad(sessie) }
        .pagina()
        .task { await model.laad(sessie) }
        .sheet(item: $venster) { ProgressieVensterBlad(venster: $0) }
        .sheet(isPresented: $doelenOpen) {
            DoelenBlad(oefeningen: model.oefeningen.filter(\.gewogen).map(\.naam)) { Task { await model.laad(sessie) } }.environmentObject(sessie)
        }
    }

    @ViewBuilder private var inhoud: some View {
        // Volgorde van de web-app: eerst wat de coach zei en de cijfers, dan de verlopen, dan het detail.
        // Wie geen gewicht bijhoudt, krijgt die sectie onderaan.
        // Het blok "Van je coach" is dat van het feedbackscherm (FeedbackScherm.swift); het leest zelf de laatste feedback.
        FeedbackCoachBlok().padding(.top, 20)
        Eyebrow(tekst: "Laatste 30 dagen").padding(.top, 24)
        ProgressieSamenvatting(trainingen: model.recenteTrainingen.count, ingecheckt: model.ingecheckt, records: model.records.count).padding(.top, 10)
        ProgressieDoelen(stand: model.doelen, lid: model.lid) { doelenOpen = true }
        if !model.gewicht.isEmpty { ProgressieGewicht(model: model) { navigatie.open(.metingen) } }
        ProgressieTrainingen(model: model) { navigatie.ga(.training) }
        ProgressieVoeding(model: model) { navigatie.ga(.voeding) }
        ProgressieSpieren(model: model) { venster = .spier($0, $1) }
        ProgressieRecords(records: model.records) { sleutel in if let o = model.oefeningen.first(where: { $0.sleutel == sleutel }) { venster = .oefening(o) } }
        ProgressieOefeningen(oefeningen: model.oefeningen) { venster = .oefening($0) }
        if model.gewicht.isEmpty { ProgressieGewicht(model: model) { navigatie.open(.metingen) } }
        // Deelkaarten (ProgressieDelen.swift), zoals deelSectie in progress.js: altijd als laatste.
        ProgressieDelen(model: model)
    }
}
