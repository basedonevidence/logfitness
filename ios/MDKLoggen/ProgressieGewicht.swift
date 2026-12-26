// Progressie, Gewicht (nr. 16): je gemiddelde van zeven dagen als gele lijn, de losse wegingen als grijze punten en je
// doel als stippellijn. Daaronder vetpercentage, spiermassa en taille, en de weg naar al je metingen. Geen kleur voor goed of
// slecht: of een kilo erbij of eraf de bedoeling is, hangt af van wat je wil.
import SwiftUI

struct ProgressieGewichtScherm: View {
    @EnvironmentObject private var sessie: Sessie
    @EnvironmentObject private var navigatie: Navigatie
    @Environment(\.dismiss) private var sluit
    @ObservedObject var bron: ProgressieBron
    @State private var dagen = 90
    @State private var fout: String?
    @State private var bezig = false

    /// Wat de server zegt, en wat de app zelf leest voor de drie tegels en voor "1 jaar".
    private struct Stand {
        let getal: String?, zin: String, punten: [PWeging], doel: Double?, aantal: Int
        var vet: [PPunt] = [], spier: [PPunt] = [], taille: [PPunt] = [], jaar: [PWeging] = []
        var doelen: ProgressieDoelen?
    }

    var body: some View {
        ProgressieVel(titel: t("Gewicht"), bron: bron) {
            ProgressieLader(bron, haal: haal) { stand in
                if let getal = stand.getal { verloop(stand, getal) } else {
                    ProgressieLeeg(zin: t("Vul je gewicht in, dan zie je hier je lijn."), knop: t("Meting toevoegen"), actie: meet)
                }
                tegels(stand).padding(.top, 14)
                if stand.getal != nil { Button(t("Meting toevoegen"), action: meet).buttonStyle(HoofdKnop()).padding(.top, 14) }
                voet(stand)
                if let fout { FoutRegel(tekst: fout) }
            }
        }
    }

    private func meet() { navigatie.toon(MetingenPagina.dag(bron.vandaag)) }

    private func haal() async throws -> Stand {
        let j = try await bron.gewicht()
        let punten = j["punten"].lijst.compactMap { p -> PWeging? in
            guard let datum = p["datum"].tekst, let kg = p["kg"].getal else { return nil }
            return PWeging(datum: datum, kg: kg, gemiddelde: p["gemiddelde"].getal ?? kg)
        }
        var stand = Stand(getal: j["getal"].tekst, zin: j["zin"].tekst ?? "", punten: punten, doel: j["doel"].getal, aantal: Int(j["aantal"].getal ?? 0))
        // De tegels zijn extra: lukt dat lezen niet, dan staat de lijn er gewoon. Voor "1 jaar" ook het oudere dagboek.
        stand.doelen = try? await bron.doelen()
        stand.vet = (try? await bron.reeks("vet", heel: true)) ?? []
        stand.spier = (try? await bron.reeks("spier", heel: true)) ?? []
        stand.taille = (try? await bron.reeks("taille", heel: true)) ?? []
        stand.jaar = PRekenen.metGemiddelde((try? await bron.reeks("gewicht", heel: true)) ?? [])
        return stand
    }

    @ViewBuilder private func verloop(_ stand: Stand, _ getal: String) -> some View {
        let alles = dagen == 0, stuk = PRekenen.gewicht(alles || dagen > 90 ? stand.jaar : stand.punten, vandaag: bron.vandaag, dagen: alles ? 36_500 : dagen)
        ProgressieGroot(getal: getal, zin: dagen == 90 ? stand.zin : ProgressieTekst.gewichtVerschil(stuk, dagen))
        ProgressieKeuzes(opties: [30, 90, 365, 0].map { ($0, ProgressieTekst.periode($0)) }, keuze: dagen, label: t("Periode")) { dagen = $0 }.padding(.top, 10)
        if let vlak = PRekenen.gewichtVlak(stuk.punten, doel: stand.doel), let eerste = stuk.eerste, let laatste = stuk.laatste {
            let doel = stand.doel.map { t("doel {doel}", ["doel": ProgressieTekst.cijfer($0)]) } ?? ""
            let label = t("Gewicht van {van} tot {tot}: gemiddeld van {eerste} naar {laatste} kg", ["van": ProgressieTekst.datum(eerste.datum), "tot": ProgressieTekst.datum(laatste.datum), "eerste": ProgressieTekst.cijfer(eerste.gemiddelde), "laatste": ProgressieTekst.cijfer(laatste.gemiddelde)])
            ProgressieLijn(vlak: vlak, label: doel.isEmpty ? label : "\(label), \(doel)", doelTekst: doel, links: ProgressieTekst.datum(eerste.datum), rechts: ProgressieTekst.datum(laatste.datum),
                           lees: stuk.punten.map { ("\(ProgressieTekst.cijfer($0.gemiddelde)) kg", ProgressieTekst.kort($0.datum)) })
            ProgressieUitleg(tekst: t("De gele lijn is je gemiddelde van zeven dagen. De grijze punten zijn losse wegingen: die mogen schommelen.")).padding(.top, 8)
        } else {
            ProgressieStil(tekst: stuk.punten.isEmpty ? t("Geen metingen in deze periode.") : t("Nog één meting erbij en je ziet hier je lijn."))
        }
    }

    @ViewBuilder private func tegels(_ stand: Stand) -> some View {
        if !stand.vet.isEmpty || !stand.spier.isEmpty || !stand.taille.isEmpty {
            ProgressieTegels {
                tegel(stand.vet, t("Vetpercentage"), "%", stand.doelen?.vet)
                tegel(stand.spier, t("Spiermassa"), "kg", stand.doelen?.spier)
                tegel(stand.taille, t("Taille"), "cm", nil)
            }
        }
    }
    @ViewBuilder private func tegel(_ reeks: [PPunt], _ naam: String, _ eenheid: String, _ doel: Double?) -> some View {
        if let laatste = reeks.last {
            let zin = [ProgressieTekst.verschil(PRekenen.periode(reeks, vandaag: bron.vandaag, dagen: dagen == 0 ? 36_500 : dagen).verschil), doel.map { t("doel {doel}", ["doel": ProgressieTekst.cijfer($0)]) } ?? ""].filter { !$0.isEmpty }.joined(separator: ", ")
            ProgressieTegel(naam: naam, waarde: ProgressieTekst.cijfer(laatste.waarde) + (eenheid == "%" && Taal.nu.engels ? "%" : " \(eenheid)"), zin: zin)
        }
    }

    private func voet(_ stand: Stand) -> some View {
        DagboekVloei(tussen: 20, regel: 0) {
            if stand.aantal > 0 { DagboekLink(tekst: stand.aantal > 1 ? t("Alle {n} metingen", ["n": ProgressieTekst.heel(Double(stand.aantal))]) : t("Alle metingen")) { navigatie.toon(MetingenPagina.alle()) } }
            DagboekLink(tekst: bron.verborgen ? t("Kaart terugzetten") : t("Kaart verbergen"), rustig: true, actie: wisselKaart).disabled(bezig)
        }
        .padding(.top, 4).padding(.horizontal, 2)
    }

    /// Na het verbergen terug naar Progressie: daar zie je dat de kaart weg is, en hoe je ze terugzet.
    private func wisselKaart() {
        let ja = !bron.verborgen
        bezig = true; fout = nil
        Task {
            defer { bezig = false }
            do { try await bron.verbergGewicht(ja); if ja { sluit() } } catch { fout = error.localizedDescription }
        }
    }
}
