// Het blad van één oefening tijdens een workout (het onderste venster van app/workout.html): de tekening met de
// knoppen Uitvoering en Wissel oefening, het doel, vorige keer met de historiek, de sets, de notitie.
// Daaronder de bladen die eruit openen: de historiek, de uitvoering in het groot en de kiezer om te wisselen
// of een oefening toe te voegen.
import SwiftUI

struct TrainingOefenBlad: View {
    @Environment(\.dismiss) private var sluit
    @ObservedObject var model: TrainingModel
    let sleutel: String
    @State private var beeld: OefenBeeld?
    /// De eigen korte video van de oefening, als ze er een heeft: die komt in de plaats van de animatie.
    @State private var video: URL?
    @State private var heeftVideo = false
    @State private var toonHistoriek = false
    @State private var toonUitvoering = false
    @State private var toonWissel = false
    @State private var notitieOpen = false

    private var index: Int? { model.slots.firstIndex { $0.sleutel == sleutel } }

    var body: some View {
        Group {
            if let index { inhoud(model.slots[index], index) }
            else { Color.clear.onAppear { sluit() } }
        }
    }

    private func inhoud(_ slot: Slot, _ index: Int) -> some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                TrainingBladKop(label: "Oefening \(index + 1) van \(model.slots.count)", titel: slot.naam)
                if slot.gewisseld { wisselBanner(slot).padding(.top, 12) }
                media(slot).padding(.top, 12)
                if let noot = slot.oefening.image_note, !noot.isEmpty {
                    Text(noot).font(.tekst(11.5)).foregroundStyle(Kleur.dim).padding(.top, 8)
                }
                if !slot.extra { doelRegel(slot).padding(.top, 12) }
                if let uitleg = slot.uitleg, !uitleg.isEmpty { coachNotitie(slot, uitleg).padding(.top, 10) }
                vorigeKeer(slot).padding(.top, 10)
                TrainingSetLijst(model: model, slot: slot).padding(.top, 6)
                TrainingStippelKnop(tekst: "+ Set toevoegen") { model.voegSetToe(slot) }.padding(.top, 10)
                notitie(slot).padding(.top, 12)
                RustBalk(tot: $model.rustTot).padding(.top, 10)
                Button { sluit() } label: { Text("OPSLAAN EN SLUITEN") }.buttonStyle(HoofdKnop()).padding(.top, 14)
                if slot.gewisseld {
                    Text("Je hebt de oefening gewisseld. Doel en coachnotitie horen bij het oorspronkelijke schema.")
                        .font(.tekst(13)).foregroundStyle(Kleur.dim).padding(.top, 12)
                }
            }
            .padding(.horizontal, 20).padding(.top, 18).padding(.bottom, 24)
        }
        .scrollDismissesKeyboard(.interactively)
        .task(id: slot.oefening.id) {
            video = nil; heeftVideo = false
            if let gevonden = await OefenVideos.voor(slot.oefening.id) {
                heeftVideo = true
                video = await OefenVideos.kortBestand(gevonden)
            }
            if video == nil { beeld = await OefenBeelden.haal(slot.oefening.art) }
        }
        .onAppear { notitieOpen = !(model.concept.notities[slot.sleutel] ?? "").isEmpty }
        .sheet(isPresented: $toonHistoriek) { TrainingHistoriekBlad(model: model, slot: slot).trainingBlad() }
        .sheet(isPresented: $toonUitvoering) { TrainingUitvoeringBlad(oefening: slot.oefening).trainingBlad() }
        .sheet(isPresented: $toonWissel) {
            TrainingOefeningKiezer(lijst: model.kiesbaar, huidig: slot.oefening) { model.wissel(slot, naar: $0) }.trainingBlad()
        }
    }

    private func wisselBanner(_ slot: Slot) -> some View {
        HStack(spacing: 8) {
            Text("GEWISSELD").font(.tekst(9.3)).tracking(1.9).foregroundStyle(Kleur.accent).fixedSize()
            Text("Origineel: \(slot.origineelNaam ?? "")").font(.tekst(13)).foregroundStyle(Kleur.tekst).lineLimit(2)
            Spacer(minLength: 4)
            Button { model.zetWisselTerug(slot) } label: {
                Text("Terugzetten").font(.tekst(12)).underline().foregroundStyle(Kleur.dim).frame(minHeight: 44).contentShape(Rectangle())
            }
            .buttonStyle(.plain)
        }
        .padding(.horizontal, 12)
        .background(Kleur.accent.opacity(0.08)).clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).stroke(Kleur.accent, lineWidth: 1))
    }

    /// De tekening links (tik om ze groot te zien), rechts de spiergroepen en de knoppen.
    private func media(_ slot: Slot) -> some View {
        let o = slot.oefening
        let spieren = ([o.spiergroep ?? ""] + (o.secundair ?? [])).filter { !$0.isEmpty }.joined(separator: " · ")
        return HStack(alignment: .top, spacing: 12) {
            Group {
                if let video {
                    Button { toonUitvoering = true } label: { OefenKorteVideo(bestand: video) }
                        .buttonStyle(.plain).accessibilityLabel("Uitvoering van \(o.name_nl) groter bekijken")
                } else if let beeld {
                    Button { toonUitvoering = true } label: { AansluitenOefenBeeld(beeld: beeld).padding(6) }
                        .buttonStyle(.plain).accessibilityLabel("Uitvoering van \(o.name_nl) groter bekijken")
                } else {
                    VStack(spacing: 8) {
                        Text(TrainingTekst.emoji(o.spiergroep)).font(.system(size: 30))
                        Text(((o.equipment ?? "").isEmpty ? "Demo" : o.equipment!).uppercased()).font(.tekst(9.5)).tracking(1.6).foregroundStyle(Kleur.dim)
                            .multilineTextAlignment(.center).lineLimit(2).minimumScaleFactor(0.7).padding(.horizontal, 4)
                    }
                    .accessibilityHidden(true)
                }
            }
            .frame(width: 112, height: 112)
            .background(video != nil ? Color.white : Kleur.veld).clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))

            VStack(alignment: .leading, spacing: 6) {
                if !spieren.isEmpty { Text(spieren).font(.tekst(12.5)).foregroundStyle(Kleur.dim).padding(.bottom, 2) }
                if beeld != nil || heeftVideo {
                    Button { toonUitvoering = true } label: { mediaKnop("Uitvoering", Kleur.accent) }
                        .buttonStyle(.plain)
                        .overlay(RoundedRectangle(cornerRadius: 9, style: .continuous).stroke(Kleur.accent, lineWidth: 1))
                }
                if slot.extra {
                    Button { model.verwijderExtra(slot); sluit() } label: { mediaKnop("Oefening verwijderen", Kleur.dim) }.buttonStyle(.plain)
                } else {
                    Button { toonWissel = true } label: { mediaKnop("⇄ Wissel oefening", Kleur.dim) }.buttonStyle(.plain)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
    }

    private func mediaKnop(_ tekst: String, _ kleur: Color) -> some View {
        Text(tekst.uppercased()).font(.tekst(11, .semibold)).tracking(1.3).foregroundStyle(kleur).lineLimit(1).minimumScaleFactor(0.7)
            .frame(maxWidth: .infinity, minHeight: 44).padding(.horizontal, 8)
            .background(Kleur.veld).clipShape(RoundedRectangle(cornerRadius: 9, style: .continuous)).contentShape(Rectangle())
    }

    /// "3 × 5 @ 107.5 kg", met het RPE-doel en de rusttijd uit het schema erbij.
    private func doelRegel(_ slot: Slot) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 14) {
            Text(TrainingTekst.doel(slot) + (slot.kgDoel.map { " @ \(TrainingTekst.js($0)) kg" } ?? ""))
                .font(.tekst(16, .semibold)).foregroundStyle(Kleur.accent)
            if let rpe = slot.rpeDoel { Text("RPE \(TrainingTekst.js(rpe))").font(.tekst(12.5)).foregroundStyle(Kleur.dim) }
            if let rust = slot.rust, rust > 0 {
                Spacer(minLength: 0)
                Button { model.startRust(slot) } label: {
                    Text("Rust \(rust / 60):\(String(format: "%02d", rust % 60))").font(.tekst(12.5, .medium)).foregroundStyle(Kleur.dim)
                        .padding(.horizontal, 12).frame(minHeight: 44)
                        .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).stroke(Kleur.lijn, lineWidth: 1)).contentShape(Rectangle())
                }
                .buttonStyle(.plain).accessibilityLabel("Start de rusttijd van \(rust) seconden")
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .contain).accessibilityLabel("Doel vandaag")
    }

    private func coachNotitie(_ slot: Slot, _ tekst: String) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text((slot.gewisseld ? "Coach · origineel \(slot.origineelNaam ?? "")" : "Coach").uppercased()).font(.tekst(8.8)).tracking(1.8).foregroundStyle(Kleur.accent)
            Text(tekst).font(.tekst(13)).foregroundStyle(Kleur.tekst).lineSpacing(3)
        }
        .padding(.vertical, 6).padding(.horizontal, 12).frame(maxWidth: .infinity, alignment: .leading)
        .overlay(alignment: .leading) { Rectangle().fill(Kleur.accent).frame(width: 2) }
    }

    private func vorigeKeer(_ slot: Slot) -> some View {
        let tekst: String
        if let fout = model.historieFout { tekst = fout }
        else if let v = model.vorige(slot) { tekst = "\(v.datum) · " + v.sets.map { TrainingTekst.set($0) }.joined(separator: " / ") }
        else { tekst = "Nog geen registratie" }
        return HStack(alignment: .top, spacing: 10) {
            VStack(alignment: .leading, spacing: 2) {
                Text("VORIGE KEER").font(.tekst(8.8)).tracking(1.8).foregroundStyle(Kleur.dim)
                Text(tekst).font(.tekst(13)).foregroundStyle(Kleur.dim).lineSpacing(3)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .accessibilityElement(children: .combine).accessibilityLabel("Vorige prestatie: \(tekst)")
            Button { toonHistoriek = true } label: {
                Image(systemName: "calendar").font(.system(size: 17)).foregroundStyle(Kleur.dim).frame(width: 44, height: 44)
                    .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).stroke(Kleur.lijn, lineWidth: 1)).contentShape(Rectangle())
            }
            .buttonStyle(.plain).accessibilityLabel("Historiek van \(slot.naam)")
        }
    }

    /// De notitie klapt open; staat er al iets, dan is ze open.
    private func notitie(_ slot: Slot) -> some View {
        VStack(spacing: 0) {
            Button { notitieOpen.toggle() } label: {
                HStack {
                    Text("NOTITIE").font(.tekst(11)).tracking(1.4).foregroundStyle(Kleur.dim)
                    Spacer()
                    Text(notitieOpen ? "–" : "+").font(.tekst(18)).foregroundStyle(Kleur.accent)
                }
                .padding(.horizontal, 14).frame(minHeight: 44).contentShape(Rectangle())
            }
            .buttonStyle(.plain).accessibilityLabel("Notitie").accessibilityValue(notitieOpen ? "open" : "dicht")
            if notitieOpen {
                TextField("Bijv. voelde zwaar, tempo aangepast", text: Binding(get: { model.concept.notities[slot.sleutel] ?? "" }, set: { model.concept.notities[slot.sleutel] = String($0.prefix(1900)) }), axis: .vertical)
                    .font(.tekst(16)).foregroundStyle(Kleur.tekst).tint(Kleur.accent).lineLimit(2...5)
                    .padding(10).background(Kleur.veld).clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                    .padding(.horizontal, 12).padding(.bottom, 12)
                    .accessibilityLabel("Notitie bij deze oefening")
            }
        }
        .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).stroke(Kleur.lijn, lineWidth: 1))
    }
}

// MARK: - De sets

private struct TrainingSetLijst: View {
    @ObservedObject var model: TrainingModel
    let slot: Slot

    var body: some View {
        let aantal = model.sets(slot).count
        VStack(spacing: 0) {
            HStack(spacing: 8) {
                Color.clear.frame(width: 24, height: 1)
                Text(slot.cardio ? "MIN" : "REPS").frame(maxWidth: .infinity)
                Text(slot.cardio ? "KM" : "KG").frame(maxWidth: .infinity)
                Text("RPE").frame(width: 58)
                if aantal > slot.sets { Color.clear.frame(width: 40, height: 1) }
            }
            .font(.tekst(8.8)).tracking(1.8).foregroundStyle(TrainingKleur.dimmer).padding(.vertical, 4)
            .accessibilityHidden(true)
            ForEach(0..<aantal, id: \.self) { i in
                TrainingSetRij(model: model, slot: slot, i: i, metVerwijder: aantal > slot.sets)
                if i < aantal - 1 { Rectangle().fill(TrainingKleur.rand).frame(height: 1) }
            }
        }
    }
}

private struct TrainingSetRij: View {
    @ObservedObject var model: TrainingModel
    let slot: Slot
    let i: Int
    let metVerwijder: Bool

    private func veld(_ pad: WritableKeyPath<SetInvoer, String>) -> Binding<String> {
        Binding(get: { model.concept.sets[slot.sleutel].flatMap { $0.indices.contains(i) ? $0[i][keyPath: pad] : nil } ?? "" },
                set: { nieuw in if model.concept.sets[slot.sleutel]?.indices.contains(i) == true { model.concept.sets[slot.sleutel]?[i][keyPath: pad] = nieuw } })
    }

    var body: some View {
        let hint = model.hint(slot, i)
        HStack(spacing: 8) {
            Text("\(i + 1)").font(.tekst(11.5, .bold)).foregroundStyle(Kleur.dim).frame(width: 24, alignment: .leading)
            if slot.cardio {
                TrainingStapVeld(tekst: veld(\.min), hint: hint.min, naam: "min", stap: 1, heel: false, label: "Set \(i + 1) minuten")
                TrainingStapVeld(tekst: veld(\.km), hint: hint.km, naam: "km", stap: 0.5, heel: false, label: "Set \(i + 1) kilometers")
            } else {
                TrainingStapVeld(tekst: veld(\.reps), hint: hint.reps, naam: "reps", stap: 1, heel: true, label: "Set \(i + 1) herhalingen")
                TrainingStapVeld(tekst: veld(\.kg), hint: hint.kg, naam: "kg", stap: 2.5, heel: false, label: "Set \(i + 1) gewicht in kilogram")
            }
            TrainingRpeKiezer(waarde: veld(\.rpe), label: "Set \(i + 1) RPE")
            if metVerwijder {
                if i >= slot.sets {
                    Button { model.haalSetWeg(slot, i) } label: {
                        Image(systemName: "xmark").font(.system(size: 14)).foregroundStyle(TrainingKleur.dimmer).frame(width: 40, height: 44).contentShape(Rectangle())
                    }
                    .buttonStyle(.plain).accessibilityLabel("Set \(i + 1) verwijderen")
                } else { Color.clear.frame(width: 40, height: 1) }
            }
        }
        .padding(.vertical, 9)
        // Eén tik op de rij (naast de velden) neemt de grijze voorbeeldwaarde over voor wat nog leeg is.
        .contentShape(Rectangle())
        .onTapGesture { model.neemHintOver(slot, i) }
    }
}

/// Een getalveld met rechts twee pijltjes (omhoog, omlaag), zoals de getalvelden van de web-app. Een leeg veld
/// toont de voorbeeldwaarde in het grijs; de pijltjes vertrekken van die waarde.
private struct TrainingStapVeld: View {
    @Binding var tekst: String
    let hint: String
    let naam: String
    let stap: Double
    let heel: Bool
    let label: String
    @FocusState private var actief: Bool

    private func verzet(_ richting: Double) {
        let leeg = tekst.trimmingCharacters(in: .whitespaces).isEmpty
        // Een leeg veld neemt eerst de voorbeeldwaarde over; daarna telt elke tik een stap.
        if leeg, let voorbeeld = Getal.lees(hint) { tekst = Getal.veld(voorbeeld); return }
        let nu = Getal.lees(tekst) ?? 0
        let nieuw = max(heel ? 1 : 0, ((nu + richting * stap) * 100).rounded() / 100)
        tekst = Getal.veld(nieuw)
    }

    var body: some View {
        HStack(spacing: 0) {
            TextField("", text: $tekst, prompt: Text(hint.isEmpty ? naam : hint).foregroundColor(TrainingKleur.dimmer))
                .keyboardType(heel ? .numberPad : .decimalPad).multilineTextAlignment(.center)
                .font(.tekst(17)).foregroundStyle(Kleur.tekst).tint(Kleur.accent)
                .focused($actief).frame(maxWidth: .infinity, minHeight: 46).padding(.leading, 6)
                .accessibilityLabel(label)
            VStack(spacing: 2) {
                Image(systemName: "chevron.up")
                Image(systemName: "chevron.down")
            }
            .font(.system(size: 10, weight: .semibold)).foregroundStyle(Kleur.dim)
            .frame(width: 34, height: 46).contentShape(Rectangle())
            // Eén tikvlak van 46 punten hoog: de bovenste helft telt op, de onderste af.
            .gesture(SpatialTapGesture().onEnded { tik in verzet(tik.location.y < 23 ? 1 : -1) })
            .accessibilityElement()
            .accessibilityLabel("\(label), pijltjes")
            .accessibilityValue(tekst.isEmpty ? "leeg" : tekst)
            .accessibilityAdjustableAction { richting in verzet(richting == .increment ? 1 : -1) }
        }
        .background(Kleur.veld).clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 8, style: .continuous).stroke(actief ? Kleur.accent : Kleur.lijn, lineWidth: actief ? 2 : 1))
    }
}

/// De RPE van een set: een keuzelijst van 1 tot 10 in halve stappen, of leeg.
private struct TrainingRpeKiezer: View {
    @Binding var waarde: String
    let label: String

    private static let keuzes: [String] = stride(from: 10.0, through: 1.0, by: -0.5).map { Getal.veld($0) }

    var body: some View {
        Menu {
            Button("Geen RPE") { waarde = "" }
            ForEach(Self.keuzes, id: \.self) { keuze in Button(keuze) { waarde = keuze } }
        } label: {
            Text(waarde.isEmpty ? "–" : waarde).font(.tekst(17, .semibold)).foregroundStyle(waarde.isEmpty ? Kleur.dim : Kleur.accent)
                .frame(width: 58, height: 46)
                .background(Kleur.veld).clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 8, style: .continuous).stroke(Kleur.lijn, lineWidth: 1))
                .contentShape(Rectangle())
        }
        .accessibilityLabel(label).accessibilityValue(waarde.isEmpty ? "leeg" : waarde)
    }
}

/// De rusttijd uit het schema, als de klant ze start.
private struct RustBalk: View {
    @Binding var tot: Date?
    /// De klok tikt alleen als de training in beeld is; de eindtijd blijft staan, dus ze klopt weer zodra ze terugkomt.
    @Environment(\.inBeeld) private var inBeeld
    var body: some View {
        if let tot {
            TimelineView(.periodic(from: .now, by: inBeeld ? 1 : 3600)) { tijd in
                let rest = Int(max(0, tot.timeIntervalSince(tijd.date)).rounded(.up))
                HStack {
                    Text(rest > 0 ? "Rust: \(rest / 60):\(String(format: "%02d", rest % 60))" : "Rust voorbij").font(.tekst(16, .semibold)).foregroundStyle(rest > 0 ? Kleur.tekst : Kleur.accent).monospacedDigit()
                    Spacer()
                    Button("Sluit") { self.tot = nil }.font(.tekst(15, .medium)).foregroundStyle(Kleur.accent).frame(minWidth: 44, minHeight: 44)
                }
                .padding(.horizontal, 12)
                .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).stroke(Kleur.lijn, lineWidth: 1))
            }
        }
    }
}

// MARK: - Historiek

struct TrainingHistoriekBlad: View {
    @ObservedObject var model: TrainingModel
    let slot: Slot

    var body: some View {
        let sessies = model.historiek(slot), record = TrainingRegels.zwaarste(sessies)
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                TrainingBladKop(label: "Historiek", titel: slot.naam)
                if let fout = model.historieFout { leeg(fout) }
                if let record {
                    VStack(alignment: .leading, spacing: 4) {
                        Text("ZWAARSTE SET").font(.tekst(8.8)).tracking(1.8).foregroundStyle(Kleur.accent)
                        Text("\(TrainingTekst.js(record.reps)) × \(TrainingTekst.js(record.kg)) kg op \(record.datum)").font(.tekst(13.5)).foregroundStyle(Kleur.tekst)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 14).padding(.vertical, 12)
                    .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).stroke(Kleur.accent, lineWidth: 1))
                    .padding(.top, 14).padding(.bottom, 4)
                }
                if sessies.isEmpty {
                    if model.historieFout == nil { leeg("Je hebt deze oefening nog niet gelogd. Na je eerste keer verschijnt hier je opbouw.") }
                } else {
                    ForEach(Array(sessies.enumerated()), id: \.offset) { i, sessie in
                        VStack(alignment: .leading, spacing: 6) {
                            Text(sessie.datum).font(.tekst(11)).tracking(1.1).foregroundStyle(Kleur.dim)
                            Text(sessie.sets.map { TrainingTekst.set($0) }.joined(separator: " / ")).font(.tekst(14)).foregroundStyle(Kleur.tekst).lineSpacing(4)
                        }
                        .frame(maxWidth: .infinity, alignment: .leading).padding(.vertical, 12)
                        if i < sessies.count - 1 { Rectangle().fill(TrainingKleur.rand).frame(height: 1) }
                    }
                }
            }
            .padding(.horizontal, 20).padding(.top, 18).padding(.bottom, 24)
        }
    }

    private func leeg(_ tekst: String) -> some View {
        Text(tekst).font(.tekst(14.5)).foregroundStyle(Kleur.dim).multilineTextAlignment(.center)
            .frame(maxWidth: .infinity).padding(.vertical, 28).padding(.horizontal, 16)
    }
}

// MARK: - De uitvoering in het groot

struct TrainingUitvoeringBlad: View {
    let oefening: Oefening
    @State private var beeld: OefenBeeld?
    /// De eigen video van MDK met haar tekst; zonder blijft het de animatie of de tekening.
    @State private var video: OefenVideo?
    @State private var kort: URL?
    @State private var gezocht = false

    /// Een tekening van Workout Guide vraagt een zichtbare bronvermelding (CC BY-SA 4.0); een eigen figuur niet.
    private var bron: Bool { video == nil && beeld?.soort == .tekening && !(oefening.art ?? "").hasPrefix("mdk-") }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                TrainingBladKop(label: "Uitvoering", titel: oefening.name_nl)
                if let video {
                    if video.uitleg {
                        OefenUitlegVideo(adres: video.uitlegAdres).padding(.top, 10)
                    } else {
                        vierkant { if let kort { OefenKorteVideo(bestand: kort) } else { ProgressView().tint(Kleur.accent) } }
                    }
                    if let tekst = video.tekst, !tekst.leeg { OefenUitlegTekst(tekst: tekst, titel: oefening.name_nl).padding(.top, 16) }
                } else {
                    vierkant { if let beeld { AansluitenOefenBeeld(beeld: beeld).padding(12) } else if !gezocht { ProgressView().tint(Kleur.accent) } }
                    if let noot = oefening.image_note, !noot.isEmpty {
                        Text(noot).font(.tekst(12.5)).foregroundStyle(Kleur.dim).lineSpacing(3).padding(.top, 10)
                    }
                    if bron {
                        Text("Illustratie: Bryl Lim ([Workout Guide](https://github.com/bryllim/workout-guide)), naar [Everkinetic](https://github.com/everkinetic/data). Aangepast voor deze app. [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/deed.nl)")
                            .font(.tekst(10.5)).foregroundStyle(TrainingKleur.dimmer).tint(TrainingKleur.dimmer).lineSpacing(3).padding(.top, 12)
                    }
                }
            }
            .padding(.horizontal, 20).padding(.top, 18).padding(.bottom, 24)
        }
        // Het blad staat boven het tabblad: wat erin beweegt, mag bewegen.
        .environment(\.inBeeld, true)
        .task {
            if let gevonden = await OefenVideos.voor(oefening.id) {
                video = gevonden
                if !gevonden.uitleg { kort = await OefenVideos.kortBestand(gevonden) }
            } else {
                beeld = await OefenBeelden.haal(oefening.art)
            }
            gezocht = true
        }
    }

    /// Het vierkante kader van de korte video of de tekening.
    private func vierkant<Inhoud: View>(@ViewBuilder _ inhoud: () -> Inhoud) -> some View {
        Group { inhoud() }
            .frame(maxWidth: 320).aspectRatio(1, contentMode: .fit).frame(maxWidth: .infinity)
            .background((video != nil ? Color.white : Kleur.veld).clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous)).frame(maxWidth: 320))
            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
            .padding(.top, 10)
    }
}

// MARK: - Een oefening kiezen (wisselen of toevoegen)

/// Met `huidig` kiest de klant een alternatief voor vandaag; zonder kiest hij een oefening om toe te voegen.
struct TrainingOefeningKiezer: View {
    @Environment(\.dismiss) private var sluit
    let lijst: [Oefening]
    let huidig: Oefening?
    let kies: (Oefening) -> Void
    @State private var vraag = ""
    @State private var treffers: [Oefening] = []
    @FocusState private var zoekt: Bool

    private func zoek() {
        let anderen = huidig.map { h in lijst.filter { $0.id != h.id } } ?? lijst
        let q = vraag.trimmingCharacters(in: .whitespaces)
        let uit: [Oefening]
        if !q.isEmpty { uit = TrainingZoek.zoek(anderen, q) }
        // Zonder zoekvraag: eerst de oefeningen voor dezelfde spiergroep, want daar zit het alternatief meestal.
        else if let huidig { uit = anderen.filter { $0.spiergroep == huidig.spiergroep } + anderen.filter { $0.spiergroep != huidig.spiergroep } }
        else { uit = anderen }
        treffers = Array(uit.prefix(60))
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Group {
                if let huidig {
                    TrainingBladKop(label: "Wissel oefening", titel: "Kies alternatief")
                    (Text("Vervangt ") + Text(huidig.name_nl).foregroundColor(Kleur.accent).fontWeight(.semibold) + Text(" voor vandaag. Zelfde sets en reps blijven gelden."))
                        .font(.tekst(13)).foregroundStyle(Kleur.dim).padding(.top, 6).padding(.bottom, 14)
                } else {
                    TrainingBladKop(titel: "Oefening toevoegen").padding(.bottom, 10)
                }
                TextField("", text: $vraag, prompt: Text("Zoek op naam, spier of materiaal").foregroundColor(TrainingKleur.dimmer))
                    .font(.tekst(16)).foregroundStyle(Kleur.tekst).tint(Kleur.accent).autocorrectionDisabled().textInputAutocapitalization(.never)
                    .submitLabel(.search).focused($zoekt)
                    .padding(.horizontal, 12).frame(minHeight: 46)
                    .background(Kleur.veld).clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                    .overlay(RoundedRectangle(cornerRadius: 8, style: .continuous).stroke(Kleur.lijn, lineWidth: 1))
                    .accessibilityLabel("Zoek op naam, spier of materiaal")
            }
            .padding(.horizontal, 20)
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 0) {
                    if treffers.isEmpty {
                        Text("Geen oefening gevonden.").font(.tekst(14.5)).foregroundStyle(Kleur.dim).frame(maxWidth: .infinity).padding(.vertical, 28)
                    }
                    ForEach(treffers) { o in
                        Button { kies(o); sluit() } label: {
                            HStack(spacing: 12) {
                                TrainingIcoon(teken: TrainingTekst.emoji(o.spiergroep), zijde: 34)
                                VStack(alignment: .leading, spacing: 1) {
                                    Text(o.name_nl).font(.tekst(14.5, .medium)).foregroundStyle(Kleur.tekst).multilineTextAlignment(.leading)
                                    Text([o.spiergroep, o.equipment].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · ")).font(.tekst(11.5)).foregroundStyle(Kleur.dim)
                                }
                                Spacer(minLength: 0)
                            }
                            .padding(.vertical, 10).padding(.horizontal, 6).frame(minHeight: 44).contentShape(Rectangle())
                        }
                        .buttonStyle(.plain).accessibilityLabel("\(o.name_nl) kiezen")
                    }
                }
                .padding(.horizontal, 14).padding(.top, 10).padding(.bottom, 24)
            }
            .scrollDismissesKeyboard(.interactively)
        }
        .padding(.top, 18)
        .onAppear { zoek() }
        .onChange(of: vraag) { _, _ in zoek() }
    }
}
