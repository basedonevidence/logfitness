// Het blad bij het afronden als er een set is met een vak te weinig (nr. 1): één set per keer, met één groot veld.
// Een set verdwijnt nooit stil en de app vult zelf nooit 0 in: de klant vult aan, of kiest zelf "Set weglaten".
// Wat hij typt, staat meteen in de training: wie het blad wegveegt, verliest niets.
import SwiftUI

/// De sets waar het blad naar vraagt, zoals ze waren toen de klant afrondde.
struct TrainingVraag: Identifiable { let id = UUID(); let sets: [HalveSet] }

struct TrainingVraagBlad: View {
    @Environment(\.dismiss) private var sluit
    @ObservedObject var model: TrainingModel
    let vraag: TrainingVraag
    /// Alles is aangevuld of weggelaten: na het sluiten rondt de trainingspagina af.
    let klaar: () -> Void
    @State private var nu = 0
    @State private var fout: String?
    @State private var hoogte: CGFloat = 470
    @State private var hoogteVraag: CGFloat = 0
    @StateObject private var toetsenbord = ChatToetsenbord()
    @FocusState private var actief: Bool

    private static let figuur: CGFloat = 108
    /// Past het blad met het figuurtje erbij niet boven het toetsenbord (een kleine telefoon, grote letters), dan maakt
    /// het figuurtje plaats voor het vak en de knoppen. 132 is de lucht errond en de balk boven het toetsenbord.
    private var krap: Bool { hoogteVraag + Self.figuur + 132 > toetsenbord.top }

    private var half: HalveSet { vraag.sets[min(nu, vraag.sets.count - 1)] }
    private var laatste: Bool { nu >= vraag.sets.count - 1 }
    private var invoer: SetInvoer { model.concept.sets[half.sleutel].flatMap { $0.indices.contains(half.i) ? $0[half.i] : nil } ?? SetInvoer() }
    private var pad: WritableKeyPath<SetInvoer, String> { switch half.mist { case .kg: return \.kg; case .reps: return \.reps; case .minuten: return \.min } }
    private var eenheid: String { switch half.mist { case .kg: return t("kg"); case .reps: return t("herhalingen"); case .minuten: return t("minuten") } }
    private var knop: String { !laatste ? t("Bewaren") : model.bewaard ? t("Wijzigingen bewaren") : t("Bewaren en afronden") }

    var body: some View {
        ScrollView {
            VStack(spacing: 0) {
                if !krap { MDKtjeStandBeeld(grootte: Self.figuur, stand: .workoutPuf).padding(.top, 8).padding(.bottom, 10) }
                inhoud.background(GeometryReader { g in Color.clear.onAppear { hoogteVraag = g.size.height }.onChange(of: g.size.height) { _, h in hoogteVraag = h } })
            }
            .multilineTextAlignment(.center).fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity)
            .padding(.horizontal, 18).padding(.top, 26).padding(.bottom, 14)
            .background(GeometryReader { g in Color.clear.onAppear { hoogte = g.size.height }.onChange(of: g.size.height) { _, h in hoogte = h } })
        }
        .scrollBounceBehavior(.basedOnSize)
        .presentationDetents([.height(hoogte)])
        .presentationDragIndicator(.visible).presentationBackground(Color(hex: 0x171717)).presentationCornerRadius(22).preferredColorScheme(.dark)
        .onAppear { actief = true }
    }

    private var inhoud: some View {
        VStack(spacing: 0) {
            Text(TrainingTekst.vraagTitel(half)).font(.tekst(25, .bold)).foregroundStyle(Kleur.tekst).accessibilityAddTraits(.isHeader)
            if let slot = model.slots.first(where: { $0.sleutel == half.sleutel }) {
                Text(TrainingTekst.vraagRegel(half, invoer, slot, eigenGewicht: Oefenlijst.extra.lichaamsgewicht.contains(slot.oefeningId)))
                    .font(.tekst(16)).foregroundStyle(Kleur.dim).lineSpacing(3).padding(.top, 8).padding(.horizontal, 6)
            }
            veld.padding(.top, 20)
            if let fout { Text(fout).font(.tekst(15)).foregroundStyle(Kleur.fout).padding(.top, 12).accessibilityLabel(t("Fout: {tekst}", ["tekst": fout])) }
            Button(knop) { bewaar() }.buttonStyle(HoofdKnop()).padding(.top, 14)
            TrainingLink(tekst: t("Set weglaten")) { model.laatWeg(half); verder() }.padding(.top, 4)
        }
    }

    private var veld: some View {
        HStack(spacing: 10) {
            TextField("", text: Binding(get: { invoer[keyPath: pad] }, set: { nieuw in
                fout = nil
                if model.concept.sets[half.sleutel]?.indices.contains(half.i) == true { model.concept.sets[half.sleutel]?[half.i][keyPath: pad] = nieuw }
            }))
            .keyboardType(half.mist == .reps ? .numberPad : .decimalPad).multilineTextAlignment(.trailing).focused($actief)
            .font(.tekst(28, .bold)).foregroundStyle(Kleur.tekst).tint(Kleur.accent).frame(minHeight: 72)
            .accessibilityLabel(TrainingTekst.vraagTitel(half) + ", " + eenheid)
            Text(eenheid).font(.tekst(19, .medium)).foregroundStyle(Kleur.dim).lineLimit(1).minimumScaleFactor(0.6)
                .frame(maxWidth: .infinity, alignment: .leading).accessibilityHidden(true)
        }
        .padding(.horizontal, 14).trainingKaart(rand: Kleur.accent).contentShape(Rectangle()).onTapGesture { actief = true }
    }

    private func bewaar() {
        fout = TrainingRegels.fout(invoer[keyPath: pad], half.mist)
        if fout == nil { verder() } else { actief = true }
    }

    private func verder() {
        fout = nil
        if laatste { klaar(); sluit() } else {
            nu += 1; actief = true
            AccessibilityNotification.ScreenChanged().post()
        }
    }
}
