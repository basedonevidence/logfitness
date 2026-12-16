// Je doelen instellen, zoals het venster "Jouw doelen" op Progressie in de web-app. Alleen voor een Kompas-lid: bij een begeleide klant zet de coach de doelen.
// Zelfde regels als de web-app (assets/services/doelen-rekenen.js): een leeg veld wist het doel, een nieuwe versie
// van de doelenrij, en alles wat geen doel is (voedingsdoelen, velden van de coach) gaat ongewijzigd mee.
import SwiftUI

struct DoelVeld { let sleutel: String; let label: String; let min: Double; let max: Double; let heel: Bool }

@MainActor
enum DoelenRegels {
    static let velden: [DoelVeld] = [
        .init(sleutel: "doel_gewicht_kg", label: "Doelgewicht (kg)", min: 20, max: 400, heel: false),
        .init(sleutel: "doel_vet_pct", label: "Vetpercentage (%)", min: 1, max: 70, heel: false),
        .init(sleutel: "doel_spiermassa_kg", label: "Spiermassa (kg)", min: 5, max: 200, heel: false),
        .init(sleutel: "doel_oefening_kg", label: "Doelgewicht op die oefening (kg)", min: 1, max: 1500, heel: false),
        .init(sleutel: "doel_workouts_jaar", label: "Workouts dit jaar", min: 1, max: 1000, heel: true),
        .init(sleutel: "target_stappen", label: "Stappen per dag", min: 1, max: 100_000, heel: true),
        .init(sleutel: "onderhoud_kcal", label: "Onderhoud (kcal per dag)", min: 0, max: 15_000, heel: true),
    ]

    static func magZelf(_ sessie: Sessie) async -> Bool {
        guard let wie = sessie.tokens?.userId, let staat = try? await Rest(sessie: sessie).roep("kompas_access_state", ["p_user_id": .tekst(wie)]) else { return false }
        return staat["enabled"].bool == true
    }

    static func huidig(_ sessie: Sessie) async throws -> JSON {
        guard let wie = sessie.tokens?.userId else { throw AppFout("Log opnieuw in.", status: 401) }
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
                throw AppFout("Kies een getal tussen \(Int(veld.min)) en \(Int(veld.max))\(veld.heel ? " zonder decimalen" : "").", code: veld.sleutel)
            }
            uit[veld.sleutel] = .getal(veld.heel ? n : (n * 10).rounded() / 10)
        }
        let oefening = (invoer["doel_oefening"] ?? "").trimmingCharacters(in: .whitespaces)
        if oefening.count > 80 { throw AppFout("Geef de oefening een naam van hoogstens 80 tekens.", code: "doel_oefening") }
        if uit["doel_oefening_kg"] != .null, oefening.isEmpty { throw AppFout("Kies de oefening waarvoor dit doel geldt.", code: "doel_oefening") }
        if oefening.isEmpty || uit["doel_oefening_kg"] == .null { uit["doel_oefening"] = .null; uit["doel_oefening_kg"] = .null } else { uit["doel_oefening"] = .tekst(oefening) }
        return uit
    }

    static func bewaar(_ invoer: [String: String], _ sessie: Sessie) async throws {
        guard let wie = sessie.tokens?.userId else { throw AppFout("Log opnieuw in.", status: 401) }
        let doelen = try controleer(invoer)
        var data = try await huidig(sessie)
        if data.object == nil { data = .object([:]) }
        data.wis("authored_by")
        // Een leeg doel dat er nooit was, komt er ook nu niet in.
        for (sleutel, waarde) in doelen where waarde != .null || data.heeft(sleutel) { data[sleutel] = waarde }
        do { _ = try await Rest(sessie: sessie).voegToe("targets", ["user_id": .tekst(wie), "valid_from": .tekst(Opmaak.iso(Date())), "data": data]) }
        catch let f as AppFout {
            if f.status == 403 || (f.code ?? "").contains("KOMPAS") { throw AppFout("Je doelen zelf instellen kan alleen als Kompas-lid. Vraag het anders aan je coach.") }
            throw AppFout("Doelen opslaan is mislukt. Probeer opnieuw.")
        }
    }
}

struct DoelenBlad: View {
    @EnvironmentObject private var sessie: Sessie
    @Environment(\.dismiss) private var sluit
    /// De gewogen oefeningen die de klant al logde: daaruit kiest hij de oefening van zijn doel, of hij typt ze zelf.
    var oefeningen: [String] = []
    let klaar: () -> Void
    @State private var invoer: [String: String] = [:]
    @State private var geladen = false
    @State private var bezig = false
    @State private var fout: String?
    @FocusState private var focus: String?

    private func tekst(_ sleutel: String) -> Binding<String> { Binding(get: { invoer[sleutel] ?? "" }, set: { invoer[sleutel] = $0 }) }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                HStack(alignment: .top) {
                    Text("Jouw doelen").font(.kop(30)).foregroundStyle(Kleur.tekst).frame(maxWidth: .infinity, alignment: .leading).padding(.top, 8)
                    Button { sluit() } label: { Image(systemName: "xmark").font(.system(size: 17, weight: .medium)).foregroundStyle(Kleur.dim).frame(width: 44, height: 44) }
                        .accessibilityLabel("Sluiten")
                }
                Text("Laat een veld leeg als je daar geen doel voor hebt.").font(.tekst(14)).foregroundStyle(Kleur.dim)
                ForEach(DoelenRegels.velden, id: \.sleutel) { veld in
                    if veld.sleutel == "doel_oefening_kg" {
                        rij("Oefening") {
                            HStack(spacing: 8) {
                                TextField("", text: tekst("doel_oefening")).autocorrectionDisabled().focused($focus, equals: "doel_oefening").modifier(DoelVeldStijl()).accessibilityLabel("Oefening")
                                if !oefeningen.isEmpty {
                                    Menu {
                                        ForEach(oefeningen, id: \.self) { naam in Button(naam) { invoer["doel_oefening"] = naam } }
                                    } label: {
                                        Image(systemName: "chevron.down").font(.system(size: 15, weight: .semibold)).foregroundStyle(Kleur.dim).frame(width: 46, height: 46)
                                            .overlay(RoundedRectangle(cornerRadius: 8, style: .continuous).stroke(Kleur.lijn, lineWidth: 1))
                                    }
                                    .accessibilityLabel("Kies uit je oefeningen")
                                }
                            }
                        }
                    }
                    rij(veld.label) {
                        TextField("", text: tekst(veld.sleutel)).keyboardType(veld.heel ? .numberPad : .decimalPad).focused($focus, equals: veld.sleutel).modifier(DoelVeldStijl()).accessibilityLabel(veld.label)
                    }
                }
                Text(bezig ? "Doelen bewaren…" : (fout ?? "")).font(.tekst(13)).foregroundStyle(fout != nil && !bezig ? Kleur.fout : Kleur.dim).frame(minHeight: 18, alignment: .leading)
                Button("Doelen bewaren") { Task { await bewaar() } }.buttonStyle(HoofdKnop()).disabled(bezig || !geladen).opacity(bezig || !geladen ? 0.5 : 1)
            }
            .padding(.horizontal, 24).padding(.top, 14).padding(.bottom, 24)
        }
        .scrollDismissesKeyboard(.interactively)
        .background(Kleur.kaart.ignoresSafeArea())
        .presentationDetents([.large]).presentationDragIndicator(.visible).presentationCornerRadius(24)
        .task {
            do {
                let data = try await DoelenRegels.huidig(sessie)
                for veld in DoelenRegels.velden { if let g = data[veld.sleutel].getal { invoer[veld.sleutel] = Getal.veld(g) } }
                invoer["doel_oefening"] = data["doel_oefening"].tekst ?? ""
                geladen = true
            } catch { fout = error.localizedDescription }
        }
        .preferredColorScheme(.dark)
    }

    private func rij<Veld: View>(_ label: String, @ViewBuilder veld: () -> Veld) -> some View {
        VStack(alignment: .leading, spacing: 5) {
            Text(label).font(.tekst(13)).foregroundStyle(Kleur.dim)
            veld()
        }
    }

    private func bewaar() async {
        bezig = true; fout = nil
        defer { bezig = false }
        do { try await DoelenRegels.bewaar(invoer, sessie); klaar(); sluit() }
        catch {
            fout = error.localizedDescription
            // Bij een fout in één veld gaat de cursor naar dat veld, zoals in de web-app.
            if let veld = (error as? AppFout)?.code, veld == "doel_oefening" || DoelenRegels.velden.contains(where: { $0.sleutel == veld }) { focus = veld }
        }
    }
}

/// Een invoerveld van het doelenvenster: donker vlak met een rand, 16 punten, 46 hoog.
private struct DoelVeldStijl: ViewModifier {
    func body(content: Content) -> some View {
        content.font(.tekst(16)).foregroundStyle(Kleur.tekst).tint(Kleur.accent)
            .padding(.horizontal, 12).frame(minHeight: 46)
            .background(Kleur.veld).clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 8, style: .continuous).stroke(Kleur.lijn, lineWidth: 1))
    }
}
