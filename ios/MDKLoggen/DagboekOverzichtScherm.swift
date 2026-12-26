// Eerdere dagen: wat je in je Dagboek invulde, nieuwste dagen eerst. Je kiest een periode, leest een dag in het kort of
// klapt hem open, en past hem aan. 50 dagen per pagina, zoals app/dagboek.html.
import SwiftUI

/// Een dag die geopend wordt vanuit het overzicht.
struct DagboekDag: Hashable { let iso: String }

@MainActor
final class DagboekOverzichtModel: ObservableObject {
    @Published var van: String
    @Published var tot: String
    @Published private(set) var rijen: [JSON] = []
    @Published private(set) var pagina = 0
    @Published private(set) var heeftVolgende = false
    @Published private(set) var bezig = true
    @Published private(set) var fout: String?
    private var toegepast: (van: String, tot: String)
    private var beurt = 0
    static let perPagina = 50

    init() {
        let einde = DagboekDatum.vandaag, begin = DagboekDatum.plus(einde, dagen: -29)
        van = begin; tot = einde; toegepast = (begin, einde)
    }

    func toon(_ sessie: Sessie) async {
        guard !van.isEmpty, !tot.isEmpty, van <= tot else {
            rijen = []; heeftVolgende = false
            fout = t("Kies twee datums, met de vroegste eerst.")
            return
        }
        toegepast = (van, tot)
        await laad(0, sessie)
    }

    func laad(_ nieuwePagina: Int, _ sessie: Sessie) async {
        guard let wie = sessie.tokens?.userId else { return }
        beurt += 1
        let mijn = beurt
        pagina = nieuwePagina; bezig = true; fout = nil
        do {
            // Eén rij extra zegt of er nog een pagina volgt.
            let lijst = try await Rest(sessie: sessie).lees("daily_logs", [
                "select": "id,log_date,data", "user_id": "eq.\(wie)",
                "and": "(log_date.gte.\(toegepast.van),log_date.lte.\(toegepast.tot))",
                "order": "log_date.desc,id.desc", "offset": String(nieuwePagina * Self.perPagina), "limit": String(Self.perPagina + 1),
            ])
            guard mijn == beurt else { return }
            heeftVolgende = lijst.count > Self.perPagina
            rijen = Array(lijst.prefix(Self.perPagina))
        } catch let f as AppFout where f.status == 401 { return }
        catch {
            guard mijn == beurt else { return }
            heeftVolgende = false; rijen = []
            fout = Wachtrij.isGeenVerbinding(error) ? t("Geen verbinding. Je eerdere dagen laden zodra je weer verbinding hebt.") : t("Je eerdere dagen laden niet. Probeer opnieuw.")
        }
        bezig = false
    }
}

struct DagboekOverzichtScherm: View {
    @EnvironmentObject private var sessie: Sessie
    @EnvironmentObject private var navigatie: Navigatie
    @StateObject private var model = DagboekOverzichtModel()

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                PaginaKop(titel: t("Eerdere dagen"), terug: t("Dagboek"), maat: 52)
                HStack(alignment: .top, spacing: 10) {
                    DagboekDatumVeld(label: t("Van"), iso: $model.van)
                    DagboekDatumVeld(label: t("Tot en met"), iso: $model.tot)
                }
                .padding(.top, 10).padding(.bottom, 16)
                .onChange(of: model.van) { Task { await model.toon(sessie) } }
                .onChange(of: model.tot) { Task { await model.toon(sessie) } }

                if let fout = model.fout {
                    FoutRegel(tekst: fout)
                    if model.van <= model.tot {
                        Button(t("Opnieuw proberen")) { Task { await model.laad(model.pagina, sessie) } }.buttonStyle(DagboekStilleKnop()).padding(.top, 12)
                    }
                } else if model.bezig && model.rijen.isEmpty {
                    ProgressView().tint(Kleur.accent).frame(maxWidth: .infinity, minHeight: 120).accessibilityLabel(t("Laden…"))
                } else if model.rijen.isEmpty {
                    DagboekLeeg(titel: t("In deze periode vulde je niets in."))
                    Button(t("Open je Dagboek")) { naarVandaag() }.buttonStyle(DagboekStilleKnop())
                } else {
                    LazyVStack(spacing: 9) { ForEach(Array(model.rijen.enumerated()), id: \.offset) { _, rij in DagboekDagKaart(rij: rij) } }
                        .opacity(model.bezig ? 0.5 : 1)
                }
                if model.pagina > 0 || model.heeftVolgende { bladeren.padding(.top, 16) }
            }
            .padding(.horizontal, 16).padding(.top, 4).padding(.bottom, 40)
        }
        .pagina()
        .navigationDestination(for: DagboekDag.self) { DagboekScherm(datum: $0.iso) }
        // Ook na het aanpassen van een dag: het overzicht volgt.
        .onAppear { Task { await model.laad(model.pagina, sessie) } }
        .naVersturen(["daily_logs"]) { await model.laad(model.pagina, sessie) }
    }

    /// De kaart van vandaag staat onder dit overzicht, of wordt geopend.
    private func naarVandaag() { navigatie.paden[navigatie.tab] = NavigationPath([Route.checkIn]) }

    private var bladeren: some View {
        HStack(spacing: 8) {
            Button(t("Nieuwere dagen")) { Task { await model.laad(model.pagina - 1, sessie) } }.buttonStyle(DagboekStilleKnop(maat: 16)).disabled(model.bezig || model.pagina == 0).opacity(model.pagina == 0 ? 0.4 : 1)
            Button(t("Oudere dagen")) { Task { await model.laad(model.pagina + 1, sessie) } }.buttonStyle(DagboekStilleKnop(maat: 16)).disabled(model.bezig || !model.heeftVolgende).opacity(model.heeftVolgende ? 1 : 0.4)
        }
    }
}

/// Eén dag: wat ook op de kaart staat, en al de rest achter één tik. Alleen wat ingevuld is, komt in beeld. Een dag van
/// vroeger houdt zijn oude velden: het eten en de helderheid vraagt het Dagboek niet meer, maar ze blijven hier te lezen.
private struct DagboekDagKaart: View {
    let rij: JSON
    @State private var open = false

    private typealias Veld = (veld: String, naam: String)
    private static var kaart: [Veld] { [("energie", t("Gevoel")), ("slaap", t("Slaap")), ("stappen", t("Stappen")), ("gewicht", t("Gewicht"))] }
    private static var groepen: [(titel: String, velden: [Veld])] {
        [
            (t("Hoofd"), [("stemming", t("Stemming")), ("stress", t("Stress")), ("helderheid", t("Helder denken"))]),
            (t("Slaap"), [("slaapScore", t("Slaapscore")), ("inslapen", t("Inslapen")), ("doorslapen", t("Doorslapen")), ("wakker", t("Wakker worden"))]),
            (t("Lichaam"), [("water", t("Water")), ("honger", t("Honger")), ("spierherstel", t("Spierherstel")), ("toiletFreq", t("Naar het toilet")), ("bristol", t("Stoelgang")), ("morningWood", t("Ochtenderectie")), ("cyclus", t("Cyclus"))]),
            (t("Hartslag"), [("rhr", t("Hartslag in rust")), ("hrv", t("Hartslagvariatie"))]),
            (t("Training"), [("training", t("Getraind")), ("trainingDetails", t("Wat je deed"))]),
            (t("Eten"), [("ontbijt", t("Ontbijt")), ("lunch", t("Lunch")), ("diner", t("Diner")), ("tussendoor", t("Tussendoor"))]),
        ]
    }

    private var iso: String { rij["log_date"].tekst ?? "" }
    private func dag() -> [String: String] {
        var uit: [String: String] = [:]
        for (veld, waarde) in rij["data"].object ?? [:] where DagboekKaart.velden.contains(veld) { if let tekst = DagboekLees.tekst(waarde) { uit[veld] = tekst } }
        return uit
    }
    /// Het gevoel als woord, zoals op de kaart; al de rest met zijn eenheid.
    private static func toon(_ veld: String, _ waarde: String) -> String {
        if veld == "energie", let stand = DagboekStand.van(waarde), let naam = DagboekStand.alle.first(where: { $0.waarde == stand })?.naam { return naam }
        if veld == "helderheid" { return DagboekLees.getal(waarde).map { t("{n} op 10", ["n": Opmaak.getal($0)]) } ?? waarde }
        guard let soort = (DagboekVraag.vaste + DagboekVraag.extra).flatMap(\.velden).first(where: { $0.veld == veld }) else { return waarde }
        return DagboekToon.veld(soort, waarde)
    }

    var body: some View {
        let dag = self.dag()
        let boven = Self.kaart.filter { !DagboekLees.leeg(dag[$0.veld]) }
        let meer = Self.groepen.map { groep in (titel: groep.titel, velden: groep.velden.filter { !DagboekLees.leeg(dag[$0.veld]) }) }.filter { !$0.velden.isEmpty }
        VStack(alignment: .leading, spacing: 0) {
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 10) { titel; Spacer(minLength: 0); aanpassen }
                VStack(alignment: .leading, spacing: 0) { titel; aanpassen }
            }
            if boven.isEmpty && meer.isEmpty && DagboekLees.leeg(dag["notities"]) { Text(t("Hier vulde je niets in.")).font(.tekst(16)).foregroundStyle(DagboekStijl.dim).padding(.bottom, 4) }
            LazyVGrid(columns: [GridItem(.flexible(), spacing: 14, alignment: .topLeading), GridItem(.flexible(), alignment: .topLeading)], alignment: .leading, spacing: 10) {
                ForEach(boven, id: \.veld) { veld in
                    VStack(alignment: .leading, spacing: 1) {
                        Text(veld.naam).font(.tekst(14)).foregroundStyle(DagboekStijl.dim)
                        Text(Self.toon(veld.veld, dag[veld.veld] ?? "")).font(.tekst(17, .semibold)).foregroundStyle(Kleur.tekst)
                    }
                    .fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity, alignment: .leading).accessibilityElement(children: .combine)
                }
            }
            if let zin = dag["notities"], !DagboekLees.leeg(zin) {
                Text(zin).font(.tekst(16)).lineSpacing(3).foregroundStyle(DagboekStijl.rij).fixedSize(horizontal: false, vertical: true).padding(.top, boven.isEmpty ? 0 : 10).padding(.bottom, 2)
            }
            if !meer.isEmpty {
                Button { withAnimation(.easeOut(duration: 0.18)) { open.toggle() } } label: {
                    HStack(spacing: 7) {
                        Text(t("Meer van deze dag")).font(.tekst(16, .semibold))
                        Image(systemName: "chevron.down").font(.tekst(13, .semibold)).rotationEffect(.degrees(open ? 180 : 0)).accessibilityHidden(true)
                    }
                    .foregroundStyle(Kleur.accent).frame(minHeight: 44).contentShape(Rectangle())
                }
                .buttonStyle(.plain).accessibilityValue(open ? t("open") : "")
                if open { ForEach(meer, id: \.titel) { groep in groepVak(groep, dag) } }
            }
        }
        .padding(.horizontal, 16).padding(.top, 4).padding(.bottom, meer.isEmpty ? 14 : 4)
        .frame(maxWidth: .infinity, alignment: .leading).kaart()
    }

    private func groepVak(_ groep: (titel: String, velden: [Veld]), _ dag: [String: String]) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(groep.titel).font(.tekst(16, .semibold)).foregroundStyle(DagboekStijl.rij).padding(.top, 6).padding(.bottom, 2).accessibilityAddTraits(.isHeader)
            ForEach(groep.velden, id: \.veld) { veld in
                let waarde = Self.toon(veld.veld, dag[veld.veld] ?? "")
                ViewThatFits(in: .horizontal) {
                    HStack(alignment: .firstTextBaseline, spacing: 14) { Text(veld.naam).font(.tekst(14)).foregroundStyle(DagboekStijl.dim).fixedSize(); Spacer(minLength: 0); Text(waarde).font(.tekst(16)).foregroundStyle(DagboekStijl.rij).fixedSize() }
                    VStack(alignment: .leading, spacing: 1) { Text(veld.naam).font(.tekst(14)).foregroundStyle(DagboekStijl.dim); Text(waarde).font(.tekst(16)).foregroundStyle(DagboekStijl.rij).fixedSize(horizontal: false, vertical: true) }.frame(maxWidth: .infinity, alignment: .leading)
                }
                .padding(.vertical, 8).accessibilityElement(children: .combine)
            }
        }
        .padding(.bottom, 8)
    }

    private var titel: some View { Text(DagboekDatum.voluit(iso)).font(.tekst(17, .semibold)).foregroundStyle(Kleur.tekst).fixedSize(horizontal: false, vertical: true).accessibilityAddTraits(.isHeader) }
    private var aanpassen: some View {
        NavigationLink(value: DagboekDag(iso: iso)) {
            Text(t("Aanpassen")).font(.tekst(16, .semibold)).foregroundStyle(Kleur.accent).fixedSize().frame(minHeight: 44).contentShape(Rectangle())
        }
        .accessibilityLabel(t("{dag} aanpassen", ["dag": DagboekDatum.voluit(iso)]))
    }
}
