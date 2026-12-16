// Kleine bouwstenen van het tabblad Training, met de maten van de web-app (app/programma.html, app/workout.html).
import SwiftUI

enum TrainingKleur {
    /// Het groen van een oefening die klaar is.
    static let klaar = Color(hex: 0x4ade80)
    static let dimmer = Color(hex: 0x777777)
    static let rand = Color(hex: 0x222222)
}

/// De kop van een pagina zoals `PaginaKop`, maar met een eigen actie voor de weg terug (de eerste pagina van het
/// tabblad gaat naar Vandaag, zoals "← Portal" in de web-app).
struct TrainingKop: View {
    let titel: String
    let terug: String
    let actie: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Button(action: actie) {
                HStack(spacing: 8) {
                    Image(systemName: "arrow.left").font(.system(size: 11, weight: .semibold))
                    Text(terug.uppercased()).font(.tekst(11, .medium)).tracking(2.6)
                }
                .foregroundStyle(Kleur.dim).frame(minHeight: 44, alignment: .leading).contentShape(Rectangle())
            }
            .buttonStyle(.plain).accessibilityLabel("Terug naar \(terug)")
            Text(titel.uppercased()).font(.kop(54)).lineLimit(3).minimumScaleFactor(0.5)
                .foregroundStyle(LinearGradient(colors: [.white, Color(hex: 0xaaaaaa), Color(hex: 0x777777)], startPoint: .top, endPoint: .bottom))
                .frame(maxWidth: .infinity, alignment: .leading)
                .accessibilityAddTraits(.isHeader)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// Het kleine label boven een blok ("OEFENINGEN", "MIJN WORKOUT-DATA").
struct TrainingLabel: View {
    let tekst: String
    var maat: CGFloat = 11.5
    var kleur: Color = Kleur.dim
    var body: some View {
        Text(tekst.uppercased()).font(.tekst(maat, .regular)).tracking(maat * 0.15).foregroundStyle(kleur)
            .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// Een knop met een stippellijn ("+ Oefening toevoegen", "+ Set toevoegen").
struct TrainingStippelKnop: View {
    let tekst: String
    let actie: () -> Void
    var body: some View {
        Button(action: actie) {
            Text(tekst.uppercased()).font(.tekst(11, .regular)).tracking(1.4).foregroundStyle(Kleur.dim)
                .frame(maxWidth: .infinity, minHeight: 44)
                .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).stroke(Kleur.lijn, style: StrokeStyle(lineWidth: 1, dash: [4, 3])))
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }
}

/// Het vierkante vak met een teken voor een workout of een oefening.
struct TrainingIcoon: View {
    let teken: String
    var zijde: CGFloat = 40
    var body: some View {
        Text(teken).font(.system(size: zijde * 0.44)).frame(width: zijde, height: zijde)
            .background(Kleur.veld).clipShape(RoundedRectangle(cornerRadius: zijde / 4, style: .continuous))
            .accessibilityHidden(true)
    }
}

/// De kaart van een rij in een lijst (workout, oefening): donker vlak met een dunne rand.
struct TrainingRijKaart: ViewModifier {
    var rand: Color = TrainingKleur.rand
    func body(content: Content) -> some View {
        content.padding(.horizontal, 14).padding(.vertical, 12)
            .background(Kleur.kaart).clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).stroke(rand, lineWidth: 1))
    }
}

/// De knop "knop--stil" van de web-app: een rustige tweede knop over de hele breedte.
struct TrainingStilleKnop: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label.font(.tekst(15, .medium)).foregroundStyle(Kleur.dim)
            .frame(maxWidth: .infinity, minHeight: 46)
            .overlay(RoundedRectangle(cornerRadius: 8, style: .continuous).stroke(Kleur.lijn, lineWidth: 1))
            .opacity(configuration.isPressed ? 0.7 : 1).contentShape(Rectangle())
    }
}

/// De opmaak van een blad (sheet) zoals het onderste venster van de web-app: kaartkleur, greepje, ronde hoeken.
struct TrainingBlad: ViewModifier {
    func body(content: Content) -> some View {
        content
            .presentationDetents([.large])
            .presentationDragIndicator(.visible)
            .presentationBackground(Kleur.kaart)
            .presentationCornerRadius(18)
            .preferredColorScheme(.dark)
    }
}

extension View {
    func trainingRijKaart(rand: Color = TrainingKleur.rand) -> some View { modifier(TrainingRijKaart(rand: rand)) }
    func trainingBlad() -> some View { modifier(TrainingBlad()) }
}

/// De kop van een blad: klein label, het kruisje rechts, daaronder de titel in het smalle lettertype.
struct TrainingBladKop: View {
    @Environment(\.dismiss) private var sluit
    var label: String? = nil
    let titel: String
    var bijSluiten: (() -> Void)? = nil

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            HStack(alignment: .center) {
                if let label { Text(label.uppercased()).font(.tekst(10, .regular)).tracking(2.2).foregroundStyle(Kleur.dim) }
                Spacer(minLength: 8)
                Button { bijSluiten?(); sluit() } label: {
                    Image(systemName: "xmark").font(.system(size: 17, weight: .medium)).foregroundStyle(Kleur.dim).frame(width: 44, height: 44).contentShape(Rectangle())
                }
                .buttonStyle(.plain).accessibilityLabel("Sluiten")
            }
            Text(titel).font(.kop(38)).foregroundStyle(Kleur.tekst).lineLimit(3).minimumScaleFactor(0.6)
                .frame(maxWidth: .infinity, alignment: .leading).accessibilityAddTraits(.isHeader)
        }
    }
}
