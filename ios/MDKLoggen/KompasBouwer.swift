// De bouwer van een schema (editorView van kompas.js) en de oefeningen om uit te kiezen (openLibrary).
// Naam van het schema; per training de naam en de focus; per oefening het beeldje, sets, herhalingen, kg en hoe zwaar.
// De volgorde van de oefeningen wijzigt met de pijltjes. De uitvoeringstip van een oefening (notes) staat eronder.
// Rusttijd staat er niet (nr. 17): `rest_seconds` zit in de gegevens van de oefening en gaat ongewijzigd mee.
import SwiftUI

struct KompasBouwer: View {
    @EnvironmentObject private var sessie: Sessie
    @Environment(\.dynamicTypeSize) private var letters
    @ObservedObject var model: KompasModel
    @Binding var concept: KompasConcept
    @State private var teVerwijderen: KompasConcept.Workout?
    @State private var bibliotheekVoor: KompasConcept.Workout?

    private var kop: String {
        if model.gekozen != nil { return t("Versie {n} voorbereiden", ["n": model.versieNummer]) }
        return concept.data["proposal"].tekst == "ai" ? t("Voorstel van Kompas") : t("Nieuw schema")
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            VStack(alignment: .leading, spacing: 4) {
                Eyebrow(tekst: kop)
                let naam = concept.data["program_name"].tekst ?? ""
                Text(naam.isEmpty ? t("Jouw schema") : naam).font(.tekst(18, .bold)).foregroundStyle(Kleur.tekst).accessibilityAddTraits(.isHeader)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.top, 20).padding(.bottom, 8)
            if let intake = KompasRegels.Intake(model.intake) {
                Text(KompasRegels.intakeTekst(intake)).font(.tekst(15)).foregroundStyle(Kleur.dim).fixedSize(horizontal: false, vertical: true).padding(.bottom, 4)
            }
            KompasLabel(tekst: t("Naam")) {
                TextField("", text: veld($concept.data, "program_name", max: 120)).kompasVeld().accessibilityLabel(t("Naam van je schema"))
            }
            .padding(.top, 8)

            ForEach($concept.workouts) { $w in training($w) }

            KompasRij { Button(t("Training toevoegen")) { model.voegWorkoutToe() }.buttonStyle(KompasKnop(stil: true, klein: true)) }

            VStack(alignment: .leading, spacing: 10) {
                Button(model.gekozen != nil ? t("Nieuwe versie bewaren") : t("Schema bewaren")) { Task { await model.bewaar(sessie) } }.buttonStyle(KompasKnop())
                KompasStatus(status: model.bewaarStatus)
            }
            .padding(.top, 24).padding(.bottom, 8)
            .id(KompasModel.bewaarPlek)
        }
        .disabled(model.bezig)
        .alert(t("Training “{naam}” verwijderen?", ["naam": teVerwijderen?.data["workout_name"].tekst ?? ""]), isPresented: Binding(get: { teVerwijderen != nil }, set: { if !$0 { teVerwijderen = nil } })) {
            Button(t("Annuleren"), role: .cancel) { teVerwijderen = nil }
            Button(t("Verwijderen"), role: .destructive) { if let w = teVerwijderen { model.verwijderWorkout(w.id) }; teVerwijderen = nil }
        }
        .sheet(item: $bibliotheekVoor) { w in
            KompasBibliotheek(lijst: model.catalogus, trainingNaam: w.data["workout_name"].tekst ?? "") { model.voegToe($0, aan: w.id) }
                .presentationDetents([.large]).presentationDragIndicator(.visible).presentationBackground(Kleur.kaart)
        }
    }

    private func training(_ w: Binding<KompasConcept.Workout>) -> some View {
        let nummer = (concept.workouts.firstIndex { $0.id == w.wrappedValue.id } ?? 0) + 1
        let enige = concept.workouts.count == 1
        return VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 12) {
                Text(t("Training {n}", ["n": nummer])).font(.tekst(17, .bold)).foregroundStyle(Kleur.tekst).accessibilityAddTraits(.isHeader)
                Spacer()
                if !enige {
                    Button(t("Verwijderen")) { teVerwijderen = w.wrappedValue }.buttonStyle(KompasKleineKnop())
                        .accessibilityLabel(t("Training {n} verwijderen", ["n": nummer]))
                }
            }
            KompasLabel(tekst: t("Naam training")) {
                TextField("", text: veld(w.data, "workout_name", max: 120)).kompasVeld().accessibilityLabel(t("Naam training"))
            }
            KompasLabel(tekst: t("Focus (optioneel)")) {
                TextField("", text: veld(w.data, "workout_focus", max: 1000)).kompasVeld().accessibilityLabel(t("Focus (optioneel)"))
            }
            if w.wrappedValue.oefeningen.isEmpty {
                Text(t("Nog geen oefeningen in deze training.")).font(.tekst(16)).foregroundStyle(Kleur.dim)
            }
            ForEach(w.oefeningen) { $x in oefening($x, in: w.wrappedValue) }
            KompasRij {
                Button(t("Oefening toevoegen")) {
                    // Het veld waarin je typte, loslaten: anders springt de pagina er na het blad weer naartoe.
                    UIApplication.shared.sendAction(#selector(UIResponder.resignFirstResponder), to: nil, from: nil, for: nil)
                    bibliotheekVoor = w.wrappedValue
                }
                .buttonStyle(KompasKnop(stil: true, klein: true))
            }
            .padding(.top, 4)
        }
        .padding(14)
        .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).stroke(Kleur.kaartRand, lineWidth: 1))
        .padding(.vertical, 14)
        .id(w.wrappedValue.id)
    }

    private func oefening(_ x: Binding<KompasConcept.Oefening>, in w: KompasConcept.Workout) -> some View {
        let xi = w.oefeningen.firstIndex { $0.id == x.wrappedValue.id } ?? 0
        let data = x.wrappedValue.data, id = data["exercise_id"].idTekst ?? ""
        let naam = data["exercise_name"].tekst.flatMap { $0.isEmpty ? nil : $0 } ?? id
        let notitie = data["notes"].tekst ?? ""
        return VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 12) {
                OefenBeeldje(oefening: model.catalogus.first { $0.id == id } ?? Oefening(id: id, naam: naam), zijde: 48)
                Text(naam).font(.tekst(17, .semibold)).foregroundStyle(Kleur.tekst).fixedSize(horizontal: false, vertical: true)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 8, alignment: .bottom), count: letters.isAccessibilitySize ? 1 : 2), alignment: .leading, spacing: 10) {
                getalVeld(t("Sets"), x.data, "sets", bij: naam, toetsen: .numberPad)
                KompasLabel(tekst: t("Herhalingen")) {
                    TextField("", text: veld(x.data, "reps_target", max: 40)).kompasVeld(midden: true).accessibilityLabel(t("{veld} voor {oefening}", ["veld": t("Herhalingen"), "oefening": naam]))
                }
                getalVeld(t("Kg"), x.data, "weight_target_kg", bij: naam, toetsen: .decimalPad)
                getalVeld(t("Hoe zwaar"), x.data, "rpe_target", bij: naam, voorbeeld: t("1 tot 10"), toetsen: .decimalPad)
            }
            if !notitie.isEmpty {
                Text(notitie).font(.tekst(15)).foregroundStyle(Kleur.dim).fixedSize(horizontal: false, vertical: true)
            }
            KompasRij(afstand: 8) {
                Button { model.verplaats(x.wrappedValue.id, in: w.id, -1) } label: { Image(systemName: "arrow.up") }.buttonStyle(KompasKleineKnop()).disabled(xi == 0)
                    .accessibilityLabel(t("{oefening} omhoog", ["oefening": naam]))
                Button { model.verplaats(x.wrappedValue.id, in: w.id, 1) } label: { Image(systemName: "arrow.down") }.buttonStyle(KompasKleineKnop()).disabled(xi == w.oefeningen.count - 1)
                    .accessibilityLabel(t("{oefening} omlaag", ["oefening": naam]))
                Button(t("Verwijderen")) { model.verwijder(x.wrappedValue.id, uit: w.id) }.buttonStyle(KompasKleineKnop())
                    .accessibilityLabel(t("Oefening {naam} verwijderen", ["naam": naam]))
            }
        }
        .padding(12)
        .background(Kleur.kaart).clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(Kleur.kaartRand, lineWidth: 1))
    }

    private func getalVeld(_ label: String, _ data: Binding<JSON>, _ sleutel: String, bij naam: String, voorbeeld: String = "", toetsen: UIKeyboardType) -> some View {
        KompasLabel(tekst: label) {
            TextField("", text: veld(data, sleutel, max: nil), prompt: Text(voorbeeld).foregroundColor(Color(hex: 0x9a9a9a))).keyboardType(toetsen).kompasVeld(midden: true)
                .accessibilityLabel(t("{veld} voor {oefening}", ["veld": label, "oefening": naam]))
        }
    }

    /// Een veld dat rechtstreeks in de JSON van het schema schrijft. Wat de klant typt, gaat als tekst mee, net zoals de
    /// web-app de waarde van het invoerveld overneemt; de controle bij het opslaan maakt er een getal van.
    private func veld(_ data: Binding<JSON>, _ sleutel: String, max: Int?) -> Binding<String> {
        Binding(
            get: {
                switch data.wrappedValue[sleutel] {
                case .tekst(let s): return s.replacingOccurrences(of: "–", with: "-")
                case .getal(let d): return KompasRegels.js(d).replacingOccurrences(of: ".", with: ",")
                default: return ""
                }
            },
            set: { nieuw in data.wrappedValue[sleutel] = .tekst(max.map { String(nieuw.prefix($0)) } ?? nieuw) }
        )
    }
}

/// De kleine knop in de bouwer: een dunne rand, minstens 44 op 44.
struct KompasKleineKnop: ButtonStyle {
    @Environment(\.isEnabled) private var aan
    func makeBody(configuration: Configuration) -> some View {
        configuration.label.font(.tekst(15)).foregroundStyle(configuration.isPressed ? Kleur.accent : Color(hex: 0xcfcfcf))
            .padding(.horizontal, 12).padding(.vertical, 8).frame(minWidth: 44, minHeight: 44)
            .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(configuration.isPressed ? Kleur.accent : Color(hex: 0x3a3a3a), lineWidth: 1))
            .contentShape(Rectangle())
            .opacity(aan ? 1 : 0.3)
    }
}

/// De oefeningen om uit te kiezen: zoeken, filteren op spiergroep en materiaal, de eerste 40 treffers. Een tik voegt de
/// oefening toe met 3 sets van 8 tot 12 (cardio: 1 keer 20 min). Zoeken volgt dezelfde regels als de web-app
/// (TrainingZoek, oefening-zoek.js).
struct KompasBibliotheek: View {
    @Environment(\.dismiss) private var sluit
    let lijst: [Oefening]
    let trainingNaam: String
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
        // Alles rolt mee: met grote letters blijft er zo altijd plaats voor de lijst.
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                HStack(alignment: .top, spacing: 12) {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(t("Oefening toevoegen")).font(.tekst(22, .bold)).foregroundStyle(Kleur.tekst).accessibilityAddTraits(.isHeader)
                        if !trainingNaam.isEmpty { Text(t("Voor {naam}.", ["naam": trainingNaam])).font(.tekst(15)).foregroundStyle(Kleur.dim) }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    Button { sluit() } label: {
                        Image(systemName: "xmark").font(.tekst(16, .semibold)).foregroundStyle(Kleur.tekst).frame(width: 44, height: 44).contentShape(Rectangle())
                    }
                    .buttonStyle(.plain).accessibilityLabel(t("Sluiten"))
                }
                TextField("", text: $vraag, prompt: Text(t("Naam, spier of materiaal")).foregroundColor(Color(hex: 0x9a9a9a)))
                    .autocorrectionDisabled().textInputAutocapitalization(.never).submitLabel(.search).kompasVeld()
                    .accessibilityLabel(t("Zoek een oefening"))
                ViewThatFits(in: .horizontal) {
                    HStack(alignment: .bottom, spacing: 12) { filters }
                    VStack(spacing: 12) { filters }
                }
                Text(meervoud(aantal, "{n} oefening", "{n} oefeningen", ["n": Opmaak.getal(Double(aantal), decimalen: 0)])).font(.tekst(15)).foregroundStyle(Kleur.dim)
                if treffers.isEmpty {
                    VStack(alignment: .leading, spacing: 6) {
                        Text(t("Geen oefening gevonden.")).font(.tekst(16)).foregroundStyle(Kleur.tekst)
                        PaginaLink(tekst: t("Alle oefeningen tonen")) { vraag = ""; spier = ""; materiaal = "" }
                    }
                }
                LazyVStack(spacing: 8) { ForEach(treffers) { rij($0) } }
            }
            .padding(.horizontal, 20).padding(.top, 24).padding(.bottom, 24)
        }
        .scrollDismissesKeyboard(.interactively)
        .preferredColorScheme(.dark)
        .onAppear { zoek() }
        .onChange(of: vraag) { _, _ in zoek() }
        .onChange(of: spier) { _, _ in zoek() }
        .onChange(of: materiaal) { _, _ in zoek() }
    }

    private func rij(_ o: Oefening) -> some View {
        Button { kies(o); sluit() } label: {
            HStack(spacing: 12) {
                OefenBeeldje(oefening: o, zijde: 52)
                VStack(alignment: .leading, spacing: 3) {
                    Text(o.name_nl).font(.tekst(17, .semibold)).foregroundStyle(Kleur.tekst)
                    if let spieren = TrainingTekst.spieren(o) { Text(spieren).font(.tekst(15)).foregroundStyle(Kleur.dim) }
                }
                .multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, alignment: .leading)
                Image(systemName: "plus").font(.tekst(18, .semibold)).foregroundStyle(Kleur.accent).accessibilityHidden(true)
            }
            .padding(12).frame(maxWidth: .infinity, minHeight: 76)
            .background(Kleur.bg).clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(Kleur.kaartRand, lineWidth: 1))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain).accessibilityLabel(t("{naam} toevoegen", ["naam": o.name_nl]))
    }

    @ViewBuilder private var filters: some View {
        filter(t("Spiergroep"), $spier, spieren)
        filter(t("Materiaal"), $materiaal, materialen)
    }

    private func filter(_ label: String, _ keuze: Binding<String>, _ opties: [String]) -> some View {
        let nu = keuze.wrappedValue.isEmpty ? t("Alle") : KompasRegels.keuzeNaam(keuze.wrappedValue)
        return KompasLabel(tekst: label) {
            Menu {
                Picker(label, selection: keuze) {
                    Text(t("Alle")).tag("")
                    ForEach(opties, id: \.self) { Text(KompasRegels.keuzeNaam($0)).tag($0) }
                }
            } label: {
                HStack {
                    Text(nu).lineLimit(1)
                    Spacer(minLength: 4)
                    Image(systemName: "chevron.up.chevron.down").font(.tekst(13, .semibold)).foregroundStyle(Kleur.dim)
                }
                .frame(maxWidth: .infinity).kompasVeld()
            }
            .accessibilityLabel(t("{veld}: {waarde}", ["veld": label, "waarde": nu]))
        }
    }
}
