// Jouw MDK'tje: een schermafbeelding van een andere app overnemen (mdktje-scherm.js en mdktje-overname.js).
// De kaart toont wat er op het scherm stond en bij welke dag het hoort. De klant kijkt het na, past aan waar nodig en
// tikt op Bewaren: pas dan gaat er iets naar zijn logboek, in dezelfde vorm als de web-app.
//  - voeding  -> nutrition_logs, één maaltijd per soort maaltijd op het scherm (bron "schermafbeelding");
//  - dag      -> de check-in van die dag (daily_logs): alleen de gelezen velden, de rest blijft staan;
//  - meting   -> body_metrics (type "tanita"), de rest van een bestaande meting blijft staan;
//  - training -> workout_logs, zonder schema.
// Staat er voor die dag al iets anders (of hetzelfde), dan zegt de kaart het eerst en vraagt ze "Toch bewaren".
import SwiftUI

enum ChatOvernameRegels {
    struct Veld { let sleutel: String; let soort: String; let label: String; let eenheid: String; let min: Double; let max: Double; let geheel: Bool }
    /// De velden van de check-in en van een meting, in de volgorde van de web-app.
    static let dag: [Veld] = [
        .init(sleutel: "gewicht", soort: "gewicht", label: "Gewicht", eenheid: "kg", min: 30, max: 300, geheel: false),
        .init(sleutel: "stappen", soort: "stappen", label: "Stappen", eenheid: "", min: 0, max: 200_000, geheel: true),
        .init(sleutel: "slaap", soort: "slaap", label: "Slaap", eenheid: "", min: 0, max: 1440, geheel: false),
        .init(sleutel: "slaapScore", soort: "slaapscore", label: "Slaap-score", eenheid: "", min: 0, max: 100, geheel: false),
        .init(sleutel: "rhr", soort: "rusthartslag", label: "Rusthartslag", eenheid: "bpm", min: 25, max: 150, geheel: false),
        .init(sleutel: "hrv", soort: "hrv", label: "HRV", eenheid: "ms", min: 1, max: 300, geheel: false),
    ]
    static let meting: [Veld] = [
        .init(sleutel: "weight", soort: "gewicht", label: "Gewicht", eenheid: "kg", min: 30, max: 300, geheel: false),
        .init(sleutel: "fat_pct", soort: "vetpercentage", label: "Vet %", eenheid: "%", min: 3, max: 60, geheel: false),
        .init(sleutel: "muscle", soort: "spiermassa", label: "Spiermassa", eenheid: "kg", min: 20, max: 100, geheel: false),
    ]
    static func velden(_ deel: String) -> [Veld] { deel == "dag" ? dag : deel == "meting" ? meting : [] }
    static let nutrienten: [(String, Double)] = [("kcal", 15000), ("eiwit", 1000), ("kh", 2000), ("vet", 1000), ("vezels", 300)]
    static let bron = "schermafbeelding", itemBron = "scherm"

    static func duurTekst(_ minuten: Double) -> String { let m = Int(minuten.rounded()); return "\(m / 60)u\(String(format: "%02d", m % 60))" }
    /// Een getal zoals de web-app het toont: hoogstens twee cijfers na de komma.
    static func getal(_ n: Double) -> String { Opmaak.getal(n, decimalen: 2) }
    static func isDatum(_ s: String) -> Bool { s.range(of: #"^\d{4}-\d{2}-\d{2}$"#, options: .regularExpression) != nil && Opmaak.dag(s).map(Opmaak.iso) == s }

    static func norm(_ tekst: String) -> String {
        tekst.folding(options: [.diacriticInsensitive], locale: nil).lowercased()
            .replacingOccurrences(of: "[^a-z0-9]+", with: " ", options: .regularExpression).trimmingCharacters(in: .whitespaces)
    }
    private static func heeft(_ j: JSON, _ veld: String) -> Bool { j[veld].getal != nil }

    static func kiestMaaltijd(_ a: JSON) -> Bool { a["deel"].tekst == "voeding" && a["items"].lijst.contains { $0["maaltijd"].tekst == nil } }
    static func heeftSchatting(_ a: JSON) -> Bool { a["deel"].tekst == "voeding" && a["items"].lijst.contains { !$0["geschat"].lijst.isEmpty } }
    static func aantalRijen(_ a: JSON) -> Int { a["deel"].tekst == "voeding" ? ChatRegels.maaltijden.count : 1 }

    /// De vorm nakijken voor er iets bewaard wordt (geldigeOvername, in het kort).
    static func geldig(_ a: JSON) -> Bool {
        guard a["soort"].tekst == "overname", let datum = a["datum"].tekst, datum.isEmpty || isDatum(datum) else { return false }
        switch a["deel"].tekst {
        case "voeding":
            let items = a["items"].lijst
            return !items.isEmpty && items.count <= 30 && items.allSatisfy { i in
                !(i["naam"].tekst ?? "").isEmpty && nutrienten.contains { heeft(i, $0.0) } && nutrienten.allSatisfy { v in i[v.0].isNull || (i[v.0].getal.map { $0 >= 0 && $0 <= v.1 } ?? false) }
                    && (i["maaltijd"].isNull || ChatRegels.maaltijden.contains(i["maaltijd"].tekst ?? ""))
            }
        case "dag", "meting":
            let waarden = a["waarden"].object ?? [:], lijst = velden(a["deel"].tekst ?? "")
            return !waarden.isEmpty && waarden.allSatisfy { s, w in lijst.contains { $0.sleutel == s } && (w.getal.map { $0 >= 0 && $0 <= (lijst.first { $0.sleutel == s }?.max ?? 0) } ?? false) }
        case "training":
            let oefeningen = a["oefeningen"].lijst
            return oefeningen.allSatisfy { o in !(o["naam"].tekst ?? "").isEmpty && !o["sets"].lijst.isEmpty && o["sets"].lijst.allSatisfy { ($0["reps"].getal ?? 0) >= 1 } }
                && (!oefeningen.isEmpty || a["duur"].getal != nil)
        default: return false
        }
    }

    /// Een oefening uit de schermafbeelding krijgt het id uit de oefenlijst alleen als de naam exact overeenkomt.
    static func zoekOefening(_ naam: String, _ lijst: [Oefening]) -> Oefening? {
        let doel = norm(naam)
        guard !doel.isEmpty else { return nil }
        return lijst.first { norm($0.name_nl) == doel || norm($0.name_en ?? "") == doel }
    }

    /// De rijen voor het logboek, in de vorm die de rest van de app verwacht. `bestaand` is de data van de rij die er
    /// voor die dag al staat (check-in of meting): alleen de velden van het voorstel worden gezet, de rest blijft.
    static func rijen(_ a: JSON, gebruiker: String, bestaand: JSON?, catalogus: [Oefening]) throws -> [(tabel: String, rij: JSON)] {
        guard geldig(a) else { throw AppFout("Dit voorstel is niet meer geldig. Stuur de schermafbeelding opnieuw.") }
        guard let datum = a["datum"].tekst, isDatum(datum) else { throw AppFout("Kies eerst de dag waar deze gegevens bij horen.") }
        let ids = a["ids"].lijst.compactMap(\.tekst)
        func id(_ i: Int) -> JSON { ids.indices.contains(i) ? .tekst(ids[i]) : .null }
        switch a["deel"].tekst {
        case "voeding":
            // De producten per maaltijd zoals ze op het scherm staan; wat geen maaltijd heeft, krijgt die van de klant.
            var volgorde: [String] = [], groepen: [String: [JSON]] = [:]
            for item in a["items"].lijst {
                guard let m = item["maaltijd"].tekst ?? a["maaltijd"].tekst, ChatRegels.maaltijden.contains(m) else { throw AppFout("Kies eerst bij welke maaltijd dit hoort.") }
                if groepen[m] == nil { volgorde.append(m) }
                groepen[m, default: []].append(item)
            }
            return volgorde.map { m in
                let items = groepen[m] ?? []
                let eerste = items.first?["naam"].tekst ?? ""
                var data: JSON = ["datum": .tekst(datum), "maaltijd": .tekst(m), "name": .tekst(String((items.count == 1 ? eerste : "\(eerste) en \(items.count - 1) meer").prefix(200))),
                                  "photoUrl": nil, "remember": false, "bron": .tekst(bron)]
                if let app = a["app"].tekst { data["bron_app"] = .tekst(app) }
                data["items"] = .lijst(items.map { i in
                    var uit: JSON = ["name": i["naam"]]
                    if let g = i["gram"].getal { uit["grams"] = .getal(g) }
                    if let h = i["hoeveelheid"].tekst, !h.isEmpty { uit["portie"] = .tekst(h) }
                    for (veld, _) in nutrienten { if let n = i[veld].getal { uit[veld] = .getal(n) } }
                    let geschat = i["geschat"].lijst
                    uit["source"] = .tekst(itemBron); uit["confidence"] = .tekst(geschat.isEmpty ? "high" : "medium")
                    if !geschat.isEmpty { uit["geschat"] = .lijst(geschat) }
                    uit["edited"] = false
                    return uit
                })
                return ("nutrition_logs", ["user_id": .tekst(gebruiker), "log_date": .tekst(datum), "request_id": id(ChatRegels.maaltijden.firstIndex(of: m) ?? 0), "data": data])
            }
        case "dag":
            var data: JSON = bestaand?.object != nil ? bestaand! : .object([:])
            data["type"] = "daglog"; data["datum"] = .tekst(datum)
            // De check-in bewaart zijn velden als tekst, zoals het formulier ze doorgeeft.
            for (sleutel, w) in a["waarden"].object ?? [:] { if let n = w.getal { data[sleutel] = .tekst(sleutel == "slaap" ? duurTekst(n) : TrainingTekst.js(n)) } }
            return [("daily_logs", ["user_id": .tekst(gebruiker), "log_date": .tekst(datum), "data": data])]
        case "meting":
            var data: JSON = bestaand?.object != nil ? bestaand! : .object([:])
            data["type"] = "tanita"; data["datum"] = .tekst(datum)
            for (sleutel, w) in a["waarden"].object ?? [:] { data[sleutel] = w }
            return [("body_metrics", ["user_id": .tekst(gebruiker), "log_date": .tekst(datum), "data": data])]
        default:
            var sets: [JSON] = []
            for o in a["oefeningen"].lijst {
                let naam = o["naam"].tekst ?? "", gevonden = zoekOefening(naam, catalogus)
                for (i, set) in o["sets"].lijst.enumerated() {
                    sets.append(["exercise_id": .tekst(gevonden?.id ?? ""), "exercise_name": .tekst(gevonden?.name_nl ?? naam), "set_num": .getal(Double(i + 1)),
                                 "reps": set["reps"], "weight_kg": .getal(set["kg"].getal ?? 0), "rpe": nil, "notes": "", "original_exercise_id": "", "original_exercise_name": ""])
                }
            }
            if sets.isEmpty {
                sets.append(["exercise_id": "", "exercise_name": .tekst(a["naam"].tekst ?? "Training"), "set_num": 1, "duration_min": a["duur"], "distance_km": .van(a["afstand"].getal),
                             "rpe": nil, "notes": "", "original_exercise_id": "", "original_exercise_name": ""])
            }
            var data: JSON = ["datum": .tekst(datum), "program_id": "", "workout_id": "", "workout_name": .tekst(a["naam"].tekst ?? "Training"), "bron": .tekst(bron)]
            if let app = a["app"].tekst { data["bron_app"] = .tekst(app) }
            if let duur = a["duur"].getal { data["duration_min"] = .getal(duur) }
            data["sets"] = .lijst(sets)
            return [("workout_logs", ["user_id": .tekst(gebruiker), "log_date": .tekst(datum), "request_id": id(0), "data": data])]
        }
    }

    /// Wat een voorstel in de check-in of de meting van die dag zou overschrijven: (label, was).
    static func overschrijft(_ a: JSON, _ bestaand: JSON?) -> [(String, String)] {
        guard let bestaand, bestaand.object != nil, let deel = a["deel"].tekst, deel == "dag" || deel == "meting" else { return [] }
        return velden(deel).compactMap { veld in
            guard let nieuw = a["waarden"][veld.sleutel].getal else { return nil }
            let ruw = bestaand[veld.sleutel]
            let was = ruw.tekst ?? ruw.getal.map(TrainingTekst.js) ?? ""
            if ruw.isNull || was.trimmingCharacters(in: .whitespaces).isEmpty { return nil }
            let anders = veld.sleutel == "slaap" ? was != duurTekst(nieuw) : Double(was.replacingOccurrences(of: ",", with: ".")) != nieuw
            return anders ? (veld.label, was) : nil
        }
    }

    /// Wat van een voorstel al in het logboek van die dag staat (namen). `rijen` zijn de data van die dag.
    static func staatAl(_ a: JSON, _ rijen: [JSON]) -> [String] {
        if a["deel"].tekst == "voeding" {
            func sleutel(_ naam: String, _ kcal: JSON, _ portie: String) -> String { "\(norm(naam))|\(kcal.getal.map(TrainingTekst.js) ?? "p:\(norm(portie))")" }
            let bekend = Set(rijen.flatMap { $0["items"].lijst }.compactMap { i in i["name"].tekst.map { sleutel($0, i["kcal"], i["portie"].tekst ?? "") } })
            var uit: [String] = []
            for i in a["items"].lijst {
                let naam = i["naam"].tekst ?? ""
                if bekend.contains(sleutel(naam, i["kcal"], i["hoeveelheid"].tekst ?? "")), !uit.contains(naam) { uit.append(naam) }
            }
            return uit
        }
        if a["deel"].tekst == "training" {
            let naam = a["naam"].tekst ?? "Training", sets = max(1, a["oefeningen"].lijst.reduce(0) { $0 + $1["sets"].lijst.count })
            let al = rijen.contains { r in
                norm(r["workout_name"].tekst ?? "") == norm(naam) && (a["duur"].getal.map { r["duration_min"].getal == $0 } ?? (r["sets"].lijst.count == sets))
            }
            return al ? [naam] : []
        }
        return []
    }

    static func dagTekst(_ iso: String) -> String {
        guard let d = Opmaak.dag(iso) else { return iso }
        let f = DateFormatter(); f.locale = Opmaak.locale; f.timeZone = TimeZone(identifier: "Europe/Brussels"); f.dateFormat = "EEEE d MMMM"
        return f.string(from: d)
    }
}

/// De kaart van een voorstel uit een schermafbeelding.
struct ChatOvernameKaart: View {
    @EnvironmentObject private var sessie: Sessie
    @EnvironmentObject private var navigatie: Navigatie
    let sleutel: ChatActieSleutel
    let actie: JSON
    @ObservedObject var model: ChatModel
    @State private var zeker = false
    @State private var bezig = false
    @State private var melding: String?
    @State private var meldingFout = false
    @State private var dagKiezen = false

    private typealias R = ChatOvernameRegels
    private var deel: String { actie["deel"].tekst ?? "" }
    private var open: Bool { actie["stand"].tekst == "open" }

    var body: some View {
        let titel = ["voeding": "Voeding uit je schermafbeelding", "dag": "Gezondheidsgegevens uit je schermafbeelding", "meting": "Meting uit je schermafbeelding", "training": "Training uit je schermafbeelding"][deel] ?? ""
        ChatKaartVak(open: open) {
            ChatKaartKop(tekst: actie["app"].tekst.map { "\(titel) (\($0))" } ?? titel)
            if actie["stand"].tekst == "bewaard" {
                ChatKaartRegel(tekst: "Bewaard bij \(R.dagTekst(actie["resultaat"]["datum"].tekst ?? "")).")
                ChatKaartLink(tekst: ["voeding": "Bekijk je dag", "dag": "Bekijk je check-in", "meting": "Bekijk je metingen", "training": "Bekijk je voortgang"][deel] ?? "") {
                    switch deel {
                    case "voeding": navigatie.ga(.voeding)
                    case "dag": navigatie.open(.checkIn)
                    case "meting": navigatie.open(.metingen)
                    default: navigatie.ga(.progressie)
                    }
                }
            } else {
                dagRegel
                lijst
                if open, R.kiestMaaltijd(actie) { maaltijdKeuze }
                if open, R.heeftSchatting(actie) { ChatKaartStil(tekst: "Wat niet op je schermafbeelding stond, is geschat zoals bij een foto van een maaltijd. Kijk het na.") }
                let overig = actie["overig"].lijst.compactMap(\.tekst)
                if !overig.isEmpty { ChatKaartStil(tekst: "Ook op het scherm, zonder plaats in de app: \(overig.joined(separator: "; "))") }
                if let onleesbaar = actie["onleesbaar"].tekst, !onleesbaar.isEmpty { ChatKaartStil(tekst: "Niet leesbaar: \(onleesbaar)") }
                if open {
                    ChatKnoppen(ja: zeker ? "Toch bewaren" : "Bewaren", bezig: bezig, jaActie: { Task { await bewaar() } }, neeActie: { model.werkBij(sleutel, sessie) { $0["stand"] = "gesloten" } })
                    if let melding { Text(melding).font(.tekst(13)).foregroundStyle(meldingFout ? Color(hex: 0xffb8ad) : Kleur.dim).fixedSize(horizontal: false, vertical: true) }
                } else {
                    ChatKaartStil(tekst: "Niet bewaard.")
                }
            }
        }
        .sheet(isPresented: $dagKiezen) { ChatDagKiezer(begin: Opmaak.dag(actie["datum"].tekst ?? "") ?? Date()) { zetDag($0) } }
    }

    // MARK: de dag

    @ViewBuilder private var dagRegel: some View {
        let datum = actie["datum"].tekst ?? ""
        HStack(spacing: 10) {
            Text("Dag").font(.tekst(14)).foregroundStyle(Kleur.dim)
            Spacer(minLength: 4)
            if datum.isEmpty {
                Button { dagKiezen = true } label: {
                    Text("Kies de dag").font(.tekst(16)).foregroundStyle(Kleur.tekst).padding(.horizontal, 12).frame(minHeight: 44)
                        .background(Kleur.veld).clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                        .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).stroke(Kleur.lijn, lineWidth: 1))
                }
                .buttonStyle(.plain).disabled(!open).accessibilityLabel("Dag van deze gegevens")
            } else {
                DatePicker("Dag van deze gegevens", selection: Binding(get: { Opmaak.dag(datum) ?? Date() }, set: { zetDag($0) }), in: ...Date(), displayedComponents: .date)
                    .labelsHidden().datePickerStyle(.compact).environment(\.locale, Opmaak.locale).tint(Kleur.accent).disabled(!open).frame(minHeight: 44)
            }
        }
        if datum.isEmpty { ChatKaartStil(tekst: "Er staat geen dag op het scherm. Kies de dag.") }
        else if let tekst = actie["datumTekst"].tekst, !tekst.isEmpty { ChatKaartStil(tekst: "Op het scherm: \(tekst)") }
    }

    private func zetDag(_ d: Date) {
        let iso = Opmaak.iso(d)
        guard iso <= Opmaak.iso(Date()) else { return }
        zeker = false; melding = nil
        model.werkBij(sleutel, sessie) { $0["datum"] = .tekst(iso) }
    }

    // MARK: wat er op het scherm stond

    @ViewBuilder private var lijst: some View {
        VStack(alignment: .leading, spacing: 8) {
            if deel == "voeding" {
                let items = actie["items"].lijst
                ForEach(Array(items.enumerated()), id: \.offset) { i, item in product(i, item, weg: open && items.count > 1) }
            } else if deel == "training" {
                let kop = [actie["naam"].tekst ?? "", actie["duur"].getal.map { "\(R.getal($0)) min" } ?? "", actie["afstand"].getal.map { "\(R.getal($0)) km" } ?? ""].filter { !$0.isEmpty }.joined(separator: " · ")
                if !kop.isEmpty { Text(kop).font(.tekst(14)).foregroundStyle(Kleur.dim) }
                ForEach(Array(actie["oefeningen"].lijst.enumerated()), id: \.offset) { _, o in
                    ChatRegel(naam: o["naam"].tekst ?? "", waarde: o["sets"].lijst.map { "\(TrainingTekst.js($0["reps"])) × \($0["kg"].getal.map { "\(R.getal($0)) kg" } ?? "lichaamsgewicht")" }.joined(separator: ", "))
                }
            } else {
                ForEach(R.velden(deel).filter { actie["waarden"][$0.sleutel].getal != nil }, id: \.sleutel) { veld in waarde(veld) }
            }
        }
    }

    private func product(_ i: Int, _ item: JSON, weg: Bool) -> some View {
        let naam = item["naam"].tekst ?? ""
        let regel = [item["kcal"].getal.map { "\(R.getal($0)) kcal" }, item["eiwit"].getal.map { "\(R.getal($0)) g eiwit" }, item["kh"].getal.map { "\(R.getal($0)) g koolhydraten" },
                     item["vet"].getal.map { "\(R.getal($0)) g vet" }, item["vezels"].getal.map { "\(R.getal($0)) g vezels" }].compactMap { $0 }.joined(separator: " · ")
        let onder = [item["maaltijd"].tekst.flatMap { ChatRegels.maaltijd[$0] } ?? "", regel].filter { !$0.isEmpty }.joined(separator: " · ")
        let geschat = item["geschat"].lijst.compactMap(\.tekst).map { ["kcal": "kcal", "eiwit": "eiwit", "kh": "koolhydraten", "vet": "vet", "vezels": "vezels"][$0] ?? $0 }
        return HStack(alignment: .center, spacing: 6) {
            VStack(alignment: .leading, spacing: 2) {
                Text(item["hoeveelheid"].tekst.map { "\(naam) · \($0)" } ?? naam).font(.tekst(14, .medium)).foregroundStyle(Kleur.tekst).fixedSize(horizontal: false, vertical: true)
                if !onder.isEmpty { Text(onder).font(.tekst(12)).foregroundStyle(Kleur.dim).fixedSize(horizontal: false, vertical: true) }
                if !geschat.isEmpty { Text("Geschat: \(geschat.joined(separator: ", "))").font(.tekst(12)).italic().foregroundStyle(Kleur.dim) }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            if weg {
                Button { zeker = false; model.werkBij(sleutel, sessie) { a in var l = a["items"].lijst; if l.indices.contains(i) { l.remove(at: i) }; a["items"] = .lijst(l) } } label: {
                    Text("×").font(.tekst(22)).foregroundStyle(Kleur.dim).frame(width: 44, height: 44)
                }
                .buttonStyle(.plain).accessibilityLabel("Haal \(naam) weg")
            }
        }
    }

    @ViewBuilder private func waarde(_ veld: ChatOvernameRegels.Veld) -> some View {
        let n = actie["waarden"][veld.sleutel].getal ?? 0
        let naam = veld.eenheid.isEmpty ? veld.label : "\(veld.label) (\(veld.eenheid))"
        HStack(spacing: 10) {
            Text(naam).font(.tekst(14)).foregroundStyle(Kleur.dim).frame(maxWidth: .infinity, alignment: .leading)
            // De slaapduur staat er zoals op het scherm; de rest kan de klant nog aanpassen.
            if veld.sleutel == "slaap" || !open {
                Text(veld.sleutel == "slaap" ? R.duurTekst(n) : R.getal(n)).font(.tekst(14)).foregroundStyle(Kleur.tekst).monospacedDigit()
            } else {
                ChatBereikVeld(waarde: n, veld: veld, label: naam) { nieuw in
                    zeker = false
                    model.werkBij(sleutel, sessie) { $0["waarden"][veld.sleutel] = .getal(nieuw) }
                }
                .frame(width: 108)
            }
        }
    }

    private var maaltijdKeuze: some View {
        HStack(spacing: 10) {
            Text("Maaltijd").font(.tekst(14)).foregroundStyle(Kleur.dim)
            Spacer(minLength: 4)
            Menu {
                ForEach(ChatRegels.maaltijden, id: \.self) { m in
                    Button(ChatRegels.maaltijd[m] ?? m) { model.werkBij(sleutel, sessie) { $0["maaltijd"] = .tekst(m) } }
                }
            } label: {
                HStack(spacing: 6) {
                    Text(actie["maaltijd"].tekst.flatMap { ChatRegels.maaltijd[$0] } ?? "Kies een maaltijd").font(.tekst(16)).foregroundStyle(Kleur.tekst)
                    Image(systemName: "chevron.up.chevron.down").font(.system(size: 12)).foregroundStyle(Kleur.dim)
                }
                .padding(.horizontal, 12).frame(minHeight: 44)
                .background(Kleur.veld).clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).stroke(Kleur.lijn, lineWidth: 1))
            }
            .accessibilityLabel("Maaltijd")
        }
    }

    // MARK: bewaren

    private func fout(_ tekst: String) { melding = tekst; meldingFout = true }

    private func bewaar() async {
        guard !bezig, let wie = sessie.tokens?.userId else { return }
        melding = nil; meldingFout = false
        guard let datum = actie["datum"].tekst, !datum.isEmpty else { fout("Kies eerst de dag waar deze gegevens bij horen."); return }
        if R.kiestMaaltijd(actie), actie["maaltijd"].tekst == nil { fout("Kies eerst bij welke maaltijd dit hoort."); return }
        guard R.geldig(actie) else { fout("Dit voorstel is niet meer geldig. Stuur de schermafbeelding opnieuw."); return }
        bezig = true
        defer { bezig = false }
        do {
            // Dezelfde codes bij een nieuwe poging, zodat een verloren antwoord niets dubbel in het logboek zet.
            if actie["ids"].lijst.count < R.aantalRijen(actie) {
                let ids = (0..<R.aantalRijen(actie)).map { _ in JSON.tekst(UUID().uuidString.lowercased()) }
                model.werkBij(sleutel, sessie) { $0["ids"] = .lijst(ids) }
            }
            guard let a = model.actie(sleutel) else { return }
            let rest = Rest(sessie: sessie)
            let vraag = ["select": "id,log_date,data", "user_id": "eq.\(wie)", "log_date": "eq.\(datum)", "order": "log_date.desc,id.desc"]
            var bestaand: JSON?
            if let tabel = ["dag": "daily_logs", "meting": "body_metrics"][deel] {
                bestaand = try await rest.lees(tabel, vraag.merging(["limit": "1"]) { $1 }).first?["data"]
                let anders = R.overschrijft(a, bestaand)
                if !anders.isEmpty, !zeker {
                    zeker = true
                    melding = "Voor die dag staat er al iets anders: \(anders.map { "\($0.0) \($0.1)" }.joined(separator: ", ")). Tik op Toch bewaren om het te vervangen."
                    return
                }
            }
            if let tabel = ["voeding": "nutrition_logs", "training": "workout_logs"][deel], !zeker {
                let al = R.staatAl(a, try await rest.lees(tabel, vraag.merging(["limit": "100"]) { $1 }).map { $0["data"] })
                if !al.isEmpty {
                    zeker = true
                    let dag = R.dagTekst(datum)
                    melding = deel == "training" ? "Deze training staat al in je logboek van \(dag). Wil je ze er nog eens bij zetten? Tik dan op Toch bewaren."
                        : al.count == a["items"].lijst.count ? "Dit staat al in je dagboek van \(dag). Wil je het er nog eens bij zetten? Tik dan op Toch bewaren."
                        : "Dit staat al in je dagboek van \(dag): \(al.joined(separator: ", ")). Haal weg wat er al staat, of tik op Toch bewaren om alles toe te voegen."
                    return
                }
            }
            let catalogus = deel == "training" && !a["oefeningen"].lijst.isEmpty ? Array(await Oefenlijst.haal(sessie).values) : []
            let rijen = try R.rijen(a, gebruiker: wie, bestaand: bestaand, catalogus: catalogus)
            let api = API(sessie: sessie)
            for r in rijen { _ = try await api.bewaar(tabel: r.tabel, rij: r.rij) }
            if deel == "voeding" { NotificationCenter.default.post(name: .voedingGewijzigd, object: nil) }
            model.werkBij(sleutel, sessie) { $0["stand"] = "bewaard"; $0["resultaat"] = ["datum": .tekst(datum), "aantal": .getal(Double(rijen.count))] }
            model.speel(.toegepast)
        } catch {
            let tekst = error.localizedDescription
            fout(tekst.isEmpty ? "Bewaren is niet gelukt. Probeer opnieuw." : tekst)
        }
    }
}

/// Een getal dat de klant nog kan aanpassen: alleen een geldige waarde binnen de grenzen telt.
private struct ChatBereikVeld: View {
    let waarde: Double
    let veld: ChatOvernameRegels.Veld
    let label: String
    let zet: (Double) -> Void
    @State private var tekst = ""
    @FocusState private var actief: Bool

    var body: some View {
        TextField("", text: $tekst).keyboardType(veld.geheel ? .numberPad : .decimalPad).focused($actief).multilineTextAlignment(.trailing)
            .onAppear { tekst = Getal.veld(waarde) }
            .onChange(of: actief) { if !actief { tekst = Getal.veld(waarde) } }
            .onChange(of: tekst) {
                guard actief, let n = Getal.lees(tekst), n >= veld.min, n <= veld.max, !(veld.geheel && n != n.rounded()), n != waarde else { return }
                zet(n)
            }
            .chatVeld().accessibilityLabel(label)
    }
}

/// De dag kiezen als er geen dag op het scherm stond.
private struct ChatDagKiezer: View {
    @Environment(\.dismiss) private var sluit
    @State var begin: Date
    let kies: (Date) -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text("KIES DE DAG").font(.kop(30)).foregroundStyle(Kleur.tekst).accessibilityAddTraits(.isHeader)
            DatePicker("Dag van deze gegevens", selection: $begin, in: ...Date(), displayedComponents: .date)
                .datePickerStyle(.graphical).environment(\.locale, Opmaak.locale).tint(Kleur.accent).labelsHidden()
            Button("KIES DEZE DAG") { kies(begin); sluit() }.buttonStyle(HoofdKnop())
        }
        .padding(20)
        .frame(maxHeight: .infinity, alignment: .top)
        .background(Color(hex: 0x111111).ignoresSafeArea())
        .presentationDetents([.large]).presentationDragIndicator(.visible)
        .preferredColorScheme(.dark)
    }
}
