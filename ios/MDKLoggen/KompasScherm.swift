// Schema bouwen (Kompas): zelf een schema maken en bijhouden, zoals app/kompas.html in de web-app (kompas.js).
// Drie schermen op één pagina, net als de web-app:
//   - de lijst "Mijn schema’s": uitvoeren, bewerken, offline halen of weer activeren;
//   - de vragenlijst voor een nieuw schema (KompasVragen.swift): Kompas maakt een voorstel, of de klant bouwt zelf;
//   - de bouwer (KompasBouwer.swift) met de oefenbibliotheek. Bewaren maakt altijd een nieuwe versie (een nieuwe rij in
//     programs met hetzelfde program_id), zoals saveKompasProgram; de regels staan in KompasRegels.swift.
// Rusttijd staat nergens in beeld (nr. 17 van de werklijst), maar gaat ongewijzigd mee bij het bewaren.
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

    @Published var stand: Stand = .laden
    @Published var weergave: Weergave = .lijst
    /// Alle versies van alle schema's (voor het versienummer) en per schema de recentste Kompas-versie.
    @Published var rijen: [JSON] = []
    @Published var schemas: [JSON] = []
    @Published var catalogus: [Oefening] = []
    @Published var bezig = false
    @Published var toast: MeerMelding?

    /// De vragenlijst van dit schema (data.intake), of null.
    @Published var intake: JSON = .null
    @Published var vragenStatus: (tekst: String, fout: Bool)?
    /// AI staat nog uit: onder de vragen komt dan de knop om ze aan te zetten.
    @Published var aiUit = false
    private var aiAanvraag: (id: String, intake: JSON)?

    @Published var concept: KompasConcept?
    /// Zoals het schema openging: is er sindsdien niets gewijzigd, dan mag je zonder vraag terug.
    private var begin: JSON?
    var gewijzigd: Bool { concept.map { $0.json != begin } ?? false }
    /// De versie die bewerkt wordt; nil bij een nieuw schema.
    @Published var gekozen: JSON?
    @Published var bewaarStatus: (tekst: String, fout: Bool)?
    @Published var scrollNaar: UUID?
    /// Het nummer van de laatste poging om te bewaren, met wat er toen in stond.
    private var poging: (id: String, inhoud: JSON)?

    static func statusTekst(_ status: String) -> String {
        switch status {
        case "concept": return t("Concept")
        case "actief": return t("Actief")
        case "pauze": return t("Gepauzeerd")
        case "afgerond": return t("Afgerond")
        case "vorig": return t("Vorig")
        default: return status
        }
    }

    private static var laadtNiet: String { t("Je schema’s laden niet. Controleer je verbinding en probeer opnieuw.") }

    func laad(_ sessie: Sessie) async {
        guard let wie = sessie.tokens?.userId else { return }
        let rest = Rest(sessie: sessie)
        do {
            let toegang = try await rest.roep("kompas_access_state", ["p_user_id": .tekst(wie)])
            guard let aan = toegang["enabled"].bool else { stand = .fout(Self.laadtNiet); return }
            if !aan { stand = .dicht; return }
            if catalogus.isEmpty {
                let lijst = await Oefenlijst.haal(sessie)
                catalogus = Oefenlijst.kiesbaar(lijst).sorted { $0.name_nl.localizedCompare($1.name_nl) == .orderedAscending }
                if catalogus.isEmpty { stand = .fout(t("De oefeningen laden niet. Controleer je verbinding en probeer opnieuw.")); return }
            }
            try await herlaad(sessie)
            stand = .open
        } catch let f as AppFout where f.status == 401 { return }
        catch { stand = .fout(Self.laadtNiet) }
    }

    private func herlaad(_ sessie: Sessie) async throws {
        rijen = try await KompasRegels.alleVersies(sessie)
        schemas = KompasRegels.laatste(rijen)
    }

    func meld(_ tekst: String, fout: Bool = false) { toast = MeerMelding(tekst: tekst, fout: fout) }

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
            meld(nieuw == "pauze" ? t("Schema offline gehaald. Activeren kan altijd weer.") : t("Schema is weer actief."))
        } catch { meld(error.localizedDescription, fout: true) }
    }

    // MARK: - Naar een ander scherm

    func nieuw() { vragenStatus = nil; aiUit = false; weergave = .vragen }

    func bewerk(_ rij: JSON) {
        gekozen = rij
        concept = KompasConcept(rij["data"])
        begin = concept?.json
        intake = rij["data"]["intake"]
        bewaarStatus = nil
        weergave = .bouwer
    }

    /// Terug naar je schema's. Het schema zelf blijft staan tot de pagina weggeschoven is; dan pas ruimt `sluitBouwer` op.
    func annuleer() { weergave = .lijst }
    func sluitBouwer() { if weergave == .lijst { concept = nil; gekozen = nil; bewaarStatus = nil } }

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
        vragenStatus = (t("Kompas stelt een schema voor… dit duurt tot een minuut."), false)
        do {
            let antwoord: JSON = try await API(sessie: sessie).post("ai/kompas-program", ["request_id": .tekst(aanvraag.id), "intake": aanvraag.intake], wacht: 65)
            var voorstel = antwoord
            voorstel["status"] = "actief"
            var schema = try KompasRegels.controleer(schema: voorstel)
            schema["source"] = "kompas"; schema["intake"] = intake; schema["proposal"] = "ai"
            aiAanvraag = nil
            gekozen = nil
            concept = KompasConcept(schema)
            begin = nil
            bewaarStatus = nil
            bezig = false
            vragenStatus = nil
            weergave = .bouwer
            meld(t("Voorstel klaar. Kijk de oefeningen na en bewaar het als het klopt."))
        } catch let f where KompasAiAan.geweigerd(f) {
            aiAanvraag = nil; bezig = false; vragenStatus = nil; aiUit = true
        } catch let f as AppFout {
            // Zonder antwoord van de server blijft de aanvraag dezelfde: een nieuwe poging kost geen tweede voorstel.
            if f.code == "AI_RESTART" || (f.status != nil && f.status != 409) { aiAanvraag = nil }
            bezig = false
            let tekst = f.status == nil ? t("Er kwam geen antwoord. Controleer je verbinding en probeer opnieuw.")
                : f.status == 502 && f.code == nil ? t("Er kwam geen voorstel. Probeer opnieuw of bouw je schema zelf.") : f.tekst
            vragenStatus = (tekst, true)
        } catch {
            bezig = false
            vragenStatus = (error.localizedDescription, true)
        }
    }

    private func zelfBouwen(_ i: KompasRegels.Intake) {
        let workouts = (0..<i.dagen).map { KompasRegels.nieuweWorkout(naam: t("Dag {n}", ["n": $0 + 1])) }
        concept = KompasConcept(["program_id": .tekst(KompasRegels.nieuweId()), "program_name": "", "description": "", "status": "actief", "source": "kompas",
                                 "intake": intake, "workouts": .lijst(workouts)])
        begin = concept?.json
        gekozen = nil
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
        let w = KompasConcept.Workout(KompasRegels.nieuweWorkout(naam: t("Dag {n}", ["n": concept!.workouts.count + 1])))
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

    /// "Schema bewaren" of "Nieuwe versie bewaren".
    func bewaar(_ sessie: Sessie) async {
        guard !bezig, let concept else { return }
        var payload: JSON
        do { payload = try KompasRegels.controleer(schema: concept.json) }
        catch { weiger(error.localizedDescription); return }
        if payload["workouts"].lijst.contains(where: { $0["exercises"].lijst.isEmpty }) {
            weiger(t("Elke training heeft minstens één oefening nodig.")); return
        }
        payload["source"] = "kompas"
        payload["intake"] = intake.isNull ? concept.data["intake"] : intake
        payload.wis("proposal")
        // Hetzelfde schema nog eens bewaren houdt zijn nummer: kwam het toch aan, dan komt er geen tweede versie bij. Wijzigde
        // de klant intussen iets, dan een nieuw nummer: onder een nummer dat de databank kent, blijft de eerste versie staan.
        if poging?.inhoud != payload { poging = (KompasRegels.nieuweId(), payload) }
        payload["request_id"] = .tekst(poging!.id)
        bezig = true
        bewaarStatus = (t("Schema bewaren…"), false)
        do {
            let rij = try await KompasRegels.bewaar(payload, sessie)
            try await herlaad(sessie)
            poging = nil; bewaarStatus = nil
            bezig = false
            weergave = .lijst
            meld(t("Schema bewaard als versie {n}.", ["n": KompasRegels.versies(rijen, rij["data"]["program_id"].tekst ?? "")]))
        } catch {
            bezig = false
            weiger(error.localizedDescription)
        }
    }

    /// De knop om te bewaren met de reden eronder, helemaal onderaan de bouwer.
    static let bewaarPlek = UUID()

    /// Zet de reden onder de knop en brengt ze in beeld. Stond het toetsenbord nog open, dan verschuift de pagina als het
    /// dichtgaat, en viel de reden buiten het scherm.
    private func weiger(_ reden: String) {
        bewaarStatus = (reden, true)
        scrollNaar = Self.bewaarPlek
    }
}

/// De vragen en daarna de bouwer, als een pagina bovenop je schema's. Vegen of tikken brengt je terug; is er iets gewijzigd aan
/// het schema, dan vraagt de app het eerst, zodat het niet ongemerkt verloren gaat.
struct KompasStapScherm: View {
    @Environment(\.accessibilityReduceMotion) private var stil
    @ObservedObject var model: KompasModel
    @State private var stoppen = false
    /// De bouwer of de vragen. Blijft staan terwijl de pagina wegschuift.
    @State private var bouwt = false

    private var concept: Binding<KompasConcept> { Binding(get: { model.concept ?? KompasConcept(.null) }, set: { if model.concept != nil { model.concept = $0 } }) }

    private func terug() -> Bool {
        guard model.weergave == .bouwer, model.gewijzigd else { return !model.bezig }
        stoppen = true
        return false
    }

    var body: some View {
        ScrollViewReader { lezer in
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    VStack(alignment: .leading, spacing: 2) {
                        PaginaTerugKnop(naar: t("Mijn schema’s")) { if terug() { model.annuleer() } }
                        PaginaKop(titel: t("Schema bouwen"), terug: nil)
                    }
                    if bouwt { KompasBouwer(model: model, concept: concept) } else { KompasVragen(model: model) }
                }
                .padding(.horizontal, 20).padding(.top, 8).padding(.bottom, 40)
                .animation(stil ? nil : .easeOut(duration: 0.2), value: bouwt)
                .id("kompas-boven")
            }
            .scrollDismissesKeyboard(.interactively)
            .onChange(of: model.weergave, initial: true) { if model.weergave != .lijst { bouwt = model.weergave == .bouwer } }
            .onChange(of: bouwt) { withAnimation(stil ? nil : .default) { lezer.scrollTo("kompas-boven", anchor: .top) } }
            .onChange(of: model.scrollNaar) { _, id in
                guard let id else { return }
                withAnimation(stil ? nil : .default) { lezer.scrollTo(id, anchor: .center) }
                model.scrollNaar = nil
            }
        }
        .pagina(eerst: terug)
        .onDisappear { model.sluitBouwer() }
        .meerToast($model.toast)
        .alert(t("Stoppen zonder te bewaren?"), isPresented: $stoppen) {
            Button(t("Verder bouwen"), role: .cancel) {}
            Button(t("Niet bewaren"), role: .destructive) { model.annuleer() }
        } message: { Text(t("Wat je aan dit schema wijzigde, gaat verloren.")) }
    }
}

struct KompasScherm: View {
    @EnvironmentObject private var sessie: Sessie
    @EnvironmentObject private var navigatie: Navigatie
    @StateObject private var model = KompasModel()

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                PaginaKop(titel: t("Schema bouwen"))
                switch model.stand {
                case .laden:
                    ProgressView().tint(Kleur.accent).frame(maxWidth: .infinity).padding(.top, 60).accessibilityLabel(t("Kompas laden…"))
                case .fout(let tekst):
                    PaginaFout(tekst: tekst) { model.stand = .laden; Task { await model.laad(sessie) } }.padding(.top, 20)
                case .dicht: poort
                case .open: lijst
                }
            }
            .padding(.horizontal, 20).padding(.top, 8).padding(.bottom, 40)
        }
        .refreshable { await model.laad(sessie) }
        .pagina()
        .meerToast($model.toast)
        .navigationDestination(isPresented: Binding(get: { model.weergave != .lijst }, set: { if !$0 { model.annuleer() } })) { KompasStapScherm(model: model) }
        .task { if model.weergave == .lijst { await model.laad(sessie) } }
    }

    private var poort: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(t("Kompas is nog niet actief voor jouw account.")).font(.tekst(17, .bold)).foregroundStyle(Kleur.tekst)
            Text(t("Je coach kan Kompas inschakelen. Daarna maak je hier je eigen schema.")).font(.tekst(16)).foregroundStyle(Kleur.dim)
            PaginaLink(tekst: t("Naar je programma’s")) { navigatie.ga(.training) }
        }
        .fixedSize(horizontal: false, vertical: true)
        .padding(18).frame(maxWidth: .infinity, alignment: .leading).kaart().padding(.top, 20)
    }

    @ViewBuilder private var lijst: some View {
        HStack(alignment: .firstTextBaseline) {
            Text(t("Mijn schema’s")).font(.tekst(18, .bold)).foregroundStyle(Kleur.tekst).accessibilityAddTraits(.isHeader)
            Spacer()
            if !model.schemas.isEmpty { Text(meervoud(model.schemas.count, "{n} schema", "{n} schema’s")).font(.tekst(15)).foregroundStyle(Kleur.dim) }
        }
        .padding(.top, 20).padding(.bottom, 10)
        if model.schemas.isEmpty { Text(t("Nog geen eigen schema. Begin met je dagen en je materiaal.")).font(.tekst(16)).foregroundStyle(Kleur.dim) }
        ForEach(Array(model.schemas.enumerated()), id: \.offset) { _, rij in kaart(rij) }
        VStack(spacing: 10) {
            Button(t("Nieuw schema maken")) { model.nieuw() }.buttonStyle(KompasKnop()).disabled(model.bezig)
            Button(t("Jouw MDK’tje")) { navigatie.open(.chat) }.buttonStyle(KompasKnop(stil: true))
        }
        .padding(.top, 18)
    }

    private func kaart(_ rij: JSON) -> some View {
        let p = rij["data"], status = p["status"].tekst ?? ""
        let trainingen = p["workouts"].lijst, oefeningen = trainingen.reduce(0) { $0 + $1["exercises"].lijst.count }
        let doel = KompasRegels.doelen.first { $0.0 == (p["intake"]["goal"].tekst ?? "") }?.1
        let regel = [meervoud(trainingen.count, "{n} training", "{n} trainingen"), meervoud(oefeningen, "{n} oefening", "{n} oefeningen"), doel.map { t($0) } ?? ""]
            .filter { !$0.isEmpty }.joined(separator: ", ")
        let naam = p["program_name"].tekst.flatMap { $0.isEmpty ? nil : $0 } ?? t("Naamloos schema")
        return VStack(alignment: .leading, spacing: 12) {
            VStack(alignment: .leading, spacing: 4) {
                Text(naam).font(.tekst(18, .bold)).foregroundStyle(Kleur.tekst)
                Text(regel).font(.tekst(15)).foregroundStyle(Kleur.dim)
                if status != "actief" { Text(KompasModel.statusTekst(status)).font(.tekst(15, .semibold)).foregroundStyle(status == "concept" ? Kleur.accent : Kleur.dim) }
            }
            .fixedSize(horizontal: false, vertical: true)
            .frame(maxWidth: .infinity, alignment: .leading).accessibilityElement(children: .combine)
            KompasRij(afstand: 8) {
                if ["actief", "pauze", "afgerond", "vorig"].contains(status) {
                    Button(t("Uitvoeren")) { navigatie.ga(.training) }.buttonStyle(KompasKnop(stil: true, klein: true))
                        .accessibilityLabel(t("{naam} uitvoeren", ["naam": naam]))
                }
                Button(t("Bewerken")) { model.bewerk(rij) }.buttonStyle(KompasKnop(stil: true, klein: true)).disabled(model.bezig)
                    .accessibilityLabel(t("{naam} bewerken", ["naam": naam]))
                Button(status == "pauze" ? t("Activeren") : t("Offline halen")) { Task { await model.wissel(rij, sessie) } }
                    .buttonStyle(KompasKnop(stil: true, klein: true)).disabled(model.bezig)
                    .accessibilityLabel(status == "pauze" ? t("{naam} activeren", ["naam": naam]) : t("{naam} offline halen", ["naam": naam]))
            }
        }
        .padding(16).frame(maxWidth: .infinity, alignment: .leading).kaart().padding(.top, 10)
    }
}

// MARK: - Bouwstenen van de Kompas-schermen

/// De knoppen van Schema bouwen: geel voor de ene hoofdknop, een dunne rand voor de rest.
struct KompasKnop: ButtonStyle {
    var stil = false
    var klein = false
    @Environment(\.isEnabled) private var aan

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.tekst(klein ? 16 : 18, stil ? .semibold : .bold)).multilineTextAlignment(.center)
            .foregroundStyle(stil ? Color(hex: 0xececec) : Kleur.opGeel)
            .padding(.horizontal, 14).padding(.vertical, klein ? 6 : 8)
            .frame(maxWidth: klein ? nil : .infinity, minHeight: klein ? 44 : 56)
            .background(stil ? Color.white.opacity(configuration.isPressed ? 0.07 : 0) : Kleur.accent.opacity(configuration.isPressed ? 0.8 : 1))
            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(stil ? Color(hex: 0x4a4a4a) : .clear, lineWidth: 1))
            .contentShape(Rectangle())
            .opacity(aan ? 1 : 0.5)
    }
}

/// Knoppen naast elkaar die naar een volgende regel gaan als het scherm te smal is (flex-wrap).
struct KompasRij: Layout {
    var afstand: CGFloat = 8

    /// Zo breed als de knop wil, maar nooit breder dan het scherm: met grote letters gaat de tekst naar een tweede regel.
    private func maat(_ s: LayoutSubview, _ breedte: CGFloat) -> CGSize {
        let vrij = s.sizeThatFits(.unspecified)
        return vrij.width > breedte ? s.sizeThatFits(ProposedViewSize(width: breedte, height: nil)) : vrij
    }

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let breedte = proposal.width ?? .infinity
        var x: CGFloat = 0, y: CGFloat = 0, regel: CGFloat = 0, breedst: CGFloat = 0
        for s in subviews {
            let maat = maat(s, breedte)
            if x > 0 && x + maat.width > breedte { y += regel + afstand; x = 0; regel = 0 }
            x += maat.width + afstand; regel = max(regel, maat.height); breedst = max(breedst, x - afstand)
        }
        return CGSize(width: proposal.width ?? breedst, height: y + regel)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        var x = bounds.minX, y = bounds.minY, regel: CGFloat = 0
        for s in subviews {
            let maat = maat(s, bounds.width)
            if x > bounds.minX && x + maat.width > bounds.maxX { y += regel + afstand; x = bounds.minX; regel = 0 }
            s.place(at: CGPoint(x: x, y: y), proposal: ProposedViewSize(maat))
            x += maat.width + afstand; regel = max(regel, maat.height)
        }
    }
}

/// Een label boven een veld.
struct KompasLabel<Inhoud: View>: View {
    let tekst: String
    var maat: CGFloat = 15
    @ViewBuilder var inhoud: () -> Inhoud
    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            // De schermlezer leest het label bij het veld zelf.
            Text(tekst).font(.tekst(maat)).foregroundStyle(Kleur.tekst).fixedSize(horizontal: false, vertical: true).accessibilityHidden(true)
            inhoud()
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

extension View {
    /// Een veld: donker vlak met een rand, 17 pt, minstens 48 pt hoog.
    func kompasVeld(midden: Bool = false) -> some View {
        self.font(.tekst(17)).foregroundStyle(Kleur.tekst).tint(Kleur.accent)
            .multilineTextAlignment(midden ? .center : .leading)
            .padding(.horizontal, midden ? 6 : 14).frame(minHeight: 48)
            .background(Color(hex: 0x242424)).clipShape(RoundedRectangle(cornerRadius: 13, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 13, style: .continuous).stroke(Color(hex: 0x383838), lineWidth: 1))
    }
}

/// De regel onder een formulier: geel terwijl er iets loopt, rood bij een fout.
struct KompasStatus: View {
    let status: (tekst: String, fout: Bool)?
    var body: some View {
        if let status {
            Text(status.tekst).font(.tekst(16)).foregroundStyle(status.fout ? Kleur.fout : Kleur.accent).fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, alignment: .leading)
                .accessibilityLabel(status.fout ? t("Fout: {tekst}", ["tekst": status.tekst]) : status.tekst)
        }
    }
}
