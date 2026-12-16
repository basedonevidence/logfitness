// Alles achter de plus van een maaltijd, zoals de vensters van app/voeding.html: de vier manieren om toe te voegen,
// zoeken (eigen lijst, eigen items van de coach, recepten, merkproducten op vraag), de portie kiezen, een recept
// loggen, een eigen maaltijd invullen, een streepjescode opzoeken en een bewaarde maaltijd kiezen.
// Eén blad wisselt van inhoud (VoedingFlow.stap), net zoals de web-app het ene venster door het andere vervangt.
import SwiftUI
import PhotosUI

/// Een maaltijd die de klant nakijkt na een beschrijving of een foto (meal-review-model.js).
struct VoedingNakijk {
    enum Bron { case tekst, foto }
    var bron: Bron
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
    enum Stap { case acties, zoek, portie, recept, eigen, streepjescode, maaltijden, tekst }
    struct Opbouw { var items: [JSON]; var naam = ""; var bewaren = true }

    @Published var open = false
    @Published var stap = Stap.acties
    @Published var maaltijd = Maaltijd.nu
    /// "Maak een maaltijd": de items verzamelen zich hier tot de klant ze als één registratie bewaart.
    @Published var opbouw: Opbouw?
    @Published var item: Voedingsmiddel?
    @Published var nakijk: VoedingNakijk?
    /// De klant zoekt een ingrediënt voor de lijst die hij nakijkt: het gaat naar die lijst, niet naar de dag.
    @Published var voorLijst = false
    /// De beschrijving in woorden blijft staan tot ze bewaard is.
    @Published var beschrijving = ""
    /// De klant koos "Foto toevoegen": het blad sluit en de pagina start de gedeelde fotostroom.
    @Published var fotoVraag = 0
    var nieuwInLijst: Int?
    var eigenVanuit = Stap.zoek

    func start(_ maaltijd: Maaltijd) {
        self.maaltijd = maaltijd; stap = .acties; voorLijst = false; open = true
    }
    func naar(_ nieuw: Stap) { stap = nieuw }
    func sluit() { open = false; voorLijst = false }

    /// Het gekozen ingrediënt gaat naar de lijst die de klant nakijkt; het blad van die lijst komt terug.
    func naarLijst(_ item: JSON?) {
        voorLijst = false
        if var gekozen = item, var lijst = nakijk, lijst.items.count < 30 {
            gekozen["toegevoegd"] = true
            lijst.items.append(gekozen); nakijk = lijst; nieuwInLijst = lijst.items.count - 1
        }
        stap = .tekst
    }
}

struct VoedingFlowBlad: View {
    @ObservedObject var model: VoedingModel
    @ObservedObject var flow: VoedingFlow
    var fotoWacht = false

    var body: some View {
        Group {
            switch flow.stap {
            case .acties: VoedingActies(flow: flow, fotoWacht: fotoWacht)
            case .zoek: VoedingZoek(model: model, flow: flow)
            case .portie: if let item = flow.item { VoedingPortie(model: model, flow: flow, item: item).id(item.id) }
            case .recept: if let recept = flow.item?.recept { VoedingReceptPortie(model: model, flow: flow, recept: recept) }
            case .eigen: VoedingEigenMaaltijd(model: model, flow: flow)
            case .streepjescode: VoedingStreepjescode(flow: flow)
            case .maaltijden: VoedingMaaltijdKies(model: model, flow: flow)
            case .tekst: VoedingTekstBlad(model: model, flow: flow)
            }
        }
        .presentationDetents(flow.stap == .acties ? [.height(300), .large] : [.large])
        .presentationDragIndicator(.visible)
        .presentationBackground(Kleur.kaart)
    }
}

// MARK: de vier manieren

struct VoedingActies: View {
    @ObservedObject var flow: VoedingFlow
    var fotoWacht = false

    var body: some View {
        VoedingBlad(kicker: "Toevoegen aan \(flow.maaltijd.label.lowercased())", sluit: { flow.sluit() }) {
            LazyVGrid(columns: [GridItem(.flexible(), spacing: 12), GridItem(.flexible())], spacing: 12) {
                Button { flow.sluit(); flow.fotoVraag += 1 } label: { actie("camera", fotoWacht ? "Foto (1)" : "Foto toevoegen") }.buttonStyle(HoofdKnop())
                    .accessibilityLabel(fotoWacht ? "Foto (1), onafgewerkte foto" : "Foto toevoegen")
                Button { flow.voorLijst = false; flow.naar(.zoek) } label: { actie("magnifyingglass", "Zoeken") }.buttonStyle(VoedingStilKnop())
                Button { flow.naar(.tekst) } label: { actie("pencil", "Beschrijf je voeding") }.buttonStyle(VoedingStilKnop())
                Button { flow.naar(.maaltijden) } label: { actie("rectangle.grid.1x2", "Mijn maaltijden") }.buttonStyle(VoedingStilKnop())
            }
            .padding(.top, 4)
            if fotoWacht { VoedingStil(tekst: "Je foto staat klaar. Tik op Foto (1) om verder te werken.") }
        }
    }

    private func actie(_ teken: String, _ tekst: String) -> some View {
        HStack(spacing: 8) { Image(systemName: teken).font(.system(size: 16)); Text(tekst).lineLimit(2).minimumScaleFactor(0.75) }.padding(.horizontal, 6).frame(minHeight: 56)
    }
}

// MARK: zoeken

struct VoedingZoek: View {
    @EnvironmentObject private var sessie: Sessie
    @ObservedObject var model: VoedingModel
    @ObservedObject var flow: VoedingFlow

    enum Merk { case bezig, fout(String), klaar([Voedingsmiddel], String) }

    @State private var vraag = ""
    @State private var lijst: [Voedingsmiddel]?
    @State private var laadFout: String?
    @State private var merk: [String: Merk] = [:]
    @State private var bezig = false
    @State private var fout: String?
    @State private var aanvraag = UUID().uuidString.lowercased()
    @FocusState private var focus: Bool

    private var q: String { vraag.trimmingCharacters(in: .whitespaces) }
    private var treffers: [Voedingsmiddel] { Zoeken.zoek(lijst ?? [], q) }
    private static let druk = "Merkproducten zoeken lukt nu niet. Probeer het zo opnieuw of vul het etiket zelf in."

    var body: some View {
        VoedingBlad(kicker: "Zoek voeding", sluit: { if flow.voorLijst { flow.naarLijst(nil) } else { flow.sluit() } }) {
            VoedingLabel(tekst: "Voedingsmiddel of recept zoeken")
            TextField("Bv. kipfilet, banaan, kip wrap…", text: $vraag).autocorrectionDisabled().textInputAutocapitalization(.never).submitLabel(.search)
                .focused($focus).voedingVeld().accessibilityLabel("Voedingsmiddel of recept zoeken")
                .onSubmit { if let eerste = treffers.first { kies(eerste) } else if q.count >= 2, merk[q.lowercased()] == nil { Task { await zoekMerk(q) } } }
            // Tijdens het typen staan de resultaten meteen onder het zoekvak, niet onder de knoppen.
            if q.count >= 2 { resultaten }
            if flow.opbouw == nil && !flow.voorLijst {
                Button("+ Eigen maaltijd toevoegen") { flow.eigenVanuit = .zoek; flow.naar(.eigen) }.buttonStyle(VoedingGrijsKnop())
            }
            Button("Streepjescode scannen of intypen") { flow.naar(.streepjescode) }.buttonStyle(VoedingGrijsKnop())
            if flow.opbouw != nil && !flow.voorLijst { opbouwBanner }
        }
        .task {
            focus = flow.opbouw == nil || flow.voorLijst
            do { lijst = try await Voedingslijst.haalAlles(sessie); laadFout = nil } catch { laadFout = error.localizedDescription }
        }
    }

    @ViewBuilder private var resultaten: some View {
        let stand = merk[q.lowercased()]
        VStack(alignment: .leading, spacing: 0) {
            if lijst == nil {
                leeg(laadFout.map { "Zoeken mislukt: \($0)" } ?? "Database laden…")
            } else {
                let gevonden = treffers
                if !gevonden.isEmpty {
                    if stand != nil { tussenkop("MDK-voedingsdatabank") }
                    ForEach(gevonden) { rij($0) }
                } else if stand == nil { leeg("Geen resultaten in de MDK-voedingsdatabank.") }
                switch stand {
                case .none:
                    Button("Zoek \"\(q)\" bij merkproducten") { Task { await zoekMerk(q) } }.buttonStyle(VoedingRandKnop()).padding(.top, 12)
                case .bezig?:
                    tussenkop("Merkproducten")
                    merkMelding("Merkproducten zoeken…")
                case .fout(let tekst)?:
                    tussenkop("Merkproducten")
                    merkMelding(tekst)
                    Button("Opnieuw proberen") { Task { await zoekMerk(q) } }.buttonStyle(VoedingRandKnop()).padding(.top, 12)
                case .klaar(let items, let status)?:
                    tussenkop("Merkproducten")
                    if status == "busy" || status == "down" {
                        merkMelding(Self.druk)
                        Button("Opnieuw proberen") { Task { await zoekMerk(q) } }.buttonStyle(VoedingRandKnop()).padding(.top, 12)
                    } else if items.isEmpty {
                        merkMelding("Geen merkproduct gevonden voor \"\(q)\". Probeer de streepjescode, of vul het etiket zelf in.")
                    } else {
                        ForEach(items) { rij($0) }
                        Text("Uit Open Food Facts (ODbL), ingevuld door gebruikers. Kijk de waarden na op het etiket.").font(.tekst(12)).foregroundStyle(VoedingKleur.dimmer)
                            .lineSpacing(3).padding(.horizontal, 8).padding(.top, 8)
                    }
                }
            }
        }
    }

    private func tussenkop(_ tekst: String) -> some View {
        Text(tekst.uppercased()).font(.tekst(12)).tracking(1).foregroundStyle(Kleur.dim).padding(.horizontal, 8).padding(.top, 16).padding(.bottom, 4)
    }
    private func leeg(_ tekst: String) -> some View {
        Text(tekst).font(.tekst(14)).foregroundStyle(VoedingKleur.dimmer).multilineTextAlignment(.center).frame(maxWidth: .infinity).padding(.vertical, 24)
    }
    private func merkMelding(_ tekst: String) -> some View {
        Text(tekst).font(.tekst(14)).foregroundStyle(Kleur.dim).multilineTextAlignment(.center).frame(maxWidth: .infinity).padding(.horizontal, 8).padding(.top, 16)
    }

    private func rij(_ item: Voedingsmiddel) -> some View {
        let recept = item.recept != nil
        let kcal = VoedingTekst.rond(item.portie.kcal)
        return Button { kies(item) } label: {
            HStack(spacing: 12) {
                VoedingIcoon(naam: item.naam)
                VStack(alignment: .leading, spacing: 2) {
                    Text(item.naam).font(.tekst(14.5, .medium)).foregroundStyle(Kleur.tekst).multilineTextAlignment(.leading)
                    Text("\(item.portieTekst) · \(kcal) kcal · \(VoedingTekst.rond1(item.portie.eiwit))g E").font(.tekst(12)).foregroundStyle(Kleur.dim)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                VoedingBronMerk(tekst: item.isMerk ? "off" : recept ? "kookboek" : "mdk", geel: !item.isMerk)
            }
            .padding(.horizontal, 8).padding(.vertical, 10).frame(minHeight: 44).contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(item.isMerk ? "\(item.naam), \(kcal) kcal, uit Open Food Facts, portie kiezen" : recept ? "\(item.naam), \(kcal) kcal, recept uit het MDK-kookboek, portie kiezen" : "\(item.naam), \(kcal) kcal, portie kiezen")
    }

    private func kies(_ item: Voedingsmiddel) {
        flow.item = item
        flow.naar(item.recept != nil ? .recept : .portie)
    }

    /// Merkproducten: Open Food Facts via de eigen server, pas na een tik (nooit tijdens het typen).
    private func zoekMerk(_ term: String) async {
        let sleutel = term.lowercased()
        if case .bezig? = merk[sleutel] { return }
        merk[sleutel] = .bezig
        struct Antwoord: Decodable { let items: [JSON]; let status: String }
        do {
            let uit: Antwoord = try await API(sessie: sessie).get("food/search", ["q": String(term.prefix(80))], wacht: 15)
            merk[sleutel] = .klaar(uit.items.enumerated().compactMap { Voedingsmiddel($0.element, bron: "off", volgnummer: $0.offset) }, uit.status)
        } catch { merk[sleutel] = .fout(error.localizedDescription) }
    }

    // MARK: maaltijd in opbouw

    @ViewBuilder private var opbouwBanner: some View {
        if let opbouw = flow.opbouw {
            let kcal = opbouw.items.reduce(0.0) { $0 + ($1["kcal"].getal ?? 0) }
            VStack(alignment: .leading, spacing: 0) {
                Text("Maaltijd in opbouw · \(opbouw.items.count) \(opbouw.items.count == 1 ? "item" : "items") · \(VoedingTekst.rond(kcal)) kcal").font(.tekst(14.5, .semibold)).foregroundStyle(Kleur.accent)
                VStack(spacing: 0) {
                    ForEach(Array(opbouw.items.enumerated()), id: \.offset) { plek, item in
                        if plek > 0 { Rectangle().fill(Kleur.accent.opacity(0.18)).frame(height: 1) }
                        HStack(alignment: .firstTextBaseline, spacing: 12) {
                            Text(item["name"].tekst ?? "?").font(.tekst(13.5)).foregroundStyle(Kleur.tekst).frame(maxWidth: .infinity, alignment: .leading)
                            Text("\(item["grams"].getal.map { "\(VoedingTekst.js($0)) g" } ?? "1 portie") · \(VoedingTekst.rond(item["kcal"].getal ?? 0)) kcal").font(.tekst(13.5)).foregroundStyle(Kleur.dim).fixedSize()
                        }
                        .padding(.vertical, 5)
                    }
                }
                .padding(.top, 8)
                VoedingLabel(tekst: "Naam van je maaltijd").padding(.top, 12).padding(.bottom, 6)
                TextField("Bv. ontbijtbowl", text: Binding(get: { flow.opbouw?.naam ?? "" }, set: { flow.opbouw?.naam = String($0.prefix(200)) })).voedingVeld()
                    .accessibilityLabel("Naam van je maaltijd")
                Toggle(isOn: Binding(get: { flow.opbouw?.bewaren ?? true }, set: { flow.opbouw?.bewaren = $0 })) {
                    Text("Bewaar ook in Mijn maaltijden").font(.tekst(14)).foregroundStyle(Kleur.tekst)
                }
                .tint(Kleur.accent).frame(minHeight: 44).padding(.top, 8)
                VoedingMeldingRegel(tekst: fout).padding(.top, 4)
                Button(bezig ? "Bezig…" : "Maaltijd toevoegen aan dag") { Task { await bewaarOpbouw() } }.buttonStyle(HoofdKnop()).disabled(bezig).padding(.top, 12)
                Button("Maaltijd annuleren") { flow.opbouw = nil }.buttonStyle(VoedingStilKnop()).disabled(bezig).padding(.top, 12)
            }
            .padding(.horizontal, 16).padding(.vertical, 14)
            .background(LinearGradient(colors: [Kleur.accent.opacity(0.05), .clear], startPoint: .leading, endPoint: .trailing))
            .clipShape(RoundedRectangle(cornerRadius: 13, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 13, style: .continuous).stroke(Kleur.accent.opacity(0.6), lineWidth: 1))
            .padding(.top, 4)
        }
    }

    private func bewaarOpbouw() async {
        guard let opbouw = flow.opbouw, !opbouw.items.isEmpty, !bezig else { return }
        bezig = true; fout = nil
        defer { bezig = false }
        let getypt = opbouw.naam.trimmingCharacters(in: .whitespacesAndNewlines)
        let naam = getypt.isEmpty ? String(opbouw.items.map { $0["name"].tekst ?? "" }.joined(separator: ", ").prefix(200)) : getypt
        do {
            try await model.voegToe(opbouw.items, maaltijd: flow.maaltijd, naam: naam, bewaarOok: opbouw.bewaren, aanvraag: aanvraag, sessie)
            flow.opbouw = nil; flow.sluit()
            model.meld("Maaltijd opgeslagen.", .ok)
        } catch { fout = "Opslaan mislukt: \(error.localizedDescription)" }
    }
}

// MARK: portie van een voedingsmiddel

struct VoedingPortie: View {
    @EnvironmentObject private var sessie: Sessie
    @ObservedObject var model: VoedingModel
    @ObservedObject var flow: VoedingFlow
    let item: Voedingsmiddel

    @State private var gram = 100
    @State private var bezig = false
    @State private var fout: String?
    @State private var aanvraag = UUID().uuidString.lowercased()

    private var waarden: Macro { gram == item.portieGram ? item.portie : Portie.van(item.per100, gram: gram) }
    private var inMaaltijd: Bool { flow.opbouw != nil || flow.voorLijst }

    var body: some View {
        VoedingBlad(kicker: "\(item.portieTekst) = \(VoedingTekst.rond(item.portie.kcal)) kcal", sluit: { if flow.voorLijst { flow.naarLijst(nil) } else { flow.sluit() } }) {
            VoedingPortieKop(naam: item.naam, kcal: VoedingTekst.rond(waarden.kcal))
            VoedingStil(tekst: "\(VoedingTekst.rond1(waarden.eiwit))g eiwit · \(VoedingTekst.rond1(waarden.kh))g KH · \(VoedingTekst.rond1(waarden.vet))g vet · \(VoedingTekst.rond1(waarden.vezels))g vezels")
            if item.isMerk { Text("Uit Open Food Facts. Kijk de waarden na op het etiket.").font(.tekst(12)).foregroundStyle(VoedingKleur.dimmer) }
            HStack(spacing: 12) {
                Slider(value: Binding(get: { Double(min(500, max(10, gram))) }, set: { gram = Portie.gram(($0 / 5).rounded() * 5) }), in: 10...500).tint(Kleur.accent)
                    .accessibilityLabel("Portiegrootte in gram")
                VoedingGetalVeld(waarde: Double(gram), label: "Exact gewicht in gram", decimaal: false, breedte: 84) { if let n = $0, n >= 1 { gram = Portie.gram(n) } }
                Text(item.eenheid).font(.tekst(14)).foregroundStyle(Kleur.dim)
            }
            .padding(.top, 4)
            if !flow.voorLijst {
                VoedingLabel(tekst: "Maaltijd").padding(.top, 2)
                VoedingPillen(maaltijd: $flow.maaltijd)
            }
            VoedingMeldingRegel(tekst: fout)
            if inMaaltijd {
                Button("Toevoegen aan maaltijd") { naarMaaltijd() }.buttonStyle(HoofdKnop()).padding(.top, 4)
            } else {
                Button(bezig ? "Bezig…" : "Toevoegen aan dag") { Task { await bewaar() } }.buttonStyle(HoofdKnop()).disabled(bezig).padding(.top, 4)
                Button("Maak een maaltijd") { flow.opbouw = .init(items: [item.item(gram: gram)]); flow.naar(.zoek) }.buttonStyle(VoedingStilKnop()).disabled(bezig)
            }
            Button("Terug naar zoeken") { flow.naar(.zoek) }.font(.tekst(13)).foregroundStyle(Kleur.dim).frame(maxWidth: .infinity, minHeight: 44)
        }
        .onAppear { gram = item.portieGram }
    }

    private func naarMaaltijd() {
        let gekozen = item.item(gram: gram)
        if flow.voorLijst { flow.naarLijst(gekozen); return }
        flow.opbouw?.items.append(gekozen)
        flow.naar(.zoek)
    }

    private func bewaar() async {
        bezig = true; fout = nil
        defer { bezig = false }
        // Losse items niet in Mijn maaltijden; alleen "Maak een maaltijd" bewaart daar.
        do {
            try await model.voegToe([item.item(gram: gram)], maaltijd: flow.maaltijd, aanvraag: aanvraag, sessie)
            flow.sluit(); model.meld("Opgeslagen.", .ok)
        } catch { fout = "Opslaan mislukt: \(error.localizedDescription)" }
    }
}

// MARK: portie van een recept uit het kookboek

struct VoedingReceptPortie: View {
    @EnvironmentObject private var sessie: Sessie
    @ObservedObject var model: VoedingModel
    @ObservedObject var flow: VoedingFlow
    let recept: VoedingRecept

    @State private var portie = "medium"
    @State private var bezig = false
    @State private var fout: String?
    @State private var bewaard: String?
    @State private var aanvraag = UUID().uuidString.lowercased()

    private var inMaaltijd: Bool { flow.opbouw != nil || flow.voorLijst }

    var body: some View {
        let p = recept.porties[portie] ?? Macro()
        VoedingBlad(kicker: "MDK-kookboek", sluit: { if flow.voorLijst { flow.naarLijst(nil) } else { flow.sluit() } }) {
            VoedingPortieKop(naam: recept.titel, kcal: "\(VoedingTekst.rond(p.kcal)) kcal")
            VoedingStil(tekst: "\(VoedingTekst.komma(p.eiwit))g eiwit · \(VoedingTekst.komma(p.kh))g KH · \(VoedingTekst.komma(p.vet))g vet")
            VoedingLabel(tekst: "Portie").padding(.top, 2)
            VoedingPillen(keuzes: recept.namen.map { ($0, VoedingRecept.label($0)) }, gekozen: $portie, naam: "Portie")
            if !flow.voorLijst {
                VoedingLabel(tekst: "Maaltijd").padding(.top, 2)
                VoedingPillen(maaltijd: $flow.maaltijd)
            }
            VoedingMeldingRegel(tekst: fout)
            Button(bezig ? "Bezig…" : inMaaltijd ? "Toevoegen aan maaltijd" : "Toevoegen aan dag") { Task { await voegToe() } }.buttonStyle(HoofdKnop()).disabled(bezig).padding(.top, 4)
            // Bewaren kan alleen buiten een maaltijd in opbouw: die bewaart zichzelf als geheel.
            if !inMaaltijd {
                Button(bewaard == portie ? "Bewaard in Mijn maaltijden" : "Bewaar in Mijn maaltijden") { Task { await bewaar() } }
                    .buttonStyle(VoedingStilKnop()).disabled(bezig || bewaard == portie).opacity(bewaard == portie ? 0.6 : 1)
            }
            Button("Terug naar zoeken") { flow.naar(.zoek) }.font(.tekst(13)).foregroundStyle(Kleur.dim).frame(maxWidth: .infinity, minHeight: 44)
        }
        .onAppear { portie = recept.standaard }
        .onChange(of: portie) { fout = nil }
    }

    private func voegToe() async {
        guard !bezig else { return }
        bezig = true; fout = nil
        defer { bezig = false }
        do {
            let item = try recept.item(portie)
            if flow.voorLijst { flow.naarLijst(item); return }
            if flow.opbouw != nil { flow.opbouw?.items.append(item); flow.naar(.zoek); return }
            try await model.voegToe([item], maaltijd: flow.maaltijd, aanvraag: aanvraag, sessie)
            flow.sluit(); model.meld("Opgeslagen.", .ok)
        } catch { fout = "Opslaan mislukt: \(error.localizedDescription)" }
    }

    private func bewaar() async {
        guard !bezig, bewaard != portie else { return }
        bezig = true; fout = nil
        defer { bezig = false }
        let deze = portie
        do {
            let maaltijd = try recept.maaltijd(deze)
            try await VoedingNet.bewaarMaaltijd(naam: maaltijd["name"].tekst, items: maaltijd["items"].lijst, sessie)
            bewaard = deze
        } catch { fout = error.localizedDescription }
    }
}

// MARK: eigen maaltijd

/// Staat los van de zoekdatabank: dit blijft in de persoonlijke bibliotheek van deze klant.
struct VoedingEigenMaaltijd: View {
    @EnvironmentObject private var sessie: Sessie
    @ObservedObject var model: VoedingModel
    @ObservedObject var flow: VoedingFlow

    @State private var naam = ""
    @State private var gram = ""
    @State private var kcal = ""
    @State private var eiwit = ""
    @State private var kh = ""
    @State private var vet = ""
    @State private var vezels = ""
    @State private var bezig = false
    @State private var melding: VoedingMelding?
    @FocusState private var focus: Bool

    var body: some View {
        VoedingBlad(kicker: "Eigen maaltijd", sluit: { flow.sluit() }) {
            VoedingLabel(tekst: "Naam")
            TextField("Bv. mama's lasagne", text: $naam).focused($focus).voedingVeld().accessibilityLabel("Naam")
                .onChange(of: naam) { if naam.count > 200 { naam = String(naam.prefix(200)) }; wisFout() }
            VoedingStil(tekst: "Vul in wat voor één portie geldt. Staat het op de verpakking per 100 gram, neem dan 100 als portie. Staan er geen vezels op, laat het veld leeg; we rekenen dan met 0.").padding(.top, 2)
            Grid(horizontalSpacing: 12, verticalSpacing: 10) {
                GridRow { veld("Portie (g)", $gram, "100", heel: true); veld("Kcal", $kcal, "0", heel: true) }
                GridRow { veld("Eiwit (g)", $eiwit, "0"); veld("Koolhydraten (g)", $kh, "0") }
                GridRow { veld("Vet (g)", $vet, "0"); veld("Vezels (g)", $vezels, "") }
            }
            VoedingMeldingRegel(tekst: melding?.tekst, soort: melding?.soort ?? .fout)
            Button("Bewaren en loggen") { Task { await bewaar(daarnaLoggen: true) } }.buttonStyle(HoofdKnop()).disabled(bezig).padding(.top, 4)
            Button("Alleen bewaren in Mijn maaltijden") { Task { await bewaar(daarnaLoggen: false) } }.buttonStyle(VoedingStilKnop()).disabled(bezig)
        }
        .onAppear { focus = true }
    }

    private func wisFout() { if melding?.soort == .fout { melding = nil } }

    private func veld(_ label: String, _ tekst: Binding<String>, _ voorbeeld: String, heel: Bool = false) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(label.uppercased()).font(.tekst(11)).tracking(0.9).foregroundStyle(Kleur.dim).lineLimit(1).minimumScaleFactor(0.8)
            TextField(voorbeeld, text: tekst).keyboardType(heel ? .numberPad : .decimalPad).voedingVeld().accessibilityLabel(label)
                .onChange(of: tekst.wrappedValue) { wisFout() }
        }
    }

    /// Leest het formulier uit. Geeft een tekst terug bij een fout, anders het maaltijditem.
    private func lees() -> Result<JSON, AppFout> {
        let schoon = naam.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !schoon.isEmpty else { return .failure(AppFout("Geef je maaltijd een naam.")) }
        func getal(_ tekst: String, verplicht: Bool) -> Double {
            let rauw = tekst.trimmingCharacters(in: .whitespaces)
            if rauw.isEmpty { return verplicht ? .nan : 0 }
            guard let n = Getal.lees(rauw), n >= 0, n <= 50_000 else { return .nan }
            return n
        }
        let waarden = [getal(gram, verplicht: true), getal(kcal, verplicht: true), getal(eiwit, verplicht: true), getal(kh, verplicht: true), getal(vet, verplicht: true), getal(vezels, verplicht: false)]
        guard !waarden.contains(where: { $0.isNaN }) else { return .failure(AppFout("Vul portie, kcal, eiwit, koolhydraten en vet in met een getal van 0 of meer.")) }
        guard waarden[0] > 0 else { return .failure(AppFout("De portie moet groter zijn dan 0 gram.")) }
        return .success(["name": .tekst(schoon), "grams": .getal(waarden[0]), "kcal": .getal(waarden[1]), "eiwit": .getal(waarden[2]), "kh": .getal(waarden[3]), "vet": .getal(waarden[4]), "vezels": .getal(waarden[5])])
    }

    private func bewaar(daarnaLoggen: Bool) async {
        let item: JSON
        switch lees() { case .failure(let f): melding = .init(tekst: f.tekst, soort: .fout); return; case .success(let i): item = i }
        bezig = true; melding = .init(tekst: "Bewaren…", soort: .info)
        defer { bezig = false }
        do {
            try await VoedingNet.bewaarMaaltijd(naam: item["name"].tekst, items: [item], sessie)
            let gramTekst = VoedingTekst.js(item["grams"].getal ?? 100)
            let alsProduct: JSON = ["name": item["name"], "portie": ["grams": item["grams"], "unit": "g", "display": .tekst("\(gramTekst) g")],
                                    "macros": ["kcal": item["kcal"], "eiwit": item["eiwit"], "vet": item["vet"], "kh": item["kh"], "vezels": item["vezels"]]]
            if daarnaLoggen, let product = Voedingsmiddel(alsProduct, bron: "mdk", volgnummer: Int.random(in: 100_000...999_999)) {
                flow.item = product; flow.naar(.portie)
            } else {
                flow.sluit(); model.meld("\(item["name"].tekst ?? "") staat nu in Mijn maaltijden.", .ok)
            }
        } catch { melding = .init(tekst: error.localizedDescription, soort: .fout) }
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
    @State private var scanner = false
    @State private var kiezer = false
    @State private var gekozen: PhotosPickerItem?

    private static let druk = "Merkproducten zoeken lukt nu niet. Probeer het zo opnieuw of vul het etiket zelf in."

    var body: some View {
        VoedingBlad(kicker: "Streepjescode", sluit: { if flow.voorLijst { flow.naarLijst(nil) } else { flow.sluit() } }) {
            VoedingStil(tekst: VoedingCamera.beschikbaar ? "Richt de camera op de streepjes, of typ de cijfers eronder over." : "Neem een scherpe foto van de streepjes, of typ de cijfers eronder over.")
            Button { if VoedingCamera.beschikbaar { scanner = true } else { kiezer = true } } label: {
                HStack(spacing: 8) { Image(systemName: "camera").font(.system(size: 16)); Text(VoedingCamera.beschikbaar ? "Streepjescode scannen" : "Foto van de streepjescode") }
            }
            .buttonStyle(HoofdKnop()).disabled(bezig)
            if VoedingCamera.beschikbaar {
                Button("Foto van de streepjescode kiezen") { kiezer = true }.buttonStyle(VoedingGrijsKnop()).disabled(bezig)
            }
            VoedingLabel(tekst: "Cijfers onder de streepjes").padding(.top, 2)
            TextField("Bv. 5410000000000", text: $code).keyboardType(.numberPad).voedingVeld().accessibilityLabel("Cijfers onder de streepjes")
                .onChange(of: code) { if code.count > 20 { code = String(code.prefix(20)) }; if melding?.soort == .fout { melding = nil; eigen = false } }
            Button("Product zoeken") { Task { await zoek(code) } }.buttonStyle(VoedingStilKnop()).disabled(bezig)
            VoedingMeldingRegel(tekst: melding?.tekst, soort: melding?.soort ?? .info)
            if eigen && !flow.voorLijst && flow.opbouw == nil {
                Button("+ Etiket zelf invullen") { flow.eigenVanuit = .streepjescode; flow.naar(.eigen) }.buttonStyle(VoedingGrijsKnop())
            }
            Button("Terug naar zoeken") { flow.naar(.zoek) }.font(.tekst(13)).foregroundStyle(Kleur.dim).frame(maxWidth: .infinity, minHeight: 44)
        }
        .fullScreenCover(isPresented: $scanner) {
            VoedingScanScherm { gelezen in
                scanner = false
                if let gelezen { code = gelezen; Task { await zoek(gelezen) } }
            }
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
        melding = .init(tekst: "Streepjescode lezen…", soort: .info); eigen = false
        guard let data = try? await keuze.loadTransferable(type: Data.self), let beeld = UIImage(data: data) else {
            melding = .init(tekst: "De foto kon niet gelezen worden. Typ de cijfers onder de streepjes over.", soort: .fout); return
        }
        guard let gelezen = await VoedingCamera.streepjescode(in: beeld) else {
            melding = .init(tekst: "Geen streepjescode gevonden op de foto. Neem de foto dichterbij en scherp, of typ de cijfers over.", soort: .fout); return
        }
        code = gelezen
        await zoek(gelezen)
    }

    private func zoek(_ invoer: String) async {
        guard !bezig else { return }
        let schoon = VoedingStreepcode.schoon(invoer)
        guard VoedingStreepcode.geldig(schoon) else { melding = .init(tekst: "Deze streepjescode klopt niet. Kijk de cijfers na.", soort: .fout); eigen = false; return }
        bezig = true; melding = .init(tekst: "Product opzoeken…", soort: .info); eigen = false
        defer { bezig = false }
        do {
            let uit: JSON = try await API(sessie: sessie).get("food/product", ["code": schoon], wacht: 15)
            if uit["status"].tekst == "ok", let product = Voedingsmiddel(uit["item"], bron: "off", volgnummer: 0) {
                flow.item = product; flow.naar(.portie); return
            }
            switch uit["status"].tekst {
            case "not_found": melding = .init(tekst: "Dit product staat niet in Open Food Facts. Vul het etiket zelf in.", soort: .info)
            case "incomplete": melding = .init(tekst: "Dit product staat in Open Food Facts zonder bruikbare voedingswaarden. Vul het etiket zelf in.", soort: .info)
            default: melding = .init(tekst: Self.druk, soort: .fout)
            }
            eigen = true
        } catch { melding = .init(tekst: error.localizedDescription, soort: .fout); eigen = true }
    }
}

// MARK: een bewaarde maaltijd kiezen

struct VoedingMaaltijdKies: View {
    @EnvironmentObject private var sessie: Sessie
    @ObservedObject var model: VoedingModel
    @ObservedObject var flow: VoedingFlow

    @State private var lijst: [MaaltijdenBewaard]?
    @State private var laadFout: String?
    @State private var tekst = ""
    @State private var gekozen: MaaltijdenBewaard?
    @State private var porties: Double? = 1
    @State private var bezig = false
    @State private var fout: String?
    @State private var aanvraag = UUID().uuidString.lowercased()

    private var geldig: Bool { MaaltijdenBewaard.geldigePorties(porties) }

    var body: some View {
        VoedingBlad(kicker: "Mijn maaltijden", sluit: { flow.sluit() }) {
            if let gekozen { portieKeuze(gekozen) } else { keuzeLijst }
        }
        .task { await laad() }
    }

    @ViewBuilder private var keuzeLijst: some View {
        // Pas vanaf zes maaltijden staat er een zoekveld: een korte lijst overzie je zo.
        if (lijst?.count ?? 0) >= 6 {
            VoedingLabel(tekst: "Zoek in je maaltijden")
            TextField("Bv. havermout", text: $tekst).autocorrectionDisabled().voedingVeld().accessibilityLabel("Zoek in je maaltijden")
        }
        if let lijst {
            let zichtbaar = MaaltijdenBewaard.zoek(lijst, tekst)
            if lijst.isEmpty { leeg("Nog geen maaltijden bewaard.") }
            else if zichtbaar.isEmpty { leeg("Geen maaltijd gevonden.") }
            else {
                VStack(spacing: 0) {
                    ForEach(zichtbaar) { maaltijd in
                        let totalen = maaltijd.totalen(1)
                        Button { gekozen = maaltijd; porties = 1; fout = nil } label: {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(maaltijd.naam).font(.tekst(14.5, .medium)).foregroundStyle(Kleur.tekst).multilineTextAlignment(.leading)
                                Text("\(VoedingTekst.rond(totalen.kcal)) kcal · \(VoedingTekst.komma(totalen.eiwit))g E").font(.tekst(12)).foregroundStyle(Kleur.dim)
                            }
                            .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading).padding(.horizontal, 8).padding(.vertical, 10).contentShape(Rectangle())
                        }
                        .buttonStyle(.plain).accessibilityLabel("\(maaltijd.naam), \(VoedingTekst.rond(totalen.kcal)) kcal, porties kiezen")
                    }
                }
            }
        } else if let laadFout {
            leeg(laadFout)
            Button("Opnieuw proberen") { self.laadFout = nil; Task { await laad() } }.buttonStyle(VoedingRandKnop())
        } else { leeg("Je maaltijden laden…") }
        Button("+ Eigen maaltijd toevoegen") { flow.eigenVanuit = .maaltijden; flow.naar(.eigen) }.buttonStyle(VoedingGrijsKnop())
    }

    private func leeg(_ tekst: String) -> some View {
        Text(tekst).font(.tekst(14)).foregroundStyle(VoedingKleur.dimmer).multilineTextAlignment(.center).frame(maxWidth: .infinity).padding(.vertical, 24)
    }

    @ViewBuilder private func portieKeuze(_ maaltijd: MaaltijdenBewaard) -> some View {
        let totalen = maaltijd.totalen(geldig ? (porties ?? 0) : 0)
        VoedingPortieKop(naam: maaltijd.naam, kcal: "\(VoedingTekst.rond(totalen.kcal)) kcal")
        VoedingStil(tekst: "\(VoedingTekst.komma(totalen.eiwit))g eiwit · \(VoedingTekst.komma(totalen.kh))g KH · \(VoedingTekst.komma(totalen.vet))g vet")
        if maaltijd.items.count > 1 { VoedingStil(tekst: maaltijd.items.map { $0["name"].tekst ?? "" }.joined(separator: " · ")) }
        VoedingLabel(tekst: "Aantal porties").padding(.top, 2)
        HStack(spacing: 12) {
            Slider(value: Binding(get: { min(4, max(0.25, porties ?? 1)) }, set: { porties = ($0 / 0.25).rounded() * 0.25 }), in: 0.25...4).tint(Kleur.accent)
                .accessibilityLabel("Aantal porties kiezen met de schuif")
            VoedingGetalVeld(waarde: porties, label: "Aantal porties", breedte: 84) { porties = $0 }
        }
        VoedingLabel(tekst: "Maaltijd").padding(.top, 2)
        VoedingPillen(maaltijd: $flow.maaltijd)
        VoedingMeldingRegel(tekst: fout)
        Button(bezig ? "Bezig…" : "Toevoegen aan dag") { Task { await bewaar(maaltijd) } }.buttonStyle(HoofdKnop()).disabled(bezig || !geldig).opacity(geldig ? 1 : 0.5).padding(.top, 4)
        Button("Andere maaltijd kiezen") { if !bezig { gekozen = nil } }.buttonStyle(VoedingStilKnop())
    }

    private func laad() async {
        do { lijst = try await MaaltijdenBewaard.laad(sessie); laadFout = nil }
        catch { if lijst == nil { laadFout = error.localizedDescription } }
    }

    private func bewaar(_ maaltijd: MaaltijdenBewaard) async {
        guard !bezig, geldig, let aantal = porties else { return }
        bezig = true; fout = nil
        defer { bezig = false }
        // De maaltijd staat al in de bibliotheek, dus ze wordt niet opnieuw bewaard.
        do {
            try await model.voegToe(maaltijd.itemsVoorDag(aantal), maaltijd: flow.maaltijd, naam: maaltijd.naam, aanvraag: aanvraag, sessie)
            flow.sluit(); model.meld("Opgeslagen.", .ok)
        } catch { fout = "Opslaan mislukt: \(error.localizedDescription)" }
    }
}
