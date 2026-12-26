// Het tabblad Voeding (22/12/2026, nrs. 2, 3, 5, 10 en 26; schets "voeding"): de dag, de kaart van het kookboek, de
// ring met de macro's en de vier maaltijden, samen op één scherm. De plus opent één blad (VoedingEtenBlad.swift), een
// tik op iets wat er al staat het wijzigblad (VoedingPortieBlad.swift), en wat weggaat kan zes seconden terug.
// De cijfers komen van de server (actie voeding-dag), zodat web-app en iPhone-app hetzelfde tonen.
import SwiftUI

struct VoedingScherm: View {
    @EnvironmentObject private var sessie: Sessie
    var body: some View { VoedingPagina(sessie: sessie) }
}

private struct VoedingPagina: View {
    @EnvironmentObject private var sessie: Sessie
    @EnvironmentObject private var navigatie: Navigatie
    @StateObject private var model: VoedingModel
    @Environment(\.scenePhase) private var fase
    @StateObject private var flow: VoedingFlow
    /// De gedeelde fotostroom (FotoModel): ze krijgt de gekozen dag en de maaltijd van de aangetikte plus mee.
    @StateObject private var foto: FotoModel
    /// Wat nog op verbinding wacht, staat in de dag: het scherm volgt de wachtrij.
    @ObservedObject private var wachtrij = Wachtrij.gedeeld
    /// De maten ("1 stuk") komen kort na de start binnen: de rijen volgen ze.
    @ObservedObject private var maten = VoedingMaten.gedeeld

    init(sessie: Sessie) {
        let model = VoedingModel(), flow = VoedingFlow()
        _model = StateObject(wrappedValue: model)
        _flow = StateObject(wrappedValue: flow)
        _foto = StateObject(wrappedValue: FotoModel(sessie: sessie, datum: { model.iso }, maaltijd: { flow.maaltijd.rawValue }))
    }
    @State private var open: Set<Maaltijd> = []
    @State private var bewerk: VoedingRegel?
    /// "Verwijderen" in het wijzigblad: de pagina verwijdert zodra dat blad dicht is.
    @State private var wegNaSluiten: VoedingRegel?
    @State private var fotoWeg: VoedingRegel?
    @State private var fotoToon: VoedingFotoKijk?
    @State private var bezigMet: Set<String> = []
    @State private var doelenOpen = false
    @State private var doelenGeladen = false
    @State private var oplichten: Maaltijd?
    @State private var opnieuwBezig = false
    /// De ring groeit mee met de letters. Iets kleiner dan op web: een iPhone verliest hoogte aan zijn statusbalk en
    /// het streepje onderaan, en zo passen de vier maaltijden er nog bij.
    @ScaledMetric(relativeTo: .body) private var ringMaat: CGFloat = 116
    @Environment(\.accessibilityReduceMotion) private var rustig

    /// De dag die op het scherm mag: bij een dagwissel blijft de vorige even gedimd staan, maar lukt het laden niet, dan
    /// staan er geen cijfers van een andere dag (en zeker geen 0 kcal).
    private var dag: VoedingDagVol? { model.fout != nil && !model.dagKlopt ? nil : model.weergave }

    var body: some View {
        ScrollViewReader { rol in ScrollView { inhoud(rol) } }
        .refreshable { await model.laad(sessie); await model.laadDoelen(sessie) }
        .overlay(alignment: .bottom) { if !flow.open { VoedingTerugBalk(terug: flow.terug) } }
        .pagina()
        .onChange(of: fase) { if fase == .active { Task { await model.volgDag(sessie) } } }
        .onChange(of: navigatie.tab) { if navigatie.tab == .voeding { Task { await model.volgDag(sessie) } } }
        .task {
            await model.laad(sessie)
            await model.laadDoelen(sessie)
            doelenGeladen = true
        }
        .onReceive(NotificationCenter.default.publisher(for: .voedingGewijzigd)) { _ in Task { await model.laad(sessie) } }
        // De wachtrij verstuurde voeding, of de klant tikte op "Je hebt weer verbinding": de dag opnieuw lezen.
        .naVersturen(["nutrition_logs"]) { await model.laad(sessie) }
        .onReceive(NotificationCenter.default.publisher(for: .verbindingVerversen)) { _ in Task { await model.laad(sessie) } }
        .onChange(of: model.netToegevoegd) {
            guard let nieuw = model.netToegevoegd else { return }
            model.netToegevoegd = nil
            withAnimation(.easeOut(duration: 0.2)) { oplichten = nieuw }
            Task { try? await Task.sleep(nanoseconds: 1_200_000_000); withAnimation(.easeOut(duration: 0.6)) { if oplichten == nieuw { oplichten = nil } } }
        }
        .sheet(isPresented: $flow.open, onDismiss: { flow.naSluiten() }) { VoedingFlowBlad(model: model, flow: flow, foto: foto).environmentObject(sessie).environmentObject(navigatie) }
        .onReceive(NotificationCenter.default.publisher(for: .fotoMaaltijdBewaard)) { _ in
            flow.sluit()
            Task { await model.laad(sessie); flow.terug.toon(t("Maaltijd en foto zijn opgeslagen.")) }
        }
        .sheet(item: $bewerk, onDismiss: {
            guard let regel = wegNaSluiten else { return }
            wegNaSluiten = nil
            Task { await verwijder(regel) }
        }) { regel in VoedingBewerkBlad(model: model, regel: regel) { wegNaSluiten = regel }.environmentObject(sessie) }
        .sheet(isPresented: $doelenOpen) { VoedingDoelenBlad(model: model).environmentObject(sessie) }
        // Pas als de pagina die erboven lag weg is: anders komt het blad en verdwijnt het weer.
        .onChange(of: navigatie.doelenVraag) { Task { try? await Task.sleep(for: .milliseconds(450)); doelenOpen = true } }
        .sheet(item: $fotoToon) { VoedingFotoBlad(foto: $0).environmentObject(sessie) }
        .alert(t("Maaltijd en foto verwijderen?"), isPresented: Binding(get: { fotoWeg != nil }, set: { if !$0 { fotoWeg = nil } }), presenting: fotoWeg) { regel in
            Button(t("Annuleren"), role: .cancel) {}
            Button(t("Maaltijd en foto verwijderen"), role: .destructive) { Task { await verwijderMetFoto(regel) } }
        } message: { regel in
            let namen = regel.rij["data"]["items"].lijst.map { $0["name"].tekst.map(VoedingTaal.toon) ?? t("Maaltijd") }.joined(separator: ", ")
            Text(t("Je staat op het punt maaltijd “{namen}” en de bijbehorende foto te verwijderen.", ["namen": namen]) + "\n\n" + t("Deze dagregistratie en de bijbehorende foto worden verwijderd. Een kopie in Mijn maaltijden blijft bewaard."))
        }
    }

    private func inhoud(_ rol: ScrollViewProxy) -> some View {
        VStack(alignment: .leading, spacing: 7) {
            kop
            AansluitenStand(standVan: model.standVan)
            if let melding = model.melding { VoedingMeldingRegel(tekst: melding.tekst, soort: melding.soort) }
            WachtrijMelding(tabel: "nutrition_logs")
            kookboekKnop
            if let fout = model.fout { foutKaart(fout) }
            Group {
                // Kennen we de dag niet, dan staan er geen totalen. De plus bij elke maaltijd blijft: toevoegen kan altijd.
                if dag != nil || model.fout == nil { totalen }
                ForEach(Maaltijd.allCases) { maaltijd in maaltijdKaart(maaltijd, rol).id(maaltijd) }
            }
            .opacity(dag != nil && !model.dagKlopt ? 0.45 : 1).animation(.easeOut(duration: 0.2), value: model.dagKlopt)
            if model.kompas { VoedingKompas() }
        }
        .padding(.horizontal, 20).padding(.top, 4).padding(.bottom, 20)
    }

    // MARK: kop

    private var kop: some View {
        VStack(alignment: .leading, spacing: 0) {
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 8) { titel; Spacer(minLength: 0); dagKnoppen }
                VStack(alignment: .leading, spacing: 0) { titel; dagKnoppen.padding(.leading, -14) }
            }
            if !model.isVandaag {
                Button(t("Naar vandaag")) { Task { await model.gaNaar(Date(), sessie) } }.buttonStyle(VoedingLinkKnop(kleur: Kleur.accent, midden: false)).frame(maxWidth: .infinity, alignment: .trailing)
            }
        }
    }

    private var titel: some View {
        // Deze letter heeft veel lucht boven en onder: zonder die lucht is de regel zo hoog als de pijltjes.
        Text(t("Voeding").uppercased()).font(.kop(44)).lineLimit(1).fixedSize().padding(.vertical, -5)
            .foregroundStyle(LinearGradient(colors: [.white, Color(hex: 0xb4b4b4)], startPoint: UnitPoint(x: 0.5, y: 0.1), endPoint: UnitPoint(x: 0.5, y: 0.85)))
            .accessibilityLabel(t("Voeding")).accessibilityAddTraits(.isHeader)
    }

    private var dagKnoppen: some View {
        HStack(spacing: 2) {
            dagKnop("chevron.left", t("Vorige dag")) { await model.verzet(-1, sessie) }
            Text(VoedingTekst.dagLabel(model.iso)).font(.tekst(16)).foregroundStyle(Kleur.tekst).lineLimit(1).fixedSize()
            dagKnop("chevron.right", t("Volgende dag")) { await model.verzet(1, sessie) }.disabled(!model.kanVerder).opacity(model.kanVerder ? 1 : 0.45)
        }
        .padding(.trailing, -14)
    }

    private func dagKnop(_ teken: String, _ naam: String, _ actie: @escaping () async -> Void) -> some View {
        Button { Task { await actie() } } label: {
            Image(systemName: teken).font(.system(size: 14, weight: .semibold)).foregroundStyle(Kleur.tekst).frame(width: 44, height: 44).contentShape(Rectangle())
        }
        .buttonStyle(.plain).accessibilityLabel(naam)
    }

    private func foutKaart(_ fout: String) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            VoedingMeldingRegel(tekst: fout)
            Button(opnieuwBezig ? t("Bezig…") : t("Opnieuw proberen")) {
                opnieuwBezig = true
                Task { await model.laad(sessie); await model.laadDoelen(sessie); doelenGeladen = true; opnieuwBezig = false }
            }
            .buttonStyle(VoedingRandKnop()).disabled(opnieuwBezig)
        }
        .padding(.vertical, 4)
    }

    // MARK: kookboek

    private var kookboekKnop: some View {
        Button { navigatie.open(.kookboek) } label: {
            HStack(spacing: 14) {
                VStack(alignment: .leading, spacing: 3) {
                    Text(verbatim: "MDK").font(.kop(14)).tracking(0.5).foregroundStyle(VoedingKleur.kookboek).rotationEffect(.degrees(-3)).accessibilityHidden(true)
                    Text(t("Makkelijk doelgericht koken").uppercased()).font(.kop(26)).lineSpacing(-3).foregroundStyle(.white).multilineTextAlignment(.leading)
                        .fixedSize(horizontal: false, vertical: true)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                HStack(spacing: 6) { Text(t("Kookboek").uppercased()).font(.tekst(11, .bold)).tracking(1.5); Image(systemName: "arrow.right").font(.system(size: 11, weight: .bold)) }
                    .foregroundStyle(Color(hex: 0x141414)).padding(.leading, 13).padding(.trailing, 14).padding(.vertical, 9)
                    .background(VoedingKleur.kookboek).clipShape(Capsule()).fixedSize()
            }
            .padding(.leading, 18).padding(.trailing, 16).padding(.vertical, 13).frame(minHeight: 76)
            .background {
                ZStack {
                    Color(hex: 0x141414)
                    RadialGradient(colors: [VoedingKleur.kookboek.opacity(0.18), .clear], center: .topTrailing, startRadius: 0, endRadius: 110)
                }
            }
            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(VoedingKleur.kookboek.opacity(0.28), lineWidth: 1))
        }
        .buttonStyle(.plain).accessibilityLabel("\(t("Makkelijk doelgericht koken")). \(t("Kookboek"))")
    }

    // MARK: dagtotalen

    private func toonKleur(_ toon: String?) -> Color {
        switch toon { case "accent": return Kleur.accent; case "over": return Kleur.fout; case "groen": return VoedingKleur.groenBalk; default: return VoedingKleur.neutraal }
    }

    private var totalen: some View {
        let stand = dag?.stand
        return VStack(spacing: 12) {
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 20) { ring(stand?.kcal); naastRing(stand).frame(maxWidth: .infinity, alignment: .leading) }
                VStack(spacing: 12) { ring(stand?.kcal); naastRing(stand) }
            }
            // Twee kolommen, op een smal toestel met een iets kleinere letter; past ook dat niet, dan onder elkaar.
            ViewThatFits(in: .horizontal) {
                VoedingKolommen { balken(stand, ["eiwit", "vet"]); balken(stand, ["kh", "vezels"]) }
                VoedingKolommen { balken(stand, ["eiwit", "vet"], letter: 13); balken(stand, ["kh", "vezels"], letter: 13) }
                balken(stand, ["eiwit", "kh", "vet", "vezels"])
            }
        }
        .padding(.horizontal, 16).padding(.vertical, 12).kaart()
        .accessibilityElement(children: .contain).accessibilityLabel(t("Dagtotalen"))
    }

    /// De ring: wat er nog over is, of (roze) wat er te veel is.
    private func ring(_ k: VoedingDagVol.KcalStand?) -> some View {
        let gegeten = k?.gegeten ?? 0, rest = k.flatMap { k in k.doel.map { k.rest ?? ($0 - gegeten) } }
        let groot = k == nil ? "" : VoedingTekst.heel(rest.map(abs) ?? gegeten)
        let klein = k == nil ? t("Laden…") : rest.map { $0 >= 0 ? t("kcal over") : t("kcal te veel") } ?? t("kcal gegeten")
        let lees: String
        if let doel = k?.doel, let rest {
            let vul = ["gegeten": VoedingTekst.heel(gegeten), "doel": VoedingTekst.heel(doel), "rest": VoedingTekst.heel(abs(rest))]
            lees = rest >= 0 ? t("Kcal: {gegeten} van {doel} gegeten, {rest} over", vul) : t("Kcal: {gegeten} van {doel} gegeten, {rest} te veel", vul)
        } else if k != nil { lees = t("Kcal: {gegeten} gegeten, geen doel ingesteld", ["gegeten": VoedingTekst.heel(gegeten)]) }
        else { lees = t("Laden…") }
        let maat = min(ringMaat, 200)
        return ZStack {
            Circle().stroke(VoedingKleur.spoor, lineWidth: 10)
            Circle().trim(from: 0, to: max(0, min(1, k?.doel == nil ? 0 : (k?.deel ?? 0))))
                .stroke(toonKleur(k?.toon), style: StrokeStyle(lineWidth: 10, lineCap: .round)).rotationEffect(.degrees(-90))
                .animation(.easeOut(duration: 0.35), value: k?.deel)
            VStack(spacing: 0) {
                if !groot.isEmpty { Text(groot).font(.tekst(29, .bold)).foregroundStyle(Kleur.tekst).lineLimit(1).minimumScaleFactor(0.6).contentTransition(.numericText()) }
                Text(klein).font(.tekst(14)).foregroundStyle(Kleur.dim).lineLimit(1).minimumScaleFactor(0.93)
            }
            .padding(.horizontal, 15)
        }
        .padding(5).frame(width: maat, height: maat)
        .accessibilityElement(children: .ignore).accessibilityLabel(lees)
    }

    @ViewBuilder private func naastRing(_ stand: VoedingDagVol.Stand?) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            if let k = stand?.kcal {
                if let doel = k.doel {
                    if k.toon == "over" {
                        regel("Doel {doel}", "doel", VoedingTekst.heel(doel)); regel("Gegeten {gegeten}", "gegeten", VoedingTekst.heel(k.gegeten ?? 0))
                    } else {
                        Text(t("Gegeten {gegeten} van {doel}", ["gegeten": VoedingTekst.heel(k.gegeten ?? 0), "doel": VoedingTekst.heel(doel)])).font(.tekst(16)).foregroundStyle(Kleur.tekst).fixedSize(horizontal: false, vertical: true)
                    }
                } else if doelenGeladen, geenDoelen(stand) {
                    Text(model.kompas ? t("Nog geen voedingsdoelen. Stel ze zelf in.") : t("Nog geen voedingsdoelen van je coach")).font(.tekst(16)).foregroundStyle(Kleur.dim).fixedSize(horizontal: false, vertical: true)
                }
            }
            if model.kompas {
                Button(t("Doelen aanpassen")) { doelenOpen = true }.buttonStyle(VoedingLinkKnop(kleur: Kleur.accent, midden: false))
            }
        }
    }

    private func geenDoelen(_ s: VoedingDagVol.Stand?) -> Bool {
        s?.kcal.doel == nil && s?.eiwit.doel == nil && s?.kh.doel == nil && s?.vet.doel == nil && s?.vezels.doel == nil
    }

    /// "Doel 2.000": één zin, met het getal in wit.
    private func regel(_ zin: String, _ sleutel: String, _ waarde: String) -> some View {
        var tekst = AttributedString(t(zin, [sleutel: waarde]))
        tekst.foregroundColor = Kleur.dim
        if let plek = tekst.range(of: waarde) { tekst[plek].foregroundColor = Kleur.tekst }
        return Text(tekst).font(.tekst(16)).fixedSize(horizontal: false, vertical: true)
    }

    private func balken(_ stand: VoedingDagVol.Stand?, _ welke: [String], letter: CGFloat = 14.5) -> some View {
        VStack(spacing: 10) {
            ForEach(welke, id: \.self) { macro in
                switch macro {
                case "eiwit": balk(t("Eiwit"), stand?.eiwit, letter)
                case "kh": balk(t("Koolhydraten"), stand?.kh, letter)
                case "vet": balk(t("Vet"), stand?.vet, letter)
                default: balk(t("Vezels"), stand?.vezels, letter)
                }
            }
        }
    }

    private func balk(_ naam: String, _ m: VoedingDagVol.MacroStand?, _ letter: CGFloat) -> some View {
        var tekst = "", lees = naam
        if let m {
            let w = m.gegeten ?? 0
            if let d = m.doel {
                tekst = t("{gegeten} van {doel} g", ["gegeten": VoedingTekst.heel(w), "doel": VoedingTekst.heel(d)])
                lees = t("{naam}: {gram} gram van {doel} gram", ["naam": naam, "gram": VoedingTekst.komma(w), "doel": VoedingTekst.heel(d)])
            } else {
                tekst = "\(VoedingTekst.heel(w)) g"
                lees = t("{naam}: {gram} gram, geen doel ingesteld", ["naam": naam, "gram": VoedingTekst.komma(w)])
            }
        }
        return VStack(spacing: 6) {
            HStack(alignment: .firstTextBaseline, spacing: 0) {
                Text(naam).font(.tekst(letter)).foregroundStyle(Kleur.tekst).lineLimit(1).fixedSize()
                Spacer(minLength: 6)
                Text(tekst).font(.tekst(min(14, letter))).foregroundStyle(m?.toon == "groen" ? VoedingKleur.groen : Kleur.dim).lineLimit(1).fixedSize()
            }
            GeometryReader { g in
                ZStack(alignment: .leading) {
                    Capsule().fill(VoedingKleur.spoor)
                    Capsule().fill(toonKleur(m?.toon)).frame(width: g.size.width * max(0, min(100, m?.procent ?? 0)) / 100)
                        .animation(.easeOut(duration: 0.35), value: m?.procent)
                }
            }
            .frame(height: 7)
        }
        .accessibilityElement(children: .ignore).accessibilityLabel(lees)
    }

    // MARK: maaltijden

    private func maaltijdKaart(_ maaltijd: Maaltijd, _ rol: ScrollViewProxy) -> some View {
        let regels = dag == nil && model.fout == nil ? [] : model.regels(maaltijd)
        let isOpen = open.contains(maaltijd) && !regels.isEmpty
        return VStack(spacing: 0) {
            HStack(spacing: 8) {
                if regels.isEmpty { maaltijdKop(maaltijd, regels) }
                else {
                    Button {
                        withAnimation(.easeOut(duration: 0.2)) { if isOpen { open.remove(maaltijd) } else { open.insert(maaltijd) } }
                        if !isOpen { toonHelemaal(maaltijd, rol, lang: regels.count > 8) }
                    } label: { maaltijdKop(maaltijd, regels, open: isOpen).contentShape(Rectangle()) }
                        .buttonStyle(.plain).accessibilityHint(isOpen ? t("Tik om de producten te verbergen") : t("Tik om de producten te tonen"))
                }
                VoedingPlus(naam: t("Toevoegen aan {maaltijd}", ["maaltijd": maaltijd.label.lowercased()])) { flow.start(maaltijd) }
            }
            .frame(minHeight: 52)
            if isOpen {
                VStack(spacing: 0) {
                    ForEach(regels) { regel in
                        Rectangle().fill(Color(hex: 0x2a2a2a)).frame(height: 1)
                        itemRij(regel)
                    }
                }
                .padding(.bottom, 6)
            }
        }
        .padding(.leading, 16).padding(.trailing, 10)
        .background(Kleur.accent.opacity(oplichten == maaltijd ? 0.1 : 0))
        .kaart()
    }

    /// Een kaart onderaan gaat achter de balk open: dan schuift de pagina net genoeg op.
    private func toonHelemaal(_ maaltijd: Maaltijd, _ rol: ScrollViewProxy, lang: Bool) {
        Task {
            try? await Task.sleep(nanoseconds: 230_000_000)
            withAnimation(rustig ? nil : .easeOut(duration: 0.25)) { rol.scrollTo(maaltijd, anchor: lang ? .top : nil) }
        }
    }

    /// "Ontbijt  483 kcal" met eronder "Havermout, magere kwark, banaan"; een lege maaltijd zegt "Nog niets". Laadde de dag
    /// niet, dan weten we dat niet: dan staat er enkel wat nog op verbinding wacht, zonder som.
    private func maaltijdKop(_ maaltijd: Maaltijd, _ regels: [VoedingRegel], open: Bool = false) -> some View {
        VStack(alignment: .leading, spacing: 1) {
            VoedingVloei(spacing: 8) {
                Text(maaltijd.label).font(.tekst(18, .semibold)).foregroundStyle(Kleur.tekst)
                if dag != nil, !regels.isEmpty { Text(VoedingTekst.kcal(regels.reduce(0) { $0 + $1.macro.kcal })).font(.tekst(15)).foregroundStyle(Kleur.dim).padding(.top, 3) }
            }
            // Open staan de producten eronder: dan hoeft de opsomming er niet nog eens bij.
            if !open, dag != nil || !regels.isEmpty {
                Text(regels.isEmpty ? t("Nog niets") : VoedingNamen.opsomming(regels.map(\.item))).font(.tekst(15)).foregroundStyle(Kleur.dim).lineLimit(1)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading).accessibilityElement(children: .combine)
    }

    private func itemRij(_ regel: VoedingRegel) -> some View {
        let bezig = bezigMet.contains(regel.rij["id"].idTekst ?? ""), maat = maten.maat(regel.naam)
        // Iets zonder gewicht draagt zijn aantal porties in de naam: hier staat dat eronder.
        let basis = VoedingBasis(item: regel.item)
        let portie = basis.soort == .gram ? maten.portieTekst(regel.gram, maat: maat, eenheid: Voedingslijst.eenheid(regel.naam)) : VoedingMaten.portiesTekst(basis.hoeveel)
        let naam = VoedingMaten.naamZonderMaat(basis.naam, maat)
        return VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 8) {
                Button { bewerk = regel } label: {
                    VStack(alignment: .leading, spacing: 1) {
                        Text(naam).font(.tekst(16, .medium)).foregroundStyle(Kleur.tekst).multilineTextAlignment(.leading).lineLimit(2)
                        Text("\(portie), \(VoedingTekst.kcal(regel.macro.kcal))").font(.tekst(14.5)).foregroundStyle(Kleur.dim)
                        if regel.wacht { Text(t("Wacht op verbinding")).font(.tekst(14)).foregroundStyle(VoedingKleur.oranje) }
                    }
                    .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading).contentShape(Rectangle())
                }
                .buttonStyle(.plain).accessibilityHint(t("Tik om de hoeveelheid te wijzigen"))
                Button { Task { await verwijder(regel) } } label: {
                    Image(systemName: "xmark").font(.system(size: 14, weight: .medium)).foregroundStyle(Kleur.dim).frame(width: 44, height: 44).contentShape(Rectangle())
                }
                .buttonStyle(.plain).accessibilityLabel(regel.fotoId == nil || regel.wacht ? t("Verwijder {naam}", ["naam": naam]) : t("Verwijder {naam} en foto", ["naam": naam]))
            }
            if let id = regel.fotoId, regel.index == 0 {
                Button(t("Foto bekijken")) { fotoToon = VoedingFotoKijk(id: id, naam: regel.naam) }.buttonStyle(VoedingLinkKnop(kleur: Kleur.accent, midden: false))
                    .accessibilityLabel(t("Bekijk foto van {naam}", ["naam": naam]))
            }
        }
        .padding(.vertical, 6).disabled(bezig).opacity(bezig ? 0.4 : 1)
    }

    /// Meteen weg, met "Banaan verwijderd · Zet terug". Een maaltijd met foto kan niet terug: daar vraagt de app het eerst.
    private func verwijder(_ regel: VoedingRegel) async {
        if regel.fotoId != nil, !regel.wacht { fotoWeg = regel; return }
        let sleutel = regel.rij["id"].idTekst ?? ""
        guard bezigMet.insert(sleutel).inserted else { return }
        defer { bezigMet.remove(sleutel) }
        let naam = maten.kort(VoedingBasis(item: regel.item).naam)
        do {
            let weg = try await model.verwijder(regel, sessie)
            flow.terug.toon(t("{naam} verwijderd", ["naam": naam])) { [model, sessie] in try await model.zetTerug(weg, sessie) }
        }
        catch where Wachtrij.isGeenVerbinding(error) { flow.terug.toon(VoedingModel.geenVerbindingVerwijderen) }
        catch { flow.terug.toon(t("Verwijderen mislukt: {fout}", ["fout": error.localizedDescription])) }
    }

    private func verwijderMetFoto(_ regel: VoedingRegel) async {
        let sleutel = regel.rij["id"].idTekst ?? ""
        guard bezigMet.insert(sleutel).inserted else { return }
        defer { bezigMet.remove(sleutel) }
        do { try await model.verwijderMetFoto(regel, sessie); flow.terug.toon(t("Maaltijd en foto verwijderd.")) }
        catch { model.meld(t("Verwijderen niet bevestigd: {fout}. Probeer dezelfde maaltijd en foto opnieuw te verwijderen.", ["fout": error.localizedDescription]), .fout) }
    }
}

/// Twee kolommen waarvan de rechtse breder is: zo staat "Koolhydraten 120 van 240 g" op één regel. Heeft een kolom meer
/// nodig, dan krijgt ze dat van de andere. Past het niet, dan zet het scherm alles onder elkaar (ViewThatFits kijkt naar
/// de ideale breedte).
private struct VoedingKolommen: Layout {
    private let tussen: CGFloat = 14, links: CGFloat = 0.42

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        guard subviews.count == 2 else { return .zero }
        let breedte = proposal.width ?? (ideaal(subviews).reduce(0, +) + tussen), b = breedtes(breedte, subviews)
        return CGSize(width: breedte, height: zip(subviews, b).map { $0.sizeThatFits(ProposedViewSize(width: $1, height: nil)).height }.max() ?? 0)
    }
    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        guard subviews.count == 2 else { return }
        let b = breedtes(bounds.width, subviews)
        subviews[0].place(at: bounds.origin, proposal: ProposedViewSize(width: b[0], height: nil))
        subviews[1].place(at: CGPoint(x: bounds.minX + b[0] + tussen, y: bounds.minY), proposal: ProposedViewSize(width: b[1], height: nil))
    }
    private func ideaal(_ subviews: Subviews) -> [CGFloat] { subviews.map { $0.sizeThatFits(.unspecified).width } }
    private func breedtes(_ totaal: CGFloat, _ subviews: Subviews) -> [CGFloat] {
        let vrij = max(0, totaal - tussen), nodig = ideaal(subviews), b = min(vrij, max(nodig[0], min(vrij * links, vrij - nodig[1])))
        return [b, vrij - b]
    }
}

struct VoedingFotoKijk: Identifiable { let id: String; let naam: String }

/// De foto bij een maaltijd, via een privé-adres dat de server een minuut geldig maakt.
struct VoedingFotoBlad: View {
    @EnvironmentObject private var sessie: Sessie
    @Environment(\.dismiss) private var sluit
    let foto: VoedingFotoKijk
    @State private var beeld: UIImage?
    @State private var fout: String?

    var body: some View {
        VoedingVenster(titel: t("Je maaltijdfoto"), onder: foto.naam, sluit: { sluit() }) {
            Group {
                if let beeld {
                    Image(uiImage: beeld).resizable().scaledToFit().clipShape(RoundedRectangle(cornerRadius: 14)).accessibilityLabel(t("Je maaltijdfoto"))
                } else if let fout { VoedingMeldingRegel(tekst: fout) }
                else { ProgressView().tint(Kleur.accent).frame(maxWidth: .infinity).padding(.vertical, 40) }
            }
            .padding(.top, 14)
        }
        .presentationDragIndicator(.visible).presentationBackground(VoedingKleur.blad).presentationCornerRadius(22)
        .task {
            do {
                let uit: JSON = try await API(sessie: sessie).post("media/preview", ["asset_id": .tekst(foto.id)], wacht: 45)
                guard let adres = uit["url"].tekst, let url = URL(string: adres) else { throw AppFout(t("De fotovoorvertoning kon niet worden bevestigd.")) }
                let (data, _) = try await URLSession.shared.data(from: url)
                guard data.count <= 10 * 1024 * 1024, let gelezen = UIImage(data: data) else { throw AppFout(t("Deze maaltijdfoto is niet beschikbaar voor je account.")) }
                beeld = gelezen
            } catch { fout = error.localizedDescription }
        }
    }
}
