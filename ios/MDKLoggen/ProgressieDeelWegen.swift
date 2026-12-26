// Een deelkaart rechtstreeks naar Instagram of TikTok brengen (gevraagd door Max op 23/12/2026). Allebei lezen ze een
// afbeelding uit je foto's: de app zet je kaart daar eerst in en opent dan de andere app. Instagram opent meteen op die
// foto. TikTok neemt ze enkel zelf over met een eigen sleutel, dus daar zegt de app wat je nog moet doen.
import Photos
import SwiftUI

@MainActor
enum DeelWeg: String, CaseIterable, Identifiable {
    case instagram, tiktok
    nonisolated var id: String { rawValue }
    var naam: String { self == .instagram ? "Instagram" : "TikTok" }
    /// Waar de app naar luistert. Staat ook in Info.plist (LSApplicationQueriesSchemes), anders zegt iOS altijd nee.
    private var schema: String { self == .instagram ? "instagram" : "snssdk1233" }
    /// Enkel wat op je iPhone staat, krijgt een knop.
    static var opToestel: [DeelWeg] { allCases.filter { weg in URL(string: "\(weg.schema)://").map(UIApplication.shared.canOpenURL) ?? false } }

    func open(foto: String) async -> Bool {
        var adres = URLComponents()
        adres.scheme = schema; adres.host = self == .instagram ? "library" : "feed"
        if self == .instagram { adres.queryItems = [URLQueryItem(name: "LocalIdentifier", value: foto)] }
        guard let url = adres.url else { return false }
        return await UIApplication.shared.open(url)
    }

    /// Zet de kaart in Foto's en zegt welke foto het werd.
    static func bewaar(_ beeld: UIImage) async throws -> String {
        guard await PHPhotoLibrary.requestAuthorization(for: .addOnly) == .authorized else { throw AppFout(t("De app mag niets in je foto’s bewaren. Zet dat aan bij Instellingen, of kies Meer.")) }
        final class Plek: @unchecked Sendable { var id = "" }
        let plek = Plek(), data = beeld.jpegData(compressionQuality: 0.95)
        try await PHPhotoLibrary.shared().performChanges {
            guard let data else { return }
            let verzoek = PHAssetCreationRequest.forAsset()
            verzoek.addResource(with: .photo, data: data, options: nil)
            plek.id = verzoek.placeholderForCreatedAsset?.localIdentifier ?? ""
        }
        guard !plek.id.isEmpty else { throw AppFout(t("De kaart kon niet bewaard worden. Probeer het opnieuw.")) }
        return plek.id
    }
}

/// Een ronde knop met haar naam eronder.
struct DeelKnopVorm<Beeld: View>: View {
    let naam: String
    var bezig = false
    @ViewBuilder let beeld: () -> Beeld
    var body: some View {
        VStack(spacing: 7) {
            ZStack {
                Circle().fill(Color(hex: 0x262626)).overlay(Circle().strokeBorder(DagboekStijl.vlakRand, lineWidth: 1))
                if bezig { ProgressView().tint(Kleur.accent) } else { beeld() }
            }
            .frame(width: 60, height: 60)
            Text(naam).font(.tekst(14)).foregroundStyle(DagboekStijl.zacht).lineLimit(1).minimumScaleFactor(0.7).dynamicTypeSize(...DynamicTypeSize.xxxLarge)
        }
        .frame(maxWidth: .infinity).contentShape(Rectangle())
    }
}
/// Het merkteken van Instagram of TikTok, in het wit.
struct DeelMerk: View {
    let weg: DeelWeg
    private static let tiktok = SVGPad.lees("M12.525 0.02c1.31-0.02 2.61-0.01 3.91-0.02 0.08 1.53 0.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79l0 4.03c-1.44-0.05-2.89-0.35-4.2-0.97-0.57-0.26-1.1-0.59-1.62-0.93-0.01 2.92 0.01 5.84-0.02 8.75-0.08 1.4-0.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43 0.08-2.86-0.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-0.02-0.5-0.03-1-0.01-1.49 0.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72 0.02 1.48-0.04 2.96-0.04 4.44-0.99-0.32-2.15-0.23-3.02 0.37-0.63 0.41-1.11 1.04-1.36 1.75-0.21 0.51-0.15 1.07-0.14 1.61 0.24 1.64 1.82 3.02 3.5 2.87 1.12-0.01 2.19-0.66 2.77-1.61 0.19-0.33 0.4-0.67 0.41-1.06 0.1-1.79 0.06-3.57 0.07-5.36 0.01-4.03-0.01-8.05 0.02-12.07z")
    var body: some View {
        Canvas { c, maat in
            let s = maat.width / 24, groter = CGAffineTransform(scaleX: s, y: s), wit = GraphicsContext.Shading.color(Kleur.tekst)
            switch weg {
            case .tiktok: c.fill(Self.tiktok.applying(groter), with: wit)
            case .instagram:
                c.stroke(Path(roundedRect: CGRect(x: 2, y: 2, width: 20, height: 20), cornerRadius: 6, style: .continuous).applying(groter), with: wit, lineWidth: 2 * s)
                c.stroke(Path(ellipseIn: CGRect(x: 7.3, y: 7.3, width: 9.4, height: 9.4)).applying(groter), with: wit, lineWidth: 2 * s)
                c.fill(Path(ellipseIn: CGRect(x: 16.1, y: 5.3, width: 2.6, height: 2.6)).applying(groter), with: wit)
            }
        }
        .frame(width: 27, height: 27).accessibilityHidden(true)
    }
}
