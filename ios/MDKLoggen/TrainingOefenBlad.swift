// Het blad van één oefening tijdens een training (schets van 22/12/2026, bijgestuurd door Max op 23/12): de naam met
// ernaast het vakje waarin de uitvoering speelt, de tip van de coach in het kort, vorige keer met "Zelfde invullen",
// de sets, en dan door naar de volgende oefening zonder langs de lijst. De gele knop met de vier links eronder blijft
// onderaan het blad staan, de rest begint bovenaan en schuift eronder door (Max, 23/12/2026).
// Alles wat de klant typt, staat meteen op het toestel (TrainingModel.concept): het blad wegvegen verliest niets.
// Daaronder de twee bladen die eruit openen: de vorige keren en de uitleg in het groot.
import SwiftUI

struct TrainingOefenBlad: View {
    @Environment(\.dismiss) private var sluit
    @Environment(\.accessibilityReduceMotion) private var stil
    @Environment(\.dynamicTypeSize) private var letters
    @ObservedObject var model: TrainingModel
    /// De knop op de laatste oefening: het blad gaat dicht, en de trainingspagina rondt af.
    let rondAf: () -> Void
    @State private var sleutel: String
    @State private var notitieOpen: Bool
    @FocusState private var inNotitie: Bool
    /// Telt mee met elke tik op "+ Set": de lijst schuift dan tot bij de nieuwe set.
    @State private var setErbij = 0
    @State private var toonAndere = false
    @State private var vraagWeg = false
    @StateObject private var toetsenbord = ChatToetsenbord()
    @State private var voetHoogte: CGFloat = 0

    init(model: TrainingModel, sleutel: String, rondAf: @escaping () -> Void) {
        self.model = model; self.rondAf = rondAf
        _sleutel = State(initialValue: sleutel)
        _notitieOpen = State(initialValue: Self.heeftNotitie(model, sleutel))
    }

    /// Bij de grootste letters vullen de knoppen een half scherm: dan staan ze gewoon onder de sets.
    private var vast: Bool { !letters.isAccessibilitySize }

    var body: some View {
        let slot = model.slots.first { $0.sleutel == sleutel }
        ZStack {
            if let slot {
                TrainingOefenInhoud(model: model, slot: slot, notitieOpen: notitieOpen, inNotitie: $inNotitie, setErbij: setErbij,
                                    onder: toetsenbord.open ? AfwerkingToetsenbord.balkHoogte : 0, streepOnder: vast && !toetsenbord.open ? voetHoogte : 0) {
                    // Dezelfde knoppen staan ook onder de sets, even hoog en onzichtbaar: zo eindigt de lijst net boven de
                    // vaste. Terwijl je typt zit het toetsenbord op de plaats van de vaste, en dan zie je deze.
                    let zichtbaar = !vast || toetsenbord.open
                    voet(slot).padding(.top, 18).padding(.bottom, 2)
                        .opacity(zichtbaar ? 1 : 0).allowsHitTesting(zichtbaar).accessibilityHidden(!zichtbaar)
                }
                .id(sleutel).transition(stil ? .identity : .push(from: .trailing))
                // VoiceOver leest eerst de oefening, dan pas de knoppen.
                .accessibilityElement(children: .contain).accessibilitySortPriority(1)
                if vast { vasteVoet(slot).accessibilityElement(children: .contain) }
            } else { Color.clear.onAppear { sluit() } }
        }
        // Het vak waarin je typt komt boven de balk "Klaar", niet half erachter.
        .onChange(of: toetsenbord.top) {
            if toetsenbord.open, !toonAndere { Task { try? await Task.sleep(for: .milliseconds(300)); AfwerkingToetsenbord.toonVeld(rustig: stil) } }
        }
        .sheet(isPresented: $toonAndere) {
            if let slot { TrainingOefeningKiezer(lijst: model.kiesbaar, huidig: slot.oefening) { model.wissel(slot, naar: $0) }.trainingBlad() }
        }
        .confirmationDialog(t("{naam} weghalen? Je ingevulde sets gaan mee weg.", ["naam": slot?.naam ?? ""]), isPresented: $vraagWeg, titleVisibility: .visible) {
            Button(t("Weghalen"), role: .destructive) { if let slot { haalWeg(slot) } }
            Button(t("Laten staan"), role: .cancel) {}
        }
    }

    private static func heeftNotitie(_ model: TrainingModel, _ sleutel: String) -> Bool { !(model.concept.notities[sleutel] ?? "").isEmpty }

    private func ga(_ volgende: Slot) {
        model.fout = nil
        withAnimation(stil ? nil : .easeOut(duration: 0.28)) {
            sleutel = volgende.sleutel
            notitieOpen = Self.heeftNotitie(model, volgende.sleutel)
        }
        AccessibilityNotification.ScreenChanged().post()
    }

    // MARK: de knoppen onderaan

    /// Blijft staan terwijl de volgende oefening erachter langs schuift. Onder het toetsenbord is hij weg: dat laat door.
    private func vasteVoet(_ slot: Slot) -> some View {
        let blad = Color(hex: 0x171717)
        return VStack(spacing: 0) {
            Spacer(minLength: 0)
            voet(slot).padding(.horizontal, 18).padding(.top, 18).padding(.bottom, 2)
                .background {
                    VStack(spacing: 0) {
                        LinearGradient(colors: [blad.opacity(0), blad], startPoint: .top, endPoint: .bottom).frame(height: 18).allowsHitTesting(false)
                        blad
                    }
                    .ignoresSafeArea(edges: .bottom)
                }
                .onGeometryChange(for: CGFloat.self, of: { $0.size.height }) { voetHoogte = $0 }
        }
        .ignoresSafeArea(.keyboard, edges: .bottom)
        .opacity(toetsenbord.open ? 0 : 1).animation(stil ? nil : .easeOut(duration: 0.2), value: toetsenbord.open)
        .allowsHitTesting(!toetsenbord.open).accessibilityHidden(toetsenbord.open)
    }

    private func voet(_ slot: Slot) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            if let fout = model.fout { FoutRegel(tekst: fout).padding(.bottom, 12) }
            hoofdknop(slot)
            links(slot).padding(.top, 6)
        }
    }

    @ViewBuilder private func hoofdknop(_ slot: Slot) -> some View {
        if let volgende = model.na(slot) {
            Button(t("Volgende: {naam}", ["naam": volgende.naam])) { ga(volgende) }.buttonStyle(HoofdKnop())
        } else if model.bewaard && !model.heeftWijzigingen {
            Button(t("Klaar")) { sluit() }.buttonStyle(HoofdKnop())
        } else {
            Button(model.bewaard ? t("Wijzigingen bewaren") : t("Training afronden")) {
                // Nog nergens iets ingevuld: dan valt er niets af te ronden, en dat staat hier meteen.
                if model.begonnen { rondAf(); sluit() } else { model.fout = t("Vul eerst minstens één set in.") }
            }
            .buttonStyle(HoofdKnop())
        }
    }

    /// Vier stille links. Passen ze niet naast elkaar (smal scherm, grote letters), dan twee aan twee.
    private func links(_ slot: Slot) -> some View {
        let erbij = TrainingLink(tekst: t("+ Set"), label: t("Een set erbij")) { model.voegSetToe(slot); setErbij += 1 }.fixedSize()
        let notitie = TrainingLink(tekst: t("Notitie")) { notitieOpen = true; inNotitie = true }.fixedSize()
        let overzicht = TrainingLink(tekst: t("Overzicht"), label: t("Terug naar het overzicht")) { sluit() }.fixedSize()
        let ander = andere(slot)
        return ViewThatFits(in: .horizontal) {
            HStack(spacing: 10) { erbij; Spacer(minLength: 0); notitie; Spacer(minLength: 0); ander; Spacer(minLength: 0); overzicht }
            VStack(alignment: .leading, spacing: 0) {
                HStack { erbij; Spacer(); notitie }
                HStack { ander; Spacer(); overzicht }
            }
            // Bij de grootste letters passen er geen twee naast elkaar: dan onder elkaar, anders wordt het blad breder dan het scherm.
            VStack(alignment: .leading, spacing: 4) { erbij; notitie; ander; overzicht }.frame(maxWidth: .infinity, alignment: .leading)
        }
    }
    @ViewBuilder private func andere(_ slot: Slot) -> some View {
        if slot.extra {
            TrainingLink(tekst: t("Weghalen"), label: t("Deze oefening weghalen")) { if model.sets(slot).contains(where: \.begonnen) { vraagWeg = true } else { haalWeg(slot) } }.fixedSize()
        } else {
            TrainingLink(tekst: t("Wissel oefening")) { toonAndere = true }.fixedSize()
        }
    }
    private func haalWeg(_ slot: Slot) { sluit(); model.verwijderExtra(slot) }
}

/// Het einde van het blad, om ernaartoe te schuiven.
private struct TrainingVoetPlek: Hashable {}

private struct TrainingOefenInhoud<Voet: View>: View {
    @ObservedObject var model: TrainingModel
    let slot: Slot
    let notitieOpen: Bool
    let inNotitie: FocusState<Bool>.Binding
    let setErbij: Int
    /// Plaats voor de balk "Klaar" boven het cijferblok.
    let onder: CGFloat
    /// De schuifstreep stopt boven de vaste knoppen.
    let streepOnder: CGFloat
    @ViewBuilder let voet: () -> Voet
    @Environment(\.accessibilityReduceMotion) private var stil
    @Environment(\.dynamicTypeSize) private var letters
    /// De rest van een lange tip staat achter "Meer".
    @State private var heleTip = false
    @State private var toonVorige = false
    @State private var toonUitleg = false

    var body: some View {
        ScrollViewReader { lezer in
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    kop
                    if slot.gewisseld { wisselRegel.padding(.top, 12) }
                    if let tip = slot.uitleg, !tip.isEmpty { tipRegel(tip).padding(.top, 14) }
                    vorigeKeer.padding(.top, 16)
                    TrainingSetLijst(model: model, slot: slot).padding(.top, 16)
                    if notitieOpen { notitie.padding(.top, 14) }
                    voet().id(TrainingVoetPlek())
                }
                .padding(.horizontal, 18).padding(.top, 28)
            }
            .safeAreaPadding(.bottom, onder).contentMargins(.bottom, streepOnder, for: .scrollIndicators)
            .scrollDismissesKeyboard(.interactively)
            // Een set erbij komt onder de andere: zonder deze stap valt ze achter de knoppen en lijkt er niets te gebeuren.
            .onChange(of: setErbij) {
                Task { withAnimation(stil ? nil : .easeOut(duration: 0.25)) { lezer.scrollTo(TrainingVoetPlek(), anchor: .bottom) } }
            }
        }
        // Staat er al een getal in een vak, dan typ je er gewoon over.
        .dagboekSelecteertGetal()
        .sheet(isPresented: $toonVorige) { TrainingHistoriekBlad(model: model, slot: slot).trainingBlad() }
        .sheet(isPresented: $toonUitleg) { TrainingUitvoeringBlad(oefening: slot.oefening).trainingBlad() }
    }

    // MARK: de naam en de uitvoering

    private var kop: some View {
        let naast = letters.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 14)) : AnyLayout(HStackLayout(alignment: .top, spacing: 14))
        return naast {
            VStack(alignment: .leading, spacing: 4) {
                TrainingTitel(tekst: slot.naam)
                Group {
                    if slot.extra { Text(t("Zelf toegevoegd")) }
                    if let spieren = TrainingTekst.spieren(slot.oefening) { Text(spieren) }
                }
                .font(.tekst(15)).foregroundStyle(Kleur.dim).fixedSize(horizontal: false, vertical: true)
            }
            // Na een wissel een nieuw vakje: anders staat de vorige uitvoering er nog, of geen.
            TrainingUitvoeringVak(oefening: slot.oefening, bedekt: toonUitleg) { toonUitleg = true }.id(slot.oefening.id)
        }
    }

    private var wisselRegel: some View {
        let naam = ["naam": slot.origineelNaam ?? ""]
        return HStack(spacing: 12) {
            Text(slot.uitleg?.isEmpty == false ? t("In plaats van {naam}, enkel vandaag. De tip hoort daarbij.", naam) : t("In plaats van {naam}, enkel vandaag.", naam))
                .font(.tekst(15)).foregroundStyle(Kleur.dim).fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity, alignment: .leading)
            TrainingLink(tekst: t("Terugzetten"), kleur: Kleur.accent) { model.zetWisselTerug(slot) }
        }
    }

    /// De tip in hoogstens twee zinnen. Een langere tip klapt open met "Meer".
    private func tipRegel(_ tip: String) -> some View {
        let kort = TrainingTekst.kortTip(tip)
        let tekst = Text(t("Tip van je coach: {tip}", ["tip": heleTip ? tip : kort ?? tip]))
        return Group {
            if kort == nil { tekst } else {
                Button { withAnimation(.easeOut(duration: 0.2)) { heleTip.toggle() } } label: {
                    Text("\(tekst)  \(Text(heleTip ? t("Minder") : t("Meer")).foregroundStyle(Kleur.accent).fontWeight(.semibold))")
                        .multilineTextAlignment(.leading).frame(maxWidth: .infinity, minHeight: 44, alignment: .leading).contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
        }
        .font(.tekst(15.5)).foregroundStyle(Kleur.tekst).lineSpacing(3)
        .fixedSize(horizontal: false, vertical: true).padding(.vertical, 2).padding(.leading, 15).frame(maxWidth: .infinity, alignment: .leading)
        .overlay(alignment: .leading) { Rectangle().fill(Kleur.accent).frame(width: 3) }
    }

    // MARK: vorige keer

    @ViewBuilder private var vorigeKeer: some View {
        if let vorig = model.vorige(slot) {
            VStack(alignment: .leading, spacing: 11) {
                HStack(spacing: 12) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(t("Vorige keer, {dag}", ["dag": TrainingTekst.datumInZin(vorig.datum)])).font(.tekst(14)).foregroundStyle(Kleur.dim)
                        Text(TrainingTekst.setsKort(vorig.sets)).font(.tekst(19, .semibold)).foregroundStyle(Kleur.tekst)
                    }
                    .fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity, alignment: .leading).accessibilityElement(children: .combine)
                    Button { toonVorige = true } label: {
                        Image(systemName: "calendar").font(.system(size: 19)).foregroundStyle(Kleur.tekst).frame(width: 46, height: 46)
                            .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(TrainingKleur.vakRand, lineWidth: 1)).contentShape(Rectangle())
                    }
                    .buttonStyle(.plain).accessibilityLabel(t("Alle vorige keren van {naam}", ["naam": slot.naam]))
                }
                Button(t("Zelfde invullen")) { model.vulZelfdeIn(slot) }.buttonStyle(TrainingRandKnop()).disabled(!model.kanZelfde(slot))
            }
            .padding(.horizontal, 16).padding(.top, 13).padding(.bottom, 15).trainingKaart()
        } else {
            Text(model.historieFout ?? t("Nog geen vorige keer.")).font(.tekst(15)).foregroundStyle(Kleur.dim)
                .fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity, alignment: .leading)
        }
    }

    // MARK: de notitie

    private var notitie: some View {
        TextField("", text: Binding(get: { model.concept.notities[slot.sleutel] ?? "" }, set: { model.concept.notities[slot.sleutel] = String($0.prefix(1900)) }),
                  prompt: Text(t("Bijvoorbeeld: voelde zwaar")).foregroundColor(TrainingKleur.voorbeeld), axis: .vertical)
            .font(.tekst(16)).foregroundStyle(Kleur.tekst).tint(Kleur.accent).lineLimit(2...6).focused(inNotitie)
            .padding(12).background(TrainingKleur.vak).clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(inNotitie.wrappedValue ? Kleur.accent : TrainingKleur.vakRand, lineWidth: inNotitie.wrappedValue ? 2 : 1))
            .accessibilityLabel(t("Notitie bij deze oefening"))
    }
}

// MARK: - Het vakje met de uitvoering

/// Boven "Uitleg", eronder de uitvoering die vanzelf speelt (zoals voor 1.1; tekening van Max, 23/12/2026). Een tik
/// toont ze in het groot, met de tekst. Heeft de oefening geen beeld, dan blijft alleen de knop, of niets.
private struct TrainingUitvoeringVak: View {
    let oefening: Oefening
    /// Staat de uitleg er nu in het groot boven?
    let bedekt: Bool
    let open: () -> Void
    @State private var video: URL?
    @State private var beeld: OefenBeeld?
    @State private var foto: UIImage?
    @State private var gezocht = false
    @ScaledMetric(relativeTo: .body) private var schaal: CGFloat = 1

    private var zijde: CGFloat { min(118 * schaal, 200) }
    private var heeftVideo: Bool { OefenVideos.naam(oefening.id) != nil }
    private var heeftNoot: Bool { !(oefening.image_note ?? "").isEmpty }
    private var heeftBeeld: Bool { heeftVideo || beeld != nil }
    /// Laadt het beeld niet (geen verbinding), dan blijft de knop staan zodra er een tekening bij de oefening hoort, zoals in de
    /// web-app en op Android: in het groot staat dan "Opnieuw proberen".
    private var heeftUitleg: Bool { heeftBeeld || heeftNoot || !(oefening.art ?? "").isEmpty }
    private var vorm: RoundedRectangle { RoundedRectangle(cornerRadius: 14, style: .continuous) }

    var body: some View {
        if heeftUitleg || !gezocht {
            Button(action: open) {
                VStack(spacing: 0) {
                    HStack(spacing: 7) {
                        Image(systemName: "play.fill").font(.system(size: 13)).foregroundStyle(Kleur.accent)
                        Text(t("Uitleg")).font(.tekst(15, .semibold)).foregroundStyle(Kleur.tekst).lineLimit(1).minimumScaleFactor(0.7)
                    }
                    .frame(maxWidth: .infinity, minHeight: 38)
                    if heeftBeeld || !gezocht { venster }
                }
                .frame(width: zijde).background(Color(hex: 0x2a2a2a)).clipShape(vorm)
                .overlay(vorm.stroke(Color(hex: 0x3d3d3d), lineWidth: 1)).contentShape(Rectangle())
            }
            .buttonStyle(.plain).disabled(!heeftUitleg).accessibilityLabel(t("Uitleg bij {naam}", ["naam": oefening.name_nl]))
            // Lukte het niet, of liep het nog, dan probeert het vakje opnieuw zodra het blad erboven weer dicht is.
            .task(id: bedekt) { if !bedekt, video == nil, beeld == nil { await laad() } }
        }
    }

    /// De korte video in een lus. Tot ze er is, en zonder verbinding, staat haar eerste beeld er stil. Een tekening is wit en staat
    /// dus altijd op donker, ook als de lijst met video's pas later binnenkomt.
    private var venster: some View {
        ZStack {
            if let video { OefenKorteVideo(bestand: video) }
            else if let foto { Image(uiImage: foto).resizable().scaledToFit() }
            else if let beeld { AansluitenOefenBeeld(beeld: beeld).padding(8) }
        }
        .frame(width: zijde, height: zijde).background(heeftVideo && beeld == nil ? Color.white : TrainingKleur.vak).clipped()
    }

    private func laad() async {
        foto = await OefenBeeldjes.haal(oefening.id) ?? foto
        let eigen = await OefenVideos.voor(oefening.id)
        // Ging het blad intussen open, dan is deze poging gestopt: dat ze niets vond, zegt niets.
        guard !Task.isCancelled else { return }
        if let eigen { video = await OefenVideos.kortBestand(eigen) } else { beeld = await OefenBeelden.haal(oefening.art) }
        if !Task.isCancelled { gezocht = true }
    }
}

// MARK: - De sets

private struct TrainingSetLijst: View {
    @ObservedObject var model: TrainingModel
    let slot: Slot
    static let tussen: CGFloat = 8, nummer: CGFloat = 28, zwaar: CGFloat = 78, weg: CGFloat = 36

    var body: some View {
        let aantal = model.sets(slot).count, metWeg = aantal > slot.sets
        VStack(spacing: Self.tussen) {
            HStack(spacing: Self.tussen) {
                Text(t("Set")).frame(width: Self.nummer)
                Text(slot.cardio ? t("Minuten") : t("Herhalingen")).frame(maxWidth: .infinity)
                Text(slot.cardio ? t("Km") : t("Kg")).frame(maxWidth: .infinity)
                Text(t("Hoe zwaar")).frame(width: Self.zwaar)
                if metWeg { Color.clear.frame(width: Self.weg, height: 1) }
            }
            .font(.tekst(13.5, .medium)).foregroundStyle(Kleur.dim).lineLimit(1).minimumScaleFactor(0.6).accessibilityHidden(true)
            ForEach(0..<aantal, id: \.self) { TrainingSetRij(model: model, slot: slot, i: $0, metWeg: metWeg) }
        }
        // De cijfers groeien mee met de letters van het toestel, zolang vier vakken naast elkaar passen.
        .dynamicTypeSize(...DynamicTypeSize.accessibility1)
    }
}

private struct TrainingSetRij: View {
    @ObservedObject var model: TrainingModel
    let slot: Slot
    let i: Int
    let metWeg: Bool
    /// Het vak van deze set waar je in typt, of niets.
    @FocusState private var focus: WritableKeyPath<SetInvoer, String>?

    private func veld(_ pad: WritableKeyPath<SetInvoer, String>) -> Binding<String> {
        Binding(get: { model.concept.sets[slot.sleutel].flatMap { $0.indices.contains(i) ? $0[i][keyPath: pad] : nil } ?? "" },
                set: { nieuw in if model.concept.sets[slot.sleutel]?.indices.contains(i) == true { model.concept.sets[slot.sleutel]?[i][keyPath: pad] = nieuw } })
    }

    var body: some View {
        let hint = model.hint(slot, i), n = i + 1
        let sets = model.sets(slot), mist = sets.indices.contains(i) ? sets[i].mist(cardio: slot.cardio) : nil
        HStack(spacing: TrainingSetLijst.tussen) {
            // Eén tik op het nummer neemt de grijze voorbeeldwaarde over voor wat nog leeg is.
            Button { model.neemHintOver(slot, i) } label: {
                Text("\(n)").font(.tekst(17, .medium)).foregroundStyle(Kleur.dim).frame(width: TrainingSetLijst.nummer).frame(minHeight: 50).contentShape(Rectangle())
            }
            .buttonStyle(.plain).accessibilityLabel(t("Set {n}: neem het voorbeeld over", ["n": n]))
            if slot.cardio {
                TrainingVak(tekst: veld(\.min), voorbeeld: hint.min, mist: mist == .minuten, heel: false, label: t("Set {n} minuten", ["n": n]), focus: $focus, pad: \.min)
                TrainingVak(tekst: veld(\.km), voorbeeld: hint.km, mist: false, heel: false, label: t("Set {n} kilometers", ["n": n]), focus: $focus, pad: \.km)
            } else {
                TrainingVak(tekst: veld(\.reps), voorbeeld: hint.reps, mist: mist == .reps, heel: true, label: t("Set {n} herhalingen", ["n": n]), focus: $focus, pad: \.reps)
                TrainingVak(tekst: veld(\.kg), voorbeeld: hint.kg, mist: mist == .kg, heel: false, label: t("Set {n} gewicht in kilogram", ["n": n]), focus: $focus, pad: \.kg)
            }
            TrainingZwaarte(waarde: veld(\.rpe), label: t("Set {n} hoe zwaar", ["n": n])).frame(width: TrainingSetLijst.zwaar)
            if metWeg {
                if i >= slot.sets {
                    Button { model.haalSetWeg(slot, i) } label: {
                        Image(systemName: "xmark").font(.system(size: 14, weight: .medium)).foregroundStyle(TrainingKleur.voorbeeld).frame(width: TrainingSetLijst.weg, height: 50).contentShape(Rectangle())
                    }
                    .buttonStyle(.plain).accessibilityLabel(t("Set {n} weghalen", ["n": n]))
                } else { Color.clear.frame(width: TrainingSetLijst.weg, height: 1) }
            }
        }
    }
}

/// Het vak rond een getal: donker met een dunne rand, dik geel als je erin typt, dun geel als er iets ontbreekt.
struct TrainingVakRand: ViewModifier {
    var geel = false
    var dik = false
    func body(content: Content) -> some View {
        content.background(TrainingKleur.vak).clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(geel ? Kleur.accent : TrainingKleur.vakRand, lineWidth: dik ? 2 : 1))
    }
}

/// Eén getal van een set. Leeg staat er in het grijs het cijfer van vorige keer, anders dat van je schema, zonder "bv."
/// ervoor (Max, 23/12/2026); wat je zelf invult, is wit. De dikke gele rand staat altijd en alleen op het vak waar je in typt.
/// Staat de andere helft van de set er al, dan krijgt het vak een dunne zodra je uit die set bent (24/12/2026), met "vul in" als
/// er geen cijfer van vorige keer is: de app vult zelf nooit iets in.
struct TrainingVak: View {
    @Binding var tekst: String
    let voorbeeld: String
    let mist: Bool
    let heel: Bool
    let label: String
    /// Het vak van de set waar je in typt, en welk vak dit is.
    let focus: FocusState<WritableKeyPath<SetInvoer, String>?>.Binding
    let pad: WritableKeyPath<SetInvoer, String>
    var hoogte: CGFloat = 50

    private var actief: Bool { focus.wrappedValue == pad }
    private var typt: Bool { focus.wrappedValue != nil }
    private var leeg: Bool { tekst.trimmingCharacters(in: .whitespaces).isEmpty }
    /// Als voorbeeldtekst van het veld zelf: het streepje om te typen staat er dan voor, en niet dwars door het cijfer.
    private var hint: Text? {
        if !voorbeeld.isEmpty { return Text(voorbeeld).font(.tekst(19)).foregroundColor(TrainingKleur.setVoorbeeld) }
        return mist && !actief ? Text(t("vul in")).font(.tekst(15, .semibold)).foregroundColor(typt ? TrainingKleur.setVoorbeeld : Kleur.accent) : nil
    }

    var body: some View {
        TextField("", text: $tekst, prompt: hint).keyboardType(heel ? .numberPad : .decimalPad).multilineTextAlignment(.center)
            .font(.tekst(19, .semibold)).foregroundStyle(Kleur.tekst).tint(Kleur.accent).focused(focus, equals: pad)
            .frame(maxWidth: .infinity, minHeight: hoogte).accessibilityLabel(label)
            .accessibilityValue(!leeg ? tekst : mist ? t("vul in") : voorbeeld.isEmpty ? t("leeg") : t("leeg, voorbeeld {n}", ["n": voorbeeld]))
            .lineLimit(1).minimumScaleFactor(0.6).padding(.horizontal, 4)
            .modifier(TrainingVakRand(geel: actief || (mist && !typt), dik: actief)).contentShape(Rectangle())
            .onTapGesture { focus.wrappedValue = pad }
    }
}

/// Hoe zwaar de set voelde: van 1 tot 10, in halve stappen, of leeg.
private struct TrainingZwaarte: View {
    @Binding var waarde: String
    let label: String

    private static let keuzes: [String] = stride(from: 10.0, through: 1.0, by: -0.5).map { Getal.veld($0) }

    var body: some View {
        Menu {
            Button(t("Leeg laten")) { waarde = "" }
            ForEach(Self.keuzes, id: \.self) { keuze in Button(keuze) { waarde = keuze } }
        } label: {
            Text(waarde.isEmpty ? t("1 tot 10") : waarde).font(waarde.isEmpty ? .tekst(15) : .tekst(19, .semibold))
                .foregroundStyle(waarde.isEmpty ? TrainingKleur.setVoorbeeld : Kleur.tekst).lineLimit(1).minimumScaleFactor(0.6).padding(.horizontal, 4)
                .frame(maxWidth: .infinity, minHeight: 50).modifier(TrainingVakRand()).contentShape(Rectangle())
        }
        .accessibilityLabel(label).accessibilityValue(waarde.isEmpty ? t("leeg") : waarde)
    }
}

// MARK: - De vorige keren

struct TrainingHistoriekBlad: View {
    @ObservedObject var model: TrainingModel
    let slot: Slot

    var body: some View {
        let keren = model.historiek(slot), beste = TrainingRegels.zwaarste(keren)
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                TrainingBladKop(label: t("Vorige keren"), titel: slot.naam)
                if let fout = model.historieFout { FoutRegel(tekst: fout).padding(.top, 14) }
                if let beste, beste.kg > 0 {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(t("Je zwaarste set, {dag}", ["dag": TrainingTekst.datumInZin(beste.datum)])).font(.tekst(14)).foregroundStyle(Kleur.dim)
                        Text(t("{kg} kg × {n}", ["kg": TrainingTekst.nl(beste.kg), "n": TrainingTekst.nl(beste.reps)])).font(.tekst(19, .semibold)).foregroundStyle(Kleur.accent)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 16).padding(.vertical, 13).trainingKaart().padding(.top, 16)
                    .accessibilityElement(children: .combine)
                }
                if keren.isEmpty, model.historieFout == nil {
                    Text(t("Na je eerste keer staan je cijfers hier.")).font(.tekst(16)).foregroundStyle(Kleur.dim).padding(.top, 16)
                }
                ForEach(Array(keren.enumerated()), id: \.offset) { i, keer in
                    VStack(alignment: .leading, spacing: 3) {
                        Text(TrainingTekst.hoofdletter(TrainingTekst.datumInZin(keer.datum))).font(.tekst(14)).foregroundStyle(Kleur.dim)
                        Text(TrainingTekst.setsKort(keer.sets)).font(.tekst(17, .semibold)).foregroundStyle(Kleur.tekst)
                        if let zwaar = TrainingTekst.zwaarte(keer.sets) { Text(zwaar).font(.tekst(15)).foregroundStyle(Kleur.dim) }
                    }
                    .fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity, alignment: .leading).padding(.vertical, 13)
                    .overlay(alignment: .bottom) { if i < keren.count - 1 { Rectangle().fill(TrainingKleur.lijn).frame(height: 1) } }
                    .accessibilityElement(children: .combine)
                }
            }
            .padding(.horizontal, 18).padding(.top, 20).padding(.bottom, 28)
        }
    }
}

// MARK: - De uitleg in het groot

struct TrainingUitvoeringBlad: View {
    let oefening: Oefening
    @State private var beeld: OefenBeeld?
    /// De eigen video van MDK met haar tekst; zonder blijft het de animatie of de tekening.
    @State private var video: OefenVideo?
    @State private var kort: URL?
    @State private var gezocht = false
    /// De uitlegvideo komt rechtstreeks van de server. Lukt dat niet, dan blijft de korte video, als die op het toestel staat.
    @State private var geenUitleg = false
    /// Hoeveel van het blad in beeld is: daar past de uitlegvideo in, onder de naam.
    @State private var vak = CGSize.zero
    @State private var kopHoogte: CGFloat = 94
    /// Elke tik op "Opnieuw proberen" is een nieuwe poging: alles wordt opnieuw opgehaald, te beginnen met de uitlegvideo.
    @State private var poging = 0

    /// Een tekening van Workout Guide vraagt een zichtbare bronvermelding (CC BY-SA 4.0); een eigen figuur niet.
    private var bron: Bool { video == nil && beeld?.soort == .tekening && !(oefening.art ?? "").hasPrefix("mdk-") }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                TrainingBladKop(label: t("Uitleg"), titel: oefening.name_nl).onGeometryChange(for: CGFloat.self, of: { $0.size.height }) { kopHoogte = $0 }
                if let video {
                    if video.uitleg, !geenUitleg {
                        OefenUitlegVideo(video: video, ruimte: CGSize(width: vak.width - 36, height: vak.height - kopHoogte - 56)) { gezocht = false; geenUitleg = true; Task { await haalKort(video) } }.padding(.top, 14)
                    } else if let kort {
                        vierkant { OefenKorteVideo(bestand: kort) }
                    } else if gezocht {
                        laadtNiet
                    } else {
                        vierkant { ProgressView().tint(Kleur.accent) }
                    }
                    if let tekst = video.tekst, !tekst.leeg { OefenUitlegTekst(tekst: tekst, titel: oefening.name_nl).padding(.top, 18) }
                } else {
                    // Heeft een oefening van de coach enkel een noot en geen tekening, dan valt er niets op te halen: de noot volstaat.
                    if gezocht, beeld == nil { if (oefening.image_note ?? "").isEmpty || !(oefening.art ?? "").isEmpty { laadtNiet } }
                    else { vierkant { if let beeld { AansluitenOefenBeeld(beeld: beeld).padding(12) } else { ProgressView().tint(Kleur.accent) } } }
                    if let spieren = TrainingTekst.spieren(oefening) {
                        OefenUitlegTekst(tekst: .init(spieren: [spieren]), titel: oefening.name_nl).padding(.top, 18)
                    }
                    if let noot = oefening.image_note, !noot.isEmpty {
                        Text(noot).font(.tekst(15)).foregroundStyle(Kleur.dim).lineSpacing(3).padding(.top, 14)
                    }
                    if bron {
                        Text(.init(t("Illustratie: {maker} ({werk}), naar {naar}. Aangepast voor deze app. {licentie}", [
                            "maker": "Bryl Lim", "werk": "[Workout Guide](https://github.com/bryllim/workout-guide)", "naar": "[Everkinetic](https://github.com/everkinetic/data)",
                            "licentie": "[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/deed.\(Taal.nu.engels ? "en" : "nl"))"])))
                            .font(.tekst(13)).foregroundStyle(TrainingKleur.voorbeeld).tint(TrainingKleur.voorbeeld).lineSpacing(3).padding(.top, 14)
                    }
                }
            }
            .padding(.horizontal, 18).padding(.top, 20).padding(.bottom, 28)
        }
        .background(GeometryReader { g in Color.clear.onAppear { vak = g.size }.onChange(of: g.size) { _, maat in vak = maat } })
        // Het blad staat boven het tabblad: wat erin beweegt, mag bewegen.
        .environment(\.inBeeld, true)
        .task(id: poging) {
            geenUitleg = false; kort = nil; gezocht = false
            if let gevonden = await OefenVideos.voor(oefening.id) {
                video = gevonden
                if !gevonden.uitleg { await haalKort(gevonden) }
            } else {
                beeld = await OefenBeelden.haal(oefening.art)
                gezocht = true
            }
        }
    }

    private func haalKort(_ video: OefenVideo) async { kort = await OefenVideos.kortBestand(video); gezocht = true }

    private var laadtNiet: some View {
        PaginaFout(tekst: t("De uitleg laadt niet. Kijk je verbinding na en probeer opnieuw.")) { poging += 1 }.padding(.top, 14)
    }

    /// Het vierkante kader van de korte video of de tekening.
    private func vierkant<Inhoud: View>(@ViewBuilder _ inhoud: () -> Inhoud) -> some View {
        (video != nil ? Color.white : TrainingKleur.vak).aspectRatio(1, contentMode: .fit).overlay { inhoud() }
            .frame(maxWidth: 320).clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
            .frame(maxWidth: .infinity).padding(.top, 14)
    }
}
