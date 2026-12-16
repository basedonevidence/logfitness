// Alle standen en animaties van het MDK'tje onder elkaar, om ze in de simulator na te kijken. Alleen in DEBUG.
// Bovenaan staat één groot figuur met een speler: een tik op "Speel" speelt die animatie daar af (met de overgang
// ernaartoe en terug); bij een basisstand blijft hij erin staan. Elke rij toont de stand zelf, in zijn lus.
#if DEBUG
import SwiftUI

struct MDKtjeGalerij: View {
    @State private var feestSleutel = ""
    @State private var stil = false
    @State private var speler = MDKtjeSpeler(feest: .geen, onthoudt: false)
    @State private var laatste = "rust"

    private var feest: MDKtjeFeestdag? { feestSleutel.isEmpty ? nil : MDKtjeFeestdagen.feestdag(feestSleutel, datum: "2026-12-25") }
    private var groepen: [(String, [MDKtjeStand])] {
        let alle = MDKtjeStand.allCases
        let tussen = alle.filter { $0.rawValue.hasPrefix("tussen-") }, feesten = alle.filter { $0.rawValue.hasPrefix("feest-") }
        let basis = MDKtjeStanden.basisStanden
        let rest = alle.filter { !tussen.contains($0) && !feesten.contains($0) && !basis.contains($0) }
        return [("Basisstanden (\(basis.count))", basis), ("Animaties per scenario (\(rest.count))", rest), ("Tussendoortjes (\(tussen.count))", tussen), ("Feestdagen (\(feesten.count))", feesten)]
    }

    var body: some View {
        VStack(spacing: 0) {
            VStack(spacing: 10) {
                MDKtjeFiguur(grootte: 104, speler: speler).padding(.top, 56).padding(.bottom, 24)
                Text(laatste).font(.tekst(14, .semibold)).foregroundStyle(Kleur.tekst)
                HStack(spacing: 12) {
                    Picker("Feestdag", selection: $feestSleutel) {
                        Text("Geen feestdag").tag("")
                        ForEach(MDKtjeFeestdagen.sleutels, id: \.self) { Text($0).tag($0) }
                    }
                    .tint(Kleur.accent)
                    Toggle("Minder beweging", isOn: $stil).font(.tekst(13)).foregroundStyle(Kleur.dim).tint(Kleur.accent)
                }
                HStack(spacing: 8) {
                    ForEach(["record", "workout", "groet", "antwoord", "voorstel", "toegepast", "storing"], id: \.self) { naam in
                        Button(naam) { speel(MDKtjeStand(rawValue: naam) ?? .rust) }.font(.tekst(11)).foregroundStyle(Kleur.accent).frame(minHeight: 44)
                    }
                }
            }
            .padding(.horizontal, 16).padding(.bottom, 8)
            .frame(maxWidth: .infinity).background(Kleur.kaart)

            List {
                ForEach(groepen, id: \.0) { titel, standen in
                    Section(titel) {
                        ForEach(standen) { stand in
                            HStack(spacing: 14) {
                                MDKtjeStandBeeld(grootte: 56, stand: stand, draagt: feest?.draagt).padding(.vertical, 22).padding(.horizontal, 12)
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(stand.rawValue).font(.tekst(15, .semibold)).foregroundStyle(Kleur.tekst)
                                    Text(MDKtjeStanden.gegevens(stand).blijvend == true ? "basis" : "\(Int(MDKtjeStanden.duur(stand))) ms").font(.tekst(12)).foregroundStyle(Kleur.dim)
                                }
                                Spacer()
                                Button("Speel") { speel(stand) }
                                    .font(.tekst(14, .semibold)).foregroundStyle(Color(hex: 0x0f0f0f))
                                    .padding(.horizontal, 14).frame(minHeight: 44).background(Kleur.accent, in: Capsule())
                                    .buttonStyle(.borderless)
                            }
                            .listRowBackground(Kleur.bg)
                        }
                    }
                }
            }
            .listStyle(.plain).scrollContentBackground(.hidden)
        }
        .background(Kleur.bg)
        .onChange(of: feestSleutel) { speler = MDKtjeSpeler(feest: feest.map { .dag($0) } ?? .geen, stil: stil, onthoudt: false); laatste = "rust" }
        .onChange(of: stil) { speler.zetStil(stil) }
    }

    /// Een basisstand wordt de basis; een animatie speelt één keer en keert terug naar de rust.
    private func speel(_ stand: MDKtjeStand) {
        laatste = stand.rawValue
        if MDKtjeStanden.isBasis(stand) { speler.zetBasis(stand) } else { speler.speel(stand, basis: .rust) }
    }
}

#Preview { MDKtjeGalerij() }
#endif
