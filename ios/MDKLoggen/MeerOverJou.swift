// "Over jou": geslacht, geboortejaar en beroep van de klant zelf (tabel klant_kenmerken). Invullen hoeft niet.
import SwiftUI

struct MeerKenmerken: Equatable {
    var geslacht: String?
    var geboortejaar: Int?
    var beroep: String?

    static let geslachten: [(sleutel: String, naam: String)] = [("man", "Man"), ("vrouw", "Vrouw"), ("anders", "Anders")]
    static let beroepTekens = 60, minLeeftijd = 14, maxLeeftijd = 100

    static func naam(_ geslacht: String?) -> String? {
        switch geslacht {
        case "man": return t("Man")
        case "vrouw": return t("Vrouw")
        case "anders": return t("Anders")
        default: return nil
        }
    }

    /// De regel onder "Over jou" op Meer: "Man, 1988".
    var regel: String {
        let delen = [Self.naam(geslacht), geboortejaar.map(String.init)].compactMap { $0 }
        if !delen.isEmpty { return delen.joined(separator: ", ") }
        return beroep.flatMap { $0.isEmpty ? nil : $0 } ?? t("Nog niets ingevuld")
    }

    private static let velden = "geslacht,geboortejaar,beroep"

    private static func uit(_ rij: JSON?) -> MeerKenmerken {
        MeerKenmerken(geslacht: rij?["geslacht"].tekst, geboortejaar: rij?["geboortejaar"].getal.map { Int($0) }, beroep: rij?["beroep"].tekst)
    }

    @MainActor static func lees(_ sessie: Sessie) async throws -> MeerKenmerken {
        guard let wie = sessie.tokens?.userId else { throw AppFout(t("Log opnieuw in."), status: 401) }
        do { return uit(try await Rest(sessie: sessie).lees("klant_kenmerken", ["user_id": "eq.\(wie)", "select": velden]).first) }
        catch { throw AppFout(t("Je gegevens laden niet. Controleer je verbinding en probeer opnieuw.")) }
    }

    /// Kijkt na wat de klant invulde (zoals `geldigeKenmerken`) en bewaart het. Lege velden worden leeg bewaard.
    @MainActor static func bewaar(geslacht: String, geboortejaar: String, beroep: String, _ sessie: Sessie) async throws -> MeerKenmerken {
        guard let wie = sessie.tokens?.userId else { throw AppFout(t("Log opnieuw in."), status: 401) }
        let gekozen = geslacht.trimmingCharacters(in: .whitespaces).lowercased()
        if !gekozen.isEmpty, !geslachten.contains(where: { $0.sleutel == gekozen }) { throw AppFout(t("Kies een geslacht uit de lijst.")) }
        var jaar: Int?
        let jaarTekst = geboortejaar.trimmingCharacters(in: .whitespaces)
        if !jaarTekst.isEmpty {
            let nu = Calendar(identifier: .gregorian).component(.year, from: Date())
            guard jaarTekst.range(of: #"^\d{4}$"#, options: .regularExpression) != nil, let getal = Int(jaarTekst),
                  nu - getal >= minLeeftijd, nu - getal <= maxLeeftijd
            else { throw AppFout(t("Vul je geboortejaar in met vier cijfers, bijvoorbeeld 1990.")) }
            jaar = getal
        }
        let werk = beroep.replacingOccurrences(of: #"\s+"#, with: " ", options: .regularExpression).trimmingCharacters(in: .whitespaces)
        if werk.count > beroepTekens { throw AppFout(t("Hou je beroep onder {n} tekens.", ["n": beroepTekens])) }
        let rij: JSON = ["geslacht": JSON.van(gekozen.isEmpty ? nil : gekozen), "geboortejaar": JSON.van(jaar.map(Double.init)), "beroep": JSON.van(werk.isEmpty ? nil : werk)]
        do {
            // De klant heeft hoogstens één rij: bestaat ze, dan wordt ze aangepast, anders komt ze erbij.
            let rest = Rest(sessie: sessie)
            let aangepast = try await rest.pasAan("klant_kenmerken", ["user_id": "eq.\(wie)", "select": velden], rij)
            if let eerste = aangepast.first { return uit(eerste) }
            var nieuw = rij
            nieuw["user_id"] = .tekst(wie)
            return uit(try await rest.voegToe("klant_kenmerken", nieuw))
        } catch let fout as AppFout where fout.status == 401 { throw fout }
        catch { throw AppFout(t("Je gegevens zijn niet bewaard. Probeer het zo opnieuw.")) }
    }
}

struct MeerOverJouScherm: View {
    @EnvironmentObject private var sessie: Sessie
    @Environment(\.dynamicTypeSize) private var letters
    @State private var geladen = false
    @State private var fout: String?
    @State private var geslacht = ""
    @State private var jaar = ""
    @State private var beroep = ""
    @State private var bezig = false
    @State private var veldFout: String?
    /// Bewaart MDK de gesprekken van deze klant zonder zijn naam? Dan staat dit erbij, en dat moet hij hier lezen.
    @State private var bijGesprekken = false
    @State private var melding: MeerMelding?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                PaginaKop(titel: t("Over jou")).padding(.bottom, 14)
                if let fout, !geladen {
                    PaginaFout(tekst: fout) { Task { await laad() } }
                } else if !geladen {
                    ProgressView().tint(Kleur.accent).frame(maxWidth: .infinity, minHeight: 120)
                } else { velden }
            }
            .padding(.horizontal, 20).padding(.top, 8).padding(.bottom, 32)
        }
        .scrollDismissesKeyboard(.interactively)
        .pagina().meerToast($melding)
        .task { if !geladen { await laad() } }
    }

    @ViewBuilder private var velden: some View {
        // Wat er met deze gegevens gebeurt, hoort erbij te staan: het zijn persoonsgegevens en het mag leeg blijven.
        Text(t("Dit hoeft niet. Je geslacht bepaalt welk figuur je na je training ziet en welke vragen je dagboek kan stellen.")
            + (bijGesprekken ? " " + t("Wat je hier invult, staat ook bij je bewaarde gesprekken met het MDK’tje, samen met je gewicht en zonder je naam.") : ""))
            .font(.tekst(15)).foregroundStyle(Kleur.dim).lineSpacing(3).fixedSize(horizontal: false, vertical: true)

        let naast = letters.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 0)) : AnyLayout(HStackLayout(alignment: .top, spacing: 12))
        naast {
            VStack(alignment: .leading, spacing: 6) {
                label(t("Geslacht"))
                Menu {
                    Picker(t("Geslacht"), selection: $geslacht) {
                        Text(t("Zeg ik niet")).tag("")
                        ForEach(MeerKenmerken.geslachten, id: \.sleutel) { Text(MeerKenmerken.naam($0.sleutel) ?? $0.naam).tag($0.sleutel) }
                    }
                } label: {
                    HStack {
                        Text(MeerKenmerken.naam(geslacht) ?? t("Zeg ik niet")).font(.tekst(17)).foregroundStyle(Kleur.tekst).lineLimit(1)
                        Spacer(minLength: 4)
                        Image(systemName: "chevron.up.chevron.down").font(.tekst(13)).foregroundStyle(Kleur.dim).accessibilityHidden(true)
                    }
                    .modifier(MeerVeld())
                }
                .accessibilityLabel(t("Geslacht")).accessibilityValue(MeerKenmerken.naam(geslacht) ?? t("Zeg ik niet"))
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            VStack(alignment: .leading, spacing: 6) {
                label(t("Geboortejaar"))
                TextField("", text: $jaar, prompt: Text(t("bv. 1990")).foregroundColor(Color(hex: 0x8d8d8d)))
                    .keyboardType(.numberPad).autocorrectionDisabled()
                    .onChange(of: jaar) { _, nieuw in if nieuw.count > 4 { jaar = String(nieuw.prefix(4)) } }
                    .modifier(MeerVeld()).accessibilityLabel(t("Geboortejaar"))
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        VStack(alignment: .leading, spacing: 6) {
            label(t("Beroep"))
            TextField("", text: $beroep).autocorrectionDisabled()
                .onChange(of: beroep) { _, nieuw in if nieuw.count > MeerKenmerken.beroepTekens { beroep = String(nieuw.prefix(MeerKenmerken.beroepTekens)) } }
                .modifier(MeerVeld()).accessibilityLabel(t("Beroep"))
        }
        if let veldFout { FoutRegel(tekst: veldFout).padding(.top, 14) }
        Button(bezig ? t("Bezig…") : t("Bewaren"), action: bewaar).buttonStyle(HoofdKnop()).disabled(bezig).padding(.top, 20)
    }

    private func label(_ tekst: String) -> some View { Text(tekst).font(.tekst(15)).foregroundStyle(Kleur.dim).padding(.top, 16) }

    private func vul(_ k: MeerKenmerken) {
        geslacht = k.geslacht ?? ""; jaar = k.geboortejaar.map(String.init) ?? ""; beroep = k.beroep ?? ""
    }

    private func laad() async {
        fout = nil
        async let toestemmingen = try? Toestemming.lees(sessie)
        do {
            let gelezen = try await MeerKenmerken.lees(sessie)
            if let rijen = await toestemmingen { bijGesprekken = Toestemming.aiStand(rijen)["mdktje_bewaren"] ?? false }
            vul(gelezen); geladen = true
        }
        catch { fout = error.localizedDescription }
    }

    private func bewaar() {
        guard !bezig else { return }
        bezig = true; veldFout = nil
        Task {
            defer { bezig = false }
            do {
                vul(try await MeerKenmerken.bewaar(geslacht: geslacht, geboortejaar: jaar, beroep: beroep, sessie))
                melding = MeerMelding(tekst: t("Bewaard."))
            } catch { veldFout = error.localizedDescription }
        }
    }
}
