// De ene regel onder een maaltijd: "Havermout, magere kwark, banaan" (22/12/2026, nrs. 2, 5 en 10). Dezelfde regels als
// op web (assets/features/client/voeding-namen.js).
import Foundation

enum VoedingNamen {
    /// De voedingslijst schrijft elke naam met een hoofdletter. In een opsomming krijgt alleen de eerste er een, behalve
    /// wat zelf een naam is: een merk ("Leffe", "KitKat") of een land of streek ("Griekse yoghurt"). Dit zijn de eerste
    /// woorden uit de voedingslijst waarvoor dat geldt. Staat een nieuw merk er nog niet bij, dan krijgt het in zo'n
    /// opsomming een kleine letter; op zijn eigen regel blijft zijn naam altijd wat ze is.
    private static let eigenNaam = Set("""
    7Up Actimel After All-Bran Aperol Aquarius Ardennes Ardense Aromat Asian Aziatische Babybel Baileys Bastogne Belgian \
    Belgische Ben Berliner Bicky Bounty Boursin Brazil Brinta Brussels Bugles Béarnaise Caesar Calippo Campari Cecemel Cheerios \
    Cheetos Chinees Chinese Chocomel Coco Cornetto Croky Cruesli Crystal Cuba Dijon Doritos Dr Duo Fanta Ferrero French Frosties \
    Greek Greek-style Griekse Haribo Hoegaarden Hollandse Italiaanse Italian Japanese Japanse Karmeliet Kinder KitKat Kornuit La \
    Lay's Lays Leerdammer Leffe Liga Lindt Liège Liégeoise Luikse Magnum Maltesers Mars Martini Mentos Mikado Milka Monster Nile \
    Nutella Omer Oreo Philadelphia Picon Pringles Provencaalse Provençal Quaker Quick Quorn Ranja Red Rice Ritter Rivella Roosvicee \
    Savoy Skittles Snickers Spa Spaanse Spanish Special Sprite Stroganoff Sultana Swiss Tabasco Thaise Tic Toblerone Turkish Turks \
    Turkse Twix Vlaams Vlaamse Weetabix Westmalle Westvleteren Wiener Wokkels Worcester Worcestershire Yakult
    """.split(whereSeparator: { $0.isWhitespace }).map(String.init))

    /// De naam midden in een opsomming. Een afkorting (BBQ, IPA) en alles met een teken erin (M&M's) blijven staan; de IJ
    /// van "IJskoffie" is één letter.
    static func kleineLetter(_ naam: String) -> String {
        let eerste = naam.split(omittingEmptySubsequences: false, whereSeparator: { $0.isWhitespace || $0 == "," || $0 == "/" }).first.map(String.init) ?? ""
        if eigenNaam.contains(eerste) || eerste.contains(where: { $0 == "&" || ("0"..."9").contains($0) }) { return naam }
        if naam.range(of: #"^IJ(?![A-Z])"#, options: .regularExpression) != nil { return "ij" + naam.dropFirst(2) }
        if eerste.range(of: #"^[A-ZÀ-Þ]{2}"#, options: .regularExpression) != nil { return naam }
        return naam.prefix(1).lowercased() + naam.dropFirst()
    }

    /// Een merkproduct en een naam die de klant zelf typte, blijven zoals ze zijn: daar kennen we de woorden niet van.
    /// Tweemaal hetzelfde staat er één keer.
    static func opsomming(_ items: [JSON]) -> String { schrijf(items.map(Deel.init)) }

    /// De titel van "Zelfde als gisteren" als de app hem zelf schrijft: uit de dagen op het toestel, of in het Engels (de
    /// server kent enkel de bewaarde Nederlandse namen). Gaf de klant de maaltijd een naam ("Pasta, van mama"), dan staat
    /// die er in haar geheel. Zonder naam zet de app er de namen van de producten in: dat is er geen, en dan staan de
    /// producten er zelf.
    static func opsommingVan(_ rijen: [JSON]) -> String {
        schrijf(rijen.flatMap { data -> [Deel] in
            let items = VoedingVaak.items(data), namen = items.map { $0["name"].tekst ?? "" }
            let naam = (data["name"].tekst ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            let eigen = !naam.isEmpty && naam != namen.first && naam != String(namen.joined(separator: ", ").prefix(200))
            return eigen ? [Deel(naam: naam, bron: nil, heel: true)] : items.map(Deel.init)
        })
    }

    /// Eén naam in een opsomming. `heel`: van de klant zelf, dus niet inkorten en niet aan de letters komen.
    private struct Deel {
        let naam: String, bron: String?, heel: Bool
        init(naam: String, bron: String?, heel: Bool) { self.naam = naam; self.bron = bron; self.heel = heel }
        init(_ item: JSON) { self.init(naam: item["name"].tekst ?? "", bron: item["source"].tekst?.lowercased(), heel: false) }
    }

    private static func schrijf(_ delen: [Deel]) -> String {
        var uit: [String] = [], gezien = Set<String>()
        for deel in delen {
            let kort = deel.heel ? VoedingTaal.maaltijd(deel.naam) : VoedingMaten.kopVanNaam(deel.naam)
            guard !kort.isEmpty, gezien.insert(kort.lowercased()).inserted else { continue }
            uit.append(!uit.isEmpty && !deel.heel && !["off", "manual"].contains(deel.bron ?? "") ? kleineLetter(kort) : kort)
        }
        return uit.joined(separator: ", ")
    }
}
