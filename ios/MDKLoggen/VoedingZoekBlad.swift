// Alles achter de plus van een maaltijd. Het eerste blad (VoedingEtenBlad.swift) toont zoeken en de vier manieren. Wat je
// daar kiest, schuift er als een stap bovenop (VoedingFlow.pad): de portie, een recept, een eigen maaltijd, een
// streepjescode, een bewaarde maaltijd of beschrijven in woorden (VoedingAIBlad.swift). Naar rechts vegen, of de knop
// bovenaan, gaat één stap terug, dus altijd weer naar de vier keuzes (Max, 23/12/2026).
import SwiftUI
import PhotosUI

/// Een maaltijd die de klant nakijkt na een beschrijving of een foto (meal-review-model.js).
struct VoedingNakijk {
    enum Bron { case tekst, foto }
    var bron: Bron
    /// De beschrijving waar deze lijst uit kwam: dezelfde woorden opnieuw verwerken toont ze gewoon weer, met de porties
    /// die de klant al aanpaste.
    var beschrijving = ""
    var naam: String
    var items: [JSON]
    var note = ""
    var confidence = "medium"
    var remember = true
    /// Het aanvraag-id waarmee de maaltijd bewaard wordt: opnieuw proberen maakt geen tweede rij.
    var bewaarId = UUID().uuidString.lowercased()
}

@MainActor
final class VoedingFlow: ObservableObject {
    enum Stap: Hashable { case eten, portie, recept, eigen, streepjescode, scanner, maaltijden, tekst, klopt }
    /// Een stap bovenop het eerste blad, met de naam van het scherm waar ze vandaan komt ("‹ Lunch").
    struct Plek: Hashable { let stap: Stap; let van: String }
    struct Opbouw { var items: [JSON]; var naam = ""; var bewaren = true }
    /// Merkproducten: pas na een tik gezocht, en onthouden zolang het blad open is.
    enum Merk { case bezig, fout(String), klaar([Voedingsmiddel], String) }

    @Published var open = false
    /// De stappen bovenop het eerste blad. Leeg: zoeken en de vier manieren.
    @Published var pad: [Plek] = [] {
        // Terug naar de lijst die de klant nakeek, zonder een ingrediënt te kiezen.
        didSet { if voorLijst, !pad.contains(where: { $0.stap == .eten }) { voorLijst = false; vraag = "" } }
    }
    private var stap: Stap { pad.last?.stap ?? .eten }
    @Published var maaltijd = Maaltijd.nu
    /// Wat de klant zocht, blijft staan als hij een portie kiest en terugkomt.
    @Published var vraag = ""
    @Published var merk: [String: Merk] = [:]
    /// "Maak een maaltijd": de items verzamelen zich hier tot de klant ze als één registratie bewaart.
    @Published var opbouw: Opbouw?
    /// Wat de klant aantikte om de portie te kiezen, en het blad waar hij vandaan kwam.
    @Published private(set) var keuze: VoedingKeuze?
    @Published private(set) var recept: VoedingRecept?
    /// De portie van dit recept van vorige keer ("large").
    private(set) var receptPortie: String?
    private(set) var vanuit = Stap.eten
    @Published var nakijk: VoedingNakijk?
    /// De klant zoekt een ingrediënt voor de lijst die hij nakijkt: het gaat naar die lijst, niet naar de dag.
    @Published var voorLijst = false
    /// De beschrijving in woorden blijft staan tot ze bewaard is.
    @Published var beschrijving = ""
    /// Wat er met die beschrijving loopt. Gaat de klant terug en komt hij weer binnen, dan loopt het gewoon door: er
    /// vertrekt geen tweede aanvraag, en een laat antwoord overschrijft niets.
    struct Verwerking { var bezig = false; var vraag = ""; var fout: String?; var aanvraag: String?; var tekst = "" }
    @Published var verwerking = Verwerking()
    /// Wat de klant bij "Eigen maaltijd" invulde, blijft ook staan.
    struct Eigen: Equatable { var naam = "", gram = "", kcal = "", eiwit = "", kh = "", vet = "", vezels = "" }
    @Published var eigen = Eigen()
    /// Zo staat ze al in Mijn maaltijden: wie van de portie terugkomt en niets wijzigt, bewaart geen tweede.
    var eigenBewaard: Eigen?
    /// De klant koos "Foto": de gedeelde fotostroom opent bovenop dit blad, zodat annuleren hier terugkomt.
    @Published var fotoVraag = 0
    /// De code die de camera las, voor het blad Streepjescode.
    @Published var gescand: String?
    var nieuwInLijst: Int?
    /// "Toegevoegd · Zet terug": hoort bij het blad en bij de pagina eronder.
    let terug = VoedingTerug()

    /// Iets losses toevoegen aan de dag; niet aan een maaltijd in opbouw of aan de lijst die de klant nakijkt.
    var los: Bool { opbouw == nil && !voorLijst }
    /// Hoe vaak het blad openging. Liep er nog iets toen de klant het sloot, dan raakt dat het volgende niet.
    private(set) var beurt = 0

    func start(_ maaltijd: Maaltijd) {
        beurt += 1
        if !verwerking.bezig { verwerking.vraag = ""; verwerking.fout = nil }
        self.maaltijd = maaltijd; voorLijst = false; pad = []; vraag = ""; gescand = nil; open = true
    }
    /// Een stap verder. Ligt die al onderaan de stapel (of is het het eerste blad), dan ga je ernaar terug.
    func naar(_ nieuw: Stap) {
        if nieuw == .eten, !voorLijst { pad = []; return }
        if nieuw == .eigen, eigen == eigenBewaard { eigen = Eigen(); eigenBewaard = nil }
        if let plek = pad.lastIndex(where: { $0.stap == nieuw }) { pad = Array(pad[...plek]) } else { pad.append(Plek(stap: nieuw, van: naamNu)) }
    }
    func stapTerug() { if !pad.isEmpty { pad.removeLast() } }
    func sluit() { open = false; voorLijst = false }
    /// Staat de klant nog op deze stap van hetzelfde blad?
    func staatOp(_ stap: Stap, _ deze: Int) -> Bool { open && deze == beurt && self.stap == stap }
    /// Iets staat in de dag: het blad gaat dicht, als het nog hetzelfde is.
    func klaar(_ deze: Int) { if deze == beurt { sluit() } }
    /// Bewaren lukte niet. Sloot de klant het blad al, dan leest hij het onderaan de pagina.
    func mislukt(_ zin: String, _ deze: Int) { if !open || deze != beurt { terug.toon(zin) } }
    /// De beschreven maaltijd staat in de dag. De lijst blijft in beeld tot het blad dicht is. Sloot de klant het al, of
    /// beschreef hij intussen iets anders, dan gaat enkel weg wat bewaard is.
    func klaarMetLijst(_ lijst: VoedingNakijk) {
        guard nakijk?.bewaarId == lijst.bewaarId else { return }
        if open, stap == .klopt { wisNaSluiten = true; sluit() } else { wisLijst() }
    }
    func naSluiten() { if wisNaSluiten { wisNaSluiten = false; pad = []; wisLijst() } }
    private var wisNaSluiten = false
    private func wisLijst() {
        if nakijk?.beschrijving == beschrijving.trimmingCharacters(in: .whitespacesAndNewlines) { beschrijving = ""; verwerking = Verwerking() }
        nakijk = nil
    }
    /// Het kruisje: wie een ingrediënt zocht voor zijn lijst, komt terug bij die lijst.
    func kruis() { if voorLijst { naarLijst(nil) } else { sluit() } }

    /// Hoe het bovenste scherm heet, voor de terugknop van wat erop komt.
    private var naamNu: String {
        switch stap {
        case .eten: return voorLijst ? t("Ingrediënt toevoegen") : opbouw != nil ? t("Maaltijd samenstellen") : maaltijd.label
        case .maaltijden: return t("Mijn maaltijden")
        case .streepjescode: return t("Streepjescode")
        case .eigen: return t("Eigen maaltijd")
        case .tekst: return t("Wat heb je gegeten?")
        case .klopt: return t("Klopt dit?")
        case .portie, .recept, .scanner: return t("Terug")
        }
    }

    /// Een product uit de lijst; `vorige` is wat de klant er de laatste keer van logde.
    func kies(_ product: Voedingsmiddel, vorige: JSON? = nil) {
        guard let recept = product.recept else { kies(VoedingKeuze(product: product, vorige: vorige)); return }
        // De portie van een recept staat in de code van het item: "<recept>:large".
        receptPortie = vorige?["sourceId"].tekst?.split(separator: ":").last.map(String.init)
        self.recept = recept; naar(.recept)
    }
    func kies(_ keuze: VoedingKeuze, vanuit: Stap = .eten) { self.keuze = keuze; self.vanuit = vanuit; naar(.portie) }

    /// Het gekozen ingrediënt gaat naar de lijst die de klant nakijkt; het blad van die lijst komt terug.
    func naarLijst(_ item: JSON?) {
        voorLijst = false; vraag = ""
        if var gekozen = item, var lijst = nakijk, lijst.items.count < 30 {
            gekozen["toegevoegd"] = true
            lijst.items.append(gekozen); nakijk = lijst; nieuwInLijst = lijst.items.count - 1
        }
        naar(.klopt)
    }
}

struct VoedingFlowBlad: View {
    @EnvironmentObject private var sessie: Sessie
    @ObservedObject var model: VoedingModel
    @ObservedObject var flow: VoedingFlow
    @ObservedObject var foto: FotoModel
    @State private var fotoKiezen = false

    var body: some View {
        NavigationStack(path: $flow.pad) {
            VoedingEten(model: model, flow: flow, fotoWacht: foto.concept.wacht).stapInBlad()
                .navigationDestination(for: VoedingFlow.Plek.self) { plek in
                    inhoud(plek.stap).environment(\.stapTerug, StapTerug(naam: plek.van) { flow.stapTerug() }).stapInBlad()
                }
        }
        // De foto opent bovenop dit blad: wie annuleert of ze sluit, staat weer bij de vier keuzes.
        .onChange(of: flow.fotoVraag) { if foto.tik() { fotoKiezen = true } }
        .modifier(FotoKiezer(open: $fotoKiezen, model: foto))
        .sheet(isPresented: $foto.bladOpen) { FotoBlad(model: foto).environmentObject(sessie) }
        .overlay(alignment: .bottom) { VoedingTerugBalk(terug: flow.terug) }
        .presentationDetents([.large]).presentationDragIndicator(.visible)
        .presentationBackground(VoedingKleur.blad).presentationCornerRadius(22)
    }

    @ViewBuilder private func inhoud(_ stap: VoedingFlow.Stap) -> some View {
        switch stap {
        case .eten: VoedingEten(model: model, flow: flow)
        case .portie: if let keuze = flow.keuze { VoedingPortie(model: model, flow: flow, keuze: keuze) }
        case .recept: if let recept = flow.recept { VoedingReceptPortie(model: model, flow: flow, recept: recept, portie: flow.receptPortie) }
        case .eigen: VoedingEigenMaaltijd(model: model, flow: flow)
        case .streepjescode: VoedingStreepjescode(flow: flow)
        case .scanner: VoedingScanScherm { gelezen in flow.gescand = gelezen; flow.naar(.streepjescode) }
        case .maaltijden: VoedingMaaltijdKies(model: model, flow: flow)
        case .tekst: VoedingTekstBlad(flow: flow)
        case .klopt: VoedingKloptBlad(model: model, flow: flow)
        }
    }
}

extension View {
    /// Een stap in een blad: geen titelbalk van iOS, en vegen naar rechts gaat terug, behalve terwijl ze iets bewaart.
    func stapInBlad(_ kleur: Color = VoedingKleur.blad, bezig: Bool = false) -> some View {
        background(kleur.ignoresSafeArea()).terugVegen(eerst: bezig ? { false } : nil).toolbar(.hidden, for: .navigationBar)
    }
}

// MARK: eigen maaltijd

/// Staat los van de zoekdatabank: dit blijft in de persoonlijke bibliotheek van deze klant.
struct VoedingEigenMaaltijd: View {
    @EnvironmentObject private var sessie: Sessie
    @Environment(\.dynamicTypeSize) private var letters
    @ObservedObject var model: VoedingModel
    @ObservedObject var flow: VoedingFlow

    @State private var bezig = false
    @State private var melding: VoedingMelding?
    @FocusState private var focus: Bool

    var body: some View {
        VoedingVenster(titel: t("Eigen maaltijd"), bezig: bezig, sluit: { flow.sluit() }) {
            VoedingLabel(tekst: t("Naam")).padding(.top, 14).padding(.bottom, 6)
            TextField(t("Bv. mama's lasagne"), text: $flow.eigen.naam).focused($focus).voedingVeld().accessibilityLabel(t("Naam"))
                .onChange(of: flow.eigen.naam) { if flow.eigen.naam.count > 200 { flow.eigen.naam = String(flow.eigen.naam.prefix(200)) }; wisFout() }
            VoedingStil(tekst: t("Vul in wat voor één portie geldt. Staat het op de verpakking per 100 gram, neem dan 100 als portie. Staan er geen vezels op, laat het veld leeg; we rekenen dan met 0.")).padding(.top, 14)
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 12), count: letters.isAccessibilitySize ? 1 : 2), spacing: 12) {
                veld(t("Portie (g)"), $flow.eigen.gram, t("bv. {getal}", ["getal": "350"]), heel: true); veld(t("Kcal"), $flow.eigen.kcal, t("bv. {getal}", ["getal": "520"]), heel: true)
                veld(t("Eiwit (g)"), $flow.eigen.eiwit, t("bv. {getal}", ["getal": VoedingTekst.komma(32.5)])); veld(t("Koolhydraten (g)"), $flow.eigen.kh, t("bv. {getal}", ["getal": "45"]))
                veld(t("Vet (g)"), $flow.eigen.vet, t("bv. {getal}", ["getal": "18"])); veld(t("Vezels (g)"), $flow.eigen.vezels, t("bv. {getal}", ["getal": "6"]))
            }
            .padding(.top, 14)
            if let melding { VoedingMeldingRegel(tekst: melding.tekst, soort: melding.soort).padding(.top, 14) }
            Button(t("Bewaren en loggen")) { Task { await bewaar(daarnaLoggen: true) } }.buttonStyle(HoofdKnop()).disabled(bezig).padding(.top, 20)
            Button(t("Alleen bewaren in Mijn maaltijden")) { Task { await bewaar(daarnaLoggen: false) } }.buttonStyle(VoedingLinkKnop()).disabled(bezig).padding(.top, 4)
        }
        // Wie terugkomt van de portie, krijgt niet meteen het toetsenbord voor zijn neus.
        .onAppear { if flow.eigen == VoedingFlow.Eigen() { focus = true } }
    }

    private func wisFout() { if melding?.soort == .fout { melding = nil } }

    private func veld(_ label: String, _ tekst: Binding<String>, _ voorbeeld: String, heel: Bool = false) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            VoedingLabel(tekst: label)
            TextField(voorbeeld, text: tekst).keyboardType(heel ? .numberPad : .decimalPad).voedingVeld().accessibilityLabel(label)
                .onChange(of: tekst.wrappedValue) { wisFout() }
        }
    }

    /// Leest het formulier uit. Geeft een tekst terug bij een fout, anders het maaltijditem.
    private func lees() -> Result<JSON, AppFout> {
        let van = flow.eigen, schoon = van.naam.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !schoon.isEmpty else { return .failure(AppFout(t("Geef je maaltijd een naam."))) }
        func getal(_ tekst: String, verplicht: Bool) -> Double {
            let rauw = tekst.trimmingCharacters(in: .whitespaces)
            if rauw.isEmpty { return verplicht ? .nan : 0 }
            guard let n = Getal.lees(rauw), n >= 0, n <= 50_000 else { return .nan }
            return n
        }
        let waarden = [getal(van.gram, verplicht: true), getal(van.kcal, verplicht: true), getal(van.eiwit, verplicht: true), getal(van.kh, verplicht: true), getal(van.vet, verplicht: true), getal(van.vezels, verplicht: false)]
        guard !waarden.contains(where: { $0.isNaN }) else { return .failure(AppFout(t("Vul portie, kcal, eiwit, koolhydraten en vet in met een getal van 0 of meer."))) }
        guard waarden[0] > 0 else { return .failure(AppFout(t("De portie moet groter zijn dan 0 gram."))) }
        return .success(["name": .tekst(schoon), "grams": .getal(waarden[0]), "kcal": .getal(waarden[1]), "eiwit": .getal(waarden[2]), "kh": .getal(waarden[3]), "vet": .getal(waarden[4]), "vezels": .getal(waarden[5])])
    }

    private func bewaar(daarnaLoggen: Bool) async {
        let item: JSON
        switch lees() { case .failure(let f): melding = .init(tekst: f.tekst, soort: .fout); return; case .success(let i): item = i }
        let invoer = flow.eigen, beurt = flow.beurt
        // Terug van de portie en niets gewijzigd: ze staat al in Mijn maaltijden.
        if flow.eigenBewaard != invoer {
            bezig = true; melding = .init(tekst: t("Bewaren…"), soort: .info)
            defer { bezig = false }
            do { try await VoedingNet.bewaarMaaltijd(naam: item["name"].tekst, items: [item], sessie); flow.eigenBewaard = invoer }
            catch { melding = .init(tekst: error.localizedDescription, soort: .fout); flow.mislukt(error.localizedDescription, beurt); return }
        }
        melding = nil
        let alsProduct: JSON = ["name": item["name"], "portie": ["grams": item["grams"], "unit": "g"],
                                "macros": ["kcal": item["kcal"], "eiwit": item["eiwit"], "vet": item["vet"], "kh": item["kh"], "vezels": item["vezels"]]]
        if daarnaLoggen, flow.staatOp(.eigen, beurt), let product = Voedingsmiddel(alsProduct, bron: "mdk", volgnummer: Int.random(in: 100_000...999_999)) {
            flow.kies(product)
        } else {
            if flow.eigen == invoer { flow.eigen = .init(); flow.eigenBewaard = nil }
            flow.klaar(beurt); flow.terug.toon(t("{naam} staat nu in Mijn maaltijden.", ["naam": VoedingTaal.toon(item["name"].tekst ?? "")]))
        }
    }
}

// MARK: streepjescode

enum VoedingStreepcode {
    /// Spaties en streepjes die mensen meetypen, vallen weg.
    static func schoon(_ invoer: String) -> String { invoer.filter { !$0.isWhitespace && $0 != "-" } }
    /// GS1-controlecijfer: EAN-8, UPC-A, EAN-13 en GTIN-14.
    static func geldig(_ code: String) -> Bool {
        guard code.allSatisfy({ $0.isASCII && $0.isNumber }), code.count == 8 || (12...14).contains(code.count) else { return false }
        var cijfers = code.compactMap(\.wholeNumberValue)
        let controle = cijfers.removeLast()
        let som = cijfers.reversed().enumerated().reduce(0) { $0 + $1.element * ($1.offset % 2 == 0 ? 3 : 1) }
        return (10 - som % 10) % 10 == controle
    }
}

struct VoedingStreepjescode: View {
    @EnvironmentObject private var sessie: Sessie
    @ObservedObject var flow: VoedingFlow

    @State private var code = ""
    @State private var bezig = false
    @State private var melding: VoedingMelding?
    @State private var eigen = false
    @State private var kiezer = false
    @State private var gekozen: PhotosPickerItem?

    private static var druk: String { t("Merkproducten zoeken lukt nu niet. Probeer het zo opnieuw of vul het etiket zelf in.") }

    var body: some View {
        VoedingVenster(titel: t("Streepjescode"), sluit: { flow.kruis() }) {
            VoedingStil(tekst: VoedingCamera.beschikbaar ? t("Richt de camera op de streepjes, of typ de cijfers eronder over.") : t("Neem een scherpe foto van de streepjes, of typ de cijfers eronder over.")).padding(.top, 8)
            Button(VoedingCamera.beschikbaar ? t("Streepjescode scannen") : t("Foto van de streepjescode")) { if VoedingCamera.beschikbaar { flow.naar(.scanner) } else { kiezer = true } }
                .buttonStyle(HoofdKnop()).disabled(bezig).padding(.top, 16)
            if VoedingCamera.beschikbaar {
                Button(t("Foto van de streepjescode kiezen")) { kiezer = true }.buttonStyle(VoedingLinkKnop()).disabled(bezig).padding(.top, 4)
            }
            VoedingLabel(tekst: t("Cijfers onder de streepjes")).padding(.top, 16).padding(.bottom, 6)
            TextField(t("Bv. 5410000000000"), text: $code).keyboardType(.numberPad).voedingVeld().accessibilityLabel(t("Cijfers onder de streepjes"))
                .onChange(of: code) { if code.count > 20 { code = String(code.prefix(20)) }; if melding?.soort == .fout { melding = nil; eigen = false } }
            Button(t("Product zoeken")) { Task { await zoek(code) } }.buttonStyle(VoedingStilKnop()).disabled(bezig).padding(.top, 10)
            if let melding { VoedingMeldingRegel(tekst: melding.tekst, soort: melding.soort).padding(.top, 12) }
            if eigen && flow.los {
                Button(t("Etiket zelf invullen")) { flow.naar(.eigen) }.buttonStyle(VoedingRandKnop()).padding(.top, 10)
            }
        }
        .onChange(of: flow.gescand) {
            guard let gelezen = flow.gescand else { return }
            flow.gescand = nil; code = gelezen
            Task { await zoek(gelezen) }
        }
        .photosPicker(isPresented: $kiezer, selection: $gekozen, matching: .images)
        .onChange(of: gekozen) {
            guard let keuze = gekozen else { return }
            gekozen = nil
            Task { await leesFoto(keuze) }
        }
    }

    private func leesFoto(_ keuze: PhotosPickerItem) async {
        guard !bezig else { return }
        melding = .init(tekst: t("Streepjescode lezen…"), soort: .info); eigen = false
        guard let data = try? await keuze.loadTransferable(type: Data.self), let beeld = UIImage(data: data) else {
            melding = .init(tekst: t("De foto kon niet gelezen worden. Typ de cijfers onder de streepjes over."), soort: .fout); return
        }
        guard let gelezen = await VoedingCamera.streepjescode(in: beeld) else {
            melding = .init(tekst: t("Geen streepjescode gevonden op de foto. Neem de foto dichterbij en scherp, of typ de cijfers over."), soort: .fout); return
        }
        code = gelezen
        await zoek(gelezen)
    }

    private func zoek(_ invoer: String) async {
        guard !bezig else { return }
        let schoon = VoedingStreepcode.schoon(invoer)
        guard VoedingStreepcode.geldig(schoon) else { melding = .init(tekst: t("Deze streepjescode klopt niet. Kijk de cijfers na."), soort: .fout); eigen = false; return }
        let beurt = flow.beurt
        bezig = true; melding = .init(tekst: t("Product opzoeken…"), soort: .info); eigen = false
        defer { bezig = false }
        do {
            let uit: JSON = try await API(sessie: sessie).get("food/product", ["code": schoon], wacht: 15)
            if uit["status"].tekst == "ok", let product = Voedingsmiddel(uit["item"], bron: "off", volgnummer: 0) {
                melding = nil
                // Ging de klant intussen terug, dan blijft hij waar hij is.
                if flow.staatOp(.streepjescode, beurt) { flow.kies(product) }
                return
            }
            switch uit["status"].tekst {
            case "not_found": melding = .init(tekst: t("Dit product staat niet in Open Food Facts. Vul het etiket zelf in."), soort: .info)
            case "incomplete": melding = .init(tekst: t("Dit product staat in Open Food Facts zonder bruikbare voedingswaarden. Vul het etiket zelf in."), soort: .info)
            default: melding = .init(tekst: Self.druk, soort: .fout)
            }
            eigen = true
        } catch { melding = .init(tekst: error.localizedDescription, soort: .fout); eigen = true }
    }
}

// MARK: een bewaarde maaltijd kiezen

/// "Mijn maaltijden" in het blad: per maaltijd een plusje dat meteen één portie toevoegt; een tik op de naam kiest het
/// aantal porties. Delen en verwijderen staan op de eigen pagina (MaaltijdenScherm.swift).
struct VoedingMaaltijdKies: View {
    @EnvironmentObject private var sessie: Sessie
    @EnvironmentObject private var navigatie: Navigatie
    @ObservedObject var model: VoedingModel
    @ObservedObject var flow: VoedingFlow

    @State private var lijst: [MaaltijdenBewaard]?
    @State private var laadFout: String?
    @State private var tekst = ""
    @State private var bezig: Set<String> = []
    @State private var klaar: Set<String> = []

    var body: some View {
        VoedingVenster(titel: t("Mijn maaltijden"), sluit: { flow.sluit() }) {
            // Pas vanaf zes maaltijden staat er een zoekveld: een korte lijst overzie je zo.
            if (lijst?.count ?? 0) >= 6 {
                TextField(t("Zoek in je maaltijden"), text: $tekst).autocorrectionDisabled().voedingVeld().accessibilityLabel(t("Zoek in je maaltijden")).padding(.top, 12)
            }
            inhoud.padding(.top, 6)
            if lijst?.isEmpty == false {
                Button(t("Maaltijden beheren of delen")) { flow.sluit(); navigatie.open(.maaltijden) }.buttonStyle(VoedingLinkKnop(kleur: Kleur.accent)).padding(.top, 14)
            }
            Button(t("Zelf een maaltijd invoeren")) { flow.naar(.eigen) }.buttonStyle(VoedingLinkKnop()).padding(.top, 4)
        }
        .task { await laad() }
    }

    @ViewBuilder private var inhoud: some View {
        if let lijst {
            let zichtbaar = MaaltijdenBewaard.zoek(lijst, tekst)
            if lijst.isEmpty { VoedingStil(tekst: t("Nog geen maaltijden bewaard.")).padding(.vertical, 14) }
            else if zichtbaar.isEmpty { VoedingStil(tekst: t("Geen maaltijd gevonden.")).padding(.vertical, 14) }
            ForEach(Array(zichtbaar.enumerated()), id: \.element.id) { plek, maaltijd in
                let kcal = VoedingTekst.kcal(maaltijd.totalen(1).kcal)
                VoedingEtenRij(naam: maaltijd.opScherm, onder: kcal, lijn: plek > 0,
                               plus: VoedingPlus(naam: t("{naam} toevoegen, {onder}", ["naam": maaltijd.opScherm, "onder": kcal]), bezig: bezig.contains(maaltijd.id), klaar: klaar.contains(maaltijd.id)) { voegToe(maaltijd) }) {
                    flow.kies(VoedingKeuze(bewaard: maaltijd), vanuit: .maaltijden)
                }
            }
        } else if let laadFout {
            VoedingStil(tekst: laadFout).padding(.vertical, 14)
            Button(t("Opnieuw proberen")) { self.laadFout = nil; Task { await laad() } }.buttonStyle(VoedingRandKnop())
        } else { VoedingStil(tekst: t("Je maaltijden laden…")).padding(.vertical, 14) }
    }

    private func laad() async {
        do { lijst = try await MaaltijdenBewaard.laad(sessie); laadFout = nil }
        catch { if lijst == nil { laadFout = error.localizedDescription } }
    }

    private func voegToe(_ maaltijd: MaaltijdenBewaard) {
        guard !bezig.contains(maaltijd.id) else { return }
        bezig.insert(maaltijd.id)
        // De maaltijd staat al in de bibliotheek, dus ze wordt niet opnieuw bewaard.
        let data: JSON = ["datum": .tekst(model.iso), "maaltijd": .tekst(flow.maaltijd.rawValue), "items": .lijst(maaltijd.itemsVoorDag(1)), "photoUrl": nil, "remember": false, "name": .tekst(maaltijd.naam)]
        Task {
            defer { bezig.remove(maaltijd.id) }
            guard await flow.voegToe([data], model, sessie) else { return }
            klaar.insert(maaltijd.id)
            Task { try? await Task.sleep(nanoseconds: 1_600_000_000); klaar.remove(maaltijd.id) }
        }
    }
}
