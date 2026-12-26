// De deelkaarten van Progressie: deelkaart-model.js (wat erop staat) en deelkaart.js (hoe ze getekend wordt). Een
// afbeelding van 1080 × 1350 in de stijl van de app, met een knop voor Instagram, TikTok, je foto's en het deelblad van iOS
// (ProgressieDeelWegen.swift). Zelfde maten, posities, kleuren en teksten als het canvas van de web-app; een tekst staat op
// zijn basislijn, zoals ctx.fillText.
import SwiftUI
import UIKit

enum ProgressieDeelSoort: String, CaseIterable, Identifiable {
    case maand, records, spieren
    var id: String { rawValue }
    /// KAARTEN in deelkaart-model.js: de naam in de keuze, en in het Nederlands ook in de bestandsnaam.
    private var naam: String {
        switch self { case .maand: return "Mijn maand"; case .records: return "Records"; case .spieren: return "Spieren" }
    }
    var knop: String { t(naam) }
    /// "mdk-mijn-maand-2026-11-11.png"
    func bestandsnaam(_ vandaag: String) -> String {
        let deel = naam.lowercased().replacingOccurrences(of: "[^a-z0-9]+", with: "-", options: .regularExpression)
        return "mdk-\(deel)-\(vandaag).png"
    }
}

/// Waaruit de kaarten gemaakt worden.
struct ProgressieDeelBron {
    let vandaag: String
    let trainingen: [JSON]
    var catalogus: [String: POefenInfo] = [:]
    var kaart: ProgressieKaart?
    /// Je records van de laatste 30 dagen, dezelfde periode als de rest van de kaart.
    let records: [PRecord]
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
            var geteld = 0, getild = 0.0
            for set in PRekenen.setsVan(rij) {
                let reps = eerste(set["reps"], set["reps_done"]).getal
                let kg = eerste(set["weight_kg"], set["kg"]).getal ?? 0
                // Een cardio-set (minuten in plaats van herhalingen) telt als set, zonder getild gewicht.
                let cardio = (set["duration_min"].getal ?? 0) > 0
                if !cardio && (reps == nil || reps! <= 0 || kg < 0) { continue }
                geteld += 1
                if !cardio { getild += PRekenen.setVolume(set) }
                let naamWaarde = set["exercise_name"].tekst.flatMap { $0.isEmpty ? nil : $0 } ?? set["exercise_id"].idTekst ?? ""
                let naam = naamWaarde.trimmingCharacters(in: .whitespacesAndNewlines)
                if !naam.isEmpty { perOefening[naam, default: 0] += 1 }
            }
            // Per training afgerond, zoals op de pagina Training: anders staat er op de kaart net een ander getal.
            if geteld > 0 { trainingen += 1; sets += geteld; volume += getild.rounded() }
        }
        let paren: [(naam: String, sets: Int)] = perOefening.map { (naam: $0.key, sets: $0.value) }
        let top = paren.sorted { (a: (naam: String, sets: Int), b: (naam: String, sets: Int)) -> Bool in
            if a.sets != b.sets { return a.sets > b.sets }
            return a.naam.localizedCompare(b.naam) == .orderedAscending
        }
        return Maand(van: van, tot: vandaag, trainingen: trainingen, sets: sets, volume: volume, top: Array(top.prefix(3)))
    }

    /// Alles wat één kaart nodig heeft; nil als er voor die kaart niets te tonen is.
    static func maak(_ soort: ProgressieDeelSoort, _ bron: ProgressieDeelBron) -> ProgressieDeelGegevens? {
        let vandaag = bron.vandaag
        let m = maand(bron.trainingen, vandaag: vandaag)
        guard m.trainingen > 0 else { return nil }
        let periode = t("{van} tot {tot} {jaar}", ["van": DagboekDatum.datum(m.van), "tot": DagboekDatum.datum(m.tot), "jaar": String(m.tot.prefix(4))])
        switch soort {
        case .maand:
            var g = ProgressieDeelGegevens(soort: soort, titel: t("Mijn maand"), periode: periode)
            g.cijfers = [(String(m.trainingen), m.trainingen == 1 ? t("training") : t("trainingen")),
                         (String(m.sets), m.sets == 1 ? t("set") : t("sets")),
                         (Opmaak.getal(m.volume, decimalen: 0), t("kg getild"))]
            g.top = m.top.map { Rij(naam: $0.naam, rechts: PRekenen.setsTekst(Double($0.sets))) }
            g.nieuweRecords = bron.records.count
            return g
        case .records:
            guard !bron.records.isEmpty else { return nil }
            var g = ProgressieDeelGegevens(soort: soort, titel: t("Nieuwe records"), periode: periode)
            g.records = bron.records.prefix(4).map {
                Record(naam: $0.naam, waarde: PRekenen.recordTekst($0.soort, $0.waarde), label: PRekenen.soortLabel($0.soort), datum: DagboekDatum.datum($0.datum))
            }
            return g
        case .spieren:
            guard !bron.catalogus.isEmpty, bron.kaart != nil else { return nil }
            let stand = PRekenen.spierSets(bron.trainingen, catalogus: bron.catalogus, vanaf: m.van, tot: vandaag)
            let getraind = stand.filter { $0.sets > 0 }
            guard !getraind.isEmpty else { return nil }
            var g = ProgressieDeelGegevens(soort: soort, titel: t("Mijn spieren"), periode: periode)
            g.niveaus = Dictionary(uniqueKeysWithValues: stand.map { ($0.spier, PRekenen.niveau($0.sets, dagen: dagen)) })
            g.top = getraind.prefix(4).map { Rij(naam: $0.label, rechts: PRekenen.setsTekst($0.sets)) }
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
        schrijf(t("Kleine stappen. Blijvend resultaat."), gewoon(28), dim, x: rand, y: hoogte - 70)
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
        rijen(g.top, y: 880, stap: 84, kopje: t("Meest getraind"))
        // Het aantal nieuwe records als gele pil, rechts op de regel van het kopje.
        if g.nieuweRecords > 0 {
            let tekstPil = meervoud(g.nieuweRecords, "1 nieuw record", "{n} nieuwe records").uppercased()
            let font = groot(40), h: CGFloat = 58, w = breedte(tekstPil, font) + 44, x = breedte - rand - w, top: CGFloat = 838
            c.setFillColor(accent.cgColor)
            c.addPath(UIBezierPath(roundedRect: CGRect(x: x, y: top, width: w, height: h), cornerRadius: h / 2).cgPath); c.fillPath()
            schrijf(tekstPil, font, achtergrond, x: x + 22, y: top + 43)
        }
    }

    private static func records(_ g: ProgressieDeelGegevens) {
        // Bij vier records is elk cijfer iets kleiner: zo hoort het duidelijk bij de naam erboven en plakt het niet aan
        // de volgende. Bij minder krijgt elk record meer ruimte.
        let vol = g.records.count >= 4
        var y: CGFloat = vol ? 572 : 585
        let stap: CGFloat = vol ? 166 : 190, maat: CGFloat = vol ? 82 : 96, zak: CGFloat = vol ? 82 : 96
        for r in g.records {
            schrijf(r.naam, passend(r.naam, breedte - 2 * rand, 44, { gewoon($0, .semibold) }, minimum: 0.6), tekst, x: rand, y: y)
            schrijf(r.waarde, passend(r.waarde, breedte - 2 * rand - 330, maat, groot), accent, x: rand, y: y + zak)
            schrijf("\(r.label), \(r.datum)", gewoon(28), dim, x: breedte - rand, y: y + zak - 6, rechts: true)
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

// MARK: - Het blad

/// Het blad achter een deelkaart: kies je kaart, bekijk ze en breng ze naar Instagram, TikTok, je foto's of iets anders.
struct ProgressieDeelBlad: View {
    @EnvironmentObject private var navigatie: Navigatie
    @Environment(\.dismiss) private var sluit
    @ObservedObject var bron: ProgressieBron
    @State var soort: ProgressieDeelSoort
    @State private var gegevens: ProgressieDeelBron?
    @State private var soorten: [ProgressieDeelSoort] = []
    @State private var kaart: Kaart?
    @State private var fout: String?
    /// Per kaart de foto die er al van bewaard is: twee keer delen geeft geen twee foto's.
    @State private var bewaard: [ProgressieDeelSoort: String] = [:]
    @State private var bezig: String?
    @State private var tiktok = false
    @State private var deelFout: String?

    private struct Kaart { let beeld: UIImage; let bestand: URL?; let titel: String }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                HStack(alignment: .center) {
                    Text(t("Delen").uppercased()).font(.kop(34)).foregroundStyle(Kleur.tekst).accessibilityLabel(t("Delen")).accessibilityAddTraits(.isHeader).frame(maxWidth: .infinity, alignment: .leading)
                    Button { sluit() } label: { Image(systemName: "xmark").font(.system(size: 17, weight: .medium)).foregroundStyle(DagboekStijl.dim).frame(width: 44, height: 44).contentShape(Rectangle()) }
                        .buttonStyle(.plain).accessibilityLabel(t("Sluiten"))
                }
                if let fout { ProgressieFout(tekst: fout) { self.fout = nil; Task { await laad() } } }
                else if gegevens != nil && soorten.isEmpty {
                    ProgressieLeeg(zin: t("Train een keer, dan kan je hier een kaart delen met je maand in cijfers."), knop: t("Naar je training")) { sluit(); navigatie.ga(.training) }
                } else {
                    if soorten.count > 1 { ProgressieKeuzes(opties: soorten.map { ($0, $0.knop) }, keuze: soort, label: t("Welke kaart")) { soort = $0; deelFout = nil; maak() }.padding(.top, 8) }
                    beeld.padding(.top, 14)
                    if let kaart { knoppen(kaart).padding(.top, 18) }
                    if let deelFout { FoutRegel(tekst: deelFout).padding(.top, 12) }
                }
            }
            .padding(.horizontal, 20).padding(.top, 18).padding(.bottom, 24)
        }
        .background(DagboekStijl.blad.ignoresSafeArea())
        .presentationDetents([.large]).presentationDragIndicator(.visible).presentationCornerRadius(22).presentationBackground(DagboekStijl.blad)
        .preferredColorScheme(.dark)
        .task { await laad() }
        .alert(t("Je kaart staat in je foto’s"), isPresented: $tiktok) {
            Button(t("Open TikTok")) { if let foto = bewaard[soort] { Task { _ = await DeelWeg.tiktok.open(foto: foto) } } }
            Button(t("Sluiten"), role: .cancel) {}
        } message: { Text(t("Tik in TikTok op het plusje en kies ze daar.")) }
    }

    private var beeld: some View {
        let verhouding = ProgressieDeelTekening.breedte / ProgressieDeelTekening.hoogte
        return Group {
            if let kaart { Image(uiImage: kaart.beeld).resizable().aspectRatio(verhouding, contentMode: .fit).accessibilityLabel(kaart.titel) }
            else { Color(hex: 0x0f0f0f).aspectRatio(verhouding, contentMode: .fit).overlay(ProgressView().tint(Kleur.accent)).accessibilityLabel(t("Laden")) }
        }
        .frame(maxWidth: .infinity).clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).strokeBorder(DagboekStijl.lijn, lineWidth: 1))
    }

    // MARK: waarheen

    private func knoppen(_ kaart: Kaart) -> some View {
        HStack(alignment: .top, spacing: 4) {
            ForEach(DeelWeg.opToestel) { weg in
                Button { stuur(kaart, weg.id) { if weg == .tiktok { tiktok = true } else if !(await weg.open(foto: $0)) { deelFout = t("{app} ging niet open. Je kaart staat in je foto’s.", ["app": weg.naam]) } } } label: {
                    DeelKnopVorm(naam: weg.naam, bezig: bezig == weg.id) { DeelMerk(weg: weg) }
                }
                .buttonStyle(.plain)
            }
            let klaar = bewaard[soort] != nil
            Button { stuur(kaart, "foto") { _ in } } label: {
                DeelKnopVorm(naam: klaar ? t("Bewaard") : t("Bewaren"), bezig: bezig == "foto") { Image(systemName: klaar ? "checkmark" : "arrow.down.to.line").font(.system(size: 22, weight: .medium)).foregroundStyle(klaar ? Kleur.accent : Kleur.tekst) }
            }
            .buttonStyle(.plain).accessibilityHint(t("In je foto’s"))
            if let bestand = kaart.bestand {
                ShareLink(item: bestand, preview: SharePreview(kaart.titel, image: Image(uiImage: kaart.beeld))) {
                    DeelKnopVorm(naam: t("Meer")) { Image(systemName: "square.and.arrow.up").font(.system(size: 22, weight: .medium)).foregroundStyle(Kleur.tekst) }
                }
                .buttonStyle(.plain)
            }
        }
        .disabled(bezig != nil)
    }
    /// Eerst in Foto's, dan verder met die foto.
    private func stuur(_ kaart: Kaart, _ knop: String, _ verder: @escaping @MainActor (String) async -> Void) {
        let deze = soort
        bezig = knop; deelFout = nil
        Task {
            do {
                let foto: String
                if let al = bewaard[deze] { foto = al } else { foto = try await DeelWeg.bewaar(kaart.beeld); bewaard[deze] = foto }
                await verder(foto)
            } catch { deelFout = error.localizedDescription }
            bezig = nil
        }
    }

    private func laad() async {
        do {
            let nieuw = try await bron.deelBron()
            gegevens = nieuw
            soorten = ProgressieDeelSoort.allCases.filter { ProgressieDeelGegevens.maak($0, nieuw) != nil }
            if !soorten.contains(soort), let eerste = soorten.first { soort = eerste }
            maak()
        } catch { if !Task.isCancelled { fout = error.localizedDescription } }
    }

    private func maak() {
        guard let gegevens, let inhoud = ProgressieDeelGegevens.maak(soort, gegevens) else { return }
        let afbeelding = ProgressieDeelTekening.teken(inhoud, kaart: gegevens.kaart)
        // Als bestand met de naam van de web-app, zodat het deelblad die naam gebruikt. Weg bij uitloggen (Sessie).
        let map = FileManager.default.temporaryDirectory.appendingPathComponent("mdk-deelkaart", isDirectory: true)
        try? FileManager.default.createDirectory(at: map, withIntermediateDirectories: true)
        let url = map.appendingPathComponent(soort.bestandsnaam(gegevens.vandaag))
        let gelukt = afbeelding.pngData().map { (try? $0.write(to: url, options: [.atomic, .completeFileProtection])) != nil } ?? false
        kaart = Kaart(beeld: afbeelding, bestand: gelukt ? url : nil, titel: "\(inhoud.titel), \(inhoud.periode)")
    }
}
