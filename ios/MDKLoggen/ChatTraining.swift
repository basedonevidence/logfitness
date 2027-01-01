// Jouw MDK'tje: een training volgen in de chat (mdktje-training.js en mdktje-actie.js in de web-app).
// Eerst kiest de klant zijn training, daarna komt er één oefening per keer met de sets. Wat hij invult, staat in
// dezelfde opslag als de trainingspagina van de app (TrainingModel): hij kan op elk moment naar die pagina en terug.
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

    /// De trainingen waaruit de klant kan kiezen: van zijn actieve schema's, de recentste versie per schema. Heeft hij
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

    /// Noemde de klant een training, dan staat die vooraan in de keuze.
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
    static func setsTekst(_ n: Int) -> String { meervoud(n, "{n} set", "{n} sets") }

    /// De schema's van de klant, één keer per bezoek gelezen. Lukt het niet, dan probeert een volgende kaart opnieuw.
    @MainActor private static var bron: [String: Task<[JSON], Error>] = [:]
    @MainActor static func programmas(_ sessie: Sessie) async throws -> [JSON] {
        guard let wie = sessie.tokens?.userId else { throw AppFout(t("Log opnieuw in."), status: 401) }
        if bron[wie] == nil {
            bron[wie] = Task { try await Rest(sessie: sessie).lees("programs", ["select": "id,data", "user_id": "eq.\(wie)", "order": "id.desc", "limit": "1000"]) }
        }
        do { return try await bron[wie]!.value } catch { bron[wie] = nil; throw error }
    }
}

/// Het blad na de training, zoals op de trainingspagina.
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
            ChatKaartKop(tekst: t("Training gelogd"))
            ChatKaartRegel(tekst: [r["naam"].tekst ?? "", R.setsTekst(Int(r["sets"].getal ?? 0)), t("{volume} volume", ["volume": R.volumeTekst(r["volume"].getal ?? 0)])].joined(separator: " · "))
        } else if stand == "gesloten" {
            ChatKaartKop(tekst: t("Training")); ChatKaartRegel(tekst: t("Niet gestart."))
        } else if stand == "bezig", actie["datum"].tekst != Opmaak.iso(Date()) {
            ChatKaartKop(tekst: t("Training")); ChatKaartRegel(tekst: t("Deze training is in dit gesprek niet afgerond."))
        } else if laadFout {
            Text(t("Je schema’s laden niet. Controleer je verbinding.")).font(.tekst(15)).foregroundStyle(Color(hex: 0xffb8ad))
            ChatKaartNee(tekst: t("Opnieuw proberen")) { laadFout = false; Task { await laad() } }
        } else if let programmas {
            if stand == "bezig" { bezig(programmas) } else { keuze(programmas) }
        } else {
            ChatKaartRegel(tekst: t("Laden…"))
        }
    }

    private func laad() async {
        guard stand == "kies" || stand == "bezig", programmas == nil else { return }
        do { programmas = try await R.programmas(sessie) } catch { laadFout = true }
    }

    // MARK: stap 1, welke training

    @ViewBuilder private func keuze(_ rijen: [JSON]) -> some View {
        let workouts = R.sorteer(R.beschikbaar(rijen), naam: actie["workout"].tekst)
        if workouts.isEmpty {
            ChatKaartKop(tekst: t("Training"))
            ChatKaartRegel(tekst: t("Je hebt nog geen actief schema. Je coach zet er een voor je klaar."))
            ChatKaartLink(tekst: t("Naar Training")) { navigatie.ga(.training) }
        } else {
            let meerDanEen = Set(workouts.map(\.programId)).count > 1
            ChatKaartKop(tekst: t("Welke training doe je?"))
            VStack(spacing: 8) {
                ForEach(workouts) { w in
                    Button {
                        model.werkBij(sleutel, sessie) { a in
                            a["stand"] = "bezig"; a["programId"] = .tekst(w.programId); a["workoutId"] = .tekst(w.workout.workoutId)
                            a["datum"] = .tekst(Opmaak.iso(Date())); a["idx"] = 0
                        }
                    } label: {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(w.naam).font(.tekst(16, .semibold)).foregroundStyle(Kleur.tekst).multilineTextAlignment(.leading)
                            Text((meerDanEen && !w.schema.isEmpty ? w.schema + " · " : "") + meervoud(w.oefeningen, "{n} oefening", "{n} oefeningen")).font(.tekst(14)).foregroundStyle(Kleur.dim)
                        }
                        .padding(.horizontal, 14).padding(.vertical, 8).frame(maxWidth: .infinity, minHeight: 52, alignment: .leading)
                        .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).stroke(Kleur.lijn, lineWidth: 1)).contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                }
            }
            ChatKaartNee(tekst: t("Niet nu")) { model.werkBij(sleutel, sessie) { $0["stand"] = "gesloten" } }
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
                ChatKaartRegel(tekst: t("Laden…")).task(id: gekozen.id) {
                    let t = TrainingModel(workout: gekozen.workout)
                    await t.laad(sessie)
                    training = t
                }
            }
        } else {
            ChatKaartKop(tekst: t("Training")); ChatKaartRegel(tekst: t("Deze training staat niet meer in je schema."))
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

    /// De trainingspagina van de app, op het tabblad Training.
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
    /// De sets waar nog iets van ontbreekt: het blad vraagt ernaar, net als op de trainingspagina.
    @State private var vraag: TrainingVraag?
    @State private var naSluiten = false
    /// Het vak waar je in typt: van welke set, en welk getal.
    private struct Plek: Hashable { let set: Int; let pad: WritableKeyPath<SetInvoer, String> }
    @FocusState private var focus: Plek?

    var body: some View {
        let schema = training.slots.filter { !$0.extra }
        // Staat er nog iets op het toestel dat niet bewaard is, dan kan de klant het hier gewoon bewaren.
        if training.afgerond, !training.heeftWijzigingen {
            ChatKaartKop(tekst: keuze.naam)
            ChatKaartRegel(tekst: t("Deze training is vandaag al afgerond."))
            ChatKaartLink(tekst: t("Open de training"), actie: open)
        } else if schema.isEmpty {
            ChatKaartKop(tekst: t("Training")); ChatKaartRegel(tekst: t("Deze training staat niet meer in je schema."))
        } else {
            let i = min(max(0, idx), schema.count - 1), slot = schema[i], laatste = i == schema.count - 1
            let vorige = training.vorige(slot)
            ChatKaartKop(tekst: t("{workout} · oefening {n} van {totaal}", ["workout": keuze.naam, "n": i + 1, "totaal": schema.count]))
            Text(slot.naam).font(.tekst(17, .semibold)).foregroundStyle(Kleur.tekst).fixedSize(horizontal: false, vertical: true)
            let doel = TrainingTekst.doelzin(slot)
            if !doel.isEmpty { ChatKaartRegel(tekst: t("Doel: {doel}", ["doel": doel])) }
            if let uitleg = slot.uitleg, !uitleg.isEmpty {
                Text(uitleg).font(.tekst(15)).foregroundStyle(Kleur.tekst).padding(.leading, 10)
                    .overlay(alignment: .leading) { Rectangle().fill(Kleur.accent).frame(width: 2) }.fixedSize(horizontal: false, vertical: true)
            }
            ChatKaartRegel(tekst: vorige.map { v in t("Vorige keer: {sets}", ["sets": v.sets.map { s in slot.cardio ? TrainingTekst.cardio(s) : setTekst(s) }.joined(separator: " / ")]) } ?? t("Nog geen registratie"))
            VStack(spacing: 6) {
                ForEach(Array(training.sets(slot).enumerated()), id: \.offset) { n, _ in setRij(slot, n) }
            }
            HStack(spacing: 16) {
                if vorige != nil, !slot.cardio { stil(t("Zelfde als vorige keer")) { neemVorigeOver(slot, vorige?.sets ?? []) } }
                stil(slot.cardio ? t("Reeks erbij") : t("Set erbij")) { if training.sets(slot).count < 12 { training.voegSetToe(slot) } }
            }
            let v = volumeTotNu
            if v > 0 { Text(t("Volume tot nu: {volume}", ["volume": ChatTrainingRegels.volumeTekst(v)])).font(.tekst(14)).foregroundStyle(Kleur.accent).monospacedDigit() }
            if let melding { Text(melding).font(.tekst(15)).foregroundStyle(Color(hex: 0xffb8ad)).fixedSize(horizontal: false, vertical: true) }
            HStack(spacing: 8) {
                if i > 0 {
                    Button { melding = nil; naar(i - 1) } label: {
                        Text(t("Vorige")).font(.tekst(15)).foregroundStyle(Kleur.tekst).padding(.horizontal, 16).frame(minHeight: 44)
                            .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).stroke(Kleur.lijn, lineWidth: 1)).contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                }
                Button { if laatste { Task { await rondAf() } } else { melding = nil; naar(i + 1) } } label: {
                    Text(bezig ? t("Bezig…") : laatste ? t("Training afronden") : t("Volgende oefening")).font(.tekst(15, .semibold)).foregroundStyle(Color(hex: 0x0f0f0f))
                        .frame(maxWidth: .infinity, minHeight: 44).background(Kleur.accent).clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                }
                .buttonStyle(.plain).disabled(bezig)
            }
            .padding(.top, 4)
            .sheet(item: $vraag, onDismiss: { if naSluiten { naSluiten = false; Task { await rondAf() } } }) { TrainingVraagBlad(model: training, vraag: $0) { naSluiten = true } }
            // Naast elkaar als het past, anders onder elkaar (zoals flex-wrap in de web-app).
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 16) { onder(laatste) }
                VStack(alignment: .leading, spacing: 0) { onder(laatste) }
            }
        }
    }

    @ViewBuilder private func onder(_ laatste: Bool) -> some View {
        if !laatste { stil(t("Nu al afronden")) { Task { await rondAf() } } }
        Button(action: open) { Text(t("Wisselen of de uitvoering bekijken")).font(.tekst(14)).underline().foregroundStyle(Kleur.dim).multilineTextAlignment(.leading).frame(minHeight: 44).contentShape(Rectangle()) }
            .buttonStyle(.plain)
    }

    /// "60 kg × 8", of "8 herhalingen" zonder gewicht (setTekst in records-model.js).
    private func setTekst(_ s: JSON) -> String {
        let kg = s["weight_kg"].getal ?? 0, reps = s["reps"].getal ?? 0
        return kg > 0 ? t("{kg} kg × {n}", ["kg": TrainingTekst.nl(kg), "n": TrainingTekst.nl(reps)]) : reps == 1 ? t("1 herhaling") : t("{n} herhalingen", ["n": TrainingTekst.nl(reps)])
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

    private func setRij(_ slot: Slot, _ n: Int) -> some View {
        // Dezelfde grijze cijfers als op het blad van de oefening: vorige keer, anders je schema.
        let hint = training.hint(slot, n), sets = training.sets(slot), mist = sets.indices.contains(n) ? sets[n].mist(cardio: slot.cardio) : nil
        return HStack(spacing: 6) {
            Text(slot.cardio ? t("Reeks {n}", ["n": n + 1]) : t("Set {n}", ["n": n + 1])).font(.tekst(14)).foregroundStyle(Kleur.dim).frame(width: 56, alignment: .leading)
            if slot.cardio {
                veld(slot, n, \.min, t("Set {n} minuten", ["n": n + 1]), hint.min, decimaal: true, mist: mist == .minuten); eenheid(t("min"))
                veld(slot, n, \.km, t("Set {n} kilometers", ["n": n + 1]), hint.km, decimaal: true); eenheid(t("km"))
            } else {
                veld(slot, n, \.kg, t("Set {n} gewicht in kilogram", ["n": n + 1]), hint.kg, decimaal: true, mist: mist == .kg); eenheid(t("kg")); eenheid("×")
                veld(slot, n, \.reps, t("Set {n} herhalingen", ["n": n + 1]), hint.reps, decimaal: false, mist: mist == .reps)
            }
        }
    }
    private func eenheid(_ tekst: String) -> some View { Text(tekst).font(.tekst(14)).foregroundStyle(Kleur.dim).fixedSize() }
    /// Zoals op het blad van de oefening: dik geel om het vak waar je in typt, en dun geel om wat ontbreekt zodra je uit die set bent.
    private func veld(_ slot: Slot, _ n: Int, _ pad: WritableKeyPath<SetInvoer, String>, _ label: String, _ voorbeeld: String, decimaal: Bool, mist: Bool = false) -> some View {
        let plek = Plek(set: n, pad: pad), actief = focus == plek, typt = focus?.set == n
        return TextField("", text: Binding(get: { training.sets(slot).indices.contains(n) ? training.sets(slot)[n][keyPath: pad] : "" }, set: { nieuw in
            guard var sets = training.concept.sets[slot.sleutel], sets.indices.contains(n) else { return }
            sets[n][keyPath: pad] = nieuw.trimmingCharacters(in: .whitespaces)
            sets[n].klaar = sets[n].ingevuld(cardio: slot.cardio)
            training.concept.sets[slot.sleutel] = sets
            melding = nil
        }), prompt: !voorbeeld.isEmpty ? Text(voorbeeld).foregroundStyle(TrainingKleur.setVoorbeeld) : mist ? Text(t("vul in")).foregroundStyle(typt ? TrainingKleur.setVoorbeeld : Kleur.accent) : nil)
        .keyboardType(decimaal ? .decimalPad : .numberPad).multilineTextAlignment(.center).monospacedDigit()
        .font(.tekst(16)).foregroundStyle(Kleur.tekst).tint(Kleur.accent).focused($focus, equals: plek)
        .frame(maxWidth: .infinity, minHeight: 44).background(Kleur.kaart).clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).stroke(actief || (mist && !typt) ? Kleur.accent : Kleur.lijn, lineWidth: actief ? 2 : 1))
        .accessibilityLabel(label + (mist ? ", " + t("vul in") : ""))
    }
    private func stil(_ tekst: String, _ actie: @escaping () -> Void) -> some View {
        Button(action: actie) { Text(tekst).font(.tekst(14)).underline().foregroundStyle(Kleur.dim).frame(minHeight: 44).contentShape(Rectangle()) }.buttonStyle(.plain)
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
        // Een set met een vak te weinig verdwijnt nooit stil: eerst vraagt de app wat er ontbreekt.
        let halve = training.halve
        guard halve.isEmpty else { vraag = TrainingVraag(sets: halve); return }
        let sets: [JSON]
        do { sets = try TrainingRegels.bouw(training.slots, training.concept) } catch { melding = error.localizedDescription; return }
        guard !sets.isEmpty else { melding = t("Vul eerst minstens één set in."); return }
        bezig = true
        defer { bezig = false }
        switch await training.rondAf(sessie) {
        case .nieuw(let rij): klaar(rij)
        case .bijgewerkt: break
        case nil: melding = training.fout ?? t("Opslaan is mislukt. Probeer opnieuw.")
        }
    }
}
