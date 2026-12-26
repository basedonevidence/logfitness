// Het ene blad achter de plus van een maaltijd (22/12/2026, nr. 10; schets "eten", kolom 1): zoeken, de vier andere
// manieren, "Zelfde als gisteren" en "Vaak bij je lunch". Eén tik op + zet het meteen bij de dag, met de portie van
// vorige keer; een tik op de naam opent de portie. Een eigen maaltijd invullen staat onder de zoekresultaten.
import SwiftUI

struct VoedingEten: View {
    @EnvironmentObject private var sessie: Sessie
    @Environment(\.dynamicTypeSize) private var letters
    @ObservedObject var model: VoedingModel
    @ObservedObject var flow: VoedingFlow
    @ObservedObject private var maten = VoedingMaten.gedeeld
    var fotoWacht = false

    @State private var lijst: [Voedingsmiddel]?
    @State private var treffers: [Voedingsmiddel] = []
    @State private var laadFout: String?
    /// De dagen die op dit toestel staan: daaruit komt de portie van vorige keer.
    @State private var dagen: [VoedingVaak.Dag] = []
    /// Leeg tot de lijst er is: dan staat er ook geen "nog niets".
    @State private var eten: VoedingVaak?
    @State private var bezig: Set<String> = []
    @State private var klaar: Set<String> = []
    @FocusState private var focus: Bool

    private var q: String { flow.vraag.trimmingCharacters(in: .whitespaces) }
    private static var druk: String { t("Merkproducten zoeken lukt nu niet. Probeer het zo opnieuw of vul het etiket zelf in.") }

    private var titel: String {
        flow.voorLijst ? t("Ingrediënt toevoegen") : flow.opbouw != nil ? t("Maaltijd samenstellen") : flow.maaltijd.label
    }

    var body: some View {
        VoedingVenster(titel: titel, sluit: { flow.kruis() }) {
            zoekveld.padding(.top, 10)
            if q.count >= 2 { resultaten.padding(.top, 6) }
            else if flow.los {
                manieren.padding(.top, 12)
                gisteren
                vaak
                if eten?.isLeeg == true { melding(t("Zoek hierboven wat je at. Wat je vaak eet, staat hier de volgende keer klaar.")).padding(.top, 8) }
            } else {
                Button(t("Streepjescode")) { flow.naar(.streepjescode) }.buttonStyle(VoedingRandKnop()).padding(.top, 12)
            }
            if flow.opbouw != nil && !flow.voorLijst { VoedingOpbouwKaart(model: model, flow: flow).padding(.top, 18) }
        }
        .task {
            focus = flow.voorLijst
            do { lijst = try await Voedingslijst.haalAlles(sessie); laadFout = nil; zoek() } catch { laadFout = error.localizedDescription }
        }
        .task(id: flow.maaltijd) { await laadVaak() }
        .onChange(of: flow.vraag) { zoek() }
    }

    private func zoek() { treffers = q.count < 2 ? [] : Zoeken.zoek(lijst ?? [], q) }

    // MARK: zoeken

    private var zoekveld: some View {
        HStack(spacing: 8) {
            TextField("", text: $flow.vraag, prompt: Text(t("Zoek een product")).foregroundStyle(Color(hex: 0x9b9b9b)))
                .autocorrectionDisabled().textInputAutocapitalization(.never).submitLabel(.search).focused($focus)
                .font(.tekst(17)).foregroundStyle(Kleur.tekst).tint(Kleur.accent).frame(minHeight: 52)
                .accessibilityLabel(t("Voedingsmiddel of recept zoeken"))
                .onSubmit { if let eerste = treffers.first { flow.kies(eerste, vorige: vorigeKeer(eerste)) } else if q.count >= 2, flow.merk[q.lowercased()] == nil { Task { await zoekMerk(q) } } }
            if !flow.vraag.isEmpty {
                Button { flow.vraag = "" } label: { Image(systemName: "xmark.circle.fill").font(.system(size: 18)).foregroundStyle(Kleur.dim).frame(width: 44, height: 52).contentShape(Rectangle()) }
                    .buttonStyle(.plain).accessibilityLabel(t("Zoekveld leegmaken"))
            }
        }
        .padding(.leading, 16).padding(.trailing, flow.vraag.isEmpty ? 16 : 2)
        .background(Color(hex: 0x262626)).clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
    }

    @ViewBuilder private var resultaten: some View {
        let stand = flow.merk[q.lowercased()]
        VStack(alignment: .leading, spacing: 0) {
            if lijst == nil {
                melding(laadFout.map { t("Zoeken mislukt: {fout}", ["fout": $0]) } ?? t("Laden…"))
            } else {
                if treffers.isEmpty, stand == nil { melding(t("Niets gevonden.")) }
                ForEach(Array(treffers.enumerated()), id: \.element.id) { plek, item in productRij(item, lijn: plek > 0) }
                merkproducten(stand)
            }
            if flow.los {
                Button(t("Zelf een maaltijd invoeren")) { flow.naar(.eigen) }.buttonStyle(VoedingLinkKnop(kleur: Kleur.accent)).padding(.top, 10)
            }
        }
    }

    @ViewBuilder private func merkproducten(_ stand: VoedingFlow.Merk?) -> some View {
        switch stand {
        case .none:
            Button(t("Zoek “{zoek}” bij merkproducten", ["zoek": q])) { Task { await zoekMerk(q) } }.buttonStyle(VoedingRandKnop()).padding(.top, 14)
        case .bezig?:
            VoedingTussenkop(tekst: t("Merkproducten")).padding(.top, 20)
            melding(t("Merkproducten zoeken…"))
        case .fout(let tekst)?:
            VoedingTussenkop(tekst: t("Merkproducten")).padding(.top, 20)
            melding(tekst)
            Button(t("Opnieuw proberen")) { Task { await zoekMerk(q) } }.buttonStyle(VoedingRandKnop())
        case .klaar(let items, let status)?:
            VoedingTussenkop(tekst: t("Merkproducten")).padding(.top, 20)
            if status == "busy" || status == "down" {
                melding(Self.druk)
                Button(t("Opnieuw proberen")) { Task { await zoekMerk(q) } }.buttonStyle(VoedingRandKnop())
            } else if items.isEmpty {
                melding(t("Geen merkproduct gevonden voor “{zoek}”. Probeer de streepjescode, of vul het etiket zelf in.", ["zoek": q]))
                Button(t("Streepjescode")) { flow.naar(.streepjescode) }.buttonStyle(VoedingRandKnop())
            } else {
                ForEach(Array(items.enumerated()), id: \.element.id) { plek, item in productRij(item, lijn: plek > 0) }
                // De voorwaarde van Open Food Facts (ODbL): de bron staat er één keer bij, niet bij elk product.
                Text(t("Uit Open Food Facts (ODbL), ingevuld door gebruikers. Kijk de waarden na op het etiket.")).font(.tekst(13)).foregroundStyle(Kleur.dim)
                    .lineSpacing(2).fixedSize(horizontal: false, vertical: true).padding(.top, 10)
            }
        }
    }

    private func melding(_ tekst: String) -> some View { VoedingStil(tekst: tekst).padding(.vertical, 14) }

    private func productRij(_ item: Voedingsmiddel, lijn: Bool) -> some View {
        let vorige = vorigeKeer(item), wat = meteen(item, vorige)
        let naam = VoedingMaten.naamZonderMaat(item.naam, maten.maat(voor: item))
        let portie = onder(wat, recept: item.recept != nil, eenheid: item.eenheid, maat: maten.maat(voor: item))
        return VoedingEtenRij(naam: naam, onder: portie, lijn: lijn, plus: plus(item.id, naam, portie) { voegToe(item.id, rij([wat])) }) {
            flow.kies(item, vorige: vorige)
        }
    }

    /// "4 sneetjes, 280 kcal"; bij een recept "Recept, 520 kcal".
    private func onder(_ item: JSON, recept: Bool, eenheid: String, maat: VoedingMaat?) -> String {
        "\(recept ? t("Recept") : maten.portieTekst(item["grams"].getal, maat: maat, eenheid: eenheid)), \(VoedingTekst.kcal(item["kcal"].getal ?? 0))"
    }

    private func vorigeKeer(_ item: Voedingsmiddel) -> JSON? { VoedingVaak.vorigeKeer(item, dagen: dagen, vaak: eten?.vaak ?? []) }

    /// Wat de plus toevoegt: precies wat de klant vorige keer nam, anders de gewone portie.
    private func meteen(_ item: Voedingsmiddel, _ vorige: JSON?) -> JSON {
        if let vorige { return vorige }
        if let recept = item.recept, let gewoon = try? recept.item(recept.standaard) { return gewoon }
        return VoedingBasis(product: item).item(maten.startGram(item))
    }

    /// Merkproducten: Open Food Facts via de eigen server, pas na een tik (nooit tijdens het typen).
    private func zoekMerk(_ term: String) async {
        let sleutel = term.lowercased()
        if case .bezig? = flow.merk[sleutel] { return }
        flow.merk[sleutel] = .bezig
        struct Antwoord: Decodable { let items: [JSON]; let status: String }
        do {
            let uit: Antwoord = try await API(sessie: sessie).get("food/search", ["q": String(term.prefix(80))], wacht: 15)
            flow.merk[sleutel] = .klaar(uit.items.enumerated().compactMap { Voedingsmiddel($0.element, bron: "off", volgnummer: $0.offset) }, uit.status)
        } catch { flow.merk[sleutel] = .fout(error.localizedDescription) }
    }

    // MARK: de vier andere manieren

    private var manieren: some View {
        LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 10), count: letters.isAccessibilitySize ? 1 : 2), spacing: 10) {
            Button(t("Beschrijf het")) { flow.naar(.tekst) }
            Button(fotoWacht ? t("Foto (1)") : t("Foto")) { flow.fotoVraag += 1 }
                .accessibilityLabel(fotoWacht ? t("Foto (1), onafgewerkte foto") : t("Foto"))
            Button(t("Streepjescode")) { flow.naar(.streepjescode) }
            Button(t("Mijn maaltijden")) { flow.naar(.maaltijden) }
        }
        .buttonStyle(VoedingRandKnop())
        .accessibilityElement(children: .contain).accessibilityLabel(t("Andere manieren om toe te voegen"))
    }

    // MARK: gisteren en vaak

    @ViewBuilder private var gisteren: some View {
        if let g = eten?.gisteren {
            let naam = g.titel.isEmpty || Taal.nu.engels ? VoedingNamen.opsommingVan(g.rijen) : g.titel
            // Wie een andere dag invult, krijgt de dag voor die dag.
            let kop = model.isVandaag ? t("Zelfde als gisteren") : model.iso == VoedingModel.morgen ? t("Zelfde als vandaag") : t("Zelfde als de dag ervoor")
            VoedingTussenkop(tekst: kop).padding(.top, 22)
            HStack(spacing: 12) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(naam).font(.tekst(16, .medium)).foregroundStyle(Kleur.tekst).lineLimit(3)
                    Text(VoedingTekst.kcal(g.kcal)).font(.tekst(14.5)).foregroundStyle(Kleur.dim)
                }
                .frame(maxWidth: .infinity, alignment: .leading).accessibilityElement(children: .combine)
                VoedingPlus(naam: t("{naam} toevoegen, {onder}", ["naam": naam, "onder": VoedingTekst.kcal(g.kcal)]), bezig: bezig.contains("gisteren"), klaar: klaar.contains("gisteren")) {
                    voegToe("gisteren", g.rijen.map { VoedingVaak.klaarOmTeBewaren($0, dag: model.iso, maaltijd: flow.maaltijd) })
                }
            }
            .padding(.leading, 14).padding(.trailing, 8).padding(.vertical, 9)
            .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(Color(hex: 0x333333), lineWidth: 1)).padding(.top, 10)
        }
    }

    @ViewBuilder private var vaak: some View {
        if let eten, !eten.vaak.isEmpty {
            if eten.vaak[0].andere != true { VoedingTussenkop(tekst: t("Vaak bij je {maaltijd}", ["maaltijd": flow.maaltijd.label.lowercased()])).padding(.top, 22).padding(.bottom, 2) }
            ForEach(Array(eten.vaak.enumerated()), id: \.offset) { plek, eerder in
                let naam = eerder.naam.isEmpty ? VoedingNamen.opsomming(eerder.items) : eerder.items.count > 1 ? VoedingTaal.maaltijd(eerder.naam) : maten.kort(eerder.naam)
                let portie = onder(eerder)
                // Wat bij een andere maaltijd hoort, staat onder een eigen kop.
                let kop = eerder.andere == true && (plek == 0 || eten.vaak[plek - 1].andere != true)
                if kop { VoedingTussenkop(tekst: t("Vaak gegeten")).padding(.top, 22).padding(.bottom, 2) }
                VoedingEtenRij(naam: naam, onder: portie, lijn: plek > 0 && !kop, plus: plus("vaak-\(plek)", naam, portie) {
                    voegToe("vaak-\(plek)", [VoedingVaak.klaarOmTeBewaren(eerder.data, dag: model.iso, maaltijd: flow.maaltijd)])
                }) { flow.kies(VoedingKeuze(eerder: eerder)) }
            }
        }
    }

    /// De regel van de server ("4 sneetjes, 280 kcal"). Wisselde de klant intussen van gram naar maten of omgekeerd, of
    /// komt de rij van dit toestel, dan rekent het scherm hem zelf uit.
    private func onder(_ eerder: VoedingVaak.Rij) -> String {
        if !eerder.onder.isEmpty, eten?.inGram == maten.inGram { return eerder.onder }
        let items = eerder.items
        guard items.count == 1 else { return VoedingTekst.kcal(eerder.kcal) }
        let naam = items[0]["name"].tekst ?? ""
        return onder(items[0], recept: false, eenheid: Voedingslijst.eenheid(naam), maat: maten.maat(naam))
    }

    private func laadVaak() async {
        dagen = model.dagenOpToestel(sessie)
        await model.vaak(flow.maaltijd, sessie) { eten = $0 }
    }

    // MARK: toevoegen

    private func rij(_ items: [JSON]) -> [JSON] { [VoedingVaak.klaarOmTeBewaren(["items": .lijst(items)], dag: model.iso, maaltijd: flow.maaltijd)] }

    private func plus(_ sleutel: String, _ naam: String, _ onder: String, _ actie: @escaping () -> Void) -> VoedingPlus {
        VoedingPlus(naam: t("{naam} toevoegen, {onder}", ["naam": naam, "onder": onder]), bezig: bezig.contains(sleutel), klaar: klaar.contains(sleutel), actie: actie)
    }

    private func voegToe(_ sleutel: String, _ rijen: [JSON]) {
        let items = rijen.flatMap(VoedingVaak.items)
        if flow.voorLijst { flow.naarLijst(items.first); return }
        if flow.opbouw != nil {
            flow.opbouw?.items.append(contentsOf: items); vink(sleutel)
            // Precies wat er net bijkwam: haalde de klant het intussen zelf weg, dan blijft de rest staan.
            flow.terug.toon(t("Toegevoegd")) { [weak flow = flow] in
                for item in items.reversed() { if let plek = flow?.opbouw?.items.lastIndex(of: item) { flow?.opbouw?.items.remove(at: plek) } }
            }
            return
        }
        guard !bezig.contains(sleutel) else { return }
        bezig.insert(sleutel)
        Task {
            defer { bezig.remove(sleutel) }
            if await flow.voegToe(rijen, model, sessie) { vink(sleutel) }
            dagen = model.dagenOpToestel(sessie)
        }
    }

    /// Het plusje is even een vinkje.
    private func vink(_ sleutel: String) {
        klaar.insert(sleutel)
        Task { try? await Task.sleep(nanoseconds: 1_600_000_000); klaar.remove(sleutel) }
    }
}

extension VoedingFlow {
    /// Bij de dag zetten, met "Toegevoegd · Zet terug". Geeft terug of alles erbij kwam.
    func voegToe(_ rijen: [JSON], _ model: VoedingModel, _ sessie: Sessie) async -> Bool {
        let (bij, fout) = await model.voegToe(rijen: rijen, sessie)
        let terugzetten: (() async throws -> Void)? = bij.isEmpty ? nil : { try await model.haalWeg(bij, sessie) }
        if let fout { terug.toon(bij.isEmpty ? t("Toevoegen lukt niet: {fout}", ["fout": fout.localizedDescription]) : t("Niet alles is toegevoegd. Probeer het opnieuw."), terug: terugzetten) }
        else { terug.toon(t("Toegevoegd"), terug: terugzetten) }
        return fout == nil
    }
}

/// Een rij in het blad: de naam en de portie, met een plusje dat meteen toevoegt. Een tik op de naam kiest de portie.
struct VoedingEtenRij: View {
    let naam: String
    let onder: String
    var lijn = false
    let plus: VoedingPlus
    let tik: () -> Void

    var body: some View {
        HStack(spacing: 12) {
            Button(action: tik) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(naam).font(.tekst(16, .medium)).foregroundStyle(Kleur.tekst).multilineTextAlignment(.leading)
                    Text(onder).font(.tekst(14.5)).foregroundStyle(Kleur.dim).multilineTextAlignment(.leading)
                }
                .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading).contentShape(Rectangle())
            }
            .buttonStyle(.plain).accessibilityLabel(t("{naam}, {onder}. Hoeveelheid kiezen", ["naam": naam, "onder": onder]))
            plus
        }
        .padding(.vertical, 8).frame(minHeight: 62)
        .overlay(alignment: .top) { if lijn { Rectangle().fill(Color(hex: 0x2a2a2a)).frame(height: 1) } }
    }
}

// MARK: maaltijd in opbouw

/// "Maak een maaltijd": wat er al in zit, een naam, en de hele maaltijd in één keer bij de dag.
struct VoedingOpbouwKaart: View {
    @EnvironmentObject private var sessie: Sessie
    @ObservedObject var model: VoedingModel
    @ObservedObject var flow: VoedingFlow
    @ObservedObject private var maten = VoedingMaten.gedeeld
    @State private var bezig = false
    @State private var fout: String?

    var body: some View {
        if let opbouw = flow.opbouw {
            VStack(alignment: .leading, spacing: 0) {
                Text(meervoud(opbouw.items.count, "Maaltijd in opbouw: {n} product, {kcal} kcal", "Maaltijd in opbouw: {n} producten, {kcal} kcal", ["kcal": VoedingTekst.heel(VoedingVaak.kcal(opbouw.items))]))
                    .font(.tekst(16, .semibold)).foregroundStyle(Kleur.tekst).fixedSize(horizontal: false, vertical: true)
                ForEach(Array(opbouw.items.enumerated()), id: \.offset) { plek, item in rij(plek, item) }
                VoedingLabel(tekst: t("Naam van je maaltijd")).padding(.top, 14).padding(.bottom, 6)
                TextField(t("Bv. ontbijtbowl"), text: Binding(get: { flow.opbouw?.naam ?? "" }, set: { flow.opbouw?.naam = String($0.prefix(200)) })).voedingVeld()
                    .accessibilityLabel(t("Naam van je maaltijd"))
                Toggle(isOn: Binding(get: { flow.opbouw?.bewaren ?? true }, set: { flow.opbouw?.bewaren = $0 })) {
                    Text(t("Bewaar ook in Mijn maaltijden")).font(.tekst(16)).foregroundStyle(Kleur.tekst)
                }
                .tint(Kleur.accent).frame(minHeight: 44).padding(.top, 10)
                if let fout { VoedingMeldingRegel(tekst: fout).padding(.top, 8) }
                Button(bezig ? t("Bezig…") : t("Maaltijd toevoegen aan dag")) { Task { await bewaar() } }.buttonStyle(HoofdKnop()).disabled(bezig || opbouw.items.isEmpty).padding(.top, 14)
                Button(t("Maaltijd annuleren")) { flow.opbouw = nil }.buttonStyle(VoedingLinkKnop()).disabled(bezig).padding(.top, 4)
            }
            .padding(16).overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).stroke(Kleur.accent.opacity(0.6), lineWidth: 1))
        }
    }

    private func rij(_ plek: Int, _ item: JSON) -> some View {
        let naam = item["name"].tekst ?? "?"
        return HStack(spacing: 8) {
            VStack(alignment: .leading, spacing: 1) {
                Text(maten.kort(naam)).font(.tekst(15, .medium)).foregroundStyle(Kleur.tekst)
                Text("\(maten.portieTekst(item["grams"].getal, maat: maten.maat(naam), eenheid: Voedingslijst.eenheid(naam))), \(VoedingTekst.kcal(item["kcal"].getal ?? 0))").font(.tekst(14)).foregroundStyle(Kleur.dim)
            }
            .frame(maxWidth: .infinity, alignment: .leading).accessibilityElement(children: .combine)
            Button { if flow.opbouw?.items.indices.contains(plek) == true { flow.opbouw?.items.remove(at: plek) } } label: {
                Image(systemName: "xmark").font(.system(size: 14, weight: .medium)).foregroundStyle(Kleur.dim).frame(width: 44, height: 44).contentShape(Rectangle())
            }
            .buttonStyle(.plain).disabled(bezig).accessibilityLabel(t("Verwijder {naam}", ["naam": naam]))
        }
        .padding(.top, 8)
    }

    private func bewaar() async {
        guard let opbouw = flow.opbouw, !opbouw.items.isEmpty, !bezig else { return }
        bezig = true; fout = nil
        defer { bezig = false }
        let beurt = flow.beurt
        let getypt = opbouw.naam.trimmingCharacters(in: .whitespacesAndNewlines)
        let naam = getypt.isEmpty ? String(opbouw.items.map { $0["name"].tekst ?? "" }.joined(separator: ", ").prefix(200)) : getypt
        let data: JSON = ["datum": .tekst(model.iso), "maaltijd": .tekst(flow.maaltijd.rawValue), "items": .lijst(opbouw.items), "photoUrl": nil, "remember": .bool(opbouw.bewaren), "name": .tekst(naam)]
        let (bij, mislukt) = await model.voegToe(rijen: [data], sessie)
        if let mislukt { let zin = t("Opslaan mislukt: {fout}", ["fout": mislukt.localizedDescription]); fout = zin; flow.mislukt(zin, beurt); return }
        flow.opbouw = nil; flow.klaar(beurt)
        // De kopie in Mijn maaltijden blijft: "Zet terug" haalt enkel de registratie van deze dag weg.
        flow.terug.toon(t("Toegevoegd")) { try await model.haalWeg(bij, sessie) }
    }
}
