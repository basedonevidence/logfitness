// Het inlogscherm, zoals app/login.html met assets/ui/login.css: donker, gecentreerd, een groot woord in de smalle
// letter en een rustig sterrenveld erachter. Een code per mail is de gewone weg, een wachtwoord de tweede.
// Het zegt voor wie de app is en wat je kan doen als er geen mail komt (nr. 12), zonder te verklappen of een adres
// bekend is en zonder link: in de app uit de App Store staat er nergens een link naar Skool.
// De aanmelding zelf staat in Sessie.swift. Het draaiende 3D-logo van de web-app is hier de vlakke afbeelding.
import SwiftUI

struct InlogScherm: View {
    @EnvironmentObject private var sessie: Sessie
    private enum Stap { case adres, code, wachtwoord }

    @State private var stap: Stap = .adres
    #if DEBUG
    // Alleen in een testbouw: een adres dat bij het starten wordt meegegeven, zodat een test het niet hoeft te typen.
    @State private var email = ProcessInfo.processInfo.environment["MDK_TEST_EMAIL"] ?? ""
    #else
    @State private var email = ""
    #endif
    @State private var code = ""
    @State private var wachtwoord = ""
    @State private var bezig = false
    @State private var melding: String?
    @State private var meldingIsFout = false
    /// Hoe ver je de stap al naar rechts schoof.
    @State private var weg: CGFloat = 0
    /// Losgelaten en op weg naar je e-mailadres.
    @State private var landt = false
    /// Waar zolang je vinger veegt. Breekt het toestel de veeg af (een oproep, een melding), dan wordt dit vanzelf onwaar.
    @GestureState private var veegt = false
    @FocusState private var focus: Stap?
    @Environment(\.accessibilityReduceMotion) private var stil
    @ObservedObject private var taal = Taal.nu

    private var adres: String { email.trimmingCharacters(in: .whitespacesAndNewlines) }

    var body: some View {
        ZStack {
            InlogAchtergrond().ignoresSafeArea()
            GeometryReader { ruimte in
                ScrollViewReader { lezer in
                ScrollView {
                    VStack(spacing: 0) {
                        InlogKop()

                        // Bij de code en het wachtwoord staat er al wat je moet doen: daar is deze uitleg niet meer nodig.
                        if stap == .adres {
                            InlogTekst.metVet(t("Vul je e-mailadres in. Je krijgt een <strong>code</strong> per mail, een wachtwoord heb je niet nodig."), maat: 16)
                                .font(.tekst(16)).foregroundStyle(Kleur.dim).lineSpacing(5).multilineTextAlignment(.center)
                                .fixedSize(horizontal: false, vertical: true).padding(.bottom, 28)
                        }

                        if Omgeving.isLokaal && !Omgeving.zonderLabel {
                            Text("Test").font(.tekst(13, .medium)).foregroundStyle(Color(hex: 0xb39c63)).padding(.bottom, 12)
                        }

                        VStack(spacing: 12) {
                            switch stap {
                            case .adres: stapAdres
                            case .wachtwoord: stapWachtwoord
                            case .code: stapCode
                            }
                        }
                        .offset(x: weg).opacity(1 - Double(min(1, abs(weg) / 400)) * 0.7)
                    }
                    .frame(maxWidth: 380)
                    .padding(.horizontal, 20).padding(.vertical, 40)
                    .frame(maxWidth: .infinity, minHeight: ruimte.size.height)
                }
                .scrollDismissesKeyboard(.interactively)
                .simultaneousGesture(terugVeeg(ruimte.size.width), including: stap == .adres || bezig ? .subviews : .all)
                .onChange(of: veegt) { if !veegt, !landt, weg != 0 { withAnimation(.easeOut(duration: 0.2)) { weg = 0 } } }
                // Het toetsenbord mag het veld en de knop van de stap niet bedekken: zodra het open is, schuift de
                // pagina tot de knop erboven staat (het veld staat er net boven).
                .onReceive(NotificationCenter.default.publisher(for: UIResponder.keyboardDidShowNotification)) { _ in
                    withAnimation(stil ? nil : .easeOut(duration: 0.25)) { lezer.scrollTo(InlogKnopPlek.id, anchor: .bottom) }
                }
                // Een melding staat onder de knop. Ook met het toetsenbord open komt ze in beeld.
                .onChange(of: melding) { _, nieuw in
                    guard nieuw != nil else { return }
                    Task { @MainActor in
                        try? await Task.sleep(for: .milliseconds(100))
                        withAnimation(stil ? nil : .easeOut(duration: 0.25)) { lezer.scrollTo(InlogMelding.id, anchor: .bottom) }
                    }
                }
                .onChange(of: stap) { _, _ in
                    Task { @MainActor in
                        try? await Task.sleep(for: .milliseconds(350))
                        withAnimation(stil ? nil : .easeOut(duration: 0.25)) { lezer.scrollTo(InlogKnopPlek.id, anchor: .bottom) }
                    }
                }
                }
            }
            // Een andere taal tekent het scherm opnieuw; wat je intypte blijft staan.
            .id(taal.code)
        }
        .overlay(alignment: .topTrailing) { TaalKnoppen().padding(.trailing, 8).padding(.top, 4) }
    }

    /// Naar rechts vegen: terug naar je e-mailadres, zoals overal in de app terug naar het vorige scherm.
    private func terugVeeg(_ breedte: CGFloat) -> some Gesture {
        DragGesture(minimumDistance: 16)
            .updating($veegt) { _, aan, _ in aan = true }
            .onChanged { v in if !landt { weg = Self.opzij(v) } }
            .onEnded { v in
                guard !landt, Self.opzij(v) > 0, v.predictedEndTranslation.width > breedte * 0.4 else { return }
                landt = true
                withAnimation(.easeOut(duration: stil ? 0 : 0.2)) { weg = breedte } completion: {
                    landt = false
                    naarAdres()
                    weg = stil ? 0 : -60
                    withAnimation(.easeOut(duration: 0.22)) { weg = 0 }
                }
            }
    }
    private static func opzij(_ v: DragGesture.Value) -> CGFloat { v.translation.width > abs(v.translation.height) * 1.4 ? v.translation.width : 0 }
    private func naarAdres() { code = ""; wachtwoord = ""; melding = nil; stap = .adres; focus = .adres }

    // MARK: de drie stappen

    @ViewBuilder private var stapAdres: some View {
        InlogLabel(tekst: t("E-mailadres"))
        TextField("", text: $email, prompt: Text(t("jouw@email.be")).foregroundColor(Color(hex: 0x8d8d8d)))
            .textContentType(.username).keyboardType(.emailAddress).textInputAutocapitalization(.never).autocorrectionDisabled()
            .submitLabel(.go).onSubmit { vraagCode() }
            .focused($focus, equals: .adres).disabled(bezig)
            .modifier(InlogVeld()).accessibilityLabel(t("E-mailadres"))
        Button(action: vraagCode) { Text(bezig ? t("Bezig…") : t("Doorgaan")) }.buttonStyle(InlogKnop()).disabled(bezig).modifier(InlogKnopPlek())
        InlogMelding(tekst: melding, fout: meldingIsFout)
        Button(t("Inloggen met wachtwoord"), action: naarWachtwoord).buttonStyle(InlogStilKnop()).disabled(bezig)
        // Voor wie de app in de App Store vond en nog geen klant is.
        InlogTekst.klein(Text(t("Nog geen klant? De app hoort bij de begeleiding van MDK Personal Coaching en bij het Kompas."))).padding(.top, 10)
    }

    @ViewBuilder private var stapWachtwoord: some View {
        InlogTekst.klein(InlogTekst.metAdres(t("Inloggen als"), adres)).padding(.bottom, 2)
        InlogLabel(tekst: t("Wachtwoord"))
        SecureField("", text: $wachtwoord)
            .textContentType(.password).submitLabel(.go).onSubmit { logInMetWachtwoord() }
            .onChange(of: wachtwoord) { _, nieuw in if nieuw.count > 72 { wachtwoord = String(nieuw.prefix(72)) } }
            .focused($focus, equals: .wachtwoord).disabled(bezig)
            .modifier(InlogVeld()).accessibilityLabel(t("Wachtwoord"))
        Button(action: logInMetWachtwoord) { Text(bezig ? t("Bezig…") : t("Inloggen")) }.buttonStyle(InlogKnop()).disabled(bezig).modifier(InlogKnopPlek())
        InlogMelding(tekst: melding, fout: meldingIsFout)
        Button(t("Inloggen met een code"), action: naarAdres)
        .buttonStyle(InlogStilKnop()).disabled(bezig)
    }

    @ViewBuilder private var stapCode: some View {
        InlogTekst.klein(InlogTekst.metVet(t("Is <strong>{adres}</strong> bekend bij MDK, dan krijg je nu een code per mail.", ["adres": adres]), maat: 15)).padding(.bottom, 2)
        InlogLabel(tekst: t("Code uit je mail"))
        // Zoals de web-app: 6 tot 8 cijfers (assets/services/auth-core.js), dus niet vanzelf versturen bij 6.
        // De knop blijft boven het cijferblok; "Klaar" op de balk erboven sluit het blok.
        TextField("", text: $code, prompt: Text("••••••").foregroundColor(Color(hex: 0x8d8d8d)))
            .textContentType(.oneTimeCode).keyboardType(.numberPad)
            .onChange(of: code) { _, nieuw in
                let cijfers = String(nieuw.filter(\.isNumber).prefix(8))
                if cijfers != nieuw { code = cijfers }
            }
            .focused($focus, equals: .code).disabled(bezig)
            .modifier(InlogVeld(code: true)).accessibilityLabel(t("Code uit je mail"))
        Button(action: bevestigCode) { Text(bezig ? t("Bezig…") : t("Inloggen")) }.buttonStyle(InlogKnop()).disabled(bezig).modifier(InlogKnopPlek())
        InlogMelding(tekst: melding, fout: meldingIsFout)
        // Wie geen mail krijgt, leest hier wat hij kan doen. Of het adres bekend is, zegt de app niet.
        InlogTekst.klein(Text(t("Geen mail na een minuut? Kijk bij ongewenste mail, of laat het je coach weten."))).padding(.top, 4)
        Button(t("Ander e-mailadres"), action: naarAdres)
        .buttonStyle(InlogStilKnop()).disabled(bezig)
        Button(t("Inloggen met wachtwoord")) {
            code = ""; naarWachtwoord()
        }
        .buttonStyle(InlogStilKnop()).disabled(bezig)
    }

    // MARK: acties

    private func toon(_ tekst: String, fout: Bool = false) { melding = tekst; meldingIsFout = fout; InlogMelding.lees(tekst, fout: fout) }

    private func doe(_ werk: @escaping () async throws -> Void) {
        guard !bezig else { return }
        bezig = true
        Task {
            defer { bezig = false }
            do { try await werk() }
            catch { toon(error.localizedDescription.isEmpty ? t("Deze actie is mislukt. Probeer opnieuw.") : error.localizedDescription, fout: true) }
        }
    }

    /// Demo-accounts (zoals dat voor de beoordelaar van Apple) eindigen op dit domein en kunnen geen mail ontvangen.
    /// Wie zo'n adres invult en op "Doorgaan" tikt, komt meteen bij het wachtwoord in plaats van te wachten op een code.
    private static let demoDomein = "@mdk.example.test"

    private func vraagCode() {
        if adres.trimmingCharacters(in: .whitespacesAndNewlines).lowercased().hasSuffix(Self.demoDomein) {
            naarWachtwoord()
            return
        }
        doe {
            try await sessie.vraagCode(email: adres)
            // Voor elk adres precies hetzelfde scherm, zonder melding: zo verklapt het niet of het bekend is.
            code = ""; melding = nil; stap = .code; focus = .code
        }
    }

    private func bevestigCode() {
        doe {
            try await sessie.bevestigCode(email: adres, code: code)
            code = ""
        }
    }

    private func naarWachtwoord() {
        // Hetzelfde e-mailveld als voor de code: eerst het adres, dan de keuze tussen code en wachtwoord.
        guard adres.count <= 254, adres.range(of: #"^[^\s@]+@[^\s@]+\.[^\s@]+$"#, options: .regularExpression) != nil else {
            focus = .adres
            toon(t("Typ eerst je e-mailadres, bijvoorbeeld jouw@email.be."), fout: true)
            return
        }
        wachtwoord = ""; melding = nil; stap = .wachtwoord; focus = .wachtwoord
    }

    private func logInMetWachtwoord() {
        doe {
            do { try await sessie.meldAan(email: adres, wachtwoord: wachtwoord) }
            catch { wachtwoord = ""; throw error }
            wachtwoord = ""
        }
    }
}

// MARK: - Een eigen wachtwoord kiezen na een tijdelijk wachtwoord

/// Verplicht na een aanmelding met een tijdelijk wachtwoord (user_metadata.wachtwoord_tijdelijk), zoals de stap
/// "stap-kies-wachtwoord" van app/login.html: geen knop om over te slaan, wel "Uitloggen".
/// Het bewaren zelf is AccountAuth.kiesWachtwoord (dezelfde regels en meldingen als auth-core.js).
struct InlogKiesWachtwoordScherm: View {
    @EnvironmentObject private var sessie: Sessie
    private enum Veld { case nieuw, herhaal }
    @State private var nieuw = ""
    @State private var herhaal = ""
    @State private var bezig = false
    @State private var melding: String?
    @State private var meldingIsFout = false
    @FocusState private var focus: Veld?
    @Environment(\.accessibilityReduceMotion) private var stil

    var body: some View {
        ZStack {
            InlogAchtergrond().ignoresSafeArea()
            GeometryReader { ruimte in
                ScrollViewReader { lezer in
                ScrollView {
                    VStack(spacing: 0) {
                        InlogKop()
                        Text(t("Kies nu je eigen wachtwoord. Je tijdelijke wachtwoord werkt daarna niet meer."))
                            .font(.tekst(16)).foregroundStyle(Kleur.dim).lineSpacing(5).multilineTextAlignment(.center)
                            .fixedSize(horizontal: false, vertical: true).padding(.bottom, 28)
                        VStack(spacing: 12) {
                            InlogLabel(tekst: t("Nieuw wachtwoord"))
                            SecureField("", text: $nieuw).textContentType(.newPassword)
                                .submitLabel(.next).onSubmit { focus = .herhaal }
                                .onChange(of: nieuw) { _, w in if w.count > AccountAuth.wachtwoordMax { nieuw = String(w.prefix(AccountAuth.wachtwoordMax)) } }
                                .focused($focus, equals: .nieuw).disabled(bezig)
                                .modifier(InlogVeld()).accessibilityLabel(t("Nieuw wachtwoord"))
                            InlogLabel(tekst: t("Herhaal je wachtwoord"))
                            SecureField("", text: $herhaal).textContentType(.newPassword)
                                .submitLabel(.go).onSubmit(bewaar)
                                .onChange(of: herhaal) { _, w in if w.count > AccountAuth.wachtwoordMax { herhaal = String(w.prefix(AccountAuth.wachtwoordMax)) } }
                                .focused($focus, equals: .herhaal).disabled(bezig)
                                .modifier(InlogVeld()).accessibilityLabel(t("Herhaal je wachtwoord"))
                            Button(action: bewaar) { Text(bezig ? t("Bezig…") : t("Wachtwoord bewaren")) }.buttonStyle(InlogKnop()).disabled(bezig).modifier(InlogKnopPlek())
                        }
                        InlogMelding(tekst: melding, fout: meldingIsFout).padding(.top, 12)
                        Button(t("Uitloggen")) { Task { await sessie.meldAf() } }
                            .buttonStyle(InlogStilKnop()).disabled(bezig).padding(.top, 12)
                    }
                    .frame(maxWidth: 380)
                    .padding(.horizontal, 20).padding(.vertical, 40)
                    .frame(maxWidth: .infinity, minHeight: ruimte.size.height)
                }
                .scrollDismissesKeyboard(.interactively)
                // Een melding staat onder de knop. Ook met het toetsenbord open komt ze in beeld.
                .onChange(of: melding) { _, nieuw in
                    guard nieuw != nil else { return }
                    Task { @MainActor in
                        try? await Task.sleep(for: .milliseconds(100))
                        withAnimation(stil ? nil : .easeOut(duration: 0.25)) { lezer.scrollTo(InlogMelding.id, anchor: .bottom) }
                    }
                }
                .onReceive(NotificationCenter.default.publisher(for: UIResponder.keyboardDidShowNotification)) { _ in
                    withAnimation(stil ? nil : .easeOut(duration: 0.25)) { lezer.scrollTo(InlogKnopPlek.id, anchor: .bottom) }
                }
                }
            }
        }
    }

    private func toon(_ tekst: String, fout: Bool) { melding = tekst; meldingIsFout = fout; InlogMelding.lees(tekst, fout: fout) }

    private func bewaar() {
        guard !bezig else { return }
        bezig = true; melding = nil
        Task {
            defer { bezig = false }
            do {
                try await AccountAuth(sessie: sessie).kiesWachtwoord(nieuw, herhaal: herhaal)
                nieuw = ""; herhaal = ""; focus = nil
                toon(t("Je wachtwoord is bewaard."), fout: false)
                // Daarna gaat de app verder, zoals next() in login.js.
                sessie.wachtwoordGekozen()
            } catch {
                toon(error.localizedDescription.isEmpty ? t("Je wachtwoord kon niet worden bewaard. Probeer opnieuw.") : error.localizedDescription, fout: true)
            }
        }
    }
}

// MARK: - Vorm

/// Bovenaan het inlogscherm: logo, de regel eronder en het grote woord.
private struct InlogKop: View {
    var body: some View {
        Image("Logo").resizable().scaledToFit().frame(height: 46).padding(.bottom, 14)
            .accessibilityLabel("MDK Personal Coaching")
        // De naam van het merk, met ruimte tussen de letters zoals in het logo.
        Text(verbatim: "MEER DAN KRACHTTRAINING").font(.tekst(13, .semibold)).tracking(2.6).foregroundStyle(Kleur.dim)
            .multilineTextAlignment(.center).fixedSize(horizontal: false, vertical: true).padding(.bottom, 30)
            .accessibilityLabel("Meer Dan Krachttraining")
        Text(t("Welkom").uppercased()).font(.kop(64)).tracking(0.6).lineLimit(1).minimumScaleFactor(0.6)
            .foregroundStyle(LinearGradient.titel)
            .padding(.bottom, 16).accessibilityLabel(t("Welkom")).accessibilityAddTraits(.isHeader)
    }
}

/// Het woord boven een veld.
private struct InlogLabel: View {
    let tekst: String
    var body: some View { Text(tekst).font(.tekst(15, .medium)).foregroundStyle(Kleur.dim).multilineTextAlignment(.center) }
}

/// De melding meteen onder de knop, rood bij een fout: daar blijft ze in beeld, ook met het toetsenbord open op een
/// kleine telefoon. De schermlezer leest ze voor.
private struct InlogMelding: View {
    static let id = "inlog-melding"
    let tekst: String?
    let fout: Bool
    private static func zin(_ tekst: String, fout: Bool) -> String { fout ? t("Fout: {tekst}", ["tekst": tekst]) : tekst }
    /// Elke melding wordt voorgelezen, ook als dezelfde twee keer na elkaar komt.
    static func lees(_ tekst: String, fout: Bool) { AccessibilityNotification.Announcement(zin(tekst, fout: fout)).post() }
    var body: some View {
        if let tekst, !tekst.isEmpty {
            Text(tekst).font(.tekst(15)).lineSpacing(4).multilineTextAlignment(.center)
                .foregroundStyle(fout ? Kleur.fout : Kleur.dim)
                .fixedSize(horizontal: false, vertical: true).padding(.top, 4).padding(.bottom, 10)
                .accessibilityLabel(Self.zin(tekst, fout: fout)).id(Self.id)
        }
    }
}

private enum InlogTekst {
    /// Een zin uit het woordenboek met één vet stuk: "... een <strong>code</strong> per mail ...".
    static func metVet(_ zin: String, maat: CGFloat) -> Text {
        let begin = zin.components(separatedBy: "<strong>"), einde = begin.last?.components(separatedBy: "</strong>") ?? []
        guard begin.count == 2, einde.count == 2 else { return Text(zin) }
        return Text(begin[0]) + Text(einde[0]).font(.tekst(maat, .semibold)).foregroundColor(Kleur.tekst) + Text(einde[1])
    }
    /// "Inloggen als sam@..." met het adres in het wit.
    static func metAdres(_ zin: String, _ adres: String) -> Text {
        Text(zin + " ") + Text(adres).font(.tekst(15, .semibold)).foregroundColor(Kleur.tekst)
    }
    /// Een kleinere regel onder of boven het formulier.
    static func klein(_ tekst: Text) -> some View {
        tekst.font(.tekst(15)).foregroundStyle(Kleur.dim).lineSpacing(4).multilineTextAlignment(.center).fixedSize(horizontal: false, vertical: true)
    }
}

/// De hoofdknop van een stap: daarheen schuift de pagina als het toetsenbord opent (met wat lucht eronder).
private struct InlogKnopPlek: ViewModifier {
    static let id = "inlog-knop"
    func body(content: Content) -> some View {
        content.padding(.bottom, 12).id(Self.id).padding(.bottom, -12)
    }
}

/// Een veld van het inlogscherm: gecentreerde tekst, donker vlak met een rand die geel wordt bij invoer.
private struct InlogVeld: ViewModifier {
    var code = false
    @FocusState private var actief: Bool

    func body(content: Content) -> some View {
        content
            .font(code ? .tekst(28, .semibold) : .tekst(17)).tracking(code ? 10 : 0)
            .multilineTextAlignment(.center).foregroundStyle(Kleur.tekst).tint(Kleur.accent)
            .focused($actief)
            .padding(.horizontal, 22).frame(maxWidth: .infinity, minHeight: 58)
            .background(Kleur.veld)
            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(actief ? Kleur.accent : Kleur.lijn, lineWidth: actief ? 2 : 1))
            .shadow(color: actief ? Kleur.accent.opacity(0.15) : .clear, radius: 15)
    }
}

/// De knop van het inlogscherm: geel, dezelfde als de hoofdknop op elk ander scherm.
private struct InlogKnop: ButtonStyle {
    @Environment(\.isEnabled) private var actief
    func makeBody(configuration: Configuration) -> some View {
        HoofdKnop().makeBody(configuration: configuration).opacity(actief ? 1 : 0.55)
    }
}

private struct InlogStilKnop: ButtonStyle {
    @Environment(\.isEnabled) private var actief
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.tekst(16, .medium))
            .foregroundStyle(configuration.isPressed ? Kleur.tekst : Color(hex: 0xcfcfcf))
            .multilineTextAlignment(.center)
            .padding(.horizontal, 12).frame(maxWidth: .infinity, minHeight: 44)
            .opacity(actief ? 1 : 0.55)
            .contentShape(Rectangle())
    }
}

/// De achtergrond van het inlogscherm: bijna zwart, twee zachte lichtvlekken en een stil sterrenveld.
private struct InlogAchtergrond: View {
    var body: some View {
        ZStack {
            Kleur.bg
            GeometryReader { g in
                let maat = max(g.size.width, g.size.height)
                RadialGradient(colors: [Kleur.accent.opacity(0.07), .clear], center: UnitPoint(x: 0.2, y: 0), startRadius: 0, endRadius: maat * 0.5)
                RadialGradient(colors: [Kleur.accent.opacity(0.05), .clear], center: UnitPoint(x: 0.8, y: 1), startRadius: 0, endRadius: maat * 0.5)
            }
            Canvas { doek, maat in
                // Vaste plaatsen: het veld ziet er bij elke start hetzelfde uit en beweegt niet.
                var zaad: UInt64 = 20261214
                func volgend() -> Double {
                    zaad = zaad &* 6364136223846793005 &+ 1442695040888963407
                    return Double((zaad >> 33) % 10_000) / 10_000
                }
                for _ in 0..<70 {
                    let x = volgend() * maat.width, y = volgend() * maat.height
                    let straal = 0.6 + volgend() * 1.6, helder = 0.15 + volgend() * 0.5
                    let warm = volgend() > 0.6
                    let vlak = CGRect(x: x - straal, y: y - straal, width: straal * 2, height: straal * 2)
                    if straal > 1.7 {
                        doek.fill(Path(ellipseIn: vlak.insetBy(dx: -straal * 2, dy: -straal * 2)), with: .color((warm ? Color(hex: 0xf9d441) : .white).opacity(helder * 0.12)))
                    }
                    doek.fill(Path(ellipseIn: vlak), with: .color((warm ? Color(hex: 0xf3e7a0) : .white).opacity(helder)))
                }
            }
            .accessibilityHidden(true)
        }
    }
}
