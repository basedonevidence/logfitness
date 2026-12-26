// Progressie, Training (nrs. 16 en 26, bijgestuurd door Max op 23/12/2026): hoe vaak je per week traint, met je afspraak als
// stippellijn, en je totale volume per week. Tik op een staaf en ze wordt geel, met haar waarde erbij. Voor een Kompas-lid staan hier ook het advies en "Mijn training-data", die vroeger onder Training stonden.
import SwiftUI

struct ProgressieTrainingScherm: View {
    @EnvironmentObject private var navigatie: Navigatie
    @ObservedObject var bron: ProgressieBron

    var body: some View {
        ProgressieVel(titel: t("Training"), bron: bron) {
            ProgressieLader(bron, haal: { (try await bron.trainingen(), try? await bron.doelen()) }) { trainingen, doelen in
                if trainingen.isEmpty { ProgressieLeeg(zin: t("Na je eerste training zie je hier hoe vaak je per week traint."), knop: t("Naar je training")) { navigatie.ga(.training) } }
                else { inhoud(trainingen, doelen) }
                if bron.lid { ProgressieKompas(deel: .training) { TrainingDataPaneel(trainingen: trainingen) } }
            }
        }
    }

    @ViewBuilder private func inhoud(_ trainingen: [JSON], _ doelen: ProgressieDoelen?) -> some View {
        let kaart = bron.stand?.training, weken = PRekenen.weken(trainingen, vandaag: bron.vandaag)
        if let eerste = weken.first, let deze = weken.last {
            // De afspraak met je coach, of hoeveel trainingen je schema telt: de server zegt welke van de twee geldt.
            let afspraak = kaart?.grafiek?.doel, links = ProgressieTekst.datum(eerste.start), rechts = weken.count > 1 ? t("deze week") : ""
            ProgressieKopje(t("Trainingen per week"))
            ProgressieStaven(staven: weken.map { .init(waarde: Double($0.aantal), tekst: String($0.aantal), nu: $0.huidig, lees: meervoud($0.aantal, "1 training", "{n} trainingen"), bij: ProgressieTekst.week($0.start, nu: $0.huidig)) },
                             lijnen: afspraak.map { [.init(waarde: $0)] } ?? [],
                             label: t("Trainingen per week, de laatste {n} weken", ["n": weken.count]) + ": " + weken.map { String($0.aantal) }.joined(separator: ", ") + (afspraak.map { ". " + t("afspraak: {n} per week", ["n": ProgressieTekst.cijfer($0)]) } ?? ""),
                             links: links, rechts: rechts)
            let hoogste = weken.map(\.volume).max() ?? 0
            if hoogste > 0 {
                ProgressieKopje(t("Totaal volume per week"))
                ProgressieUitleg(tekst: deze.volume == hoogste ? t("deze week {kg} kg", ["kg": ProgressieTekst.heel(hoogste)]) : t("deze week {kg} kg, het meest was {hoogste} kg", ["kg": ProgressieTekst.heel(deze.volume), "hoogste": ProgressieTekst.heel(hoogste)])).padding(.top, 2).padding(.horizontal, 2)
                ProgressieStaven(staven: weken.map { .init(waarde: $0.volume, nu: $0.huidig, lees: "\(ProgressieTekst.heel($0.volume)) kg", bij: ProgressieTekst.week($0.start, nu: $0.huidig)) },
                                 label: t("Totaal volume per week, de laatste {n} weken", ["n": weken.count]) + ": " + weken.map { "\(ProgressieTekst.heel($0.volume)) kg" }.joined(separator: ", "), links: links, rechts: rechts)
            }
        }
        let maand = PRekenen.totaalVolume(trainingen.filter { PRekenen.datumVan($0) >= PDag.terug(bron.vandaag, 29) }), jaar = bron.vandaag.prefix(4)
        let ditJaar = Double(trainingen.filter { PRekenen.datumVan($0).prefix(4) == jaar }.count)
        VStack(spacing: 0) {
            if maand > 0 { ProgressieFeit(naam: t("Totaal volume, laatste 30 dagen"), waarde: "\(ProgressieTekst.heel(maand)) kg") }
            ProgressieFeit(naam: t("Trainingen dit jaar"), waarde: doelen?.trainingenJaar.map { t("{n} van {doel}", ["n": ProgressieTekst.heel(ditJaar), "doel": ProgressieTekst.heel($0)]) } ?? ProgressieTekst.heel(ditJaar), laatste: true)
        }
        .padding(.top, 18).padding(.horizontal, 2)
    }
}

/// Wat een Kompas-lid extra krijgt onder een detailpagina: het advies, de weg naar Jouw MDK'tje en het datablok.
struct ProgressieKompas<Blok: View>: View {
    @EnvironmentObject private var navigatie: Navigatie
    let deel: KompasAdvies.Deel
    @ViewBuilder let blok: () -> Blok
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            KompasAdvies(deel: deel)
            DagboekLink(tekst: t("Vraag het aan Jouw MDK’tje")) { navigatie.open(.chat) }.padding(.top, 4).padding(.horizontal, 2)
            blok()
        }
        .padding(.top, 26)
    }
}
