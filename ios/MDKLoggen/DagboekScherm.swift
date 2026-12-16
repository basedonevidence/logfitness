// De dagelijkse check-in, 1 op 1 zoals app/daglog.html: dezelfde blokken, volgorde, labels, voorbeelden en keuzes.
// Alles wordt als tekst bewaard, zoals de web-app doet. Velden die de app niet toont (bv. het merkteken
// `_gezondheid` van wat een toestel aanleverde) blijven staan: bewaren vertrekt van de rij zoals ze op de server staat.
import SwiftUI

@MainActor
final class DagboekModel: ObservableObject {
    @Published var iso: String
    @Published var waarden: [String: String] = [:]
    @Published var geladen = false
    @Published var bezig = false
    @Published var ladenMelding: DagboekMeldingTekst?
    @Published var melding: DagboekMeldingTekst?
    @Published var open: [String: Bool] = [:]
    @Published var bestaat = false
    private var basis: JSON = .object([:])
    private var server: [String: String] = [:]
    private var wie: String?
    private var beurt = 0

    /// De velden van de check-in, in de volgorde en met de sleutels van de web-app (VELDEN in pagina-daglog.js).
    static let velden = ["gewicht", "slaap", "slaapScore", "stappen", "training", "trainingDetails", "energie", "stemming", "stress",
                         "ontbijt", "lunch", "diner", "tussendoor", "water", "spierherstel", "hrv", "rhr", "inslapen", "doorslapen", "wakker",
                         "helderheid", "honger", "bristol", "toiletFreq", "morningWood", "cyclus", "notities"]
    /// Getalvelden in de web-app (input type=number): bewaard met een punt, getoond met een komma.
    static let getalVelden: Set<String> = ["gewicht", "slaapScore", "stappen", "water", "hrv", "rhr", "toiletFreq"]
    /// De uitklapblokken en hun velden: een blok staat open zodra er iets in ingevuld is.
    static let blokken: [String: [String]] = [
        "training": ["slaapScore", "training", "trainingDetails"],
        "gevoel": ["stemming", "stress"],
        "voeding": ["ontbijt", "lunch", "diner", "tussendoor"],
        "herstel": ["water", "spierherstel"],
        "extra": ["hrv", "rhr", "inslapen", "doorslapen", "wakker", "helderheid", "honger", "bristol", "toiletFreq", "morningWood", "cyclus", "notities"],
    ]

    init(datum: String? = nil) { iso = datum ?? Opmaak.iso(Date()) }

    private static func ingevuld(_ w: [String: String]) -> [String: String] { w.filter { !$0.value.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty } }
    private func sleutel(_ dag: String) -> String { "mdk2-daglog-concept-\(wie ?? "")-\(dag)" }

    private func lees(_ data: JSON) -> [String: String] {
        var uit: [String: String] = [:]
        for veld in Self.velden {
            // De web-app bewaart tekst; een import of een toestel kan een getal bewaard hebben.
            if let t = data[veld].tekst { uit[veld] = Self.getalVelden.contains(veld) ? DagboekGetal.toon(t) : t }
            else if case .getal(let g) = data[veld] { uit[veld] = Getal.veld(g) }
        }
        return uit
    }

    func laad(_ sessie: Sessie) async {
        guard let wie = sessie.tokens?.userId else { return }
        if self.wie == nil { DagboekConcept.ruimOp(voorvoegsel: "mdk2-daglog-concept-\(wie)-") }
        self.wie = wie
        beurt += 1
        let mijn = beurt, dag = iso
        geladen = false; waarden = [:]; melding = nil
        ladenMelding = .init(tekst: "Je registratie controleren…", soort: .info)
        var data: JSON?
        var fout = ""
        do {
            let rijen = try await Rest(sessie: sessie).lees("daily_logs", ["select": "id,log_date,data", "user_id": "eq.\(wie)", "log_date": "eq.\(dag)", "limit": "1"])
            data = rijen.first?["data"]
        } catch let f as AppFout where f.status == 401 { return }
        catch { fout = error.localizedDescription }
        guard mijn == beurt, dag == iso else { return } // intussen van dag gewisseld
        // Een check-in van deze dag die nog op verbinding wacht, is de nieuwste versie.
        let wachtend = Wachtrij.gedeeld.wachtend("daily_logs", dag: dag).last?.rij["data"]
        if let wachtend { data = wachtend; fout = "" }

        basis = data ?? .object([:]); bestaat = data != nil
        server = lees(basis)
        if let concept = DagboekConcept.lees(sleutel(dag)) {
            waarden = concept
            ladenMelding = fout.isEmpty ? .init(tekst: "Concept geladen: dit is nog niet verzonden.", soort: .info)
                : .init(tekst: "Concept geladen, nog niet verzonden. Bestaande registratie kon niet worden gecontroleerd: \(fout).", soort: .fout)
        } else if wachtend != nil {
            waarden = server
            ladenMelding = .init(tekst: Wachtrij.wachtTekst("daily_logs"), soort: .info)
        } else if data != nil {
            waarden = server
            ladenMelding = .init(tekst: "Je hebt \(DagboekDatum.lang(dag)) al gelogd. Aanpassen en opnieuw versturen werkt de log bij.", soort: .info)
        } else if !fout.isEmpty {
            ladenMelding = .init(tekst: "Bestaande registratie kon niet worden gecontroleerd: \(fout). Je kunt een lokaal concept invullen. Bij versturen kan een eerdere registratie worden vervangen.", soort: .fout)
        } else {
            ladenMelding = nil // een lege dag heeft geen melding nodig
        }
        let nu = Self.ingevuld(waarden)
        open = Self.blokken.mapValues { velden in velden.contains { nu[$0] != nil } }
        geladen = true
    }

    /// Bij elke invoer: wat nog niet verzonden is, blijft als concept op het toestel staan.
    func houdConceptBij() {
        guard geladen, wie != nil else { return }
        let nu = Self.ingevuld(waarden)
        if nu.isEmpty || nu == Self.ingevuld(server) { DagboekConcept.wis(sleutel(iso)) } else { DagboekConcept.bewaar(sleutel(iso), nu) }
    }

    func bewaar(_ sessie: Sessie) async {
        guard let wie = sessie.tokens?.userId, geladen, !bezig else { return }
        let dag = iso
        bezig = true; melding = nil
        defer { bezig = false }
        var data = basis
        data["type"] = "daglog"; data["datum"] = .tekst(dag)
        for veld in Self.velden {
            let tekst = (waarden[veld] ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            data[veld] = .tekst(Self.getalVelden.contains(veld) ? DagboekGetal.bewaar(tekst) : tekst)
        }
        do {
            let uitkomst = try await API(sessie: sessie).bewaarOfWacht(tabel: "daily_logs", rij: ["user_id": .tekst(wie), "log_date": .tekst(dag), "data": data])
            if case .wacht = uitkomst {
                // Geen verbinding: geen fout. De check-in staat in de wachtrij op het toestel en gaat later mee;
                // het concept is daarmee overbodig.
                DagboekConcept.wis(sleutel(dag))
                guard dag == iso else { return }
                basis = data; bestaat = true; server = lees(basis)
                ladenMelding = nil
                melding = .init(tekst: Wachtrij.wachtTekst("daily_logs"), soort: .info)
                return
            }
            guard let rij = uitkomst.rij, dag == iso else { return }
            basis = rij["data"]; bestaat = true; server = lees(basis)
            DagboekConcept.wis(sleutel(dag))
            ladenMelding = nil
            melding = .init(tekst: "Bedankt! Je daglog voor \(DagboekDatum.lang(dag)) is opgeslagen. Tot morgen.", soort: .ok)
        } catch {
            DagboekConcept.bewaar(sleutel(dag), Self.ingevuld(waarden)) // niets kwijt: het concept blijft op het toestel
            melding = .init(tekst: "Opslaan mislukt: \(error.localizedDescription). Je invoer staat lokaal bewaard, probeer zo opnieuw.", soort: .fout)
        }
    }
}

/// De check-in van een dag. Zonder argument: vandaag (route `.checkIn`).
struct DagboekScherm: View {
    @EnvironmentObject private var sessie: Sessie
    @EnvironmentObject private var navigatie: Navigatie
    @StateObject private var model: DagboekModel
    @State private var kompas = false

    init() { _model = StateObject(wrappedValue: DagboekModel()) }
    init(datum: String) { _model = StateObject(wrappedValue: DagboekModel(datum: datum)) }

    private func veld(_ sleutel: String) -> Binding<String> { Binding(get: { model.waarden[sleutel] ?? "" }, set: { model.waarden[sleutel] = $0 }) }
    private func open(_ blok: String) -> Binding<Bool> { Binding(get: { model.open[blok] ?? false }, set: { model.open[blok] = $0 }) }

    var body: some View {
        ScrollViewReader { rol in
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    PaginaKop(titel: "Dagelijkse check-in")
                    formulier.disabled(!model.geladen || model.bezig)

                    DagboekMelding(melding: model.melding).id("melding")
                    Button(model.bezig ? "Bezig met opslaan..." : "Versturen") {
                        Task { await model.bewaar(sessie); withAnimation { rol.scrollTo("melding", anchor: .center) } }
                    }
                    .buttonStyle(HoofdKnop()).disabled(model.bezig || !model.geladen).padding(.top, 18)

                    Button("Eerdere check-ins") { navigatie.open(.dagboek) }.buttonStyle(DagboekStilleKnop()).padding(.top, 20)

                    if kompas { DagboekDataPaneel().padding(.top, 28) }
                }
                .padding(.horizontal, 20).padding(.top, 8).padding(.bottom, 40)
            }
            .scrollDismissesKeyboard(.interactively)
        }
        .pagina()
        .task {
            await model.laad(sessie)
            kompas = await DagboekDataPaneel.heeftKompas(sessie)
        }
        .onChange(of: model.waarden) { _, _ in model.houdConceptBij() }
    }

    @ViewBuilder private var formulier: some View {
        // 1. Basis
        DagboekSectie {
            DagboekSectieTitel(tekst: "Hoe was vandaag fysiek")
            DagboekDatumVeld(label: "Dag", iso: Binding(get: { model.iso }, set: { nieuw in
                guard nieuw != model.iso else { return }
                model.iso = nieuw
                Task { await model.laad(sessie) }
            }), totVandaag: true)
            DagboekMelding(melding: model.ladenMelding)
            DagboekTekstVeld(label: "Gewicht ochtend (kg)", voorbeeld: "76,5", tekst: veld("gewicht"), toetsen: .decimalPad)
            DagboekTekstVeld(label: "Slaap (uren, bedtijd, opstaan)", voorbeeld: "7u, 23u-06u", tekst: veld("slaap"))
            DagboekTekstVeld(label: "Stappen vandaag", voorbeeld: "8500", tekst: veld("stappen"), toetsen: .numberPad)
            DagboekUitklap(titel: "Training en slaap-score", open: open("training")) {
                DagboekTekstVeld(label: "Slaap-score (ring of app)", voorbeeld: "85", tekst: veld("slaapScore"), toetsen: .numberPad)
                DagboekKeuze(label: "Heb je vandaag getraind?", opties: ["Ja, krachttraining", "Ja, cardio", "Ja, andere sport", "Nee, rustdag", "Nee, geen tijd of energie"], waarde: veld("training"))
                if (model.waarden["training"] ?? "").hasPrefix("Ja") {
                    DagboekLangVeld(label: "Wat heb je gedaan?", voorbeeld: "Squat 4x10 @100kg, bench press...", tekst: veld("trainingDetails"))
                }
            }
            .padding(.top, 6)
        }
        // 2. Gevoel
        DagboekSectie {
            DagboekSectieTitel(tekst: "Hoe voelde je je")
            DagboekSchaal(label: "Energie", links: "uitgeput", rechts: "topfit", waarde: veld("energie"))
            DagboekUitklap(titel: "Stemming en stress", open: open("gevoel")) {
                DagboekSchaal(label: "Stemming", links: "slecht", rechts: "top", waarde: veld("stemming"))
                DagboekSchaal(label: "Stress", links: "kalm", rechts: "maximaal", waarde: veld("stress"))
            }
            .padding(.top, 6)
        }
        // 3. Voeding (optioneel)
        DagboekSectie {
            DagboekUitklap(titel: "Voeding uitschrijven", open: open("voeding")) {
                Text("Laat leeg als je via Voeding logt.").font(.tekst(13)).foregroundStyle(Kleur.dim).padding(.top, 4)
                DagboekLangVeld(label: "Ontbijt", voorbeeld: "2 eieren, 50g havermout met banaan...", tekst: veld("ontbijt"))
                DagboekLangVeld(label: "Lunch", voorbeeld: "Salade met kip, avocado...", tekst: veld("lunch"))
                DagboekLangVeld(label: "Diner", voorbeeld: "200g zalm, rijst, broccoli", tekst: veld("diner"))
                DagboekLangVeld(label: "Tussendoortjes, snacks, dranken", voorbeeld: "2 koffies, banaan, eiwitshake...", tekst: veld("tussendoor"))
            }
        }
        // 4. Hydratatie en herstel
        DagboekSectie {
            DagboekUitklap(titel: "Hydratatie en herstel", open: open("herstel")) {
                DagboekTekstVeld(label: "Water vandaag (liter, puur water)", voorbeeld: "2,5", tekst: veld("water"), toetsen: .decimalPad)
                DagboekSchaal(label: "Spierherstel", links: "veel pijn", rechts: "fris", waarde: veld("spierherstel"))
            }
        }
        // 5. Extra signalen en notities
        DagboekSectie {
            DagboekUitklap(titel: "Extra signalen en notities", open: open("extra")) {
                DagboekTekstVeld(label: "HRV (ms)", voorbeeld: "55", tekst: veld("hrv"), toetsen: .numberPad)
                DagboekTekstVeld(label: "RHR (bpm)", voorbeeld: "58", tekst: veld("rhr"), toetsen: .numberPad)
                DagboekKeuze(label: "Hoe lang duurde inslapen?", opties: ["Minder dan 15 minuten", "15 tot 30 minuten", "Meer dan 30 minuten", "Uren wakker gelegen"], waarde: veld("inslapen"))
                DagboekKeuze(label: "Doorslapen verlopen?", opties: ["Niet wakker geworden", "1x kort wakker", "Meermaals wakker", "Lang wakker gelegen"], waarde: veld("doorslapen"))
                DagboekKeuze(label: "Hoe werd je wakker?", opties: ["Energiek zonder alarm", "Energiek met alarm", "Suf", "Meerdere alarms en koffie nodig"], waarde: veld("wakker"))
                DagboekSchaal(label: "Mentale helderheid", links: "brain fog", rechts: "scherp", waarde: veld("helderheid"))
                DagboekTekstVeld(label: "Had je honger? Zo ja, wanneer?", voorbeeld: "Vooral 's avonds", tekst: veld("honger"))
                bristol
                DagboekTekstVeld(label: "Hoe vaak naar toilet (groot)", voorbeeld: "1", tekst: veld("toiletFreq"), toetsen: .numberPad)
                DagboekKeuze(label: "Morning wood (mannen)", opties: ["Ja", "Nee", "Soms", "NVT"], waarde: veld("morningWood"))
                DagboekTekstVeld(label: "Cyclus-fase (vrouwen)", voorbeeld: "Dag 14, ovulatie", tekst: veld("cyclus"))
                DagboekLangVeld(label: "Extra notities", voorbeeld: "Slecht geslapen door stress...", tekst: veld("notities"))
            }
        }
    }

    /// De keuzelijst (select) van de web-app: "Selecteer..." en de zeven types.
    private var bristol: some View {
        let opties = ["Type 1 - harde keuteltjes", "Type 2 - knobbelige worst", "Type 3 - worst met barsten", "Type 4 - gladde slang (ideaal)", "Type 5 - zachte stukjes", "Type 6 - pluizig", "Type 7 - waterig"]
        let nu = model.waarden["bristol"] ?? ""
        return VStack(alignment: .leading, spacing: 8) {
            DagboekLabel(tekst: "Stoelgang Bristol-type", hulp: "Type 3 en 4 zijn normaal.")
            Menu {
                Button("Selecteer...") { model.waarden["bristol"] = "" }
                ForEach(opties, id: \.self) { optie in Button(optie) { model.waarden["bristol"] = optie } }
            } label: {
                HStack {
                    Text(nu.isEmpty ? "Selecteer..." : nu).multilineTextAlignment(.leading)
                    Spacer()
                    Image(systemName: "chevron.up.chevron.down").font(.system(size: 12)).foregroundStyle(Kleur.dim)
                }
                .dagboekVeld()
            }
            .accessibilityLabel("Stoelgang Bristol-type").accessibilityValue(nu.isEmpty ? "geen keuze" : nu)
        }
    }
}
