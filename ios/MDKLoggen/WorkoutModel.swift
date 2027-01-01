// Training: de programma's van de klant, de oefenlijst en een training die bezig is.
// Zelfde afspraken als de web-app (assets/features/client/pagina-workout.js):
//   - een training staat tijdens het trainen alleen op het toestel; pas bij "Afronden" gaat ze naar de server;
//   - na het afronden bewaart dezelfde knop de wijzigingen in dezelfde rij (sets die er nog bij kwamen);
//   - alleen ingevulde sets worden bewaard; "vorige keer" is de laatste training waarin de oefening voorkomt;
//   - een gewisselde oefening geldt alleen voor vandaag: het schema van de coach blijft ongewijzigd en elke set
//     draagt `[Gewisseld van: ...]` in de notitie en de oorspronkelijke oefening in `original_exercise_*`.
import Combine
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
    /// De genormaliseerde naam van elke oefening met haar id (`TrainingRegels.opNaam`).
    private(set) static var opNaam: [String: String] = [:]
    /// Schrijfwijzen, oefeningen met je eigen gewicht en wat op elkaar lijkt. Leeg zolang het bestand er niet is.
    private(set) static var extra = OefeningExtra()
    private static var extraGeladen = false

    static func haal(_ sessie: Sessie) async -> [String: Oefening] {
        // De index van de video's hoort erbij: zonder weet `kiesbaar` niet wat er te kiezen is.
        async let videos: Void = OefenVideos.verwarm()
        async let bij: Void = haalExtra()
        if let bewaard { await videos; await bij; return bewaard }
        struct Bestand: Decodable { let exercises: [Oefening] }
        var alles: [Oefening] = []
        if let data = await Statisch.haal("data/exercises.json", wacht: 30), let bestand = try? JSONDecoder().decode(Bestand.self, from: data) { alles = bestand.exercises }
        // Lukt het lezen van de eigen oefeningen niet, dan volstaat de vaste lijst.
        if let eigen = try? await Rest(sessie: sessie).lees("custom_exercises", ["select": "id,data", "limit": "1000"]) { alles += eigen.compactMap { Oefening(eigen: $0["data"]) } }
        let uit = Dictionary(alles.map { ($0.id, $0) }) { _, eigen in eigen }
        if !uit.isEmpty { bewaard = uit; gesorteerd = nil; opNaam = TrainingRegels.opNaam(alles) }
        await videos
        await bij
        return uit
    }

    /// Komt dit bestand niet snel, dan gaat de training zonder open; het beginscherm zette het normaal al klaar.
    private static func haalExtra() async {
        guard !extraGeladen, let data = await Statisch.haal("data/oefening-extra.json", wacht: 4), let nieuw = OefeningExtra(data: data) else { return }
        extra = nieuw; extraGeladen = true
    }

    /// De lijst om uit te kiezen (wisselen, toevoegen): per spiergroep, dan op naam, zoals de web-app. Alleen wat
    /// `OefenVideos.teKiezen` toelaat (assets/features/oefening-met-video.js); wat al in een schema staat, blijft staan.
    static func kiesbaar(_ lijst: [String: Oefening]) -> [Oefening] {
        if let gesorteerd, bewaard != nil { return gesorteerd }
        let uit = lijst.values.filter { OefenVideos.teKiezen($0) }.sorted {
            let a = $0.spiergroep ?? "", b = $1.spiergroep ?? ""
            return a != b ? a < b : $0.name_nl.localizedCompare($1.name_nl) == .orderedAscending
        }
        if bewaard != nil, !uit.isEmpty { gesorteerd = uit }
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

    /// De programma's uit de rijen van de tabel `programs` (nieuwste eerst). Elke versie van een programma is een
    /// nieuwe rij: de nieuwste per programma telt. Concepten blijven verborgen.
    static func lijst(uit rijen: [JSON]) -> [Programma] {
        var gezien = Set<String>()
        return rijen.map { Programma(data: $0["data"]) }.filter { gezien.insert($0.id).inserted && ["actief", "afgerond", "vorig", "pauze"].contains($0.status) }
    }

    /// Bouwt een Kompas-lid aan een schema dat nog niet actief staat?
    static func inConcept(_ rijen: [JSON]) -> Bool {
        var gezien = Set<String>()
        return rijen.map { Programma(data: $0["data"]) }.contains { gezien.insert($0.id).inserted && $0.data["source"].tekst == "kompas" && $0.status == "concept" }
    }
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
    let uitleg: String?
    let extra: Bool
    /// Staat ze in de oefenlijst? Een onbekende oefening heeft enkel de naam uit het schema.
    var bekend = true
    /// Hoe ze in het schema getypt staat, als de app ze aan die naam herkende: vroegere sets dragen nog die naam.
    var getypt: String? = nil
    var id: String { sleutel }
    var oefeningId: String { oefening.id }
    var naam: String { oefening.name_nl }
    var cardio: Bool { oefening.isCardio }
    var gewisseld: Bool { origineelId != nil }

    /// Het aantal sets dat het schema voor een oefening vraagt, minstens één.
    static func aantal(_ oefening: JSON) -> Int { max(1, Int(oefening["sets"].getal ?? 1)) }
}

struct SetInvoer: Codable, Equatable {
    var reps = "", kg = "", rpe = "", min = "", km = ""
    var klaar = false
    /// Een set telt zodra herhalingen én gewicht ingevuld zijn (lichaamsgewicht = 0 kg); cardio zodra de minuten er staan.
    func ingevuld(cardio: Bool) -> Bool {
        cardio ? vol(\.min) : vol(\.reps) && vol(\.kg)
    }
    func vol(_ veld: KeyPath<SetInvoer, String>) -> Bool { !self[keyPath: veld].trimmingCharacters(in: .whitespaces).isEmpty }
    /// Zoals `ingevuld`, voor wie de soort oefening niet kent.
    var volledig: Bool { ingevuld(cardio: true) || ingevuld(cardio: false) }
    /// Eén ingevuld vak is genoeg om begonnen te zijn. "Hoe zwaar" alleen zegt niets over wat er gedaan is.
    var begonnen: Bool { vol(\.reps) || vol(\.kg) || vol(\.min) || vol(\.km) }
}

/// Wat er van een training op het toestel staat tot ze afgerond is, en daarna om wijzigingen te kunnen bewaren.
struct Concept: Codable {
    struct Extra: Codable, Equatable { let id: String; let naam: String; let cardio: Bool }
    struct Wissel: Codable, Equatable { let id: String; let naam: String; let cardio: Bool; let origineelId: String; let origineelNaam: String }
    /// De oefening op een plaats, zoals ze in het schema geschreven staat. `sets` staat er enkel bij een oefening die de coach er
    /// intussen uithaalde: zoveel sets had de klant er al van.
    struct Plaats: Codable, Equatable { let id: String; let naam: String; var sets: Int? }
    var sets: [String: [SetInvoer]] = [:]
    var notities: [String: String] = [:]
    var extra: [Extra] = []
    /// Eén aanvraag-id per training: opnieuw proberen na een mislukte verbinding maakt geen dubbele rij.
    var aanvraag = UUID().uuidString.lowercased()
    var afgerondId: String?
    /// De vingerafdruk van wat er van deze training in het logboek staat, of `TrainingRegels.onbekend`. Zolang ze nog geen
    /// `afgerondId` heeft: van wat er het laatst vertrok.
    var opgeslagen: String?
    /// Per plaats in het schema de oefening die de klant er vandaag voor in de plaats doet.
    var wissels: [String: Wissel]?
    /// Welke oefening op welke plaats staat (`volg` in TrainingRegels.swift). Ontbreekt bij een concept van voor 27/12/2026.
    var plaatsen: [Plaats]?
    /// Wanneer de klant laatst iets invulde of weghaalde (OpenTraining). Ontbreekt bij een concept van voor versie 1.1.
    var gewijzigd: Date?
    /// Wanneer hij afrondde terwijl er geen verbinding was: de training wacht dan in de wachtrij, met `aanvraag`.
    var ingediend: Date?
    /// Het blad na de training moet nog komen. Kwam er iets bij terwijl ze voor het eerst bewaard werd, dan komt het pas als ook dat
    /// bewaard is, waar de klant dat ook doet.
    var bladVolgt: Bool?

    /// Er staat minstens één ingevuld vak.
    var begonnen: Bool { sets.values.contains { $0.contains(where: \.begonnen) } }
    /// Wat de klant zelf invulde; lege sets die het scherm klaarzet, tellen niet mee. Zijn de plaatsen anders, dan verhuisde er
    /// iets met het schema van de coach mee en vulde de klant niets in.
    func zelfdeInvoer(als ander: Concept) -> Bool {
        if plaatsen != ander.plaatsen { return true }
        func gevuld(_ c: Concept) -> [String: [SetInvoer]] { c.sets.filter { $0.value.contains { $0 != SetInvoer() } } }
        return gevuld(self) == gevuld(ander) && notities == ander.notities && extra == ander.extra && (wissels ?? [:]) == (ander.wissels ?? [:])
    }

    /// Waar de concepten van een klant staan: "mdk2-wo-<klant>-<programma>-<training>-<dag>".
    static func voorvoegsel(_ userId: String) -> String { "mdk2-wo-\(userId)-" }
    static func sleutel(_ userId: String, _ workout: Workout, _ datum: String) -> String { voorvoegsel(userId) + "\(workout.programId)-\(workout.workoutId)-\(datum)" }
}

/// De grijze voorbeeldwaarden van een set: de overeenkomstige set van vorige keer, anders het doel uit het schema.
/// Altijd een getal dat zo in het vak kan ("8" bij het doel "8-10").
struct SetHint { var reps = "", kg = "", min = "", km = "" }

enum TrainingRegels {
    static func vorige(_ historie: [JSON], _ slot: Slot, zonder: String?) -> (datum: String, sets: [JSON])? {
        historiek(historie, slot, zonder: zonder, hoogstens: 1).first
    }

    /// Alle sessies waarin de oefening voorkomt, nieuwste eerst: het historiekvenster. De eerste regel is "vorige keer".
    static func historiek(_ historie: [JSON], _ slot: Slot, zonder: String?, hoogstens: Int = 20) -> [(datum: String, sets: [JSON])] {
        var uit: [(datum: String, sets: [JSON])] = []
        for rij in historie where rij["id"].idTekst != zonder || zonder == nil {
            let sets = rij["data"]["sets"].lijst.filter { hoortBij($0, slot) }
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

    /// De controle van één getal. De melding zegt wat je moet doen.
    private static func getal(_ tekst: String, _ min: Double, _ max: Double, heel: Bool = false, _ melding: String) throws -> Double {
        let schoon = tekst.trimmingCharacters(in: .whitespaces).replacingOccurrences(of: ",", with: ".")
        guard schoon.range(of: #"^\d+(\.\d+)?$"#, options: .regularExpression) != nil, let n = Double(schoon), n.isFinite,
              n >= min, n <= max, !heel || n == n.rounded() else { throw AppFout(melding) }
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
                        regel["duration_min"] = .getal(try getal(set.min, 0.1, 1440, t("Typ het aantal minuten, bijvoorbeeld 20.")))
                        if set.km.trimmingCharacters(in: .whitespaces).isEmpty { regel["distance_km"] = nil }
                        else {
                            // Nul kilometer is geen afstand.
                            let km = try getal(set.km, 0, 1000, t("Typ de afstand in km, bijvoorbeeld 4,2."))
                            regel["distance_km"] = km > 0 ? .getal(km) : .null
                        }
                    } else {
                        regel["reps"] = .getal(try getal(set.reps, 1, 1000, heel: true, t("Typ de herhalingen als een heel getal, bijvoorbeeld 10.")))
                        regel["weight_kg"] = .getal(try getal(set.kg, 0, 1500, t("Typ het gewicht in kg, bijvoorbeeld 42,5.")))
                    }
                    if set.rpe.trimmingCharacters(in: .whitespaces).isEmpty { regel["rpe"] = nil }
                    else { regel["rpe"] = .getal(try getal(set.rpe, 1, 10, t("Kies hoe zwaar het was, van 1 tot 10."))) }
                } catch { throw AppFout(t("{naam}, set {n}. {melding}", ["naam": slot.naam, "n": i + 1, "melding": error.localizedDescription])) }
                uit.append(regel)
            }
        }
        return uit
    }

    static func vingerafdruk(_ sets: [JSON]) -> String {
        let encoder = JSONEncoder(); encoder.outputFormatting = .sortedKeys
        return (try? encoder.encode(sets)).flatMap { String(data: $0, encoding: .utf8) } ?? ""
    }

    /// Zolang een bijwerking onderweg is, en ook als haar antwoord wegvalt, weet het toestel niet wat er op de server staat. Dan
    /// staat dit in `opgeslagen`: geen enkele training is eraan gelijk, dus er is altijd nog iets te bewaren. Dezelfde tekst als op
    /// web (ONBEKEND in training-staat.js).
    static let onbekend = vingerafdruk([.tekst("onbekend")])

    /// Zijn dit de sets van die vingerafdruk, in om het even welke volgorde? Zet de coach de oefeningen anders, dan is er aan de
    /// sets niets gewijzigd.
    static func zelfdeSets(_ sets: [JSON], _ afdruk: String?) -> Bool {
        if vingerafdruk(sets) == afdruk { return true }
        guard let afdruk, let toen = try? JSONDecoder().decode([JSON].self, from: Data(afdruk.utf8)) else { return false }
        func los(_ lijst: [JSON]) -> [String] { lijst.map { vingerafdruk([$0]) }.sorted() }
        return los(sets) == los(toen)
    }
}

@MainActor
final class WorkoutsModel: ObservableObject {
    @Published var programmas: [Programma] = []
    /// De trainingen van de klant, nieuwste eerst: genoeg om de volgende te kiezen en "laatst op 19 december" te tonen.
    @Published private(set) var logs: [TrainingLog] = []
    @Published var geladen = false
    @Published var fout: String?
    /// Alleen een Kompas-lid ziet "Mijn training-data" en "Schema bouwen" (zoals in de web-app).
    @Published var kompas = false
    /// Heeft hij een schema dat nog niet af is?
    @Published private(set) var inConcept = false
    /// Zonder verbinding: van wanneer de programma's op het scherm zijn (kopie op het toestel). Nil = vers.
    @Published var standVan: Date?
    /// Er is een training bewaard sinds dit gelezen werd: de volgende training is dan een andere.
    static var verouderd = false
    private var gelezen: Date?

    /// Telkens als het tabblad in beeld komt: opnieuw lezen na een training, of als het langer dan vijf minuten geleden is.
    func verversAlsNodig(_ sessie: Sessie) async {
        guard geladen, Self.verouderd || (gelezen.map { Date().timeIntervalSince($0) > 300 } ?? true) else { return }
        await laad(sessie)
    }

    func laad(_ sessie: Sessie) async {
        guard let wie = sessie.tokens?.userId else { return }
        Self.verouderd = false; gelezen = Date()
        let rest = Rest(sessie: sessie)
        async let gelogd = Self.haalLogs(rest, wie)
        async let lid = Self.haalKompas(rest, wie)
        do {
            // Zonder verbinding: de laatst geladen programma's (WachtrijKopie).
            let (rijen, stand) = try await WachtrijKopie.metKopie("programmas", voor: wie) { () async throws -> [JSON] in
                try await rest.lees("programs", ["select": "id,data,created_at", "user_id": "eq.\(wie)", "order": "created_at.desc,id.desc", "limit": "500"])
            }
            // Lukt het lezen van de trainingen niet, dan is de volgende gewoon de eerste van het schema.
            logs = await gelogd ?? logs
            standVan = stand
            programmas = Programma.lijst(uit: rijen)
            inConcept = Programma.inConcept(rijen)
            // Zonder programma ziet een Kompas-lid iets anders dan een klant met een coach: dan eerst weten wie het is.
            if programmas.isEmpty, let nu = await lid { kompas = nu }
            fout = nil
        } catch let f as AppFout where f.status == 401 { return }
        catch { fout = error.localizedDescription }
        geladen = true
        if let nu = await lid { kompas = nu }
    }

    /// Of de klant Kompas heeft. Lukt het lezen niet, dan blijft het zoals het was.
    private static func haalKompas(_ rest: Rest, _ wie: String) async -> Bool? {
        guard let stand = try? await rest.roep("kompas_access_state", ["p_user_id": .tekst(wie)]) else { return nil }
        return stand["enabled"].bool ?? false
    }

    /// Enkel de dag, het programma en de training: licht genoeg om ze allemaal te lezen. Wat zonder verbinding
    /// afgerond is en nog wacht, telt mee.
    private static func haalLogs(_ rest: Rest, _ wie: String) async -> [TrainingLog]? {
        let gelezen = try? await WachtrijKopie.metKopie("training-laatste", voor: wie) { () async throws -> [JSON] in
            try await rest.lees("workout_logs", ["select": "id,log_date,program_id:data->>program_id,workout_id:data->>workout_id", "user_id": "eq.\(wie)", "order": "log_date.desc,id.desc", "limit": "1000"])
        }.waarde
        func log(_ dag: JSON, _ programma: JSON, _ training: JSON) -> TrainingLog? {
            guard let dag = dag.tekst, let programma = programma.idTekst, let training = training.idTekst else { return nil }
            return TrainingLog(datum: String(dag.prefix(10)), programId: programma, workoutId: training)
        }
        let wacht = Wachtrij.gedeeld.wachtend("workout_logs").compactMap { log($0.rij["log_date"], $0.rij["data"]["program_id"], $0.rij["data"]["workout_id"]) }
        guard gelezen != nil || !wacht.isEmpty else { return nil }
        let server = (gelezen ?? []).compactMap { log($0["log_date"], $0["program_id"], $0["workout_id"]) }
        // Stabiel op dag: wat wacht, is het laatst afgerond en staat bij dezelfde dag vooraan.
        return (wacht.reversed() + server).enumerated().sorted { $0.element.datum != $1.element.datum ? $0.element.datum > $1.element.datum : $0.offset < $1.offset }.map(\.element)
    }
}

@MainActor
final class TrainingModel: ObservableObject {
    /// `nieuw`: de training is afgerond en alles is mee, dus het blad erna mag komen.
    enum Uitkomst { case nieuw(JSON), bijgewerkt }

    let workout: Workout
    /// De dag van de training: vandaag, of de dag waarop ze begon als de klant een open training verder doet.
    let datum: String
    @Published var slots: [Slot] = []
    @Published var concept = Concept() { didSet { bewaarConcept(oldValue) } }
    @Published var historie: [JSON] = [] { didSet { gezocht = [:] } }
    @Published var historieFout: String?
    @Published var lijst: [String: Oefening] = [:]
    @Published var geladen = false
    @Published var bezig = false
    @Published var fout: String?
    @Published var melding: String?
    /// Zonder verbinding: van wanneer de historie is (kopie op het toestel). Nil = vers van de server.
    @Published var standVan: Date?
    private var sleutel = ""
    private var gewijzigd: Date?
    /// "Vorige keer" per plaats, één keer gezocht: de historie kan duizend trainingen lang zijn en elk vak vraagt ernaar.
    private var gezocht: [String: (datum: String, sets: [JSON])?] = [:]

    private var meeluisteren: AnyCancellable?
    private static let gewijzigdElders = Notification.Name("mdk-training-concept")

    init(workout: Workout, datum: String = Opmaak.iso(Date())) {
        self.workout = workout; self.datum = datum
        // Dezelfde training kan op twee plaatsen open staan: op het tabblad Training en in de chat van het MDK'tje. Wat je op de ene
        // plaats invult, staat meteen op de andere, ook als die nog laadt; anders overschrijft de ene wat de andere bewaarde.
        meeluisteren = NotificationCenter.default.publisher(for: Self.gewijzigdElders).sink { [weak self] melding in
            let sleutel = melding.userInfo?["sleutel"] as? String, bron = melding.object as? TrainingModel
            MainActor.assumeIsolated {
                guard let self, bron !== self, let sleutel, sleutel == self.sleutel else { return }
                self.leesConcept(sleutel)
            }
        }
    }

    var afgerond: Bool { concept.afgerondId != nil }
    var aantalSets: Int { slots.reduce(0) { $0 + ingevuld($1) } }
    var totaalSets: Int { slots.reduce(0) { $0 + $1.sets } }
    var kiesbaar: [Oefening] { Oefenlijst.kiesbaar(lijst) }
    /// Bewaard: op de server, of zonder verbinding in de wachtrij van dit toestel.
    var bewaard: Bool { afgerond || concept.ingediend != nil }
    /// Staan er sets op het toestel die nog niet in de bewaarde training zitten?
    var heeftWijzigingen: Bool {
        guard afgerond else { return concept.ingediend.map { (gewijzigd ?? .distantPast) > $0 } ?? false }
        // Een set met een vak te weinig is ook een wijziging: bij het bewaren vraagt de app ernaar.
        guard halve.isEmpty else { return true }
        guard let nu = try? TrainingRegels.bouw(slots, concept) else { return true }
        return !TrainingRegels.zelfdeSets(nu, concept.opgeslagen)
    }
    var allesVoltooid: Bool { !slots.isEmpty && slots.allSatisfy { klaar($0) } }
    /// Er staat iets in deze training: dan kan je ze afronden.
    var begonnen: Bool { slots.contains { sets($0).contains(where: \.begonnen) } }
    /// De sets waar nog een vak van ontbreekt.
    var halve: [HalveSet] { TrainingRegels.halve(slots, concept) }
    /// Waar je verdergaat: de oefening waar je het laatst iets bij invulde, als die nog niet af is; anders de
    /// eerstvolgende die niet af is. Is alles af, dan is er geen.
    var verderMet: Slot? {
        let vanaf = slots.lastIndex { sets($0).contains(where: \.begonnen) } ?? 0
        return (slots.dropFirst(vanaf) + slots.prefix(vanaf)).first { !klaar($0) }
    }
    /// De oefening na deze, in de volgorde van de training; nil bij de laatste.
    func na(_ slot: Slot) -> Slot? {
        guard let i = slots.firstIndex(where: { $0.sleutel == slot.sleutel }), slots.indices.contains(i + 1) else { return nil }
        return slots[i + 1]
    }

    func sets(_ slot: Slot) -> [SetInvoer] { concept.sets[slot.sleutel] ?? [] }
    func ingevuld(_ slot: Slot) -> Int { sets(slot).filter { $0.ingevuld(cardio: slot.cardio) }.count }
    func klaar(_ slot: Slot) -> Bool {
        let gelogd = sets(slot)
        return !gelogd.isEmpty && gelogd.count >= slot.sets && ingevuld(slot) == gelogd.count
    }
    /// Hoeveel sets er bij deze oefening horen: die van het schema, en wat de klant er zelf bijzette.
    func gevraagd(_ slot: Slot) -> Int { max(slot.sets, sets(slot).count) }

    func laad(_ sessie: Sessie) async {
        guard let wie = sessie.tokens?.userId else { return }
        leesConcept(Concept.sleutel(wie, workout, datum))
        async let l = Oefenlijst.haal(sessie)
        async let h = leesHistorie(sessie, wie)
        lijst = await l
        switch await h {
        case .success(let rijen): historie = rijen; historieFout = nil; herkenAfgerond(rijen)
        case .failure(let f): historieFout = t("Je vorige trainingen laden niet. {reden}", ["reden": f.localizedDescription])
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
        herkenAfgerond(rijen)
    }

    private func herkenAfgerond(_ rijen: [JSON]) {
        guard concept.afgerondId == nil, let rij = rijen.first(where: { $0["request_id"].tekst == concept.aanvraag }), let id = rij["id"].idTekst else { return }
        var c = concept
        let sets = rij["data"]["sets"].lijst
        // Staat er iets anders dan wat er het laatst vertrok, dan kan deze historie van ervoor zijn: wat er bewaard is, blijft onbekend.
        let klopt = c.opgeslagen == nil || TrainingRegels.zelfdeSets(sets, c.opgeslagen)
        c.afgerondId = id; c.opgeslagen = klopt ? TrainingRegels.vingerafdruk(sets) : TrainingRegels.onbekend
        concept = c
        if melding == Wachtrij.wachtTekst("workout_logs") { melding = nil }
    }

    private func bouwSlots() {
        gezocht = [:]
        // Wijzigde de coach het schema intussen, dan staat eerst alles weer bij zijn oefening.
        var c = concept.volg(workout) { inSchema($0).oefening.id }
        var nieuw: [Slot] = c.oefeningen(workout).enumerated().map { i, o in
            let sleutel = String(i), schema = inSchema(o), wissel = c.wissels?[sleutel]
            let nu = wissel.map { w in lijst[w.id] ?? Oefening(id: w.id, naam: w.naam, cardio: w.cardio) } ?? schema.oefening
            return Slot(sleutel: sleutel, oefening: nu, origineelId: wissel?.origineelId, origineelNaam: wissel?.origineelNaam,
                        sets: Slot.aantal(o), repsDoel: o["reps_target"].tekst ?? o["reps_target"].getal.map { TrainingTekst.js($0) },
                        // Het gewicht hoort bij de oefening van het schema, niet bij die waarnaar gewisseld is.
                        kgDoel: wissel == nil ? o["weight_target_kg"].getal : nil,
                        uitleg: o["notes"].tekst, extra: false,
                        bekend: wissel == nil ? schema.bekend : kent(nu.id), getypt: wissel == nil ? schema.getypt : nil)
        }
        nieuw += c.extra.map { e in
            Slot(sleutel: "x-\(e.id)", oefening: lijst[e.id] ?? Oefening(id: e.id, naam: e.naam, cardio: e.cardio), origineelId: nil, origineelNaam: nil,
                 sets: 1, repsDoel: nil, kgDoel: nil, uitleg: nil, extra: true, bekend: kent(e.id))
        }
        // Velden starten leeg: de vorige sessie (of het doel) staat als grijze voorbeeldwaarde in het vak.
        for slot in nieuw where c.sets[slot.sleutel] == nil { c.sets[slot.sleutel] = Array(repeating: SetInvoer(), count: slot.sets) }
        slots = nieuw
        if c.sets != concept.sets || c.plaatsen != concept.plaatsen { concept = c }
    }

    /// De oefening van één plaats in het schema: op haar id, anders op de naam die er getypt staat (D2).
    private func inSchema(_ o: JSON) -> (oefening: Oefening, bekend: Bool, getypt: String?) { TrainingRegels.inSchema(o, lijst: lijst, opNaam: Oefenlijst.opNaam, extra: Oefenlijst.extra) }
    private func kent(_ id: String) -> Bool { lijst[id] != nil || (lijst.isEmpty && !id.isEmpty) }

    func vorige(_ slot: Slot) -> (datum: String, sets: [JSON])? {
        if let klaar = gezocht[slot.sleutel] { return klaar }
        let gevonden = TrainingRegels.vorige(historie, slot, zonder: concept.afgerondId)
        gezocht[slot.sleutel] = .some(gevonden)
        return gevonden
    }
    func historiek(_ slot: Slot) -> [(datum: String, sets: [JSON])] { TrainingRegels.historiek(historie, slot, zonder: concept.afgerondId) }

    /// De grijze voorbeeldwaarden van set `i`: de overeenkomstige set van vorige keer (waren er toen minder, dan de
    /// laatste), anders het doel. "Hoe zwaar" nooit.
    func hint(_ slot: Slot, _ i: Int) -> SetHint {
        let vorig = vorige(slot)?.sets, vs = vorig.flatMap { $0.indices.contains(i) ? $0[i] : $0.last }
        var uit = SetHint()
        if slot.cardio {
            uit.min = Getal.veld(vs?["duration_min"].getal ?? TrainingTekst.doelMinuten(slot.repsDoel))
            uit.km = Getal.veld(TrainingRegels.afstand(vs))
        } else {
            uit.reps = Getal.veld(vs?["reps"].getal ?? TrainingDoel(slot.repsDoel).eerste)
            // Een doel van 0 kg is geen voorbeeld.
            uit.kg = Getal.veld(vs?["weight_kg"].getal ?? slot.kgDoel.flatMap { $0 > 0 ? $0 : nil })
        }
        return uit
    }

    /// Eén tik op het nummer van een set neemt de voorbeeldwaarde over voor wat nog leeg is.
    func neemHintOver(_ slot: Slot, _ i: Int) {
        guard var set = concept.sets[slot.sleutel], set.indices.contains(i) else { return }
        let h = hint(slot, i)
        func neem(_ veld: WritableKeyPath<SetInvoer, String>, _ waarde: String) {
            if !set[i].vol(veld), Getal.lees(waarde) != nil { set[i][keyPath: veld] = waarde }
        }
        if slot.cardio { neem(\.min, h.min); neem(\.km, h.km) } else { neem(\.reps, h.reps); neem(\.kg, h.kg) }
        if set != concept.sets[slot.sleutel] { concept.sets[slot.sleutel] = set }
    }

    /// Wat "Zelfde invullen" ervan zou maken. Gelijk aan wat er al staat: dan valt er niets in te vullen.
    private func zelfde(_ slot: Slot) -> [SetInvoer] { TrainingRegels.zelfde(sets(slot), als: vorige(slot)?.sets ?? [], cardio: slot.cardio) }
    func kanZelfde(_ slot: Slot) -> Bool { zelfde(slot) != sets(slot) }
    func vulZelfdeIn(_ slot: Slot) { let nieuw = zelfde(slot); if nieuw != sets(slot) { concept.sets[slot.sleutel] = nieuw } }

    /// "Set weglaten" bij het afronden: de rij wordt weer leeg en telt niet mee.
    func laatWeg(_ halve: HalveSet) {
        guard concept.sets[halve.sleutel]?.indices.contains(halve.i) == true else { return }
        concept.sets[halve.sleutel]?[halve.i] = SetInvoer()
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
        let oefeningen = concept.oefeningen(workout)
        guard !slot.extra, let i = Int(slot.sleutel), oefeningen.indices.contains(i) else { return }
        let schema = inSchema(oefeningen[i]).oefening
        var wissels = concept.wissels ?? [:]
        if o.id == schema.id { wissels[slot.sleutel] = nil }
        else { wissels[slot.sleutel] = .init(id: o.id, naam: o.name_nl, cardio: o.isCardio, origineelId: schema.id, origineelNaam: schema.name_nl) }
        concept.wissels = wissels
        bouwSlots()
    }

    func zetWisselTerug(_ slot: Slot) {
        guard slot.gewisseld else { return }
        concept.wissels?[slot.sleutel] = nil
        bouwSlots()
    }

    /// Na een afgeronde training: een tweede sessie van dezelfde workout op dezelfde dag.
    func nieuweSessie() {
        concept = Concept()
        bouwSlots()
    }

    /// Afronden: de training bewaren. Na het afronden bewaart dezelfde actie de wijzigingen in dezelfde rij. Is ze al onderweg, dan
    /// gaat die versie eerst: in het blad van de laatste oefening en in de chat blijft de knop staan terwijl er bewaard wordt, en ook
    /// de wachtrij kan net een oudere versie versturen.
    func rondAf(_ sessie: Sessie) async -> Uitkomst? {
        guard let wie = sessie.tokens?.userId else { return nil }
        let beurt = concept.aanvraag, wachtteAl = concept.ingediend
        bezig = true
        await Wachtrij.gedeeld.neemBeurt(beurt)
        bezig = true // was het dit scherm dat bewaarde, dan staat het nu uit
        defer { bezig = false; Wachtrij.gedeeld.geefBeurtDoor(beurt) }
        // Nam die versie alles al mee, of begon de klant intussen een volgende sessie, dan is er niets meer te bewaren.
        if concept.aanvraag != beurt || (!heeftWijzigingen && (afgerond || concept.ingediend != wachtteAl)) { return .bijgewerkt }
        melding = nil
        let sets: [JSON]
        do { sets = try TrainingRegels.bouw(slots, concept) } catch { fout = error.localizedDescription; return nil }
        // Een set verdwijnt nooit stil: het scherm vraagt eerst wat er ontbreekt (TrainingVraagBlad).
        if let half = halve.first, let slot = slots.first(where: { $0.sleutel == half.sleutel }) { fout = slot.naam + ". " + TrainingTekst.vraagTitel(half) + "."; return nil }
        guard !sets.isEmpty else { fout = t("Vul eerst minstens één set in."); return nil }
        fout = nil
        let data: JSON = ["datum": .tekst(datum), "program_id": .tekst(workout.programId), "workout_id": .tekst(workout.workoutId), "workout_name": .tekst(workout.naam), "sets": .lijst(sets)]
        var rij: JSON = ["user_id": .tekst(wie), "log_date": .tekst(datum), "data": data]
        let bijwerken = concept.afgerondId != nil
        if let id = concept.afgerondId { rij["id"] = Double(id).map { .getal($0) } ?? .tekst(id) } else { rij["request_id"] = .tekst(concept.aanvraag) }
        // Vertrok er al een andere versie, dan heeft de server die misschien, ook al kwam er geen antwoord: dat moet de wachtrij weten.
        let gewijzigd = concept.opgeslagen.map { !TrainingRegels.zelfdeSets(sets, $0) } ?? false
        // Pas het antwoord zegt wat er bewaard is. Is dit de enige versie die ooit vertrok, dan kan ook de historie later nog bevestigen
        // dat ze aankwam (`herkenAfgerond`). Anders niet: een oudere kan er nog overheen gaan.
        let vinger = TrainingRegels.vingerafdruk(sets)
        var nu = concept
        nu.opgeslagen = bijwerken || gewijzigd || Wachtrij.gedeeld.kent(beurt) ? TrainingRegels.onbekend : vinger
        if !bijwerken { nu.bladVolgt = true }
        concept = nu
        let vertrokken = Date()
        do {
            let bewaard: JSON
            switch try await API(sessie: sessie).bewaarOfWacht(tabel: "workout_logs", rij: rij, gewijzigd: gewijzigd) {
            case .bewaard(let b): bewaard = b
            case .wacht(let item):
                // Geen verbinding: geen fout. De training staat in de wachtrij op het toestel (met hetzelfde
                // aanvraag-id, dat blijft) en gaat mee zodra er verbinding is. Tot dan kan de klant nog sets bijwerken;
                // opnieuw afronden vervangt wat wacht. Het blad toont wat er lokaal is, zonder records. Kwam er iets bij terwijl
                // het bewaren bleef hangen, dan zit dat er niet in: daarom telt het moment waarop ze vertrok.
                WorkoutsModel.verouderd = true
                guard concept.aanvraag == beurt else { return .bijgewerkt }
                var c = concept
                c.ingediend = vertrokken; c.opgeslagen = vinger
                concept = c
                if !heeftWijzigingen { melding = Wachtrij.wachtTekst("workout_logs") }
                return uitkomst(item.rij)
            }
            guard let id = bewaard["id"].idTekst else { throw AppFout(t("Opslaan werd niet bevestigd. Probeer opnieuw.")) }
            WorkoutsModel.verouderd = true
            // Staat de klant intussen op het beginscherm, dan ziet hij daar meteen dat het gelukt is.
            Wachtrij.gedeeld.zegVerstuurd("workout_logs")
            historie = [bewaard] + historie.filter { $0["id"].idTekst != id }
            // Begon de klant op de andere plaats al een volgende sessie, dan hoort dit antwoord daar niet bij.
            guard concept.aanvraag == beurt else { return .bijgewerkt }
            var c = concept
            c.afgerondId = id; c.opgeslagen = vinger
            concept = c
            melding = bijwerken ? meervoud(sets.count, "Training bijgewerkt: 1 set.", "Training bijgewerkt: {n} sets.") : meervoud(sets.count, "Training opgeslagen: 1 set.", "Training opgeslagen: {n} sets.")
            return uitkomst(bewaard)
        } catch {
            guard concept.aanvraag == beurt else { return .bijgewerkt }
            fout = t("Opslaan is niet gelukt. {reden}", ["reden": error.localizedDescription])
            return nil
        }
    }

    private func uitkomst(_ rij: JSON) -> Uitkomst {
        guard concept.bladVolgt == true, !heeftWijzigingen else { return .bijgewerkt }
        concept.bladVolgt = nil
        return .nieuw(rij)
    }

    /// Wat er van deze training al op het toestel staat. Zolang er gelezen wordt, wordt er niets bewaard. Staat de training al op
    /// het scherm, dan volgen de oefeningen hier: heeft de andere plaats waar ze open staat nog een ouder schema, dan zouden de
    /// twee elkaar anders eindeloos blijven rechtzetten.
    private func leesConcept(_ nieuw: String) {
        sleutel = ""
        if let data = UserDefaults.standard.data(forKey: nieuw), let oud = try? JSONDecoder().decode(Concept.self, from: data) { concept = oud; gewijzigd = oud.gewijzigd }
        if geladen { bouwSlots() }
        sleutel = nieuw
    }

    /// Elke wijziging staat meteen op het toestel. Alleen wat de klant zelf invult, telt als wijziging (`gewijzigd`).
    private func bewaarConcept(_ oud: Concept) {
        let ingevuld = !concept.zelfdeInvoer(als: oud)
        // De melding ging over wat er stond: na een wijziging of bij een volgende sessie klopt ze niet meer, ook als dat op de andere
        // plaats gebeurde.
        if ingevuld || concept.aanvraag != oud.aanvraag {
            if fout != nil { fout = nil }
            if melding != nil { melding = nil }
        }
        guard !sleutel.isEmpty else { return }
        if ingevuld { gewijzigd = Date() }
        var nu = concept
        nu.gewijzigd = gewijzigd
        guard let data = try? JSONEncoder().encode(nu) else { return }
        UserDefaults.standard.set(data, forKey: sleutel)
        NotificationCenter.default.post(name: Self.gewijzigdElders, object: self, userInfo: ["sleutel": sleutel])
    }
}

/// Eén training in cijfers, uitgerekend door de server (GET /api/v2/log/training): sets, volume en nieuwe records.
struct TrainingCijfers: Decodable {
    struct Record: Decodable, Identifiable {
        struct Regel: Decodable { let soort: String; let waarde: Double?; let kg: Double?; let reps: Double?; let vorige: Double?; let vorige_reps: Double? }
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

    /// "12/11" uit een datum in ISO-vorm.
    static func ddmm(_ iso: String) -> String {
        let delen = iso.prefix(10).split(separator: "-")
        return delen.count == 3 ? "\(delen[2])/\(delen[1])" : iso
    }
}
