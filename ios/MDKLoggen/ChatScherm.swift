// Jouw MDK'tje, het scherm: het figuurtje naast de titel, het gesprek in ballonnen, de eerdere gesprekken, en onderaan
// de foto, het invoerveld en de verzendknop. Zelfde opbouw als app/vraag.html (vraag.js en vraag.css) in de web-app.
// Het gesprek begint met één bericht van het MDK'tje, zonder knoppen eronder (ChatOpening.swift, nr. 7).
// De regels en het netwerk staan in ChatModel.swift, de kaarten van voorstellen en acties in ChatKaarten.swift,
// voeding loggen in ChatVoeding.swift, een training in ChatTraining.swift, een schermafbeelding in ChatOvername.swift.
// Het figuurtje in de kop volgt het gesprek zoals in vraag.js: het zwaait bij het openen, leest mee terwijl de klant
// typt, denkt na zolang het antwoord onderweg is, en speelt één keer een gebaar bij het resultaat (praten bij een
// antwoord, een lampje bij een voorstel of een actie, schouders ophalen bij een storing, een vinkje na Toepassen).
import SwiftUI
import PhotosUI

struct ChatScherm: View {
    @EnvironmentObject private var sessie: Sessie
    @StateObject private var model = ChatModel()
    /// Het figuurtje in de kop: groet bij het openen, denkt na terwijl het antwoord komt.
    @StateObject private var figuur = MDKtjeSpeler()
    @StateObject private var toetsenbord = ChatToetsenbord()
    @StateObject private var voeding = ChatVoedingStroom()
    @State private var fotoStroom: ChatFotoStroom?
    @State private var vraag = ""
    @State private var gekozen: PhotosPickerItem?
    @State private var fotoKeuze = false
    @State private var bibliotheek = false
    @State private var camera = false
    @State private var gegroet = false
    @State private var onderkant: CGFloat = 0
    @FocusState private var focus: Bool
    @Environment(\.accessibilityReduceMotion) private var stil
    @Environment(\.dynamicTypeSize) private var letters
    @Environment(\.scenePhase) private var fase

    /// De basis van het figuurtje: nadenken zolang een antwoord onderweg is (niet tijdens het welkom), meelezen
    /// terwijl de klant typt, anders rust.
    private var basis: MDKtjeStand {
        model.bezig && !model.welkomBezig ? .denkt : vraag.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? .rust : .typen
    }
    /// De suggesties in het lege veld: zolang de klant in dit gesprek nog niets vroeg en niets typte.
    private var tips: Bool {
        model.stand == .klaar && model.beschikbaar && !model.bezig && model.bijlage == nil && vraag.isEmpty && !model.gevraagd
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            kop
            switch model.stand {
            case .laden:
                ProgressView().tint(Kleur.accent).frame(maxWidth: .infinity, maxHeight: .infinity).accessibilityLabel(t("Laden…"))
            case .fout(let tekst):
                ScrollView { PaginaFout(tekst: tekst) { model.stand = .laden; Task { await model.start(sessie) } }.padding(.top, 8) }
            case .toestemming:
                ScrollView {
                    ChatToestemming(soort: .logboek, bezig: model.bezig, fout: model.fout, ja: { Task { await model.zetAan(sessie) } }).padding(.top, 8).padding(.bottom, 12)
                }
            case .klaar:
                gesprek
                onder
            }
        }
        .padding(.horizontal, 20).padding(.top, 10).padding(.bottom, 10)
        // Het scherm blijft boven het toetsenbord: titel, gesprek en invoer staan samen in beeld.
        .padding(.bottom, max(0, onderkant - toetsenbord.top))
        .background(GeometryReader { g in Color.clear.preference(key: ChatOnderkant.self, value: g.frame(in: .global).maxY) })
        .onPreferenceChange(ChatOnderkant.self) { onderkant = $0 }
        .animation(stil ? nil : .easeOut(duration: 0.22), value: toetsenbord.top)
        // iOS zelf schuift hier niet mee: twee regelingen samen duwden de invoer even tot onder de titel.
        .ignoresSafeArea(.keyboard, edges: .bottom)
        .pagina()
        .navigationDestination(isPresented: $model.paneelOpen) { ChatGesprekkenScherm(model: model) { focus = true } }
        .task { if model.stand == .laden { await model.start(sessie) } }
        .onChange(of: fase) { if fase == .active { model.verversOpening(sessie) } }
        .onAppear {
            voeding.koppel(sessie)
            if !gegroet { gegroet = true; figuur.speel(.groet) }
        }
        // Een gebaar bij het resultaat wisselt meteen de basis mee: van nadenken rechtstreeks naar het antwoord.
        .onChange(of: ChatFiguurStaat(basis: basis, nr: model.gebaarNr)) { oud, nieuw in
            if nieuw.nr != oud.nr { figuur.speel(model.gebaarStand, basis: nieuw.basis) } else { figuur.zetBasis(nieuw.basis) }
        }
        .onChange(of: model.vraagVoeding) {
            guard let s = model.vraagVoeding else { return }
            model.vraagVoeding = nil
            openVoeding(s)
        }
        .onChange(of: gekozen) {
            guard let item = gekozen else { return }
            gekozen = nil
            Task { model.kiesFoto(try? await item.loadTransferable(type: Data.self)) }
        }
        .confirmationDialog(t("Foto meesturen"), isPresented: $fotoKeuze, titleVisibility: .hidden) {
            Button(t("Foto nemen")) { camera = true }
            Button(t("Kies uit je bibliotheek")) { bibliotheek = true }
            Button(t("Annuleren"), role: .cancel) {}
        }
        .photosPicker(isPresented: $bibliotheek, selection: $gekozen, matching: .images, photoLibrary: .shared())
        .fullScreenCover(isPresented: $camera) {
            ChatCamera { beeld in
                camera = false
                if let beeld { model.kiesBeeld(beeld) }
            }
            .ignoresSafeArea()
        }
        .sheet(isPresented: $voeding.open, onDismiss: { voeding.naSluiten() }) { ChatPortieBlad(stroom: voeding) }
        .background { if let f = fotoStroom { Color.clear.modifier(ChatFotoBladHouder(model: f.model)) } }
    }

    // MARK: voeding loggen

    /// Het blad bij een kaart "Voeding loggen": een foto gaat naar het blad van een maaltijdfoto, een beschrijving
    /// wordt meteen verwerkt, zonder beschrijving opent het lege blad.
    private func openVoeding(_ s: ChatActieSleutel) {
        guard let actie = model.actie(s) else { return }
        if actie["foto"].bool == true {
            let stroom = fotoStroom ?? ChatFotoStroom(sessie: sessie)
            if fotoStroom == nil { fotoStroom = stroom }
            stroom.bewaard = { plek, data in model.voedingGelogd(plek, data, sessie) }
            // Het beeld zelf staat alleen in het gesprek zolang het scherm open is: bij de vraag vlak voor dit antwoord.
            var beeld: UIImage?
            if let i = model.berichten.firstIndex(where: { $0.id == s.bericht }), i > 0, model.berichten[i - 1].rol == "user" { beeld = model.berichten[i - 1].beeld }
            if !stroom.open(s, beeld: beeld) {
                model.werkBij(s, sessie) { $0["stand"] = "gesloten" }
                model.fout = t("Deze foto staat niet meer klaar. Stuur ze opnieuw.")
            }
            return
        }
        voeding.bewaard = { data in model.voedingGelogd(s, data, sessie) }
        let tekst = actie["tekst"].tekst ?? ""
        if tekst.isEmpty { voeding.toon() } else { voeding.verwerkTekst(tekst, maaltijd: actie["maaltijd"].tekst, sessie) }
    }

    private func snelStart(training: Bool) {
        guard let s = model.snelStart(training: training, sessie) else { return }
        if !training { openVoeding(s) }
    }

    // MARK: de kop

    private var kop: some View {
        ViewThatFits(in: .horizontal) {
            HStack(alignment: .center, spacing: 10) { titel(krimp: false); Spacer(minLength: 4); kopKnoppen }
            VStack(alignment: .leading, spacing: 0) { titel(krimp: true); kopKnoppen }
        }
        .padding(.top, 6).padding(.bottom, 10)
    }
    private func titel(krimp: Bool) -> some View {
        HStack(spacing: 10) {
            MDKtjeFiguur(grootte: 54, speler: figuur)
            Text(t("Jouw MDK’tje").uppercased()).font(.kop(44)).lineLimit(1).minimumScaleFactor(krimp ? 0.5 : 1)
                .foregroundStyle(LinearGradient.titel)
                .accessibilityLabel(t("Jouw MDK’tje")).accessibilityAddTraits(.isHeader)
        }
    }
    /// Met de lijst uit de databank staat hier Gesprekken (Nieuw gesprek zit dan in de lijst); zonder lijst Nieuw gesprek.
    @ViewBuilder private var kopKnoppen: some View {
        if model.stand == .klaar, !model.bezig {
            if let lijst = model.gesprekken {
                if !lijst.isEmpty || model.gevraagd { kopKnop(t("Gesprekken")) { focus = false; model.fout = nil; model.paneelOpen = true } }
            } else if model.gevraagd {
                kopKnop(t("Nieuw gesprek")) { model.nieuw(sessie); focus = true }
            }
        }
    }
    private func kopKnop(_ tekst: String, _ actie: @escaping () -> Void) -> some View {
        Button(action: actie) { Text(tekst).font(.tekst(15)).underline().foregroundStyle(Kleur.dim).lineLimit(1).frame(minWidth: 44, minHeight: 44, alignment: .trailing).contentShape(Rectangle()) }.buttonStyle(.plain)
    }

    private func foutVak(_ tekst: String) -> some View {
        Text(tekst).font(.tekst(15)).foregroundStyle(Color(hex: 0xffb8ad)).fixedSize(horizontal: false, vertical: true)
            .padding(.horizontal, 12).padding(.vertical, 10).frame(maxWidth: .infinity, alignment: .leading)
            .background(Color(hex: 0x351d1c)).clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(Color(hex: 0x8c4b48), lineWidth: 1))
            .accessibilityLabel(t("Fout: {tekst}", ["tekst": tekst]))
    }

    // MARK: het gesprek

    private var gesprek: some View {
        ScrollViewReader { rol in
            ScrollView {
                VStack(spacing: 10) {
                    let lijst = model.berichten
                    ForEach(Array(lijst.enumerated()), id: \.element.id) { i, bericht in
                        // De kleine figuurtjes wisselen af: het hoeveelste antwoord in het gesprek bepaalt welk.
                        ChatBallon(bericht: bericht, nr: lijst[..<i].filter { $0.rol == "assistant" }.count, model: model, openVoeding: openVoeding).id(bericht.id)
                    }
                    if model.bezig {
                        ChatWachtBallon(tekst: lijst.last?.foto.bool == true ? t("Ik bekijk je foto…") : t("Even denken…"), nr: lijst.filter { $0.rol == "assistant" }.count).id("wacht")
                    }
                    Color.clear.frame(height: 1).id("einde")
                }
                .padding(.top, 4).padding(.bottom, 10)
            }
            .scrollDismissesKeyboard(.interactively)
            .onChange(of: model.berichten.count) { withAnimation(stil ? nil : .default) { rol.scrollTo("einde", anchor: .bottom) } }
            .onChange(of: model.bezig) { withAnimation(stil ? nil : .default) { rol.scrollTo("einde", anchor: .bottom) } }
            // Typ je een vraag, dan zie je het einde van het gesprek; typ je in een kaart, dan blijft dat veld in beeld.
            .onChange(of: toetsenbord.top) {
                if focus { rol.scrollTo("einde", anchor: .bottom); return }
                Task { try? await Task.sleep(for: .milliseconds(300)); AfwerkingToetsenbord.toonVeld(rustig: stil) }
            }
            // Geen naam op het geheel: iOS maakt er dan één element van, en VoiceOver las enkel "Gesprek" in plaats van de berichten.
            .onAppear { rol.scrollTo("einde", anchor: .bottom) }
        }
    }

    // MARK: de eerdere gesprekken

    // MARK: onderaan: resterende vragen, de melding, de foto en het invoerveld

    private var fotoToestemming: some View {
        ChatToestemming(soort: .foto, bezig: model.bezig, fout: model.fout, ja: {
            Task { if await model.zetFotoAan(sessie), model.bijlage == nil { kiesFoto() } }
        }, nee: { model.fotoVraag = false; model.fout = nil })
    }

    @ViewBuilder private var onder: some View {
        let over = ChatRegels.restTekst(model.rest)
        if !over.isEmpty { Text(over).font(.tekst(14)).foregroundStyle(Kleur.dim).frame(maxWidth: .infinity, alignment: .leading).padding(.bottom, 8) }
        if let fout = model.fout, !model.fotoVraag { foutVak(fout).padding(.bottom, 8) }
        if model.fotoVraag {
            // De eerste keer een foto: eerst de vraag, dan pas de camera of de bibliotheek. Zonder ja gaat er niets weg.
            ViewThatFits(in: .vertical) { fotoToestemming; ScrollView { fotoToestemming } }.layoutPriority(1)
        } else {
            if let bijlage = model.bijlage {
                HStack(spacing: 10) {
                    Image(uiImage: bijlage.beeld).resizable().scaledToFill().frame(width: 56, height: 56).clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                        .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).stroke(Kleur.lijn, lineWidth: 1)).accessibilityLabel(t("Je foto"))
                    Text(t("Foto klaar. Typ er een vraag bij of verstuur.")).font(.tekst(15)).foregroundStyle(Kleur.dim).frame(maxWidth: .infinity, alignment: .leading)
                    Button { model.bijlage = nil } label: { Image(systemName: "xmark").font(.system(size: 15, weight: .medium)).foregroundStyle(Kleur.dim).frame(width: 44, height: 44).contentShape(Rectangle()) }
                        .accessibilityLabel(t("Foto weghalen"))
                }
                .padding(.bottom, 8)
            }
            HStack(alignment: .bottom, spacing: 8) {
                if model.fotoKan {
                    Button { if model.fotoMag == false { model.fout = nil; model.fotoVraag = true } else { kiesFoto() } } label: {
                        Image(systemName: "camera").font(.system(size: 20, weight: .medium)).foregroundStyle(Kleur.opGeel).frame(width: 48, height: 48)
                            .background(Kleur.accent).clipShape(RoundedRectangle(cornerRadius: 13, style: .continuous))
                    }
                    .buttonStyle(.plain).disabled(model.bezig).opacity(model.bezig ? 0.5 : 1).accessibilityLabel(t("Foto meesturen"))
                }
                ZStack(alignment: .topLeading) {
                    TextField("", text: $vraag, prompt: tips ? nil : Text(t("Typ je vraag hier")).foregroundStyle(Kleur.dim), axis: .vertical)
                        .lineLimit(1...4).font(.tekst(17)).foregroundStyle(Kleur.tekst).tint(Kleur.accent).focused($focus)
                        .padding(.horizontal, 14).padding(.vertical, 12).frame(minHeight: 48)
                        .disabled(!model.beschikbaar)
                        .onChange(of: vraag) { if vraag.count > ChatRegels.vraagTekens { vraag = String(vraag.prefix(ChatRegels.vraagTekens)) }; if model.fout != nil, model.beschikbaar { model.fout = nil } }
                        .accessibilityLabel(t("Jouw vraag"))
                    if tips { tipsZin.padding(.leading, 14).padding(.trailing, 8) }
                }
                .background(Kleur.veld).clipShape(RoundedRectangle(cornerRadius: 13, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 13, style: .continuous).stroke(focus ? Kleur.accent : Kleur.lijn, lineWidth: focus ? 2 : 1))
                Button {
                    let tekst = vraag
                    vraag = ""
                    Task { if await !model.stuur(tekst, sessie), vraag.isEmpty { vraag = tekst } }
                } label: {
                    Image(systemName: model.bezig ? "ellipsis" : "arrow.up").font(.system(size: 20, weight: .bold)).foregroundStyle(Kleur.opGeel).frame(width: 48, height: 48)
                        .background(Kleur.accent).clipShape(RoundedRectangle(cornerRadius: 13, style: .continuous))
                }
                .buttonStyle(.plain)
                .disabled(model.bezig || !model.beschikbaar || model.rest == 0).opacity(model.bezig || !model.beschikbaar || model.rest == 0 ? 0.5 : 1)
                .accessibilityLabel(t("Verstuur"))
            }
        }
    }
}

extension ChatScherm {
    /// De klant kiest zelf tussen zijn camera en zijn foto's.
    private func kiesFoto() { if FotoKiezer.cameraKan { fotoKeuze = true } else { bibliotheek = true } }

    /// "Typ je vraag hier, log eten of sport": één zin op de plaats van de voorbeeldtekst. "log eten" en "sport" zijn
    /// een tik; de rest van de zin laat de tik door naar het veld. De zin staat het liefst op één regel, zo nodig iets
    /// kleiner; past dat niet, dan breekt hij na de komma.
    @ViewBuilder var tipsZin: some View {
        Group {
            if letters.isAccessibilitySize {
                // Heel grote letters: elk stuk op zijn eigen regel, zodat niets wegvalt.
                VStack(alignment: .leading, spacing: 0) {
                    tipWoord(t("Typ je vraag hier,"), 16).lineLimit(2).fixedSize(horizontal: false, vertical: true).padding(.top, 12)
                    tipEten(16); tipSport(16)
                }
            } else {
                ViewThatFits(in: .horizontal) {
                    ForEach([16, 15, 14] as [CGFloat], id: \.self) { maat in
                        HStack(spacing: 4) { tipWoord(t("Typ je vraag hier,"), maat); tipEten(maat); tipWoord(t("of"), maat); tipSport(maat) }.frame(minHeight: 48)
                    }
                    VStack(alignment: .leading, spacing: -10) {
                        tipWoord(t("Typ je vraag hier,"), 16).padding(.top, 12)
                        HStack(spacing: 5) { tipEten(16); tipWoord(t("of"), 16); tipSport(16) }
                    }
                }
            }
        }
        .lineLimit(1)
        .accessibilityElement(children: .contain).accessibilityLabel(t("Snel starten"))
    }

    private func tipWoord(_ tekst: String, _ maat: CGFloat) -> some View {
        Text(tekst).font(.tekst(maat)).foregroundStyle(Kleur.dim).allowsHitTesting(false)
    }
    private func tipEten(_ maat: CGFloat) -> some View { tipKnop(t("log eten"), maat, naam: t("Eten loggen")) { snelStart(training: false) } }
    private func tipSport(_ maat: CGFloat) -> some View { tipKnop(t("sport"), maat, naam: t("Training starten")) { snelStart(training: true) } }

    private func tipKnop(_ tekst: String, _ maat: CGFloat, naam: String, _ actie: @escaping () -> Void) -> some View {
        Button(action: actie) {
            Text(tekst).font(.tekst(maat)).underline(color: Kleur.dim).foregroundStyle(Kleur.dim).fixedSize().frame(minHeight: 44)
                // Een kort woord is smaller dan een vinger: het tikvlak loopt er aan beide kanten wat over.
                .padding(.horizontal, 5).contentShape(Rectangle()).padding(.horizontal, -5)
        }
        .buttonStyle(.plain).accessibilityLabel(naam)
    }
}

/// De basis van het figuurtje en het hoeveelste gebaar, samen bekeken: zo speelt een gebaar met de nieuwe basis erbij.
private struct ChatFiguurStaat: Equatable { let basis: MDKtjeStand; let nr: Int }

private struct ChatOnderkant: PreferenceKey {
    static var defaultValue: CGFloat = 0
    static func reduce(value: inout CGFloat, nextValue: () -> CGFloat) { value = max(value, nextValue()) }
}

/// Waar de bovenkant van het toetsenbord staat (in schermcoördinaten), met de balk "Klaar" erbij als die er staat.
/// Zonder toetsenbord: ver onder het scherm.
@MainActor
final class ChatToetsenbord: ObservableObject {
    @Published var top: CGFloat = .greatestFiniteMagnitude
    /// Ligt er een toetsenbord over het scherm? Met een los toetsenbord komt er hoogstens een smalle balk.
    @Published private(set) var open = false
    private var waarnemers: [NSObjectProtocol] = []
    init() {
        let centrum = NotificationCenter.default
        waarnemers.append(centrum.addObserver(forName: UIResponder.keyboardWillChangeFrameNotification, object: nil, queue: .main) { [weak self] melding in
            let vak = (melding.userInfo?[UIResponder.keyboardFrameEndUserInfoKey] as? NSValue)?.cgRectValue
            let scherm = (melding.object as? UIScreen)?.bounds.height ?? .greatestFiniteMagnitude
            Task { @MainActor in
                self?.top = vak.map { $0.height > 0 ? $0.minY - AfwerkingToetsenbord.balkHoogte : .greatestFiniteMagnitude } ?? .greatestFiniteMagnitude
                self?.open = vak.map { $0.height > 100 && $0.minY < scherm } ?? false
            }
        })
        waarnemers.append(centrum.addObserver(forName: UIResponder.keyboardWillHideNotification, object: nil, queue: .main) { [weak self] _ in
            Task { @MainActor in self?.top = .greatestFiniteMagnitude; self?.open = false }
        })
    }
    deinit { waarnemers.forEach(NotificationCenter.default.removeObserver) }
}

/// Eén bericht: de klant rechts in het geel, het MDK'tje links met zijn figuurtje erboven.
struct ChatBallon: View {
    @EnvironmentObject private var sessie: Sessie
    let bericht: ChatBericht
    /// Het hoeveelste antwoord in het gesprek (voor het kleine figuurtje).
    var nr = 0
    @ObservedObject var model: ChatModel
    var openVoeding: (ChatActieSleutel) -> Void = { _ in }
    private var vanMij: Bool { bericht.rol == "user" }
    private var kaarten: Bool { !bericht.voorstellen.isEmpty || !bericht.acties.isEmpty }

    var body: some View {
        HStack(spacing: 0) {
            if vanMij { Spacer(minLength: 40) }
            VStack(alignment: .leading, spacing: 0) {
                if !vanMij { ChatWie(stand: MDKtjeStanden.kleinStand("kalm", nr: nr)) }
                let alleenFoto = bericht.tekst == ChatRegels.fotoTekst
                if vanMij, let beeld = bericht.beeld {
                    Image(uiImage: beeld).resizable().scaledToFill().frame(maxWidth: 220, maxHeight: 260).clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous)).accessibilityLabel(t("Je foto"))
                        .padding(.bottom, alleenFoto ? 0 : 6)
                } else if vanMij, !bericht.foto.isNull, !alleenFoto {
                    Text(t("Foto")).font(.tekst(13, .semibold)).foregroundStyle(Kleur.opGeel).opacity(0.75).padding(.bottom, 4)
                }
                if !(vanMij && bericht.beeld != nil && alleenFoto) {
                    Text(bericht.tekst).font(.tekst(17)).lineSpacing(5).foregroundStyle(vanMij ? Kleur.opGeel : Kleur.tekst).textSelection(.enabled)
                }
                ForEach(Array(bericht.voorstellen.enumerated()), id: \.offset) { nummer, voorstel in
                    ChatVoorstelKaart(voorstel: voorstel, sleutel: "\(bericht.id)-v\(nummer)", model: model,
                                      ja: { Task { await model.pasToe(bericht: bericht.id, nummer: nummer, sessie) } }, nee: { Task { await model.weiger(bericht: bericht.id, nummer: nummer, sessie) } })
                }
                ForEach(Array(bericht.acties.enumerated()), id: \.offset) { nummer, actie in
                    let plek = ChatActieSleutel(bericht: bericht.id, nummer: nummer)
                    ChatActieKaart(sleutel: plek, actie: actie, model: model) { openVoeding(plek) }
                }
            }
            .frame(maxWidth: kaarten ? .infinity : nil, alignment: .leading)
            .padding(.horizontal, 16).padding(.top, 12).padding(.bottom, 14)
            .modifier(ChatVlak(vanMij: vanMij))
            if !vanMij { Spacer(minLength: 40) }
        }
    }
}

/// De vorm van een ballon: het puntje rechtsonder bij de klant, linksonder bij het MDK'tje.
struct ChatVlak: ViewModifier {
    let vanMij: Bool
    func body(content: Content) -> some View {
        let vorm = UnevenRoundedRectangle(topLeadingRadius: 18, bottomLeadingRadius: vanMij ? 18 : 5, bottomTrailingRadius: vanMij ? 5 : 18, topTrailingRadius: 18, style: .continuous)
        content.background(vanMij ? Kleur.accent : Color(hex: 0x1a1a1a)).clipShape(vorm)
            .overlay(vorm.stroke(vanMij ? Color.clear : Color(hex: 0x3a3a3a), lineWidth: 1))
    }
}

/// "MDK'tje" met het kleine figuurtje, boven elk antwoord.
struct ChatWie: View {
    var stand: MDKtjeStand = .kalm
    var body: some View {
        HStack(spacing: 6) {
            MDKtjeStandBeeld(grootte: 22, stand: stand)
            Text(t("MDK’tje")).font(.tekst(13)).foregroundStyle(Kleur.dim)
        }
        .padding(.bottom, 4).accessibilityElement().accessibilityLabel(t("MDK’tje"))
    }
}

struct ChatWachtBallon: View {
    let tekst: String
    var nr = 0
    var body: some View {
        HStack(spacing: 0) {
            VStack(alignment: .leading, spacing: 0) {
                ChatWie(stand: MDKtjeStanden.kleinStand("wipt", nr: nr))
                Text(tekst).font(.tekst(17)).italic().foregroundStyle(Kleur.dim)
            }
            .padding(.horizontal, 16).padding(.top, 12).padding(.bottom, 14)
            .modifier(ChatVlak(vanMij: false))
            Spacer(minLength: 40)
        }
    }
}

/// Een eerder gesprek in de lijst: openen, of verwijderen met een tweede tik.
struct ChatGesprekRij: View {
    let gesprek: ChatGesprek
    let huidig: Bool
    let open: () -> Void
    let verwijder: () -> Void
    @State private var zeker = false
    @Environment(\.dynamicTypeSize) private var letters

    var body: some View {
        let naast = letters.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 0)) : AnyLayout(HStackLayout(spacing: 4))
        naast {
            Button(action: open) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(gesprek.titel).font(.tekst(16, .medium)).foregroundStyle(Kleur.tekst).lineLimit(letters.isAccessibilitySize ? 4 : 2).multilineTextAlignment(.leading)
                    Text(ChatRegels.gesprekDatum(gesprek.gewijzigd)).font(.tekst(14)).foregroundStyle(Kleur.dim)
                }
                .padding(.vertical, 10).frame(maxWidth: .infinity, minHeight: 60, alignment: .leading).padding(.leading, 14).padding(.trailing, 6).contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            Button {
                if zeker { verwijder() } else {
                    zeker = true
                    Task { try? await Task.sleep(nanoseconds: 4_000_000_000); zeker = false }
                }
            } label: {
                Text(zeker ? t("Zeker?") : t("Verwijder")).font(.tekst(14)).underline().foregroundStyle(Kleur.dim).frame(minWidth: 44, minHeight: 44).padding(.horizontal, 12).contentShape(Rectangle())
            }
            .buttonStyle(.plain).accessibilityLabel(zeker ? t("Zeker? Tik nog eens om te verwijderen") : t("Verwijder het gesprek {titel}", ["titel": gesprek.titel]))
        }
        .background(Kleur.kaart).clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).stroke(huidig ? Kleur.accent : Kleur.kaartRand, lineWidth: 1))
    }
}

/// Je eerdere gesprekken, als een pagina bovenop het gesprek: vegen of tikken brengt je terug.
struct ChatGesprekkenScherm: View {
    @EnvironmentObject private var sessie: Sessie
    @ObservedObject var model: ChatModel
    let begonnen: () -> Void

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 8) {
                PaginaKop(titel: t("Gesprekken"), terug: t("Jouw MDK’tje")).padding(.bottom, 8)
                Button(t("Nieuw gesprek")) { model.nieuw(sessie); model.paneelOpen = false; begonnen() }.buttonStyle(HoofdKnop()).padding(.bottom, 4)
                let lijst = model.gesprekken ?? []
                if lijst.isEmpty { Text(t("Je hebt nog geen eerdere gesprekken.")).font(.tekst(16)).foregroundStyle(Kleur.dim).padding(.vertical, 6) }
                ForEach(lijst) { g in ChatGesprekRij(gesprek: g, huidig: g.id == model.gesprekId, open: { Task { await model.open(g.id, sessie) } }, verwijder: { Task { await model.verwijder(g.id, sessie) } }) }
                if let fout = model.fout { FoutRegel(tekst: fout) }
            }
            .padding(.horizontal, 16).padding(.top, 4).padding(.bottom, 40)
        }
        .pagina()
    }
}
