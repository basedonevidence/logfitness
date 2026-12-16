// Kompas: zelf een workoutschema maken en bijhouden, zoals app/kompas.html in de web-app (kompas.js, kompas.css).
// Drie schermen op één pagina, net als de web-app:
//   - de lijst "Mijn schema’s": uitvoeren, bewerken, offline halen of weer activeren;
//   - de vragenlijst voor een nieuw schema (KompasVragen.swift): Kompas maakt een voorstel, of de klant bouwt zelf;
//   - de bouwer (KompasBouwer.swift) met de oefenbibliotheek. Bewaren maakt altijd een nieuwe versie (een nieuwe rij in
//     programs met hetzelfde program_id), zoals saveKompasProgram; de regels staan in KompasRegels.swift.
import SwiftUI

/// Een schema in de bouwer. De velden die de bouwer niet toont, gaan ongewijzigd mee.
struct KompasConcept {
    struct Oefening: Identifiable { let id = UUID(); var data: JSON }
    struct Workout: Identifiable {
        let id = UUID()
        var data: JSON
        var oefeningen: [Oefening]
        init(_ j: JSON) { var d = j; d.wis("exercises"); data = d; oefeningen = j["exercises"].lijst.map { Oefening(data: $0) } }
        var json: JSON { var d = data; d["exercises"] = .lijst(oefeningen.map(\.data)); return d }
    }
    var data: JSON
    var workouts: [Workout]
    init(_ j: JSON) { var d = j; d.wis("workouts"); data = d; workouts = j["workouts"].lijst.map(Workout.init) }
    var json: JSON { var d = data; d["workouts"] = .lijst(workouts.map(\.json)); return d }
}

@MainActor
final class KompasModel: ObservableObject {
    enum Stand: Equatable { case laden, fout(String), dicht, open }
    enum Weergave { case lijst, vragen, bouwer }
    struct Melding: Equatable { let id = UUID(); let tekst: String; let fout: Bool }

    @Published var stand: Stand = .laden
    @Published var weergave: Weergave = .lijst
    /// Alle versies van alle schema's (voor het versienummer) en per schema de recentste Kompas-versie.
    @Published var rijen: [JSON] = []
    @Published var schemas: [JSON] = []
    @Published var catalogus: [Oefening] = []
    @Published var bezig = false
    @Published var toast: Melding?

    /// De vragenlijst van dit schema (data.intake), of null.
    @Published var intake: JSON = .null
    @Published var vragenStatus: (tekst: String, fout: Bool)?
    /// AI staat nog uit: onder de vragen komt dan de knop om ze aan te zetten.
    @Published var aiUit = false
    private var aiAanvraag: (id: String, intake: JSON)?

    @Published var concept: KompasConcept?
    /// De versie die bewerkt wordt; nil bij een nieuw schema.
    @Published var gekozen: JSON?
    @Published var bewaarStatus: (tekst: String, fout: Bool)?
    @Published var scrollNaar: UUID?
    private var bewaarId: String?

    static let status = ["concept": "Concept", "actief": "Actief", "pauze": "Gepauzeerd", "afgerond": "Afgerond", "vorig": "Vorig"]

    func laad(_ sessie: Sessie) async {
        guard let wie = sessie.tokens?.userId else { return }
        let rest = Rest(sessie: sessie)
        do {
            let toegang = try await rest.roep("kompas_access_state", ["p_user_id": .tekst(wie)])
            guard let aan = toegang["enabled"].bool else { stand = .fout("De Kompas-status kon niet worden bevestigd."); return }
            if !aan { stand = .dicht; return }
            if catalogus.isEmpty {
                let lijst = await Oefenlijst.haal(sessie)
                if lijst.isEmpty { stand = .fout("De oefenbibliotheek kon niet geladen worden. Herlaad de pagina."); return }
                catalogus = lijst.values.filter { $0.needs_media != true }.sorted { $0.name_nl.localizedCompare($1.name_nl) == .orderedAscending }
            }
            try await herlaad(sessie)
            stand = .open
        } catch let f as AppFout where f.status == 401 { return }
        catch { stand = .fout((error as? AppFout)?.status == nil ? error.localizedDescription : "De Kompas-status kon niet worden geladen.") }
    }

    private func herlaad(_ sessie: Sessie) async throws {
        rijen = try await KompasRegels.alleVersies(sessie)
        schemas = KompasRegels.laatste(rijen)
    }

    func meld(_ tekst: String, fout: Bool = false) { toast = Melding(tekst: tekst, fout: fout) }

    /// Offline halen of weer activeren: een nieuwe versie met de gewisselde status, langs dezelfde weg als de bouwer.
    func wissel(_ rij: JSON, _ sessie: Sessie) async {
        guard !bezig else { return }
        var data = rij["data"]
        let nieuw = data["status"].tekst == "pauze" ? "actief" : "pauze"
        data["status"] = .tekst(nieuw); data["request_id"] = .tekst(KompasRegels.nieuweId())
        data.wis("proposal")
        bezig = true
        defer { bezig = false }
        do {
            _ = try await KompasRegels.bewaar(data, sessie)
            try await herlaad(sessie)
            meld(nieuw == "pauze" ? "Schema offline gehaald. Activeren kan altijd weer." : "Schema is weer actief.")
        } catch { meld(error.localizedDescription, fout: true) }
    }

    // MARK: - Naar een ander scherm

    func nieuw() { vragenStatus = nil; aiUit = false; weergave = .vragen }
    func naarLijst() { weergave = .lijst }

    func bewerk(_ rij: JSON) {
        gekozen = rij
        concept = KompasConcept(rij["data"])
        intake = rij["data"]["intake"]
        bewaarId = KompasRegels.nieuweId()
        bewaarStatus = nil
        weergave = .bouwer
    }

    func annuleer() { concept = nil; gekozen = nil; weergave = .lijst }

    // MARK: - De vragenlijst

    /// "Laat Kompas een voorstel maken" of "Zelf bouwen".
    func vragenKlaar(_ invoer: KompasRegels.Intake, metKompas: Bool, _ sessie: Sessie) async {
        guard !bezig else { return }
        let gecontroleerd: KompasRegels.Intake
        do { gecontroleerd = try KompasRegels.controleer(invoer) }
        catch { vragenStatus = (error.localizedDescription, true); return }
        intake = gecontroleerd.json; aiUit = false
        if !metKompas { zelfBouwen(gecontroleerd); return }
        if aiAanvraag == nil || aiAanvraag?.intake != intake { aiAanvraag = (KompasRegels.nieuweId(), intake) }
        guard let aanvraag = aiAanvraag else { return }
        bezig = true
        vragenStatus = ("Kompas stelt een schema voor… dit duurt tot een minuut.", false)
        do {
            let antwoord: JSON = try await API(sessie: sessie).post("ai/kompas-program", ["request_id": .tekst(aanvraag.id), "intake": aanvraag.intake], wacht: 65)
            var voorstel = antwoord
            voorstel["status"] = "actief"
            var schema = try KompasRegels.controleer(schema: voorstel)
            schema["source"] = "kompas"; schema["intake"] = intake; schema["proposal"] = "ai"
            aiAanvraag = nil
            gekozen = nil
            concept = KompasConcept(schema)
            bewaarId = KompasRegels.nieuweId()
            bewaarStatus = nil
            bezig = false
            vragenStatus = nil
            weergave = .bouwer
            meld("Voorstel klaar. Controleer de oefeningen en sla op als het klopt.")
        } catch let f where KompasAiAan.geweigerd(f) {
            aiAanvraag = nil; bezig = false; vragenStatus = nil; aiUit = true
        } catch let f as AppFout {
            // Zonder antwoord van de server blijft de aanvraag dezelfde: een nieuwe poging kost geen tweede voorstel.
            if f.code == "AI_RESTART" || (f.status != nil && f.status != 409) { aiAanvraag = nil }
            bezig = false
            let tekst = f.status == nil ? "De AI-aanvraag is niet bevestigd. Controleer je verbinding en probeer opnieuw."
                : f.status == 502 && f.code == nil ? "De AI kon geen voorstel maken." : f.tekst
            vragenStatus = (tekst, true)
        } catch {
            bezig = false
            vragenStatus = (error.localizedDescription, true)
        }
    }

    private func zelfBouwen(_ i: KompasRegels.Intake) {
        let workouts = (0..<i.dagen).map { KompasRegels.nieuweWorkout(naam: "Dag \($0 + 1)") }
        concept = KompasConcept(["program_id": .tekst(KompasRegels.nieuweId()), "program_name": "", "description": "", "status": "actief", "source": "kompas",
                                 "intake": intake, "workouts": .lijst(workouts)])
        gekozen = nil
        bewaarId = KompasRegels.nieuweId()
        bewaarStatus = nil
        vragenStatus = nil
        weergave = .bouwer
    }

    // MARK: - De bouwer

    var versieNummer: Int {
        guard gekozen != nil, let id = concept?.data["program_id"].tekst else { return 0 }
        return KompasRegels.versies(rijen, id) + 1
    }

    func voegWorkoutToe() {
        guard concept != nil else { return }
        let w = KompasConcept.Workout(KompasRegels.nieuweWorkout(naam: "Dag \(concept!.workouts.count + 1)"))
        concept!.workouts.append(w)
        scrollNaar = w.id
    }

    func verwijderWorkout(_ id: UUID) { concept?.workouts.removeAll { $0.id == id } }

    func voegToe(_ o: Oefening, aan workout: UUID) {
        guard let wi = concept?.workouts.firstIndex(where: { $0.id == workout }) else { return }
        concept!.workouts[wi].oefeningen.append(.init(data: KompasRegels.voorschrift(o)))
        scrollNaar = workout
    }

    func verplaats(_ oefening: UUID, in workout: UUID, _ stap: Int) {
        guard let wi = concept?.workouts.firstIndex(where: { $0.id == workout }),
              let xi = concept!.workouts[wi].oefeningen.firstIndex(where: { $0.id == oefening }) else { return }
        let doel = xi + stap
        guard concept!.workouts[wi].oefeningen.indices.contains(doel) else { return }
        concept!.workouts[wi].oefeningen.swapAt(xi, doel)
    }

    func verwijder(_ oefening: UUID, uit workout: UUID) {
        guard let wi = concept?.workouts.firstIndex(where: { $0.id == workout }) else { return }
        concept!.workouts[wi].oefeningen.removeAll { $0.id == oefening }
    }

    /// "Schema opslaan" of "Nieuwe versie opslaan".
    func bewaar(_ sessie: Sessie) async {
        guard !bezig, let concept else { return }
        var payload: JSON
        do { payload = try KompasRegels.controleer(schema: concept.json) }
        catch { bewaarStatus = (error.localizedDescription, true); return }
        if payload["workouts"].lijst.contains(where: { $0["exercises"].lijst.isEmpty }) {
            bewaarStatus = ("Elke workout heeft minstens één oefening nodig.", true); return
        }
        payload["source"] = "kompas"
        payload["intake"] = intake.isNull ? concept.data["intake"] : intake
        if bewaarId == nil { bewaarId = KompasRegels.nieuweId() }
        payload["request_id"] = .tekst(bewaarId!)
        payload.wis("proposal")
        bezig = true
        bewaarStatus = ("Schema opslaan…", false)
        do {
            let rij = try await KompasRegels.bewaar(payload, sessie)
            try await herlaad(sessie)
            self.concept = nil; gekozen = nil; bewaarId = nil; bewaarStatus = nil
            bezig = false
            weergave = .lijst
            meld("Schema opgeslagen als versie \(KompasRegels.versies(rijen, rij["data"]["program_id"].tekst ?? "")).")
        } catch {
            bezig = false
            bewaarStatus = (error.localizedDescription, true)
        }
    }
}

struct KompasScherm: View {
    @EnvironmentObject private var sessie: Sessie
    @EnvironmentObject private var navigatie: Navigatie
    @StateObject private var model = KompasModel()

    var body: some View {
        ScrollViewReader { lezer in
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    // Tijdens het bouwen gaat de weg terug via "Annuleren", zodat een schema niet ongemerkt verloren gaat.
                    PaginaKop(titel: "Workoutschema bouwen", terug: model.weergave == .bouwer ? nil : "Portal", maat: 46)
                    Eyebrow(tekst: "Kompas").padding(.top, 2).id("kompas-boven")
                    switch model.stand {
                    case .laden:
                        Text("Kompas laden…").font(.tekst(14)).foregroundStyle(Kleur.dim).padding(.top, 24)
                    case .fout(let tekst):
                        Text(tekst).font(.tekst(15)).foregroundStyle(Color(hex: 0xffb8ad)).padding(14).frame(maxWidth: .infinity, alignment: .leading)
                            .background(Color(hex: 0x351d1c)).clipShape(RoundedRectangle(cornerRadius: 10))
                            .overlay(RoundedRectangle(cornerRadius: 10).stroke(Color(hex: 0x8c4b48), lineWidth: 1)).padding(.top, 20)
                            .accessibilityLabel("Fout: \(tekst)")
                    case .dicht:
                        poort
                    case .open:
                        switch model.weergave {
                        case .lijst: lijst
                        case .vragen: KompasVragen(model: model)
                        case .bouwer:
                            if let concept = Binding($model.concept) { KompasBouwer(model: model, concept: concept) }
                        }
                    }
                }
                .padding(.horizontal, 20).padding(.top, 8).padding(.bottom, 40)
                .animation(.easeOut(duration: 0.2), value: model.weergave)
            }
            .scrollDismissesKeyboard(.interactively)
            .onChange(of: model.weergave) { _, _ in withAnimation { lezer.scrollTo("kompas-boven", anchor: .top) } }
            .onChange(of: model.scrollNaar) { _, id in
                guard let id else { return }
                withAnimation { lezer.scrollTo(id, anchor: .center) }
                model.scrollNaar = nil
            }
        }
        .refreshable { if model.weergave == .lijst { await model.laad(sessie) } }
        .pagina()
        .overlay(alignment: .bottom) { toast }
        .task { await model.laad(sessie) }
    }

    private var poort: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Kompas is nog niet actief voor jouw account.").font(.tekst(14, .bold)).foregroundStyle(Kleur.tekst)
            Text("Je coach kan Kompas inschakelen. Daarna maak je hier je eigen schema en stel je vragen aan het Kompas.").font(.tekst(14)).lineSpacing(5).foregroundStyle(Kleur.tekst)
            ProgressieLink(tekst: "Naar je programma’s") { navigatie.ga(.training) }
        }
        .padding(24).frame(maxWidth: .infinity, alignment: .leading).background(Kleur.kaart)
        .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous)).overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).stroke(Kleur.lijn, lineWidth: 1))
        .padding(.top, 24)
    }

    @ViewBuilder private var toast: some View {
        if let melding = model.toast {
            Text(melding.tekst).font(.tekst(14)).foregroundStyle(Kleur.tekst).padding(.horizontal, 20).padding(.vertical, 14)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(Color(hex: melding.fout ? 0x351d1c : 0x293326))
                .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(Color(hex: melding.fout ? 0xa45450 : 0x789867), lineWidth: 1))
                .shadow(color: .black.opacity(0.3), radius: 25, y: 12)
                .padding(.horizontal, 20).padding(.bottom, 20)
                .transition(.move(edge: .bottom).combined(with: .opacity))
                .onTapGesture { model.toast = nil }
                .task(id: melding.id) {
                    try? await Task.sleep(for: .seconds(4))
                    if model.toast?.id == melding.id { withAnimation { model.toast = nil } }
                }
                .accessibilityAddTraits(.isStaticText)
        }
    }

    @ViewBuilder private var lijst: some View {
        let n = model.schemas.count
        HStack {
            Text("Mijn schema’s").font(.tekst(17, .bold)).foregroundStyle(Kleur.tekst).accessibilityAddTraits(.isHeader)
            Spacer()
            Text("\(n) \(n == 1 ? "schema" : "schema’s")").font(.tekst(14)).foregroundStyle(Kleur.dim)
        }
        .padding(.top, 28).padding(.bottom, 12)
        if model.schemas.isEmpty { Text("Nog geen eigen schema. Begin met je doel en beschikbare dagen.").font(.tekst(14)).lineSpacing(5).foregroundStyle(Kleur.dim) }
        ForEach(Array(model.schemas.enumerated()), id: \.offset) { _, rij in kaart(rij) }
        VStack(spacing: 10) {
            Button("Nieuw schema maken") { model.nieuw() }.buttonStyle(KompasKnop()).disabled(model.bezig)
            Button("Jouw MDK’tje") { navigatie.open(.chat) }.buttonStyle(KompasKnop(stil: true))
        }
        .padding(.top, 14)
    }

    private func kaart(_ rij: JSON) -> some View {
        let p = rij["data"], status = p["status"].tekst ?? ""
        let workouts = p["workouts"].lijst, oefeningen = workouts.reduce(0) { $0 + $1["exercises"].lijst.count }
        let doel = KompasRegels.doelen.first { $0.0 == (p["intake"]["goal"].tekst ?? "") }?.1
        let regel = "\(workouts.count) \(workouts.count == 1 ? "workout" : "workouts") · \(oefeningen) \(oefeningen == 1 ? "oefening" : "oefeningen")" + (doel.map { " · \($0)" } ?? "")
        return VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .top, spacing: 12) {
                VStack(alignment: .leading, spacing: 4) {
                    Text(p["program_name"].tekst.flatMap { $0.isEmpty ? nil : $0 } ?? "Naamloos schema").font(.tekst(16, .bold)).foregroundStyle(Kleur.tekst)
                    Text(regel).font(.tekst(12)).foregroundStyle(Kleur.dim)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                if status != "actief" { ProgressiePil(tekst: KompasModel.status[status] ?? status, kleur: status == "concept" ? Kleur.accent : Kleur.dim, rand: status == "concept" ? Kleur.accent.opacity(0.4) : Kleur.lijn) }
            }
            KompasRij(afstand: 8) {
                if ["actief", "pauze", "afgerond", "vorig"].contains(status) {
                    Button("Uitvoeren") { navigatie.ga(.training) }.buttonStyle(KompasKnop(klein: true))
                }
                Button("Bewerken") { model.bewerk(rij) }.buttonStyle(KompasKnop(stil: true, klein: true)).disabled(model.bezig)
                Button(status == "pauze" ? "Activeren" : "Offline halen") { Task { await model.wissel(rij, sessie) } }
                    .buttonStyle(KompasKnop(stil: true, klein: true)).disabled(model.bezig)
            }
        }
        .padding(18).frame(maxWidth: .infinity, alignment: .leading)
        .background(LinearGradient(colors: [Color(hex: 0x1a1a1a), Color(hex: 0x161616)], startPoint: .topLeading, endPoint: .bottomTrailing))
        .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).stroke(Color.white.opacity(0.14), lineWidth: 1))
        .padding(.top, 12)
    }
}

// MARK: - Bouwstenen van de Kompas-schermen

/// De knop van de web-app (.knop en .knop--stil): geel vlak of een rand, smalle kop in hoofdletters.
struct KompasKnop: ButtonStyle {
    var stil = false
    var klein = false
    @Environment(\.isEnabled) private var aan

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.kop(klein ? 17 : 22)).textCase(.uppercase).lineLimit(1).minimumScaleFactor(0.7)
            .foregroundStyle(stil ? Kleur.tekst : Color(hex: 0x0f0f0f))
            .padding(.horizontal, 14)
            .frame(maxWidth: klein ? nil : .infinity, minHeight: klein ? 44 : 52)
            .background(stil ? Color.clear : Kleur.accent)
            .clipShape(RoundedRectangle(cornerRadius: 13, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 13, style: .continuous).stroke(stil ? Kleur.lijn : .clear, lineWidth: 1))
            .contentShape(Rectangle())
            .scaleEffect(configuration.isPressed ? 0.97 : 1)
            .opacity(aan ? 1 : 0.5)
    }
}

/// Knoppen naast elkaar die naar een volgende regel gaan als het scherm te smal is (flex-wrap).
struct KompasRij: Layout {
    var afstand: CGFloat = 8

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let breedte = proposal.width ?? .infinity
        var x: CGFloat = 0, y: CGFloat = 0, regel: CGFloat = 0, breedst: CGFloat = 0
        for s in subviews {
            let maat = s.sizeThatFits(.unspecified)
            if x > 0 && x + maat.width > breedte { y += regel + afstand; x = 0; regel = 0 }
            x += maat.width + afstand; regel = max(regel, maat.height); breedst = max(breedst, x - afstand)
        }
        return CGSize(width: proposal.width ?? breedst, height: y + regel)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        var x = bounds.minX, y = bounds.minY, regel: CGFloat = 0
        for s in subviews {
            let maat = s.sizeThatFits(.unspecified)
            if x > bounds.minX && x + maat.width > bounds.maxX { y += regel + afstand; x = bounds.minX; regel = 0 }
            s.place(at: CGPoint(x: x, y: y), proposal: ProposedViewSize(maat))
            x += maat.width + afstand; regel = max(regel, maat.height)
        }
    }
}

/// Een label boven een veld, zoals de formulieren van Kompas (13 pt, witte tekst).
struct KompasLabel<Inhoud: View>: View {
    let tekst: String
    var maat: CGFloat = 13
    @ViewBuilder var inhoud: () -> Inhoud
    var body: some View {
        VStack(alignment: .leading, spacing: 7) {
            Text(tekst).font(.tekst(maat)).foregroundStyle(Kleur.tekst)
            inhoud()
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

extension View {
    /// Een veld van de web-app: donker vlak met een rand, 16 pt, minstens 46 pt hoog.
    func kompasVeld(midden: Bool = false) -> some View {
        self.font(.tekst(16)).foregroundStyle(Kleur.tekst).tint(Kleur.accent)
            .multilineTextAlignment(midden ? .center : .leading)
            .padding(.horizontal, midden ? 6 : 14).frame(minHeight: 46)
            .background(Color(hex: 0x181818)).clipShape(RoundedRectangle(cornerRadius: 13, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 13, style: .continuous).stroke(Color(hex: 0x292827), lineWidth: 1))
    }
}

/// De statusregel onder een formulier (.kompas-status): geel, of rood bij een fout.
struct KompasStatus: View {
    let status: (tekst: String, fout: Bool)?
    var body: some View {
        Text(status?.tekst ?? " ").font(.tekst(13)).foregroundStyle(status?.fout == true ? Color(hex: 0xffada6) : Kleur.accent)
            .frame(maxWidth: .infinity, minHeight: 22, alignment: .leading)
            .accessibilityLabel(status.map { $0.fout ? "Fout: \($0.tekst)" : $0.tekst } ?? "")
            .accessibilityHidden(status == nil)
    }
}
