// Wat een Kompas-lid extra ziet op Voeding (22/12/2026, nr. 26), zoals op web (assets/features/client/voeding-kompas.js):
// één rij naar zijn cijfers op Progressie, het AI-advies op zijn voeding, en Jouw MDK'tje. Het blok "Mijn voeding-data"
// zelf (dagkiezer, tabellen) staat sindsdien bij Progressie, Voeding.
import SwiftUI
import CryptoKit

struct VoedingKompas: View {
    @EnvironmentObject private var sessie: Sessie
    @EnvironmentObject private var navigatie: Navigatie
    @Environment(\.dynamicTypeSize) private var letters

    private struct Advies: Codable, Equatable {
        var datum: String
        var opvalt: [String]
        var acties: [String]
        var aanmoediging: String
        var leeg: Bool { opvalt.isEmpty && acties.isEmpty && aanmoediging.isEmpty }
    }
    /// Zoals versie 1.0 het op het toestel zette: een advies van toen blijft staan.
    private struct Bewaard: Codable { var advies: Advies?; var opnieuwDatum: String?; var opnieuwId: String? }

    @State private var advies: Advies?
    @State private var fout: String?
    @State private var aiUit = false
    @State private var denkt = false

    /// Eén advies per dag en per taal: een Nederlands advies staat niet tussen de Engelse zinnen.
    private var taalStuk: String { Taal.nu.engels ? "en" : "" }
    private var sleutel: String { "mdk2-kompas-section-\(sessie.tokens?.userId ?? "")-voeding" + (taalStuk.isEmpty ? "" : "-" + taalStuk) }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Button { navigatie.toon(ProgressiePagina.voeding) } label: {
                HStack(spacing: 10) {
                    Text(t("Mijn voeding-data")).font(.tekst(16, .semibold)).foregroundStyle(Kleur.tekst).multilineTextAlignment(.leading)
                    Spacer(minLength: 0)
                    Image(systemName: "chevron.right").font(.system(size: 14, weight: .semibold)).foregroundStyle(Kleur.dim)
                }
                .padding(.horizontal, 16).frame(minHeight: 52).contentShape(Rectangle()).kaart()
            }
            .buttonStyle(.plain)
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 10), count: letters.isAccessibilitySize ? 1 : 2), spacing: 10) {
                Button { Task { await vraag() } } label: {
                    HStack(spacing: 6) {
                        if denkt { ProgressView().controlSize(.small).tint(Kleur.accent) }
                        else if advies != nil || fout != nil { Image(systemName: "arrow.clockwise").font(.system(size: 13, weight: .semibold)).accessibilityHidden(true) }
                        Text(denkt ? t("Even denken") : t("AI-advies"))
                    }
                }
                .disabled(denkt)
                    .accessibilityHint(t("Je voeding van de laatste 7 dagen tegenover je doelen."))
                Button(t("Jouw MDK’tje")) { navigatie.open(.chat) }
            }
            .buttonStyle(VoedingRandKnop())
            if aiUit { vak { KompasAiAan { Task { await vraag() } } } }
            else if let fout { VoedingMeldingRegel(tekst: fout) }
            else if let advies { vak { inhoud(advies) } }
        }
        .onAppear { advies = bewaard().advies }
    }

    private func vak<Inhoud: View>(@ViewBuilder _ inhoud: () -> Inhoud) -> some View {
        VStack(alignment: .leading, spacing: 0) { inhoud() }.padding(16).frame(maxWidth: .infinity, alignment: .leading).kaart()
    }

    @ViewBuilder private func inhoud(_ advies: Advies) -> some View {
        HStack(alignment: .top, spacing: 8) {
            Text(t("AI-advies van {datum} op basis van je eigen logs", ["datum": inZin(advies.datum)])).font(.tekst(14)).foregroundStyle(Kleur.dim)
                .fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity, alignment: .leading)
            Button { self.advies = nil; bewaar { $0.advies = nil } } label: {
                Image(systemName: "xmark").font(.system(size: 14, weight: .medium)).foregroundStyle(Kleur.dim).frame(width: 44, height: 44).contentShape(Rectangle())
            }
            .buttonStyle(.plain).accessibilityLabel(t("Advies verwijderen")).padding(.top, -12).padding(.trailing, -12)
        }
        if advies.leeg { VoedingStil(tekst: t("Nog te weinig data voor een advies. Log een paar dagen en probeer opnieuw.")) }
        else {
            if !advies.opvalt.isEmpty { lijst(t("Wat opvalt"), advies.opvalt) }
            if !advies.acties.isEmpty { lijst(t("Wat je kan doen"), advies.acties) }
            if !advies.aanmoediging.isEmpty { Text(advies.aanmoediging).font(.tekst(16)).foregroundStyle(Kleur.tekst).lineSpacing(3).fixedSize(horizontal: false, vertical: true).padding(.top, 12) }
        }
    }

    private func lijst(_ titel: String, _ punten: [String]) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(titel).font(.tekst(16, .semibold)).foregroundStyle(Kleur.tekst).padding(.top, 12).accessibilityAddTraits(.isHeader)
            ForEach(Array(punten.enumerated()), id: \.offset) { _, punt in
                Text(punt).font(.tekst(16)).foregroundStyle(Kleur.tekst).lineSpacing(3).fixedSize(horizontal: false, vertical: true)
                    .padding(.leading, 14).overlay(alignment: .topLeading) { Circle().fill(Kleur.dim).frame(width: 5, height: 5).padding(.top, 8).accessibilityHidden(true) }
            }
        }
    }

    /// "vandaag", "gisteren" of "20 december".
    private func inZin(_ iso: String) -> String { let dag = VoedingTekst.dagLabel(iso); return dag.first?.isLetter == true ? dag.lowercased() : dag }

    // MARK: vragen en bewaren

    private func bewaard() -> Bewaard {
        UserDefaults.standard.data(forKey: sleutel).flatMap { try? JSONDecoder().decode(Bewaard.self, from: $0) } ?? Bewaard()
    }
    private func bewaar(_ wijzig: (inout Bewaard) -> Void) {
        var nieuw = bewaard()
        wijzig(&nieuw)
        if let data = try? JSONEncoder().encode(nieuw) { UserDefaults.standard.set(data, forKey: sleutel) }
    }

    /// Dezelfde dag geeft dezelfde aanvraagcode: een tweede tik kost geen nieuwe AI-aanvraag (kompas-advice-model.js).
    private func code(_ wie: String, _ datum: String) -> String {
        let bron = "kompas-section:\(wie):voeding:\(datum)" + (taalStuk.isEmpty ? "" : ":" + taalStuk)
        var b = Array(SHA256.hash(data: Data(bron.utf8)).prefix(16))
        b[6] = (b[6] & 0x0f) | 0x50; b[8] = (b[8] & 0x3f) | 0x80
        return UUID(uuid: (b[0], b[1], b[2], b[3], b[4], b[5], b[6], b[7], b[8], b[9], b[10], b[11], b[12], b[13], b[14], b[15])).uuidString.lowercased()
    }

    private func vraag() async {
        guard !denkt, let wie = sessie.tokens?.userId else { return }
        denkt = true; fout = nil; aiUit = false
        defer { denkt = false }
        let datum = Opmaak.iso(Date()), eerder = bewaard()
        let id = eerder.opnieuwDatum == datum ? eerder.opnieuwId ?? code(wie, datum) : code(wie, datum)
        var aanvraag: JSON = ["request_id": .tekst(id), "section": "voeding"]
        if !taalStuk.isEmpty { aanvraag["taal"] = .tekst(taalStuk) }
        do {
            let uit: JSON = try await API(sessie: sessie).post("ai/kompas-section", aanvraag, wacht: 60)
            func punten(_ waarde: JSON) -> [String] { Array(waarde.lijst.compactMap { $0.tekst?.trimmingCharacters(in: .whitespacesAndNewlines) }.filter { !$0.isEmpty }.prefix(4)) }
            let nieuw = Advies(datum: datum, opvalt: punten(uit["opvalt"]), acties: punten(uit["acties"]), aanmoediging: (uit["aanmoediging"].tekst ?? "").trimmingCharacters(in: .whitespacesAndNewlines))
            advies = nieuw
            bewaar { $0.advies = nieuw }
        } catch let f where KompasAiAan.geweigerd(f) {
            aiUit = true
        } catch {
            // Een mislukte aanvraag heeft voor de nieuwe poging een verse code nodig; die blijft de rest van de dag dezelfde.
            if let f = error as? AppFout, f.code == "AI_RESTART" || (f.status ?? 0) >= 500 {
                bewaar { $0.opnieuwDatum = datum; $0.opnieuwId = UUID().uuidString.lowercased() }
            }
            fout = error.localizedDescription.isEmpty ? t("Advies lukt even niet, probeer straks opnieuw.") : error.localizedDescription
        }
    }
}
