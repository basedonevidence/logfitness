// Een oefening zoeken in de oefenlijst (ruim 5.000 oefeningen): dezelfde regels als de web-app
// (assets/features/oefening-zoek.js).
//  - Elk woord van de zoekvraag moet ergens passen: in de naam, de spiergroep, de spieren of het materiaal.
//  - Nederlandse woorden vinden de Engelse namen (halter, kabel, opdrukken, bankdrukken ...); een woord past
//    vanaf het begin van een woord: "rug" vindt geen "shrug".
//  - De beste treffer staat bovenaan: eerst de naam die precies klopt, dan de basisoefening met de minste
//    woorden erbij, dan wat alle woorden in de naam heeft, dan wat alleen op spier of materiaal past.
import Foundation

@MainActor
enum TrainingZoek {
    private struct Tekst { let naam: String; let naamDicht: String; let eerste: String; let hoofd: String; let erbij: String }
    private static var teksten: [String: Tekst] = [:]

    static func plat(_ tekst: String) -> String {
        let vlak = tekst.folding(options: [.diacriticInsensitive, .caseInsensitive], locale: Locale(identifier: "en_US_POSIX")).lowercased()
        var uit = "", spatie = false
        for teken in vlak.unicodeScalars {
            let ok = (teken.value >= 97 && teken.value <= 122) || (teken.value >= 48 && teken.value <= 57) || teken == "°"
            if ok { if spatie && !uit.isEmpty { uit.append(" ") }; uit.unicodeScalars.append(teken); spatie = false } else { spatie = true }
        }
        return uit
    }

    /// Wat een woord van de klant ook mag betekenen. Links het woord, rechts wat in de lijst staat.
    private static let anders: [String: [String]] = [
        "halter": ["dumbbell", "barbell"], "halters": ["dumbbell", "barbell"], "dumbbell": ["dumbbells"], "dumbell": ["dumbbell"], "stang": ["barbell", "bar"], "kabel": ["cable"], "kabels": ["cable"],
        "elastiek": ["band"], "weerstandsband": ["band"], "toestel": ["machine"], "apparaat": ["machine"], "bal": ["ball", "fitnessbal"], "gewichtsschijf": ["plate"], "schijf": ["plate"],
        "lichaamsgewicht": ["bodyweight"], "bank": ["bench"], "touw": ["rope"], "ringen": ["ring"], "kettlebel": ["kettlebell"],
        "chest": ["borst"], "back": ["rug"], "legs": ["benen"], "glutes": ["billen"], "bil": ["billen"], "shoulders": ["schouders"], "schouder": ["schouders"], "arms": ["armen"], "arm": ["armen"],
        "abs": ["core", "buik"], "buikspieren": ["core", "buik"], "buik": ["core", "buik"], "calves": ["kuiten"], "kuit": ["kuiten"], "neck": ["nek"], "been": ["benen"],
        "rekken": ["mobiliteit", "stretch"], "stretchen": ["mobiliteit", "stretch"], "stretching": ["mobiliteit", "stretch"], "losmaken": ["mobiliteit", "roll"], "mobility": ["mobiliteit"],
        "opdrukken": ["push up", "pushup"], "optrekken": ["pull up", "pullup"], "pushup": ["push up"], "pushups": ["push up"], "pullup": ["pull up"], "pullups": ["pull up"], "chinup": ["chin up"], "situp": ["sit up"], "situps": ["sit up"], "stepup": ["step up"],
        "rug": ["bovenrug", "onderrug", "lats"], "kniebuiging": ["squat"], "uitvalspas": ["lunge"], "roeien": ["row"], "planken": ["plank"], "lopen": ["run", "lopen"],
        "bovenbenen": ["quadriceps", "hamstrings"], "dijen": ["quadriceps", "hamstrings"], "onderrug": ["onderrug"], "bovenrug": ["bovenrug"], "bicep": ["biceps"], "tricep": ["triceps"],
        "quads": ["quadriceps"], "hams": ["hamstrings"], "lat": ["lats"], "onderarm": ["onderarmen"],
        "bankdrukken": ["bench press"], "bankdruk": ["bench press"], "schouderdrukken": ["shoulder press", "overhead press"], "drukken": ["press"], "beenpers": ["leg press"], "beendrukken": ["leg press"],
        "kniebuigen": ["squat"], "kniebuigingen": ["squat"], "squatten": ["squat"], "uitvalspassen": ["lunge"], "deadliften": ["deadlift"], "dippen": ["dip"], "curlen": ["curl"],
        "beenstrekken": ["leg extension"], "beenbuigen": ["leg curl"], "beenheffen": ["leg raise"], "kuitheffen": ["calf raise"], "heffen": ["raise"], "schouderophalen": ["shrug"],
        "brug": ["bridge"], "bruggetje": ["bridge"], "heupbrug": ["glute bridge", "hip bridge"], "bilbrug": ["glute bridge", "hip bridge"], "hangen": ["hang"], "trekken": ["pull"], "duwen": ["push"],
        "springen": ["jump"], "sprong": ["jump"], "touwtjespringen": ["jump rope", "rope jump"], "touwspringen": ["jump rope", "rope jump"], "fietsen": ["bike", "bicycle", "cycling"], "wandelen": ["walk"], "sprinten": ["sprint"],
        "zittend": ["seated"], "staand": ["standing"], "liggend": ["lying"], "schuin": ["incline"], "omgekeerd": ["reverse"], "breed": ["wide"], "smal": ["close", "narrow"], "zijwaarts": ["lateral", "side"],
        "eenbenig": ["single leg", "one leg"], "eenarmig": ["single arm", "one arm"],
        "bilspieren": ["billen"], "borstspieren": ["borst"], "rugspieren": ["bovenrug", "onderrug", "lats"], "beenspieren": ["benen"], "armspieren": ["armen"], "schouderspieren": ["schouders"], "kuitspieren": ["kuiten"], "nekspieren": ["nek"],
        "medicijnbal": ["medicine ball"], "schuimrol": ["foam roller"], "foamroller": ["foam roller"], "gewichten": ["dumbbell", "barbell", "weighted"],
    ]
    private static let geenEnkelvoud: Set<String> = ["lats", "hams", "abs", "delts", "plus", "bus"]
    private static let spierwoord: Set<String> = ["borst", "rug", "bovenrug", "onderrug", "lats", "benen", "billen", "schouders", "armen", "core", "buik", "kuiten", "nek", "quadriceps", "hamstrings", "biceps", "triceps", "onderarmen", "mobiliteit"]

    /// Een meervoud vindt ook het enkelvoud: "lunges" vindt "Lunge", "crunches" vindt "Crunch".
    private static func enkelvoud(_ woord: String) -> String {
        guard woord.count >= 4, woord.hasSuffix("s"), !woord.hasSuffix("ss"), !geenEnkelvoud.contains(woord) else { return "" }
        if woord.hasSuffix("ches") || woord.hasSuffix("shes") || woord.hasSuffix("xes") || woord.hasSuffix("sses") { return String(woord.dropLast(2)) }
        return String(woord.dropLast())
    }

    /// "push ups", "pull-ups" en "sit ups" zijn dezelfde vraag als "push up", "pull up" en "sit up".
    private static func zonderUps(_ vraag: String) -> String {
        vraag.replacingOccurrences(of: #"\b(push|pull|chin|sit|step|press|muscle|get) ups\b"#, with: "$1 up", options: .regularExpression)
    }

    private static func tekst(_ o: Oefening) -> Tekst {
        if let klaar = teksten[o.id] { return klaar }
        let en = (o.name_en ?? "") != o.name_nl ? (o.name_en ?? "") : ""
        let uit = Tekst(naam: plat("\(o.name_nl) \(en)"), naamDicht: plat(o.name_nl.replacingOccurrences(of: "-", with: "")), eerste: plat(o.name_nl),
                        hoofd: plat(([o.spiergroep ?? ""] + (o.spieren ?? [])).joined(separator: " ")),
                        erbij: plat(([o.equipment ?? ""] + (o.secundair ?? [])).joined(separator: " ")))
        teksten[o.id] = uit
        return uit
    }

    private static func begint(_ tekst: String, _ woord: String) -> Bool { tekst.hasPrefix(woord) || tekst.contains(" \(woord)") }

    /// Hoe goed een oefening op de zoekvraag past: 0 = niet, hoger = beter.
    private static func score(_ o: Oefening, vraag: String, woorden: [String]) -> Double {
        let t = tekst(o)
        let aaneen = woorden.count > 1 ? vraag.replacingOccurrences(of: " ", with: "") : ""
        let alsEenWoord = !aaneen.isEmpty && (begint(t.naam, aaneen) || begint(t.naamDicht, aaneen))
        var score = 0.0, inNaam = true, heleWoorden = 0.0
        let omringd = " \(t.naam) "
        func heelWoord(_ k: String) -> Bool { [k, "\(k)s", "\(k)es"].contains { omringd.contains(" \($0) ") } }
        for woord in woorden {
            let enkel = enkelvoud(woord)
            var kandidaten = [woord] + (anders[woord] ?? [])
            if !enkel.isEmpty { kandidaten += [enkel] + (anders[enkel] ?? []) }
            // In de naam telt het woord zoals getypt, of een vertaling die geen spierwoord is (halter → dumbbell).
            let voorNaam = kandidaten.enumerated().filter { $0.offset == 0 || $0.element == enkel || !spierwoord.contains($0.element) }.map(\.element)
            // Een spierwoord moet er als heel woord staan: "rug" vindt geen "Rugslag".
            if voorNaam.contains(where: { spierwoord.contains($0) ? heelWoord($0) : begint(t.naam, $0) || begint(t.naamDicht, $0) }) {
                score += 4
                // Het hele woord weegt zwaarder dan het begin van een woord: "row" hoort bij "Barbell Row", niet bij "Rowing".
                if voorNaam.contains(where: heelWoord) { heleWoorden += 1 }
            }
            // Een oefening die voor die spier dient, gaat voor een oefening waar ze alleen meehelpt.
            else if kandidaten.contains(where: { begint(t.hoofd, $0) }) { score += 2; inNaam = false }
            else if kandidaten.contains(where: { begint(t.erbij, $0) }) { score += 1; inNaam = false }
            else if alsEenWoord { score += 3 }
            else { return 0 }
        }
        // De naam die klopt of ermee begint weegt het zwaarst, ook als de klant het meervoud typte.
        let vormen = [vraag, woorden.map { enkelvoud($0).isEmpty ? $0 : enkelvoud($0) }.joined(separator: " ")]
        if vormen.contains(t.eerste) { score += 20 }
        else if vormen.contains(where: { t.eerste.hasPrefix($0) }) { score += 4.2 }
        else if vormen.contains(where: { begint(t.naam, $0) || begint(t.naamDicht, $0) }) { score += 4 }
        let eigen = o.source == nil
        if inNaam {
            // Wie een oefening bij naam zoekt, wil eerst de basisoefening, met de minste woorden erbij.
            let gevraagd = Set(vormen.joined(separator: " ").split(separator: " ").map(String.init))
            let erbij = t.eerste.split(separator: " ").map(String.init).filter { !gevraagd.contains($0) && !gevraagd.contains(enkelvoud($0)) }.count
            score += heleWoorden + (eigen ? 3 : o.source == "workout-guide" ? 1.5 : 0) - 0.5 * Double(min(erbij, 6))
        } else if eigen { score += 0.3 }
        // Bij gelijke stand gaat een oefening met tekening voor.
        return score + ((o.art ?? "").isEmpty ? 0 : 0.5)
    }

    /// De oefeningen die passen, de beste eerst. Zonder zoekvraag blijft de volgorde van de lijst.
    static func zoek(_ lijst: [Oefening], _ zoekvraag: String) -> [Oefening] {
        let vraag = zonderUps(plat(zoekvraag))
        guard !vraag.isEmpty else { return lijst }
        let woorden = vraag.split(separator: " ").map(String.init)
        var gevonden: [(Double, Oefening)] = []
        for o in lijst { let s = score(o, vraag: vraag, woorden: woorden); if s > 0 { gevonden.append((s, o)) } }
        return gevonden.sorted { a, b in
            if a.0 != b.0 { return a.0 > b.0 }
            if a.1.name_nl.count != b.1.name_nl.count { return a.1.name_nl.count < b.1.name_nl.count }
            return a.1.name_nl < b.1.name_nl
        }.map(\.1)
    }
}
