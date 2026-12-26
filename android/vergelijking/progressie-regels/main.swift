// Laat de rekenregels van de iPhone-app (ios/MDKLoggen/ProgressieRekenen.swift, het echte bestand) verzonnen gegevens
// uitrekenen: de staven en gemiddelden van je voeding, de lange lijnen van "Van begin tot nu" en de schaal ernaast.
// ProgressieRekenenTest legt daar de uitkomst van de Android-app naast. Opnieuw maken na een wijziging, in de map van de repo:
//   swiftc -o /tmp/regels android/vergelijking/progressie-regels/main.swift ios/MDKLoggen/JSON.swift ios/MDKLoggen/ProgressieRekenen.swift
//   /tmp/regels > android/app/src/test/resources/progressie-regels.json
import Foundation

// Wat het Swift-bestand uit de rest van de app nodig heeft; voor deze regels telt het niet mee.
enum Taal { case nl; static let nu = Taal.nl; var locale: Locale { Locale(identifier: "nl_BE") }; var engels: Bool { false } }
func t(_ s: String, _ w: [String: String] = [:]) -> String { w.reduce(s) { $0.replacingOccurrences(of: "{\($1.key)}", with: $1.value) } }
func meervoud(_ n: Int, _ een: String, _ meer: String) -> String { n == 1 ? een : meer.replacingOccurrences(of: "{n}", with: String(n)) }
enum Opmaak { static func getal(_ v: Double, decimalen: Int = 1) -> String { String(v) } }

struct Toeval {
    var s: UInt64
    mutating func tot(_ n: Int) -> Int { s = s &* 6364136223846793005 &+ 1442695040888963407; return Int((s >> 33) % UInt64(n)) }
}
func tekst(_ d: Double?) -> String { d.map { $0 == $0.rounded() ? String(Int($0)) : String($0) } ?? "-" }
func tekst(_ m: PMacros) -> String { [m.kcal, m.eiwit, m.kh, m.vet, m.vezels].map { tekst($0) }.joined(separator: "/") }
func tekst(_ p: [PLang]) -> String { p.map { "\($0.datum)=\(tekst($0.waarde))" }.joined(separator: " ") }
func tekst(_ s: PStap) -> String { switch s { case .dag: return "DAG"; case .week: return "WEEK"; case .maand: return "MAAND" } }
func json(_ x: Any) -> [JSON] { try! JSONDecoder().decode([JSON].self, from: JSONSerialization.data(withJSONObject: x)) }

// Hoeveel gevallen: `regels 60` maakt er meer, om één keer breed na te kijken.
let aantal = CommandLine.arguments.dropFirst().first.flatMap(Int.init) ?? 12
let vandagen = ["2026-12-23", "2026-03-01", "2024-02-29", "2027-01-04", "2026-01-01", "2026-06-30"], spreiding = [3, 12, 40, 95, 200, 430, 25], dichtheid = [90, 50, 20, 70, 8]
let namen = ["kcal", "eiwit", "kh", "vet", "vezels"], hoogste = [9000, 600, 900, 400, 150]
var z = Toeval(s: 20261223), gevallen: [[String: Any]] = [], schalen: [[Any]] = []

for n in 0..<aantal {
    let vandaag = vandagen[n % vandagen.count], ver = spreiding[n % spreiding.count], dicht = dichtheid[n % dichtheid.count]
    // Een maaltijd is [dag, [[kcal, eiwit, kh, vet, vezels], …]], een training [dag, [[kg, herhalingen], …]], een weging [dag, kg].
    var maaltijden: [[Any]] = [], trainingen: [[Any]] = [], wegingen: [[Any]] = []
    for terug in 0...ver {
        let dag = PDag.terug(vandaag, terug)
        // Soms is er enkel iets van vandaag, soms net niets.
        if n % 9 == 4 && terug > 0 || n % 7 == 6 && terug == 0 { continue }
        if z.tot(100) < dicht { for _ in 0...z.tot(2) { maaltijden.append([dag, (0..<z.tot(3)).map { _ in hoogste.map { Double(z.tot($0)) / 10 } }]) } }
        if z.tot(100) < dicht / 2 { trainingen.append([dag, (0..<z.tot(4)).map { _ in [Double(z.tot(400)) / 4, Double(z.tot(14))] }]) }
        if z.tot(100) < dicht / 3 { wegingen.append([dag, 70 + Double(z.tot(200)) / 10]) }
    }
    // Een dag die nog moet komen en een datum die niet bestaat, horen nergens mee te tellen.
    maaltijden += [[PDag.terug(vandaag, -2), [[5000.0, 1, 1, 1, 1]]], ["2026-13-40", [[5000.0, 1, 1, 1, 1]]]]; trainingen.append([PDag.terug(vandaag, -1), [[100.0, 5.0]]])

    let voeding = json(maaltijden.map { ["log_date": $0[0], "data": ["items": ($0[1] as! [[Double]]).map { w in Dictionary(uniqueKeysWithValues: zip(namen, w)) }]] as [String: Any] })
    let training = json(trainingen.map { ["log_date": $0[0], "data": ["sets": ($0[1] as! [[Double]]).map { ["weight_kg": $0[0], "reps": $0[1]] }]] as [String: Any] })
    let gewicht = PRekenen.reeks("gewicht", metingen: json(wegingen.map { ["log_date": $0[0], "data": ["weight": $0[1]]] as [String: Any] }), dagboek: [], vandaag: vandaag)
    let alles = PRekenen.voedingDagen(voeding, vandaag: vandaag), lang = PRekenen.langTraining(training, vandaag: vandaag)
    var uit = ["dagen \(alles)"]
    for dagen in [30, 90, max(1, alles)] {
        uit.append("gemiddeld \(dagen) \(PRekenen.voedingGemiddeld(voeding, vandaag: vandaag, dagen: dagen).map { tekst($0) } ?? "-")")
        uit.append("staven \(dagen) \(tekst(PRekenen.voedingStap(dagen))) " + PRekenen.voedingStaven(voeding, vandaag: vandaag, dagen: dagen).map { "\($0.start):\(tekst($0.macros)):\($0.gelogd):\($0.nu):\($0.nogNiet)" }.joined(separator: " "))
    }
    uit += ["gewicht " + tekst(PRekenen.langGewicht(gewicht, vandaag: vandaag)), "volume " + tekst(lang.volume), "aantal " + tekst(lang.aantal)]
    gevallen.append(["vandaag": vandaag, "voeding": maaltijden, "training": trainingen, "gewicht": wegingen, "uit": uit])
}
// Een schaal is [laagste, hoogste, vanaf nul, uitkomst].
for _ in 0..<(aantal * 10) {
    let laag = Double(z.tot(20000)) / 100, hoog = laag + Double(z.tot(100_000)) / Double([1, 10, 100, 1000][z.tot(4)]), nul = z.tot(2) == 0
    schalen.append([laag, hoog, nul, PRekenen.schaal(laag, hoog, vanNul: nul)])
}
// Een gewicht dat amper beweegt, tot 3 kg: onder 2 kg houdt de schaal ruimte over.
for _ in 0..<(aantal * 5) {
    let laag = 50 + Double(z.tot(700)) / 10, hoog = laag + Double(z.tot(31)) / 10
    schalen.append([laag, hoog, false, PRekenen.schaal(laag, hoog, vanNul: false)])
}
FileHandle.standardOutput.write(try! JSONSerialization.data(withJSONObject: ["gevallen": gevallen, "schalen": schalen], options: [.sortedKeys, .withoutEscapingSlashes]))
