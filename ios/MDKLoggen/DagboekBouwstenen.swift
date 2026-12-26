// Bouwstenen voor het Dagboek, de metingen en Progressie: rijen in een kaart, een blad van onderaan, het grote vak voor
// een getal, meldingen en datums. Maten en kleuren uit de schetsen van 22/12/2026; geen letter onder 13, elk tikvlak
// minstens 44 hoog.
import SwiftUI

enum DagboekStijl {
    static let dimmer = Color(hex: 0x8d8d8d)
    /// Tekst onder een woord, en alles wat rustig mag zijn.
    static let dim = Color(hex: 0xb0b0b0)
    static let zacht = Color(hex: 0xcfcfcf)
    static let rij = Color(hex: 0xececec)
    /// De lijn tussen twee rijen, een vlak in een kaart, en het vlak van een blad.
    static let lijn = Color(hex: 0x2a2a2a)
    static let vlak = Color(hex: 0x1f1f1f)
    static let vlakRand = Color(hex: 0x3a3a3a)
    static let blad = Color(hex: 0x171717)
    static let opGeel = Color(hex: 0x131313)
    static let ok = Color(hex: 0x94dbaa)
    static let brussel = TimeZone(identifier: "Europe/Brussels") ?? .current
    static var kalender: Calendar { var k = Calendar(identifier: .gregorian); k.timeZone = brussel; k.locale = Opmaak.locale; return k }
}

/// Datums in woorden: "Dinsdag 22 december". Het jaar staat er enkel bij als het niet dat van vandaag is.
enum DagboekDatum {
    private static func schrijf(_ iso: String, _ patroon: String) -> String {
        guard let d = Opmaak.dag(String(iso.prefix(10))) else { return "" }
        let f = DateFormatter()
        f.locale = Taal.nu.locale; f.calendar = DagboekStijl.kalender; f.timeZone = DagboekStijl.brussel; f.dateFormat = patroon
        return f.string(from: d).replacingOccurrences(of: ".", with: "")
    }
    private static func jaar(_ iso: String) -> String { iso.prefix(4) == vandaag.prefix(4) ? "" : " yyyy" }

    static var vandaag: String { Opmaak.iso(Date()) }
    static var gisteren: String { plus(vandaag, dagen: -1) }

    /// "22 december".
    static func datum(_ iso: String) -> String { schrijf(iso, "d MMMM" + jaar(iso)) }
    /// Zelfde als `datum`: datums staan overal voluit (nr. 5).
    static func kort(_ iso: String) -> String { datum(iso) }
    /// "Dinsdag 22 december", als titel.
    static func voluit(_ iso: String) -> String { DagboekToon.hoofdletter(metWeekdag(iso)) }
    /// "dinsdag 22 december", midden in een zin.
    static func metWeekdag(_ iso: String) -> String { schrijf(iso, "EEEE d MMMM" + jaar(iso)) }
    /// Midden in een zin: "vandaag", "gisteren" of "22 december".
    static func inZin(_ iso: String) -> String { iso == vandaag ? t("vandaag") : iso == gisteren ? t("gisteren") : datum(iso) }
    /// "di" boven een bolletje.
    static func weekdag(_ iso: String) -> String { String(schrijf(iso, "EEE").prefix(Taal.nu.engels ? 3 : 2)).lowercased() }
    static func dagNummer(_ iso: String) -> String { schrijf(iso, "d") }

    static func plus(_ iso: String, dagen: Int) -> String {
        guard let d = Opmaak.dag(iso), let nieuw = DagboekStijl.kalender.date(byAdding: .day, value: dagen, to: d) else { return iso }
        return Opmaak.iso(nieuw)
    }
    /// Hoeveel dagen `tot` na `van` ligt.
    static func tussen(_ van: String, _ tot: String) -> Int {
        guard let a = Opmaak.dag(van), let b = Opmaak.dag(tot) else { return 0 }
        return DagboekStijl.kalender.dateComponents([.day], from: a, to: b).day ?? 0
    }
}

/// Een concept op het toestel, per gebruiker en per dag: wat ingevuld maar nog niet bewaard is.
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

// MARK: rijen in een kaart

/// Eén rij in een kaart: het woord met eventueel een regel eronder, rechts een waarde of wat je kunt doen, en een pijl.
/// Bij heel grote letters komt de waarde onder het woord te staan.
struct DagboekKaartRij: View {
    @Environment(\.dynamicTypeSize) private var letters
    let naam: String
    var onder = ""
    /// Wat de klant zelf schreef: hoogstens één regel, de rest lees je in het blad.
    var eigenTekst = false
    var waarde = ""
    /// Geel, als er nog niets staat: "Vul in", "Schrijf".
    var vulIn = ""
    var laatste = false
    var pijl = true

    var body: some View {
        HStack(spacing: 12) {
            if letters.isAccessibilitySize {
                VStack(alignment: .leading, spacing: 4) { links; rechts }.frame(maxWidth: .infinity, alignment: .leading)
            } else {
                links.frame(maxWidth: .infinity, alignment: .leading)
                rechts.multilineTextAlignment(.trailing)
            }
            if pijl { Image(systemName: "chevron.right").font(.tekst(14, .semibold)).foregroundStyle(DagboekStijl.dimmer).accessibilityHidden(true) }
        }
        .padding(.vertical, 6).frame(minHeight: 56).contentShape(Rectangle())
        .overlay(alignment: .bottom) { if !laatste { Rectangle().fill(DagboekStijl.lijn).frame(height: 1) } }
        .accessibilityElement(children: .combine)
    }

    private var links: some View {
        VStack(alignment: .leading, spacing: 1) {
            Text(naam).font(.tekst(16)).foregroundStyle(DagboekStijl.rij)
            if !onder.isEmpty { Text(onder).font(.tekst(14)).foregroundStyle(DagboekStijl.dim).lineLimit(eigenTekst ? 1 : nil) }
        }
        .multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
    }
    @ViewBuilder private var rechts: some View {
        if !waarde.isEmpty { Text(waarde).font(.tekst(17, .semibold)).foregroundStyle(Kleur.tekst).fixedSize(horizontal: false, vertical: true) }
        else if !vulIn.isEmpty { Text(vulIn).font(.tekst(17, .semibold)).foregroundStyle(Kleur.accent) }
    }
}

// MARK: een blad van onderaan

private struct DagboekBladHoogte: PreferenceKey {
    static let defaultValue: CGFloat = 0
    static func reduce(value: inout CGFloat, nextValue: () -> CGFloat) { value = max(value, nextValue()) }
}

/// Een blad van onderaan, precies zo hoog als wat erin staat: de grote titel, de inhoud en onderaan vast de gele knop.
struct DagboekBlad<Inhoud: View>: View {
    let titel: String
    var knop: String? = nil
    var bezig = false
    /// Een kruisje naast de titel, voor een blad waarvan de gele knop bewaart.
    var sluit: (() -> Void)? = nil
    let klaar: () -> Void
    @ViewBuilder var inhoud: () -> Inhoud
    @State private var hoogte: CGFloat = 300
    @State private var voet: CGFloat = 80

    var body: some View {
        VStack(spacing: 0) {
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    HStack(alignment: .top, spacing: 8) {
                        Text(titel.uppercased()).font(.kop(42)).lineLimit(3).minimumScaleFactor(0.6)
                            .foregroundStyle(LinearGradient(stops: [.init(color: .white, location: 0.1), .init(color: Color(hex: 0xb4b4b4), location: 0.85)], startPoint: .top, endPoint: .bottom))
                            .fixedSize(horizontal: false, vertical: true)
                            .accessibilityLabel(titel).accessibilityAddTraits(.isHeader)
                        if let sluit {
                            Spacer(minLength: 0)
                            Button(action: sluit) { Image(systemName: "xmark").font(.system(size: 17, weight: .medium)).foregroundStyle(Kleur.dim).frame(width: 44, height: 44).contentShape(Rectangle()) }
                                .buttonStyle(.plain).accessibilityLabel(t("Sluiten"))
                        }
                    }
                    .padding(.bottom, 14)
                    inhoud()
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.horizontal, 18).padding(.top, 28).padding(.bottom, 10)
                .background(GeometryReader { vak in Color.clear.preference(key: DagboekBladHoogte.self, value: vak.size.height) })
            }
            .scrollBounceBehavior(.basedOnSize).scrollDismissesKeyboard(.interactively)
            .onPreferenceChange(DagboekBladHoogte.self) { hoogte = $0 }
            Button(knop ?? t("Klaar"), action: klaar).buttonStyle(HoofdKnop()).disabled(bezig)
                .padding(.horizontal, 18).padding(.top, 8).padding(.bottom, 12)
                .background(GeometryReader { vak in Color.clear.onAppear { voet = vak.size.height }.onChange(of: vak.size.height) { voet = vak.size.height } })
        }
        .background(DagboekStijl.blad)
        .presentationDetents([.height(max(180, (hoogte + voet).rounded(.up)))])
        .presentationDragIndicator(.visible).presentationCornerRadius(22).presentationBackground(DagboekStijl.blad)
        .preferredColorScheme(.dark)
    }
}

// MARK: invullen

/// Eén groot vak voor een getal, met de eenheid ernaast. Tik ergens in het vak om te typen.
struct DagboekGetalVak<Vak: Hashable>: View {
    @Binding var tekst: String
    var focus: FocusState<Vak?>.Binding
    let vak: Vak
    let label: String
    var eenheid = ""
    var voorbeeld = ""
    var heel = false
    var fout = false
    var lengte = 9

    var body: some View {
        HStack(spacing: 8) {
            TextField("", text: Binding(get: { tekst }, set: { tekst = String($0.prefix(lengte)) }), prompt: Text(voorbeeld).font(.tekst(20)).foregroundColor(DagboekStijl.dimmer))
                .font(.tekst(30, .bold)).foregroundStyle(Kleur.tekst).tint(Kleur.accent).multilineTextAlignment(.center)
                .keyboardType(heel ? .numberPad : .decimalPad).autocorrectionDisabled()
                .fixedSize(horizontal: true, vertical: false).frame(minWidth: 34)
                .focused(focus, equals: vak)
                .accessibilityLabel(eenheid.isEmpty ? label : "\(label), \(eenheid)")
            if !eenheid.isEmpty { Text(eenheid).font(.tekst(22)).foregroundStyle(DagboekStijl.dim).accessibilityHidden(true) }
        }
        .lineLimit(1).minimumScaleFactor(0.6)
        .padding(.horizontal, 12).frame(maxWidth: .infinity, minHeight: 74)
        .background(Color(hex: 0x242424)).clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).stroke(fout ? Kleur.fout : focus.wrappedValue == vak ? Kleur.accent : Color(hex: 0x555555), lineWidth: 1))
        .contentShape(Rectangle()).onTapGesture { focus.wrappedValue = vak }
    }
}

extension View {
    /// Een vak voor tekst van één of meer regels.
    func dagboekVak(minHoogte: CGFloat = 52, fout: Bool = false) -> some View {
        self.font(.tekst(17)).foregroundStyle(Kleur.tekst).tint(Kleur.accent).lineSpacing(3)
            .padding(.horizontal, 14).padding(.vertical, 12).frame(maxWidth: .infinity, minHeight: minHoogte, alignment: .topLeading)
            .background(Color(hex: 0x242424)).clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(fout ? Kleur.fout : Color(hex: 0x454545), lineWidth: 1))
    }

    /// Wat er in een getalvak staat, is bij het openen geselecteerd: overtypen is dan genoeg.
    func dagboekSelecteertGetal() -> some View {
        onReceive(NotificationCenter.default.publisher(for: UITextField.textDidBeginEditingNotification)) { melding in
            guard let veld = melding.object as? UITextField, [.numberPad, .decimalPad].contains(veld.keyboardType), !(veld.text ?? "").isEmpty else { return }
            DispatchQueue.main.async { veld.selectAll(nil) }
        }
    }
}

/// Een keuze in een blad: een brede knop, geel omrand als ze gekozen is.
struct DagboekKeuzeKnop: View {
    let tekst: String
    let gekozen: Bool
    var midden = false
    let actie: () -> Void
    var body: some View {
        Button(action: actie) {
            Text(tekst).font(.tekst(midden ? 18 : 16, .semibold)).foregroundStyle(gekozen ? Kleur.tekst : DagboekStijl.rij)
                .multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
                .padding(.horizontal, midden ? 4 : 16).padding(.vertical, 8)
                .frame(maxWidth: .infinity, minHeight: midden ? 54 : 52, alignment: midden ? .center : .leading)
                .background(gekozen ? Kleur.accent.opacity(0.11) : DagboekStijl.vlak)
                .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(gekozen ? Kleur.accent : DagboekStijl.vlakRand, lineWidth: gekozen ? 2 : 1))
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain).accessibilityAddTraits(gekozen ? .isSelected : [])
    }
}

/// Een dag kiezen in een kalender, tot en met vandaag. Een tik op een dag kiest hem en sluit het blad.
struct DagboekDagBlad: View {
    @Environment(\.dismiss) private var sluit
    var titel: String = t("Kies een dag")
    let iso: String
    var tot: String? = DagboekDatum.vandaag
    let kies: (String) -> Void
    @State private var datum: Date

    init(titel: String = t("Kies een dag"), iso: String, tot: String? = DagboekDatum.vandaag, kies: @escaping (String) -> Void) {
        self.titel = titel; self.iso = iso; self.tot = tot; self.kies = kies
        _datum = State(initialValue: Opmaak.dag(iso) ?? Date())
    }

    var body: some View {
        DagboekBlad(titel: titel, klaar: { sluit() }) {
            // De kalender van iOS kent geen heel grote letters: ze mag meegroeien tot ze niet meer past.
            DatePicker(titel, selection: $datum, in: Date.distantPast...(tot.flatMap(Opmaak.dag) ?? Date.distantFuture), displayedComponents: .date)
                .datePickerStyle(.graphical).labelsHidden().tint(Kleur.accent).dynamicTypeSize(...DynamicTypeSize.xxLarge)
                .environment(\.locale, Taal.nu.locale).environment(\.calendar, DagboekStijl.kalender).environment(\.timeZone, DagboekStijl.brussel)
        }
        .onChange(of: datum) {
            kies(Opmaak.iso(datum))
            Task { try? await Task.sleep(nanoseconds: 180_000_000); sluit() }
        }
    }
}

/// Een datumveld met zijn label; een tik opent de kalender.
struct DagboekDatumVeld: View {
    let label: String
    @Binding var iso: String
    @State private var open = false

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(label).font(.tekst(14)).foregroundStyle(DagboekStijl.dim)
            Button { open = true } label: {
                Text(DagboekDatum.datum(iso)).lineLimit(2).minimumScaleFactor(0.8).multilineTextAlignment(.leading).dagboekVak().contentShape(Rectangle())
            }
            .buttonStyle(.plain).accessibilityLabel(label).accessibilityValue(DagboekDatum.voluit(iso))
        }
        .sheet(isPresented: $open) { DagboekDagBlad(titel: label, iso: iso) { iso = $0 } }
    }
}

// MARK: meldingen en links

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
            let kleur: Color = melding.soort == .fout ? Kleur.fout : melding.soort == .ok ? DagboekStijl.ok : DagboekStijl.dim
            Text(melding.tekst).font(.tekst(16)).foregroundStyle(kleur).fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 14).padding(.vertical, 12)
                .background(melding.soort == .info ? Color.clear : kleur.opacity(0.08))
                .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(melding.soort == .info ? Kleur.lijn : kleur, lineWidth: 1))
                .padding(.top, 14)
                .accessibilityLabel(melding.soort == .fout ? t("Fout: {tekst}", ["tekst": melding.tekst]) : melding.tekst)
        }
    }
}

/// De stille knop: doorzichtig met een dunne rand.
struct DagboekStilleKnop: ButtonStyle {
    var maat: CGFloat = 18
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.tekst(min(maat, 18), .semibold)).multilineTextAlignment(.center).foregroundStyle(DagboekStijl.rij)
            .padding(.horizontal, 14).padding(.vertical, 8).frame(maxWidth: .infinity, minHeight: 52)
            .background(Color.white.opacity(configuration.isPressed ? 0.07 : 0))
            .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(Color(hex: 0x4a4a4a), lineWidth: 1))
            .contentShape(Rectangle())
    }
}

/// Een tekstlink, 44 hoog: geel, of rustig grijs.
struct DagboekLink: View {
    let tekst: String
    var rustig = false
    let actie: () -> Void

    init(tekst: String, rustig: Bool = false, actie: @escaping () -> Void) { self.tekst = tekst; self.rustig = rustig; self.actie = actie }

    var body: some View {
        Button(action: actie) {
            Text(tekst).font(.tekst(16, .semibold)).foregroundStyle(rustig ? DagboekStijl.zacht : Kleur.accent).multilineTextAlignment(.leading)
                .frame(minHeight: 44, alignment: .leading).contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }
}

/// De kop van een pagina met een zin eronder: de weg terug, de grote titel en wat erbij hoort.
struct DagboekKop: View {
    @Environment(\.dismiss) private var terug
    let boven: String
    let titel: String
    let onder: String

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Button { terug() } label: {
                HStack(spacing: 8) { Image(systemName: "chevron.left").font(.tekst(14, .semibold)).accessibilityHidden(true); Text(t("Terug")).font(.tekst(16)) }
                    .foregroundStyle(DagboekStijl.zacht).frame(minWidth: 44, minHeight: 44, alignment: .leading).contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            if !boven.isEmpty { Text(boven).font(.tekst(14)).foregroundStyle(DagboekStijl.dim).padding(.top, 2) }
            Text(titel.uppercased()).font(.kop(52)).lineLimit(2).minimumScaleFactor(0.5)
                .foregroundStyle(LinearGradient(stops: [.init(color: .white, location: 0.1), .init(color: Color(hex: 0xb4b4b4), location: 0.85)], startPoint: .top, endPoint: .bottom))
                .accessibilityLabel(titel).accessibilityAddTraits(.isHeader)
            if !onder.isEmpty { Text(onder).font(.tekst(16)).foregroundStyle(DagboekStijl.dim).padding(.top, 6) }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// Een leeg scherm: één zin, en wat uitleg als dat nodig is.
struct DagboekLeeg: View {
    let titel: String
    var uitleg: String = ""
    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(titel).font(.tekst(17, .semibold)).foregroundStyle(Kleur.tekst)
            if !uitleg.isEmpty { Text(uitleg).font(.tekst(16)).foregroundStyle(DagboekStijl.dim) }
        }
        .fixedSize(horizontal: false, vertical: true)
        .frame(maxWidth: .infinity, alignment: .leading).padding(.vertical, 20)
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
        // Het toestel rondt de breedte af op hele beeldpunten: een haar te weinig mag niets naar een nieuwe regel duwen.
        let breedte = bounds.width + 1, uit = plaats(breedte: breedte, subviews: subviews)
        for (i, punt) in uit.punten.enumerated() {
            subviews[i].place(at: CGPoint(x: bounds.minX + punt.x, y: bounds.minY + punt.y), proposal: ProposedViewSize(width: breedte, height: nil))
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
