// Het tabblad Training, zoals in de web-app:
//   - `WorkoutsScherm`: "Mijn programma's" (app/programma.html): een kaart per programma en, voor een Kompas-lid,
//     het blok "Mijn workout-data";
//   - `TrainingProgrammaScherm`: één programma met zijn workouts (app/programma.html?id=...);
//   - `TrainingScherm`: de workout van vandaag (app/workout.html). Een oefening openen toont het blad om sets te
//     loggen (TrainingOefenBlad.swift); wat je invult blijft op het toestel staan tot je afrondt.
import SwiftUI

struct WorkoutsScherm: View {
    @EnvironmentObject private var sessie: Sessie
    @EnvironmentObject private var navigatie: Navigatie
    @StateObject private var model = WorkoutsModel()

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 10) {
                AansluitenStand(standVan: model.standVan)
                TrainingKop(titel: "Mijn programma’s", terug: "Portal") { navigatie.ga(.vandaag) }
                FoutRegel(tekst: model.fout)
                if !model.geladen {
                    Text("Programma's laden…").font(.tekst(14)).foregroundStyle(Kleur.dim).padding(.top, 16)
                } else {
                    ForEach(model.programmas) { programma in
                        NavigationLink(value: programma) { ProgrammaKaart(programma: programma) }.buttonStyle(.plain)
                    }
                    if model.programmas.isEmpty && model.fout == nil {
                        Text("Je coach zet je programma hier klaar.").font(.tekst(14.5)).foregroundStyle(Kleur.dim)
                            .multilineTextAlignment(.center).frame(maxWidth: .infinity).padding(.vertical, 28).padding(.horizontal, 16)
                    }
                    if model.kompas { TrainingDataPaneel().padding(.top, 18) }
                }
            }
            .padding(.horizontal, 16).padding(.top, 8).padding(.bottom, 32)
        }
        .refreshable { await model.laad(sessie) }
        .pagina()
        .task { await model.laad(sessie) }
        .navigationDestination(for: Programma.self) { TrainingProgrammaScherm(programma: $0) }
        .navigationDestination(for: Workout.self) { TrainingScherm(workout: $0) }
    }
}

private struct ProgrammaKaart: View {
    let programma: Programma
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("\(programma.workouts.count) workouts".uppercased()).font(.tekst(10.5, .bold)).tracking(2.1).foregroundStyle(Kleur.accent)
            Text(programma.naam).font(.kop(32)).foregroundStyle(Kleur.tekst).multilineTextAlignment(.leading)
        }
        .frame(maxWidth: .infinity, alignment: .leading).padding(20)
        .background(Kleur.kaart).clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 18, style: .continuous).stroke(Kleur.accent, lineWidth: 1))
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine).accessibilityAddTraits(.isButton)
    }
}

/// Eén programma: "Kies de workout die je vandaag wilt doen."
struct TrainingProgrammaScherm: View {
    @Environment(\.dismiss) private var terug
    let programma: Programma

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 8) {
                TrainingKop(titel: programma.naam, terug: "Mijn programma’s") { terug() }
                Text("Kies de workout die je vandaag wilt doen.").font(.tekst(14)).foregroundStyle(Kleur.dim).padding(.top, 8)
                TrainingLabel(tekst: "Alle workouts · altijd beschikbaar").padding(.top, 16).padding(.bottom, 2)
                ForEach(programma.workouts) { workout in
                    NavigationLink(value: workout) { rij(workout) }.buttonStyle(.plain)
                }
            }
            .padding(.horizontal, 16).padding(.top, 8).padding(.bottom, 32)
        }
        .pagina()
    }

    private func rij(_ workout: Workout) -> some View {
        HStack(spacing: 12) {
            TrainingIcoon(teken: "🏋️")
            VStack(alignment: .leading, spacing: 2) {
                Text(workout.naam).font(.tekst(15.5, .medium)).foregroundStyle(Kleur.tekst).multilineTextAlignment(.leading)
                if let focus = workout.focus, !focus.isEmpty { Text(focus).font(.tekst(12.5)).foregroundStyle(Kleur.dim).multilineTextAlignment(.leading) }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            VStack(alignment: .trailing, spacing: 2) {
                Text("\(workout.oefeningen.count) oef.")
                if let min = workout.minuten, min > 0 { Text("\(TrainingTekst.js(min)) min") }
            }
            .font(.tekst(11.5)).foregroundStyle(Kleur.dim)
        }
        .trainingRijKaart().contentShape(Rectangle())
        .accessibilityElement(children: .combine).accessibilityAddTraits(.isButton)
    }
}

/// Welke oefening het blad toont.
struct TrainingSlotKeuze: Identifiable { let id: String }
/// De bewaarde training voor het blad na het afronden.
struct TrainingKlaarKeuze: Identifiable { let id: String; let rij: JSON }

struct TrainingScherm: View {
    @EnvironmentObject private var sessie: Sessie
    @EnvironmentObject private var navigatie: Navigatie
    @Environment(\.dismiss) private var terug
    @StateObject private var model: TrainingModel
    @State private var open: TrainingSlotKeuze?
    @State private var kiesExtra = false
    @State private var naKiezen: String?
    @State private var klaar: TrainingKlaarKeuze?

    init(workout: Workout) { _model = StateObject(wrappedValue: TrainingModel(workout: workout)) }

    private var ondertitel: String {
        TrainingTekst.dagVoluit() + ((model.workout.focus ?? "").isEmpty ? "" : " · \(model.workout.focus!)")
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 8) {
                AansluitenStand(standVan: model.standVan)
                TrainingKop(titel: model.workout.naam, terug: "Mijn schema") { terug() }
                Text(ondertitel).font(.tekst(13)).foregroundStyle(Kleur.dim).padding(.top, 6)
                if !model.geladen {
                    Text("Workout laden…").font(.tekst(14)).foregroundStyle(Kleur.dim).padding(.top, 16)
                } else {
                    samenvatting.padding(.top, 10)
                    TrainingLabel(tekst: "Oefeningen").padding(.top, 16).padding(.bottom, 2)
                    ForEach(Array(model.slots.enumerated()), id: \.element.id) { _, slot in
                        Button { open = TrainingSlotKeuze(id: slot.sleutel) } label: { OefeningRij(model: model, slot: slot) }
                            .buttonStyle(.plain)
                            .accessibilityLabel("\(slot.naam) loggen, \(model.ingevuld(slot)) van \(slot.sets) sets voltooid")
                    }
                    // Een oefening uit de oefenlijst erbij, tijdens of op het einde van de workout. Na het opslaan niet meer.
                    if !model.afgerond { TrainingStippelKnop(tekst: "+ Oefening toevoegen") { kiesExtra = true }.padding(.top, 6) }
                }
            }
            .padding(.horizontal, 16).padding(.top, 8).padding(.bottom, 24)
        }
        .safeAreaInset(edge: .bottom) { if model.geladen { afrondBalk } }
        .pagina()
        .task { await model.laad(sessie) }
        // De wachtrij verstuurde een training: "vorige keer" en de stand van deze training bijwerken.
        .naVersturen(["workout_logs"]) { await model.herlaadHistorie(sessie) }
        .sheet(item: $open) { keuze in
            TrainingOefenBlad(model: model, sleutel: keuze.id).trainingBlad()
        }
        .sheet(isPresented: $kiesExtra, onDismiss: {
            // De gekozen oefening komt onderaan de workout; het blad om sets te loggen gaat meteen open.
            if let sleutel = naKiezen { naKiezen = nil; open = TrainingSlotKeuze(id: sleutel) }
        }) {
            TrainingOefeningKiezer(lijst: model.kiesbaar, huidig: nil) { naKiezen = model.voegOefeningToe($0) }.trainingBlad()
        }
        .sheet(item: $klaar, onDismiss: naarBeginscherm) { keuze in
            TrainingKlaarBlad(rij: keuze.rij, lijst: model.lijst).trainingBlad()
        }
    }

    /// Wie het blad na de workout sluit, gaat naar het beginscherm (zoals in de web-app).
    private func naarBeginscherm() {
        navigatie.paden[.training] = NavigationPath()
        navigatie.ga(.vandaag)
    }

    private var samenvatting: some View {
        HStack(spacing: 8) {
            pil("Oefeningen", "\(model.slots.count)")
            pil("Sets totaal", "\(model.totaalSets)")
            pil("Tijd", model.workout.minuten.flatMap { $0 > 0 ? "~\(TrainingTekst.js($0))m" : nil } ?? "–")
            pil("RPE", (model.workout.rpe ?? "").isEmpty ? "—" : model.workout.rpe!, accent: true)
        }
    }

    private func pil(_ label: String, _ waarde: String, accent: Bool = false) -> some View {
        VStack(spacing: 4) {
            Text(label.uppercased()).font(.tekst(8.8)).tracking(1.6).foregroundStyle(Kleur.dim).lineLimit(1).minimumScaleFactor(0.7)
            Text(waarde).font(.kop(21)).foregroundStyle(accent ? Kleur.accent : Kleur.tekst).lineLimit(1).minimumScaleFactor(0.6)
        }
        .frame(maxWidth: .infinity).padding(.vertical, 10).padding(.horizontal, 4)
        .background(Kleur.kaart).clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).stroke(TrainingKleur.rand, lineWidth: 1))
        .accessibilityElement(children: .combine)
    }

    private var knopTekst: String {
        let n = model.aantalSets
        if model.bezig { return "Bezig…" }
        if model.afgerond { return model.heeftWijzigingen ? "Wijzigingen bewaren (\(n) sets)" : "Workout opgeslagen" }
        if model.allesVoltooid { return "Workout afronden (\(n) sets)" }
        return n > 0 ? "Afronden met \(n) sets (niet alles voltooid)" : "Log eerst minstens 1 set"
    }
    private var knopUit: Bool { model.bezig || model.aantalSets == 0 || (model.afgerond && !model.heeftWijzigingen) }

    private var afrondBalk: some View {
        VStack(spacing: 10) {
            if let fout = model.fout { melding(fout, Kleur.fout).accessibilityLabel("Fout: \(fout)") }
            else if let ok = model.melding { melding(ok, TrainingKleur.klaar) }
            Button {
                Task {
                    if case .nieuw(let rij)? = await model.rondAf(sessie) { klaar = TrainingKlaarKeuze(id: rij["id"].idTekst ?? UUID().uuidString, rij: rij) }
                }
            } label: { Text(knopTekst.uppercased()).lineLimit(1).minimumScaleFactor(0.55).padding(.horizontal, 10) }
                .buttonStyle(HoofdKnop()).disabled(knopUit).opacity(knopUit ? 0.5 : 1)
            if model.afgerond && !model.heeftWijzigingen && !model.bezig {
                Button("Nog een sessie registreren") { model.nieuweSessie() }.buttonStyle(TrainingStilleKnop())
            }
        }
        .padding(.horizontal, 16).padding(.top, 14).padding(.bottom, 10)
        .background(LinearGradient(stops: [.init(color: Kleur.bg.opacity(0), location: 0), .init(color: Kleur.bg, location: 0.3)], startPoint: .top, endPoint: .bottom))
    }

    private func melding(_ tekst: String, _ kleur: Color) -> some View {
        Text(tekst).font(.tekst(14)).foregroundStyle(kleur).frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, 12).padding(.vertical, 9)
            .background(Kleur.kaart).clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 8, style: .continuous).stroke(kleur.opacity(0.5), lineWidth: 1))
    }
}

/// De kaart van één oefening op de workoutpagina: teken, naam, doel en hoeveel sets er al staan.
private struct OefeningRij: View {
    @ObservedObject var model: TrainingModel
    let slot: Slot

    private var klaar: Bool { model.klaar(slot) }
    private var bij: String {
        [slot.rpeDoel.map { "RPE \(TrainingTekst.js($0))" }, (slot.uitleg ?? "").isEmpty ? nil : "Coachinstructie beschikbaar"].compactMap { $0 }.joined(separator: " · ")
    }

    var body: some View {
        HStack(spacing: 12) {
            TrainingIcoon(teken: TrainingTekst.emoji(slot.oefening.spiergroep))
            VStack(alignment: .leading, spacing: 2) {
                HStack(spacing: 6) {
                    Text(slot.naam).font(.tekst(15.5, .medium)).foregroundStyle(Kleur.tekst).lineLimit(1)
                    if slot.gewisseld { tag("gewisseld") }
                    if slot.extra { tag("extra") }
                }
                if !slot.extra {
                    (Text(TrainingTekst.doel(slot)).font(.tekst(11.5, .semibold)).foregroundColor(Kleur.accent)
                     + Text(slot.kgDoel.map { " @ \(TrainingTekst.js($0)) kg doel" } ?? "").font(.tekst(11.5)).foregroundColor(Kleur.dim))
                        .lineLimit(1)
                }
                if !bij.isEmpty { Text(bij).font(.tekst(11.5)).foregroundStyle(Kleur.dim).padding(.top, 3) }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            Text(model.voortgang(slot)).font(.tekst(11.5)).tracking(1.1).foregroundStyle(klaar ? TrainingKleur.klaar : TrainingKleur.dimmer)
        }
        .trainingRijKaart(rand: klaar ? TrainingKleur.klaar : TrainingKleur.rand)
        .opacity(klaar ? 0.75 : 1).contentShape(Rectangle())
    }

    private func tag(_ tekst: String) -> some View {
        Text(tekst.uppercased()).font(.tekst(8.8)).tracking(1.3).foregroundStyle(Kleur.accent).fixedSize()
    }
}
