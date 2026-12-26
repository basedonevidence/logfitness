// "Zet terug" bij voeding (22/12/2026, nrs. 2 en 10): na toevoegen ("Toegevoegd") en na verwijderen ("Banaan
// verwijderd") staat er zes seconden een balk waarmee de klant het ongedaan maakt. Hoogstens één tegelijk, en VoiceOver
// leest hem voor. Dezelfde regels als op web (assets/features/client/terugzetten.js).
//
// Een registratie kan op drie plaatsen staan op het moment dat de klant terugzet:
//   - op de server: dan gaat precies die rij weg;
//   - in de wachtrij op het toestel (geen verbinding): dan gaat ze daaruit en komt ze nooit bij de server;
//   - onderweg, of intussen verstuurd: dan wachten we het antwoord af en gaat de rij weg die eruit kwam.
import SwiftUI

/// Wat er net bijkwam: genoeg om precies die rij weer weg te halen.
struct VoedingBij {
    /// Het aanvraag-id waarmee ze bewaard is: daaraan herkennen we ze in de wachtrij en op de server.
    let aanvraag: String
    let dag: String
    /// Het nummer van de rij op de server; leeg zolang ze op verbinding wacht.
    let id: JSON
}

/// Waar de rij staat waaruit een item verdween.
enum VoedingPlek {
    /// Het was het laatste item: de rij is weg.
    case weg
    case server(JSON)
    /// In de wachtrij op dit toestel, onder dit aanvraag-id.
    case toestel(String)
}

/// Wat er net verdween: genoeg om het precies terug te zetten.
struct VoedingWeg {
    let dag: String
    /// De rij zoals ze was, met al haar items.
    let data: JSON
    let item: JSON
    let plaats: Int
    let plek: VoedingPlek
    /// Komt het item terug als een nieuwe registratie, dan altijd met dit aanvraag-id: opnieuw proberen maakt niets dubbel.
    let aanvraag = UUID().uuidString.lowercased()
}

extension VoedingModel {
    /// Rijen bewaren en de dag één keer verversen. Geeft terug wat er bijkwam, ook als er onderweg een mislukte.
    func voegToe(rijen: [JSON], _ sessie: Sessie) async -> (bij: [VoedingBij], fout: Error?) {
        var bij: [VoedingBij] = [], fout: Error?
        // Mislukt er een, dan houdt de hele reeks haar aanvraag-id's. Wie daarna opnieuw op de plus tikt, krijgt wat al
        // bewaard was geen tweede keer: de server herkent het.
        let sleutel = Self.vingerafdruk(.lijst(rijen)), aanvragen = mislukt[sleutel] ?? rijen.map { _ in UUID().uuidString.lowercased() }
        for (data, aanvraag) in zip(rijen, aanvragen) {
            let dag = data["datum"].tekst ?? iso
            do {
                let (rij, wacht) = try await bewaarNieuw(data, dag: dag, aanvraag: aanvraag, sessie)
                bij.append(VoedingBij(aanvraag: aanvraag, dag: dag, id: wacht ? .null : rij["id"]))
            } catch let f { fout = f; break }
        }
        mislukt[sleutel] = fout == nil ? nil : aanvragen
        if !bij.isEmpty { netToegevoegd = rijen.first.flatMap { Maaltijd(rawValue: $0["maaltijd"].tekst ?? "") } }
        await laad(sessie)
        return (bij, fout)
    }

    private static func vingerafdruk(_ data: JSON) -> String {
        let schrijver = JSONEncoder(); schrijver.outputFormatting = .sortedKeys
        return (try? schrijver.encode(data)).flatMap { String(data: $0, encoding: .utf8) } ?? UUID().uuidString
    }

    /// Wat er net bijkwam weer weghalen, de laatste eerst. Staat een rij er al niet meer, dan is dat geen fout.
    func haalWeg(_ bij: [VoedingBij], _ sessie: Sessie) async throws {
        guard let wie = sessie.tokens?.userId else { throw AppFout(t("Log opnieuw in."), status: 401) }
        let wachtrij = Wachtrij.gedeeld
        var fout: Error?
        for een in bij.reversed() {
            do {
                var id = een.id
                if id.isNull {
                    // Net onderweg? Dan eerst het antwoord afwachten: anders staat de rij straks toch op de server.
                    if wachtrij.bezig { await wachtrij.verstuurEnWacht() }
                    if let item = wachtrij.wachtend("nutrition_logs").first(where: { $0.requestId == een.aanvraag }) { wachtrij.gooiWeg(item); continue }
                    guard let rij = try await versDag(een.dag, sessie).rijen.first(where: { $0["request_id"].tekst == een.aanvraag }) else { continue }
                    id = rij["id"]
                }
                do { let _: JSON = try await API(sessie: sessie).post("log/delete", ["table": "nutrition_logs", "id": id, "user_id": .tekst(wie)]) }
                catch let f as AppFout where f.code == "WRITE_UNCONFIRMED" || f.status == 404 { continue }
            } catch let mislukt { fout = fout ?? mislukt }
        }
        await laad(sessie)
        if let fout { throw fout }
    }

    /// Eén item weghalen. Geeft terug wat nodig is om het terug te zetten.
    func verwijder(_ regel: VoedingRegel, _ sessie: Sessie) async throws -> VoedingWeg {
        let plek = try await wijzig(regel, nieuw: nil, sessie)
        return VoedingWeg(dag: regel.rij["log_date"].tekst.map { String($0.prefix(10)) } ?? iso, data: regel.rij["data"], item: regel.item, plaats: regel.index, plek: plek)
    }

    /// Wat net verdween weer terugzetten, op zijn oude plaats. Wat er intussen aan de rij wijzigde, blijft staan.
    func zetTerug(_ weg: VoedingWeg, _ sessie: Sessie) async throws {
        guard let wie = sessie.tokens?.userId else { throw AppFout(t("Log opnieuw in."), status: 401) }
        func metItem(_ data: JSON) -> JSON {
            var uit = data, items = data["items"].lijst
            items.insert(weg.item, at: min(weg.plaats, items.count))
            uit["items"] = .lijst(items)
            return uit
        }
        func opServer(_ rij: JSON) async throws {
            // Kwam een vorige poging toch aan (het antwoord ging verloren), dan staat het er al weer: niet nog eens.
            if rij["data"]["items"] == weg.data["items"] { return }
            _ = try await API(sessie: sessie).bewaar(tabel: "nutrition_logs", rij: ["id": rij["id"], "user_id": .tekst(wie), "log_date": .tekst(weg.dag), "data": metItem(rij["data"])])
        }
        switch weg.plek {
        case .server(let id):
            if let rij = try await versDag(weg.dag, sessie).rijen.first(where: { $0["id"] == id }) { try await opServer(rij); await laad(sessie); return }
        case .toestel(let aanvraag):
            let wachtrij = Wachtrij.gedeeld
            if wachtrij.bezig { await wachtrij.verstuurEnWacht() }
            if let rest = wachtrij.wachtend("nutrition_logs").first(where: { $0.requestId == aanvraag }) {
                _ = try await vervangWachtend(rest, data: metItem(rest.rij["data"]), sessie)
                await laad(sessie); return
            }
            if let rij = try await versDag(weg.dag, sessie).rijen.first(where: { $0["request_id"].tekst == aanvraag }) { try await opServer(rij); await laad(sessie); return }
        case .weg: break
        }
        // De rij bestaat niet meer: het item komt terug als een nieuwe registratie. Ze hoeft niet nog eens in Mijn maaltijden.
        var data = weg.data
        data["items"] = .lijst([weg.item]); data["remember"] = false
        _ = try await bewaarNieuw(data, dag: weg.dag, aanvraag: weg.aanvraag, sessie)
        await laad(sessie)
    }

    private func versDag(_ dag: String, _ sessie: Sessie) async throws -> VoedingDagVol { try await API(sessie: sessie).get("log/voeding-dag", ["datum": dag]) }
}

// MARK: de balk

@MainActor
final class VoedingTerug: ObservableObject {
    struct Bericht: Equatable { let id: Int; let tekst: String; let kanTerug: Bool }

    @Published private(set) var bericht: Bericht?
    @Published private(set) var bezig = false
    /// VoiceOver staat op "Zet terug": dan krijgt de klant de tijd.
    var vastgehouden = false
    private var beurt = 0
    private var actie: (() async throws -> Void)?

    /// Een nieuwe balk vervangt de vorige: er staat er hoogstens één. Met "Zet terug" zes seconden, anders is het een
    /// korte bevestiging.
    func toon(_ tekst: String, terug: (() async throws -> Void)? = nil) {
        beurt += 1
        actie = terug; vastgehouden = false
        bericht = Bericht(id: beurt, tekst: tekst, kanTerug: terug != nil)
        zeg(terug == nil ? tekst : "\(tekst). \(t("Zet terug"))")
        verdwijnStraks(beurt, na: terug == nil ? max(2.6, Double(tekst.count) / 16) : 6)
    }

    func weg() { actie = nil; bericht = nil }

    func zetTerug() async {
        guard let actie, !bezig else { return }
        let deze = beurt
        bezig = true
        defer { bezig = false }
        do {
            try await actie()
            if beurt == deze { weg() }
            zeg(t("Teruggezet"))
        } catch {
            guard beurt == deze else { return }
            // De knop blijft staan: opnieuw proberen maakt niets dubbel.
            toon(Wachtrij.isGeenVerbinding(error) ? t("Geen verbinding. Probeer het zo opnieuw.") : t("Terugzetten lukt niet. Probeer het opnieuw."), terug: actie)
        }
    }

    private func verdwijnStraks(_ deze: Int, na seconden: Double) {
        Task { [weak self] in
            try? await Task.sleep(nanoseconds: UInt64(seconden * 1_000_000_000))
            // Loopt het terugzetten nog, of staat VoiceOver op de knop, dan blijft de balk; daarna nog twee seconden.
            while let self, self.beurt == deze, self.bezig || self.vastgehouden { try? await Task.sleep(nanoseconds: 2_000_000_000) }
            if let self, self.beurt == deze { self.weg() }
        }
    }

    /// VoiceOver leest de balk voor. Even later en met voorrang: anders valt hij weg achter het geluid van de knop.
    private func zeg(_ tekst: String) {
        Task {
            try? await Task.sleep(nanoseconds: 350_000_000)
            var zin = AttributedString(tekst)
            zin.accessibilitySpeechAnnouncementPriority = .high
            AccessibilityNotification.Announcement(zin).post()
        }
    }
}

struct VoedingTerugBalk: View {
    @ObservedObject var terug: VoedingTerug
    @Environment(\.accessibilityReduceMotion) private var rustig
    @AccessibilityFocusState private var opKnop: Bool

    var body: some View {
        ZStack {
            if let bericht = terug.bericht {
                HStack(spacing: 12) {
                    Text(bericht.tekst).font(.tekst(16)).foregroundStyle(Color(hex: 0x161616)).fixedSize(horizontal: false, vertical: true)
                        .frame(maxWidth: .infinity, alignment: .leading).padding(.vertical, 8)
                    if bericht.kanTerug {
                        Button { Task { await terug.zetTerug() } } label: {
                            Text(t("Zet terug")).font(.tekst(16, .bold)).foregroundStyle(Color(hex: 0x5a4700)).frame(minWidth: 44, minHeight: 54).contentShape(Rectangle())
                        }
                        .buttonStyle(.plain).disabled(terug.bezig).opacity(terug.bezig ? 0.5 : 1).accessibilityFocused($opKnop)
                    }
                }
                .padding(.horizontal, 16).frame(minHeight: 54)
                .background(Color(hex: 0xececec)).clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                .shadow(color: .black.opacity(0.45), radius: 12, y: 4)
                .padding(.horizontal, 14).padding(.bottom, 8)
                .accessibilityElement(children: .contain).accessibilitySortPriority(1)
                .transition(rustig ? .opacity : .move(edge: .bottom).combined(with: .opacity))
                .id(bericht.id)
            }
        }
        .animation(.easeOut(duration: rustig ? 0.12 : 0.22), value: terug.bericht)
        .onChange(of: opKnop) { terug.vastgehouden = opKnop }
    }
}
