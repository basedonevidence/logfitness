// Een maaltijd uit woorden, zoals meal-text-flow.js: de server laat de AI een schatting maken (ai/meal), de klant
// kijkt de ingrediënten na (meal-review.js), kan er een ingrediënt bij zoeken en bewaart ze als één registratie.
// De maaltijd uit een foto loopt via de gedeelde fotostroom (FotoModel en FotoBlad).
import SwiftUI

/// De rekenregels van het nakijken (meal-review-model.js).
enum VoedingNakijkRegels {
    static let waarden = ["kcal", "eiwit", "vet", "kh", "vezels"]
    static func label(_ veld: String) -> String {
        switch veld { case "kcal": return t("Kcal"); case "eiwit": return t("Eiwit"); case "vet": return t("Vet"); case "kh": return t("Koolhydraten"); default: return t("Vezels") }
    }
    static let hoogstens = 30

    /// De waarden van voor het typen of schuiven, zolang een ingrediënt in de lijst staat. Gaat niet mee in de registratie.
    private static let basis = "_basis"

    /// Een grotere portie betekent evenredig meer voedingswaarde. Alleen grammen schalen mee.
    /// Elke toets is een wijziging: wie "150" typt, gaat langs 1 en 15 gram. Daarom vertrekt een ander gewicht altijd van
    /// de basis en niet van de afgeronde vorige stap; anders worden kleine waarden 0 en blijven ze 0. Verbetert de klant
    /// zelf een voedingswaarde, dan is wat er dan staat de nieuwe basis.
    static func schaal(_ item: JSON, _ veld: String, _ waarde: Double) -> JSON {
        var uit = item
        if veld == "grams", waarde.isFinite, waarde > 0 {
            if item[basis].object == nil {
                var b: JSON = .object([:])
                for w in ["grams"] + waarden { b[w] = item[w] }
                uit[basis] = b
            }
            let van = uit[basis]
            if let oud = van["grams"].getal, oud > 0 {
                for w in waarden { if let n = van[w].getal { uit[w] = .getal(Portie.rond1(n * waarde / oud)) } }
            }
        } else if veld != "grams" { uit.wis(basis) }
        uit[veld] = .getal(waarde)
        return uit
    }

    /// De naam en de getallen van een ingrediënt dat de klant er zelf bij zocht: het houdt zijn eigen herkomst.
    static func toegevoegd(_ item: JSON) throws -> JSON {
        let naam = (item["name"].tekst ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        guard !naam.isEmpty, naam.count <= 200 else { throw AppFout(t("Geef elk product een naam van maximaal 200 tekens.")) }
        let bron = item["source"].tekst ?? "", zeker = item["confidence"].tekst ?? ""
        var uit: JSON = ["name": .tekst(naam), "source": .tekst(["mdk", "off", "kookboek", "saved", "manual"].contains(bron) ? bron : "manual"),
                         "confidence": .tekst(["high", "medium", "low", "user"].contains(zeker) ? zeker : "user"), "edited": .bool(item["edited"].bool == true)]
        for veld in ["grams"] + waarden {
            if veld == "grams", item["grams"].isNull { continue }
            guard case .getal(let n) = item[veld], n.isFinite, n >= 0, n <= 50_000, !(veld == "grams" && n == 0) else { throw AppFout(t("Controleer de porties en voedingswaarden voor je toevoegt.")) }
            uit[veld] = .getal(n)
        }
        if let id = item["sourceId"].tekst, !id.isEmpty, id.count <= 200 { uit["sourceId"] = .tekst(id) }
        return uit
    }

    /// Wat van de lijst na een beschrijving bewaard wordt.
    static func tekstItems(_ items: [JSON], _ confidence: String) throws -> [JSON] {
        guard !items.isEmpty else { throw AppFout(t("Er is geen ingrediënt om toe te voegen.")) }
        return try items.map { item in
            if item["toegevoegd"].bool == true { return try toegevoegd(item) }
            let naam = (item["name"].tekst ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            guard !naam.isEmpty, naam.count <= 200 else { throw AppFout(t("Geef elk product een naam van maximaal 200 tekens.")) }
            var rij: JSON = ["name": .tekst(naam), "source": "openai", "confidence": .tekst(confidence.isEmpty ? "medium" : confidence), "edited": .bool(item["edited"].bool == true)]
            for veld in ["grams"] + waarden {
                guard let n = item[veld].getal, n.isFinite, n >= 0, n <= 50_000, !(veld == "grams" && n == 0) else { throw AppFout(t("Controleer de porties en voedingswaarden voor je toevoegt.")) }
                rij[veld] = .getal(n)
            }
            return rij
        }
    }

    static func schatting(_ items: [JSON]) -> String {
        let aantal = items.filter { $0["edited"].bool != true && $0["toegevoegd"].bool != true }.count
        if aantal == 0 { return t("Je hebt alle porties zelf gecontroleerd.") }
        return meervoud(aantal, "Eén portie is een schatting. Controleer ze en pas aan waar nodig.", "{n} porties zijn schattingen. Controleer ze en pas aan waar nodig.")
    }

    static func kcal(_ items: [JSON]) -> Double { (VoedingMaaltijdVorm.totalen(items)["kcal"] ?? nil) ?? 0 }
}

/// De lijst met ingrediënten die de klant nakijkt: portie verschuiven, waarden verbeteren, weghalen, eentje erbij.
struct VoedingNakijkLijst: View {
    @Environment(\.dynamicTypeSize) private var letters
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
                Button(t("Ingrediënt toevoegen")) { flow.vraag = ""; flow.voorLijst = true; flow.naar(.eten) }.buttonStyle(VoedingRandKnop()).disabled(bezig)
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
        return VStack(alignment: .leading, spacing: 6) {
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                Text(naam).font(.tekst(16, .semibold)).foregroundStyle(Kleur.tekst).frame(maxWidth: .infinity, alignment: .leading).fixedSize(horizontal: false, vertical: true)
                Text(VoedingTekst.kcal(item["kcal"].getal ?? 0)).font(.tekst(15, .semibold)).foregroundStyle(Kleur.accent).fixedSize()
                Button {
                    guard var lijst = flow.nakijk else { return }
                    if lijst.items.count == 1 { fout = laatsteWeg; return }
                    lijst.items.remove(at: plek); flow.nakijk = lijst; open = []
                } label: { Image(systemName: "xmark").font(.system(size: 14, weight: .medium)).foregroundStyle(Kleur.dim).frame(width: 44, height: 44).contentShape(Rectangle()) }
                    .buttonStyle(.plain).disabled(bezig).accessibilityLabel(t("Verwijder {naam}", ["naam": naam]))
            }
            VoedingStil(tekst: VoedingTekst.macros(Macro(item)))
            // Een recept uit het kookboek heeft geen gewicht: het telt als één portie en krijgt geen portieschuif.
            if let gram = item["grams"].getal {
                let hoogste = max(1000, gram.rounded(.up))
                HStack(spacing: 10) {
                    Slider(value: Binding(get: { min(hoogste, max(1, gram)) }, set: { wijzig(plek, "grams", $0.rounded()) }), in: 1...hoogste).tint(Kleur.accent).frame(minHeight: 44)
                        .accessibilityLabel(t("Portie {naam}", ["naam": naam])).accessibilityValue(VoedingMaten.gramTekst(gram))
                    VoedingGetalVeld(waarde: gram, label: t("Gram {naam}", ["naam": naam]), breedte: 84) { if let n = $0, n > 0, n <= 50_000 { wijzig(plek, "grams", n) } }
                    Text("g").font(.tekst(15)).foregroundStyle(Kleur.dim)
                }
            }
            DisclosureGroup(isExpanded: Binding(get: { open.contains(plek) }, set: { if $0 { open.insert(plek) } else { open.remove(plek) } })) {
                VStack(alignment: .leading, spacing: 8) {
                    VoedingLabel(tekst: t("Naam"))
                    TextField("", text: Binding(get: { flow.nakijk?.items[safe: plek]?["name"].tekst ?? "" }, set: { nieuw in
                        guard var lijst = flow.nakijk, lijst.items.indices.contains(plek) else { return }
                        lijst.items[plek]["name"] = .tekst(String(nieuw.prefix(200))); flow.nakijk = lijst
                    })).voedingVeld().accessibilityLabel(t("Naam"))
                    LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 10), count: letters.isAccessibilitySize ? 1 : 2), spacing: 8) {
                        ForEach(VoedingNakijkRegels.waarden, id: \.self) { veld in
                            VStack(alignment: .leading, spacing: 4) {
                                VoedingLabel(tekst: VoedingNakijkRegels.label(veld))
                                VoedingGetalVeld(waarde: item[veld].getal, label: "\(VoedingNakijkRegels.label(veld)), \(naam)") { if let n = $0, n >= 0, n <= 50_000 { wijzig(plek, veld, n) } }
                            }
                        }
                    }
                }
                .padding(.top, 8)
            } label: { Text(t("Voedingswaarden aanpassen")).font(.tekst(15)).foregroundStyle(Kleur.tekst).frame(minHeight: 44, alignment: .leading) }
            .tint(Kleur.accent)
        }
        .padding(.leading, 14).padding(.trailing, 10).padding(.vertical, 8)
        .background(flow.nieuwInLijst == plek ? Kleur.accent.opacity(0.08) : Color(hex: 0x111111))
        .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(flow.nieuwInLijst == plek ? Kleur.accent.opacity(0.6) : Color(hex: 0x333333), lineWidth: 1))
    }
}

private extension Array {
    subscript(safe plek: Int) -> Element? { indices.contains(plek) ? self[plek] : nil }
}

// MARK: beschrijven in woorden

/// "Wat heb je gegeten?": de klant beschrijft het in zijn eigen woorden. Wat de server herkent, komt als volgende stap.
struct VoedingTekstBlad: View {
    @EnvironmentObject private var sessie: Sessie
    @ObservedObject var flow: VoedingFlow

    @State private var magNog = true
    @FocusState private var focus: Bool
    private var bezig: Bool { flow.verwerking.bezig }

    var body: some View {
        VoedingVenster(titel: t("Wat heb je gegeten?"), sluit: { flow.sluit() }) {
            VStack(alignment: .leading, spacing: 12) {
                if !magNog {
                    VoedingToestemming(soort: .tekst, ja: { magNog = true; Task { await verwerk() } }, nee: { magNog = true })
                } else {
                    if !flow.verwerking.vraag.isEmpty { VoedingMeldingRegel(tekst: flow.verwerking.vraag, soort: .info) }
                    if let fout = flow.verwerking.fout { VoedingMeldingRegel(tekst: fout) }
                    invoer
                }
            }
            .padding(.top, 14)
        }
        // Wie terugkomt van "Klopt dit?", krijgt niet meteen het toetsenbord voor zijn neus.
        .onAppear { if flow.nakijk == nil, !bezig { focus = true } }
        // Wat de klant al gelezen heeft, staat er de volgende keer niet meer.
        .onDisappear { flow.verwerking.fout = nil }
    }

    @ViewBuilder private var invoer: some View {
        VoedingStil(tekst: t("Beschrijf wat je gegeten of gedronken hebt. Hoeveelheden mogen bij benadering."))
        ZStack(alignment: .topLeading) {
            if flow.beschrijving.isEmpty {
                Text(t("2 boterhammen met kaas, een banaan en een koffie met melk.")).font(.tekst(17)).foregroundStyle(Color(hex: 0x9b9b9b))
                    .padding(14).allowsHitTesting(false).accessibilityHidden(true)
            }
            TextEditor(text: $flow.beschrijving).font(.tekst(17)).foregroundStyle(Kleur.tekst).tint(Kleur.accent).scrollContentBackground(.hidden)
                .focused($focus).disabled(bezig).padding(.horizontal, 9).padding(.vertical, 6).frame(minHeight: 130)
                .accessibilityLabel(t("Beschrijf wat je gegeten of gedronken hebt"))
                .onChange(of: flow.beschrijving) { if flow.beschrijving.count > 1000 { flow.beschrijving = String(flow.beschrijving.prefix(1000)) } }
        }
        .background(Color(hex: 0x262626)).clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
        Button(bezig ? t("Bezig met verwerken…") : t("Verwerk mijn voeding")) { Task { await verwerk() } }.buttonStyle(HoofdKnop()).disabled(bezig).padding(.top, 4)
    }

    private func verwerk() async {
        guard !bezig else { return }
        let invoer = flow.beschrijving.trimmingCharacters(in: .whitespacesAndNewlines)
        guard invoer.count >= 3 else { flow.verwerking.fout = t("Beschrijf eerst kort wat je gegeten hebt."); focus = true; return }
        // Dezelfde beschrijving: haar lijst staat er nog, met de porties die de klant al aanpaste.
        if flow.nakijk?.beschrijving == invoer { flow.verwerking.fout = nil; focus = false; flow.naar(.klopt); return }
        // Dezelfde beschrijving opnieuw versturen hergebruikt de aanvraagcode: de server geeft dan het eerdere
        // antwoord terug in plaats van een tweede AI-aanvraag te verbruiken.
        let aanvraag = flow.verwerking.tekst == invoer ? flow.verwerking.aanvraag ?? UUID().uuidString.lowercased() : UUID().uuidString.lowercased()
        flow.verwerking = .init(bezig: true, aanvraag: aanvraag, tekst: invoer); focus = false
        defer { flow.verwerking.bezig = false }
        // Gaf de klant nog geen toestemming, dan gaat de beschrijving niet weg: eerst de vraag.
        guard await Toestemming.maaltijdAiAan(sessie) else { magNog = false; return }
        do {
            let uit: JSON = try await API(sessie: sessie).post("ai/meal", ["request_id": .tekst(aanvraag), "text": .tekst(invoer), "consent": true], wacht: 60)
            if uit["needsClarification"].bool == true { flow.verwerking.vraag = uit["question"].tekst ?? ""; flow.verwerking.aanvraag = nil; focus = true }
            else {
                flow.nakijk = VoedingNakijk(bron: .tekst, beschrijving: invoer, naam: uit["name"].tekst ?? "", items: uit["items"].lijst, note: uit["note"].tekst ?? "", confidence: uit["confidence"].tekst ?? "medium")
                // Veegde de klant intussen terug, dan blijft hij waar hij is: zijn lijst wacht achter dezelfde beschrijving.
                if flow.open, flow.pad.last?.stap == .tekst { flow.naar(.klopt) }
            }
        } catch {
            let f = error as? AppFout
            if f?.code == "AI_RESTART" || (f?.status != nil && f?.status != 409) { flow.verwerking.aanvraag = nil }
            flow.verwerking.fout = error.localizedDescription
        }
    }
}

/// "Klopt dit?": de herkende producten met hun porties. Een eigen stap, dus vegen gaat terug naar de beschrijving; de
/// lijst blijft intussen bewaard.
struct VoedingKloptBlad: View {
    @EnvironmentObject private var sessie: Sessie
    @ObservedObject var model: VoedingModel
    @ObservedObject var flow: VoedingFlow

    @State private var fout: String?
    @State private var bezig = false

    var body: some View {
        VoedingVenster(titel: t("Klopt dit?"), onder: flow.nakijk.map { meervoud($0.items.count, "{n} product herkend", "{n} producten herkend") }, bezig: bezig, sluit: { flow.sluit() }) {
            VStack(alignment: .leading, spacing: 12) {
                if let fout { VoedingMeldingRegel(tekst: fout) }
                if let lijst = flow.nakijk { nakijken(lijst) }
            }
            .padding(.top, 14)
        }
        .onAppear { wisNieuw() }
    }

    @ViewBuilder private func nakijken(_ lijst: VoedingNakijk) -> some View {
        VoedingNakijkLijst(flow: flow, bezig: bezig, laatsteWeg: t("Houd minstens één product over, of pas je beschrijving aan."), fout: $fout)
        VoedingStil(tekst: VoedingNakijkRegels.schatting(lijst.items) + (lijst.note.isEmpty ? "" : " \(lijst.note)"))
        VoedingLabel(tekst: t("Maaltijd")).padding(.top, 4)
        VoedingPillen(maaltijd: $flow.maaltijd)
        Toggle(isOn: Binding(get: { flow.nakijk?.remember ?? true }, set: { flow.nakijk?.remember = $0 })) {
            Text(t("Bewaar in Mijn maaltijden")).font(.tekst(16)).foregroundStyle(Kleur.tekst)
        }
        .tint(Kleur.accent).frame(minHeight: 44)
        Button(bezig ? t("Bezig…") : t("Toevoegen aan dag")) { Task { await bewaar() } }.buttonStyle(HoofdKnop()).disabled(bezig)
        VoedingStil(tekst: t("Samen {kcal} kcal", ["kcal": VoedingTekst.heel(VoedingNakijkRegels.kcal(lijst.items))])).multilineTextAlignment(.center).frame(maxWidth: .infinity)
        Button(t("Beschrijving aanpassen")) { flow.naar(.tekst) }.buttonStyle(VoedingLinkKnop()).disabled(bezig)
    }

    /// Het ingrediënt dat er net bij kwam, licht even op.
    private func wisNieuw() {
        guard flow.nieuwInLijst != nil else { return }
        Task { try? await Task.sleep(nanoseconds: 1_600_000_000); withAnimation { flow.nieuwInLijst = nil } }
    }

    private func bewaar() async {
        guard !bezig, let lijst = flow.nakijk else { return }
        let beurt = flow.beurt
        bezig = true; fout = nil
        do {
            let items = try VoedingNakijkRegels.tekstItems(lijst.items, lijst.confidence)
            let getypt = lijst.naam.trimmingCharacters(in: .whitespacesAndNewlines)
            let titel = getypt.isEmpty ? (items[0]["name"].tekst ?? "") : getypt
            guard !titel.isEmpty, titel.count <= 200 else { throw AppFout(t("Geef je maaltijd een naam van maximaal 200 tekens.")) }
            let dag = model.iso
            let data: JSON = ["datum": .tekst(dag), "maaltijd": .tekst(flow.maaltijd.rawValue), "items": .lijst(items), "photoUrl": nil,
                              "remember": .bool(lijst.remember), "name": .tekst(titel), "bron": "tekst"]
            // De registratie gaat onder een vast aanvraag-id: opnieuw proberen maakt niets dubbel.
            let bij: VoedingBij
            do {
                let (rij, wacht) = try await model.bewaarNieuw(data, dag: dag, aanvraag: lijst.bewaarId, sessie)
                bij = VoedingBij(aanvraag: lijst.bewaarId, dag: dag, id: wacht ? .null : rij["id"])
            } catch { throw AppFout(t("Nog niet opgeslagen: {fout} Probeer opnieuw; je maaltijd wordt niet dubbel toegevoegd.", ["fout": error.localizedDescription])) }
            model.netToegevoegd = flow.maaltijd
            await model.laad(sessie)
            flow.klaarMetLijst(lijst)
            flow.terug.toon(t("Toegevoegd")) { [model, sessie] in try await model.haalWeg([bij], sessie) }
        } catch { fout = error.localizedDescription; bezig = false; flow.mislukt(error.localizedDescription, beurt) }
    }
}
