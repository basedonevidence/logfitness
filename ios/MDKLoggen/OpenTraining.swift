// De training die op dit toestel bezig is, voor de tegel Training op het beginscherm. Zelfde regel als op web
// (open-training-model.js): minstens één ingevuld vak (herhalingen, kg, minuten of kilometers), laatst gewijzigd
// minder dan 24 uur geleden en nog niet bewaard. Een training die zonder verbinding afgerond is, staat in de wachtrij
// en is dus niet meer bezig, tenzij de klant er daarna nog iets aan wijzigde. Viel het antwoord op een bijwerking weg,
// dan weet het toestel niet wat er bewaard is, en staat ze weer als bezig.
//
//     if let bezig = OpenTraining.zoek(voor: sessie.tokens?.userId) {
//         tegel(bezig.naam, bezig.regel) { bezig.open(navigatie) }      // "Full Body B", "Bezig, 1 van 18 sets"
//     } else { ... zoals nu, naar de programma's }
//
// `zoek` leest alleen wat op het toestel staat (geen verbinding nodig) en is snel genoeg om bij elk laden te roepen.
import SwiftUI

struct OpenTraining: Hashable, Identifiable {
    let workout: Workout
    /// De dag waarop de training begon ("2026-12-22"). Haar sets staan onder die dag, ook als het intussen na
    /// middernacht is.
    let datum: String
    /// Sets waar herhalingen en kg allebei staan (cardio: de minuten).
    let gedaan: Int
    /// Alle sets van de training zoals ze nu op het toestel staat, met wat de klant er zelf bij zette.
    let totaal: Int
    let gewijzigd: Date

    var id: String { workout.id + "/" + datum }
    var naam: String { workout.naam }
    /// "Bezig, 1 van 18 sets"
    var regel: String { meervoud(totaal, "Bezig, {gedaan} van {n} set", "Bezig, {gedaan} van {n} sets", ["gedaan": gedaan]) }

    /// Hoe lang een training open blijft staan na de laatste wijziging.
    static let duur: TimeInterval = 24 * 3600

    /// De laatst gewijzigde open training van deze klant, of niets.
    @MainActor
    static func zoek(voor userId: String?, nu: Date = Date(), opslag: UserDefaults = .standard) -> OpenTraining? {
        guard let userId, !userId.isEmpty else { return nil }
        let begin = Concept.voorvoegsel(userId)
        var concepten: [(plaats: String, datum: String, concept: Concept)] = []
        for sleutel in opslag.dictionaryRepresentation().keys where sleutel.hasPrefix(begin) {
            let rest = String(sleutel.dropFirst(begin.count))
            guard rest.count > 11, let data = opslag.data(forKey: sleutel), let concept = try? JSONDecoder().decode(Concept.self, from: data) else { continue }
            concepten.append((String(rest.dropLast(11)), String(rest.suffix(10)), concept))
        }
        // Van voor versie 1.1 weet een concept niet dat het zonder verbinding afgerond is: dan zegt de wachtrij het zelf,
        // zolang het wacht en ook nadat ze het verstuurde.
        concepten.removeAll { !isOpen($0.concept, datum: $0.datum, nu: nu) || ($0.concept.opgeslagen == nil && $0.concept.ingediend == nil && Wachtrij.gedeeld.kent($0.concept.aanvraag)) }
        // Geen begonnen training: de programma's hoeven niet gelezen te worden.
        return concepten.isEmpty ? nil : kies(concepten, programmas(voor: userId), nu: nu)
    }

    /// Mag deze training verdergaan? Een concept van voor versie 1.1 heeft geen tijdstip: dan telt alleen dat van
    /// vandaag, want ouder dan een dag kan dat niet zijn.
    static func isOpen(_ concept: Concept, datum: String, nu: Date) -> Bool {
        guard concept.begonnen else { return false }
        if concept.afgerondId != nil { guard concept.opgeslagen == TrainingRegels.onbekend else { return false } }
        else if let op = concept.ingediend, (concept.gewijzigd ?? .distantPast) <= op { return false }
        if let gewijzigd = concept.gewijzigd { return nu.timeIntervalSince(gewijzigd) < duur }
        return datum == Opmaak.iso(nu)
    }

    /// De keuze zelf, zonder toestel of scherm. `plaats` is "<programma>-<training>", zoals in de sleutel. Staan er
    /// meer open, dan die waar de klant het laatst mee bezig was.
    static func kies(_ concepten: [(plaats: String, datum: String, concept: Concept)], _ programmas: [Programma], nu: Date) -> OpenTraining? {
        let trainingen = programmas.flatMap(\.workouts)
        return concepten.filter { isOpen($0.concept, datum: $0.datum, nu: nu) }.compactMap { plaats, datum, concept -> OpenTraining? in
            guard let workout = trainingen.first(where: { "\($0.programId)-\($0.workoutId)" == plaats }) else { return nil }
            let (gedaan, totaal) = tel(workout, concept)
            return OpenTraining(workout: workout, datum: datum, gedaan: gedaan, totaal: totaal, gewijzigd: concept.gewijzigd ?? .distantPast)
        }
        .max { ($0.gewijzigd, $0.datum) < ($1.gewijzigd, $1.datum) }
    }

    static func tel(_ workout: Workout, _ concept: Concept) -> (gedaan: Int, totaal: Int) {
        // Wijzigde de coach het schema intussen, dan tellen de sets bij hun oefening, zoals op het scherm van de training zelf.
        let concept = concept.volg(workout)
        var gedaan = 0, totaal = 0
        func neem(_ sleutel: String, _ schema: Int) {
            let sets = concept.sets[sleutel] ?? []
            gedaan += sets.filter(\.volledig).count
            totaal += max(schema, sets.count)
        }
        for (i, oefening) in concept.oefeningen(workout).enumerated() { neem(String(i), Slot.aantal(oefening)) }
        for extra in concept.extra { neem("x-\(extra.id)", 1) }
        return (gedaan, totaal)
    }

    /// De laatst geladen programma's op het toestel: die van het tabblad Training, anders die van het beginscherm.
    @MainActor
    private static func programmas(voor userId: String) -> [Programma] {
        for sleutel in ["programmas", "begin-programs"] {
            if let rijen = WachtrijKopie.lees([JSON].self, sleutel: sleutel, voor: userId)?.waarde, !rijen.isEmpty { return Programma.lijst(uit: rijen) }
        }
        return []
    }

    /// Naar deze training, op het tabblad Training. De weg terug gaat naar de eerste pagina van dat tabblad.
    @MainActor
    func open(_ navigatie: Navigatie) {
        var pad = NavigationPath()
        pad.append(self)
        navigatie.paden[.training] = pad
        navigatie.tab = .training
    }
}
