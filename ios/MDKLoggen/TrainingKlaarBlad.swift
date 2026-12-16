// Het blad na een afgeronde workout (assets/features/client/workout-klaar.js): de naam van de workout, hoeveel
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
    private var naam: String { rij["data"]["workout_name"].tekst ?? "Workout" }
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
                TrainingBladKop(label: "Workout afgerond", titel: naam)
                if oefeningen > 0 {
                    Text(oefeningen == 1 ? "1 oefening gedaan" : "\(oefeningen) oefeningen gedaan").font(.tekst(13.5)).foregroundStyle(Kleur.dim).padding(.top, 6)
                }
                if volume > 0 {
                    (Text("Totaal volume ").foregroundColor(Kleur.dim) + Text("\(TrainingTekst.nl(volume.rounded())) kg").foregroundColor(Kleur.accent).fontWeight(.semibold))
                        .font(.tekst(13.5)).monospacedDigit().padding(.top, 4)
                }
                if let kaart, !stand.isEmpty {
                    HStack(alignment: .center, spacing: 10) {
                        SpierKantView(kant: kaart.voor, niveaus: niveaus, label: "Voorkant van het lichaam")
                        SpierKantView(kant: kaart.achter, niveaus: niveaus, label: "Achterkant van het lichaam")
                    }
                    .frame(maxHeight: 250).frame(maxWidth: .infinity).padding(.top, 14)
                    HStack(spacing: 8) {
                        lichaamKnop("man", "Man")
                        lichaamKnop("vrouw", "Vrouw")
                    }
                    .frame(maxWidth: .infinity).padding(.top, 10)
                    .accessibilityElement(children: .contain).accessibilityLabel("Lichaam")
                }
                if let records = cijfers?.records, !records.isEmpty { recordBlok(records).padding(.top, 14) }
                VStack(spacing: 0) {
                    ForEach(Array(stand.prefix(6).enumerated()), id: \.offset) { _, spier in
                        HStack(spacing: 12) {
                            Text(spier.label).font(.tekst(14.5)).foregroundStyle(Kleur.tekst).frame(maxWidth: .infinity, alignment: .leading)
                            Balk(deel: max(0.04, spier.sets / max(meeste, 0.1))).frame(width: 76).accessibilityHidden(true)
                            Text(TrainingSpieren.setsTekst(spier.sets)).font(.tekst(12)).foregroundStyle(Kleur.dim).frame(width: 72, alignment: .trailing)
                        }
                        .padding(.vertical, 9)
                        Rectangle().fill(Kleur.lijn).frame(height: 1)
                    }
                }
                .padding(.top, 12)
            }
            .padding(.horizontal, 20).padding(.top, 18).padding(.bottom, 16)
        }
        // De knop Klaar staat vast onderaan het blad; de rijen schuiven eronder door.
        .safeAreaInset(edge: .bottom) {
            Button { sluit() } label: { Text("KLAAR") }.buttonStyle(HoofdKnop())
                .padding(.horizontal, 20).padding(.top, 18).padding(.bottom, 12)
                .background(LinearGradient(stops: [.init(color: Kleur.kaart.opacity(0), location: 0), .init(color: Kleur.kaart, location: 0.25)], startPoint: .top, endPoint: .bottom))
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
            Text(label).font(.tekst(13)).foregroundStyle(actief ? Kleur.accent : Kleur.dim)
                .padding(.horizontal, 14).frame(minHeight: 44)
                .overlay(Capsule().stroke(actief ? Kleur.accent : Kleur.lijn, lineWidth: 1)).contentShape(Rectangle())
        }
        .buttonStyle(.plain).accessibilityAddTraits(actief ? .isSelected : [])
    }

    // --- Nieuwe records ---

    private static let recordLabel = ["gewicht": "Gewicht", "volume": "Volume", "reps": "Herhalingen"]

    private func recordTekst(_ r: TrainingCijfers.Record.Regel) -> String {
        switch r.soort {
        case "gewicht":
            let kg = r.kg ?? r.waarde ?? 0, reps = TrainingTekst.js(r.reps ?? 0)
            return kg > 0 ? "\(TrainingTekst.nl(kg)) kg × \(reps)" : "\(reps) herhalingen"
        case "volume": return "\(TrainingTekst.nl((r.waarde ?? 0).rounded())) kg"
        case "e1rm": return "\(TrainingTekst.nl(r.waarde ?? 0)) kg"
        default: return "\(TrainingTekst.js(r.waarde ?? 0)) herhalingen"
        }
    }
    private func was(_ r: TrainingCijfers.Record.Regel) -> String {
        let vorige = r.vorige ?? 0
        if r.soort == "reps" { return TrainingTekst.js(vorige) }
        return "\(TrainingTekst.nl(r.soort == "volume" ? vorige.rounded() : vorige)) kg"
    }

    private func recordBlok(_ records: [TrainingCijfers.Record]) -> some View {
        let toon = Array(records.prefix(6)), meer = records.count - toon.count
        return VStack(alignment: .leading, spacing: 8) {
            Text((records.count == 1 ? "Nieuw record" : "\(records.count) nieuwe records").uppercased()).font(.tekst(10)).tracking(2).foregroundStyle(Kleur.accent)
            ForEach(toon) { record in
                VStack(alignment: .leading, spacing: 2) {
                    Text(record.naam).font(.tekst(14.5, .semibold)).foregroundStyle(Kleur.tekst)
                    ForEach(Array(record.regels.enumerated()), id: \.offset) { _, regel in
                        (Text((Self.recordLabel[regel.soort] ?? regel.soort) + "  ").foregroundColor(Kleur.dim).fontWeight(.medium)
                         + Text(recordTekst(regel)).foregroundColor(Kleur.tekst)
                         + Text("  was \(was(regel))").font(.tekst(12.5)).foregroundColor(Kleur.dim))
                            .font(.tekst(14.5))
                    }
                }
            }
            if meer > 0 {
                Text(meer == 1 ? "en nog 1 oefening met een record" : "en nog \(meer) oefeningen met een record").font(.tekst(13)).foregroundStyle(Kleur.dim)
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
