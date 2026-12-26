// Metingen (nummer 21): één meting per dag in `body_metrics`. Bovenaan enkel je gewicht; de rest van de weegschaal en je
// taille zitten achter een tik. Je opent dit vanaf Progressie, Gewicht. Velden in de rij die de app niet kent, blijven
// staan; opnieuw bewaren past de meting van die dag aan.
import SwiftUI

@MainActor
final class MetingenModel: ObservableObject {
    struct Veld: Identifiable, Equatable {
        /// Het veld in `body_metrics.data`, met de grenzen van de server (METING_GETALLEN in log-regels.js).
        let sleutel: String
        let min: Double, max: Double
        let naam: String
        /// Een kortere naam voor in één regel: "Vet 18,5 %, water 55 %".
        var kort = ""
        /// Het woord dat op de weegschaal zelf staat, als dat een ander is.
        var opToestel = ""
        let eenheid: String
        let voorbeeld: String
        let fout: String
        var id: String { sleutel }
    }
    static var gewicht: Veld { Veld(sleutel: "weight", min: 20, max: 400, naam: t("Gewicht"), eenheid: "kg", voorbeeld: t("bv. 76,5"), fout: t("Typ je gewicht in kg, bijvoorbeeld 81,3.")) }
    static var taille: Veld { Veld(sleutel: "waist_cm", min: 30, max: 250, naam: t("Taille"), eenheid: "cm", voorbeeld: t("bv. 88"), fout: t("Typ je taille in cm, bijvoorbeeld 88.")) }
    static var weegschaal: [Veld] {
        [
            Veld(sleutel: "fat_pct", min: 1, max: 75, naam: t("Vetpercentage"), kort: t("Vet"), eenheid: "%", voorbeeld: t("bv. 18,5"), fout: t("Typ je vetpercentage, bijvoorbeeld 18,5.")),
            Veld(sleutel: "muscle", min: 5, max: 150, naam: t("Spiermassa"), eenheid: "kg", voorbeeld: t("bv. 38,2"), fout: t("Typ je spiermassa in kg, bijvoorbeeld 38,2.")),
            Veld(sleutel: "water_pct", min: 10, max: 90, naam: t("Lichaamswater"), kort: t("Water"), eenheid: "%", voorbeeld: t("bv. 55"), fout: t("Typ je lichaamswater in procent, bijvoorbeeld 55.")),
            Veld(sleutel: "visceral", min: 0, max: 60, naam: t("Vet rond je organen"), opToestel: t("Op je weegschaal: visceraal vet"), eenheid: "", voorbeeld: t("bv. 6"), fout: t("Typ het cijfer van je weegschaal, bijvoorbeeld 6.")),
            Veld(sleutel: "bmr", min: 300, max: 10_000, naam: t("Verbruik in rust"), opToestel: t("Op je weegschaal: BMR"), eenheid: "kcal", voorbeeld: t("bv. 1750"), fout: t("Typ het aantal kcal van je weegschaal, bijvoorbeeld 1750.")),
            Veld(sleutel: "metabolic_age", min: 5, max: 120, naam: t("Leeftijd volgens je weegschaal"), eenheid: t("jaar"), voorbeeld: t("bv. 35"), fout: t("Typ de leeftijd van je weegschaal, bijvoorbeeld 35.")),
            Veld(sleutel: "bone_mass", min: 0.5, max: 10, naam: t("Botmassa"), eenheid: "kg", voorbeeld: t("bv. 3,1"), fout: t("Typ je botmassa in kg, bijvoorbeeld 3,1.")),
        ]
    }
    static var alle: [Veld] { [gewicht, taille] + weegschaal }
    /// Onder welke namen dezelfde waarde in oudere rijen en imports staat (`oud` in metingen-model.js).
    private static let oudeNamen: [String: [String]] = ["weight": ["weight_kg", "gewicht_kg", "gewicht", "tanitaGewicht"], "fat_pct": ["fat_percentage", "vet_pct", "tanitaVet"], "muscle": ["muscle_kg", "spiermassa_kg", "tanitaSpier"], "water_pct": ["tanitaWater"], "visceral": ["tanitaVisceraal"]]

    @Published private(set) var dag: String
    /// De lijst van de server (of de kopie op het toestel); nil zolang ze er niet is.
    @Published private(set) var rijen: [JSON]?
    @Published private(set) var laadFout = false
    /// Zonder verbinding: van wanneer de lijst is. Nil = vers van de server.
    @Published private(set) var standVan: Date?
    @Published private(set) var bezig = false
    /// Je vorige gewicht volgens de server, ook als je het in je Dagboek invulde.
    @Published private(set) var vorigeKeer: (datum: String, kg: Double)?
    /// Wat de klant typte en nog niet bewaarde, per veld. Een leeg vak wist het veld.
    @Published private(set) var getypt: [String: String] = [:]
    private var wie: String?
    private var vandaag = DagboekDatum.vandaag

    init(dag: String? = nil) { self.dag = dag ?? DagboekDatum.vandaag }

    /// De app komt terug in beeld op een nieuwe dag: stond vandaag open en is er niets getypt, dan gaat de dag mee.
    func terugInBeeld() {
        let nu = DagboekDatum.vandaag
        if nu != vandaag, dag == vandaag, getypt.isEmpty { kies(nu) }
        vandaag = nu
    }

    /// De lijst zoals de klant ze ziet: de rijen van de server met de metingen die nog op verbinding wachten eroverheen.
    /// Een wachtende meting vervangt de rij van haar dag. Nieuwste eerst.
    var alleRijen: [(dag: String, data: JSON, wacht: Bool)] {
        var perDag: [String: (data: JSON, wacht: Bool)] = [:]
        for rij in rijen ?? [] { let dag = rij["log_date"].tekst ?? ""; if !dag.isEmpty, perDag[dag] == nil { perDag[dag] = (rij["data"], false) } }
        for item in Wachtrij.gedeeld.wachtend("body_metrics") where !item.dag.isEmpty && item.rij["data"].object != nil { perDag[item.dag] = (item.rij["data"], true) }
        return perDag.map { ($0.key, $0.value.data, $0.value.wacht) }.sorted { $0.0 > $1.0 }
    }
    /// Metingen waar iets in staat dat we tonen.
    var metingen: [(dag: String, data: JSON, wacht: Bool)] { alleRijen.filter { rij in Self.alle.contains { Self.lees(rij.data, $0.sleutel) != nil } } }
    var vanDeDag: JSON? { alleRijen.first { $0.dag == dag }?.data }

    static func lees(_ data: JSON, _ sleutel: String) -> Double? {
        for naam in [sleutel] + (oudeNamen[sleutel] ?? []) { if let n = data[naam].getal, n.isFinite { return n } }
        return nil
    }
    /// Zoals je het zelf zou typen.
    static func inVak(_ n: Double?) -> String { n.map { DagboekToon.getal(DagboekLees.getalTekst(($0 * 100).rounded() / 100)).replacingOccurrences(of: Taal.nu.engels ? "," : ".", with: "") } ?? "" }
    static func toon(_ n: Double, _ veld: Veld) -> String { Opmaak.afgerond(n) + (veld.eenheid.isEmpty ? "" : veld.eenheid == "%" ? (Taal.nu.engels ? "%" : " %") : " \(veld.eenheid)") }
    /// "Vet 18,5 %, spiermassa 38,2 kg": wat er van de weegschaal al staat, op één regel.
    static func weegschaalZin(_ data: JSON) -> String {
        DagboekToon.hoofdletter(weegschaal.compactMap { veld in lees(data, veld.sleutel).map { "\(veld.kort.isEmpty ? veld.naam : veld.kort) \(toon($0, veld))".lowercased() } }.joined(separator: ", "))
    }
    /// Wat er in een vak hoort: wat de klant typte, anders wat er al bewaard is.
    func tekst(_ veld: Veld) -> String { getypt[veld.sleutel] ?? Self.inVak(vanDeDag.flatMap { Self.lees($0, veld.sleutel) }) }
    func onbewaard(_ velden: [Veld]) -> Bool { velden.contains { getypt[$0.sleutel] != nil } }

    /// De laatste waarde van een veld voor de dag die open staat.
    func vorige(_ sleutel: String) -> (datum: String, waarde: Double)? {
        if sleutel == "weight", let vorigeKeer { return (vorigeKeer.datum, vorigeKeer.kg) }
        for rij in alleRijen where rij.dag < dag { if let n = Self.lees(rij.data, sleutel) { return (rij.dag, n) } }
        return nil
    }

    func laad(_ sessie: Sessie) async {
        guard let wie = sessie.tokens?.userId else { return }
        self.wie = wie
        Wachtrij.gedeeld.koppel(sessie)
        do {
            let uit = try await WachtrijKopie.metKopie("metingen", voor: wie) { () async throws -> [JSON] in
                try await Rest(sessie: sessie).lees("body_metrics", ["select": "id,log_date,data,updated_at", "user_id": "eq.\(wie)", "order": "log_date.desc,id.desc", "limit": "1000"])
            }
            rijen = uit.waarde; standVan = uit.standVan; laadFout = false
        } catch let fout as AppFout where fout.status == 401 { return }
        catch { laadFout = rijen == nil; standVan = nil }
    }

    /// Je vorige gewicht: de server kijkt ook in je Dagboek.
    func laadVorige(_ sessie: Sessie) async {
        let dag = self.dag
        guard let kaart: JSON = try? await API(sessie: sessie).get("log/dagboek-kaart", ["datum": dag, "vandaag": DagboekDatum.vandaag, "taal": Taal.nu.code]), dag == self.dag else { return }
        if let kg = kaart["vorig_gewicht"]["kg"].getal, let op = kaart["vorig_gewicht"]["datum"].tekst { vorigeKeer = (op, kg) } else { vorigeKeer = nil }
    }

    func kies(_ nieuweDag: String) {
        guard nieuweDag != dag else { return }
        dag = nieuweDag; vorigeKeer = nil; getypt = [:]
        haalConcept()
    }

    // MARK: wat je typte, blijft staan

    /// Per dag op dit toestel: wie even naar de app van zijn weegschaal gaat, begint niet opnieuw.
    private static func conceptSleutel(_ wie: String, _ dag: String) -> String { "mdk2:metingen:concept:\(wie):\(dag)" }
    /// De namen van de vakken in versie 1.0: een concept van toen wordt nog gelezen.
    private static let oudeVakken = ["gewicht": "weight", "vet": "fat_pct", "spier": "muscle", "water": "water_pct", "visceraal": "visceral", "bmr": "bmr", "metleeftijd": "metabolic_age", "botmassa": "bone_mass"]

    /// Is er na het typen nog bewaard, op dit toestel of op een ander, dan telt dat en is het concept voorbij.
    func haalConcept() {
        guard let wie, let bron = DagboekConcept.lees(Self.conceptSleutel(wie, dag)) else { return }
        let rij = rijen?.first { $0["log_date"].tekst == dag }, op = bron["_op"].flatMap(Double.init) ?? 0
        if let rij, op <= (Self.tijd(rij["updated_at"].tekst) ?? .infinity) { DagboekConcept.wis(Self.conceptSleutel(wie, dag)); return }
        let namen = Set(Self.alle.map(\.sleutel))
        for (naam, waarde) in bron where naam != "_op" && !(bron["_op"] == nil && waarde.trimmingCharacters(in: .whitespaces).isEmpty) {
            let sleutel = Self.oudeVakken[naam] ?? naam
            if namen.contains(sleutel), getypt[sleutel] == nil { getypt[sleutel] = String(waarde.prefix(9)) }
        }
    }
    private static func tijd(_ tekst: String?) -> Double? {
        guard let tekst else { return nil }
        let f = ISO8601DateFormatter()
        for keuze: ISO8601DateFormatter.Options in [[.withInternetDateTime, .withFractionalSeconds], [.withInternetDateTime]] {
            f.formatOptions = keuze
            if let d = f.date(from: tekst) { return d.timeIntervalSince1970 }
        }
        return nil
    }
    private func houdConceptBij() {
        guard let wie else { return }
        if getypt.isEmpty { DagboekConcept.wis(Self.conceptSleutel(wie, dag)) }
        else { DagboekConcept.bewaar(Self.conceptSleutel(wie, dag), getypt.merging(["_op": String(Date().timeIntervalSince1970)]) { _, nieuw in nieuw }) }
    }
    /// Staat er weer wat er al bewaard was, dan is er niets te bewaren.
    func typ(_ veld: Veld, _ tekst: String) {
        let bewaard = Self.inVak(vanDeDag.flatMap { Self.lees($0, veld.sleutel) })
        getypt[veld.sleutel] = tekst.trimmingCharacters(in: .whitespaces) == bewaard ? nil : tekst
        houdConceptBij()
    }

    // MARK: bewaren

    /// Kijkt na wat er getypt is. `fout` is de zin bij het veld dat niet klopt.
    static func controleer(_ tekst: String, _ veld: Veld) -> (waarde: Double?, fout: String?) {
        if DagboekLees.leeg(tekst) { return (nil, nil) }
        guard let n = DagboekLees.getal(tekst), n >= veld.min, n <= veld.max else { return (nil, veld.fout) }
        return (n, nil)
    }

    /// Bewaart alles wat voor deze dag getypt is als één meting; al de rest van de rij blijft staan. `velden` zijn die van
    /// het vak of het blad waar de knop staat: enkel hun fouten houden het bewaren tegen. Geeft de fouten per veld terug,
    /// leeg als het gelukt is of veilig op het toestel staat.
    func bewaar(_ velden: [Veld], _ sessie: Sessie) async throws -> [String: String] {
        guard let wie = sessie.tokens?.userId, !bezig else { return [:] }
        bezig = true
        defer { bezig = false }
        // Zonder lijst weten we niet wat er al staat: eerst nog eens lezen, zodat een oudere meting niet verdwijnt.
        if rijen == nil { await laad(sessie) }
        var data = vanDeDag ?? .object([:]), mee: [String: String] = [:], fouten: [String: String] = [:]
        if data.object == nil { data = .object([:]) }
        for veld in Self.alle {
            guard let tekst = getypt[veld.sleutel] else { continue }
            let uit = Self.controleer(tekst, veld)
            if let zin = uit.fout { fouten[veld.sleutel] = zin; continue }
            mee[veld.sleutel] = tekst
            // Zonder de namen van vroeger: er mag nooit nog een tweede, oudere waarde naast staan.
            for naam in [veld.sleutel] + (Self.oudeNamen[veld.sleutel] ?? []) { data.wis(naam) }
            if let waarde = uit.waarde { data[veld.sleutel] = .getal(waarde) }
        }
        let hier = fouten.filter { fout in velden.contains { $0.sleutel == fout.key } }
        if !hier.isEmpty { return hier }
        guard Self.alle.contains(where: { Self.lees(data, $0.sleutel) != nil }) else { return velden.first.map { [$0.sleutel: $0.fout] } ?? [:] }
        guard !mee.isEmpty else { return [:] }
        data["type"] = "tanita"; data["datum"] = .tekst(dag)
        let uit = try await API(sessie: sessie).bewaarOfWacht(tabel: "body_metrics", rij: ["user_id": .tekst(wie), "log_date": .tekst(dag), "data": data])
        await laad(sessie)
        // Wat de klant tijdens het bewaren nog typte, blijft onbewaard staan.
        getypt = getypt.filter { mee[$0.key] != $0.value }
        houdConceptBij()
        // Progressie en het beginscherm lezen dan ook opnieuw.
        if !uit.wacht { Wachtrij.gedeeld.zegVerstuurd("body_metrics") }
        return [:]
    }
}

/// De pagina's van Metingen. Een meting weet van waar ze open ging: dat staat op de terugknop.
enum MetingenPagina: Hashable {
    case dag(String, van: Vandaan = .gewicht), alle(van: Vandaan = .gewicht)
    /// De pagina waar je vandaan kwam: haar naam staat op de teruglink.
    enum Vandaan {
        case gewicht, meting, lijst, progressie
        var naam: String {
            switch self {
            case .gewicht: return t("Gewicht")
            case .meting: return t("Meting")
            case .lijst: return t("Alle metingen")
            case .progressie: return t("Progressie")
            }
        }
    }
}

/// "Meting": je gewicht van vandaag (of van een andere dag), met de rest van de weegschaal en je taille achter een tik.
struct MetingenScherm: View {
    @EnvironmentObject private var sessie: Sessie
    @EnvironmentObject private var navigatie: Navigatie
    /// Een wachtende meting ligt over de lijst: het scherm volgt de wachtrij.
    @ObservedObject private var wachtrij = Wachtrij.gedeeld
    @StateObject private var model: MetingenModel
    /// De klant verborg de kaart Gewicht: dan staat ook hier geen vorig gewicht en geen lijst.
    @State private var verborgen = false
    @State private var fout: String?
    @State private var blad: Blad?
    @FocusState private var vak: String?

    private enum Blad: String, Identifiable { case dag, weegschaal, taille; var id: String { rawValue } }

    /// Waar de weg terug heen gaat; nil op de eerste pagina van Metingen, dan kiest de kop zelf.
    private let terug: String?

    init(dag: String? = nil, terug: String? = nil) { self.terug = terug; _model = StateObject(wrappedValue: MetingenModel(dag: dag)) }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                PaginaKop(titel: t("Meting"), terug: terug ?? PaginaTerug.vanzelf, maat: 52)
                AansluitenStand(standVan: model.standVan).padding(.top, 8)
                datum
                weegschaal.padding(.top, 4)
                meer.padding(.top, 9)
                if model.metingen.count > 1 {
                    DagboekLink(tekst: t("Alle metingen")) { navigatie.toon(MetingenPagina.alle(van: terug == nil ? .meting : .gewicht)) }.padding(.top, 8)
                }
            }
            .padding(.horizontal, 16).padding(.top, 4).padding(.bottom, 32)
        }
        .scrollDismissesKeyboard(.interactively)
        .pagina()
        .dagboekSelecteertGetal()
        .task(id: model.dag) {
            verborgen = KlantKeuze.laatst(KlantKeuze.gewichtVerborgen, sessie.tokens?.userId)?.bool == true
            await model.laad(sessie)
            model.haalConcept()
            await model.laadVorige(sessie)
        }
        .naVersturen(["body_metrics"]) { await model.laad(sessie) }
        .onReceive(NotificationCenter.default.publisher(for: UIApplication.willEnterForegroundNotification)) { _ in model.terugInBeeld() }
        .sheet(item: $blad) { soort in
            switch soort {
            case .dag: DagboekDagBlad(iso: model.dag) { dag in fout = nil; model.kies(dag) }
            case .weegschaal: MetingenBlad(titel: t("Meer van je weegschaal"), velden: MetingenModel.weegschaal, model: model, bewaard: zegBewaard)
            case .taille: MetingenBlad(titel: t("Taille"), velden: [MetingenModel.taille], model: model, bewaard: zegBewaard)
            }
        }
    }

    private var datum: some View {
        Button { vak = nil; blad = .dag } label: {
            HStack(spacing: 7) {
                Text(DagboekDatum.voluit(model.dag)).font(.tekst(16)).foregroundStyle(DagboekStijl.dim).multilineTextAlignment(.leading)
                Image(systemName: "chevron.down").font(.tekst(13, .semibold)).foregroundStyle(DagboekStijl.dimmer).accessibilityHidden(true)
            }
            .frame(minHeight: 44).contentShape(Rectangle())
        }
        .buttonStyle(.plain).accessibilityHint(t("Kies een andere dag"))
    }

    private var weegschaal: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(t("Wat zegt de weegschaal?")).font(.tekst(20, .semibold)).foregroundStyle(Kleur.tekst).fixedSize(horizontal: false, vertical: true).accessibilityAddTraits(.isHeader)
            DagboekGetalVak(tekst: Binding(get: { model.tekst(MetingenModel.gewicht) }, set: { if $0 != model.tekst(MetingenModel.gewicht) { model.typ(MetingenModel.gewicht, $0); fout = nil } }), focus: $vak, vak: "gewicht", label: t("Gewicht"), eenheid: "kg", voorbeeld: t("bv. 76,5"), fout: fout != nil)
                .padding(.top, 12)
            if !verborgen, let vorige = model.vorige("weight") {
                Text(t("Vorige keer, {datum}: {kg} kg", ["datum": DagboekDatum.datum(vorige.datum), "kg": Opmaak.afgerond(vorige.waarde)]))
                    .font(.tekst(14)).foregroundStyle(DagboekStijl.dim).fixedSize(horizontal: false, vertical: true).padding(.top, 10)
            }
            if let fout { FoutRegel(tekst: fout).padding(.top, 10) }
            Button(model.bezig ? t("Bezig…") : t("Bewaren")) { Task { await bewaar() } }.buttonStyle(HoofdKnop()).disabled(model.bezig).padding(.top, 14)
            if fout == nil, let stand {
                HStack(alignment: .firstTextBaseline, spacing: 10) {
                    Image(systemName: stand.teken).font(.tekst(18)).foregroundStyle(Kleur.accent).accessibilityHidden(true)
                    Text(stand.zin).font(.tekst(16)).foregroundStyle(DagboekStijl.rij).fixedSize(horizontal: false, vertical: true)
                }
                .padding(.top, 12)
            }
        }
        .padding(16).frame(maxWidth: .infinity, alignment: .leading).kaart()
    }

    /// Hoe het met de meting van deze dag staat. Zolang er iets getypt is dat nog niet bewaard is, zegt dit niets.
    private var stand: (teken: String, zin: String)? {
        if model.onbewaard(MetingenModel.alle) { return nil }
        guard let rij = model.metingen.first(where: { $0.dag == model.dag }) else { return nil }
        return rij.wacht ? ("iphone", t("Bewaard op je toestel. Vertrekt vanzelf als je weer verbinding hebt.")) : ("checkmark.circle", t("Bewaard."))
    }

    private var meer: some View {
        let data = model.vanDeDag ?? .null
        let zin = MetingenModel.weegschaalZin(data), taille = MetingenModel.lees(data, "waist_cm")
        let nogWeegschaal = model.onbewaard(MetingenModel.weegschaal), nogTaille = model.onbewaard([MetingenModel.taille])
        return VStack(spacing: 0) {
            Button { blad = .weegschaal } label: {
                DagboekKaartRij(naam: t("Meer van je weegschaal"), onder: nogWeegschaal ? t("Nog niet bewaard") : zin.isEmpty ? t("Vetpercentage, spiermassa, water") : zin)
            }
            .buttonStyle(.plain)
            Button { blad = .taille } label: {
                DagboekKaartRij(naam: t("Taille"), onder: nogTaille ? t("Nog niet bewaard") : taille == nil ? t("Meten zonder weegschaal") : "", waarde: nogTaille ? "" : taille.map { MetingenModel.toon($0, MetingenModel.taille) } ?? "", laatste: true)
            }
            .buttonStyle(.plain)
        }
        .padding(.horizontal, 16).padding(.vertical, 1).kaart()
    }

    private func zegBewaard() { if let stand { UIAccessibility.post(notification: .announcement, argument: stand.zin) } }

    private func bewaar() async {
        fout = nil
        do {
            if let zin = try await model.bewaar([MetingenModel.gewicht], sessie)["weight"] { fout = zin; vak = "gewicht"; return }
            vak = nil
            zegBewaard()
        } catch let f as AppFout where f.status == 401 { return }
        catch { fout = error.localizedDescription }
    }
}

/// Eén of meer velden van de meting in een blad, met een eigen knop Bewaren. Sluit je zonder te bewaren, dan blijft staan wat
/// je typte: de rij op de pagina zegt dan dat het nog niet bewaard is.
private struct MetingenBlad: View {
    @EnvironmentObject private var sessie: Sessie
    @Environment(\.dismiss) private var sluit
    let titel: String
    let velden: [MetingenModel.Veld]
    @ObservedObject var model: MetingenModel
    let bewaard: () -> Void
    @State private var fouten: [String: String] = [:]
    @State private var fout: String?
    @FocusState private var vak: String?

    private func bron(_ veld: MetingenModel.Veld) -> Binding<String> {
        Binding(get: { model.tekst(veld) }, set: { if $0 != model.tekst(veld) { model.typ(veld, $0); fouten[veld.sleutel] = nil; fout = nil } })
    }

    var body: some View {
        DagboekBlad(titel: titel, knop: model.bezig ? t("Bezig…") : t("Bewaren"), bezig: model.bezig, klaar: { Task { await bewaar() } }) {
            if velden.count == 1, let veld = velden.first {
                DagboekGetalVak(tekst: bron(veld), focus: $vak, vak: veld.sleutel, label: veld.naam, eenheid: veld.eenheid, voorbeeld: veld.voorbeeld, fout: fouten[veld.sleutel] != nil)
                if let vorige = model.vorige(veld.sleutel) {
                    Text(t("Vorige keer, {datum}: {waarde}", ["datum": DagboekDatum.datum(vorige.datum), "waarde": MetingenModel.toon(vorige.waarde, veld)]))
                        .font(.tekst(14)).foregroundStyle(DagboekStijl.dim).fixedSize(horizontal: false, vertical: true).padding(.top, 10)
                }
                if let zin = fouten[veld.sleutel] { FoutRegel(tekst: zin).padding(.top, 10) }
            } else {
                ForEach(velden) { veld in regel(veld) }
            }
            if let fout { FoutRegel(tekst: fout).padding(.top, 12) }
        }
        .dagboekSelecteertGetal()
        .task {
            guard velden.count == 1 else { return }
            try? await Task.sleep(nanoseconds: 350_000_000)
            vak = velden.first?.sleutel
        }
    }

    private func regel(_ veld: MetingenModel.Veld) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 12) { woord(veld).fixedSize(); Spacer(minLength: 0); invoer(veld) }
                HStack(spacing: 12) { woord(veld).frame(maxWidth: .infinity, alignment: .leading); invoer(veld) }
            }
            if let zin = fouten[veld.sleutel] { FoutRegel(tekst: zin) }
        }
        .padding(.vertical, 8)
        .overlay(alignment: .top) { if veld != velden.first { Rectangle().fill(DagboekStijl.lijn).frame(height: 1) } }
    }
    private func woord(_ veld: MetingenModel.Veld) -> some View {
        VStack(alignment: .leading, spacing: 1) {
            Text(veld.naam).font(.tekst(16)).foregroundStyle(DagboekStijl.rij)
            if !veld.opToestel.isEmpty { Text(veld.opToestel).font(.tekst(14)).foregroundStyle(DagboekStijl.dim) }
        }
        .contentShape(Rectangle()).onTapGesture { vak = veld.sleutel }
    }
    private func invoer(_ veld: MetingenModel.Veld) -> some View {
        HStack(spacing: 6) {
            TextField("", text: Binding(get: { model.tekst(veld) }, set: { bron(veld).wrappedValue = String($0.prefix(8)) }), prompt: Text(veld.voorbeeld).foregroundColor(DagboekStijl.dimmer))
                .keyboardType(.decimalPad).multilineTextAlignment(.trailing).font(.tekst(18, .semibold)).foregroundStyle(Kleur.tekst).tint(Kleur.accent)
                .focused($vak, equals: veld.sleutel).accessibilityLabel(veld.eenheid.isEmpty ? veld.naam : "\(veld.naam), \(veld.eenheid)")
            Text(veld.eenheid).font(.tekst(15)).foregroundStyle(DagboekStijl.dim).fixedSize().accessibilityHidden(true)
        }
        .padding(.horizontal, 12).frame(width: 124).frame(minHeight: 48)
        .background(Color(hex: 0x242424)).clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(fouten[veld.sleutel] != nil ? Kleur.fout : vak == veld.sleutel ? Kleur.accent : Color(hex: 0x454545), lineWidth: 1))
        .contentShape(Rectangle()).onTapGesture { vak = veld.sleutel }
    }

    private func bewaar() async {
        fout = nil
        do {
            fouten = try await model.bewaar(velden, sessie)
            if let eerste = velden.first(where: { fouten[$0.sleutel] != nil }) { vak = eerste.sleutel; return }
            bewaard()
            sluit()
        } catch let f as AppFout where f.status == 401 { return }
        catch { fout = error.localizedDescription }
    }
}

/// "Alle metingen": elke dag met een meting, nieuwste eerst, met het verschil tegenover de vorige. Een tik past ze aan.
struct MetingenLijst: View {
    let terug: String
    @EnvironmentObject private var sessie: Sessie
    @EnvironmentObject private var navigatie: Navigatie
    @ObservedObject private var wachtrij = Wachtrij.gedeeld
    @StateObject private var model = MetingenModel()

    var body: some View {
        let lijst = model.metingen
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                PaginaKop(titel: t("Alle metingen"), terug: terug, maat: 52)
                AansluitenStand(standVan: model.standVan).padding(.top, 8)
                if lijst.isEmpty && model.laadFout {
                    FoutRegel(tekst: t("Je metingen laden niet. Kijk je verbinding na en probeer opnieuw.")).padding(.top, 14)
                    Button(t("Opnieuw proberen")) { Task { await model.laad(sessie) } }.buttonStyle(DagboekStilleKnop()).padding(.top, 12)
                } else if lijst.isEmpty && model.rijen != nil {
                    DagboekLeeg(titel: t("Je hebt nog geen metingen."))
                    Button(t("Meting toevoegen")) { navigatie.toon(MetingenPagina.dag(DagboekDatum.vandaag, van: .lijst)) }.buttonStyle(HoofdKnop())
                } else if lijst.isEmpty {
                    ProgressView().tint(Kleur.accent).frame(maxWidth: .infinity, minHeight: 120).accessibilityLabel(t("Laden…"))
                } else {
                    LazyVStack(spacing: 0) {
                        ForEach(Array(lijst.enumerated()), id: \.element.dag) { i, meting in
                            Button { navigatie.toon(MetingenPagina.dag(meting.dag, van: .lijst)) } label: { rij(meting, vorige: lijst.dropFirst(i + 1).first { MetingenModel.lees($0.data, "weight") != nil }, laatste: i == lijst.count - 1) }.buttonStyle(.plain)
                        }
                    }
                    .padding(.horizontal, 16).padding(.vertical, 1).kaart().padding(.top, 14)
                }
            }
            .padding(.horizontal, 16).padding(.top, 4).padding(.bottom, 32)
        }
        .pagina()
        .onAppear { Task { await model.laad(sessie) } }
        .naVersturen(["body_metrics"]) { await model.laad(sessie) }
    }

    private func rij(_ meting: (dag: String, data: JSON, wacht: Bool), vorige: (dag: String, data: JSON, wacht: Bool)?, laatste: Bool) -> some View {
        let gewicht = MetingenModel.lees(meting.data, "weight")
        var onder = ([MetingenModel.taille] + MetingenModel.weegschaal).compactMap { veld in
            MetingenModel.lees(meting.data, veld.sleutel).map { "\(veld.kort.isEmpty ? veld.naam : veld.kort) \(MetingenModel.toon($0, veld))" }
        }
        if let gewicht, let eerder = vorige.flatMap({ MetingenModel.lees($0.data, "weight") }) {
            let verschil = ((gewicht - eerder) * 10).rounded() / 10
            onder.insert(verschil == 0 ? t("Gelijk aan de vorige keer") : verschil < 0 ? t("{kg} kg minder dan de vorige keer", ["kg": Opmaak.afgerond(-verschil)]) : t("{kg} kg meer dan de vorige keer", ["kg": Opmaak.afgerond(verschil)]), at: 0)
        }
        if meting.wacht { onder.insert(t("Wacht op verbinding"), at: 0) }
        return DagboekKaartRij(naam: DagboekDatum.voluit(meting.dag), onder: onder.joined(separator: "\n"), waarde: gewicht.map { "\(Opmaak.afgerond($0)) kg" } ?? "", laatste: laatste)
            .opacity(meting.wacht ? 0.7 : 1)
    }
}
