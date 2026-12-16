// Jouw MDK'tje: het gesprek en zijn regels, zoals de web-app (assets/features/client/vraag.js, vraag-model.js,
// mdktje-voorstel.js, mdktje-actie.js, mdktje-foto.js en assets/services/vraag.js).
//   - De server stelt het antwoord op; de app stuurt alleen het gesprek mee (hoogstens twaalf berichten).
//   - De klant zet het MDK'tje zelf aan (uitdrukkelijke toestemming), met dezelfde tekst als in de web-app.
//   - Elke keer dat het scherm opent begint een nieuw gesprek; elk gesprek met een vraag wordt bij de klant bewaard
//     (tabel mdktje_gesprekken) en staat onder Gesprekken.
//   - Een voorstel (voedingsdoelen of een eigen Kompas-schema) wijzigt pas iets als de klant op Toepassen tikt, en dan
//     langs dezelfde weg als wanneer hij het zelf aanpast.
import SwiftUI
import UIKit

struct ChatBericht: Identifiable {
    let id = UUID()
    var rol: String
    var tekst: String
    /// `true` zolang de foto alleen meegestuurd is, daarna wat de server erop zag ({soort, beschrijving}).
    var foto: JSON = .null
    /// Het beeld zelf staat alleen in het gesprek zolang het scherm open is; bewaard wordt alleen de beschrijving.
    var beeld: UIImage? = nil
    var voorstellen: [JSON] = []
    var acties: [JSON] = []

    var json: JSON {
        var uit: JSON = ["role": .tekst(rol), "content": .tekst(tekst)]
        if !foto.isNull { uit["foto"] = foto }
        if !voorstellen.isEmpty { uit["voorstellen"] = .lijst(voorstellen) }
        if !acties.isEmpty { uit["acties"] = .lijst(acties) }
        return uit
    }

    /// Een bericht uit de databank: alleen aanvaarden als de vorm klopt.
    init?(_ j: JSON) {
        guard let rol = j["role"].tekst, ["user", "assistant"].contains(rol), let tekst = j["content"].tekst, !tekst.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return nil }
        self.rol = rol; self.tekst = tekst
        if rol == "user" { foto = ChatRegels.fotoInfo(j["foto"]) ?? (j["foto"].bool == true ? .bool(true) : .null) }
        if rol == "assistant" {
            voorstellen = j["voorstellen"].lijst.filter(ChatRegels.geldigVoorstel)
            acties = j["acties"].lijst.filter(ChatRegels.geldigeActie)
        }
    }
    init(rol: String, tekst: String) { self.rol = rol; self.tekst = tekst }
}

struct ChatGesprek: Identifiable { let id: String; var titel: String; var gewijzigd: String }

/// Waar een actie staat: in welk bericht, en de hoeveelste kaart.
struct ChatActieSleutel: Hashable { let bericht: UUID; let nummer: Int }

/// De foto die klaarstaat om te versturen.
struct ChatBijlage { let beeld: UIImage; let dataUrl: String }

enum ChatRegels {
    static let vraagTekens = 1200, antwoordTekens = 6000, berichten = 12
    static let fotoTekst = "Foto", fotoMaxTekens = 1_400_000
    static let ingekort = "(Het antwoord is ingekort. Vraag gerust verder.)"
    static let maaltijd = ["ontbijt": "Ontbijt", "lunch": "Lunch", "diner": "Diner", "snack": "Snacks"]
    static let maaltijden = ["ontbijt", "lunch", "diner", "snack"]
    /// De vaste zinnen bij een actie (ACTIE_ZIN in mdktje-actie.js).
    static let zinTraining = "Kies je workout. Ik loop de oefeningen met je door."
    static let zinVoedingLeeg = "Beschrijf wat je at of dronk. Ik zet de porties voor je klaar."

    static func schoon(_ tekst: String) -> String {
        var uit = tekst.replacingOccurrences(of: "\r\n", with: "\n").replacingOccurrences(of: "\r", with: "\n")
        uit = String(uit.unicodeScalars.filter { $0.value == 9 || $0.value == 10 || ($0.value >= 32 && $0.value != 127) })
        uit = uit.replacingOccurrences(of: "[ \\t]+\\n", with: "\n", options: .regularExpression).replacingOccurrences(of: "\\n{3,}", with: "\n\n", options: .regularExpression)
        return uit.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    static func welkom(_ voornaam: String, voorstellen: Bool) -> String {
        let naam = String(schoon(voornaam).split(whereSeparator: { $0.isWhitespace }).first.map(String.init)?.prefix(40) ?? "")
        let begin = naam.isEmpty ? "Hey, ik ben jouw MDK’tje. Stel me je vraag over voeding of training." : "Hey \(naam), ik ben jouw MDK’tje. Stel me je vraag over voeding of training."
        return voorstellen ? "\(begin) Wil je je doelen of je schema aanpassen? Dan doe ik een voorstel en beslis jij." : begin
    }

    static func restTekst(_ rest: Int?) -> String {
        guard let rest, rest <= 5 else { return "" }
        if rest <= 0 { return "Je vragen van vandaag zijn op. Morgen kan je weer verder." }
        return rest == 1 ? "Nog 1 vraag vandaag." : "Nog \(rest) vragen vandaag."
    }

    static func titel(_ lijst: [ChatBericht]) -> String {
        guard let eerste = lijst.first(where: { $0.rol == "user" }) else { return "" }
        let regel = schoon(eerste.tekst).replacingOccurrences(of: "\\s+", with: " ", options: .regularExpression)
        return regel.count > 60 ? String(regel.prefix(59)).trimmingCharacters(in: .whitespaces) + "…" : regel
    }

    /// "vandaag 14:05", "gisteren" of "12 nov", in de tijd van België.
    static func gesprekDatum(_ iso: String) -> String {
        let lezer = ISO8601DateFormatter(); lezer.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        let kaal = ISO8601DateFormatter()
        guard let datum = lezer.date(from: iso) ?? kaal.date(from: iso) else { return "" }
        let f = DateFormatter(); f.locale = Opmaak.locale; f.timeZone = TimeZone(identifier: "Europe/Brussels")
        if Opmaak.iso(datum) == Opmaak.iso(Date()) { f.dateFormat = "HH:mm"; return "vandaag \(f.string(from: datum))" }
        if Opmaak.iso(datum) == Opmaak.iso(Date().addingTimeInterval(-86_400)) { return "gisteren" }
        f.dateFormat = "d MMM"
        return f.string(from: datum).replacingOccurrences(of: ".", with: "")
    }

    // MARK: wat naar de assistent gaat

    /// Een getal zoals de web-app het in een regel voor de assistent schrijft (2200, 150.5).
    private static func kaal(_ j: JSON) -> String {
        guard let n = j.getal else { return "geen" }
        return n == n.rounded() ? String(Int64(n)) : String(n)
    }

    static func voorstelRegel(_ v: JSON) -> String {
        let stand = ["toegepast": "door de klant toegepast", "geweigerd": "door de klant niet toegepast", "verouderd": "niet meer geldig"][v["stand"].tekst ?? ""] ?? "getoond, nog niet toegepast"
        if v["soort"].tekst == "doelen" {
            return "[Voorstel voedingsdoelen: \(v["regels"].lijst.map { "\(($0["label"].tekst ?? "").lowercased()) \(kaal($0["van"])) → \(kaal($0["naar"])) \($0["eenheid"].tekst ?? "")" }.joined(separator: ", ")); \(stand)]"
        }
        if v["soort"].tekst == "schema" {
            let regels = v["regels"].lijst.map { r -> String in
                let oefening = r["oefening"].tekst ?? "", naar = r["naar"].tekst ?? ""
                if let door = r["vervangen_door"].tekst { return "\(oefening) vervangen door \(door) (\(naar))" }
                return "\(oefening) \(r["van"].tekst ?? "") → \(naar)"
            }
            return "[Voorstel schema \(v["schema"].tekst ?? ""), \(v["workout"].tekst ?? ""): \(regels.joined(separator: "; ")); \(stand)]"
        }
        return ""
    }

    static func actieRegel(_ a: JSON) -> String {
        let stand = a["stand"].tekst ?? "", r = a["resultaat"]
        switch a["soort"].tekst {
        case "overname":
            let aantal = a["items"].lijst.count
            let wat = (["voeding": "voeding", "dag": "gezondheidsgegevens", "meting": "een meting", "training": "een training"][a["deel"].tekst ?? ""] ?? "")
                + (a["deel"].tekst == "voeding" ? " (\(aantal) \(aantal == 1 ? "product" : "producten"))" : "")
            if stand == "bewaard" { return "[Uit de schermafbeelding door de klant bewaard: \(wat), bij \(r["datum"].tekst ?? "")]" }
            return "[Uit de schermafbeelding klaargezet in de app: \(wat); \(stand == "gesloten" ? "door de klant niet bewaard" : "nog niet bewaard")]"
        case "voeding":
            if stand == "gelogd" { return "[Voeding gelogd door de klant: \(r["maaltijd"].tekst ?? ""), \(r["naam"].tekst ?? ""), \(Int((r["kcal"].getal ?? 0).rounded())) kcal, \(Int((r["eiwit"].getal ?? 0).rounded())) g eiwit]" }
            let tekst = a["tekst"].tekst ?? ""
            return "[Voeding klaargezet in de app\(a["foto"].bool == true ? " (foto van de klant)" : tekst.isEmpty ? "" : ": \(tekst)"); \(stand == "gesloten" ? "door de klant niet toegevoegd" : "nog niet toegevoegd")]"
        case "training":
            if stand == "klaar" { return "[Training gelogd door de klant: \(r["naam"].tekst ?? ""), \(kaal(r["sets"])) sets, \(Int((r["volume"].getal ?? 0).rounded())) kg volume]" }
            if stand == "bezig" { return "[Training bezig in de app; nog niet afgerond]" }
            return "[Training: de app toont de workouts van de klant; \(stand == "gesloten" ? "niet gestart" : "nog geen workout gekozen")]"
        default: return ""
        }
    }

    static func fotoInfo(_ j: JSON) -> JSON? {
        guard let soort = j["soort"].tekst, ["voeding", "training", "lichaam", "scherm", "anders"].contains(soort), let ruw = j["beschrijving"].tekst else { return nil }
        let beschrijving = String(ruw.replacingOccurrences(of: "[\\[\\]]", with: " ", options: .regularExpression).replacingOccurrences(of: "\\s+", with: " ", options: .regularExpression)
            .trimmingCharacters(in: .whitespaces).prefix(soort == "scherm" ? 4000 : 500))
        return beschrijving.isEmpty ? nil : ["soort": .tekst(soort), "beschrijving": .tekst(beschrijving)]
    }

    /// De laatste berichten, te beginnen bij een vraag van de klant. Bij een voorstel, een actie of een foto gaat één
    /// regel mee over wat er getoond is; de kaart en de foto zelf niet.
    static func knip(_ lijst: [ChatBericht]) -> [JSON] {
        var uit: [(String, String)] = lijst.filter { !$0.tekst.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }.map { b in
            if b.rol == "user", let beschrijving = fotoInfo(b.foto)?["beschrijving"].tekst {
                let ruimte = vraagTekens - b.tekst.count - 1
                if ruimte < 40 { return (b.rol, b.tekst) }
                let regel = "[Foto van de klant, door de app beschreven: \(beschrijving)]"
                return (b.rol, "\(b.tekst)\n\(regel.count <= ruimte ? regel : String(regel.prefix(ruimte - 2)) + "…]")")
            }
            let regels = b.rol == "assistant" ? (b.voorstellen.map(voorstelRegel) + b.acties.map(actieRegel)).filter { !$0.isEmpty } : []
            return (b.rol, regels.isEmpty ? b.tekst : String("\(b.tekst)\n\(regels.joined(separator: "\n"))".prefix(antwoordTekens)))
        }
        uit = Array(uit.suffix(berichten))
        while let eerste = uit.first, eerste.0 != "user" { uit.removeFirst() }
        return uit.map { ["role": .tekst($0.0), "content": .tekst($0.1)] }
    }

    static func geldigVoorstel(_ v: JSON) -> Bool {
        guard !v["regels"].lijst.isEmpty, v["reden"].tekst != nil, ["open", "toegepast", "geweigerd", "verouderd"].contains(v["stand"].tekst ?? "open") else { return false }
        if v["soort"].tekst == "doelen" { return v["waarden"].object != nil && v["basis"].object != nil && v["regels"].lijst.allSatisfy { $0["label"].tekst != nil && $0["naar"].getal != nil } }
        if v["soort"].tekst == "schema" {
            return ((v["stand"].tekst ?? "open") != "open" || v["programma"].object != nil) && v["programma_id"].tekst != nil && !v["basis_id"].isNull
                && v["schema"].tekst != nil && v["workout"].tekst != nil && v["regels"].lijst.allSatisfy { $0["oefening"].tekst != nil && $0["naar"].tekst != nil }
        }
        return false
    }
    static func geldigeActie(_ a: JSON) -> Bool {
        switch a["soort"].tekst {
        case "voeding": return a["tekst"].tekst != nil && ["open", "gelogd", "gesloten"].contains(a["stand"].tekst ?? "")
        case "training": return ["kies", "bezig", "klaar", "gesloten"].contains(a["stand"].tekst ?? "")
        case "overname": return ["voeding", "dag", "meting", "training"].contains(a["deel"].tekst ?? "") && a["stand"].tekst != nil
        default: return false
        }
    }

    // MARK: voedingsdoelen (kompas-targets-model.js)

    struct DoelVeld { let sleutel: String; let label: String; let max: Double; let heel: Bool; let oud: String? }
    static let doelVelden: [DoelVeld] = [
        .init(sleutel: "target_kcal", label: "Energie (kcal per dag)", max: 15_000, heel: true, oud: nil),
        .init(sleutel: "target_eiwit_g", label: "Eiwit (g per dag)", max: 1500, heel: false, oud: "target_eiwit"),
        .init(sleutel: "target_kh_g", label: "Koolhydraten (g per dag)", max: 3000, heel: false, oud: "target_kh"),
        .init(sleutel: "target_vet_g", label: "Vet (g per dag)", max: 1000, heel: false, oud: "target_vet"),
        .init(sleutel: "target_vezels_g", label: "Vezels (g per dag)", max: 300, heel: false, oud: "target_vezels"),
    ]
    private static func gevuld(_ j: JSON) -> Bool { !j.isNull && j.tekst != "" }
    /// De huidige vijf doelen als getallen, ook als ze onder een oude naam bewaard zijn.
    static func huidigeDoelen(_ data: JSON) -> [String: Double] {
        var uit: [String: Double] = [:]
        for veld in doelVelden {
            let bron = gevuld(data[veld.sleutel]) ? data[veld.sleutel] : (veld.oud.map { data[$0] } ?? .null)
            if gevuld(bron), let n = bron.getal, n.isFinite { uit[veld.sleutel] = n }
        }
        return uit
    }
    static func doelenOngewijzigd(_ voorstel: JSON, _ data: JSON) -> Bool {
        let nu = huidigeDoelen(data)
        return doelVelden.allSatisfy { voorstel["basis"][$0.sleutel].getal == nu[$0.sleutel] }
    }
    /// De nieuwe versie van de doelenrij: de vijf doelen met de nieuwe waarden op hun plaats; al de rest gaat ongewijzigd mee.
    static func nieuweDoelen(_ voorstel: JSON, _ vorige: JSON) throws -> JSON {
        let nu = huidigeDoelen(vorige)
        var data: JSON = vorige.object == nil ? .object([:]) : vorige
        data.wis("authored_by")
        var iets = false
        for veld in doelVelden {
            let n = voorstel["waarden"].heeft(veld.sleutel) ? voorstel["waarden"][veld.sleutel].getal : nu[veld.sleutel]
            if let n, !n.isFinite || n < 0 || n > veld.max || (veld.heel && n != n.rounded()) {
                throw AppFout("\(veld.label): kies een getal tussen 0 en \(Int(veld.max))\(veld.heel ? " zonder decimalen" : "").")
            }
            let waarde: JSON = n.map { .getal(($0 * 10).rounded() / 10) } ?? .null
            data[veld.sleutel] = waarde
            if let oud = veld.oud, data.heeft(oud) { data[oud] = waarde }
            if n != nil { iets = true }
        }
        if !iets { throw AppFout("Vul minstens één voedingsdoel in.") }
        return data
    }

    // MARK: foto

    /// Verkleint een foto tot hoogstens `zijde` aan de langste kant en geeft ze als JPEG in een data-URL.
    static func dataUrl(_ beeld: UIImage, zijde: CGFloat, kwaliteit: CGFloat) -> String? {
        let grootste = max(beeld.size.width, beeld.size.height)
        guard grootste > 0 else { return nil }
        let factor = min(1, zijde / grootste), maat = CGSize(width: (beeld.size.width * factor).rounded(), height: (beeld.size.height * factor).rounded())
        let vorm = UIGraphicsImageRendererFormat(); vorm.scale = 1; vorm.opaque = true
        let klein = UIGraphicsImageRenderer(size: maat, format: vorm).image { _ in UIColor.white.setFill(); UIRectFill(CGRect(origin: .zero, size: maat)); beeld.draw(in: CGRect(origin: .zero, size: maat)) }
        guard let jpeg = klein.jpegData(compressionQuality: kwaliteit) else { return nil }
        return "data:image/jpeg;base64," + jpeg.base64EncodedString()
    }
}

@MainActor
final class ChatModel: ObservableObject {
    enum Stand: Equatable { case laden, fout(String), toestemming, klaar }
    @Published var stand: Stand = .laden
    @Published var berichten: [ChatBericht] = []
    @Published var bezig = false
    @Published var welkomBezig = false
    @Published var fout: String?
    @Published var rest: Int?
    @Published var beschikbaar = true
    @Published var fotoKan = false
    @Published var magVoorstel = false
    @Published var bijlage: ChatBijlage?
    /// De lijst van eerdere gesprekken, of niets als die niet te lezen is: dan werkt de chat zonder.
    @Published var gesprekken: [ChatGesprek]?
    @Published var paneelOpen = false
    @Published var kaartBezig: String?
    @Published var kaartFout: [String: String] = [:]
    /// Het gebaar dat het figuurtje in de kop moet spelen: `gebaarNr` telt op bij elk nieuw gebaar.
    @Published private(set) var gebaarNr = 0
    private(set) var gebaarStand: MDKtjeStand = .groet
    /// Voeding klaargezet in een antwoord: het scherm opent meteen het blad met de porties.
    @Published var vraagVoeding: ChatActieSleutel?
    private(set) var gesprekId: String?
    private var keten: Task<Void, Never>?

    static let toestemmingTekst = "MDK’tje (ook voor mijn coach) en AI-advies gebruiken mijn logboek (Anthropic, VS)"
    var gevraagd: Bool { berichten.contains { $0.rol == "user" } }

    /// Het figuurtje in de kop speelt één keer een gebaar (antwoord, voorstel, storing, toegepast).
    func speel(_ stand: MDKtjeStand) { gebaarStand = stand; gebaarNr += 1 }

    func start(_ sessie: Sessie) async {
        struct Status: Decodable { let beschikbaar: Bool; let toestemming: Bool?; let voorstellen: Bool?; let rest: Int?; let foto: Bool? }
        do {
            let s: Status = try await API(sessie: sessie).get("vraag/status")
            rest = s.rest; beschikbaar = s.beschikbaar; magVoorstel = s.voorstellen == true; fotoKan = s.beschikbaar && s.foto == true
            await laadGesprekken(sessie)
            if s.beschikbaar, s.toestemming == false { stand = .toestemming; return }
            stand = .klaar
            if !s.beschikbaar { fout = "Jouw MDK’tje staat nog niet aan. Stel je vraag voorlopig aan je coach."; return }
            await begroet(sessie)
        } catch let f as AppFout where f.status == 401 { return }
        catch { stand = .fout(error.localizedDescription) }
    }

    /// De eerste keer dat een klant de chat opent, begint het MDK'tje zelf: het denkt kort na en stuurt een welkom met de
    /// voornaam. Eén keer per klant op dit toestel; wie al gesprekken heeft, kent het MDK'tje al.
    private func begroet(_ sessie: Sessie) async {
        guard berichten.isEmpty, let wie = sessie.tokens?.userId else { return }
        let merk = "mdk2-mdktje-welkom-" + wie
        if UserDefaults.standard.bool(forKey: merk) { return }
        if let gesprekken, !gesprekken.isEmpty { UserDefaults.standard.set(true, forKey: merk); return }
        bezig = true; welkomBezig = true
        try? await Task.sleep(nanoseconds: 900_000_000)
        bezig = false; welkomBezig = false
        if berichten.isEmpty {
            berichten.append(ChatBericht(rol: "assistant", tekst: ChatRegels.welkom(sessie.voornaam, voorstellen: magVoorstel)))
            UserDefaults.standard.set(true, forKey: merk)
        }
    }

    /// De klant zet het MDK'tje aan. De keuze wordt vastgelegd als een nieuwe regel, zoals de web-app doet.
    func zetAan(_ sessie: Sessie) async {
        guard let wie = sessie.tokens?.userId else { return }
        bezig = true; fout = nil
        defer { bezig = false }
        let keuze: JSON = ["type": "ai-toestemming", "ai_vraag": "ja", "versie": "2026-11-26-anthropic", "ronde": 2, "bron": "ios-app", "standaard": "uit",
                           "client_event_id": .tekst(UUID().uuidString.lowercased()), "context": "MDK Loggen · iPhone-app", "scope_text": ["ai_vraag": .tekst(Self.toestemmingTekst)]]
        do {
            _ = try await Rest(sessie: sessie).voegToe("consents", ["user_id": .tekst(wie), "data": keuze])
            bezig = false
            stand = .laden
            await start(sessie)
        } catch { fout = error.localizedDescription }
    }

    /// Stuurt de vraag. Geeft terug of ze verstuurd is; zo niet, dan blijft ze in het invoerveld staan.
    func stuur(_ vraag: String, _ sessie: Sessie) async -> Bool {
        guard !bezig, beschikbaar else { return false }
        let foto = bijlage
        var tekst = ChatRegels.schoon(vraag)
        // Met een foto erbij hoeft er geen vraag te staan: dan is de foto de vraag.
        if tekst.isEmpty, foto != nil { tekst = ChatRegels.fotoTekst }
        guard !tekst.isEmpty else { fout = "Typ eerst je vraag."; return false }
        guard tekst.count <= ChatRegels.vraagTekens else { fout = "Je vraag is te lang. Hou het onder \(ChatRegels.vraagTekens) tekens."; return false }
        var mijn = ChatBericht(rol: "user", tekst: tekst)
        if let foto { mijn.foto = .bool(true); mijn.beeld = foto.beeld; bijlage = nil }
        berichten.append(mijn)
        bezig = true; fout = nil; paneelOpen = false
        struct Antwoord: Decodable { let antwoord: String; let afgekapt: Bool?; let voorstellen: [JSON]?; let acties: [JSON]?; let foto: JSON?; let rest: Int? }
        var body: JSON = ["messages": .lijst(ChatRegels.knip(berichten))]
        if let foto { body["foto"] = .tekst(foto.dataUrl) }
        do {
            let uit: Antwoord = try await API(sessie: sessie).post("vraag/chat", body, wacht: foto == nil ? 40 : 58)
            if let over = uit.rest { rest = over }
            // Wat de server op de foto zag, blijft bij de vraag staan: zo weet de assistent het ook in het vervolg.
            if foto != nil, let info = ChatRegels.fotoInfo(uit.foto ?? .null), let i = berichten.firstIndex(where: { $0.id == mijn.id }) { berichten[i].foto = info }
            var antwoord = ChatBericht(rol: "assistant", tekst: uit.afgekapt == true ? "\(uit.antwoord)\n\n\(ChatRegels.ingekort)" : uit.antwoord)
            antwoord.voorstellen = (uit.voorstellen ?? []).filter(ChatRegels.geldigVoorstel)
            antwoord.acties = (uit.acties ?? []).filter(ChatRegels.geldigeActie)
            berichten.append(antwoord)
            // Van nadenken rechtstreeks naar het gebaar bij het antwoord: een lampje bij een kaart, anders praten.
            bezig = false
            speel(antwoord.voorstellen.isEmpty && antwoord.acties.isEmpty ? .antwoord : .voorstel)
            // Voeding klaargezet: het blad met de porties opent meteen.
            if let nummer = antwoord.acties.firstIndex(where: { $0["soort"].tekst == "voeding" }) { vraagVoeding = ChatActieSleutel(bericht: antwoord.id, nummer: nummer) }
            bewaarNa(sessie)
            return true
        } catch let f as AppFout where f.code == "VRAAG_TOESTEMMING" {
            berichten.removeAll { $0.id == mijn.id }; bijlage = foto; stand = .toestemming
            bezig = false; speel(.storing)
            return false
        } catch {
            // Niets kwijt: de vraag gaat terug in het invoerveld en de foto staat weer klaar.
            berichten.removeAll { $0.id == mijn.id }; bijlage = foto
            fout = error.localizedDescription
            bezig = false; speel(.storing)
            return false
        }
    }

    func nieuw() { berichten = []; gesprekId = nil; fout = nil; kaartFout = [:] }

    // MARK: foto

    func kiesFoto(_ data: Data?) {
        guard !bezig else { return }
        guard let data, let beeld = UIImage(data: data) else { fout = "Deze foto kan niet gelezen worden. Kies een andere foto."; return }
        kiesBeeld(beeld)
    }

    /// Een foto uit de camera of de bibliotheek, klaar om mee te sturen.
    func kiesBeeld(_ beeld: UIImage) {
        guard !bezig else { return }
        fout = nil
        var url = ChatRegels.dataUrl(beeld, zijde: 1600, kwaliteit: 0.8)
        // Blijft de foto te groot voor één verzoek, dan nog een maat kleiner.
        if let u = url, u.count > ChatRegels.fotoMaxTekens { url = ChatRegels.dataUrl(beeld, zijde: 1000, kwaliteit: 0.7) }
        guard let url, url.count <= ChatRegels.fotoMaxTekens else { fout = "Deze foto is te groot. Kies een andere foto."; return }
        bijlage = ChatBijlage(beeld: beeld, dataUrl: url)
    }

    // MARK: bewaarde gesprekken

    private func laadGesprekken(_ sessie: Sessie) async {
        do {
            let rijen = try await Rest(sessie: sessie).lees("mdktje_gesprekken", ["select": "id,titel,updated_at", "order": "updated_at.desc", "limit": "50"])
            gesprekken = rijen.compactMap { r in r["id"].tekst.map { ChatGesprek(id: $0, titel: r["titel"].tekst ?? "", gewijzigd: r["updated_at"].tekst ?? "") } }
        } catch { gesprekken = nil }
    }

    /// Het gesprek bewaren na de vorige opdracht: de opdrachten lopen na elkaar, zodat er nooit twee keer een nieuw
    /// gesprek in de databank komt.
    func bewaarNa(_ sessie: Sessie) {
        let vorige = keten
        keten = Task { [weak self] in
            await vorige?.value
            await self?.bewaar(sessie)
        }
    }

    /// Het gesprek bij de klant bewaren. Lukt dat niet, dan gaat het gesprek gewoon door.
    func bewaar(_ sessie: Sessie) async {
        guard gesprekken != nil, gevraagd else { return }
        let titel = ChatRegels.titel(berichten)
        guard !titel.isEmpty else { return }
        let rij: JSON = ["titel": .tekst(titel), "berichten": .lijst(berichten.suffix(40).map(\.json))]
        let rest = Rest(sessie: sessie)
        var id = gesprekId
        // Bestaat het gesprek niet meer (op een ander toestel verwijderd), dan komt het er als nieuw gesprek bij.
        if let bestaand = id, ((try? await rest.pasAan("mdktje_gesprekken", ["id": "eq.\(bestaand)"], rij)) ?? []).isEmpty { id = nil }
        if id == nil { id = (try? await rest.voegToe("mdktje_gesprekken", rij))?["id"].tekst }
        guard let id else { return }
        gesprekId = id
        let nu = ISO8601DateFormatter().string(from: Date())
        gesprekken = [ChatGesprek(id: id, titel: titel, gewijzigd: nu)] + (gesprekken ?? []).filter { $0.id != id }
    }

    func open(_ id: String, _ sessie: Sessie) async {
        if id == gesprekId { paneelOpen = false; return }
        do {
            let rij = try await Rest(sessie: sessie).lees("mdktje_gesprekken", ["select": "id,titel,berichten,updated_at", "id": "eq.\(id)", "limit": "1"]).first
            let inhoud = Array((rij?["berichten"].lijst ?? []).compactMap { ChatBericht($0) }.suffix(40))
            if inhoud.isEmpty { gesprekken?.removeAll { $0.id == id }; fout = "Dit gesprek bestaat niet meer."; return }
            berichten = inhoud; gesprekId = id; fout = nil; kaartFout = [:]; paneelOpen = false
        } catch { fout = "Dit gesprek laadt niet. Probeer het zo opnieuw." }
    }

    func verwijder(_ id: String, _ sessie: Sessie) async {
        do {
            try await wis(id, sessie)
            gesprekken?.removeAll { $0.id == id }
            if id == gesprekId { nieuw() }
            fout = nil
        } catch { fout = "Je gesprekken laden niet. Probeer het zo opnieuw." }
    }

    /// Een rij verwijderen kan `Rest` nog niet; daarom staat het verzoek hier.
    private func wis(_ id: String, _ sessie: Sessie) async throws {
        let config = try await RuntimeConfig.haal()
        guard var delen = URLComponents(string: config.supabaseUrl + "/rest/v1/mdktje_gesprekken") else { throw AppFout("De app kan de server niet bereiken. Probeer opnieuw.") }
        delen.queryItems = [URLQueryItem(name: "id", value: "eq.\(id)")]
        var verzoek = URLRequest(url: delen.url!)
        verzoek.httpMethod = "DELETE"
        verzoek.timeoutInterval = 20
        verzoek.setValue(config.supabasePublishableKey, forHTTPHeaderField: "apikey")
        verzoek.setValue("Bearer \(try await sessie.geldigToken())", forHTTPHeaderField: "Authorization")
        let (_, antwoord) = try await URLSession.shared.data(for: verzoek)
        guard (200...299).contains((antwoord as? HTTPURLResponse)?.statusCode ?? 0) else { throw AppFout("Verwijderen is mislukt. Probeer opnieuw.") }
    }

    // MARK: voorstellen en acties

    private func plek(_ bericht: UUID) -> Int? { berichten.firstIndex { $0.id == bericht } }

    /// Een voorstel toepassen. Eerst nakijken of de doelen of het schema nog zijn zoals toen het voorstel gemaakt werd.
    func pasToe(bericht: UUID, nummer: Int, _ sessie: Sessie) async {
        guard let i = plek(bericht), berichten[i].voorstellen.indices.contains(nummer), kaartBezig == nil, let wie = sessie.tokens?.userId else { return }
        let sleutel = "\(bericht)-v\(nummer)"
        kaartBezig = sleutel; kaartFout[sleutel] = nil
        defer { kaartBezig = nil }
        var voorstel = berichten[i].voorstellen[nummer]
        let rest = Rest(sessie: sessie)
        do {
            var uitkomst = "toegepast"
            if voorstel["soort"].tekst == "doelen" {
                let nu = try await rest.lees("targets", ["select": "id,valid_from,data", "user_id": "eq.\(wie)", "valid_from": "lte.\(Opmaak.iso(Date()))", "order": "valid_from.desc,id.desc", "limit": "1"]).first?["data"] ?? .null
                if !ChatRegels.doelenOngewijzigd(voorstel, nu) { uitkomst = "verouderd" }
                else { _ = try await rest.voegToe("targets", ["user_id": .tekst(wie), "valid_from": .tekst(Opmaak.iso(Date())), "data": try ChatRegels.nieuweDoelen(voorstel, nu)]) }
            } else {
                let rijen = try await rest.lees("programs", ["select": "id,data", "user_id": "eq.\(wie)", "order": "id.desc", "limit": "1000"])
                let laatste = rijen.first { $0["data"]["program_id"].tekst == voorstel["programma_id"].tekst }
                if laatste == nil || laatste?["id"].idTekst != voorstel["basis_id"].idTekst { uitkomst = "verouderd" }
                else {
                    // Dezelfde code bij een nieuwe poging, zodat een verloren antwoord geen tweede versie oplevert.
                    if voorstel["request_id"].tekst == nil {
                        voorstel["request_id"] = .tekst(UUID().uuidString.lowercased())
                        if let j = plek(bericht) { berichten[j].voorstellen[nummer] = voorstel }
                    }
                    var programma = voorstel["programma"]
                    programma["request_id"] = voorstel["request_id"]; programma["source"] = "kompas"
                    do { _ = try await rest.voegToe("programs", ["user_id": .tekst(wie), "data": programma]) }
                    catch let f as AppFout where f.status == 409 { /* deze versie staat er al van een eerdere poging */ }
                }
            }
            voorstel["stand"] = .tekst(uitkomst)
            voorstel.wis("programma")
            if let j = plek(bericht) { berichten[j].voorstellen[nummer] = voorstel }
            if uitkomst == "toegepast" { speel(.toegepast) }
            bewaarNa(sessie)
        } catch {
            kaartFout[sleutel] = (error as? AppFout).map { $0.status == nil ? $0.tekst : "Toepassen is niet gelukt. Probeer opnieuw." } ?? "Toepassen is niet gelukt. Probeer opnieuw."
        }
    }

    func weiger(bericht: UUID, nummer: Int, _ sessie: Sessie) async {
        guard let i = plek(bericht), berichten[i].voorstellen.indices.contains(nummer) else { return }
        berichten[i].voorstellen[nummer]["stand"] = "geweigerd"
        berichten[i].voorstellen[nummer].wis("programma")
        bewaarNa(sessie)
    }

    /// "Niet nu" op een kaart van een actie (voeding, training of een schermafbeelding).
    func sluitActie(bericht: UUID, nummer: Int, _ sessie: Sessie) async {
        guard let i = plek(bericht), berichten[i].acties.indices.contains(nummer) else { return }
        berichten[i].acties[nummer]["stand"] = "gesloten"
        bewaarNa(sessie)
    }

    /// De actie op een plaats, zoals ze nu in het gesprek staat.
    func actie(_ s: ChatActieSleutel) -> JSON? {
        guard let i = plek(s.bericht), berichten[i].acties.indices.contains(s.nummer) else { return nil }
        return berichten[i].acties[s.nummer]
    }

    /// Een actie bijwerken (stand, gekozen workout, dag, ...) en het gesprek bewaren.
    func werkBij(_ s: ChatActieSleutel, bewaren: Bool = true, _ sessie: Sessie, _ wijzig: (inout JSON) -> Void) {
        guard let i = plek(s.bericht), berichten[i].acties.indices.contains(s.nummer) else { return }
        var a = berichten[i].acties[s.nummer]
        wijzig(&a)
        berichten[i].acties[s.nummer] = a
        if bewaren { bewaarNa(sessie) }
    }

    /// De klant voegde voeding toe in het blad: de kaart toont wat er in zijn dag kwam.
    func voedingGelogd(_ s: ChatActieSleutel, _ bewaard: JSON, _ sessie: Sessie) {
        let items = bewaard["items"].lijst
        func som(_ veld: String) -> Double { items.reduce(0) { $0 + ($1[veld].getal ?? 0) } }
        werkBij(s, sessie) { a in
            a["stand"] = "gelogd"
            a["resultaat"] = ["naam": .tekst(String((bewaard["name"].tekst ?? "").prefix(200))), "maaltijd": bewaard["maaltijd"],
                              "kcal": .getal(som("kcal").rounded()), "eiwit": .getal(som("eiwit").rounded())]
        }
        speel(.toegepast)
    }

    /// De suggesties in het lege veld: "log eten" of "sport". Hetzelfde als wanneer de klant het vraagt, zonder dat er
    /// een vraag naar de assistent gaat. Geeft de plaats van de nieuwe kaart terug.
    @discardableResult
    func snelStart(training: Bool, _ sessie: Sessie) -> ChatActieSleutel? {
        guard !bezig else { return nil }
        let actie: JSON = training ? ["soort": "training", "stand": "kies"] : ["soort": "voeding", "tekst": "", "stand": "open"]
        berichten.append(ChatBericht(rol: "user", tekst: training ? "Ik ga nu trainen" : "Ik wil eten loggen"))
        var antwoord = ChatBericht(rol: "assistant", tekst: training ? ChatRegels.zinTraining : ChatRegels.zinVoedingLeeg)
        antwoord.acties = [actie]
        berichten.append(antwoord)
        fout = nil
        bewaarNa(sessie)
        return ChatActieSleutel(bericht: antwoord.id, nummer: 0)
    }
}
