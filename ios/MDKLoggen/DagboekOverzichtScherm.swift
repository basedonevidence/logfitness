// Het dagboek: de eerdere check-ins, nieuwste dagen eerst, zoals app/dagboek.html (journal.js): een periode kiezen,
// per dag een kort overzicht en de volledige check-in om uit te klappen, 50 dagen per pagina.
import SwiftUI

/// Een dag waarvan de check-in geopend wordt vanuit het overzicht.
struct DagboekDag: Hashable { let iso: String }

@MainActor
final class DagboekOverzichtModel: ObservableObject {
    @Published var van: String
    @Published var tot: String
    @Published var toegepast: (van: String, tot: String)
    @Published var rijen: [JSON] = []
    @Published var pagina = 0
    @Published var heeftVolgende = false
    @Published var bezig = true
    @Published var fout: String?
    private var beurt = 0
    static let perPagina = 50

    init() {
        let einde = DagboekDatum.vandaag, begin = DagboekDatum.plus(einde, dagen: -29)
        van = begin; tot = einde; toegepast = (begin, einde)
    }

    func toon(_ sessie: Sessie) async {
        guard !van.isEmpty, !tot.isEmpty, van <= tot else {
            rijen = []; heeftVolgende = false
            fout = "Kies een geldige periode. De einddatum moet op of na de begindatum liggen."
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
            heeftVolgende = false; rijen = []; fout = error.localizedDescription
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
                DagboekKop(boven: "Eerdere check-ins", titel: "Jouw dagboek.", onder: "Nieuwste dagen eerst.")

                HStack(alignment: .top, spacing: 12) {
                    DagboekDatumVeld(label: "Van", iso: $model.van)
                    DagboekDatumVeld(label: "Tot en met", iso: $model.tot)
                }
                .padding(.top, 10)
                Button("Toon periode") { Task { await model.toon(sessie) } }.buttonStyle(HoofdKnop()).disabled(model.bezig).padding(.top, 12)
                Rectangle().fill(Kleur.lijn).frame(height: 1).padding(.top, 24)

                Text("\(DagboekDatum.kort(model.toegepast.van)) tot en met \(DagboekDatum.kort(model.toegepast.tot)) · nieuwste dagen eerst · 50 per pagina")
                    .font(.tekst(12)).foregroundStyle(Kleur.dim).padding(.vertical, 20)

                if let fout = model.fout {
                    DagboekMelding(melding: .init(tekst: fout, soort: .fout))
                    if model.van <= model.tot {
                        Button("Opnieuw proberen") { Task { await model.laad(model.pagina, sessie) } }.buttonStyle(DagboekStilleKnop()).padding(.top, 12)
                    }
                } else if model.bezig {
                    Text("Je dagboek laden…").font(.tekst(14.5)).foregroundStyle(Kleur.dim)
                } else if model.rijen.isEmpty {
                    DagboekLeeg(titel: "Geen check-ins in deze periode.", uitleg: "Kies een andere periode of voeg een dagelijkse check-in toe.")
                } else {
                    ForEach(Array(model.rijen.enumerated()), id: \.offset) { _, rij in DagboekDagKaart(rij: rij) }
                }

                HStack(spacing: 8) {
                    Button("Vorige pagina") { Task { await model.laad(model.pagina - 1, sessie) } }
                        .buttonStyle(DagboekStilleKnop(maat: 17)).disabled(model.bezig || model.pagina == 0).opacity(model.bezig || model.pagina == 0 ? 0.45 : 1)
                    Text(model.bezig || model.fout != nil ? "Pagina \(model.pagina + 1)" : "Pagina \(model.pagina + 1) · \(model.rijen.count) \(model.rijen.count == 1 ? "dag" : "dagen")")
                        .font(.tekst(12)).foregroundStyle(Kleur.dim).multilineTextAlignment(.center).frame(maxWidth: .infinity)
                    Button("Volgende pagina") { Task { await model.laad(model.pagina + 1, sessie) } }
                        .buttonStyle(DagboekStilleKnop(maat: 17)).disabled(model.bezig || !model.heeftVolgende).opacity(model.bezig || !model.heeftVolgende ? 0.45 : 1)
                }
                .padding(.vertical, 24)

                DagboekLink(tekst: "Nieuwe dagelijkse check-in") { navigatie.open(.checkIn) }
                DagboekLink(tekst: "Weekreflectie") { navigatie.open(.weekreflectie) }
            }
            .padding(.horizontal, 20).padding(.top, 8).padding(.bottom, 40)
        }
        .pagina()
        .navigationDestination(for: DagboekDag.self) { DagboekScherm(datum: $0.iso) }
        .task { await model.laad(0, sessie) }
    }
}

/// Eén dag in het dagboek.
private struct DagboekDagKaart: View {
    let rij: JSON
    @State private var open = false

    /// GROUPS in journal.js.
    private static let groepen: [(titel: String, velden: [(String, String)])] = [
        ("Lichaam en training", [("gewicht", "Ochtendgewicht (kg)"), ("slaap", "Slaap"), ("slaapScore", "Slaap-score"), ("stappen", "Stappen"), ("training", "Training"), ("trainingDetails", "Trainingsdetails")]),
        ("Hoe je je voelde", [("energie", "Energie (1–10)"), ("stemming", "Stemming (1–10)"), ("stress", "Stress (1–10)")]),
        ("Voeding", [("ontbijt", "Ontbijt"), ("lunch", "Lunch"), ("diner", "Diner"), ("tussendoor", "Tussendoortjes, snacks en dranken"), ("water", "Water (liter)"), ("honger", "Honger")]),
        ("Slaap en herstel", [("spierherstel", "Spierherstel (1–10)"), ("hrv", "HRV (ms)"), ("rhr", "Rusthartslag (bpm)"), ("inslapen", "Inslapen"), ("doorslapen", "Doorslapen"), ("wakker", "Wakker worden"), ("helderheid", "Mentale helderheid (1–10)")]),
        ("Extra signalen", [("bristol", "Stoelgang Bristol-type"), ("toiletFreq", "Toiletfrequentie"), ("morningWood", "Morning wood"), ("cyclus", "Cyclusfase"), ("notities", "Eigen notities")]),
    ]
    /// JOURNAL_HIDDEN_KEYS: wat het dagboek nooit toont, ook het merkteken van een toestel niet.
    private static let verborgen: Set<String> = ["type", "datum", "_migration", "_gezondheid", "legacyPhotoUrl", "photoUrl", "remember", "timestamp", "email"]
    private static let bekend = verborgen.union(groepen.flatMap { $0.velden.map(\.0) })

    private static func naam(_ sleutel: String) -> String {
        var uit = ""
        for (i, teken) in sleutel.enumerated() {
            if i > 0, teken.isUppercase, let vorig = uit.last, vorig.isLowercase { uit.append(" ") }
            uit.append(teken == "_" ? " " : teken)
        }
        return uit
    }
    private static func leesbaar(_ waarde: JSON) -> String {
        switch waarde {
        case .null: return ""
        case .bool(let b): return b ? "Ja" : "Nee"
        case .getal(let g): return g == g.rounded() && abs(g) < 1e15 ? String(Int64(g)) : String(g)
        case .tekst(let t): return t
        case .lijst(let l): return l.map(leesbaar).joined(separator: "; ")
        case .object(let o): return o.keys.sorted().map { "\(naam($0)): \(leesbaar(o[$0] ?? .null))" }.joined(separator: "\n")
        }
    }
    private static func aanwezig(_ waarde: JSON) -> Bool { !waarde.isNull && !leesbaar(waarde).trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }

    private var data: JSON { rij["data"] }
    private var datum: String { DagboekDatum.kort(rij["log_date"].tekst ?? "") }

    var body: some View {
        let groepen = Self.groepen.filter { $0.velden.contains { Self.aanwezig(data[$0.0]) } }
        let extra = (data.object ?? [:]).keys.filter { !Self.bekend.contains($0) && Self.aanwezig(data[$0]) }.sorted().map { ($0, Self.naam($0)) }
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .firstTextBaseline) {
                Text(datum).font(.tekst(19, .bold)).foregroundStyle(Kleur.tekst).accessibilityAddTraits(.isHeader)
                Spacer()
                if let iso = rij["log_date"].tekst {
                    NavigationLink(value: DagboekDag(iso: iso)) {
                        Text("Aanpassen").font(.tekst(13)).underline().foregroundStyle(Kleur.accent).frame(minHeight: 44).contentShape(Rectangle())
                    }
                    .accessibilityLabel("Check-in van \(datum) aanpassen")
                }
            }
            LazyVGrid(columns: [GridItem(.flexible(), spacing: 14, alignment: .topLeading), GridItem(.flexible(), alignment: .topLeading)], alignment: .leading, spacing: 14) {
                kort("slaap", "Slaap", ""); kort("stappen", "Stappen", ""); kort("energie", "Energie", " / 10"); kort("gewicht", "Gewicht", " kg")
            }
            .padding(.vertical, 12)
            if Self.aanwezig(data["notities"]) {
                Text(Self.leesbaar(data["notities"])).font(.tekst(14)).lineSpacing(5).foregroundStyle(Kleur.tekst).padding(.vertical, 8)
            }
            if groepen.isEmpty && extra.isEmpty {
                Text("Voor deze dag is alleen de datum opgeslagen.").font(.tekst(14.5)).foregroundStyle(Kleur.dim)
            } else {
                Button { withAnimation(.easeOut(duration: 0.18)) { open.toggle() } } label: {
                    HStack(spacing: 6) {
                        Image(systemName: "arrowtriangle.right.fill").font(.system(size: 8)).rotationEffect(.degrees(open ? 90 : 0))
                        Text("Volledige check-in van \(datum)").font(.tekst(13))
                        Spacer(minLength: 0)
                    }
                    .foregroundStyle(Kleur.accent).frame(minHeight: 44).contentShape(Rectangle())
                }
                .buttonStyle(.plain).accessibilityValue(open ? "open" : "dicht")
                if open {
                    ForEach(groepen, id: \.titel) { groep in deel(groep.titel, groep.velden) }
                    if !extra.isEmpty { deel("Overige geregistreerde informatie", extra) }
                }
            }
        }
        .padding(.vertical, 20)
        .overlay(alignment: .bottom) { Rectangle().fill(Kleur.lijn).frame(height: 1) }
    }

    private func kort(_ sleutel: String, _ label: String, _ eenheid: String) -> some View {
        VStack(alignment: .leading, spacing: 5) {
            Text(label).font(.tekst(11)).foregroundStyle(Kleur.dim)
            Text(Self.aanwezig(data[sleutel]) ? Self.leesbaar(data[sleutel]) + eenheid : "Niet ingevuld").font(.tekst(15, .medium)).foregroundStyle(Kleur.tekst)
        }
        .frame(maxWidth: .infinity, alignment: .leading).accessibilityElement(children: .combine)
    }

    private func deel(_ titel: String, _ velden: [(String, String)]) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(titel).font(.tekst(13, .bold)).foregroundStyle(Kleur.tekst).padding(.bottom, 6)
            ForEach(velden.filter { Self.aanwezig(data[$0.0]) }, id: \.0) { veld in
                VStack(alignment: .leading, spacing: 4) {
                    Text(veld.1).foregroundStyle(Kleur.dim)
                    Text(Self.leesbaar(data[veld.0])).foregroundStyle(Kleur.tekst).padding(.bottom, 12)
                }
                .font(.tekst(13)).accessibilityElement(children: .combine)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading).padding(.vertical, 14)
    }
}
