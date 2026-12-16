// Wat het MDK'tje op het beginscherm doet: dezelfde keuze als `kiesScenario` in
// assets/features/client/mdktje-scenario.js. Uit het uur en het overzicht van de klant (dagboek, voeding,
// trainingen, doelen, feedback) komt één basis (waar hij in blijft staan) en hoogstens één animatie die bij het
// laden één keer speelt.
//
// Basis: 's ochtends (5 tot 10 uur) heeft hij een tas koffie bij, 's nachts (22 tot 5 uur) ligt hij te slapen,
// anders staat hij in zijn rust.
// Eenmalig, de hoogste eerst: een record, een workout, de feestdag van vandaag, nieuwe feedback van de coach, terug
// na een week zonder log, een reeks check-ins, het eiwitdoel gehaald, de check-in van vandaag, een maaltijd gelogd,
// een rustdag, en 's avonds een geeuw. Een record en een workout spelen altijd (ze horen bij het moment zelf); de
// andere hoogstens één keer per dag, zodat hij niet bij elk bezoek hetzelfde doet. Nooit verwijtend: wie een tijd
// wegbleef, wordt blij onthaald.
import Foundation

/// Het overzicht van de klant, met dezelfde rijen als `getClientOverview` in de web-app: elke rij zoals ze in de
/// databank staat (met `log_date`; voeding met `data.items[].eiwit`; feedback met `status` en `id`, de recentste eerst).
struct MDKtjeOverzicht {
    /// daily_logs
    var daily: [JSON] = []
    /// workout_logs
    var workouts: [JSON] = []
    /// nutrition_logs
    var nutrition: [JSON] = []
    /// De geldende rij uit targets (met `data.target_eiwit_g`), of `.null`.
    var targets: JSON = .null
    /// feedback, de recentste eerst
    var feedback: [JSON] = []
}

enum MDKtjeScenario {
    /// Wat hij vandaag al deed, zoals het op het toestel bewaard staat.
    struct Gezien: Codable, Equatable {
        var dag: String
        var namen: [String] = []
        var feedback: String?
    }
    struct Keuze: Equatable {
        /// Waar hij in blijft staan.
        let basis: MDKtjeStand
        /// De animatie die één keer speelt, of nil.
        let eenmalig: MDKtjeStand?
        /// Wat er daarna als gezien telt (te bewaren als er een animatie speelt).
        let gezien: Gezien
    }

    static let gezienSleutel = "mdk2-mdktje-gezien-"
    private static let dagSeconden = 24.0 * 3600

    static func dagdeel(_ uur: Int) -> String { uur >= 5 && uur < 10 ? "ochtend" : uur >= 22 || uur < 5 ? "laat" : uur >= 18 ? "avond" : "overdag" }

    private static let utc: Calendar = { var k = Calendar(identifier: .gregorian); k.timeZone = TimeZone(identifier: "UTC")!; return k }()
    private static func isDatum(_ tekst: String?) -> Bool { tekst.map(MDKtjeFeestdagen.isDatum) ?? false }
    private static func alsDag(_ tekst: String?) -> Date? {
        guard let tekst, isDatum(tekst) else { return nil }
        let d = tekst.split(separator: "-").compactMap { Int($0) }
        return utc.date(from: DateComponents(year: d[0], month: d[1], day: d[2], hour: 12))
    }
    /// Het aantal dagen tussen twee datums (JJJJ-MM-DD); nil als een van beide geen datum is.
    static func dagenTussen(_ van: String?, _ tot: String?) -> Int? {
        guard let a = alsDag(van), let b = alsDag(tot) else { return nil }
        return Int((b.timeIntervalSince(a) / dagSeconden).rounded())
    }
    private static func dagVoor(_ dag: String, _ n: Int = 1) -> String? {
        guard let d = alsDag(dag) else { return nil }
        let c = utc.dateComponents([.year, .month, .day], from: d.addingTimeInterval(-Double(n) * dagSeconden))
        return String(format: "%04d-%02d-%02d", c.year ?? 0, c.month ?? 0, c.day ?? 0)
    }
    private static func datums(_ rijen: [JSON]) -> [String] { rijen.compactMap { $0["log_date"].tekst }.filter { isDatum($0) } }

    /// Hoeveel dagen na elkaar er een check-in is, tot en met vandaag. Zonder check-in vandaag: 0.
    static func reeksDagen(_ daily: [JSON], vandaag: String) -> Int {
        guard isDatum(vandaag) else { return 0 }
        let dagen = Set(datums(daily))
        var n = 0
        while let dag = dagVoor(vandaag, n), dagen.contains(dag) { n += 1 }
        return n
    }
    /// Hoeveel dagen het geleden is dat er iets gelogd werd (dagboek, training of voeding). nil als er nog nooit iets was.
    static func dagenSindsLog(_ overzicht: MDKtjeOverzicht, vandaag: String) -> Int? {
        let alle = (datums(overzicht.daily) + datums(overzicht.workouts) + datums(overzicht.nutrition)).filter { $0 <= vandaag }.sorted()
        guard let laatste = alle.last else { return nil }
        return dagenTussen(laatste, vandaag)
    }
    /// Het eiwit van vandaag haalt het doel. Alleen eiwit: meer kcal dan het doel is geen reden om te vieren.
    static func eiwitGehaald(_ overzicht: MDKtjeOverzicht, vandaag: String) -> Bool {
        let data = overzicht.targets["data"]
        let ruw = data["target_eiwit_g"].isNull ? data["target_eiwit"] : data["target_eiwit_g"]
        guard let doel = ruw.getal, doel.isFinite, doel > 0 else { return false }
        let gegeten = overzicht.nutrition.filter { $0["log_date"].tekst == vandaag }.reduce(0.0) { som, rij in
            som + rij["data"]["items"].lijst.reduce(0.0) { $0 + (($1["eiwit"].getal).flatMap { $0.isFinite ? $0 : nil } ?? 0) }
        }
        return gegeten >= doel
    }
    /// De recentste gedeelde feedback, als die hoogstens een week oud is.
    static func nieuweFeedback(_ overzicht: MDKtjeOverzicht, vandaag: String) -> String? {
        guard let rij = overzicht.feedback.first(where: { $0["status"].tekst == "published" }) else { return nil }
        guard let oud = dagenTussen(rij["log_date"].tekst, vandaag), oud >= 0, oud <= 7 else { return nil }
        return rij["id"].idTekst ?? rij["log_date"].tekst
    }
    /// Wat hij vandaag al deed. Een andere dag of iets onleesbaars telt als leeg (de laatst getoonde feedback blijft).
    static func leesGezien(_ tekst: String?, vandaag: String) -> Gezien {
        let leeg = Gezien(dag: vandaag)
        guard let tekst, let g = try? JSONDecoder().decode(JSON.self, from: Data(tekst.utf8)), g.object != nil else { return leeg }
        let feedback = g["feedback"].tekst.map { String($0.prefix(80)) }
        if g["dag"].tekst != vandaag { return Gezien(dag: vandaag, namen: [], feedback: feedback) }
        return Gezien(dag: vandaag, namen: Array(g["namen"].lijst.compactMap(\.tekst).prefix(20)), feedback: feedback)
    }

    /// De keuze. `records` is het aantal nieuwe records van de workout die net bewaard is; `gezien` is de bewaarde
    /// tekst van dit toestel (of nil). Zuiver: leest en schrijft niets.
    static func kies(uur: Int, vandaag: String, overzicht: MDKtjeOverzicht?, naWorkout: Bool = false, records: Int = 0, gezien: String? = nil) -> Keuze {
        let deel = dagdeel(uur)
        let basis: MDKtjeStand = deel == "ochtend" ? .ochtend : deel == "laat" ? .laat : .rust
        let g = leesGezien(gezien, vandaag: vandaag)
        if naWorkout { return Keuze(basis: basis, eenmalig: records > 0 ? .record : .workout, gezien: g) }
        let o = overzicht ?? MDKtjeOverzicht()
        let feedback = nieuweFeedback(o, vandaag: vandaag), weg = dagenSindsLog(o, vandaag: vandaag)
        let gisteren = isDatum(vandaag) ? dagVoor(vandaag) : nil
        func opDag(_ rijen: [JSON]) -> Bool { datums(rijen).contains(vandaag) }
        let feest = MDKtjeFeestdagen.op(vandaag)
        let kandidaten: [(String, Bool)] = [
            ("feestdag", feest != nil),
            ("feedback", feedback != nil && feedback != g.feedback),
            ("terug", (weg ?? 0) >= 7),
            ("reeks", reeksDagen(o.daily, vandaag: vandaag) >= 3),
            ("doel", eiwitGehaald(o, vandaag: vandaag)),
            ("checkin", opDag(o.daily)),
            ("voeding", opDag(o.nutrition)),
            ("rustdag", !opDag(o.workouts) && gisteren.map { datums(o.workouts).contains($0) } == true),
            ("avond", deel == "avond"),
        ]
        guard let keuze = kandidaten.first(where: { $0.1 && ($0.0 == "feedback" || !g.namen.contains($0.0)) })?.0 else { return Keuze(basis: basis, eenmalig: nil, gezien: g) }
        // Op een feestdag speelt de animatie van die dag; in `gezien` staat gewoon "feestdag".
        let eenmalig = keuze == "feestdag" ? feest?.stand : MDKtjeStand(rawValue: keuze)
        return Keuze(basis: basis, eenmalig: eenmalig,
                     gezien: Gezien(dag: vandaag, namen: keuze == "feedback" ? g.namen : g.namen + [keuze], feedback: keuze == "feedback" ? feedback : g.feedback))
    }

    /// De dag van vandaag zoals de web-app die rekent (`today()`: de dag in Brussel).
    static func vandaag(_ nu: Date = Date()) -> String {
        var k = Calendar(identifier: .gregorian)
        k.timeZone = TimeZone(identifier: "Europe/Brussels") ?? .current
        let c = k.dateComponents([.year, .month, .day], from: nu)
        return String(format: "%04d-%02d-%02d", c.year ?? 0, c.month ?? 0, c.day ?? 0)
    }

    /// De keuze voor een gebruiker op dit toestel: leest wat hij vandaag al deed en bewaart de nieuwe stand als er
    /// een animatie speelt, zodat hij niet bij elk bezoek hetzelfde doet (zoals today.js met localStorage).
    static func kies(voor gebruiker: String, overzicht: MDKtjeOverzicht?, naWorkout: Bool = false, records: Int = 0, nu: Date = Date(), opslag: UserDefaults = .standard) -> Keuze {
        let sleutel = gezienSleutel + gebruiker
        let keuze = kies(uur: Calendar.current.component(.hour, from: nu), vandaag: vandaag(nu), overzicht: overzicht, naWorkout: naWorkout, records: records, gezien: opslag.string(forKey: sleutel))
        if keuze.eenmalig != nil, let data = try? JSONEncoder().encode(keuze.gezien), let tekst = String(data: data, encoding: .utf8) { opslag.set(tekst, forKey: sleutel) }
        return keuze
    }
}
