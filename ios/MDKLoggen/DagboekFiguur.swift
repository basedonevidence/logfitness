// Het MDK'tje bij de vijf standen van het Dagboek. Ze staan stil; enkel de stand die je koos beweegt, en alleen als de
// pagina in beeld is. Zo bewegen er nooit vijf figuren tegelijk. Ook gebruikt op het lege scherm van Progressie.
import SwiftUI

struct DagboekFiguur: View {
    @Environment(\.accessibilityReduceMotion) private var minderBeweging
    @Environment(\.inBeeld) private var inBeeld
    let stand: MDKtjeStand
    let grootte: CGFloat
    var beweegt = false

    /// Ruimte rond het figuur: wat boven zijn hoofd zweeft, komt buiten zijn vak.
    private static let rand: CGFloat = 0.7

    var body: some View {
        if beweegt && inBeeld && !minderBeweging {
            MDKtjeStandBeeld(grootte: grootte, stand: stand)
        } else {
            let marge = grootte * Self.rand, beeld = DagboekFiguurBeelden.beeld(stand)
            Canvas { context, _ in
                context.withCGContext { c in
                    c.translateBy(x: marge, y: marge)
                    beeld.teken(in: c, grootte: grootte, t: 0, stil: true)
                }
            }
            .frame(width: grootte + 2 * marge, height: grootte + 2 * marge).frame(width: grootte, height: grootte)
            .allowsHitTesting(false).accessibilityHidden(true)
        }
    }
}

/// De tekeningen, één keer ingelezen per stand.
@MainActor
enum DagboekFiguurBeelden {
    private static var bewaard: [MDKtjeStand: MDKtjeBeeld] = [:]
    static func beeld(_ stand: MDKtjeStand) -> MDKtjeBeeld {
        if let hier = bewaard[stand] { return hier }
        let nieuw = MDKtjeBeeld(stand: stand)
        bewaard[stand] = nieuw
        return nieuw
    }
}
