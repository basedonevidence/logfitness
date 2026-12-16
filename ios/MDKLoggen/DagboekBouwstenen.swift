// Bouwstenen voor het dagboek, de weekreflectie, de metingen en de feedback: dezelfde velden, schalen, keuzes,
// uitklapblokken en meldingen als op die pagina's van de web-app (app/daglog.html, weeklog.html, metingen.html).
import SwiftUI

enum DagboekStijl {
    /// --text-dimmer van de web-app.
    static let dimmer = Color(hex: 0x8c8c8c)
    static let veldRand = Color.white.opacity(0.18)
    static let ok = Color(hex: 0x94dbaa)
    static let brussel = TimeZone(identifier: "Europe/Brussels") ?? .current
    static var kalender: Calendar { var k = Calendar(identifier: .gregorian); k.timeZone = brussel; k.locale = Opmaak.locale; return k }
}

/// Datums zoals de web-app ze schrijft.
enum DagboekDatum {
    private static func vorm(_ patroon: String) -> DateFormatter {
        let f = DateFormatter(); f.locale = Opmaak.locale; f.calendar = DagboekStijl.kalender; f.timeZone = DagboekStijl.brussel; f.dateFormat = patroon
        return f
    }
    private static func schrijf(_ iso: String, _ patroon: String) -> String {
        guard let d = Opmaak.dag(String(iso.prefix(10))) else { return iso }
        return vorm(patroon).string(from: d).replacingOccurrences(of: ".", with: "")
    }
    /// "11 dec 2026" (formatDate in de web-app).
    static func kort(_ iso: String) -> String { schrijf(iso, "d MMM yyyy") }
    /// "vrijdag 11 december" (de check-in).
    static func lang(_ iso: String) -> String { schrijf(iso, "EEEE d MMMM") }
    /// "do 10 dec 2026" (de metingen).
    static func metDag(_ iso: String) -> String { schrijf(iso, "EEE d MMM yyyy") }
    /// "11-12-2026" (een datumveld).
    static func veld(_ iso: String) -> String { schrijf(iso, "dd-MM-yyyy") }
    /// "11/12" (de dagkiezer van het datapaneel).
    static func dagMaand(_ iso: String) -> String { schrijf(iso, "dd/MM") }

    static func plus(_ iso: String, dagen: Int) -> String {
        guard let d = Opmaak.dag(iso), let nieuw = DagboekStijl.kalender.date(byAdding: .day, value: dagen, to: d) else { return iso }
        return Opmaak.iso(nieuw)
    }
    static var vandaag: String { Opmaak.iso(Date()) }

    /// De ISO-week "JJJJ-Www" van een dag, zoals de kolom `week` van weekly_summaries.
    static func isoWeek(_ iso: String) -> String? {
        guard let d = Opmaak.dag(iso) else { return nil }
        var k = Calendar(identifier: .iso8601); k.timeZone = DagboekStijl.brussel
        let delen = k.dateComponents([.yearForWeekOfYear, .weekOfYear], from: d)
        guard let jaar = delen.yearForWeekOfYear, let week = delen.weekOfYear else { return nil }
        return String(format: "%04d-W%02d", jaar, week)
    }
}

/// Een concept op het toestel, per gebruiker en per dag of week: wat ingevuld maar nog niet verstuurd is.
enum DagboekConcept {
    static func lees(_ sleutel: String) -> [String: String]? { UserDefaults.standard.dictionary(forKey: sleutel) as? [String: String] }
    static func bewaar(_ sleutel: String, _ waarden: [String: String]) { UserDefaults.standard.set(waarden, forKey: sleutel) }
    static func wis(_ sleutel: String) { UserDefaults.standard.removeObject(forKey: sleutel) }
    /// Concepten per dag ouder dan 30 dagen opruimen (de datum staat achteraan in de sleutel).
    static func ruimOp(voorvoegsel: String) {
        let grens = DagboekDatum.plus(DagboekDatum.vandaag, dagen: -30)
        for sleutel in UserDefaults.standard.dictionaryRepresentation().keys where sleutel.hasPrefix(voorvoegsel) && String(sleutel.dropFirst(voorvoegsel.count)) < grens {
            UserDefaults.standard.removeObject(forKey: sleutel)
        }
    }
}

enum DagboekGetal {
    /// Een getalveld bewaren zoals het getalveld van de web-app het doet: met een punt als decimaalteken.
    static func bewaar(_ tekst: String) -> String { tekst.trimmingCharacters(in: .whitespacesAndNewlines).replacingOccurrences(of: ",", with: ".") }
    /// Een bewaard getal tonen met een komma.
    static func toon(_ tekst: String) -> String { tekst.replacingOccurrences(of: ".", with: ",") }
    /// Afgerond op één decimaal, met een komma (fmt in pagina-metingen.js).
    static func kort(_ n: Double) -> String {
        let r = (n * 10).rounded() / 10
        return (r == r.rounded() ? String(Int(r)) : String(r)).replacingOccurrences(of: ".", with: ",")
    }
}

extension View {
    /// Een invoerveld van de web-app: donker vlak met een dunne rand en ronde hoeken.
    func dagboekVeld(minHoogte: CGFloat = 52) -> some View {
        self.font(.tekst(17)).foregroundStyle(Kleur.tekst).tint(Kleur.accent)
            .padding(.horizontal, 16).frame(minHeight: minHoogte)
            .background(Kleur.veld).clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(DagboekStijl.veldRand, lineWidth: 1))
    }
}

struct DagboekLabel: View {
    let tekst: String
    var hulp: String? = nil
    var body: some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(tekst).font(.tekst(14.5)).foregroundStyle(Kleur.dim)
            if let hulp { Text(hulp).font(.tekst(12.5)).foregroundStyle(DagboekStijl.dimmer).fixedSize(horizontal: false, vertical: true) }
        }
        .frame(maxWidth: .infinity, alignment: .leading).padding(.top, 14)
    }
}

/// Een veld van één regel met zijn label.
struct DagboekTekstVeld: View {
    let label: String?
    var hulp: String? = nil
    let voorbeeld: String
    @Binding var tekst: String
    var toetsen: UIKeyboardType = .default
    var naam: String? = nil

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            if let label { DagboekLabel(tekst: label, hulp: hulp) }
            TextField("", text: $tekst, prompt: Text(voorbeeld).foregroundColor(DagboekStijl.dimmer))
                .keyboardType(toetsen).autocorrectionDisabled(toetsen != .default)
                .dagboekVeld().accessibilityLabel(naam ?? label ?? voorbeeld)
        }
    }
}

/// Een veld van meerdere regels (textarea), hoogstens 2000 tekens zoals de server toelaat.
struct DagboekLangVeld: View {
    let label: String
    var hulp: String? = nil
    let voorbeeld: String
    @Binding var tekst: String

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            DagboekLabel(tekst: label, hulp: hulp)
            TextField("", text: Binding(get: { tekst }, set: { tekst = String($0.prefix(2000)) }), prompt: Text(voorbeeld).foregroundColor(DagboekStijl.dimmer), axis: .vertical)
                .lineLimit(3...8).padding(.vertical, 14).dagboekVeld(minHoogte: 96).accessibilityLabel(label)
        }
    }
}

/// Een schaal van 1 tot 10: ronde knoppen; nog eens tikken maakt de keuze weer leeg.
struct DagboekSchaal: View {
    let label: String
    let links: String
    let rechts: String
    @Binding var waarde: String

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            DagboekLabel(tekst: label)
            LazyVGrid(columns: [GridItem(.adaptive(minimum: 44, maximum: 44), spacing: 5)], alignment: .leading, spacing: 5) {
                ForEach(1...10, id: \.self) { n in
                    let gekozen = waarde == String(n)
                    Button { waarde = gekozen ? "" : String(n) } label: {
                        Text("\(n)").font(.tekst(13, .semibold)).foregroundStyle(gekozen ? Color(hex: 0x0f0f0f) : Kleur.dim)
                            .frame(width: 44, height: 44).background(gekozen ? Kleur.accent : Kleur.veld).clipShape(Circle())
                            .overlay(Circle().stroke(gekozen ? Kleur.accent : Color(hex: 0x2a2a2a), lineWidth: 1))
                    }
                    .buttonStyle(.plain).accessibilityLabel("\(label): \(n) van 10").accessibilityAddTraits(gekozen ? .isSelected : [])
                }
            }
            HStack { Text(links); Spacer(); Text(rechts) }.font(.tekst(11.5)).foregroundStyle(DagboekStijl.dimmer)
        }
    }
}

/// Een keuzelijst onder elkaar; nog eens tikken maakt de keuze weer leeg. Bewaard wordt `waarde`, getoond `tekst`.
struct DagboekKeuze: View {
    let label: String
    let opties: [(waarde: String, tekst: String)]
    @Binding var waarde: String

    init(label: String, opties: [String], waarde: Binding<String>) { self.label = label; self.opties = opties.map { ($0, $0) }; self._waarde = waarde }
    init(label: String, paren: [(waarde: String, tekst: String)], waarde: Binding<String>) { self.label = label; self.opties = paren; self._waarde = waarde }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            DagboekLabel(tekst: label)
            ForEach(opties, id: \.waarde) { optie in
                let gekozen = waarde == optie.waarde
                Button { waarde = gekozen ? "" : optie.waarde } label: {
                    Text(optie.tekst).font(.tekst(15)).foregroundStyle(Kleur.tekst).multilineTextAlignment(.leading)
                        .frame(maxWidth: .infinity, minHeight: 46, alignment: .leading).padding(.horizontal, 14)
                        .background(gekozen ? Kleur.accent.opacity(0.08) : Kleur.veld).clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                        .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).stroke(gekozen ? Kleur.accent : Color(hex: 0x2a2a2a), lineWidth: gekozen ? 1.5 : 1))
                }
                .buttonStyle(.plain).accessibilityLabel("\(label): \(optie.tekst)").accessibilityAddTraits(gekozen ? .isSelected : [])
            }
        }
    }
}

/// Een uitklapblok ("▶ Titel · optioneel"), zoals <details> in de web-app.
struct DagboekUitklap<Inhoud: View>: View {
    let titel: String
    var optioneel = true
    @Binding var open: Bool
    @ViewBuilder var inhoud: () -> Inhoud

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Button { withAnimation(.easeOut(duration: 0.18)) { open.toggle() } } label: {
                HStack(alignment: .firstTextBaseline, spacing: 6) {
                    Image(systemName: "arrowtriangle.right.fill").font(.system(size: 10)).foregroundStyle(Kleur.accent).rotationEffect(.degrees(open ? 90 : 0))
                    (Text(titel).font(.tekst(17, .semibold)).foregroundColor(Kleur.tekst)
                     + Text(optioneel ? " · optioneel" : "").font(.tekst(12.5)).foregroundColor(Kleur.dim))
                        .multilineTextAlignment(.leading)
                    Spacer(minLength: 0)
                }
                .frame(minHeight: 48).contentShape(Rectangle())
            }
            .buttonStyle(.plain).accessibilityLabel(titel + (optioneel ? ", optioneel" : "")).accessibilityValue(open ? "open" : "dicht")
            if open { VStack(alignment: .leading, spacing: 0) { inhoud() }.padding(.top, 2) }
        }
    }
}

/// Een deel van een formulier: een lijn erboven en ruimte, zoals `.mdk-main form .kaart` in de web-app.
struct DagboekSectie<Inhoud: View>: View {
    @ViewBuilder var inhoud: () -> Inhoud
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Rectangle().fill(Kleur.lijn).frame(height: 1)
            VStack(alignment: .leading, spacing: 0) { inhoud() }.padding(.vertical, 24)
        }
        .padding(.top, 12)
    }
}

/// De gele titel van een sectie in de check-in.
struct DagboekSectieTitel: View {
    let tekst: String
    var body: some View {
        Text(tekst.uppercased()).font(.tekst(11.5, .semibold)).tracking(2.5).foregroundStyle(Kleur.accent)
            .frame(maxWidth: .infinity, alignment: .leading).padding(.bottom, 4).accessibilityAddTraits(.isHeader)
    }
}

/// Een gewone tussenkop (h2 in de web-app).
struct DagboekTussenkop: View {
    let tekst: String
    var body: some View {
        Text(tekst).font(.tekst(20, .bold)).foregroundStyle(Kleur.tekst).frame(maxWidth: .infinity, alignment: .leading).accessibilityAddTraits(.isHeader)
    }
}

enum DagboekMeldingSoort { case info, ok, fout }

struct DagboekMeldingTekst: Equatable {
    var tekst: String
    var soort: DagboekMeldingSoort
}

/// Een melding in een kader: grijs (info), groen (gelukt) of rood (fout).
struct DagboekMelding: View {
    let melding: DagboekMeldingTekst?
    var body: some View {
        if let melding, !melding.tekst.isEmpty {
            let kleur: Color = melding.soort == .fout ? Kleur.fout : melding.soort == .ok ? DagboekStijl.ok : Kleur.dim
            Text(melding.tekst).font(.tekst(14.5)).foregroundStyle(kleur).fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 14).padding(.vertical, 12)
                .background(melding.soort == .info ? Color.clear : kleur.opacity(0.08))
                .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).stroke(melding.soort == .info ? Kleur.lijn : kleur, lineWidth: 1))
                .padding(.top, 14)
                .accessibilityLabel(melding.soort == .fout ? "Fout: \(melding.tekst)" : melding.tekst)
        }
    }
}

/// De stille knop van de web-app (.knop--stil): doorzichtig met een dunne rand, tekst in het smalle lettertype.
struct DagboekStilleKnop: ButtonStyle {
    var maat: CGFloat = 22
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.kop(maat)).foregroundStyle(Kleur.tekst.opacity(configuration.isPressed ? 0.7 : 1))
            .frame(maxWidth: .infinity, minHeight: 50).padding(.horizontal, 12)
            .overlay(RoundedRectangle(cornerRadius: 8, style: .continuous).stroke(Kleur.lijn, lineWidth: 1))
            .contentShape(Rectangle())
    }
}

/// Een gele tekstlink (.action-link).
struct DagboekLink: View {
    let tekst: String
    let actie: () -> Void
    var body: some View {
        Button(action: actie) {
            Text(tekst).font(.tekst(13)).underline().foregroundStyle(Kleur.accent).frame(minHeight: 44, alignment: .leading).contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }
}

/// Een datumveld: toont de dag als "11-12-2026"; een tik opent de kalender.
struct DagboekDatumVeld: View {
    let label: String
    @Binding var iso: String
    var totVandaag = false
    @State private var open = false

    private var datum: Binding<Date> {
        Binding(get: { Opmaak.dag(iso) ?? Date() }, set: { iso = Opmaak.iso($0) })
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            DagboekLabel(tekst: label)
            Button { open = true } label: {
                Text(iso.isEmpty ? "dd-mm-jjjj" : DagboekDatum.veld(iso)).monospacedDigit().lineLimit(1).minimumScaleFactor(0.7)
                    .frame(maxWidth: .infinity, alignment: .leading).dagboekVeld().contentShape(Rectangle())
            }
            .buttonStyle(.plain).accessibilityLabel(label).accessibilityValue(iso.isEmpty ? "geen datum" : DagboekDatum.lang(iso))
        }
        .sheet(isPresented: $open) {
            NavigationStack {
                Group {
                    if totVandaag { DatePicker(label, selection: datum, in: ...Date(), displayedComponents: .date) }
                    else { DatePicker(label, selection: datum, displayedComponents: .date) }
                }
                .datePickerStyle(.graphical).labelsHidden().tint(Kleur.accent).padding(.horizontal, 12)
                .environment(\.locale, Opmaak.locale).environment(\.calendar, DagboekStijl.kalender).environment(\.timeZone, DagboekStijl.brussel)
                .frame(maxHeight: .infinity, alignment: .top)
                .scherm(label)
                .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Klaar") { open = false }.foregroundStyle(Kleur.accent) } }
            }
            .presentationDetents([.medium, .large]).preferredColorScheme(.dark)
        }
    }
}

/// De kop van een pagina met een kleine regel boven de titel (.page-heading): de weg terug, de kleine regel,
/// de grote titel en een zin eronder.
struct DagboekKop: View {
    @Environment(\.dismiss) private var terug
    let boven: String
    let titel: String
    let onder: String

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Button { terug() } label: {
                HStack(spacing: 8) { Image(systemName: "arrow.left").font(.system(size: 11, weight: .semibold)); Text("TERUG").font(.tekst(11, .medium)).tracking(2.6) }
                    .foregroundStyle(Kleur.dim).frame(minHeight: 44, alignment: .leading).contentShape(Rectangle())
            }
            .buttonStyle(.plain).accessibilityLabel("Terug")
            Text(boven.uppercased()).font(.tekst(10, .semibold)).tracking(2.2).foregroundStyle(Kleur.dim).padding(.top, 4)
            Text(titel.uppercased()).font(.kop(54)).lineLimit(2).minimumScaleFactor(0.5)
                .foregroundStyle(LinearGradient(colors: [.white, Color(hex: 0xaaaaaa), Color(hex: 0x777777)], startPoint: .top, endPoint: .bottom))
                .padding(.top, 10).accessibilityAddTraits(.isHeader)
            Text(onder).font(.tekst(13)).foregroundStyle(Kleur.dim).padding(.top, 12)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// "Niets te tonen" met een vette regel en een zin eronder (.empty-state).
struct DagboekLeeg: View {
    let titel: String
    var uitleg: String = ""
    var body: some View {
        VStack(alignment: .leading, spacing: 7) {
            Text(titel).font(.tekst(15, .bold)).foregroundStyle(Kleur.tekst)
            if !uitleg.isEmpty { Text(uitleg).font(.tekst(13)).foregroundStyle(Kleur.dim) }
        }
        .frame(maxWidth: .infinity, alignment: .leading).padding(.vertical, 28)
    }
}

/// Stukjes naast elkaar die naar een volgende regel lopen wanneer de regel vol is.
struct DagboekVloei: Layout {
    var tussen: CGFloat = 6
    var regel: CGFloat = 4

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        plaats(breedte: proposal.width ?? .infinity, subviews: subviews).maat
    }
    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        let uit = plaats(breedte: bounds.width, subviews: subviews)
        for (i, punt) in uit.punten.enumerated() {
            subviews[i].place(at: CGPoint(x: bounds.minX + punt.x, y: bounds.minY + punt.y), proposal: ProposedViewSize(width: bounds.width, height: nil))
        }
    }
    private func plaats(breedte: CGFloat, subviews: Subviews) -> (maat: CGSize, punten: [CGPoint]) {
        var x: CGFloat = 0, y: CGFloat = 0, hoogte: CGFloat = 0, breedst: CGFloat = 0
        var punten: [CGPoint] = []
        for s in subviews {
            let m = s.sizeThatFits(ProposedViewSize(width: breedte, height: nil))
            if x > 0, x + m.width > breedte { x = 0; y += hoogte + regel; hoogte = 0 }
            punten.append(CGPoint(x: x, y: y))
            x += m.width + tussen; hoogte = max(hoogte, m.height); breedst = max(breedst, x - tussen)
        }
        return (CGSize(width: min(breedst, breedte), height: y + hoogte), punten)
    }
}
