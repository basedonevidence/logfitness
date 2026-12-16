// "Mijn voeding-data" (alleen voor Kompas), zoals data-panel.js: de dagkiezer, het dagtotaal tegenover de doelen,
// de dag per maaltijd, het AI-advies op de voeding en de weg naar Jouw MDK'tje. Daaronder het venster waarin een
// Kompas-lid zijn voedingsdoelen zelf aanpast (kompas-targets-model.js).
import SwiftUI
import CryptoKit

struct VoedingDataPaneel: View {
    @EnvironmentObject private var sessie: Sessie
    @EnvironmentObject private var navigatie: Navigatie
    @ObservedObject var model: VoedingModel

    struct Advies: Codable, Equatable { var datum: String; var opvalt: [String]; var acties: [String]; var aanmoediging: String }
    private struct Bewaard: Codable { var advies: Advies?; var opnieuwDatum: String?; var opnieuwId: String? }

    @State private var dagen: [String] = []
    @State private var dag = Opmaak.iso(Date())
    @State private var data: VoedingDagVol?
    @State private var geladen = false
    @State private var fout: String?
    @State private var advies: Advies?
    @State private var adviesFout: String?
    @State private var aiUit = false
    @State private var denkt = false

    private var sleutel: String { "mdk2-kompas-section-\(sessie.tokens?.userId ?? "")-voeding" }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            VoedingVloei(spacing: 8) {
                Text("MIJN VOEDING-DATA").font(.tekst(12)).tracking(1.8).foregroundStyle(Kleur.dim).frame(minHeight: 30).padding(.trailing, 20)
                Button { Task { await vraagAdvies() } } label: {
                    HStack(spacing: 6) { if denkt { ProgressView().controlSize(.small).tint(Kleur.accent) }; Text(denkt ? "Even denken" : advies == nil ? "AI-advies" : "↻ AI-advies") }
                }
                .buttonStyle(VoedingPaneelKnop()).disabled(denkt)
                .accessibilityHint("Je voeding van de laatste 7 dagen tegenover je doelen.")
                Button("Jouw MDK’tje") { navigatie.open(.chat) }.buttonStyle(VoedingPaneelKnop())
            }
            if aiUit { kaart(geel: false) { KompasAiAan { Task { await vraagAdvies() } } } } else if advies != nil || adviesFout != nil { adviesKaart }
            HStack {
                Text("DAG").font(.tekst(12)).tracking(1.8).foregroundStyle(Kleur.dim)
                Spacer()
            }
            dagKiezer
            if let data { totaalKaart(data); maaltijdKaart(data) }
            else if let fout { leeg(fout) }
            else if !geladen { leeg("Laden…") }
        }
        .task(id: model.versie) { await laad() }
        .onAppear { leesBewaard() }
    }

    private func leeg(_ tekst: String) -> some View {
        Text(tekst).font(.tekst(13)).foregroundStyle(Kleur.dim).frame(maxWidth: .infinity, alignment: .leading).padding(.vertical, 10)
    }

    private func kaart<Inhoud: View>(geel: Bool = false, @ViewBuilder _ inhoud: () -> Inhoud) -> some View {
        VStack(alignment: .leading, spacing: 0) { inhoud() }
            .padding(.horizontal, 18).padding(.vertical, 16).frame(maxWidth: .infinity, alignment: .leading)
            .background(Kleur.kaart).clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(geel ? Kleur.accent : Kleur.lijn, lineWidth: 1))
    }

    // MARK: dag

    private var dagKiezer: some View {
        Menu {
            ForEach(dagen, id: \.self) { waarde in Button(VoedingTekst.ddmm(waarde)) { Task { await kies(waarde) } } }
        } label: {
            HStack {
                Text(dagen.isEmpty ? "geen data" : VoedingTekst.ddmm(dag)).font(.tekst(16)).foregroundStyle(Kleur.tekst)
                Spacer()
                Image(systemName: "chevron.up.chevron.down").font(.system(size: 12)).foregroundStyle(Kleur.dim)
            }
            .padding(.horizontal, 12).frame(minHeight: 44)
            .background(Kleur.veld).clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(Kleur.lijn, lineWidth: 1))
        }
        .disabled(dagen.isEmpty).accessibilityLabel("Kies een dag").accessibilityValue(dagen.isEmpty ? "geen data" : VoedingTekst.ddmm(dag))
    }

    private func laad() async {
        guard let wie = sessie.tokens?.userId else { return }
        let eind = Opmaak.iso(Date())
        let begin = Opmaak.iso(Calendar(identifier: .gregorian).date(byAdding: .day, value: -29, to: Date()) ?? Date())
        do {
            let rijen = try await Rest(sessie: sessie).lees("nutrition_logs", ["select": "log_date", "user_id": "eq.\(wie)", "and": "(log_date.gte.\(begin),log_date.lte.\(eind))", "order": "log_date.desc", "limit": "1000"])
            var gezien = Set<String>()
            dagen = rijen.compactMap { $0["log_date"].tekst }.filter { gezien.insert($0).inserted }.sorted(by: >).prefix(30).map { $0 }
            if !dagen.contains(dag) || !geladen { dag = dagen.first ?? eind }
            await kies(dag)
        } catch { if data == nil { fout = "Je data laden lukt even niet. Probeer straks opnieuw." } }
        geladen = true
    }

    private func kies(_ waarde: String) async {
        do {
            let nieuw: VoedingDagVol = try await API(sessie: sessie).get("log/voeding-dag", ["datum": waarde])
            dag = waarde; data = nieuw; fout = nil
        } catch { fout = "Die dag laden lukt even niet. Probeer straks opnieuw." }
    }

    // MARK: dagtotaal en per maaltijd

    private func totaalKaart(_ data: VoedingDagVol) -> some View {
        let t = data.totaal, d = data.doelen
        let rijen: [(String, Double, String, Double?)] = [("Kcal", t?.kcal ?? 0, "", d?.kcal), ("Eiwit", t?.eiwit ?? 0, " g", d?.eiwit), ("Koolhydraten", t?.kh ?? 0, " g", d?.kh),
                                                          ("Vet", t?.vet ?? 0, " g", d?.vet), ("Vezels", t?.vezels ?? 0, " g", d?.vezels)]
        return kaart {
            Text("Dagtotaal versus je targets").font(.tekst(12)).foregroundStyle(Kleur.dim).padding(.bottom, 10)
            ForEach(Array(rijen.enumerated()), id: \.offset) { plek, r in
                if plek > 0 { Rectangle().fill(Kleur.lijn).frame(height: 1) }
                HStack(spacing: 8) {
                    Text(r.0).font(.tekst(14)).foregroundStyle(Kleur.dim)
                    Spacer(minLength: 8)
                    Text("\(VoedingTekst.js(r.1))\(r.2)" + (r.3.map { " / \(VoedingTekst.js($0))\(r.2)" } ?? "")).font(.tekst(14, .medium)).foregroundStyle(Kleur.tekst).lineLimit(1).minimumScaleFactor(0.7)
                    if let doel = r.3, doel != 0 { merk(r.1, doel) }
                }
                .padding(.vertical, 6).accessibilityElement(children: .combine)
            }
        }
    }

    /// Binnen 10% van het doel groen, binnen 25% oranje, daarbuiten rood.
    private func merk(_ waarde: Double, _ doel: Double) -> some View {
        let deel = abs(waarde - doel) / abs(doel), verschil = Int((waarde - doel).rounded())
        let kleur = deel <= 0.10 ? VoedingKleur.groen : deel <= 0.25 ? VoedingKleur.oranje : Kleur.fout
        return Text("\(verschil >= 0 ? "+" : "")\(verschil)").font(.tekst(12, .semibold)).foregroundStyle(kleur)
            .padding(.horizontal, 8).padding(.vertical, 2).frame(minWidth: 44)
            .background(kleur.opacity(0.15)).clipShape(RoundedRectangle(cornerRadius: 6))
    }

    private func maaltijdKaart(_ data: VoedingDagVol) -> some View {
        struct Regel { let naam: String; let kcal: Int }
        let labels = ["ontbijt": "Ontbijt", "lunch": "Lunch", "diner": "Diner", "snack": "Snack"]
        var groepen: [String: [Regel]] = [:]
        for rij in data.rijen {
            let maaltijd = labels[rij["data"]["maaltijd"].tekst ?? ""] != nil ? rij["data"]["maaltijd"].tekst! : "snack"
            for item in rij["data"]["items"].lijst {
                let gram = item["grams"].getal.flatMap { $0 != 0 ? " (\(VoedingTekst.js($0))g)" : nil } ?? ""
                groepen[maaltijd, default: []].append(Regel(naam: (item["name"].tekst ?? "item") + gram, kcal: Int((item["kcal"].getal ?? 0).rounded())))
            }
        }
        let volgorde = ["ontbijt", "lunch", "diner", "snack"].filter { !(groepen[$0] ?? []).isEmpty }
        return kaart {
            if volgorde.isEmpty { leeg("Nog niets gelogd voor deze dag.") }
            else {
                Text("Per maaltijd").font(.tekst(12)).foregroundStyle(Kleur.dim).padding(.bottom, 4)
                ForEach(volgorde, id: \.self) { sleutel in
                    let regels = groepen[sleutel] ?? []
                    HStack(alignment: .firstTextBaseline) {
                        Text(labels[sleutel] ?? sleutel).font(.tekst(13, .semibold)).foregroundStyle(Kleur.accent)
                        Spacer()
                        Text("\(regels.reduce(0) { $0 + $1.kcal }) kcal").font(.tekst(12, .medium)).foregroundStyle(Kleur.dim)
                    }
                    .padding(.top, 8).padding(.bottom, 4)
                    ForEach(Array(regels.enumerated()), id: \.offset) { plek, regel in
                        if plek > 0 { Rectangle().fill(Kleur.lijn).frame(height: 1) }
                        HStack(alignment: .firstTextBaseline, spacing: 12) {
                            Text(regel.naam).font(.tekst(14)).foregroundStyle(Kleur.dim).frame(maxWidth: .infinity, alignment: .leading)
                            Text("\(regel.kcal) kcal").font(.tekst(14, .medium)).foregroundStyle(Kleur.tekst).fixedSize()
                        }
                        .padding(.vertical, 6).accessibilityElement(children: .combine)
                    }
                }
            }
        }
    }

    // MARK: AI-advies

    private var adviesKaart: some View {
        kaart(geel: advies != nil) {
            if let advies {
                HStack(alignment: .top) {
                    Text("AI-advies van \(VoedingTekst.ddmm(advies.datum)) op basis van je eigen logs").font(.tekst(12)).foregroundStyle(Kleur.dim).frame(maxWidth: .infinity, alignment: .leading)
                    Button { self.advies = nil; adviesFout = nil; bewaar { $0.advies = nil } } label: {
                        Image(systemName: "xmark").font(.system(size: 14)).foregroundStyle(Kleur.dim).frame(width: 44, height: 44).contentShape(Rectangle())
                    }
                    .buttonStyle(.plain).accessibilityLabel("Advies verwijderen").padding(.top, -12).padding(.trailing, -12)
                }
                if advies.opvalt.isEmpty && advies.acties.isEmpty && advies.aanmoediging.isEmpty {
                    leeg("Nog te weinig data voor een advies. Log een paar dagen en probeer opnieuw.")
                } else {
                    if !advies.opvalt.isEmpty { adviesLijst("Wat opvalt", advies.opvalt) }
                    if !advies.acties.isEmpty { adviesLijst("Wat je kan doen", advies.acties) }
                    if !advies.aanmoediging.isEmpty { Text(advies.aanmoediging).font(.tekst(14)).italic().foregroundStyle(Kleur.tekst).lineSpacing(4).padding(.top, 12) }
                }
            } else if let adviesFout { leeg(adviesFout) }
        }
    }

    private func adviesLijst(_ titel: String, _ punten: [String]) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(titel.uppercased()).font(.tekst(11, .semibold)).tracking(1.5).foregroundStyle(Kleur.accent).padding(.top, 12).padding(.bottom, 2)
            ForEach(Array(punten.enumerated()), id: \.offset) { _, punt in
                HStack(alignment: .firstTextBaseline, spacing: 8) {
                    Text("•").foregroundStyle(Kleur.tekst)
                    Text(punt).font(.tekst(14)).foregroundStyle(Kleur.tekst).lineSpacing(4).frame(maxWidth: .infinity, alignment: .leading)
                }
            }
        }
    }

    private func leesBewaard() {
        guard let data = UserDefaults.standard.data(forKey: sleutel), let bewaard = try? JSONDecoder().decode(Bewaard.self, from: data) else { return }
        advies = bewaard.advies
    }

    private func bewaar(_ wijzig: (inout Bewaard) -> Void) {
        var bewaard = UserDefaults.standard.data(forKey: sleutel).flatMap { try? JSONDecoder().decode(Bewaard.self, from: $0) } ?? Bewaard()
        wijzig(&bewaard)
        if let data = try? JSONEncoder().encode(bewaard) { UserDefaults.standard.set(data, forKey: sleutel) }
    }

    /// Eén advies per onderdeel per dag: dezelfde dag geeft dezelfde aanvraagcode, dus een tweede tik kost geen nieuwe AI-aanvraag.
    private static func aanvraagId(_ wie: String, _ datum: String) -> String {
        var bytes = Array(SHA256.hash(data: Data("kompas-section:\(wie):voeding:\(datum)".utf8)))
        bytes[6] = (bytes[6] & 0x0f) | 0x50; bytes[8] = (bytes[8] & 0x3f) | 0x80
        let hex = bytes.prefix(16).map { String(format: "%02x", $0) }.joined()
        func deel(_ van: Int, _ tot: Int) -> Substring { hex[hex.index(hex.startIndex, offsetBy: van)..<hex.index(hex.startIndex, offsetBy: tot)] }
        return "\(deel(0, 8))-\(deel(8, 12))-\(deel(12, 16))-\(deel(16, 20))-\(deel(20, 32))"
    }

    private func vraagAdvies() async {
        guard !denkt, let wie = sessie.tokens?.userId else { return }
        denkt = true; adviesFout = nil; aiUit = false
        defer { denkt = false }
        let datum = Opmaak.iso(Date())
        let bewaard = UserDefaults.standard.data(forKey: sleutel).flatMap { try? JSONDecoder().decode(Bewaard.self, from: $0) }
        let id = bewaard?.opnieuwDatum == datum ? (bewaard?.opnieuwId ?? Self.aanvraagId(wie, datum)) : Self.aanvraagId(wie, datum)
        do {
            let uit: JSON = try await API(sessie: sessie).post("ai/kompas-section", ["request_id": .tekst(id), "section": "voeding"], wacht: 60)
            func lijst(_ waarde: JSON) -> [String] { waarde.lijst.compactMap { $0.tekst?.trimmingCharacters(in: .whitespacesAndNewlines) }.filter { !$0.isEmpty }.prefix(4).map { $0 } }
            let nieuw = Advies(datum: datum, opvalt: lijst(uit["opvalt"]), acties: lijst(uit["acties"]), aanmoediging: (uit["aanmoediging"].tekst ?? "").trimmingCharacters(in: .whitespacesAndNewlines))
            advies = nieuw
            bewaar { $0.advies = nieuw }
        } catch let f where KompasAiAan.geweigerd(f) {
            aiUit = true
        } catch {
            // Een mislukte aanvraag heeft voor de nieuwe poging een verse code nodig; die blijft de rest van de dag dezelfde.
            let f = error as? AppFout
            if f?.code == "AI_RESTART" || (f?.status ?? 0) >= 500 { bewaar { $0.opnieuwDatum = datum; $0.opnieuwId = UUID().uuidString.lowercased() } }
            advies = nil
            adviesFout = error.localizedDescription.isEmpty ? "Advies lukt even niet, probeer straks opnieuw." : error.localizedDescription
        }
    }
}

// MARK: voedingsdoelen aanpassen (Kompas)

struct VoedingDoelenBlad: View {
    @EnvironmentObject private var sessie: Sessie
    @Environment(\.dismiss) private var sluit
    @ObservedObject var model: VoedingModel

    struct Veld { let sleutel: String; let label: String; let hoogste: Double; let heel: Bool; let alias: String? }
    static let velden = [
        Veld(sleutel: "target_kcal", label: "Energie (kcal per dag)", hoogste: 15000, heel: true, alias: nil),
        Veld(sleutel: "target_eiwit_g", label: "Eiwit (g per dag)", hoogste: 1500, heel: false, alias: "target_eiwit"),
        Veld(sleutel: "target_kh_g", label: "Koolhydraten (g per dag)", hoogste: 3000, heel: false, alias: "target_kh"),
        Veld(sleutel: "target_vet_g", label: "Vet (g per dag)", hoogste: 1000, heel: false, alias: "target_vet"),
        Veld(sleutel: "target_vezels_g", label: "Vezels (g per dag)", hoogste: 300, heel: false, alias: "target_vezels"),
    ]

    @State private var invoer: [String: String] = [:]
    @State private var bezig = false
    @State private var status: VoedingMelding?

    var body: some View {
        VoedingBlad(kicker: "Kompas", sluit: { sluit() }) {
            Text("VOEDINGSDOELEN AANPASSEN").font(.kop(28)).foregroundStyle(Kleur.tekst).accessibilityAddTraits(.isHeader)
            LazyVGrid(columns: [GridItem(.flexible(), spacing: 12), GridItem(.flexible())], alignment: .leading, spacing: 12) {
                ForEach(Self.velden, id: \.sleutel) { veld in
                    VStack(alignment: .leading, spacing: 6) {
                        Text(veld.label).font(.tekst(12)).foregroundStyle(Kleur.dim).lineLimit(2).frame(minHeight: 30, alignment: .bottomLeading)
                        TextField("Geen doel", text: Binding(get: { invoer[veld.sleutel] ?? "" }, set: { invoer[veld.sleutel] = $0 }))
                            .keyboardType(veld.heel ? .numberPad : .decimalPad).voedingVeld().accessibilityLabel(veld.label)
                    }
                }
            }
            VoedingStil(tekst: "Leeg laten betekent geen doel voor dat onderdeel. Je coach ziet elke nieuwe versie; fase, focus en afspraken blijven bij je coach.")
            Button("Doelen opslaan") { Task { await bewaar() } }.buttonStyle(HoofdKnop()).disabled(bezig)
            VoedingMeldingRegel(tekst: status?.tekst, soort: status?.soort ?? .info)
        }
        .presentationDragIndicator(.visible).presentationBackground(Kleur.kaart)
        .onAppear {
            let data = model.doelenRij?["data"] ?? .null
            for veld in Self.velden {
                let waarde = !data[veld.sleutel].isNull && data[veld.sleutel].tekst != "" ? data[veld.sleutel] : veld.alias.map { data[$0] } ?? .null
                invoer[veld.sleutel] = waarde.getal.map { Getal.veld($0) } ?? ""
            }
        }
    }

    /// Een nieuwe versie van de doelenrij: de velden van de coach gaan ongewijzigd mee, de databank bewaakt dat.
    private func nieuweData() throws -> JSON {
        var data = model.doelenRij?["data"] ?? [:]
        if data.object == nil { data = [:] }
        data.wis("authored_by")
        var ietsIngevuld = false
        for veld in Self.velden {
            let rauw = (invoer[veld.sleutel] ?? "").trimmingCharacters(in: .whitespaces)
            var waarde: JSON = .null
            if !rauw.isEmpty {
                guard let n = Getal.lees(rauw), n >= 0, n <= veld.hoogste, !veld.heel || n == n.rounded() else {
                    throw AppFout("\(veld.label): kies een getal tussen 0 en \(Int(veld.hoogste))\(veld.heel ? " zonder decimalen" : "").")
                }
                waarde = .getal(Portie.rond1(n)); ietsIngevuld = true
            }
            data[veld.sleutel] = waarde
            if let alias = veld.alias, data.heeft(alias) { data[alias] = waarde }
        }
        guard ietsIngevuld else { throw AppFout("Vul minstens één voedingsdoel in.") }
        return data
    }

    private func bewaar() async {
        guard !bezig, let wie = sessie.tokens?.userId else { return }
        let data: JSON
        do { data = try nieuweData() } catch { status = .init(tekst: error.localizedDescription, soort: .fout); return }
        bezig = true; status = .init(tekst: "Doelen opslaan…", soort: .info)
        defer { bezig = false }
        do {
            _ = try await Rest(sessie: sessie).voegToe("targets", ["user_id": .tekst(wie), "valid_from": .tekst(Opmaak.iso(Date())), "data": data])
            await model.laadDoelen(sessie)
            await model.laad(sessie)
            model.meld("Doelen opgeslagen. Je coach ziet de nieuwe versie ook.", .ok)
            sluit()
        } catch {
            let f = error as? AppFout
            status = .init(tekst: f?.status == nil || f?.status == 401 || f?.status == 403 ? error.localizedDescription : "Doelen opslaan is mislukt. Probeer opnieuw.", soort: .fout)
        }
    }
}
