// De rekenregels van Training sinds versie 1.1 (22/12/2026), zonder scherm en zonder netwerk:
//   - het doel van een oefening in één zin ("3 sets van 6 tot 8, met 85 kg");
//   - een set waar een vak van ontbreekt: die verdwijnt nooit stil, de app vraagt ernaar;
//   - een oefening die in een schema enkel een getypte naam heeft, op die naam herkennen;
//   - het schema dat wijzigt terwijl een training loopt: de sets blijven bij hun oefening;
//   - "vorige keer", "zelfde invullen", de volgende training en wanneer je een training laatst deed.
// De oudere regels (historiek, records, wat er bewaard wordt) staan in WorkoutModel.swift.
import Foundation

// MARK: - Het doel

/// Wat er in `reps_target` van een schema staat: "8-10", "10", "30 sec" of vrije tekst.
enum TrainingDoel: Equatable {
    case geen
    case aantal(van: Double, tot: Double?)
    case seconden(van: Double, tot: Double?)
    case tekst(String)

    private static let bereik = #/^(\d+(?:[.,]\d+)?)\s*(?:-|\u{2010}|\u{2011}|\u{2012}|\u{2013}|\u{2014}|tot|to|t/m|à|a)\s*(\d+(?:[.,]\d+)?)$/#.ignoresCase()
    private static let secondeVorm = #/^(.*\d)\s*(?:s|sec\.?|secs|seconden|seconde|seconds?|["\u{2033}])$/#.ignoresCase()

    init(_ ruw: String?) {
        let schoon = (ruw ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        guard !schoon.isEmpty else { self = .geen; return }
        let seconden = schoon.wholeMatch(of: Self.secondeVorm), kern = seconden.map { String($0.1).trimmingCharacters(in: .whitespaces) } ?? schoon
        let van: Double, tot: Double?
        if let deel = kern.wholeMatch(of: Self.bereik), let a = Getal.lees(String(deel.1)), let b = Getal.lees(String(deel.2)) { van = a; tot = b }
        else if kern.wholeMatch(of: #/\d+(?:[.,]\d+)?/#) != nil, let a = Getal.lees(kern) { van = a; tot = nil }
        else { self = .tekst(schoon); return }
        self = seconden == nil ? .aantal(van: van, tot: tot) : .seconden(van: van, tot: tot)
    }

    /// Het getal dat in het vak komt als je het doel overneemt: van "8-10" de 8, van "10 per kant" de 10.
    var eerste: Double? {
        switch self {
        case .aantal(let van, _), .seconden(let van, _): return van
        case .tekst(let vrij): return vrij.firstMatch(of: #/\d+(?:[.,]\d+)?/#).flatMap { Getal.lees(String($0.0)) }
        case .geen: return nil
        }
    }
}

extension TrainingTekst {
    /// "3 sets van 6 tot 8, met 85 kg". Zonder gewicht valt het laatste stuk weg; vrije tekst staat letterlijk achter
    /// het aantal sets ("3 sets, zoveel als je kan"). Cardio houdt zijn eigen vorm ("20 min", "4 × 5 min"), en is leeg
    /// zonder doel. Dezelfde zinnen als doelZin in set-regels.js op web.
    static func doelzin(sets: Int, doel: String?, kg: Double?, cardio: Bool) -> String {
        if cardio { return (doel ?? "").trimmingCharacters(in: .whitespaces).isEmpty ? "" : cardioDoel(sets, doel) }
        func getal(_ van: Double, _ tot: Double?) -> String { tot.map { t("{van} tot {tot}", ["van": nl(van), "tot": nl($0)]) } ?? nl(van) }
        func van(_ aantal: String) -> String { meervoud(sets, "1 set van {doel}", "{n} sets van {doel}", ["doel": aantal]) }
        let zin: String
        switch TrainingDoel(doel) {
        case .geen: zin = meervoud(sets, "1 set", "{n} sets")
        case .aantal(let een, let tot): zin = van(getal(een, tot))
        case .seconden(let een, let tot): zin = van(t("{aantal} seconden", ["aantal": getal(een, tot)]))
        case .tekst(let vrij): zin = meervoud(sets, "1 set, {doel}", "{n} sets, {doel}", ["doel": vrij])
        }
        guard let kg, kg > 0 else { return zin }
        return t("{zin}, met {kg} kg", ["zin": zin, "kg": nl(kg)])
    }

    /// Een lange tip in het kort: de eerste twee zinnen (Max, 23/12/2026). Nil als er niets te verbergen valt.
    static func kortTip(_ tip: String) -> String? {
        let tekst = tip.trimmingCharacters(in: .whitespacesAndNewlines)
        guard tekst.count > 80 else { return nil }
        var hier = tekst.startIndex, zinnen = 0
        // Een zin eindigt op een nieuwe regel, of op een punt met daarna een hoofdletter ("12,5 kg" en "bv. 10" dus niet).
        while let einde = tekst.range(of: #"[.!?]\s+(?=\p{Lu})|\n+"#, options: .regularExpression, range: hier..<tekst.endIndex) {
            zinnen += 1
            if zinnen == 2 {
                let nieuweRegel = tekst[einde.lowerBound].isNewline
                return String(tekst[..<(nieuweRegel ? einde.lowerBound : tekst.index(after: einde.lowerBound))])
            }
            hier = einde.upperBound
        }
        return nil
    }

    static func doelzin(_ slot: Slot) -> String { doelzin(sets: slot.sets, doel: slot.repsDoel, kg: slot.kgDoel, cardio: slot.cardio) }

    /// "22 december"; in een ander jaar "22 december 2025".
    static func datum(_ iso: String) -> String {
        guard let dag = Opmaak.dag(String(iso.prefix(10))) else { return iso }
        let f = DateFormatter()
        f.locale = Taal.nu.locale; f.timeZone = TimeZone(identifier: "Europe/Brussels")
        f.dateFormat = iso.prefix(4) == Opmaak.iso(Date()).prefix(4) ? "d MMMM" : "d MMMM yyyy"
        return f.string(from: dag)
    }

    /// Midden in een zin: "vandaag", "gisteren" of "22 december".
    static func datumInZin(_ iso: String, nu: Date = Date()) -> String {
        if iso == Opmaak.iso(nu) { return t("vandaag") }
        if iso == Opmaak.iso(gisteren(nu)) { return t("gisteren") }
        return datum(iso)
    }

    static func gisteren(_ nu: Date = Date()) -> Date {
        var kalender = Calendar(identifier: .gregorian)
        kalender.timeZone = TimeZone(identifier: "Europe/Brussels") ?? .current
        return kalender.date(byAdding: .day, value: -1, to: nu) ?? nu.addingTimeInterval(-86_400)
    }

    /// Eén set uit het logboek: "87,5 kg × 7", "15 herhalingen" zonder gewicht, "25 min · 4,2 km" bij cardio.
    static func setKort(_ set: JSON) -> String {
        if isCardio(set) { return cardio(set) }
        let kg = set["weight_kg"].getal ?? 0, reps = set["reps"].getal ?? 0
        return kg > 0 ? t("{kg} kg × {n}", ["kg": nl(kg), "n": nl(reps)]) : herhalingen(reps)
    }

    /// "Hoe zwaar: 8, 8, 9", als de klant dat toen invulde.
    static func zwaarte(_ sets: [JSON]) -> String? {
        let cijfers = sets.compactMap { $0["rpe"].getal }.map(nl)
        guard !cijfers.isEmpty else { return nil }
        return t("Hoe zwaar: {n}", ["n": Set(cijfers).count == 1 ? cijfers[0] : cijfers.joined(separator: ", ")])
    }

    /// De spieren van een oefening, de belangrijkste eerst: "Borst, triceps, schouders".
    static func spieren(_ o: Oefening) -> String? {
        var namen = ((o.spieren ?? []) + (o.hulpspieren ?? [])).compactMap { TrainingSpieren.namen[$0].map { t($0) } }
        if namen.isEmpty, let groep = o.spiergroep, !groep.isEmpty, groep != "overig" { namen = [t(hoofdletter(groep))] }
        return namen.isEmpty ? nil : hoofdletter(namen.map { $0.lowercased() }.joined(separator: ", "))
    }

    private static func focus(_ training: Workout) -> String { (training.focus ?? "").trimmingCharacters(in: .whitespacesAndNewlines) }
    private static func minuten(_ training: Workout) -> String? { training.minuten.map { $0.rounded() }.flatMap { $0 > 0 ? nl($0) : nil } }
    /// "Squat en drukken, ongeveer 60 minuten", onder de naam van de training. Weet de app geen van beide: niets.
    static func onderNaam(_ training: Workout) -> String? {
        let focus = focus(training)
        guard let minuten = minuten(training) else { return focus.isEmpty ? nil : focus }
        return focus.isEmpty ? t("Ongeveer {n} minuten", ["n": minuten]) : t("{focus}, ongeveer {n} minuten", ["focus": focus, "n": minuten])
    }
    /// "6 oefeningen, ongeveer 60 minuten", op de kaart van je volgende training.
    static func omvang(_ training: Workout) -> String {
        let oefeningen = meervoud(training.oefeningen.count, "1 oefening", "{n} oefeningen")
        return minuten(training).map { t("{oefeningen}, ongeveer {n} minuten", ["oefeningen": oefeningen, "n": $0]) } ?? oefeningen
    }
    /// "Heup en trekken, laatst op 19 december"; nog nooit gedaan: enkel de focus.
    static func laatst(_ training: Workout, _ logs: [TrainingLog], nu: Date = Date()) -> String? {
        let focus = focus(training), laatst = TrainingRegels.laatst(training, logs).map { dag -> String in
            if dag == Opmaak.iso(nu) { return t("laatst vandaag") }
            if dag == Opmaak.iso(gisteren(nu)) { return t("laatst gisteren") }
            return t("laatst op {dag}", ["dag": datum(dag)])
        }
        let regel = [focus.isEmpty ? nil : focus, laatst].compactMap { $0 }.joined(separator: ", ")
        return regel.isEmpty ? nil : hoofdletter(regel)
    }

    static func hoofdletter(_ tekst: String) -> String { tekst.prefix(1).uppercased() + tekst.dropFirst() }

    static func herhalingen(_ n: Double) -> String { t(n == 1 ? "1 herhaling" : "{n} herhalingen", ["n": nl(n)]) }

    /// De sets van één keer in één regel. Waren ze allemaal gelijk, dan staat het er één keer ("87,5 kg × 7"); bleef
    /// het gewicht gelijk, dan komen de herhalingen na elkaar ("87,5 kg × 7, 7, 6").
    static func setsKort(_ sets: [JSON]) -> String {
        var delen: [String] = [], vorig: Double?
        if Set(sets.map(setKort)).count == 1, let een = sets.first { return setKort(een) }
        for set in sets {
            let kg = isCardio(set) ? nil : (set["weight_kg"].getal ?? 0)
            if let kg, kg > 0, kg == vorig { delen[delen.count - 1] += ", " + nl(set["reps"].getal ?? 0) } else { delen.append(setKort(set)) }
            vorig = kg
        }
        return delen.joined(separator: " / ")
    }
}

extension TrainingTekst {
    /// De titel van het blad bij het afronden: "Set 1 heeft nog geen gewicht".
    static func vraagTitel(_ half: HalveSet) -> String {
        switch half.mist {
        case .kg: return t("Set {n} heeft nog geen gewicht", ["n": half.i + 1])
        case .reps: return t("Set {n} heeft nog geen herhalingen", ["n": half.i + 1])
        case .minuten: return t("Set {n} heeft nog geen minuten", ["n": half.i + 1])
        }
    }

    /// De regel eronder: welke oefening, en wat er wel al staat. "Push-up, 15 herhalingen. Enkel je eigen gewicht? Vul
    /// 0 in." De vraag staat er enkel bij een oefening die je met je eigen gewicht kan doen.
    static func vraagRegel(_ half: HalveSet, _ set: SetInvoer, _ slot: Slot, eigenGewicht: Bool) -> String {
        func getal(_ tekst: String) -> String { Getal.lees(tekst).map { nl($0) } ?? tekst }
        switch half.mist {
        case .kg:
            let zin = t(Getal.lees(set.reps) == 1 ? "{naam}, {aantal} herhaling." : "{naam}, {aantal} herhalingen.", ["naam": slot.naam, "aantal": getal(set.reps)])
            return eigenGewicht ? zin + " " + t("Enkel je eigen gewicht? Vul 0 in.") : zin
        case .reps: return t("{naam}, {kg} kg.", ["naam": slot.naam, "kg": getal(set.kg)])
        case .minuten: return t("{naam}, {km} km.", ["naam": slot.naam, "km": getal(set.km)])
        }
    }
}

// MARK: - Een set waar iets aan ontbreekt

/// Een set met een vak te weinig: de app vraagt ernaar bij het afronden.
struct HalveSet: Identifiable, Equatable {
    enum Mist: Equatable { case kg, reps, minuten }
    let sleutel: String
    let i: Int
    let mist: Mist
    var id: String { "\(sleutel)#\(i)" }
}

extension SetInvoer {
    /// Wat er nog ontbreekt aan een begonnen set, of niets.
    func mist(cardio: Bool) -> HalveSet.Mist? {
        if cardio { return vol(\.km) && !vol(\.min) ? .minuten : nil }
        if vol(\.reps) && !vol(\.kg) { return .kg }
        return vol(\.kg) && !vol(\.reps) ? .reps : nil
    }
}

extension TrainingRegels {
    /// Elke set die begonnen is maar niet af, in de volgorde van de training.
    static func halve(_ slots: [Slot], _ concept: Concept) -> [HalveSet] {
        slots.flatMap { slot in
            (concept.sets[slot.sleutel] ?? []).enumerated().compactMap { i, set in set.mist(cardio: slot.cardio).map { HalveSet(sleutel: slot.sleutel, i: i, mist: $0) } }
        }
    }

    /// Klopt wat er getypt is? Nil als het goed is, anders wat de klant moet doen.
    static func fout(_ tekst: String, _ soort: HalveSet.Mist) -> String? {
        let n = Getal.lees(tekst)
        switch soort {
        case .kg: if let n, (0...1500).contains(n) { return nil }; return t("Typ het gewicht in kg, bijvoorbeeld 42,5.")
        case .reps: if let n, (1...1000).contains(n), n == n.rounded() { return nil }; return t("Typ de herhalingen als een heel getal, bijvoorbeeld 10.")
        case .minuten: if let n, (0.1...1440).contains(n) { return nil }; return t("Typ het aantal minuten, bijvoorbeeld 20.")
        }
    }

    // MARK: - Een oefening op naam

    /// Elke naam met de oefening die hem draagt. De Nederlandse namen gaan voor, de Engelse vullen aan; dragen er twee
    /// dezelfde naam, dan telt de eerste uit de lijst.
    static func opNaam(_ lijst: [Oefening]) -> [String: String] {
        var uit: [String: String] = [:]
        for veld in [\Oefening.name_nl as PartialKeyPath<Oefening>, \Oefening.name_en] {
            for o in lijst {
                let naam = OefeningExtra.norm(o[keyPath: veld] as? String)
                if !naam.isEmpty, uit[naam] == nil { uit[naam] = o.id }
            }
        }
        return uit
    }

    /// De oefening op een plaats in een schema: op haar id; anders op de getypte naam, eerst via de lijst met
    /// schrijfwijzen, dan exact op de naam. Kent de app ze niet, dan blijft het de naam uit het schema (`bekend` = nee).
    /// `getypt` is die naam als ze eraan herkend is: vroegere sets dragen hem nog. Zolang er geen oefenlijst is, weet
    /// de app niet of een id gekend is, en geldt het zoals het er staat. Het schema zelf verandert nooit.
    static func inSchema(_ o: JSON, lijst: [String: Oefening], opNaam: [String: String], extra: OefeningExtra) -> (oefening: Oefening, bekend: Bool, getypt: String?) {
        let id = (o["exercise_id"].idTekst ?? "").trimmingCharacters(in: .whitespaces)
        if let gekend = lijst[id] { return (gekend, true, nil) }
        let naam = [o["exercise_name"].tekst ?? "", id].map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }.first { !$0.isEmpty } ?? ""
        let getypt = OefeningExtra.norm(naam)
        if let gevonden = extra.namen[getypt].flatMap({ lijst[$0] }) ?? opNaam[getypt].flatMap({ lijst[$0] }) { return (gevonden, true, naam) }
        return (Oefening(id: id, naam: naam, spiergroep: o["spiergroep"].tekst, equipment: o["equipment"].tekst), lijst.isEmpty && !id.isEmpty, nil)
    }

    /// Hoort deze set uit het logboek bij de oefening op die plaats? Een bekende oefening telt op haar id, en ook op de
    /// naam die vroeger in het schema getypt stond. Een onbekende telt enkel op exact dezelfde naam: anders toont
    /// "vorige keer" de kilo's van een andere oefening zonder id.
    static func hoortBij(_ set: JSON, _ slot: Slot) -> Bool {
        let naam = OefeningExtra.norm(set["exercise_name"].tekst)
        guard slot.bekend else { return !naam.isEmpty && naam == OefeningExtra.norm(slot.naam) }
        if set["exercise_id"].idTekst == slot.oefeningId { return true }
        return slot.getypt.map { !naam.isEmpty && naam == OefeningExtra.norm($0) } ?? false
    }

    // MARK: - Zelfde als vorige keer

    /// Vult enkel de lege vakken, set per set uit de vorige keer. Waren er toen minder sets, dan telt de laatste verder.
    /// "Hoe zwaar" blijft leeg: dat voel je pas vandaag.
    static func zelfde(_ sets: [SetInvoer], als vorige: [JSON], cardio: Bool) -> [SetInvoer] {
        guard let laatste = vorige.last else { return sets }
        return sets.enumerated().map { i, set in
            var uit = set
            let toen = vorige.indices.contains(i) ? vorige[i] : laatste
            func neem(_ veld: WritableKeyPath<SetInvoer, String>, _ sleutel: String) {
                if !uit.vol(veld), let waarde = toen[sleutel].getal { uit[keyPath: veld] = Getal.veld(waarde) }
            }
            // Nul kilometer is geen afstand.
            if cardio { neem(\.min, "duration_min"); if afstand(toen) != nil { neem(\.km, "distance_km") } } else { neem(\.reps, "reps"); neem(\.kg, "weight_kg") }
            return uit
        }
    }

    static func afstand(_ set: JSON?) -> Double? { set?["distance_km"].getal.flatMap { $0 > 0 ? $0 : nil } }

    // MARK: - Welke training is de volgende

    /// De training na de laatst gelogde van dit programma, in de volgorde van het schema; zonder log de eerste (zelfde
    /// regel als `volgendeWorkout` op web). `logs` staan nieuwste eerst.
    static func volgende(_ programma: Programma, _ logs: [TrainingLog]) -> Workout? {
        let trainingen = programma.workouts
        guard let laatste = logs.first(where: { log in log.programId == programma.id && trainingen.contains { $0.workoutId == log.workoutId } }),
              let i = trainingen.firstIndex(where: { $0.workoutId == laatste.workoutId }) else { return trainingen.first }
        return trainingen[(i + 1) % trainingen.count]
    }

    /// De dag waarop de klant deze training laatst deed.
    static func laatst(_ training: Workout, _ logs: [TrainingLog]) -> String? {
        logs.filter { $0.programId == training.programId && $0.workoutId == training.workoutId }.map(\.datum).max()
    }
}

// MARK: - Het schema wijzigt terwijl een training loopt

extension Concept.Plaats {
    init(_ oefening: JSON) {
        self.init(id: (oefening["exercise_id"].idTekst ?? "").trimmingCharacters(in: .whitespaces), naam: (oefening["exercise_name"].tekst ?? "").trimmingCharacters(in: .whitespacesAndNewlines))
    }
    /// Zoals een oefening in een schema staat.
    var alsOefening: JSON { ["exercise_id": .tekst(id), "exercise_name": .tekst(naam), "sets": .getal(Double(sets ?? 1))] }
}

extension Concept {
    /// De oefeningen zoals de klant ze ziet: die van het schema, en daaronder wat de coach er intussen uithaalde maar de klant al
    /// deed. Hun plaats is de sleutel van hun sets.
    func oefeningen(_ workout: Workout) -> [JSON] { workout.oefeningen + (plaatsen ?? []).filter { $0.sets != nil }.map(\.alsOefening) }

    /// Legt de training naast het schema van nu. De sets, de notitie en de wissel hangen aan een plaats ("0", "1"). Zette de coach
    /// er een oefening voor, wisselde hij er twee van plaats of haalde hij er een weg, dan verhuist alles wat bij een oefening hoort
    /// met haar mee. Haalde hij een oefening weg waar de klant al sets van deed, dan blijft ze onderaan staan met die sets: wat
    /// gedaan is, verdwijnt nooit. Zelfde regels als `volgSchema` op web (training-staat.js) en `volg` op Android.
    /// `opLijst` geeft het id van de oefening die de app erin herkent, ook op een getypte naam.
    func volg(_ workout: Workout, opLijst: (JSON) -> String = { _ in "" }) -> Concept {
        let nu = workout.oefeningen.map { Plaats($0) }
        var uit = self
        // Van voor de app de plaatsen bijhield: dan geldt het schema zoals het nu is.
        guard let toen = plaatsen else { uit.plaatsen = nu; return uit }
        guard toen.filter({ $0.sets == nil }) != nu else { return self }

        // Waar staat elke oefening nu? Staat dezelfde er twee keer in, dan in dezelfde volgorde.
        var naar = [Int?](repeating: nil, count: toen.count), vrij = Array(nu.indices)
        func koppel(_ van: (Int) -> String, _ kenmerk: (Plaats) -> String) {
            for i in toen.indices where naar[i] == nil {
                let wie = van(i)
                if !wie.isEmpty, let v = vrij.firstIndex(where: { kenmerk(nu[$0]) == wie }) { naar[i] = vrij.remove(at: v) }
            }
        }
        // Eerst op haar id, dan op de oefening die de lijst erbij kent (vroeger getypt, nu uit de lijst gekozen), dan op haar naam.
        koppel({ toen[$0].id }, { $0.id })
        koppel({ opLijst(toen[$0].alsOefening) }, { opLijst($0.alsOefening) })
        koppel({ OefeningExtra.norm(toen[$0].naam) }, { OefeningExtra.norm($0.naam) })
        // En dan op de wissel: de coach zette in het schema waar de klant zelf al naar wisselde.
        koppel({ wissels?[String($0)]?.id ?? "" }, { $0.id })

        var plaatsen = nu, wisselsNu: [String: Wissel] = [:]
        uit.sets = sets.filter { Int($0.key) == nil }; uit.notities = notities.filter { Int($0.key) == nil }
        for (i, plek) in toen.enumerated() {
            let oud = String(i), nieuw: String
            var eigen = sets[oud]
            if let plaats = naar[i] { nieuw = String(plaats) }
            else if let gedaan = eigen, let laatste = gedaan.lastIndex(where: \.begonnen) {
                // De lege sets op het einde vragen niets meer: de coach haalde de oefening weg.
                eigen = Array(gedaan[...laatste]); nieuw = String(plaatsen.count)
                plaatsen.append(Plaats(id: plek.id, naam: plek.naam, sets: laatste + 1))
            } else { continue }
            uit.sets[nieuw] = eigen; uit.notities[nieuw] = notities[oud]; wisselsNu[nieuw] = wissels?[oud]
        }
        uit.plaatsen = plaatsen; uit.wissels = wisselsNu
        return uit
    }
}

/// Eén gelogde training, enkel wat nodig is om de volgende te kiezen.
struct TrainingLog: Codable, Equatable {
    let datum: String
    let programId: String
    let workoutId: String
}
