// Progressie, Voeding (nrs. 16 en 26, bijgestuurd door Max op 23/12/2026): kies een periode, tik op een tegel en je ziet
// die waarde als staven, met je doel als stippellijn. Daaronder je macro's als vier lijnen, elk in haar eigen kleur. Een dag
// boven je caloriedoel is roze, dezelfde kleur als de ring bij Voeding. Een dag zonder log telt niet mee, en vandaag ook
// niet: die dag is nog niet om.
import SwiftUI

/// Wat je van je eten kan volgen. Elke waarde heeft overal dezelfde kleur: in de tegel, de staven en de lijnen.
enum PStof: String, CaseIterable, Identifiable {
    case kcal, eiwit, kh, vet, vezels
    var id: String { rawValue }
    static let macros: [PStof] = [.eiwit, .kh, .vet, .vezels]
    var naam: String {
        switch self { case .kcal: return t("Calorieën"); case .eiwit: return t("Eiwit"); case .kh: return t("Koolhydraten"); case .vet: return t("Vet"); case .vezels: return t("Vezels") }
    }
    var eenheid: String { self == .kcal ? "kcal" : "g" }
    var kleur: Color {
        switch self { case .kcal: return Kleur.accent; case .eiwit: return Color(hex: 0x3a8df0); case .kh: return Color(hex: 0xec6c2a); case .vet: return Color(hex: 0xc56be0); case .vezels: return Color(hex: 0x00a888) }
    }
    func van(_ m: PMacros) -> Double {
        switch self { case .kcal: return m.kcal; case .eiwit: return m.eiwit; case .kh: return m.kh; case .vet: return m.vet; case .vezels: return m.vezels }
    }
    func tekst(_ waarde: Double) -> String { "\(ProgressieTekst.heel(waarde)) \(eenheid)" }
}

struct ProgressieVoedingScherm: View {
    @EnvironmentObject private var navigatie: Navigatie
    @ObservedObject var bron: ProgressieBron
    /// 30 of 90 dagen; 0 is alles wat je ooit logde.
    @State private var dagen = 90
    @State private var stof = PStof.kcal

    var body: some View {
        ProgressieVel(titel: t("Voeding"), bron: bron) {
            ProgressieLader(bron, haal: haal) { rijen, ooit, doelen in
                if !ooit {
                    ProgressieLeeg(zin: t("Log je eerste maaltijd, dan zie je hier wat je gemiddeld eet."), knop: t("Naar je voeding")) { navigatie.ga(.voeding) }
                } else {
                    ProgressieKeuzes(opties: [30, 90, 0].map { ($0, ProgressieTekst.periode($0)) }, keuze: dagen, label: t("Periode")) { dagen = $0 }.padding(.top, 10)
                    if dagen > 0 { inhoud(rijen, dagen, doelen) }
                    else { ProgressieLader(bron, haal: { try await bron.voeding(heel: true) }) { heel in inhoud(heel, PRekenen.voedingDagen(heel, vandaag: bron.vandaag), doelen) } }
                }
                if bron.lid { ProgressieKompas(deel: .voeding) { ProgressieVoedingData(rijen: rijen, doel: doelen?.voeding ?? PMacros(), vandaag: bron.vandaag) } }
            }
        }
    }

    /// Staat er niets in de laatste 90 dagen, dan kijkt de app of er vroeger wel iets staat.
    private func haal() async throws -> (rijen: [JSON], ooit: Bool, doelen: ProgressieDoelen?) {
        let rijen = try await bron.voeding(), doelen = try? await bron.doelen()
        if PRekenen.voedingDagen(rijen, vandaag: bron.vandaag) > 0 { return (rijen, true, doelen) }
        return (rijen, PRekenen.voedingDagen(try await bron.voeding(heel: true), vandaag: bron.vandaag) > 0, doelen)
    }

    @ViewBuilder private func inhoud(_ rijen: [JSON], _ dagen: Int, _ doelen: ProgressieDoelen?) -> some View {
        if dagen > 0, let g = PRekenen.voedingGemiddeld(rijen, vandaag: bron.vandaag, dagen: dagen) {
            let staven = PRekenen.voedingStaven(rijen, vandaag: bron.vandaag, dagen: dagen), stap = PRekenen.voedingStap(dagen), doel = doelen?.voeding ?? PMacros()
            staafdeel(staven, stap, g, doel, onderhoud: stof == .kcal ? doelen?.onderhoud : nil)
            tegels(g, doel).padding(.top, 14)
            lijndeel(staven, stap)
        } else { ProgressieStil(tekst: t("Geen eten gelogd in deze periode.")) }
    }

    private func kop(_ naam: String, _ stap: PStap) -> String {
        switch stap {
        case .dag: return t("{naam} per dag", ["naam": naam])
        case .week: return t("{naam} per dag, week per week", ["naam": naam])
        case .maand: return t("{naam} per dag, maand per maand", ["naam": naam])
        }
    }
    /// De dag, de week of de maand van een staaf, zoals ze in het vakje staat.
    private func wanneer(_ s: PVoedingStaaf, _ stap: PStap) -> String {
        switch stap {
        case .dag: return s.nu ? t("vandaag") : ProgressieTekst.kort(s.start)
        case .week: return ProgressieTekst.week(s.start, nu: s.nu)
        case .maand: return PDag.maand(s.start, vandaag: bron.vandaag)
        }
    }
    private func grens(_ s: PVoedingStaaf, _ stap: PStap) -> String { stap == .maand ? PDag.maand(s.start, vandaag: bron.vandaag) : ProgressieTekst.datum(s.start) }
    private func nu(_ stap: PStap) -> String { stap == .dag ? t("vandaag") : stap == .week ? t("deze week") : t("deze maand") }

    @ViewBuilder private func staafdeel(_ staven: [PVoedingStaaf], _ stap: PStap, _ g: PMacros, _ doel: PMacros, onderhoud: Double?) -> some View {
        if let eerste = staven.first {
            let streef = stof.van(doel), titel = kop(stof.naam, stap)
            ProgressieKopje(titel)
            // Enkel bij calorieën krijgt boven je doel een andere kleur: meer eiwit of vezels is geen teveel.
            ProgressieStaven(staven: staven.map { s in
                                 let w = stof.van(s.macros)
                                 return .init(waarde: w, nu: s.nu, boven: stof == .kcal && streef > 0 && w > streef, lees: s.gelogd ? stof.tekst(w) : s.nogNiet ? t("vandaag telt nog niet mee") : t("niets gelogd"), bij: wanneer(s, stap))
                             },
                             lijnen: (streef > 0 ? [.init(waarde: streef)] : []) + (onderhoud.map { [.init(waarde: $0, onderhoud: true)] } ?? []),
                             label: [titel, t("gemiddeld {n}", ["n": stof.tekst(stof.van(g))]), streef > 0 ? t("doel {doel}", ["doel": stof.tekst(streef)]) : ""].filter { !$0.isEmpty }.joined(separator: ", "),
                             links: grens(eerste, stap), rechts: nu(stap), kleur: stof.kleur)
            // Je onderhoud staat nergens anders op deze pagina; je doel wel, in de tegel.
            if let onderhoud { ProgressieLegende(onderhoud: t("onderhoud {kcal} kcal", ["kcal": ProgressieTekst.heel(onderhoud)])) }
        }
    }

    /// Je calorieën over de volle breedte, daaronder je vier macro's. De gekozen tegel bepaalt de staven en licht haar lijn op.
    private func tegels(_ g: PMacros, _ doel: PMacros) -> some View {
        VStack(spacing: 8) {
            tegel(.kcal, g, doel)
            ProgressieTegels { ForEach(PStof.macros) { tegel($0, g, doel) } }
        }
    }
    private func tegel(_ s: PStof, _ g: PMacros, _ doel: PMacros) -> some View {
        ProgressieTegel(naam: s.naam, waarde: s.tekst(s.van(g)), zin: s.van(doel) > 0 ? t("doel {doel}", ["doel": ProgressieTekst.heel(s.van(doel))]) : "", kleur: s.kleur, gekozen: stof == s) {
            stof = stof == s ? .kcal : s
        }
    }

    @ViewBuilder private func lijndeel(_ staven: [PVoedingStaaf], _ stap: PStap) -> some View {
        let reeksen = PStof.macros.map { s in ProgressieLijnen.Reeks(id: s.id, naam: s.naam, kleur: s.kleur, waarden: staven.map { $0.gelogd ? s.van($0.macros) : nil }) }
        if let eerste = staven.first, staven.filter(\.gelogd).count > 1, reeksen.contains(where: { $0.waarden.contains { ($0 ?? 0) > 0 } }) {
            ProgressieKopje(t("Je macro’s"))
            ProgressieLijnen(reeksen: reeksen, bij: staven.map { wanneer($0, stap) }, eenheid: "g", label: t("Je macro’s: eiwit, koolhydraten, vet en vezels in gram per dag"),
                             links: grens(eerste, stap), rechts: nu(stap), uitgelicht: stof == .kcal ? nil : stof.id) { "\(ProgressieTekst.heel($0)) g" }
        }
    }
}
