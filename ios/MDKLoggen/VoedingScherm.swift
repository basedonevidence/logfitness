// Het tabblad Voeding, zoals app/voeding.html: de kop met de dagknoppen, de banner van het kookboek, de kaart met
// de ring en de macrobalken, de vier maaltijden, Mijn maaltijden en (voor Kompas) het blok "Mijn voeding-data".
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
    @State private var fotoKiezen = false

    init(sessie: Sessie) {
        let model = VoedingModel(), flow = VoedingFlow()
        _model = StateObject(wrappedValue: model)
        _flow = StateObject(wrappedValue: flow)
        _foto = StateObject(wrappedValue: FotoModel(sessie: sessie, datum: { model.iso }, maaltijd: { flow.maaltijd.rawValue }))
    }
    @State private var open: Set<Maaltijd> = []
    @State private var bewerk: VoedingRegel?
    @State private var fotoWeg: VoedingRegel?
    @State private var fotoToon: VoedingFotoKijk?
    @State private var bezigMet: Set<String> = []
    @State private var doelenOpen = false
    @State private var doelenGeladen = false
    @State private var oplichten: Maaltijd?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                AansluitenStand(standVan: model.standVan).padding(.bottom, 8)
                kop
                if let status = ondertitel { VoedingStil(tekst: status).padding(.top, 4) }
                if let melding = model.melding { VoedingMeldingRegel(tekst: melding.tekst, soort: melding.soort).padding(.top, 12) }
                WachtrijMelding(tabel: "nutrition_logs").padding(.top, 12)
                if let fout = model.fout {
                    VStack(spacing: 8) {
                        VoedingMeldingRegel(tekst: fout)
                        Button("Overzicht vernieuwen") { Task { await model.laad(sessie); if model.fout == nil { model.meld("Je overzicht is vernieuwd.", .ok) } } }.buttonStyle(VoedingStilKnop())
                    }
                    .padding(.top, 12)
                }
                kookboekKnop.padding(.top, 14)
                Group {
                    totalen.padding(.top, 14)
                    ForEach(Maaltijd.allCases) { maaltijdKaart($0).padding(.top, 12) }
                }
                .opacity(model.dag != nil && !model.dagKlopt ? 0.45 : 1).animation(.easeOut(duration: 0.2), value: model.dagKlopt)
                mijnMaaltijdenKnop.padding(.top, 18)
                if model.kompas { VoedingDataPaneel(model: model).padding(.top, 28) }
            }
            .padding(.horizontal, 20).padding(.top, 14).padding(.bottom, 32)
        }
        .refreshable { await model.laad(sessie); await model.laadDoelen(sessie) }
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
        .sheet(isPresented: $flow.open) { VoedingFlowBlad(model: model, flow: flow, fotoWacht: foto.concept.wacht).environmentObject(sessie) }
        .modifier(FotoKiezer(open: $fotoKiezen, model: foto))
        .sheet(isPresented: $foto.bladOpen) { FotoBlad(model: foto) }
        .onChange(of: flow.fotoVraag) {
            // Even wachten tot het blad met de keuzes dicht is: een ander venster kan pas daarna openen.
            Task { try? await Task.sleep(nanoseconds: 450_000_000); if foto.tik() { fotoKiezen = true } }
        }
        .onReceive(NotificationCenter.default.publisher(for: .fotoMaaltijdBewaard)) { _ in
            Task { await model.laad(sessie); model.meld("Maaltijd en foto zijn opgeslagen.", .ok) }
        }
        .sheet(item: $bewerk) { regel in VoedingBewerkBlad(model: model, regel: regel).environmentObject(sessie) }
        .sheet(isPresented: $doelenOpen) { VoedingDoelenBlad(model: model).environmentObject(sessie) }
        .sheet(item: $fotoToon) { VoedingFotoBlad(foto: $0).environmentObject(sessie) }
        .alert("Maaltijd en foto verwijderen?", isPresented: Binding(get: { fotoWeg != nil }, set: { if !$0 { fotoWeg = nil } }), presenting: fotoWeg) { regel in
            Button("Annuleren", role: .cancel) {}
            Button("Maaltijd en foto verwijderen", role: .destructive) { Task { await verwijderMetFoto(regel) } }
        } message: { regel in
            let namen = regel.rij["data"]["items"].lijst.map { $0["name"].tekst ?? "Maaltijd" }.joined(separator: ", ")
            Text("Je staat op het punt maaltijd “\(namen)” en de bijbehorende foto te verwijderen.\n\nDeze dagregistratie en de bijbehorende foto worden verwijderd. Een kopie in Mijn maaltijden blijft bewaard.")
        }
    }

    // MARK: kop

    private var kop: some View {
        VStack(alignment: .leading, spacing: 6) {
            Button { navigatie.ga(.vandaag) } label: {
                HStack(spacing: 8) { Image(systemName: "arrow.left").font(.system(size: 11, weight: .semibold)); Text("PORTAL").font(.tekst(11, .medium)).tracking(2.6) }
                    .foregroundStyle(Kleur.dim).frame(minHeight: 44, alignment: .leading).contentShape(Rectangle())
            }
            .buttonStyle(.plain).accessibilityLabel("Terug naar Portal")
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 12) { titel; Spacer(minLength: 0); dagKnoppen }
                VStack(alignment: .trailing, spacing: 8) { titel.frame(maxWidth: .infinity, alignment: .leading); dagKnoppen }
            }
        }
    }

    private var titel: some View {
        Text("VOEDING").font(.kop(42)).lineLimit(1).fixedSize()
            .foregroundStyle(LinearGradient(colors: [.white, Color(hex: 0xaaaaaa), Color(hex: 0x777777)], startPoint: .top, endPoint: .bottom))
            .accessibilityAddTraits(.isHeader)
    }

    private var dagKnoppen: some View {
        HStack(spacing: 8) {
            if !model.isVandaag {
                Button { Task { await model.gaNaar(Date(), sessie) } } label: {
                    Text("Vandaag").font(.tekst(12.5)).foregroundStyle(Kleur.accent).padding(.horizontal, 10).frame(height: 44).dagVlak()
                }
                .buttonStyle(.plain).accessibilityLabel("Naar vandaag")
            }
            dagKnop("chevron.left", "Vorige dag") { await model.verzet(-1, sessie) }
            Text(VoedingTekst.dagLabel(model.iso)).font(.tekst(15)).foregroundStyle(Kleur.tekst).lineLimit(1).minimumScaleFactor(0.8).frame(minWidth: 64)
            dagKnop("chevron.right", "Volgende dag") { await model.verzet(1, sessie) }.disabled(!model.kanVerder).opacity(model.kanVerder ? 1 : 0.35)
        }
    }

    private func dagKnop(_ teken: String, _ naam: String, _ actie: @escaping () async -> Void) -> some View {
        Button { Task { await actie() } } label: {
            Image(systemName: teken).font(.system(size: 14, weight: .semibold)).foregroundStyle(Kleur.tekst).frame(width: 46, height: 44).dagVlak()
        }
        .buttonStyle(.plain).accessibilityLabel(naam)
    }

    /// Alleen status: de datum staat al in de dagtitel.
    private var ondertitel: String? {
        guard let dag = model.weergave else { return model.fout == nil ? "Laden…" : nil }
        if !doelenGeladen { return "Doelen laden…" }
        let s = dag.stand
        if s.kcal.doel != nil || s.eiwit.doel != nil || s.kh.doel != nil || s.vet.doel != nil || s.vezels.doel != nil { return nil }
        return model.kompas ? "Nog geen voedingsdoelen. Stel ze hieronder zelf in." : "Nog geen voedingsdoelen van je coach"
    }

    // MARK: kookboek

    private var kookboekKnop: some View {
        Button { navigatie.open(.kookboek) } label: {
            HStack(spacing: 14) {
                VStack(alignment: .leading, spacing: 3) {
                    Text("MDK").font(.kop(14)).tracking(0.5).foregroundStyle(VoedingKleur.kookboek).rotationEffect(.degrees(-3)).accessibilityHidden(true)
                    Text("MAKKELIJK DOELGERICHT KOKEN").font(.kop(26)).lineSpacing(-3).foregroundStyle(.white).multilineTextAlignment(.leading)
                        .fixedSize(horizontal: false, vertical: true)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                HStack(spacing: 6) { Text("KOOKBOEK").font(.tekst(11, .bold)).tracking(1.5); Image(systemName: "arrow.right").font(.system(size: 11, weight: .bold)) }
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
        .buttonStyle(.plain).accessibilityLabel("Makkelijk doelgericht koken. Kookboek")
    }

    // MARK: dagtotalen

    private func toonKleur(_ toon: String?) -> Color {
        switch toon { case "accent": return Kleur.accent; case "over": return Kleur.fout; case "groen": return VoedingKleur.groenBalk; default: return VoedingKleur.neutraal }
    }

    private var totalen: some View {
        let stand = model.weergave?.stand
        let k = stand?.kcal
        let groot: String, klein: String, doel: String, lees: String
        if let k {
            let gegeten = k.gegeten ?? 0
            if let d = k.doel {
                let rest = k.rest ?? (d - gegeten)
                groot = VoedingTekst.heel(abs(rest)); klein = rest >= 0 ? "kcal over" : "kcal te veel"; doel = VoedingTekst.heel(d)
                lees = "Kcal: \(VoedingTekst.rond(gegeten)) van \(VoedingTekst.rond(d)) gegeten, \(VoedingTekst.rond(abs(rest))) \(rest >= 0 ? "over" : "te veel")"
            } else {
                groot = VoedingTekst.heel(gegeten); klein = "kcal gegeten"; doel = "geen doel"
                lees = "Kcal: \(VoedingTekst.rond(gegeten)) gegeten, geen doel ingesteld"
            }
        } else { groot = "—"; klein = "totaal onbekend"; doel = "…"; lees = "Kcal: totaal tijdelijk onbekend" }
        return VStack(spacing: 20) {
            HStack(spacing: 20) {
                ZStack {
                    Circle().stroke(VoedingKleur.spoor, lineWidth: 9.6)
                    Circle().trim(from: 0, to: max(0, min(1, k?.doel == nil ? 0 : (k?.deel ?? 0))))
                        .stroke(toonKleur(k?.toon), style: StrokeStyle(lineWidth: 9.6, lineCap: .round)).rotationEffect(.degrees(-90))
                        .animation(.easeOut(duration: 0.35), value: k?.deel)
                    VStack(spacing: 2) {
                        Text(groot).font(.kop(30)).foregroundStyle(Kleur.tekst).lineLimit(1).minimumScaleFactor(0.6)
                        Text(klein).font(.tekst(10)).foregroundStyle(Kleur.dim)
                    }
                    .padding(.horizontal, 14)
                }
                .padding(4.8).frame(width: 128, height: 128)
                .accessibilityElement(children: .ignore).accessibilityLabel(lees)
                VStack(alignment: .leading, spacing: 7) {
                    regel("Doel", doel)
                    regel("Gegeten", k.map { VoedingTekst.heel($0.gegeten ?? 0) } ?? "—")
                    if model.kompas {
                        Button("Doelen aanpassen") { doelenOpen = true }.buttonStyle(VoedingPaneelKnop()).padding(.top, 6)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            LazyVGrid(columns: [GridItem(.flexible(), spacing: 20), GridItem(.flexible())], spacing: 16) {
                balk("Eiwit", stand?.eiwit); balk("Koolhydraten", stand?.kh); balk("Vet", stand?.vet); balk("Vezels", stand?.vezels)
            }
        }
        .padding(.horizontal, 18).padding(.vertical, 20).kaart()
        .accessibilityElement(children: .contain).accessibilityLabel("Dagtotalen")
    }

    private func regel(_ naam: String, _ waarde: String) -> some View {
        HStack(spacing: 6) {
            Text(naam).font(.tekst(14)).foregroundStyle(Kleur.dim)
            Text(waarde).font(.tekst(14, .semibold)).foregroundStyle(Kleur.tekst)
        }
        .accessibilityElement(children: .combine)
    }

    private func balk(_ naam: String, _ m: VoedingDagVol.MacroStand?) -> some View {
        let tekst: String, lees: String
        if let m {
            let w = VoedingTekst.js(m.gegeten ?? 0)
            if let d = m.doel { tekst = "\(w) / \(VoedingTekst.js(d)) g"; lees = "\(naam): \(w) gram van \(VoedingTekst.js(d)) gram" }
            else { tekst = "\(w) g"; lees = "\(naam): \(w) gram, geen doel ingesteld" }
        } else { tekst = "—"; lees = naam }
        let groen = m?.toon == "groen"
        return VStack(spacing: 7) {
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                Text(naam).font(.tekst(12)).foregroundStyle(Kleur.tekst).lineLimit(1)
                Spacer(minLength: 0)
                Text(tekst).font(.tekst(12, groen ? .semibold : .regular)).foregroundStyle(groen ? VoedingKleur.groen : Kleur.dim).lineLimit(1).minimumScaleFactor(0.7)
            }
            GeometryReader { g in
                ZStack(alignment: .leading) {
                    RoundedRectangle(cornerRadius: 4).fill(VoedingKleur.spoor)
                    RoundedRectangle(cornerRadius: 4).fill(toonKleur(m?.toon)).frame(width: g.size.width * max(0, min(100, m?.procent ?? 0)) / 100)
                        .animation(.easeOut(duration: 0.35), value: m?.procent)
                }
            }
            .frame(height: 7)
        }
        .accessibilityElement(children: .ignore).accessibilityLabel(lees)
    }

    // MARK: maaltijden

    private func maaltijdKaart(_ maaltijd: Maaltijd) -> some View {
        let regels = model.regels(maaltijd)
        let leeg = regels.isEmpty
        // De eerstvolgende lege maaltijd krijgt de gele plus.
        let eersteLeeg = model.dag == nil ? nil : Maaltijd.allCases.first { model.regels($0).isEmpty }
        let kcal = regels.reduce(0) { $0 + $1.macro.kcal }
        let sub = model.dag == nil ? "Totaal onbekend" : leeg ? "Nog te loggen" : "\(VoedingTekst.rond(kcal)) kcal · \(regels.count) \(regels.count == 1 ? "item" : "items")"
        let isOpen = open.contains(maaltijd) && !leeg
        return VStack(spacing: 0) {
            HStack(spacing: 12) {
                Button {
                    guard !leeg else { return }
                    withAnimation(.easeOut(duration: 0.2)) { if isOpen { open.remove(maaltijd) } else { open.insert(maaltijd) } }
                } label: {
                    VStack(alignment: .leading, spacing: 3) {
                        Text(maaltijd.label).font(.kop(23)).foregroundStyle(Kleur.tekst)
                        Text(sub).font(.tekst(12)).foregroundStyle(leeg ? VoedingKleur.dimmer : Kleur.dim)
                        if !leeg { Text(regels.map(\.naam).joined(separator: " · ")).font(.tekst(12)).foregroundStyle(Kleur.dim).lineLimit(1) }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading).contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityHint(leeg ? "" : isOpen ? "Tik om de items te verbergen" : "Tik om de items te tonen")
                let geel = leeg && maaltijd == eersteLeeg
                Button { flow.start(maaltijd) } label: {
                    Image(systemName: "plus").font(.system(size: 17, weight: .medium)).foregroundStyle(geel ? Color(hex: 0x0f0f0f) : Kleur.tekst)
                        .frame(width: 46, height: 46).background(geel ? Kleur.accent : Color(hex: 0x1f1f1f)).clipShape(Circle())
                        .overlay(Circle().stroke(geel ? Kleur.accent : Kleur.lijn, lineWidth: 1))
                }
                .buttonStyle(.plain).accessibilityLabel("Toevoegen aan \(maaltijd.label.lowercased())")
            }
            if isOpen {
                VStack(spacing: 0) {
                    ForEach(Array(regels.enumerated()), id: \.element.id) { plek, regel in
                        if plek > 0 { Rectangle().fill(Color(hex: 0x1e1e1e)).frame(height: 1) }
                        itemRij(regel)
                    }
                }
                .padding(.top, 8)
            }
        }
        .padding(.horizontal, 16).padding(.top, 16).padding(.bottom, 14)
        .background(Kleur.accent.opacity(oplichten == maaltijd ? 0.1 : 0))
        .kaart()
    }

    private func itemRij(_ regel: VoedingRegel) -> some View {
        let bron = (regel.item["source"].tekst ?? "").lowercased()
        let bezig = bezigMet.contains(regel.rij["id"].idTekst ?? "")
        return HStack(spacing: 12) {
            Button { bewerk = regel } label: {
                HStack(spacing: 12) {
                    VoedingIcoon(naam: regel.naam)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(regel.naam).font(.tekst(14.5, .medium)).foregroundStyle(Kleur.tekst).lineLimit(1)
                        VoedingVloei(spacing: 6) {
                            Text(regel.gram.flatMap { $0 > 0 ? "\(VoedingTekst.rond($0))g" : nil } ?? "1 portie")
                            Text("·")
                            Text("\(VoedingTekst.rond1(regel.macro.eiwit))g E")
                            Text("·")
                            VoedingBronMerk(tekst: VoedingTekst.bronnen[bron] ?? "Bron onbekend", geel: bron == "mdk")
                        }
                        .font(.tekst(12)).foregroundStyle(Kleur.dim)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    Text(VoedingTekst.rond(regel.macro.kcal)).font(.tekst(15, .semibold)).foregroundStyle(Kleur.tekst)
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain).accessibilityHint("Tik om de portie aan te passen")
            Button { Task { await verwijder(regel) } } label: {
                Image(systemName: "xmark").font(.system(size: 13, weight: .medium)).foregroundStyle(VoedingKleur.dimmer).frame(width: 36, height: 44).contentShape(Rectangle())
            }
            .buttonStyle(.plain).disabled(bezig).opacity(bezig ? 0.4 : 1)
            .accessibilityLabel(regel.fotoId == nil || regel.wacht ? "Verwijder \(regel.naam)" : "Verwijder \(regel.naam) en foto")
        }
        .padding(.vertical, 8)
        // Wacht op verbinding (`.item-rij--wacht`): gedempt met een stippelrand.
        .padding(.horizontal, regel.wacht ? 10 : 0)
        .overlay {
            if regel.wacht {
                RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(Kleur.lijn, style: StrokeStyle(lineWidth: 1, dash: [4, 3])).accessibilityHidden(true)
            }
        }
        .opacity(regel.wacht ? 0.72 : 1)
        .padding(.vertical, regel.wacht ? 4 : 0)
        .overlay(alignment: .bottomLeading) {
            if let foto = regel.fotoId, regel.index == 0 {
                Button("Foto bekijken") { fotoToon = VoedingFotoKijk(id: foto, naam: regel.naam) }
                    .font(.tekst(12)).foregroundStyle(Kleur.accent).padding(.leading, 50).offset(y: 14).frame(minHeight: 44)
                    .accessibilityLabel("Bekijk foto van \(regel.naam)")
            }
        }
        .padding(.bottom, regel.fotoId != nil && regel.index == 0 ? 22 : 0)
    }

    private func verwijder(_ regel: VoedingRegel) async {
        if regel.fotoId != nil, !regel.wacht { fotoWeg = regel; return }
        let sleutel = regel.rij["id"].idTekst ?? ""
        bezigMet.insert(sleutel)
        defer { bezigMet.remove(sleutel) }
        do { try await model.wijzig(regel, nieuw: nil, sessie); model.meld("Item verwijderd.", .ok) }
        catch where Wachtrij.isGeenVerbinding(error) { model.meld(VoedingModel.geenVerbindingVerwijderen, .info) }
        catch { model.meld("Verwijderen mislukt: \(error.localizedDescription)", .fout) }
    }

    private func verwijderMetFoto(_ regel: VoedingRegel) async {
        let sleutel = regel.rij["id"].idTekst ?? ""
        guard !bezigMet.contains(sleutel) else { return }
        bezigMet.insert(sleutel)
        defer { bezigMet.remove(sleutel) }
        do { try await model.verwijderMetFoto(regel, sessie); model.meld("Maaltijd en foto verwijderd.", .ok) }
        catch { model.meld("Verwijderen niet bevestigd: \(error.localizedDescription). Probeer dezelfde maaltijd en foto opnieuw te verwijderen.", .fout) }
    }

    private var mijnMaaltijdenKnop: some View {
        Button { navigatie.open(.maaltijden) } label: {
            HStack(spacing: 10) {
                VStack(spacing: 2) { ForEach(0..<3, id: \.self) { _ in Rectangle().stroke(Kleur.tekst, lineWidth: 1.4).frame(width: 15, height: 4) } }.accessibilityHidden(true)
                Text("MIJN MAALTIJDEN").font(.tekst(11)).tracking(1.4).foregroundStyle(Kleur.tekst)
            }
            .frame(maxWidth: .infinity, minHeight: 54).background(Color(hex: 0x111111))
            .clipShape(RoundedRectangle(cornerRadius: 15, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 15, style: .continuous).stroke(Kleur.lijn, lineWidth: 1))
        }
        .buttonStyle(.plain)
    }
}

private extension View {
    /// Het vlak van een dagknop: donker met een dunne rand.
    func dagVlak() -> some View {
        self.background(Kleur.veld).clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(Kleur.lijn, lineWidth: 1))
    }
}

/// Een gelogd item: de portie aanpassen of het item verwijderen. De rij blijft dezelfde rij.
struct VoedingBewerkBlad: View {
    @EnvironmentObject private var sessie: Sessie
    @Environment(\.dismiss) private var sluit
    @ObservedObject var model: VoedingModel
    let regel: VoedingRegel
    @State private var gram = 100.0
    @State private var bezig = false
    @State private var fout: String?

    private var start: Double? { regel.gram.flatMap { $0 >= 1 ? $0 : nil } }
    private var per100: Macro { regel.macro.maal(100 / (start ?? 100)) }
    private var nu: Macro { Int(gram) == Portie.gram(start) && start == start?.rounded() ? regel.macro : Portie.van(per100, gram: Portie.gram(gram)) }

    var body: some View {
        VoedingBlad(kicker: regel.maaltijd.label, sluit: { sluit() }) {
            VoedingPortieKop(naam: regel.naam, kcal: VoedingTekst.rond(start == nil ? regel.macro.kcal : nu.kcal))
            let m = start == nil ? regel.macro : nu
            VoedingStil(tekst: "\(VoedingTekst.rond1(m.eiwit))g eiwit · \(VoedingTekst.rond1(m.kh))g KH · \(VoedingTekst.rond1(m.vet))g vet · \(VoedingTekst.rond1(m.vezels))g vezels")
            if start != nil {
                HStack(spacing: 12) {
                    Slider(value: Binding(get: { min(500, max(10, gram)) }, set: { gram = ($0 / 5).rounded() * 5 }), in: 10...500).tint(Kleur.accent)
                        .accessibilityLabel("Portiegrootte in gram")
                    VoedingGetalVeld(waarde: gram, label: "Exact gewicht in gram", decimaal: false, breedte: 84) { if let n = $0, n >= 1 { gram = Double(Portie.gram(n)) } }
                    Text("g").font(.tekst(14)).foregroundStyle(Kleur.dim)
                }
                .padding(.top, 4)
            } else {
                VoedingStil(tekst: "Bij dit item staat geen gewicht (1 portie), dus de portie aanpassen kan hier niet.")
            }
            VoedingMeldingRegel(tekst: fout)
            if start != nil {
                Button(bezig ? "Bezig…" : "Portie bewaren") { Task { await bewaar() } }.buttonStyle(HoofdKnop()).disabled(bezig).padding(.top, 4)
            }
            if regel.fotoId == nil {
                Button("Verwijder dit item") { Task { await verwijder() } }.buttonStyle(VoedingStilKnop()).disabled(bezig)
            }
        }
        .presentationDetents([.medium, .large]).presentationDragIndicator(.visible)
        .onAppear { gram = Double(Portie.gram(start ?? 100)) }
    }

    private func bewaar() async {
        guard start != nil else { return }
        bezig = true; fout = nil
        defer { bezig = false }
        var item = regel.item
        let m = nu
        item["grams"] = .getal(Double(Portie.gram(gram))); item["kcal"] = .getal(m.kcal); item["eiwit"] = .getal(m.eiwit); item["vet"] = .getal(m.vet); item["kh"] = .getal(m.kh); item["vezels"] = .getal(m.vezels)
        item["edited"] = true
        do { try await model.wijzig(regel, nieuw: item, sessie); model.meld("Opgeslagen.", .ok); sluit() }
        catch { fout = "Opslaan mislukt: \(error.localizedDescription)" }
    }

    private func verwijder() async {
        bezig = true; fout = nil
        defer { bezig = false }
        do { try await model.wijzig(regel, nieuw: nil, sessie); model.meld("Item verwijderd.", .ok); sluit() }
        catch where Wachtrij.isGeenVerbinding(error) { fout = VoedingModel.geenVerbindingVerwijderen }
        catch { fout = "Verwijderen mislukt: \(error.localizedDescription)" }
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
        VoedingBlad(kicker: "Je maaltijdfoto", sluit: { sluit() }) {
            Text(foto.naam).font(.tekst(17, .semibold)).foregroundStyle(Kleur.tekst)
            if let beeld {
                Image(uiImage: beeld).resizable().scaledToFit().clipShape(RoundedRectangle(cornerRadius: 14)).accessibilityLabel("Je maaltijdfoto")
            } else if let fout { VoedingMeldingRegel(tekst: fout) }
            else { ProgressView().tint(Kleur.accent).frame(maxWidth: .infinity).padding(.vertical, 40) }
        }
        .presentationDragIndicator(.visible)
        .task {
            do {
                let uit: JSON = try await API(sessie: sessie).post("media/preview", ["asset_id": .tekst(foto.id)], wacht: 45)
                guard let adres = uit["url"].tekst, let url = URL(string: adres) else { throw AppFout("De fotovoorvertoning kon niet worden bevestigd.") }
                let (data, _) = try await URLSession.shared.data(from: url)
                guard data.count <= 10 * 1024 * 1024, let gelezen = UIImage(data: data) else { throw AppFout("Deze maaltijdfoto is niet beschikbaar voor je account.") }
                beeld = gelezen
            } catch { fout = error.localizedDescription }
        }
    }
}
