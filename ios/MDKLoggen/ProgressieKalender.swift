// De kalender van Progressie (26/12/2026, schets van Max). Op het hoofdscherm staat hij tussen het bericht van je coach en de
// kaarten, in drie standen: een strook met dagen, een maand en een jaar. De strook draait onder je vinger als een wiel met
// balletjes; waar je landt, springt de dag naar boven met wat er gelogd is. Een tik op een dag of op "Meer zien" opent een apart
// scherm met dezelfde kalender en daaronder wat je die dag logde. Het rekenwerk (`PKalender`) volgt dezelfde regels als
// progressie-kalender-model.js van de web-app en KalenderRekenen.kt van Android: wie er een aanpast, past ze alle drie aan.
import SwiftUI

// MARK: wat er per dag gelogd is

struct PDagStand {
    var trainingen: [JSON] = [], voeding: [JSON] = []
    var dagboek: JSON = .null
    var kcal: Double?, stappen: Double?
    /// Vulde de klant zelf iets in? Enkel cijfers van een toestel maken nog geen ingevuld dagboek.
    var ingevuld = false

    func gelogd(_ soort: PKalender.Bol) -> Bool {
        switch soort {
        case .training: return !trainingen.isEmpty
        case .voeding: return !voeding.isEmpty
        case .beweging: return stappen != nil
        }
    }
}

enum PKalender {
    /// De drie bolletjes van een dag, van boven naar onder.
    enum Bol: CaseIterable { case training, voeding, beweging }
    struct Gemiddelde: Equatable { let stappen: Double?; let trainingen: Double?; let kcal: Double? }
    struct Zoekbaar: Identifiable, Equatable {
        enum Soort { case programma, oefening }
        let soort: Soort; let sleutel: String; let naam: String; let laatste: String
        var id: String { "\(soort)-\(sleutel)" }
    }
    struct Keer: Identifiable { let datum: String; var sets: [(kg: Double, reps: Int)]; var id: String { datum }; var volume: Double { PRekenen.rond2(sets.reduce(0) { $0 + $1.kg * Double($1.reps) }) } }

    static func perDag(trainingen: [JSON], voeding: [JSON], dagboek: [JSON], vandaag: String) -> [String: PDagStand] {
        var uit: [String: PDagStand] = [:]
        func telt(_ rij: JSON) -> String? { let d = PRekenen.datumVan(rij); return PDag.geldig(d) && d <= vandaag ? d : nil }
        for rij in trainingen { if let d = telt(rij) { uit[d, default: PDagStand()].trainingen.append(rij) } }
        // Een maaltijd zonder iets erin is niet gelogd.
        for rij in voeding where !rij["data"]["items"].lijst.isEmpty { if let d = telt(rij) { uit[d, default: PDagStand()].voeding.append(rij) } }
        for rij in dagboek { if let d = telt(rij) { uit[d, default: PDagStand()].dagboek = rij["data"] } }
        for d in uit.keys {
            if !uit[d]!.voeding.isEmpty { uit[d]!.kcal = som(uit[d]!.voeding).kcal.rounded() }
            let stappen = DagboekLees.geheel(DagboekLees.tekst(uit[d]!.dagboek["stappen"])) ?? 0
            uit[d]!.stappen = stappen > 0 ? stappen : nil
            uit[d]!.ingevuld = BeginRegels.ingevuld(uit[d]!.dagboek)
        }
        return uit
    }
    static func som(_ rijen: [JSON]) -> PMacros {
        func v(_ item: JSON, _ naam: String) -> Double { item[naam].getal ?? 0 }
        return rijen.flatMap { $0["data"]["items"].lijst }.reduce(PMacros()) { $0 + PMacros(kcal: v($1, "kcal"), eiwit: v($1, "eiwit"), kh: v($1, "kh"), vet: v($1, "vet"), vezels: v($1, "vezels")) }
    }

    // MARK: week, maand, jaar

    /// Zo ver leest Progressie je voeding zonder iets extra op te halen.
    static func grens(_ vandaag: String) -> String { PDag.terug(vandaag, 89) }
    /// De strook loopt door tot vandaag en begint op de eerste van de maand, twee maanden terug, nooit verder dan 90 dagen.
    static func strook(_ vandaag: String) -> [String] {
        let van = max("\(maandErbij(String(vandaag.prefix(7)), -2))-01", grens(vandaag)), aantal = PDag.tussen(van, vandaag)
        return (0...aantal).map { PDag.terug(vandaag, aantal - $0) }
    }
    /// Waar de strook ligt als je de dagen voorbijveegt: welke dag in het midden staat, en of ze daar ligt (geland) of nog onderweg
    /// is. `schuif` is hoever ze opgeschoven is en `breed` de breedte van een dag; een schermpixel afronding telt niet.
    struct Plek: Equatable { let nr: Int; let geland: Bool }
    static func strookPlek(_ schuif: CGFloat, breed: CGFloat, aantal: Int) -> Plek {
        let plaats = breed > 0 ? schuif / breed : 0, nr = max(0, min(aantal - 1, Int(plaats.rounded())))
        return Plek(nr: nr, geland: breed > 0 && abs(plaats - CGFloat(nr)) < 0.04)
    }
    /// De dagen liggen als balletjes op een wiel dat je met je vinger draait. Voor een dag die `ver` dagen van het midden ligt:
    /// hoeveel dagen hij naar het midden toe schuift, hoe diep hij wegdraait (1 is vooraan), hoe groot zijn bolletje is, hoeveel
    /// het cijfer daarin minder verkleint, en hoe goed je hem nog ziet. Wie door het midden komt, groeit; verder dan een kwart
    /// toer is hij weg.
    struct OpWiel { let schuif, diep, bol, cijfer, zicht: CGFloat }
    private static let hoek = CGFloat.pi * 17 / 180, straal: CGFloat = 3.4 // tussen twee dagen, en van het wiel in dagen
    static func opWiel(_ ver: CGFloat) -> OpWiel {
        let draai = max(-CGFloat.pi / 2, min(CGFloat.pi / 2, ver * hoek)), diep = cos(draai)
        let midden: CGFloat = abs(ver) < 1 ? (1 + cos(CGFloat.pi * ver)) / 2 : 0, bol = 0.64 + 0.36 * midden
        return OpWiel(schuif: straal * sin(draai) - ver, diep: diep, bol: bol, cijfer: (0.7 + 0.3 * midden) / bol, zicht: diep * (0.86 + 0.14 * midden))
    }
    /// Omgekeerd: hoeveel dagen van het midden ligt de dag die je `x` dagen ernaast ziet staan? Zo tik je aan wat je ziet.
    static func vanWiel(_ x: CGFloat) -> CGFloat { asin(max(-1, min(1, x / straal))) / hoek }
    static func maandErbij(_ maand: String, _ n: Int) -> String {
        let nr = (Int(maand.prefix(4)) ?? 0) * 12 + (Int(maand.dropFirst(5).prefix(2)) ?? 1) - 1 + n
        return String(format: "%04d-%02d", nr / 12, nr % 12 + 1)
    }
    static func aantalDagen(_ maand: String) -> Int { PDag.tussen("\(maand)-01", "\(maandErbij(maand, 1))-01") }
    /// Een maand als rooster dat op maandag begint: nil voor de lege vakken vooraan.
    static func rooster(_ maand: String) -> [String?] {
        let eerste = "\(maand)-01"
        return Array(repeating: nil, count: PDag.tussen(PDag.maandag(eerste), eerste)) + (1...aantalDagen(maand)).map { "\(maand)-\(String(format: "%02d", $0))" }
    }
    static func maanden(_ jaar: Int) -> [String] { (1...12).map { String(format: "%04d-%02d", jaar, $0) } }
    /// Het eerste jaar waarin de klant iets logde; daarvoor valt er niets te bladeren.
    static func eersteJaar(_ dagen: [String: PDagStand], vandaag: String) -> Int { Int((dagen.keys.min() ?? vandaag).prefix(4)) ?? 0 }
    /// Stappen en kcal tellen enkel de dagen waarop ze gelogd zijn, trainingen zijn per week. Vandaag telt bij de voeding niet
    /// mee zolang er een andere dag is: die dag is nog niet om.
    static func gemiddelde(_ dagen: [String: PDagStand], maand: String, vandaag: String) -> Gemiddelde {
        let in_ = dagen.filter { $0.key.prefix(7) == maand && $0.key <= vandaag }
        func gem(_ w: [Double]) -> Double? { w.isEmpty ? nil : (w.reduce(0, +) / Double(w.count)).rounded() }
        let voeding = in_.filter { $0.value.kcal != nil }, om = voeding.filter { $0.key != vandaag }, trainingen = in_.values.reduce(0) { $0 + $1.trainingen.count }
        let lengte = maand == vandaag.prefix(7) ? Int(vandaag.suffix(2)) ?? 1 : aantalDagen(maand)
        return Gemiddelde(stappen: gem(in_.values.compactMap(\.stappen)),
                          // De eerste dagen van een maand zijn nog geen week: dan telt wat er is.
                          trainingen: trainingen > 0 ? PRekenen.rond1(Double(trainingen) / max(1, Double(lengte) / 7)) : nil,
                          kcal: gem((om.isEmpty ? voeding : om).values.compactMap(\.kcal)))
    }
    /// De dag die openstaat als je een maand opent: vandaag in deze maand, anders de laatste dag waarop er iets gelogd is.
    static func dagIn(_ dagen: [String: PDagStand], maand: String, vandaag: String) -> String {
        maand == vandaag.prefix(7) ? vandaag : dagen.keys.filter { $0.prefix(7) == maand && $0 <= vandaag }.max() ?? "\(maand)-01"
    }

    // MARK: zoeken

    private static func plat(_ tekst: String) -> String {
        String(String.UnicodeScalarView(tekst.decomposedStringWithCompatibilityMapping.unicodeScalars.filter { !(0x300...0x36f).contains($0.value) })).lowercased().trimmingCharacters(in: .whitespacesAndNewlines)
    }
    /// Elk woord moet erin staan. Wat met de zoektekst begint, komt eerst; daarna blijft de volgorde van de lijst.
    static func zoek(_ namen: [Zoekbaar], _ tekst: String) -> [Zoekbaar] {
        let zoek = plat(tekst), woorden = zoek.split(whereSeparator: \.isWhitespace)
        guard !woorden.isEmpty else { return namen }
        let treffers = namen.filter { item in let naam = plat(item.naam); return woorden.allSatisfy { naam.contains($0) } }
        return treffers.filter { plat($0.naam).hasPrefix(zoek) } + treffers.filter { !plat($0.naam).hasPrefix(zoek) }
    }
    static func namen(_ programmas: [JSON]) -> [String: String] {
        Dictionary(programmas.compactMap { rij in rij["data"]["program_id"].idTekst.map { ($0, (rij["data"]["program_name"].tekst ?? "").trimmingCharacters(in: .whitespacesAndNewlines)) } }, uniquingKeysWith: { $1 })
    }
    /// De programma's waarmee de klant trainde, het laatst gebruikte eerst. Een programma dat niet meer bestaat, valt weg.
    static func programmas(_ trainingen: [JSON], _ rijen: [JSON], vandaag: String) -> [Zoekbaar] {
        let namen = namen(rijen)
        var laatste: [String: String] = [:]
        for rij in trainingen {
            let datum = PRekenen.datumVan(rij)
            guard let id = rij["data"]["program_id"].idTekst, !(namen[id] ?? "").isEmpty, PDag.geldig(datum), datum <= vandaag else { continue }
            laatste[id] = max(laatste[id] ?? "", datum)
        }
        return laatste.map { Zoekbaar(soort: .programma, sleutel: $0.key, naam: namen[$0.key]!, laatste: $0.value) }.sorted { $0.laatste != $1.laatste ? $0.laatste > $1.laatste : $0.naam < $1.naam }
    }
    /// De lijn van een programma: per week waarin je ermee trainde het totale volume. Zonder kilo's zijn het sets.
    static func programmaLijn(_ trainingen: [JSON], id: String, vandaag: String) -> (sets: Bool, punten: [PPunt]) {
        var weken: [String: (volume: Double, sets: Int)] = [:]
        for rij in trainingen {
            let datum = PRekenen.datumVan(rij)
            guard rij["data"]["program_id"].idTekst == id, PDag.geldig(datum), datum <= vandaag else { continue }
            let start = PDag.maandag(datum), was = weken[start] ?? (0, 0)
            weken[start] = (was.volume + PRekenen.workoutVolume(rij), was.sets + PRekenen.setsVan(rij).count)
        }
        let sets = !weken.values.contains { $0.volume > 0 }
        return (sets, weken.sorted { $0.key < $1.key }.map { PPunt(datum: $0.key, waarde: sets ? Double($0.value.sets) : $0.value.volume.rounded()) })
    }

    // MARK: de volledige historiek van een oefening

    /// Elke dag waarop je ze deed, nieuwste eerst, met elke set. Dezelfde sets als in `PRekenen.sessiesPerOefening`.
    static func historiek(_ trainingen: [JSON], sleutel: String) -> [Keer] {
        var dagen: [String: Keer] = [:]
        for rij in trainingen {
            let datum = PRekenen.datumVan(rij)
            guard PDag.geldig(datum) else { continue }
            for set in PRekenen.setsVan(rij) where PRekenen.oefenSleutel(set) == sleutel {
                let kg = (set["weight_kg"].isNull ? set["kg"] : set["weight_kg"]).getal ?? 0
                guard let reps = (set["reps"].isNull ? set["reps_done"] : set["reps"]).getal, reps > 0, reps == reps.rounded(), reps <= 1000, kg >= 0, kg <= 1500 else { continue }
                dagen[datum, default: Keer(datum: datum, sets: [])].sets.append((kg, Int(reps)))
            }
        }
        return dagen.values.sorted { $0.datum > $1.datum }
    }
}

// MARK: waar de klant gebleven was

struct PKalenderStand: Equatable {
    enum Weergave { case week, maand, jaar }
    var weergave = Weergave.week
    private(set) var dag: String
    private(set) var maand: String
    private(set) var vandaag: String
    /// De dag die in het midden van de strook voorbijkomt zolang ze beweegt; `dag` is de dag waarop de klant landde.
    var onderweg: String?
    /// De dag is gekozen door de app en niet door de klant: ze mag nog mee met wat er later binnenkomt.
    private var geraden = false

    init(dag: String, vandaag: String, weergave: Weergave = .week) {
        self.weergave = weergave; self.vandaag = vandaag; self.dag = min(dag, vandaag); maand = String(self.dag.prefix(7))
    }
    mutating func kies(dag nieuw: String) { dag = nieuw; maand = String(nieuw.prefix(7)); geraden = false; onderweg = nil }
    mutating func kies(maand nieuw: String, _ dagen: [String: PDagStand]) { maand = min(nieuw, String(vandaag.prefix(7))); dag = PKalender.dagIn(dagen, maand: maand, vandaag: vandaag); geraden = true }
    mutating func toon(_ nieuw: Weergave) {
        // Wie nog onderweg was, gaat verder met de dag in het midden.
        if let onderweg { kies(dag: onderweg) }
        weergave = nieuw
        // De strook loopt maar tot 90 dagen terug: een oudere dag maakt daar plaats voor vandaag.
        if nieuw == .week, dag < PKalender.strook(vandaag)[0] { kies(dag: vandaag) }
    }
    /// Er kwamen gegevens binnen, of het is intussen een andere dag.
    mutating func ververs(_ dagen: [String: PDagStand], vandaag nu: String) {
        if nu != vandaag { let stond = dag == vandaag; vandaag = nu; if stond || dag > nu { kies(dag: nu) } }
        if geraden { dag = PKalender.dagIn(dagen, maand: maand, vandaag: vandaag) }
    }
    /// Verder terug dan de 90 dagen voeding die al klaarstaan.
    var verderTerug: Bool { "\(maand)-01" < PKalender.grens(vandaag) }
}

/// Wat de kalender toont, uit de drie lijsten van de klant. De voeding van 90 dagen staat al klaar; pas wie verder terug
/// bladert, haalt ook de rest op.
struct PKalenderData {
    var dagen: [String: PDagStand] = [:]
    var alles = false, geladen = false
    @MainActor static func haal(_ bron: ProgressieBron, alles: Bool) async throws -> PKalenderData {
        let trainingen = try await bron.trainingen(), dagboek = try await bron.dagboek(heel: true), voeding = try await bron.voeding(heel: alles)
        return PKalenderData(dagen: PKalender.perDag(trainingen: trainingen, voeding: voeding, dagboek: dagboek, vandaag: bron.vandaag), alles: alles, geladen: true)
    }
    /// Weten we al wat er in deze maand gegeten is? Zolang dat niet zo is, zegt de kalender niet dat er niets gelogd werd.
    func voedingBekend(_ stand: PKalenderStand) -> Bool { alles || !stand.verderTerug }
}

private enum KalenderTekst {
    /// Voor VoiceOver: "Vandaag", "Gisteren", "Dinsdag 22 december". In een kop staat altijd de datum zelf.
    static func dag(_ iso: String) -> String { iso == DagboekDatum.vandaag || iso == DagboekDatum.gisteren ? ProgressieTekst.datumVooraan(iso) : DagboekDatum.voluit(iso) }
    static func naam(_ soort: PKalender.Bol) -> String {
        switch soort { case .training: return t("Training"); case .voeding: return t("Voeding"); case .beweging: return t("Beweging") }
    }
}
private struct KalenderIcoon: View {
    enum Soort { case training, voeding, beweging, dagboek }
    let soort: Soort
    let maat: CGFloat
    init(_ soort: Soort, maat: CGFloat) { self.soort = soort; self.maat = maat }
    init(_ bol: PKalender.Bol, maat: CGFloat) { soort = bol == .training ? .training : bol == .voeding ? .voeding : .beweging; self.maat = maat }
    var body: some View {
        Group {
            switch soort {
            case .training: Image("MenuTraining").renderingMode(.template).resizable().scaledToFit()
            case .voeding: Image("MenuVoeding").renderingMode(.template).resizable().scaledToFit()
            case .beweging: Image(systemName: "figure.walk").resizable().scaledToFit()
            case .dagboek: Image("TegelDagboek").renderingMode(.template).resizable().scaledToFit()
            }
        }
        .frame(width: maat, height: maat).accessibilityHidden(true)
    }
}

// MARK: de kalender zelf

/// Een strook, een maand of een jaar. `kiesDag` krijgt elke dag waarop je tikt; `opMaand` zegt dat je na een maand een dag kiest,
/// en dat een tik in de strook naar die dag schuift. Zolang het niet `klaar` is, springt er in de strook niets op.
struct ProgressieKalenderVak: View {
    @Environment(\.accessibilityReduceMotion) private var rustig
    @Binding var stand: PKalenderStand
    let dagen: [String: PDagStand]
    var klaar = true, opMaand = false
    let kiesDag: (String) -> Void

    private static let leeg = Color(hex: 0x383838), rand = Color(hex: 0x5a5231)

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            switch stand.weergave {
            case .week: week
            case .maand: maand
            case .jaar: jaar
            }
        }
        .dynamicTypeSize(...DynamicTypeSize.xxLarge)
        .animation(rustig ? nil : .easeOut(duration: 0.24), value: stand.weergave)
        .accessibilityElement(children: .contain).accessibilityLabel(t("Kalender"))
    }

    private func kop(_ tekst: String) -> some View {
        Text(tekst).font(.tekst(19, .bold)).foregroundStyle(Kleur.tekst).fixedSize(horizontal: false, vertical: true)
            .frame(maxWidth: .infinity, alignment: .leading).padding(.leading, 4).accessibilityAddTraits(.isHeader)
    }
    private func wissel(_ naar: PKalenderStand.Weergave) -> some View {
        let (naam, icoon) = naar == .week ? (t("Week"), "calendar.day.timeline.left") : naar == .maand ? (t("Maand"), "calendar") : (t("Jaar"), "square.grid.3x3")
        return knopje(naam, icoon) { stand.toon(naar) }
    }
    private func knopje(_ naam: String, _ icoon: String, kan: Bool = true, _ actie: @escaping () -> Void) -> some View {
        Button(action: actie) { Image(systemName: icoon).font(.system(size: 21)).foregroundStyle(kan ? Kleur.accent : Color(hex: 0x555555)).frame(width: 44, height: 44).contentShape(Rectangle()) }
            .buttonStyle(.plain).disabled(!kan).accessibilityLabel(naam)
    }

    private func label(_ datum: String) -> String {
        let dag = dagen[datum] ?? PDagStand()
        return ([KalenderTekst.dag(datum)] + PKalender.Bol.allCases.filter(dag.gelogd).map(KalenderTekst.naam)).joined(separator: ", ")
    }
    private func cijfer(_ datum: String) -> some View {
        let gekozen = datum == stand.dag
        return Text(String(Int(datum.suffix(2)) ?? 0)).font(.tekst(16, gekozen ? .bold : .semibold)).monospacedDigit().foregroundStyle(gekozen ? DagboekStijl.opGeel : Kleur.tekst)
            .frame(width: 32, height: 32).background(Circle().fill(gekozen ? Kleur.accent : .clear))
            .overlay { if datum == stand.vandaag { Circle().strokeBorder(Kleur.accent, lineWidth: 1.5) } }
    }

    private var week: some View {
        VStack(alignment: .leading, spacing: 2) {
            HStack(spacing: 4) { wissel(.maand); kop(DagboekDatum.voluit(stand.onderweg ?? stand.dag)) }.frame(minHeight: 48)
            KalenderStrook(stand: $stand, op: klaar && stand.onderweg == nil, label: label, tik: opMaand ? nil : kiesDag).padding(.horizontal, -12)
        }
    }

    private var maand: some View {
        let kolommen = Array(repeating: GridItem(.flexible(minimum: 0), spacing: 0), count: 7), rooster = PKalender.rooster(stand.maand)
        return VStack(alignment: .leading, spacing: 2) {
            HStack(spacing: 4) { kop(DagboekToon.hoofdletter(PDag.maand(stand.maand, vandaag: stand.vandaag))); wissel(.week); wissel(.jaar) }.frame(minHeight: 48)
            LazyVGrid(columns: kolommen, spacing: 0) {
                // Een week die op maandag begint, enkel voor de namen.
                ForEach(PKalender.rooster("2024-01").prefix(7).compactMap { $0 }, id: \.self) { Text(DagboekDatum.weekdag($0)).font(.tekst(13)).foregroundStyle(DagboekStijl.dim).accessibilityHidden(true) }
                ForEach(Array(rooster.enumerated()), id: \.offset) { _, datum in
                    if let datum { if datum > stand.vandaag { later(datum) } else { vak(datum) } } else { Color.clear.frame(height: 1).accessibilityHidden(true) }
                }
            }
        }
    }
    private func later(_ datum: String) -> some View {
        Text(String(Int(datum.suffix(2)) ?? 0)).font(.tekst(16)).monospacedDigit().foregroundStyle(Color(hex: 0x6f6f6f)).frame(width: 32, height: 32).padding(.bottom, 12).frame(minHeight: 50).accessibilityHidden(true)
    }
    private func vak(_ datum: String) -> some View {
        let dag = dagen[datum] ?? PDagStand()
        return Button { kiesDag(datum) } label: {
            VStack(spacing: 5) {
                cijfer(datum)
                HStack(spacing: 3) { ForEach(PKalender.Bol.allCases, id: \.self) { Circle().fill(dag.gelogd($0) ? Kleur.accent : Self.leeg).frame(width: 6, height: 6) } }
            }
            .frame(maxWidth: .infinity, minHeight: 50).contentShape(Rectangle())
        }
        .buttonStyle(.plain).accessibilityLabel(label(datum)).accessibilityAddTraits(datum == stand.dag ? .isSelected : [])
    }

    private var jaar: some View {
        let nu = Int(stand.maand.prefix(4)) ?? 0, heeft = Set(dagen.keys.map { String($0.prefix(7)) }), dezeMaand = String(stand.vandaag.prefix(7))
        func blader(_ jaar: Int) { stand.kies(maand: String(format: "%04d", jaar) + stand.maand.dropFirst(4), dagen) }
        return VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 0) {
                kop(String(nu))
                knopje(t("Vorig jaar"), "chevron.left", kan: nu > PKalender.eersteJaar(dagen, vandaag: stand.vandaag)) { blader(nu - 1) }
                knopje(t("Volgend jaar"), "chevron.right", kan: nu < Int(stand.vandaag.prefix(4)) ?? 0) { blader(nu + 1) }
                wissel(.week); wissel(.maand)
            }
            .frame(minHeight: 48)
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(minimum: 0), spacing: 8), count: 4), spacing: 8) {
                ForEach(PKalender.maanden(nu), id: \.self) { m in
                    let gekozen = m == stand.maand, later = m > dezeMaand, gelogd = heeft.contains(m)
                    Button { stand.kies(maand: m, dagen); if opMaand { stand.toon(.maand) } } label: {
                        Text(PDag.kort("\(m)-01").filter(\.isLetter)).font(.tekst(16, .semibold)).lineLimit(1)
                            .foregroundStyle(gekozen ? DagboekStijl.opGeel : later ? Color(hex: 0x565656) : gelogd ? Kleur.tekst : DagboekStijl.dimmer)
                            .frame(maxWidth: .infinity, minHeight: 52)
                            .background(RoundedRectangle(cornerRadius: 12, style: .continuous).fill(gekozen ? Kleur.accent : .clear))
                            .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).strokeBorder(gekozen ? Kleur.accent : gelogd ? Self.rand : DagboekStijl.vlakRand, lineWidth: 1))
                            .scaleEffect(gekozen ? 1.08 : 1).contentShape(Rectangle())
                    }
                    .buttonStyle(.plain).disabled(later).accessibilityLabel(PDag.maand(m, vandaag: "\(nu)-01-01")).accessibilityAddTraits(gekozen ? .isSelected : [])
                }
            }
            .animation(rustig ? nil : .snappy(duration: 0.2), value: stand.maand)
        }
    }
}

// MARK: door de dagen vegen

/// De strook: een rij dagen waar je doorheen veegt, met altijd een hele week in beeld. Ze liggen als balletjes op een wiel
/// (`PKalender.opWiel`): klein aan de kant, en groter als ze door het midden komen. Pas als ze op een dag blijft liggen en je
/// vinger er af is, ben je geland: dan springt die dag naar boven, op de plaats van de weekdag (die staat al voluit in de kop).
private struct KalenderStrook: View {
    @Environment(\.accessibilityReduceMotion) private var rustig
    @Binding var stand: PKalenderStand
    /// Mag de dag in het midden opspringen?
    let op: Bool
    let label: (String) -> String
    /// Wat een tik op een dag doet. Is er niets, dan schuift de strook naar die dag.
    let tik: ((String) -> Void)?

    @State private var plek: PKalender.Plek?
    @State private var vinger = false
    /// Pas als de strook een eerste keer op de gekozen dag ligt, telt wat er voorbijkomt.
    @State private var gelegd = false
    @State private var loop = Loop()
    @ScaledMetric(relativeTo: .body) private var letters: CGFloat = 18

    var body: some View { ScrollViewReader { strook(PKalender.strook(stand.vandaag), $0) } }

    private func strook(_ dagen: [String], _ lezer: ScrollViewProxy) -> some View {
        GeometryReader { vlak in rol(dagen, lezer, breed: vlak.size.width) }
            .frame(height: WielDag.hoog(letters)).opacity(gelegd ? 1 : 0)
            .mask(LinearGradient(stops: [.init(color: .clear, location: 0), .init(color: .black, location: 0.14), .init(color: .black, location: 0.86), .init(color: .clear, location: 1)], startPoint: .leading, endPoint: .trailing))
            .sensoryFeedback(.selection, trigger: plek?.nr) { was, _ in was != nil && gelegd }
            .onChange(of: plek) { volg(dagen) }
            .task { try? await Task.sleep(for: .milliseconds(600)); if !gelegd { gelegd = true; volg(dagen) } }
            .task(id: Rust(plek: plek, vinger: vinger, onderweg: stand.onderweg != nil)) { await land(dagen, lezer) }
            // Kwam er een andere dag van buiten de strook (een tik, middernacht), dan ligt die straks in het midden.
            .onChange(of: [stand.dag, stand.vandaag]) { if stand.onderweg == nil, plek.map({ dagen.indices.contains($0.nr) && dagen[$0.nr] == stand.dag }) != true { lezer.scrollTo(stand.dag, anchor: .center) } }
            // Voor wie luistert in plaats van kijkt: een wiel, zoals in de rest van iOS. Omhoog of omlaag vegen is een dag verder.
            .accessibilityElement(children: .ignore).accessibilityLabel(t("Kalender")).accessibilityValue(label(stand.onderweg ?? stand.dag))
            .accessibilityAdjustableAction { richting in
                guard let nr = dagen.firstIndex(of: stand.onderweg ?? stand.dag) else { return }
                stand.kies(dag: dagen[max(0, min(dagen.count - 1, richting == .increment ? nr + 1 : nr - 1))])
            }
            .accessibilityAction { tik?(stand.onderweg ?? stand.dag) }
    }
    private struct Rust: Equatable { let plek: PKalender.Plek?; let vinger: Bool; let onderweg: Bool }
    /// Hoever de strook opgeschoven is. Dat verandert bij elk beeld, en daarvoor hoeft er niets opnieuw getekend te worden.
    private final class Loop { var schuif: CGFloat = 0 }

    private func rol(_ dagen: [String], _ lezer: ScrollViewProxy, breed: CGFloat) -> some View {
        let stap = breed / 7, naast = (breed - stap) / 2, ruimte = WielDag.ruimte, aantal = dagen.count
        return ScrollView(.horizontal, showsIndicators: false) {
            LazyHStack(spacing: 0) { ForEach(dagen, id: \.self) { dag($0, eerste: $0 == dagen.first, breed: breed) } }
                // Zo kan ook de eerste en de laatste dag in het midden liggen: opgeschoven met n dagen ligt dag n daar.
                .padding(.horizontal, naast)
                // De dagen die nog komen, vullen rechts de week aan. Daar kan je niet landen.
                .overlay(alignment: .trailing) {
                    HStack(spacing: 0) { ForEach(1...4, id: \.self) { dag(PDag.terug(stand.vandaag, -$0), eerste: false, breed: breed) } }.fixedSize().frame(width: naast, alignment: .leading)
                }
                .onGeometryChange(for: CGFloat.self) { -$0.frame(in: .named(ruimte)).minX } action: { schuif in
                    loop.schuif = schuif
                    let nu = PKalender.strookPlek(schuif, breed: stap, aantal: aantal)
                    if nu != plek { plek = nu }
                }
        }
        .defaultScrollAnchor(.trailing)
        .scrollTargetBehavior(OpEenDag(stap: stap))
        .modifier(VingerErop(vinger: $vinger))
        .coordinateSpace(.named(ruimte))
        .onAppear { lezer.scrollTo(stand.dag, anchor: .center) }
        .onTapGesture { punt in
            // De dag die je aantikt, is de dag die je ziet staan. Een tik die het draaiende wiel stopt, opent niets.
            guard let plek, stap > 0, stand.onderweg == nil else { return }
            let nr = plek.nr + Int(PKalender.vanWiel((punt.x - breed / 2) / stap).rounded())
            guard dagen.indices.contains(nr) else { return }
            if let tik { tik(dagen[nr]) } else { schuif(naar: dagen[nr], lezer) }
        }
    }
    private func dag(_ datum: String, eerste: Bool, breed: CGFloat) -> some View {
        let gekozen = datum == stand.onderweg ?? stand.dag
        return WielDag(weekdag: eerste || datum.hasSuffix("-01") ? ProgressieTekst.kort(datum) : DagboekDatum.weekdag(datum), cijfer: String(Int(datum.suffix(2)) ?? 0),
                       breed: breed, letters: letters, vandaag: datum == stand.vandaag, later: datum > stand.vandaag, gekozen: gekozen, springt: gekozen && op, rustig: rustig)
    }

    private func schuif(naar datum: String, _ lezer: ScrollViewProxy) { withAnimation(rustig ? nil : .snappy(duration: 0.32)) { lezer.scrollTo(datum, anchor: .center) } }
    /// Welke dag er in het midden voorbijkomt.
    private func volg(_ dagen: [String]) {
        guard let plek, dagen.indices.contains(plek.nr) else { return }
        let nu = dagen[plek.nr]
        if !gelegd { gelegd = plek.geland && nu == stand.dag; return }
        if !plek.geland || nu != stand.onderweg ?? stand.dag { stand.onderweg = nu }
    }
    /// Ligt de strook stil op een dag, dan is dat snel duidelijk. Blijft ze na een onderbroken veeg tussen twee dagen liggen, dan
    /// gaat ze naar de dichtste.
    private func land(_ dagen: [String], _ lezer: ScrollViewProxy) async {
        guard gelegd, let plek, stand.onderweg != nil, !vinger, dagen.indices.contains(plek.nr) else { return }
        if plek.geland { guard await rust(110) else { return } } else {
            // Op iOS 17 weten we niet of er nog een vinger op ligt: daar beslist de strook zelf.
            guard #available(iOS 18.0, *) else { return }
            var was: CGFloat
            repeat { was = loop.schuif; guard await rust(400) else { return } } while loop.schuif != was
            schuif(naar: dagen[plek.nr], lezer)
        }
        stand.kies(dag: dagen[plek.nr])
    }
    private func rust(_ ms: Int) async -> Bool { (try? await Task.sleep(for: .milliseconds(ms))) != nil }
}
/// Hoe hard je ook veegt, de strook blijft op een dag liggen.
private struct OpEenDag: ScrollTargetBehavior {
    let stap: CGFloat
    func updateTarget(_ doel: inout ScrollTarget, context: TargetContext) {
        if stap > 0 { doel.rect.origin.x = (doel.rect.origin.x / stap).rounded() * stap }
    }
}
/// Een dag op het wiel: de weekdag met het bolletje eronder.
private struct WielDag: View {
    let weekdag: String, cijfer: String
    let breed: CGFloat, letters: CGFloat
    let vandaag: Bool, later: Bool, gekozen: Bool, springt: Bool, rustig: Bool

    nonisolated static let ruimte = "kalenderstrook"
    /// Het bolletje is op zijn grootst getekend en staat meestal verkleind: zo is het cijfer ook scherp als het opspringt.
    private static let groot: CGFloat = 48, klein: CGFloat = 40
    static func hoog(_ letters: CGFloat) -> CGFloat { 2 + letters + 5 + klein + 6 }

    var body: some View {
        // Alles draait rond het midden van het bolletje: zo blijven ze op een lijn.
        let breed = breed, draaipunt = UnitPoint(x: 0.5, y: 1 - (6 + Self.klein / 2) / Self.hoog(letters))
        VStack(spacing: 5) { naam; bolletje }
            .padding(.top, 2).padding(.bottom, 6).frame(width: breed / 7)
            .visualEffect { inhoud, plaats in
                let wiel = Self.wiel(plaats, breed)
                return inhoud.scaleEffect(wiel.diep, anchor: draaipunt).offset(x: wiel.schuif * breed / 7).opacity(wiel.zicht)
            }
    }
    private var naam: some View {
        let breed = breed
        return Text(weekdag).font(.tekst(13)).foregroundStyle(kleur(DagboekStijl.dim)).lineLimit(1).fixedSize()
            .opacity(springt ? 0 : 1).animation(rustig ? nil : .easeOut(duration: 0.16), value: springt)
            .visualEffect { inhoud, plaats in inhoud.offset(y: (1 - Self.wiel(plaats, breed).bol) * 14) }
            .frame(height: letters)
    }
    private var bolletje: some View {
        let breed = breed
        return Text(cijfer).font(.tekst(24, gekozen ? .bold : .semibold)).monospacedDigit().foregroundStyle(springt ? DagboekStijl.opGeel : kleur(Kleur.tekst))
            .visualEffect { inhoud, plaats in inhoud.scaleEffect(Self.wiel(plaats, breed).cijfer) }
            .frame(width: Self.groot, height: Self.groot)
            .background(Circle().fill(springt ? Kleur.accent : gekozen ? Color(hex: 0x2e2b20) : Color(hex: 0x242424)))
            .overlay { if vandaag, !springt { Circle().strokeBorder(Kleur.accent, lineWidth: 2.4) } }
            .scaleEffect(springt ? 1 : Self.klein / Self.groot).offset(y: springt ? -12 : 0)
            // Opspringen gaat verend, weggaan meteen: onderweg telt enkel de strook.
            .animation(rustig ? nil : springt ? .spring(duration: 0.44, bounce: 0.5) : .easeOut(duration: 0.15), value: springt)
            .visualEffect { inhoud, plaats in inhoud.scaleEffect(Self.wiel(plaats, breed).bol) }
            .frame(width: Self.klein, height: Self.klein)
    }
    private func kleur(_ gewoon: Color) -> Color { later ? Color(hex: 0x6f6f6f) : gewoon }
    nonisolated private static func wiel(_ plaats: GeometryProxy, _ breed: CGFloat) -> PKalender.OpWiel {
        PKalender.opWiel(breed > 0 ? (plaats.frame(in: .named(ruimte)).midX - breed / 2) / (breed / 7) : 0)
    }
}
/// Ligt er nog een vinger op? Vanaf iOS 18 zegt het systeem dat zelf; op iOS 17 telt enkel dat de strook stilligt.
private struct VingerErop: ViewModifier {
    @Binding var vinger: Bool
    func body(content: Content) -> some View {
        if #available(iOS 18.0, *) { content.onScrollPhaseChange { _, fase in vinger = fase == .tracking || fase == .interacting } } else { content }
    }
}

// MARK: op het hoofdscherm

/// De kalender staat er meteen; zodra bekend is wat er gelogd is, springt de gekozen dag op. Lukt het niet, dan staan er puntjes:
/// hij is een extra, en een tik op een dag zegt wat er scheelt.
struct ProgressieKalenderBlok: View {
    @EnvironmentObject private var navigatie: Navigatie
    @Environment(\.accessibilityReduceMotion) private var rustig
    @Environment(\.dynamicTypeSize) private var letters
    @ObservedObject var bron: ProgressieBron
    @State private var stand = PKalenderStand(dag: Opmaak.iso(Date()), vandaag: Opmaak.iso(Date()))
    @State private var data = PKalenderData()
    @State private var klaar = false

    /// Onderweg toont de strook enkel dagen; wat er gelogd is, komt als je landt.
    private var op: Bool { stand.weergave != .week || (klaar && stand.onderweg == nil) }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            ProgressieKalenderVak(stand: $stand, dagen: data.dagen, klaar: klaar) { stand.kies(dag: $0); open() }
            if !kop.isEmpty { Text(kop).font(.tekst(16, .semibold)).foregroundStyle(Kleur.tekst).padding(.top, 12).padding(.horizontal, 4) }
            Group {
                // Met heel grote letters passen er geen drie naast elkaar.
                if letters.isAccessibilitySize { VStack(spacing: 0) { ForEach(PKalender.Bol.allCases, id: \.self) { regel($0) } }.padding(.horizontal, 4).opacity(op ? 1 : 0) }
                else { HStack(alignment: .top, spacing: 6) { ForEach(Array(PKalender.Bol.allCases.enumerated()), id: \.element) { kolom($1, $0) } } }
            }
            .padding(.top, 10).accessibilityHidden(!op)
            Button(t("Meer zien"), action: open).buttonStyle(HoofdKnop()).padding(.top, 12)
        }
        .padding(.horizontal, 12).padding(.top, 8).padding(.bottom, 14).kaart()
        .task(id: "\(bron.versie)|\(data.alles || stand.verderTerug)") {
            if let nieuw = try? await PKalenderData.haal(bron, alles: data.alles || stand.verderTerug) { data = nieuw; stand.ververs(nieuw.dagen, vandaag: bron.vandaag) }
            if !Task.isCancelled { klaar = true }
        }
    }
    private func open() {
        if let onderweg = stand.onderweg { stand.kies(dag: onderweg) }
        navigatie.toon(ProgressiePagina.dag(stand.dag))
    }

    // Training, voeding en beweging naast elkaar: van de gekozen dag, of het gemiddelde van de gekozen maand.
    private var kop: String {
        switch stand.weergave {
        case .week: return ""
        case .maand: return DagboekDatum.voluit(stand.dag)
        case .jaar: return t("Gemiddeld in {maand}", ["maand": PDag.maand(stand.maand, vandaag: stand.vandaag)])
        }
    }
    private func waarde(_ soort: PKalender.Bol) -> String? {
        if stand.weergave == .jaar {
            let g = PKalender.gemiddelde(data.dagen, maand: stand.maand, vandaag: stand.vandaag)
            switch soort {
            case .training: return g.trainingen.map { t("{n} per week", ["n": ProgressieTekst.cijfer($0)]) }
            case .voeding: return g.kcal.map { t("{n} kcal per dag", ["n": ProgressieTekst.heel($0)]) }
            case .beweging: return g.stappen.map { t("{n} stappen per dag", ["n": ProgressieTekst.heel($0)]) }
            }
        }
        let dag = data.dagen[stand.dag] ?? PDagStand()
        switch soort {
        case .training:
            guard let eerste = dag.trainingen.first else { return nil }
            let naam = PRekenen.trainingNaam(eerste)
            return dag.trainingen.count > 1 ? t("{n} trainingen", ["n": dag.trainingen.count]) : naam.isEmpty ? t("1 training") : naam
        case .voeding: return dag.kcal.map { "\(ProgressieTekst.heel($0)) kcal" }
        case .beweging: return dag.stappen.map { t("{n} stappen", ["n": ProgressieTekst.heel($0)]) }
        }
    }
    /// Zolang we het niet weten, zegt de kalender niet dat er niets gelogd werd.
    private func geen(_ soort: PKalender.Bol) -> String { data.geladen && (soort != .voeding || data.voedingBekend(stand)) ? t("niet gelogd") : "…" }
    private func kolom(_ soort: PKalender.Bol, _ nr: Int) -> some View {
        let waarde = waarde(soort)
        return VStack(spacing: 0) {
            KalenderIcoon(soort, maat: 23).foregroundStyle(waarde == nil ? Color(hex: 0x7a7a7a) : DagboekStijl.opGeel).frame(width: 40, height: 40)
                .background(Circle().fill(waarde == nil ? Color(hex: 0x242424) : Kleur.accent)).padding(.bottom, 5)
            naam(soort).font(.tekst(13)).lineLimit(1).minimumScaleFactor(0.8)
            VakTekst(tekst: waarde ?? geen(soort), vet: waarde != nil)
        }
        .frame(maxWidth: .infinity).accessibilityElement(children: .combine)
        .animation(nil, value: stand.dag)
        // Ze komen een voor een van achter het bolletje, en gaan daar in een keer weer heen.
        .scaleEffect(op ? 1 : 0.4).offset(x: op ? 0 : CGFloat(1 - nr) * 76, y: op ? 0 : -26).opacity(op ? 1 : 0)
        .animation(rustig ? nil : op ? .spring(duration: 0.46, bounce: 0.38).delay(Double(nr) * 0.05) : .easeOut(duration: 0.15), value: op)
    }
    private func regel(_ soort: PKalender.Bol) -> some View {
        let waarde = waarde(soort), geen = geen(soort)
        return ViewThatFits(in: .horizontal) {
            HStack(alignment: .firstTextBaseline, spacing: 14) { naam(soort).fixedSize(); Spacer(minLength: 0); tekst(waarde, geen).fixedSize() }
            VStack(alignment: .leading, spacing: 1) { naam(soort); tekst(waarde, geen).fixedSize(horizontal: false, vertical: true) }.frame(maxWidth: .infinity, alignment: .leading)
        }
        .font(.tekst(16)).padding(.vertical, 5).accessibilityElement(children: .combine)
    }
    private func naam(_ soort: PKalender.Bol) -> some View { Text(KalenderTekst.naam(soort)).foregroundStyle(DagboekStijl.dim) }
    private func tekst(_ waarde: String?, _ geen: String) -> some View { Text(waarde ?? geen).fontWeight(waarde == nil ? .regular : .semibold).foregroundStyle(waarde == nil ? DagboekStijl.dim : Kleur.tekst) }
}

/// Wat er in een van de drie vakken staat. Past het langste woord niet op een regel, dan worden de letters kleiner in plaats van
/// middenin te breken. Er is altijd plaats voor twee regels: zo verspringt er niets van dag tot dag.
private struct VakTekst: View {
    let tekst: String, vet: Bool
    var body: some View {
        let langste = tekst.split(separator: " ").max { $0.count < $1.count } ?? ""
        ViewThatFits(in: .horizontal) {
            ForEach([15, 14, 13, 12, 11] as [CGFloat], id: \.self) { maat in
                ZStack(alignment: .top) {
                    Text(verbatim: "\(langste)\n ").lineLimit(2).hidden()
                    Text(tekst).foregroundStyle(vet ? Kleur.tekst : DagboekStijl.dim).multilineTextAlignment(.center).lineLimit(3).frame(idealWidth: 0, maxWidth: .infinity)
                }
                .font(.tekst(maat, vet ? .semibold : .regular))
            }
        }
    }
}

// MARK: het aparte scherm

/// Het eindpunt van elke tik op een datum: een maand, met daaronder de workout, de voeding, de beweging en het dagboek van die dag.
struct ProgressieDagScherm: View {
    @ObservedObject var bron: ProgressieBron
    @State private var stand: PKalenderStand
    @State private var data: PKalenderData?
    @State private var namen: [String: String] = [:]
    @State private var fout: String?
    @State private var poging = 0

    init(dag: String, bron: ProgressieBron) { self.bron = bron; _stand = State(initialValue: PKalenderStand(dag: dag, vandaag: bron.vandaag, weergave: .maand)) }

    var body: some View {
        ProgressieVel(titel: t("Kalender"), bron: bron) {
            ProgressieKalenderVak(stand: $stand, dagen: data?.dagen ?? [:], klaar: data != nil || fout != nil, opMaand: true) { stand.kies(dag: $0) }
                .padding(.horizontal, 12).padding(.top, 8).padding(.bottom, 14).kaart().padding(.top, 10)
            if let data { inhoud(data) }
            else if let fout { ProgressieFout(tekst: fout) { self.fout = nil; poging += 1 } }
            else { ProgressieLadend() }
        }
        .task(id: "\(bron.versie)|\(poging)|\(data?.alles == true || stand.verderTerug)") {
            do {
                let nieuw = try await PKalenderData.haal(bron, alles: data?.alles == true || stand.verderTerug)
                if namen.isEmpty, let rijen = try? await bron.programmas() { namen = PKalender.namen(rijen) }
                data = nieuw; fout = nil; stand.ververs(nieuw.dagen, vandaag: bron.vandaag)
            } catch {
                guard !Task.isCancelled, (error as? AppFout)?.status != 401 else { return }
                fout = error.localizedDescription
            }
        }
    }

    @ViewBuilder private func inhoud(_ data: PKalenderData) -> some View {
        let dag = data.dagen[stand.dag] ?? PDagStand()
        VStack(alignment: .leading, spacing: 8) {
            ProgressieKopje(DagboekDatum.voluit(stand.dag))
            training(dag.trainingen)
            if dag.voeding.isEmpty, !data.voedingBekend(stand) { KalenderDeel(.voeding, fout ?? t("Voeding laden…")) } else { voeding(dag.voeding) }
            KalenderDeel(.beweging, dag.stappen.map { t("{n} stappen", ["n": ProgressieTekst.heel($0)]) } ?? t("Geen beweging gelogd"), leeg: dag.stappen == nil)
            dagboek(dag)
        }
        // Een andere dag begint dichtgeklapt.
        .id(stand.dag).transition(.opacity)
    }

    @ViewBuilder private func training(_ rijen: [JSON]) -> some View {
        if rijen.isEmpty { KalenderDeel(.training, t("Geen training gelogd")) } else {
            KalenderDeel(.training, meervoud(rijen.count, "1 training gelogd", "{n} trainingen gelogd"), klappen: rijen.map { rij in
                let delen = PRekenen.trainingInhoud(rij), programma = rij["data"]["program_id"].idTekst.flatMap { namen[$0] } ?? "", eigen = PRekenen.trainingNaam(rij), naam = eigen.isEmpty ? t("Training") : eigen
                let sets = PRekenen.setsTekst(Double(delen.reduce(0) { $0 + $1.sets.count }))
                return .init(titel: programma.isEmpty ? naam : programma, onder: programma.isEmpty ? sets : "\(naam), \(sets)", rijen: delen.map { deel in
                    .init(naam: deel.naam.isEmpty ? t("Oefening") : deel.naam, bij: deel.sets.compactMap { set in
                        if deel.cardio { return t("{n} min", ["n": PRekenen.nl(set.minuten ?? 0)]) + (set.km.map { $0 > 0 ? ", \(PRekenen.nl($0)) km" : "" } ?? "") }
                        return set.reps.map { PRekenen.setTekst(kg: set.kg ?? 0, reps: Int($0)) }
                    }.joined(separator: ", "))
                })
            })
        }
    }
    @ViewBuilder private func voeding(_ rijen: [JSON]) -> some View {
        if rijen.isEmpty { KalenderDeel(.voeding, t("Geen voeding gelogd")) } else {
            let som = PKalender.som(rijen), heel = ProgressieTekst.heel
            let soorten = [("ontbijt", t("Ontbijt")), ("lunch", t("Lunch")), ("diner", t("Diner")), ("snack", t("Snack"))]
            KalenderDeel(.voeding, t("Voeding gelogd"), klappen: [.init(
                titel: "\(heel(som.kcal)) kcal", onder: t("{eiwit} g eiwit, {kh} g koolhydraten, {vet} g vet", ["eiwit": heel(som.eiwit), "kh": heel(som.kh), "vet": heel(som.vet)]),
                rijen: soorten.compactMap { id, naam in
                    let eigen = rijen.filter { rij in let m = rij["data"]["maaltijd"].tekst ?? ""; return (["ontbijt", "lunch", "diner"].contains(m) ? m : "snack") == id }
                    guard !eigen.isEmpty else { return nil }
                    let wat = eigen.flatMap { $0["data"]["items"].lijst }.compactMap { $0["name"].tekst?.trimmingCharacters(in: .whitespacesAndNewlines) }.filter { !$0.isEmpty }
                    return .init(naam: naam, waarde: "\(heel(PKalender.som(eigen).kcal)) kcal", bij: wat.joined(separator: ", "))
                })])
        }
    }
    @ViewBuilder private func dagboek(_ dag: PDagStand) -> some View {
        let rijen = dag.ingevuld ? antwoorden(dag.dagboek) : []
        if rijen.isEmpty { KalenderDeel(.dagboek, t("Geen dagboek gelogd")) } else {
            KalenderDeel(.dagboek, t("Dagboek gelogd"), klappen: [.init(titel: rijen.prefix(2).map { $0.waarde.isEmpty ? $0.naam : "\($0.naam): \($0.waarde)" }.joined(separator: ", "), rijen: rijen)])
        }
    }
    /// Wat je die dag antwoordde, in de volgorde van je Dagboek. De stappen staan al bij Beweging.
    private func antwoorden(_ data: JSON) -> [KalenderDeel.Rij] {
        func lees(_ veld: String) -> String? { DagboekLees.tekst(data[veld]) }
        var uit: [KalenderDeel.Rij] = []
        if let stand = DagboekStand.van(lees("energie")), let naam = DagboekStand.alle.first(where: { $0.waarde == stand })?.naam { uit.append(.init(naam: t("Gevoel"), waarde: naam)) }
        for vraag in DagboekVraag.vaste + DagboekVraag.extra + [DagboekVraag.coach] where vraag.id != "stappen" && !(bron.verborgen && vraag.id == "gewicht") {
            let ingevuld = vraag.velden.filter { !DagboekLees.leeg(lees($0.veld)) }
            guard !ingevuld.isEmpty else { continue }
            let delen = ingevuld.filter { $0.soort != .tekst }.map { $0.veld == "bristol" ? DagboekToon.kortType(lees($0.veld) ?? "") : DagboekToon.veld($0, lees($0.veld)) }
            let eigen = ingevuld.first { $0.soort == .tekst }.flatMap { lees($0.veld) } ?? ""
            uit.append(.init(naam: vraag.rijNaam, waarde: DagboekToon.hoofdletter(delen.joined(separator: ", ")), bij: eigen.trimmingCharacters(in: .whitespacesAndNewlines)))
        }
        return uit
    }
}

/// Eén onderdeel van een dag: een rond icoon met wat er gelogd is, en eronder wat je kan openklappen.
private struct KalenderDeel: View {
    struct Rij { let naam: String; var waarde = ""; var bij = "" }
    struct Klap { let titel: String; var onder = ""; let rijen: [Rij] }
    let soort: KalenderIcoon.Soort
    let kop: String
    let klappen: [Klap]
    let leeg: Bool
    @State private var open: Set<Int> = []

    init(_ soort: KalenderIcoon.Soort, _ kop: String, klappen: [Klap] = [], leeg: Bool? = nil) { self.soort = soort; self.kop = kop; self.klappen = klappen; self.leeg = leeg ?? klappen.isEmpty }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 10) {
                KalenderIcoon(soort, maat: 17).foregroundStyle(leeg ? Color(hex: 0x7a7a7a) : DagboekStijl.opGeel).frame(width: 30, height: 30).background(Circle().fill(leeg ? Color(hex: 0x242424) : Kleur.accent))
                Text(kop).font(.tekst(17, leeg ? .regular : .semibold)).foregroundStyle(leeg ? DagboekStijl.dim : Kleur.tekst).fixedSize(horizontal: false, vertical: true)
            }
            .frame(minHeight: 52).accessibilityElement(children: .combine).accessibilityAddTraits(.isHeader)
            ForEach(Array(klappen.enumerated()), id: \.offset) { i, klap in
                Rectangle().fill(DagboekStijl.lijn).frame(height: 1)
                Button { withAnimation(.easeOut(duration: 0.2)) { open.formSymmetricDifference([i]) } } label: {
                    HStack(spacing: 10) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(klap.titel).font(.tekst(16, .semibold)).foregroundStyle(Kleur.tekst)
                            if !klap.onder.isEmpty { Text(klap.onder).font(.tekst(14)).foregroundStyle(DagboekStijl.dim) }
                        }
                        .multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity, alignment: .leading)
                        Image(systemName: "chevron.down").font(.tekst(15, .semibold)).foregroundStyle(Kleur.accent).rotationEffect(.degrees(open.contains(i) ? 180 : 0)).accessibilityHidden(true)
                    }
                    .padding(.vertical, 8).frame(minHeight: 56).contentShape(Rectangle())
                }
                .buttonStyle(.plain).accessibilityValue(open.contains(i) ? t("Open") : t("Dicht"))
                if open.contains(i) {
                    VStack(alignment: .leading, spacing: 0) { ForEach(Array(klap.rijen.enumerated()), id: \.offset) { _, rij in regel(rij) } }.padding(.bottom, 10).transition(.opacity)
                }
            }
        }
        .padding(.horizontal, 16).frame(maxWidth: .infinity, alignment: .leading).kaart()
    }
    private func regel(_ rij: Rij) -> some View {
        VStack(alignment: .leading, spacing: 1) {
            ViewThatFits(in: .horizontal) {
                HStack(alignment: .firstTextBaseline, spacing: 14) { Text(rij.naam).fontWeight(.semibold).fixedSize(); Spacer(minLength: 0); Text(rij.waarde).fixedSize() }
                VStack(alignment: .leading, spacing: 1) { Text(rij.naam).fontWeight(.semibold); if !rij.waarde.isEmpty { Text(rij.waarde) } }.fixedSize(horizontal: false, vertical: true)
            }
            .font(.tekst(15)).foregroundStyle(Kleur.tekst)
            if !rij.bij.isEmpty { Text(rij.bij).font(.tekst(14)).foregroundStyle(DagboekStijl.dim).lineSpacing(2).fixedSize(horizontal: false, vertical: true) }
        }
        .frame(maxWidth: .infinity, alignment: .leading).padding(.vertical, 8).accessibilityElement(children: .combine)
    }
}
