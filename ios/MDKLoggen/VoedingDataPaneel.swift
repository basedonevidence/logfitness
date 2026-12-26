// De voedingsdoelen die een Kompas-lid zelf aanpast (kompas-targets-model.js), geopend vanaf Voeding. Het blok "Mijn
// voeding-data" dat hier tot versie 1.0 bij stond, staat sinds 22/12/2026 op Progressie, Voeding (ProgressieData.swift).
import SwiftUI

struct VoedingDoelenBlad: View {
    @EnvironmentObject private var sessie: Sessie
    @Environment(\.dismiss) private var sluit
    @ObservedObject var model: VoedingModel

    struct Veld { let sleutel: String; let label: String; let hoogste: Double; let heel: Bool; let alias: String? }
    static let velden = [
        Veld(sleutel: "target_kcal", label: "Energie (kcal per dag)", hoogste: 15000, heel: true, alias: nil),
        Veld(sleutel: "target_eiwit_g", label: "Eiwit (g per dag)", hoogste: 1500, heel: false, alias: "target_eiwit"),
        Veld(sleutel: "target_kh_g", label: "Koolhydraten (g per dag)", hoogste: 3000, heel: false, alias: "target_kh"),
        Veld(sleutel: "target_vet_g", label: "Vet (g per dag)", hoogste: 1000, heel: false, alias: "target_vet"),
        Veld(sleutel: "target_vezels_g", label: "Vezels (g per dag)", hoogste: 300, heel: false, alias: "target_vezels"),
    ]

    @State private var invoer: [String: String] = [:]
    /// Wat er stond toen het blad openging.
    @State private var begin: [String: String] = [:]
    @State private var bezig = false
    @State private var stoppen = false
    @State private var status: VoedingMelding?

    private var gewijzigd: Bool { invoer != begin }

    var body: some View {
        VoedingBlad(kicker: t("Kompas"), sluit: { if gewijzigd { stoppen = true } else { sluit() } }) {
            Text(t("Voedingsdoelen aanpassen").uppercased()).font(.kop(28)).foregroundStyle(Kleur.tekst).accessibilityLabel(t("Voedingsdoelen aanpassen")).accessibilityAddTraits(.isHeader)
            LazyVGrid(columns: [GridItem(.flexible(), spacing: 12), GridItem(.flexible())], alignment: .leading, spacing: 12) {
                ForEach(Self.velden, id: \.sleutel) { veld in
                    VStack(alignment: .leading, spacing: 6) {
                        Text(t(veld.label)).font(.tekst(14)).foregroundStyle(Kleur.dim).fixedSize(horizontal: false, vertical: true).frame(minHeight: 36, alignment: .bottomLeading)
                        TextField(t("Geen doel"), text: Binding(get: { invoer[veld.sleutel] ?? "" }, set: { invoer[veld.sleutel] = $0 }))
                            .keyboardType(veld.heel ? .numberPad : .decimalPad).voedingVeld().accessibilityLabel(t(veld.label))
                    }
                }
            }
            VoedingStil(tekst: t("Laat een veld leeg als je daar geen doel voor hebt. Je coach ziet wat je aanpast."))
            Button(t("Doelen bewaren")) { Task { await bewaar() } }.buttonStyle(HoofdKnop()).disabled(bezig)
            VoedingMeldingRegel(tekst: status?.tekst, soort: status?.soort ?? .info)
        }
        .vraagtVoorSluiten(gewijzigd, $stoppen) { sluit() }
        .presentationDragIndicator(.visible).presentationBackground(Kleur.kaart)
        .onAppear {
            let data = model.doelenRij?["data"] ?? .null
            for veld in Self.velden {
                let waarde = !data[veld.sleutel].isNull && data[veld.sleutel].tekst != "" ? data[veld.sleutel] : veld.alias.map { data[$0] } ?? .null
                invoer[veld.sleutel] = waarde.getal.map { Getal.veld($0) } ?? ""
            }
            begin = invoer
        }
    }

    /// Een nieuwe versie van de doelenrij: de velden van de coach gaan ongewijzigd mee, de databank bewaakt dat.
    private func nieuweData() throws -> JSON {
        var data = model.doelenRij?["data"] ?? [:]
        if data.object == nil { data = [:] }
        data.wis("authored_by")
        var ietsIngevuld = false
        for veld in Self.velden {
            let rauw = (invoer[veld.sleutel] ?? "").trimmingCharacters(in: .whitespaces)
            var waarde: JSON = .null
            if !rauw.isEmpty {
                guard let n = Getal.lees(rauw), n >= 0, n <= veld.hoogste, !veld.heel || n == n.rounded() else {
                    let grenzen = ["veld": t(veld.label), "max": Opmaak.getal(veld.hoogste, decimalen: 0)]
                    throw AppFout(veld.heel ? t("{veld}: typ een heel getal van 0 tot {max}.", grenzen) : t("{veld}: typ een getal van 0 tot {max}.", grenzen))
                }
                waarde = .getal(Portie.rond1(n)); ietsIngevuld = true
            }
            data[veld.sleutel] = waarde
            if let alias = veld.alias, data.heeft(alias) { data[alias] = waarde }
        }
        guard ietsIngevuld else { throw AppFout(t("Vul minstens één voedingsdoel in.")) }
        return data
    }

    private func bewaar() async {
        guard !bezig, let wie = sessie.tokens?.userId else { return }
        let data: JSON
        do { data = try nieuweData() } catch { status = .init(tekst: error.localizedDescription, soort: .fout); return }
        bezig = true; status = .init(tekst: t("Doelen bewaren…"), soort: .info)
        defer { bezig = false }
        do {
            _ = try await Rest(sessie: sessie).voegToe("targets", ["user_id": .tekst(wie), "valid_from": .tekst(Opmaak.iso(Date())), "data": data])
            await model.laadDoelen(sessie)
            await model.laad(sessie)
            model.meld(t("Je doelen staan erin. Je coach ziet ze ook."), .ok)
            sluit()
        } catch {
            let f = error as? AppFout
            status = .init(tekst: f?.status == nil || f?.status == 401 || f?.status == 403 ? error.localizedDescription : t("Je doelen bewaren lukte niet. Probeer het opnieuw."), soort: .fout)
        }
    }
}
