// De weekreflectie, 1 op 1 zoals app/weeklog.html: dezelfde blokken, velden, voorbeelden en keuzes. Bewaard in
// `weekly_summaries`, één rij per (user_id, week "JJJJ-Www"), rechtstreeks in de databank zoals de web-app doet.
// Velden in de rij die de app niet kent, blijven staan.
import SwiftUI

@MainActor
final class WeekreflectieModel: ObservableObject {
    @Published var weekVan: String
    @Published var weekTot: String
    @Published var waarden: [String: String] = [:]
    @Published var open: [String: Bool] = [:]
    @Published var geladen = false
    @Published var bezig = false
    @Published var status = "Laden…"
    @Published var statusFout = false
    @Published var melding: DagboekMeldingTekst?
    private var basis: JSON = .object([:])
    private var server: [String: String] = [:]
    private var wie: String?
    private var beurt = 0

    /// De inhoudelijke velden, met de sleutels van de web-app (VELDEN in pagina-weeklog.js, zonder weekVan en weekTot).
    static let velden = ["skinRug", "skinBuik", "skinBiceps", "skinTriceps", "tanitaGewicht", "tanitaVet", "tanitaSpier", "tanitaWater", "tanitaVisceraal",
                         "libido", "huidkwaliteit", "sociaal", "mondzorg", "sauna", "goed", "moeilijk", "vraag", "foto", "cyclus", "notities"]
    static let getalVelden: Set<String> = ["skinRug", "skinBuik", "skinBiceps", "skinTriceps", "tanitaGewicht", "tanitaVet", "tanitaSpier", "tanitaWater", "tanitaVisceraal", "sauna"]
    static let blokken: [String: [String]] = [
        "lichaam": ["skinRug", "skinBuik", "skinBiceps", "skinTriceps", "tanitaGewicht", "tanitaVet", "tanitaSpier", "tanitaWater", "tanitaVisceraal"],
        "welzijn": ["libido", "huidkwaliteit", "sociaal", "mondzorg", "sauna"],
        "extra": ["foto", "cyclus", "notities"],
    ]

    init() {
        // Standaard: de vorige zondag tot en met zaterdag (zoals de web-app).
        let vandaag = DagboekDatum.vandaag
        let weekdag = DagboekStijl.kalender.component(.weekday, from: Opmaak.dag(vandaag) ?? Date()) - 1 // zo = 0
        let zondag = DagboekDatum.plus(vandaag, dagen: -(weekdag == 0 ? 7 : weekdag))
        weekVan = zondag; weekTot = DagboekDatum.plus(zondag, dagen: 6)
    }

    private static func ingevuld(_ w: [String: String]) -> [String: String] { w.filter { !$0.value.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty } }
    private func sleutel(_ week: String) -> String { "mdk2-weeklog-concept-\(wie ?? "")-\(week)" }
    var week: String? { DagboekDatum.isoWeek(weekVan) }

    private func lees(_ data: JSON) -> [String: String] {
        var uit: [String: String] = [:]
        for veld in Self.velden {
            if let t = data[veld].tekst { uit[veld] = Self.getalVelden.contains(veld) ? DagboekGetal.toon(t) : t }
            else if case .getal(let g) = data[veld] { uit[veld] = Getal.veld(g) }
        }
        return uit
    }

    private func rij(_ sessie: Sessie, _ wie: String, _ week: String) async throws -> JSON? {
        try await Rest(sessie: sessie).lees("weekly_summaries", ["select": "id,week,data", "user_id": "eq.\(wie)", "week": "eq.\(week)", "limit": "1"]).first
    }

    /// "Week van" gekozen: "week tot" schuift mee (zes dagen later) en de week wordt opnieuw geladen.
    func kiesVan(_ iso: String, _ sessie: Sessie) async {
        guard iso != weekVan else { return }
        weekVan = iso; weekTot = DagboekDatum.plus(iso, dagen: 6)
        await laad(sessie)
    }

    /// De server is de bron; een concept (nog niet verzonden invoer) komt erbovenop.
    func laad(_ sessie: Sessie) async {
        guard let wie = sessie.tokens?.userId else { return }
        self.wie = wie
        beurt += 1
        let mijn = beurt
        waarden = [:]; geladen = false; statusFout = false
        guard let week else { geladen = true; status = "Kies eerst de datum bij \"week van\"."; return }
        status = "Wordt opgeslagen als week \(week). Laden…"
        var bestaand: JSON?
        var fout = ""
        do { bestaand = try await rij(sessie, wie, week) }
        catch let f as AppFout where f.status == 401 { return }
        catch { fout = error.localizedDescription }
        guard mijn == beurt else { return } // intussen een andere week gekozen

        basis = bestaand?["data"] ?? .object([:])
        if basis.object == nil { basis = .object([:]) }
        server = lees(basis)
        var nieuw = server
        let concept = DagboekConcept.lees(sleutel(week))
        if let concept { for (k, v) in concept { nieuw[k] = v } }
        waarden = nieuw
        let nu = Self.ingevuld(nieuw)
        open = Self.blokken.mapValues { velden in velden.contains { nu[$0] != nil } }
        geladen = true

        if !fout.isEmpty {
            statusFout = true
            status = "Week \(week) kon niet worden gecontroleerd: \(fout). \(concept != nil ? "Je lokale concept is geladen." : "Je kunt een lokaal concept invullen.") Bij versturen kan een eerdere registratie worden vervangen."
        } else if bestaand != nil {
            status = "Wordt opgeslagen als week \(week). Er staat al een weeklog voor deze week; versturen overschrijft die."
        } else {
            status = "Wordt opgeslagen als week \(week). \(concept != nil ? "Lokaal concept geladen, nog niet verzonden." : "Nog geen registratie voor deze week.")"
        }
    }

    func houdConceptBij() {
        guard geladen, wie != nil, let week else { return }
        let nu = Self.ingevuld(waarden)
        if nu.isEmpty || nu == Self.ingevuld(server) { DagboekConcept.wis(sleutel(week)) } else { DagboekConcept.bewaar(sleutel(week), waarden) }
    }

    func bewaar(_ sessie: Sessie) async {
        guard let wie = sessie.tokens?.userId, geladen, !bezig else { return }
        melding = nil
        guard !weekVan.isEmpty, !weekTot.isEmpty else { melding = .init(tekst: "Vul zowel \"week van\" als \"week tot\" in.", soort: .fout); return }
        guard weekTot >= weekVan else { melding = .init(tekst: "De einddatum ligt voor de startdatum. Pas de datums aan.", soort: .fout); return }
        guard let week else { melding = .init(tekst: "De datum bij \"week van\" is niet geldig.", soort: .fout); return }
        bezig = true
        defer { bezig = false }
        do {
            // Eerst kijken wat er nu staat: zo blijven velden die de app niet kent bewaard, ook als de rij intussen wijzigde.
            let bestaand = try await rij(sessie, wie, week)
            var data = bestaand?["data"] ?? basis
            if data.object == nil { data = .object([:]) }
            data["type"] = "weeklog"; data["weekVan"] = .tekst(weekVan); data["weekTot"] = .tekst(weekTot)
            for veld in Self.velden {
                let tekst = (waarden[veld] ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
                data[veld] = .tekst(Self.getalVelden.contains(veld) ? DagboekGetal.bewaar(tekst) : tekst)
            }
            let nu = ISO8601DateFormatter().string(from: Date())
            let rest = Rest(sessie: sessie)
            let bewaard: JSON
            if let id = bestaand?["id"].idTekst {
                guard let rij = try await rest.pasAan("weekly_summaries", ["id": "eq.\(id)", "user_id": "eq.\(wie)"], ["data": data, "updated_at": .tekst(nu)]).first else {
                    throw AppFout("Opslaan werd niet bevestigd. Probeer opnieuw.")
                }
                bewaard = rij
            } else {
                bewaard = try await rest.voegToe("weekly_summaries", ["user_id": .tekst(wie), "week": .tekst(week), "data": data, "updated_at": .tekst(nu)])
            }
            basis = bewaard["data"].object != nil ? bewaard["data"] : data
            server = lees(basis)
            DagboekConcept.wis(sleutel(week))
            statusFout = false
            status = "Wordt opgeslagen als week \(week). Er staat al een weeklog voor deze week; versturen overschrijft die."
            melding = .init(tekst: "Je weekreflectie voor week \(week) is opgeslagen. Max bekijkt ze bij het wekelijkse rapport. Later aanvullen kan: opnieuw versturen overschrijft deze week.", soort: .ok)
        } catch {
            melding = .init(tekst: "Opslaan is niet gelukt. Controleer je verbinding en probeer opnieuw. (\(error.localizedDescription))", soort: .fout)
        }
    }
}

struct WeekreflectieScherm: View {
    @EnvironmentObject private var sessie: Sessie
    @StateObject private var model = WeekreflectieModel()

    private func veld(_ sleutel: String) -> Binding<String> { Binding(get: { model.waarden[sleutel] ?? "" }, set: { model.waarden[sleutel] = $0 }) }
    private func open(_ blok: String) -> Binding<Bool> { Binding(get: { model.open[blok] ?? false }, set: { model.open[blok] = $0 }) }
    private func stil(_ tekst: String) -> some View {
        Text(tekst).font(.tekst(14.5)).foregroundStyle(Kleur.dim).fixedSize(horizontal: false, vertical: true).padding(.top, 4)
    }

    var body: some View {
        ScrollViewReader { rol in
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    PaginaKop(titel: "Weeklog")
                    Text("Je wekelijkse reflectie. Vul in wat je kan; je kan altijd later aanvullen.")
                        .font(.tekst(13)).lineSpacing(6).foregroundStyle(Kleur.dim).padding(.top, 12)

                    weekBlok
                    Group { lichaam; welzijn; reflectie; voorMax; extra }.disabled(!model.geladen || model.bezig)

                    DagboekMelding(melding: model.melding).id("melding")
                    Button(model.bezig ? "Versturen…" : "Verstuur week") {
                        Task { await model.bewaar(sessie); withAnimation { rol.scrollTo("melding", anchor: .center) } }
                    }
                    .buttonStyle(HoofdKnop()).disabled(model.bezig || !model.geladen).padding(.top, 18)
                }
                .padding(.horizontal, 20).padding(.top, 8).padding(.bottom, 40)
            }
            .scrollDismissesKeyboard(.interactively)
        }
        .pagina()
        .task { await model.laad(sessie) }
        .onChange(of: model.waarden) { _, _ in model.houdConceptBij() }
    }

    private var weekBlok: some View {
        DagboekSectie {
            DagboekTussenkop(tekst: "Welke week")
            HStack(alignment: .top, spacing: 12) {
                DagboekDatumVeld(label: "Week van", iso: Binding(get: { model.weekVan }, set: { nieuw in Task { await model.kiesVan(nieuw, sessie) } }))
                DagboekDatumVeld(label: "Week tot", iso: $model.weekTot)
            }
            if model.statusFout { DagboekMelding(melding: .init(tekst: model.status, soort: .fout)) }
            else { Text(model.status).font(.tekst(12.5)).foregroundStyle(DagboekStijl.dimmer).fixedSize(horizontal: false, vertical: true).padding(.top, 6) }
        }
    }

    private var lichaam: some View {
        DagboekSectie {
            DagboekUitklap(titel: "Lichaamssamenstelling", open: open("lichaam")) {
                stil("Vul in wat je hebt gemeten: skinfolds, Tanita of beide.")
                DagboekLabel(tekst: "Skinfolds (mm)", hulp: "Indien gemeten met huidplooimeter.").padding(.bottom, 8)
                HStack(spacing: 12) {
                    DagboekTekstVeld(label: nil, voorbeeld: "Rug", tekst: veld("skinRug"), toetsen: .decimalPad, naam: "Skinfold rug in millimeter")
                    DagboekTekstVeld(label: nil, voorbeeld: "Buik", tekst: veld("skinBuik"), toetsen: .decimalPad, naam: "Skinfold buik in millimeter")
                }
                HStack(spacing: 12) {
                    DagboekTekstVeld(label: nil, voorbeeld: "Biceps", tekst: veld("skinBiceps"), toetsen: .decimalPad, naam: "Skinfold biceps in millimeter")
                    DagboekTekstVeld(label: nil, voorbeeld: "Triceps", tekst: veld("skinTriceps"), toetsen: .decimalPad, naam: "Skinfold triceps in millimeter")
                }
                .padding(.top, 12)
                DagboekLabel(tekst: "Tanita-scan", hulp: "Gebruik je een Tanita-weegschaal, vul dan de waardes in.").padding(.top, 8)
                HStack(alignment: .bottom, spacing: 12) {
                    DagboekTekstVeld(label: "Gewicht (kg)", voorbeeld: "76,5", tekst: veld("tanitaGewicht"), toetsen: .decimalPad)
                    DagboekTekstVeld(label: "Vet %", voorbeeld: "15,2", tekst: veld("tanitaVet"), toetsen: .decimalPad)
                }
                HStack(alignment: .bottom, spacing: 12) {
                    DagboekTekstVeld(label: "Spiermassa (kg)", voorbeeld: "62,1", tekst: veld("tanitaSpier"), toetsen: .decimalPad)
                    DagboekTekstVeld(label: "Lichaamswater (%)", voorbeeld: "58", tekst: veld("tanitaWater"), toetsen: .decimalPad)
                }
                DagboekTekstVeld(label: "Visceraal vet", voorbeeld: "5", tekst: veld("tanitaVisceraal"), toetsen: .decimalPad)
            }
        }
    }

    private var welzijn: some View {
        DagboekSectie {
            DagboekUitklap(titel: "Welzijn deze week", open: open("welzijn")) {
                DagboekSchaal(label: "Libido deze week", links: "laag", rechts: "hoog", waarde: veld("libido"))
                DagboekSchaal(label: "Huidkwaliteit deze week", links: "slecht", rechts: "top", waarde: veld("huidkwaliteit"))
                DagboekLangVeld(label: "Sociaal contact deze week", hulp: "Korte beschrijving van sociale tijd, afspraken, eenzaamheid.",
                                voorbeeld: "3 koffies met vrienden, etentje zaterdag, voelde me goed gesteund...", tekst: veld("sociaal"))
                DagboekTekstVeld(label: "Mondzorg deze week", hulp: "Flossen, tongschraper, mondspoeling.", voorbeeld: "2x per dag tanden, 4x geflost", tekst: veld("mondzorg"))
                DagboekTekstVeld(label: "Saunasessies deze week", voorbeeld: "2", tekst: veld("sauna"), toetsen: .numberPad)
            }
        }
    }

    private var reflectie: some View {
        DagboekSectie {
            DagboekTussenkop(tekst: "Reflectie")
            stil("Het belangrijkste deel. Eerlijk durven kijken naar de week.")
            DagboekLangVeld(label: "Wat ging deze week goed?", hulp: "Wins, doorbraken, momenten waar je trots op bent.",
                            voorbeeld: "3x getraind zoals gepland, heel consistent geslapen, geen alcohol...", tekst: veld("goed"))
            DagboekLangVeld(label: "Wat was deze week moeilijk?", hulp: "Struggles, gemiste sessies, gevoel van afhaken. Eerlijk is beter voor je coaching.",
                            voorbeeld: "Donderdagavond te veel gegeten door stress, vrijdag training overgeslagen...", tekst: veld("moeilijk"))
        }
    }

    private var voorMax: some View {
        DagboekSectie {
            DagboekTussenkop(tekst: "Voor Max")
            DagboekLangVeld(label: "Vraag of opmerking voor Max", hulp: "Iets dat je wil bespreken in het wekelijkse rapport.",
                            voorbeeld: "Kan je mijn macro's aanpassen? Ik voel me moe in de namiddag...", tekst: veld("vraag"))
        }
    }

    private var extra: some View {
        DagboekSectie {
            DagboekUitklap(titel: "Foto, cyclus en extra notities", open: open("extra")) {
                // De bewaarde waarde van de eerste keuze is die van de web-app ("Ja, voor en achteraf").
                DagboekKeuze(label: "Foto genomen deze week?", paren: [("Ja, voor en achteraf", "Ja, voor- en achterkant"), ("Ja, alleen voorkant", "Ja, alleen voorkant"), ("Nee", "Nee")], waarde: veld("foto"))
                DagboekTekstVeld(label: "Cyclusfase deze week (vrouwen)", hulp: "Bijvoorbeeld: menses, folliculair, ovulatie, luteaal.", voorbeeld: "Luteale fase, dag 21-28", tekst: veld("cyclus"))
                DagboekLangVeld(label: "Extra notities", voorbeeld: "Alles wat verder relevant is voor de coaching...", tekst: veld("notities"))
            }
        }
    }
}
