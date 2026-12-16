// De blokken van de pagina Progressie, elk zoals zijn sectie in de web-app (assets/features/client/progress.js en
// progress.css). Maten en kleuren volgen de CSS.
import SwiftUI

// MARK: kleine bouwstenen van deze pagina

/// De kop van een sectie: links de titel, rechts een link of een aantal.
struct ProgressieSectieKop<Rechts: View>: View {
    let titel: String
    @ViewBuilder var rechts: () -> Rechts
    var body: some View {
        HStack(alignment: .center, spacing: 12) {
            Text(titel).font(.tekst(16, .bold)).foregroundStyle(Kleur.tekst).accessibilityAddTraits(.isHeader)
            Spacer(minLength: 8)
            rechts()
        }
        .frame(minHeight: 44).padding(.top, 32).padding(.bottom, 8)
    }
}
extension ProgressieSectieKop where Rechts == EmptyView { init(titel: String) { self.init(titel: titel) { EmptyView() } } }

/// Een gele link rechts in een sectiekop ("Naar je schema").
struct ProgressieLink: View {
    let tekst: String
    let actie: () -> Void
    var body: some View {
        Button(action: actie) { Text(tekst).font(.tekst(12)).underline().foregroundStyle(Kleur.accent).frame(minHeight: 44).contentShape(Rectangle()) }.buttonStyle(.plain)
    }
}

/// De knop met een rand ("Alle 25 metingen tonen").
struct ProgressieStilleKnop: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label.font(.kop(20)).textCase(.uppercase).foregroundStyle(Color(hex: 0xd4d4d4))
            .frame(maxWidth: .infinity, minHeight: 50)
            .overlay(RoundedRectangle(cornerRadius: 8, style: .continuous).stroke(Kleur.lijn, lineWidth: 1))
            .opacity(configuration.isPressed ? 0.7 : 1).contentShape(Rectangle())
    }
}

/// Twee of meer keuzes als pillen ("30 dagen", "90 dagen").
struct ProgressieKeuzes<W: Hashable>: View {
    let opties: [(W, String)]
    let keuze: W
    let label: String
    let kies: (W) -> Void
    var body: some View {
        HStack(spacing: 8) {
            ForEach(opties, id: \.0) { optie in
                let actief = optie.0 == keuze
                Button { kies(optie.0) } label: {
                    Text(optie.1).font(.tekst(13)).foregroundStyle(actief ? Kleur.accent : Kleur.dim).lineLimit(1)
                        .padding(.horizontal, 14).frame(minHeight: 44)
                        .overlay(Capsule().stroke(actief ? Kleur.accent : Kleur.lijn, lineWidth: 1))
                        .contentShape(Capsule())
                }
                .buttonStyle(.plain).accessibilityAddTraits(actief ? .isSelected : [])
            }
        }
        .accessibilityElement(children: .contain).accessibilityLabel(label)
    }
}

struct ProgressiePil: View {
    let tekst: String
    var kleur: Color = Kleur.dim
    var rand: Color = Kleur.lijn
    var body: some View {
        Text(tekst).font(.tekst(9)).foregroundStyle(kleur).lineLimit(1).fixedSize()
            .padding(.horizontal, 7).padding(.vertical, 4).overlay(Capsule().stroke(rand, lineWidth: 1))
    }
    static func status(_ status: String) -> ProgressiePil {
        switch status {
        case "sterker": return ProgressiePil(tekst: "Sterker", kleur: Color(hex: 0xb5daba), rand: Color(hex: 0x426e47))
        case "terugval": return ProgressiePil(tekst: "Terugval", kleur: Color(hex: 0xf0a9a0), rand: Color(hex: 0x7d3a33))
        default: return ProgressiePil(tekst: "Plateau", kleur: Color(hex: 0xf3d98b), rand: Color(hex: 0x7d6a2c))
        }
    }
}

/// Een rij in een lijst: titel, een regel eronder, rechts iets kleins. Met een lijn eronder.
struct ProgressieRij<Rechts: View>: View {
    let titel: String
    let detail: String
    @ViewBuilder var rechts: () -> Rechts
    var body: some View {
        HStack(alignment: .center, spacing: 12) {
            VStack(alignment: .leading, spacing: 5) {
                Text(titel).font(.tekst(15, .semibold)).foregroundStyle(Kleur.tekst).multilineTextAlignment(.leading)
                if !detail.isEmpty { Text(detail).font(.tekst(12)).foregroundStyle(Kleur.dim).multilineTextAlignment(.leading) }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            rechts()
        }
        .padding(.vertical, 22)
        .overlay(alignment: .bottom) { Rectangle().fill(Kleur.lijn).frame(height: 1) }
        .contentShape(Rectangle())
    }
}

struct ProgressieLeeg: View {
    let titel: String
    let detail: String
    var body: some View {
        VStack(alignment: .leading, spacing: 7) {
            Text(titel).font(.tekst(15, .bold)).foregroundStyle(Kleur.tekst)
            Text(detail).font(.tekst(13)).foregroundStyle(Kleur.dim)
        }
        .padding(.vertical, 28).frame(maxWidth: .infinity, alignment: .leading)
    }
}

private func metTeken(_ n: Double) -> String { "\(n > 0 ? "+" : n < 0 ? "−" : "")\(PRekenen.nl(abs(n)))" }
private func verschilTekst(_ p: PPeriode, _ eenheid: String) -> String {
    guard let verschil = p.verschil, let eerste = p.eerste else { return "" }
    return verschil == 0 ? "Gelijk gebleven sinds \(PDag.kort(eerste.datum))" : "\(metTeken(verschil)) \(eenheid) sinds \(PDag.kort(eerste.datum))"
}
private func waardeTekst(_ waarde: Double, _ eenheid: String) -> String { Opmaak.getal(waarde, decimalen: 1) + (eenheid.isEmpty ? "" : " \(eenheid)") }
private func kortGetal(_ v: Double) -> String { v >= 1000 ? "\(PRekenen.nl((v / 100).rounded() / 10))k" : PRekenen.nl(v) }
private func menging(_ kleur: UInt32, _ deel: Double) -> Color {
    // color-mix(in srgb, kleur deel, #2c2e2b)
    func kanaal(_ verschuif: UInt32) -> Double { Double((kleur >> verschuif) & 0xff) * deel + Double((0x2c2e2b >> verschuif) & 0xff) * (1 - deel) }
    return Color(.sRGB, red: kanaal(16) / 255, green: kanaal(8) / 255, blue: kanaal(0) / 255, opacity: 1)
}
private struct Stippellijn: View {
    var kleur: Color = Kleur.tekst
    var dikte: CGFloat = 1.5
    var streep: [CGFloat] = [5, 4]
    var body: some View {
        GeometryReader { g in Path { $0.move(to: CGPoint(x: 0, y: dikte / 2)); $0.addLine(to: CGPoint(x: g.size.width, y: dikte / 2)) }.stroke(kleur, style: StrokeStyle(lineWidth: dikte, lineCap: streep[0] < 2 ? .round : .butt, dash: streep)) }
            .frame(height: dikte)
    }
}

// MARK: de drie cijfers

struct ProgressieSamenvatting: View {
    let trainingen: Int, ingecheckt: Int, records: Int
    var body: some View {
        HStack(alignment: .top, spacing: 10) {
            cijfer(trainingen, "Trainingen"); cijfer(ingecheckt, "Dagen ingecheckt"); cijfer(records, "Nieuwe records")
        }
        .padding(.vertical, 24)
        .overlay(alignment: .top) { Rectangle().fill(Kleur.lijn).frame(height: 1) }
        .overlay(alignment: .bottom) { Rectangle().fill(Kleur.lijn).frame(height: 1) }
    }
    private func cijfer(_ n: Int, _ label: String) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text("\(n)").font(.tekst(24, .bold)).tracking(-1.2).foregroundStyle(Kleur.tekst)
            Text(label).font(.tekst(12)).foregroundStyle(Kleur.dim)
        }
        .frame(maxWidth: .infinity, alignment: .leading).accessibilityElement(children: .combine)
    }
}

// MARK: doelen

struct ProgressieDoelen: View {
    let stand: DoelenStand?
    let lid: Bool
    let aanpassen: () -> Void

    var body: some View {
        let lijst = stand?.doelen ?? []
        // Zonder doelen: een Kompas-lid krijgt de uitnodiging; voor wie in begeleiding is, staat de sectie er pas als de coach doelen zette.
        if !lijst.isEmpty || lid {
            ProgressieSectieKop(titel: "Jouw doelen") {
                if lid {
                    Button(action: aanpassen) { Text(lijst.isEmpty ? "Stel je doelen in" : "Pas je doelen aan").font(.tekst(12)).foregroundStyle(Kleur.accent).frame(minHeight: 44).contentShape(Rectangle()) }.buttonStyle(.plain)
                }
            }
            if lijst.isEmpty {
                ProgressieLeeg(titel: "Nog geen doelen ingesteld.", detail: "Stel een doel in en volg hier hoe ver je staat.")
            } else {
                VStack(spacing: 10) { ForEach(lijst) { ProgressieDoelRij(doel: $0) } }
                if !lid { Text("Je coach stelt je doelen in.").font(.tekst(12)).foregroundStyle(Kleur.dim).padding(.top, 10) }
            }
        }
    }
}

struct ProgressieDoelRij: View {
    let doel: Doel
    var body: some View {
        let kleur = Kleur.doel(doel.soort)
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .firstTextBaseline, spacing: 10) {
                Text(doel.label).font(.tekst(14, .semibold)).foregroundStyle(Kleur.tekst).lineLimit(1)
                Spacer(minLength: 8)
                Text(doel.wanneer).font(.tekst(11)).foregroundStyle(Kleur.dim).lineLimit(1).fixedSize()
            }
            HStack(alignment: .firstTextBaseline, spacing: 10) {
                Text(doel.huidig == nil ? "–" : Opmaak.waarde(doel.huidig, doel.eenheid)).font(.tekst(26, .bold)).tracking(-0.8).monospacedDigit().foregroundStyle(kleur).lineLimit(1).minimumScaleFactor(0.6)
                Spacer(minLength: 8)
                Text(doel.doelTekst).font(.tekst(13)).foregroundStyle(Kleur.dim).lineLimit(1).fixedSize()
            }
            .padding(.top, 4)
            if let deel = doel.deel {
                GeometryReader { g in
                    ZStack(alignment: .leading) {
                        Capsule().fill(Color(hex: 0x2c2e2b))
                        Capsule().fill(kleur).frame(width: g.size.width * min(1, max(0, deel)))
                    }
                }
                .frame(height: 6).padding(.top, 8)
                .accessibilityElement().accessibilityLabel("\(Int((deel * 100).rounded())) % van je doel")
            }
            if !doel.restTekst.isEmpty { Text(doel.restTekst).font(.tekst(12)).foregroundStyle(Kleur.dim).padding(.top, 6) }
        }
        .padding(.vertical, 12).padding(.leading, 17).padding(.trailing, 14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Kleur.kaart)
        .overlay(alignment: .leading) { Rectangle().fill(kleur).frame(width: 3) }
        .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).stroke(Kleur.lijn, lineWidth: 1))
        .accessibilityElement(children: .combine)
    }
}

// MARK: gewicht

struct ProgressieGewicht: View {
    @ObservedObject var model: ProgressieModel
    let meting: () -> Void
    @State private var dagen = 30
    @State private var alles = false

    var body: some View {
        ProgressieSectieKop(titel: "Gewicht") { ProgressieLink(tekst: "Meting toevoegen", actie: meting) }
        if let laatste = model.gewicht.last {
            let p = PRekenen.periode(model.gewicht, vandaag: model.vandaag, dagen: dagen)
            let kiesbaar = PRekenen.periode(model.gewicht, vandaag: model.vandaag, dagen: 30).punten.count < model.gewicht.count
            let metingen = Array(p.punten.reversed()), zichtbaar = alles ? metingen : Array(metingen.prefix(3))
            HStack(alignment: .bottom, spacing: 12) {
                VStack(alignment: .leading, spacing: 4) {
                    HStack(alignment: .firstTextBaseline, spacing: 5) {
                        Text(PRekenen.nl(laatste.waarde)).font(.tekst(34, .bold)).tracking(-1.3).foregroundStyle(Kleur.tekst)
                        Text("kg").font(.tekst(15, .medium)).foregroundStyle(Kleur.dim)
                    }
                    let onder = verschilTekst(p, "kg")
                    Text(onder.isEmpty ? PDag.lang(laatste.datum) : onder).font(.tekst(13)).foregroundStyle(Kleur.dim)
                }
                Spacer(minLength: 8)
                if kiesbaar { ProgressieKeuzes(opties: [(30, "30 dagen"), (90, "90 dagen")], keuze: dagen, label: "Periode") { dagen = $0; alles = false } }
            }
            if let lijn = PRekenen.lijn(p.punten, doel: model.doelGewicht), let eerste = p.eerste, let eind = p.laatste {
                ProgressieGewichtGrafiek(lijn: lijn)
                    .accessibilityElement().accessibilityLabel("Gewicht van \(PDag.kort(eerste.datum)) tot \(PDag.kort(eind.datum)): van \(PRekenen.nl(eerste.waarde)) kg naar \(PRekenen.nl(eind.waarde)) kg")
                    .padding(.top, 20)
                HStack { Text(PDag.kort(eerste.datum)); Spacer(); Text(PDag.kort(eind.datum)) }.font(.tekst(11)).foregroundStyle(Kleur.dim).padding(.top, 8)
            }
            if !model.vet.isEmpty || !model.spier.isEmpty {
                HStack(alignment: .top, spacing: 12) {
                    if !model.vet.isEmpty { samenstelling(model.vet, "Vetpercentage", "%") }
                    if !model.spier.isEmpty { samenstelling(model.spier, "Spiermassa", "kg") }
                    if model.vet.isEmpty || model.spier.isEmpty { Color.clear.frame(maxWidth: .infinity, maxHeight: 1) }
                }
                .padding(.vertical, 16)
                .overlay(alignment: .top) { Rectangle().fill(Kleur.lijn).frame(height: 1) }
                .overlay(alignment: .bottom) { Rectangle().fill(Kleur.lijn).frame(height: 1) }
                .padding(.top, 18)
            }
            if !zichtbaar.isEmpty {
                VStack(spacing: 0) {
                    HStack { Text("Datum").frame(maxWidth: .infinity, alignment: .leading); Text("Gewicht (kg)").frame(maxWidth: .infinity, alignment: .leading) }
                        .font(.tekst(11)).foregroundStyle(Kleur.dim).padding(.vertical, 12)
                    ForEach(zichtbaar) { punt in
                        HStack { Text(PDag.lang(punt.datum)).frame(maxWidth: .infinity, alignment: .leading); Text(PRekenen.nl(punt.waarde)).frame(maxWidth: .infinity, alignment: .leading) }
                            .font(.tekst(13)).foregroundStyle(Kleur.tekst).padding(.vertical, 13)
                            .overlay(alignment: .top) { Rectangle().fill(Kleur.lijn).frame(height: 1) }
                            .accessibilityElement(children: .combine)
                    }
                }
                .padding(.top, 8)
            }
            if metingen.count > zichtbaar.count {
                Button("Alle \(metingen.count) metingen tonen") { alles = true }.buttonStyle(ProgressieStilleKnop()).padding(.top, 16)
            }
        } else {
            ProgressieLeeg(titel: "Nog geen gewicht geregistreerd.", detail: "Voeg een meting toe om je ontwikkeling te volgen.")
        }
    }

    private func samenstelling(_ reeks: [PPunt], _ label: String, _ eenheid: String) -> some View {
        let p = PRekenen.periode(reeks, vandaag: model.vandaag, dagen: dagen)
        return VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .firstTextBaseline, spacing: 4) {
                Text(PRekenen.nl(reeks.last?.waarde ?? 0)).font(.tekst(22, .bold)).tracking(-0.6).foregroundStyle(Kleur.tekst)
                Text(eenheid).font(.tekst(12, .medium)).foregroundStyle(Kleur.dim)
            }
            Text(label).font(.tekst(12)).foregroundStyle(Kleur.dim)
            if p.verschil != nil { Text(verschilTekst(p, eenheid)).font(.tekst(12)).foregroundStyle(Kleur.dim).padding(.top, 2) }
        }
        .frame(maxWidth: .infinity, alignment: .leading).accessibilityElement(children: .combine)
    }
}

/// De lijn van het gewicht met het veld eronder, de hoogste en laagste waarde als stippellijn en het doelgewicht.
struct ProgressieGewichtGrafiek: View {
    let lijn: PLijn
    var body: some View {
        GeometryReader { g in
            let b = g.size.width - 14, h = g.size.height
            let plek: (PLijn.Plek) -> CGPoint = { p in CGPoint(x: 7 + b * p.x / 100, y: h * p.y / 100) }
            ZStack(alignment: .topLeading) {
                Path { pad in
                    for (i, p) in lijn.punten.enumerated() { i == 0 ? pad.move(to: plek(p)) : pad.addLine(to: plek(p)) }
                    pad.addLine(to: CGPoint(x: 7 + b, y: h)); pad.addLine(to: CGPoint(x: 7, y: h)); pad.closeSubpath()
                }
                .fill(Kleur.accent.opacity(0.07))
                Path { pad in for (i, p) in lijn.punten.enumerated() { i == 0 ? pad.move(to: plek(p)) : pad.addLine(to: plek(p)) } }
                    .stroke(Kleur.accent, style: StrokeStyle(lineWidth: 2, lineCap: .round, lineJoin: .round))
                as_(h * lijn.yHoog / 100, PRekenen.nl(lijn.hoog), boven: true, breedte: g.size.width)
                if lijn.hoog > lijn.laag { as_(h * lijn.yLaag / 100, PRekenen.nl(lijn.laag), boven: false, breedte: g.size.width) }
                if let doel = lijn.doel {
                    Stippellijn(kleur: Kleur.tekst.opacity(0.85)).frame(width: g.size.width).offset(y: h * doel.y / 100)
                    Text("Doel \(waardeTekst(doel.waarde, "kg"))").font(.tekst(10, .semibold)).foregroundStyle(Kleur.tekst.opacity(0.85))
                        .frame(width: g.size.width, alignment: .trailing).offset(y: h * doel.y / 100 - 17)
                }
                if lijn.punten.count <= 45 {
                    ForEach(Array(lijn.punten.dropLast().enumerated()), id: \.offset) { _, p in
                        Circle().fill(Kleur.accent.opacity(0.6)).frame(width: 5, height: 5).position(plek(p))
                    }
                }
                if let laatste = lijn.punten.last {
                    Circle().fill(Kleur.accent.opacity(0.2)).frame(width: 19, height: 19).position(plek(laatste))
                    Circle().fill(Kleur.accent).frame(width: 11, height: 11).position(plek(laatste))
                }
            }
        }
        .frame(height: 150)
    }
    private func as_(_ y: CGFloat, _ tekst: String, boven: Bool, breedte: CGFloat) -> some View {
        ZStack(alignment: .topLeading) {
            Stippellijn(kleur: Kleur.lijn, dikte: 1, streep: [4, 3]).frame(width: breedte).offset(y: y)
            Text(tekst).font(.tekst(10, .medium)).foregroundStyle(Kleur.dim).offset(y: boven ? y - 17 : y + 4)
        }
    }
}

// MARK: trainingen

struct ProgressieTrainingen: View {
    @ObservedObject var model: ProgressieModel
    let schema: () -> Void
    @State private var alles = false

    var body: some View {
        let weken = PRekenen.weken(model.alleTrainingen, vandaag: model.vandaag)
        let totaal = weken.reduce(0) { $0 + $1.aantal }, hoogste = weken.map(\.aantal).max() ?? 0, hoogsteVolume = weken.map(\.volume).max() ?? 0
        ProgressieSectieKop(titel: "Je trainingen") { ProgressieLink(tekst: "Naar je schema", actie: schema) }
        if totaal == 0 && model.recenteTrainingen.isEmpty {
            ProgressieLeeg(titel: "Je eerste training begint hier.", detail: "Voltooide trainingsregistraties verschijnen in dit overzicht.")
        } else {
            let afspraak = model.afspraakWorkouts, top = max(hoogste, afspraak ?? 0)
            if totaal > 0 {
                HStack {
                    Text("Trainingen per week").font(.tekst(12)).foregroundStyle(Kleur.dim)
                    Spacer()
                    if let afspraak, top > 0 {
                        HStack(spacing: 6) { Stippellijn().frame(width: 14); Text("Afspraak \(afspraak) per week").font(.tekst(12)).foregroundStyle(Kleur.tekst) }
                    }
                }
                .padding(.top, 4).padding(.bottom, 10)
                ProgressieWeekStaven(weken: weken.map { (tekst: "\($0.aantal)", deel: $0.aantal > 0 && top > 0 ? max(0.08, (100 * Double($0.aantal) / Double(top)).rounded() / 100) : 0, huidig: $0.huidig) },
                                     kleur: 0x6fb3ff, lijn: afspraak.flatMap { top > 0 ? (100 * Double($0) / Double(top)).rounded() / 100 : nil }, tekstMaat: 12)
                    .accessibilityElement().accessibilityLabel("Trainingen per week, de laatste \(weken.count) weken: \(weken.map { String($0.aantal) }.joined(separator: ", "))")
                onderschrift(weken)
            }
            if hoogsteVolume > 0 {
                Text("Totaal volume per week").font(.tekst(12)).foregroundStyle(Kleur.dim).padding(.top, 18).padding(.bottom, 10)
                ProgressieWeekStaven(weken: weken.map { (tekst: kortGetal($0.volume), deel: $0.volume > 0 ? max(0.04, (100 * $0.volume / hoogsteVolume).rounded() / 100) : 0, huidig: $0.huidig) },
                                     kleur: 0xb79cff, lijn: nil, tekstMaat: 10.5)
                    .accessibilityElement().accessibilityLabel("Totaal volume per week, de laatste \(weken.count) weken: \(weken.map { "\(PRekenen.nl($0.volume)) kg" }.joined(separator: ", "))")
                onderschrift(weken)
            }
            let volume = PRekenen.totaalVolume(model.recenteTrainingen)
            if volume > 0 {
                (Text("Totaal volume, laatste 30 dagen ").foregroundStyle(Kleur.dim) + Text("\(PRekenen.nl(volume)) kg").foregroundStyle(Kleur.tekst).fontWeight(.bold))
                    .font(.tekst(13)).monospacedDigit().padding(.top, 10).padding(.bottom, 4)
            }
            let zichtbaar = alles ? model.recenteTrainingen : Array(model.recenteTrainingen.prefix(3))
            ForEach(Array(zichtbaar.enumerated()), id: \.offset) { _, rij in
                let sets = PRekenen.setsVan(rij).count, vol = PRekenen.workoutVolume(rij)
                ProgressieRij(titel: rij["data"]["workout_name"].tekst ?? rij["data"]["training"].tekst ?? "Training", detail: PDag.lang(PRekenen.datumVan(rij))) {
                    if sets > 0 { Text(PRekenen.setsTekst(Double(sets)) + (vol > 0 ? " · \(PRekenen.nl(vol)) kg" : "")).font(.tekst(12)).foregroundStyle(Kleur.dim).lineLimit(1).fixedSize() }
                }
                .accessibilityElement(children: .combine)
            }
            if model.recenteTrainingen.count > zichtbaar.count {
                Button("Alle \(model.recenteTrainingen.count) trainingen tonen") { alles = true }.buttonStyle(ProgressieStilleKnop()).padding(.top, 16)
            }
        }
    }
    private func onderschrift(_ weken: [PWeek]) -> some View {
        HStack { Text(PDag.kort(weken.first?.start)); Spacer(); Text("Deze week") }.font(.tekst(11)).foregroundStyle(Kleur.dim).padding(.top, 8).padding(.bottom, 6)
    }
}

/// Eén staaf per week met het cijfer erboven; de lopende week in de volle kleur. `lijn`: de afspraak als stippellijn.
struct ProgressieWeekStaven: View {
    let weken: [(tekst: String, deel: Double, huidig: Bool)]
    let kleur: UInt32
    let lijn: Double?
    let tekstMaat: CGFloat
    var body: some View {
        GeometryReader { g in
            let ruimte = g.size.height - 21
            ZStack(alignment: .bottomLeading) {
                HStack(alignment: .bottom, spacing: 6) {
                    ForEach(Array(weken.enumerated()), id: \.offset) { _, week in
                        VStack(spacing: 5) {
                            Spacer(minLength: 0)
                            Text(week.tekst).font(.tekst(tekstMaat, .semibold)).foregroundStyle(week.huidig ? Color(hex: kleur) : Kleur.dim).lineLimit(1).minimumScaleFactor(0.6).frame(height: 16)
                            UnevenRoundedRectangle(topLeadingRadius: 5, bottomLeadingRadius: 2, bottomTrailingRadius: 2, topTrailingRadius: 5)
                                .fill(week.huidig ? Color(hex: kleur) : menging(kleur, 0.45))
                                .frame(maxWidth: 36).frame(height: max(3, ruimte * week.deel))
                        }
                        .frame(maxWidth: .infinity)
                    }
                }
                if let lijn { Stippellijn().frame(width: g.size.width).offset(y: -ruimte * lijn) }
            }
            .frame(width: g.size.width, height: g.size.height, alignment: .bottom)
        }
        .frame(height: 118)
    }
}

// MARK: voeding

struct ProgressieVoeding: View {
    @ObservedObject var model: ProgressieModel
    let naarVoeding: () -> Void
    @State private var dagen = 14

    var body: some View {
        let doel = model.kcalDoel, onderhoud = model.onderhoudKcal
        // De sectie staat er zodra er iets gelogd is in de laatste 30 dagen, of er een doel of onderhoud gezet is.
        if PRekenen.voeding(model.voeding, vandaag: model.vandaag, dagen: 30).gelogd > 0 || doel != nil || onderhoud != nil {
            let stand = PRekenen.voeding(model.voeding, vandaag: model.vandaag, dagen: dagen)
            let top = max(0, ([doel, onderhoud].compactMap { $0 } + stand.dagen.map(\.kcal)).max() ?? 0) * 1.08
            let hoogte: (Double) -> Double = { w in top > 0 ? (1000 * max(0, w) / top).rounded() / 1000 : 0 }
            ProgressieSectieKop(titel: "Je voeding") { ProgressieLink(tekst: "Naar je voeding", actie: naarVoeding) }
            HStack(alignment: .bottom) {
                Text("Gelogde voeding").font(.tekst(12)).foregroundStyle(Kleur.dim).padding(.bottom, 10)
                Spacer()
                ProgressieKeuzes(opties: [(14, "14 dagen"), (30, "30 dagen")], keuze: dagen, label: "Periode") { dagen = $0 }
            }
            GeometryReader { g in
                ZStack(alignment: .bottomLeading) {
                    HStack(alignment: .bottom, spacing: 3) {
                        ForEach(stand.dagen) { dag in
                            UnevenRoundedRectangle(topLeadingRadius: 3, bottomLeadingRadius: 1, bottomTrailingRadius: 1, topTrailingRadius: 3)
                                .fill(!dag.gelogd ? Color(hex: 0x2c2e2b) : dag.vandaag ? Kleur.voeding : menging(0xff8fb1, 0.55))
                                .frame(maxWidth: .infinity).frame(height: dag.gelogd ? max(g.size.height * 0.02, g.size.height * hoogte(dag.kcal)) : 2)
                        }
                    }
                    if let doel { Stippellijn(kleur: Kleur.accent).frame(width: g.size.width).offset(y: -g.size.height * hoogte(doel)) }
                    if let onderhoud { Stippellijn(kleur: Kleur.onderhoud, dikte: 2, streep: [0.5, 4]).frame(width: g.size.width).offset(y: -g.size.height * hoogte(onderhoud)) }
                }
                .frame(width: g.size.width, height: g.size.height, alignment: .bottom)
            }
            .frame(height: 150).padding(.top, 12)
            .accessibilityElement()
            .accessibilityLabel("Gelogde kcal per dag, de laatste \(dagen) dagen" + (stand.gelogd > 0 ? ": gemiddeld \(PRekenen.nl(stand.gemiddeldKcal ?? 0)) kcal op \(stand.gelogd) gelogde dagen" : ""))
            HStack { Text(PDag.kort(stand.dagen.first?.datum)); Spacer(); Text("Vandaag") }.font(.tekst(11)).foregroundStyle(Kleur.dim).padding(.top, 8)
            VStack(alignment: .leading, spacing: 6) {
                HStack(spacing: 14) {
                    legende("Gelogde kcal per dag") { RoundedRectangle(cornerRadius: 2).fill(Kleur.voeding).frame(width: 14, height: 8) }
                    if let doel { legende("Doel \(waardeTekst(doel, "kcal"))") { Stippellijn(kleur: Kleur.accent, dikte: 2, streep: [4, 3]).frame(width: 14) } }
                }
                if let onderhoud { legende("Onderhoud \(waardeTekst(onderhoud, "kcal"))") { Stippellijn(kleur: Kleur.onderhoud, dikte: 2, streep: [0.5, 4]).frame(width: 14) } }
            }
            .padding(.top, 12)
            Group {
                if stand.gelogd > 0, let kcal = stand.gemiddeldKcal, let eiwit = stand.gemiddeldEiwit {
                    Text("Gemiddeld per gelogde dag ").foregroundStyle(Kleur.dim) + Text("\(PRekenen.nl(kcal)) kcal").foregroundStyle(Kleur.tekst).fontWeight(.bold)
                        + Text(" · eiwit ").foregroundStyle(Kleur.dim) + Text("\(PRekenen.nl(eiwit)) g").foregroundStyle(Kleur.tekst).fontWeight(.bold)
                        + Text(model.eiwitDoel.map { " (Doel \(waardeTekst($0, "g")))" } ?? "").foregroundStyle(Kleur.dim)
                } else {
                    Text("Nog geen voeding gelogd in deze periode.").foregroundStyle(Kleur.dim)
                }
            }
            .font(.tekst(13)).monospacedDigit().padding(.top, 10).padding(.bottom, 4)
        }
    }
    private func legende<Teken: View>(_ tekst: String, @ViewBuilder teken: () -> Teken) -> some View {
        HStack(spacing: 6) { teken(); Text(tekst).font(.tekst(12)).foregroundStyle(Kleur.dim).lineLimit(1).minimumScaleFactor(0.8) }
    }
}

// MARK: spieren

struct ProgressieSpieren: View {
    @EnvironmentObject private var sessie: Sessie
    @ObservedObject var model: ProgressieModel
    let open: (PSpier, Int) -> Void
    @State private var dagen = 7
    @State private var alles = false

    var body: some View {
        if let kaart = model.kaarten[model.lichaam], !model.catalogus.isEmpty, !model.alleTrainingen.isEmpty {
            let stand = PRekenen.spierSets(model.alleTrainingen, catalogus: model.catalogus, vanaf: PDag.terug(model.vandaag, dagen - 1), tot: model.vandaag)
            let niveaus = Dictionary(uniqueKeysWithValues: stand.map { ($0.spier, PRekenen.niveau($0.sets, dagen: dagen)) })
            let getraind = stand.filter { $0.sets > 0 }, meeste = getraind.first?.sets ?? 1
            let kies: (String) -> Void = { spier in if let s = getraind.first(where: { $0.spier == spier }) { open(s, dagen) } }
            ProgressieSectieKop(titel: "Spieren") { ProgressieKeuzes(opties: [(7, "7 dagen"), (30, "30 dagen")], keuze: dagen, label: "Periode") { dagen = $0 } }
            HStack(alignment: .top, spacing: 10) {
                ProgressieKaartBeeld(kant: kaart.voor, niveaus: niveaus, label: "Voorkant van het lichaam", tik: kies).frame(maxWidth: .infinity)
                ProgressieKaartBeeld(kant: kaart.achter, niveaus: niveaus, label: "Achterkant van het lichaam", tik: kies).frame(maxWidth: .infinity)
            }
            .padding(.top, 10)
            ProgressieKeuzes(opties: [("man", "Man"), ("vrouw", "Vrouw")], keuze: model.lichaam, label: "Lichaam") { gekozen in
                Task { if await model.laadKaart(gekozen) { model.lichaam = gekozen; await ProgressieLichaam.bewaar(gekozen, sessie) } }
            }
            .frame(maxWidth: .infinity).padding(.top, 10).padding(.bottom, 6)
            ForEach(alles ? getraind : Array(getraind.prefix(4))) { s in
                Button { open(s, dagen) } label: {
                    ProgressieRij(titel: s.label, detail: "") {
                        GeometryReader { g in
                            ZStack(alignment: .leading) { Capsule().fill(Kleur.lijn); Capsule().fill(Kleur.accent).frame(width: g.size.width * max(0.04, (100 * s.sets / meeste).rounded() / 100)) }
                        }
                        .frame(width: 76, height: 6)
                        Text(PRekenen.setsTekst(s.sets)).font(.tekst(12)).foregroundStyle(Kleur.dim).lineLimit(1).frame(width: 72, alignment: .trailing)
                    }
                }
                .buttonStyle(.plain)
            }
            if !alles, getraind.count > 4 { Button("Alle \(getraind.count) spieren tonen") { alles = true }.buttonStyle(ProgressieStilleKnop()).padding(.top, 16) }
        }
    }
}

// MARK: records en oefeningen

struct ProgressieRecords: View {
    let records: [PRecord]
    let open: (String) -> Void
    @State private var alles = false
    var body: some View {
        if !records.isEmpty {
            ProgressieSectieKop(titel: "Records") { Text("\(records.count)").font(.tekst(11)).foregroundStyle(Kleur.dim) }
            ForEach(alles ? records : Array(records.prefix(3))) { r in
                Button { open(r.sleutel) } label: {
                    ProgressieRij(titel: r.naam, detail: "\(PRekenen.soortLabel[r.soort] ?? "") · \(PRekenen.recordTekst(r.soort, r.waarde)) · \(PDag.lang(r.datum))") {
                        ProgressiePil(tekst: "Record", kleur: Kleur.accent, rand: Kleur.accent)
                    }
                }
                .buttonStyle(.plain)
            }
            if !alles, records.count > 3 { Button("Alle \(records.count) records tonen") { alles = true }.buttonStyle(ProgressieStilleKnop()).padding(.top, 16) }
        }
    }
}

struct ProgressieOefeningen: View {
    let oefeningen: [POverzicht]
    let open: (POverzicht) -> Void
    @State private var alles = false
    var body: some View {
        if !oefeningen.isEmpty {
            ProgressieSectieKop(titel: "Je oefeningen") { Text("\(oefeningen.count)").font(.tekst(11)).foregroundStyle(Kleur.dim) }
            ForEach(alles ? oefeningen : Array(oefeningen.prefix(5))) { o in
                Button { open(o) } label: {
                    ProgressieRij(titel: o.naam, detail: [beste(o), "\(o.aantal) \(o.aantal == 1 ? "sessie" : "sessies")"].filter { !$0.isEmpty }.joined(separator: " · ")) {
                        if let v = o.verloop { ProgressiePil.status(v.status) }
                    }
                }
                .buttonStyle(.plain)
            }
            if !alles, oefeningen.count > 5 { Button("Alle \(oefeningen.count) oefeningen tonen") { alles = true }.buttonStyle(ProgressieStilleKnop()).padding(.top, 16) }
        }
    }
    /// De beste set in één regel: zwaarste set, of op lichaamsgewicht de meeste herhalingen.
    private func beste(_ o: POverzicht) -> String {
        if let g = o.ooit["gewicht"] { return PRekenen.setTekst(kg: g.kg ?? g.waarde, reps: g.reps ?? 0) }
        if let r = o.ooit["reps"] { return PRekenen.recordTekst("reps", r) }
        return ""
    }
}

// MARK: het venster onderaan (een oefening of een spier)

struct ProgressieVensterBlad: View {
    @Environment(\.dismiss) private var sluit
    let venster: ProgressieVenster

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                HStack(alignment: .top) {
                    Text(titel).font(.kop(30)).foregroundStyle(Kleur.tekst).frame(maxWidth: .infinity, alignment: .leading).padding(.top, 8)
                    Button { sluit() } label: { Image(systemName: "xmark").font(.system(size: 17, weight: .medium)).foregroundStyle(Kleur.dim).frame(width: 44, height: 44) }
                        .accessibilityLabel("Sluiten")
                }
                switch venster {
                case .oefening(let o): oefening(o)
                case .spier(let s, let dagen): spier(s, dagen)
                }
            }
            .padding(.horizontal, 24).padding(.top, 14).padding(.bottom, 24)
        }
        .background(Kleur.kaart.ignoresSafeArea())
        .presentationDetents([.medium, .large]).presentationDragIndicator(.visible).presentationCornerRadius(24)
        .preferredColorScheme(.dark)
    }

    private var titel: String {
        switch venster {
        case .oefening(let o): return o.naam
        case .spier(let s, _): return s.label
        }
    }

    @ViewBuilder private func oefening(_ o: POverzicht) -> some View {
        if let v = o.verloop {
            HStack(spacing: 10) {
                ProgressiePil.status(v.status)
                Text("\(PRekenen.setTekst(kg: v.eerderKg, reps: v.eerderReps)) → \(PRekenen.setTekst(kg: v.recentKg, reps: v.recentReps))").font(.tekst(14)).foregroundStyle(Kleur.dim)
            }
            .padding(.top, 14)
        }
        let punten = o.reeks.filter { $0.score != nil }
        if punten.count >= 2 {
            let scores = punten.compactMap(\.score), hoog = scores.max()!, bodem = scores.min()! * 0.85
            GeometryReader { g in
                HStack(alignment: .bottom, spacing: g.size.width / CGFloat(punten.count) * 0.3) {
                    ForEach(Array(punten.enumerated()), id: \.offset) { i, p in
                        let deel = hoog == bodem ? 60.0 / 64 : max(6, 60 * (p.score! - bodem) / (hoog - bodem)) / 64
                        RoundedRectangle(cornerRadius: 3).fill(i == punten.count - 1 ? Kleur.accent : Color(hex: 0x3f3f3f)).frame(maxWidth: .infinity).frame(height: g.size.height * deel)
                    }
                }
                .frame(height: g.size.height, alignment: .bottom)
            }
            .frame(height: 96).padding(.top, 20)
            .accessibilityElement().accessibilityLabel("Verloop over de laatste \(punten.count) sessies")
            HStack { Text(PDag.lang(punten.first?.datum)); Spacer(); Text(PDag.lang(punten.last?.datum)) }.font(.tekst(11)).foregroundStyle(Kleur.dim).padding(.top, 6)
        }
        VStack(spacing: 0) {
            HStack(alignment: .top, spacing: 0) {
                Color.clear.frame(maxWidth: .infinity, maxHeight: 1)
                Text("OOIT").frame(width: 100, alignment: .leading)
                Text("30 DAGEN").frame(width: 100, alignment: .leading)
            }
            .font(.tekst(10)).tracking(1.2).foregroundStyle(Kleur.dim).padding(.bottom, 11)
            ForEach(o.soorten.filter { o.ooit[$0] != nil }, id: \.self) { soort in
                HStack(alignment: .top, spacing: 0) {
                    Text(PRekenen.soortLabel[soort] ?? soort).font(.tekst(14)).foregroundStyle(Kleur.dim).frame(maxWidth: .infinity, alignment: .leading).padding(.trailing, 10)
                    cel(soort, o.ooit[soort])
                    cel(soort, o.recent[soort])
                }
                .padding(.vertical, 11)
                .overlay(alignment: .top) { Rectangle().fill(Kleur.lijn).frame(height: 1) }
                .accessibilityElement(children: .combine)
            }
            Rectangle().fill(Kleur.lijn).frame(height: 1)
        }
        .padding(.top, 22)
    }

    @ViewBuilder private func cel(_ soort: String, _ w: PWaarde?) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            if let w {
                Text(PRekenen.recordTekst(soort, w)).font(.tekst(14, .semibold)).foregroundStyle(Kleur.tekst)
                Text(PDag.lang(w.datum)).font(.tekst(11)).foregroundStyle(Kleur.dim)
            } else {
                Text("—").font(.tekst(14)).foregroundStyle(Kleur.dim)
            }
        }
        .frame(width: 100, alignment: .leading)
    }

    @ViewBuilder private func spier(_ s: PSpier, _ dagen: Int) -> some View {
        Text("\(PRekenen.setsTekst(s.sets)) · \(dagen) dagen").font(.tekst(14)).foregroundStyle(Kleur.dim).padding(.top, 14)
        VStack(spacing: 0) {
            ForEach(Array(s.oefeningen.enumerated()), id: \.offset) { _, o in
                HStack(alignment: .top) {
                    Text(o.naam).font(.tekst(14)).foregroundStyle(Kleur.dim).frame(maxWidth: .infinity, alignment: .leading)
                    Text(PRekenen.setsTekst(o.sets)).font(.tekst(14, .semibold)).foregroundStyle(Kleur.tekst)
                }
                .padding(.vertical, 11)
                .overlay(alignment: .bottom) { Rectangle().fill(Kleur.lijn).frame(height: 1) }
                .accessibilityElement(children: .combine)
            }
        }
        .padding(.top, 22)
    }
}
