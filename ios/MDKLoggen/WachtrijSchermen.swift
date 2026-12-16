// Wat de klant van de wachtrij ziet, met de teksten van de web-app:
//   - `WachtrijLijst()`: het blok "Wacht op bevestiging" van de pagina Meer (assets/features/client/more.js).
//   - `WachtrijMelding()`: de regel op het beginscherm (assets/features/client/wachtrij.js, `toonWachtrij`).
// Beide verdwijnen als er niets wacht, en koppelen de wachtrij zelf aan de sessie (dat verstuurt wat wacht).
import SwiftUI

/// Het blok "Wacht op bevestiging" voor op de pagina Meer.
struct WachtrijLijst: View {
    @EnvironmentObject private var sessie: Sessie
    @ObservedObject private var wachtrij = Wachtrij.gedeeld
    @State private var bezigMet: Set<String> = []
    @State private var weg: WachtrijItem?
    @State private var melding: (tekst: String, fout: Bool)?

    var body: some View {
        Group {
            if !wachtrij.items.isEmpty || melding != nil {
                VStack(alignment: .leading, spacing: 0) {
                    if !wachtrij.items.isEmpty {
                        Text("WACHT OP BEVESTIGING").font(.kop(26)).foregroundStyle(Kleur.tekst)
                            .frame(maxWidth: .infinity, alignment: .leading).accessibilityAddTraits(.isHeader)
                        Text("Deze registraties zijn lokaal bewaard. Probeer opnieuw zodra je verbinding hebt.")
                            .font(.tekst(14)).foregroundStyle(Kleur.dim).fixedSize(horizontal: false, vertical: true).padding(.top, 6)
                        ForEach(wachtrij.items) { item in rij(item) }
                    }
                    if let melding {
                        Text(melding.tekst).font(.tekst(14)).foregroundStyle(melding.fout ? Color(hex: 0xffb8ad) : Color(hex: 0xb5daba))
                            .fixedSize(horizontal: false, vertical: true).padding(.top, 14)
                            .accessibilityLabel(melding.fout ? "Fout: \(melding.tekst)" : melding.tekst)
                    }
                }
                .padding(.top, 8).padding(.bottom, 20)
            }
        }
        .task { wachtrij.koppel(sessie) }
        .confirmationDialog("Deze registratie verwijderen?", isPresented: Binding(get: { weg != nil }, set: { if !$0 { weg = nil } }), titleVisibility: .visible, presenting: weg) { item in
            Button("Verwijderen", role: .destructive) { wachtrij.gooiWeg(item); weg = nil }
            Button("Annuleren", role: .cancel) { weg = nil }
        } message: { _ in
            Text("Ze staat alleen op dit toestel en is daarna weg.")
        }
    }

    private func rij(_ item: WachtrijItem) -> some View {
        let bezig = bezigMet.contains(item.id) || wachtrij.bezig
        return VStack(alignment: .leading, spacing: 12) {
            VStack(alignment: .leading, spacing: 5) {
                Text("\(item.soort) · \(item.dag)").font(.tekst(15, .semibold)).foregroundStyle(Kleur.tekst)
                Text(item.detail).font(.tekst(13)).foregroundStyle(Kleur.dim).fixedSize(horizontal: false, vertical: true)
                Text("Wacht op bevestiging").font(.tekst(12)).foregroundStyle(Kleur.dim)
                if let fout = item.laatsteFout, !fout.isEmpty {
                    Text(fout).font(.tekst(13)).foregroundStyle(Kleur.fout).fixedSize(horizontal: false, vertical: true)
                        .accessibilityLabel("Fout: \(fout)")
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .accessibilityElement(children: .combine)
            HStack(spacing: 10) {
                Button(bezig ? "Bezig..." : "Opnieuw versturen") { Task { await opnieuw(item) } }
                    .buttonStyle(WachtrijKnop())
                    .disabled(bezig)
                    .accessibilityLabel("Opnieuw versturen: \(item.soort) van \(item.dag)")
                Button("Verwijderen") { weg = item }
                    .buttonStyle(WachtrijKnop(gevaar: true))
                    .disabled(bezig)
                    .accessibilityLabel("Verwijderen: \(item.soort) van \(item.dag)")
            }
        }
        .padding(.vertical, 22)
        .overlay(alignment: .bottom) { Rectangle().fill(Kleur.lijn).frame(height: 1) }
    }

    private func opnieuw(_ item: WachtrijItem) async {
        bezigMet.insert(item.id)
        defer { bezigMet.remove(item.id) }
        do {
            try await wachtrij.opnieuw(item)
            toon("Registratie bevestigd en opgeslagen.", fout: false)
        } catch {
            toon(error.localizedDescription, fout: true)
        }
    }

    private func toon(_ tekst: String, fout: Bool) {
        melding = (tekst, fout)
        UIAccessibility.post(notification: .announcement, argument: tekst)
        Task {
            try? await Task.sleep(nanoseconds: 4_000_000_000)
            if melding?.tekst == tekst { melding = nil }
        }
    }
}

/// De regel op het beginscherm: "1 registratie wacht op verbinding." met een knop om opnieuw te versturen.
struct WachtrijMelding: View {
    @EnvironmentObject private var sessie: Sessie
    @ObservedObject private var wachtrij = Wachtrij.gedeeld
    /// Alleen één soort tellen (bv. "nutrition_logs" op Voeding); nil telt alles.
    var tabel: String? = nil

    private var aantal: Int { wachtrij.items.filter { tabel == nil || $0.tabel == tabel }.count }

    var body: some View {
        Group {
            if aantal > 0 {
                VStack(alignment: .leading, spacing: 10) {
                    Text(Wachtrij.aantalTekst(aantal)).font(.tekst(15)).foregroundStyle(Kleur.dim)
                        .fixedSize(horizontal: false, vertical: true)
                    Button(wachtrij.bezig ? "Bezig..." : "Opnieuw versturen") { wachtrij.verstuur() }
                        .buttonStyle(WachtrijKnop())
                        .disabled(wachtrij.bezig)
                }
                .padding(.vertical, 12).padding(.horizontal, 14)
                .frame(maxWidth: .infinity, alignment: .leading)
                .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).stroke(Kleur.lijn, lineWidth: 1))
                .accessibilityElement(children: .contain)
            }
        }
        .task { wachtrij.koppel(sessie) }
    }
}

/// De stille knop (`.knop--stil`): doorzichtig met een rand.
struct WachtrijKnop: ButtonStyle {
    var gevaar = false
    @Environment(\.isEnabled) private var actief

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.tekst(15, .semibold)).multilineTextAlignment(.center).lineLimit(2).minimumScaleFactor(0.8)
            .foregroundStyle(gevaar ? Color(hex: 0xff6b6b) : Kleur.tekst)
            .padding(.horizontal, 14).frame(minHeight: 44)
            .background(Color.white.opacity(configuration.isPressed ? 0.06 : 0))
            .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).stroke(gevaar ? Color(hex: 0xff6b6b, alpha: 0.45) : Kleur.lijn, lineWidth: 1))
            .opacity(actief ? 1 : 0.5)
            .contentShape(Rectangle())
    }
}
