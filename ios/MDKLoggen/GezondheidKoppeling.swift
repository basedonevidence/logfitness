// De koppeling met Apple Health (HealthKit). De app LEEST stappen, slaap, gewicht, rusthartslag en HRV en
// stuurt ze per dag naar de eigen server (POST /api/v2/log/gezondheid). Daar komen ze in de check-in van die
// dag, volgens de regel wie wint in assets/services/gezondheid-regels.js: wat de klant zelf invulde blijft staan.
//
// Privacy: de waarden gaan alleen naar dat ene adres, worden nergens gelogd en niet op het toestel bewaard.
// Op het toestel staat alleen de keuze aan/uit, wanneer er laatst gesynchroniseerd is en hoeveel waarden de
// server bewaarde, oversloeg of ongewijzigd liet (aantallen, geen metingen). De app schrijft niets in Apple Health.
import Foundation
import HealthKit

/// De soorten gegevens, met de veldnaam van de check-in (zoals de server ze terugmeldt).
enum GezondheidSoort: String, CaseIterable, Identifiable {
    case stappen, slaap, gewicht, rhr, hrv
    var id: String { rawValue }
    var label: String {
        switch self {
        case .stappen: return t("Stappen")
        case .slaap: return t("Slaap")
        case .gewicht: return t("Gewicht")
        case .rhr: return t("Rusthartslag")
        case .hrv: return t("Hartslagvariatie")
        }
    }
}

/// Wat het toestel voor één kalenderdag (Brusselse tijd) gemeten heeft. De sleutels en grenzen zijn die van
/// GEZONDHEID_VELDEN op de server; een waarde buiten de grenzen gaat niet mee.
struct GezondheidDag {
    let datum: String
    var stappen: Int?
    var slaapMin: Int?
    var gewicht: Double?
    var rhr: Double?
    var hrv: Double?

    var heeftWaarden: Bool { stappen != nil || slaapMin != nil || gewicht != nil || rhr != nil || hrv != nil }

    /// De dag zoals de server hem verwacht: { log_date, stappen, slaap_min, gewicht, rhr, hrv }, alleen wat er is.
    var verzoek: JSON {
        var dag: JSON = ["log_date": .tekst(datum)]
        if let stappen { dag["stappen"] = .getal(Double(stappen)) }
        if let slaapMin { dag["slaap_min"] = .getal(Double(slaapMin)) }
        if let gewicht { dag["gewicht"] = .getal(gewicht) }
        if let rhr { dag["rhr"] = .getal(rhr) }
        if let hrv { dag["hrv"] = .getal(hrv) }
        return dag
    }

    func tekst(_ soort: GezondheidSoort) -> String? {
        switch soort {
        case .stappen: return stappen.map { Opmaak.getal(Double($0), decimalen: 0) }
        case .slaap: return slaapMin.map { "\($0 / 60)u" + String(format: "%02d", $0 % 60) }
        case .gewicht: return gewicht.map { Opmaak.getal($0) + " kg" }
        case .rhr: return rhr.map { t("{n} per minuut", ["n": Opmaak.getal($0, decimalen: 0)]) }
        case .hrv: return hrv.map { Opmaak.getal($0, decimalen: 0) + " ms" }
        }
    }
}

/// Het antwoord van de server: per dag welke velden bewaard, overgeslagen of ongewijzigd zijn.
private struct GezondheidAntwoord: Decodable {
    struct Dag: Decodable { let log_date: String; let bewaard: [String]; let overgeslagen: [String]; let ongewijzigd: [String] }
    let dagen: [Dag]
}

/// Wat de server bij de laatste synchronisatie terugmeldde, als aantallen.
struct GezondheidUitkomst: Equatable {
    var bewaard = 0, overgeslagen = 0, ongewijzigd = 0
}

@MainActor
final class GezondheidKoppeling: ObservableObject {
    static let gedeeld = GezondheidKoppeling()

    /// De bron zoals in gezondheid-regels.js; de server bewaart ze in het merkteken van de check-in.
    static let bron = "apple-gezondheid"
    /// GEZONDHEID_MAX_DAGEN op de server.
    static let maxDagen = 31
    static let pauze: TimeInterval = 15 * 60

    @Published private(set) var aan = false
    @Published private(set) var bezig = false
    @Published private(set) var laatst: Date?
    @Published private(set) var uitkomst: GezondheidUitkomst?
    /// Per soort de laatste dag met een waarde, uit de laatste lezing. Alleen in het geheugen.
    @Published private(set) var stand: [GezondheidSoort: (waarde: String, datum: String)] = [:]
    @Published private(set) var gelezen = false
    @Published var fout: String?

    let beschikbaar = HKHealthStore.isHealthDataAvailable()
    private let lezer = GezondheidLezer()
    private var gebruiker: String?
    private var laatstePoging: Date?
    private weak var sessie: Sessie?
    private var waarnemers: [HKObserverQuery] = []

    private init() {}

    // MARK: voor de hoofdsessie

    /// Bij het openen van de app en bij terugkeer naar de voorgrond. Doet niets als de klant de koppeling niet
    /// aanzette, en synchroniseert hoogstens één keer per kwartier.
    func syncAlsAan(_ sessie: Sessie) async {
        neem(sessie)
        guard aan, beschikbaar else { return }
        luister()
        await sync(gedwongen: false)
    }

    /// Voor een start in de achtergrond (iOS wekt de app omdat er nieuwe gegevens zijn): de sessie laden en de
    /// waarnemers opnieuw aanmelden. Mag altijd opgeroepen worden; doet niets als de koppeling uit staat.
    func startAchtergrond(_ sessie: Sessie) async {
        if sessie.stand == .laden { await sessie.start() }
        neem(sessie)
        guard aan, beschikbaar else { return }
        luister()
    }

    /// Na het uitloggen (op te roepen in `Sessie.meldAf`): de waarnemers en de levering in de achtergrond stoppen en
    /// de gebruiker loslaten, zodat niets meer leest of verstuurt zonder aanmelding. De bewaarde keuze
    /// ("gezondheid.aan.<gebruiker>") blijft staan: meldt dezelfde klant zich opnieuw aan, dan loopt de koppeling weer.
    func stop() {
        stopLuisteren()
        sessie = nil
        gebruiker = nil
        aan = false; bezig = false; laatst = nil; uitkomst = nil
        stand = [:]; gelezen = false; fout = nil; laatstePoging = nil
        let lezer = lezer
        Task { try? await lezer.stopAchtergrond() }
    }

    // MARK: voor het scherm

    /// De keuze van deze gebruiker inlezen (bij het openen van het scherm).
    func neem(_ sessie: Sessie) {
        self.sessie = sessie
        let id = sessie.tokens?.userId
        guard id != gebruiker else { return }
        gebruiker = id
        stand = [:]; gelezen = false; fout = nil; laatstePoging = nil
        stopLuisteren()
        guard let id else { aan = false; laatst = nil; uitkomst = nil; return }
        let d = UserDefaults.standard
        aan = beschikbaar && d.bool(forKey: Self.sleutel("aan", id))
        laatst = d.object(forKey: Self.sleutel("laatst", id)) as? Date
        if let telling = d.array(forKey: Self.sleutel("uitkomst", id)) as? [Int], telling.count == 3 {
            uitkomst = GezondheidUitkomst(bewaard: telling[0], overgeslagen: telling[1], ongewijzigd: telling[2])
        } else { uitkomst = nil }
    }

    /// De schakelaar. Aanzetten vraagt de toestemming van iOS (alleen lezen) en synchroniseert meteen.
    func zet(aan nieuw: Bool, _ sessie: Sessie) async {
        neem(sessie)
        fout = nil
        guard let gebruiker else { fout = t("Log opnieuw in."); return }
        if !nieuw {
            aan = false
            UserDefaults.standard.set(false, forKey: Self.sleutel("aan", gebruiker))
            stopLuisteren()
            try? await lezer.stopAchtergrond()
            return
        }
        guard beschikbaar else { fout = t("Apple Gezondheid is op dit toestel niet beschikbaar."); return }
        do { try await lezer.vraagToestemming() }
        catch { fout = t("De vraag om toestemming ging niet open. Probeer opnieuw."); return }
        guard gebruiker == self.gebruiker else { return }
        aan = true
        UserDefaults.standard.set(true, forKey: Self.sleutel("aan", gebruiker))
        luister()
        await sync(gedwongen: true)
    }

    /// De knop "Nu synchroniseren".
    func syncNu(_ sessie: Sessie) async {
        neem(sessie)
        await sync(gedwongen: true)
    }

    /// Alleen lezen wat Apple Health heeft, om de stand te tonen. Stuurt niets door.
    func leesStand(_ sessie: Sessie) async {
        neem(sessie)
        guard aan, beschikbaar, !bezig, !gelezen, let wie = gebruiker else { return }
        guard let dagen = try? await lezer.lees(dagen: Self.maxDagen), wie == gebruiker else { return }
        toon(dagen)
    }

    // MARK: synchroniseren

    private func sync(gedwongen: Bool) async {
        guard aan, beschikbaar, !bezig, let sessie, let wie = gebruiker else { return }
        if !gedwongen, let vorige = laatstePoging ?? laatst, Date().timeIntervalSince(vorige) < Self.pauze { return }
        bezig = true
        laatstePoging = Date()
        defer { bezig = false }
        if gedwongen { fout = nil }
        do {
            let dagen = try await lezer.lees(dagen: Self.maxDagen)
            guard wie == gebruiker else { return }
            toon(dagen)
            let metWaarden = dagen.filter(\.heeftWaarden)
            guard !metWaarden.isEmpty else { return }
            let body: JSON = ["bron": .tekst(Self.bron), "dagen": .lijst(metWaarden.map(\.verzoek))]
            let antwoord: GezondheidAntwoord = try await API(sessie: sessie).post("log/gezondheid", body)
            guard wie == gebruiker else { return }
            var telling = GezondheidUitkomst()
            for dag in antwoord.dagen {
                telling.bewaard += dag.bewaard.count
                telling.overgeslagen += dag.overgeslagen.count
                telling.ongewijzigd += dag.ongewijzigd.count
            }
            let nu = Date()
            uitkomst = telling; laatst = nu; fout = nil
            let d = UserDefaults.standard
            d.set(nu, forKey: Self.sleutel("laatst", wie))
            d.set([telling.bewaard, telling.overgeslagen, telling.ongewijzigd], forKey: Self.sleutel("uitkomst", wie))
        } catch let appFout as AppFout {
            if wie == gebruiker { fout = appFout.localizedDescription }
        } catch {
            if wie == gebruiker { fout = t("De app kon Apple Gezondheid niet lezen. Ontgrendel je iPhone en probeer opnieuw.") }
        }
    }

    private func toon(_ dagen: [GezondheidDag]) {
        var nieuw: [GezondheidSoort: (waarde: String, datum: String)] = [:]
        for dag in dagen {   // oud naar nieuw: de laatste dag met een waarde blijft over
            for soort in GezondheidSoort.allCases { if let tekst = dag.tekst(soort) { nieuw[soort] = (tekst, dag.datum) } }
        }
        stand = nieuw
        gelezen = true
    }

    // MARK: achtergrond

    /// Waarnemers aanmelden: iOS meldt nieuwe gegevens, ook wanneer de app in de achtergrond staat. Dat laatste
    /// werkt alleen met het recht voor achtergrondlevering (zie MDKLoggen.entitlements); zonder dat recht
    /// weigert iOS de aanvraag en blijft alleen de synchronisatie bij het openen over.
    private func luister() {
        guard waarnemers.isEmpty else { return }
        waarnemers = lezer.luister { [weak self] klaar in
            Task { @MainActor in
                await self?.sync(gedwongen: false)
                klaar()
            }
        }
    }

    private func stopLuisteren() {
        lezer.stop(waarnemers)
        waarnemers = []
    }

    private static func sleutel(_ naam: String, _ gebruiker: String) -> String { "gezondheid.\(naam).\(gebruiker)" }
}

/// Het lezen zelf, buiten de hoofddraad. Vraagt alleen leesrechten.
private struct GezondheidLezer {
    private let winkel = HKHealthStore()

    private static let zone = TimeZone(identifier: "Europe/Brussels") ?? .current
    private static var kalender: Calendar { var k = Calendar(identifier: .gregorian); k.timeZone = zone; return k }

    private static let stappen = HKQuantityType(.stepCount)
    private static let gewicht = HKQuantityType(.bodyMass)
    private static let rusthartslag = HKQuantityType(.restingHeartRate)
    private static let hrv = HKQuantityType(.heartRateVariabilitySDNN)
    private static let slaap = HKCategoryType(.sleepAnalysis)
    private static var soorten: [HKSampleType] { [stappen, slaap, gewicht, rusthartslag, hrv] }

    func vraagToestemming() async throws {
        try await winkel.requestAuthorization(toShare: [], read: Set(Self.soorten))
    }

    func stopAchtergrond() async throws { try await winkel.disableAllBackgroundDelivery() }

    func luister(_ melding: @escaping (@escaping () -> Void) -> Void) -> [HKObserverQuery] {
        Self.soorten.map { soort in
            let vraag = HKObserverQuery(sampleType: soort, predicate: nil) { _, klaar, fout in
                if fout != nil { klaar(); return }
                melding(klaar)
            }
            winkel.execute(vraag)
            // Stappen levert iOS hoogstens één keer per uur; de rest volgt dat ritme.
            winkel.enableBackgroundDelivery(for: soort, frequency: .hourly) { _, _ in }
            return vraag
        }
    }

    func stop(_ vragen: [HKObserverQuery]) { vragen.forEach(winkel.stop) }

    /// De laatste `aantal` kalenderdagen (Brusselse tijd, vandaag inbegrepen), van oud naar nieuw.
    func lees(dagen aantal: Int) async throws -> [GezondheidDag] {
        let k = Self.kalender, nu = Date()
        let vandaag = k.startOfDay(for: nu)
        guard let eerste = k.date(byAdding: .day, value: -(aantal - 1), to: vandaag) else { return [] }
        let iso = DateFormatter()
        iso.calendar = k; iso.locale = Locale(identifier: "en_US_POSIX"); iso.timeZone = Self.zone; iso.dateFormat = "yyyy-MM-dd"
        let dag: (Date) -> String = { iso.string(from: $0) }
        let venster = HKQuery.predicateForSamples(withStart: eerste, end: nu, options: .strictStartDate)

        // Stappen: de som per uur (iOS telt iPhone en horloge niet dubbel), samengeteld per Brusselse dag.
        var stappen: [String: Double] = [:]
        let perUur = HKStatisticsCollectionQueryDescriptor(
            predicate: .quantitySample(type: Self.stappen, predicate: venster), options: .cumulativeSum,
            anchorDate: eerste, intervalComponents: DateComponents(hour: 1))
        try await perUur.result(for: winkel).enumerateStatistics(from: eerste, to: nu) { uur, _ in
            if let som = uur.sumQuantity() { stappen[dag(uur.startDate), default: 0] += som.doubleValue(for: .count()) }
        }

        // Gewicht: de laatste weging van de dag.
        var gewicht: [String: Double] = [:]
        for meting in try await metingen(Self.gewicht, venster) { gewicht[dag(meting.startDate)] = meting.quantity.doubleValue(for: .gramUnit(with: .kilo)) }

        // Rusthartslag en HRV (SDNN): het gemiddelde van de metingen van die dag.
        let rhr = Self.gemiddeld(try await metingen(Self.rusthartslag, venster), HKUnit.count().unitDivided(by: .minute()), dag)
        let hrv = Self.gemiddeld(try await metingen(Self.hrv, venster), .secondUnit(with: .milli), dag)

        // Slaap: de nacht telt bij de dag waarop je wakker wordt. Een slaapdag loopt van 18 uur de avond ervoor
        // tot 18 uur; overlappende stukken (horloge en ring tegelijk) tellen één keer.
        let zesUur: TimeInterval = 6 * 3600
        let slaapVenster = HKQuery.predicateForSamples(withStart: eerste.addingTimeInterval(-zesUur), end: nu, options: .strictStartDate)
        let slaapVraag = HKSampleQueryDescriptor(predicates: [.categorySample(type: Self.slaap, predicate: slaapVenster)], sortDescriptors: [SortDescriptor(\.startDate)])
        let slaapt = Set(HKCategoryValueSleepAnalysis.allAsleepValues.map(\.rawValue))
        var stukken: [String: [(Date, Date)]] = [:]
        for stuk in try await slaapVraag.result(for: winkel) where slaapt.contains(stuk.value) {
            stukken[dag(stuk.startDate.addingTimeInterval(zesUur)), default: []].append((stuk.startDate, stuk.endDate))
        }
        var slaap: [String: Int] = [:]
        for (datum, lijst) in stukken {
            var seconden: TimeInterval = 0, einde: Date?
            for (van, tot) in lijst.sorted(by: { $0.0 < $1.0 }) {
                let start = max(van, einde ?? van)
                if tot > start { seconden += tot.timeIntervalSince(start) }
                einde = max(einde ?? tot, tot)
            }
            slaap[datum] = Int((seconden / 60).rounded())
        }

        // Alleen waarden binnen de grenzen van de server (GEZONDHEID_VELDEN); een dag zonder waarden blijft leeg.
        return (0..<aantal).compactMap { stap -> GezondheidDag? in
            guard let datum = k.date(byAdding: .day, value: stap, to: eerste) else { return nil }
            let sleutel = dag(datum)
            var uit = GezondheidDag(datum: sleutel)
            if let s = stappen[sleutel], s >= 0, s <= 200_000 { uit.stappen = Int(s.rounded()) }
            if let m = slaap[sleutel], m > 0, m <= 1440 { uit.slaapMin = m }
            if let g = gewicht[sleutel], g >= 20, g <= 400 { uit.gewicht = (g * 10).rounded() / 10 }
            if let r = rhr[sleutel], r >= 20, r <= 250 { uit.rhr = r.rounded() }
            if let h = hrv[sleutel], h >= 0, h <= 400 { uit.hrv = h.rounded() }
            return uit
        }
    }

    private func metingen(_ soort: HKQuantityType, _ venster: NSPredicate) async throws -> [HKQuantitySample] {
        try await HKSampleQueryDescriptor(predicates: [.quantitySample(type: soort, predicate: venster)], sortDescriptors: [SortDescriptor(\.startDate)]).result(for: winkel)
    }

    private static func gemiddeld(_ metingen: [HKQuantitySample], _ eenheid: HKUnit, _ dag: (Date) -> String) -> [String: Double] {
        var som: [String: (Double, Int)] = [:]
        for meting in metingen {
            let oud = som[dag(meting.startDate)] ?? (0, 0)
            som[dag(meting.startDate)] = (oud.0 + meting.quantity.doubleValue(for: eenheid), oud.1 + 1)
        }
        return som.mapValues { $0.0 / Double($0.1) }
    }
}
