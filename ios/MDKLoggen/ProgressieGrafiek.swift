// De grafieken van Progressie: de kleine op de vier kaarten en de grote op de detailpagina's (progressie-grafiek.js).
// Geel is wat telt: de lijn, en de staaf die je aantikte (anders de laatste). Gedempt is wat voorbij is, roze enkel voor
// voeding boven je doel. Elke macro heeft overal haar eigen kleur. Een doel is altijd een stippellijn.
// Tik op een grafiek, of schuif erover met je vinger, en je leest de waarde en de dag; nog eens tikken en het vakje is weg.
import SwiftUI
import UIKit

// MARK: klein, op een kaart

struct ProgressieMini: View {
    let grafiek: ProgressieStand.Grafiek
    private static let breed: CGFloat = 104, hoog: CGFloat = 46

    /// Eén punt is nog geen verloop: dan staan enkel het getal en de zin op de kaart.
    static func kan(_ g: ProgressieStand.Grafiek?) -> Bool { g.map { $0.punten.count >= 2 && (!$0.staaf || ($0.punten.max() ?? 0) > 0 || ($0.doel ?? 0) > 0) } ?? false }

    var body: some View {
        Canvas { c, _ in grafiek.staaf ? staven(c) : lijn(c) }
            .frame(width: Self.breed, height: Self.hoog).accessibilityHidden(true)
    }
    private func lijn(_ c: GraphicsContext) {
        let p = grafiek.punten, alle = p + (grafiek.doel.map { [$0] } ?? []), top = alle.max()!, onder = alle.min()!
        func y(_ v: Double) -> CGFloat { 4 + (Self.hoog - 8) * (top == onder ? 0.5 : 1 - (v - onder) / (top - onder)) }
        func x(_ i: Int) -> CGFloat { 4 + (Self.breed - 12) * CGFloat(i) / CGFloat(p.count - 1) }
        if let doel = grafiek.doel {
            c.stroke(Path { $0.move(to: CGPoint(x: 2, y: y(doel))); $0.addLine(to: CGPoint(x: Self.breed - 2, y: y(doel))) }, with: .color(ProgressieStijl.onderhoud), style: StrokeStyle(lineWidth: 1.4, dash: [4, 4]))
        }
        c.stroke(Path { pad in for (i, v) in p.enumerated() { let punt = CGPoint(x: x(i), y: y(v)); if i == 0 { pad.move(to: punt) } else { pad.addLine(to: punt) } } },
                 with: .color(Kleur.accent), style: StrokeStyle(lineWidth: 2.6, lineCap: .round, lineJoin: .round))
        c.fill(Path(ellipseIn: CGRect(x: x(p.count - 1) - 4.2, y: y(p.last!) - 4.2, width: 8.4, height: 8.4)), with: .color(Kleur.accent))
    }
    private func staven(_ c: GraphicsContext) {
        let p = grafiek.punten, top = max(p.max() ?? 0, grafiek.doel ?? 0), b = (Self.breed - 4) / CGFloat(p.count)
        guard top > 0 else { return }
        func h(_ v: Double) -> CGFloat { (Self.hoog - 8) * v / top }
        for (i, v) in p.enumerated() {
            let hoogte = max(2, h(v))
            c.fill(Path(roundedRect: CGRect(x: 2 + CGFloat(i) * b + b * 0.14, y: Self.hoog - hoogte, width: b * 0.72, height: hoogte), cornerRadius: min(4, b * 0.2)),
                   with: .color(i == p.count - 1 ? Kleur.accent : ProgressieStijl.voorbij))
        }
        if let doel = grafiek.doel {
            let y = Self.hoog - h(doel)
            c.stroke(Path { $0.move(to: CGPoint(x: 0, y: y)); $0.addLine(to: CGPoint(x: Self.breed, y: y)) }, with: .color(ProgressieStijl.stippelStaaf), style: StrokeStyle(lineWidth: 1.4, dash: [4, 4]))
        }
    }
}

/// Een streep over de volle breedte, gestippeld.
private struct ProgressieStreep: View {
    let kleur: Color
    let dikte: CGFloat
    let streep: [CGFloat]
    var body: some View {
        GeometryReader { g in
            Path { $0.move(to: CGPoint(x: 0, y: dikte / 2)); $0.addLine(to: CGPoint(x: g.size.width, y: dikte / 2)) }
                .stroke(kleur, style: StrokeStyle(lineWidth: dikte, lineCap: streep[0] < 1 ? .round : .butt, dash: streep))
        }
        .frame(height: dikte)
    }
}

/// Een begin en een einde onder een grafiek.
private struct ProgressieOnderschrift: View {
    let links: String
    let rechts: String
    var body: some View {
        HStack(alignment: .top, spacing: 12) { Text(links); Spacer(minLength: 0); Text(rechts).multilineTextAlignment(.trailing) }
            .font(.tekst(13)).foregroundStyle(DagboekStijl.dim).padding(.top, 8)
    }
}

// MARK: wat je aantikte

/// Het vakje boven een grafiek met de waarde en de dag van wat je aantikte. Het blijft binnen de grafiek, ook aan de rand.
private struct ProgressieWolk: View {
    let waarde: String
    let bij: String
    /// Het midden van wat je aantikte, en hoe breed de grafiek is.
    let x: CGFloat
    let breed: CGFloat
    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 8) {
            Text(waarde).font(.tekst(15, .bold)).foregroundStyle(Kleur.tekst)
            if !bij.isEmpty { Text(bij).font(.tekst(13)).foregroundStyle(DagboekStijl.zacht) }
        }
        .lineLimit(1).fixedSize().padding(.horizontal, 10).padding(.vertical, 5)
        .background(RoundedRectangle(cornerRadius: 9, style: .continuous).fill(ProgressieStijl.wolk))
        .alignmentGuide(.leading) { d in -min(max(0, x - d.width / 2), max(0, breed - d.width)) }
        .transition(.opacity)
    }
}
/// Een punt op een lijn, met een randje in de kleur van de achtergrond.
private struct ProgressiePunt: View {
    let kleur: Color
    var maat: CGFloat = 8
    var rand: Color = ProgressieStijl.vlak
    var body: some View { Circle().fill(kleur).frame(width: maat, height: maat).padding(2).background(Circle().fill(rand)) }
}

// MARK: groot: een lijn

struct ProgressieLijn: View {
    let vlak: PVlak
    let label: String
    var doelTekst = ""
    var links = ""
    var rechts = ""
    /// De eerste en de laatste waarde bij hun punt.
    var waarden: (String, String)? = nil
    /// Per punt de waarde en de dag voor het vakje als je op de lijn tikt.
    var lees: [(waarde: String, bij: String)] = []
    @State private var keuze: Int?
    @ScaledMetric(relativeTo: .footnote) private var wolkHoog: CGFloat = 34
    private let hoogte: CGFloat = 174

    var body: some View {
        let hoofd = lees.isEmpty ? 0 : min(wolkHoog, 60), gekozen = keuze.flatMap { lees.indices.contains($0) && vlak.lijn.indices.contains($0) ? $0 : nil }
        VStack(alignment: .leading, spacing: 0) {
            GeometryReader { g in
                let b = g.size.width
                let punt: (PVlak.Plek) -> CGPoint = { CGPoint(x: $0.x * b, y: $0.y * hoogte) }
                ZStack(alignment: .topLeading) {
                    if let gekozen { Rectangle().fill(ProgressieStijl.wijzer).frame(width: 1, height: hoogte + 6).offset(x: vlak.lijn[gekozen].x * b - 0.5, y: -6) }
                    if let doel = vlak.doel { ProgressieStreep(kleur: ProgressieStijl.stippel, dikte: 1.5, streep: [5, 6]).offset(y: doel.y * hoogte - 0.75) }
                    Path { pad in for p in vlak.punten { let m = punt(p); pad.addEllipse(in: CGRect(x: m.x - 3, y: m.y - 3, width: 6, height: 6)) } }.fill(ProgressieStijl.weging)
                    Path { pad in for (i, p) in vlak.lijn.enumerated() { if i == 0 { pad.move(to: punt(p)) } else { pad.addLine(to: punt(p)) } } }
                        .stroke(Kleur.accent, style: StrokeStyle(lineWidth: 3.2, lineCap: .round, lineJoin: .round))
                    if let eind = vlak.lijn.last {
                        Circle().fill(Kleur.accent).frame(width: 13, height: 13).background(Circle().fill(Kleur.bg).frame(width: 17, height: 17)).position(punt(eind))
                        if let doel = vlak.doel, !doelTekst.isEmpty { doelRegel(doel.y, eind: eind.y, breed: b) }
                    }
                    if let waarden, let eerste = vlak.lijn.first, let eind = vlak.lijn.last {
                        waarde(waarden.0, eerste, breed: b, links: true)
                        waarde(waarden.1, eind, breed: b, links: false)
                    }
                    if let gekozen {
                        ProgressiePunt(kleur: Kleur.tekst, maat: 11).position(punt(vlak.lijn[gekozen]))
                        ProgressieWolk(waarde: lees[gekozen].waarde, bij: lees[gekozen].bij, x: vlak.lijn[gekozen].x * b, breed: b).offset(y: -hoofd)
                    }
                }
                .frame(width: b, height: hoogte, alignment: .topLeading)
                .overlay { if !lees.isEmpty { ProgressieVinger { x, schuift in kies((x - 8) / max(1, b), schuift: schuift) }.padding(-8) } }
            }
            .frame(height: hoogte).padding(.top, hoofd).padding(.leading, 5).padding(.trailing, 8)
            ProgressieOnderschrift(links: links, rechts: rechts)
        }
        .padding(.top, lees.isEmpty ? 20 : 6)
        .animation(.snappy(duration: 0.18), value: keuze).sensoryFeedback(.selection, trigger: keuze)
        .onChange(of: lees.map(\.bij)) { keuze = nil }
        .accessibilityElement(children: .ignore).accessibilityLabel(label).accessibilityAddTraits(.isImage)
        .progressieStap(aantal: lees.count, keuze: $keuze) { "\(lees[$0].waarde), \(lees[$0].bij)" }
    }
    /// Het punt dat het dichtst bij je vinger ligt; nog eens tikken en het vakje is weg.
    private func kies(_ x: CGFloat, schuift: Bool) {
        guard let raak = vlak.lijn.indices.min(by: { abs(vlak.lijn[$0].x - x) < abs(vlak.lijn[$1].x - x) }) else { return }
        keuze = !schuift && keuze == raak ? nil : raak
    }
    /// Het doel staat aan de kant waar de lijn niet loopt, zodat tekst en lijn elkaar niet raken.
    private func doelRegel(_ y: Double, eind: Double, breed: CGFloat) -> some View {
        let onder = (y >= eind && y < 0.88) || y < 0.12
        return Text(doelTekst).font(.tekst(13)).foregroundStyle(Color(hex: 0xc2c2c2)).padding(.vertical, 4)
            .frame(width: breed, alignment: .trailing).alignmentGuide(.top) { d in (onder ? 0 : d.height) - y * hoogte }
    }
    private func waarde(_ tekst: String, _ p: PVlak.Plek, breed: CGFloat, links: Bool) -> some View {
        Text(tekst).font(.tekst(14, .semibold)).foregroundStyle(Kleur.tekst).lineLimit(1)
            .frame(width: breed, alignment: links ? .leading : .trailing)
            .alignmentGuide(.top) { d in (p.y < 0.18 ? -10 : d.height + 10) - p.y * hoogte }
    }
}

// MARK: groot: staven

struct ProgressieStaven: View {
    /// `lees` en `bij` staan in het vakje als je op de staaf tikt ("46.010 kg", "week van 9 nov").
    struct Staaf { let waarde: Double; var tekst = ""; var nu = false; var boven = false; var lees = ""; var bij = "" }
    struct Lijn { let waarde: Double; var onderhoud = false }
    let staven: [Staaf]
    var lijnen: [Lijn] = []
    let label: String
    let links: String
    let rechts: String
    var kleur: Color = Kleur.accent
    /// Een stippellijn met een puntje op elke top: zo zie je het verloop over de staven heen.
    var toppen = false
    @State private var keuze: Int?
    @ScaledMetric(relativeTo: .footnote) private var tekstHoog: CGFloat = 22
    @ScaledMetric(relativeTo: .footnote) private var wolkHoog: CGFloat = 34
    private let hoogte: CGFloat = 138

    var body: some View {
        let top = max(staven.map(\.waarde).max() ?? 0, lijnen.map(\.waarde).max() ?? 0)
        if top > 0 {
            // Staan er getallen boven de staven, dan blijft daar plaats voor.
            let boven = staven.contains { !$0.tekst.isEmpty } ? min(tekstHoog, 44) : 0, vlak = hoogte - boven, hoofd = min(wolkHoog, 60)
            let gekozen = keuze.flatMap { staven.indices.contains($0) ? $0 : nil }
            VStack(alignment: .leading, spacing: 0) {
                GeometryReader { g in
                    let b = g.size.width, n = CGFloat(staven.count), kolom = (b - 2 * (n - 1)) / n
                    let midden: (Int) -> CGFloat = { CGFloat($0) * (kolom + 2) + kolom / 2 }
                    ZStack(alignment: .topLeading) {
                        // Een zachte band van het vakje tot de voet: zo zie je ook bij een lege week waar je tikte.
                        if let gekozen {
                            RoundedRectangle(cornerRadius: 5).fill(Color.white.opacity(0.07)).frame(width: kolom, height: hoofd + hoogte - 4).offset(x: midden(gekozen) - kolom / 2, y: 4)
                        }
                        ZStack(alignment: .bottomLeading) {
                            ForEach(Array(staven.enumerated()), id: \.offset) { i, s in
                                VStack(spacing: 3) {
                                    if !s.tekst.isEmpty { Text(s.tekst).font(.tekst(13, .semibold)).foregroundStyle(aan(i, s) ? Kleur.tekst : DagboekStijl.dim).lineLimit(1).minimumScaleFactor(0.6) }
                                    UnevenRoundedRectangle(topLeadingRadius: 4, bottomLeadingRadius: 1, bottomTrailingRadius: 1, topTrailingRadius: 4)
                                        .fill(vul(i, s)).frame(width: min(34, kolom * 0.76), height: max(3, vlak * s.waarde / top))
                                }
                                .frame(width: kolom).offset(x: CGFloat(i) * (kolom + 2))
                            }
                            ForEach(Array(lijnen.enumerated()), id: \.offset) { _, l in
                                ProgressieStreep(kleur: l.onderhoud ? ProgressieStijl.onderhoud : ProgressieStijl.stippelStaaf, dikte: l.onderhoud ? 2 : 1.5, streep: l.onderhoud ? [0.1, 4] : [5, 4])
                                    .offset(y: -vlak * l.waarde / top)
                            }
                        }
                        .frame(width: b, height: hoogte, alignment: .bottomLeading)
                        .overlay(alignment: .topLeading) { if toppen, staven.count > 1 { toplijn(vlak: vlak, top: top, midden: midden, gekozen: gekozen) } }
                        .offset(y: hoofd)
                        if let gekozen, !staven[gekozen].lees.isEmpty { ProgressieWolk(waarde: staven[gekozen].lees, bij: staven[gekozen].bij, x: midden(gekozen), breed: b) }
                    }
                    .frame(width: b, height: hoofd + hoogte, alignment: .topLeading)
                    .overlay {
                        ProgressieVinger { x, schuift in
                            let raak = min(staven.count - 1, max(0, Int(x / (kolom + 2))))
                            keuze = !schuift && keuze == raak ? nil : raak
                        }
                    }
                }
                .frame(height: hoofd + hoogte)
                ProgressieOnderschrift(links: links, rechts: rechts)
            }
            .padding(.top, 2)
            .animation(.snappy(duration: 0.18), value: keuze).animation(.easeOut(duration: 0.25), value: staven.map(\.waarde))
            .sensoryFeedback(.selection, trigger: keuze)
            // Andere dagen: dan slaat wat je aantikte nergens meer op. Andere waarden bij dezelfde dagen mogen blijven staan.
            .onChange(of: staven.map(\.bij)) { keuze = nil }
            .accessibilityElement(children: .ignore).accessibilityLabel(label).accessibilityAddTraits(.isImage)
            .progressieStap(aantal: staven.count, keuze: $keuze) { "\(staven[$0].lees), \(staven[$0].bij)" }
        }
    }
    /// De staaf die telt: wat je aantikte, en anders de laatste.
    private func aan(_ i: Int, _ s: Staaf) -> Bool { keuze.map { $0 == i } ?? s.nu }
    private func vul(_ i: Int, _ s: Staaf) -> Color {
        if s.waarde <= 0 { return keuze == i ? ProgressieStijl.weging : ProgressieStijl.leeg }
        if s.boven { return aan(i, s) ? Kleur.fout : ProgressieStijl.bovenDoel }
        return aan(i, s) ? kleur : kleur == Kleur.accent ? ProgressieStijl.voorbij : kleur.opacity(0.5)
    }
    private func toplijn(vlak: CGFloat, top: Double, midden: (Int) -> CGFloat, gekozen: Int?) -> some View {
        let punten = staven.enumerated().map { CGPoint(x: midden($0.offset), y: hoogte - max(3, vlak * $0.element.waarde / top)) }
        return ZStack(alignment: .topLeading) {
            Path { $0.addLines(punten) }.stroke(ProgressieStijl.toplijn, style: StrokeStyle(lineWidth: 2, lineCap: .round, lineJoin: .round, dash: [3, 6]))
            ForEach(Array(punten.enumerated()), id: \.offset) { i, p in ProgressiePunt(kleur: ProgressieStijl.toplijn, maat: i == gekozen ? 10 : 6).position(p) }
        }
        .allowsHitTesting(false)
    }
}

// MARK: groot: lijnen over lange tijd

/// Een of meer lijnen over lange tijd, op één schaal met dunne hulplijnen. Tik erop en je leest de waarden van dat moment.
struct ProgressieLijnen: View {
    /// Een waarde per punt; zonder gegevens is er geen punt en onderbreekt de lijn.
    struct Reeks: Identifiable { let id: String; let naam: String; let kleur: Color; let waarden: [Double?] }
    let reeksen: [Reeks]
    /// Per punt de dag, zoals ze in het vakje staat ("week van 9 nov").
    let bij: [String]
    /// Wat er boven de schaal staat ("g", "kg").
    let eenheid: String
    let label: String
    let links: String
    let rechts: String
    /// De schaal begint bij nul. Bij je gewicht niet: daar zou de lijn plat liggen.
    var vanNul = true
    /// Deze lijn springt eruit en de andere worden zachter.
    var uitgelicht: String? = nil
    /// De lijn loopt door over een stuk zonder gegevens.
    var verbind = false
    /// De waarde zoals ze in het vakje staat ("81,4 kg").
    let schrijf: (Double) -> String
    @State private var keuze: Int?
    @ScaledMetric(relativeTo: .footnote) private var wolkHoog: CGFloat = 34
    private let hoogte: CGFloat = 190

    var body: some View {
        let alle = reeksen.flatMap { $0.waarden.compactMap { $0 } }
        if let hoog = alle.max(), let laag = alle.min(), bij.count > 1 {
            let streep = PRekenen.schaal(laag, hoog, vanNul: vanNul), onder = streep.first!, boven = streep.last!, hoofd = min(wolkHoog, 60)
            let y: (Double) -> CGFloat = { hoogte * (1 - CGFloat(($0 - onder) / max(0.0001, boven - onder))) }
            VStack(alignment: .leading, spacing: 0) {
                HStack(alignment: .top, spacing: 8) {
                    // Elk getal staat met zijn midden op zijn hulplijn.
                    ZStack(alignment: .topTrailing) { ForEach(streep, id: \.self) { w in Text(ProgressieTekst.cijfer(w)).fixedSize().frame(height: 0).offset(y: y(w)) } }
                        .frame(height: hoogte, alignment: .topTrailing)
                        // De eenheid telt niet mee voor de breedte, en maakt plaats voor het vakje.
                        .overlay(alignment: .topLeading) { Text(eenheid).fixedSize().offset(y: -hoofd).opacity(keuze == nil ? 1 : 0) }
                        .font(.tekst(13)).foregroundStyle(DagboekStijl.dimmer).dynamicTypeSize(...DynamicTypeSize.accessibility1)
                    GeometryReader { g in vlak(breed: g.size.width, streep: streep, y: y, hoofd: hoofd) }.frame(height: hoogte).padding(.trailing, 6)
                }
                .padding(.top, hoofd)
                ProgressieOnderschrift(links: links, rechts: rechts)
            }
            .padding(.top, 6)
            .animation(.snappy(duration: 0.18), value: keuze).animation(.easeOut(duration: 0.22), value: uitgelicht)
            .sensoryFeedback(.selection, trigger: keuze)
            .onChange(of: bij) { keuze = nil }
            .accessibilityElement(children: .ignore).accessibilityLabel(label).accessibilityAddTraits(.isImage)
            .progressieStap(aantal: bij.count, keuze: $keuze) { i in ([bij[i]] + reeksen.compactMap { r in r.waarden[i].map { reeksen.count > 1 ? "\(r.naam) \(schrijf($0))" : schrijf($0) } }).joined(separator: ", ") }
        }
    }

    private func vlak(breed b: CGFloat, streep: [Double], y: @escaping (Double) -> CGFloat, hoofd: CGFloat) -> some View {
        let x: (Int) -> CGFloat = { b * CGFloat($0) / CGFloat(max(1, bij.count - 1)) }
        let gekozen = keuze.flatMap { i in bij.indices.contains(i) && reeksen.contains { $0.waarden[i] != nil } ? i : nil }
        return ZStack(alignment: .topLeading) {
            ForEach(streep, id: \.self) { w in Rectangle().fill(DagboekStijl.lijn).frame(width: b + 6, height: 1).offset(y: y(w) - 0.5) }
            if let gekozen { Rectangle().fill(ProgressieStijl.wijzer).frame(width: 1, height: hoogte).offset(x: x(gekozen) - 0.5) }
            ForEach(reeksen) { r in lijn(r, x: x, y: y).opacity(uitgelicht == nil || uitgelicht == r.id ? 1 : 0.2) }
            if let gekozen {
                ForEach(reeksen) { r in if let w = r.waarden[gekozen] { ProgressiePunt(kleur: r.kleur, maat: 10).position(x: x(gekozen), y: y(w)) } }
                if reeksen.count == 1, let w = reeksen[0].waarden[gekozen] { ProgressieWolk(waarde: schrijf(w), bij: bij[gekozen], x: x(gekozen), breed: b).offset(y: -hoofd) }
                else { kaartje(gekozen, x: x(gekozen), breed: b) }
            }
        }
        .frame(width: b, height: hoogte, alignment: .topLeading)
        .overlay {
            ProgressieVinger { plek, schuift in
                let ver: (Int) -> CGFloat = { abs(x($0) - (plek - 8)) }
                guard let raak = bij.indices.filter({ i in reeksen.contains { $0.waarden[i] != nil } }).min(by: { ver($0) < ver($1) }) else { return }
                keuze = !schuift && keuze == raak ? nil : raak
            }
            .padding(-8)
        }
    }

    @ViewBuilder private func lijn(_ r: Reeks, x: @escaping (Int) -> CGFloat, y: @escaping (Double) -> CGFloat) -> some View {
        let punten = r.waarden.enumerated().compactMap { i, w in w.map { (i: i, plek: CGPoint(x: x(i), y: y($0))) } }
        let dik: CGFloat = reeksen.count == 1 ? 3 : uitgelicht == r.id ? 3.4 : 2.4
        Path { pad in
            for (nr, p) in punten.enumerated() { if nr > 0, verbind || punten[nr - 1].i == p.i - 1 { pad.addLine(to: p.plek) } else { pad.move(to: p.plek) } }
        }
        .stroke(r.kleur, style: StrokeStyle(lineWidth: dik, lineCap: .round, lineJoin: .round))
        // Een punt zonder buren maakt geen lijn: dan staat er een bolletje. Het laatste punt krijgt er altijd een.
        ForEach(Array(punten.enumerated()), id: \.element.i) { nr, p in
            let alleen = !verbind && (nr == 0 || punten[nr - 1].i != p.i - 1) && (nr == punten.count - 1 || punten[nr + 1].i != p.i + 1)
            if alleen || nr == punten.count - 1 { ProgressiePunt(kleur: r.kleur, maat: reeksen.count == 1 ? 11 : 8).position(p.plek) }
        }
    }

    /// Bij meer dan één lijn: de dag met elke waarde onder elkaar, aan de kant waar je vinger niet staat.
    private func kaartje(_ i: Int, x: CGFloat, breed b: CGFloat) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(bij[i]).font(.tekst(13)).foregroundStyle(DagboekStijl.zacht)
            ForEach(reeksen) { r in
                if let w = r.waarden[i] {
                    HStack(spacing: 7) {
                        Circle().fill(r.kleur).frame(width: 8, height: 8)
                        Text(r.naam).font(.tekst(13)).foregroundStyle(DagboekStijl.zacht)
                        Spacer(minLength: 10)
                        Text(schrijf(w)).font(.tekst(14, .bold)).foregroundStyle(Kleur.tekst)
                    }
                }
            }
        }
        .lineLimit(1).fixedSize().dynamicTypeSize(...DynamicTypeSize.xxxLarge)
        .padding(.horizontal, 12).padding(.vertical, 9)
        .background(RoundedRectangle(cornerRadius: 11, style: .continuous).fill(ProgressieStijl.wolk))
        .overlay(RoundedRectangle(cornerRadius: 11, style: .continuous).strokeBorder(DagboekStijl.vlakRand, lineWidth: 1))
        .alignmentGuide(.leading) { d in -min(max(0, x > b / 2 ? x - d.width - 14 : x + 14), max(0, b - d.width)) }
        .transition(.opacity).allowsHitTesting(false)
    }
}

// MARK: je vinger over een grafiek

/// Waar een vinger tikt of opzij schuift. De veeg terug blijft hier af (`TerugVeeg.eigenBeweging` kent dit vlak): anders veegde je
/// het scherm weg terwijl je over de lijn schoof. Op en neer rolt de pagina gewoon.
struct ProgressieVinger: UIViewRepresentable {
    /// Waar de vinger staat, van links, en of hij schuift (dan blijft wat je koos staan) of tikte.
    let raak: (CGFloat, Bool) -> Void
    func makeUIView(context: Context) -> ProgressieSchuifVlak { ProgressieSchuifVlak() }
    func updateUIView(_ vlak: ProgressieSchuifVlak, context: Context) { vlak.raak = raak }
}
final class ProgressieSchuifVlak: UIView, UIGestureRecognizerDelegate {
    var raak: (CGFloat, Bool) -> Void = { _, _ in }
    private let schuif = UIPanGestureRecognizer()

    override init(frame: CGRect) {
        super.init(frame: frame)
        backgroundColor = .clear; isAccessibilityElement = false
        schuif.maximumNumberOfTouches = 1; schuif.delegate = self; schuif.addTarget(self, action: #selector(schuift))
        addGestureRecognizer(schuif); addGestureRecognizer(UITapGestureRecognizer(target: self, action: #selector(tikt)))
    }
    @available(*, unavailable) required init?(coder: NSCoder) { fatalError() }

    @objc private func tikt(_ tik: UITapGestureRecognizer) { raak(tik.location(in: self).x, false) }
    @objc private func schuift(_ schuif: UIPanGestureRecognizer) { if schuif.state == .began || schuif.state == .changed { raak(schuif.location(in: self).x, true) } }

    /// Enkel opzij: anders beslist de pagina.
    override func gestureRecognizerShouldBegin(_ gebaar: UIGestureRecognizer) -> Bool {
        guard gebaar === schuif else { return true }
        let snelheid = schuif.velocity(in: self), weg = schuif.translation(in: self), richting = snelheid == .zero ? weg : snelheid
        return abs(richting.x) > abs(richting.y)
    }
    /// Rollen, een blad wegtrekken of de pagina terugvegen wacht tot duidelijk is dat je niet opzij schuift.
    func gestureRecognizer(_ gebaar: UIGestureRecognizer, shouldBeRequiredToFailBy ander: UIGestureRecognizer) -> Bool { gebaar === schuif && ander is UIPanGestureRecognizer }
}

private extension View {
    /// Met de schermlezer stap je van punt naar punt: omhoog is later, omlaag is vroeger.
    @ViewBuilder func progressieStap(aantal: Int, keuze: Binding<Int?>, lees: @escaping (Int) -> String) -> some View {
        if aantal > 0 {
            accessibilityValue(keuze.wrappedValue.flatMap { $0 < aantal ? lees($0) : nil } ?? "")
                .accessibilityAdjustableAction { richting in
                    let nu = keuze.wrappedValue ?? aantal
                    switch richting {
                    case .increment: keuze.wrappedValue = min(aantal - 1, nu + 1)
                    case .decrement: keuze.wrappedValue = max(0, nu - 1)
                    @unknown default: break
                    }
                }
        } else { self }
    }
}

/// Wat de lijn met de puntjes betekent, onder de grafiek. Je doel heeft geen uitleg nodig: dat staat in de tegel eronder.
struct ProgressieLegende: View {
    let onderhoud: String
    var body: some View {
        HStack(spacing: 8) {
            ProgressieStreep(kleur: ProgressieStijl.onderhoud, dikte: 2, streep: [0.1, 4]).frame(width: 16)
            Text(onderhoud).font(.tekst(14)).foregroundStyle(DagboekStijl.dim).fixedSize(horizontal: false, vertical: true)
        }
        .accessibilityElement(children: .combine)
        .padding(.top, 8)
    }
}
