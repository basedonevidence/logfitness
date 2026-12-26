// Mijn maaltijden, zoals app/maaltijden.html en assets/features/client/meals.js: de eigen bibliotheek van de klant.
// Een maaltijd opnieuw toevoegen aan een dag (met een aantal porties), delen met een QR-code, verwijderen, of een
// nieuwe samenstellen uit de voedingslijst. Bewaren gaat via de rpc `save_personal_meal`.
// Sinds 22/12/2026 (nr. 27) toont een kaart de naam, de kcal en één knop; de bestanddelen, delen en verwijderen staan
// erachter, na een tik op de kaart.
import SwiftUI
import CoreImage.CIFilterBuiltins

/// Een bewaarde maaltijd: een naam met ingrediënten (mijn-maaltijden-model.js).
struct MaaltijdenBewaard: Identifiable, Equatable {
    let id: String
    let naam: String
    let items: [JSON]
    let zoek: String
    /// De naam in de taal van het scherm; bewaard blijft `naam`.
    var opScherm: String { VoedingTaal.maaltijd(naam) }

    init?(_ rij: JSON) {
        guard let id = rij["id"].idTekst, let schoon = try? VoedingMaaltijdVorm.normaal(naam: rij["data"]["name"].tekst, items: rij["data"]["items"].lijst) else { return nil }
        self.id = id; naam = schoon["name"].tekst ?? ""; items = schoon["items"].lijst
        let namen = [naam] + items.map { $0["name"].tekst ?? "" }
        zoek = Zoeken.norm((namen + namen.compactMap { VoedingTaal.woorden($0)?.naam }).joined(separator: " "))
    }

    @MainActor static func laad(_ sessie: Sessie) async throws -> [MaaltijdenBewaard] {
        guard let wie = sessie.tokens?.userId else { throw AppFout(t("Log opnieuw in."), status: 401) }
        do {
            let rijen = try await Rest(sessie: sessie).lees("personal_meals", ["select": "id,data,created_at", "user_id": "eq.\(wie)", "order": "created_at.desc,id.asc", "limit": "1000"])
            return rijen.compactMap(MaaltijdenBewaard.init)
        } catch let fout as AppFout where fout.status == 401 || fout.status == nil { throw fout }
        catch { throw AppFout(t("Je maaltijden konden niet laden. Probeer opnieuw.")) }
    }

    /// Zoeken op de naam van de maaltijd of van een ingrediënt: elk woord moet erin staan.
    static func zoek(_ lijst: [MaaltijdenBewaard], _ tekst: String) -> [MaaltijdenBewaard] {
        let woorden = Zoeken.norm(tekst).split(separator: " ").map(String.init)
        return lijst.filter { m in woorden.allSatisfy { m.zoek.contains($0) } }
    }

    static func geldigePorties(_ n: Double?) -> Bool { n.map { $0.isFinite && $0 > 0 && $0 <= 20 } ?? false }

    /// De totalen bij een aantal porties. Een waarde die ontbreekt telt als 0.
    func totalen(_ porties: Double) -> Macro {
        func som(_ veld: String) -> Double { items.reduce(0) { $0 + ($1[veld].getal ?? 0) } * porties }
        return Macro(kcal: som("kcal").rounded(), eiwit: Portie.rond1(som("eiwit")), vet: Portie.rond1(som("vet")), kh: Portie.rond1(som("kh")), vezels: Portie.rond1(som("vezels")))
    }

    /// De items zoals ze in nutrition_logs komen: elk ingrediënt geschaald naar het aantal porties. Een ingrediënt
    /// zonder gewicht (een recept uit het kookboek) krijgt het aantal porties in zijn naam.
    func itemsVoorDag(_ porties: Double) -> [JSON] {
        items.map { item in
            let zonderGewicht = item["grams"].getal == nil
            let naam = item["name"].tekst ?? ""
            var uit: JSON = ["name": .tekst(zonderGewicht && porties != 1 ? String("\(naam) × \(VoedingTekst.komma(porties))".prefix(200)) : naam)]
            if let gram = item["grams"].getal { uit["grams"] = .getal(Portie.rond1(gram * porties)) }
            for veld in ["kcal", "eiwit", "kh", "vet", "vezels"] { uit[veld] = .getal(Portie.rond1((item[veld].getal ?? 0) * porties)) }
            uit["source"] = "saved"; uit["confidence"] = "user"; uit["edited"] = .bool(porties != 1)
            return uit
        }
    }

    /// "2 sneetjes" of "200 g" achter elk bestanddeel; iets zonder gewicht heeft er geen.
    @MainActor var bestanddelen: [(naam: String, portie: String)] {
        items.map { item in
            let naam = item["name"].tekst ?? "", maten = VoedingMaten.gedeeld, maat = maten.maat(naam)
            return (VoedingMaten.naamZonderMaat(naam, maat), item["grams"].getal.map { maten.portieTekst($0, maat: maat, eenheid: Voedingslijst.eenheid(naam)) } ?? "")
        }
    }

    /// De deelcode van de web-app (encodeMeal): [1, naam, [[naam, gram, kcal, eiwit, vet, kh, vezels], ...]] in base64url.
    func deelLink() throws -> URL {
        let rijen = items.map { item in JSON.lijst([item["name"]] + VoedingMaaltijdVorm.velden.map { item[$0] }) }
        let data = try JSONEncoder().encode(JSON.lijst([1, .tekst(naam), .lijst(rijen)]))
        let tekst = data.base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
        guard tekst.count <= 2200 else { throw AppFout(t("Deze maaltijd is te groot voor één QR-code. Deel een maaltijd met minder ingrediënten.")) }
        guard let url = URL(string: Omgeving.basis.absoluteString.trimmingCharacters(in: CharacterSet(charactersIn: "/")) + "/app/maaltijden.html#meal=" + tekst) else { throw AppFout(t("Deze maaltijdcode is niet geldig.")) }
        return url
    }
}

struct MaaltijdenScherm: View {
    @EnvironmentObject private var sessie: Sessie

    enum Blad: Identifiable {
        case gebruik(MaaltijdenBewaard), deel(MaaltijdenBewaard), samenstellen
        var id: String { switch self { case .gebruik(let m): return "g" + m.id; case .deel(let m): return "d" + m.id; case .samenstellen: return "s" } }
    }

    @State private var lijst: [MaaltijdenBewaard]?
    @State private var fout: String?
    @State private var zoek = ""
    @State private var open: Set<String> = []
    @State private var blad: Blad?
    @State private var weg: MaaltijdenBewaard?
    @State private var bezig = false
    @ObservedObject private var maten = VoedingMaten.gedeeld
    /// "Toegevoegd · Zet terug", dezelfde balk als op Voeding.
    @StateObject private var terug = VoedingTerug()
    @StateObject private var model = VoedingModel()

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                PaginaKop(titel: t("Mijn maaltijden"))
                Button(t("Maaltijd samenstellen")) { blad = .samenstellen }.buttonStyle(HoofdKnop()).padding(.top, 14)
                // Pas vanaf zes maaltijden staat er een zoekveld: een korte lijst overzie je zo.
                if (lijst?.count ?? 0) >= 6 {
                    TextField(t("Zoek in je maaltijden"), text: $zoek).autocorrectionDisabled().voedingVeld().accessibilityLabel(t("Zoek in je maaltijden")).padding(.top, 12)
                }
                bibliotheek.padding(.top, 14)
            }
            .padding(.horizontal, 20).padding(.top, 8).padding(.bottom, 40)
        }
        .overlay(alignment: .bottom) { VoedingTerugBalk(terug: terug) }
        .pagina()
        .refreshable { await laad() }
        .task { await laad() }
        .sheet(item: $blad) { keuze in
            Group {
                switch keuze {
                case .gebruik(let m): MaaltijdenGebruikBlad(model: model, maaltijd: m) { bij in terug.toon(t("Toegevoegd")) { [model, sessie] in try await model.haalWeg([bij], sessie); NotificationCenter.default.post(name: .voedingGewijzigd, object: bij.dag) } }
                case .deel(let m): MaaltijdenDeelBlad(maaltijd: m)
                case .samenstellen: MaaltijdenSamenstelBlad { naam in await laad(); terug.toon(t("{naam} staat nu in Mijn maaltijden.", ["naam": naam])) }
                }
            }
            .environmentObject(sessie).presentationDragIndicator(.visible).presentationBackground(VoedingKleur.blad).presentationCornerRadius(22)
        }
        .alert(t("Maaltijd verwijderen?"), isPresented: Binding(get: { weg != nil }, set: { if !$0 { weg = nil } }), presenting: weg) { m in
            Button(t("Annuleren"), role: .cancel) {}
            Button(t("Uit mijn bibliotheek verwijderen"), role: .destructive) { Task { await verwijder(m) } }
        } message: { m in
            Text(t("‘{naam}’ verdwijnt uit je bibliotheek. Eerdere registraties in je dagboek blijven bestaan.", ["naam": m.opScherm]))
        }
    }

    @ViewBuilder private var bibliotheek: some View {
        if let lijst {
            let zichtbaar = MaaltijdenBewaard.zoek(lijst, zoek)
            if lijst.isEmpty { VoedingStil(tekst: t("Nog geen maaltijden bewaard. Stel er een samen, of zet bij het loggen ‘Bewaar in Mijn maaltijden’ aan.")) }
            else if zichtbaar.isEmpty { VoedingStil(tekst: t("Geen maaltijd gevonden.")) }
            VStack(spacing: 10) { ForEach(zichtbaar) { kaart($0) } }
        } else if let fout {
            VoedingMeldingRegel(tekst: fout)
            Button(t("Opnieuw proberen")) { Task { await laad() } }.buttonStyle(VoedingRandKnop()).padding(.top, 10)
        } else { VoedingStil(tekst: t("Je maaltijden laden…")) }
    }

    private func kaart(_ m: MaaltijdenBewaard) -> some View {
        let isOpen = open.contains(m.id), som = m.totalen(1)
        return VStack(alignment: .leading, spacing: 0) {
            Button { withAnimation(.easeOut(duration: 0.18)) { if isOpen { open.remove(m.id) } else { open.insert(m.id) } } } label: {
                HStack(spacing: 10) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(m.opScherm).font(.tekst(18, .semibold)).foregroundStyle(Kleur.tekst).multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
                        Text(VoedingTekst.kcal(som.kcal)).font(.tekst(15)).foregroundStyle(Kleur.dim)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    Image(systemName: "chevron.down").font(.system(size: 14, weight: .semibold)).foregroundStyle(Kleur.dim).rotationEffect(.degrees(isOpen ? 180 : 0)).accessibilityHidden(true)
                }
                .frame(minHeight: 52).contentShape(Rectangle())
            }
            .buttonStyle(.plain).accessibilityElement(children: .combine).accessibilityAddTraits([.isButton, .isHeader]).accessibilityHint(isOpen ? t("Tik om te sluiten") : t("Tik voor de bestanddelen, delen en verwijderen"))
            if isOpen {
                VoedingStil(tekst: VoedingTekst.macros(som)).padding(.top, 2)
                VStack(alignment: .leading, spacing: 6) {
                    ForEach(Array(m.bestanddelen.enumerated()), id: \.offset) { _, deel in
                        HStack(alignment: .firstTextBaseline, spacing: 10) {
                            Text(deel.naam).foregroundStyle(Kleur.tekst).frame(maxWidth: .infinity, alignment: .leading)
                            Text(deel.portie).foregroundStyle(Kleur.dim).fixedSize()
                        }
                        .font(.tekst(15)).accessibilityElement(children: .combine)
                    }
                }
                .padding(.vertical, 12)
            }
            Button(t("Toevoegen aan dag")) { blad = .gebruik(m) }.buttonStyle(VoedingRandKnop()).padding(.top, 6)
                .accessibilityLabel(t("{naam} toevoegen aan dag", ["naam": m.opScherm]))
            if isOpen {
                Button(t("Deel met een QR-code")) { blad = .deel(m) }.buttonStyle(VoedingLinkKnop()).padding(.top, 6)
                Button(t("Verwijderen")) { weg = m }.buttonStyle(VoedingLinkKnop(kleur: Kleur.dim)).disabled(bezig)
            }
        }
        .padding(.horizontal, 16).padding(.top, 8).padding(.bottom, 14).frame(maxWidth: .infinity, alignment: .leading).kaart()
    }

    private func laad() async {
        do { lijst = try await MaaltijdenBewaard.laad(sessie); fout = nil }
        catch { if lijst == nil { fout = error.localizedDescription } }
    }

    private func verwijder(_ m: MaaltijdenBewaard) async {
        guard let wie = sessie.tokens?.userId, !bezig else { return }
        bezig = true
        defer { bezig = false }
        do {
            _ = try await VoedingNet.verwijder("personal_meals", ["id": "eq.\(m.id)", "user_id": "eq.\(wie)"], sessie)
            withAnimation(.easeOut(duration: 0.18)) { lijst?.removeAll { $0.id == m.id } }
            terug.toon(t("{naam} verwijderd", ["naam": m.opScherm]))
        } catch { terug.toon(t("Verwijderen mislukt: {fout}", ["fout": error.localizedDescription])) }
    }
}

// MARK: opnieuw toevoegen aan een dag

struct MaaltijdenGebruikBlad: View {
    @EnvironmentObject private var sessie: Sessie
    @Environment(\.dismiss) private var sluit
    let model: VoedingModel
    let maaltijd: MaaltijdenBewaard
    /// Na het toevoegen: wat erbij kwam, voor "Zet terug".
    let klaar: (VoedingBij) -> Void

    private let keuze: VoedingKeuze
    @State private var datum = Date()
    @State private var moment = Maaltijd.nu
    @State private var porties = 1.0
    @State private var bezig = false
    @State private var fout: String?
    @State private var aanvraag = UUID().uuidString.lowercased()
    @State private var geprobeerd = false

    init(model: VoedingModel, maaltijd: MaaltijdenBewaard, klaar: @escaping (VoedingBij) -> Void) {
        self.model = model; self.maaltijd = maaltijd; self.klaar = klaar
        keuze = VoedingKeuze(bewaard: maaltijd)
    }

    var body: some View {
        let nu = keuze.macro(porties)
        VoedingVenster(titel: maaltijd.opScherm, onder: VoedingTekst.kcal(nu.kcal), sluit: { sluit() }) {
            VStack(alignment: .leading, spacing: 0) {
                VoedingHoeveelheidKiezer(basis: keuze.basis, maat: nil, hoeveel: $porties).padding(.top, 20)
                VoedingMacroRegel(macro: nu).padding(.top, 10)
                VoedingLabel(tekst: t("Dag")).padding(.top, 20)
                DatePicker(t("Dag"), selection: $datum, in: ...(Calendar.current.date(byAdding: .day, value: 1, to: Date()) ?? Date()), displayedComponents: .date)
                    .labelsHidden().tint(Kleur.accent).environment(\.locale, Taal.nu.locale).frame(minHeight: 44)
                VoedingLabel(tekst: t("Maaltijd")).padding(.top, 10).padding(.bottom, 6)
                VoedingPillen(maaltijd: $moment)
            }
            .disabled(geprobeerd)
            if let fout { VoedingMeldingRegel(tekst: fout).padding(.top, 14) }
            Button(bezig ? t("Bezig…") : geprobeerd ? t("Opnieuw proberen") : t("Toevoegen aan dag")) { Task { await bewaar() } }.buttonStyle(HoofdKnop()).disabled(bezig).padding(.top, 22)
        }
        .presentationDetents([.large])
    }

    private func bewaar() async {
        guard !bezig, sessie.tokens?.userId != nil else { return }
        bezig = true; fout = nil
        defer { bezig = false }
        let dag = Opmaak.iso(datum)
        let data: JSON = ["datum": .tekst(dag), "maaltijd": .tekst(moment.rawValue), "name": .tekst(maaltijd.naam), "items": .lijst(keuze.items(porties)), "remember": false]
        do {
            let (rij, wacht) = try await model.bewaarNieuw(data, dag: dag, aanvraag: aanvraag, sessie)
            NotificationCenter.default.post(name: .voedingGewijzigd, object: dag)
            sluit(); klaar(VoedingBij(aanvraag: aanvraag, dag: dag, id: wacht ? .null : rij["id"]))
        } catch {
            // Dezelfde registratie opnieuw versturen maakt niets dubbel: dag, maaltijd en porties blijven staan.
            fout = error.localizedDescription; geprobeerd = true
        }
    }
}

// MARK: delen met een QR-code

struct MaaltijdenDeelBlad: View {
    @Environment(\.dismiss) private var sluit
    let maaltijd: MaaltijdenBewaard
    @State private var link: URL?
    @State private var beeld: UIImage?
    @State private var status: String?
    @State private var fout: String?

    var body: some View {
        VoedingVenster(titel: t("Deel je maaltijd"), onder: maaltijd.opScherm, sluit: { sluit() }) {
            VoedingStil(tekst: t("Wie deze code scant krijgt een kopie van de maaltijdnaam, ingrediënten en voedingswaarden. Je account, dagboek en foto blijven privé.")).padding(.top, 14)
            if let beeld {
                Image(uiImage: beeld).interpolation(.none).resizable().scaledToFit().frame(maxWidth: 340).clipShape(RoundedRectangle(cornerRadius: 8)).frame(maxWidth: .infinity).padding(.vertical, 18)
                    .accessibilityLabel(t("QR-code om deze maaltijd te delen"))
                Button(status ?? t("Kopieer deellink")) { UIPasteboard.general.string = link?.absoluteString; status = t("Deellink gekopieerd.") }.buttonStyle(VoedingStilKnop())
            }
            VoedingMeldingRegel(tekst: fout).padding(.top, 14)
        }
        .onAppear {
            do {
                let url = try maaltijd.deelLink()
                link = url
                let filter = CIFilter.qrCodeGenerator()
                filter.message = Data(url.absoluteString.utf8); filter.correctionLevel = "M"
                guard let uit = filter.outputImage else { throw AppFout(t("Deze maaltijdcode kon niet worden gelezen.")) }
                // Een witte rand rond de code, zoals in de web-app: zonder rand leest een scanner ze slecht.
                let groot = uit.transformed(by: CGAffineTransform(scaleX: 10, y: 10))
                let rand = groot.extent.insetBy(dx: -40, dy: -40)
                let metRand = groot.composited(over: CIImage(color: .white).cropped(to: rand))
                guard let cg = CIContext().createCGImage(metRand, from: rand) else { throw AppFout(t("Deze maaltijdcode kon niet worden gelezen.")) }
                beeld = UIImage(cgImage: cg)
            } catch { fout = error.localizedDescription }
        }
    }
}

// MARK: maaltijd samenstellen

struct MaaltijdenSamenstelBlad: View {
    @EnvironmentObject private var sessie: Sessie
    @Environment(\.dismiss) private var sluit
    /// Na het bewaren, met de naam van de maaltijd.
    let klaar: (String) async -> Void

    struct Gekozen: Identifiable {
        let id = UUID(); let product: Voedingsmiddel; let basis: VoedingBasis; var gram: Double
        var item: JSON { basis.item(gram) }
    }

    @State private var naam = ""
    @State private var zoek = ""
    @State private var db: [Voedingsmiddel]?
    @State private var gekozen: [Gekozen] = []
    @State private var fout: String?
    @State private var bezig = false
    @State private var stoppen = false
    @ObservedObject private var maten = VoedingMaten.gedeeld

    private var gewijzigd: Bool { !gekozen.isEmpty || !naam.trimmingCharacters(in: .whitespaces).isEmpty }
    private var treffers: [Voedingsmiddel] { zoek.trimmingCharacters(in: .whitespaces).count < 2 ? [] : Zoeken.zoek(db ?? [], zoek, hoogstens: 8) }

    var body: some View {
        VoedingVenster(titel: t("Maaltijd samenstellen"), bezig: bezig, sluit: { if gewijzigd { stoppen = true } else { sluit() } }) {
            VoedingLabel(tekst: t("Naam van de maaltijd")).padding(.top, 14).padding(.bottom, 6)
            TextField(t("Bv. havermout met kwark"), text: $naam).voedingVeld().accessibilityLabel(t("Naam van de maaltijd"))
                .onChange(of: naam) { if naam.count > 80 { naam = String(naam.prefix(80)) }; fout = nil }
            VoedingLabel(tekst: t("Ingrediënt zoeken")).padding(.top, 16).padding(.bottom, 6)
            TextField(t("Bv. kipfilet"), text: $zoek).autocorrectionDisabled().textInputAutocapitalization(.never).voedingVeld().accessibilityLabel(t("Ingrediënt zoeken"))
            if zoek.trimmingCharacters(in: .whitespaces).count >= 2, db != nil {
                if treffers.isEmpty { VoedingStil(tekst: t("Niets gevonden.")).padding(.top, 12) }
                ForEach(Array(treffers.enumerated()), id: \.element.id) { plek, product in
                    let maat = maten.maat(voor: product), basis = VoedingBasis(product: product, start: maten.startGram(product)), kort = VoedingMaten.naamZonderMaat(product.naam, maat)
                    let voegToe = { gekozen.append(Gekozen(product: product, basis: basis, gram: basis.start)); zoek = "" }
                    VoedingEtenRij(naam: kort, onder: "\(maten.portieTekst(basis.start, maat: maat, eenheid: product.eenheid)), \(VoedingTekst.kcal(basis.macro(basis.start).kcal))", lijn: plek > 0,
                                   plus: VoedingPlus(naam: t("{naam} toevoegen", ["naam": kort]), actie: voegToe), tik: voegToe)
                }
            }
            VStack(spacing: 10) { ForEach($gekozen) { $een in kaart($een) } }.padding(.top, gekozen.isEmpty ? 0 : 16)
            if !gekozen.isEmpty {
                let som = gekozen.map { Macro($0.item) }.reduce(Macro()) { Macro(kcal: $0.kcal + $1.kcal, eiwit: $0.eiwit + $1.eiwit) }
                VoedingStil(tekst: t("Samen {kcal} kcal en {eiwit} g eiwit", ["kcal": VoedingTekst.heel(som.kcal), "eiwit": VoedingTekst.komma(som.eiwit)])).padding(.top, 14)
            }
            if let fout { VoedingMeldingRegel(tekst: fout).padding(.top, 14) }
            Button(bezig ? t("Bezig…") : t("Bewaar in Mijn maaltijden")) { Task { await bewaar() } }.buttonStyle(HoofdKnop()).disabled(gekozen.isEmpty || bezig).opacity(gekozen.isEmpty ? 0.5 : 1).padding(.top, 20)
        }
        .vraagtVoorSluiten(gewijzigd, $stoppen) { sluit() }
        .task {
            // Alleen de voedingslijst zelf (met de eigen items van de coach): een recept heeft geen gewicht om te schalen.
            do { db = try await Voedingslijst.haalAlles(sessie).filter { $0.recept == nil } } catch { fout = t("De voedingslijst kon niet laden. Probeer opnieuw.") }
        }
    }

    private func kaart(_ een: Binding<Gekozen>) -> some View {
        let g = een.wrappedValue, maat = maten.maat(voor: g.product), kort = VoedingMaten.naamZonderMaat(g.product.naam, maat)
        return VStack(alignment: .leading, spacing: 4) {
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                Text(kort).font(.tekst(16, .semibold)).foregroundStyle(Kleur.tekst).frame(maxWidth: .infinity, alignment: .leading)
                Text(VoedingTekst.kcal(Macro(g.item).kcal)).font(.tekst(15)).foregroundStyle(Kleur.dim).fixedSize()
                Button { gekozen.removeAll { $0.id == g.id } } label: { Image(systemName: "xmark").font(.system(size: 14, weight: .medium)).foregroundStyle(Kleur.dim).frame(width: 44, height: 44).contentShape(Rectangle()) }
                    .buttonStyle(.plain).accessibilityLabel(t("Verwijder {naam}", ["naam": kort]))
            }
            VoedingHoeveelheidKiezer(basis: g.basis, maat: maat, hoeveel: een.gram)
        }
        .padding(.leading, 14).padding(.trailing, 6).padding(.top, 4).padding(.bottom, 12)
        .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(Color(hex: 0x333333), lineWidth: 1))
    }

    private func bewaar() async {
        let titel = naam.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !titel.isEmpty else { fout = t("Geef je maaltijd eerst een naam."); return }
        bezig = true; fout = nil
        defer { bezig = false }
        do {
            try await VoedingNet.bewaarMaaltijd(naam: titel, items: gekozen.map(\.item), sessie)
            sluit()
            await klaar(titel)
        } catch { fout = error.localizedDescription }
    }
}
