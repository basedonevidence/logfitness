// Jouw MDK'tje, het scherm: het figuurtje naast de titel, het gesprek in ballonnen, de eerdere gesprekken, en onderaan
// de foto, het invoerveld en de verzendknop. Zelfde opbouw als app/vraag.html (vraag.js en vraag.css) in de web-app.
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

    /// De basis van het figuurtje: nadenken zolang een antwoord onderweg is (niet tijdens het welkom), meelezen
    /// terwijl de klant typt, anders rust.
    private var basis: MDKtjeStand {
        model.bezig && !model.welkomBezig ? .denkt : vraag.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? .rust : .typen
    }
    /// De suggesties in het lege veld: zolang de klant in dit gesprek nog niets vroeg en niets typte.
    private var tips: Bool {
        model.stand == .klaar && model.beschikbaar && !model.bezig && !model.paneelOpen && model.bijlage == nil && vraag.isEmpty && !model.gevraagd
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            kop
            switch model.stand {
            case .laden:
                Text("Laden…").font(.tekst(14)).foregroundStyle(Kleur.dim).padding(.top, 16)
                Spacer(minLength: 0)
            case .fout(let tekst):
                foutVak(tekst).padding(.top, 8)
                Button("Opnieuw proberen") { model.stand = .laden; Task { await model.start(sessie) } }.buttonStyle(ProgressieStilleKnop()).padding(.top, 12)
                Spacer(minLength: 0)
            case .toestemming:
                Spacer(minLength: 0)
                if let fout = model.fout { foutVak(fout) }
                VStack(alignment: .leading, spacing: 12) {
                    Text(ChatModel.toestemmingTekst).font(.tekst(16)).foregroundStyle(Kleur.tekst)
                    Button(model.bezig ? "Bezig…" : "MDK’tje aanzetten") { Task { await model.zetAan(sessie) } }.buttonStyle(HoofdKnop()).disabled(model.bezig)
                }
                .padding(16).overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(Color.white.opacity(0.12), lineWidth: 1)).padding(.vertical, 12)
            case .klaar:
                if model.paneelOpen { paneel } else { gesprek }
                onder
            }
        }
        .padding(.horizontal, 20).padding(.top, 10).padding(.bottom, 10)
        // Het scherm blijft boven het toetsenbord: titel, gesprek en invoer staan samen in beeld.
        .padding(.bottom, max(0, onderkant - toetsenbord.top))
        .background(GeometryReader { g in Color.clear.preference(key: ChatOnderkant.self, value: g.frame(in: .global).maxY) })
        .onPreferenceChange(ChatOnderkant.self) { onderkant = $0 }
        .animation(.easeOut(duration: 0.22), value: toetsenbord.top)
        .pagina()
        .task { if model.stand == .laden { await model.start(sessie) } }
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
        .confirmationDialog("Foto meesturen", isPresented: $fotoKeuze, titleVisibility: .hidden) {
            Button("Foto nemen") { camera = true }
            Button("Kies uit je bibliotheek") { bibliotheek = true }
            Button("Annuleren", role: .cancel) {}
        }
        .photosPicker(isPresented: $bibliotheek, selection: $gekozen, matching: .images, photoLibrary: .shared())
        .fullScreenCover(isPresented: $camera) {
            ChatCamera { beeld in
                camera = false
                if let beeld { model.kiesBeeld(beeld) }
            }
            .ignoresSafeArea()
        }
        .sheet(isPresented: $voeding.open) { ChatPortieBlad(stroom: voeding) }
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
                model.fout = "Deze foto staat niet meer klaar. Stuur ze opnieuw."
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
        HStack(alignment: .center, spacing: 12) {
            HStack(spacing: 10) {
                MDKtjeFiguur(grootte: 44, speler: figuur)
                Text("JOUW MDK’TJE").font(.kop(37)).lineLimit(1).minimumScaleFactor(0.6)
                    .foregroundStyle(LinearGradient(colors: [.white, Color(hex: 0xaaaaaa), Color(hex: 0x777777)], startPoint: .top, endPoint: .bottom))
                    .accessibilityAddTraits(.isHeader)
            }
            Spacer(minLength: 4)
            if model.stand == .klaar, !model.bezig {
                // Met de lijst uit de databank staat hier Gesprekken (Nieuw gesprek zit dan in de lijst); zonder lijst Nieuw gesprek.
                if let lijst = model.gesprekken {
                    if !lijst.isEmpty || model.gevraagd { kopKnop(model.paneelOpen ? "Terug" : "Gesprekken") { model.paneelOpen.toggle(); model.fout = nil } }
                } else if model.gevraagd {
                    kopKnop("Nieuw gesprek") { model.nieuw(); focus = true }
                }
            }
        }
        .padding(.top, 6).padding(.bottom, 6)
    }
    private func kopKnop(_ tekst: String, _ actie: @escaping () -> Void) -> some View {
        Button(action: actie) { Text(tekst).font(.tekst(13)).underline().foregroundStyle(Kleur.dim).lineLimit(1).fixedSize().frame(minHeight: 44).padding(.horizontal, 4).contentShape(Rectangle()) }.buttonStyle(.plain)
    }

    private func foutVak(_ tekst: String) -> some View {
        Text(tekst).font(.tekst(14)).foregroundStyle(Color(hex: 0xffb8ad)).padding(.horizontal, 12).padding(.vertical, 8).frame(maxWidth: .infinity, alignment: .leading)
            .background(Color(hex: 0x351d1c)).clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).stroke(Color(hex: 0x8c4b48), lineWidth: 1))
            .accessibilityLabel("Fout: \(tekst)")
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
                        ChatWachtBallon(tekst: lijst.last?.foto.bool == true ? "Ik bekijk je foto…" : "Even denken…", nr: lijst.filter { $0.rol == "assistant" }.count).id("wacht")
                    }
                    Color.clear.frame(height: 1).id("einde")
                }
                .padding(.top, 4).padding(.bottom, 10)
            }
            .scrollDismissesKeyboard(.interactively)
            .onChange(of: model.berichten.count) { withAnimation { rol.scrollTo("einde", anchor: .bottom) } }
            .onChange(of: model.bezig) { withAnimation { rol.scrollTo("einde", anchor: .bottom) } }
            .onChange(of: toetsenbord.top) { rol.scrollTo("einde", anchor: .bottom) }
            .onAppear { rol.scrollTo("einde", anchor: .bottom) }
            .accessibilityLabel("Gesprek")
        }
    }

    // MARK: de eerdere gesprekken

    private var paneel: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 8) {
                Button { model.nieuw(); model.paneelOpen = false; focus = true } label: {
                    Text("Nieuw gesprek").font(.tekst(15, .semibold)).foregroundStyle(Color(hex: 0x0f0f0f)).frame(maxWidth: .infinity, minHeight: 48)
                        .background(Kleur.accent).clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                }
                .buttonStyle(.plain)
                let lijst = model.gesprekken ?? []
                if lijst.isEmpty { Text("Je hebt nog geen eerdere gesprekken.").font(.tekst(14)).foregroundStyle(Kleur.dim).padding(.vertical, 6) }
                ForEach(lijst) { g in ChatGesprekRij(gesprek: g, huidig: g.id == model.gesprekId, open: { Task { await model.open(g.id, sessie) } }, verwijder: { Task { await model.verwijder(g.id, sessie) } }) }
            }
            .padding(.top, 4).padding(.bottom, 10)
        }
        .accessibilityLabel("Je gesprekken")
    }

    // MARK: onderaan: resterende vragen, de melding, de foto en het invoerveld

    @ViewBuilder private var onder: some View {
        let over = ChatRegels.restTekst(model.rest)
        if !over.isEmpty, !model.paneelOpen { Text(over).font(.tekst(13)).foregroundStyle(Kleur.dim).frame(maxWidth: .infinity, alignment: .leading).padding(.bottom, 8) }
        if let fout = model.fout { foutVak(fout).padding(.bottom, 8) }
        if !model.paneelOpen {
            if let bijlage = model.bijlage {
                HStack(spacing: 10) {
                    Image(uiImage: bijlage.beeld).resizable().scaledToFill().frame(width: 56, height: 56).clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                        .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).stroke(Kleur.lijn, lineWidth: 1)).accessibilityLabel("Je foto")
                    Text("Foto klaar. Typ er een vraag bij of verstuur.").font(.tekst(14)).foregroundStyle(Kleur.dim).frame(maxWidth: .infinity, alignment: .leading)
                    Button { model.bijlage = nil } label: { Image(systemName: "xmark").font(.system(size: 15, weight: .medium)).foregroundStyle(Kleur.dim).frame(width: 44, height: 44) }
                        .accessibilityLabel("Foto weghalen")
                }
                .padding(.bottom, 8)
            }
            HStack(alignment: .bottom, spacing: 8) {
                if model.fotoKan {
                    // De klant kiest zelf tussen zijn camera en zijn foto's.
                    Button { if FotoKiezer.cameraKan { fotoKeuze = true } else { bibliotheek = true } } label: {
                        Image(systemName: "camera").font(.system(size: 20, weight: .medium)).foregroundStyle(Color(hex: 0x0f0f0f)).frame(width: 48, height: 48)
                            .background(Kleur.accent).clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                    }
                    .buttonStyle(.plain).disabled(model.bezig).opacity(model.bezig ? 0.5 : 1).accessibilityLabel("Foto meesturen")
                }
                ZStack(alignment: .topLeading) {
                    TextField("", text: $vraag, prompt: tips ? nil : Text("Typ je vraag hier").foregroundStyle(Kleur.dim), axis: .vertical)
                        .lineLimit(1...4).font(.tekst(16)).foregroundStyle(Kleur.tekst).tint(Kleur.accent).focused($focus)
                        .padding(.horizontal, 14).padding(.vertical, 12).frame(minHeight: 48)
                        .disabled(!model.beschikbaar)
                        .onChange(of: vraag) { if vraag.count > ChatRegels.vraagTekens { vraag = String(vraag.prefix(ChatRegels.vraagTekens)) }; if model.fout != nil, model.beschikbaar { model.fout = nil } }
                        .accessibilityLabel("Jouw vraag")
                    if tips { tipsZin.padding(.leading, 14).padding(.trailing, 8) }
                }
                .background(Kleur.veld).clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(focus ? Kleur.accent : Kleur.lijn, lineWidth: focus ? 2 : 1))
                Button {
                    let tekst = vraag
                    vraag = ""
                    Task { if await !model.stuur(tekst, sessie), vraag.isEmpty { vraag = tekst } }
                } label: {
                    Text(model.bezig ? "…" : "↑").font(.tekst(22, .bold)).foregroundStyle(Color(hex: 0x0f0f0f)).frame(width: 48, height: 48)
                        .background(Kleur.accent).clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                }
                .buttonStyle(.plain)
                .disabled(model.bezig || !model.beschikbaar || model.rest == 0).opacity(model.bezig || !model.beschikbaar || model.rest == 0 ? 0.5 : 1)
                .accessibilityLabel("Verstuur")
            }
        }
    }
}

extension ChatScherm {
    /// "Typ je vraag hier, log eten of sport": één zin op de plaats van de voorbeeldtekst. "log eten" en "sport" zijn
    /// een tik; de rest van de zin laat de tik door naar het veld. Past de zin niet op één regel, dan breekt hij na de komma.
    var tipsZin: some View {
        let begin = Text("Typ je vraag hier,").font(.tekst(16)).foregroundStyle(Kleur.dim).allowsHitTesting(false)
        let keuzes = HStack(spacing: 5) {
            tipKnop("log eten", naam: "Eten loggen") { snelStart(training: false) }
            Text("of").font(.tekst(16)).foregroundStyle(Kleur.dim).allowsHitTesting(false)
            tipKnop("sport", naam: "Training starten") { snelStart(training: true) }
        }
        return ViewThatFits(in: .horizontal) {
            HStack(spacing: 5) { begin; keuzes }.frame(minHeight: 48)
            VStack(alignment: .leading, spacing: -10) { begin.padding(.top, 12); keuzes }
        }
        .lineLimit(1)
        .accessibilityElement(children: .contain).accessibilityLabel("Snel starten")
    }

    private func tipKnop(_ tekst: String, naam: String, _ actie: @escaping () -> Void) -> some View {
        Button(action: actie) {
            Text(tekst).font(.tekst(16)).underline(color: Kleur.dim).foregroundStyle(Kleur.dim).fixedSize().frame(minHeight: 44).contentShape(Rectangle())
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

/// Waar de bovenkant van het toetsenbord staat (in schermcoördinaten). Zonder toetsenbord: ver onder het scherm.
@MainActor
final class ChatToetsenbord: ObservableObject {
    @Published var top: CGFloat = .greatestFiniteMagnitude
    private var waarnemers: [NSObjectProtocol] = []
    init() {
        let centrum = NotificationCenter.default
        waarnemers.append(centrum.addObserver(forName: UIResponder.keyboardWillChangeFrameNotification, object: nil, queue: .main) { [weak self] melding in
            let vak = (melding.userInfo?[UIResponder.keyboardFrameEndUserInfoKey] as? NSValue)?.cgRectValue
            Task { @MainActor in self?.top = vak.map { $0.height > 0 ? $0.minY : .greatestFiniteMagnitude } ?? .greatestFiniteMagnitude }
        })
        waarnemers.append(centrum.addObserver(forName: UIResponder.keyboardWillHideNotification, object: nil, queue: .main) { [weak self] _ in
            Task { @MainActor in self?.top = .greatestFiniteMagnitude }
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
                    Image(uiImage: beeld).resizable().scaledToFill().frame(maxWidth: 220, maxHeight: 260).clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous)).accessibilityLabel("Je foto")
                        .padding(.bottom, alleenFoto ? 0 : 6)
                } else if vanMij, !bericht.foto.isNull, !alleenFoto {
                    Text(ChatRegels.fotoTekst).font(.tekst(11, .semibold)).textCase(.uppercase).tracking(0.6).opacity(0.7).padding(.bottom, 4)
                }
                if !(vanMij && bericht.beeld != nil && alleenFoto) {
                    Text(bericht.tekst).font(.tekst(15)).lineSpacing(4).foregroundStyle(vanMij ? Color(hex: 0x0f0f0f) : Kleur.tekst).textSelection(.enabled)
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
            .padding(.horizontal, 14).padding(.vertical, 10)
            .background(vanMij ? Kleur.accent : Kleur.kaart)
            .clipShape(UnevenRoundedRectangle(topLeadingRadius: 14, bottomLeadingRadius: vanMij ? 14 : 4, bottomTrailingRadius: vanMij ? 4 : 14, topTrailingRadius: 14, style: .continuous))
            .overlay(UnevenRoundedRectangle(topLeadingRadius: 14, bottomLeadingRadius: vanMij ? 14 : 4, bottomTrailingRadius: vanMij ? 4 : 14, topTrailingRadius: 14, style: .continuous).stroke(vanMij ? Color.clear : Kleur.lijn, lineWidth: 1))
            if !vanMij { Spacer(minLength: 40) }
        }
    }
}

/// "MDK'TJE" met het kleine figuurtje, boven elk antwoord.
struct ChatWie: View {
    var stand: MDKtjeStand = .kalm
    var body: some View {
        HStack(spacing: 6) {
            MDKtjeStandBeeld(grootte: 22, stand: stand)
            Text("MDK’TJE").font(.tekst(11)).tracking(0.7).foregroundStyle(Kleur.dim)
        }
        .padding(.bottom, 4).accessibilityElement().accessibilityLabel("MDK’tje")
    }
}

struct ChatWachtBallon: View {
    let tekst: String
    var nr = 0
    var body: some View {
        HStack(spacing: 0) {
            VStack(alignment: .leading, spacing: 0) {
                ChatWie(stand: MDKtjeStanden.kleinStand("wipt", nr: nr))
                Text(tekst).font(.tekst(15)).italic().foregroundStyle(Kleur.dim)
            }
            .padding(.horizontal, 14).padding(.vertical, 10)
            .background(Kleur.kaart)
            .clipShape(UnevenRoundedRectangle(topLeadingRadius: 14, bottomLeadingRadius: 4, bottomTrailingRadius: 14, topTrailingRadius: 14, style: .continuous))
            .overlay(UnevenRoundedRectangle(topLeadingRadius: 14, bottomLeadingRadius: 4, bottomTrailingRadius: 14, topTrailingRadius: 14, style: .continuous).stroke(Kleur.lijn, lineWidth: 1))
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

    var body: some View {
        HStack(spacing: 4) {
            Button(action: open) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(gesprek.titel).font(.tekst(15, .medium)).foregroundStyle(Kleur.tekst).lineLimit(1)
                    Text(ChatRegels.gesprekDatum(gesprek.gewijzigd)).font(.tekst(12)).foregroundStyle(Kleur.dim)
                }
                .frame(maxWidth: .infinity, minHeight: 56, alignment: .leading).padding(.leading, 14).padding(.trailing, 6).contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            Button {
                if zeker { verwijder() } else {
                    zeker = true
                    Task { try? await Task.sleep(nanoseconds: 4_000_000_000); zeker = false }
                }
            } label: {
                Text(zeker ? "Zeker?" : "Verwijder").font(.tekst(13)).underline().foregroundStyle(Kleur.dim).frame(minWidth: 44, minHeight: 44).padding(.horizontal, 12).contentShape(Rectangle())
            }
            .buttonStyle(.plain).accessibilityLabel(zeker ? "Zeker?" : "Verwijder het gesprek \(gesprek.titel)")
        }
        .background(Kleur.kaart).clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(huidig ? Kleur.accent : Kleur.lijn, lineWidth: 1))
    }
}
