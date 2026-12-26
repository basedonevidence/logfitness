// Gezondheidsgegevens: de koppeling met Apple Gezondheid (HealthKit) aan- of uitzetten, zien wat er laatst gelezen is en
// nu bijwerken. Onderaan staat waar de gegevens heen gaan: naar de server van MDK, en met het MDK'tje aan ook een deel
// ervan naar de AI-dienst (`checkinDay` in lib/server/kompas-facts.mjs: stappen, slaap en gewicht, niet de hartslag).
import SwiftUI

struct GezondheidScherm: View {
    @EnvironmentObject private var sessie: Sessie
    @ObservedObject private var koppeling = GezondheidKoppeling.gedeeld

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                PaginaKop(titel: t("Gezondheidsgegevens"), maat: 46)
                Text(t("De app leest je stappen, slaap, gewicht, rusthartslag en hartslagvariatie uit Apple Gezondheid en zet ze in je Dagboek. Zo hoef je ze niet zelf in te vullen. De app schrijft niets in Apple Gezondheid."))
                    .font(.tekst(16)).foregroundStyle(Kleur.dim).fixedSize(horizontal: false, vertical: true)

                schakelaar
                if koppeling.aan {
                    standBlok
                    syncBlok
                }
                regelBlok
                ouraBlok
                Text(t("Je gezondheidsgegevens gaan naar de server van MDK. Jij en je coach zien ze in je Dagboek. Zet je het MDK’tje aan, dan gaan je stappen, slaap en gewicht ook naar Anthropic, in de VS."))
                    .font(.tekst(15)).foregroundStyle(Kleur.dim).fixedSize(horizontal: false, vertical: true)
            }
            .padding(.horizontal, 20).padding(.top, 8).padding(.bottom, 32)
        }
        .pagina()
        .task { await koppeling.leesStand(sessie) }
    }

    private var schakelaar: some View {
        VStack(alignment: .leading, spacing: 10) {
            Toggle(isOn: Binding(get: { koppeling.aan }, set: { nieuw in Task { await koppeling.zet(aan: nieuw, sessie) } })) {
                Text(t("Apple Gezondheid koppelen")).font(.tekst(17, .semibold)).foregroundStyle(Kleur.tekst)
            }
            .tint(Kleur.accent).frame(minHeight: 44).disabled(!koppeling.beschikbaar || koppeling.bezig)
            if !koppeling.beschikbaar {
                Text(t("Apple Gezondheid is op dit toestel niet beschikbaar.")).font(.tekst(15)).foregroundStyle(Kleur.dim)
            } else if koppeling.aan {
                Text(t("Je kiest zelf wat de app mag lezen. Aanpassen kan in de app Gezondheid van je iPhone: je profiel, Apps, MDK Loggen."))
                    .font(.tekst(15)).foregroundStyle(Kleur.dim).fixedSize(horizontal: false, vertical: true)
            } else {
                Text(t("Je iPhone vraagt je daarna welke gegevens de app mag lezen."))
                    .font(.tekst(15)).foregroundStyle(Kleur.dim).fixedSize(horizontal: false, vertical: true)
            }
            if !koppeling.aan { FoutRegel(tekst: koppeling.fout) }
        }
        .padding(16).frame(maxWidth: .infinity, alignment: .leading).kaart()
    }

    private var standBlok: some View {
        VStack(alignment: .leading, spacing: 0) {
            Eyebrow(tekst: t("Laatst gelezen")).padding(.bottom, 6)
            ForEach(GezondheidSoort.allCases) { soort in
                let rij = koppeling.stand[soort]
                HStack(alignment: .firstTextBaseline, spacing: 10) {
                    Text(soort.label).font(.tekst(16)).foregroundStyle(Kleur.tekst)
                    Spacer(minLength: 8)
                    VStack(alignment: .trailing, spacing: 2) {
                        Text(rij?.waarde ?? t("Geen gegevens")).font(.tekst(16, .semibold)).foregroundStyle(rij == nil ? Kleur.dim : Kleur.tekst)
                        if let rij { Text(Opmaak.dagNaam(rij.datum)).font(.tekst(14)).foregroundStyle(Kleur.dim) }
                    }
                }
                .frame(minHeight: 44).accessibilityElement(children: .combine)
                if soort != GezondheidSoort.allCases.last { Rectangle().fill(Kleur.lijn).frame(height: 1) }
            }
            if koppeling.gelezen && koppeling.stand.isEmpty {
                Text(t("De app vindt geen gegevens van de laatste {n} dagen. Kijk in de app Gezondheid na of ze mag lezen: je profiel, Apps, MDK Loggen.", ["n": GezondheidKoppeling.maxDagen]))
                    .font(.tekst(15)).foregroundStyle(Kleur.dim).fixedSize(horizontal: false, vertical: true).padding(.top, 10)
            }
        }
        .padding(16).frame(maxWidth: .infinity, alignment: .leading).kaart()
    }

    private var syncBlok: some View {
        VStack(alignment: .leading, spacing: 10) {
            Button { Task { await koppeling.syncNu(sessie) } } label: {
                if koppeling.bezig { ProgressView().tint(Kleur.opGeel) } else { Text(t("Nu bijwerken")) }
            }
            .buttonStyle(HoofdKnop()).disabled(koppeling.bezig)
            .accessibilityLabel(koppeling.bezig ? t("Bezig…") : t("Nu bijwerken"))
            FoutRegel(tekst: koppeling.fout)
            Text(laatstTekst).font(.tekst(15)).foregroundStyle(Kleur.dim).fixedSize(horizontal: false, vertical: true)
            if let uit = koppeling.uitkomst, koppeling.laatst != nil {
                Text(uitkomstTekst(bewaard: uit.bewaard, overgeslagen: uit.overgeslagen))
                    .font(.tekst(15)).foregroundStyle(Kleur.dim).fixedSize(horizontal: false, vertical: true)
            }
            Text(t("Dit gebeurt vanzelf als je de app opent, hoogstens één keer per kwartier, tot {n} dagen terug.", ["n": GezondheidKoppeling.maxDagen]))
                .font(.tekst(15)).foregroundStyle(Kleur.dim).fixedSize(horizontal: false, vertical: true)
        }
    }

    // De regel wie wint, zoals in assets/services/gezondheid-regels.js.
    private var regelBlok: some View {
        VStack(alignment: .leading, spacing: 8) {
            Kop(tekst: t("Wat jij invult, blijft staan"), maat: 26)
            regel(t("Een leeg vak in je Dagboek wordt gevuld."))
            regel(t("Een cijfer van je iPhone wordt bijgewerkt. Zo lopen je stappen de hele dag mee."))
            regel(t("Wat jij of je coach zelf invulde of aanpaste, verandert niet."))
        }
        .padding(16).frame(maxWidth: .infinity, alignment: .leading).kaart()
    }

    private var ouraBlok: some View {
        VStack(alignment: .leading, spacing: 8) {
            Kop(tekst: t("Oura, Garmin en weegschalen"), maat: 26)
            Text(t("Alles wat in Apple Gezondheid staat, komt mee. Ook van een Apple Watch, een Garmin of een slimme weegschaal."))
                .font(.tekst(16)).foregroundStyle(Kleur.tekst).fixedSize(horizontal: false, vertical: true)
            // "Apple Health" is hier de naam van het menu in de Oura-app zelf.
            Text(t("Heb je een Oura-ring, zet het delen dan aan in de Oura-app: Instellingen, Apple Health."))
                .font(.tekst(16)).foregroundStyle(Kleur.dim).fixedSize(horizontal: false, vertical: true)
        }
        .padding(16).frame(maxWidth: .infinity, alignment: .leading).kaart()
    }

    private func regel(_ tekst: String) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 10) {
            Circle().fill(Kleur.accent).frame(width: 6, height: 6).alignmentGuide(.firstTextBaseline) { $0[.bottom] + 4 }.accessibilityHidden(true)
            Text(tekst).font(.tekst(16)).foregroundStyle(Kleur.tekst).fixedSize(horizontal: false, vertical: true)
        }
    }

    private func uitkomstTekst(bewaard: Int, overgeslagen: Int) -> String {
        let eerst = bewaard == 0 ? t("Er was niets nieuws.") : meervoud(bewaard, "{n} cijfer bijgewerkt.", "{n} cijfers bijgewerkt.")
        return overgeslagen == 0 ? eerst : eerst + " " + meervoud(overgeslagen, "{n} cijfer bleef staan, omdat je het zelf invulde.", "{n} cijfers bleven staan, omdat je ze zelf invulde.")
    }

    private var laatstTekst: String {
        guard let laatst = koppeling.laatst else { return t("Nog niet bijgewerkt.") }
        let f = DateFormatter()
        f.locale = Opmaak.locale; f.timeZone = TimeZone(identifier: "Europe/Brussels"); f.dateFormat = "HH:mm"
        return t("Laatst bijgewerkt {dag} om {uur}.", ["dag": Opmaak.datumInZin(Opmaak.iso(laatst)), "uur": f.string(from: laatst)])
    }
}
