// Maten bij voeding (22/12/2026, nr. 25): "1 stuk", "2 sneetjes" of "½ eetlepel" in plaats van alleen gram.
// Dezelfde regels als op web (assets/features/client/voeding-maten.js).
//
// De lijst staat in data/voeding-maten.json: per product uit de voedingslijst een of meer maten met hun gewicht, de
// eerste is de gewone. Laadt ze niet, dan is er geen maat en blijft alles in gram werken. Bewaard wordt altijd het
// gewicht (`grams`): de maat is enkel de manier waarop de klant het leest en kiest.
//
// "Liever in gram" is een keuze van de klant. Ze hoort bij zijn account (user_metadata.porties_in_gram, zelfde weg als
// `lichaam` bij de spierfiguur) en staat ook op het toestel, zodat ze zonder verbinding geldt.
import Foundation

struct VoedingMaat: Equatable, Hashable {
    let nl: String
    let nlMeer: String
    let en: String
    let enMeer: String
    let g: Double

    /// Zo ver mag een gewicht van een halve maat afliggen om nog als die maat te lezen: de app bewaarde vroeger hele
    /// grammen, dus hoogstens een halve gram, en bij een kleine maat (een theelepel) hoogstens een tiende ervan.
    private var speling: Double { min(0.5, g / 10) + 1e-6 }

    init?(_ json: JSON) {
        func woord(_ sleutel: String) -> String? {
            let schoon = (json[sleutel].tekst ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            return schoon.isEmpty ? nil : schoon
        }
        guard let nl = woord("nl"), let g = json["g"].getal, g.isFinite, g > 0, g <= 5000 else { return nil }
        self.nl = nl; self.g = g
        nlMeer = woord("nl_meer") ?? nl
        en = woord("en") ?? nl
        enMeer = woord("en_meer") ?? en
    }

    private init(portie g: Double) { nl = "portie"; nlMeer = "porties"; en = "portion"; enMeer = "portions"; self.g = g }

    /// Een merkproduct draagt zelf zijn portie (Open Food Facts): die telt als maat, "1 portie". Zonder gewicht
    /// (een recept uit het kookboek) is het de eenheid zelf.
    static func portie(_ gram: Double = 1) -> VoedingMaat? { gram.isFinite && gram > 0 ? VoedingMaat(portie: gram) : nil }

    /// Het gewicht van zoveel maten, op één decimaal.
    func gram(_ aantal: Double) -> Double { max(0.1, Portie.rond1(aantal * g)) }
    func aantal(_ gram: Double) -> Double { gram / g }

    /// Is dit gewicht een geheel aantal halve maten? Dan geeft dit dat aantal (0,5 1 1,5 …), anders niets.
    func halven(_ gram: Double) -> Double? {
        guard gram > 0 else { return nil }
        let n = (aantal(gram) * 2).rounded() / 2
        return n >= 0.5 && abs(n * g - gram) <= speling ? n : nil
    }

    /// Het woord bij een aantal. Nederlands: "½ stuk", "1½ stuk", vanaf 2 "stuks". Engels zegt "1½ slices".
    func woord(_ aantal: Double) -> String {
        Taal.nu.engels ? (aantal <= 1 ? en : enMeer) : (aantal < 2 ? nl : nlMeer)
    }
    /// "4 sneetjes", "½ stuk".
    func tekst(_ aantal: Double) -> String { "\(Self.aantalTekst(aantal)) \(woord(aantal))" }
    /// Het woord zonder aantal, voor "Liever in stuks".
    var meervoud: String { Taal.nu.engels ? enMeer : nlMeer }

    /// "½", "1", "1½": een half als breuk; al de rest met een komma ("1,2").
    static func aantalTekst(_ aantal: Double) -> String {
        let heel = (aantal + 1e-9).rounded(.down)
        if abs(aantal - heel - 0.5) < 1e-6 { return (heel > 0 ? String(Int(heel)) : "") + "½" }
        return VoedingTekst.komma(aantal)
    }

    /// Eén tik op + of −: naar de volgende halve maat. Van 1,2 naar 1½ of naar 1; nooit onder een half.
    static func volgendeHalve(_ aantal: Double, _ richting: Int) -> Double {
        let helften = aantal * 2
        let volgende = richting > 0 ? (helften + 1e-6).rounded(.down) + 1 : (helften - 1e-6).rounded(.up) - 1
        return max(1, volgende) / 2
    }

    /// Eén tik in gram: kleine porties per 1, gewone per 5, grote per 10, altijd naar een rond getal.
    static func volgendGewicht(_ gram: Double, _ richting: Int, hoogste: Double = VoedingBasis.gramMax) -> Double {
        let stap: Double = richting > 0 ? (gram < 20 ? 1 : gram < 100 ? 5 : 10) : (gram <= 20 ? 1 : gram <= 100 ? 5 : 10)
        let volgend = richting > 0 ? (gram / stap + 1e-6).rounded(.down) * stap + stap : (gram / stap - 1e-6).rounded(.up) * stap - stap
        return min(hoogste, max(1, Portie.rond1(volgend)))
    }
}

@MainActor
final class VoedingMaten: ObservableObject {
    static let gedeeld = VoedingMaten()

    /// Naam van het product in de voedingslijst (zo wordt hij ook bewaard), en zijn maten.
    @Published private(set) var lijst: [String: [VoedingMaat]] = [:]
    /// De klant leest en kiest zijn porties liever in gram.
    @Published private(set) var inGram = false
    private var wie: String?

    private init() {}

    /// De lijst, van de server of van de kopie op het toestel.
    func laad() async {
        guard lijst.isEmpty, let data = await Statisch.haal("data/voeding-maten.json"), let json = try? JSONDecoder().decode(JSON.self, from: data) else { return }
        neem(json)
    }

    func neem(_ json: JSON) {
        lijst = (json["producten"].object ?? [:]).compactMapValues { rij in
            let maten = rij.lijst.compactMap(VoedingMaat.init)
            return maten.isEmpty ? nil : maten
        }
    }

    /// De gewone maat van een product. Onbekend: niets, en dan staat alles in gram.
    func maat(_ naam: String) -> VoedingMaat? { lijst[naam]?.first }

    /// Een merkproduct draagt zelf zijn portie; 100 gram is daar geen portie maar "niet ingevuld".
    func maat(voor product: Voedingsmiddel) -> VoedingMaat? {
        product.isMerk ? (product.portieGram == 100 ? nil : .portie(product.portieGram)) : maat(product.naam)
    }

    /// Met welk gewicht een product begint, op zijn rij en in het blad: de portie van de vorige keer. At de klant het nog
    /// niet, dan de gewone portie uit de lijst. Heeft het product een maat, dan wordt dat het dichtste aantal halve
    /// maten: 150 g met een stuk van 130 g wordt "1 stuk". Wie liever in gram leest, houdt de 150 g.
    func startGram(_ product: Voedingsmiddel, vorige: JSON? = nil) -> Double {
        if let laatst = vorige?["grams"].getal, laatst > 0 { return min(VoedingBasis.gramMax, laatst) }
        let gewoon = product.portieGram
        guard !inGram, let maat = maat(voor: product) else { return gewoon }
        return maat.gram(max(0.5, (maat.aantal(gewoon) * 2).rounded() / 2))
    }

    /// Een gewicht op één regel: "4 sneetjes" of "200 g". In gram als de klant dat liever heeft, als er geen maat is en
    /// als het gewicht niet op een halve maat uitkomt.
    func portieTekst(_ gram: Double?, maat: VoedingMaat?, eenheid: String = "g") -> String {
        guard let gram, gram > 0 else { return Self.portiesTekst(1) }
        if !inGram, let maat, let n = maat.halven(gram) { return maat.tekst(n) }
        return Self.gramTekst(gram, eenheid)
    }

    nonisolated static func gramTekst(_ gram: Double, _ eenheid: String = "g") -> String { "\(VoedingTekst.komma(gram)) \(eenheid == "ml" ? "ml" : "g")" }
    /// Iets zonder gewicht (een recept uit het kookboek) telt in porties: "1 portie", "1½ portie", "2 porties".
    nonisolated static func portiesTekst(_ aantal: Double) -> String { VoedingMaat.portie()?.tekst(aantal) ?? "" }

    // MARK: korte namen

    /// De voedingslijst zet de maat soms in de naam: "Volkoren brood (sneetje)", "Kipfilet gerookt (vleeswaren, plak)",
    /// "Ei gekookt (1)". Staat er "2 sneetjes" onder, dan is dat dubbel. Zo'n toevoeging valt weg; een toevoeging die
    /// iets over het product zelf zegt ("(gebakken)", "(Medium)") blijft staan.
    nonisolated static func naamZonderMaat(_ nederlands: String, _ maat: VoedingMaat? = nil) -> String {
        let naam = VoedingTaal.toon(nederlands)
        guard naam.trimmingCharacters(in: .whitespaces).hasSuffix(")"), let open = naam.lastIndex(of: "("), let dicht = naam.lastIndex(of: ")"), open < dicht else { return naam }
        let binnen = naam[naam.index(after: open)..<dicht].trimmingCharacters(in: .whitespaces).lowercased()
        let woorden = binnen.split(whereSeparator: { $0 == "," || $0.isWhitespace }).map(String.init)
        let eigen = maat.map { [$0.nl, $0.nlMeer, $0.en, $0.enMeer].map { $0.lowercased() } } ?? []
        let isMaat = (!binnen.isEmpty && binnen.allSatisfy(\.isNumber)) || ["portie", "1 portie", "portion", "1 portion"].contains(binnen) || woorden.contains { eigen.contains($0) }
        let kort = naam[..<open].trimmingCharacters(in: .whitespaces)
        return isMaat && !kort.isEmpty ? kort : naam
    }
    func kort(_ naam: String) -> String { Self.naamZonderMaat(naam, maat(naam)) }

    /// Voor de ene regel onder een maaltijd: alleen het hoofdwoord, zonder "(gebakken)" en zonder ", gekookt". De namen
    /// staan daar met een komma ertussen; een komma in een naam zou twee producten lijken.
    nonisolated static func kopVanNaam(_ naam: String) -> String {
        let voluit = VoedingTaal.toon(naam.trimmingCharacters(in: .whitespacesAndNewlines))
        let zonder = voluit.replacingOccurrences(of: #"\s*\([^()]*\)"#, with: "", options: .regularExpression)
        let kort = (zonder.split(separator: ",", omittingEmptySubsequences: false).first.map(String.init) ?? "").trimmingCharacters(in: .whitespaces)
        return kort.isEmpty ? voluit : kort
    }

    // MARK: "Liever in gram"

    private static func sleutel(_ wie: String) -> String { "mdk2-porties-in-gram-\(wie)" }
    private static func wachtSleutel(_ wie: String) -> String { sleutel(wie) + "-wacht" }

    /// De keuze lezen: eerst wat op dit toestel staat, dan wat bij het account staat.
    func laadKeuze(_ sessie: Sessie) async {
        guard let wie = sessie.tokens?.userId else { return }
        let opslag = UserDefaults.standard
        if self.wie != wie { self.wie = wie; inGram = opslag.bool(forKey: Self.sleutel(wie)) }
        // Een keuze die nog niet bij het account raakte: ze geldt, en gaat nu alsnog mee.
        if opslag.bool(forKey: Self.wachtSleutel(wie)) { await stuur(inGram, wie, sessie); return }
        guard let gebruiker = try? await auth(sessie, methode: "GET", body: nil), let keuze = gebruiker["user_metadata"]["porties_in_gram"].bool,
              self.wie == wie, !opslag.bool(forKey: Self.wachtSleutel(wie)) else { return }
        opslag.set(keuze, forKey: Self.sleutel(wie))
        if inGram != keuze { inGram = keuze }
    }

    /// De klant wisselt: meteen op dit toestel, en bij zijn account zodat de keuze ook elders geldt.
    func kies(inGram nieuw: Bool, _ sessie: Sessie) {
        guard inGram != nieuw else { return }
        inGram = nieuw
        guard let wie = sessie.tokens?.userId else { return }
        UserDefaults.standard.set(nieuw, forKey: Self.sleutel(wie))
        UserDefaults.standard.set(true, forKey: Self.wachtSleutel(wie))
        Task { await stuur(nieuw, wie, sessie) }
    }

    /// Na afmelden: de keuze hoort bij wie afmeldt.
    func vergeet() { wie = nil; inGram = false }

    private func stuur(_ waarde: Bool, _ wie: String, _ sessie: Sessie) async {
        guard sessie.tokens?.userId == wie, (try? await auth(sessie, methode: "PUT", body: ["data": ["porties_in_gram": .bool(waarde)]])) != nil else { return }
        if self.wie != wie || inGram == waarde { UserDefaults.standard.removeObject(forKey: Self.wachtSleutel(wie)) }
    }

    /// De gebruiker bij de aanmelddienst lezen of zijn voorkeur aanpassen (zoals ProgressieLichaam in ProgressieScherm.swift).
    private func auth(_ sessie: Sessie, methode: String, body: JSON?) async throws -> JSON {
        let config = try await RuntimeConfig.haal()
        guard let url = URL(string: config.supabaseUrl + "/auth/v1/user") else { throw AppFout(t("De app kan de server niet bereiken. Probeer opnieuw.")) }
        var verzoek = URLRequest(url: url)
        verzoek.httpMethod = methode
        verzoek.timeoutInterval = 8
        verzoek.setValue(config.supabasePublishableKey, forHTTPHeaderField: "apikey")
        verzoek.setValue("Bearer \(try await sessie.geldigToken())", forHTTPHeaderField: "Authorization")
        if let body { verzoek.setValue("application/json", forHTTPHeaderField: "Content-Type"); verzoek.httpBody = try JSONEncoder().encode(body) }
        let (data, antwoord) = try await URLSession.shared.data(for: verzoek)
        guard (antwoord as? HTTPURLResponse)?.statusCode == 200 else { throw AppFout(t("Je keuze is niet bewaard. Probeer het zo opnieuw.")) }
        return try JSONDecoder().decode(JSON.self, from: data)
    }
}
