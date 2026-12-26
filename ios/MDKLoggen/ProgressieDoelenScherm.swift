// Progressie, Jouw doelen (nr. 16): elk doel met waar je nu staat. Gewicht, vet, spiermassa, je oefening en je
// trainingen staan als stippellijn bij hun eigen grafiek; deze lijst is er voor het geheel, voor een doel zonder grafiek
// (stappen), en om doelen te zetten. Een Kompas-lid doet dat zelf, anders doet je coach het.
import SwiftUI

struct ProgressieDoelenScherm: View {
    @EnvironmentObject private var sessie: Sessie
    @EnvironmentObject private var navigatie: Navigatie
    @Environment(\.dismiss) private var sluit
    @ObservedObject var bron: ProgressieBron
    @State private var open = false

    var body: some View {
        ProgressieVel(titel: t("Jouw doelen"), bron: bron) {
            ProgressieLader(bron, haal: { try await bron.doelenStand() }) { doelen in
                if !doelen.isEmpty { ProgressieVak { ForEach(doelen) { rij($0, laatste: $0.id == doelen.last?.id) } }.padding(.top, 14) }
                if bron.lid {
                    if doelen.isEmpty { ProgressieStil(tekst: t("Je hebt nog geen doel. Zet er een en volg hier hoe ver je staat.")) }
                    Button(doelen.isEmpty ? t("Stel je doelen in") : t("Pas je doelen aan")) { open = true }.buttonStyle(HoofdKnop()).padding(.top, 14)
                } else if doelen.isEmpty {
                    ProgressieLeeg(zin: t("Je coach stelt je doelen in."), knop: t("Naar je progressie")) { sluit() }
                } else { ProgressieUitleg(tekst: t("Je coach stelt je doelen in.")).padding(.top, 8).padding(.horizontal, 2) }
            }
        }
        // De doelen staan ook als lijn op de andere schermen: na het bewaren komt alles opnieuw van de server.
        .sheet(isPresented: $open) { DoelenBlad(bron: bron) { Task { await bron.ververs(sessie) } }.environmentObject(sessie) }
    }

    private static func naam(_ d: Doel) -> String {
        switch d.soort {
        case "gewicht": return t("Gewicht")
        case "vet": return t("Vetpercentage")
        case "spier": return t("Spiermassa")
        case "oefening": return d.naam ?? t("Oefening")
        case "workouts": return d.jaar.map { t("Trainingen {jaar}", ["jaar": $0]) } ?? t("Trainingen dit jaar")
        case "stappen": return t("Stappen")
        default: return d.soort
        }
    }
    private static func waarde(_ n: Double?, _ eenheid: String?) -> String { n.map { ProgressieTekst.cijfer($0) + ((eenheid ?? "").isEmpty ? "" : " \(eenheid!)") } ?? "" }
    private static func rest(_ d: Doel) -> String {
        if d.huidig == nil { return t("nog niets gelogd") }
        return d.richting == "gehaald" ? t("gehaald") : t("nog {rest}", ["rest": waarde(d.rest, d.eenheid)])
    }

    /// De naam met van wanneer de stand is, je stand met je doel en hoe ver het nog is. Waar meer beter is, een balk.
    private func rij(_ d: Doel, laatste: Bool) -> some View {
        let zin = "\(t("doel {doel}", ["doel": Self.waarde(d.doel, d.eenheid)])), \(Self.rest(d))"
        let wanneer = d.huidig == nil ? "" : d.soort == "workouts" ? t("dit jaar") : d.datum.map { ProgressieTekst.datum($0) } ?? ""
        return VStack(alignment: .leading, spacing: 4) {
            HStack(alignment: .firstTextBaseline, spacing: 10) {
                Text(Self.naam(d)).font(.tekst(16, .semibold)).foregroundStyle(Kleur.tekst).frame(maxWidth: .infinity, alignment: .leading)
                if !wanneer.isEmpty { Text(wanneer).font(.tekst(14)).foregroundStyle(DagboekStijl.dim) }
            }
            ViewThatFits(in: .horizontal) {
                HStack(alignment: .firstTextBaseline, spacing: 8) { stand(d); bij(zin) }
                VStack(alignment: .leading, spacing: 1) { stand(d); bij(zin) }
            }
            if let deel = d.deel {
                GeometryReader { g in ZStack(alignment: .leading) { Capsule().fill(DagboekStijl.lijn); Capsule().fill(Kleur.accent).frame(width: max(0, min(1, deel)) * g.size.width) } }
                    .frame(height: 6).padding(.top, 4).accessibilityHidden(true)
            }
        }
        .fixedSize(horizontal: false, vertical: true).padding(.vertical, 13)
        .overlay(alignment: .bottom) { if !laatste { Rectangle().fill(DagboekStijl.lijn).frame(height: 1) } }
        .accessibilityElement(children: .combine)
    }
    @ViewBuilder private func stand(_ d: Doel) -> some View { if d.huidig != nil { Text(Self.waarde(d.huidig, d.eenheid)).font(.tekst(21, .bold)).foregroundStyle(Kleur.tekst) } }
    private func bij(_ zin: String) -> some View { Text(zin).font(.tekst(15)).foregroundStyle(DagboekStijl.dim) }
}
