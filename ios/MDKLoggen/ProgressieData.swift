// De datablokken van een Kompas-lid op de detailpagina's van Progressie (nr. 26, data-panel.js op web): "Mijn
// voeding-data" onder Voeding en "Mijn dagboek-data" op een eigen pagina. "Mijn training-data" staat in
// TrainingDataPaneel.swift. Tot versie 1.0 stonden deze blokken onder Voeding, Training en het Dagboek zelf.
import SwiftUI

/// Een keuze uit een lijst: een dag, een training of een oefening.
struct ProgressieKeuzeVeld: View {
    struct Optie: Identifiable { let id: String; let naam: String }
    let label: String
    let opties: [Optie]
    let keuze: String
    var leeg = ""
    let kies: (String) -> Void

    private var gekozen: String { opties.first { $0.id == keuze }?.naam ?? leeg }

    var body: some View {
        Menu {
            Picker(label, selection: Binding(get: { keuze }, set: kies)) { ForEach(opties) { Text($0.naam).tag($0.id) } }
        } label: {
            HStack(spacing: 10) {
                Text(gekozen).font(.tekst(16)).foregroundStyle(Kleur.tekst).multilineTextAlignment(.leading).frame(maxWidth: .infinity, alignment: .leading)
                Image(systemName: "chevron.up.chevron.down").font(.tekst(13, .semibold)).foregroundStyle(DagboekStijl.dimmer).accessibilityHidden(true)
            }
            .padding(.horizontal, 14).padding(.vertical, 8).frame(minHeight: 48)
            .background(DagboekStijl.vlak).clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).strokeBorder(DagboekStijl.vlakRand, lineWidth: 1))
        }
        .disabled(opties.isEmpty).accessibilityLabel(label).accessibilityValue(gekozen)
    }
}

/// "Dag" met de dagen waarop je iets logde, de laatste eerst.
struct ProgressieDagKeuze: View {
    let dagen: [String]
    let dag: String
    let kies: (String) -> Void
    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(t("Dag")).font(.tekst(14)).foregroundStyle(DagboekStijl.dim).accessibilityHidden(true)
            ProgressieKeuzeVeld(label: t("Kies een dag"), opties: dagen.map { .init(id: $0, naam: ProgressieTekst.datumVooraan($0)) }, keuze: dag, leeg: t("nog geen dagen"), kies: kies)
        }
        .padding(.top, 10)
    }
    /// De dagen uit een lijst, hoogstens dertig.
    static func uit(_ rijen: [JSON]) -> [String] { Array(Set(rijen.map(PRekenen.datumVan)).filter { PDag.geldig($0) }.sorted(by: >).prefix(30)) }
}

/// Een kaart met een kopje erin.
struct ProgressieKaartje<Inhoud: View>: View {
    var kop = ""
    @ViewBuilder let inhoud: () -> Inhoud
    var body: some View {
        ProgressieVak {
            if !kop.isEmpty { Text(kop).font(.tekst(16, .semibold)).foregroundStyle(Kleur.tekst).fixedSize(horizontal: false, vertical: true).padding(.top, 14).padding(.bottom, 2).accessibilityAddTraits(.isHeader) }
            inhoud()
        }
        .padding(.top, 10)
    }
}
struct ProgressieRegel: View {
    let tekst: String
    init(_ tekst: String) { self.tekst = tekst }
    var body: some View { Text(tekst).font(.tekst(16)).foregroundStyle(DagboekStijl.dim).lineSpacing(3).fixedSize(horizontal: false, vertical: true).padding(.vertical, 14) }
}

// MARK: voeding

/// Eén dag tegenover je doelen, en wat je per maaltijd at.
struct ProgressieVoedingData: View {
    @EnvironmentObject private var navigatie: Navigatie
    let rijen: [JSON]
    let doel: PMacros
    let vandaag: String
    @State private var gekozen: String?

    private static let maaltijden: [(sleutel: String, naam: String)] = [("ontbijt", "Ontbijt"), ("lunch", "Lunch"), ("diner", "Diner"), ("snack", "Snack")]
    private struct Item: Identifiable { let id: Int; let naam: String; let gram: Double?; let kcal: Double }

    var body: some View {
        let dagen = ProgressieDagKeuze.uit(rijen), dag = gekozen ?? dagen.first ?? vandaag
        // Oudste maaltijd eerst: de lijst komt met de nieuwste rij bovenaan binnen.
        let vanDag = Array(rijen.filter { PRekenen.datumVan($0) == dag }.reversed())
        let som = PRekenen.voedingGemiddeld(vanDag, vandaag: dag, dagen: 1) ?? PMacros()
        VStack(alignment: .leading, spacing: 0) {
            ProgressieKopje(t("Mijn voeding-data"))
            ProgressieDagKeuze(dagen: dagen, dag: dag) { gekozen = $0 }
            ProgressieKaartje(kop: t("Dagtotaal en je doel")) {
                regel(t("Calorieën"), som.kcal, doel.kcal, "kcal", roze: true)
                regel(t("Eiwit"), som.eiwit, doel.eiwit, "g")
                regel(t("Koolhydraten"), som.kh, doel.kh, "g")
                regel(t("Vet"), som.vet, doel.vet, "g")
                regel(t("Vezels"), som.vezels, doel.vezels, "g", laatste: true)
            }
            maaltijden(vanDag)
            DagboekLink(tekst: t("Voedingsdoelen aanpassen")) { navigatie.naarDoelen() }.padding(.top, 4).padding(.horizontal, 2)
        }
    }

    /// "1.126 van 2.300 kcal" met eronder "nog 1.174 kcal". Boven je doel is enkel bij de calorieën roze.
    private func regel(_ naam: String, _ waarde: Double, _ doel: Double, _ eenheid: String, roze: Bool = false, laatste: Bool = false) -> some View {
        let rest = (waarde - doel).rounded(), met = "\(ProgressieTekst.heel(abs(rest))) \(eenheid)"
        let getal = eenheid == "kcal" ? ProgressieTekst.heel(waarde) : ProgressieTekst.cijfer(waarde)
        return ProgressieFeit(naam: naam, waarde: doel > 0 ? t("{n} van {doel}", ["n": getal, "doel": "\(ProgressieTekst.cijfer(doel)) \(eenheid)"]) : "\(getal) \(eenheid)",
                              onder: doel <= 0 ? "" : rest == 0 ? t("precies je doel") : rest > 0 ? t("{n} boven je doel", ["n": met]) : t("nog {n}", ["n": met]), roze: roze && doel > 0 && rest > 0, laatste: laatste)
    }

    private func groepen(_ rijen: [JSON]) -> [(naam: String, items: [Item])] {
        Self.maaltijden.map { maaltijd in
            let eigen = rijen.filter { rij in
                let soort = rij["data"]["maaltijd"].tekst ?? ""
                return (Self.maaltijden.contains { $0.sleutel == soort } ? soort : "snack") == maaltijd.sleutel
            }
            let items = eigen.flatMap { $0["data"]["items"].lijst }.enumerated().map { Item(id: $0.offset, naam: $0.element["name"].tekst ?? t("Iets"), gram: $0.element["grams"].getal, kcal: ($0.element["kcal"].getal ?? 0).rounded()) }
            return (maaltijd.naam, items)
        }.filter { !$0.items.isEmpty }
    }
    @ViewBuilder private func maaltijden(_ rijen: [JSON]) -> some View {
        let groepen = self.groepen(rijen)
        ProgressieKaartje(kop: groepen.isEmpty ? "" : t("Per maaltijd")) {
            if groepen.isEmpty { ProgressieRegel(t("Nog niets gelogd voor deze dag.")) }
            ForEach(groepen, id: \.naam) { groep in
                HStack(alignment: .firstTextBaseline, spacing: 14) {
                    Text(t(groep.naam)).frame(maxWidth: .infinity, alignment: .leading)
                    Text("\(ProgressieTekst.heel(groep.items.reduce(0) { $0 + $1.kcal })) kcal")
                }
                .font(.tekst(16, .semibold)).foregroundStyle(Kleur.tekst).padding(.top, 14).padding(.bottom, 2).accessibilityElement(children: .combine).accessibilityAddTraits(.isHeader)
                ForEach(groep.items) { item in
                    ProgressieFeit(naam: item.naam + (item.gram.map { $0 > 0 ? ", \(ProgressieTekst.cijfer($0)) g" : "" } ?? ""), waarde: "\(ProgressieTekst.heel(item.kcal)) kcal", laatste: item.id == groep.items.count - 1)
                }
            }
        }
    }
}

// MARK: dagboek

struct ProgressieDagboekScherm: View {
    @EnvironmentObject private var navigatie: Navigatie
    @ObservedObject var bron: ProgressieBron
    var body: some View {
        ProgressieVel(titel: t("Dagboek"), bron: bron) {
            if bron.lid {
                ProgressieLader(bron, haal: { try await bron.dagboek(heel: true) }) { rijen in
                    ProgressieKompas(deel: .dagboek) { ProgressieDagboekData(rijen: rijen, vandaag: bron.vandaag) }
                }
            } else { ProgressieLeeg(zin: t("Wat je per dag invult, staat in je dagboek."), knop: t("Naar je dagboek")) { navigatie.open(.dagboek) } }
        }
    }
}

/// Wat je op één dag invulde, met de velden die je volgt over de tijd.
struct ProgressieDagboekData: View {
    let rijen: [JSON]
    let vandaag: String
    @State private var gekozen: String?

    private static let velden: [(veld: String, naam: String)] = [("gewicht", "Gewicht"), ("slaap", "Slaap"), ("slaapScore", "Slaapscore"), ("stappen", "Stappen"), ("energie", "Gevoel"), ("stemming", "Stemming"), ("stress", "Stress"), ("training", "Training")]

    /// Een waarde zoals je ze leest: je gevoel met zijn woord ("Moe"), stemming en stress op tien, wat je zelf schreef
    /// blijft zoals het is.
    private static func toon(_ veld: String, _ waarde: String) -> String {
        let getal = DagboekLees.getal(waarde)
        switch veld {
        case "gewicht": return getal.map { "\(ProgressieTekst.cijfer($0)) kg" } ?? waarde
        case "slaap": return DagboekToon.slaap(waarde)
        case "energie": return DagboekStand.van(waarde).flatMap { nu in DagboekStand.alle.first { $0.waarde == nu }?.naam } ?? waarde
        case "stemming", "stress": return getal.map { t("{n} op 10", ["n": ProgressieTekst.cijfer($0)]) } ?? waarde
        case "training": return t(waarde)
        default: return getal.map { ProgressieTekst.cijfer($0) } ?? waarde
        }
    }

    var body: some View {
        let dagen = ProgressieDagKeuze.uit(rijen), dag = gekozen ?? dagen.first ?? vandaag, data = rijen.first { PRekenen.datumVan($0) == dag }?["data"]
        let regels = Self.velden.compactMap { veld -> (naam: String, waarde: String)? in
            guard let tekst = DagboekLees.tekst(data?[veld.veld] ?? .null), !DagboekLees.leeg(tekst) else { return nil }
            return (t(veld.naam), Self.toon(veld.veld, tekst))
        }
        let notitie = DagboekLees.tekst(data?["notities"] ?? .null) ?? DagboekLees.tekst(data?["notes"] ?? .null) ?? ""
        VStack(alignment: .leading, spacing: 0) {
            ProgressieKopje(t("Mijn dagboek-data"))
            ProgressieDagKeuze(dagen: dagen, dag: dag) { gekozen = $0 }
            ProgressieKaartje {
                if data == nil { ProgressieRegel(t("Deze dag staat nog niet in je dagboek.")) }
                else if regels.isEmpty && DagboekLees.leeg(notitie) { ProgressieRegel(t("Van deze dag staat hier niets. Wat je invulde, vind je in je dagboek.")) }
                ForEach(Array(regels.enumerated()), id: \.offset) { i, regel in ProgressieFeit(naam: regel.naam, waarde: regel.waarde, laatste: i == regels.count - 1 && DagboekLees.leeg(notitie)) }
                if !DagboekLees.leeg(notitie) { Text(notitie).font(.tekst(16)).foregroundStyle(DagboekStijl.rij).lineSpacing(3).fixedSize(horizontal: false, vertical: true).padding(.vertical, 12).accessibilityLabel("\(t("Notities")): \(notitie)") }
            }
        }
    }
}
