// Naar rechts vegen brengt je overal terug naar het vorige scherm (Max, 23/12/2026):
//   - een pagina: het gebaar van iOS zelf, over het hele scherm (vanaf iOS 26) of vanaf de linkerrand. iOS zet dat
//     gebaar uit zodra de navigatiebalk verborgen is, en dat is ze overal in deze app; `terugVegen()` zet het weer aan;
//   - een blad (een oefening, een maaltijd, een doel): het blad schuift met je vinger mee naar rechts, weg van het
//     scherm eronder. Dat gebaar kent iOS niet; `TerugVeeg` luistert daarom één keer mee op het venster van de app;
//   - de eerste pagina van een tabblad: het tabblad schuift weg en het tabblad waar je vandaan kwam komt eronder
//     tevoorschijn (`TabVeeg`). Zo eindig je altijd op Vandaag.
// Wie minder beweging vraagt aan zijn toestel, ziet het blad of het tabblad gewoon verdwijnen.
import SwiftUI
import UIKit
import PhotosUI

@MainActor
final class TerugVeeg: NSObject, UIGestureRecognizerDelegate {
    static let gedeeld = TerugVeeg()

    private enum Doel { case blad(UIViewController), pagina(UINavigationController), tabblad }
    private var doel: Doel?
    private lazy var veeg: UIPanGestureRecognizer = {
        let veeg = UIPanGestureRecognizer(target: self, action: #selector(beweeg))
        veeg.maximumNumberOfTouches = 1
        veeg.delegate = self
        return veeg
    }()

    /// Een pagina staat in beeld: haar stapel mag terug, en het venster luistert mee voor de bladen.
    func zetAan(_ stapel: UINavigationController?, venster: UIWindow?) {
        if let venster, veeg.view !== venster { veeg.view?.removeGestureRecognizer(veeg); venster.addGestureRecognizer(veeg) }
        guard let stapel else { return }
        for gebaar in Self.gebaren(stapel) { gebaar.isEnabled = true; if gebaar.delegate !== self { gebaar.delegate = self } }
    }

    private static func gebaren(_ stapel: UINavigationController) -> [UIGestureRecognizer] {
        var uit = [stapel.interactivePopGestureRecognizer]
        if #available(iOS 26.0, *), !zelfPagina { uit.append(stapel.interactiveContentPopGestureRecognizer) }
        return uit.compactMap { $0 }
    }

    /// Voor iOS 26 kent iOS enkel de veeg vanaf de linkerrand; de rest van het scherm doet `veeg` dan zelf. In een testbouw
    /// zet `MDK_OUDE_VEEG=1` die weg ook op een nieuw toestel aan.
    private static let zelfPagina: Bool = {
        #if DEBUG
        if ProcessInfo.processInfo.environment["MDK_OUDE_VEEG"] == "1" { return true }
        #endif
        if #available(iOS 26.0, *) { return false }
        return true
    }()

    // MARK: wanneer het gebaar begint

    func gestureRecognizer(_ gebaar: UIGestureRecognizer, shouldReceive aanraking: UITouch) -> Bool {
        guard gebaar === veeg else { return !Self.eigenBeweging(aanraking.view) }
        // Een tweede vinger tijdens een veeg telt niet: de veeg blijft van het scherm waar ze begon, en rondt af.
        guard veeg.state != .began, veeg.state != .changed else { return false }
        doel = Self.eigenBeweging(aanraking.view) ? nil : zoek(aanraking)
        return doel != nil
    }

    func gestureRecognizerShouldBegin(_ gebaar: UIGestureRecognizer) -> Bool {
        if let sleep = gebaar as? UIPanGestureRecognizer {
            // Bij de eerste beweging is de snelheid soms nog nul: dan zegt de afgelegde weg waar het heen gaat. Weet ook die
            // het nog niet, dan beslist het gebaar van iOS zelf: dat begint enkel bij een veeg opzij.
            let snelheid = sleep.velocity(in: sleep.view), weg = sleep.translation(in: sleep.view)
            let richting = snelheid == .zero ? weg : snelheid
            guard richting == .zero ? gebaar !== veeg : richting.x > abs(richting.y) * 1.4 else { return false }
        }
        if gebaar === veeg {
            switch doel {
            case .pagina(let stapel)?: return Self.kan(stapel)
            case .blad(let blad)?: return Self.mag(blad)
            case .tabblad?: return true
            case nil: return false
            }
        }
        guard let stapel = gebaar.view?.next as? UINavigationController else { return false }
        return Self.kan(stapel)
    }

    /// Kan de bovenste pagina van deze stapel nu weg?
    private static func kan(_ stapel: UINavigationController) -> Bool {
        stapel.viewControllers.count > 1 && stapel.transitionCoordinator == nil && mag(stapel.topViewController)
    }

    /// Staat er op deze pagina of in dit blad iets wat nog niet bewaard is, dan vraagt het dat zelf eerst en blijft het staan.
    private static func mag(_ pagina: UIViewController?) -> Bool {
        guard let pagina else { return true }
        if let zoeker = pagina as? TerugVeegZoeker.Zoeker { return zoeker.eerst?() ?? true }
        return pagina.children.allSatisfy(mag)
    }

    /// Dit blad sluit niet zomaar, maar stelt bij een veeg zelf zijn vraag.
    private static func vraagt(_ blad: UIViewController) -> Bool {
        (blad as? TerugVeegZoeker.Zoeker)?.eerst != nil || blad.children.contains(where: vraagt)
    }

    /// Loslaten: ver genoeg of snel genoeg gaat weg, tenzij je vinger zelf al terugging.
    private static func gaatWeg(_ weg: CGFloat, _ snelheid: CGFloat, vanaf: CGFloat, snel: CGFloat = 650) -> Bool {
        snelheid > snel || (weg > vanaf && snelheid > -200)
    }

    /// Een blad heeft zijn eigen gebaar om het naar beneden te trekken: dat wacht tot vaststaat dat dit geen veeg naar
    /// rechts is. Dat is na enkele punten beslist. Zo gaat ook een stap in een blad (het plusje bij Voeding) terug.
    func gestureRecognizer(_ gebaar: UIGestureRecognizer, shouldBeRequiredToFailBy ander: UIGestureRecognizer) -> Bool {
        guard ander is UIPanGestureRecognizer, ander !== gebaar else { return false }
        if gebaar === veeg { if case .pagina = doel { return false } else { return doel != nil } }
        guard let vlak = ander.view, let blad = bovensteBlad else { return false }
        return vlak === blad.presentationController?.presentedView
    }

    /// Het blad dat bovenaan ligt, of nil als er geen open is.
    private var bovensteBlad: UIViewController? {
        guard let begin = (veeg.view as? UIWindow)?.rootViewController else { return nil }
        var boven = begin
        while let volgende = boven.presentedViewController { boven = volgende }
        return boven === begin ? nil : boven
    }

    /// Een grafiek waar je met je vinger over schuift, een schuif, een veld waarin je net tekst typte, of iets wat zelf opzij beweegt en nog niet aan zijn begin staat:
    /// daar is vegen al iets anders.
    private static func eigenBeweging(_ vlak: UIView?) -> Bool {
        var hier = vlak
        while let nu = hier {
            if nu is ProgressieSchuifVlak || nu is UISlider || (nu.isFirstResponder && (nu as? UIKeyInput)?.hasText == true) { return true }
            if let rol = nu as? UIScrollView, rol.isScrollEnabled, rol.contentSize.width > rol.bounds.width + 1, rol.contentOffset.x > 1 - rol.adjustedContentInset.left { return true }
            hier = nu.superview
        }
        return false
    }

    /// Waar deze aanraking naar terug kan: de vorige pagina van een stapel, of het scherm onder het bovenste blad.
    private func zoek(_ aanraking: UITouch) -> Doel? {
        var stap: UIResponder? = aanraking.view, inStapel = false
        while let hier = stap {
            if let stapel = hier as? UINavigationController {
                inStapel = true
                if stapel.viewControllers.count > 1 {
                    // Vanaf iOS 26 doet iOS dit zelf, met de vorige pagina zichtbaar onder je vinger.
                    return Self.zelfPagina ? .pagina(stapel) : nil
                }
            }
            stap = hier.next
        }
        if bovensteBlad == nil { return inStapel && TabVeeg.gedeeld.kan ? .tabblad : nil }
        guard let boven = bovensteBlad, !boven.isBeingDismissed, !boven.isBeingPresented, !boven.isModalInPresentation || Self.vraagt(boven),
              boven.presentationController is UISheetPresentationController,
              !(boven is UIAlertController), !(boven is UIActivityViewController), !(boven is PHPickerViewController) else { return nil }
        return .blad(boven)
    }

    // MARK: het blad volgt de vinger

    /// De donkere laag die iOS over het scherm eronder legt: ze wordt lichter naarmate het blad verder weg is.
    private var donker: [UIView] = []

    @objc private func beweeg() {
        guard let venster = veeg.view else { return }
        let weg = max(0, veeg.translation(in: venster).x), snelheid = veeg.velocity(in: venster).x
        switch doel {
        case .pagina(let stapel)?:
            if veeg.state == .ended, Self.gaatWeg(weg, snelheid, vanaf: 60, snel: 500), stapel.viewControllers.count > 1, stapel.transitionCoordinator == nil {
                stapel.popViewController(animated: !UIAccessibility.isReduceMotionEnabled)
            }
        case .tabblad?:
            switch veeg.state {
            case .began: TabVeeg.gedeeld.begin(breedte: venster.bounds.width, weg)
            case .changed: TabVeeg.gedeeld.beweeg(weg)
            case .ended: Self.gaatWeg(weg, snelheid, vanaf: venster.bounds.width * 0.32) ? TabVeeg.gedeeld.rondAf(snelheid) : TabVeeg.gedeeld.veerTerug()
            case .cancelled, .failed: TabVeeg.gedeeld.veerTerug()
            default: break
            }
        case .blad(let blad)?:
            // Het blad zelf zet iOS telkens terug op zijn plaats; de laag eromheen blijft van ons.
            guard let laag = blad.presentationController?.containerView else { return }
            switch veeg.state {
            case .began: begin(laag); zet(laag, weg)
            case .changed: zet(laag, weg)
            case .ended: Self.gaatWeg(weg, snelheid, vanaf: laag.bounds.width * 0.32) ? schuifWeg(blad, laag, van: weg, snelheid) : veerTerug(laag)
            case .cancelled, .failed: veerTerug(laag)
            default: break
            }
        case nil: return
        }
    }

    private func begin(_ laag: UIView) {
        laag.endEditing(true)
        // iOS legt die laag over het vorige scherm (vanaf iOS 26) of achter het blad zelf. Ze is altijd breder dan het scherm.
        let onder = (laag.superview?.subviews ?? []).prefix { $0 !== laag }.last
        let kandidaten = laag.subviews + (onder?.subviews ?? []) + (onder?.subviews.flatMap(\.subviews) ?? [])
        donker = kandidaten.filter { $0.bounds.width > laag.bounds.width * 1.5 && ($0.backgroundColor?.cgColor.alpha ?? 0) > 0.05 }
        laag.layer.shadowColor = UIColor.black.cgColor; laag.layer.shadowRadius = 18; laag.layer.shadowOffset = CGSize(width: -6, height: 0); laag.layer.shadowOpacity = 0.5
    }

    private func zet(_ laag: UIView, _ weg: CGFloat) {
        laag.transform = CGAffineTransform(translationX: weg, y: 0)
        let over = 1 - min(1, weg / max(1, laag.bounds.width))
        for vlak in donker { vlak.alpha = over }
    }

    private func klaar(_ laag: UIView) {
        donker = []
        laag.layer.shadowOpacity = 0
    }

    private func veerTerug(_ laag: UIView) {
        UIView.animate(withDuration: 0.32, delay: 0, usingSpringWithDamping: 0.9, initialSpringVelocity: 0, options: [.allowUserInteraction]) { self.zet(laag, 0) } completion: { af in
            // Een nieuwe veeg die al begon, ruimt zelf op.
            if af { self.klaar(laag) }
        }
    }

    private func schuifWeg(_ blad: UIViewController, _ laag: UIView, van weg: CGFloat, _ snelheid: CGFloat) {
        let breedte = laag.bounds.width
        let duur = UIAccessibility.isReduceMotionEnabled ? 0 : min(0.3, max(0.14, Double((breedte - weg) / max(1100, snelheid))))
        // Tot het blad weg is, telt geen enkele tik (hoogstens 0,3 seconde): een snelle tik viel anders op de donkere laag
        // eronder, en dan ging ook het blad daaronder dicht.
        let venster = laag.window
        venster?.isUserInteractionEnabled = false
        UIView.animate(withDuration: duur, delay: 0, options: [.curveEaseOut]) { self.zet(laag, breedte + 24) } completion: { _ in
            venster?.isUserInteractionEnabled = true
            // Sloot het blad intussen vanzelf (bewaard, of gekozen), dan is er niets meer te sluiten.
            guard blad.presentingViewController != nil, !blad.isBeingDismissed else { self.klaar(laag); return }
            blad.dismiss(animated: false) { self.klaar(laag) }
        }
    }
}

// MARK: - Een tabblad wegvegen

/// Waar een veeg over de eerste pagina van een tabblad staat. De schil tekent ermee (`TabLaag`).
@MainActor
final class TabVeeg: ObservableObject {
    static let gedeeld = TabVeeg()

    struct Stand {
        /// Het tabblad onder je vinger, en het tabblad dat eronder tevoorschijn komt.
        let boven: Tab, onder: Tab
        let breedte: CGFloat
        var weg: CGFloat
        /// Losgelaten en op weg naar het vorige tabblad: het menu onderaan licht dat al op.
        var landt = false
        var deel: CGFloat { min(1, max(0, weg / max(1, breedte))) }
    }
    @Published private(set) var stand: Stand?
    weak var navigatie: Navigatie?

    var kan: Bool { stand == nil && navigatie?.vorige != nil }

    func begin(breedte: CGFloat, _ weg: CGFloat) {
        guard stand == nil, let navigatie, let onder = navigatie.vorige else { return }
        stand = Stand(boven: navigatie.tab, onder: onder, breedte: breedte, weg: weg)
    }
    func beweeg(_ weg: CGFloat) { if stand?.landt == false { stand?.weg = weg } }

    func rondAf(_ snelheid: CGFloat) {
        guard let nu = stand, !nu.landt else { return }
        let duur = UIAccessibility.isReduceMotionEnabled ? 0 : min(0.3, max(0.14, Double((nu.breedte - nu.weg) / max(1100, snelheid))))
        withAnimation(.easeOut(duration: duur)) { stand?.landt = true; stand?.weg = nu.breedte + 18 } completion: { [weak self] in
            guard let self else { return }
            // Tikte je intussen zelf op een ander tabblad, dan blijf je daar.
            if self.navigatie?.tab == nu.boven { self.navigatie?.terugNaarVorige() }
            self.stand = nil
        }
    }
    func veerTerug() {
        guard let nu = stand, !nu.landt else { return }
        stand?.landt = false
        withAnimation(.spring(duration: UIAccessibility.isReduceMotionEnabled ? 0 : 0.3, bounce: 0.05)) { stand?.weg = 0 } completion: { [weak self] in
            if self?.stand?.boven == nu.boven, self?.stand?.weg == 0 { self?.stand = nil }
        }
    }
}

/// Eén tabblad in de stapel van vijf. Tijdens een veeg ligt het tabblad onder je vinger boven en schuift het mee; het vorige
/// komt eronder een stukje mee naar voren, zoals bij een gewone pagina.
struct TabLaag: ViewModifier {
    @ObservedObject private var veeg = TabVeeg.gedeeld
    let tab: Tab
    let actief: Bool

    func body(content: Content) -> some View {
        let stand = veeg.stand, boven = stand?.boven == tab, onder = stand?.onder == tab, weg = stand?.weg ?? 0, breedte = stand?.breedte ?? 0
        content
            .overlay { Color.black.opacity(onder ? 0.45 * (1 - (stand?.deel ?? 1)) : 0).allowsHitTesting(false).accessibilityHidden(true) }
            .overlay(alignment: .leading) {
                LinearGradient(colors: [.clear, .black.opacity(0.5)], startPoint: .leading, endPoint: .trailing)
                    .frame(width: 18).offset(x: -18).opacity(boven ? 1 : 0).allowsHitTesting(false).accessibilityHidden(true)
            }
            .offset(x: boven ? weg : onder ? min(0, weg - breedte) * 0.28 : 0)
            .opacity(boven || onder || (stand == nil && actief) ? 1 : 0)
            .allowsHitTesting(actief && stand == nil)
            .zIndex(boven ? 2 : onder ? 1 : 0)
    }
}

// MARK: - Aanzetten vanuit SwiftUI

struct TerugVeegZoeker: UIViewControllerRepresentable {
    var eerst: (() -> Bool)?
    func makeUIViewController(context: Context) -> Zoeker { Zoeker() }
    func updateUIViewController(_ zoeker: Zoeker, context: Context) { zoeker.eerst = eerst }

    final class Zoeker: UIViewController {
        var eerst: (() -> Bool)?
        override func loadView() { view = UIView(); view.isUserInteractionEnabled = false }
        override func viewDidAppear(_ animated: Bool) {
            super.viewDidAppear(animated)
            TerugVeeg.gedeeld.zetAan(navigationController, venster: view.window)
        }
    }
}

extension View {
    /// Zit in `.pagina()`: vegen naar rechts gaat terug, ook met een verborgen navigatiebalk. `eerst` is voor een pagina
    /// waar iets kan staan wat nog niet bewaard is: ze stelt dan zelf haar vraag en geeft false terug.
    func terugVegen(eerst: (() -> Bool)? = nil) -> some View { background { TerugVeegZoeker(eerst: eerst).allowsHitTesting(false).accessibilityHidden(true) } }

    /// Een blad waarin iets staat wat nog niet bewaard is (`gewijzigd`): vegen vraagt eerst of je wil stoppen, en naar beneden
    /// trekken sluit het niet. Het kruisje zet zelf `vraag` aan.
    func vraagtVoorSluiten(_ gewijzigd: Bool, _ vraag: Binding<Bool>, sluit: @escaping () -> Void) -> some View {
        terugVegen(eerst: gewijzigd ? { vraag.wrappedValue = true; return false } : nil)
            .interactiveDismissDisabled(gewijzigd)
            .alert(t("Stoppen zonder te bewaren?"), isPresented: vraag) {
                Button(t("Verder invullen"), role: .cancel) {}
                Button(t("Niet bewaren"), role: .destructive, action: sluit)
            } message: { Text(t("Wat je hier invulde, gaat verloren.")) }
    }
}
