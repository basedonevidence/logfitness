// Mijn maaltijden, zoals app/maaltijden.html en assets/features/client/meals.js: de eigen bibliotheek van de klant.
// Een maaltijd opnieuw toevoegen aan een dag (met een aantal porties), delen met een QR-code, verwijderen, of een
// nieuwe samenstellen uit de voedingslijst. Bewaren gaat via de rpc `save_personal_meal`.
import SwiftUI
import CoreImage.CIFilterBuiltins

/// Een bewaarde maaltijd: een naam met ingrediënten (mijn-maaltijden-model.js).
struct MaaltijdenBewaard: Identifiable, Equatable {
    let id: String
    let naam: String
    let items: [JSON]
    let zoek: String

    init?(_ rij: JSON) {
        guard let id = rij["id"].idTekst, let schoon = try? VoedingMaaltijdVorm.normaal(naam: rij["data"]["name"].tekst, items: rij["data"]["items"].lijst) else { return nil }
        self.id = id; naam = schoon["name"].tekst ?? ""; items = schoon["items"].lijst
        zoek = Zoeken.norm(([naam] + items.map { $0["name"].tekst ?? "" }).joined(separator: " "))
    }

    @MainActor static func laad(_ sessie: Sessie) async throws -> [MaaltijdenBewaard] {
        guard let wie = sessie.tokens?.userId else { throw AppFout("Log opnieuw in.", status: 401) }
        do {
            let rijen = try await Rest(sessie: sessie).lees("personal_meals", ["select": "id,data,created_at", "user_id": "eq.\(wie)", "order": "created_at.desc,id.asc", "limit": "1000"])
            return rijen.compactMap(MaaltijdenBewaard.init)
        } catch let fout as AppFout where fout.status == 401 || fout.status == nil { throw fout }
        catch { throw AppFout("Je maaltijdbibliotheek kon niet laden. Probeer opnieuw.") }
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

    /// "{kcal} kcal · {eiwit} g eiwit · {kh} g KH · {vet} g vet"; een streepje waar een waarde ontbreekt.
    var macroRegel: String {
        let t = VoedingMaaltijdVorm.totalen(items)
        func toon(_ veld: String) -> String { (t[veld] ?? nil).map(VoedingTekst.js) ?? "—" }
        return "\(toon("kcal")) kcal · \(toon("eiwit")) g eiwit · \(toon("kh")) g KH · \(toon("vet")) g vet"
    }

    /// De deelcode van de web-app (encodeMeal): [1, naam, [[naam, gram, kcal, eiwit, vet, kh, vezels], ...]] in base64url.
    func deelLink() throws -> URL {
        let rijen = items.map { item in JSON.lijst([item["name"]] + VoedingMaaltijdVorm.velden.map { item[$0] }) }
        let data = try JSONEncoder().encode(JSON.lijst([1, .tekst(naam), .lijst(rijen)]))
        let tekst = data.base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
        guard tekst.count <= 2200 else { throw AppFout("Deze maaltijd is te groot voor één QR-code. Deel een maaltijd met minder ingrediënten.") }
        guard let url = URL(string: Omgeving.basis.absoluteString.trimmingCharacters(in: CharacterSet(charactersIn: "/")) + "/app/maaltijden.html#meal=" + tekst) else { throw AppFout("Deze maaltijdcode is niet geldig.") }
        return url
    }
}

struct MaaltijdenScherm: View {
    @EnvironmentObject private var sessie: Sessie
    @EnvironmentObject private var navigatie: Navigatie
    @Environment(\.dismiss) private var terug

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
    @State private var wegFout: String?
    @State private var toast: String?
    @State private var toastSoort: VoedingMelding.Soort = .ok

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                Button { terug() } label: {
                    HStack(spacing: 6) { Image(systemName: "arrow.left").font(.system(size: 13)); Text("Voeding").underline() }
                        .font(.tekst(15)).foregroundStyle(Kleur.accent).frame(minHeight: 44, alignment: .leading).contentShape(Rectangle())
                }
                .buttonStyle(.plain).accessibilityLabel("Terug naar Voeding")
                VoedingKicker(tekst: "Jouw eigen bibliotheek").padding(.top, 10)
                Text("MIJN MAALTIJDEN").font(.kop(54)).lineLimit(2).minimumScaleFactor(0.5).padding(.top, 6)
                    .foregroundStyle(LinearGradient(colors: [.white, Color(hex: 0xaaaaaa), Color(hex: 0x777777)], startPoint: .top, endPoint: .bottom))
                    .accessibilityAddTraits(.isHeader)
                Text("Bewaar je favorieten. Voeg ze opnieuw toe of deel ze met een QR-code.").font(.tekst(13)).foregroundStyle(Kleur.dim).lineSpacing(8).padding(.top, 12)
                if let toast { VoedingMeldingRegel(tekst: toast, soort: toastSoort).padding(.top, 14) }
                Button("+ Maaltijd samenstellen") { blad = .samenstellen }.buttonStyle(HoofdKnop()).padding(.top, 14).padding(.bottom, 18)
                VoedingLabel(tekst: "Zoek in je maaltijden").padding(.bottom, 6)
                TextField("Bijvoorbeeld havermout", text: $zoek).autocorrectionDisabled().voedingVeld().accessibilityLabel("Zoek in je maaltijden")
                bibliotheek.padding(.top, 8)
                Button("Nieuwe maaltijd loggen") { terug() }.buttonStyle(VoedingStilKnop()).padding(.top, 20)
            }
            .padding(.horizontal, 20).padding(.top, 8).padding(.bottom, 40)
        }
        .pagina()
        .refreshable { await laad() }
        .task { await laad() }
        .sheet(item: $blad) { keuze in
            Group {
                switch keuze {
                case .gebruik(let m): MaaltijdenGebruikBlad(maaltijd: m) { wacht in
                    // Zonder verbinding staat de registratie in de wachtrij: de melding van de web-app, geen fout.
                    if wacht { meld(Wachtrij.wachtTekst("nutrition_logs"), soort: .info) } else { meld("Maaltijd toegevoegd. Hij blijft ook in je bibliotheek.") }
                }
                case .deel(let m): MaaltijdenDeelBlad(maaltijd: m)
                case .samenstellen: MaaltijdenSamenstelBlad { await laad(); meld("Maaltijd bewaard in je bibliotheek.") }
                }
            }
            .environmentObject(sessie).presentationDragIndicator(.visible).presentationBackground(Kleur.kaart)
        }
        .alert("Maaltijd verwijderen?", isPresented: Binding(get: { weg != nil }, set: { if !$0 { weg = nil } }), presenting: weg) { m in
            Button("Annuleren", role: .cancel) {}
            Button("Uit mijn bibliotheek verwijderen", role: .destructive) { Task { await verwijder(m) } }
        } message: { m in
            Text("‘\(m.naam)’ verdwijnt uit je bibliotheek. Eerdere registraties in je dagboek blijven bestaan.")
        }
    }

    @ViewBuilder private var bibliotheek: some View {
        if let lijst {
            let q = zoek.lowercased()
            let zichtbaar = q.isEmpty ? lijst : lijst.filter { m in m.naam.lowercased().contains(q) || m.items.contains { ($0["name"].tekst ?? "").lowercased().contains(q) } }
            if let wegFout { VoedingMeldingRegel(tekst: wegFout).padding(.top, 8) }
            if zichtbaar.isEmpty {
                Text("Nog geen passende maaltijden. Bij het loggen staat ‘Bewaar ook in Mijn maaltijden’ standaard aan.").font(.tekst(14)).foregroundStyle(Kleur.dim).lineSpacing(4).padding(.top, 16)
            }
            ForEach(zichtbaar) { kaart($0).padding(.top, 16) }
        } else if let fout {
            VoedingMeldingRegel(tekst: fout).padding(.top, 16)
            Button("Opnieuw laden") { Task { await laad() } }.buttonStyle(VoedingStilKnop()).padding(.top, 10)
        } else {
            Text("Je maaltijden laden…").font(.tekst(14)).foregroundStyle(Kleur.dim).padding(.top, 16)
        }
    }

    private func kaart(_ m: MaaltijdenBewaard) -> some View {
        let isOpen = open.contains(m.id)
        return VStack(alignment: .leading, spacing: 0) {
            Text(m.naam).font(.tekst(20, .bold)).foregroundStyle(Kleur.tekst).fixedSize(horizontal: false, vertical: true).accessibilityAddTraits(.isHeader)
            Text(m.macroRegel).font(.tekst(13)).foregroundStyle(Kleur.dim).padding(.top, 4)
            Button { withAnimation(.easeOut(duration: 0.15)) { if isOpen { open.remove(m.id) } else { open.insert(m.id) } } } label: {
                HStack {
                    Text("Bestanddelen (\(m.items.count))").font(.tekst(13, .semibold)).foregroundStyle(Kleur.tekst)
                    Spacer()
                    Image(systemName: "chevron.down").font(.system(size: 11, weight: .semibold)).foregroundStyle(Kleur.accent).rotationEffect(.degrees(isOpen ? 180 : 0))
                }
                .padding(.horizontal, 16).frame(minHeight: 48).overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(Kleur.lijn, lineWidth: 1)).contentShape(Rectangle())
            }
            .buttonStyle(.plain).padding(.top, 10)
            if isOpen {
                Text(m.items.map { item in (item["name"].tekst ?? "") + (item["grams"].getal.flatMap { $0 != 0 ? " (\(VoedingTekst.js($0))g)" : nil } ?? "") }.joined(separator: " · "))
                    .font(.tekst(12)).foregroundStyle(Kleur.dim).lineSpacing(4).padding(.horizontal, 4).padding(.top, 8)
            }
            HStack(spacing: 8) {
                Button("Toevoegen aan dag") { blad = .gebruik(m) }.buttonStyle(HoofdKnop())
                Button("Deel QR-code") { blad = .deel(m) }.buttonStyle(VoedingStilKnop())
            }
            .padding(.top, 14)
            Button { wegFout = nil; weg = m } label: {
                Text("Uit bibliotheek verwijderen").font(.tekst(12)).underline().foregroundStyle(Kleur.dim).frame(minHeight: 44, alignment: .leading).contentShape(Rectangle())
            }
            .buttonStyle(.plain).padding(.top, 4)
        }
        .padding(.horizontal, 22).padding(.top, 22).padding(.bottom, 12).frame(maxWidth: .infinity, alignment: .leading).kaart()
    }

    private func meld(_ tekst: String, soort: VoedingMelding.Soort = .ok) {
        toast = tekst; toastSoort = soort
        Task { try? await Task.sleep(nanoseconds: 3_000_000_000); if toast == tekst { toast = nil } }
    }

    private func laad() async {
        do { lijst = try await MaaltijdenBewaard.laad(sessie); fout = nil }
        catch { if lijst == nil { fout = error.localizedDescription } }
    }

    private func verwijder(_ m: MaaltijdenBewaard) async {
        guard let wie = sessie.tokens?.userId else { return }
        do {
            _ = try await VoedingNet.verwijder("personal_meals", ["id": "eq.\(m.id)", "user_id": "eq.\(wie)"], sessie)
            lijst?.removeAll { $0.id == m.id }
        } catch { wegFout = error.localizedDescription }
    }
}

// MARK: opnieuw toevoegen aan een dag

struct MaaltijdenGebruikBlad: View {
    @EnvironmentObject private var sessie: Sessie
    @Environment(\.dismiss) private var sluit
    let maaltijd: MaaltijdenBewaard
    /// Na het toevoegen; `true` als de registratie op verbinding wacht.
    let klaar: (Bool) -> Void

    @State private var datum = Date()
    @State private var moment = Maaltijd.ontbijt
    @State private var porties: Double? = 1
    @State private var bezig = false
    @State private var fout: String?
    @State private var aanvraag = UUID().uuidString.lowercased()
    @State private var geprobeerd = false

    private var geldig: Bool { MaaltijdenBewaard.geldigePorties(porties) }

    var body: some View {
        VoedingBlad(kicker: nil, sluit: { sluit() }) {
            Text(maaltijd.naam.uppercased()).font(.kop(32)).foregroundStyle(Kleur.tekst).accessibilityAddTraits(.isHeader)
            VoedingStil(tekst: maaltijd.macroRegel)
            VoedingLabel(tekst: "Datum").padding(.top, 6)
            DatePicker("Datum", selection: $datum, in: ...(Calendar.current.date(byAdding: .day, value: 1, to: Date()) ?? Date()), displayedComponents: .date)
                .labelsHidden().tint(Kleur.accent).environment(\.locale, Opmaak.locale).frame(minHeight: 44).disabled(geprobeerd)
            VoedingLabel(tekst: "Maaltijd").padding(.top, 2)
            VoedingPillen(keuzes: Maaltijd.allCases.map { ($0, $0 == .snack ? "Snack" : $0.label) }, gekozen: $moment).disabled(geprobeerd)
            VoedingLabel(tekst: "Aantal porties").padding(.top, 2)
            HStack(spacing: 12) {
                Slider(value: Binding(get: { min(4, max(0.25, porties ?? 1)) }, set: { porties = ($0 / 0.25).rounded() * 0.25 }), in: 0.25...4).tint(Kleur.accent)
                    .accessibilityLabel("Porties kiezen met de schuif")
                VoedingGetalVeld(waarde: porties, label: "Aantal porties", breedte: 84) { porties = $0 }
            }
            .disabled(geprobeerd)
            if geldig, let n = porties {
                let t = maaltijd.totalen(n)
                Text("\(VoedingTekst.rond(t.kcal)) kcal · \(VoedingTekst.js(t.eiwit)) g eiwit · \(VoedingTekst.js(t.kh)) g KH · \(VoedingTekst.js(t.vet)) g vet").font(.tekst(13)).foregroundStyle(Kleur.accent)
            } else {
                Text("Vul een aantal porties in dat groter is dan 0.").font(.tekst(13)).foregroundStyle(Kleur.accent)
            }
            Button(bezig ? "Bezig…" : geprobeerd ? "Dezelfde registratie opnieuw bevestigen" : "Toevoegen aan dag") { Task { await bewaar() } }
                .buttonStyle(HoofdKnop()).disabled(bezig || !geldig).padding(.top, 6)
            VoedingMeldingRegel(tekst: fout)
        }
        .presentationDetents([.large])
    }

    private func bewaar() async {
        guard !bezig, geldig, let n = porties, let wie = sessie.tokens?.userId else { return }
        bezig = true; fout = nil
        defer { bezig = false }
        let dag = Opmaak.iso(datum)
        let data: JSON = ["datum": .tekst(dag), "maaltijd": .tekst(moment.rawValue), "name": .tekst(maaltijd.naam), "items": .lijst(maaltijd.itemsVoorDag(n)), "remember": false]
        do {
            let uitkomst = try await API(sessie: sessie).bewaarOfWacht(tabel: "nutrition_logs", rij: ["user_id": .tekst(wie), "log_date": .tekst(dag), "request_id": .tekst(aanvraag), "data": data])
            NotificationCenter.default.post(name: .voedingGewijzigd, object: dag)
            sluit(); klaar(uitkomst.wacht)
        } catch { fout = error.localizedDescription; geprobeerd = true }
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
        VoedingBlad(kicker: nil, sluit: { sluit() }) {
            Text("DEEL JE MAALTIJD").font(.kop(32)).foregroundStyle(Kleur.tekst).accessibilityAddTraits(.isHeader)
            Text(maaltijd.naam).font(.tekst(16)).foregroundStyle(Kleur.tekst)
            VoedingStil(tekst: "Wie deze code scant krijgt een kopie van de maaltijdnaam, ingrediënten en voedingswaarden. Je account, dagboek en foto blijven privé.")
            if let beeld {
                Image(uiImage: beeld).interpolation(.none).resizable().scaledToFit().clipShape(RoundedRectangle(cornerRadius: 8)).padding(.vertical, 12)
                    .accessibilityLabel("QR-code om deze maaltijd te delen")
                Button("Kopieer deellink") { UIPasteboard.general.string = link?.absoluteString; status = "Deellink gekopieerd." }.buttonStyle(VoedingStilKnop())
            }
            if let status { VoedingStil(tekst: status) }
            VoedingMeldingRegel(tekst: fout)
        }
        .onAppear {
            do {
                let url = try maaltijd.deelLink()
                link = url
                let filter = CIFilter.qrCodeGenerator()
                filter.message = Data(url.absoluteString.utf8); filter.correctionLevel = "M"
                guard let uit = filter.outputImage else { throw AppFout("Deze maaltijdcode kon niet worden gelezen.") }
                // Een witte rand rond de code, zoals in de web-app: zonder rand leest een scanner ze slecht.
                let groot = uit.transformed(by: CGAffineTransform(scaleX: 10, y: 10))
                let rand = groot.extent.insetBy(dx: -40, dy: -40)
                let metRand = groot.composited(over: CIImage(color: .white).cropped(to: rand))
                guard let cg = CIContext().createCGImage(metRand, from: rand) else { throw AppFout("Deze maaltijdcode kon niet worden gelezen.") }
                beeld = UIImage(cgImage: cg)
            } catch { fout = error.localizedDescription }
        }
    }
}

// MARK: maaltijd samenstellen

struct MaaltijdenSamenstelBlad: View {
    @EnvironmentObject private var sessie: Sessie
    @Environment(\.dismiss) private var sluit
    let klaar: () async -> Void

    struct Gekozen: Identifiable { let id = UUID(); let product: Voedingsmiddel; var gram: Int }

    @State private var naam = ""
    @State private var zoek = ""
    @State private var db: [Voedingsmiddel]?
    @State private var gekozen: [Gekozen] = []
    @State private var status: String?
    @State private var bezig = false

    private var treffers: [Voedingsmiddel] { zoek.trimmingCharacters(in: .whitespaces).count < 2 ? [] : Zoeken.zoek(db ?? [], zoek, hoogstens: 8) }
    private func waarden(_ g: Gekozen) -> Macro { Portie.van(g.product.per100, gram: g.gram) }

    var body: some View {
        VoedingBlad(kicker: nil, sluit: { sluit() }) {
            Text("MAALTIJD SAMENSTELLEN").font(.kop(32)).foregroundStyle(Kleur.tekst).accessibilityAddTraits(.isHeader)
            VoedingLabel(tekst: "Naam van de maaltijd")
            TextField("Bv. havermout met kwark", text: $naam).voedingVeld().accessibilityLabel("Naam van de maaltijd")
                .onChange(of: naam) { if naam.count > 80 { naam = String(naam.prefix(80)) } }
            VoedingLabel(tekst: "Ingrediënt zoeken").padding(.top, 2)
            TextField("Bv. kipfilet", text: $zoek).autocorrectionDisabled().textInputAutocapitalization(.never).voedingVeld().accessibilityLabel("Ingrediënt zoeken")
            if zoek.trimmingCharacters(in: .whitespaces).count >= 2, db != nil {
                if treffers.isEmpty { VoedingStil(tekst: "Niets gevonden.") }
                ForEach(treffers) { product in
                    Button { gekozen.append(Gekozen(product: product, gram: product.portieGram)); zoek = "" } label: {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(product.naam).font(.tekst(15)).foregroundStyle(Kleur.tekst).multilineTextAlignment(.leading)
                            Text("\(product.portieTekst) · \(VoedingTekst.rond(product.portie.kcal)) kcal").font(.tekst(11)).foregroundStyle(Kleur.dim)
                        }
                        .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading).padding(.horizontal, 12).padding(.vertical, 8)
                        .background(Kleur.veld).clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                        .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).stroke(Kleur.lijn, lineWidth: 1))
                    }
                    .buttonStyle(.plain)
                }
            }
            ForEach($gekozen) { $g in
                let m = waarden(g)
                VStack(alignment: .leading, spacing: 6) {
                    HStack(spacing: 10) {
                        Text(g.product.naam).font(.tekst(14, .semibold)).foregroundStyle(Kleur.tekst).frame(maxWidth: .infinity, alignment: .leading)
                        Text("\(VoedingTekst.rond(m.kcal)) kcal").font(.tekst(13, .semibold)).foregroundStyle(Kleur.accent).fixedSize()
                        Button { gekozen.removeAll { $0.id == g.id } } label: {
                            Image(systemName: "xmark").font(.system(size: 13)).foregroundStyle(Kleur.dim).frame(width: 44, height: 44).overlay(Circle().stroke(Kleur.lijn, lineWidth: 1).padding(3))
                        }
                        .buttonStyle(.plain).accessibilityLabel("Verwijder \(g.product.naam)")
                    }
                    Text("\(VoedingTekst.rond1(m.eiwit))g eiwit · \(VoedingTekst.rond1(m.kh))g KH · \(VoedingTekst.rond1(m.vet))g vet · \(VoedingTekst.rond1(m.vezels))g vezels").font(.tekst(12)).foregroundStyle(Kleur.dim)
                    HStack(spacing: 10) {
                        Slider(value: Binding(get: { Double(min(500, max(10, g.gram))) }, set: { g.gram = Int(($0 / 5).rounded() * 5) }), in: 10...500).tint(Kleur.accent)
                            .accessibilityLabel("Portie \(g.product.naam) in gram (schuif)")
                        VoedingGetalVeld(waarde: Double(g.gram), label: "Gram \(g.product.naam)", decimaal: false, breedte: 76) { if let n = $0, n >= 1 { g.gram = min(5000, Int(n.rounded())) } }
                        Text("g").font(.tekst(12)).foregroundStyle(Kleur.dim)
                    }
                }
                .padding(.horizontal, 14).padding(.vertical, 12).overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(Kleur.lijn, lineWidth: 1))
            }
            if !gekozen.isEmpty {
                let kcal = gekozen.reduce(0.0) { $0 + waarden($1).kcal }, eiwit = gekozen.reduce(0.0) { $0 + waarden($1).eiwit }
                VoedingStil(tekst: "Totaal: \(VoedingTekst.rond(kcal)) kcal · \(VoedingTekst.rond1(eiwit)) g eiwit")
            }
            Button(bezig ? "Bezig…" : "Bewaar in mijn maaltijden") { Task { await bewaar() } }.buttonStyle(HoofdKnop()).disabled(gekozen.isEmpty || bezig).opacity(gekozen.isEmpty ? 0.5 : 1)
            VoedingMeldingRegel(tekst: status)
        }
        .task {
            // Alleen de voedingslijst zelf (met de eigen items van de coach): een recept heeft geen gewicht om te schalen.
            do { db = try await Voedingslijst.haalAlles(sessie).filter { $0.recept == nil } } catch { status = "De voedingsdatabank kon niet laden. Probeer opnieuw." }
        }
    }

    private func bewaar() async {
        let titel = naam.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !titel.isEmpty else { status = "Geef je maaltijd eerst een naam."; return }
        bezig = true; status = nil
        defer { bezig = false }
        let items = gekozen.map { g -> JSON in
            let m = waarden(g)
            return ["name": .tekst(g.product.naam), "grams": .getal(Double(g.gram)), "kcal": .getal(m.kcal), "eiwit": .getal(m.eiwit), "vet": .getal(m.vet), "kh": .getal(m.kh), "vezels": .getal(m.vezels)]
        }
        do {
            try await VoedingNet.bewaarMaaltijd(naam: titel, items: items, sessie)
            await klaar()
            sluit()
        } catch { status = error.localizedDescription }
    }
}
