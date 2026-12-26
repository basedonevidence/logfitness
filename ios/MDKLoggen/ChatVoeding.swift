// Jouw MDK'tje: voeding loggen vanuit de chat (vraag.js en meal-text-flow.js in de web-app).
//   - Het MDK'tje zet klaar wat de klant zei. Het blad "Voeding beschrijven" verwerkt die beschrijving meteen en
//     toont de producten met hun gram ("Klopt dit?"). Pas "Toevoegen aan dag" zet iets in het logboek, in exact de
//     vorm van de web-app (mealTextPayload: bron "tekst", maaltijd, items met source "openai").
//   - Een foto van eten gaat naar het gewone blad van een maaltijdfoto (FotoModel en FotoBlad).
//   - Na het bewaren krijgt de kaart in het gesprek de stand "gelogd" met naam, maaltijd, kcal en eiwit.
import SwiftUI
import Combine

/// Het blad met de beschrijving en de porties. Eén blad per chatscherm, zoals `blad` in vraag.js.
@MainActor
final class ChatVoedingStroom: ObservableObject {
    struct Maaltijd { var naam: String; var items: [JSON]; var note: String; var confidence: String }

    @Published var open = false
    /// De stap bovenop de beschrijving: "Klopt dit?" met de herkende producten. Vegen gaat terug naar de beschrijving.
    enum Stap: Hashable { case klopt }
    @Published var pad: [Stap] = []
    @Published var tekst = "" { didSet { bewaarTekst() } }
    @Published var maaltijd: Maaltijd?
    @Published var vraag = ""
    @Published var fout: String?
    @Published var bezig = false
    @Published var keuze = FotoModel.standaardMaaltijd()
    @Published var onthoud = true
    private var aanvraagId: String?
    private var verwerkt = ""
    private var sleutel = ""
    private var klaar = false
    /// Na het bewaren: wat er in de dag kwam (de data van de rij).
    var bewaard: (JSON) -> Void = { _ in }

    func koppel(_ sessie: Sessie) {
        guard sleutel.isEmpty, let wie = sessie.tokens?.userId else { return }
        sleutel = "mdk2-maaltijdtekst-\(wie)"
        tekst = UserDefaults.standard.string(forKey: sleutel) ?? ""
    }
    private func bewaarTekst() { if !sleutel.isEmpty { UserDefaults.standard.set(tekst, forKey: sleutel) } }

    func toon() { fout = nil; open = true }

    /// Een beschrijving die al gegeven is (in de chat): het blad opent en verwerkt ze meteen. Een eerdere, andere
    /// beschrijving in het blad wijkt.
    func verwerkTekst(_ nieuw: String, maaltijd voorkeur: String?, _ sessie: Sessie) {
        let invoer = nieuw.trimmingCharacters(in: .whitespacesAndNewlines)
        if invoer != tekst.trimmingCharacters(in: .whitespacesAndNewlines) { tekst = invoer; maaltijd = nil; pad = []; vraag = ""; fout = nil }
        open = true
        if let voorkeur, ChatRegels.maaltijden.contains(voorkeur) { keuze = voorkeur }
        if maaltijd != nil { pad = [.klopt] } else if invoer.count >= 3 { Task { await verwerk(sessie) } }
    }

    func verwerk(_ sessie: Sessie) async {
        guard !bezig else { return }
        let invoer = tekst.trimmingCharacters(in: .whitespacesAndNewlines)
        guard invoer.count >= 3 else { fout = t("Beschrijf eerst kort wat je gegeten hebt."); return }
        // Dezelfde beschrijving: haar lijst staat er nog, met de porties die de klant al aanpaste.
        if maaltijd != nil, invoer == verwerkt { fout = nil; pad = [.klopt]; return }
        // Dezelfde beschrijving opnieuw versturen hergebruikt de aanvraagcode: de server geeft dan het eerdere
        // antwoord terug in plaats van een tweede AI-aanvraag te verbruiken.
        // Wat er nog van een andere beschrijving stond, gaat weg: mislukt deze, dan mag haar lijst hier niet verschijnen.
        if invoer != verwerkt || aanvraagId == nil { aanvraagId = UUID().uuidString.lowercased(); verwerkt = invoer; maaltijd = nil }
        bezig = true; fout = nil; vraag = ""
        defer { bezig = false }
        do {
            // Heeft de klant de AI-herkenning uitgezet (pagina Meer), dan gaat de beschrijving niet weg.
            if !(await Toestemming.maaltijdAiAan(sessie)) { throw AppFout(Toestemming.maaltijdAiUit) }
            let uit: JSON = try await API(sessie: sessie).post("ai/meal", ["request_id": .tekst(aanvraagId ?? ""), "text": .tekst(invoer), "consent": true], wacht: 60)
            if uit["needsClarification"].bool == true { vraag = uit["question"].tekst ?? ""; aanvraagId = nil }
            else {
                maaltijd = Maaltijd(naam: uit["name"].tekst ?? "", items: uit["items"].lijst, note: uit["note"].tekst ?? "", confidence: uit["confidence"].tekst ?? "medium")
                pad = [.klopt]
            }
        } catch {
            let f = error as? AppFout
            if f?.code == "AI_RESTART" || (f?.status != nil && f?.status != 409) { aanvraagId = nil }
            fout = error.localizedDescription
        }
    }

    // MARK: de lijst nakijken (meal-review-model.js)

    static let waarden = ["kcal", "eiwit", "vet", "kh", "vezels"]

    /// Een grotere portie betekent evenredig meer voedingswaarde. Alleen grammen schalen mee. De klant heeft deze
    /// portie dan zelf gecontroleerd: ze telt niet langer als schatting.
    func zet(_ plek: Int, _ veld: String, _ waarde: Double) {
        guard var m = maaltijd, m.items.indices.contains(plek) else { return }
        var item = VoedingNakijkRegels.schaal(m.items[plek], veld, waarde)
        item["edited"] = true
        m.items[plek] = item
        maaltijd = m
    }
    func zetNaam(_ plek: Int, _ naam: String) {
        guard var m = maaltijd, m.items.indices.contains(plek) else { return }
        m.items[plek]["name"] = .tekst(String(naam.prefix(200)))
        maaltijd = m
    }
    func haalWeg(_ plek: Int) {
        guard var m = maaltijd, m.items.indices.contains(plek) else { return }
        if m.items.count == 1 { fout = t("Houd minstens één product over, of pas je beschrijving aan."); return }
        m.items.remove(at: plek); maaltijd = m; fout = nil
    }

    var schatting: String {
        let aantal = (maaltijd?.items ?? []).filter { $0["edited"].bool != true }.count
        if aantal == 0 { return t("Je hebt alle porties zelf gecontroleerd.") }
        return meervoud(aantal, "Eén portie is een schatting. Controleer ze en pas aan waar nodig.", "{n} porties zijn schattingen. Controleer ze en pas aan waar nodig.")
    }
    var kcal: Double { (maaltijd?.items ?? []).reduce(0) { $0 + ($1["kcal"].getal ?? 0) } }

    /// De rij zoals mealTextPayload ze maakt: datum, maaltijd, items, photoUrl null, remember, name, bron "tekst".
    static func payload(datum: String, maaltijd: String, naam: String, items: [JSON], onthoud: Bool, confidence: String) throws -> JSON {
        guard ChatRegels.maaltijden.contains(maaltijd) else { throw AppFout(t("Kies een maaltijdtype.")) }
        guard !items.isEmpty else { throw AppFout(t("Er is geen ingrediënt om toe te voegen.")) }
        let schoon: [JSON] = try items.map { item in
            let n = (item["name"].tekst ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            guard !n.isEmpty, n.count <= 200 else { throw AppFout(t("Geef elk product een naam van maximaal 200 tekens.")) }
            var rij: JSON = ["name": .tekst(n), "source": "openai", "confidence": .tekst(confidence.isEmpty ? "medium" : confidence), "edited": .bool(item["edited"].bool == true)]
            for veld in ["grams"] + waarden {
                guard let w = item[veld].getal, w.isFinite, w >= 0, w <= 50_000, !(veld == "grams" && w == 0) else { throw AppFout(t("Controleer de porties en voedingswaarden voor je toevoegt.")) }
                rij[veld] = .getal(w)
            }
            return rij
        }
        let getypt = naam.trimmingCharacters(in: .whitespacesAndNewlines)
        let titel = getypt.isEmpty ? (schoon[0]["name"].tekst ?? "") : getypt
        guard !titel.isEmpty, titel.count <= 200 else { throw AppFout(t("Geef je maaltijd een naam van maximaal 200 tekens.")) }
        return ["datum": .tekst(datum), "maaltijd": .tekst(maaltijd), "items": .lijst(schoon), "photoUrl": nil, "remember": .bool(onthoud), "name": .tekst(titel), "bron": "tekst"]
    }

    func bewaar(_ sessie: Sessie) async {
        guard !bezig, let m = maaltijd, let wie = sessie.tokens?.userId else { return }
        let van = verwerkt
        bezig = true; fout = nil
        defer { bezig = false }
        do {
            let datum = Opmaak.iso(Date())
            let data = try Self.payload(datum: datum, maaltijd: keuze, naam: m.naam, items: m.items, onthoud: onthoud, confidence: m.confidence)
            if aanvraagId == nil { aanvraagId = UUID().uuidString.lowercased() }
            // Dezelfde aanvraagcode bij een tweede tik levert dezelfde rij op in plaats van een tweede maaltijd.
            do { _ = try await API(sessie: sessie).bewaar(tabel: "nutrition_logs", rij: ["user_id": .tekst(wie), "log_date": .tekst(datum), "request_id": .tekst(aanvraagId ?? ""), "data": data]) }
            catch { throw AppFout(t("Nog niet opgeslagen: {fout} Probeer opnieuw; je maaltijd wordt niet dubbel toegevoegd.", ["fout": error.localizedDescription])) }
            NotificationCenter.default.post(name: .voedingGewijzigd, object: nil)
            bewaard(data)
            // Begon de klant intussen aan een andere beschrijving, dan blijft die staan.
            guard van == tekst.trimmingCharacters(in: .whitespacesAndNewlines) else { return }
            klaar = true
            if open { open = false } else { naSluiten() }
        } catch { fout = error.localizedDescription }
    }

    /// Het blad is dicht. Kwam de maaltijd in de dag, dan begint het de volgende keer leeg.
    func naSluiten() {
        guard klaar else { return }
        klaar = false; pad = []; tekst = ""; maaltijd = nil; vraag = ""; verwerkt = ""; aanvraagId = nil
    }
}

/// Het blad zelf: eerst "Wat heb je gegeten?", na het verwerken "Klopt dit?" met de porties als volgende stap.
struct ChatPortieBlad: View {
    @EnvironmentObject private var sessie: Sessie
    @ObservedObject var stroom: ChatVoedingStroom
    @FocusState private var focus: Bool
    @State private var open: Set<Int> = []

    var body: some View {
        NavigationStack(path: $stroom.pad) {
            stap(t("Voeding beschrijven"), t("Wat heb je gegeten?")) {
                if !stroom.vraag.isEmpty { Text(stroom.vraag).font(.tekst(15)).foregroundStyle(Kleur.accent) }
                melding
                invoer
            }
            .onAppear { if stroom.maaltijd == nil, !stroom.bezig { focus = true } }
            .navigationDestination(for: ChatVoedingStroom.Stap.self) { _ in
                stap(meervoud(stroom.maaltijd?.items.count ?? 0, "{n} product herkend", "{n} producten herkend"), t("Klopt dit?"), terug: t("Wat heb je gegeten?")) { melding; nakijken }
            }
        }
        .presentationDetents([.large]).presentationDragIndicator(.visible).presentationCornerRadius(24)
        .preferredColorScheme(.dark)
    }

    private func stap<Inhoud: View>(_ boven: String, _ titel: String, terug: String? = nil, @ViewBuilder _ inhoud: () -> Inhoud) -> some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                if let terug { HStack(alignment: .top) { PaginaTerugKnop(naar: terug) { stroom.pad = [] }.disabled(stroom.bezig); Spacer(minLength: 8); kruis } }
                HStack(alignment: .top) {
                    VStack(alignment: .leading, spacing: 10) {
                        Eyebrow(tekst: boven)
                        Text(titel.uppercased()).font(.kop(32)).foregroundStyle(Kleur.tekst).fixedSize(horizontal: false, vertical: true).accessibilityAddTraits(.isHeader)
                    }
                    Spacer(minLength: 8)
                    if terug == nil { kruis }
                }
                inhoud()
            }
            .padding(.horizontal, 20).padding(.top, 22).padding(.bottom, 30)
        }
        .scrollDismissesKeyboard(.interactively)
        .stapInBlad(Color(hex: 0x111111), bezig: terug != nil && stroom.bezig)
    }

    private var kruis: some View {
        Button { stroom.open = false } label: { Image(systemName: "xmark").font(.system(size: 18)).foregroundStyle(Kleur.dim).frame(width: 44, height: 44).contentShape(Rectangle()) }
            .buttonStyle(.plain).accessibilityLabel(t("Sluiten"))
    }

    @ViewBuilder private var melding: some View {
        if let fout = stroom.fout { Text(fout).font(.tekst(14)).foregroundStyle(Color(hex: 0xffb8ad)).fixedSize(horizontal: false, vertical: true) }
        else if stroom.bezig, stroom.maaltijd == nil { Text(t("Je beschrijving wordt verwerkt…")).font(.tekst(14)).foregroundStyle(Kleur.dim) }
    }

    @ViewBuilder private var invoer: some View {
        Text(t("Beschrijf wat je gegeten of gedronken hebt. Hoeveelheden mogen bij benadering.")).font(.tekst(14)).foregroundStyle(Kleur.dim).fixedSize(horizontal: false, vertical: true)
        ZStack(alignment: .topLeading) {
            if stroom.tekst.isEmpty { Text(t("2 boterhammen met kaas, een banaan en een koffie met melk.")).font(.tekst(16)).foregroundStyle(Kleur.dim.opacity(0.7)).padding(.horizontal, 14).padding(.vertical, 14).allowsHitTesting(false) }
            TextEditor(text: $stroom.tekst).font(.tekst(16)).foregroundStyle(Kleur.tekst).tint(Kleur.accent).scrollContentBackground(.hidden)
                .focused($focus).disabled(stroom.bezig).padding(.horizontal, 9).padding(.vertical, 6).frame(minHeight: 120)
                .accessibilityLabel(t("Beschrijf wat je gegeten of gedronken hebt"))
                .onChange(of: stroom.tekst) { if stroom.tekst.count > 1000 { stroom.tekst = String(stroom.tekst.prefix(1000)) } }
        }
        .background(Kleur.veld).clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(focus ? Kleur.accent : Kleur.lijn, lineWidth: 1))
        Button(stroom.bezig ? t("Bezig met verwerken…") : t("Verwerk mijn voeding")) { focus = false; Task { await stroom.verwerk(sessie) } }
            .buttonStyle(HoofdKnop()).disabled(stroom.bezig)
    }

    @ViewBuilder private var nakijken: some View {
        let items = stroom.maaltijd?.items ?? []
        ForEach(Array(items.enumerated()), id: \.offset) { plek, item in ingredient(plek, item) }
        Text(stroom.schatting + ((stroom.maaltijd?.note ?? "").isEmpty ? "" : " \(stroom.maaltijd?.note ?? "")")).font(.tekst(14)).foregroundStyle(Kleur.dim).fixedSize(horizontal: false, vertical: true)
        Text(t("Maaltijd")).font(.tekst(14)).foregroundStyle(Kleur.dim).padding(.top, 2)
        HStack(spacing: 8) {
            ForEach(ChatRegels.maaltijden, id: \.self) { soort in
                let gekozen = stroom.keuze == soort
                Button { stroom.keuze = soort } label: {
                    Text(ChatRegels.maaltijd[soort] ?? soort).font(.tekst(14, .medium)).lineLimit(1).minimumScaleFactor(0.8)
                        .foregroundStyle(gekozen ? Kleur.accent : Kleur.tekst).frame(maxWidth: .infinity, minHeight: 46)
                        .background(gekozen ? Kleur.accent.opacity(0.12) : Color(hex: 0x171717)).clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                        .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(gekozen ? Kleur.accent : Kleur.lijn, lineWidth: 1))
                }
                .buttonStyle(.plain).accessibilityAddTraits(gekozen ? .isSelected : [])
            }
        }
        Button { stroom.onthoud.toggle() } label: {
            HStack(spacing: 10) {
                Image(systemName: stroom.onthoud ? "checkmark.square.fill" : "square").font(.system(size: 20)).foregroundStyle(stroom.onthoud ? Kleur.accent : Kleur.dim).accessibilityHidden(true)
                Text(t("Bewaar in Mijn maaltijden")).font(.tekst(15)).foregroundStyle(Kleur.dim)
            }
            .frame(minHeight: 44, alignment: .leading).contentShape(Rectangle())
        }
        .buttonStyle(.plain).accessibilityLabel(t("Bewaar in Mijn maaltijden")).accessibilityValue(stroom.onthoud ? t("Aan") : t("Uit")).accessibilityAddTraits(.isToggle)
        Button { Task { await stroom.bewaar(sessie) } } label: {
            HStack(spacing: 10) { Text(stroom.bezig ? t("Bezig…") : t("Toevoegen aan dag")); Text(t("{kcal} kcal", ["kcal": Opmaak.getal(stroom.kcal, decimalen: 0)])).opacity(0.7) }
        }
        .buttonStyle(HoofdKnop()).disabled(stroom.bezig)
        Button { stroom.fout = nil; stroom.pad = [] } label: {
            Text(t("Beschrijving aanpassen")).font(.tekst(14)).underline().foregroundStyle(Kleur.dim).frame(maxWidth: .infinity, minHeight: 44)
        }
        .buttonStyle(.plain).disabled(stroom.bezig)
    }

    private func ingredient(_ plek: Int, _ item: JSON) -> some View {
        let naam = item["name"].tekst ?? "", gram = item["grams"].getal ?? 1
        let boven = max(1000, gram.rounded(.up))
        return VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .firstTextBaseline, spacing: 10) {
                Text(naam).font(.tekst(16, .semibold)).foregroundStyle(Kleur.tekst).fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity, alignment: .leading)
                Text("\(Int((item["kcal"].getal ?? 0).rounded())) kcal").font(.tekst(15, .medium)).foregroundStyle(Kleur.accent).lineLimit(1).fixedSize()
                Button { stroom.haalWeg(plek); open = [] } label: { Image(systemName: "xmark").font(.system(size: 14)).foregroundStyle(Kleur.dim).frame(width: 44, height: 44).contentShape(Rectangle()) }
                    .buttonStyle(.plain).accessibilityLabel(t("Verwijder {naam}", ["naam": naam]))
            }
            Text(VoedingTekst.macros(Macro(kcal: 0, eiwit: item["eiwit"].getal ?? 0, vet: item["vet"].getal ?? 0, kh: item["kh"].getal ?? 0, vezels: 0), vezels: false)).font(.tekst(14)).foregroundStyle(Kleur.dim)
            HStack(spacing: 10) {
                Slider(value: Binding(get: { min(gram, boven) }, set: { stroom.zet(plek, "grams", max(1, $0.rounded())) }), in: 1...boven)
                    .tint(Kleur.accent).accessibilityLabel(t("Portie {naam}", ["naam": naam])).accessibilityValue(t("{n} gram", ["n": FotoGetal.toon(gram)]))
                ChatGetalVeld(waarde: gram, minimum: 1, label: t("Gram {naam}", ["naam": naam])) { stroom.zet(plek, "grams", $0) }.frame(width: 84)
                Text("g").font(.tekst(15)).foregroundStyle(Kleur.dim)
            }
            Button { if open.contains(plek) { open.remove(plek) } else { open.insert(plek) } } label: {
                HStack(spacing: 8) {
                    Image(systemName: open.contains(plek) ? "chevron.down" : "chevron.right").font(.system(size: 11, weight: .semibold)).accessibilityHidden(true)
                    Text(t("Voedingswaarden aanpassen")).font(.tekst(14))
                }
                .foregroundStyle(Kleur.dim).frame(minHeight: 44, alignment: .leading).contentShape(Rectangle())
            }
            .buttonStyle(.plain).accessibilityValue(open.contains(plek) ? t("Open") : t("Dicht"))
            if open.contains(plek) {
                Text(t("Naam")).font(.tekst(13)).foregroundStyle(Kleur.dim)
                TextField("", text: Binding(get: { stroom.maaltijd?.items.indices.contains(plek) == true ? (stroom.maaltijd?.items[plek]["name"].tekst ?? "") : "" }, set: { stroom.zetNaam(plek, $0) }))
                    .autocorrectionDisabled().chatVeld().accessibilityLabel(t("Naam"))
                LazyVGrid(columns: [GridItem(.flexible(), spacing: 10), GridItem(.flexible(), spacing: 10)], alignment: .leading, spacing: 10) {
                    ForEach(ChatVoedingStroom.waarden, id: \.self) { veld in
                        VStack(alignment: .leading, spacing: 6) {
                            Text(VoedingNakijkRegels.label(veld)).font(.tekst(13)).foregroundStyle(Kleur.dim)
                            ChatGetalVeld(waarde: item[veld].getal ?? 0, minimum: 0, label: "\(VoedingNakijkRegels.label(veld)) \(naam)") { stroom.zet(plek, veld, $0) }
                        }
                    }
                }
            }
        }
        .padding(14)
        .background(Color(hex: 0x171717)).clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(Kleur.lijn, lineWidth: 1))
    }
}

/// Een getalveld dat tijdens het typen niet onder de vingers verandert: de lijst krijgt elke geldige waarde, het veld
/// zelf toont pas de berekende waarde wanneer de klant het verlaat.
struct ChatGetalVeld: View {
    let waarde: Double
    let minimum: Double
    let label: String
    let zet: (Double) -> Void
    @State private var tekst = ""
    @FocusState private var actief: Bool

    var body: some View {
        TextField("", text: $tekst).keyboardType(.decimalPad).focused($actief)
            .onAppear { tekst = Getal.veld(waarde) }
            .onChange(of: waarde) { if !actief { tekst = Getal.veld(waarde) } }
            .onChange(of: actief) { if !actief { tekst = Getal.veld(waarde) } }
            .onChange(of: tekst) {
                guard actief, let getal = Getal.lees(tekst), getal >= minimum, getal <= 50000, getal != waarde else { return }
                zet(getal)
            }
            .chatVeld().accessibilityLabel(label)
    }
}

extension View {
    /// Een invoerveld in de chat: minstens 16 punt en 44 punt hoog.
    func chatVeld() -> some View {
        font(.tekst(16)).foregroundStyle(Kleur.tekst).tint(Kleur.accent)
            .padding(.horizontal, 10).frame(minHeight: 44)
            .background(Kleur.veld).clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).stroke(Kleur.lijn, lineWidth: 1))
    }
}

/// Een foto van eten: het gewone blad van een maaltijdfoto doet het werk (upload, herkenning, porties nakijken).
/// Wat er bewaard werd, onthoudt deze stroom, zodat de kaart in het gesprek het kan tonen.
@MainActor
final class ChatFotoStroom: ObservableObject {
    let model: FotoModel
    /// De actie waar het blad nu bij hoort, en de beelden die al naar het blad gingen.
    var actie: ChatActieSleutel?
    var gestart: Set<ChatActieSleutel> = []
    private var laatste: JSON?
    private var kijker: AnyCancellable?
    var bewaard: (ChatActieSleutel, JSON) -> Void = { _, _ in }

    private final class Doos { weak var stroom: ChatFotoStroom? }

    init(sessie: Sessie) {
        let doos = Doos()
        // Het fotomodel roept `klaar` op de hoofdthread, na het bewaren.
        model = FotoModel(sessie: sessie, klaar: { _ in doos.stroom?.klaar() })
        doos.stroom = self
        // Tijdens het bewaren zet het fotomodel de bewaarde rij in zijn concept; daarna begint het opnieuw.
        kijker = model.$concept.sink { [weak self] concept in if let p = concept.payload { self?.laatste = p } }
    }

    private func klaar() {
        guard let a = actie, let data = laatste else { return }
        actie = nil; laatste = nil
        bewaard(a, data)
    }

    /// Het blad openen voor deze actie. Met het beeld van de klant start het blad; anders gaat een foto die nog
    /// klaarstaat verder. Geeft false als er geen foto meer klaarstaat.
    func open(_ a: ChatActieSleutel, beeld: UIImage?) -> Bool {
        actie = a
        if let beeld, !gestart.contains(a) {
            gestart.insert(a)
            Task { await model.kies(beeld) }
            return true
        }
        if model.concept.wacht || model.concept.items != nil || model.bezig { Task { await model.hervat() }; return true }
        actie = nil
        return false
    }
}

/// Houdt het fotoblad in de gaten (het fotomodel is een eigen ObservableObject).
struct ChatFotoBladHouder: ViewModifier {
    @ObservedObject var model: FotoModel
    func body(content: Content) -> some View {
        content.sheet(isPresented: $model.bladOpen) { FotoBlad(model: model) }
    }
}
