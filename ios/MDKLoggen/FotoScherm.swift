// De fotopagina, zoals app/foto.html: "Je maaltijd in beeld." met de knop "Foto toevoegen", en het blad waarin de
// klant de herkende porties bevestigt (assets/features/client/photo-flow.js en meal-review.js).
import SwiftUI
import PhotosUI
import UIKit

struct FotoScherm: View {
    @EnvironmentObject private var sessie: Sessie
    var body: some View { FotoPagina(sessie: sessie) }
}

private struct FotoPagina: View {
    @EnvironmentObject private var navigatie: Navigatie
    @Environment(\.dismiss) private var terug
    @StateObject private var model: FotoModel
    @State private var kiezen = false
    @State private var bewaard = false

    init(sessie: Sessie) { _model = StateObject(wrappedValue: FotoModel(sessie: sessie)) }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                PaginaKop(titel: t("Je maaltijd in beeld."), terug: t("Voeding"))
                Text(t("Neem een foto of kies er een uit je bibliotheek, en controleer je porties."))
                    .font(.tekst(16)).foregroundStyle(Kleur.dim).lineSpacing(6).fixedSize(horizontal: false, vertical: true)
                    .padding(.top, 12).padding(.bottom, 22)

                if let kapot = model.kapot {
                    Button(kapot) { model.wisKapot() }.buttonStyle(VoedingLinkKnop(kleur: Kleur.accent, midden: false)).padding(.bottom, 8)
                }
                if model.concept.wacht, !model.bladOpen, !model.bezig {
                    VoedingStil(tekst: t("Je foto staat klaar. Tik op Foto (1) om verder te werken.")).padding(.bottom, 12)
                }
                Button(model.concept.wacht ? t("Foto (1)") : t("Foto toevoegen")) { if model.tik() { kiezen = true } }
                    .buttonStyle(HoofdKnop()).disabled(model.kapot != nil)
                    .accessibilityLabel(model.concept.wacht ? t("Foto (1), onafgewerkte foto") : t("Foto toevoegen"))

                VoedingStil(tekst: t("Een verse foto of een schermafbeelding uit je bibliotheek. De app herkent wat erop staat; jij bevestigt de porties.")).padding(.top, 16)
                Button(t("Naar je voeding")) { naarVoeding() }.buttonStyle(VoedingLinkKnop(kleur: Kleur.accent, midden: false)).padding(.top, 14)
            }
            .padding(.horizontal, 20).padding(.top, 8).padding(.bottom, 40)
        }
        .pagina()
        .modifier(FotoKiezer(open: $kiezen, model: model))
        .sheet(isPresented: $model.bladOpen, onDismiss: { if bewaard { bewaard = false; naarVoeding() } }) {
            FotoBlad(model: model)
        }
        .onReceive(NotificationCenter.default.publisher(for: .fotoMaaltijdBewaard)) { _ in bewaard = true }
    }

    private func naarVoeding() {
        terug()
        navigatie.ga(.voeding)
    }
}

// MARK: - Het blad

/// Het blad van de fotostroom: de foto, wat er gebeurt, en de lijst die de klant nakijkt.
struct FotoBlad: View {
    @ObservedObject var model: FotoModel
    @State private var kiezen = false

    var body: some View {
        VoedingVenster(titel: model.vraagAi ? t("Je maaltijdfoto") : model.titel, onder: model.vraagAi ? nil : model.onderTitel, sluit: { model.vraagAi ? model.nietNu() : (model.bladOpen = false) }) {
            VStack(alignment: .leading, spacing: 0) {
                if let beeld = model.voorbeeld {
                    Image(uiImage: beeld).resizable().scaledToFit().frame(maxWidth: .infinity).frame(height: 200)
                        .background(Color(hex: 0x111111)).clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                        .padding(.bottom, 16).accessibilityLabel(t("Je maaltijdfoto"))
                }
                if model.vraagAi {
                    VoedingToestemming(soort: .foto, ja: { Task { await model.aiAan() } }, nee: { model.nietNu() })
                } else {
                    fotoActies
                    if let fout = model.fout { VoedingMeldingRegel(tekst: fout).padding(.bottom, 16) }
                    else if model.bezig {
                        HStack(spacing: 10) {
                            ProgressView().tint(Kleur.accent)
                            Text(model.bezigTekst).font(.tekst(16)).foregroundStyle(Kleur.dim)
                        }
                        .padding(.vertical, 10).accessibilityElement(children: .combine)
                    }
                    if model.nakijken { lijst }
                    if !model.bezig, !model.nakijken {
                        Button(t("Opnieuw proberen")) { Task { await model.opnieuw() } }.buttonStyle(HoofdKnop())
                    }
                }
            }
            .padding(.top, 14)
        }
        .environmentObject(model.sessie)
        .presentationDetents([.large]).presentationDragIndicator(.visible)
        .presentationBackground(VoedingKleur.blad).presentationCornerRadius(22)
        .interactiveDismissDisabled(model.vraagAi)
        .modifier(FotoKiezer(open: $kiezen, model: model))
    }

    // De knoppen onder de foto: een andere foto kiezen of deze verwijderen (met een bevestiging in het blad zelf).
    @ViewBuilder private var fotoActies: some View {
        if model.magFotoActies {
            if model.bevestigVerwijderen {
                VStack(alignment: .leading, spacing: 12) {
                    Text(model.concept.items != nil
                         ? t("Foto verwijderen? Alleen deze foto en de herkende porties gaan weg. Er is nog geen maaltijd opgeslagen.")
                         : t("Foto verwijderen? Alleen deze foto gaat weg. Er is nog geen maaltijd opgeslagen."))
                        .font(.tekst(16)).foregroundStyle(Kleur.tekst).lineSpacing(4).fixedSize(horizontal: false, vertical: true)
                    Button(t("Ja, foto verwijderen")) { Task { await model.gooiWeg() } }.buttonStyle(VoedingStilKnop())
                    Button(t("Behouden")) { model.bevestigVerwijderen = false }.buttonStyle(VoedingLinkKnop())
                }
                .padding(.bottom, 14)
            } else {
                ViewThatFits(in: .horizontal) {
                    HStack(spacing: 10) { andereFoto.fixedSize(horizontal: true, vertical: false).frame(maxWidth: .infinity); weg.fixedSize(horizontal: true, vertical: false).frame(maxWidth: .infinity) }
                    VStack(spacing: 10) { andereFoto; weg }
                }
                .buttonStyle(VoedingRandKnop()).padding(.bottom, 16)
            }
        }
    }

    private var andereFoto: some View { Button(model.heeftFoto ? t("Andere foto kiezen") : t("Foto kiezen")) { kiezen = true } }
    @ViewBuilder private var weg: some View {
        if model.heeftFoto { Button(t("Foto verwijderen")) { model.fout = nil; model.bevestigVerwijderen = true } }
    }

    private var lijst: some View {
        VStack(alignment: .leading, spacing: 12) {
            ForEach(model.concept.items ?? []) { item in FotoIngredient(item: item, model: model) }
            VoedingStil(tekst: t("Geschatte waarden. Controleer de porties."))
            VoedingLabel(tekst: t("Maaltijd")).padding(.top, 4)
            VoedingPillen(maaltijd: Binding(get: { Maaltijd(rawValue: model.concept.maaltijd) ?? .nu }, set: { model.kiesMaaltijd($0.rawValue) }))
            Toggle(isOn: Binding(get: { model.concept.remember }, set: { model.zetOnthoud($0) })) {
                Text(t("Bewaar in Mijn maaltijden")).font(.tekst(16)).foregroundStyle(Kleur.tekst)
            }
            .tint(Kleur.accent).frame(minHeight: 44)
            Button(t("Toevoegen aan dag")) { Task { await model.bewaar() } }.buttonStyle(HoofdKnop()).padding(.top, 4)
            VoedingStil(tekst: t("Samen {kcal} kcal", ["kcal": VoedingTekst.heel(model.totaal["kcal"] ?? 0)])).multilineTextAlignment(.center).frame(maxWidth: .infinity)
        }
    }
}

/// Eén herkend ingrediënt: naam, kcal, macro's, de portie (schuif en gram) en de voedingswaarden om te verbeteren.
private struct FotoIngredient: View {
    @Environment(\.dynamicTypeSize) private var letters
    let item: FotoItem
    @ObservedObject var model: FotoModel
    @State private var open = false
    @State private var naam = ""

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                Text(item.name).font(.tekst(16, .semibold)).foregroundStyle(Kleur.tekst).fixedSize(horizontal: false, vertical: true)
                    .frame(maxWidth: .infinity, alignment: .leading)
                Text(VoedingTekst.kcal(item.kcal)).font(.tekst(15, .semibold)).foregroundStyle(Kleur.accent).lineLimit(1).fixedSize()
                Button { model.verwijder(item.id) } label: {
                    Image(systemName: "xmark").font(.system(size: 14, weight: .medium)).foregroundStyle(Kleur.dim).frame(width: 44, height: 44).contentShape(Rectangle())
                }
                .buttonStyle(.plain).accessibilityLabel(t("Verwijder {naam}", ["naam": item.name]))
            }
            VoedingStil(tekst: item.macroRegel)
            HStack(spacing: 10) {
                Slider(value: Binding(get: { min(item.grams, bovengrens) }, set: { model.zet(item.id, "grams", max(1, $0.rounded())) }), in: 1...bovengrens).tint(Kleur.accent).frame(minHeight: 44)
                    .accessibilityLabel(t("Portie {naam}", ["naam": item.name])).accessibilityValue(VoedingMaten.gramTekst(item.grams))
                VoedingGetalVeld(waarde: item.grams, label: t("Gram {naam}", ["naam": item.name]), breedte: 84) { if let n = $0, n >= 1, n <= 50_000, n != item.grams { model.zet(item.id, "grams", n) } }
                Text("g").font(.tekst(15)).foregroundStyle(Kleur.dim).accessibilityHidden(true)
            }
            DisclosureGroup(isExpanded: $open) {
                VStack(alignment: .leading, spacing: 8) {
                    VoedingLabel(tekst: t("Naam"))
                    TextField("", text: $naam).autocorrectionDisabled()
                        .onChange(of: naam) { _, nieuw in
                            let kort = String(nieuw.prefix(200))
                            if kort != nieuw { naam = kort } else if kort != item.name { model.zetNaam(item.id, kort) }
                        }
                        .voedingVeld().accessibilityLabel(t("Naam"))
                    LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 10), count: letters.isAccessibilitySize ? 1 : 2), alignment: .leading, spacing: 8) {
                        ForEach(FotoItem.velden, id: \.self) { veld in
                            VStack(alignment: .leading, spacing: 4) {
                                VoedingLabel(tekst: VoedingNakijkRegels.label(veld))
                                VoedingGetalVeld(waarde: item.waarde(veld), label: "\(VoedingNakijkRegels.label(veld)), \(item.name)") { if let n = $0, n >= 0, n <= 50_000, n != item.waarde(veld) { model.zet(item.id, veld, n) } }
                            }
                        }
                    }
                }
                .padding(.top, 8)
            } label: { Text(t("Voedingswaarden aanpassen")).font(.tekst(15)).foregroundStyle(Kleur.tekst).frame(minHeight: 44, alignment: .leading) }
            .tint(Kleur.accent)
        }
        .padding(.leading, 14).padding(.trailing, 10).padding(.vertical, 8)
        .background(Color(hex: 0x111111)).clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(Color(hex: 0x333333), lineWidth: 1))
        .onAppear { naam = item.name }
    }

    private var bovengrens: Double { max(1000, item.grams.rounded(.up)) }
}

// MARK: - Een foto kiezen

/// De keuze tussen de camera en de bibliotheek. De camera staat er alleen als de app de sleutel
/// NSCameraUsageDescription heeft en het toestel een camera: zonder die sleutel sluit iOS de app af.
struct FotoKiezer: ViewModifier {
    @Binding var open: Bool
    @ObservedObject var model: FotoModel
    @State private var bibliotheek = false
    @State private var camera = false
    @State private var keuze: PhotosPickerItem?

    static var cameraKan: Bool {
        Bundle.main.object(forInfoDictionaryKey: "NSCameraUsageDescription") != nil && UIImagePickerController.isSourceTypeAvailable(.camera)
    }

    func body(content: Content) -> some View {
        content
            .onChange(of: open) { _, nu in
                guard nu else { return }
                // Zonder camera is er niets te kiezen: de bibliotheek opent meteen.
                if !Self.cameraKan { open = false; bibliotheek = true }
            }
            .confirmationDialog(t("Foto toevoegen"), isPresented: Binding(get: { open && Self.cameraKan }, set: { if !$0 { open = false } }), titleVisibility: .hidden) {
                Button(t("Foto nemen")) { camera = true }
                Button(t("Kies uit je bibliotheek")) { bibliotheek = true }
                Button(t("Annuleren"), role: .cancel) {}
            }
            .photosPicker(isPresented: $bibliotheek, selection: $keuze, matching: .images, preferredItemEncoding: .compatible)
            .onChange(of: keuze) { _, item in
                guard let item else { return }
                keuze = nil
                Task {
                    if let data = try? await item.loadTransferable(type: Data.self), let beeld = UIImage(data: data) { await model.kies(beeld) }
                    else { model.kiesMislukt() }
                }
            }
            .fullScreenCover(isPresented: $camera) {
                FotoCamera { beeld in
                    camera = false
                    // Even wachten tot de camera dicht is: het blad kan niet openen terwijl een ander venster nog sluit.
                    if let beeld { Task { try? await Task.sleep(nanoseconds: 450_000_000); await model.kies(beeld) } }
                }
                .ignoresSafeArea()
            }
    }
}

private struct FotoCamera: UIViewControllerRepresentable {
    let klaar: (UIImage?) -> Void

    func makeCoordinator() -> Hulp { Hulp(klaar: klaar) }
    func makeUIViewController(context: Context) -> UIImagePickerController {
        let kiezer = UIImagePickerController()
        kiezer.sourceType = .camera
        kiezer.delegate = context.coordinator
        return kiezer
    }
    func updateUIViewController(_ controller: UIImagePickerController, context: Context) {}

    final class Hulp: NSObject, UIImagePickerControllerDelegate, UINavigationControllerDelegate {
        let klaar: (UIImage?) -> Void
        init(klaar: @escaping (UIImage?) -> Void) { self.klaar = klaar }
        func imagePickerController(_ picker: UIImagePickerController, didFinishPickingMediaWithInfo info: [UIImagePickerController.InfoKey: Any]) {
            klaar(info[.originalImage] as? UIImage)
        }
        func imagePickerControllerDidCancel(_ picker: UIImagePickerController) { klaar(nil) }
    }
}
