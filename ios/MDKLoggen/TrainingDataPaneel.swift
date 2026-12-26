// "Mijn training-data" van een Kompas-lid (nr. 26, data-panel.js op web), onder Progressie, Training: je totale volume
// per training, één oefening over je trainingen heen, en je eigen schema. Tot versie 1.0 stond dit blok onder Training.
import SwiftUI

/// Eén gelogde training, zoals dit blok ze nodig heeft (data-panel-model.js, sessionShape).
struct TrainingSessie {
    struct Deel { let naam: String; let kg: Double; let reps: Double; let minuten: Double; let volume: Double }
    let datum: String
    let workoutId: String
    let label: String
    let volume: Double
    let oefeningen: [Deel]

    init(_ rij: JSON) {
        let data = rij["data"], sets = data["sets"].lijst
        datum = PRekenen.datumVan(rij)
        workoutId = data["workout_id"].idTekst ?? data["workout_name"].tekst ?? ""
        label = data["workout_name"].tekst ?? data["workout_id"].idTekst ?? t("Training")
        volume = Self.volume(sets)
        var volgorde: [String] = [], groepen: [String: [JSON]] = [:]
        for set in sets {
            let naam = set["exercise_name"].tekst ?? set["exercise_id"].idTekst ?? t("Oefening")
            if groepen[naam] == nil { volgorde.append(naam) }
            groepen[naam, default: []].append(set)
        }
        oefeningen = volgorde.map { naam in
            let eigen = groepen[naam] ?? []
            // De beste set is de zwaarste; even zwaar, dan die met de meeste herhalingen.
            let lijst = eigen.map { (kg: $0["weight_kg"].getal ?? $0["kg"].getal ?? 0, reps: $0["reps"].getal ?? $0["reps_done"].getal ?? 0) }
            let beste = lijst.max { ($0.kg, $0.reps) < ($1.kg, $1.reps) }
            return Deel(naam: naam, kg: beste?.kg ?? 0, reps: beste?.reps ?? 0, minuten: eigen.compactMap { $0["duration_min"].getal }.max() ?? 0, volume: Self.volume(eigen))
        }
    }

    /// Het totale volume van een reeks sets: gewicht maal herhalingen, afgerond (training-rekenen.js, volumeVan).
    static func volume(_ sets: [JSON]) -> Double {
        var som = 0.0
        for set in sets {
            guard let kg = set["weight_kg"].getal ?? set["kg"].getal, let reps = set["reps"].getal ?? set["reps_done"].getal, kg > 0, reps > 0 else { continue }
            som += kg * reps
        }
        return som.rounded()
    }
}

struct TrainingDataPaneel: View {
    @EnvironmentObject private var sessie: Sessie
    @EnvironmentObject private var navigatie: Navigatie
    /// De trainingen, als het scherm ze al heeft; anders haalt dit blok ze zelf.
    var trainingen: [JSON]?
    @State private var eigen: [JSON]?
    @State private var fout: String?
    @State private var training = ""
    @State private var oefening = ""
    @State private var besteSet = true
    @State private var concept = false

    private typealias Punt = (datum: String, waarde: Double)
    /// Veertig trainingen diep: genoeg geschiedenis voor je oefeningen. Oudste eerst.
    private var sessies: [TrainingSessie]? { (trainingen ?? eigen).map { $0.prefix(40).map(TrainingSessie.init).filter { !$0.datum.isEmpty }.reversed() } }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            ProgressieKopje(t("Mijn training-data"))
            if let sessies {
                if sessies.isEmpty { ProgressieKaartje { ProgressieRegel(t("Nog geen trainingen gelogd. Rond er een af en ze verschijnt hier.")) } }
                else { perTraining(sessies); perOefening(sessies) }
            } else if let fout { ProgressieFout(tekst: fout) { self.fout = nil; Task { await laad() } } }
            else { ProgressieLadend() }
            schema
        }
        .task { await laad() }
    }

    // MARK: per training

    /// Eén keuze per training, de laatste eerst.
    private func soorten(_ sessies: [TrainingSessie]) -> [ProgressieKeuzeVeld.Optie] {
        var gezien = Set<String>()
        return sessies.reversed().compactMap { gezien.insert($0.workoutId).inserted ? .init(id: $0.workoutId, naam: $0.label) : nil }
    }
    @ViewBuilder private func perTraining(_ sessies: [TrainingSessie]) -> some View {
        let soorten = self.soorten(sessies), lijst = training.isEmpty ? sessies : sessies.filter { $0.workoutId == training }
        let punten = lijst.map { ($0.datum, $0.volume) as Punt }.suffix(12)
        ProgressieKaartje(kop: t("Totaal volume per training")) {
            if soorten.count > 1 {
                ProgressieKeuzeVeld(label: t("Kies een training"), opties: [.init(id: "", naam: t("Alle trainingen"))] + soorten, keuze: training) { training = $0 }.padding(.top, 8)
            }
            staven(Array(punten), t("Totaal volume per training"))
        }
    }
    /// `verloop`: per oefening loopt er een stippellijn over de toppen, en staat je laatste keer erboven.
    @ViewBuilder private func staven(_ punten: [Punt], _ naam: String, verloop: Bool = false) -> some View {
        if let eerste = punten.first, let laatste = punten.last {
            let teken = punten.count > 1 && punten.contains { $0.waarde > 0 }
            if verloop || !teken { ProgressieUitleg(tekst: t("laatste keer {kg}", ["kg": "\(ProgressieTekst.heel(laatste.waarde)) kg"])).padding(.top, 10) }
            if teken {
                ProgressieStaven(staven: punten.enumerated().map { .init(waarde: $0.element.waarde, nu: $0.offset == punten.count - 1, lees: "\(ProgressieTekst.heel($0.element.waarde)) kg", bij: ProgressieTekst.kort($0.element.datum)) },
                                 label: "\(naam): " + punten.map { "\(ProgressieTekst.heel($0.waarde)) kg" }.joined(separator: ", "),
                                 links: ProgressieTekst.datumVooraan(eerste.datum), rechts: ProgressieTekst.datum(laatste.datum), toppen: verloop).padding(.bottom, 14)
            } else { Color.clear.frame(height: 12) }
        }
    }

    // MARK: per oefening

    @ViewBuilder private func perOefening(_ sessies: [TrainingSessie]) -> some View {
        let namen = sessies.reversed().reduce(into: [String]()) { uit, s in for o in s.oefeningen where !uit.contains(o.naam) { uit.append(o.naam) } }
        let naam = namen.contains(oefening) ? oefening : namen.first ?? ""
        ProgressieKaartje(kop: t("Per oefening")) {
            if namen.isEmpty { ProgressieRegel(t("Nog geen gelogde oefeningen. Rond een training af en vergelijk hier.")) } else {
                ProgressieKeuzeVeld(label: t("Kies een oefening"), opties: namen.map { .init(id: $0, naam: $0) }, keuze: naam) { oefening = $0 }.padding(.top, 8)
                ProgressieKeuzes(opties: [(true, t("Beste set")), (false, t("Totaal volume"))], keuze: besteSet, label: t("Weergave")) { besteSet = $0 }.padding(.top, 8)
                verloop(sessies, naam)
            }
        }
    }
    @ViewBuilder private func verloop(_ sessies: [TrainingSessie], _ naam: String) -> some View {
        let keren = sessies.compactMap { s in s.oefeningen.first { $0.naam == naam }.map { (datum: s.datum, deel: $0) } }.suffix(12)
        // Bij cardio staan de minuten op de lijn, anders de kilo's, en op je eigen gewicht de herhalingen.
        let soort = keren.contains { $0.deel.minuten > 0 } ? "min" : keren.contains { $0.deel.kg > 0 } ? "kg" : "reps"
        let punten = keren.map { ($0.datum, !besteSet ? $0.deel.volume : soort == "min" ? $0.deel.minuten : soort == "kg" ? $0.deel.kg : $0.deel.reps) as Punt }.filter { !besteSet || $0.waarde > 0 }
        if punten.count < 2 { ProgressieRegel(t("Je deed deze oefening nog maar één keer. Na de volgende keer zie je hier je lijn.")) }
        else if !besteSet {
            if punten.contains(where: { $0.waarde > 0 }) { staven(punten, t("Totaal volume"), verloop: true) } else { ProgressieRegel(t("Van deze oefening staan er geen kilo’s.")) }
        } else if let vlak = PRekenen.waardeVlak(punten.map(\.waarde), doel: nil), let eerste = punten.first, let laatste = punten.last {
            let tekst: (Double) -> String = { soort == "min" ? t("{n} min", ["n": PRekenen.nl($0)]) : soort == "kg" ? "\(PRekenen.nl($0)) kg" : PRekenen.recordTekst("reps", PWaarde(waarde: $0)) }
            ProgressieLijn(vlak: vlak, label: t("{naam}: van {eerste} op {van} naar {laatste} op {tot}", ["naam": naam, "eerste": tekst(eerste.waarde), "laatste": tekst(laatste.waarde), "van": ProgressieTekst.datum(eerste.datum), "tot": ProgressieTekst.datum(laatste.datum)]),
                           links: ProgressieTekst.datumVooraan(eerste.datum), rechts: ProgressieTekst.datum(laatste.datum), waarden: (tekst(eerste.waarde), tekst(laatste.waarde)), lees: punten.map { (tekst($0.waarde), ProgressieTekst.kort($0.datum)) }).padding(.bottom, 14)
        }
    }

    // MARK: je eigen schema

    private var schema: some View {
        VStack(alignment: .leading, spacing: 0) {
            ProgressieKopje(t("Eigen schema"))
            if concept { ProgressieUitleg(tekst: t("Je hebt een schema dat nog niet af is. Open het, werk het af en zet het zelf actief.")).padding(.top, 6).padding(.horizontal, 2) }
            Button(concept ? t("Werk je schema af") : t("Schema bouwen")) { navigatie.open(.kompas) }.buttonStyle(TweedeKnop()).padding(.top, 10)
        }
    }

    private func laad() async {
        guard let wie = sessie.tokens?.userId else { return }
        let rest = Rest(sessie: sessie)
        if trainingen == nil {
            do { eigen = try await rest.lees("workout_logs", ["select": "id,log_date,data", "user_id": "eq.\(wie)", "order": "log_date.desc,id.desc", "limit": "40"]); fout = nil } catch {
                guard (error as? AppFout)?.status != 401 else { return }
                if eigen == nil { fout = error.localizedDescription }
            }
        }
        // Staat er een Kompas-schema dat nog niet af is? Lukt dat lezen niet, dan blijft de knop gewoon staan.
        guard let rijen = try? await rest.lees("programs", ["select": "id,data,created_at", "user_id": "eq.\(wie)", "order": "created_at.desc,id.desc", "limit": "500"]) else { return }
        var gezien = Set<String>()
        concept = rijen.contains { rij in
            guard let id = rij["data"]["program_id"].tekst, gezien.insert(id).inserted else { return false }
            return rij["data"]["source"].tekst == "kompas" && rij["data"]["status"].tekst == "concept"
        }
    }
}
