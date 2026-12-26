// Kleine bouwstenen van het tabblad Training, met de maten uit de schetsen van 22/12/2026: titels in het smalle
// lettertype, rijen met een dunne lijn ertussen, stille links van 44 hoog en het beeldje naast een oefening.
import SwiftUI

enum TrainingKleur {
    /// Een voorbeeldwaarde in een leeg vak: leesbaar, maar duidelijk nog niet ingevuld.
    static let voorbeeld = Color(hex: 0x9a9a9a)
    /// Het voorbeeld in een leeg vak van een set: duidelijk zachter dan het wit dat je typt, zodat het niet ingevuld lijkt
    /// (24/12/2026). Dezelfde kleur als op het web en op Android.
    static let setVoorbeeld = Color(hex: 0x757575)
    static let link = Color(hex: 0xcfcfcf)
    static let lijn = Color(hex: 0x2a2a2a)
    static let kaart = Color(hex: 0x181818)
    static let kaartRand = Color(hex: 0x2e2e2e)
    /// De rand van de kaart met je volgende training.
    static let volgende = Color(hex: 0x6a5a20)
    static let vak = Color(hex: 0x242424)
    static let vakRand = Color(hex: 0x383838)
}

/// Een grote titel op een blad: hoofdletters in het smalle lettertype, wit naar grijs. De schermlezer leest de gewone naam.
struct TrainingTitel: View {
    let tekst: String
    var maat: CGFloat = 42
    var body: some View {
        Text(tekst.uppercased()).font(.kop(maat)).lineLimit(4).minimumScaleFactor(0.5)
            .foregroundStyle(LinearGradient(stops: [.init(color: .white, location: 0.1), .init(color: Color(hex: 0xb4b4b4), location: 0.85)], startPoint: .top, endPoint: .bottom))
            .frame(maxWidth: .infinity, alignment: .leading)
            .accessibilityLabel(tekst).accessibilityAddTraits(.isHeader)
    }
}

/// Een klein kopje boven een blok.
struct TrainingLabel: View {
    let tekst: String
    var maat: CGFloat = 16
    var body: some View {
        Text(tekst).font(.tekst(max(15, maat), .semibold)).foregroundStyle(Kleur.tekst)
            .frame(maxWidth: .infinity, alignment: .leading).accessibilityAddTraits(.isHeader)
    }
}

/// Een stille keuze als tekst ("+ Set", "Alle programma’s"): 44 hoog, zodat je ze makkelijk raakt.
struct TrainingLink: View {
    let tekst: String
    var kleur: Color = TrainingKleur.link
    /// Wat de schermlezer zegt, als de tekst op zich niet volstaat.
    var label: String? = nil
    let actie: () -> Void
    var body: some View {
        Button(action: actie) {
            Text(tekst).font(.tekst(15.5, .semibold)).foregroundStyle(kleur).lineLimit(1).minimumScaleFactor(0.75)
                .frame(minWidth: 44, minHeight: 44).contentShape(Rectangle())
        }
        .buttonStyle(.plain).accessibilityLabel(label ?? tekst)
    }
}

/// Een knop met een gele rand, lager dan de hoofdknop ("Zelfde invullen").
struct TrainingRandKnop: ButtonStyle {
    @Environment(\.isEnabled) private var aan
    func makeBody(configuration: Configuration) -> some View {
        configuration.label.font(.tekst(16, .semibold)).foregroundStyle(Kleur.accent).multilineTextAlignment(.center)
            .padding(.horizontal, 12).padding(.vertical, 6).frame(maxWidth: .infinity, minHeight: 46)
            .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(Kleur.accent, lineWidth: 1))
            .opacity(!aan ? 0.45 : configuration.isPressed ? 0.7 : 1).contentShape(Rectangle())
    }
}

/// Eén rij in een lijst: titel, een regel eronder, en rechts het pijltje. De dunne lijn eronder scheidt de rijen.
struct TrainingRij<Links: View, Rechts: View>: View {
    let titel: String
    let regel: String?
    var hoogte: CGFloat = 66
    @ViewBuilder var links: () -> Links
    @ViewBuilder var rechts: () -> Rechts

    var body: some View {
        HStack(spacing: 14) {
            links()
            VStack(alignment: .leading, spacing: 3) {
                Text(titel).font(.tekst(17, .semibold)).foregroundStyle(Kleur.tekst)
                if let regel, !regel.isEmpty { Text(regel).font(.tekst(15)).foregroundStyle(Kleur.dim) }
            }
            .multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
            .frame(maxWidth: .infinity, alignment: .leading)
            rechts()
            Image(systemName: "chevron.right").font(.system(size: 14, weight: .medium)).foregroundStyle(Color(hex: 0x8d8d8d))
        }
        .padding(.vertical, 9).frame(minHeight: hoogte)
        .overlay(alignment: .bottom) { Rectangle().fill(TrainingKleur.lijn).frame(height: 1) }
        .contentShape(Rectangle())
    }
}
extension TrainingRij where Links == EmptyView, Rechts == EmptyView {
    init(titel: String, regel: String?, hoogte: CGFloat = 66) { self.init(titel: titel, regel: regel, hoogte: hoogte, links: { EmptyView() }, rechts: { EmptyView() }) }
}

/// Er is niets te tonen, of er ging iets mis: één zin en een knop met de volgende stap.
struct TrainingLeeg: View {
    let tekst: String
    let knop: String
    let actie: () -> Void
    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            Text(tekst).font(.tekst(16)).foregroundStyle(Kleur.tekst).fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, alignment: .leading)
            Button(knop, action: actie).buttonStyle(TweedeKnop())
        }
        .padding(16).trainingKaart()
    }
}

// MARK: - Het beeldje naast een oefening

/// De kleine beelden uit de eigen video's (data/oefening-beeld/<video>.jpg). Een mislukte poging wordt niet onthouden.
@MainActor
enum OefenBeeldjes {
    private static let geheugen = NSCache<NSString, UIImage>()

    static func klaar(_ oefeningId: String) -> UIImage? {
        OefenVideos.naam(oefeningId).flatMap { geheugen.object(forKey: $0 as NSString) }
    }

    static func haal(_ oefeningId: String) async -> UIImage? {
        await OefenVideos.verwarm()
        guard let video = OefenVideos.naam(oefeningId) else { return nil }
        if let klaar = geheugen.object(forKey: video as NSString) { return klaar }
        guard let data = await Statisch.haal("data/oefening-beeld/\(video).jpg", wacht: 10, vers: 30 * 24 * 3600), let beeld = UIImage(data: data) else { return nil }
        geheugen.setObject(beeld, forKey: video as NSString)
        return beeld
    }
}

/// Het beeld van een oefening: zwart op wit, met afgeronde hoeken. Zonder video staat er een halter in lijnen.
struct OefenBeeldje: View {
    let oefening: Oefening
    var zijde: CGFloat = 58
    @State private var geladen: UIImage?

    var body: some View {
        let beeld = geladen ?? OefenBeeldjes.klaar(oefening.id), vorm = RoundedRectangle(cornerRadius: zijde * 0.21, style: .continuous)
        ZStack {
            if let beeld { Image(uiImage: beeld).resizable().scaledToFit().background(Color.white) }
            else { Image(systemName: "dumbbell").font(.system(size: zijde * 0.38)).foregroundStyle(TrainingKleur.voorbeeld) }
        }
        .frame(width: zijde, height: zijde).background(TrainingKleur.vak).clipShape(vorm)
        .overlay { if beeld == nil { vorm.stroke(TrainingKleur.vakRand, lineWidth: 1) } }
        .accessibilityHidden(true)
        .task(id: oefening.id) { geladen = await OefenBeeldjes.haal(oefening.id) }
    }
}

// MARK: - Een blad

/// De opmaak van een blad (sheet): donker vlak, greepje, ronde hoeken.
struct TrainingBlad: ViewModifier {
    func body(content: Content) -> some View {
        content
            .presentationDetents([.large])
            .presentationDragIndicator(.visible)
            .presentationBackground(Color(hex: 0x171717))
            .presentationCornerRadius(22)
            .preferredColorScheme(.dark)
    }
}

extension View {
    func trainingBlad() -> some View { modifier(TrainingBlad()) }
    /// Een kaart: donker vlak met een dunne rand.
    func trainingKaart(rand: Color = TrainingKleur.kaartRand) -> some View {
        background(TrainingKleur.kaart).clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).stroke(rand, lineWidth: 1))
    }
}

/// De kop van een blad: een klein label, het kruisje rechts, daaronder de titel.
struct TrainingBladKop: View {
    @Environment(\.dismiss) private var sluit
    var label: String? = nil
    let titel: String

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            // Zonder regel erboven staat de titel naast de knop om te sluiten.
            HStack(alignment: label == nil ? .top : .center) {
                if let label { Text(label).font(.tekst(15)).foregroundStyle(Kleur.dim) } else { TrainingTitel(tekst: titel).padding(.top, 6) }
                Spacer(minLength: 8)
                Button { sluit() } label: {
                    Image(systemName: "xmark").font(.system(size: 17, weight: .medium)).foregroundStyle(TrainingKleur.link).frame(width: 44, height: 44).contentShape(Rectangle())
                }
                .buttonStyle(.plain).accessibilityLabel(t("Sluiten")).padding(.trailing, -10)
            }
            if label != nil { TrainingTitel(tekst: titel) }
        }
    }
}
