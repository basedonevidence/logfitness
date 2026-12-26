// Het AI-advies op één deel van je eigen gegevens (Dagboek, Voeding of Training), alleen voor wie Kompas heeft. Eén rij:
// een tik vraagt het advies, en het antwoord klapt eronder open. Vervangt de drie knoppen "AI-advies" van versie 1.0.
import SwiftUI
import CryptoKit

/// Heeft deze klant Kompas? Dezelfde vraag als de web-app (getKompasAccess): een begeleidingsklant ziet deze blokken niet.
@MainActor
enum KompasLid {
    private static func sleutel(_ wie: String) -> String { "mdk2-kompas-lid-\(wie)" }
    /// Wat het toestel het laatst wist, om de pagina meteen goed te tekenen.
    static func laatst(_ sessie: Sessie) -> Bool { sessie.tokens.map { UserDefaults.standard.bool(forKey: sleutel($0.userId)) } ?? false }
    static func lees(_ sessie: Sessie) async -> Bool {
        guard let wie = sessie.tokens?.userId else { return false }
        guard let staat = try? await Rest(sessie: sessie).roep("kompas_access_state", ["p_user_id": .tekst(wie)]) else { return laatst(sessie) }
        let lid = staat["enabled"].bool == true
        UserDefaults.standard.set(lid, forKey: sleutel(wie))
        return lid
    }
}

@MainActor
final class KompasAdviesModel: ObservableObject {
    struct Advies: Codable, Equatable {
        var datum: String
        var opvalt: [String] = []
        var acties: [String] = []
        var aanmoediging = ""
        var leeg: Bool { opvalt.isEmpty && acties.isEmpty && aanmoediging.isEmpty }
    }
    private struct Bewaard: Codable { var advies: Advies?; var opnieuwDatum: String?; var opnieuwId: String? }

    let deel: KompasAdvies.Deel
    @Published private(set) var advies: Advies?
    @Published private(set) var denkt = false
    @Published private(set) var fout: String?
    /// De klant zette de AI-hulp nog niet aan: het blad met uitleg en de schakelaar komt eerst.
    @Published private(set) var aiUit = false
    @Published var open = false

    init(_ deel: KompasAdvies.Deel) { self.deel = deel }

    private func sleutel(_ wie: String) -> String { "mdk2-kompas-section-\(wie)-\(deel.rawValue)\(Taal.nu.engels ? "-en" : "")" }
    private func bewaard(_ wie: String) -> Bewaard { UserDefaults.standard.data(forKey: sleutel(wie)).flatMap { try? JSONDecoder().decode(Bewaard.self, from: $0) } ?? Bewaard() }
    private func bewaar(_ nieuw: Bewaard, _ wie: String) { if let data = try? JSONEncoder().encode(nieuw) { UserDefaults.standard.set(data, forKey: sleutel(wie)) } }

    func start(_ sessie: Sessie) { if let wie = sessie.tokens?.userId, advies == nil { advies = bewaard(wie).advies } }

    /// Een tik op de rij: staat er al een advies, dan klapt het open of dicht; anders wordt het gevraagd.
    func tik(_ sessie: Sessie) async {
        if advies != nil, fout == nil, !aiUit { open.toggle(); return }
        open = true
        await vraag(sessie)
    }

    /// Eén advies per deel per dag: dezelfde dag geeft dezelfde aanvraagcode, dus een tweede tik kost geen nieuwe vraag.
    private func code(_ wie: String, _ datum: String) -> String {
        var b = Array(SHA256.hash(data: Data("kompas-section:\(wie):\(deel.rawValue):\(datum)\(Taal.nu.engels ? ":en" : "")".utf8)).prefix(16))
        b[6] = (b[6] & 0x0f) | 0x50; b[8] = (b[8] & 0x3f) | 0x80
        return UUID(uuid: (b[0], b[1], b[2], b[3], b[4], b[5], b[6], b[7], b[8], b[9], b[10], b[11], b[12], b[13], b[14], b[15])).uuidString.lowercased()
    }

    func vraag(_ sessie: Sessie) async {
        guard !denkt, let wie = sessie.tokens?.userId else { return }
        denkt = true; fout = nil; aiUit = false
        defer { denkt = false }
        let datum = Opmaak.iso(Date()), eerder = bewaard(wie)
        let id = eerder.opnieuwDatum == datum ? eerder.opnieuwId ?? code(wie, datum) : code(wie, datum)
        var aanvraag: JSON = ["request_id": .tekst(id), "section": .tekst(deel.rawValue)]
        if Taal.nu.engels { aanvraag["taal"] = "en" }
        do {
            let uit: JSON = try await API(sessie: sessie).post("ai/kompas-section", aanvraag, wacht: 60)
            func lijst(_ waarde: JSON) -> [String] { Array(waarde.lijst.compactMap { $0.tekst?.trimmingCharacters(in: .whitespacesAndNewlines) }.filter { !$0.isEmpty }.prefix(4)) }
            let nieuw = Advies(datum: datum, opvalt: lijst(uit["opvalt"]), acties: lijst(uit["acties"]), aanmoediging: (uit["aanmoediging"].tekst ?? "").trimmingCharacters(in: .whitespacesAndNewlines))
            advies = nieuw
            bewaar(Bewaard(advies: nieuw, opnieuwDatum: eerder.opnieuwDatum, opnieuwId: eerder.opnieuwId), wie)
        } catch let f where KompasAiAan.geweigerd(f) {
            aiUit = true
        } catch {
            // Een mislukte aanvraag krijgt een nieuwe code voor de volgende poging; die blijft de rest van de dag dezelfde.
            if let f = error as? AppFout, f.code == "AI_RESTART" || (f.status ?? 0) >= 500 {
                bewaar(Bewaard(advies: eerder.advies, opnieuwDatum: datum, opnieuwId: UUID().uuidString.lowercased()), wie)
            }
            fout = error.localizedDescription.isEmpty ? t("Advies lukt even niet, probeer straks opnieuw.") : error.localizedDescription
        }
    }
}

struct KompasAdvies: View {
    enum Deel: String {
        case dagboek, voeding, training
        var naam: String {
            switch self {
            case .dagboek: return t("Advies op je dagboek")
            case .voeding: return t("Advies op je voeding")
            case .training: return t("Advies op je training")
            }
        }
        /// Waar het advies naar kijkt (de server leest per deel een ander stuk).
        var waarover: String {
            switch self {
            case .dagboek: return t("Van de laatste 14 dagen")
            case .voeding: return t("Van de laatste 7 dagen")
            case .training: return t("Van je laatste trainingen")
            }
        }
    }

    @EnvironmentObject private var sessie: Sessie
    @StateObject private var model: KompasAdviesModel
    private let deel: Deel

    init(deel: Deel) { self.deel = deel; _model = StateObject(wrappedValue: KompasAdviesModel(deel)) }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Button { Task { await model.tik(sessie) } } label: {
                HStack(spacing: 12) {
                    VStack(alignment: .leading, spacing: 1) {
                        Text(deel.naam).font(.tekst(16)).foregroundStyle(DagboekStijl.rij)
                        Text(model.advies.map { t("Van {datum}", ["datum": DagboekDatum.datum($0.datum)]) } ?? deel.waarover).font(.tekst(14)).foregroundStyle(DagboekStijl.dim)
                    }
                    .multilineTextAlignment(.leading).frame(maxWidth: .infinity, alignment: .leading)
                    if model.denkt { ProgressView().tint(Kleur.accent) }
                    else {
                        if model.advies == nil { Text(t("Vraag")).font(.tekst(17, .semibold)).foregroundStyle(Kleur.accent) }
                        Image(systemName: "chevron.right").font(.tekst(14, .semibold)).foregroundStyle(DagboekStijl.dimmer).rotationEffect(.degrees(model.open ? 90 : 0))
                    }
                }
                .padding(.vertical, 6).frame(minHeight: 56).contentShape(Rectangle())
            }
            .buttonStyle(.plain).disabled(model.denkt)
            .accessibilityElement(children: .combine).accessibilityValue(model.denkt ? t("Even denken") : model.open ? t("open") : "")
            if model.open { inhoud.padding(.bottom, 16) }
        }
        .padding(.horizontal, 16).kaart()
        .onAppear { model.start(sessie) }
    }

    @ViewBuilder private var inhoud: some View {
        if model.denkt { Text(t("Even denken")).font(.tekst(16)).foregroundStyle(DagboekStijl.dim) }
        else if model.aiUit { KompasAiAan { Task { await model.vraag(sessie) } } }
        else if let fout = model.fout {
            VStack(alignment: .leading, spacing: 4) {
                FoutRegel(tekst: fout)
                Button(t("Opnieuw proberen")) { Task { await model.vraag(sessie) } }
                    .font(.tekst(16, .semibold)).foregroundStyle(Kleur.accent).buttonStyle(.plain).frame(minHeight: 44)
            }
        } else if let advies = model.advies {
            VStack(alignment: .leading, spacing: 0) {
                if advies.leeg { Text(t("Nog te weinig data voor een advies. Log een paar dagen en probeer opnieuw.")).font(.tekst(16)).foregroundStyle(DagboekStijl.dim) }
                else {
                    if !advies.opvalt.isEmpty { lijst(t("Wat opvalt"), advies.opvalt) }
                    if !advies.acties.isEmpty { lijst(t("Wat je kan doen"), advies.acties) }
                    if !advies.aanmoediging.isEmpty { Text(advies.aanmoediging).font(.tekst(16)).foregroundStyle(Kleur.tekst).lineSpacing(3).padding(.top, 14) }
                }
                // Een advies van vandaag nog eens vragen geeft hetzelfde: de knop komt er pas vanaf een andere dag.
                if advies.datum != Opmaak.iso(Date()) { DagboekLink(tekst: t("Vraag nieuw advies")) { Task { await model.vraag(sessie) } }.padding(.top, 6) }
            }
            .fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity, alignment: .leading)
        }
    }

    private func lijst(_ titel: String, _ punten: [String]) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(titel).font(.tekst(16, .semibold)).foregroundStyle(Kleur.tekst).padding(.top, 10).accessibilityAddTraits(.isHeader)
            ForEach(Array(punten.enumerated()), id: \.offset) { _, punt in
                HStack(alignment: .firstTextBaseline, spacing: 8) {
                    Text("•").foregroundStyle(Kleur.accent).accessibilityHidden(true)
                    Text(punt).foregroundStyle(DagboekStijl.rij).lineSpacing(3).frame(maxWidth: .infinity, alignment: .leading)
                }
                .font(.tekst(16))
            }
        }
    }
}
