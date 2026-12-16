// Gezondheid: de koppeling met Apple Health aan- of uitzetten, zien wat er laatst gelezen is en nu synchroniseren.
import SwiftUI

struct GezondheidScherm: View {
    @EnvironmentObject private var sessie: Sessie
    @ObservedObject private var koppeling = GezondheidKoppeling.gedeeld

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                PaginaKop(titel: "Gezondheid", terug: "Meer")
                Text("De app kan je stappen, slaap, gewicht, rusthartslag en HRV uit Apple Health lezen en zet ze in je dagboek. Zo hoef je ze niet meer zelf in te vullen. De app leest alleen: hij schrijft niets in Apple Health.")
                    .font(.tekst(16)).foregroundStyle(Kleur.dim).fixedSize(horizontal: false, vertical: true)

                schakelaar
                if koppeling.aan {
                    standBlok
                    syncBlok
                }
                regelBlok
                ouraBlok
                Text("Je gezondheidsgegevens gaan alleen naar de server van MDK Loggen, nergens anders heen. Jij en je coach zien ze in je dagboek.")
                    .font(.tekst(14)).foregroundStyle(Kleur.dim).fixedSize(horizontal: false, vertical: true)
            }
            .padding(20)
        }
        .pagina()
        .task { await koppeling.leesStand(sessie) }
    }

    private var schakelaar: some View {
        VStack(alignment: .leading, spacing: 10) {
            Toggle(isOn: Binding(get: { koppeling.aan }, set: { nieuw in Task { await koppeling.zet(aan: nieuw, sessie) } })) {
                Text("Apple Health koppelen").font(.tekst(17, .semibold)).foregroundStyle(Kleur.tekst)
            }
            .tint(Kleur.accent).frame(minHeight: 44).disabled(!koppeling.beschikbaar || koppeling.bezig)
            if !koppeling.beschikbaar {
                Text("Apple Health is op dit toestel niet beschikbaar.").font(.tekst(15)).foregroundStyle(Kleur.dim)
            } else if koppeling.aan {
                Text("Je kiest zelf wat de app mag lezen. Aanpassen kan in de app Gezondheid van je iPhone: je profiel, Apps, MDK Loggen.")
                    .font(.tekst(15)).foregroundStyle(Kleur.dim).fixedSize(horizontal: false, vertical: true)
            } else {
                Text("Je iPhone vraagt je daarna welke gegevens de app mag lezen.")
                    .font(.tekst(15)).foregroundStyle(Kleur.dim).fixedSize(horizontal: false, vertical: true)
            }
            if !koppeling.aan { FoutRegel(tekst: koppeling.fout) }
        }
        .padding(16).frame(maxWidth: .infinity, alignment: .leading).kaart()
    }

    private var standBlok: some View {
        VStack(alignment: .leading, spacing: 0) {
            Eyebrow(tekst: "Laatst gelezen").padding(.bottom, 6)
            ForEach(GezondheidSoort.allCases) { soort in
                let rij = koppeling.stand[soort]
                HStack(alignment: .firstTextBaseline, spacing: 10) {
                    Text(soort.label).font(.tekst(16)).foregroundStyle(Kleur.tekst)
                    Spacer(minLength: 8)
                    VStack(alignment: .trailing, spacing: 2) {
                        Text(rij?.waarde ?? "Geen gegevens").font(.tekst(16, .semibold)).foregroundStyle(rij == nil ? Kleur.dim : Kleur.tekst)
                        if let rij { Text(dagTekst(rij.datum)).font(.tekst(13)).foregroundStyle(Kleur.dim) }
                    }
                }
                .frame(minHeight: 44).accessibilityElement(children: .combine)
                if soort != GezondheidSoort.allCases.last { Rectangle().fill(Kleur.lijn).frame(height: 1) }
            }
            if koppeling.gelezen && koppeling.stand.isEmpty {
                Text("De app vindt geen gegevens van de laatste \(GezondheidKoppeling.maxDagen) dagen. Kijk in de app Gezondheid na of MDK Loggen mag lezen: je profiel, Apps, MDK Loggen.")
                    .font(.tekst(15)).foregroundStyle(Kleur.dim).fixedSize(horizontal: false, vertical: true).padding(.top, 10)
            }
        }
        .padding(16).frame(maxWidth: .infinity, alignment: .leading).kaart()
    }

    private var syncBlok: some View {
        VStack(alignment: .leading, spacing: 10) {
            Button { Task { await koppeling.syncNu(sessie) } } label: {
                if koppeling.bezig { ProgressView().tint(Color(hex: 0x0f0f0f)) } else { Text("NU SYNCHRONISEREN") }
            }
            .buttonStyle(HoofdKnop()).disabled(koppeling.bezig)
            .accessibilityLabel(koppeling.bezig ? "Bezig met synchroniseren" : "Nu synchroniseren")
            FoutRegel(tekst: koppeling.fout)
            Text(laatstTekst).font(.tekst(15)).foregroundStyle(Kleur.dim).fixedSize(horizontal: false, vertical: true)
            if let uit = koppeling.uitkomst, koppeling.laatst != nil {
                Text("\(waarden(uit.bewaard)) bewaard, \(uit.overgeslagen) overgeslagen omdat je ze zelf invulde, \(uit.ongewijzigd) ongewijzigd.")
                    .font(.tekst(15)).foregroundStyle(Kleur.dim).fixedSize(horizontal: false, vertical: true)
            }
            Text("De app synchroniseert vanzelf wanneer je hem opent, hoogstens één keer per kwartier, en gaat \(GezondheidKoppeling.maxDagen) dagen terug.")
                .font(.tekst(14)).foregroundStyle(Kleur.dim).fixedSize(horizontal: false, vertical: true)
        }
    }

    // De regel wie wint, zoals in assets/services/gezondheid-regels.js.
    private var regelBlok: some View {
        VStack(alignment: .leading, spacing: 8) {
            Kop(tekst: "Wie wint", maat: 24)
            regel("Een leeg veld wordt gevuld.")
            regel("Een veld dat je toestel zelf vulde en dat sindsdien niet met de hand is aangepast, wordt ververst. Stappen lopen zo de hele dag mee.")
            regel("Een veld dat jij of je coach met de hand invulde of aanpaste, blijft staan.")
        }
        .padding(16).frame(maxWidth: .infinity, alignment: .leading).kaart()
    }

    private var ouraBlok: some View {
        VStack(alignment: .leading, spacing: 8) {
            Kop(tekst: "Oura-ring", maat: 24)
            Text("De Oura-app kan zijn gegevens in Apple Health zetten. Open de Oura-app, ga naar Instellingen en dan Apple Health, en zet het delen aan. Daarna komen je slaap, rusthartslag en HRV van de ring vanzelf mee.")
                .font(.tekst(16)).foregroundStyle(Kleur.tekst).fixedSize(horizontal: false, vertical: true)
            Text("Dat geldt ook voor een Apple Watch, een Garmin of een slimme weegschaal: alles wat in Apple Health staat, komt mee. Een rechtstreekse koppeling met Oura volgt later.")
                .font(.tekst(15)).foregroundStyle(Kleur.dim).fixedSize(horizontal: false, vertical: true)
        }
        .padding(16).frame(maxWidth: .infinity, alignment: .leading).kaart()
    }

    private func regel(_ tekst: String) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 10) {
            Circle().fill(Kleur.accent).frame(width: 6, height: 6).alignmentGuide(.firstTextBaseline) { $0[.bottom] + 4 }.accessibilityHidden(true)
            Text(tekst).font(.tekst(16)).foregroundStyle(Kleur.tekst).fixedSize(horizontal: false, vertical: true)
        }
    }

    private func waarden(_ aantal: Int) -> String { aantal == 1 ? "1 waarde" : "\(aantal) waarden" }

    private var laatstTekst: String {
        guard let laatst = koppeling.laatst else { return "Nog niet gesynchroniseerd." }
        let f = DateFormatter()
        f.locale = Opmaak.locale; f.timeZone = TimeZone(identifier: "Europe/Brussels"); f.dateFormat = "HH:mm"
        return "Laatst gesynchroniseerd: \(dagTekst(Opmaak.iso(laatst)).lowercased()) om \(f.string(from: laatst))."
    }

    private func dagTekst(_ iso: String) -> String {
        if iso == Opmaak.iso(Date()) { return "Vandaag" }
        if iso == Opmaak.iso(Date().addingTimeInterval(-86_400)) { return "Gisteren" }
        return Opmaak.kortDatum(iso)
    }
}
