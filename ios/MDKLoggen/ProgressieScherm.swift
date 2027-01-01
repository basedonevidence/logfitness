// Progressie (nr. 16, schets progressie-a): de laatste regel van je coach, een kalender (ProgressieKalender, schets van
// Max van 26/12/2026) en vier kaarten met een kleine lijn, altijd over 90 dagen. Een tik op een kaart opent de rest. Wat op de kaarten staat,
// rekent de server uit; de detailpagina's staan in ProgressieGewicht, -Kracht, -Training, -Voeding en -DoelenScherm.
// Eronder: je lijn van begin tot nu, je spieren en je deelkaarten (ProgressieOnder).
import SwiftUI

/// Waar je vanaf Progressie heen kan. Alles is hoogstens twee tikken ver.
enum ProgressiePagina: Hashable {
    case gewicht, kracht, training, voeding, dagboek, doelen
    case oefeningen, records, spieren(terug: String), trainingen, eenTraining(String)
    /// Het aparte scherm met de kalender en alles van één dag (JJJJ-MM-DD).
    case dag(String)
}

struct ProgressieScherm: View {
    @EnvironmentObject private var sessie: Sessie
    @EnvironmentObject private var navigatie: Navigatie
    @Environment(\.inBeeld) private var inBeeld
    @ObservedObject var bron: ProgressieBron
    @State private var delen: ProgressieDeelSoort?
    @State private var fout: String?

    var body: some View { ScrollViewReader { rol in pagina(rol) } }

    private func pagina(_ rol: ScrollViewProxy) -> some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                PaginaKop(titel: t("Progressie"), terug: nil) { if let stand = bron.stand, !stand.nieuw { deelKnop } }
                AansluitenStand(standVan: bron.standVan).padding(.top, 6)
                if let stand = bron.stand { if stand.nieuw { nieuw } else { inhoud(stand, rol) } }
                else if let fout = bron.fout { ProgressieFout(tekst: fout) { Task { await bron.laad(sessie) } } }
                else { ProgressieLadend() }
            }
            .padding(.horizontal, 16).padding(.top, 14).padding(.bottom, 40)
        }
        .refreshable { await bron.ververs(sessie) }
        .pagina()
        .task(id: Taal.nu.code) { await bron.laad(sessie) }
        .onChange(of: inBeeld) { if inBeeld { Task { await bron.terugInBeeld(sessie) } } }
        .onReceive(NotificationCenter.default.publisher(for: UIApplication.willEnterForegroundNotification)) { _ in if inBeeld { Task { await bron.terugInBeeld(sessie) } } }
        .onReceive(NotificationCenter.default.publisher(for: .verbindingVerversen)) { _ in Task { await bron.ververs(sessie) } }
        .naVersturen(["body_metrics", Wachtrij.dagboek, "daily_logs", "workout_logs", "nutrition_logs"]) { await bron.ververs(sessie) }
        .sheet(item: $delen) { ProgressieDeelBlad(bron: bron, soort: $0).environmentObject(navigatie) }
    }

    private var deelKnop: some View {
        Button { delen = .maand } label: {
            Image(systemName: "square.and.arrow.up").font(.system(size: 21, weight: .regular)).foregroundStyle(DagboekStijl.dim).frame(width: 44, height: 44).contentShape(Rectangle())
        }
        .buttonStyle(.plain).accessibilityLabel(t("Delen"))
    }

    // MARK: de kaarten

    @ViewBuilder private func inhoud(_ stand: ProgressieStand, _ rol: ScrollViewProxy) -> some View {
        if let coach = stand.coach { coachRij(coach).padding(.top, 8) }
        ProgressieKalenderBlok(bron: bron).padding(.top, 10)
        VStack(spacing: 8) {
            if !bron.verborgen { kaart(t("Gewicht"), stand.gewicht, .gewicht) }
            kaart(t("Kracht"), stand.kracht, .kracht)
            kaart(t("Training"), stand.training, .training)
            kaart(t("Voeding"), stand.voeding, .voeding)
        }
        .padding(.top, 8)
        ProgressieVanBegin(bron: bron) { withAnimation(.easeOut(duration: 0.25)) { rol.scrollTo(ProgressieVanBegin.zoekPlek, anchor: .top) } }
        ProgressieSpierDeel(bron: bron)
        ProgressieDeelKaarten(bron: bron) { delen = $0 }
        // Wat maar enkelen nodig hebben, staat klein onderaan en blijft zo één tik ver.
        DagboekVloei(tussen: 20, regel: 0) {
            if stand.gewicht == nil, !bron.verborgen { kleineRij(t("Vul je gewicht in")) { navigatie.toon(MetingenPagina.dag(bron.vandaag, van: .progressie)) } }
            if bron.lid || bron.heeftDoelen { kleineRij(t("Jouw doelen")) { navigatie.toon(ProgressiePagina.doelen) } }
            if bron.lid { kleineRij(t("Mijn dagboek-data")) { navigatie.toon(ProgressiePagina.dagboek) } }
            // Wie de kaart Gewicht verbergt, moet nog altijd iets kunnen invullen, bijvoorbeeld zijn taille.
            if bron.verborgen { kleineRij(t("Metingen")) { navigatie.toon(MetingenPagina.dag(bron.vandaag, van: .progressie)) } }
            if bron.verborgen { kleineRij(t("Kaart Gewicht terugzetten")) { zetTerug() } }
        }
        .padding(.top, 14).padding(.horizontal, 2)
        if let fout { FoutRegel(tekst: fout).padding(.top, 6) }
    }

    private func coachRij(_ coach: ProgressieStand.Coach) -> some View {
        Button { navigatie.open(.feedback) } label: {
            HStack(spacing: 8) {
                VStack(alignment: .leading, spacing: 1) {
                    Text(coach.datum.isEmpty ? t("Van je coach") : "\(t("Van je coach")), \(ProgressieTekst.datum(coach.datum))").font(.tekst(14)).foregroundStyle(DagboekStijl.dim)
                    Text(coach.regel).font(.tekst(16)).foregroundStyle(Kleur.tekst).lineLimit(2)
                }
                .multilineTextAlignment(.leading).frame(maxWidth: .infinity, alignment: .leading)
                pijl
            }
            .padding(.horizontal, 16).padding(.vertical, 11).frame(minHeight: 44).contentShape(Rectangle()).kaart()
            .accessibilityElement(children: .combine)
        }
        .buttonStyle(.plain)
    }

    /// Een kaart zonder gegevens komt er niet: een leeg vak zegt niets.
    @ViewBuilder private func kaart(_ naam: String, _ k: ProgressieStand.Kaart?, _ pagina: ProgressiePagina) -> some View {
        if let k {
            Button { navigatie.toon(pagina) } label: {
                HStack(spacing: 8) {
                    if !k.inname.isEmpty { ProgressieInname(naam: naam, kaart: k) } else {
                    VStack(alignment: .leading, spacing: 1) {
                        Text(naam).font(.tekst(14)).foregroundStyle(DagboekStijl.dim)
                        Text(k.getal).font(.tekst(23, .bold)).foregroundStyle(Kleur.tekst)
                        if !k.zin.isEmpty { Text(k.zin).font(.tekst(14)).foregroundStyle(DagboekStijl.dim) }
                    }
                    .multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity, alignment: .leading)
                    if let grafiek = k.grafiek, ProgressieMini.kan(grafiek) { ProgressieMini(grafiek: grafiek) }
                    }
                    pijl
                }
                .padding(.leading, 16).padding(.trailing, 14).padding(.vertical, 8).frame(minHeight: 92).contentShape(Rectangle()).kaart()
                .accessibilityElement(children: .combine)
            }
            .buttonStyle(.plain)
        }
    }

    private var pijl: some View { Image(systemName: "chevron.right").font(.tekst(14, .semibold)).foregroundStyle(DagboekStijl.dimmer).accessibilityHidden(true) }

    private func kleineRij(_ tekst: String, _ actie: @escaping () -> Void) -> some View {
        Button(action: actie) {
            HStack(spacing: 6) { Text(tekst).font(.tekst(15)).foregroundStyle(DagboekStijl.zacht).multilineTextAlignment(.leading); Image(systemName: "chevron.right").font(.tekst(13, .semibold)).foregroundStyle(DagboekStijl.dimmer).accessibilityHidden(true) }
                .frame(minHeight: 44).contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

    private func zetTerug() {
        fout = nil
        Task { do { try await bron.verbergGewicht(false) } catch { fout = error.localizedDescription } }
    }

    // MARK: een nieuwe klant

    private var nieuw: some View {
        VStack(spacing: 0) {
            VStack(spacing: 0) {
                DagboekFiguur(stand: .checkinSter, grootte: 120, beweegt: true).accessibilityHidden(true)
                Text(t("Hier zie je straks hoe je vooruitgaat")).font(.tekst(23, .bold)).foregroundStyle(Kleur.tekst).padding(.top, 14).accessibilityAddTraits(.isHeader)
                Text(t("Na je eerste training staat hier je eerste cijfer. Na drie weken teken ik er een lijn van.")).font(.tekst(16)).foregroundStyle(DagboekStijl.dim).lineSpacing(3).padding(.top, 8)
                Button(t("Naar je training")) { navigatie.ga(.training) }.buttonStyle(HoofdKnop()).padding(.top, 20)
                DagboekLink(tekst: t("Of vul je gewicht in")) { navigatie.toon(MetingenPagina.dag(bron.vandaag, van: .progressie)) }.padding(.top, 6)
            }
            .multilineTextAlignment(.center).fixedSize(horizontal: false, vertical: true)
            // Bovenaan genoeg plaats voor de ster boven zijn hoofd: de kaart snijdt af wat erbuiten valt.
            .padding(.horizontal, 22).padding(.top, 42).padding(.bottom, 14).frame(maxWidth: .infinity).kaart()
            if bron.lid { kleineRij(t("Jouw doelen")) { navigatie.toon(ProgressiePagina.doelen) }.frame(maxWidth: .infinity, alignment: .leading).padding(.top, 4).padding(.horizontal, 2) }
        }
        .padding(.top, 18)
    }
}

/// Bij Voeding staat wat je gemiddeld per dag eet naast je doel, per stof: "1.300 / 2.000". De lijn staat ernaast als er plaats is.
private struct ProgressieInname: View {
    let naam: String
    let kaart: ProgressieStand.Kaart

    var body: some View {
        ViewThatFits(in: .horizontal) {
            if let grafiek = kaart.grafiek, ProgressieMini.kan(grafiek) { HStack(spacing: 10) { tabel; Spacer(minLength: 0); ProgressieMini(grafiek: grafiek) } }
            tabel
            tabel.minimumScaleFactor(0.6)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
    private static func stof(_ id: String) -> String? {
        switch id {
        case "kcal": return t("Kcal")
        case "eiwit": return t("Eiwitten")
        case "kh": return t("Koolhydraten")
        case "vet": return t("Vet")
        case "vezels": return t("Vezels")
        default: return nil
        }
    }
    private var tabel: some View {
        VStack(alignment: .leading, spacing: 6) {
            VStack(alignment: .leading, spacing: 1) { Text(naam); Text(t("Gem. inname per dag")) }.font(.tekst(14)).foregroundStyle(DagboekStijl.dim)
            Grid(alignment: .leading, horizontalSpacing: 12, verticalSpacing: 3) {
                ForEach(kaart.inname.filter { Self.stof($0.stof) != nil }, id: \.stof) { rij in
                    GridRow {
                        Text(Self.stof(rij.stof) ?? "")
                        (Text(ProgressieTekst.heel(rij.gemiddeld)).fontWeight(.bold) + Text(rij.doel.map { " / \(ProgressieTekst.heel($0))" } ?? "").foregroundColor(DagboekStijl.dim)).monospacedDigit().gridColumnAlignment(.trailing)
                    }
                }
            }
            .font(.tekst(15)).foregroundStyle(Kleur.tekst)
        }
        .lineLimit(1)
    }
}

/// De detailpagina's van Progressie. Ze delen één bron, zodat een tik op een kaart meteen opent.
struct ProgressieDeelScherm: View {
    let pagina: ProgressiePagina
    @ObservedObject var bron: ProgressieBron
    var body: some View {
        switch pagina {
        case .gewicht: ProgressieGewichtScherm(bron: bron)
        case .kracht: ProgressieKrachtScherm(bron: bron)
        case .oefeningen: ProgressieOefeningenScherm(bron: bron)
        case .records: ProgressieRecordsScherm(bron: bron)
        case .spieren(let terug): ProgressieSpierenScherm(terug: terug, bron: bron)
        case .trainingen: ProgressieTrainingenScherm(bron: bron)
        case .eenTraining(let id): ProgressieEenTrainingScherm(id: id, bron: bron)
        case .dag(let dag): ProgressieDagScherm(dag: dag, bron: bron)
        case .training: ProgressieTrainingScherm(bron: bron)
        case .voeding: ProgressieVoedingScherm(bron: bron)
        case .dagboek: ProgressieDagboekScherm(bron: bron)
        case .doelen: ProgressieDoelenScherm(bron: bron)
        }
    }
}

/// Welk lichaam de spierfiguur toont. Zelfde regel als de web-app (lichaam-model.js): de eigen keuze bij het account,
/// anders het geslacht van "Over jou", anders een oude keuze op dit toestel, anders man.
@MainActor
enum ProgressieLichaam {
    private static let sleutel = "mdk2-spierkaart-lichaam", wachtSleutel = "mdk2-spierkaart-lichaam-wacht"
    private static func geldig(_ w: String?) -> Bool { w == "man" || w == "vrouw" }

    static func lokaal() -> String {
        let w = UserDefaults.standard.string(forKey: sleutel)
        return geldig(w) ? w! : "man"
    }

    static func lees(_ sessie: Sessie) async -> String {
        let opslag = UserDefaults.standard, hier = opslag.string(forKey: sleutel)
        // Een keuze die nog niet bij het account raakte: ze geldt, en gaat nu alsnog mee.
        if opslag.bool(forKey: wachtSleutel), geldig(hier) { Task { await stuur(hier!, sessie) }; return hier! }
        if let gebruiker = try? await auth(sessie, methode: "GET", body: nil), let voorkeur = gebruiker["user_metadata"]["lichaam"].tekst, geldig(voorkeur) {
            opslag.set(voorkeur, forKey: sleutel)
            return voorkeur
        }
        if let wie = sessie.tokens?.userId, let rij = try? await Rest(sessie: sessie).lees("klant_kenmerken", ["select": "geslacht", "user_id": "eq.\(wie)", "limit": "1"]).first,
           let geslacht = rij["geslacht"].tekst, geldig(geslacht) { return geslacht }
        return lokaal()
    }

    /// De klant kiest zelf: meteen op dit toestel, en bij zijn account zodat de keuze op elk toestel geldt.
    static func bewaar(_ waarde: String, _ sessie: Sessie) async {
        guard geldig(waarde) else { return }
        UserDefaults.standard.set(waarde, forKey: sleutel)
        UserDefaults.standard.set(true, forKey: wachtSleutel)
        await stuur(waarde, sessie)
    }

    private static func stuur(_ waarde: String, _ sessie: Sessie) async {
        guard (try? await auth(sessie, methode: "PUT", body: ["data": ["lichaam": .tekst(waarde)]])) != nil else { return }
        if UserDefaults.standard.string(forKey: sleutel) == waarde { UserDefaults.standard.removeObject(forKey: wachtSleutel) }
    }

    /// De gebruiker bij de aanmelddienst lezen of zijn voorkeuren aanpassen (zoals supabase.auth.updateUser in de web-app).
    private static func auth(_ sessie: Sessie, methode: String, body: JSON?) async throws -> JSON {
        let config = try await RuntimeConfig.haal()
        guard let url = URL(string: config.supabaseUrl + "/auth/v1/user") else { throw AppFout("De app kan de server niet bereiken. Probeer opnieuw.") }
        var verzoek = URLRequest(url: url)
        verzoek.httpMethod = methode
        verzoek.timeoutInterval = 8
        verzoek.setValue(config.supabasePublishableKey, forHTTPHeaderField: "apikey")
        verzoek.setValue("Bearer \(try await sessie.geldigToken())", forHTTPHeaderField: "Authorization")
        if let body { verzoek.setValue("application/json", forHTTPHeaderField: "Content-Type"); verzoek.httpBody = try JSONEncoder().encode(body) }
        let (data, antwoord) = try await URLSession.shared.data(for: verzoek)
        guard (antwoord as? HTTPURLResponse)?.statusCode == 200 else { throw AppFout("Je keuze is niet bewaard. Probeer het zo opnieuw.") }
        return try JSONDecoder().decode(JSON.self, from: data)
    }
}
