// Het blad na een afgeronde training (assets/features/client/workout-klaar.js): de naam van de training, hoeveel
// oefeningen, het totale volume, de lichaamsfiguur met wat er getraind is, de nieuwe records (met een korte
// confetti), dan de sets per spier, en de knop Klaar. Wie het blad sluit, gaat naar het beginscherm.
// De cijfers en de records komen van de server (GET /api/v2/log/training), zodat ze gelijk zijn aan de web-app.
import SwiftUI

struct TrainingKlaarBlad: View {
    @EnvironmentObject private var sessie: Sessie
    @Environment(\.dismiss) private var sluit
    @Environment(\.accessibilityReduceMotion) private var stil
    let rij: JSON
    let lijst: [String: Oefening]
    @State private var cijfers: TrainingCijfers?
    @State private var kaart: SpierKaart?
    @State private var lichaam = SpierKaarten.lichaam
    @State private var licht = false

    private var spieren: [TrainingSpieren.Stand] { TrainingSpieren.vanTraining(rij, lijst) }
    private var naam: String { rij["data"]["workout_name"].tekst ?? t("Training") }
    /// Tot de server antwoordt: wat de app zelf uit de bewaarde rij kan tellen.
    private var oefeningen: Int {
        if let n = cijfers?.oefeningen?.getal { return Int(n) }
        return Set(rij["data"]["sets"].lijst.compactMap { $0["exercise_id"].tekst ?? $0["exercise_name"].tekst }).count
    }
    private var volume: Double { cijfers?.volume ?? TrainingSessie.volume(rij["data"]["sets"].lijst) }

    var body: some View {
        let stand = spieren, meeste = stand.first?.sets ?? 0
        let niveaus = Dictionary(uniqueKeysWithValues: stand.map { ($0.spier, licht ? TrainingSpieren.niveau($0.sets, meeste) : 0) })
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                TrainingBladKop(label: t("Training afgerond"), titel: naam)
                if oefeningen > 0 {
                    Text(meervoud(oefeningen, "{n} oefening gedaan", "{n} oefeningen gedaan")).font(.tekst(16)).foregroundStyle(Kleur.dim).padding(.top, 4)
                }
                if volume > 0 {
                    (Text(t("Totaal volume") + " ").foregroundColor(Kleur.dim) + Text(t("{n} kg", ["n": TrainingTekst.nl(volume.rounded())])).foregroundColor(Kleur.accent).fontWeight(.semibold))
                        .font(.tekst(16)).monospacedDigit().padding(.top, 2)
                }
                if let kaart, !stand.isEmpty {
                    HStack(alignment: .center, spacing: 10) {
                        SpierKantView(kant: kaart.voor, niveaus: niveaus, label: t("Voorkant van het lichaam"))
                        SpierKantView(kant: kaart.achter, niveaus: niveaus, label: t("Achterkant van het lichaam"))
                    }
                    .frame(maxHeight: 250).frame(maxWidth: .infinity).padding(.top, 14)
                    HStack(spacing: 8) {
                        lichaamKnop("man", t("Man"))
                        lichaamKnop("vrouw", t("Vrouw"))
                    }
                    .frame(maxWidth: .infinity).padding(.top, 10)
                    .accessibilityElement(children: .contain).accessibilityLabel(t("Lichaam"))
                }
                if let records = cijfers?.records, !records.isEmpty { recordBlok(records).padding(.top, 14) }
                VStack(spacing: 0) {
                    ForEach(Array(stand.prefix(6).enumerated()), id: \.offset) { _, spier in
                        HStack(spacing: 12) {
                            Text(t(spier.label)).font(.tekst(16)).foregroundStyle(Kleur.tekst).frame(maxWidth: .infinity, alignment: .leading)
                            Balk(deel: max(0.04, spier.sets / max(meeste, 0.1))).frame(width: 76).accessibilityHidden(true)
                            Text(TrainingSpieren.setsTekst(spier.sets)).font(.tekst(15)).foregroundStyle(Kleur.dim).lineLimit(1).fixedSize().frame(minWidth: 72, alignment: .trailing)
                        }
                        .padding(.vertical, 10).accessibilityElement(children: .combine)
                        Rectangle().fill(TrainingKleur.lijn).frame(height: 1)
                    }
                }
                .padding(.top, 12)
            }
            .padding(.horizontal, 20).padding(.top, 18).padding(.bottom, 16)
        }
        // De knop Klaar staat vast onderaan het blad; de rijen schuiven eronder door.
        .safeAreaInset(edge: .bottom) {
            Button(t("Klaar")) { sluit() }.buttonStyle(HoofdKnop())
                .padding(.horizontal, 20).padding(.top, 18).padding(.bottom, 12)
                .background(LinearGradient(stops: [.init(color: Color(hex: 0x171717, alpha: 0), location: 0), .init(color: Color(hex: 0x171717), location: 0.25)], startPoint: .top, endPoint: .bottom))
        }
        .task {
            async let k = SpierKaarten.haal(lichaam)
            if let id = rij["id"].idTekst { cijfers = try? await API(sessie: sessie).get("log/training", ["id": id]) }
            kaart = await k
            // De spieren lichten op zodra het blad staat.
            if stil { licht = true } else { withAnimation(.easeOut(duration: 0.5).delay(0.28)) { licht = true } }
        }
    }

    private func lichaamKnop(_ model: String, _ label: String) -> some View {
        let actief = lichaam == model
        return Button {
            guard !actief else { return }
            Task {
                guard let nieuw = await SpierKaarten.haal(model) else { return }
                SpierKaarten.lichaam = model
                lichaam = model; kaart = nieuw
            }
        } label: {
            Text(label).font(.tekst(15)).foregroundStyle(actief ? Kleur.accent : Kleur.dim)
                .padding(.horizontal, 16).frame(minHeight: 44)
                .overlay(Capsule().stroke(actief ? Kleur.accent : Kleur.lijn, lineWidth: 1)).contentShape(Rectangle())
        }
        .buttonStyle(.plain).accessibilityAddTraits(actief ? .isSelected : [])
    }

    // --- Nieuwe records ---

    /// Een record in een gewone zin: "Zwaarste set: 87,5 kg × 8. Je vorige record was 85 kg." Bleef het gewicht gelijk,
    /// dan staan de herhalingen er twee keer: "Zwaarste set: 87,5 kg × 8. Je vorige record was 87,5 kg × 7."
    private func zin(_ r: TrainingCijfers.Record.Regel) -> String {
        let nieuw = r.waarde ?? 0, oud = r.vorige ?? 0
        func kg(_ n: Double) -> String { t("{n} kg", ["n": TrainingTekst.nl(n)]) }
        func set(_ n: Double, _ reps: Double) -> String { t("{kg} kg × {n}", ["kg": TrainingTekst.nl(n), "n": TrainingTekst.nl(reps)]) }
        switch r.soort {
        case "gewicht": return t("Zwaarste set: {nieuw}. Je vorige record was {oud}.", ["nieuw": set(r.kg ?? nieuw, r.reps ?? 0), "oud": oud == (r.kg ?? nieuw) ? r.vorige_reps.map { set(oud, $0) } ?? kg(oud) : kg(oud)])
        case "volume": return t("Meeste volume: {nieuw}. Je vorige record was {oud}.", ["nieuw": kg(nieuw.rounded()), "oud": kg(oud.rounded())])
        case "reps": return t("Meeste herhalingen: {nieuw}. Je vorige record was {oud}.", ["nieuw": TrainingTekst.nl(nieuw), "oud": TrainingTekst.nl(oud)])
        default: return t("Nieuw record: {nieuw}. Je vorige record was {oud}.", ["nieuw": kg(nieuw), "oud": kg(oud)])
        }
    }

    private func recordBlok(_ records: [TrainingCijfers.Record]) -> some View {
        let toon = Array(records.prefix(6)), meer = records.count - toon.count
        return VStack(alignment: .leading, spacing: 10) {
            Text(records.count == 1 ? t("Nieuw record") : t("{n} nieuwe records", ["n": records.count])).font(.tekst(16, .semibold)).foregroundStyle(Kleur.accent)
            ForEach(toon) { record in
                VStack(alignment: .leading, spacing: 2) {
                    Text(record.naam).font(.tekst(16, .semibold)).foregroundStyle(Kleur.tekst)
                    ForEach(Array(record.regels.enumerated()), id: \.offset) { _, regel in
                        Text(zin(regel)).font(.tekst(15)).foregroundStyle(Kleur.tekst).fixedSize(horizontal: false, vertical: true)
                    }
                }
            }
            if meer > 0 {
                Text(meervoud(meer, "en nog {n} oefening met een record", "en nog {n} oefeningen met een record")).font(.tekst(15)).foregroundStyle(Kleur.dim)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 14).padding(.vertical, 12)
        .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(Kleur.accent, lineWidth: 1))
        .overlay(alignment: .top) { if !stil { TrainingConfetti() } }
        .accessibilityElement(children: .combine)
    }
}

/// Kleine confetti: veertien stukjes springen één keer uit het midden van de bovenrand en vallen weg.
private struct TrainingConfetti: View {
    @State private var fase = 0
    private static let stukjes: [(dx: CGFloat, dy: CGFloat, draai: Double)] = [
        (-118, -34, 220), (-92, -62, -160), (-70, -30, 120), (-52, -78, -240), (-30, -48, 180), (-14, -86, -120), (0, -58, 260),
        (16, -84, -200), (32, -46, 140), (54, -76, -260), (72, -32, 200), (94, -60, -140), (120, -36, 240), (40, -22, -180),
    ]

    var body: some View {
        ZStack {
            ForEach(Array(Self.stukjes.enumerated()), id: \.offset) { i, stuk in
                RoundedRectangle(cornerRadius: i % 3 == 2 ? 3 : 1.5)
                    .fill(i % 3 == 1 ? Color(hex: 0xf4f1ea) : Kleur.accent)
                    .frame(width: 6, height: 6)
                    .rotationEffect(.degrees(fase == 0 ? 0 : stuk.draai * (fase == 1 ? 1 : 1.8)))
                    .offset(x: fase == 0 ? 0 : stuk.dx * (fase == 1 ? 1 : 1.15), y: fase == 0 ? 0 : stuk.dy + (fase == 1 ? 0 : 46))
                    .opacity(fase == 1 ? 1 : 0)
            }
        }
        .frame(width: 0, height: 0).allowsHitTesting(false).accessibilityHidden(true)
        .task {
            try? await Task.sleep(nanoseconds: 620_000_000)
            withAnimation(.easeOut(duration: 0.5)) { fase = 1 }
            try? await Task.sleep(nanoseconds: 560_000_000)
            withAnimation(.easeIn(duration: 0.7)) { fase = 2 }
        }
    }
}
