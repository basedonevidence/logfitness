// Een maaltijd uit woorden, zoals meal-text-flow.js: de server laat de AI een schatting maken (ai/meal), de klant
// kijkt de ingrediënten na (meal-review.js), kan er een ingrediënt bij zoeken en bewaart ze als één registratie.
// De maaltijd uit een foto loopt via de gedeelde fotostroom (FotoModel en FotoBlad).
import SwiftUI

/// De rekenregels van het nakijken (meal-review-model.js).
enum VoedingNakijkRegels {
    static let waarden = ["kcal", "eiwit", "vet", "kh", "vezels"]
    static let labels = ["kcal": "Kcal", "eiwit": "Eiwit", "vet": "Vet", "kh": "Koolhydraten", "vezels": "Vezels"]
    static let hoogstens = 30

    /// Een grotere portie betekent evenredig meer voedingswaarde. Alleen grammen schalen mee.
    static func schaal(_ item: JSON, _ veld: String, _ waarde: Double) -> JSON {
        var uit = item
        if veld == "grams", waarde.isFinite, waarde > 0, let oud = item["grams"].getal, oud > 0 {
            let f = waarde / oud
            for w in waarden { if let n = item[w].getal { uit[w] = .getal(Portie.rond1(n * f)) } }
        }
        uit[veld] = .getal(waarde)
        return uit
    }

    /// De naam en de getallen van een ingrediënt dat de klant er zelf bij zocht: het houdt zijn eigen herkomst.
    static func toegevoegd(_ item: JSON) throws -> JSON {
        let naam = (item["name"].tekst ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        guard !naam.isEmpty, naam.count <= 200 else { throw AppFout("Geef elk product een naam van maximaal 200 tekens.") }
        let bron = item["source"].tekst ?? "", zeker = item["confidence"].tekst ?? ""
        var uit: JSON = ["name": .tekst(naam), "source": .tekst(["mdk", "off", "kookboek", "saved", "manual"].contains(bron) ? bron : "manual"),
                         "confidence": .tekst(["high", "medium", "low", "user"].contains(zeker) ? zeker : "user"), "edited": .bool(item["edited"].bool == true)]
        for veld in ["grams"] + waarden {
            if veld == "grams", item["grams"].isNull { continue }
            guard case .getal(let n) = item[veld], n.isFinite, n >= 0, n <= 50_000, !(veld == "grams" && n == 0) else { throw AppFout("Controleer de porties en voedingswaarden voor je toevoegt.") }
            uit[veld] = .getal(n)
        }
        if let id = item["sourceId"].tekst, !id.isEmpty, id.count <= 200 { uit["sourceId"] = .tekst(id) }
        return uit
    }

    /// Wat van de lijst na een beschrijving bewaard wordt.
    static func tekstItems(_ items: [JSON], _ confidence: String) throws -> [JSON] {
        guard !items.isEmpty else { throw AppFout("Er is geen ingrediënt om toe te voegen.") }
        return try items.map { item in
            if item["toegevoegd"].bool == true { return try toegevoegd(item) }
            let naam = (item["name"].tekst ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            guard !naam.isEmpty, naam.count <= 200 else { throw AppFout("Geef elk product een naam van maximaal 200 tekens.") }
            var rij: JSON = ["name": .tekst(naam), "source": "openai", "confidence": .tekst(confidence.isEmpty ? "medium" : confidence), "edited": .bool(item["edited"].bool == true)]
            for veld in ["grams"] + waarden {
                guard let n = item[veld].getal, n.isFinite, n >= 0, n <= 50_000, !(veld == "grams" && n == 0) else { throw AppFout("Controleer de porties en voedingswaarden voor je toevoegt.") }
                rij[veld] = .getal(n)
            }
            return rij
        }
    }

    static func schatting(_ items: [JSON]) -> String {
        let aantal = items.filter { $0["edited"].bool != true && $0["toegevoegd"].bool != true }.count
        if aantal == 0 { return "Je hebt alle porties zelf gecontroleerd." }
        return aantal == 1 ? "Eén portie is een schatting. Controleer ze en pas aan waar nodig." : "\(aantal) porties zijn schattingen. Controleer ze en pas aan waar nodig."
    }

    static func kcal(_ items: [JSON]) -> Double { (VoedingMaaltijdVorm.totalen(items)["kcal"] ?? nil) ?? 0 }
}

/// De lijst met ingrediënten die de klant nakijkt: portie verschuiven, waarden verbeteren, weghalen, eentje erbij.
struct VoedingNakijkLijst: View {
    @ObservedObject var flow: VoedingFlow
    let bezig: Bool
    let laatsteWeg: String
    @Binding var fout: String?
    @State private var open: Set<Int> = []

    var body: some View {
        let items = flow.nakijk?.items ?? []
        VStack(spacing: 10) {
            ForEach(Array(items.enumerated()), id: \.offset) { plek, item in kaart(plek, item) }
            if items.count < VoedingNakijkRegels.hoogstens {
                Button { flow.voorLijst = true; flow.naar(.zoek) } label: {
                    HStack(spacing: 8) { Image(systemName: "plus").font(.system(size: 14, weight: .medium)); Text("Ingrediënt toevoegen") }
                }
                .buttonStyle(VoedingRandKnop()).disabled(bezig)
            }
        }
    }

    private func wijzig(_ plek: Int, _ veld: String, _ waarde: Double) {
        guard var lijst = flow.nakijk, lijst.items.indices.contains(plek) else { return }
        // De klant heeft deze portie zelf gecontroleerd, dus ze telt niet langer als schatting.
        var nieuw = VoedingNakijkRegels.schaal(lijst.items[plek], veld, waarde)
        nieuw["edited"] = true
        lijst.items[plek] = nieuw
        flow.nakijk = lijst
    }

    private func kaart(_ plek: Int, _ item: JSON) -> some View {
        let naam = item["name"].tekst ?? ""
        return VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .firstTextBaseline, spacing: 10) {
                Text(naam).font(.tekst(15, .semibold)).foregroundStyle(Kleur.tekst).frame(maxWidth: .infinity, alignment: .leading).fixedSize(horizontal: false, vertical: true)
                Text("\(VoedingTekst.rond(item["kcal"].getal ?? 0)) kcal").font(.tekst(13, .semibold)).foregroundStyle(Kleur.accent).fixedSize()
                Button {
                    guard var lijst = flow.nakijk else { return }
                    if lijst.items.count == 1 { fout = laatsteWeg; return }
                    lijst.items.remove(at: plek); flow.nakijk = lijst; open = []
                } label: { Image(systemName: "xmark").font(.system(size: 13, weight: .medium)).foregroundStyle(Kleur.dim).frame(width: 38, height: 44).contentShape(Rectangle()) }
                    .buttonStyle(.plain).disabled(bezig).accessibilityLabel("Verwijder \(naam)")
            }
            Text("\(VoedingTekst.js(item["eiwit"].getal ?? 0))g E · \(VoedingTekst.js(item["vet"].getal ?? 0))g V · \(VoedingTekst.js(item["kh"].getal ?? 0))g KH").font(.tekst(12)).foregroundStyle(Kleur.dim)
            // Een recept uit het kookboek heeft geen gewicht: het telt als één portie en krijgt geen portieschuif.
            if let gram = item["grams"].getal {
                HStack(spacing: 10) {
                    Slider(value: Binding(get: { min(max(1000, gram.rounded(.up)), max(1, gram)) }, set: { wijzig(plek, "grams", $0.rounded()) }), in: 1...max(1000, gram.rounded(.up))).tint(Kleur.accent)
                        .accessibilityLabel("Portie \(naam)")
                    VoedingGetalVeld(waarde: gram, label: "Gram \(naam)", breedte: 80) { if let n = $0, n > 0, n <= 50_000 { wijzig(plek, "grams", n) } }
                    Text("g").font(.tekst(13)).foregroundStyle(Kleur.dim)
                }
            }
            DisclosureGroup(isExpanded: Binding(get: { open.contains(plek) }, set: { if $0 { open.insert(plek) } else { open.remove(plek) } })) {
                VStack(alignment: .leading, spacing: 8) {
                    VoedingLabel(tekst: "Naam")
                    TextField("", text: Binding(get: { flow.nakijk?.items[safe: plek]?["name"].tekst ?? "" }, set: { nieuw in
                        guard var lijst = flow.nakijk, lijst.items.indices.contains(plek) else { return }
                        lijst.items[plek]["name"] = .tekst(String(nieuw.prefix(200))); flow.nakijk = lijst
                    })).voedingVeld().accessibilityLabel("Naam")
                    LazyVGrid(columns: [GridItem(.flexible(), spacing: 10), GridItem(.flexible())], spacing: 8) {
                        ForEach(VoedingNakijkRegels.waarden, id: \.self) { veld in
                            VStack(alignment: .leading, spacing: 4) {
                                VoedingLabel(tekst: VoedingNakijkRegels.labels[veld] ?? veld)
                                VoedingGetalVeld(waarde: item[veld].getal, label: "\(VoedingNakijkRegels.labels[veld] ?? veld) \(naam)") { if let n = $0, n >= 0, n <= 50_000 { wijzig(plek, veld, n) } }
                            }
                        }
                    }
                }
                .padding(.top, 8)
            } label: { Text("Voedingswaarden aanpassen").font(.tekst(13)).foregroundStyle(Kleur.accent).frame(minHeight: 44, alignment: .leading) }
            .tint(Kleur.accent)
        }
        .padding(.horizontal, 14).padding(.vertical, 12)
        .background(flow.nieuwInLijst == plek ? Kleur.accent.opacity(0.08) : Color(hex: 0x111111))
        .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(flow.nieuwInLijst == plek ? Kleur.accent.opacity(0.6) : Kleur.lijn, lineWidth: 1))
    }
}

private extension Array {
    subscript(safe plek: Int) -> Element? { indices.contains(plek) ? self[plek] : nil }
}

/// Wat onder de lijst staat bij zowel de tekst als de foto: de maaltijd, bewaren in Mijn maaltijden, de knop.
private struct VoedingNakijkVoet: View {
    @ObservedObject var flow: VoedingFlow
    let bezig: Bool
    let bewaar: () -> Void

    var body: some View {
        VoedingLabel(tekst: "Maaltijd").padding(.top, 4)
        VoedingPillen(maaltijd: $flow.maaltijd)
        Toggle(isOn: Binding(get: { flow.nakijk?.remember ?? true }, set: { flow.nakijk?.remember = $0 })) {
            Text("Bewaar in Mijn maaltijden").font(.tekst(14)).foregroundStyle(Kleur.tekst)
        }
        .tint(Kleur.accent).frame(minHeight: 44)
        Button(action: bewaar) {
            HStack(spacing: 10) { Text(bezig ? "Bezig…" : "Toevoegen aan dag"); Text("\(VoedingTekst.rond(VoedingNakijkRegels.kcal(flow.nakijk?.items ?? []))) kcal").opacity(0.7) }
        }
        .buttonStyle(HoofdKnop()).disabled(bezig)
    }
}

// MARK: beschrijven in woorden

struct VoedingTekstBlad: View {
    @EnvironmentObject private var sessie: Sessie
    @ObservedObject var model: VoedingModel
    @ObservedObject var flow: VoedingFlow

    @State private var vraag = ""
    @State private var fout: String?
    @State private var bezig = false
    @State private var aanvraagId: String?
    @State private var verwerkt = ""
    @FocusState private var focus: Bool

    static let voorbeeld = "2 boterhammen met kaas, een banaan en een koffie met melk."
    private var lijst: VoedingNakijk? { flow.nakijk?.bron == .tekst ? flow.nakijk : nil }

    var body: some View {
        VoedingBlad(kicker: lijst.map { "\($0.items.count) \($0.items.count == 1 ? "product" : "producten") herkend" } ?? "Voeding beschrijven", sluit: { flow.sluit() }) {
            Text(lijst == nil ? "WAT HEB JE GEGETEN?" : "KLOPT DIT?").font(.kop(30)).foregroundStyle(Kleur.tekst).accessibilityAddTraits(.isHeader)
            if lijst == nil, !vraag.isEmpty { VoedingMeldingRegel(tekst: vraag, soort: .info) }
            if let fout { VoedingMeldingRegel(tekst: fout) }
            else if bezig, lijst == nil { VoedingMeldingRegel(tekst: "Je beschrijving wordt verwerkt…", soort: .info) }
            if let lijst { nakijken(lijst) } else { invoer }
        }
        .onAppear { if lijst == nil { focus = true }; wisNieuw() }
    }

    @ViewBuilder private var invoer: some View {
        VoedingLabel(tekst: "Beschrijf wat je gegeten of gedronken hebt. Hoeveelheden mogen bij benadering.")
        ZStack(alignment: .topLeading) {
            if flow.beschrijving.isEmpty { Text(Self.voorbeeld).font(.tekst(16)).foregroundStyle(VoedingKleur.dimmer).padding(.horizontal, 14).padding(.vertical, 14).allowsHitTesting(false) }
            TextEditor(text: $flow.beschrijving).font(.tekst(16)).foregroundStyle(Kleur.tekst).tint(Kleur.accent).scrollContentBackground(.hidden)
                .focused($focus).disabled(bezig).padding(.horizontal, 9).padding(.vertical, 6).frame(minHeight: 120)
                .accessibilityLabel("Beschrijf wat je gegeten of gedronken hebt")
                .onChange(of: flow.beschrijving) { if flow.beschrijving.count > 1000 { flow.beschrijving = String(flow.beschrijving.prefix(1000)) } }
        }
        .background(Kleur.veld).clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(Kleur.lijn, lineWidth: 1))
        Button(bezig ? "Bezig met verwerken…" : "Verwerk mijn voeding") { Task { await verwerk() } }.buttonStyle(HoofdKnop()).disabled(bezig)
    }

    @ViewBuilder private func nakijken(_ lijst: VoedingNakijk) -> some View {
        VoedingNakijkLijst(flow: flow, bezig: bezig, laatsteWeg: "Houd minstens één product over, of pas je beschrijving aan.", fout: $fout)
        VoedingStil(tekst: VoedingNakijkRegels.schatting(lijst.items) + (lijst.note.isEmpty ? "" : " \(lijst.note)"))
        VoedingNakijkVoet(flow: flow, bezig: bezig) { Task { await bewaar() } }
        Button("Beschrijving aanpassen") { flow.nakijk = nil; fout = nil; focus = true }.font(.tekst(14)).foregroundStyle(Kleur.accent).frame(maxWidth: .infinity, minHeight: 44).disabled(bezig)
    }

    /// Het ingrediënt dat er net bij kwam, licht even op.
    private func wisNieuw() {
        guard flow.nieuwInLijst != nil else { return }
        Task { try? await Task.sleep(nanoseconds: 1_600_000_000); withAnimation { flow.nieuwInLijst = nil } }
    }

    private func verwerk() async {
        guard !bezig else { return }
        let invoer = flow.beschrijving.trimmingCharacters(in: .whitespacesAndNewlines)
        guard invoer.count >= 3 else { fout = "Beschrijf eerst kort wat je gegeten hebt."; focus = true; return }
        // Dezelfde beschrijving opnieuw versturen hergebruikt de aanvraagcode: de server geeft dan het eerdere
        // antwoord terug in plaats van een tweede AI-aanvraag te verbruiken.
        if invoer != verwerkt || aanvraagId == nil { aanvraagId = UUID().uuidString.lowercased(); verwerkt = invoer }
        bezig = true; fout = nil; vraag = ""; focus = false
        defer { bezig = false }
        do {
            // Heeft de klant de AI-herkenning uitgezet (pagina Meer), dan gaat de beschrijving niet weg.
            try await VoedingNet.eisMaaltijdAi(sessie)
            let uit: JSON = try await API(sessie: sessie).post("ai/meal", ["request_id": .tekst(aanvraagId ?? ""), "text": .tekst(invoer), "consent": true], wacht: 60)
            if uit["needsClarification"].bool == true { vraag = uit["question"].tekst ?? ""; aanvraagId = nil; focus = true }
            else {
                flow.nakijk = VoedingNakijk(bron: .tekst, naam: uit["name"].tekst ?? "", items: uit["items"].lijst, note: uit["note"].tekst ?? "", confidence: uit["confidence"].tekst ?? "medium")
            }
        } catch {
            let f = error as? AppFout
            if f?.code == "AI_RESTART" || (f?.status != nil && f?.status != 409) { aanvraagId = nil }
            fout = error.localizedDescription
        }
    }

    private func bewaar() async {
        guard !bezig, let lijst else { return }
        bezig = true; fout = nil
        defer { bezig = false }
        do {
            let items = try VoedingNakijkRegels.tekstItems(lijst.items, lijst.confidence)
            let getypt = lijst.naam.trimmingCharacters(in: .whitespacesAndNewlines)
            let titel = getypt.isEmpty ? (items[0]["name"].tekst ?? "") : getypt
            guard !titel.isEmpty, titel.count <= 200 else { throw AppFout("Geef je maaltijd een naam van maximaal 200 tekens.") }
            let data: JSON = ["datum": .tekst(model.iso), "maaltijd": .tekst(flow.maaltijd.rawValue), "items": .lijst(items), "photoUrl": nil,
                              "remember": .bool(lijst.remember), "name": .tekst(titel), "bron": "tekst"]
            do { try await model.voegRijToe(data, datum: model.iso, aanvraag: lijst.bewaarId, sessie) }
            catch { throw AppFout("Nog niet opgeslagen: \(error.localizedDescription) Probeer opnieuw; je maaltijd wordt niet dubbel toegevoegd.") }
            flow.beschrijving = ""; flow.nakijk = nil; verwerkt = ""; aanvraagId = nil
            flow.sluit(); model.meld("Maaltijd toegevoegd aan je dag.", .ok)
        } catch { fout = error.localizedDescription }
    }
}
