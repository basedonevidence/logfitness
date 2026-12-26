// De regels van Kompas zonder scherm: de vragenlijst, de controles van de schemabouwer en het bewaren van een schema.
// Overgenomen uit de web-app, met dezelfde grenzen. De meldingen zeggen in gewone woorden wat je moet doen (nr. 5):
//   - assets/features/client/kompas-model.js   (validateIntake, de lijsten, intakeSummary, versionCount)
//   - assets/features/coach/program-domain.js  (newWorkout, prescribeExercise, validateProgramDraft)
//   - assets/services/core.js                  (validateProgramShape, saveKompasProgram, de Kompas-meldingen)
// De databank bewaakt het bewaren nog eens (guard_kompas_program in 20260911160000_kompas_access.sql): alleen
// een eigen schema met source "kompas", alleen met Kompas aan, en nooit een versie van een schema van de coach.
import Foundation

enum KompasRegels {
    struct Fout: LocalizedError { let tekst: String; var errorDescription: String? { tekst } }
    /// Iets wat de klant zelf niet kan invullen (een nummer of een status): opnieuw openen is de enige weg.
    private static var kapot: Fout { Fout(tekst: t("Er klopt iets niet aan dit schema. Ga terug naar je schema’s en open het opnieuw.")) }

    static let doelen: [(String, String)] = [("kracht", "Sterker worden"), ("spiermassa", "Spiermassa opbouwen"), ("vetverlies", "Vet verliezen"), ("conditie", "Conditie en gezondheid"), ("algemeen", "Fit blijven")]
    static let ervaring: [(String, String)] = [("beginner", "Beginner (minder dan 1 jaar)"), ("gemiddeld", "Gemiddeld (1 tot 3 jaar)"), ("gevorderd", "Gevorderd (3 jaar of meer)")]
    static let materiaal: [(String, String)] = [("gym", "Volledige gym"), ("barbell", "Barbell en rek"), ("dumbbells", "Dumbbells"), ("kettlebell", "Kettlebell"), ("machines", "Machines"), ("bands", "Weerstandsbanden"), ("lichaamsgewicht", "Alleen lichaamsgewicht")]
    static let statussen = ["concept", "actief", "afgerond", "vorig", "pauze"]
    /// Een spiergroep of soort materiaal uit de oefenlijst, zoals ze in de filters van de bibliotheek staat.
    static func keuzeNaam(_ ruw: String) -> String {
        switch ruw {
        case "bodyweight": return t("Lichaamsgewicht")
        case "overig": return t("Ander materiaal")
        default: return TrainingTekst.hoofdletter(t(ruw))
        }
    }

    static func nieuweId() -> String { UUID().uuidString.lowercased() }

    // MARK: - De vragenlijst

    struct Intake: Equatable {
        var doel = "", ervaring = "", dagen = 3, materiaal: [String] = [], beperkingen = "", wensen = ""

        init() {}
        /// De vragenlijst die bij een bewaard schema hoort (data.intake).
        init?(_ j: JSON) {
            guard j.object != nil else { return nil }
            doel = j["goal"].tekst ?? ""; ervaring = j["experience"].tekst ?? ""
            dagen = Int(j["days_per_week"].getal ?? 3); materiaal = j["equipment"].lijst.compactMap(\.tekst)
            beperkingen = j["limitations"].tekst ?? ""; wensen = j["notes"].tekst ?? ""
        }
        var json: JSON {
            ["goal": .tekst(doel), "experience": .tekst(ervaring), "days_per_week": .getal(Double(dagen)), "equipment": .lijst(materiaal.map { .tekst($0) }),
             "limitations": .tekst(beperkingen), "notes": .tekst(wensen)]
        }
    }

    /// validateIntake van kompas-model.js.
    static func controleer(_ ruw: Intake) throws -> Intake {
        var uit = ruw
        uit.doel = ruw.doel.trimmingCharacters(in: .whitespacesAndNewlines)
        uit.ervaring = ruw.ervaring.trimmingCharacters(in: .whitespacesAndNewlines)
        // Doel is optioneel sinds okt '26 (wens Max): leeg = geen specifiek doel.
        if !uit.doel.isEmpty && !doelen.contains(where: { $0.0 == uit.doel }) { throw Fout(tekst: t("Kies je doel.")) }
        if !ervaring.contains(where: { $0.0 == uit.ervaring }) { throw Fout(tekst: t("Kies je ervaring.")) }
        if !(1...7).contains(ruw.dagen) { throw Fout(tekst: t("Kies 1 tot 7 trainingsdagen per week.")) }
        var gezien = Set<String>(), lijst: [String] = []
        for m in ruw.materiaal where !gezien.contains(m) { gezien.insert(m); lijst.append(m) }
        if lijst.isEmpty || lijst.contains(where: { m in !materiaal.contains(where: { $0.0 == m }) }) { throw Fout(tekst: t("Kies minstens één soort materiaal.")) }
        uit.materiaal = lijst
        uit.beperkingen = ruw.beperkingen.trimmingCharacters(in: .whitespacesAndNewlines)
        uit.wensen = ruw.wensen.trimmingCharacters(in: .whitespacesAndNewlines)
        if uit.beperkingen.count > 600 || uit.wensen.count > 600 { throw Fout(tekst: t("Hou beperkingen en wensen elk onder 600 tekens.")) }
        return uit
    }

    /// De regel boven de bouwer: doel, dagen, ervaring en materiaal (intakeTekst van kompas-tekst.js).
    static func intakeTekst(_ i: Intake) -> String {
        func naam(_ lijst: [(String, String)], _ sleutel: String) -> String { lijst.first { $0.0 == sleutel }.map { t($0.1) } ?? sleutel }
        let ervaringKort = naam(ervaring, i.ervaring).components(separatedBy: " (").first ?? ""
        return ([naam(doelen, i.doel), t("{n} keer per week", ["n": i.dagen]), ervaringKort] + i.materiaal.map { naam(materiaal, $0) })
            .filter { !$0.isEmpty }.joined(separator: ", ")
    }

    // MARK: - Bouwstenen van een schema (program-domain.js)

    static func nieuweWorkout(naam: String) -> JSON {
        ["workout_id": .tekst(nieuweId()), "workout_name": .tekst(naam), "workout_focus": "", "duration_min": .null, "rpe_range": "", "exercises": .lijst([])]
    }

    /// Een nieuwe oefening begint met 3 × 8–12; een cardio-oefening met 1 × 20 min.
    static func voorschrift(_ o: Oefening) -> JSON {
        ["exercise_id": .tekst(o.id), "exercise_name": .tekst(o.name_nl), "spiergroep": .tekst(o.spiergroep ?? ""), "equipment": .tekst(o.equipment ?? ""),
         "sets": .getal(o.isCardio ? 1 : 3), "reps_target": .tekst(o.isCardio ? "20 min" : "8–12"), "weight_target_kg": .null, "notes": "",
         "rest_seconds": .null, "rpe_target": .null]
    }

    /// Een getal zoals JavaScript het als tekst schrijft (String(7.5) = "7.5").
    static func js(_ d: Double) -> String { d == d.rounded() && abs(d) < 1e15 ? String(Int64(d)) : String(d) }

    /// String(value ?? '') van JavaScript.
    private static func tekst(_ j: JSON) -> String {
        switch j {
        case .tekst(let s): return s
        case .getal(let d): return js(d)
        case .bool(let b): return b ? "true" : "false"
        case .null: return ""
        case .lijst(let l): return l.map(tekst).joined(separator: ",")
        case .object: return "[object Object]"
        }
    }

    /// Of een waarde in JavaScript "waar" is (!value).
    private static func waar(_ j: JSON) -> Bool {
        switch j {
        case .null: return false
        case .bool(let b): return b
        case .getal(let d): return d != 0 && !d.isNaN
        case .tekst(let s): return !s.isEmpty
        default: return true
        }
    }

    private static func tekstVeld(_ j: JSON, _ label: String, _ max: Int, verplicht: Bool = false) throws -> JSON {
        let uit = tekst(j).trimmingCharacters(in: .whitespacesAndNewlines)
        if verplicht && uit.isEmpty { throw Fout(tekst: t("{veld}: vul dit nog in.", ["veld": label])) }
        if uit.count > max { throw Fout(tekst: t("{veld}: hoogstens {max} tekens.", ["veld": label, "max": max])) }
        return .tekst(uit)
    }

    /// Number(value) van JavaScript; een komma telt als decimaalteken (het toetsenbord in het Nederlands geeft een komma).
    private static func getal(_ j: JSON) -> Double {
        switch j {
        case .getal(let d): return d
        case .bool(let b): return b ? 1 : 0
        case .tekst(let s):
            let schoon = s.trimmingCharacters(in: .whitespacesAndNewlines).replacingOccurrences(of: ",", with: ".")
            if schoon.isEmpty { return 0 }
            guard schoon.range(of: #"^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$"#, options: .regularExpression) != nil else { return .nan }
            return Double(schoon) ?? .nan
        default: return .nan
        }
    }

    private static func getalVeld(_ j: JSON, _ label: String, min: Double = 0, max: Double = 1500, geheel: Bool = false, verplicht: Bool = false) throws -> JSON {
        if j == .null || j == .tekst("") {
            if verplicht { throw Fout(tekst: t("{veld}: vul een getal in.", ["veld": label])) }
            return .null
        }
        let n = getal(j)
        if !n.isFinite || n < min || n > max || (geheel && n != n.rounded()) {
            let waarden = ["veld": label, "min": js(min), "max": Opmaak.getal(max)]
            throw Fout(tekst: geheel ? t("{veld}: vul een geheel getal in van {min} tot {max}.", waarden) : t("{veld}: vul een getal in van {min} tot {max}.", waarden))
        }
        return .getal(n)
    }

    private static func echteDatum(_ s: String) -> Bool {
        guard s.range(of: #"^\d{4}-\d{2}-\d{2}$"#, options: .regularExpression) != nil else { return false }
        var kal = Calendar(identifier: .gregorian); kal.timeZone = TimeZone(identifier: "UTC")!
        let delen = s.split(separator: "-").compactMap { Int($0) }
        guard delen.count == 3, let d = kal.date(from: DateComponents(year: delen[0], month: delen[1], day: delen[2], hour: 12)) else { return false }
        let terug = kal.dateComponents([.year, .month, .day], from: d)
        return terug.year == delen[0] && terug.month == delen[1] && terug.day == delen[2]
    }

    private static func rpeBereikOk(_ r: String) -> Bool? {
        guard let m = r.range(of: #"^(\d+(?:[.,]\d+)?)\s*(?:[-–]\s*(\d+(?:[.,]\d+)?))?$"#, options: .regularExpression) else { return nil }
        let deel = String(r[m])
        let getallen = deel.components(separatedBy: CharacterSet(charactersIn: "-–")).map { Double($0.trimmingCharacters(in: .whitespaces).replacingOccurrences(of: ",", with: ".")) ?? .nan }
        let eerste = getallen.first ?? .nan, laatste = getallen.count > 1 ? getallen[1] : eerste
        return !(eerste < 1 || laatste > 10 || eerste > laatste)
    }

    /// validateProgramDraft van program-domain.js: geeft het schema terug zoals het bewaard wordt.
    static func controleer(schema ruw: JSON) throws -> JSON {
        var p = ruw
        do { p["program_id"] = try tekstVeld(p["program_id"], "", 128, verplicht: true) } catch { throw kapot }
        p["program_name"] = try tekstVeld(p["program_name"], t("Naam van je schema"), 120, verplicht: true)
        p["description"] = try tekstVeld(p["description"], t("Beschrijving"), 4000)
        guard let status = p["status"].tekst, statussen.contains(status) else { throw kapot }
        let start = p["start_date"], eind = p["end_date"]
        if waar(start) && !echteDatum(tekst(start)) { throw Fout(tekst: t("Kies een geldige startdatum.")) }
        if waar(eind) && (!echteDatum(tekst(eind)) || (waar(start) && tekst(eind) < tekst(start))) { throw Fout(tekst: t("Kies een einddatum op of na de startdatum.")) }
        p["end_date"] = waar(eind) ? eind : ""
        p["weeks_total"] = try getalVeld(p["weeks_total"], t("Aantal weken"), min: 1, max: 104, geheel: true)
        p["workouts_per_week"] = try getalVeld(p["workouts_per_week"], t("Trainingen per week"), min: 1, max: 14, geheel: true)
        guard case .lijst(var workouts) = p["workouts"], (1...30).contains(workouts.count) else { throw Fout(tekst: t("Een schema heeft 1 tot 30 trainingen.")) }
        var ids = Set<String>()
        for wi in workouts.indices {
            var w = workouts[wi]
            let wid = tekst(w["workout_id"])
            if !waar(w["workout_id"]) || ids.contains(wid) { throw kapot }
            ids.insert(wid)
            w["workout_name"] = try tekstVeld(w["workout_name"], t("Naam van training {n}", ["n": wi + 1]), 120, verplicht: true)
            w["workout_focus"] = try tekstVeld(w["workout_focus"], t("Focus"), 1000)
            w["duration_min"] = try getalVeld(w["duration_min"], t("Duur in minuten"), min: 1, max: 600, geheel: true)
            w["rpe_range"] = try tekstVeld(w["rpe_range"], t("Hoe zwaar"), 20)
            if let bereik = w["rpe_range"].tekst, !bereik.isEmpty {
                guard let ok = rpeBereikOk(bereik) else { throw Fout(tekst: t("Hoe zwaar: vul een getal in van 1 tot 10, bijvoorbeeld 7 of 7-9.")) }
                if !ok { throw Fout(tekst: t("Hoe zwaar loopt van 1 tot 10, van laag naar hoog.")) }
            }
            guard case .lijst(var oefeningen) = w["exercises"], (1...50).contains(oefeningen.count) else { throw Fout(tekst: t("{naam}: kies 1 tot 50 oefeningen.", ["naam": w["workout_name"].tekst ?? ""])) }
            for xi in oefeningen.indices {
                var x = oefeningen[xi]
                // De melding noemt de oefening, zodat je ze in een lang schema terugvindt.
                let naam = tekst(x["exercise_name"]).trimmingCharacters(in: .whitespacesAndNewlines)
                func bij(_ veld: String) -> String { naam.isEmpty ? veld : t("{oefening}, {veld}", ["oefening": naam, "veld": veld.lowercased()]) }
                // Wat de bouwer niet toont, zoals de rusttijd (nr. 17), kan de klant ook niet verbeteren.
                do {
                    x["exercise_id"] = try tekstVeld(x["exercise_id"], "", 160, verplicht: true)
                    x["exercise_name"] = try tekstVeld(x["exercise_name"], "", 120, verplicht: true)
                    x["rest_seconds"] = try getalVeld(x["rest_seconds"], "", max: 1800, geheel: true)
                    x["notes"] = try tekstVeld(x["notes"], "", 2000)
                } catch { throw Fout(tekst: t("Er klopt iets niet bij {oefening}. Verwijder ze en voeg ze opnieuw toe.", ["oefening": naam.isEmpty ? t("oefening {n}", ["n": xi + 1]) : naam])) }
                x["sets"] = try getalVeld(x["sets"], bij(t("Sets")), min: 1, max: 30, geheel: true, verplicht: true)
                x["reps_target"] = try tekstVeld(x["reps_target"], bij(t("Herhalingen")), 40, verplicht: true)
                x["weight_target_kg"] = try getalVeld(x["weight_target_kg"], bij(t("Kg")), max: 1500)
                x["rpe_target"] = try getalVeld(x["rpe_target"], bij(t("Hoe zwaar")), min: 1, max: 10)
                oefeningen[xi] = x
            }
            w["exercises"] = .lijst(oefeningen)
            workouts[wi] = w
        }
        p["workouts"] = .lijst(workouts)
        return p
    }

    /// validateProgramShape van core.js: dezelfde vormregels als een schema van de coach.
    static func controleerVorm(_ d: JSON) throws {
        guard d.object != nil, let pid = d["program_id"].tekst, !pid.trimmingCharacters(in: .whitespaces).isEmpty, !d["workouts"].lijst.isEmpty else { throw Fout(tekst: t("Geef je schema minstens één training.")) }
        guard let naam = d["program_name"].tekst, !naam.trimmingCharacters(in: .whitespaces).isEmpty, naam.count <= 120 else { throw Fout(tekst: t("Geef je schema een naam van hoogstens 120 tekens.")) }
        guard let status = d["status"].tekst, statussen.contains(status) else { throw kapot }
        func optGetal(_ j: JSON, _ min: Double, _ max: Double, geheel: Bool = false) -> Bool {
            if j == .null || j == .tekst("") { return true }
            guard case .getal(let n) = j else { return false }
            return n.isFinite && n >= min && n <= max && (!geheel || n == n.rounded())
        }
        func optTekst(_ j: JSON, _ max: Int) -> Bool { j == .null || (j.tekst.map { $0.count <= max } ?? false) }
        if !optGetal(d["workouts_per_week"], 1, 14, geheel: true) || !optTekst(d["description"], 4000) { throw kapot }
        if !optGetal(d["weeks_total"], 1, 104, geheel: true) || d["workouts"].lijst.count > 30 { throw Fout(tekst: t("Een schema heeft 1 tot 30 trainingen.")) }
        var ids = Set<String>()
        for w in d["workouts"].lijst {
            let wid = tekst(w["workout_id"])
            guard w.object != nil, waar(w["workout_id"]), !ids.contains(wid), let wn = w["workout_name"].tekst, !wn.trimmingCharacters(in: .whitespaces).isEmpty,
                  case .lijst(let xs) = w["exercises"], !xs.isEmpty, xs.count <= 50 else { throw Fout(tekst: t("Geef elke training een naam en minstens één oefening.")) }
            ids.insert(wid)
            if !optGetal(w["duration_min"], 1, 600, geheel: true) || !optTekst(w["workout_focus"], 1000) || !optTekst(w["rpe_range"], 20) { throw kapot }
            if let r = w["rpe_range"].tekst, !r.isEmpty, rpeBereikOk(r) != true { throw Fout(tekst: t("Hoe zwaar loopt van 1 tot 10, van laag naar hoog.")) }
            for x in xs {
                let sets = x["sets"].getal ?? -1, kg = x["weight_target_kg"]
                let kgOk = kg == .null || { let n = getal(kg); return n.isFinite && n >= 0 && n <= 1500 }()
                guard x.object != nil, waar(x["exercise_id"]), case .getal = x["sets"], sets == sets.rounded(), (1...30).contains(sets),
                      !tekst(x["reps_target"]).trimmingCharacters(in: .whitespacesAndNewlines).isEmpty, kgOk else { throw Fout(tekst: t("Kijk bij elke oefening de sets, herhalingen en kg na.")) }
            }
            for x in xs where !optGetal(x["rest_seconds"], 0, 1800, geheel: true) || !optGetal(x["rpe_target"], 1, 10) || !optTekst(x["notes"], 2000) || !optTekst(x["exercise_name"], 120) {
                throw kapot
            }
        }
    }

    // MARK: - Lezen en bewaren

    /// Alle versies van alle schema's van de klant, de nieuwste eerst (listAllRecords('programs')).
    @MainActor static func alleVersies(_ sessie: Sessie) async throws -> [JSON] {
        guard let wie = sessie.tokens?.userId else { return [] }
        var rijen: [JSON] = [], offset = 0
        while true {
            let pagina = try await Rest(sessie: sessie).lees("programs", ["select": "id,data,created_at", "user_id": "eq.\(wie)", "order": "created_at.desc,id.desc", "limit": "500", "offset": String(offset)])
            rijen += pagina
            if pagina.count < 500 { break }
            offset += 500
        }
        return rijen
    }

    /// latestKompasPrograms: de recentste versie per schema, alleen de eigen Kompas-schema's.
    static func laatste(_ rijen: [JSON]) -> [JSON] {
        var gezien = Set<String>(), uit: [JSON] = []
        for rij in rijen {
            guard let id = rij["data"]["program_id"].tekst, !id.isEmpty, !gezien.contains(id) else { continue }
            gezien.insert(id)
            if rij["data"]["source"].tekst == "kompas" { uit.append(rij) }
        }
        return uit
    }

    static func versies(_ rijen: [JSON], _ programId: String) -> Int { rijen.filter { $0["data"]["program_id"].tekst == programId }.count }

    /// De meldingen van de databank (kompasMessages van core.js).
    private static func melding(_ code: String) -> String? {
        switch code {
        case "AUTH_REQUIRED": return t("Log opnieuw in.")
        case "FORBIDDEN": return t("Je hebt geen toegang tot dit schema. Log uit en opnieuw in.")
        case "PROFILE_NOT_FOUND", "CLIENT_REQUIRED": return t("Schema bouwen lukt niet met dit account. Laat het je coach weten.")
        case "VERSION_CONFLICT", "REQUEST_CONFLICT": return t("Je schema is intussen gewijzigd. Ga terug naar je schema’s en open het opnieuw.")
        case "VALIDATION": return t("Kijk na of alles ingevuld is en probeer opnieuw.")
        case "KOMPAS_REQUIRED": return t("Kompas is nog niet actief voor jouw account. Vraag je coach om Kompas in te schakelen.")
        case "KOMPAS_SOURCE_REQUIRED", "PROGRAM_NOT_OWNED": return t("Dit programma is door je coach gemaakt. Maak een eigen Kompas-schema of vraag je coach om een aanpassing.")
        case "KOMPAS_TARGET_FIELDS": return t("Alleen je voedingsdoelen kun je zelf aanpassen. Fase, focus en afspraken beheert je coach.")
        default: return nil
        }
    }

    /// saveKompasProgram van core.js: een nieuwe rij in programs (een nieuwe versie van hetzelfde program_id).
    /// Een tweede poging met dezelfde request_id maakt geen tweede versie: dan komt de eerste rij terug.
    @MainActor static func bewaar(_ data: JSON, _ sessie: Sessie) async throws -> JSON {
        guard let wie = sessie.tokens?.userId else { throw Fout(tekst: t("Log opnieuw in.")) }
        guard let aanvraag = data["request_id"].tekst,
              aanvraag.range(of: #"^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$"#, options: [.regularExpression, .caseInsensitive]) != nil
        else { throw kapot }
        var payload = data
        payload["source"] = "kompas"
        try controleerVorm(payload)
        let rij: JSON = ["user_id": .tekst(wie), "data": payload]
        let (status, antwoord) = try await KompasNet.stuur(sessie, "programs", methode: "POST", vraag: ["select": "*"], body: rij)
        if (200...299).contains(status), let eerste = antwoord.lijst.first { return eerste }
        if (200...299).contains(status) { throw Fout(tekst: t("We weten niet of je schema bewaard is. Ga terug naar je schema’s en kijk het na.")) }
        if antwoord["code"].tekst == "23505" {
            let (s2, bestaand) = try await KompasNet.stuur(sessie, "programs", methode: "GET", vraag: ["select": "*", "user_id": "eq.\(wie)", "data->>request_id": "eq.\(aanvraag)"], body: nil)
            guard (200...299).contains(s2), let eerste = bestaand.lijst.first else { throw Fout(tekst: t("We weten niet of je schema bewaard is. Ga terug naar je schema’s en kijk het na.")) }
            return eerste
        }
        throw Fout(tekst: fout(antwoord, terugval: t("Bewaren lukt nu niet. Probeer opnieuw.")))
    }

    /// kompasError van core.js: de code van de databank wordt de tekst voor de klant.
    private static func fout(_ antwoord: JSON, terugval: String) -> String {
        let bericht = antwoord["message"].tekst ?? "", code = antwoord["code"].tekst ?? ""
        if let tekst = melding(bericht) { return tekst }
        if code == "42501", let tekst = melding("FORBIDDEN") { return tekst }
        if code == "42883" || code == "PGRST202" { return t("Kompas is hier nog niet beschikbaar.") }
        return terugval
    }
}

/// Een verzoek aan de databank dat ook de foutcode teruggeeft (Rest in Net.swift slikt die bij een weigering in).
@MainActor
enum KompasNet {
    static func stuur(_ sessie: Sessie, _ tabel: String, methode: String, vraag: [String: String], body: JSON?) async throws -> (Int, JSON) {
        do { return try await poging(sessie, tabel, methode, vraag, body, token: sessie.geldigToken()) }
        catch let f as AppFout where f.status == 401 { return try await poging(sessie, tabel, methode, vraag, body, token: sessie.vernieuw().access) }
    }

    private static func poging(_ sessie: Sessie, _ tabel: String, _ methode: String, _ vraag: [String: String], _ body: JSON?, token: String) async throws -> (Int, JSON) {
        let config = try await RuntimeConfig.haal()
        guard var delen = URLComponents(string: config.supabaseUrl + "/rest/v1/" + tabel) else { throw AppFout(t("De app kan de server niet bereiken. Probeer opnieuw.")) }
        if !vraag.isEmpty { delen.queryItems = vraag.sorted { $0.key < $1.key }.map { URLQueryItem(name: $0.key, value: $0.value) } }
        delen.percentEncodedQuery = delen.percentEncodedQuery?.replacingOccurrences(of: "+", with: "%2B")
        var verzoek = URLRequest(url: delen.url!)
        verzoek.httpMethod = methode
        verzoek.timeoutInterval = 20
        verzoek.cachePolicy = .reloadIgnoringLocalCacheData
        verzoek.setValue(config.supabasePublishableKey, forHTTPHeaderField: "apikey")
        verzoek.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        if let body {
            verzoek.setValue("application/json", forHTTPHeaderField: "Content-Type")
            verzoek.setValue("return=representation", forHTTPHeaderField: "Prefer")
            verzoek.httpBody = try JSONEncoder().encode(body)
        }
        let data: Data, antwoord: URLResponse
        do { (data, antwoord) = try await URLSession.shared.data(for: verzoek) }
        catch { throw AppFout(t("Geen verbinding. Kijk je internet na en probeer opnieuw.")) }
        let status = (antwoord as? HTTPURLResponse)?.statusCode ?? 0
        let inhoud = (try? JSONDecoder().decode(JSON.self, from: data)) ?? .null
        // Een verlopen aanmelding: één keer opnieuw met een vernieuwd token. Een weigering van een regel (42501) niet.
        if status == 401 && inhoud["code"].tekst != "42501" { throw AppFout(t("Log opnieuw in."), status: 401) }
        return (status, inhoud)
    }
}
