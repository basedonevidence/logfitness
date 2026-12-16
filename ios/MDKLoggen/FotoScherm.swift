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
                PaginaKop(titel: "Je maaltijd in beeld.", terug: "Voeding")
                Text("Neem een foto of kies er een uit je bibliotheek, en controleer je porties.")
                    .font(.tekst(16)).foregroundStyle(Kleur.dim).lineSpacing(8).fixedSize(horizontal: false, vertical: true)
                    .padding(.top, 12).padding(.bottom, 26)

                if let kapot = model.kapot {
                    Button { model.wisKapot() } label: {
                        Text(kapot).font(.tekst(14)).underline().foregroundStyle(Kleur.accent).multilineTextAlignment(.leading)
                            .frame(minHeight: 44, alignment: .leading)
                    }
                    .buttonStyle(.plain).padding(.bottom, 8)
                }
                if model.concept.wacht, !model.bladOpen, !model.bezig {
                    Text("Je foto staat klaar. Tik op Foto (1) om verder te werken.")
                        .font(.tekst(13)).foregroundStyle(Kleur.accent).multilineTextAlignment(.center)
                        .padding(.vertical, 8).padding(.horizontal, 12).frame(maxWidth: .infinity)
                        .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(Kleur.accent.opacity(0.33), lineWidth: 1))
                        .padding(.bottom, 8)
                }
                Button { if model.tik() { kiezen = true } } label: {
                    if model.concept.wacht {
                        HStack(spacing: 10) {
                            Text("FOTO")
                            Text("1").font(.tekst(12, .bold)).foregroundStyle(Color(hex: 0x0f0f0f)).frame(minWidth: 22, minHeight: 22)
                                .background(Color(hex: 0x0f0f0f, alpha: 0.18)).clipShape(Capsule()).accessibilityHidden(true)
                        }
                    } else { Text("FOTO TOEVOEGEN") }
                }
                .buttonStyle(HoofdKnop()).disabled(model.kapot != nil)
                .accessibilityLabel(model.concept.wacht ? "Foto (1), onafgewerkte foto" : "Foto toevoegen")

                Text("Een verse foto of een schermafbeelding uit je bibliotheek. De app herkent hem; jij bevestigt de porties.")
                    .font(.tekst(14)).foregroundStyle(Kleur.dim).lineSpacing(6).fixedSize(horizontal: false, vertical: true).padding(.top, 16)

                Button { naarVoeding() } label: {
                    HStack(spacing: 6) {
                        Image(systemName: "arrow.left").font(.system(size: 13)).accessibilityHidden(true)
                        Text("Naar je voeding").underline()
                    }
                    .font(.tekst(15)).foregroundStyle(Kleur.accent).frame(minHeight: 44, alignment: .leading).contentShape(Rectangle())
                }
                .buttonStyle(.plain).padding(.top, 18)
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
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                HStack(alignment: .top) {
                    VStack(alignment: .leading, spacing: 12) {
                        Eyebrow(tekst: model.eyebrow)
                        Text(model.titel).font(.kop(38)).foregroundStyle(Kleur.tekst).fixedSize(horizontal: false, vertical: true)
                            .accessibilityAddTraits(.isHeader)
                    }
                    Spacer(minLength: 8)
                    Button { model.bladOpen = false } label: {
                        Image(systemName: "xmark").font(.system(size: 18, weight: .regular)).foregroundStyle(Kleur.dim).frame(width: 44, height: 44)
                    }
                    .buttonStyle(.plain).accessibilityLabel("Sluiten")
                }
                .padding(.bottom, 18)

                if let beeld = model.voorbeeld {
                    Image(uiImage: beeld).resizable().scaledToFit().frame(maxWidth: .infinity).frame(height: 200)
                        .background(Color(hex: 0x1a1a1a)).clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                        .padding(.bottom, 18).accessibilityLabel("Je maaltijdfoto")
                }
                fotoActies
                if let fout = model.fout {
                    MeerFoutVak(tekst: fout).padding(.bottom, 16)
                } else if model.bezig {
                    HStack(spacing: 10) {
                        ProgressView().tint(Kleur.accent)
                        Text(model.bezigTekst).font(.tekst(15)).foregroundStyle(Kleur.dim)
                    }
                    .padding(.bottom, 16)
                }
                if model.nakijken { lijst }
                if !model.bezig, !model.nakijken {
                    Button("OPNIEUW PROBEREN") { Task { await model.opnieuw() } }.buttonStyle(HoofdKnop())
                }
            }
            .padding(.horizontal, 20).padding(.top, 26).padding(.bottom, 30)
        }
        .scrollDismissesKeyboard(.interactively)
        .background(Color(hex: 0x111111).ignoresSafeArea())
        .presentationDetents([.large]).presentationDragIndicator(.visible)
        .presentationCornerRadius(24)
        .preferredColorScheme(.dark)
        .modifier(FotoKiezer(open: $kiezen, model: model))
    }

    // De knoppen onder de foto: een andere foto kiezen of deze verwijderen (met een bevestiging in het blad zelf).
    @ViewBuilder private var fotoActies: some View {
        if model.magFotoActies {
            if model.bevestigVerwijderen {
                VStack(alignment: .leading, spacing: 12) {
                    (Text("Foto verwijderen? ").font(.tekst(14, .semibold)).foregroundColor(Color(hex: 0xffb8ad))
                     + Text(model.concept.items != nil ? "Alleen deze foto en de herkende porties gaan weg. Er is nog geen maaltijd opgeslagen." : "Alleen deze foto gaan weg. Er is nog geen maaltijd opgeslagen."))
                        .font(.tekst(14)).foregroundStyle(Kleur.tekst).lineSpacing(5).fixedSize(horizontal: false, vertical: true)
                    HStack(spacing: 8) {
                        Button("JA, FOTO VERWIJDEREN") { Task { await model.gooiWeg() } }.buttonStyle(HoofdKnop())
                        Button("BEHOUDEN") { model.bevestigVerwijderen = false }.buttonStyle(MeerStilKnop())
                    }
                }
                .padding(14)
                .background(Color(hex: 0x2a1817)).clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(Color(hex: 0x6b3f3c), lineWidth: 1))
                .padding(.bottom, 18)
            } else {
                HStack(spacing: 8) {
                    Button { kiezen = true } label: {
                        Label(model.heeftFoto ? "Andere foto kiezen" : "Foto kiezen", systemImage: "camera")
                    }
                    .buttonStyle(FotoActieKnop())
                    if model.heeftFoto {
                        Button { model.fout = nil; model.bevestigVerwijderen = true } label: { Label("Foto verwijderen", systemImage: "trash") }
                            .buttonStyle(FotoActieKnop(gevaar: true))
                    }
                }
                .padding(.bottom, 16)
            }
        }
    }

    private var lijst: some View {
        VStack(alignment: .leading, spacing: 12) {
            ForEach(model.concept.items ?? []) { item in
                FotoIngredient(item: item, model: model)
            }
            Text("Geschatte waarden. Controleer de porties.").font(.tekst(14)).foregroundStyle(Kleur.dim).padding(.top, 4)

            Text("Maaltijd").font(.tekst(14)).foregroundStyle(Kleur.dim).padding(.top, 6)
            HStack(spacing: 8) {
                ForEach(FotoModel.maaltijden, id: \.sleutel) { maaltijd in
                    let gekozen = model.concept.maaltijd == maaltijd.sleutel
                    Button { model.kiesMaaltijd(maaltijd.sleutel) } label: {
                        Text(maaltijd.naam).font(.tekst(14, .medium)).lineLimit(1).minimumScaleFactor(0.8)
                            .foregroundStyle(gekozen ? Kleur.accent : Kleur.tekst)
                            .frame(maxWidth: .infinity, minHeight: 46)
                            .background(gekozen ? Kleur.accent.opacity(0.12) : Color(hex: 0x171717))
                            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                            .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(gekozen ? Kleur.accent : Kleur.lijn, lineWidth: 1))
                    }
                    .buttonStyle(.plain).accessibilityAddTraits(gekozen ? .isSelected : [])
                }
            }

            Button { model.zetOnthoud(!model.concept.remember) } label: {
                HStack(spacing: 10) {
                    Image(systemName: model.concept.remember ? "checkmark.square.fill" : "square").font(.system(size: 20))
                        .foregroundStyle(model.concept.remember ? Kleur.accent : Kleur.dim).accessibilityHidden(true)
                    Text("Bewaar in Mijn maaltijden").font(.tekst(15)).foregroundStyle(Kleur.dim)
                }
                .frame(minHeight: 44, alignment: .leading).contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Bewaar in Mijn maaltijden").accessibilityValue(model.concept.remember ? "Aan" : "Uit").accessibilityAddTraits(.isToggle)

            Button { Task { await model.bewaar() } } label: {
                Text("TOEVOEGEN AAN DAG  \(Int((model.totaal["kcal"] ?? 0).rounded())) KCAL")
            }
            .buttonStyle(HoofdKnop()).padding(.top, 4)
        }
    }
}

/// Eén herkend ingrediënt: naam, kcal, macro's, de portie (schuif en gram) en de voedingswaarden om te verbeteren.
private struct FotoIngredient: View {
    let item: FotoItem
    @ObservedObject var model: FotoModel
    @State private var open = false
    @State private var naam = ""

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .firstTextBaseline, spacing: 10) {
                Text(item.name).font(.tekst(16, .semibold)).foregroundStyle(Kleur.tekst).fixedSize(horizontal: false, vertical: true)
                    .frame(maxWidth: .infinity, alignment: .leading)
                Text("\(Int(item.kcal.rounded())) kcal").font(.tekst(15, .medium)).foregroundStyle(Kleur.accent).lineLimit(1).fixedSize()
                Button { model.verwijder(item.id) } label: {
                    Image(systemName: "xmark").font(.system(size: 14)).foregroundStyle(Kleur.dim).frame(width: 44, height: 44)
                }
                .buttonStyle(.plain).accessibilityLabel("Verwijder \(item.name)")
            }
            Text(item.macroRegel).font(.tekst(14)).foregroundStyle(Kleur.dim)
            HStack(spacing: 10) {
                Slider(value: Binding(get: { min(item.grams, bovengrens) }, set: { model.zet(item.id, "grams", max(1, $0.rounded())) }), in: 1...bovengrens)
                    .tint(Kleur.accent).accessibilityLabel("Portie \(item.name)").accessibilityValue("\(FotoGetal.toon(item.grams)) gram")
                FotoGetalVeld(waarde: item.grams, minimum: 1, label: "Gram \(item.name)") { model.zet(item.id, "grams", $0) }.frame(width: 84)
                Text("g").font(.tekst(15)).foregroundStyle(Kleur.dim)
            }
            Button { open.toggle() } label: {
                HStack(spacing: 8) {
                    Image(systemName: open ? "chevron.down" : "chevron.right").font(.system(size: 11, weight: .semibold)).accessibilityHidden(true)
                    Text("Voedingswaarden aanpassen").font(.tekst(14))
                }
                .foregroundStyle(Kleur.dim).frame(minHeight: 44, alignment: .leading).contentShape(Rectangle())
            }
            .buttonStyle(.plain).accessibilityValue(open ? "Open" : "Dicht")
            if open {
                VStack(alignment: .leading, spacing: 6) {
                    Text("Naam").font(.tekst(13)).foregroundStyle(Kleur.dim)
                    TextField("", text: $naam).autocorrectionDisabled()
                        .onChange(of: naam) { _, nieuw in
                            let kort = String(nieuw.prefix(200))
                            if kort != nieuw { naam = kort } else if kort != item.name { model.zetNaam(item.id, kort) }
                        }
                        .modifier(MeerVeld()).accessibilityLabel("Naam")
                }
                LazyVGrid(columns: [GridItem(.flexible(), spacing: 10), GridItem(.flexible(), spacing: 10)], alignment: .leading, spacing: 10) {
                    ForEach(FotoItem.velden, id: \.self) { veld in
                        VStack(alignment: .leading, spacing: 6) {
                            Text(FotoItem.labels[veld] ?? veld).font(.tekst(13)).foregroundStyle(Kleur.dim)
                            FotoGetalVeld(waarde: item.waarde(veld), minimum: 0, label: FotoItem.labels[veld] ?? veld) { model.zet(item.id, veld, $0) }
                        }
                    }
                }
            }
        }
        .padding(14)
        .background(Color(hex: 0x171717)).clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(Kleur.lijn, lineWidth: 1))
        .onAppear { naam = item.name }
    }

    private var bovengrens: Double { max(1000, item.grams.rounded(.up)) }
}

/// Een getalveld dat tijdens het typen niet onder de vingers verandert: de lijst krijgt elke geldige waarde, het
/// veld zelf toont pas de berekende waarde wanneer de klant het verlaat.
private struct FotoGetalVeld: View {
    let waarde: Double
    let minimum: Double
    let label: String
    let zet: (Double) -> Void
    @State private var tekst = ""
    @FocusState private var actief: Bool

    var body: some View {
        TextField("", text: $tekst).keyboardType(.decimalPad).focused($actief)
            .onAppear { tekst = FotoGetal.toon(waarde).replacingOccurrences(of: ".", with: ",") }
            .onChange(of: waarde) { _, nieuw in if !actief { tekst = FotoGetal.toon(nieuw).replacingOccurrences(of: ".", with: ",") } }
            .onChange(of: actief) { _, nu in if !nu { tekst = FotoGetal.toon(waarde).replacingOccurrences(of: ".", with: ",") } }
            .onChange(of: tekst) { _, nieuw in
                guard actief, let getal = Getal.lees(nieuw), getal >= minimum, getal <= 50000, getal != waarde else { return }
                zet(getal)
            }
            .modifier(MeerVeld()).accessibilityLabel(label)
    }
}

private struct FotoActieKnop: ButtonStyle {
    var gevaar = false
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.tekst(14)).lineLimit(1).minimumScaleFactor(0.8)
            .foregroundStyle(gevaar ? Color(hex: 0xffb8ad) : Kleur.tekst)
            .padding(.horizontal, 10).frame(maxWidth: .infinity, minHeight: 46)
            .background(gevaar ? Color(hex: 0x2a1817, alpha: 0.5) : Color(hex: 0x171717))
            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(gevaar ? Color(hex: 0x6b3f3c) : (configuration.isPressed ? Kleur.accent : Kleur.lijn), lineWidth: 1))
    }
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
            .confirmationDialog("Foto toevoegen", isPresented: Binding(get: { open && Self.cameraKan }, set: { if !$0 { open = false } }), titleVisibility: .hidden) {
                Button("Foto nemen") { camera = true }
                Button("Kies uit je bibliotheek") { bibliotheek = true }
                Button("Annuleren", role: .cancel) {}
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
