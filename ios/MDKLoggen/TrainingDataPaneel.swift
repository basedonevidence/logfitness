// "Mijn workout-data" onder de programma's (assets/features/client/data-panel.js, sectie training). Alleen voor
// een Kompas-lid: de knoppen AI-advies en Jouw MDK'tje, de grafiek "Volume per sessie" met een keuzelijst per
// workout, "Sessies vergelijken" (één oefening over sessies heen, topgewicht of totaal volume) en de knop naar
// de schemabouwer van Kompas.
import SwiftUI
import CryptoKit

/// Eén gelogde sessie, zoals het paneel ze nodig heeft (data-panel-model.js, sessionShape).
struct TrainingSessie {
    struct Deel { let naam: String; let top: Double?; let volume: Double }
    let datum: String
    let workoutId: String
    let label: String
    let volume: Double
    let oefeningen: [Deel]

    init(_ rij: JSON) {
        let sets = rij["data"]["sets"].lijst
        datum = rij["log_date"].tekst ?? rij["data"]["datum"].tekst ?? ""
        workoutId = rij["data"]["workout_id"].tekst ?? rij["data"]["workout_name"].tekst ?? "sessie"
        label = rij["data"]["workout_name"].tekst ?? rij["data"]["workout_id"].tekst ?? "sessie"
        volume = Self.volume(sets)
        var volgorde: [String] = [], groepen: [String: [JSON]] = [:]
        for set in sets {
            let naam = set["exercise_name"].tekst ?? set["exercise_id"].tekst ?? "Oefening"
            if groepen[naam] == nil { volgorde.append(naam) }
            groepen[naam, default: []].append(set)
        }
        oefeningen = volgorde.map { naam in
            let eigen = groepen[naam] ?? []
            // Topset = de zwaarste; een cardio-oefening heeft er geen.
            let gewichten = eigen.map { $0["weight_kg"].getal ?? $0["kg"].getal ?? 0 }
            let cardio = eigen.allSatisfy { ($0["reps"].getal ?? 0) == 0 } && eigen.contains { ($0["duration_min"].getal ?? 0) > 0 }
            return Deel(naam: naam, top: eigen.isEmpty ? nil : (cardio ? 0 : gewichten.max()), volume: Self.volume(eigen))
        }
    }

    /// Het volume van een reeks sets: gewicht maal herhalingen, afgerond (training-rekenen.js, volumeVan).
    static func volume(_ sets: [JSON]) -> Double {
        var som = 0.0
        for set in sets {
            guard let kg = set["weight_kg"].getal ?? set["kg"].getal, let reps = set["reps"].getal ?? set["reps_done"].getal, kg > 0, reps > 0 else { continue }
            som += kg * reps
        }
        return som.rounded()
    }
}

struct TrainingStaaf: Identifiable {
    let id: Int
    let datum: String
    let waarde: Double
    let tekst: String
}

@MainActor
final class TrainingPaneelModel: ObservableObject {
    struct Advies: Codable { var opvalt: [String] = []; var acties: [String] = []; var aanmoediging = "" ; var leeg: Bool { opvalt.isEmpty && acties.isEmpty && aanmoediging.isEmpty } }
    private struct Bewaard: Codable {
        struct Stuk: Codable { let date: String; let advice: Advies }
        struct Opnieuw: Codable { let date: String; let request_id: String }
        var entry: Stuk?
        var retry: Opnieuw?
    }

    @Published var sessies: [TrainingSessie] = []
    @Published var geladen = false
    @Published var fout: String?
    @Published var concept = false
    @Published var advies: Advies?
    @Published var adviesDatum = ""
    @Published var adviesFout: String?
    @Published var denkt = false
    /// De klant heeft AI nog niet aangezet: in plaats van het advies staat er dan de knop om dat te doen.
    @Published var aiUit = false
    private var opnieuw: Bewaard.Opnieuw?
    private var wie = ""

    private var sleutel: String { "mdk2-kompas-section-\(wie)-training" }

    func laad(_ sessie: Sessie) async {
        guard let id = sessie.tokens?.userId else { return }
        if wie != id {
            wie = id
            // Het advies blijft bewaard staan tot de klant het weghaalt.
            if let data = UserDefaults.standard.data(forKey: sleutel), let oud = try? JSONDecoder().decode(Bewaard.self, from: data) {
                if let stuk = oud.entry { advies = stuk.advice; adviesDatum = stuk.date }
                if oud.retry?.date == Opmaak.iso(Date()) { opnieuw = oud.retry }
            }
        }
        let rest = Rest(sessie: sessie)
        do {
            // 40 sessies diep: genoeg geschiedenis voor de trend per oefening.
            let rijen = try await rest.lees("workout_logs", ["select": "id,log_date,data", "user_id": "eq.\(id)", "order": "log_date.desc,id.desc", "limit": "40"])
            sessies = rijen.map(TrainingSessie.init)
            fout = nil
        } catch let f as AppFout where f.status == 401 { return }
        catch { fout = error.localizedDescription }
        geladen = true
        // Staat er een Kompas-schema in concept? Een mislukte lezing verbergt de bouwer nooit.
        if let rijen = try? await rest.lees("programs", ["select": "id,data,created_at", "user_id": "eq.\(id)", "order": "created_at.desc,id.desc", "limit": "500"]) {
            var gezien = Set<String>(), heeft = false
            for rij in rijen {
                guard let pid = rij["data"]["program_id"].tekst, gezien.insert(pid).inserted else { continue }
                if rij["data"]["source"].tekst == "kompas", rij["data"]["status"].tekst == "concept" { heeft = true }
            }
            concept = heeft
        }
    }

    private func bewaar() {
        let stuk = advies.map { Bewaard.Stuk(date: adviesDatum, advice: $0) }
        if let data = try? JSONEncoder().encode(Bewaard(entry: stuk, retry: opnieuw)) { UserDefaults.standard.set(data, forKey: sleutel) }
    }

    func wisAdvies() { advies = nil; adviesFout = nil; bewaar() }

    /// Eén advies per onderdeel per dag: dezelfde dag geeft dezelfde aanvraagcode, dus geen nieuwe AI-aanvraag.
    private func aanvraagCode(_ datum: String) -> String {
        var bytes = Array(SHA256.hash(data: Data("kompas-section:\(wie):training:\(datum)".utf8)).prefix(16))
        bytes[6] = (bytes[6] & 0x0f) | 0x50
        bytes[8] = (bytes[8] & 0x3f) | 0x80
        let hex = bytes.map { String(format: "%02x", $0) }.joined()
        func stuk(_ van: Int, _ tot: Int) -> String { String(hex[hex.index(hex.startIndex, offsetBy: van)..<hex.index(hex.startIndex, offsetBy: tot)]) }
        return "\(stuk(0, 8))-\(stuk(8, 12))-\(stuk(12, 16))-\(stuk(16, 20))-\(stuk(20, 32))"
    }

    func vraagAdvies(_ sessie: Sessie) async {
        guard !denkt, !wie.isEmpty else { return }
        denkt = true; adviesFout = nil; aiUit = false
        defer { denkt = false }
        let datum = Opmaak.iso(Date())
        let code = opnieuw?.date == datum ? opnieuw!.request_id : aanvraagCode(datum)
        do {
            let ruw: JSON = try await API(sessie: sessie).post("ai/kompas-section", ["request_id": .tekst(code), "section": "training"], wacht: 60)
            func lijst(_ j: JSON) -> [String] { Array(j.lijst.compactMap { $0.tekst?.trimmingCharacters(in: .whitespacesAndNewlines) }.filter { !$0.isEmpty }.prefix(4)) }
            advies = Advies(opvalt: lijst(ruw["opvalt"]), acties: lijst(ruw["acties"]), aanmoediging: (ruw["aanmoediging"].tekst ?? "").trimmingCharacters(in: .whitespacesAndNewlines))
            adviesDatum = datum
            bewaar()
        } catch let f where KompasAiAan.geweigerd(f) {
            aiUit = true
        } catch {
            // Een mislukte aanvraag krijgt een nieuwe code voor de volgende poging; die blijft de rest van de dag dezelfde.
            if let f = error as? AppFout, f.code == "AI_RESTART" || (f.status ?? 0) >= 500 {
                opnieuw = .init(date: datum, request_id: UUID().uuidString.lowercased())
                bewaar()
            }
            let tekst = error.localizedDescription
            adviesFout = tekst.isEmpty ? "Advies lukt even niet, probeer straks opnieuw." : tekst
        }
    }

    // --- de grafieken -----------------------------------------------------------------------------

    /// Eén keuze per workout, laatst getraind eerst.
    var workouts: [(id: String, label: String)] {
        var gezien = Set<String>(), uit: [(id: String, label: String)] = []
        for s in sessies where gezien.insert(s.workoutId).inserted { uit.append((s.workoutId, s.label)) }
        return uit
    }

    /// De oefeningen om te vergelijken, de laatst getrainde eerst.
    var oefeningen: [String] {
        var gezien = Set<String>(), uit: [String] = []
        for s in sessies { for o in s.oefeningen where gezien.insert(o.naam).inserted { uit.append(o.naam) } }
        return uit
    }

    /// 7200 leest als 7,2k.
    static func kilo(_ waarde: Double) -> String {
        if waarde >= 10000 { return "\(Int((waarde / 1000).rounded()))k" }
        if waarde >= 1000 { return "\(Opmaak.getal((waarde / 100).rounded() / 10))k" }
        return String(Int(waarde.rounded()))
    }

    /// Volume per sessie, oudste links, hoogstens twaalf.
    func volume(workout: String) -> [TrainingStaaf] {
        let lijst = (workout.isEmpty ? sessies : sessies.filter { $0.workoutId == workout }).filter { !$0.datum.isEmpty }
        let oudEerst = Array(lijst.reversed()).enumerated().sorted { $0.element.datum != $1.element.datum ? $0.element.datum < $1.element.datum : $0.offset < $1.offset }.map(\.element)
        return oudEerst.suffix(12).enumerated().map { TrainingStaaf(id: $0.offset, datum: $0.element.datum, waarde: $0.element.volume, tekst: Self.kilo($0.element.volume)) }
    }

    /// Eén oefening over sessies heen: topgewicht of totaal volume, hoogstens tien.
    func trend(oefening: String, top: Bool) -> [TrainingStaaf] {
        var punten: [(String, Double)] = []
        for s in sessies.reversed() where !s.datum.isEmpty {
            guard let o = s.oefeningen.first(where: { $0.naam == oefening }) else { continue }
            if top { if let kg = o.top { punten.append((s.datum, kg)) } } else { punten.append((s.datum, o.volume)) }
        }
        let gesorteerd = punten.enumerated().sorted { $0.element.0 != $1.element.0 ? $0.element.0 < $1.element.0 : $0.offset < $1.offset }.map(\.element)
        return gesorteerd.suffix(10).enumerated().map { TrainingStaaf(id: $0.offset, datum: $0.element.0, waarde: $0.element.1, tekst: top ? TrainingTekst.js($0.element.1) : Self.kilo($0.element.1)) }
    }
}

struct TrainingDataPaneel: View {
    @EnvironmentObject private var sessie: Sessie
    @EnvironmentObject private var navigatie: Navigatie
    @StateObject private var model = TrainingPaneelModel()
    @State private var workout = ""
    @State private var oefening = ""
    @State private var top = true

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            TrainingLabel(tekst: "Mijn workout-data", maat: 12)
            HStack(spacing: 8) {
                Button { Task { await model.vraagAdvies(sessie) } } label: {
                    HStack(spacing: 6) {
                        if model.denkt { ProgressView().controlSize(.small).tint(Kleur.accent) }
                        Text(model.denkt ? "Even denken" : (model.advies != nil || model.adviesFout != nil ? "↻ AI-advies" : "AI-advies"))
                    }
                    .modifier(PaneelKnop())
                }
                .buttonStyle(.plain).disabled(model.denkt).opacity(model.denkt ? 0.55 : 1)
                .accessibilityHint("Je laatste trainingen: oefeningen, sets, gewichten en volume.")
                Button { navigatie.open(.chat) } label: { Text("Jouw MDK’tje").modifier(PaneelKnop()) }.buttonStyle(.plain)
            }
            adviesKaart
            if !model.geladen { kaart { leeg("Laden…") } }
            else if let fout = model.fout { kaart { leeg(fout) } }
            else {
                volumeBlok
                vergelijkBlok.padding(.top, 10)
                schemaBlok.padding(.top, 10)
            }
        }
        .task { await model.laad(sessie) }
    }

    // --- AI-advies ---

    @ViewBuilder private var adviesKaart: some View {
        if model.aiUit {
            kaart { KompasAiAan { Task { await model.vraagAdvies(sessie) } } }
        } else if let fout = model.adviesFout {
            kaart { leeg(fout) }
        } else if let a = model.advies {
            VStack(alignment: .leading, spacing: 6) {
                Text("AI-advies van \(TrainingTekst.ddmm(model.adviesDatum)) op basis van je eigen logs").font(.tekst(12)).foregroundStyle(Kleur.dim).padding(.trailing, 30)
                if a.leeg { leeg("Nog te weinig data voor een advies. Log een paar dagen en probeer opnieuw.") }
                if !a.opvalt.isEmpty { adviesLijst("Wat opvalt", a.opvalt) }
                if !a.acties.isEmpty { adviesLijst("Wat je kan doen", a.acties) }
                if !a.aanmoediging.isEmpty { Text(a.aanmoediging).font(.tekst(14)).italic().foregroundStyle(Kleur.tekst).lineSpacing(3).padding(.top, 6) }
            }
            .frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 18).padding(.vertical, 16)
            .background(Kleur.kaart).clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 18, style: .continuous).stroke(Kleur.accent, lineWidth: 1))
            .overlay(alignment: .topTrailing) {
                Button { model.wisAdvies() } label: {
                    Image(systemName: "xmark").font(.system(size: 15)).foregroundStyle(Kleur.dim).frame(width: 44, height: 44).contentShape(Rectangle())
                }
                .buttonStyle(.plain).accessibilityLabel("Advies verwijderen")
            }
        }
    }

    private func adviesLijst(_ titel: String, _ regels: [String]) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(titel.uppercased()).font(.tekst(11)).tracking(1.5).foregroundStyle(Kleur.accent).padding(.top, 6)
            ForEach(Array(regels.enumerated()), id: \.offset) { _, regel in
                HStack(alignment: .firstTextBaseline, spacing: 8) {
                    Text("•").foregroundStyle(Kleur.tekst)
                    Text(regel).font(.tekst(14)).foregroundStyle(Kleur.tekst).lineSpacing(3)
                }
            }
        }
    }

    // --- Volume per sessie ---

    @ViewBuilder private var volumeBlok: some View {
        if model.sessies.isEmpty {
            kaart { leeg("Nog geen gelogde sessies. Rond een workout af en ze verschijnen hier.") }
        } else {
            let keuzes = model.workouts
            if keuzes.count > 1 {
                TrainingKeuzeLijst(label: "Kies een workout", keuzes: [("", "Alle workouts")] + keuzes.map { ($0.id, $0.label) }, gekozen: $workout)
            }
            let staven = model.volume(workout: workout)
            let naam = keuzes.first { $0.id == workout }?.label ?? ""
            kaart {
                Text("Volume per sessie" + (naam.isEmpty ? "" : " · \(naam)")).font(.tekst(12)).foregroundStyle(Kleur.dim).padding(.bottom, 8)
                if staven.count > 1 {
                    TrainingStaven(staven: staven).accessibilityLabel(naam.isEmpty ? "Trainingsvolume per sessie, oudste links" : "Trainingsvolume per sessie van \(naam), oudste links")
                } else { noot("Nog maar één sessie hier. Na je volgende sessie zie je de trend.") }
            }
        }
    }

    // --- Sessies vergelijken ---

    @ViewBuilder private var vergelijkBlok: some View {
        TrainingLabel(tekst: "Sessies vergelijken", maat: 12)
        let keuzes = model.oefeningen
        if keuzes.isEmpty {
            leeg("Nog geen gelogde oefeningen. Rond een workout af en vergelijk hier je sessies.")
        } else {
            let naam = keuzes.contains(oefening) ? oefening : keuzes[0]
            TrainingKeuzeLijst(label: "Kies een oefening", keuzes: keuzes.map { ($0, $0) }, gekozen: Binding(get: { naam }, set: { oefening = $0 }))
            HStack(spacing: 8) {
                wissel("Topgewicht", actief: top) { top = true }
                wissel("Totaal volume", actief: !top) { top = false }
            }
            .accessibilityElement(children: .contain).accessibilityLabel("Weergave")
            let staven = model.trend(oefening: naam, top: top)
            kaart {
                if staven.count > 1 {
                    TrainingStaven(staven: staven).accessibilityLabel(top ? "Topgewicht van \(naam) per sessie" : "Totaal volume van \(naam) per sessie")
                } else { noot("Nog maar één sessie met deze oefening. Na je volgende sessie zie je hier de trend.") }
            }
        }
    }

    private func wissel(_ tekst: String, actief: Bool, _ actie: @escaping () -> Void) -> some View {
        Button(action: actie) {
            Text(tekst).font(.tekst(14)).foregroundStyle(actief ? Kleur.accent : Kleur.dim)
                .frame(maxWidth: .infinity, minHeight: 48)
                .background(actief ? Kleur.accent.opacity(0.1) : .clear).clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(actief ? Kleur.accent : Kleur.lijn, lineWidth: 1))
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain).accessibilityAddTraits(actief ? .isSelected : [])
    }

    // --- Workoutschema ---

    @ViewBuilder private var schemaBlok: some View {
        TrainingLabel(tekst: "Workoutschema", maat: 12)
        if model.concept {
            kaart {
                Text("Je hebt een schema in concept.").font(.tekst(12)).foregroundStyle(Kleur.dim)
                noot("Open de bouwer om het af te werken en zelf actief te zetten.")
            }
        }
        Button { navigatie.open(.kompas) } label: {
            Text("WORKOUTSCHEMA BOUWEN").font(.tekst(13, .semibold)).tracking(1).foregroundStyle(Kleur.accent)
                .frame(maxWidth: .infinity, minHeight: 52)
                .background(Kleur.accent.opacity(0.12)).clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(Kleur.accent, lineWidth: 1))
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

    // --- bouwstenen ---

    private func kaart<Inhoud: View>(@ViewBuilder _ inhoud: () -> Inhoud) -> some View {
        VStack(alignment: .leading, spacing: 0) { inhoud() }
            .frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 18).padding(.vertical, 16)
            .background(Kleur.kaart).clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 18, style: .continuous).stroke(Kleur.lijn, lineWidth: 1))
    }
    private func leeg(_ tekst: String) -> some View { Text(tekst).font(.tekst(13)).foregroundStyle(Kleur.dim).padding(.vertical, 10).frame(maxWidth: .infinity, alignment: .leading) }
    private func noot(_ tekst: String) -> some View { Text(tekst).font(.tekst(12)).foregroundStyle(Kleur.dim).lineSpacing(3).padding(.top, 8) }
}

private struct PaneelKnop: ViewModifier {
    func body(content: Content) -> some View {
        content.font(.tekst(12, .semibold)).tracking(0.5).foregroundStyle(Kleur.accent)
            .padding(.horizontal, 14).frame(minHeight: 44)
            .background(Kleur.accent.opacity(0.12)).clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(Kleur.accent, lineWidth: 1))
            .contentShape(Rectangle())
    }
}

/// Een keuzelijst over de hele breedte, zoals het kiesveld van de web-app.
struct TrainingKeuzeLijst: View {
    let label: String
    let keuzes: [(String, String)]
    @Binding var gekozen: String

    var body: some View {
        Menu {
            ForEach(Array(keuzes.enumerated()), id: \.offset) { _, keuze in
                Button { gekozen = keuze.0 } label: { if keuze.0 == gekozen { Label(keuze.1, systemImage: "checkmark") } else { Text(keuze.1) } }
            }
        } label: {
            HStack {
                Text(keuzes.first { $0.0 == gekozen }?.1 ?? keuzes.first?.1 ?? "").font(.tekst(16)).foregroundStyle(Kleur.tekst).lineLimit(1)
                Spacer(minLength: 8)
                Image(systemName: "chevron.up.chevron.down").font(.system(size: 12, weight: .semibold)).foregroundStyle(Kleur.tekst)
            }
            .padding(.horizontal, 10).frame(maxWidth: .infinity, minHeight: 44)
            .background(Kleur.veld).clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(Kleur.lijn, lineWidth: 1))
            .contentShape(Rectangle())
        }
        .accessibilityLabel(label).accessibilityValue(keuzes.first { $0.0 == gekozen }?.1 ?? "")
    }
}

/// Staven zonder bibliotheek: de hoogte schaalt op het maximum (72 punten), met een lijn over de toppen.
struct TrainingStaven: View {
    let staven: [TrainingStaaf]
    private let hoogte: CGFloat = 72

    private func staafHoogte(_ s: TrainingStaaf, _ max: Double) -> CGFloat { Swift.max(6, (CGFloat(s.waarde / max) * hoogte).rounded()) }

    var body: some View {
        let top = Swift.max(staven.map(\.waarde).max() ?? 1, 1)
        HStack(alignment: .bottom, spacing: 6) {
            ForEach(staven) { s in
                VStack(spacing: 4) {
                    Text(s.tekst).font(.tekst(10)).foregroundStyle(Kleur.dim).lineLimit(1).minimumScaleFactor(0.6)
                    UnevenRoundedRectangle(topLeadingRadius: 4, topTrailingRadius: 4)
                        .fill(LinearGradient(colors: [Kleur.accent, Kleur.accent.opacity(0.45)], startPoint: .top, endPoint: .bottom))
                        .frame(maxWidth: 34).frame(height: staafHoogte(s, top))
                    Text(TrainingTekst.ddmm(s.datum)).font(.tekst(10)).foregroundStyle(Kleur.dim).lineLimit(1).minimumScaleFactor(0.6).frame(height: 14)
                }
                .frame(maxWidth: .infinity)
            }
        }
        .overlay(alignment: .bottom) {
            // De lijn deelt de geometrie van de staven: door het midden van elke staaf, op de hoogte van haar top.
            GeometryReader { g in
                let vak = (g.size.width + 6) / CGFloat(staven.count)
                Path { p in
                    for (i, s) in staven.enumerated() {
                        let punt = CGPoint(x: vak * CGFloat(i) + (vak - 6) / 2, y: hoogte - staafHoogte(s, top))
                        if i == 0 { p.move(to: punt) } else { p.addLine(to: punt) }
                    }
                }
                .stroke(Color.white.opacity(0.75), style: StrokeStyle(lineWidth: 1.5, lineCap: .round, lineJoin: .round))
            }
            .frame(height: hoogte).padding(.bottom, 18).allowsHitTesting(false)
        }
        .padding(.top, 8)
        .accessibilityElement(children: .ignore).accessibilityAddTraits(.isImage)
    }
}
