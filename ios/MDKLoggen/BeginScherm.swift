// Het beginscherm. Waar de web-app de knop naar Skool toont, staat hier de kaart met je hoofddoel (ontwerp van
// Maxime, 16/12/2026): één doel groot, en daaronder hoogstens drie kleine doelen van de dag of de week. De coach
// kiest ze per klant in het dashboard. Een tik opent Progressie.
// Daaronder de vier tegels (werklijst van 22/12/2026, nrs. 4 en 5): Training, Dagboek, Voeding en Jouw MDK'tje, elk met
// één gewone regel over vandaag. Een training die bezig is, staat op de tegel Training en gaat verder waar je was.
import SwiftUI

struct BeginScherm: View {
    @EnvironmentObject private var sessie: Sessie
    @EnvironmentObject private var navigatie: Navigatie
    @State private var stand: DoelenStand?
    @State private var geladen = false
    @State private var fout: String?
    @State private var dag = BeginDag()
    /// De training die op dit toestel bezig is (OpenTraining.swift).
    @State private var bezig: OpenTraining?
    @State private var botje: MDKtjeSpeler?
    /// Voor welke dag en welk deel ervan het figuurtje zijn stand koos.
    @State private var botjeVan = ""
    /// Zonder verbinding: van wanneer de doelen en de stand van de dag zijn (kopie op het toestel). Nil = vers.
    @State private var standVan: Date?
    /// Hoe hoog de kaart vorige keer was: zolang ze laadt, houdt ze die plaats vrij. Zo staan de tegels bij het openen
    /// meteen waar ze horen.
    @AppStorage("mdk2-begin-kaart-hoogte") private var kaartHoogte = 0.0
    /// Hoe hoog alles boven de tegels is, en de tekst op elke tegel: wat er dan op het scherm overblijft, is voor de tekeningen.
    @State private var boven: CGFloat = 0
    @State private var tekst: [Int: CGFloat] = [:]
    @Environment(\.inBeeld) private var tabInBeeld
    @Environment(\.dynamicTypeSize) private var letters
    @ScaledMetric(relativeTo: .body) private var schaal: CGFloat = 1

    var body: some View {
        GeometryReader { ruimte in
            ScrollView {
                VStack(spacing: 8) {
                    VStack(spacing: 8) {
                        Text((sessie.voornaam.isEmpty ? t("Welkom terug") : t("Welkom {naam}", ["naam": sessie.voornaam])).uppercased())
                            .font(.kop(46)).foregroundStyle(LinearGradient.titel)
                            .lineLimit(1).minimumScaleFactor(0.5).padding(.top, 10).padding(.bottom, 4)
                            .accessibilityLabel(sessie.voornaam.isEmpty ? t("Welkom terug") : t("Welkom {naam}", ["naam": sessie.voornaam]))
                            .accessibilityAddTraits(.isHeader)

                        AansluitenStand(standVan: standVan)
                        // Wat nog op verbinding wacht, bovenaan: "1 registratie wacht op verbinding."
                        WachtrijMelding()

                        if let fout, stand == nil {
                            PaginaFout(tekst: fout) { Task { await laad() } }
                        } else {
                            Button { navigatie.ga(.progressie) } label: { HoofddoelKaart(stand: stand, vandaag: dag.datum, kcal: dag.kcal, geladen: geladen, vrij: kaartHoogte) }
                                .buttonStyle(.plain).accessibilityHint(t("Opent je progressie"))
                                .onGeometryChange(for: CGFloat.self, of: { $0.size.height }) { if stand != nil { kaartHoogte = $0 } }
                        }
                    }
                    .fixedSize(horizontal: false, vertical: true)
                    .onGeometryChange(for: CGFloat.self, of: { $0.size.height }) { boven = $0 }
                    tegels(ruimte.size.height)
                }
                .padding(.horizontal, 16).padding(.bottom, 10)
                .frame(minHeight: ruimte.size.height, alignment: .top)
            }
            .refreshable { await laad() }
        }
        .pagina()
        .task { await laad() }
        // Terug op dit tabblad: de kaart en de tegels tonen wat er intussen gelogd of ingesteld is.
        .onChange(of: navigatie.tab) { if navigatie.tab == .vandaag { Task { await laad() } } }
        .onChange(of: navigatie.paden[.vandaag]?.count ?? 0) { if (navigatie.paden[.vandaag]?.isEmpty ?? true) { Task { await laad() } } }
        // De wachtrij verstuurde iets, of de verbinding is terug en de klant tikte op verversen: de stand opnieuw lezen.
        .naVersturen(Wachtrij.tabellen) { await laad() }
        .onReceive(NotificationCenter.default.publisher(for: .verbindingVerversen)) { _ in Task { await laad() } }
        // De app komt terug, misschien pas de volgende ochtend. Op een ander tabblad of met een pagina bovenop gaat enkel gisteren
        // weg (bij terugvegen schuift dit scherm al mee in beeld); opnieuw lezen volgt als de klant hier weer staat.
        .onReceive(NotificationCenter.default.publisher(for: UIApplication.willEnterForegroundNotification)) { _ in
            _ = nieuweDag()
            if navigatie.tab == .vandaag, navigatie.paden[.vandaag]?.isEmpty ?? true { Task { await laad() } }
        }
    }

    /// In beeld: het tabblad is gekozen, de app is actief (`inBeeld` van de schil) en er staat geen pagina bovenop.
    private var inBeeld: Bool { tabInBeeld && navigatie.tab == .vandaag && (navigatie.paden[.vandaag]?.isEmpty ?? true) }

    // MARK: tegels

    /// Twee aan twee; bij heel grote letters onder elkaar, zodat elke regel leesbaar blijft. Dan schuift de pagina toch, en
    /// staan de tekeningen op hun grootst.
    @ViewBuilder private func tegels(_ hoogte: CGFloat) -> some View {
        if letters.isAccessibilitySize {
            VStack(spacing: 8) { trainingTegel; dagboekTegel; voedingTegel; mdktjeTegel }.environment(\.tegelBeeld, kant(78))
        } else {
            // Wat een rij nodig heeft zonder haar tekeningen: de tekst, 8 boven, 8 onder en 6 ertussen.
            let eerste = max(tekst[0] ?? 0, tekst[1] ?? 0) + 22, tweede = max(tekst[2] ?? 0, tekst[3] ?? 0) + 22
            let beeld = tekening(over: hoogte - boven - 2 * 8 - 10 - eerste - tweede)
            Group {
                HStack(spacing: 8) { trainingTegel; dagboekTegel }.frame(minHeight: eerste + beeld, maxHeight: max(184, eerste + beeld))
                HStack(spacing: 8) { voedingTegel; mdktjeTegel }.frame(minHeight: tweede + beeld, maxHeight: max(184, tweede + beeld))
            }
            .environment(\.tegelBeeld, beeld)
        }
    }

    /// Hoe groot de tekeningen op de tegels staan, met hun lege rand erbij: zo groot als op de webpagina (Max, 24/12/2026), of
    /// zo groot als er plaats is zonder dat de pagina moet schuiven. Op een klein toestel nooit kleiner dan de webpagina daar.
    private func tekening(over: CGFloat) -> CGFloat { min(kant(78), max(kant(52), (over / 2).rounded(.down))) }
    private func kant(_ punten: CGFloat) -> CGFloat { min(96, punten * max(1, schaal)) }

    private var trainingTegel: some View {
        BeginTegel(titel: t("Training"), onder: bezig?.naam ?? dag.trainingTekst, bezig: bezig?.regel, klaar: bezig == nil && dag.getraind, beeld: "TegelWorkouts", gemeten: { tekst[0] = $0 }) {
            if let bezig { bezig.open(navigatie) } else { navigatie.ga(.training) }
        }
    }
    private var dagboekTegel: some View {
        BeginTegel(titel: t("Dagboek"), onder: dag.dagboekTekst, klaar: dag.ingevuld, beeld: "TegelDagboek", gemeten: { tekst[1] = $0 }) { navigatie.open(.checkIn) }
    }
    private var voedingTegel: some View {
        BeginTegel(titel: t("Voeding"), onder: dag.voedingTekst, beeld: "TegelVoeding", gemeten: { tekst[2] = $0 }) { navigatie.ga(.voeding) }
    }
    private var mdktjeTegel: some View {
        // Het figuurtje beweegt alleen terwijl het beginscherm in beeld is; op een ander tabblad staat het stil.
        BeginTegel(titel: t("Jouw MDK’tje"), onder: t("Stel je vraag"), beeld: nil, figuur: inBeeld ? botje : nil, gemeten: { tekst[3] = $0 }) { navigatie.open(.chat) }
    }

    // MARK: laden

    /// Vandaag. Is dat een andere dag dan op het scherm, dan gaan de regels van gisteren meteen weg, niet pas als alles geladen is.
    private func nieuweDag() -> String {
        let vandaag = Opmaak.iso(Date())
        if dag.datum != vandaag { dag = BeginDag(datum: vandaag) }
        return vandaag
    }

    private func laad() async {
        kopieStand = nil
        let vandaag = nieuweDag()
        bezig = OpenTraining.zoek(voor: sessie.tokens?.userId)
        async let d: Void = laadDoelen(vandaag)
        async let s: Void = laadDag(vandaag)
        _ = await (d, s)
        standVan = kopieStand
        // De namen van de trainingen staan nu zeker op het toestel, ook bij de allereerste keer.
        bezig = OpenTraining.zoek(voor: sessie.tokens?.userId)
    }

    /// Het oudste tijdstip van een kopie die dit laden gebruikte (nil: alles kwam vers van de server).
    @State private var kopieStand: Date?
    private func noteer(_ op: Date?) { if let op { kopieStand = min(kopieStand ?? op, op) } }

    /// Lezen met een kopie op het toestel als vangnet (WachtrijKopie): zonder verbinding de laatst geladen stand.
    private func metKopie<T: Codable>(_ sleutel: String, _ laad: () async throws -> T) async throws -> T {
        let uit = try await WachtrijKopie.metKopie("begin-" + sleutel, voor: sessie.tokens?.userId, laad)
        noteer(uit.standVan)
        return uit.waarde
    }

    private func laadDoelen(_ vandaag: String) async {
        do {
            // DoelenStand is alleen Decodable: de kopie bewaart het antwoord als JSON.
            let ruw = try await metKopie("doelen") { () async throws -> JSON in try await LogAPI(sessie: sessie).lees("doelen", ["vandaag": vandaag]) }
            let nieuw = try JSONDecoder().decode(DoelenStand.self, from: JSONEncoder().encode(ruw))
            // Een antwoord dat van gisteravond bleef hangen, hoort niet meer op het scherm.
            guard vandaag == dag.datum else { return }
            stand = nieuw; fout = nil
        } catch let f as AppFout where f.status == 401 {
            return
        } catch let f as AppFout where f.status == 404 {
            stand = nil; fout = nil
        } catch { fout = error.localizedDescription }
        geladen = true
    }

    /// De stand van de dag voor de tegels. Lukt een deel niet, dan toont de tegel zijn gewone regel, nooit een nul.
    private func laadDag(_ vandaag: String) async {
        guard let wie = sessie.tokens?.userId else { return }
        let rest = Rest(sessie: sessie)
        var nieuw = BeginDag(datum: vandaag, geladen: true)
        var overzicht = MDKtjeOverzicht()
        if let rijen = try? await metKopie("daily", { try await rest.lees("daily_logs", ["select": "id,log_date,data", "user_id": "eq.\(wie)", "order": "log_date.desc", "limit": "30"]) }) {
            // Een dag waarop alleen het toestel iets schreef (stappen uit Apple Gezondheid), is nog niet ingevuld.
            overzicht.daily = rijen.filter { BeginRegels.ingevuld($0["data"]) }
        }
        // Wat zonder verbinding ingevuld is en nog wacht, telt mee.
        let wachtend = Wachtrij.gedeeld.wachtend("daily_logs", dag: vandaag).contains { BeginRegels.ingevuld($0.rij["data"]) }
        nieuw.ingevuld = wachtend || overzicht.daily.contains { $0["log_date"].tekst == vandaag }
        if let voeding = try? await metKopie("voeding-\(vandaag)", { () async throws -> VoedingDagVol in try await API(sessie: sessie).get("log/voeding-dag", ["datum": vandaag]) }) {
            nieuw.kcal = voeding.rijen.isEmpty ? nil : voeding.stand.kcal.gegeten; nieuw.doelKcal = voeding.stand.kcal.doel
            overzicht.nutrition = voeding.rijen
        }
        if let doel = try? await metKopie("targets", { try await rest.lees("targets", ["select": "id,valid_from,data", "user_id": "eq.\(wie)", "valid_from": "lte.\(vandaag)", "order": "valid_from.desc,id.desc", "limit": "1"]) }).first { overzicht.targets = doel }
        if let feedback = try? await metKopie("feedback", { try await rest.lees("feedback", ["select": "*", "user_id": "eq.\(wie)", "status": "eq.published", "order": "log_date.desc", "limit": "5"]) }) { overzicht.feedback = feedback }
        if let logs = try? await metKopie("workouts", { try await rest.lees("workout_logs", ["select": "id,log_date,data", "user_id": "eq.\(wie)", "order": "log_date.desc,id.desc", "limit": "30"]) }) {
            nieuw.getraind = logs.contains { $0["log_date"].tekst == vandaag }
            overzicht.workouts = logs
            // De volgende training: die na de laatst gelogde van het actieve programma, of de eerste.
            if let programmas = try? await metKopie("programs", { try await rest.lees("programs", ["select": "id,data,created_at", "user_id": "eq.\(wie)", "order": "created_at.desc,id.desc", "limit": "200"]) }) {
                nieuw.volgende = BeginRegels.volgende(programmas, logs)
            }
        }
        guard vandaag == dag.datum else { return }
        dag = nieuw
        // Het figuurtje op zijn tegel: zijn stand volgens het uur en de dag, en één keer een animatie bij wat er net gebeurde.
        // Op een ander deel van de dag kiest hij opnieuw: wie 's avonds sliep, is 's ochtends wakker.
        let deel = vandaag + MDKtjeScenario.dagdeel(Calendar.current.component(.hour, from: Date()))
        if deel != botjeVan {
            botjeVan = deel
            botje?.stop()
            let keuze = MDKtjeScenario.kies(voor: wie, overzicht: overzicht)
            let speler = MDKtjeSpeler(basis: keuze.basis)
            botje = speler
            if let eenmalig = keuze.eenmalig { speler.speel(eenmalig) }
        }
    }
}

// MARK: - De stand van vandaag

/// De stand van vandaag op de tegels, zoals de web-app (today-model.js). Zolang er niets geladen is, blijft de regel leeg.
struct BeginDag {
    /// Van welke dag deze stand is.
    var datum = ""
    var geladen = false
    var ingevuld = false
    var getraind = false
    /// De naam van de volgende training.
    var volgende: String?
    /// Nil: niets gelogd vandaag, of niet kunnen laden.
    var kcal: Double?
    var doelKcal: Double?

    var trainingTekst: String {
        guard geladen else { return "" }
        return getraind ? t("Vandaag getraind") : volgende ?? t("Jouw programma’s")
    }
    var dagboekTekst: String { !geladen ? "" : ingevuld ? t("Ingevuld") : t("Hoe voel je je vandaag?") }
    var voedingTekst: String {
        guard geladen else { return "" }
        guard let kcal, kcal > 0 else { return t("Wat heb je gegeten?") }
        let nu = Opmaak.getal(kcal, decimalen: 0)
        if let doelKcal { return t("{kcal} van {doel} kcal", ["kcal": nu, "doel": Opmaak.getal(doelKcal, decimalen: 0)]) }
        return t("{kcal} kcal vandaag", ["kcal": nu])
    }
}

enum BeginRegels {
    /// Is een dag ingevuld? Ja zodra het gevoel (`energie`) er staat, of een ander veld dat de klant zelf invulde.
    /// Enkel cijfers van het toestel tellen niet: de server onthoudt in `_gezondheid` wat het toestel schreef.
    static func ingevuld(_ data: JSON) -> Bool {
        let toestel = data["_gezondheid"]["velden"]
        return velden.contains { veld in
            guard let waarde = tekst(data[veld]) else { return false }
            return !vanToestel.contains(veld) || waarde != tekst(toestel[veld])
        }
    }

    /// De velden van het Dagboek (dagboek-vragen.js): wat er verder in de rij staat, zegt niet dat er iets ingevuld is.
    private static let velden = ["energie", "slaap", "stappen", "gewicht", "notities", "stemming", "stress", "inslapen", "doorslapen", "wakker",
                                 "slaapScore", "water", "honger", "spierherstel", "toiletFreq", "bristol", "morningWood", "cyclus", "rhr", "hrv",
                                 "training", "trainingDetails", "helderheid", "ontbijt", "lunch", "diner", "tussendoor"]
    private static let vanToestel: Set<String> = ["slaap", "stappen", "gewicht", "rhr", "hrv"]

    private static func tekst(_ waarde: JSON) -> String? {
        let ruw: String?
        switch waarde {
        case .tekst(let s): ruw = s
        case .getal(let g): ruw = g == g.rounded() ? String(Int64(g)) : String(g)
        default: ruw = nil
        }
        let schoon = (ruw ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        return schoon.isEmpty ? nil : schoon
    }

    /// De naam van de volgende training: die na de laatst gelogde van het actieve programma, of de eerste.
    static func volgende(_ rijen: [JSON], _ logs: [JSON]) -> String? {
        var gezien = Set<String>()
        guard let actief = rijen.map({ Programma(data: $0["data"]) }).filter({ gezien.insert($0.id).inserted }).first(where: { $0.status == "actief" }), !actief.workouts.isEmpty else { return nil }
        let ids = actief.workouts.map(\.workoutId)
        guard let laatste = logs.first(where: { $0["data"]["program_id"].tekst == actief.id && ids.contains($0["data"]["workout_id"].tekst ?? "") }),
              let i = ids.firstIndex(of: laatste["data"]["workout_id"].tekst ?? "") else { return actief.workouts[0].naam }
        return actief.workouts[(i + 1) % ids.count].naam
    }
}

// MARK: - Een tegel

private struct TegelBeeldSleutel: EnvironmentKey { static let defaultValue: CGFloat = 78 }
private extension EnvironmentValues {
    /// Hoe groot de tekening op een tegel staat, in punten en met haar lege rand erbij.
    var tegelBeeld: CGFloat { get { self[TegelBeeldSleutel.self] } set { self[TegelBeeldSleutel.self] = newValue } }
}

/// Eén tegel: een groot lijnicoon (of het MDK'tje), de naam, en één gewone regel over vandaag.
struct BeginTegel: View {
    let titel: String
    let onder: String
    /// Een gele regel eronder, voor een training die bezig is.
    var bezig: String? = nil
    var klaar = false
    let beeld: String?
    var figuur: MDKtjeSpeler? = nil
    /// Hoe hoog de tekst op deze tegel is.
    var gemeten: (CGFloat) -> Void = { _ in }
    let actie: () -> Void

    @Environment(\.tegelBeeld) private var maat

    var body: some View {
        Button(action: actie) {
            VStack(spacing: 6) {
                Group {
                    if let beeld { Image(beeld).resizable().scaledToFit() }
                    else if let figuur { MDKtjeFiguur(grootte: maat, speler: figuur) }
                    else { MDKtjeStandBeeld(grootte: maat) }
                }
                .frame(width: maat, height: maat).accessibilityHidden(true)
                VStack(spacing: 6) {
                    Text(titel).font(.tekst(18, .semibold)).foregroundStyle(Kleur.tekst).lineLimit(1).minimumScaleFactor(0.8)
                    VStack(spacing: 1) {
                        Text(onder.isEmpty ? " " : onder).foregroundStyle(Color(hex: 0xc4c4c4))
                        if let bezig { Text(bezig).fontWeight(.semibold).foregroundStyle(Kleur.accent) }
                    }
                    .font(.tekst(14.5)).multilineTextAlignment(.center).lineLimit(2)
                }
                .fixedSize(horizontal: false, vertical: true)
                .onGeometryChange(for: CGFloat.self, of: { $0.size.height }, action: gemeten)
            }
            .padding(.horizontal, 6).padding(.vertical, 8)
            .frame(maxWidth: .infinity, maxHeight: .infinity).kaart()
            .overlay(alignment: .topTrailing) {
                if klaar {
                    Image(systemName: "checkmark").font(.system(size: 13, weight: .bold)).foregroundStyle(Kleur.opGeel)
                        .frame(width: 26, height: 26).background(Kleur.accent, in: Circle()).padding(11).accessibilityHidden(true)
                }
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel([titel, onder, bezig ?? ""].filter { !$0.isEmpty }.joined(separator: ", "))
    }
}

// MARK: - De kaart met het hoofddoel

struct HoofddoelKaart: View {
    let stand: DoelenStand?
    /// De dag die het scherm toont (BeginDag.datum).
    let vandaag: String
    /// De kcal van vandaag zoals op de tegel Voeding: daar telt ook mee wat nog op verbinding wacht.
    let kcal: Double?
    let geladen: Bool
    /// De hoogte die de kaart vrijhoudt zolang ze laadt.
    var vrij: CGFloat = 0
    @Environment(\.dynamicTypeSize) private var letters

    /// Wat van gisteren is, of van vorige week, telt niet meer: dan staat er "Nog niets" tot de nieuwe stand er is.
    private var klein: [KleinDoel] {
        guard let stand else { return [] }
        return (stand.beginscherm?.klein ?? []).map { doel in
            var met = doel
            if !stand.telt(doel, op: vandaag) { met.huidig = nil }
            if doel.soort == "voeding", let kcal { met.huidig = kcal }
            return met
        }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 8) {
                Text(t("Jouw hoofddoel").uppercased()).font(.tekst(13, .semibold)).tracking(1.6).accessibilityLabel(t("Jouw hoofddoel"))
                Image(systemName: "chevron.right").font(.tekst(13, .bold)).accessibilityHidden(true)
            }
            .foregroundStyle(Kleur.accent).padding(.bottom, 8)

            if let doel = stand?.hoofddoel { hoofd(doel) }
            else if !geladen { ProgressView().tint(Kleur.accent).frame(maxWidth: .infinity, minHeight: max(64, vrij - 64)) }
            else {
                Text(t("Je hebt nog geen doel. Zet er een bij Progressie.")).font(.tekst(15)).foregroundStyle(Kleur.dim)
                    .fixedSize(horizontal: false, vertical: true).padding(.vertical, 6)
            }

            if !klein.isEmpty {
                Rectangle().fill(Color.white.opacity(0.1)).frame(height: 1).padding(.vertical, 12)
                if letters.isAccessibilitySize { VStack(alignment: .leading, spacing: 14) { ForEach(klein) { BeginKleinDoel(doel: $0) } } }
                else { HStack(alignment: .top, spacing: 12) { ForEach(klein) { BeginKleinDoel(doel: $0) } }.fixedSize(horizontal: false, vertical: true) }
            }
        }
        .padding(16).frame(maxWidth: .infinity, minHeight: geladen || stand != nil ? nil : vrij, alignment: .topLeading)
        .background(LinearGradient(colors: [Kleur.accent.opacity(0.12), .clear], startPoint: .topLeading, endPoint: .center))
        .kaart()
        .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).stroke(Kleur.accent.opacity(0.45), lineWidth: 1))
        .contentShape(Rectangle())
    }

    private func hoofd(_ doel: Doel) -> some View {
        let naast = letters.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 12)) : AnyLayout(HStackLayout(alignment: .center, spacing: 18))
        return naast {
            VStack(alignment: .leading, spacing: 2) {
                if doel.huidig != nil {
                    // `fixedSize` in de hoogte: zonder die regel kromp het cijfer mee als het scherm krap werd.
                    Text(Opmaak.waarde(doel.huidig, doel.eenheid)).font(.kop(74)).foregroundStyle(LinearGradient.titel)
                        .lineLimit(1).minimumScaleFactor(0.55).fixedSize(horizontal: false, vertical: true)
                }
                // Bij het gewicht spreekt het voor zich; bij een ander doel staat erbij wat er gemeten is.
                Text(wat(doel)).font(.tekst(doel.huidig == nil ? 16 : 14)).foregroundStyle(doel.huidig == nil ? Kleur.tekst : Kleur.dim)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .layoutPriority(1)
            VStack(alignment: .leading, spacing: 5) {
                Text("\(Text(t("Doel").uppercased()).foregroundStyle(Kleur.dim)) \(Text(Opmaak.waarde(doel.doel, doel.eenheid)).foregroundStyle(Kleur.tekst))")
                    .font(.tekst(21, .semibold)).lineLimit(1).minimumScaleFactor(0.8).fixedSize(horizontal: false, vertical: true)
                if !BeginTekst.teGaan(doel).isEmpty { Text(BeginTekst.teGaan(doel)).font(.tekst(15)).foregroundStyle(Kleur.dim).lineLimit(1).minimumScaleFactor(0.9) }
                if let deel = doel.deel { DoelBalk(deel: deel, kleur: Color(hex: 0xd0d0d0), hoogte: 5).frame(maxWidth: 140).padding(.top, 3) }
            }
            .frame(minWidth: letters.isAccessibilitySize ? nil : 118, alignment: .leading)
            if !letters.isAccessibilitySize { Spacer(minLength: 0) }
        }
        .accessibilityElement(children: .combine)
    }

    /// Wat er gemeten is, zonder datum (Max, 23/12/2026).
    private func wat(_ doel: Doel) -> String {
        let naam = BeginTekst.label(doel)
        guard doel.huidig != nil else { return t("{doel}: nog niets gelogd", ["doel": naam]) }
        if doel.soort == "workouts" { return t("Trainingen dit jaar") }
        return doel.soort == "gewicht" ? t("Huidig") : naam
    }
}

/// De woorden bij een doel op het beginscherm (nr. 5: Training en Dagboek, geen workout of check-in).
enum BeginTekst {
    static func label(_ doel: Doel) -> String {
        switch doel.soort {
        case "gewicht": return t("Gewicht")
        case "vet": return t("Vetpercentage")
        case "spier": return t("Spiermassa")
        case "oefening": return doel.naam ?? t("Oefening")
        case "workouts": return t("Trainingen")
        case "stappen": return t("Stappen")
        default: return doel.soort
        }
    }
    /// Met de richting erbij: "-2,8 kg te gaan".
    static func teGaan(_ doel: Doel) -> String {
        guard doel.huidig != nil else { return "" }
        if doel.richting == "gehaald" { return t("Doel gehaald") }
        guard let rest = doel.rest else { return "" }
        return t("{rest} te gaan", ["rest": (doel.richting == "omlaag" ? "-" : "+") + Opmaak.waarde(rest, doel.eenheid)])
    }
    static func label(_ doel: KleinDoel) -> String {
        switch doel.soort {
        case "stappen": return t("Stappen")
        case "voeding": return t("Voeding")
        case "workouts": return t("Training")
        case "checkin": return t("Dagboek")
        default: return doel.soort
        }
    }
    /// Wat er onder het cijfer staat: "van 10.000", "van 2.300 kcal", "van 4 deze week", "vandaag".
    static func achter(_ doel: KleinDoel) -> String {
        let week = ["workouts", "checkin"].contains(doel.soort)
        guard let eind = doel.doel else { return week ? t("deze week") : doel.soort == "voeding" ? t("kcal vandaag") : t("vandaag") }
        let getal = Opmaak.getal(eind, decimalen: 0)
        if doel.soort == "voeding" { return t("van {doel} kcal", ["doel": getal]) }
        return week ? t("van {doel} deze week", ["doel": getal]) : t("van {doel}", ["doel": getal])
    }
}

/// Eén klein doel: het icoontje voor de waarde, eronder waar je naartoe gaat, en een balkje. Het woord staat er niet
/// bij (Max, 23/12/2026); een schermlezer krijgt het wel te horen.
private struct BeginKleinDoel: View {
    let doel: KleinDoel

    /// Niets geladen is geen nul: dan staat er "Nog niets".
    private var waarde: String { doel.huidig.map { Opmaak.getal($0, decimalen: 0) } ?? t("Nog niets") }

    var body: some View {
        VStack(alignment: .leading, spacing: 3) {
            HStack(spacing: 6) {
                icoon.frame(width: 20, height: 20).foregroundStyle(Color(hex: 0xc4c4c4))
                Text(waarde).font(.tekst(17, .bold)).foregroundStyle(Kleur.tekst).lineLimit(1).minimumScaleFactor(0.8).fixedSize(horizontal: false, vertical: true)
            }
            Text(BeginTekst.achter(doel)).font(.tekst(13.5)).foregroundStyle(Kleur.dim).lineLimit(2).fixedSize(horizontal: false, vertical: true)
            // De balkjes staan op één lijn, ook als bij grote letters maar één van de drie regels omslaat.
            Spacer(minLength: 0)
            // Zonder doel is er niets om een balk tegen af te meten.
            if doel.doel != nil { DoelBalk(deel: doel.deel, kleur: Kleur.accent, hoogte: 4) }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel([BeginTekst.label(doel), waarde, BeginTekst.achter(doel)].joined(separator: ", "))
    }

    @ViewBuilder private var icoon: some View {
        switch doel.soort {
        case "stappen": Image(systemName: "figure.walk").resizable().scaledToFit()
        case "voeding": Image("MenuVoeding").renderingMode(.template).resizable().scaledToFit()
        case "workouts": Image("MenuTraining").renderingMode(.template).resizable().scaledToFit()
        case "checkin": Image("TegelDagboek").renderingMode(.template).resizable().scaledToFit()
        default: Image(systemName: "checkmark.circle").resizable().scaledToFit()
        }
    }
}

private struct DoelBalk: View {
    let deel: Double
    let kleur: Color
    let hoogte: CGFloat

    var body: some View {
        GeometryReader { ruimte in
            ZStack(alignment: .leading) {
                Capsule().fill(Color.white.opacity(0.12))
                if deel > 0 { Capsule().fill(kleur).frame(width: max(hoogte, ruimte.size.width * deel)) }
            }
        }
        .frame(height: hoogte).accessibilityHidden(true)
    }
}
