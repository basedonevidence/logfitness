// Het tabblad Training (schetsen van 22/12/2026):
//   - `WorkoutsScherm`: de eerste pagina. Met één programma zie je meteen je volgende training; met meer programma's
//     kies je eerst het programma;
//   - `TrainingProgrammaScherm`: één programma: je volgende training met Start, en daaronder de andere;
//   - `TrainingScherm`: de training zelf. Een oefening openen toont het blad om sets te loggen
//     (TrainingOefenBlad.swift); wat je invult blijft op het toestel staan tot je afrondt.
import SwiftUI

/// Een pagina van dit tabblad die geen programma of training is.
enum TrainingPlaats: Hashable { case programmas }
/// Een training die vanaf de pagina van haar programma opent: de knop terug noemt dat programma.
struct TrainingUitProgramma: Hashable { let training: Workout; let programma: String }

struct WorkoutsScherm: View {
    @EnvironmentObject private var sessie: Sessie
    @EnvironmentObject private var navigatie: Navigatie
    @Environment(\.inBeeld) private var inBeeld
    @StateObject private var model = WorkoutsModel()

    /// Deze pagina staat in beeld: het tabblad is gekozen en er ligt geen andere pagina bovenop.
    private var vooraan: Bool { inBeeld && (navigatie.paden[.training]?.isEmpty ?? true) }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                AansluitenStand(standVan: model.standVan)
                PaginaKop(titel: t("Training"), terug: nil)
                if !model.geladen {
                    Text(t("Je programma’s laden…")).font(.tekst(16)).foregroundStyle(Kleur.dim).padding(.top, 14)
                } else if model.programmas.isEmpty {
                    leeg.padding(.top, 16)
                } else {
                    // De programma's staan er nog van vorige keer, maar opnieuw lezen lukte niet.
                    FoutRegel(tekst: model.fout).padding(.top, model.fout == nil ? 0 : 10)
                    if model.programmas.count == 1, let programma = model.programmas.first {
                        Text(programma.naam).font(.tekst(16)).foregroundStyle(Kleur.dim).padding(.top, 2)
                        TrainingKeuze(programma: programma, logs: model.logs).padding(.top, 16)
                        TrainingLink(tekst: t("Alle programma’s"), kleur: Kleur.accent) { navigatie.paden[.training, default: NavigationPath()].append(TrainingPlaats.programmas) }.padding(.top, 6)
                    } else {
                        TrainingProgrammaLijst(programmas: model.programmas).padding(.top, 8)
                    }
                }
                if model.geladen, model.kompas { TrainingKompasRijen(metBouwer: !model.programmas.isEmpty, inConcept: model.inConcept).padding(.top, 18) }
            }
            .padding(.horizontal, 16).padding(.top, 8).padding(.bottom, 32)
        }
        .refreshable { await model.laad(sessie) }
        .pagina()
        .task { await model.laad(sessie) }
        .onChange(of: vooraan) { if vooraan { Task { await model.verversAlsNodig(sessie) } } }
        .naVersturen(["workout_logs"]) { await model.laad(sessie) }
        .navigationDestination(for: Programma.self) { TrainingProgrammaScherm(programma: $0, model: model) }
        .navigationDestination(for: TrainingPlaats.self) { _ in TrainingProgrammasScherm(model: model) }
        .navigationDestination(for: Workout.self) { TrainingScherm(workout: $0) }
        .navigationDestination(for: TrainingUitProgramma.self) { TrainingScherm(workout: $0.training, van: $0.programma) }
        // Een training die bezig is, vanaf de tegel op het beginscherm: haar sets staan onder de dag waarop ze begon.
        .navigationDestination(for: OpenTraining.self) { TrainingScherm(workout: $0.workout, datum: $0.datum) }
    }

    @ViewBuilder private var leeg: some View {
        if let fout = model.fout {
            TrainingLeeg(tekst: t("Je programma laadt niet. {reden}", ["reden": fout]), knop: t("Opnieuw proberen")) { Task { await model.laad(sessie) } }
        } else if model.kompas {
            TrainingLeeg(tekst: t("Je hebt nog geen schema."), knop: t("Schema bouwen")) { navigatie.open(.kompas) }
        } else {
            TrainingLeeg(tekst: t("Je coach zet je programma hier klaar."), knop: t("Vul intussen je dagboek in")) { navigatie.open(.checkIn) }
        }
    }
}

/// Alle programma's, vanaf de link onder je volgende training.
struct TrainingProgrammasScherm: View {
    @ObservedObject var model: WorkoutsModel
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 8) {
                PaginaKop(titel: t("Alle programma’s"))
                TrainingProgrammaLijst(programmas: model.programmas)
            }
            .padding(.horizontal, 16).padding(.top, 8).padding(.bottom, 32)
        }
        .pagina()
    }
}

/// Per programma een blokje met een gele rand, zoals voor 1.1 (Max, 23/12/2026: een lijst met tekst was saai).
private struct TrainingProgrammaLijst: View {
    let programmas: [Programma]
    var body: some View {
        VStack(spacing: 10) {
            ForEach(programmas) { programma in
                NavigationLink(value: programma) { TrainingProgrammaKaart(programma: programma) }.buttonStyle(.plain)
            }
        }
    }
}

private struct TrainingProgrammaKaart: View {
    let programma: Programma
    private var vorm: RoundedRectangle { RoundedRectangle(cornerRadius: 18, style: .continuous) }
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(meervoud(programma.workouts.count, "1 training", "{n} trainingen").uppercased())
                .font(.tekst(13, .bold)).tracking(1.8).foregroundStyle(Kleur.accent)
            Text(programma.naam).font(.kop(32)).foregroundStyle(Kleur.tekst).multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
        }
        .frame(maxWidth: .infinity, alignment: .leading).padding(20)
        .background(Kleur.kaart).clipShape(vorm).overlay(vorm.stroke(Kleur.accent, lineWidth: 1)).contentShape(Rectangle())
        .accessibilityElement(children: .ignore).accessibilityAddTraits(.isButton)
        .accessibilityLabel([programma.naam, meervoud(programma.workouts.count, "1 training", "{n} trainingen")].joined(separator: ", "))
    }
}

/// Eén programma, gekozen uit de lijst.
struct TrainingProgrammaScherm: View {
    let programma: Programma
    @ObservedObject var model: WorkoutsModel
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                PaginaKop(titel: programma.naam)
                TrainingKeuze(programma: programma, logs: model.logs, eigenPagina: true)
            }
            .padding(.horizontal, 16).padding(.top, 8).padding(.bottom, 32)
        }
        .pagina()
    }
}

/// Je volgende training met één knop, en daaronder de andere van dit programma met de dag waarop je ze laatst deed.
private struct TrainingKeuze: View {
    let programma: Programma
    let logs: [TrainingLog]
    /// Op de pagina van het programma zelf; anders staat de keuze meteen op het tabblad.
    var eigenPagina = false

    var body: some View {
        if let volgende = TrainingRegels.volgende(programma, logs) {
            let andere = programma.workouts.filter { $0.id != volgende.id }
            VStack(alignment: .leading, spacing: 0) {
                kaart(volgende)
                if !andere.isEmpty {
                    TrainingLabel(tekst: t("Liever een andere?")).padding(.top, 24).padding(.bottom, 10)
                    VStack(spacing: 10) {
                        ForEach(andere) { training in naar(training) { TrainingBlokje(naam: training.naam, regel: TrainingTekst.laatst(training, logs)) }.buttonStyle(.plain) }
                    }
                }
            }
        } else {
            Text(t("Je coach zet je trainingen hier klaar.")).font(.tekst(16)).foregroundStyle(Kleur.dim)
        }
    }

    private func kaart(_ training: Workout) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Group {
                Text(t("Je volgende training")).font(.tekst(14)).foregroundStyle(Kleur.dim)
                Text(training.naam).font(.kop(34)).foregroundStyle(Kleur.tekst).padding(.top, 2).padding(.bottom, 4)
                if let focus = training.focus, !focus.isEmpty { Text(focus).font(.tekst(16)).foregroundStyle(Kleur.tekst) }
                Text(TrainingTekst.omvang(training)).font(.tekst(16)).foregroundStyle(Kleur.dim)
            }
            .fixedSize(horizontal: false, vertical: true)
            naar(training) { Text(t("Start")) }.buttonStyle(HoofdKnop()).padding(.top, 14)
                .accessibilityLabel(t("Start {training}", ["training": training.naam]))
        }
        .frame(maxWidth: .infinity, alignment: .leading).padding(18).trainingKaart(rand: TrainingKleur.volgende)
    }

    @ViewBuilder private func naar<Label: View>(_ training: Workout, @ViewBuilder label: () -> Label) -> some View {
        if eigenPagina { NavigationLink(value: TrainingUitProgramma(training: training, programma: programma.naam), label: label) }
        else { NavigationLink(value: training, label: label) }
    }
}

/// Een andere training van je programma: een blokje, geen regel in een lijst.
private struct TrainingBlokje: View {
    let naam: String
    let regel: String?
    var body: some View {
        HStack(spacing: 12) {
            VStack(alignment: .leading, spacing: 5) {
                Text(naam).font(.kop(26)).foregroundStyle(Kleur.tekst)
                if let regel, !regel.isEmpty { Text(regel).font(.tekst(15)).foregroundStyle(Kleur.dim) }
            }
            .multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity, alignment: .leading)
            Image(systemName: "chevron.right").font(.system(size: 14, weight: .medium)).foregroundStyle(Color(hex: 0x8d8d8d)).accessibilityHidden(true)
        }
        .padding(.horizontal, 18).padding(.vertical, 15).trainingKaart().contentShape(Rectangle())
        .accessibilityElement(children: .ignore).accessibilityAddTraits(.isButton)
        .accessibilityLabel([naam, regel ?? ""].filter { !$0.isEmpty }.joined(separator: ", "))
    }
}

/// Voor een Kompas-lid: één rij naar de cijfers over zijn trainingen (die staan bij Progressie, Training), en de weg
/// naar de bouwer.
private struct TrainingKompasRijen: View {
    @EnvironmentObject private var navigatie: Navigatie
    let metBouwer: Bool
    let inConcept: Bool
    var body: some View {
        VStack(spacing: 0) {
            Button { navigatie.toon(ProgressiePagina.training) } label: { TrainingRij(titel: t("Mijn training-data"), regel: nil, hoogte: 58) }.buttonStyle(.plain)
            if metBouwer {
                Button { navigatie.open(.kompas) } label: { TrainingRij(titel: t("Schema bouwen"), regel: inConcept ? t("Je hebt een schema in concept.") : nil, hoogte: 58) }.buttonStyle(.plain)
            }
        }
    }
}

// MARK: - De training zelf

/// Welke oefening het blad toont.
struct TrainingSlotKeuze: Identifiable { let id: String }
/// De bewaarde training voor het blad na het afronden.
struct TrainingKlaarKeuze: Identifiable { let id: String; let rij: JSON }

struct TrainingScherm: View {
    @EnvironmentObject private var sessie: Sessie
    @EnvironmentObject private var navigatie: Navigatie
    @StateObject private var model: TrainingModel
    @State private var open: TrainingSlotKeuze?
    @State private var kiesExtra = false
    @State private var naKiezen: String?
    @State private var vraag: TrainingVraag?
    @State private var klaar: TrainingKlaarKeuze?
    /// Afronden vanaf een blad: eerst gaat dat blad dicht, dan pas volgt de rest.
    @State private var naSluiten = false

    /// Het programma waaruit deze training geopend is, voor de knop terug.
    private let van: String?

    init(workout: Workout, datum: String = Opmaak.iso(Date()), van: String? = nil) { self.van = van; _model = StateObject(wrappedValue: TrainingModel(workout: workout, datum: datum)) }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                AansluitenStand(standVan: model.standVan)
                PaginaKop(titel: model.workout.naam, terug: van ?? PaginaTerug.vanzelf)
                Group {
                    if let regel = TrainingTekst.onderNaam(model.workout) { Text(regel) }
                    if model.datum != Opmaak.iso(Date()) { Text(t("Begonnen op {dag}", ["dag": TrainingTekst.datum(model.datum)])) }
                }
                .font(.tekst(16)).foregroundStyle(Kleur.dim).fixedSize(horizontal: false, vertical: true).padding(.top, 2)
                if !model.geladen {
                    Text(t("Je training laadt…")).font(.tekst(16)).foregroundStyle(Kleur.dim).padding(.top, 14)
                } else {
                    if model.slots.isEmpty { Text(t("Er staan nog geen oefeningen in deze training.")).font(.tekst(16)).foregroundStyle(Kleur.dim).padding(.top, 14) }
                    VStack(spacing: 0) {
                        ForEach(model.slots) { slot in
                            Button { openOefening(slot) } label: { OefeningRij(model: model, slot: slot) }.buttonStyle(.plain)
                        }
                    }
                    .padding(.top, 10)
                    // Een oefening uit de oefenlijst erbij, tijdens of op het einde van de training. Na het bewaren niet meer.
                    if !model.afgerond { TrainingLink(tekst: t("+ Oefening toevoegen")) { kiesExtra = true }.padding(.top, 6) }
                }
            }
            .padding(.horizontal, 16).padding(.top, 8).padding(.bottom, 24)
        }
        .safeAreaInset(edge: .bottom) { if model.geladen { balk } }
        .pagina()
        .task { await model.laad(sessie) }
        // De wachtrij verstuurde een training: "vorige keer" en de stand van deze training bijwerken.
        .naVersturen(["workout_logs"]) { await model.herlaadHistorie(sessie) }
        .sheet(item: $open, onDismiss: verderNaBlad) { keuze in
            TrainingOefenBlad(model: model, sleutel: keuze.id) { naSluiten = true }.trainingBlad()
        }
        .sheet(isPresented: $kiesExtra, onDismiss: {
            // De gekozen oefening komt onderaan de training; het blad om sets te loggen gaat meteen open.
            if let sleutel = naKiezen { naKiezen = nil; open = TrainingSlotKeuze(id: sleutel) }
        }) {
            TrainingOefeningKiezer(lijst: model.kiesbaar, huidig: nil) { model.fout = nil; naKiezen = model.voegOefeningToe($0) }.trainingBlad()
        }
        .sheet(item: $vraag, onDismiss: { if naSluiten { naSluiten = false; bewaar() } }) { TrainingVraagBlad(model: model, vraag: $0) { naSluiten = true } }
        .sheet(item: $klaar, onDismiss: naarBeginscherm) { keuze in
            TrainingKlaarBlad(rij: keuze.rij, lijst: model.lijst).trainingBlad()
        }
    }

    /// Wie het blad na de training sluit, gaat naar het beginscherm (zoals in de web-app).
    private func naarBeginscherm() {
        navigatie.paden[.training] = NavigationPath()
        navigatie.ga(.vandaag)
    }

    private func openOefening(_ slot: Slot) { model.fout = nil; open = TrainingSlotKeuze(id: slot.sleutel) }
    private func verderNaBlad() { if naSluiten { naSluiten = false; rondAf() } }

    /// Ontbreekt er iets aan een set, dan vraagt de app dat eerst (TrainingVraagBlad): een set verdwijnt nooit stil.
    private func rondAf() {
        model.fout = nil
        let halve = model.halve
        if halve.isEmpty { bewaar() } else { vraag = TrainingVraag(sets: halve) }
    }

    private func bewaar() {
        Task {
            if case .nieuw(let rij)? = await model.rondAf(sessie) { klaar = TrainingKlaarKeuze(id: rij["id"].idTekst ?? UUID().uuidString, rij: rij) }
        }
    }

    // MARK: de knoppen onderaan

    private var balk: some View {
        VStack(spacing: 8) {
            if let fout = model.fout { melding(fout, Kleur.fout).accessibilityLabel(t("Fout: {tekst}", ["tekst": fout])) }
            else if let tekst = model.melding ?? (model.bewaard && !model.heeftWijzigingen ? t("Deze training is bewaard.") : nil) { melding(tekst, Kleur.tekst) }
            if model.bezig { Button(t("Bezig…")) {}.buttonStyle(HoofdKnop()).disabled(true).opacity(0.6) } else { knoppen }
        }
        .padding(.horizontal, 16).padding(.top, 18).padding(.bottom, 10)
        .background(LinearGradient(stops: [.init(color: Kleur.bg.opacity(0), location: 0), .init(color: Kleur.bg, location: 0.18)], startPoint: .top, endPoint: .bottom))
        .dynamicTypeSize(...DynamicTypeSize.accessibility2)
    }

    @ViewBuilder private var knoppen: some View {
        if model.bewaard {
            if model.heeftWijzigingen { Button(t("Wijzigingen bewaren")) { rondAf() }.buttonStyle(HoofdKnop()) }
            else { Button(t("Nog een sessie registreren")) { model.nieuweSessie() }.buttonStyle(TweedeKnop()) }
        } else if let slot = model.verderMet {
            Button(model.begonnen ? t("Verder met {naam}", ["naam": slot.naam]) : t("Begin met {naam}", ["naam": slot.naam])) { openOefening(slot) }
                .buttonStyle(HoofdKnop())
            if model.begonnen { Button(t("Training afronden")) { rondAf() }.buttonStyle(TweedeKnop()) }
        } else if model.begonnen {
            Button(t("Training afronden")) { rondAf() }.buttonStyle(HoofdKnop())
        }
    }

    private func melding(_ tekst: String, _ kleur: Color) -> some View {
        Text(tekst).font(.tekst(15)).foregroundStyle(kleur).fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, 14).padding(.vertical, 11).trainingKaart()
    }
}

/// Eén oefening in de training: haar beeld, de naam, het doel in één zin, en hoeveel sets er al staan.
private struct OefeningRij: View {
    @ObservedObject var model: TrainingModel
    let slot: Slot

    private var regel: String {
        if slot.extra { return t("Zelf toegevoegd") }
        let doel = TrainingTekst.doelzin(slot)
        return [doel, slot.origineelNaam.map { t("In plaats van {naam}", ["naam": $0]) } ?? ""].filter { !$0.isEmpty }.joined(separator: "\n")
    }

    var body: some View {
        let gedaan = model.ingevuld(slot), gevraagd = model.gevraagd(slot), klaar = model.klaar(slot)
        TrainingRij(titel: slot.naam, regel: regel, hoogte: 78, links: { OefenBeeldje(oefening: slot.oefening) }, rechts: {
            if klaar {
                Image(systemName: "checkmark").font(.system(size: 12, weight: .bold)).foregroundStyle(Color(hex: 0x131313)).frame(width: 24, height: 24).background(Kleur.accent, in: Circle())
            } else if model.sets(slot).contains(where: \.begonnen) {
                Text(t("{klaar} van {totaal}", ["klaar": gedaan, "totaal": gevraagd])).font(.tekst(15, .semibold)).foregroundStyle(Kleur.accent).monospacedDigit().fixedSize()
            }
        })
        .accessibilityElement(children: .ignore)
        .accessibilityLabel([slot.naam, regel.replacingOccurrences(of: "\n", with: ", "), t("{klaar} van {totaal} sets gedaan", ["klaar": gedaan, "totaal": gevraagd])].filter { !$0.isEmpty }.joined(separator: ", "))
    }
}
