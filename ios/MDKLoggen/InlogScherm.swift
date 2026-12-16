// Het inlogscherm, zoals app/login.html met assets/ui/login.css: donker, gecentreerd, een groot woord in de smalle
// letter en een rustig sterrenveld erachter. Een code per mail is de gewone weg, een wachtwoord de tweede.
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
    @FocusState private var focus: Stap?

    private var adres: String { email.trimmingCharacters(in: .whitespacesAndNewlines) }

    var body: some View {
        ZStack {
            InlogAchtergrond().ignoresSafeArea()
            GeometryReader { ruimte in
                ScrollViewReader { lezer in
                ScrollView {
                    VStack(spacing: 0) {
                        InlogKop()

                        if stap != .wachtwoord {
                            (Text("Vul je e-mailadres in om toegang te krijgen tot je persoonlijke portaal. Je krijgt een ")
                             + Text("inlogcode").font(.tekst(15, .semibold)).foregroundColor(Kleur.tekst)
                             + Text(" per mail, een wachtwoord heb je niet nodig."))
                                .font(.tekst(15)).foregroundStyle(Kleur.dim).lineSpacing(8).multilineTextAlignment(.center)
                                .fixedSize(horizontal: false, vertical: true).padding(.bottom, 36)
                        }

                        if Omgeving.isLokaal {
                            Text("LOKAAL · TESTDATA").font(.tekst(10, .semibold)).tracking(1).foregroundStyle(Kleur.accent.opacity(0.7)).padding(.bottom, 14)
                        }

                        VStack(spacing: 12) {
                            switch stap {
                            case .adres: stapAdres
                            case .wachtwoord: stapWachtwoord
                            case .code: stapCode
                            }
                        }

                        if let melding, !melding.isEmpty {
                            Text(melding).font(.tekst(13)).lineSpacing(5).multilineTextAlignment(.center)
                                .foregroundStyle(meldingIsFout ? Kleur.fout : Kleur.dim)
                                .fixedSize(horizontal: false, vertical: true).padding(.top, 18)
                                .accessibilityLabel(meldingIsFout ? "Fout: \(melding)" : melding)
                        }
                    }
                    .frame(maxWidth: 380)
                    .padding(.horizontal, 20).padding(.vertical, 40)
                    .frame(maxWidth: .infinity, minHeight: ruimte.size.height)
                }
                .scrollDismissesKeyboard(.interactively)
                // Het toetsenbord mag het veld en de knop van de stap niet bedekken: zodra het open is, schuift de
                // pagina tot de knop erboven staat (het veld staat er net boven).
                .onReceive(NotificationCenter.default.publisher(for: UIResponder.keyboardDidShowNotification)) { _ in
                    withAnimation(.easeOut(duration: 0.25)) { lezer.scrollTo(InlogKnopPlek.id, anchor: .bottom) }
                }
                .onChange(of: stap) { _, _ in
                    Task { @MainActor in
                        try? await Task.sleep(for: .milliseconds(350))
                        withAnimation(.easeOut(duration: 0.25)) { lezer.scrollTo(InlogKnopPlek.id, anchor: .bottom) }
                    }
                }
                }
            }
        }
    }

    // MARK: de drie stappen

    @ViewBuilder private var stapAdres: some View {
        veldLabel("E-mailadres")
        TextField("", text: $email, prompt: Text("jouw@email.be").foregroundColor(Color(hex: 0x858585)))
            .textContentType(.username).keyboardType(.emailAddress).textInputAutocapitalization(.never).autocorrectionDisabled()
            .submitLabel(.go).onSubmit { vraagCode() }
            .focused($focus, equals: .adres).disabled(bezig)
            .modifier(InlogVeld()).accessibilityLabel("E-mailadres")
        Button(action: vraagCode) { Text("Doorgaan") }.buttonStyle(InlogKnop()).disabled(bezig).modifier(InlogKnopPlek())
        Button("Inloggen met wachtwoord", action: naarWachtwoord).buttonStyle(InlogStilKnop()).disabled(bezig)
    }

    @ViewBuilder private var stapWachtwoord: some View {
        (Text("Inloggen als ") + Text(adres).font(.tekst(13, .semibold)).foregroundColor(Kleur.tekst))
            .font(.tekst(13)).foregroundStyle(Kleur.dim).multilineTextAlignment(.center)
            .fixedSize(horizontal: false, vertical: true).padding(.bottom, 2)
        veldLabel("Wachtwoord")
        SecureField("", text: $wachtwoord)
            .textContentType(.password).submitLabel(.go).onSubmit { logInMetWachtwoord() }
            .onChange(of: wachtwoord) { _, nieuw in if nieuw.count > 72 { wachtwoord = String(nieuw.prefix(72)) } }
            .focused($focus, equals: .wachtwoord).disabled(bezig)
            .modifier(InlogVeld()).accessibilityLabel("Wachtwoord")
        Button(action: logInMetWachtwoord) { Text("Inloggen") }.buttonStyle(InlogKnop()).disabled(bezig).modifier(InlogKnopPlek())
        Button("Inloggen met een code") {
            wachtwoord = ""; melding = nil; stap = .adres; focus = .adres
        }
        .buttonStyle(InlogStilKnop()).disabled(bezig)
    }

    @ViewBuilder private var stapCode: some View {
        veldLabel("Code uit je mail")
        // Zoals de web-app: 6 tot 8 cijfers (assets/services/auth-core.js), dus niet vanzelf versturen bij 6.
        // De knop blijft boven het cijferblok; "Klaar" op de balk erboven sluit het blok.
        TextField("", text: $code, prompt: Text("••••••").foregroundColor(Color(hex: 0x858585)))
            .textContentType(.oneTimeCode).keyboardType(.numberPad)
            .onChange(of: code) { _, nieuw in
                let cijfers = String(nieuw.filter(\.isNumber).prefix(8))
                if cijfers != nieuw { code = cijfers }
            }
            .focused($focus, equals: .code).disabled(bezig)
            .modifier(InlogVeld(code: true)).accessibilityLabel("Code uit je mail")
        Button(action: bevestigCode) { Text("Inloggen") }.buttonStyle(InlogKnop()).disabled(bezig).modifier(InlogKnopPlek())
        Button("Ander e-mailadres") {
            code = ""; melding = nil; stap = .adres; focus = .adres
        }
        .buttonStyle(InlogStilKnop()).disabled(bezig)
        (Text("We stuurden een code naar ") + Text(adres).font(.tekst(13, .semibold)).foregroundColor(Kleur.tekst))
            .font(.tekst(13)).foregroundStyle(Kleur.dim).multilineTextAlignment(.center)
            .fixedSize(horizontal: false, vertical: true).padding(.top, 6)
    }

    private func veldLabel(_ tekst: String) -> some View {
        Text(tekst.uppercased()).font(.tekst(10, .semibold)).tracking(1.6).foregroundStyle(Color(hex: 0x969c96))
    }

    // MARK: acties

    private func toon(_ tekst: String?, fout: Bool = false) { melding = tekst; meldingIsFout = fout }

    private func doe(_ werk: @escaping () async throws -> Void) {
        guard !bezig else { return }
        bezig = true
        Task {
            defer { bezig = false }
            do { try await werk() }
            catch { toon(error.localizedDescription.isEmpty ? "Deze actie is mislukt. Probeer opnieuw." : error.localizedDescription, fout: true) }
        }
    }

    private func vraagCode() {
        doe {
            try await sessie.vraagCode(email: adres)
            code = ""; stap = .code; focus = .code
            toon("Als dit adres bekend is, ontvang je een code. Vul de code uit je nieuwste mail hierboven in.")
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
            toon("Vul een geldig e-mailadres in.", fout: true)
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
/// "stap-kies-wachtwoord" van app/login.html: geen knop om over te slaan, wel "Uitloggen / ander account".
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

    var body: some View {
        ZStack {
            InlogAchtergrond().ignoresSafeArea()
            GeometryReader { ruimte in
                ScrollViewReader { lezer in
                ScrollView {
                    VStack(spacing: 0) {
                        InlogKop()
                        Text("Kies nu je eigen wachtwoord. Je tijdelijke wachtwoord werkt daarna niet meer.")
                            .font(.tekst(15)).foregroundStyle(Kleur.dim).lineSpacing(8).multilineTextAlignment(.center)
                            .fixedSize(horizontal: false, vertical: true).padding(.bottom, 36)
                        VStack(spacing: 12) {
                            label("Nieuw wachtwoord")
                            SecureField("", text: $nieuw).textContentType(.newPassword)
                                .submitLabel(.next).onSubmit { focus = .herhaal }
                                .onChange(of: nieuw) { _, w in if w.count > AccountAuth.wachtwoordMax { nieuw = String(w.prefix(AccountAuth.wachtwoordMax)) } }
                                .focused($focus, equals: .nieuw).disabled(bezig)
                                .modifier(InlogVeld()).accessibilityLabel("Nieuw wachtwoord")
                            label("Herhaal je wachtwoord")
                            SecureField("", text: $herhaal).textContentType(.newPassword)
                                .submitLabel(.go).onSubmit(bewaar)
                                .onChange(of: herhaal) { _, w in if w.count > AccountAuth.wachtwoordMax { herhaal = String(w.prefix(AccountAuth.wachtwoordMax)) } }
                                .focused($focus, equals: .herhaal).disabled(bezig)
                                .modifier(InlogVeld()).accessibilityLabel("Herhaal je wachtwoord")
                            Button(action: bewaar) { Text("Wachtwoord bewaren") }.buttonStyle(InlogKnop()).disabled(bezig).modifier(InlogKnopPlek())
                        }
                        if let melding, !melding.isEmpty {
                            Text(melding).font(.tekst(13)).lineSpacing(5).multilineTextAlignment(.center)
                                .foregroundStyle(meldingIsFout ? Kleur.fout : Kleur.dim)
                                .fixedSize(horizontal: false, vertical: true).padding(.top, 18)
                                .accessibilityLabel(meldingIsFout ? "Fout: \(melding)" : melding)
                        }
                        Button("Uitloggen / ander account") { Task { await sessie.meldAf() } }
                            .buttonStyle(InlogStilKnop()).disabled(bezig).padding(.top, 12)
                    }
                    .frame(maxWidth: 380)
                    .padding(.horizontal, 20).padding(.vertical, 40)
                    .frame(maxWidth: .infinity, minHeight: ruimte.size.height)
                }
                .scrollDismissesKeyboard(.interactively)
                .onReceive(NotificationCenter.default.publisher(for: UIResponder.keyboardDidShowNotification)) { _ in
                    withAnimation(.easeOut(duration: 0.25)) { lezer.scrollTo(InlogKnopPlek.id, anchor: .bottom) }
                }
                }
            }
        }
    }

    private func label(_ tekst: String) -> some View {
        Text(tekst.uppercased()).font(.tekst(10, .semibold)).tracking(1.6).foregroundStyle(Color(hex: 0x969c96))
    }

    private func bewaar() {
        guard !bezig else { return }
        bezig = true; melding = nil
        Task {
            defer { bezig = false }
            do {
                try await AccountAuth(sessie: sessie).kiesWachtwoord(nieuw, herhaal: herhaal)
                nieuw = ""; herhaal = ""; focus = nil
                melding = "Je wachtwoord is bewaard."; meldingIsFout = false
                // Daarna gaat de app verder, zoals next() in login.js.
                sessie.wachtwoordGekozen()
            } catch {
                melding = error.localizedDescription.isEmpty ? "Je wachtwoord kon niet worden bewaard. Probeer opnieuw." : error.localizedDescription
                meldingIsFout = true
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
        Text("MEER DAN KRACHTTRAINING").font(.tekst(11, .semibold)).tracking(3.85).foregroundStyle(Kleur.dim)
            .lineLimit(1).minimumScaleFactor(0.7).padding(.bottom, 36)
        Text("WELKOM").font(.kop(64)).tracking(0.6)
            .foregroundStyle(LinearGradient(colors: [.white, Color(hex: 0x888888)], startPoint: .top, endPoint: .bottom))
            .padding(.bottom, 20).accessibilityAddTraits(.isHeader)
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
            .font(code ? .tekst(28, .semibold) : .tekst(16)).tracking(code ? 10 : 0)
            .multilineTextAlignment(.center).foregroundStyle(Kleur.tekst).tint(Kleur.accent)
            .focused($actief)
            .padding(.horizontal, 22).frame(maxWidth: .infinity, minHeight: 58)
            .background(Kleur.veld)
            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(actief ? Kleur.accent : Kleur.lijn, lineWidth: actief ? 2 : 1))
            .shadow(color: actief ? Kleur.accent.opacity(0.15) : .clear, radius: 15)
    }
}

/// De knop van het inlogscherm: een donkere kaart met een rand, hoofdletters met ruimte ertussen.
private struct InlogKnop: ButtonStyle {
    @Environment(\.isEnabled) private var actief
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.tekst(14, .semibold)).tracking(1.4).textCase(.uppercase).foregroundStyle(Kleur.tekst)
            .padding(.horizontal, 24).frame(maxWidth: .infinity, minHeight: 56)
            .background(Kleur.kaart)
            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(configuration.isPressed ? Kleur.accent : Kleur.lijn, lineWidth: 1))
            .opacity(actief ? 1 : 0.55)
            .contentShape(Rectangle())
    }
}

private struct InlogStilKnop: ButtonStyle {
    @Environment(\.isEnabled) private var actief
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.tekst(11, .semibold)).tracking(2.2).textCase(.uppercase)
            .foregroundStyle(configuration.isPressed ? Kleur.tekst : Kleur.dim)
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
