// De bouwer van een Kompas-schema (editorView van kompas.js) en de oefenbibliotheek (openLibrary).
// Naam van het schema; per workout de naam en de focus; per oefening sets, reps, RPE en kg. De volgorde van de
// oefeningen wijzigt met ↑ en ↓. De uitvoeringstip van een oefening (notes) staat eronder, zoals in de web-app.
import SwiftUI

struct KompasBouwer: View {
    @EnvironmentObject private var sessie: Sessie
    @ObservedObject var model: KompasModel
    @Binding var concept: KompasConcept
    @State private var annuleren = false
    @State private var teVerwijderen: KompasConcept.Workout?
    @State private var bibliotheekVoor: KompasConcept.Workout?

    private var kop: String {
        if model.gekozen != nil { return "Versie \(model.versieNummer) voorbereiden" }
        return concept.data["proposal"].tekst == "ai" ? "Voorstel van Kompas" : "Nieuw schema"
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .center, spacing: 12) {
                VStack(alignment: .leading, spacing: 6) {
                    Eyebrow(tekst: kop)
                    let naam = concept.data["program_name"].tekst ?? ""
                    Text(naam.isEmpty ? "Jouw schema" : naam).font(.tekst(17, .bold)).foregroundStyle(Kleur.tekst).accessibilityAddTraits(.isHeader)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                Button("Annuleren") { annuleren = true }.buttonStyle(KompasKnop(stil: true, klein: true))
            }
            .padding(.top, 28).padding(.bottom, 8)
            if let intake = KompasRegels.Intake(model.intake) {
                Text(KompasRegels.intakeTekst(intake)).font(.tekst(14)).foregroundStyle(Kleur.dim).padding(.bottom, 4)
            }
            KompasLabel(tekst: "Naam") {
                TextField("", text: veld($concept.data, "program_name", max: 120)).kompasVeld().accessibilityLabel("Naam")
            }
            .padding(.top, 8)

            ForEach($concept.workouts) { $w in workout($w) }

            KompasRij { Button("Workout toevoegen") { model.voegWorkoutToe() }.buttonStyle(KompasKnop(stil: true, klein: true)) }

            VStack(alignment: .leading, spacing: 8) {
                Button(model.gekozen != nil ? "Nieuwe versie opslaan" : "Schema opslaan") { Task { await model.bewaar(sessie) } }.buttonStyle(KompasKnop())
                KompasStatus(status: model.bewaarStatus)
            }
            .padding(.top, 24).padding(.bottom, 8)
        }
        .disabled(model.bezig)
        .alert("Wijzigingen aan dit schema niet opslaan?", isPresented: $annuleren) {
            Button("Annuleren", role: .cancel) {}
            Button("OK", role: .destructive) { model.annuleer() }
        }
        .alert("Workout “\(teVerwijderen?.data["workout_name"].tekst ?? "")” verwijderen?", isPresented: Binding(get: { teVerwijderen != nil }, set: { if !$0 { teVerwijderen = nil } })) {
            Button("Annuleren", role: .cancel) { teVerwijderen = nil }
            Button("OK", role: .destructive) { if let w = teVerwijderen { model.verwijderWorkout(w.id) }; teVerwijderen = nil }
        }
        .sheet(item: $bibliotheekVoor) { w in
            KompasBibliotheek(lijst: model.catalogus, workoutNaam: w.data["workout_name"].tekst ?? "") { model.voegToe($0, aan: w.id) }
                .presentationDetents([.large]).presentationBackground(Kleur.kaart)
        }
    }

    private func workout(_ w: Binding<KompasConcept.Workout>) -> some View {
        let nummer = (concept.workouts.firstIndex { $0.id == w.wrappedValue.id } ?? 0) + 1
        let enige = concept.workouts.count == 1
        return VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 12) {
                Text("Workout \(nummer)").font(.tekst(15, .bold)).foregroundStyle(Kleur.tekst).accessibilityAddTraits(.isHeader)
                Spacer()
                Button("Verwijderen") { teVerwijderen = w.wrappedValue }.buttonStyle(KompasKleineKnop()).disabled(enige)
                    .accessibilityLabel("Workout \(nummer) verwijderen")
            }
            KompasLabel(tekst: "Naam workout") {
                TextField("", text: veld(w.data, "workout_name", max: 120)).kompasVeld().accessibilityLabel("Naam workout")
            }
            KompasLabel(tekst: "Focus (optioneel)") {
                TextField("", text: veld(w.data, "workout_focus", max: 1000)).kompasVeld().accessibilityLabel("Focus (optioneel)")
            }
            if w.wrappedValue.oefeningen.isEmpty {
                Text("Nog geen oefeningen in deze workout.").font(.tekst(14)).foregroundStyle(Kleur.dim)
            }
            ForEach(w.oefeningen) { $x in oefening($x, in: w.wrappedValue) }
            KompasRij {
                Button("Oefening toevoegen") { bibliotheekVoor = w.wrappedValue }.buttonStyle(KompasKnop(stil: true, klein: true))
            }
            .padding(.top, 4)
        }
        .padding(16)
        .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(Color(hex: 0x292827), lineWidth: 1))
        .padding(.vertical, 16)
        .id(w.wrappedValue.id)
    }

    private func oefening(_ x: Binding<KompasConcept.Oefening>, in w: KompasConcept.Workout) -> some View {
        let xi = w.oefeningen.firstIndex { $0.id == x.wrappedValue.id } ?? 0
        let data = x.wrappedValue.data
        let naam = data["exercise_name"].tekst.flatMap { $0.isEmpty ? nil : $0 } ?? data["exercise_id"].tekst ?? ""
        let notitie = data["notes"].tekst ?? ""
        return VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 8) {
                Text("\(xi + 1)").font(.tekst(12)).foregroundStyle(Kleur.dim)
                Text(naam).font(.tekst(14, .bold)).foregroundStyle(Kleur.tekst).fixedSize(horizontal: false, vertical: true)
            }
            KompasRij(afstand: 7) {
                Button("↑") { model.verplaats(x.wrappedValue.id, in: w.id, -1) }.buttonStyle(KompasKleineKnop()).disabled(xi == 0)
                    .accessibilityLabel("Oefening \(xi + 1) omhoog")
                Button("↓") { model.verplaats(x.wrappedValue.id, in: w.id, 1) }.buttonStyle(KompasKleineKnop()).disabled(xi == w.oefeningen.count - 1)
                    .accessibilityLabel("Oefening \(xi + 1) omlaag")
                Button("Verwijderen") { model.verwijder(x.wrappedValue.id, uit: w.id) }.buttonStyle(KompasKleineKnop())
                    .accessibilityLabel("Oefening \(data["exercise_name"].tekst ?? "") verwijderen")
            }
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 8), count: 3), alignment: .leading, spacing: 8) {
                getalVeld("Sets", x.data, "sets", toetsen: .numberPad)
                KompasLabel(tekst: "Reps", maat: 11) {
                    TextField("", text: veld(x.data, "reps_target", max: 40)).kompasVeld(midden: true).accessibilityLabel("Reps")
                }
                getalVeld("RPE", x.data, "rpe_target", toetsen: .decimalPad)
                getalVeld("Kg", x.data, "weight_target_kg", toetsen: .decimalPad)
            }
            if !notitie.isEmpty {
                Text(notitie).font(.tekst(12)).lineSpacing(4).foregroundStyle(Kleur.dim).fixedSize(horizontal: false, vertical: true)
            }
        }
        .padding(14)
        .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(Color(hex: 0x292827), lineWidth: 1))
    }

    private func getalVeld(_ label: String, _ data: Binding<JSON>, _ sleutel: String, toetsen: UIKeyboardType) -> some View {
        KompasLabel(tekst: label, maat: 11) {
            TextField("", text: veld(data, sleutel, max: nil)).keyboardType(toetsen).kompasVeld(midden: true).accessibilityLabel(label)
        }
    }

    /// Een veld dat rechtstreeks in de JSON van het schema schrijft. Wat de klant typt, gaat als tekst mee, net zoals de
    /// web-app de waarde van het invoerveld overneemt; de controle bij het opslaan maakt er een getal van.
    private func veld(_ data: Binding<JSON>, _ sleutel: String, max: Int?) -> Binding<String> {
        Binding(
            get: {
                switch data.wrappedValue[sleutel] {
                case .tekst(let s): return s
                case .getal(let d): return KompasRegels.js(d).replacingOccurrences(of: ".", with: ",")
                default: return ""
                }
            },
            set: { nieuw in data.wrappedValue[sleutel] = .tekst(max.map { String(nieuw.prefix($0)) } ?? nieuw) }
        )
    }
}

/// De kleine knop in de bouwer (.builder-inline-actions button): rand, grijze tekst, minstens 44 × 44.
struct KompasKleineKnop: ButtonStyle {
    @Environment(\.isEnabled) private var aan
    func makeBody(configuration: Configuration) -> some View {
        configuration.label.font(.tekst(12)).foregroundStyle(configuration.isPressed ? Kleur.accent : Kleur.dim)
            .padding(8).frame(minWidth: 44, minHeight: 44)
            .overlay(RoundedRectangle(cornerRadius: 7, style: .continuous).stroke(configuration.isPressed ? Kleur.accent : Color(hex: 0x292827), lineWidth: 1))
            .contentShape(Rectangle())
            .opacity(aan ? 1 : 0.25)
    }
}

/// De oefenbibliotheek: zoeken, filteren op spiergroep en materiaal, de eerste 40 treffers. Een tik voegt de oefening toe
/// met 3 × 8–12 (cardio: 1 × 20 min). Zoeken volgt dezelfde regels als de web-app (TrainingZoek, oefening-zoek.js).
struct KompasBibliotheek: View {
    @Environment(\.dismiss) private var sluit
    let lijst: [Oefening]
    let workoutNaam: String
    let kies: (Oefening) -> Void
    @State private var vraag = ""
    @State private var spier = ""
    @State private var materiaal = ""
    @State private var treffers: [Oefening] = []
    @State private var aantal = 0

    private var spieren: [String] { Array(Set(lijst.compactMap(\.spiergroep).filter { !$0.isEmpty })).sorted() }
    private var materialen: [String] { Array(Set(lijst.compactMap(\.equipment).filter { !$0.isEmpty })).sorted() }

    private func zoek() {
        let gefilterd = lijst.filter { (spier.isEmpty || $0.spiergroep == spier) && (materiaal.isEmpty || $0.equipment == materiaal) }
        let uit = TrainingZoek.zoek(gefilterd, vraag)
        aantal = uit.count
        treffers = Array(uit.prefix(40))
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            VStack(alignment: .leading, spacing: 12) {
                HStack(alignment: .top, spacing: 20) {
                    VStack(alignment: .leading, spacing: 8) {
                        Eyebrow(tekst: "Oefenbibliotheek")
                        Text("Oefening toevoegen").font(.tekst(22, .bold)).foregroundStyle(Kleur.tekst).accessibilityAddTraits(.isHeader)
                    }
                    Spacer()
                    Button { sluit() } label: {
                        Image(systemName: "xmark").font(.system(size: 15, weight: .semibold)).foregroundStyle(Kleur.tekst).frame(width: 44, height: 44)
                            .overlay(Circle().stroke(Kleur.lijn, lineWidth: 1))
                    }
                    .buttonStyle(.plain).accessibilityLabel("Bibliotheek sluiten")
                }
                Text("Voor \(workoutNaam).").font(.tekst(12)).foregroundStyle(Kleur.dim)
                KompasLabel(tekst: "Zoek", maat: 12) {
                    TextField("", text: $vraag, prompt: Text("Naam, spier of materiaal").foregroundColor(Kleur.dim.opacity(0.7)))
                        .autocorrectionDisabled().textInputAutocapitalization(.never).submitLabel(.search).kompasVeld()
                        .accessibilityLabel("Zoek")
                }
                HStack(spacing: 12) {
                    filter("Spiergroep", $spier, spieren)
                    filter("Materiaal", $materiaal, materialen)
                }
                Text("\(aantal) \(aantal == 1 ? "oefening" : "oefeningen")").font(.tekst(12)).foregroundStyle(Kleur.dim)
            }
            .padding(.horizontal, 20).padding(.top, 20)
            ScrollView {
                LazyVStack(spacing: 8) {
                    if treffers.isEmpty {
                        Text("Geen passende oefeningen.").font(.tekst(13)).foregroundStyle(Kleur.dim).frame(maxWidth: .infinity, alignment: .leading).padding(.vertical, 28)
                    }
                    ForEach(treffers) { o in
                        Button { kies(o); sluit() } label: {
                            HStack(spacing: 15) {
                                VStack(alignment: .leading, spacing: 5) {
                                    Text(o.name_nl).font(.tekst(13, .bold)).foregroundStyle(Kleur.tekst).multilineTextAlignment(.leading)
                                    Text([o.spiergroep, o.equipment].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · ")).font(.tekst(11)).foregroundStyle(Kleur.dim)
                                }
                                Spacer(minLength: 0)
                                Text("+").font(.tekst(20)).foregroundStyle(Kleur.accent).accessibilityHidden(true)
                            }
                            .padding(.horizontal, 15).padding(.vertical, 13).frame(maxWidth: .infinity, minHeight: 76)
                            .background(Kleur.bg).clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                            .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).stroke(Color(hex: 0x292827), lineWidth: 1))
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain).accessibilityLabel("\(o.name_nl) toevoegen")
                    }
                }
                .padding(.horizontal, 20).padding(.top, 12).padding(.bottom, 24)
            }
            .scrollDismissesKeyboard(.interactively)
        }
        .onAppear { zoek() }
        .onChange(of: vraag) { _, _ in zoek() }
        .onChange(of: spier) { _, _ in zoek() }
        .onChange(of: materiaal) { _, _ in zoek() }
    }

    private func filter(_ label: String, _ keuze: Binding<String>, _ opties: [String]) -> some View {
        KompasLabel(tekst: label, maat: 12) {
            Menu {
                Picker(label, selection: keuze) {
                    Text("Alle").tag("")
                    ForEach(opties, id: \.self) { Text($0).tag($0) }
                }
            } label: {
                HStack {
                    Text(keuze.wrappedValue.isEmpty ? "Alle" : keuze.wrappedValue).lineLimit(1)
                    Spacer(minLength: 4)
                    Image(systemName: "chevron.up.chevron.down").font(.system(size: 12, weight: .semibold)).foregroundStyle(Kleur.dim)
                }
                .frame(maxWidth: .infinity).kompasVeld()
            }
            .accessibilityLabel("\(label): \(keuze.wrappedValue.isEmpty ? "Alle" : keuze.wrappedValue)")
        }
    }
}
