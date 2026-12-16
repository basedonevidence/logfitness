// Account en gegevens, zoals app/account.html: de twee toestemmingen, de geschiedenis van alle keuzes, het
// privacybeleid, je gegevens downloaden en je account verwijderen. Daaronder het scherm om een wachtwoord te kiezen
// (in de web-app de stap "wachtwoord kiezen" van het inlogscherm, bereikbaar vanuit Meer).
import SwiftUI
import UIKit

struct AccountScherm: View {
    @EnvironmentObject private var sessie: Sessie
    @Environment(\.dismiss) private var terug
    @Environment(\.openURL) private var openURL

    @State private var rijen: [JSON] = []
    @State private var geladen = false
    @State private var laadFout: String?
    @State private var keuzes: [String: String] = [:]
    @State private var bewaren = false
    @State private var wachtOpControle = false
    @State private var bericht: String?
    @State private var berichtFout: String?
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
                PaginaKop(titel: "Jouw gegevens.", terug: "Meer")
                Text(sessie.tokens?.email ?? "").font(.tekst(15)).foregroundStyle(Kleur.dim).lineSpacing(5)
                    .fixedSize(horizontal: false, vertical: true).padding(.top, 10).padding(.bottom, 22)

                if let laadFout {
                    MeerFoutVak(tekst: laadFout)
                    Button("Opnieuw proberen") { Task { await laad() } }.buttonStyle(MeerStilKnop()).padding(.top, 12)
                } else if !geladen {
                    Text("Je instellingen laden…").font(.tekst(15)).foregroundStyle(Kleur.dim)
                } else {
                    formulier
                    geschiedenis
                    gegevens
                    Button { terug() } label: {
                        Text("Terug naar Meer").font(.tekst(15)).underline().foregroundStyle(Kleur.accent).frame(minHeight: 48, alignment: .leading)
                    }
                    .buttonStyle(.plain).padding(.top, 8)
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
        return VStack(alignment: .leading, spacing: 0) {
            Text("Je kiest afzonderlijk waarvoor je gegevens gebruikt mogen worden. Kies ‘Geen toestemming’ om een eerdere toestemming in te trekken. Je eerdere keuzes blijven in je geschiedenis staan.")
                .font(.tekst(16)).foregroundStyle(Kleur.dim).lineSpacing(7).fixedSize(horizontal: false, vertical: true)
            ForEach(Toestemming.onderwerpen) { onderwerp in
                VStack(alignment: .leading, spacing: 10) {
                    Text(onderwerp.title).font(.tekst(19, .semibold)).foregroundStyle(Kleur.tekst).padding(.top, 22).padding(.bottom, 6)
                    Text(onderwerp.text).font(.tekst(15)).foregroundStyle(Kleur.tekst).lineSpacing(7).fixedSize(horizontal: false, vertical: true)
                    Text("Geregistreerd: \(stand[onderwerp.key]?.label ?? "")" + (stand[onderwerp.key]?.rij.map { " · " + Toestemming.stempel($0["created_at"].tekst) } ?? ""))
                        .font(.tekst(14)).foregroundStyle(Kleur.accent).fixedSize(horizontal: false, vertical: true)
                    ViewThatFits(in: .horizontal) {
                        HStack(spacing: 16) { keuze(onderwerp, "ja", "Ik geef toestemming"); keuze(onderwerp, "nee", "Geen toestemming") }
                        VStack(alignment: .leading, spacing: 0) { keuze(onderwerp, "ja", "Ik geef toestemming"); keuze(onderwerp, "nee", "Geen toestemming") }
                    }
                    .padding(.top, 6)
                }
                .padding(.vertical, 22)
                .overlay(alignment: .bottom) { Rectangle().fill(Kleur.lijn).frame(height: 1) }
                .accessibilityElement(children: .contain).accessibilityLabel(onderwerp.title)
            }
            Button(action: bewaar) { Text(wachtOpControle ? "WACHT OP STATUSCONTROLE" : bewaren ? "KEUZES OPSLAAN…" : "MIJN KEUZES OPSLAAN") }
                .buttonStyle(HoofdKnop()).disabled(bewaren || wachtOpControle).opacity(bewaren || wachtOpControle ? 0.6 : 1).padding(.top, 22)
            if let berichtFout {
                MeerFoutVak(tekst: berichtFout).padding(.top, 16)
                if wachtOpControle { Button("Status opnieuw laden") { Task { await laad() } }.buttonStyle(MeerStilKnop()).padding(.top, 12) }
            } else if let bericht {
                Text(bericht).font(.tekst(15)).foregroundStyle(Kleur.tekst).padding(.top, 16)
            }
        }
    }

    private func keuze(_ onderwerp: Toestemming.Onderwerp, _ waarde: String, _ tekst: String) -> some View {
        let gekozen = keuzes[onderwerp.key] == waarde
        return Button { keuzes[onderwerp.key] = waarde } label: {
            HStack(spacing: 10) {
                ZStack {
                    Circle().fill(Color.white).frame(width: 20, height: 20)
                    Circle().stroke(gekozen ? Kleur.accent : Color(hex: 0x8a8a8a), lineWidth: gekozen ? 2 : 1).frame(width: 20, height: 20)
                    if gekozen { Circle().fill(Kleur.accent).frame(width: 11, height: 11) }
                }
                Text(tekst).font(.tekst(15)).foregroundStyle(Kleur.tekst).lineLimit(1).fixedSize()
            }
            .frame(minHeight: 48).contentShape(Rectangle())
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
                bericht = "Je keuzes zijn opgeslagen."
            } catch {
                // Een verloren antwoord is geen bewijs dat het mislukte: eerst de regels opnieuw lezen.
                do {
                    rijen = try await Toestemming.lees(sessie)
                    if rijen.contains(where: { $0["data"]["client_event_id"].tekst == eventId }) {
                        vulKeuzes()
                        bericht = "Je keuzes zijn opgeslagen."
                        return
                    }
                } catch {
                    berichtFout = "Opslaan is niet bevestigd en je huidige status kon niet opnieuw worden opgehaald. Controleer je verbinding en herlaad de status voordat je opnieuw opslaat."
                    wachtOpControle = true
                    return
                }
                keuzes = gekozen
                berichtFout = "Je wijziging is niet bevestigd: \(error.localizedDescription). Controleer je keuzes en probeer opnieuw."
            }
        }
    }

    // MARK: geschiedenis

    private var geschiedenis: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text("Je keuzes door de tijd").font(.tekst(19, .semibold)).foregroundStyle(Kleur.tekst).padding(.bottom, 16)
            if rijen.isEmpty {
                VStack(alignment: .leading, spacing: 7) {
                    Text("Nog geen keuzes geregistreerd.").font(.tekst(16, .semibold)).foregroundStyle(Kleur.tekst)
                    Text("Je kunt beide onderwerpen hieronder afzonderlijk instellen.").font(.tekst(14)).foregroundStyle(Kleur.dim)
                }
                .padding(.vertical, 28)
            } else {
                ForEach(Array(rijen.prefix(toonAantal).enumerated()), id: \.offset) { _, rij in
                    AccountKeuze(rij: rij)
                }
            }
            if toonAantal < rijen.count {
                Button("Meer geschiedenis tonen") { toonAantal += 20 }.buttonStyle(MeerStilKnop()).padding(.top, 8)
            }
        }
        .padding(.top, 36)
    }

    // MARK: je gegevens

    private var gegevens: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Je gegevens").font(.tekst(19, .semibold)).foregroundStyle(Kleur.tekst).padding(.bottom, 6)
            Button("Privacybeleid") { openURL(Omgeving.basis.appendingPathComponent("privacy.html")) }.buttonStyle(MeerStilKnop())
            Button("Mijn gegevens downloaden", action: download).buttonStyle(MeerStilKnop()).disabled(downloaden)
            Button("Account verwijderen") { wegStap = true; woordFocus = true }.buttonStyle(MeerStilKnop(gevaar: true))
            if wegStap {
                Text("Typ VERWIJDER").font(.tekst(14)).foregroundStyle(Kleur.dim).padding(.top, 4)
                TextField("", text: $wegWoord)
                    .textInputAutocapitalization(.characters).autocorrectionDisabled().focused($woordFocus)
                    .font(.tekst(17)).foregroundStyle(Kleur.tekst).tint(Kleur.accent)
                    .padding(.horizontal, 12).frame(minHeight: 46)
                    .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).stroke(Color.white.opacity(0.2), lineWidth: 1))
                    .accessibilityLabel("Typ VERWIJDER")
                Button("Definitief verwijderen", action: verwijder)
                    .buttonStyle(MeerStilKnop(gevaar: true)).disabled(!woordKlopt || verwijderen)
            }
            if let gegevensFout { MeerFoutVak(tekst: gegevensFout) }
        }
        .padding(.top, 28)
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
            catch { gegevensFout = "Dit lukte nu niet. Probeer later opnieuw." }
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
                gegevensFout = (error as? AppFout)?.tekst ?? "Dit lukte nu niet. Probeer later opnieuw."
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
            if fout.status == nil { throw AppFout("Dit lukte nu niet. Controleer je verbinding en probeer opnieuw.") }
            // De server geeft zelf een zin mee; zonder zin van de server geldt de algemene.
            if fout.code == nil, fout.status != 401 { throw AppFout("Dit lukte nu niet. Probeer later opnieuw.", status: fout.status) }
            throw fout
        }
    }
}

/// Eén regel uit de geschiedenis: een keuze voor een AI-functie (van Meer) of de twee toestemmingen van deze pagina.
private struct AccountKeuze: View {
    let rij: JSON
    @State private var open = false

    private var data: JSON { rij["data"] }

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(Toestemming.stempel(rij["created_at"].tekst)).font(.tekst(16, .semibold)).foregroundStyle(Kleur.tekst).padding(.bottom, 2)
            if data["type"].tekst == "ai-toestemming" {
                ForEach(Toestemming.aiOnderwerpen.filter { ["ja", "nee"].contains(data[$0.key].tekst ?? "") }) { onderwerp in
                    regel(data["scope_text"][onderwerp.key].tekst ?? onderwerp.title, data[onderwerp.key].tekst == "ja" ? "Aan" : "Uit")
                }
                versie
            } else {
                ForEach(Toestemming.onderwerpen) { regel($0.title, keuzeTekst($0.key)) }
                versie
                Button { open.toggle() } label: {
                    HStack(spacing: 8) {
                        Image(systemName: open ? "chevron.down" : "chevron.right").font(.system(size: 11, weight: .semibold)).accessibilityHidden(true)
                        Text("Context en geregistreerde tekst").font(.tekst(15))
                    }
                    .foregroundStyle(Kleur.dim).frame(minHeight: 44, alignment: .leading).contentShape(Rectangle())
                }
                .buttonStyle(.plain).accessibilityValue(open ? "Open" : "Dicht")
                if open {
                    Text(data["context"].tekst ?? "Deze eerdere registratie bevat geen contexttekst.").font(.tekst(15)).foregroundStyle(Kleur.tekst)
                        .fixedSize(horizontal: false, vertical: true)
                    ForEach(Toestemming.onderwerpen) { onderwerp in
                        (Text(onderwerp.title + "\n").font(.tekst(15, .semibold)) + Text(data["scope_text"][onderwerp.key].tekst ?? "De exacte tekst is niet bij deze eerdere registratie opgeslagen.").font(.tekst(15)))
                            .foregroundStyle(Kleur.tekst).lineSpacing(5).fixedSize(horizontal: false, vertical: true).padding(.top, 4)
                    }
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.vertical, 18)
        .overlay(alignment: .top) { Rectangle().fill(Kleur.lijn).frame(height: 1) }
    }

    private func regel(_ titel: String, _ waarde: String) -> some View {
        (Text(titel + ": ").font(.tekst(15)) + Text(waarde).font(.tekst(15, .semibold)))
            .foregroundStyle(Kleur.tekst).lineSpacing(5).fixedSize(horizontal: false, vertical: true)
    }

    private var versie: some View {
        Text("Versie \(data["versie"].tekst ?? "onbekend") · \(data["bron"].tekst ?? "bron niet vastgelegd")")
            .font(.tekst(13)).foregroundStyle(Kleur.dim).fixedSize(horizontal: false, vertical: true).padding(.top, 2)
    }

    private func keuzeTekst(_ key: String) -> String {
        switch data[key].tekst {
        case "ja": return "Toegestaan"
        case "nee": return Toestemming.ingetrokkenIn(rij, key) ? "Ingetrokken" : "Niet toegestaan"
        default: return "Niet geregistreerd"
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
    @Environment(\.dismiss) private var terug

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
                PaginaKop(titel: "Wachtwoord.", terug: "Meer")
                Text("Kies een wachtwoord om voortaan ook zonder mailcode in te loggen.")
                    .font(.tekst(16)).foregroundStyle(Kleur.dim).lineSpacing(6).fixedSize(horizontal: false, vertical: true).padding(.top, 10)

                label("Nieuw wachtwoord")
                SecureField("", text: $nieuw).textContentType(.newPassword).focused($focus, equals: .nieuw)
                    .submitLabel(.next).onSubmit { focus = .herhaal }
                    .modifier(MeerVeld()).accessibilityLabel("Nieuw wachtwoord")
                label("Herhaal je wachtwoord")
                SecureField("", text: $herhaal).textContentType(.newPassword).focused($focus, equals: .herhaal)
                    .submitLabel(.done).onSubmit(bewaar)
                    .modifier(MeerVeld()).accessibilityLabel("Herhaal je wachtwoord")

                Button(action: bewaar) { Text("WACHTWOORD BEWAREN") }.buttonStyle(HoofdKnop()).disabled(bezig).opacity(bezig ? 0.6 : 1).padding(.top, 22)
                Button("Terug naar de app") { terug() }.buttonStyle(MeerStilKnop()).padding(.top, 12)

                if let fout {
                    Text(fout).font(.tekst(15)).foregroundStyle(Kleur.fout).fixedSize(horizontal: false, vertical: true).padding(.top, 18)
                        .accessibilityLabel("Fout: \(fout)")
                } else if bewaard {
                    Text("Je wachtwoord is bewaard.").font(.tekst(15)).foregroundStyle(Kleur.tekst).padding(.top, 18)
                }
            }
            .padding(.horizontal, 20).padding(.top, 8).padding(.bottom, 40)
        }
        .scrollDismissesKeyboard(.interactively)
        .pagina()
    }

    private func label(_ tekst: String) -> some View {
        Text(tekst).font(.tekst(14)).foregroundStyle(Kleur.dim).padding(.top, 18).padding(.bottom, 6)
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
