// Jouw MDK'tje: een training volgen in de chat (mdktje-training.js en mdktje-actie.js in de web-app).
// Eerst kiest de klant zijn workout, daarna komt er één oefening per keer met de sets. Wat hij invult, staat in
// dezelfde opslag als de workoutpagina van de app (TrainingModel): hij kan op elk moment naar die pagina en terug.
// Afronden gaat langs dezelfde weg naar het logboek (workout_logs) en toont hetzelfde blad met de lichaamsfiguur.
import SwiftUI

enum ChatTrainingRegels {
    struct Keuze: Identifiable {
        let programId: String
        let schema: String
        let workout: Workout
        var id: String { workout.id }
        var naam: String { workout.naam }
        var oefeningen: Int { workout.oefeningen.count }
    }

    /// De workouts waaruit de klant kan kiezen: van zijn actieve schema's, de recentste versie per schema. Heeft hij
    /// geen actief schema, dan die van een schema op pauze. `rijen` staan nieuwste eerst.
    static func beschikbaar(_ rijen: [JSON]) -> [Keuze] {
        var gezien = Set<String>(), laatste: [JSON] = []
        for rij in rijen { if let id = rij["data"]["program_id"].idTekst, !id.isEmpty, gezien.insert(id).inserted { laatste.append(rij) } }
        func status(_ r: JSON) -> String { (r["data"]["status"].tekst ?? "").lowercased() }
        let actief = laatste.filter { status($0) == "actief" }
        let bron = actief.isEmpty ? laatste.filter { status($0) == "pauze" } : actief
        var uit: [Keuze] = []
        for rij in bron {
            let programId = rij["data"]["program_id"].idTekst ?? ""
            for w in rij["data"]["workouts"].lijst where w["workout_id"].idTekst != nil && !w["exercises"].lijst.isEmpty {
                var data = w
                if w["workout_id"].tekst == nil, let id = w["workout_id"].idTekst { data["workout_id"] = .tekst(id) }
                uit.append(Keuze(programId: programId, schema: rij["data"]["program_name"].tekst ?? "", workout: Workout(programId: programId, data: data)))
            }
        }
        return uit
    }

    /// Noemde de klant een workout, dan staat die vooraan in de keuze.
    static func sorteer(_ lijst: [Keuze], naam: String?) -> [Keuze] {
        let doel = ChatOvernameRegels.norm(naam ?? "")
        guard !doel.isEmpty else { return lijst }
        func past(_ k: Keuze) -> Int { let n = ChatOvernameRegels.norm(k.naam); return n == doel ? 2 : (n.contains(doel) || doel.contains(n)) ? 1 : 0 }
        return lijst.enumerated().sorted { a, b in past(a.element) != past(b.element) ? past(a.element) > past(b.element) : a.offset < b.offset }.map(\.element)
    }

    /// Het volume: per set gewicht maal herhalingen, opgeteld en afgerond (volumeVan).
    static func volume(_ sets: [JSON]) -> Double {
        sets.reduce(0) { som, set in
            let kg = set["weight_kg"].getal ?? set["kg"].getal ?? 0, reps = set["reps"].getal ?? 0
            return som + (kg > 0 && reps > 0 ? kg * reps : 0)
        }.rounded()
    }
    static func volumeTekst(_ kg: Double) -> String { "\(Opmaak.getal(kg.rounded(), decimalen: 0)) kg" }
    static func setsTekst(_ n: Int) -> String { n == 1 ? "1 set" : "\(n) sets" }

    /// De schema's van de klant, één keer per bezoek gelezen. Lukt het niet, dan probeert een volgende kaart opnieuw.
    @MainActor private static var bron: [String: Task<[JSON], Error>] = [:]
    @MainActor static func programmas(_ sessie: Sessie) async throws -> [JSON] {
        guard let wie = sessie.tokens?.userId else { throw AppFout("Log opnieuw in.", status: 401) }
        if bron[wie] == nil {
            bron[wie] = Task { try await Rest(sessie: sessie).lees("programs", ["select": "id,data", "user_id": "eq.\(wie)", "order": "id.desc", "limit": "1000"]) }
        }
        do { return try await bron[wie]!.value } catch { bron[wie] = nil; throw error }
    }
}

/// Het blad na de training, zoals op de workoutpagina.
private struct ChatKlaar: Identifiable { let id = UUID(); let rij: JSON; let lijst: [String: Oefening] }

struct ChatTrainingKaart: View {
    @EnvironmentObject private var sessie: Sessie
    @EnvironmentObject private var navigatie: Navigatie
    let sleutel: ChatActieSleutel
    let actie: JSON
    @ObservedObject var model: ChatModel
    @State private var programmas: [JSON]?
    @State private var laadFout = false
    @State private var training: TrainingModel?
    @State private var klaar: ChatKlaar?

    private typealias R = ChatTrainingRegels
    private var stand: String { actie["stand"].tekst ?? "" }

    var body: some View {
        ChatKaartVak(open: stand == "kies" || stand == "bezig") { inhoud }
            .task(id: stand) { await laad() }
            .sheet(item: $klaar) { k in TrainingKlaarBlad(rij: k.rij, lijst: k.lijst).trainingBlad() }
    }

    @ViewBuilder private var inhoud: some View {
        if stand == "klaar" {
            let r = actie["resultaat"]
            ChatKaartKop(tekst: "Training gelogd")
            ChatKaartRegel(tekst: "\(r["naam"].tekst ?? "") · \(R.setsTekst(Int(r["sets"].getal ?? 0))) · \(R.volumeTekst(r["volume"].getal ?? 0)) volume")
        } else if stand == "gesloten" {
            ChatKaartKop(tekst: "Training"); ChatKaartRegel(tekst: "Niet gestart.")
        } else if stand == "bezig", actie["datum"].tekst != Opmaak.iso(Date()) {
            ChatKaartKop(tekst: "Training"); ChatKaartRegel(tekst: "Deze training is in dit gesprek niet afgerond.")
        } else if laadFout {
            Text("Je schema’s laden niet. Controleer je verbinding.").font(.tekst(13)).foregroundStyle(Color(hex: 0xffb8ad))
            ChatKaartNee(tekst: "Opnieuw proberen") { laadFout = false; Task { await laad() } }
        } else if let programmas {
            if stand == "bezig" { bezig(programmas) } else { keuze(programmas) }
        } else {
            ChatKaartRegel(tekst: "Laden…")
        }
    }

    private func laad() async {
        guard stand == "kies" || stand == "bezig", programmas == nil else { return }
        do { programmas = try await R.programmas(sessie) } catch { laadFout = true }
    }

    // MARK: stap 1, welke workout

    @ViewBuilder private func keuze(_ rijen: [JSON]) -> some View {
        let workouts = R.sorteer(R.beschikbaar(rijen), naam: actie["workout"].tekst)
        if workouts.isEmpty {
            ChatKaartKop(tekst: "Training")
            ChatKaartRegel(tekst: "Je hebt nog geen actief schema. Je coach zet er een voor je klaar.")
            ChatKaartLink(tekst: "Naar Training") { navigatie.ga(.training) }
        } else {
            let meerDanEen = Set(workouts.map(\.programId)).count > 1
            ChatKaartKop(tekst: "Welke workout doe je?")
            VStack(spacing: 8) {
                ForEach(workouts) { w in
                    Button {
                        model.werkBij(sleutel, sessie) { a in
                            a["stand"] = "bezig"; a["programId"] = .tekst(w.programId); a["workoutId"] = .tekst(w.workout.workoutId)
                            a["datum"] = .tekst(Opmaak.iso(Date())); a["idx"] = 0
                        }
                    } label: {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(w.naam).font(.tekst(15, .semibold)).foregroundStyle(Kleur.tekst).multilineTextAlignment(.leading)
                            Text("\(meerDanEen && !w.schema.isEmpty ? "\(w.schema) · " : "")\(w.oefeningen == 1 ? "1 oefening" : "\(w.oefeningen) oefeningen")").font(.tekst(12)).foregroundStyle(Kleur.dim)
                        }
                        .padding(.horizontal, 14).padding(.vertical, 8).frame(maxWidth: .infinity, minHeight: 52, alignment: .leading)
                        .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).stroke(Kleur.lijn, lineWidth: 1)).contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                }
            }
            ChatKaartNee(tekst: "Niet nu") { model.werkBij(sleutel, sessie) { $0["stand"] = "gesloten" } }
        }
    }

    // MARK: stap 2, één oefening per keer

    @ViewBuilder private func bezig(_ rijen: [JSON]) -> some View {
        if let gekozen = R.beschikbaar(rijen).first(where: { $0.programId == actie["programId"].tekst && $0.workout.workoutId == actie["workoutId"].tekst }) {
            if let training, training.workout.id == gekozen.workout.id, training.geladen {
                ChatOefeningVak(training: training, keuze: gekozen, idx: Int(actie["idx"].getal ?? 0),
                                naar: { nieuw in model.werkBij(sleutel, sessie) { $0["idx"] = .getal(Double(nieuw)) } },
                                klaar: { rij in rondAfKlaar(rij, gekozen) },
                                open: { openWorkout(gekozen.workout) })
            } else {
                ChatKaartRegel(tekst: "Laden…").task(id: gekozen.id) {
                    let t = TrainingModel(workout: gekozen.workout)
                    await t.laad(sessie)
                    training = t
                }
            }
        } else {
            ChatKaartKop(tekst: "Training"); ChatKaartRegel(tekst: "Deze workout staat niet meer in je schema.")
        }
    }

    private func rondAfKlaar(_ rij: JSON, _ gekozen: R.Keuze) {
        let sets = rij["data"]["sets"].lijst
        model.werkBij(sleutel, sessie) { a in
            a["stand"] = "klaar"
            a["resultaat"] = ["naam": .tekst(rij["data"]["workout_name"].tekst ?? gekozen.naam), "sets": .getal(Double(sets.count)), "volume": .getal(R.volume(sets))]
        }
        model.speel(.toegepast)
        klaar = ChatKlaar(rij: rij, lijst: training?.lijst ?? [:])
    }

    /// De workoutpagina van de app, op het tabblad Training.
    private func openWorkout(_ w: Workout) {
        var pad = NavigationPath()
        pad.append(w)
        navigatie.tab = .training
        navigatie.paden[.training] = pad
    }
}

/// Eén oefening met haar sets, vorige keer, het volume en de knoppen.
private struct ChatOefeningVak: View {
    @EnvironmentObject private var sessie: Sessie
    @ObservedObject var training: TrainingModel
    let keuze: ChatTrainingRegels.Keuze
    let idx: Int
    let naar: (Int) -> Void
    let klaar: (JSON) -> Void
    let open: () -> Void
    @State private var melding: String?
    @State private var bezig = false

    var body: some View {
        let schema = training.slots.filter { !$0.extra }
        if training.afgerond {
            ChatKaartKop(tekst: keuze.naam)
            ChatKaartRegel(tekst: "Deze workout is vandaag al afgerond.")
            ChatKaartLink(tekst: "Open de workout", actie: open)
        } else if schema.isEmpty {
            ChatKaartKop(tekst: "Training"); ChatKaartRegel(tekst: "Deze workout staat niet meer in je schema.")
        } else {
            let i = min(max(0, idx), schema.count - 1), slot = schema[i], laatste = i == schema.count - 1
            let vorige = training.vorige(slot)
            ChatKaartKop(tekst: "\(keuze.naam) · oefening \(i + 1) van \(schema.count)")
            Text(slot.naam).font(.tekst(17, .semibold)).foregroundStyle(Kleur.tekst).fixedSize(horizontal: false, vertical: true)
            ChatKaartRegel(tekst: "Doel: \(doel(slot))")
            if let uitleg = slot.uitleg, !uitleg.isEmpty {
                Text(uitleg).font(.tekst(13)).foregroundStyle(Kleur.tekst).padding(.leading, 10)
                    .overlay(alignment: .leading) { Rectangle().fill(Kleur.accent).frame(width: 2) }.fixedSize(horizontal: false, vertical: true)
            }
            ChatKaartRegel(tekst: vorige.map { v in "Vorige keer: " + v.sets.map { s in slot.cardio ? TrainingTekst.cardio(s) : setTekst(s) }.joined(separator: " / ") } ?? "Nog geen registratie")
            VStack(spacing: 6) {
                ForEach(Array(training.sets(slot).enumerated()), id: \.offset) { n, _ in setRij(slot, n, vorige?.sets) }
            }
            HStack(spacing: 16) {
                if vorige != nil, !slot.cardio { stil("Zelfde als vorige keer") { neemVorigeOver(slot, vorige?.sets ?? []) } }
                stil(slot.cardio ? "Reeks erbij" : "Set erbij") { if training.sets(slot).count < 12 { training.voegSetToe(slot) } }
            }
            let v = volumeTotNu
            if v > 0 { Text("Volume tot nu: \(ChatTrainingRegels.volumeTekst(v))").font(.tekst(13)).foregroundStyle(Kleur.accent).monospacedDigit() }
            if let melding { Text(melding).font(.tekst(13)).foregroundStyle(Color(hex: 0xffb8ad)).fixedSize(horizontal: false, vertical: true) }
            HStack(spacing: 8) {
                if i > 0 {
                    Button { melding = nil; naar(i - 1) } label: {
                        Text("Vorige").font(.tekst(15)).foregroundStyle(Kleur.tekst).padding(.horizontal, 16).frame(minHeight: 44)
                            .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).stroke(Kleur.lijn, lineWidth: 1)).contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                }
                Button { if laatste { Task { await rondAf() } } else { melding = nil; naar(i + 1) } } label: {
                    Text(bezig ? "Bezig…" : laatste ? "Workout afronden" : "Volgende oefening").font(.tekst(15, .semibold)).foregroundStyle(Color(hex: 0x0f0f0f))
                        .frame(maxWidth: .infinity, minHeight: 44).background(Kleur.accent).clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                }
                .buttonStyle(.plain).disabled(bezig)
            }
            .padding(.top, 4)
            // Naast elkaar als het past, anders onder elkaar (zoals flex-wrap in de web-app).
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 16) { onder(laatste) }
                VStack(alignment: .leading, spacing: 0) { onder(laatste) }
            }
        }
    }

    @ViewBuilder private func onder(_ laatste: Bool) -> some View {
        if !laatste { stil("Nu al afronden") { Task { await rondAf() } } }
        Button(action: open) { Text("Wisselen of de uitvoering bekijken").font(.tekst(13)).underline().foregroundStyle(Kleur.dim).multilineTextAlignment(.leading).frame(minHeight: 44).contentShape(Rectangle()) }
            .buttonStyle(.plain)
    }

    private func doel(_ slot: Slot) -> String {
        if slot.cardio { return TrainingTekst.cardioDoel(slot.sets, slot.repsDoel) }
        let kg = slot.kgDoel.flatMap { $0 > 0 ? " · \(TrainingTekst.nl($0)) kg" : nil } ?? ""
        return "\(slot.sets) × \(slot.repsDoel ?? "?")\(kg)"
    }
    /// "60 kg × 8", of "8 herhalingen" zonder gewicht (setTekst in records-model.js).
    private func setTekst(_ s: JSON) -> String {
        let kg = s["weight_kg"].getal ?? 0, reps = TrainingTekst.js(s["reps"].getal ?? 0)
        return kg > 0 ? "\(TrainingTekst.nl(kg)) kg × \(reps)" : "\(reps) herhalingen"
    }

    private var volumeTotNu: Double {
        var som = 0.0
        for slot in training.slots where !slot.cardio {
            for set in training.sets(slot) where set.ingevuld(cardio: false) {
                let kg = Getal.lees(set.kg) ?? 0, reps = Getal.lees(set.reps) ?? 0
                if kg > 0, reps > 0 { som += kg * reps }
            }
        }
        return som.rounded()
    }

    private func setRij(_ slot: Slot, _ n: Int, _ vorig: [JSON]?) -> some View {
        let v = vorig.flatMap { $0.indices.contains(n) ? $0[n] : $0.last }
        return HStack(spacing: 6) {
            Text(slot.cardio ? "Reeks \(n + 1)" : "Set \(n + 1)").font(.tekst(13)).foregroundStyle(Kleur.dim).frame(width: 56, alignment: .leading)
            if slot.cardio {
                veld(slot, n, \.min, "Minuten", v?["duration_min"].getal.map(Getal.veld) ?? "", decimaal: true); eenheid("min")
                veld(slot, n, \.km, "Kilometers", v?["distance_km"].getal.map(Getal.veld) ?? "", decimaal: true); eenheid("km")
            } else {
                let kg = v?["weight_kg"].getal ?? slot.kgDoel.flatMap { $0 > 0 ? $0 : nil }
                veld(slot, n, \.kg, "Gewicht", kg.map(Getal.veld) ?? "", decimaal: true); eenheid("kg"); eenheid("×")
                veld(slot, n, \.reps, "Herhalingen", v?["reps"].getal.map(Getal.veld) ?? "", decimaal: false)
            }
        }
    }
    private func eenheid(_ t: String) -> some View { Text(t).font(.tekst(13)).foregroundStyle(Kleur.dim).fixedSize() }
    private func veld(_ slot: Slot, _ n: Int, _ pad: WritableKeyPath<SetInvoer, String>, _ label: String, _ voorbeeld: String, decimaal: Bool) -> some View {
        TextField("", text: Binding(get: { training.sets(slot).indices.contains(n) ? training.sets(slot)[n][keyPath: pad] : "" }, set: { nieuw in
            guard var sets = training.concept.sets[slot.sleutel], sets.indices.contains(n) else { return }
            sets[n][keyPath: pad] = nieuw.trimmingCharacters(in: .whitespaces)
            sets[n].klaar = sets[n].ingevuld(cardio: slot.cardio)
            training.concept.sets[slot.sleutel] = sets
            melding = nil
        }), prompt: Text(voorbeeld).foregroundStyle(Kleur.dim.opacity(0.7)))
        .keyboardType(decimaal ? .decimalPad : .numberPad).multilineTextAlignment(.center).monospacedDigit()
        .font(.tekst(16)).foregroundStyle(Kleur.tekst).tint(Kleur.accent)
        .frame(maxWidth: .infinity, minHeight: 44).background(Kleur.kaart).clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).stroke(Kleur.lijn, lineWidth: 1))
        .accessibilityLabel("\(label), set \(n + 1)")
    }
    private func stil(_ tekst: String, _ actie: @escaping () -> Void) -> some View {
        Button(action: actie) { Text(tekst).font(.tekst(13)).underline().foregroundStyle(Kleur.dim).frame(minHeight: 44).contentShape(Rectangle()) }.buttonStyle(.plain)
    }

    /// Wat nog leeg is, krijgt de waarde van vorige keer.
    private func neemVorigeOver(_ slot: Slot, _ vorig: [JSON]) {
        guard var sets = training.concept.sets[slot.sleutel], !vorig.isEmpty else { return }
        for n in sets.indices where !sets[n].ingevuld(cardio: false) {
            let v = vorig.indices.contains(n) ? vorig[n] : vorig[vorig.count - 1]
            if sets[n].kg.isEmpty { sets[n].kg = v["weight_kg"].getal.map(Getal.veld) ?? "" }
            if sets[n].reps.isEmpty { sets[n].reps = v["reps"].getal.map(Getal.veld) ?? "" }
            sets[n].klaar = sets[n].ingevuld(cardio: false)
        }
        training.concept.sets[slot.sleutel] = sets
    }

    private func rondAf() async {
        guard !bezig else { return }
        melding = nil
        let sets: [JSON]
        do { sets = try TrainingRegels.bouw(training.slots, training.concept) } catch { melding = error.localizedDescription; return }
        guard !sets.isEmpty else { melding = "Vul eerst minstens één set in."; return }
        bezig = true
        defer { bezig = false }
        switch await training.rondAf(sessie) {
        case .nieuw(let rij): klaar(rij)
        case .bijgewerkt: break
        case nil: melding = training.fout ?? "Opslaan mislukt."
        }
    }
}
