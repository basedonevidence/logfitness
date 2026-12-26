// Je doelen zelf instellen, het blad achter "Jouw doelen" op Progressie. Alleen voor een Kompas-lid: bij een begeleide
// klant zet de coach de doelen. Zelfde regels als de web-app (assets/services/doelen-rekenen.js): een leeg veld wist het
// doel, een nieuwe versie van de doelenrij, en alles wat geen doel is (voedingsdoelen, velden van de coach) gaat mee.
import SwiftUI

struct DoelVeld { let sleutel: String; let label: String; let voorbeeld: String; let min: Double; let max: Double; let heel: Bool }

@MainActor
enum DoelenRegels {
    static var velden: [DoelVeld] {
        [
            .init(sleutel: "doel_gewicht_kg", label: t("Doelgewicht (kg)"), voorbeeld: "78,2", min: 20, max: 400, heel: false),
            .init(sleutel: "doel_vet_pct", label: t("Vetpercentage (%)"), voorbeeld: "18", min: 1, max: 70, heel: false),
            .init(sleutel: "doel_spiermassa_kg", label: t("Spiermassa (kg)"), voorbeeld: "36,5", min: 5, max: 200, heel: false),
            .init(sleutel: "doel_oefening_kg", label: t("Doelgewicht op die oefening (kg)"), voorbeeld: "100", min: 1, max: 1500, heel: false),
            .init(sleutel: "doel_workouts_jaar", label: t("Trainingen dit jaar"), voorbeeld: "120", min: 1, max: 1000, heel: true),
            .init(sleutel: "target_stappen", label: t("Stappen per dag"), voorbeeld: "8000", min: 1, max: 100_000, heel: true),
            .init(sleutel: "onderhoud_kcal", label: t("Onderhoud (kcal per dag)"), voorbeeld: "2500", min: 0, max: 15_000, heel: true),
        ]
    }

    static func huidig(_ sessie: Sessie) async throws -> JSON {
        guard let wie = sessie.tokens?.userId else { throw AppFout(t("Log opnieuw in."), status: 401) }
        let rijen = try await Rest(sessie: sessie).lees("targets", ["select": "id,valid_from,data", "user_id": "eq.\(wie)", "valid_from": "lte.\(Opmaak.iso(Date()))", "order": "valid_from.desc,id.desc", "limit": "1"])
        return rijen.first?["data"] ?? .object([:])
    }

    /// Controleert de invoer en geeft de velden van de doelen terug (een getal, of leeg om het doel te wissen).
    static func controleer(_ invoer: [String: String]) throws -> [String: JSON] {
        var uit: [String: JSON] = [:]
        for veld in velden {
            let tekst = (invoer[veld.sleutel] ?? "").trimmingCharacters(in: .whitespaces)
            if tekst.isEmpty { uit[veld.sleutel] = .null; continue }
            guard let n = Getal.lees(tekst), n >= veld.min, n <= veld.max, !veld.heel || n == n.rounded() else {
                // De zin zegt wat je moet typen, en binnen welke grenzen.
                let grenzen = ["veld": veld.label, "min": Opmaak.getal(veld.min, decimalen: 0), "max": Opmaak.getal(veld.max, decimalen: 0), "voorbeeld": veld.voorbeeld]
                throw AppFout(veld.heel ? t("{veld}: typ een heel getal van {min} tot {max}, bijvoorbeeld {voorbeeld}.", grenzen) : t("{veld}: typ een getal van {min} tot {max}, bijvoorbeeld {voorbeeld}.", grenzen), code: veld.sleutel)
            }
            uit[veld.sleutel] = .getal(veld.heel ? n : (n * 10).rounded() / 10)
        }
        let oefening = (invoer["doel_oefening"] ?? "").trimmingCharacters(in: .whitespaces)
        if oefening.count > 80 { throw AppFout(t("Geef de oefening een naam van hoogstens 80 tekens."), code: "doel_oefening") }
        if uit["doel_oefening_kg"] != .null, oefening.isEmpty { throw AppFout(t("Kies de oefening waarvoor dit doel geldt."), code: "doel_oefening") }
        if oefening.isEmpty || uit["doel_oefening_kg"] == .null { uit["doel_oefening"] = .null; uit["doel_oefening_kg"] = .null } else { uit["doel_oefening"] = .tekst(oefening) }
        return uit
    }

    static func bewaar(_ invoer: [String: String], _ sessie: Sessie) async throws {
        guard let wie = sessie.tokens?.userId else { throw AppFout(t("Log opnieuw in."), status: 401) }
        let doelen = try controleer(invoer)
        var data = try await huidig(sessie)
        if data.object == nil { data = .object([:]) }
        data.wis("authored_by")
        // Een leeg doel dat er nooit was, komt er ook nu niet in.
        for (sleutel, waarde) in doelen where waarde != .null || data.heeft(sleutel) { data[sleutel] = waarde }
        do { _ = try await Rest(sessie: sessie).voegToe("targets", ["user_id": .tekst(wie), "valid_from": .tekst(Opmaak.iso(Date())), "data": data]) }
        catch let f as AppFout {
            if f.status == 403 || (f.code ?? "").contains("KOMPAS") { throw AppFout(t("Je doelen zelf instellen kan alleen als Kompas-lid. Vraag het anders aan je coach.")) }
            if f.status == 401 { throw f }
            throw AppFout(t("Je doelen bewaren lukte niet. Probeer het opnieuw."))
        }
    }
}

struct DoelenBlad: View {
    @EnvironmentObject private var sessie: Sessie
    @Environment(\.dismiss) private var sluit
    let bron: ProgressieBron
    let klaar: () -> Void
    /// De gewogen oefeningen die je al logde: daaruit kies je de oefening van je doel, of je typt ze zelf.
    @State private var oefeningen: [String] = []
    @State private var invoer: [String: String] = [:]
    /// Wat er stond toen het blad openging.
    @State private var begin: [String: String] = [:]
    @State private var geladen = false
    @State private var bezig = false
    @State private var fout: String?
    @State private var stoppen = false
    @FocusState private var focus: String?

    private var gewijzigd: Bool { geladen && invoer.filter { !$0.value.isEmpty } != begin }

    private func tekst(_ sleutel: String) -> Binding<String> { Binding(get: { invoer[sleutel] ?? "" }, set: { invoer[sleutel] = $0 }) }

    var body: some View {
        DagboekBlad(titel: t("Jouw doelen"), knop: bezig ? t("Doelen bewaren…") : t("Doelen bewaren"), bezig: bezig || !geladen, sluit: { if gewijzigd { stoppen = true } else { sluit() } }, klaar: { Task { await bewaar() } }) {
            VStack(alignment: .leading, spacing: 14) {
                Text(t("Laat een veld leeg als je daar geen doel voor hebt.")).font(.tekst(16)).foregroundStyle(DagboekStijl.dim).fixedSize(horizontal: false, vertical: true)
                ForEach(DoelenRegels.velden, id: \.sleutel) { veld in
                    if veld.sleutel == "doel_oefening_kg" { oefening }
                    rij(veld.label) {
                        TextField("", text: tekst(veld.sleutel)).keyboardType(veld.heel ? .numberPad : .decimalPad).focused($focus, equals: veld.sleutel).modifier(DoelVeldStijl()).accessibilityLabel(veld.label)
                    }
                }
                if let fout { FoutRegel(tekst: fout) }
            }
            .padding(.bottom, 6)
        }
        .vraagtVoorSluiten(gewijzigd, $stoppen) { sluit() }
        .task { await laad() }
    }

    private var oefening: some View {
        rij(t("Oefening")) {
            HStack(spacing: 8) {
                TextField("", text: tekst("doel_oefening")).autocorrectionDisabled().focused($focus, equals: "doel_oefening").modifier(DoelVeldStijl()).accessibilityLabel(t("Oefening"))
                if !oefeningen.isEmpty {
                    Menu { ForEach(oefeningen, id: \.self) { naam in Button(naam) { invoer["doel_oefening"] = naam } } } label: {
                        Image(systemName: "chevron.down").font(.system(size: 16, weight: .semibold)).foregroundStyle(DagboekStijl.dim).frame(width: 48, height: 48)
                            .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).strokeBorder(DagboekStijl.vlakRand, lineWidth: 1)).contentShape(Rectangle())
                    }
                    .accessibilityLabel(t("Kies uit je oefeningen"))
                }
            }
        }
    }

    private func rij<Veld: View>(_ label: String, @ViewBuilder veld: () -> Veld) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(label).font(.tekst(14)).foregroundStyle(DagboekStijl.dim).fixedSize(horizontal: false, vertical: true)
            veld()
        }
    }

    private func laad() async {
        do {
            let data = try await DoelenRegels.huidig(sessie)
            for veld in DoelenRegels.velden { if let g = data[veld.sleutel].getal { invoer[veld.sleutel] = Getal.veld(g) } }
            invoer["doel_oefening"] = data["doel_oefening"].tekst ?? ""
            begin = invoer.filter { !$0.value.isEmpty }
            geladen = true
        } catch { fout = error.localizedDescription }
        // De keuzelijst is een hulp: lukt ze niet, dan typ je de oefening.
        if let rijen = try? await bron.trainingen() { oefeningen = PRekenen.overzicht(PRekenen.sessiesPerOefening(rijen), vandaag: bron.vandaag).filter(\.gewogen).map(\.naam) }
    }

    private func bewaar() async {
        focus = nil; bezig = true; fout = nil
        defer { bezig = false }
        do { try await DoelenRegels.bewaar(invoer, sessie); klaar(); sluit() }
        catch {
            fout = error.localizedDescription
            // Bij een fout in één veld gaat de cursor naar dat veld.
            if let veld = (error as? AppFout)?.code, veld == "doel_oefening" || DoelenRegels.velden.contains(where: { $0.sleutel == veld }) { focus = veld }
        }
    }
}

/// Een invoerveld van het doelenblad: donker vlak met een rand, 16 punten, 48 hoog.
private struct DoelVeldStijl: ViewModifier {
    func body(content: Content) -> some View {
        content.font(.tekst(16)).foregroundStyle(Kleur.tekst).tint(Kleur.accent)
            .padding(.horizontal, 14).frame(minHeight: 48)
            .background(DagboekStijl.vlak).clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).strokeBorder(DagboekStijl.vlakRand, lineWidth: 1))
    }
}
