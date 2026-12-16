// De spierkaart van Progressie: de lichaamstekening uit data/spierkaart/<man|vrouw>.json (MuscleMap, MIT), waarop een
// spier kleurt naar het aantal sets. De tekening komt als SVG-paden; dit bestand leest die paden en tekent ze.
import SwiftUI

struct ProgressieKaartKant {
    let vak: CGRect
    let omtrek: Path
    let spieren: [(spier: String, pad: Path)]
}
struct ProgressieKaart {
    let voor: ProgressieKaartKant
    let achter: ProgressieKaartKant

    /// Leest de kaart; geeft niets terug als de vorm niet klopt (dan blijft de sectie weg, zoals in de web-app).
    static func lees(_ data: Data) -> ProgressieKaart? {
        guard let json = try? JSONDecoder().decode(JSON.self, from: data) else { return nil }
        func kant(_ k: JSON) -> ProgressieKaartKant? {
            let vb = k["vb"].lijst.compactMap(\.getal)
            guard vb.count == 4, let omtrek = k["omtrek"].tekst, let spieren = k["spieren"].object else { return nil }
            let paden = spieren.sorted { $0.key < $1.key }.compactMap { (sleutel, d) in d.tekst.map { (spier: sleutel, pad: SVGPad.lees($0)) } }
            return ProgressieKaartKant(vak: CGRect(x: vb[0], y: vb[1], width: vb[2], height: vb[3]), omtrek: SVGPad.lees(omtrek), spieren: paden)
        }
        guard let voor = kant(json["kanten"]["voor"]), let achter = kant(json["kanten"]["achter"]) else { return nil }
        return ProgressieKaart(voor: voor, achter: achter)
    }
}

/// Eén kant van het lichaam. Een tik op een gekleurde spier meldt welke spier het is.
struct ProgressieKaartBeeld: View {
    let kant: ProgressieKaartKant
    let niveaus: [String: Int]
    let label: String
    let tik: (String) -> Void

    private func schaal(_ maat: CGSize) -> CGAffineTransform {
        let s = min(maat.width / kant.vak.width, maat.height / kant.vak.height)
        let dx = (maat.width - kant.vak.width * s) / 2, dy = (maat.height - kant.vak.height * s) / 2
        return CGAffineTransform(translationX: dx, y: dy).scaledBy(x: s, y: s).translatedBy(x: -kant.vak.minX, y: -kant.vak.minY)
    }

    var body: some View {
        GeometryReader { ruimte in
            Canvas { context, maat in
                let t = schaal(maat)
                context.fill(kant.omtrek.applying(t), with: .color(Color(hex: 0x1e1e1e)))
                for (spier, pad) in kant.spieren {
                    let kleur: Color
                    switch niveaus[spier] ?? 0 {
                    case 1: kleur = Kleur.accent.opacity(0.3)
                    case 2: kleur = Kleur.accent.opacity(0.62)
                    case 3: kleur = Kleur.accent
                    default: kleur = Color(hex: 0x343434)
                    }
                    context.fill(pad.applying(t), with: .color(kleur))
                }
            }
            .contentShape(Rectangle())
            .gesture(SpatialTapGesture().onEnded { waarde in
                let punt = waarde.location.applying(schaal(ruimte.size).inverted())
                if let raak = kant.spieren.first(where: { (niveaus[$0.spier] ?? 0) > 0 && $0.pad.contains(punt) }) { tik(raak.spier) }
            })
        }
        .aspectRatio(kant.vak.width / kant.vak.height, contentMode: .fit)
        .frame(maxHeight: 360)
        .accessibilityElement().accessibilityLabel(label)
    }
}

/// Een SVG-pad lezen. De kaart gebruikt alleen M (absoluut) en l, c, q, a, z (relatief); de andere staan er voor de zekerheid bij.
enum SVGPad {
    static func lees(_ d: String) -> Path {
        var pad = Path()
        let tekens = Array(d.utf8)
        var i = 0, huidig = CGPoint.zero, begin = CGPoint.zero, opdracht: UInt8 = 0

        func isCijfer(_ c: UInt8) -> Bool { c >= 48 && c <= 57 }
        func slaOver() { while i < tekens.count, tekens[i] == 32 || tekens[i] == 44 || tekens[i] == 10 || tekens[i] == 9 || tekens[i] == 13 { i += 1 } }
        func getal() -> CGFloat? {
            slaOver()
            let start = i
            if i < tekens.count, tekens[i] == 45 || tekens[i] == 43 { i += 1 }
            while i < tekens.count, isCijfer(tekens[i]) { i += 1 }
            if i < tekens.count, tekens[i] == 46 { i += 1; while i < tekens.count, isCijfer(tekens[i]) { i += 1 } }
            guard i > start, let tekst = String(bytes: tekens[start..<i], encoding: .utf8), let n = Double(tekst) else { i = start; return nil }
            return CGFloat(n)
        }
        func vlag() -> Bool? {
            slaOver()
            guard i < tekens.count, tekens[i] == 48 || tekens[i] == 49 else { return nil }
            defer { i += 1 }
            return tekens[i] == 49
        }
        func volgtGetal() -> Bool { slaOver(); return i < tekens.count && (isCijfer(tekens[i]) || tekens[i] == 45 || tekens[i] == 46 || tekens[i] == 43) }

        while i < tekens.count {
            slaOver()
            guard i < tekens.count else { break }
            let c = tekens[i]
            if (c >= 65 && c <= 90) || (c >= 97 && c <= 122) { opdracht = c; i += 1 } else if opdracht == 0 { break }
            let relatief = opdracht >= 97
            func punt() -> CGPoint? {
                guard let x = getal(), let y = getal() else { return nil }
                return relatief ? CGPoint(x: huidig.x + x, y: huidig.y + y) : CGPoint(x: x, y: y)
            }
            switch opdracht {
            case 77, 109: // M m
                guard let p = punt() else { return pad }
                pad.move(to: p); huidig = p; begin = p
                opdracht = relatief ? 108 : 76
            case 76, 108: // L l
                guard let p = punt() else { return pad }
                pad.addLine(to: p); huidig = p
            case 67, 99: // C c
                guard let a = punt(), let b = punt(), let p = punt() else { return pad }
                pad.addCurve(to: p, control1: a, control2: b); huidig = p
            case 81, 113: // Q q
                guard let a = punt(), let p = punt() else { return pad }
                pad.addQuadCurve(to: p, control: a); huidig = p
            case 65, 97: // A a
                guard let rx = getal(), let ry = getal(), let hoek = getal(), let groot = vlag(), let mee = vlag(), let p = punt() else { return pad }
                boog(&pad, van: huidig, naar: p, rx: rx, ry: ry, hoek: hoek, groot: groot, mee: mee); huidig = p
            case 90, 122: // Z z
                pad.closeSubpath(); huidig = begin
                if !volgtGetal() { continue }
                return pad
            default:
                return pad
            }
        }
        return pad
    }

    /// Een elliptische boog als bezierkrommen (de omzetting uit de SVG-specificatie, van eindpunten naar middelpunt).
    private static func boog(_ pad: inout Path, van p0: CGPoint, naar p1: CGPoint, rx rxIn: CGFloat, ry ryIn: CGFloat, hoek: CGFloat, groot: Bool, mee: Bool) {
        var rx = abs(rxIn), ry = abs(ryIn)
        guard rx > 0, ry > 0, p0 != p1 else { pad.addLine(to: p1); return }
        let phi = hoek * .pi / 180, cosP = cos(phi), sinP = sin(phi)
        let dx = (p0.x - p1.x) / 2, dy = (p0.y - p1.y) / 2
        let x1 = cosP * dx + sinP * dy, y1 = -sinP * dx + cosP * dy
        let lambda = (x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry)
        if lambda > 1 { rx *= sqrt(lambda); ry *= sqrt(lambda) }
        let teller = rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1, noemer = rx * rx * y1 * y1 + ry * ry * x1 * x1
        var factor = noemer == 0 ? 0 : sqrt(max(0, teller / noemer))
        if groot == mee { factor = -factor }
        let cx1 = factor * rx * y1 / ry, cy1 = -factor * ry * x1 / rx
        let cx = cosP * cx1 - sinP * cy1 + (p0.x + p1.x) / 2, cy = sinP * cx1 + cosP * cy1 + (p0.y + p1.y) / 2
        func hoekVan(_ ux: CGFloat, _ uy: CGFloat, _ vx: CGFloat, _ vy: CGFloat) -> CGFloat {
            let punt = ux * vx + uy * vy, lengte = sqrt(ux * ux + uy * uy) * sqrt(vx * vx + vy * vy)
            var a = acos(max(-1, min(1, lengte == 0 ? 1 : punt / lengte)))
            if ux * vy - uy * vx < 0 { a = -a }
            return a
        }
        let start = hoekVan(1, 0, (x1 - cx1) / rx, (y1 - cy1) / ry)
        var delta = hoekVan((x1 - cx1) / rx, (y1 - cy1) / ry, (-x1 - cx1) / rx, (-y1 - cy1) / ry)
        if !mee, delta > 0 { delta -= 2 * .pi } else if mee, delta < 0 { delta += 2 * .pi }
        let stukken = max(1, Int(ceil(abs(delta) / (.pi / 2))))
        let stap = delta / CGFloat(stukken), t = 4 / 3 * tan(stap / 4)
        func plek(_ a: CGFloat) -> CGPoint { CGPoint(x: cx + rx * cos(a) * cosP - ry * sin(a) * sinP, y: cy + rx * cos(a) * sinP + ry * sin(a) * cosP) }
        func richting(_ a: CGFloat) -> CGPoint { CGPoint(x: -rx * sin(a) * cosP - ry * cos(a) * sinP, y: -rx * sin(a) * sinP + ry * cos(a) * cosP) }
        var a = start
        for n in 0..<stukken {
            let b = a + stap, pa = plek(a), pb = n == stukken - 1 ? p1 : plek(b), ra = richting(a), rb = richting(b)
            pad.addCurve(to: pb, control1: CGPoint(x: pa.x + t * ra.x, y: pa.y + t * ra.y), control2: CGPoint(x: pb.x - t * rb.x, y: pb.y - t * rb.y))
            a = b
        }
    }
}
