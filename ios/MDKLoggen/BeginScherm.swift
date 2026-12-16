// Het beginscherm. Waar de web-app de knop naar Skool toont, staat hier de kaart met je hoofddoel (ontwerp van
// Maxime, 16/12/2026): één doel groot, en daaronder hoogstens drie kleine doelen van de dag of de week. De coach
// kiest ze per klant in het dashboard. Een tik opent Progressie.
import SwiftUI

struct BeginScherm: View {
    @EnvironmentObject private var sessie: Sessie
    @EnvironmentObject private var navigatie: Navigatie
    @State private var stand: DoelenStand?
    @State private var geladen = false
    @State private var fout: String?
    @State private var dag = DagStandKort()
    @State private var botje: MDKtjeSpeler?
    /// Zonder verbinding: van wanneer de doelen en de stand van de dag zijn (kopie op het toestel). Nil = vers.
    @State private var standVan: Date?
    @Environment(\.inBeeld) private var tabInBeeld

    /// De stand van vandaag op de tegels, zoals de web-app (today-model.js): wat al gedaan is krijgt een vinkje.
    struct DagStandKort { var ingecheckt = false; var getraind = false; var volgende: String?; var kcal: Double?; var doelKcal: Double? }

    var body: some View {
        GeometryReader { ruimte in
            ScrollView {
                VStack(spacing: 8) {
                    Text(sessie.voornaam.isEmpty ? "WELKOM TERUG" : "WELKOM \(sessie.voornaam.uppercased())")
                        .font(.kop(46)).foregroundStyle(LinearGradient(colors: [.white, Color(hex: 0xaaaaaa), Color(hex: 0x777777)], startPoint: .top, endPoint: .bottom))
                        .lineLimit(1).minimumScaleFactor(0.5).padding(.top, 14).padding(.bottom, 12)

                    AansluitenStand(standVan: standVan)
                    // Wat nog op verbinding wacht, bovenaan (today.js): "1 registratie wacht op verbinding."
                    WachtrijMelding().padding(.bottom, 8)

                    // Waar de web-app de knop naar Skool toont, staat in de app de kaart met je doelen.
                    Button { navigatie.ga(.progressie) } label: { HoofddoelKaart(stand: stand, kcal: dag.kcal, geladen: geladen, fout: fout) }
                        .buttonStyle(.plain).accessibilityHint("Opent je progressie")

                    LazyVGrid(columns: [GridItem(.flexible(), spacing: 8), GridItem(.flexible())], spacing: 8) {
                        tegel("Workouts", dag.getraind ? "Vandaag getraind" : dag.volgende ?? "Jouw trainingsprogramma’s", beeld: "TegelWorkouts", klaar: dag.getraind) { navigatie.ga(.training) }
                        tegel("Dagboek", dag.ingecheckt ? "Vandaag ingevuld" : "Jouw dagelijkse check-in", beeld: "TegelDagboek", klaar: dag.ingecheckt) { navigatie.open(.checkIn) }
                        tegel("Voeding", voedingTekst, beeld: "TegelVoeding", klaar: false) { navigatie.ga(.voeding) }
                        tegel("Jouw MDK’tje", "Stel je vraag over voeding of training", beeld: nil, klaar: false) { navigatie.open(.chat) }
                    }
                    Text("Persoonlijke coaching · Kleine stappen. Blijvend resultaat.").font(.tekst(11)).foregroundStyle(Kleur.dim).multilineTextAlignment(.center).padding(.top, 10)
                }
                .padding(.horizontal, 20).padding(.bottom, 20)
                .frame(minHeight: ruimte.size.height)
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
    }

    /// In beeld: het tabblad is gekozen, de app is actief (`inBeeld` van de schil) en er staat geen pagina bovenop.
    private var inBeeld: Bool { tabInBeeld && navigatie.tab == .vandaag && (navigatie.paden[.vandaag]?.isEmpty ?? true) }

    private var voedingTekst: String {
        guard let kcal = dag.kcal, kcal > 0 else { return "Jouw voeding, doelen & maaltijden" }
        if let doel = dag.doelKcal { return "\(Opmaak.getal(kcal, decimalen: 0)) van \(Opmaak.getal(doel, decimalen: 0)) kcal" }
        return "\(Opmaak.getal(kcal, decimalen: 0)) kcal vandaag"
    }

    private func tegel(_ titel: String, _ onder: String, beeld: String?, klaar: Bool, actie: @escaping () -> Void) -> some View {
        Button(action: actie) {
            VStack(spacing: 6) {
                Group {
                    if let beeld { Image(beeld).resizable().scaledToFit() }
                    // Het figuurtje beweegt alleen terwijl het beginscherm in beeld is; op een ander tabblad staat het stil.
                    else if let botje, inBeeld { MDKtjeFiguur(grootte: 66, speler: botje) } else { MDKtjeStandBeeld(grootte: 66) }
                }
                .frame(width: 66, height: 66)
                Text(titel).font(.tekst(16, .semibold)).foregroundStyle(Kleur.tekst)
                Text(onder.uppercased()).font(.tekst(9.5)).tracking(0.8).foregroundStyle(Kleur.dim).multilineTextAlignment(.center).lineLimit(2).lineSpacing(1.5)
            }
            .frame(maxWidth: .infinity, minHeight: 124).padding(8).kaart()
            .overlay(alignment: .topTrailing) {
                if klaar { Image(systemName: "checkmark").font(.system(size: 12, weight: .bold)).foregroundStyle(Color(hex: 0x0f0f0f)).frame(width: 24, height: 24).background(Kleur.accent, in: Circle()).padding(10) }
            }
        }
        .buttonStyle(.plain)
        .accessibilityLabel("\(titel), \(onder)\(klaar ? ", vandaag gedaan" : "")")
    }

    private func laad() async {
        kopieStand = nil
        async let d: Void = laadDoelen()
        async let s: Void = laadDag()
        _ = await (d, s)
        standVan = kopieStand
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

    private func laadDoelen() async {
        do {
            // DoelenStand is alleen Decodable: de kopie bewaart het antwoord als JSON.
            let ruw = try await metKopie("doelen") { () async throws -> JSON in try await LogAPI(sessie: sessie).lees("doelen", ["vandaag": Opmaak.iso(Date())]) }
            let nieuw = try JSONDecoder().decode(DoelenStand.self, from: JSONEncoder().encode(ruw))
            stand = nieuw; fout = nil
        } catch let f as AppFout where f.status == 401 {
            return
        } catch let f as AppFout where f.status == 404 {
            stand = nil; fout = nil
        } catch { fout = error.localizedDescription }
        geladen = true
    }

    /// De stand van de dag voor de tegels. Lukt een deel niet, dan toont de tegel zijn gewone ondertitel.
    private func laadDag() async {
        guard let wie = sessie.tokens?.userId else { return }
        let vandaag = Opmaak.iso(Date()), rest = Rest(sessie: sessie)
        var nieuw = DagStandKort()
        var overzicht = MDKtjeOverzicht()
        if let rijen = try? await metKopie("daily", { try await rest.lees("daily_logs", ["select": "id,log_date,data", "user_id": "eq.\(wie)", "order": "log_date.desc", "limit": "30"]) }) {
            nieuw.ingecheckt = rijen.contains { $0["log_date"].tekst == vandaag }; overzicht.daily = rijen
        }
        if let voeding = try? await metKopie("voeding-\(vandaag)", { () async throws -> VoedingDagVol in try await API(sessie: sessie).get("log/voeding-dag", ["datum": vandaag]) }) {
            nieuw.kcal = voeding.rijen.isEmpty ? nil : voeding.stand.kcal.gegeten; nieuw.doelKcal = voeding.stand.kcal.doel
            overzicht.nutrition = voeding.rijen
        }
        if let doel = try? await metKopie("targets", { try await rest.lees("targets", ["select": "id,valid_from,data", "user_id": "eq.\(wie)", "valid_from": "lte.\(vandaag)", "order": "valid_from.desc,id.desc", "limit": "1"]) }).first { overzicht.targets = doel }
        if let feedback = try? await metKopie("feedback", { try await rest.lees("feedback", ["select": "*", "user_id": "eq.\(wie)", "status": "eq.published", "order": "log_date.desc", "limit": "5"]) }) { overzicht.feedback = feedback }
        if let logs = try? await metKopie("workouts", { try await rest.lees("workout_logs", ["select": "id,log_date,data", "user_id": "eq.\(wie)", "order": "log_date.desc,id.desc", "limit": "30"]) }) {
            nieuw.getraind = logs.contains { $0["log_date"].tekst == vandaag }
            overzicht.workouts = logs
            // De volgende workout: die na de laatst gelogde van het actieve programma, of de eerste.
            if let programmas = try? await metKopie("programs", { try await rest.lees("programs", ["select": "id,data,created_at", "user_id": "eq.\(wie)", "order": "created_at.desc,id.desc", "limit": "200"]) }) {
                var gezien = Set<String>()
                let actief = programmas.map { Programma(data: $0["data"]) }.filter { gezien.insert($0.id).inserted }.first { $0.status == "actief" }
                if let actief, !actief.workouts.isEmpty {
                    let ids = actief.workouts.map(\.workoutId)
                    if let laatste = logs.first(where: { $0["data"]["program_id"].tekst == actief.id && ids.contains($0["data"]["workout_id"].tekst ?? "") }),
                       let i = ids.firstIndex(of: laatste["data"]["workout_id"].tekst ?? "") { nieuw.volgende = actief.workouts[(i + 1) % ids.count].naam }
                    else { nieuw.volgende = actief.workouts[0].naam }
                }
            }
        }
        dag = nieuw
        // Het figuurtje op zijn tegel: zijn stand volgens het uur en de dag, en één keer een animatie bij wat er net gebeurde.
        if botje == nil {
            let keuze = MDKtjeScenario.kies(voor: wie, overzicht: overzicht)
            let speler = MDKtjeSpeler(basis: keuze.basis)
            botje = speler
            if let eenmalig = keuze.eenmalig { speler.speel(eenmalig) }
        }
    }
}

struct HoofddoelKaart: View {
    let stand: DoelenStand?
    /// De kcal van vandaag zoals op de tegel Voeding: daar telt ook mee wat nog op verbinding wacht.
    let kcal: Double?
    let geladen: Bool
    let fout: String?

    private var klein: [KleinDoel] {
        (stand?.beginscherm?.klein ?? []).map { doel in
            guard doel.soort == "voeding", let kcal else { return doel }
            var met = doel; met.huidig = kcal; return met
        }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 8) {
                Text("JOUW HOOFDDOEL").font(.tekst(12, .semibold)).tracking(2)
                Image(systemName: "chevron.right").font(.system(size: 12, weight: .bold))
            }
            .foregroundStyle(Kleur.accent).padding(.bottom, 10)

            if let doel = stand?.hoofddoel { hoofd(doel) }
            else if let fout, stand == nil { melding(fout) }
            else if !geladen { ProgressView().tint(Kleur.accent).frame(maxWidth: .infinity, minHeight: 64) }
            else { melding("Nog geen hoofddoel ingesteld. Bekijk je progressie.") }

            if !klein.isEmpty {
                Rectangle().fill(Color.white.opacity(0.1)).frame(height: 1).padding(.vertical, 14)
                HStack(alignment: .top, spacing: 14) { ForEach(klein) { KleinDoelVak(doel: $0) } }
            }
        }
        .padding(16).frame(maxWidth: .infinity, alignment: .leading)
        .background(LinearGradient(colors: [Kleur.accent.opacity(0.12), .clear], startPoint: .topLeading, endPoint: .center))
        .kaart()
        .overlay(RoundedRectangle(cornerRadius: 18, style: .continuous).stroke(Kleur.accent.opacity(0.45), lineWidth: 1))
        .contentShape(Rectangle())
    }

    private func melding(_ tekst: String) -> some View {
        Text(tekst).font(.tekst(14)).foregroundStyle(Kleur.dim).fixedSize(horizontal: false, vertical: true).padding(.vertical, 8)
    }

    private func hoofd(_ doel: Doel) -> some View {
        HStack(alignment: .center, spacing: 22) {
            VStack(alignment: .leading, spacing: 4) {
                Text(Opmaak.waarde(doel.huidig, doel.huidig == nil ? nil : doel.eenheid))
                    .font(.kop(50)).foregroundStyle(LinearGradient(colors: [.white, Color(hex: 0xaaaaaa), Color(hex: 0x777777)], startPoint: .top, endPoint: .bottom))
                    .lineLimit(1).minimumScaleFactor(0.6)
                // Bij het gewicht spreekt het voor zich; bij een ander doel staat erbij wat er gemeten is.
                Text(doel.huidig == nil ? "\(doel.label) · nog niets gelogd" : "\(doel.soort == "gewicht" ? "Huidig" : doel.label) · \(doel.wanneer)")
                    .font(.tekst(12)).foregroundStyle(Kleur.dim).lineLimit(2).minimumScaleFactor(0.8)
            }
            VStack(alignment: .leading, spacing: 5) {
                (Text("DOEL ").foregroundStyle(Kleur.dim) + Text(Opmaak.waarde(doel.doel, doel.eenheid)).foregroundStyle(Kleur.tekst))
                    .font(.tekst(17, .semibold)).lineLimit(1).minimumScaleFactor(0.7)
                if !doel.teGaan.isEmpty { Text(doel.teGaan).font(.tekst(13)).foregroundStyle(Kleur.dim).lineLimit(1).minimumScaleFactor(0.8) }
                if let deel = doel.deel { DoelBalk(deel: deel, kleur: Color(hex: 0xd0d0d0), hoogte: 5).frame(maxWidth: 130).padding(.top, 3) }
            }
            Spacer(minLength: 0)
        }
        .accessibilityElement(children: .combine)
    }
}

private struct KleinDoelVak: View {
    let doel: KleinDoel

    var body: some View {
        VStack(alignment: .leading, spacing: 5) {
            HStack(spacing: 5) {
                icoon.frame(width: 15, height: 15).foregroundStyle(Kleur.dim)
                Text(doel.label).font(.tekst(13, .semibold)).foregroundStyle(Kleur.tekst).lineLimit(1).minimumScaleFactor(0.8)
            }
            (Text(doel.stand).fontWeight(.bold).foregroundStyle(Kleur.tekst) + Text(doel.achter).foregroundStyle(Kleur.dim))
                .font(.tekst(11.5)).lineLimit(1).minimumScaleFactor(0.7)
            // Zonder doel is er niets om een balk tegen af te meten.
            if doel.doel != nil { DoelBalk(deel: doel.deel, kleur: Kleur.accent, hoogte: 4) }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }

    @ViewBuilder private var icoon: some View {
        switch doel.soort {
        case "stappen": Image(systemName: "figure.walk").resizable().scaledToFit()
        case "voeding": Image("TegelVoeding").renderingMode(.template).resizable().scaledToFit()
        case "workouts": Image("TegelWorkouts").renderingMode(.template).resizable().scaledToFit()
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
