// "Account en gegevens" (nr. 22), in dezelfde volgorde als op web: eerst wat je hier komt doen (wachtwoord, downloaden,
// verwijderen), dan waarvoor je gegevens dienen, en je eerdere keuzes achter een tik. Daaronder het scherm om een
// wachtwoord te kiezen. De tekst van een toestemming wordt mee bewaard als bewijs van wat de klant las: ze is letterlijk
// die van de web-app.
import SwiftUI
import UIKit

struct AccountScherm: View {
    @EnvironmentObject private var sessie: Sessie
    @EnvironmentObject private var navigatie: Navigatie

    @State private var rijen: [JSON] = []
    @State private var geladen = false
    @State private var laadFout: String?
    @State private var keuzes: [String: String] = [:]
    @State private var bewaren = false
    @State private var wachtOpControle = false
    @State private var bericht: String?
    @State private var berichtFout: String?
    @State private var keuzesOpen = false
    @State private var toonAantal = 20

    @State private var downloaden = false
    @State private var bestand: AccountBestand?
    @State private var wegStap = false
    @State private var wegWoord = ""
    @State private var verwijderen = false
    @State private var gegevensFout: String?
    @FocusState private var woordFocus: Bool

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                PaginaKop(titel: t("Account en gegevens"), maat: 46).padding(.bottom, 14)

                MeerKaart {
                    MeerRij(titel: t("Wachtwoord"), detail: t("Instellen of wijzigen")) { navigatie.open(.wachtwoord) }
                    MeerRij(titel: t("Mijn gegevens downloaden"), detail: downloaden ? t("Bezig…") : t("Alles wat van jou in de app staat, in één bestand"), actie: download)
                        .disabled(downloaden)
                    MeerRij(titel: t("Account verwijderen"), detail: t("Je account en je gegevens in de app"), laatste: true, uitgeklapt: wegStap) {
                        wegStap.toggle(); wegWoord = ""; gegevensFout = nil; woordFocus = wegStap
                    }
                    .disabled(verwijderen)
                    if wegStap { weg }
                }
                if let gegevensFout, !wegStap { MeerFoutVak(tekst: gegevensFout).padding(.top, 12) }

                Text(t("Waarvoor je gegevens dienen")).font(.tekst(20, .bold)).foregroundStyle(Kleur.tekst).fixedSize(horizontal: false, vertical: true)
                    .accessibilityAddTraits(.isHeader).padding(.top, 30)
                Text(t("Je kiest voor elk apart, en je kan je keuze altijd veranderen.")).font(.tekst(15)).foregroundStyle(Kleur.dim)
                    .fixedSize(horizontal: false, vertical: true).padding(.top, 4).padding(.bottom, 14)
                if let laadFout {
                    PaginaFout(tekst: laadFout) { Task { await laad() } }
                } else if !geladen {
                    ProgressView().tint(Kleur.accent).frame(maxWidth: .infinity, minHeight: 80)
                } else {
                    formulier
                    if !rijen.isEmpty { geschiedenis }
                }
            }
            .padding(.horizontal, 20).padding(.top, 8).padding(.bottom, 40)
        }
        .scrollDismissesKeyboard(.interactively)
        .pagina()
        .task { if !geladen { await laad() } }
        .sheet(item: $bestand) { AccountDeelBlad(url: $0.url) }
    }

    // MARK: toestemmingen

    private var formulier: some View {
        let stand = Toestemming.stand(rijen)
        return VStack(alignment: .leading, spacing: 12) {
            ForEach(Toestemming.onderwerpen) { onderwerp in
                VStack(alignment: .leading, spacing: 8) {
                    Text(t(onderwerp.title)).font(.tekst(18, .semibold)).foregroundStyle(Kleur.tekst).fixedSize(horizontal: false, vertical: true)
                    Text(t(onderwerp.text)).font(.tekst(15)).foregroundStyle(Color(hex: 0xd6d6d6)).lineSpacing(4).fixedSize(horizontal: false, vertical: true)
                    Text(nuTekst(stand[onderwerp.key])).font(.tekst(15)).foregroundStyle(Kleur.dim).fixedSize(horizontal: false, vertical: true)
                    VStack(alignment: .leading, spacing: 0) { keuze(onderwerp, "ja", t("Ik geef toestemming")); keuze(onderwerp, "nee", t("Geen toestemming")) }
                }
                .padding(16).frame(maxWidth: .infinity, alignment: .leading).kaart()
                .accessibilityElement(children: .contain).accessibilityLabel(t(onderwerp.title))
            }
            Button(action: bewaar) { Text(bewaren ? t("Bewaren…") : t("Keuzes bewaren")) }
                .buttonStyle(HoofdKnop()).disabled(bewaren || wachtOpControle).opacity(bewaren || wachtOpControle ? 0.6 : 1).padding(.top, 4)
            if let berichtFout {
                MeerFoutVak(tekst: berichtFout)
                if wachtOpControle { Button(t("Opnieuw laden")) { Task { await laad() } }.buttonStyle(MeerStilKnop()) }
            } else if let bericht {
                Text(bericht).font(.tekst(15)).foregroundStyle(Kleur.tekst)
            }
        }
    }

    /// "Nu: toegestaan, sinds 11 december".
    private func nuTekst(_ stand: Toestemming.Stand?) -> String {
        guard let stand else { return "" }
        guard let rij = stand.rij else { return stand.label }
        return t("Nu: {stand}, sinds {datum}", ["stand": stand.label.lowercased(), "datum": Toestemming.dag(rij["created_at"].tekst)])
    }

    private func keuze(_ onderwerp: Toestemming.Onderwerp, _ waarde: String, _ tekst: String) -> some View {
        let gekozen = keuzes[onderwerp.key] == waarde
        return Button { keuzes[onderwerp.key] = waarde } label: {
            HStack(spacing: 10) {
                ZStack {
                    Circle().stroke(gekozen ? Kleur.accent : Color(hex: 0x8d8d8d), lineWidth: 2).frame(width: 22, height: 22)
                    if gekozen { Circle().fill(Kleur.accent).frame(width: 12, height: 12) }
                }
                Text(tekst).font(.tekst(16)).foregroundStyle(Kleur.tekst).multilineTextAlignment(.leading)
            }
            .frame(minHeight: 44).contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(tekst).accessibilityAddTraits(gekozen ? .isSelected : [])
    }

    private func vulKeuzes() {
        let stand = Toestemming.stand(rijen)
        keuzes = [:]
        for onderwerp in Toestemming.onderwerpen { if let waarde = stand[onderwerp.key]?.waarde { keuzes[onderwerp.key] = waarde } }
    }

    private func laad() async {
        laadFout = nil; geladen = false; wachtOpControle = false; berichtFout = nil; bericht = nil
        do {
            rijen = try await Toestemming.lees(sessie)
            vulKeuzes()
            geladen = true
        } catch { laadFout = error.localizedDescription }
    }

    private func bewaar() {
        guard !bewaren else { return }
        bericht = nil; berichtFout = nil
        let eventId = UUID().uuidString.lowercased()
        let data: JSON
        do { data = try Toestemming.keuzes(keuzes, stand: Toestemming.stand(rijen), eventId: eventId) }
        catch { berichtFout = error.localizedDescription; return }
        let gekozen = keuzes
        bewaren = true
        Task {
            defer { bewaren = false }
            do {
                let bewaard = try await Toestemming.bewaar(data, sessie)
                rijen = [bewaard] + rijen
                vulKeuzes()
                bericht = t("Je keuzes zijn bewaard.")
            } catch {
                // Een verloren antwoord is geen bewijs dat het mislukte: eerst de regels opnieuw lezen.
                do {
                    rijen = try await Toestemming.lees(sessie)
                    if rijen.contains(where: { $0["data"]["client_event_id"].tekst == eventId }) {
                        vulKeuzes()
                        bericht = t("Je keuzes zijn bewaard.")
                        return
                    }
                } catch {
                    berichtFout = t("We weten niet of je keuzes bewaard zijn. Kijk of je verbinding hebt en laad ze opnieuw.")
                    wachtOpControle = true
                    return
                }
                keuzes = gekozen
                berichtFout = t("Je keuzes zijn niet bewaard. {fout}", ["fout": error.localizedDescription])
            }
        }
    }

    // MARK: geschiedenis

    /// Alle keuzes, ook die voor de AI-functies. Achter een tik: je hebt ze zelden nodig.
    private var geschiedenis: some View {
        VStack(alignment: .leading, spacing: 0) {
            AccountUitklap(titel: t("Je eerdere keuzes"), open: $keuzesOpen)
            if keuzesOpen {
                ForEach(Array(rijen.prefix(toonAantal).enumerated()), id: \.offset) { _, rij in AccountKeuze(rij: rij) }
                if toonAantal < rijen.count {
                    Button(t("Meer tonen")) { toonAantal += 20 }.buttonStyle(MeerStilKnop()).padding(.top, 8)
                }
            }
        }
        .padding(.top, 14)
    }

    // MARK: je account verwijderen

    /// Klapt open onder de rij. Verwijderen vraagt eerst een woord: dat kan niet per ongeluk.
    private var weg: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(t("Je account en je gegevens in de app worden gewist. Dat kan je niet terugdraaien."))
                .font(.tekst(16)).foregroundStyle(Color(hex: 0xd6d6d6)).lineSpacing(3).fixedSize(horizontal: false, vertical: true)
            Text(t("Typ VERWIJDER")).font(.tekst(15)).foregroundStyle(Kleur.dim).accessibilityHidden(true)
            TextField("", text: $wegWoord)
                .textInputAutocapitalization(.characters).autocorrectionDisabled().focused($woordFocus)
                .modifier(MeerVeld()).accessibilityLabel(t("Typ VERWIJDER"))
            Button(verwijderen ? t("Bezig…") : t("Definitief verwijderen"), action: verwijder)
                .buttonStyle(MeerStilKnop(gevaar: true)).disabled(!woordKlopt || verwijderen).padding(.top, 4)
            if let gegevensFout { MeerFoutVak(tekst: gegevensFout) }
        }
        .padding(.bottom, 16)
    }

    private var woordKlopt: Bool { wegWoord.trimmingCharacters(in: .whitespaces).uppercased() == "VERWIJDER" }

    private func download() {
        guard !downloaden else { return }
        downloaden = true; gegevensFout = nil
        Task {
            defer { downloaden = false }
            do {
                let data: JSON = try await AccountDienst.roep("export", [:], sessie)
                let schrijver = JSONEncoder()
                schrijver.outputFormatting = [.prettyPrinted, .withoutEscapingSlashes]
                let dag = String((data["gemaakt"].tekst ?? Opmaak.iso(Date())).prefix(10))
                let map = FileManager.default.temporaryDirectory.appendingPathComponent("mdk-export", isDirectory: true)
                try? FileManager.default.removeItem(at: map)
                try FileManager.default.createDirectory(at: map, withIntermediateDirectories: true)
                let url = map.appendingPathComponent("mdk-gegevens-\(dag).json")
                try schrijver.encode(data).write(to: url, options: [.atomic, .completeFileProtection])
                bestand = AccountBestand(url: url)
            } catch let fout as AppFout { gegevensFout = fout.tekst }
            catch { gegevensFout = t("Dit lukte nu niet. Probeer later opnieuw.") }
        }
    }

    private func verwijder() {
        guard woordKlopt, !verwijderen else { return }
        verwijderen = true; gegevensFout = nil
        Task {
            do {
                let _: JSON = try await AccountDienst.roep("verwijder", ["bevestig": "VERWIJDER"], sessie)
                // Het account bestaat niet meer: de sessie op het toestel gaat weg en het inlogscherm komt terug.
                await sessie.meldAf()
            } catch {
                gegevensFout = (error as? AppFout)?.tekst ?? t("Dit lukte nu niet. Probeer later opnieuw.")
                verwijderen = false
            }
        }
    }
}

/// De serverroute /api/v2/account/... (lib/server/account-handler.mjs), met de meldingen van de web-app.
enum AccountDienst {
    @MainActor static func roep(_ actie: String, _ body: JSON, _ sessie: Sessie) async throws -> JSON {
        do { return try await API(sessie: sessie).post("account/\(actie)", body, wacht: 30) }
        catch let fout as AppFout {
            if fout.status == nil { throw AppFout(t("Dit lukte nu niet. Controleer je verbinding en probeer opnieuw.")) }
            // De server geeft zelf een zin mee; zonder zin van de server geldt de algemene.
            if fout.code == nil, fout.status != 401 { throw AppFout(t("Dit lukte nu niet. Probeer later opnieuw."), status: fout.status) }
            throw fout
        }
    }
}

/// Een regel met een pijltje die iets openklapt.
private struct AccountUitklap: View {
    let titel: String
    @Binding var open: Bool
    var maat: CGFloat = 17
    var body: some View {
        Button { open.toggle() } label: {
            HStack(spacing: 10) {
                Text(titel).font(.tekst(maat, .semibold)).multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
                Image(systemName: "chevron.down").font(.tekst(13, .semibold)).foregroundStyle(Color(hex: 0x8d8d8d)).rotationEffect(.degrees(open ? 180 : 0)).accessibilityHidden(true)
                Spacer(minLength: 0)
            }
            .foregroundStyle(Kleur.tekst).frame(minHeight: 48).contentShape(Rectangle())
        }
        .buttonStyle(.plain).accessibilityLabel(titel).accessibilityValue(open ? t("Open") : t("Dicht"))
    }
}

/// Eén eerdere keuze: voor een AI-functie (een schakelaar, de chat of het venster) of de twee toestemmingen hierboven.
/// Wat de klant toen las, staat achter een tik, zoals het toen bewaard is.
private struct AccountKeuze: View {
    let rij: JSON
    @State private var open = false

    private var data: JSON { rij["data"] }
    private var vanAi: Bool { data["type"].tekst == "ai-toestemming" }

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(Toestemming.stempel(rij["created_at"].tekst)).font(.tekst(16, .semibold)).foregroundStyle(Kleur.tekst)
            if vanAi {
                ForEach(Toestemming.aiOnderwerpen.filter { ["ja", "nee"].contains(data[$0.key].tekst ?? "") }) { onderwerp in
                    regel(t(data["scope_text"][onderwerp.key].tekst ?? onderwerp.title), data[onderwerp.key].tekst == "ja" ? t("Aan") : t("Uit"))
                }
            } else {
                ForEach(Toestemming.onderwerpen) { regel(t($0.title), keuzeTekst($0.key)) }
            }
            AccountUitklap(titel: t("Wat je toen las"), open: $open, maat: 15)
            if open {
                VStack(alignment: .leading, spacing: 10) {
                    Text(t(data["context"].tekst ?? "Waar je dit koos, is niet bewaard."))
                    if vanAi {
                        if let tekst = data["venster_tekst"].tekst { Text(t(tekst)) }
                    } else {
                        ForEach(Toestemming.onderwerpen) { onderwerp in
                            Text(t(onderwerp.title) + "\n").font(.tekst(15, .semibold)) + Text(t(data["scope_text"][onderwerp.key].tekst ?? "De tekst van toen is niet bewaard."))
                        }
                    }
                    Text(t("Versie {versie}", ["versie": data["versie"].tekst ?? t("onbekend")])).foregroundStyle(Kleur.dim)
                }
                .font(.tekst(15)).foregroundStyle(Color(hex: 0xd6d6d6)).lineSpacing(4).fixedSize(horizontal: false, vertical: true)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.vertical, 16)
        .overlay(alignment: .top) { Rectangle().fill(Kleur.kaartRand).frame(height: 1) }
    }

    private func regel(_ titel: String, _ waarde: String) -> some View {
        (Text(titel + ": ").font(.tekst(15)) + Text(waarde).font(.tekst(15, .semibold)))
            .foregroundStyle(Kleur.tekst).lineSpacing(3).fixedSize(horizontal: false, vertical: true)
    }

    private func keuzeTekst(_ key: String) -> String {
        switch data[key].tekst {
        case "ja": return t("Toegestaan")
        case "nee": return Toestemming.ingetrokkenIn(rij, key) ? t("Ingetrokken") : t("Niet toegestaan")
        default: return t("Niet gekozen")
        }
    }
}

// MARK: - Gegevens delen

struct AccountBestand: Identifiable { let url: URL; var id: URL { url } }

/// Het deelblad van iOS: de klant bewaart zijn gegevens in Bestanden of stuurt ze door.
private struct AccountDeelBlad: UIViewControllerRepresentable {
    let url: URL
    func makeUIViewController(context: Context) -> UIActivityViewController {
        let blad = UIActivityViewController(activityItems: [url], applicationActivities: nil)
        // Het bestand staat maar tijdelijk op het toestel: na het delen gaat het weg.
        blad.completionWithItemsHandler = { _, _, _, _ in try? FileManager.default.removeItem(at: url) }
        return blad
    }
    func updateUIViewController(_ controller: UIActivityViewController, context: Context) {}
}

// MARK: - Wachtwoord instellen of wijzigen

struct AccountWachtwoordScherm: View {
    @EnvironmentObject private var sessie: Sessie

    private enum Veld { case nieuw, herhaal }
    @State private var nieuw = ""
    @State private var herhaal = ""
    @State private var bezig = false
    @State private var fout: String?
    @State private var bewaard = false
    @FocusState private var focus: Veld?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                PaginaKop(titel: t("Wachtwoord"), terug: t("Account en gegevens"))
                Text(t("Kies een wachtwoord, dan kan je ook zonder mailcode inloggen."))
                    .font(.tekst(16)).foregroundStyle(Kleur.dim).lineSpacing(3).fixedSize(horizontal: false, vertical: true).padding(.top, 8)

                label(t("Nieuw wachtwoord"))
                SecureField("", text: $nieuw).textContentType(.newPassword).focused($focus, equals: .nieuw)
                    .submitLabel(.next).onSubmit { focus = .herhaal }
                    .modifier(MeerVeld()).accessibilityLabel(t("Nieuw wachtwoord"))
                label(t("Herhaal je wachtwoord"))
                SecureField("", text: $herhaal).textContentType(.newPassword).focused($focus, equals: .herhaal)
                    .submitLabel(.done).onSubmit(bewaar)
                    .modifier(MeerVeld()).accessibilityLabel(t("Herhaal je wachtwoord"))

                FoutRegel(tekst: fout).padding(.top, fout == nil ? 0 : 14)
                Button(bezig ? t("Bezig…") : t("Wachtwoord bewaren"), action: bewaar).buttonStyle(HoofdKnop()).disabled(bezig).opacity(bezig ? 0.6 : 1).padding(.top, 20)
                if bewaard {
                    Text(t("Je wachtwoord is bewaard.")).font(.tekst(16)).foregroundStyle(Kleur.tekst).padding(.top, 14)
                }
            }
            .padding(.horizontal, 20).padding(.top, 8).padding(.bottom, 40)
        }
        .scrollDismissesKeyboard(.interactively)
        .pagina()
    }

    private func label(_ tekst: String) -> some View {
        Text(tekst).font(.tekst(15)).foregroundStyle(Kleur.dim).padding(.top, 18).padding(.bottom, 6)
    }

    private func bewaar() {
        guard !bezig else { return }
        bezig = true; fout = nil; bewaard = false
        Task {
            defer { bezig = false }
            do {
                try await AccountAuth(sessie: sessie).kiesWachtwoord(nieuw, herhaal: herhaal)
                nieuw = ""; herhaal = ""; focus = nil
                bewaard = true
            } catch { fout = error.localizedDescription }
        }
    }
}
