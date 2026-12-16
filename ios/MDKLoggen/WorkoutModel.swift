// Training: de programma's van de klant, de oefenlijst en een training die bezig is.
// Zelfde afspraken als de web-app (assets/features/client/pagina-workout.js):
//   - een training staat tijdens het trainen alleen op het toestel; pas bij "Afronden" gaat ze naar de server;
//   - na het afronden bewaart dezelfde knop de wijzigingen in dezelfde rij (sets die er nog bij kwamen);
//   - alleen ingevulde sets worden bewaard; "vorige keer" is de laatste training waarin de oefening voorkomt;
//   - een gewisselde oefening geldt alleen voor vandaag: het schema van de coach blijft ongewijzigd en elke set
//     draagt `[Gewisseld van: ...]` in de notitie en de oorspronkelijke oefening in `original_exercise_*`.
import Foundation

struct Oefening: Decodable, Identifiable, Hashable {
    let id: String
    let name_nl: String
    var name_en: String? = nil
    var spiergroep: String? = nil
    var secundair: [String]? = nil
    var equipment: String? = nil
    var cardio: Bool? = nil
    /// De naam van de tekening of animatie (data/exercise-anim/<art>.json, anders data/exercise-art/<art>.json).
    var art: String? = nil
    var spieren: [String]? = nil
    var hulpspieren: [String]? = nil
    var image_note: String? = nil
    var source: String? = nil
    var needs_media: Bool? = nil

    var isCardio: Bool { cardio ?? false }

    /// Een eigen oefening van de coach (tabel custom_exercises, kolom data).
    init?(eigen data: JSON) {
        guard let id = data["id"].idTekst, !id.isEmpty, let naam = data["name_nl"].tekst else { return nil }
        self.id = id
        self.name_nl = naam
        name_en = data["name_en"].tekst
        spiergroep = data["spiergroep"].tekst
        secundair = data["secundair"].lijst.compactMap(\.tekst)
        equipment = data["equipment"].tekst
        cardio = data["cardio"].bool
        art = data["art"].tekst
        spieren = data.heeft("spieren") ? data["spieren"].lijst.compactMap(\.tekst) : nil
        hulpspieren = data["hulpspieren"].lijst.compactMap(\.tekst)
        image_note = data["image_note"].tekst
        needs_media = data["needs_media"].bool
    }

    /// Een oefening die niet in de lijst staat: de naam uit het schema volstaat.
    init(id: String, naam: String, spiergroep: String? = nil, equipment: String? = nil, cardio: Bool = false) {
        self.id = id
        self.name_nl = naam
        self.spiergroep = spiergroep ?? "overig"
        self.equipment = equipment
        self.cardio = cardio
    }
}

/// De oefenlijst van de web-app plus de eigen oefeningen van de coach. Eén keer ophalen per start van de app.
@MainActor
enum Oefenlijst {
    private static var bewaard: [String: Oefening]?
    private static var gesorteerd: [Oefening]?

    static func haal(_ sessie: Sessie) async -> [String: Oefening] {
        if let bewaard { return bewaard }
        struct Bestand: Decodable { let exercises: [Oefening] }
        var uit: [String: Oefening] = [:]
        if let data = await Statisch.haal("data/exercises.json", wacht: 30), let bestand = try? JSONDecoder().decode(Bestand.self, from: data) {
            for o in bestand.exercises { uit[o.id] = o }
        }
        // Lukt het lezen van de eigen oefeningen niet, dan volstaat de vaste lijst.
        if let eigen = try? await Rest(sessie: sessie).lees("custom_exercises", ["select": "id,data", "limit": "1000"]) {
            for rij in eigen { if let o = Oefening(eigen: rij["data"]) { uit[o.id] = o } }
        }
        if !uit.isEmpty { bewaard = uit; gesorteerd = nil }
        return uit
    }

    /// De lijst om uit te kiezen (wisselen, toevoegen): per spiergroep, dan op naam, zoals de web-app.
    static func kiesbaar(_ lijst: [String: Oefening]) -> [Oefening] {
        if let gesorteerd, bewaard != nil { return gesorteerd }
        let uit = lijst.values.filter { $0.needs_media != true }.sorted {
            let a = $0.spiergroep ?? "", b = $1.spiergroep ?? ""
            return a != b ? a < b : $0.name_nl.localizedCompare($1.name_nl) == .orderedAscending
        }
        if bewaard != nil { gesorteerd = uit }
        return uit
    }
}

struct Programma: Identifiable, Hashable {
    let data: JSON
    var id: String { data["program_id"].tekst ?? "?" }
    var naam: String { data["program_name"].tekst ?? "Programma" }
    var status: String { (data["status"].tekst ?? "").lowercased() }
    var uitleg: String? { data["description"].tekst }
    var workouts: [Workout] { data["workouts"].lijst.map { Workout(programId: id, data: $0) } }
    static func == (a: Programma, b: Programma) -> Bool { a.data == b.data }
    func hash(into hasher: inout Hasher) { hasher.combine(id) }
}

struct Workout: Identifiable, Hashable {
    let programId: String
    let data: JSON
    var id: String { programId + "/" + workoutId }
    var workoutId: String { data["workout_id"].tekst ?? "?" }
    var naam: String { data["workout_name"].tekst ?? workoutId }
    var focus: String? { data["workout_focus"].tekst }
    var minuten: Double? { data["duration_min"].getal }
    var rpe: String? { data["rpe_range"].tekst ?? data["rpe_range"].getal.map { TrainingTekst.js($0) } }
    var oefeningen: [JSON] { data["exercises"].lijst }
    static func == (a: Workout, b: Workout) -> Bool { a.id == b.id && a.data == b.data }
    func hash(into hasher: inout Hasher) { hasher.combine(id) }
}

/// Eén oefening in de training: uit het schema (eventueel gewisseld voor vandaag), of door de klant zelf toegevoegd.
struct Slot: Identifiable {
    let sleutel: String
    /// De oefening die de klant vandaag doet: na een wissel de gekozen vervanger.
    let oefening: Oefening
    /// Alleen na een wissel: de oefening uit het schema.
    let origineelId: String?
    let origineelNaam: String?
    let sets: Int
    let repsDoel: String?
    let kgDoel: Double?
    let rust: Int?
    let rpeDoel: Double?
    let uitleg: String?
    let extra: Bool
    var id: String { sleutel }
    var oefeningId: String { oefening.id }
    var naam: String { oefening.name_nl }
    var cardio: Bool { oefening.isCardio }
    var gewisseld: Bool { origineelId != nil }
}

struct SetInvoer: Codable, Equatable {
    var reps = "", kg = "", rpe = "", min = "", km = ""
    var klaar = false
    /// Een set telt zodra herhalingen én gewicht ingevuld zijn (lichaamsgewicht = 0 kg); cardio zodra de minuten er staan.
    func ingevuld(cardio: Bool) -> Bool {
        func vol(_ t: String) -> Bool { !t.trimmingCharacters(in: .whitespaces).isEmpty }
        return cardio ? vol(min) : vol(reps) && vol(kg)
    }
}

/// Wat er van een training op het toestel staat tot ze afgerond is, en daarna om wijzigingen te kunnen bewaren.
struct Concept: Codable {
    struct Extra: Codable, Equatable { let id: String; let naam: String; let cardio: Bool }
    struct Wissel: Codable, Equatable { let id: String; let naam: String; let cardio: Bool; let origineelId: String; let origineelNaam: String }
    var sets: [String: [SetInvoer]] = [:]
    var notities: [String: String] = [:]
    var extra: [Extra] = []
    /// Eén aanvraag-id per training: opnieuw proberen na een mislukte verbinding maakt geen dubbele rij.
    var aanvraag = UUID().uuidString.lowercased()
    var afgerondId: String?
    var opgeslagen: String?
    /// Per plaats in het schema de oefening die de klant er vandaag voor in de plaats doet.
    var wissels: [String: Wissel]?
}

/// De voorbeeldwaarden van een set: de overeenkomstige set van vorige keer, anders het doel uit het schema.
struct SetHint { var reps = "", kg = "", min = "", km = "" }

enum TrainingRegels {
    static func vorige(_ historie: [JSON], oefening: String, zonder: String?) -> (datum: String, sets: [JSON])? {
        for rij in historie where rij["id"].idTekst != zonder || zonder == nil {
            let sets = rij["data"]["sets"].lijst.filter { $0["exercise_id"].tekst == oefening }
            if !sets.isEmpty { return (rij["log_date"].tekst ?? "", sets) }
        }
        return nil
    }

    /// Alle sessies waarin de oefening voorkomt, nieuwste eerst: het historiekvenster. De eerste regel is "vorige keer".
    static func historiek(_ historie: [JSON], oefening: String, zonder: String?, hoogstens: Int = 20) -> [(datum: String, sets: [JSON])] {
        var uit: [(datum: String, sets: [JSON])] = []
        for rij in historie where rij["id"].idTekst != zonder || zonder == nil {
            let sets = rij["data"]["sets"].lijst.filter { $0["exercise_id"].tekst == oefening }
            if !sets.isEmpty { uit.append((rij["log_date"].tekst ?? "", sets)) }
            if uit.count >= hoogstens { break }
        }
        return uit
    }

    /// De zwaarste set uit die sessies. Bij gelijk gewicht de meeste herhalingen, dan de oudste datum.
    static func zwaarste(_ sessies: [(datum: String, sets: [JSON])]) -> (datum: String, kg: Double, reps: Double)? {
        var beste: (datum: String, kg: Double, reps: Double)?
        for sessie in sessies {
            for set in sessie.sets {
                guard let kg = set["weight_kg"].getal else { continue }
                let reps = set["reps"].getal ?? 0
                if let b = beste {
                    if kg > b.kg || (kg == b.kg && reps > b.reps) || (kg == b.kg && reps == b.reps && sessie.datum < b.datum) { beste = (sessie.datum, kg, reps) }
                } else { beste = (sessie.datum, kg, reps) }
            }
        }
        return beste
    }

    /// De controle van één getal, met de meldingen van de web-app (workout-validation.js).
    private static func getal(_ tekst: String, _ label: String, _ min: Double, _ max: Double, heel: Bool = false) throws -> Double {
        let schoon = tekst.trimmingCharacters(in: .whitespaces).replacingOccurrences(of: ",", with: ".")
        if schoon.isEmpty { throw AppFout("\(label): vul een waarde in.") }
        guard schoon.range(of: #"^\d+(\.\d+)?$"#, options: .regularExpression) != nil, let n = Double(schoon), n.isFinite else {
            throw AppFout("\(label): gebruik een geldig positief getal.")
        }
        if n < min || n > max || (heel && n != n.rounded()) {
            let a = TrainingTekst.js(min).replacingOccurrences(of: ".", with: ","), b = TrainingTekst.js(max).replacingOccurrences(of: ".", with: ",")
            throw AppFout(heel ? "\(label): gebruik een geheel getal tussen \(a) en \(b)." : "\(label): gebruik een getal tussen \(a) en \(b).")
        }
        return n
    }

    /// De sets zoals ze bewaard worden. Gooit een fout met de oefening en de set erbij als een waarde niet klopt.
    static func bouw(_ slots: [Slot], _ concept: Concept) throws -> [JSON] {
        var uit: [JSON] = []
        for slot in slots {
            let eigen = (concept.notities[slot.sleutel] ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            let wissel = slot.origineelNaam.map { "[Gewisseld van: \($0)]" } ?? ""
            let notitie: String
            if slot.extra { notitie = eigen.isEmpty ? "[Extra oefening]" : "[Extra oefening] \(eigen)" }
            else if !wissel.isEmpty && !eigen.isEmpty { notitie = "\(wissel) \(eigen)" }
            else { notitie = wissel.isEmpty ? eigen : wissel }
            for (i, set) in (concept.sets[slot.sleutel] ?? []).enumerated() where set.ingevuld(cardio: slot.cardio) {
                var regel: JSON = ["exercise_id": .tekst(slot.oefeningId), "exercise_name": .tekst(slot.naam), "set_num": .getal(Double(i + 1)),
                                   "notes": .tekst(notitie), "original_exercise_id": .tekst(slot.origineelId ?? ""), "original_exercise_name": .tekst(slot.origineelNaam ?? "")]
                do {
                    if slot.cardio {
                        regel["duration_min"] = .getal(try getal(set.min, "Minuten", 0.1, 1440))
                        if set.km.trimmingCharacters(in: .whitespaces).isEmpty { regel["distance_km"] = nil }
                        else {
                            // Nul kilometer is geen afstand.
                            let km = try getal(set.km, "Kilometers", 0, 1000)
                            regel["distance_km"] = km > 0 ? .getal(km) : .null
                        }
                    } else {
                        regel["reps"] = .getal(try getal(set.reps, "Herhalingen", 1, 1000, heel: true))
                        regel["weight_kg"] = .getal(try getal(set.kg, "Gewicht", 0, 1500))
                    }
                    if set.rpe.trimmingCharacters(in: .whitespaces).isEmpty { regel["rpe"] = nil }
                    else { regel["rpe"] = .getal(try getal(set.rpe, "RPE", 1, 10)) }
                } catch { throw AppFout("\(slot.naam), set \(i + 1): \(error.localizedDescription)") }
                uit.append(regel)
            }
        }
        return uit
    }

    static func vingerafdruk(_ sets: [JSON]) -> String {
        let encoder = JSONEncoder(); encoder.outputFormatting = .sortedKeys
        return (try? encoder.encode(sets)).flatMap { String(data: $0, encoding: .utf8) } ?? ""
    }
}

@MainActor
final class WorkoutsModel: ObservableObject {
    @Published var programmas: [Programma] = []
    @Published var geladen = false
    @Published var fout: String?
    /// Alleen een Kompas-lid ziet "Mijn workout-data" (zoals in de web-app).
    @Published var kompas = false
    /// Zonder verbinding: van wanneer de programma's op het scherm zijn (kopie op het toestel). Nil = vers.
    @Published var standVan: Date?

    func laad(_ sessie: Sessie) async {
        guard let wie = sessie.tokens?.userId else { return }
        let rest = Rest(sessie: sessie)
        do {
            // Elke versie van een programma is een nieuwe rij: de nieuwste per programma telt. Concepten blijven verborgen.
            // Zonder verbinding: de laatst geladen programma's (WachtrijKopie).
            let (rijen, stand) = try await WachtrijKopie.metKopie("programmas", voor: wie) { () async throws -> [JSON] in
                try await rest.lees("programs", ["select": "id,data,created_at", "user_id": "eq.\(wie)", "order": "created_at.desc,id.desc", "limit": "500"])
            }
            standVan = stand
            var gezien = Set<String>(), lijst: [Programma] = []
            for rij in rijen {
                let p = Programma(data: rij["data"])
                guard gezien.insert(p.id).inserted, ["actief", "afgerond", "vorig", "pauze"].contains(p.status) else { continue }
                lijst.append(p)
            }
            programmas = lijst
            fout = nil
        } catch let f as AppFout where f.status == 401 { return }
        catch { fout = error.localizedDescription }
        geladen = true
        // De Kompas-status: lukt het lezen niet, dan blijft het blok weg.
        if let stand = try? await rest.roep("kompas_access_state", ["p_user_id": .tekst(wie)]) { kompas = stand["enabled"].bool ?? false }
    }
}

@MainActor
final class TrainingModel: ObservableObject {
    enum Uitkomst { case nieuw(JSON), bijgewerkt }

    let workout: Workout
    let datum = Opmaak.iso(Date())
    @Published var slots: [Slot] = []
    @Published var concept = Concept() { didSet { bewaarConcept() } }
    @Published var historie: [JSON] = []
    @Published var historieFout: String?
    @Published var lijst: [String: Oefening] = [:]
    @Published var geladen = false
    @Published var bezig = false
    @Published var fout: String?
    @Published var melding: String?
    @Published var rustTot: Date?
    /// Zonder verbinding: van wanneer de historie is (kopie op het toestel). Nil = vers van de server.
    @Published var standVan: Date?
    private var sleutel = ""

    init(workout: Workout) { self.workout = workout }

    var afgerond: Bool { concept.afgerondId != nil }
    var aantalSets: Int { slots.reduce(0) { $0 + ingevuld($1) } }
    var totaalSets: Int { slots.reduce(0) { $0 + $1.sets } }
    var kiesbaar: [Oefening] { Oefenlijst.kiesbaar(lijst) }
    /// Staan er sets op het toestel die nog niet in de afgeronde training zitten?
    var heeftWijzigingen: Bool {
        guard afgerond else { return false }
        guard let nu = try? TrainingRegels.bouw(slots, concept) else { return true }
        return TrainingRegels.vingerafdruk(nu) != concept.opgeslagen
    }
    var allesVoltooid: Bool { !slots.isEmpty && slots.allSatisfy { klaar($0) } }

    func sets(_ slot: Slot) -> [SetInvoer] { concept.sets[slot.sleutel] ?? [] }
    func ingevuld(_ slot: Slot) -> Int { sets(slot).filter { $0.ingevuld(cardio: slot.cardio) }.count }
    func klaar(_ slot: Slot) -> Bool {
        let gelogd = sets(slot)
        return !gelogd.isEmpty && gelogd.count >= slot.sets && ingevuld(slot) == gelogd.count
    }
    /// "1 / 3": ingevulde sets tegenover het schema; bij een extra oefening tegenover wat de klant zelf klaarzette.
    func voortgang(_ slot: Slot) -> String { "\(ingevuld(slot)) / \(slot.extra ? max(1, sets(slot).count) : slot.sets)" }

    func laad(_ sessie: Sessie) async {
        guard let wie = sessie.tokens?.userId else { return }
        sleutel = "mdk2-wo-\(wie)-\(workout.programId)-\(workout.workoutId)-\(datum)"
        if let data = UserDefaults.standard.data(forKey: sleutel), let oud = try? JSONDecoder().decode(Concept.self, from: data) { concept = oud }
        async let l = Oefenlijst.haal(sessie)
        async let h = leesHistorie(sessie, wie)
        lijst = await l
        switch await h {
        case .success(let rijen): historie = rijen; historieFout = nil
        case .failure(let f): historieFout = "Vorige prestaties konden niet laden: \(f.localizedDescription)"
        }
        bouwSlots()
        geladen = true
    }

    /// De historie; zonder verbinding de laatst geladen (WachtrijKopie). `request_id` om een training te herkennen
    /// die de wachtrij intussen verstuurde.
    private func leesHistorie(_ sessie: Sessie, _ wie: String) async -> Result<[JSON], Error> {
        let dag = datum
        do {
            let (rijen, stand) = try await WachtrijKopie.metKopie("training-historie", voor: wie) { () async throws -> [JSON] in
                try await Rest(sessie: sessie).lees("workout_logs", ["select": "id,log_date,data,request_id", "user_id": "eq.\(wie)", "log_date": "lte.\(dag)", "order": "log_date.desc,id.desc", "limit": "1000"])
            }
            standVan = stand
            // De kopie kan van een andere dag zijn: alleen wat tot vandaag gelogd is.
            return .success(rijen.filter { ($0["log_date"].tekst ?? "") <= dag })
        }
        catch { return .failure(error) }
    }

    /// De wachtrij verstuurde een training: de historie opnieuw lezen. Was het deze training, dan is ze nu afgerond
    /// en bewaart dezelfde knop voortaan de wijzigingen in die rij.
    func herlaadHistorie(_ sessie: Sessie) async {
        guard let wie = sessie.tokens?.userId else { return }
        guard case .success(let rijen) = await leesHistorie(sessie, wie) else { return }
        historie = rijen; historieFout = nil
        if concept.afgerondId == nil, let rij = rijen.first(where: { $0["request_id"].tekst == concept.aanvraag }), let id = rij["id"].idTekst {
            var c = concept
            c.afgerondId = id; c.opgeslagen = TrainingRegels.vingerafdruk(rij["data"]["sets"].lijst)
            concept = c
            if melding == Wachtrij.wachtTekst("workout_logs") { melding = nil }
        }
    }

    private func bouwSlots() {
        var nieuw: [Slot] = workout.oefeningen.enumerated().map { i, o in
            let id = o["exercise_id"].tekst ?? "", sleutel = String(i)
            let schema = lijst[id] ?? Oefening(id: id, naam: o["exercise_name"].tekst ?? id, spiergroep: o["spiergroep"].tekst, equipment: o["equipment"].tekst)
            let wissel = concept.wissels?[sleutel]
            let nu = wissel.map { w in lijst[w.id] ?? Oefening(id: w.id, naam: w.naam, cardio: w.cardio) } ?? schema
            return Slot(sleutel: sleutel, oefening: nu, origineelId: wissel?.origineelId, origineelNaam: wissel?.origineelNaam,
                        sets: max(1, Int(o["sets"].getal ?? 1)), repsDoel: o["reps_target"].tekst ?? o["reps_target"].getal.map { TrainingTekst.js($0) },
                        kgDoel: o["weight_target_kg"].getal, rust: o["rest_seconds"].getal.flatMap { $0 >= 0 && $0 <= 1800 ? Int($0) : nil },
                        rpeDoel: o["rpe_target"].getal.flatMap { $0 >= 1 && $0 <= 10 ? $0 : nil }, uitleg: o["notes"].tekst, extra: false)
        }
        nieuw += concept.extra.map { e in
            Slot(sleutel: "x-\(e.id)", oefening: lijst[e.id] ?? Oefening(id: e.id, naam: e.naam, cardio: e.cardio), origineelId: nil, origineelNaam: nil,
                 sets: 1, repsDoel: nil, kgDoel: nil, rust: nil, rpeDoel: nil, uitleg: nil, extra: true)
        }
        var c = concept
        // Velden starten leeg: de vorige sessie (of het doel) staat als grijze voorbeeldwaarde in het vak.
        for slot in nieuw where c.sets[slot.sleutel] == nil { c.sets[slot.sleutel] = Array(repeating: SetInvoer(), count: slot.sets) }
        slots = nieuw
        if c.sets != concept.sets { concept = c }
    }

    func vorige(_ slot: Slot) -> (datum: String, sets: [JSON])? { TrainingRegels.vorige(historie, oefening: slot.oefeningId, zonder: concept.afgerondId) }
    func historiek(_ slot: Slot) -> [(datum: String, sets: [JSON])] { TrainingRegels.historiek(historie, oefening: slot.oefeningId, zonder: concept.afgerondId) }

    /// De grijze voorbeeldwaarden van set `i`: de overeenkomstige set van vorige keer, anders het doel. RPE nooit.
    func hint(_ slot: Slot, _ i: Int) -> SetHint {
        let vorig = vorige(slot)?.sets, vs = vorig.flatMap { $0.indices.contains(i) ? $0[i] : nil }
        var uit = SetHint()
        if slot.cardio {
            uit.min = (vs?["duration_min"].getal ?? TrainingTekst.doelMinuten(slot.repsDoel)).map { Getal.veld($0) } ?? ""
            uit.km = vs?["distance_km"].getal.map { Getal.veld($0) } ?? ""
        } else {
            uit.reps = vs?["reps"].getal.map { Getal.veld($0) } ?? slot.repsDoel ?? ""
            uit.kg = (vs?["weight_kg"].getal ?? slot.kgDoel).map { Getal.veld($0) } ?? ""
        }
        return uit
    }

    /// Eén tik op de rij neemt de voorbeeldwaarde over voor wat nog leeg is: "zelfde als vorige keer".
    func neemHintOver(_ slot: Slot, _ i: Int) {
        guard var set = concept.sets[slot.sleutel], set.indices.contains(i) else { return }
        let h = hint(slot, i)
        func neem(_ veld: WritableKeyPath<SetInvoer, String>, _ waarde: String) {
            if set[i][keyPath: veld].isEmpty, Getal.lees(waarde) != nil { set[i][keyPath: veld] = waarde }
        }
        if slot.cardio { neem(\.min, h.min); neem(\.km, h.km) } else { neem(\.reps, h.reps); neem(\.kg, h.kg) }
        if set != concept.sets[slot.sleutel] { concept.sets[slot.sleutel] = set }
    }

    func voegSetToe(_ slot: Slot) { concept.sets[slot.sleutel, default: []].append(SetInvoer()) }
    /// Alleen wat de klant boven het schema zelf toevoegde, mag hij ook weer weghalen.
    func haalSetWeg(_ slot: Slot, _ i: Int) {
        guard i >= slot.sets, concept.sets[slot.sleutel]?.indices.contains(i) == true else { return }
        concept.sets[slot.sleutel]?.remove(at: i)
    }

    func voegOefeningToe(_ o: Oefening) -> String? {
        if let bestaand = slots.first(where: { $0.extra && $0.oefeningId == o.id }) { return bestaand.sleutel }
        concept.extra.append(.init(id: o.id, naam: o.name_nl, cardio: o.isCardio))
        bouwSlots()
        return "x-\(o.id)"
    }

    func verwijderExtra(_ slot: Slot) {
        guard slot.extra else { return }
        var c = concept
        c.extra.removeAll { $0.id == slot.oefeningId }
        c.sets[slot.sleutel] = nil; c.notities[slot.sleutel] = nil
        concept = c
        bouwSlots()
    }

    /// Wisselen voor vandaag: de sets en de notitie blijven bij de plaats in het schema staan.
    func wissel(_ slot: Slot, naar o: Oefening) {
        guard !slot.extra, let i = Int(slot.sleutel), workout.oefeningen.indices.contains(i) else { return }
        let schema = workout.oefeningen[i], id = schema["exercise_id"].tekst ?? ""
        var wissels = concept.wissels ?? [:]
        if o.id == id { wissels[slot.sleutel] = nil }
        else { wissels[slot.sleutel] = .init(id: o.id, naam: o.name_nl, cardio: o.isCardio, origineelId: id, origineelNaam: lijst[id]?.name_nl ?? schema["exercise_name"].tekst ?? id) }
        concept.wissels = wissels
        bouwSlots()
    }

    func zetWisselTerug(_ slot: Slot) {
        guard slot.gewisseld else { return }
        concept.wissels?[slot.sleutel] = nil
        bouwSlots()
    }

    func startRust(_ slot: Slot) { if let rust = slot.rust, rust > 0 { rustTot = Date().addingTimeInterval(TimeInterval(rust)) } }

    /// Na een afgeronde training: een tweede sessie van dezelfde workout op dezelfde dag.
    func nieuweSessie() {
        concept = Concept()
        melding = nil; fout = nil
        bouwSlots()
    }

    /// Afronden: de training bewaren. Na het afronden bewaart dezelfde actie de wijzigingen in dezelfde rij.
    func rondAf(_ sessie: Sessie) async -> Uitkomst? {
        guard let wie = sessie.tokens?.userId else { return nil }
        melding = nil
        let sets: [JSON]
        do { sets = try TrainingRegels.bouw(slots, concept) } catch { fout = error.localizedDescription; return nil }
        guard !sets.isEmpty else { fout = "Geen afgevinkte sets om te loggen."; return nil }
        bezig = true; fout = nil
        defer { bezig = false }
        let data: JSON = ["datum": .tekst(datum), "program_id": .tekst(workout.programId), "workout_id": .tekst(workout.workoutId), "workout_name": .tekst(workout.naam), "sets": .lijst(sets)]
        var rij: JSON = ["user_id": .tekst(wie), "log_date": .tekst(datum), "data": data]
        let bijwerken = concept.afgerondId != nil
        if let id = concept.afgerondId { rij["id"] = Double(id).map { .getal($0) } ?? .tekst(id) } else { rij["request_id"] = .tekst(concept.aanvraag) }
        do {
            let bewaard: JSON
            switch try await API(sessie: sessie).bewaarOfWacht(tabel: "workout_logs", rij: rij) {
            case .bewaard(let b): bewaard = b
            case .wacht(let item):
                // Geen verbinding: geen fout. De training staat in de wachtrij op het toestel (met hetzelfde
                // aanvraag-id, dat blijft) en gaat mee zodra er verbinding is. Tot dan kan de klant nog sets bijwerken;
                // opnieuw afronden vervangt wat wacht. Het blad toont wat er lokaal is, zonder records.
                melding = Wachtrij.wachtTekst("workout_logs")
                return .nieuw(item.rij)
            }
            guard let id = bewaard["id"].idTekst else { throw AppFout("Opslaan werd niet bevestigd. Probeer opnieuw.") }
            var c = concept
            c.afgerondId = id; c.opgeslagen = TrainingRegels.vingerafdruk(sets)
            concept = c
            historie = [bewaard] + historie.filter { $0["id"].idTekst != id }
            let n = sets.count
            melding = bijwerken ? "Workout bijgewerkt: \(n) sets." : "Workout opgeslagen: \(n) sets."
            return bijwerken ? .bijgewerkt : .nieuw(bewaard)
        } catch {
            fout = "Opslaan mislukt: \(error.localizedDescription)"
            return nil
        }
    }

    private func bewaarConcept() {
        guard !sleutel.isEmpty, let data = try? JSONEncoder().encode(concept) else { return }
        UserDefaults.standard.set(data, forKey: sleutel)
    }
}

/// Eén training in cijfers, uitgerekend door de server (GET /api/v2/log/training): sets, volume en nieuwe records.
struct TrainingCijfers: Decodable {
    struct Record: Decodable, Identifiable {
        struct Regel: Decodable { let soort: String; let waarde: Double?; let kg: Double?; let reps: Double?; let vorige: Double? }
        let sleutel: String; let naam: String; let regels: [Regel]
        var id: String { sleutel }
    }
    let datum: String?
    let naam: String?
    let sets: Double?
    let oefeningen: JSON?
    let volume: Double?
    let records: [Record]?
    let rij: JSON?
}

/// Tekst zoals de web-app ze schrijft.
enum TrainingTekst {
    /// Een getal zoals JavaScript het als tekst schrijft: 60, 107.5.
    static func js(_ d: Double) -> String { d == d.rounded() && abs(d) < 1e15 ? String(Int64(d)) : String(d) }
    static func js(_ j: JSON) -> String { j.getal.map { js($0) } ?? j.tekst ?? "?" }
    /// Een getal in de schrijfwijze van de klant: 4,2 en 1.250.
    static func nl(_ d: Double) -> String { Opmaak.getal(d, decimalen: 2) }

    /// "25 min · 4,2 km", of "25 min" zonder afstand.
    static func cardio(_ set: JSON) -> String {
        let km = set["distance_km"].getal ?? 0
        return "\(nl(set["duration_min"].getal ?? 0)) min" + (km != 0 ? " · \(nl(km)) km" : "")
    }
    static func isCardio(_ set: JSON) -> Bool { (set["duration_min"].getal ?? 0) > 0 }

    /// Een set uit het logboek: "5 × 105 kg · RPE 8".
    static func set(_ s: JSON) -> String {
        let rpe = s["rpe"].isNull || s["rpe"].tekst == "" ? "" : " · RPE \(js(s["rpe"]))"
        return (isCardio(s) ? cardio(s) : "\(js(s["reps"])) × \(js(s["weight_kg"])) kg") + rpe
    }

    /// Het doel van een cardio-oefening: een kaal getal zijn minuten; bij meer dan één reeks komt het aantal ervoor.
    static func cardioDoel(_ sets: Int, _ doel: String?) -> String {
        let tekst = (doel ?? "").trimmingCharacters(in: .whitespaces)
        let lees = tekst.range(of: #"^\d+([.,]\d+)?$"#, options: .regularExpression) != nil ? "\(tekst) min" : (tekst.isEmpty ? "?" : tekst)
        return sets > 1 ? "\(sets) × \(lees)" : lees
    }

    /// De minuten uit dat doel, als voorbeeldwaarde: "20", "20 min" of "20 minuten".
    static func doelMinuten(_ doel: String?) -> Double? {
        guard let doel, let treffer = doel.range(of: #"^\s*\d+([.,]\d+)?\s*(min(uten|uut)?\.?|')?\s*$"#, options: [.regularExpression, .caseInsensitive]) else { return nil }
        let cijfers = doel[treffer].trimmingCharacters(in: .whitespaces).prefix { $0.isNumber || $0 == "." || $0 == "," }
        return Double(cijfers.replacingOccurrences(of: ",", with: "."))
    }

    /// "3 × 8-10" voor kracht; voor cardio het doel in minuten. Leeg bij een extra oefening.
    static func doel(_ slot: Slot) -> String {
        if slot.extra { return "" }
        return slot.cardio ? cardioDoel(slot.sets, slot.repsDoel) : "\(slot.sets) × \(slot.repsDoel ?? "?")"
    }

    static func emoji(_ spiergroep: String?) -> String {
        switch spiergroep ?? "" {
        case "borst", "armen": return "💪"
        case "benen": return "🦵"
        case "schouders": return "🤸"
        case "billen": return "🍑"
        case "core": return "🧘"
        case "kuiten": return "🦶"
        case "cardio": return "🏃"
        default: return "🏋️"
        }
    }

    /// "Vrijdag 11 december".
    static func dagVoluit(_ datum: Date = Date()) -> String {
        let f = DateFormatter(); f.locale = Opmaak.locale; f.timeZone = TimeZone(identifier: "Europe/Brussels"); f.dateFormat = "EEEE d MMMM"
        let tekst = f.string(from: datum)
        return tekst.prefix(1).uppercased() + tekst.dropFirst()
    }

    /// "12/11" uit een datum in ISO-vorm.
    static func ddmm(_ iso: String) -> String {
        let delen = iso.prefix(10).split(separator: "-")
        return delen.count == 3 ? "\(delen[2])/\(delen[1])" : iso
    }
}
