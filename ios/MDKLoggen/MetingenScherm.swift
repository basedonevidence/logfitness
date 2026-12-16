// Metingen, 1 op 1 zoals app/metingen.html: gewicht en de Tanita-scan per dag, en de laatste tien metingen met
// het verschil tegenover de vorige. Eén meting per dag in `body_metrics`; opnieuw opslaan overschrijft ze.
// Velden in de rij die de app niet kent, blijven staan.
import SwiftUI

@MainActor
final class MetingenModel: ObservableObject {
    struct Veld { let id: String; let sleutel: String; let min: Double; let max: Double; let label: String }
    /// VELDEN in pagina-metingen.js: dezelfde sleutels en grenzen.
    static let velden: [Veld] = [
        .init(id: "gewicht", sleutel: "weight", min: 30, max: 200, label: "Gewicht"),
        .init(id: "vet", sleutel: "fat_pct", min: 3, max: 60, label: "Vet %"),
        .init(id: "spier", sleutel: "muscle", min: 20, max: 100, label: "Spiermassa"),
        .init(id: "water", sleutel: "water_pct", min: 30, max: 75, label: "Lichaamswater"),
        .init(id: "visceraal", sleutel: "visceral", min: 1, max: 30, label: "Visceraal vet"),
        .init(id: "bmr", sleutel: "bmr", min: 500, max: 5000, label: "BMR"),
        .init(id: "metleeftijd", sleutel: "metabolic_age", min: 10, max: 100, label: "Metabolische leeftijd"),
        .init(id: "botmassa", sleutel: "bone_mass", min: 1.5, max: 5, label: "Botmassa"),
    ]
    /// Oudere rijen kunnen de veldnamen van de weeklog dragen: beide vormen lezen.
    private static let oudeNamen: [String: [String]] = ["weight": ["tanitaGewicht", "gewicht"], "fat_pct": ["tanitaVet"], "muscle": ["tanitaSpier"], "water_pct": ["tanitaWater"], "visceral": ["tanitaVisceraal"]]

    @Published var datum = DagboekDatum.vandaag
    @Published var waarden: [String: String] = [:]
    @Published var extraOpen = false
    @Published var rijen: [JSON]?
    @Published var geladen = false
    @Published var bezig = false
    @Published var melding: DagboekMeldingTekst?
    /// Zonder verbinding: van wanneer de lijst is (kopie op het toestel). Nil = vers van de server.
    @Published var standVan: Date?
    private var wie: String?

    /// De lijst zoals de klant ze ziet (metWachtende in metingen-offline-model.js): de rijen van de server met de
    /// metingen die nog op verbinding wachten eroverheen. Een wachtende meting vervangt de rij van haar dag. Nieuwste eerst.
    var alleRijen: [JSON]? {
        let wacht = Wachtrij.gedeeld.wachtend("body_metrics").filter { !$0.dag.isEmpty && $0.rij["data"].object != nil }
        guard rijen != nil || !wacht.isEmpty else { return nil }
        var perDag: [String: JSON] = [:]
        for rij in rijen ?? [] { let dag = rij["log_date"].tekst ?? ""; if perDag[dag] == nil { perDag[dag] = rij } }
        for item in wacht { perDag[item.dag] = ["log_date": .tekst(item.dag), "data": item.rij["data"], "wacht": true] }
        return perDag.values.sorted { ($0["log_date"].tekst ?? "") > ($1["log_date"].tekst ?? "") }
    }

    private func sleutel(_ dag: String) -> String { "mdk2:metingen:concept:\(wie ?? ""):\(dag)" }

    static func lees(_ data: JSON, _ sleutel: String) -> Double? {
        for naam in [sleutel] + (oudeNamen[sleutel] ?? []) { if let n = data[naam].getal, n.isFinite { return n } }
        return nil
    }

    func laad(_ sessie: Sessie) async {
        guard let wie = sessie.tokens?.userId else { return }
        self.wie = wie
        await haalRijen(sessie)
        // Tikte de klant al iets in terwijl de lijst laadde, dan blijft dat staan.
        if !waarden.values.contains(where: { !$0.isEmpty }) { vulVoorDatum() }
        geladen = true
    }

    private func haalRijen(_ sessie: Sessie) async {
        guard let wie else { return }
        // Zonder verbinding: de laatst geladen lijst (WachtrijKopie).
        if let uit = try? await WachtrijKopie.metKopie("metingen", voor: wie, { () async throws -> [JSON] in
            try await Rest(sessie: sessie).lees("body_metrics", ["select": "id,log_date,data", "user_id": "eq.\(wie)", "order": "log_date.desc,id.desc", "limit": "1000"])
        }) { rijen = uit.waarde; standVan = uit.standVan } else { rijen = nil; standVan = nil }
    }

    /// De wachtrij verstuurde een meting: de lijst opnieuw lezen.
    func herlaad(_ sessie: Sessie) async { await haalRijen(sessie) }

    func kies(_ dag: String) {
        guard dag != datum else { return }
        datum = dag
        vulVoorDatum()
    }

    /// De server is de bron; een concept is het vangnet.
    func vulVoorDatum() {
        melding = nil
        if let data = alleRijen?.first(where: { $0["log_date"].tekst == datum })?["data"], data.object != nil {
            var nieuw: [String: String] = [:]
            for veld in Self.velden { if let n = Self.lees(data, veld.sleutel) { nieuw[veld.id] = DagboekGetal.kort(n) } }
            waarden = nieuw
            extraOpen = ["bmr", "metleeftijd", "botmassa"].contains { nieuw[$0] != nil }
            melding = .init(tekst: "Er staat al een meting voor deze datum. Opslaan overschrijft ze.", soort: .info)
        } else {
            waarden = DagboekConcept.lees(sleutel(datum)) ?? [:]
        }
    }

    func houdConceptBij() {
        guard geladen, wie != nil else { return }
        if waarden.values.contains(where: { !$0.isEmpty }) { DagboekConcept.bewaar(sleutel(datum), waarden) } else { DagboekConcept.wis(sleutel(datum)) }
    }

    func bewaar(_ sessie: Sessie) async {
        guard let wie = sessie.tokens?.userId, !bezig else { return }
        melding = nil
        let dag = datum
        func fout(_ tekst: String) { melding = .init(tekst: tekst, soort: .fout) }
        guard !dag.isEmpty else { return fout("Kies eerst de datum van je meting.") }
        guard dag <= DagboekDatum.vandaag else { return fout("Een meting in de toekomst kan niet.") }

        // Vertrekken van de rij zoals ze er staat: velden die de app niet kent, blijven bewaard.
        var data = alleRijen?.first(where: { $0["log_date"].tekst == dag })?["data"] ?? .object([:])
        if data.object == nil { data = .object([:]) }
        data["type"] = "tanita"; data["datum"] = .tekst(dag)
        for veld in Self.velden {
            let tekst = (waarden[veld.id] ?? "").trimmingCharacters(in: .whitespaces)
            if tekst.isEmpty { data.wis(veld.sleutel); continue }
            guard let n = Getal.lees(tekst) else { return fout("\(veld.label): dat is geen geldig getal.") }
            guard n >= veld.min, n <= veld.max else { return fout("\(veld.label): waarde buiten bereik (\(DagboekGetal.kort(veld.min))–\(DagboekGetal.kort(veld.max))).") }
            data[veld.sleutel] = .getal(n)
        }
        guard !data["weight"].isNull else { return fout("Vul minstens je gewicht in.") }

        bezig = true
        defer { bezig = false }
        do {
            let uitkomst = try await API(sessie: sessie).bewaarOfWacht(tabel: "body_metrics", rij: ["user_id": .tekst(wie), "log_date": .tekst(dag), "data": data])
            DagboekConcept.wis(sleutel(dag))
            if uitkomst.wacht {
                // Geen verbinding: geen fout. De meting staat in de wachtrij en ligt gedempt over de lijst.
                melding = .init(tekst: Wachtrij.wachtTekst("body_metrics"), soort: .info)
                return
            }
            await haalRijen(sessie)
            melding = .init(tekst: "Meting van \(DagboekDatum.metDag(dag)) opgeslagen.", soort: .ok)
        } catch let f as AppFout where f.status == 400 || f.code == "VALIDATION" {
            fout(f.tekst) // de server zegt welk veld niet klopt
        } catch {
            fout("Opslaan is niet gelukt. Controleer je verbinding en probeer opnieuw.")
        }
    }
}

struct MetingenScherm: View {
    @EnvironmentObject private var sessie: Sessie
    @StateObject private var model = MetingenModel()
    /// Een wachtende meting ligt over de lijst: het scherm volgt de wachtrij.
    @ObservedObject private var wachtrij = Wachtrij.gedeeld

    private func veld(_ id: String) -> Binding<String> { Binding(get: { model.waarden[id] ?? "" }, set: { model.waarden[id] = $0 }) }

    var body: some View {
        ScrollViewReader { rol in
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    VStack(alignment: .leading, spacing: 0) {
                        AansluitenStand(standVan: model.standVan).padding(.bottom, 8)
                        PaginaKop(titel: "Metingen")
                        Text("Gewicht en Tanita-scan. Eén meting per dag: opnieuw opslaan overschrijft.")
                            .font(.tekst(13)).lineSpacing(6).foregroundStyle(Kleur.dim).padding(.top, 12)
                    }
                    formulier.id("formulier")
                    lijst
                }
                .padding(.horizontal, 20).padding(.top, 8).padding(.bottom, 40)
            }
            .scrollDismissesKeyboard(.interactively)
            .onChange(of: model.datum) { _, _ in withAnimation { rol.scrollTo("formulier", anchor: .top) } }
        }
        .pagina()
        .task { await model.laad(sessie) }
        .naVersturen(["body_metrics"]) { await model.herlaad(sessie) }
        .onChange(of: model.waarden) { _, _ in model.houdConceptBij() }
    }

    private var formulier: some View {
        VStack(alignment: .leading, spacing: 0) {
            DagboekDatumVeld(label: "Datum van de meting", iso: Binding(get: { model.datum }, set: { model.kies($0) }), totVandaag: true).padding(.top, -14)
            DagboekTekstVeld(label: "Gewicht (kg)", voorbeeld: "76,5", tekst: veld("gewicht"), toetsen: .decimalPad)

            Text("TANITA-SCAN").font(.kop(20)).tracking(1.6).foregroundStyle(Kleur.accent).padding(.top, 22).accessibilityAddTraits(.isHeader)
            Text("Enkel gewicht is ook goed: vul in wat je weegschaal toont.").font(.tekst(13)).foregroundStyle(DagboekStijl.dimmer)
                .fixedSize(horizontal: false, vertical: true).padding(.top, 2)

            HStack(alignment: .bottom, spacing: 12) {
                DagboekTekstVeld(label: "Vet (%)", voorbeeld: "15,2", tekst: veld("vet"), toetsen: .decimalPad)
                DagboekTekstVeld(label: "Spiermassa (kg)", voorbeeld: "62,1", tekst: veld("spier"), toetsen: .decimalPad)
            }
            HStack(alignment: .bottom, spacing: 12) {
                DagboekTekstVeld(label: "Lichaamswater (%)", voorbeeld: "58", tekst: veld("water"), toetsen: .decimalPad)
                DagboekTekstVeld(label: "Visceraal vet", voorbeeld: "5", tekst: veld("visceraal"), toetsen: .decimalPad)
            }

            Button { withAnimation(.easeOut(duration: 0.18)) { model.extraOpen.toggle() } } label: {
                (Text(model.extraOpen ? "− " : "+ ").foregroundColor(Kleur.accent) + Text("Extra Tanita-velden (BMR, metabolische leeftijd, botmassa)").foregroundColor(Kleur.dim))
                    .font(.tekst(14)).multilineTextAlignment(.leading).frame(maxWidth: .infinity, minHeight: 44, alignment: .leading).contentShape(Rectangle())
            }
            .buttonStyle(.plain).padding(.top, 14)
            .accessibilityLabel("Extra Tanita-velden (BMR, metabolische leeftijd, botmassa)").accessibilityValue(model.extraOpen ? "open" : "dicht")
            if model.extraOpen {
                HStack(alignment: .bottom, spacing: 12) {
                    DagboekTekstVeld(label: "BMR (kcal)", voorbeeld: "1800", tekst: veld("bmr"), toetsen: .numberPad)
                    DagboekTekstVeld(label: "Metabolische leeftijd", voorbeeld: "28", tekst: veld("metleeftijd"), toetsen: .numberPad)
                }
                DagboekTekstVeld(label: "Botmassa (kg)", voorbeeld: "3,1", tekst: veld("botmassa"), toetsen: .decimalPad)
            }

            Button(model.bezig ? "Bezig..." : "Meting opslaan") { Task { await model.bewaar(sessie) } }
                .buttonStyle(HoofdKnop()).disabled(model.bezig).padding(.top, 18)
            DagboekMelding(melding: model.melding)
        }
        .padding(20).frame(maxWidth: .infinity, alignment: .leading)
        .background(Kleur.kaart).clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(Kleur.lijn, lineWidth: 1))
    }

    private struct Regel { let datum: String; let gewicht, vet, spier, water, visc: Double?; var wacht = false }

    private var lijst: some View {
        // Elf rijen: de tiende heeft zijn voorganger nodig voor het verschil.
        let alle = model.alleRijen
        let regels = (alle ?? []).prefix(11).map { rij -> Regel in
            let d = rij["data"]
            return Regel(datum: rij["log_date"].tekst ?? "", gewicht: MetingenModel.lees(d, "weight"), vet: MetingenModel.lees(d, "fat_pct"),
                         spier: MetingenModel.lees(d, "muscle"), water: MetingenModel.lees(d, "water_pct"), visc: MetingenModel.lees(d, "visceral"),
                         wacht: rij["wacht"].bool == true)
        }
        return VStack(alignment: .leading, spacing: 0) {
            DagboekTussenkop(tekst: "Laatste metingen")
            Text("Verschil telkens t.o.v. je vorige meting.").font(.tekst(14.5)).foregroundStyle(Kleur.dim).padding(.top, 4).padding(.bottom, 10)
            if alle == nil {
                Text(model.geladen ? "Kon je metingen niet laden. Open de pagina opnieuw om het nog eens te proberen." : "Laden…").font(.tekst(14.5)).foregroundStyle(Kleur.dim)
            } else if regels.isEmpty {
                Text("Nog geen metingen. Log je eerste meting hierboven.").font(.tekst(14.5)).foregroundStyle(Kleur.dim)
            } else {
                ForEach(Array(regels.prefix(10).enumerated()), id: \.offset) { i, r in
                    let vorig = i + 1 < regels.count ? regels[i + 1] : nil
                    Button { model.kies(r.datum) } label: { rij(r, vorig) }
                        .buttonStyle(.plain)
                        .accessibilityHint("Zet deze meting in het formulier om ze aan te passen")
                    if i < min(regels.count, 10) - 1 { Rectangle().fill(Color(hex: 0x222222)).frame(height: 1) }
                }
            }
        }
        .padding(20).frame(maxWidth: .infinity, alignment: .leading)
        .background(Kleur.kaart).clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(Kleur.lijn, lineWidth: 1))
    }

    private func verschil(_ nu: Double?, _ vorig: Double?, _ eenheid: String) -> String? {
        guard let nu, let vorig else { return nil }
        let d = ((nu - vorig) * 10).rounded() / 10
        return "\(d > 0 ? "+" : "")\(DagboekGetal.kort(d))\(eenheid)"
    }

    @ViewBuilder private func badge(_ tekst: String?) -> some View {
        if let tekst {
            Text(tekst).font(.tekst(11.5, .medium)).foregroundStyle(Kleur.dim).lineLimit(1).fixedSize()
                .padding(.horizontal, 7).padding(.vertical, 1).overlay(Capsule().stroke(Color(hex: 0x2a2a2a), lineWidth: 1))
        }
    }

    private func rij(_ r: Regel, _ vorig: Regel?) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 12) {
            VStack(alignment: .leading, spacing: 4) {
                Text(DagboekDatum.metDag(r.datum)).font(.tekst(13)).foregroundStyle(Kleur.dim)
                if r.vet != nil || r.spier != nil || r.water != nil || r.visc != nil {
                    DagboekVloei {
                        if let vet = r.vet { deel("Vet \(DagboekGetal.kort(vet))%"); badge(verschil(vet, vorig?.vet, "%")) }
                        if let spier = r.spier { deel("\(r.vet != nil ? "· " : "")Spier \(DagboekGetal.kort(spier)) kg"); badge(verschil(spier, vorig?.spier, " kg")) }
                        if let water = r.water { deel("\(r.vet != nil || r.spier != nil ? "· " : "")Water \(DagboekGetal.kort(water))%") }
                        if let visc = r.visc { deel("\(r.vet != nil || r.spier != nil || r.water != nil ? "· " : "")Visceraal \(DagboekGetal.kort(visc))") }
                    }
                }
            }
            Spacer(minLength: 8)
            HStack(spacing: 6) {
                Text(r.gewicht.map { "\(DagboekGetal.kort($0)) kg" } ?? "–").font(.tekst(17, .bold)).foregroundStyle(Kleur.tekst).fixedSize()
                badge(verschil(r.gewicht, vorig?.gewicht, " kg"))
            }
        }
        .padding(.vertical, 12).frame(minHeight: 44).contentShape(Rectangle())
        .opacity(r.wacht ? 0.72 : 1) // `.meting-rij--wacht`
        .accessibilityElement(children: .combine)
    }

    private func deel(_ tekst: String) -> some View { Text(tekst).font(.tekst(13)).foregroundStyle(Kleur.dim).fixedSize() }
}
