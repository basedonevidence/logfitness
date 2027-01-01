// Progressie, Kracht (nr. 16): je oefeningen met "Gaat vooruit", "Blijft gelijk" of "Iets minder", en achter een tik je
// records, de spieren die je traint en je vorige trainingen. Welke groep een oefening krijgt en de regel eronder rekent
// de server uit; de beste sets, de records en de spieren rekent de app zelf, met dezelfde regels als voorheen.
import SwiftUI

/// Een oefening zoals de server ze beoordeelt.
struct PKracht: Identifiable, Hashable {
    let id: String, naam: String, groep: String, tekst: String
    init?(_ j: JSON) {
        guard let id = j["id"].idTekst, let naam = j["naam"].tekst else { return nil }
        self.id = id; self.naam = naam; groep = j["groep"].tekst ?? ""; tekst = j["tekst"].tekst ?? ""
    }
    static func groepTekst(_ groep: String) -> String {
        switch groep {
        case "vooruit": return t("Gaat vooruit")
        case "gelijk": return t("Blijft gelijk")
        case "minder": return t("Iets minder")
        default: return ""
        }
    }
    static func lijsten(_ j: JSON) -> (beoordeeld: [PKracht], rest: [PKracht]) { (j["oefeningen"].lijst.compactMap(PKracht.init), j["te_weinig"].lijst.compactMap(PKracht.init)) }
}

/// Eén oefening als rij; een tik opent haar blad.
private struct ProgressieOefenRij: View {
    let oefening: PKracht
    var metGroep = true
    var laatste = false
    @Binding var open: ProgressieOefening?
    var body: some View {
        ProgressieRij(titel: oefening.naam, onder: oefening.tekst, rechts: metGroep ? PKracht.groepTekst(oefening.groep) : "", geel: oefening.groep == "vooruit", laatste: laatste) { open = ProgressieOefening(id: oefening.id, naam: oefening.naam) }
    }
}
/// Welke oefening open staat in het blad.
struct ProgressieOefening: Identifiable { let id: String; let naam: String }

private struct ProgressieGeenTraining: View {
    @EnvironmentObject private var navigatie: Navigatie
    var body: some View { ProgressieLeeg(zin: t("Na je eerste training zie je hier hoe je sterker wordt."), knop: t("Naar je training")) { navigatie.ga(.training) } }
}

struct ProgressieKrachtScherm: View {
    @EnvironmentObject private var navigatie: Navigatie
    @ObservedObject var bron: ProgressieBron
    @State private var open: ProgressieOefening?
    private static let eerste = 5

    var body: some View {
        ProgressieVel(titel: t("Kracht"), bron: bron) {
            ProgressieLader(bron, haal: { try await bron.kracht() }) { stand in
                let (beoordeeld, rest) = PKracht.lijsten(stand), alle = beoordeeld + rest, trainingen = Int(stand["trainingen"].getal ?? 0)
                let aantal = Int(stand["aantal"].getal ?? Double(alle.count)), eerste = Array(alle.prefix(Self.eerste))
                if alle.isEmpty && trainingen == 0 { ProgressieGeenTraining() } else {
                    if !eerste.isEmpty {
                        ProgressieVak { ForEach(eerste) { ProgressieOefenRij(oefening: $0, laatste: $0.id == eerste.last?.id, open: $open) } }.padding(.top, 14)
                    }
                    if aantal > eerste.count {
                        DagboekLink(tekst: t("Alle {n} oefeningen", ["n": ProgressieTekst.heel(Double(aantal))])) { navigatie.toon(ProgressiePagina.oefeningen) }.padding(.top, 4).padding(.horizontal, 2)
                    }
                    ProgressieVak {
                        ProgressieRij(titel: t("Records"), rechts: ProgressieTekst.heel(stand["records"].getal ?? 0), klein: true) { navigatie.toon(ProgressiePagina.records) }
                        ProgressieRij(titel: t("Welke spieren je traint"), rechts: t("7 dagen"), klein: true) { navigatie.toon(ProgressiePagina.spieren(terug: t("Kracht"))) }
                        ProgressieRij(titel: t("Vorige trainingen"), rechts: ProgressieTekst.heel(Double(trainingen)), klein: true, laatste: true) { navigatie.toon(ProgressiePagina.trainingen) }
                    }
                    .padding(.top, aantal > eerste.count ? 4 : 14)
                }
            }
        }
        .sheet(item: $open) { ProgressieOefenBlad(oefening: $0, bron: bron) }
    }
}

/// Alle oefeningen, per groep. Wat nog niet te vergelijken valt (minder dan vier keer gedaan, of al vijf weken niet),
/// staat onderaan.
struct ProgressieOefeningenScherm: View {
    @ObservedObject var bron: ProgressieBron
    @State private var open: ProgressieOefening?

    var body: some View {
        ProgressieVel(titel: t("Alle oefeningen"), terug: t("Kracht"), bron: bron) {
            ProgressieLader(bron, haal: { try await bron.kracht() }) { stand in
                let (beoordeeld, rest) = PKracht.lijsten(stand), groepen = ["vooruit", "gelijk", "minder"]
                if beoordeeld.isEmpty && rest.isEmpty { ProgressieGeenTraining() }
                ForEach(groepen, id: \.self) { groep in lijst(PKracht.groepTekst(groep), beoordeeld.filter { $0.groep == groep }) }
                lijst(t("Andere oefeningen"), beoordeeld.filter { !groepen.contains($0.groep) } + rest)
            }
        }
        .sheet(item: $open) { ProgressieOefenBlad(oefening: $0, bron: bron) }
    }
    @ViewBuilder private func lijst(_ kop: String, _ oefeningen: [PKracht]) -> some View {
        if !oefeningen.isEmpty {
            ProgressieKopje(kop)
            LazyVStack(alignment: .leading, spacing: 0) { ForEach(oefeningen) { ProgressieOefenRij(oefening: $0, metGroep: false, laatste: $0.id == oefeningen.last?.id, open: $open) } }
                .padding(.horizontal, 16).kaart().padding(.top, 8)
        }
    }
}

// MARK: het blad van één oefening

/// Boven de grafiek kies je je zwaarste set of je volume (schets van Max, 26/12/2026). Je beste sets en elke keer dat je de
/// oefening deed, zitten achter de knop "Volledige historiek".
struct ProgressieOefenBlad: View {
    @Environment(\.dismiss) private var sluit
    @State private var opVolume = false
    @State private var historiek = false
    let oefening: ProgressieOefening
    @ObservedObject var bron: ProgressieBron

    var body: some View {
        DagboekBlad(titel: oefening.naam, klaar: { sluit() }) {
            ProgressieLader(bron, haal: haal) { stand in
                if let o = stand.0 { inhoud(o, stand.1, stand.2) } else { ProgressieStil(tekst: t("Van deze oefening staan er nog geen sets.")).padding(.bottom, 10) }
            }
        }
    }

    private func haal() async throws -> (POverzicht?, ProgressieDoelen?, [PKalender.Keer]) {
        let rijen = try await bron.trainingen(), doelen = try? await bron.doelen()
        return (PRekenen.overzicht(PRekenen.sessiesPerOefening(rijen), vandaag: bron.vandaag).first { $0.sleutel == oefening.id }, doelen, PKalender.historiek(rijen, sleutel: oefening.id))
    }
    private static func zelfde(_ a: String, _ b: String) -> Bool {
        func plat(_ s: String) -> String { s.precomposedStringWithCompatibilityMapping.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() }
        return plat(a) == plat(b)
    }

    @ViewBuilder private func inhoud(_ o: POverzicht, _ doelen: ProgressieDoelen?, _ keren: [PKalender.Keer]) -> some View {
        if let v = o.verloop {
            let eerder = PRekenen.setTekst(kg: v.eerderKg, reps: v.eerderReps), recent = PRekenen.setTekst(kg: v.recentKg, reps: v.recentReps)
            VStack(alignment: .leading, spacing: 2) {
                Text(PKracht.groepTekst(v.status == "sterker" ? "vooruit" : v.status == "terugval" ? "minder" : "gelijk")).font(.tekst(17, .semibold)).foregroundStyle(v.status == "sterker" ? Kleur.accent : Kleur.tekst)
                Text(v.status == "plateau" ? t("Je beste set blijft {recent}.", ["recent": recent]) : t("Van {eerder} naar {recent}.", ["eerder": eerder, "recent": recent])).font(.tekst(16)).foregroundStyle(DagboekStijl.dim)
            }
            .fixedSize(horizontal: false, vertical: true)
        }
        let sets = o.reeks.map { Punt(datum: $0.datum, waarde: o.gewogen ? $0.kg : Double($0.reps), lees: PRekenen.setTekst(kg: $0.kg, reps: $0.reps), kort: waarde(o, $0.kg, $0.reps)) }.filter { $0.waarde > 0 }
        let dagen = Set(o.reeks.map(\.datum)), volume = keren.reversed().filter { dagen.contains($0.datum) && $0.volume > 0 }.map { keer in
            let tekst = "\(ProgressieTekst.heel(keer.volume)) kg"
            return Punt(datum: keer.datum, waarde: keer.volume, lees: tekst, kort: tekst)
        }
        // Zonder kilo's is er geen volume: dan valt er niets te kiezen.
        let kiezen = volume.count > 1 && sets.count > 1
        if kiezen { ProgressieKeuzes(opties: [(false, t("Gewicht")), (true, t("Volume"))], keuze: opVolume, label: t("Wat je wil zien")) { opVolume = $0 }.padding(.top, 14) }
        if kiezen && opVolume { lijn(o, volume, zin: t("Alles wat je optilde, elke keer."), doel: nil).id("volume") }
        else { lijn(o, sets, zin: o.gewogen ? t("Je zwaarste set, elke keer.") : t("Je beste set, elke keer."), doel: doelen?.oefening.flatMap { o.gewogen && Self.zelfde(o.naam, $0.naam) ? $0.kg : nil }).id("gewicht") }
        Button { withAnimation(.easeOut(duration: 0.25)) { historiek.toggle() } } label: { Text(t("Volledige historiek")) }
            .buttonStyle(DagboekStilleKnop(maat: 17)).padding(.top, 16).padding(.bottom, historiek ? 0 : 10).accessibilityValue(historiek ? t("Open") : t("Dicht"))
        if historiek {
            ForEach(o.soorten.filter { o.ooit[$0] != nil }, id: \.self) { soort in
                ProgressieKopje(PRekenen.soortLabel(soort))
                beste(t("Ooit"), soort, o.ooit[soort])
                beste(t("30 dagen"), soort, o.recent[soort], laatste: true)
            }
            LazyVStack(alignment: .leading, spacing: 0) {
                ForEach(keren) { keer in
                    Rectangle().fill(DagboekStijl.lijn).frame(height: 1)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(ProgressieTekst.datumVooraan(keer.datum)).font(.tekst(15, .semibold)).foregroundStyle(Kleur.tekst)
                        Text(keer.sets.map { PRekenen.setTekst(kg: $0.kg, reps: $0.reps) }.joined(separator: ", ")).font(.tekst(15)).foregroundStyle(DagboekStijl.dim).lineSpacing(2)
                    }
                    .fixedSize(horizontal: false, vertical: true).padding(.vertical, 10).accessibilityElement(children: .combine)
                }
            }
            .padding(.top, 14)
        }
    }
    private struct Punt { let datum: String; let waarde: Double; let lees: String; let kort: String }
    @ViewBuilder private func lijn(_ o: POverzicht, _ punten: [Punt], zin: String, doel: Double?) -> some View {
        if let vlak = PRekenen.waardeVlak(punten.map(\.waarde), doel: doel), let eerste = punten.first, let laatste = punten.last {
            ProgressieUitleg(tekst: zin).padding(.top, 14)
            ProgressieLijn(vlak: vlak, label: t("{naam}: van {eerste} op {van} naar {laatste} op {tot}", ["naam": o.naam, "eerste": eerste.lees, "laatste": laatste.lees, "van": ProgressieTekst.datum(eerste.datum), "tot": ProgressieTekst.datum(laatste.datum)]),
                           doelTekst: doel.map { t("doel {doel}", ["doel": ProgressieTekst.cijfer($0)]) } ?? "", links: ProgressieTekst.datum(eerste.datum), rechts: ProgressieTekst.datum(laatste.datum),
                           waarden: (eerste.kort, laatste.kort), lees: punten.map { ($0.lees, ProgressieTekst.kort($0.datum)) })
        }
    }
    private func waarde(_ o: POverzicht, _ kg: Double, _ reps: Int) -> String { o.gewogen ? "\(PRekenen.nl(kg)) kg" : PRekenen.recordTekst("reps", PWaarde(waarde: Double(reps))) }
    private func beste(_ naam: String, _ soort: String, _ w: PWaarde?, laatste: Bool = false) -> some View {
        ProgressieFeit(naam: naam, waarde: w.map { soort == "e1rm" ? "\(ProgressieTekst.cijfer($0.waarde)) kg" : PRekenen.recordTekst(soort, $0) } ?? t("nog niets"), onder: w.map { ProgressieTekst.datum($0.datum) } ?? "", laatste: laatste)
    }
}

// MARK: records

/// Wat je de laatste 90 dagen beter deed dan ooit, in een gewone zin.
struct ProgressieRecordsScherm: View {
    @EnvironmentObject private var navigatie: Navigatie
    @ObservedObject var bron: ProgressieBron
    @State private var open: ProgressieOefening?

    var body: some View {
        ProgressieVel(titel: t("Records"), terug: t("Kracht"), bron: bron) {
            ProgressieLader(bron, haal: { PRekenen.nieuweRecords(PRekenen.sessiesPerOefening(try await bron.trainingen()), vandaag: bron.vandaag, dagen: 90) }) { records in
                if records.isEmpty {
                    ProgressieLeeg(zin: t("Doe je het beter dan ooit, dan staat het hier 90 dagen lang."), knop: t("Naar je training")) { navigatie.ga(.training) }
                } else {
                    ProgressieVak {
                        ForEach(records) { r in
                            ProgressieRij(titel: r.naam, zin: PRekenen.recordZin(r), onder: ProgressieTekst.datumVooraan(r.datum), laatste: r.id == records.last?.id) { open = ProgressieOefening(id: r.sleutel, naam: r.naam) }
                        }
                    }
                    .padding(.top, 14)
                }
            }
        }
        .sheet(item: $open) { ProgressieOefenBlad(oefening: $0, bron: bron) }
    }
}

// MARK: spieren

/// Alles voor de figuur met je spieren.
struct ProgressieSpierStand { let trainingen: [JSON]; let catalogus: [String: POefenInfo]; let lichaam: String; var kaart: ProgressieKaart }

struct ProgressieSpierenScherm: View {
    @EnvironmentObject private var sessie: Sessie
    let terug: String
    @ObservedObject var bron: ProgressieBron
    @State private var dagen = 7
    @State private var keuze: (lichaam: String, kaart: ProgressieKaart)?
    @State private var open: PSpier?
    @State private var fout: String?

    var body: some View {
        ProgressieVel(titel: t("Spieren"), terug: terug, bron: bron) {
            ProgressieLader(bron, haal: { try await bron.spieren() }) { stand in
                ProgressieKeuzes(opties: [(7, t("7 dagen")), (30, t("30 dagen"))], keuze: dagen, label: t("Periode")) { dagen = $0 }.padding(.top, 10)
                ProgressieSpierVak(stand: keuze.map { ProgressieSpierStand(trainingen: stand.trainingen, catalogus: stand.catalogus, lichaam: $0.lichaam, kaart: $0.kaart) } ?? stand, vandaag: bron.vandaag, dagen: dagen) { open = $0 }
                // Man of vrouw volgt wat je eerder koos of bij "Over jou" staat; hier kan je het nog wisselen.
                ProgressieKeuzes(opties: [("man", t("Man")), ("vrouw", t("Vrouw"))], keuze: keuze?.lichaam ?? stand.lichaam, label: t("Lichaam")) { kies($0) }.padding(.top, 18)
                if let fout { FoutRegel(tekst: fout).padding(.top, 6) }
            }
        }
        .sheet(item: $open) { spier in ProgressieSpierBlad(spier: spier, dagen: dagen) }
    }

    /// De keuze gaat naar je account: ze geldt ook op het blad na een training en op de figuur bij Progressie.
    private func kies(_ lichaam: String) {
        fout = nil
        Task {
            do {
                keuze = (lichaam, try await bron.spierkaart(lichaam))
                bron.zetLichaam(lichaam)
                await ProgressieLichaam.bewaar(lichaam, sessie)
            } catch { fout = error.localizedDescription }
        }
    }
}

/// De figuur met de spieren die je trainde eronder, de meeste eerst. `hoogstens`: enkel de eerste.
struct ProgressieSpierVak: View {
    let stand: ProgressieSpierStand
    let vandaag: String
    let dagen: Int
    var hoogstens: Int? = nil
    let open: (PSpier) -> Void
    @Environment(\.dynamicTypeSize) private var letters
    /// Even breed op elke rij, ook met grotere letters: dan beginnen de balkjes onder elkaar.
    @ScaledMetric(relativeTo: .body) private var setsBreed: CGFloat = 62

    var body: some View {
        let vanaf = PDag.terug(vandaag, dagen - 1), spieren = PRekenen.spierSets(stand.trainingen, catalogus: stand.catalogus, vanaf: vanaf, tot: vandaag)
        let getraind = spieren.filter { $0.sets > 0 }, lijst = Array(getraind.prefix(hoogstens ?? getraind.count)), kaart = stand.kaart
        let niveaus = Dictionary(uniqueKeysWithValues: spieren.map { ($0.spier, PRekenen.niveau($0.sets, dagen: dagen)) })
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .top, spacing: 12) {
                ProgressieKaartBeeld(kant: kaart.voor, niveaus: niveaus, label: t("Voorkant van het lichaam")) { spier in getraind.first { $0.spier == spier }.map(open) }
                ProgressieKaartBeeld(kant: kaart.achter, niveaus: niveaus, label: t("Achterkant van het lichaam")) { spier in getraind.first { $0.spier == spier }.map(open) }
            }
            .frame(maxWidth: .infinity).padding(.top, 16)
            if getraind.isEmpty {
                let gedaan = stand.trainingen.contains { let d = PRekenen.datumVan($0); return d >= vanaf && d <= vandaag && !PRekenen.setsVan($0).isEmpty }
                ProgressieStil(tekst: gedaan ? t("Van je oefeningen in deze periode weten we nog niet welke spieren ze trainen.") : t("Geen training in deze periode."))
            } else {
                let meeste = getraind.first?.sets ?? 1
                ProgressieVak {
                    ForEach(lijst) { spier in
                        Button { open(spier) } label: { rij(spier, deel: spier.sets / meeste, laatste: spier.id == lijst.last?.id) }.buttonStyle(.plain)
                    }
                }
                .padding(.top, 14)
            }
        }
    }
    private func rij(_ spier: PSpier, deel: Double, laatste: Bool) -> some View {
        // Met de grootste letters staan de sets en het balkje onder de naam.
        let groot = letters.isAccessibilitySize
        let naam = Text(spier.label).font(.tekst(16, .semibold)).foregroundStyle(Kleur.tekst).multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity, alignment: .leading)
        let sets = Text(PRekenen.setsTekst(spier.sets)).font(.tekst(15)).foregroundStyle(DagboekStijl.zacht).lineLimit(1).fixedSize()
        let balk = GeometryReader { g in ZStack(alignment: .leading) { Capsule().fill(DagboekStijl.lijn); Capsule().fill(Kleur.accent).frame(width: max(4, g.size.width * deel)) } }.frame(width: groot ? nil : 84, height: 6).accessibilityHidden(true)
        return Group {
            if groot { VStack(alignment: .leading, spacing: 6) { naam; sets; balk } }
            else { HStack(spacing: 12) { naam; balk; sets.frame(minWidth: setsBreed, alignment: .trailing) } }
        }
        .padding(.vertical, groot ? 14 : 6).frame(minHeight: 48).contentShape(Rectangle())
        .overlay(alignment: .bottom) { if !laatste { Rectangle().fill(DagboekStijl.lijn).frame(height: 1) } }
        .accessibilityElement(children: .combine)
    }
}

struct ProgressieSpierBlad: View {
    @Environment(\.dismiss) private var sluit
    let spier: PSpier
    let dagen: Int
    var body: some View {
        DagboekBlad(titel: spier.label, klaar: { sluit() }) {
            ProgressieUitleg(tekst: t("{sets} in {periode}", ["sets": PRekenen.setsTekst(spier.sets), "periode": ProgressieTekst.periode(dagen)]))
            ForEach(Array(spier.oefeningen.enumerated()), id: \.offset) { i, o in ProgressieFeit(naam: o.naam, waarde: PRekenen.setsTekst(o.sets), laatste: i == spier.oefeningen.count - 1) }
        }
    }
}
