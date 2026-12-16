// De deelkaarten van Progressie (sectie "Delen"), zoals assets/features/client/deelkaart-model.js (wat erop staat)
// en deelkaart.js (hoe ze getekend wordt): een afbeelding van 1080 × 1350 in de stijl van de app, te delen via het
// deelblad van iOS (daar staat ook "Bewaar afbeelding"). Zelfde maten, posities, kleuren en teksten als het canvas
// van de web-app; een tekst staat op zijn basislijn, zoals ctx.fillText.
import SwiftUI
import UIKit

enum ProgressieDeelSoort: String, CaseIterable, Identifiable {
    case maand, records, spieren
    var id: String { rawValue }
    /// KAARTEN in deelkaart-model.js: de naam op de knop en bovenaan het venster.
    var knop: String {
        switch self { case .maand: return "Mijn maand"; case .records: return "Records"; case .spieren: return "Spieren" }
    }
    /// "mdk-mijn-maand-2026-11-11.png"
    func bestandsnaam(_ vandaag: String) -> String {
        let deel = knop.lowercased().replacingOccurrences(of: "[^a-z0-9]+", with: "-", options: .regularExpression)
        return "mdk-\(deel)-\(vandaag).png"
    }
}

/// Wat er op een kaart staat (kaartGegevens in deelkaart-model.js).
struct ProgressieDeelGegevens {
    struct Rij { let naam: String; let rechts: String }
    struct Record { let naam: String; let waarde: String; let label: String; let datum: String }
    let soort: ProgressieDeelSoort
    let titel: String
    let periode: String
    var cijfers: [(String, String)] = []
    var top: [Rij] = []
    var nieuweRecords = 0
    var records: [Record] = []
    var niveaus: [String: Int] = [:]

    static let dagen = 30

    /// De maand in cijfers (maandCijfers): trainingen, sets, getild gewicht en de drie meest getrainde oefeningen.
    struct Maand { let van: String; let tot: String; let trainingen: Int; let sets: Int; let volume: Double; let top: [(naam: String, sets: Int)] }
    static func maand(_ rijen: [JSON], vandaag: String) -> Maand {
        let van = PDag.terug(vandaag, dagen - 1)
        var perOefening: [String: Int] = [:]
        var trainingen = 0, sets = 0, volume = 0.0
        func eerste(_ a: JSON, _ b: JSON) -> JSON { a.isNull ? b : a }
        for rij in rijen {
            let datum = PRekenen.datumVan(rij)
            guard PDag.geldig(datum), datum >= van, datum <= vandaag else { continue }
            var geteld = 0
            for set in PRekenen.setsVan(rij) {
                let reps = eerste(set["reps"], set["reps_done"]).getal
                let kg = eerste(set["weight_kg"], set["kg"]).getal ?? 0
                // Een cardio-set (minuten in plaats van herhalingen) telt als set, zonder getild gewicht.
                let cardio = (set["duration_min"].getal ?? 0) > 0
                if !cardio && (reps == nil || reps! <= 0 || kg < 0) { continue }
                geteld += 1
                if !cardio { volume += PRekenen.setVolume(set) }
                let naamWaarde = set["exercise_name"].tekst.flatMap { $0.isEmpty ? nil : $0 } ?? set["exercise_id"].idTekst ?? ""
                let naam = naamWaarde.trimmingCharacters(in: .whitespacesAndNewlines)
                if !naam.isEmpty { perOefening[naam, default: 0] += 1 }
            }
            if geteld > 0 { trainingen += 1; sets += geteld }
        }
        let paren: [(naam: String, sets: Int)] = perOefening.map { (naam: $0.key, sets: $0.value) }
        let top = paren.sorted { (a: (naam: String, sets: Int), b: (naam: String, sets: Int)) -> Bool in
            if a.sets != b.sets { return a.sets > b.sets }
            return a.naam.localizedCompare(b.naam) == .orderedAscending
        }
        return Maand(van: van, tot: vandaag, trainingen: trainingen, sets: sets, volume: volume.rounded(), top: Array(top.prefix(3)))
    }

    /// Alles wat één kaart nodig heeft; nil als er voor die kaart niets te tonen is.
    @MainActor static func maak(_ soort: ProgressieDeelSoort, model: ProgressieModel) -> ProgressieDeelGegevens? {
        let vandaag = model.vandaag
        let m = maand(model.alleTrainingen, vandaag: vandaag)
        guard m.trainingen > 0 else { return nil }
        let periode = "\(PDag.kort(m.van)) – \(PDag.kort(m.tot)) \(m.tot.prefix(4))"
        switch soort {
        case .maand:
            var g = ProgressieDeelGegevens(soort: soort, titel: "Mijn maand", periode: periode)
            g.cijfers = [(String(m.trainingen), m.trainingen == 1 ? "training" : "trainingen"),
                         (String(m.sets), m.sets == 1 ? "set" : "sets"),
                         (Opmaak.getal(m.volume, decimalen: 0), "kg getild")]
            g.top = m.top.map { Rij(naam: $0.naam, rechts: "\($0.sets) \($0.sets == 1 ? "set" : "sets")") }
            g.nieuweRecords = model.records.count
            return g
        case .records:
            guard !model.records.isEmpty else { return nil }
            var g = ProgressieDeelGegevens(soort: soort, titel: "Nieuwe records", periode: periode)
            g.records = model.records.prefix(4).map {
                Record(naam: $0.naam, waarde: PRekenen.recordTekst($0.soort, $0.waarde), label: PRekenen.soortLabel[$0.soort] ?? "", datum: PDag.kort($0.datum))
            }
            return g
        case .spieren:
            guard !model.catalogus.isEmpty, model.kaarten[model.lichaam] != nil else { return nil }
            let stand = PRekenen.spierSets(model.alleTrainingen, catalogus: model.catalogus, vanaf: m.van, tot: vandaag)
            let getraind = stand.filter { $0.sets > 0 }
            guard !getraind.isEmpty else { return nil }
            var g = ProgressieDeelGegevens(soort: soort, titel: "Mijn spieren", periode: periode)
            g.niveaus = Dictionary(uniqueKeysWithValues: stand.map { ($0.spier, PRekenen.niveau($0.sets, dagen: dagen)) })
            // setsGetal: "12,5 sets", ook bij 1 ("1 sets"), zoals de web-app.
            g.top = getraind.prefix(4).map { Rij(naam: $0.label, rechts: "\(Opmaak.getal($0.sets, decimalen: 1)) sets") }
            return g
        }
    }
}

/// Tekent een kaart zoals tekenDeelkaart in deelkaart.js.
enum ProgressieDeelTekening {
    static let breedte: CGFloat = 1080, hoogte: CGFloat = 1350, rand: CGFloat = 84
    private static func kleur(_ hex: UInt32) -> UIColor {
        UIColor(red: CGFloat((hex >> 16) & 0xff) / 255, green: CGFloat((hex >> 8) & 0xff) / 255, blue: CGFloat(hex & 0xff) / 255, alpha: 1)
    }
    private static let achtergrond = kleur(0x0f0f0f), lijn = kleur(0x2b2b2b), tekst = kleur(0xf4f4f4), dim = kleur(0xa3a3a3)
    private static let accent = kleur(0xf9d441), spier = kleur(0x343434), omtrek = kleur(0x1e1e1e)

    private static func groot(_ maat: CGFloat) -> UIFont { UIFont(name: "BebasNeue-Regular", size: maat) ?? .systemFont(ofSize: maat, weight: .heavy) }
    private static func gewoon(_ maat: CGFloat, _ gewicht: UIFont.Weight = .regular) -> UIFont { AfwerkingKlaarBalk.lettertype(maat, gewicht) }

    private static func breedte(_ s: String, _ font: UIFont, spatie: CGFloat = 0) -> CGFloat {
        (s as NSString).size(withAttributes: [.font: font, .kern: spatie]).width
    }
    /// Zet tekst met de basislijn op y. Uitlijning links (x = begin) of rechts (x = einde).
    private static func schrijf(_ s: String, _ font: UIFont, _ kleur: UIColor, x: CGFloat, y: CGFloat, rechts: Bool = false, spatie: CGFloat = 0) {
        let attr: [NSAttributedString.Key: Any] = [.font: font, .foregroundColor: kleur, .kern: spatie]
        let w = (s as NSString).size(withAttributes: attr).width
        (s as NSString).draw(at: CGPoint(x: rechts ? x - w : x, y: y - font.ascender), withAttributes: attr)
    }
    /// Het lettertype krimpt per 2 punten tot de regel binnen de breedte valt (passend in deelkaart.js).
    private static func passend(_ s: String, _ ruimte: CGFloat, _ grootte: CGFloat, _ maak: (CGFloat) -> UIFont, minimum: CGFloat = 0.5) -> UIFont {
        var maat = grootte
        var font = maak(maat)
        repeat {
            font = maak(maat)
            if breedte(s, font) <= ruimte { break }
            maat -= 2
        } while maat > grootte * minimum
        return font
    }

    static func teken(_ g: ProgressieDeelGegevens, kaart: ProgressieKaart?) -> UIImage {
        let vorm = UIGraphicsImageRendererFormat()
        vorm.scale = 1
        vorm.opaque = true
        return UIGraphicsImageRenderer(size: CGSize(width: breedte, height: hoogte), format: vorm).image { ctx in
            let c = ctx.cgContext
            kop(c, g)
            switch g.soort {
            case .maand: maand(c, g)
            case .records: records(g)
            case .spieren: spieren(c, g, kaart)
            }
            voet(c)
        }
    }

    private static func kop(_ c: CGContext, _ g: ProgressieDeelGegevens) {
        c.setFillColor(achtergrond.cgColor); c.fill(CGRect(x: 0, y: 0, width: breedte, height: hoogte))
        // Een smalle gele streep bovenaan, zoals het accent in de app.
        c.setFillColor(accent.cgColor); c.fill(CGRect(x: 0, y: 0, width: breedte, height: 10))
        var x = rand
        if let logo = UIImage(named: "LogoBalk"), logo.size.height > 0 {
            let h: CGFloat = 92, w = h * logo.size.width / logo.size.height
            logo.draw(in: CGRect(x: x, y: 70, width: w, height: h))
            x += w + 26
        }
        schrijf("PERSONAL", gewoon(25, .semibold), tekst, x: x, y: 108, spatie: 7)
        schrijf("COACHING", gewoon(25, .semibold), tekst, x: x, y: 142, spatie: 7)
        let titel = g.titel.uppercased()
        schrijf(titel, passend(titel, breedte - 2 * rand, 196, groot), tekst, x: rand, y: 400)
        schrijf(g.periode, gewoon(36), dim, x: rand, y: 462)
    }

    private static func voet(_ c: CGContext) {
        c.setFillColor(lijn.cgColor); c.fill(CGRect(x: rand, y: hoogte - 128, width: breedte - 2 * rand, height: 2))
        schrijf("Kleine stappen. Blijvend resultaat.", gewoon(28), dim, x: rand, y: hoogte - 70)
    }

    @discardableResult
    private static func rijen(_ lijst: [ProgressieDeelGegevens.Rij], y begin: CGFloat, stap: CGFloat = 92, kopje: String? = nil) -> CGFloat {
        var y = begin
        let breed = breedte - 2 * rand
        if let kopje { schrijf(kopje.uppercased(), gewoon(24, .semibold), dim, x: rand, y: y, spatie: 5); y += 74 }
        for rij in lijst {
            let rechtsFont = gewoon(38)
            schrijf(rij.rechts, rechtsFont, dim, x: breedte - rand, y: y, rechts: true)
            let ruimte = breed - breedte(rij.rechts, rechtsFont) - 36
            schrijf(rij.naam, passend(rij.naam, ruimte, 44, { gewoon($0, .semibold) }, minimum: 0.6), tekst, x: rand, y: y)
            y += stap
        }
        return y
    }

    private static func maand(_ c: CGContext, _ g: ProgressieDeelGegevens) {
        let kolom = (breedte - 2 * rand) / 3
        for (i, (waarde, label)) in g.cijfers.enumerated() {
            let x = rand + CGFloat(i) * kolom
            schrijf(waarde, passend(waarde, kolom - 24, 150, groot), accent, x: x, y: 690)
            schrijf(label, gewoon(30), dim, x: x, y: 740)
        }
        c.setFillColor(lijn.cgColor); c.fill(CGRect(x: rand, y: 800, width: breedte - 2 * rand, height: 2))
        rijen(g.top, y: 880, stap: 84, kopje: "Meest getraind")
        // Het aantal nieuwe records als gele pil, rechts op de regel van het kopje.
        if g.nieuweRecords > 0 {
            let tekstPil = g.nieuweRecords == 1 ? "1 NIEUW RECORD" : "\(g.nieuweRecords) NIEUWE RECORDS"
            let font = groot(40), h: CGFloat = 58, w = breedte(tekstPil, font) + 44, x = breedte - rand - w, top: CGFloat = 838
            c.setFillColor(accent.cgColor)
            c.addPath(UIBezierPath(roundedRect: CGRect(x: x, y: top, width: w, height: h), cornerRadius: h / 2).cgPath); c.fillPath()
            schrijf(tekstPil, font, achtergrond, x: x + 22, y: top + 43)
        }
    }

    private static func records(_ g: ProgressieDeelGegevens) {
        // Vier records passen met een kleinere stap; bij minder krijgt elk record meer ruimte.
        var y: CGFloat = 585
        let stap: CGFloat = g.records.count >= 4 ? 158 : 190
        for r in g.records {
            schrijf(r.naam, passend(r.naam, breedte - 2 * rand, 44, { gewoon($0, .semibold) }, minimum: 0.6), tekst, x: rand, y: y)
            schrijf(r.waarde, passend(r.waarde, breedte - 2 * rand - 330, 96, groot), accent, x: rand, y: y + 96)
            schrijf("\(r.label) · \(r.datum)", gewoon(28), dim, x: breedte - rand, y: y + 90, rechts: true)
            y += stap
        }
    }

    /// Eén kant van het lichaam binnen een vak, gekleurd naar het niveau van elke spier (tekenLichaam).
    private static func lichaam(_ c: CGContext, _ kant: ProgressieKaartKant, _ niveaus: [String: Int], vak: CGRect) {
        let vb = kant.vak
        let s = min(vak.width / vb.width, vak.height / vb.height)
        let dx = vak.minX + (vak.width - vb.width * s) / 2, dy = vak.minY + (vak.height - vb.height * s) / 2
        let t = CGAffineTransform(translationX: dx - vb.minX * s, y: dy - vb.minY * s).scaledBy(x: s, y: s)
        c.addPath(kant.omtrek.applying(t).cgPath); c.setFillColor(omtrek.cgColor); c.fillPath()
        for (naam, pad) in kant.spieren {
            let n = niveaus[naam] ?? 0
            let alfa: CGFloat = n == 1 ? 0.3 : n == 2 ? 0.62 : 1
            c.addPath(pad.applying(t).cgPath)
            c.setFillColor((n == 0 ? spier : accent.withAlphaComponent(alfa)).cgColor)
            c.fillPath()
        }
    }

    private static func spieren(_ c: CGContext, _ g: ProgressieDeelGegevens, _ kaart: ProgressieKaart?) {
        let w = (breedte - 2 * rand - 40) / 2, h: CGFloat = 470, y: CGFloat = 520
        if let kaart {
            lichaam(c, kaart.voor, g.niveaus, vak: CGRect(x: rand, y: y, width: w, height: h))
            lichaam(c, kaart.achter, g.niveaus, vak: CGRect(x: rand + w + 40, y: y, width: w, height: h))
        }
        rijen(Array(g.top.prefix(3)), y: 1056, stap: 62)
    }
}

// MARK: - De sectie en het venster

/// De sectie "Delen" onderaan Progressie: alleen de kaarten waar iets op te zetten valt.
struct ProgressieDelen: View {
    @ObservedObject var model: ProgressieModel
    @State private var open: ProgressieDeelSoort?

    var body: some View {
        let beschikbaar = ProgressieDeelSoort.allCases.filter { ProgressieDeelGegevens.maak($0, model: model) != nil }
        if !beschikbaar.isEmpty {
            ProgressieSectieKop(titel: "Delen")
            HStack(spacing: 8) {
                ForEach(beschikbaar) { soort in
                    Button { open = soort } label: {
                        Text(soort.knop).font(.tekst(13)).foregroundStyle(Kleur.dim).lineLimit(1)
                            .padding(.horizontal, 14).frame(minHeight: 44)
                            .overlay(Capsule().stroke(Kleur.lijn, lineWidth: 1))
                            .contentShape(Capsule())
                    }
                    .buttonStyle(.plain)
                }
            }
            .padding(.top, 4)
            .sheet(item: $open) { soort in ProgressieDeelBlad(soort: soort, model: model) }
        }
    }
}

/// Het venster met de kaart en de knop "Delen" (het deelblad van iOS bewaart ook in Foto's of Bestanden).
struct ProgressieDeelBlad: View {
    @Environment(\.dismiss) private var sluit
    let soort: ProgressieDeelSoort
    @ObservedObject var model: ProgressieModel
    @State private var beeld: UIImage?
    @State private var bestand: URL?
    @State private var titel = ""

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                HStack(alignment: .top) {
                    Text(soort.knop).font(.kop(30)).foregroundStyle(Kleur.tekst).frame(maxWidth: .infinity, alignment: .leading).padding(.top, 8)
                    Button { sluit() } label: { Image(systemName: "xmark").font(.system(size: 17, weight: .medium)).foregroundStyle(Kleur.dim).frame(width: 44, height: 44) }
                        .accessibilityLabel("Sluiten")
                }
                Group {
                    if let beeld {
                        Image(uiImage: beeld).resizable().aspectRatio(ProgressieDeelTekening.breedte / ProgressieDeelTekening.hoogte, contentMode: .fit)
                            .accessibilityLabel(titel)
                    } else {
                        Color(hex: 0x0f0f0f).aspectRatio(ProgressieDeelTekening.breedte / ProgressieDeelTekening.hoogte, contentMode: .fit)
                            .overlay(ProgressView().tint(Kleur.accent))
                    }
                }
                .frame(maxWidth: .infinity)
                .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(Kleur.lijn, lineWidth: 1))
                .padding(.top, 16)

                if let bestand, let beeld {
                    ShareLink(item: bestand, preview: SharePreview(titel, image: Image(uiImage: beeld))) { Text("DELEN") }
                        .buttonStyle(HoofdKnop()).padding(.top, 16)
                } else {
                    Button {} label: { Text("DELEN") }.buttonStyle(HoofdKnop()).disabled(true).opacity(0.5).padding(.top, 16)
                }
            }
            .padding(.horizontal, 24).padding(.top, 14).padding(.bottom, 24)
        }
        .background(Kleur.kaart.ignoresSafeArea())
        .presentationDetents([.large]).presentationDragIndicator(.visible).presentationCornerRadius(24)
        .preferredColorScheme(.dark)
        .task { maak() }
    }

    private func maak() {
        guard beeld == nil, let gegevens = ProgressieDeelGegevens.maak(soort, model: model) else { return }
        titel = "\(gegevens.titel), \(gegevens.periode)"
        let afbeelding = ProgressieDeelTekening.teken(gegevens, kaart: model.kaarten[model.lichaam])
        beeld = afbeelding
        // Als bestand met de naam van de web-app, zodat het deelblad die naam gebruikt. Weg bij uitloggen (Sessie).
        let map = FileManager.default.temporaryDirectory.appendingPathComponent("mdk-deelkaart", isDirectory: true)
        try? FileManager.default.createDirectory(at: map, withIntermediateDirectories: true)
        let url = map.appendingPathComponent(soort.bestandsnaam(model.vandaag))
        if let data = afbeelding.pngData(), (try? data.write(to: url, options: [.atomic, .completeFileProtection])) != nil { bestand = url }
    }
}
