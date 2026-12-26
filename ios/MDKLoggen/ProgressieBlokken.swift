// De kleine bouwstenen van Progressie: rijen in een kaart, keuzes, het grote cijfer bovenaan, tegels, een leeg scherm en
// een pagina die haar gegevens zelf ophaalt. Maten en kleuren uit de schets progressie-a en progress.css van 22/12/2026.
import SwiftUI

enum ProgressieStijl {
    /// Een staaf die voorbij is, en eentje boven je doel. De laatste staaf is geel, of roze boven je doel.
    static let voorbij = Color(hex: 0x85753a)
    static let bovenDoel = Color(hex: 0xa96567)
    static let leeg = Color(hex: 0x333333)
    static let stippel = Color(hex: 0x9a9a9a)
    static let stippelStaaf = Color(hex: 0xb5b5b5)
    static let onderhoud = Color(hex: 0x8a8a8a)
    static let weging = Color(hex: 0x6b6b6b)
    /// Het vakje met wat je aantikte, de streep ernaartoe, en de rand rond een punt op een lijn.
    static let wolk = Color(hex: 0x2c2c2c)
    static let wijzer = Color(hex: 0x6f6f6f)
    static let vlak = Color(hex: 0x151515)
    /// De stippellijn over de toppen van de staven.
    static let toplijn = Color(hex: 0xf4f4f4)
}

/// Getallen, datums en verschillen in woorden, zoals progressie-tekst.js.
enum ProgressieTekst {
    static func cijfer(_ n: Double, _ decimalen: Int = 1) -> String { Opmaak.afgerond(n, decimalen: decimalen) }
    static func heel(_ n: Double) -> String { Opmaak.afgerond(n, decimalen: 0) }
    /// Midden in een zin: "vandaag", "gisteren", "22 december".
    static func datum(_ iso: String) -> String { DagboekDatum.inZin(iso) }
    /// Vooraan een regel: "Vandaag", "22 december".
    static func datumVooraan(_ iso: String) -> String { DagboekToon.hoofdletter(datum(iso)) }
    /// "9 nov", of "9 nov 2025" als het niet dit jaar is: voor het vakje boven een grafiek.
    static func kort(_ iso: String) -> String { PDag.kort(iso) + (iso.prefix(4) == DagboekDatum.vandaag.prefix(4) ? "" : " \(iso.prefix(4))") }
    static func week(_ start: String, nu: Bool) -> String { nu ? t("deze week") : t("week van {datum}", ["datum": kort(start)]) }
    /// 0 is alles wat je ooit bijhield.
    static func periode(_ dagen: Int) -> String { dagen == 0 ? t("All time") : dagen >= 365 ? t("1 jaar") : dagen == 7 ? t("7 dagen") : dagen == 30 ? t("30 dagen") : t("90 dagen") }
    /// "1,1 minder", "0,3 meer", "gelijk gebleven". Nooit een min- of plusteken: dat leest als goed of slecht.
    static func verschil(_ n: Double?) -> String {
        guard let n else { return "" }
        return n == 0 ? t("gelijk gebleven") : n < 0 ? t("{n} minder", ["n": cijfer(-n)]) : t("{n} meer", ["n": cijfer(n)])
    }
    /// "1,6 kg minder in 90 dagen". Begint de reeks pas later in de periode, dan staat er sinds wanneer.
    static func gewichtVerschil(_ stuk: PGewicht, _ dagen: Int) -> String {
        guard let n = stuk.verschil, let eerste = stuk.eerste else { return "" }
        let wanneer = stuk.heel ? t("in {periode}", ["periode": periode(dagen)]) : t("sinds {datum}", ["datum": kort(eerste.datum)])
        return (n == 0 ? t("gelijk gebleven") : n < 0 ? t("{n} kg minder", ["n": cijfer(-n)]) : t("{n} kg meer", ["n": cijfer(n)])) + " " + wanneer
    }
}

// MARK: rijen en vakken

/// De rijen van een lijst in één kaart.
struct ProgressieVak<Inhoud: View>: View {
    @ViewBuilder let inhoud: () -> Inhoud
    var body: some View { VStack(alignment: .leading, spacing: 0) { inhoud() }.padding(.horizontal, 16).frame(maxWidth: .infinity, alignment: .leading).kaart() }
}

/// Een rij die iets opent: een titel, een regel eronder, en rechts een woord of een getal.
struct ProgressieRij: View {
    @Environment(\.dynamicTypeSize) private var letters
    let titel: String
    var zin = ""
    var onder = ""
    var rechts = ""
    /// Het woord rechts in het geel: dat gaat vooruit.
    var geel = false
    /// Een rustige rij: gewone letters en een klein grijs woord rechts.
    var klein = false
    var laatste = false
    let actie: () -> Void

    var body: some View {
        Button(action: actie) {
            HStack(spacing: 10) {
                if letters.isAccessibilitySize { VStack(alignment: .leading, spacing: 4) { links; rechtsDeel }.frame(maxWidth: .infinity, alignment: .leading) }
                else { links.frame(maxWidth: .infinity, alignment: .leading); rechtsDeel.multilineTextAlignment(.trailing) }
                Image(systemName: "chevron.right").font(.tekst(14, .semibold)).foregroundStyle(DagboekStijl.dimmer).accessibilityHidden(true)
            }
            .padding(.vertical, 8).frame(minHeight: 56).contentShape(Rectangle())
            .overlay(alignment: .bottom) { if !laatste { Rectangle().fill(DagboekStijl.lijn).frame(height: 1) } }
            .accessibilityElement(children: .combine)
        }
        .buttonStyle(.plain)
    }
    private var links: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(titel).font(.tekst(16, klein ? .regular : .semibold)).foregroundStyle(Kleur.tekst)
            if !zin.isEmpty { Text(zin).font(.tekst(15)).foregroundStyle(DagboekStijl.rij) }
            if !onder.isEmpty { Text(onder).font(.tekst(14)).foregroundStyle(DagboekStijl.dim) }
        }
        .multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
    }
    @ViewBuilder private var rechtsDeel: some View {
        if !rechts.isEmpty {
            Text(rechts).font(.tekst(klein ? 14 : 15, klein ? .regular : .semibold))
                .foregroundStyle(geel ? Kleur.accent : klein ? DagboekStijl.dim : DagboekStijl.zacht).fixedSize(horizontal: false, vertical: true)
        }
    }
}

/// Een regel met een naam links en een waarde rechts, zonder iets te openen.
struct ProgressieFeit: View {
    @Environment(\.dynamicTypeSize) private var letters
    let naam: String
    let waarde: String
    var onder = ""
    var roze = false
    var laatste = false
    var body: some View {
        let stapel = letters.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 2)) : AnyLayout(HStackLayout(alignment: .firstTextBaseline, spacing: 14))
        stapel {
            Text(naam).font(.tekst(15)).foregroundStyle(DagboekStijl.dim).frame(maxWidth: .infinity, alignment: .leading)
            VStack(alignment: letters.isAccessibilitySize ? .leading : .trailing, spacing: 1) {
                Text(waarde).font(.tekst(16, .semibold)).foregroundStyle(Kleur.tekst)
                if !onder.isEmpty { Text(onder).font(.tekst(14)).foregroundStyle(roze ? Kleur.voeding : DagboekStijl.dim) }
            }
            .multilineTextAlignment(letters.isAccessibilitySize ? .leading : .trailing)
        }
        .fixedSize(horizontal: false, vertical: true)
        .padding(.vertical, 8).frame(minHeight: 48)
        .overlay(alignment: .bottom) { if !laatste { Rectangle().fill(DagboekStijl.lijn).frame(height: 1) } }
        .accessibilityElement(children: .combine)
    }
}

/// Een klein kopje boven een blok.
struct ProgressieKopje: View {
    let tekst: String
    init(_ tekst: String) { self.tekst = tekst }
    var body: some View {
        Text(tekst).font(.tekst(16, .semibold)).foregroundStyle(Kleur.tekst).fixedSize(horizontal: false, vertical: true)
            .frame(maxWidth: .infinity, alignment: .leading).padding(.top, 22).padding(.horizontal, 2).accessibilityAddTraits(.isHeader)
    }
}

/// Twee of meer keuzes als knoppen met een rand ("30 dagen", "90 dagen").
struct ProgressieKeuzes<W: Hashable>: View {
    let opties: [(W, String)]
    let keuze: W
    let label: String
    let kies: (W) -> Void
    var body: some View {
        DagboekVloei(tussen: 8, regel: 8) {
            ForEach(opties, id: \.0) { optie in
                let actief = optie.0 == keuze
                Button { kies(optie.0) } label: {
                    Text(optie.1).font(.tekst(15, .semibold)).foregroundStyle(actief ? Kleur.accent : DagboekStijl.zacht).lineLimit(1)
                        .padding(.horizontal, 15).frame(minHeight: 44)
                        .overlay(Capsule().strokeBorder(actief ? Kleur.accent : DagboekStijl.vlakRand, lineWidth: 1)).contentShape(Capsule())
                }
                .buttonStyle(.plain).accessibilityAddTraits(actief ? .isSelected : [])
            }
        }
        .accessibilityElement(children: .contain).accessibilityLabel(label)
    }
}

/// Het cijfer bovenaan een detailpagina, met de zin die erbij hoort.
struct ProgressieGroot: View {
    let getal: String
    let zin: String
    var body: some View {
        ViewThatFits(in: .horizontal) {
            HStack(alignment: .firstTextBaseline, spacing: 10) { cijfer; bij }
            VStack(alignment: .leading, spacing: 2) { cijfer; bij }
        }
        .frame(maxWidth: .infinity, alignment: .leading).padding(.top, 6).accessibilityElement(children: .combine)
    }
    private var cijfer: some View { Text(getal).font(.tekst(32, .bold)).foregroundStyle(Kleur.tekst).minimumScaleFactor(0.6) }
    @ViewBuilder private var bij: some View { if !zin.isEmpty { Text(zin).font(.tekst(16)).foregroundStyle(DagboekStijl.dim) } }
}

struct ProgressieTegel: View {
    let naam: String
    let waarde: String
    var zin = ""
    /// De kleur van deze waarde in de grafieken: een puntje voor de naam, en de rand als de tegel gekozen is.
    var kleur: Color? = nil
    var gekozen = false
    /// Met een actie is de tegel een keuze: een tik toont deze waarde in de grafiek.
    var actie: (() -> Void)? = nil
    var body: some View {
        if let actie {
            Button(action: actie) { vak }.buttonStyle(.plain).accessibilityAddTraits(gekozen ? .isSelected : []).sensoryFeedback(.selection, trigger: gekozen)
        } else { vak }
    }
    private var vak: some View {
        VStack(alignment: .leading, spacing: 1) {
            HStack(spacing: 7) {
                if let kleur { Circle().fill(kleur).frame(width: 9, height: 9).accessibilityHidden(true) }
                Text(naam).font(.tekst(14)).foregroundStyle(gekozen ? Kleur.tekst : DagboekStijl.dim).lineLimit(1).minimumScaleFactor(0.6)
            }
            Text(waarde).font(.tekst(21, .bold)).foregroundStyle(Kleur.tekst)
            if !zin.isEmpty { Text(zin).font(.tekst(14)).foregroundStyle(DagboekStijl.dim) }
        }
        .fixedSize(horizontal: false, vertical: true)
        .padding(.horizontal, 14).padding(.vertical, 12).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading).kaart()
        .overlay { if gekozen { RoundedRectangle(cornerRadius: 16, style: .continuous).strokeBorder(kleur ?? Kleur.accent, lineWidth: 1.5) } }
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }
}
struct ProgressieTegels<Inhoud: View>: View {
    @ViewBuilder let inhoud: () -> Inhoud
    var body: some View { LazyVGrid(columns: [GridItem(.adaptive(minimum: 136), spacing: 8)], alignment: .leading, spacing: 8) { inhoud() } }
}

/// Een rustige zin waar anders een grafiek of een lijst staat.
struct ProgressieStil: View {
    let tekst: String
    var body: some View {
        Text(tekst).font(.tekst(16)).foregroundStyle(DagboekStijl.dim).lineSpacing(3).fixedSize(horizontal: false, vertical: true)
            .frame(maxWidth: .infinity, alignment: .leading).padding(.top, 16)
    }
}
struct ProgressieUitleg: View {
    let tekst: String
    var body: some View {
        Text(tekst).font(.tekst(14)).foregroundStyle(DagboekStijl.dim).lineSpacing(3).fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// Een leeg scherm: één zin en een knop naar de volgende stap.
struct ProgressieLeeg: View {
    let zin: String
    let knop: String
    let actie: () -> Void
    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text(zin).font(.tekst(18)).foregroundStyle(Kleur.tekst).lineSpacing(4).fixedSize(horizontal: false, vertical: true)
            Button(knop, action: actie).buttonStyle(HoofdKnop())
        }
        .padding(.top, 18)
    }
}

// MARK: een pagina die haar gegevens zelf ophaalt

/// De kop, de inhoud en het verversen van een detailpagina van Progressie.
struct ProgressieVel<Inhoud: View>: View {
    @EnvironmentObject private var sessie: Sessie
    let titel: String
    var terug = PaginaTerug.vanzelf
    @ObservedObject var bron: ProgressieBron
    @ViewBuilder let inhoud: () -> Inhoud
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                PaginaKop(titel: titel, terug: terug)
                AansluitenStand(standVan: bron.standVan).padding(.top, 6)
                inhoud()
            }
            .padding(.horizontal, 16).padding(.top, 4).padding(.bottom, 40)
        }
        .refreshable { await bron.ververs(sessie) }
        .pagina()
    }
}

/// Haalt iets op en toont het. Komt er later iets nieuws bij, dan blijft het oude staan tot het nieuwe er is.
struct ProgressieLader<W, Inhoud: View>: View {
    @ObservedObject var bron: ProgressieBron
    let haal: () async throws -> W
    @ViewBuilder let inhoud: (W) -> Inhoud
    @State private var waarde: W?
    @State private var fout: String?
    @State private var poging = 0

    init(_ bron: ProgressieBron, haal: @escaping () async throws -> W, @ViewBuilder inhoud: @escaping (W) -> Inhoud) { self.bron = bron; self.haal = haal; self.inhoud = inhoud }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            if let waarde { inhoud(waarde) }
            else if let fout { ProgressieFout(tekst: fout) { self.fout = nil; poging += 1 } }
            else { ProgressieLadend() }
        }
        .task(id: "\(bron.versie)|\(poging)") {
            do { waarde = try await haal(); fout = nil } catch {
                guard !Task.isCancelled, (error as? AppFout)?.status != 401 else { return }
                fout = error.localizedDescription
            }
        }
    }
}
struct ProgressieLadend: View {
    var body: some View {
        ProgressView().tint(Kleur.accent).frame(maxWidth: .infinity, minHeight: 160).accessibilityLabel(t("Laden"))
    }
}
/// Lukt iets niet, dan zegt het scherm wat er scheelt en staat er een knop bij om het opnieuw te proberen.
struct ProgressieFout: View {
    let tekst: String
    let opnieuw: () -> Void
    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            FoutRegel(tekst: tekst)
            Button(t("Opnieuw proberen"), action: opnieuw).buttonStyle(TweedeKnop())
        }
        .padding(.top, 18)
    }
}

// MARK: nog gebruikt door andere schermen

/// Een gele link rechts in een kop.
struct ProgressieLink: View {
    let tekst: String
    let actie: () -> Void
    var body: some View {
        Button(action: actie) { Text(tekst).font(.tekst(16, .semibold)).foregroundStyle(Kleur.accent).multilineTextAlignment(.leading).frame(minHeight: 44).contentShape(Rectangle()) }.buttonStyle(.plain)
    }
}
struct ProgressieStilleKnop: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View { DagboekStilleKnop(maat: 18).makeBody(configuration: configuration) }
}
struct ProgressiePil: View {
    let tekst: String
    var kleur: Color = Kleur.dim
    var rand: Color = Kleur.lijn
    var body: some View {
        Text(tekst).font(.tekst(13)).foregroundStyle(kleur).lineLimit(1).fixedSize()
            .padding(.horizontal, 8).padding(.vertical, 4).overlay(Capsule().stroke(rand, lineWidth: 1))
    }
}
