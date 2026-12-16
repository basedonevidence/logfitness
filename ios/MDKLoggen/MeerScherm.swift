// Meer, zoals app/meer.html van de web-app: de rijen naar de andere pagina's, de schakelaars voor de AI-functies,
// "Over jou" (geslacht, geboortejaar, beroep), het account en uitloggen.
import SwiftUI

/// Pagina's die alleen vanuit Meer open gaan.
enum MeerDoel: Hashable { case wachtwoord }

struct MeerScherm: View {
    @EnvironmentObject private var sessie: Sessie
    @EnvironmentObject private var navigatie: Navigatie
    @Environment(\.openURL) private var openURL

    @State private var keuzeRijen: [JSON]?
    @State private var keuzeFout: String?
    @State private var stand: [String: Bool] = [:]
    @State private var bezigMet: Set<String> = []
    @State private var kenmerken: MeerKenmerken?
    @State private var melding: MeerMelding?
    @State private var uitloggen = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                Eyebrow(tekst: "Jouw traject").padding(.bottom, 4)
                PaginaKop(titel: "Meer.", terug: nil).padding(.bottom, 22)
                // Wat nog op verbinding wacht, bovenaan en voor de rijen (more.js). Verdwijnt als er niets wacht.
                WachtrijLijst()

                MeerRij(titel: "Dagelijkse check-in", detail: "Slaap, energie, herstel en je dag") { navigatie.open(.checkIn) }
                MeerRij(titel: "Metingen", detail: "Gewicht en lichaamssamenstelling") { navigatie.open(.metingen) }
                MeerRij(titel: "Coachfeedback", detail: "Persoonlijke feedback en acties") { navigatie.open(.feedback) }
                MeerRij(titel: "Gezondheidsgegevens", detail: "Apple Health en je horloge of ring") { navigatie.open(.gezondheid) }
                MeerRij(titel: "Account en gegevens", detail: "Je toestemming, je gegevens downloaden of verwijderen") { navigatie.open(.account) }
                MeerRij(titel: "Privacybeleid", detail: "Welke gegevens, waarom en hoe lang") { openURL(Omgeving.basis.appendingPathComponent("privacy.html")) }

                toestemmingen
                overJou
                account
            }
            .padding(.horizontal, 20).padding(.top, 20).padding(.bottom, 40)
        }
        .scrollDismissesKeyboard(.interactively)
        .pagina()
        .meerToast($melding)
        .navigationDestination(for: MeerDoel.self) { doel in
            switch doel { case .wachtwoord: AccountWachtwoordScherm() }
        }
        .task { if keuzeRijen == nil { await laadToestemmingen() } }
    }

    // MARK: toestemmingen

    @ViewBuilder private var toestemmingen: some View {
        if let keuzeFout {
            VStack(alignment: .leading, spacing: 12) {
                Eyebrow(tekst: "Toestemmingen")
                MeerFoutVak(tekst: keuzeFout)
                Button("Opnieuw proberen") { Task { await laadToestemmingen() } }.buttonStyle(MeerStilKnop())
            }
            .padding(.top, 28)
        } else if keuzeRijen != nil {
            VStack(alignment: .leading, spacing: 0) {
                Eyebrow(tekst: "Toestemmingen")
                ForEach(Toestemming.aiOnderwerpen) { onderwerp in
                    HStack(alignment: .center, spacing: 16) {
                        Text(onderwerp.title).font(.tekst(17, .semibold)).foregroundStyle(Kleur.tekst).lineSpacing(3)
                            .fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity, alignment: .leading)
                        MeerSchakelaar(aan: stand[onderwerp.key] ?? false, bezig: bezigMet.contains(onderwerp.key), label: onderwerp.title) {
                            schakel(onderwerp.key)
                        }
                    }
                    .padding(.vertical, 22)
                    .overlay(alignment: .bottom) { Rectangle().fill(Kleur.lijn).frame(height: 1) }
                }
            }
            .padding(.top, 28)
        }
    }

    private func laadToestemmingen() async {
        keuzeFout = nil
        do {
            let rijen = try await Toestemming.lees(sessie)
            keuzeRijen = rijen
            stand = Toestemming.aiStand(rijen)
        } catch {
            keuzeRijen = nil
            keuzeFout = error.localizedDescription
            return
        }
        // Laden de gegevens niet (de tabel bestaat nog niet), dan blijft het blok weg.
        kenmerken = try? await MeerKenmerken.lees(sessie)
    }

    /// De schakelaar springt meteen om; lukt het bewaren niet, dan springt hij terug.
    private func schakel(_ key: String) {
        guard !bezigMet.contains(key) else { return }
        let aan = !(stand[key] ?? false)
        stand[key] = aan
        bezigMet.insert(key)
        Task {
            defer { bezigMet.remove(key) }
            do {
                let bewaard = try await Toestemming.bewaar(Toestemming.aiKeuze(key, aan: aan), sessie)
                keuzeRijen = [bewaard] + (keuzeRijen ?? [])
            } catch {
                stand[key] = !aan
                melding = MeerMelding(tekst: error.localizedDescription, fout: true)
            }
        }
    }

    // MARK: over jou

    @ViewBuilder private var overJou: some View {
        if let kenmerken, keuzeRijen != nil, stand["mdktje_bewaren"] == true {
            MeerOverJou(start: kenmerken, melding: $melding) { self.kenmerken = $0 }
                .padding(.top, 28)
        }
    }

    // MARK: account

    private var account: some View {
        VStack(alignment: .leading, spacing: 12) {
            Eyebrow(tekst: "Account")
            Text(sessie.tokens?.email ?? "").font(.tekst(15)).foregroundStyle(Kleur.dim).lineSpacing(4)
                .fixedSize(horizontal: false, vertical: true)
            NavigationLink(value: MeerDoel.wachtwoord) { Text("WACHTWOORD INSTELLEN OF WIJZIGEN") }.buttonStyle(MeerStilKnop())
            Button("UITLOGGEN") {
                guard !uitloggen else { return }
                uitloggen = true
                Task { await sessie.meldAf(); uitloggen = false }
            }
            .buttonStyle(MeerStilKnop()).disabled(uitloggen)
        }
        .padding(.top, 28)
    }
}

// MARK: - Over jou

/// Geslacht, geboortejaar en beroep van de klant zelf (tabel klant_kenmerken). Invullen hoeft niet.
struct MeerKenmerken: Equatable {
    var geslacht: String?
    var geboortejaar: Int?
    var beroep: String?

    static let geslachten: [(sleutel: String, naam: String)] = [("man", "Man"), ("vrouw", "Vrouw"), ("anders", "Anders")]
    static let beroepTekens = 60, minLeeftijd = 14, maxLeeftijd = 100

    private static let velden = "geslacht,geboortejaar,beroep"

    private static func uit(_ rij: JSON?) -> MeerKenmerken {
        MeerKenmerken(geslacht: rij?["geslacht"].tekst, geboortejaar: rij?["geboortejaar"].getal.map { Int($0) }, beroep: rij?["beroep"].tekst)
    }

    @MainActor static func lees(_ sessie: Sessie) async throws -> MeerKenmerken {
        guard let wie = sessie.tokens?.userId else { throw AppFout("Log opnieuw in.", status: 401) }
        do { return uit(try await Rest(sessie: sessie).lees("klant_kenmerken", ["user_id": "eq.\(wie)", "select": velden]).first) }
        catch { throw AppFout("Je gegevens laden niet. Probeer het zo opnieuw.") }
    }

    /// Kijkt na wat de klant invulde (zoals `geldigeKenmerken`) en bewaart het. Lege velden worden leeg bewaard.
    @MainActor static func bewaar(geslacht: String, geboortejaar: String, beroep: String, _ sessie: Sessie) async throws -> MeerKenmerken {
        guard let wie = sessie.tokens?.userId else { throw AppFout("Log opnieuw in.", status: 401) }
        let gekozen = geslacht.trimmingCharacters(in: .whitespaces).lowercased()
        if !gekozen.isEmpty, !geslachten.contains(where: { $0.sleutel == gekozen }) { throw AppFout("Kies een geslacht uit de lijst.") }
        var jaar: Int?
        let jaarTekst = geboortejaar.trimmingCharacters(in: .whitespaces)
        if !jaarTekst.isEmpty {
            let nu = Calendar(identifier: .gregorian).component(.year, from: Date())
            guard jaarTekst.range(of: #"^\d{4}$"#, options: .regularExpression) != nil, let getal = Int(jaarTekst),
                  nu - getal >= minLeeftijd, nu - getal <= maxLeeftijd
            else { throw AppFout("Vul je geboortejaar in met vier cijfers, bijvoorbeeld 1990.") }
            jaar = getal
        }
        let werk = beroep.replacingOccurrences(of: #"\s+"#, with: " ", options: .regularExpression).trimmingCharacters(in: .whitespaces)
        if werk.count > beroepTekens { throw AppFout("Hou je beroep onder \(beroepTekens) tekens.") }
        let rij: JSON = ["geslacht": JSON.van(gekozen.isEmpty ? nil : gekozen), "geboortejaar": JSON.van(jaar.map(Double.init)), "beroep": JSON.van(werk.isEmpty ? nil : werk)]
        do {
            // De klant heeft hoogstens één rij: bestaat ze, dan wordt ze aangepast, anders komt ze erbij.
            let rest = Rest(sessie: sessie)
            let aangepast = try await rest.pasAan("klant_kenmerken", ["user_id": "eq.\(wie)", "select": velden], rij)
            if let eerste = aangepast.first { return uit(eerste) }
            var nieuw = rij
            nieuw["user_id"] = .tekst(wie)
            return uit(try await rest.voegToe("klant_kenmerken", nieuw))
        } catch let fout as AppFout where fout.status == 401 { throw fout }
        catch { throw AppFout("Je gegevens zijn niet bewaard. Probeer het zo opnieuw.") }
    }
}

private struct MeerOverJou: View {
    @EnvironmentObject private var sessie: Sessie
    let start: MeerKenmerken
    @Binding var melding: MeerMelding?
    let bewaard: (MeerKenmerken) -> Void

    @State private var geslacht = ""
    @State private var jaar = ""
    @State private var beroep = ""
    @State private var bezig = false

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Eyebrow(tekst: "Over jou")
            Text("Vul je dit in, dan staat het bij je bewaarde gesprekken, samen met je gewicht en zonder je naam. Het hoeft niet.")
                .font(.tekst(15)).foregroundStyle(Kleur.dim).lineSpacing(5).fixedSize(horizontal: false, vertical: true)
                .padding(.top, 8).padding(.bottom, 6)
            HStack(alignment: .top, spacing: 12) {
                VStack(alignment: .leading, spacing: 6) {
                    label("Geslacht")
                    Menu {
                        Picker("Geslacht", selection: $geslacht) {
                            Text("Zeg ik niet").tag("")
                            ForEach(MeerKenmerken.geslachten, id: \.sleutel) { Text($0.naam).tag($0.sleutel) }
                        }
                    } label: {
                        HStack {
                            Text(MeerKenmerken.geslachten.first { $0.sleutel == geslacht }?.naam ?? "Zeg ik niet").font(.tekst(17)).foregroundStyle(Kleur.tekst).lineLimit(1)
                            Spacer(minLength: 4)
                            Image(systemName: "arrowtriangle.down.fill").font(.system(size: 8)).foregroundStyle(Kleur.dim).accessibilityHidden(true)
                        }
                        .modifier(MeerVeld())
                    }
                    .accessibilityLabel("Geslacht")
                }
                .frame(maxWidth: .infinity)
                VStack(alignment: .leading, spacing: 6) {
                    label("Geboortejaar")
                    TextField("", text: $jaar, prompt: Text("1990").foregroundColor(Kleur.dim.opacity(0.7)))
                        .keyboardType(.numberPad).autocorrectionDisabled()
                        .onChange(of: jaar) { _, nieuw in if nieuw.count > 4 { jaar = String(nieuw.prefix(4)) } }
                        .modifier(MeerVeld()).accessibilityLabel("Geboortejaar")
                }
                .frame(maxWidth: .infinity)
            }
            .padding(.top, 12)
            label("Beroep").padding(.top, 12).padding(.bottom, 6)
            TextField("", text: $beroep).autocorrectionDisabled()
                .onChange(of: beroep) { _, nieuw in if nieuw.count > MeerKenmerken.beroepTekens { beroep = String(nieuw.prefix(MeerKenmerken.beroepTekens)) } }
                .modifier(MeerVeld()).accessibilityLabel("Beroep")
            Button("BEWAREN", action: bewaar).buttonStyle(MeerStilKnop()).disabled(bezig).padding(.top, 16)
        }
        .onAppear(perform: vul)
    }

    private func label(_ tekst: String) -> some View { Text(tekst).font(.tekst(14)).foregroundStyle(Kleur.dim) }

    private func vul() {
        geslacht = start.geslacht ?? ""
        jaar = start.geboortejaar.map(String.init) ?? ""
        beroep = start.beroep ?? ""
    }

    private func bewaar() {
        guard !bezig else { return }
        bezig = true
        Task {
            defer { bezig = false }
            do {
                let nieuw = try await MeerKenmerken.bewaar(geslacht: geslacht, geboortejaar: jaar, beroep: beroep, sessie)
                bewaard(nieuw)
                geslacht = nieuw.geslacht ?? ""; jaar = nieuw.geboortejaar.map(String.init) ?? ""; beroep = nieuw.beroep ?? ""
                melding = MeerMelding(tekst: "Bewaard.")
            } catch { melding = MeerMelding(tekst: error.localizedDescription, fout: true) }
        }
    }
}

// MARK: - Bouwstenen van Meer en Account

/// Een rij naar een andere pagina: titel, een regel uitleg en een pijltje.
struct MeerRij: View {
    let titel: String
    let detail: String
    let actie: () -> Void

    var body: some View {
        Button(action: actie) {
            HStack(alignment: .center, spacing: 12) {
                VStack(alignment: .leading, spacing: 7) {
                    Text(titel).font(.tekst(17, .semibold)).foregroundStyle(Kleur.tekst)
                    Text(detail).font(.tekst(14)).foregroundStyle(Kleur.dim).multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                Image(systemName: "arrow.up.right").font(.system(size: 13, weight: .regular)).foregroundStyle(Kleur.tekst).accessibilityHidden(true)
            }
            .padding(.vertical, 22)
            .overlay(alignment: .bottom) { Rectangle().fill(Kleur.lijn).frame(height: 1) }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }
}

/// De schakelaar van de web-app: 56 op 32, geel met een donker bolletje als hij aan staat.
struct MeerSchakelaar: View {
    let aan: Bool
    var bezig = false
    let label: String
    let actie: () -> Void

    var body: some View {
        Button(action: actie) {
            ZStack(alignment: aan ? .trailing : .leading) {
                Capsule().fill(aan ? Kleur.accent : Kleur.veld)
                Capsule().stroke(aan ? Kleur.accent : Kleur.lijn, lineWidth: 1)
                Circle().fill(aan ? Color(hex: 0x0f0f0f) : Kleur.dim).frame(width: 24, height: 24).padding(.horizontal, 3)
            }
            .frame(width: 56, height: 32)
            .animation(.easeOut(duration: 0.18), value: aan)
            // Het tikvlak is groter dan de schakelaar zelf.
            .padding(.vertical, 8).padding(.horizontal, 6).contentShape(Rectangle())
        }
        .buttonStyle(.plain).disabled(bezig).opacity(bezig ? 0.6 : 1)
        .padding(.vertical, -8).padding(.horizontal, -6)
        .accessibilityLabel(label).accessibilityValue(aan ? "Aan" : "Uit").accessibilityAddTraits(.isToggle)
    }
}

/// De stille knop van de klant-app: doorzichtig met een rand, de tekst in het smalle lettertype.
struct MeerStilKnop: ButtonStyle {
    var gevaar = false
    @Environment(\.isEnabled) private var actief

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.kop(22)).textCase(.uppercase).multilineTextAlignment(.center).lineLimit(2).minimumScaleFactor(0.7)
            .foregroundStyle(gevaar ? Color(hex: 0xff6b6b) : Kleur.tekst)
            .padding(.horizontal, 16).frame(maxWidth: .infinity, minHeight: 56)
            .background(Color.white.opacity(configuration.isPressed ? 0.06 : 0))
            .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 8, style: .continuous).stroke(gevaar ? Color(hex: 0xff6b6b, alpha: 0.45) : Kleur.lijn, lineWidth: 1))
            .opacity(actief ? 1 : 0.55)
            .contentShape(Rectangle())
    }
}

/// Een invoerveld zoals op Meer: donker vlak met een rand, 48 hoog.
struct MeerVeld: ViewModifier {
    func body(content: Content) -> some View {
        content
            .font(.tekst(17)).foregroundStyle(Kleur.tekst).tint(Kleur.accent)
            .padding(.horizontal, 14).frame(maxWidth: .infinity, minHeight: 48)
            .background(Kleur.veld)
            .clipShape(RoundedRectangle(cornerRadius: 13, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 13, style: .continuous).stroke(Kleur.lijn, lineWidth: 1))
    }
}

/// Een foutmelding in een vak, zoals `.error-state` van de web-app.
struct MeerFoutVak: View {
    let tekst: String
    var body: some View {
        Text(tekst).font(.tekst(14)).foregroundStyle(Color(hex: 0xffb8ad)).fixedSize(horizontal: false, vertical: true)
            .padding(16).frame(maxWidth: .infinity, alignment: .leading)
            .background(Color(hex: 0x351d1c)).clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).stroke(Color(hex: 0x8c4b48), lineWidth: 1))
            .accessibilityLabel("Fout: \(tekst)")
    }
}

/// Een korte melding onderaan het scherm, zoals de toast van de web-app.
struct MeerMelding: Equatable {
    let id = UUID()
    let tekst: String
    var fout = false
}

private struct MeerToast: ViewModifier {
    @Binding var melding: MeerMelding?

    func body(content: Content) -> some View {
        content.overlay(alignment: .bottom) {
            if let melding {
                Text(melding.tekst).font(.tekst(14)).foregroundStyle(Kleur.tekst).fixedSize(horizontal: false, vertical: true)
                    .padding(.vertical, 14).padding(.horizontal, 20).frame(maxWidth: 440, alignment: .leading)
                    .background(melding.fout ? Color(hex: 0x351d1c) : Color(hex: 0x293326))
                    .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                    .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(melding.fout ? Color(hex: 0xa45450) : Color(hex: 0x789867), lineWidth: 1))
                    .shadow(color: .black.opacity(0.35), radius: 24, y: 12)
                    .padding(.horizontal, 20).padding(.bottom, 16)
                    .transition(.opacity)
                    .accessibilityAddTraits(.isStaticText)
                    .onTapGesture { self.melding = nil }
                    .task(id: melding.id) {
                        UIAccessibility.post(notification: .announcement, argument: melding.tekst)
                        try? await Task.sleep(nanoseconds: 4_000_000_000)
                        if !Task.isCancelled, self.melding?.id == melding.id { self.melding = nil }
                    }
            }
        }
        .animation(.easeInOut(duration: 0.2), value: melding)
    }
}

extension View {
    func meerToast(_ melding: Binding<MeerMelding?>) -> some View { modifier(MeerToast(melding: melding)) }
}
