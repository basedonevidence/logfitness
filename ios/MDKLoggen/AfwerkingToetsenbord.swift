// Een knop "Klaar" boven het cijferblok, in elk scherm en elk blad. Het cijferblok van iOS heeft zelf geen knop om
// te sluiten. De invoervelden van SwiftUI aanvaarden geen eigen `inputAccessoryView` (15/12/2026 geprobeerd: de balk
// verscheen niet), dus de balk zweeft los: zodra het toetsenbord opent voor een veld zonder Return-toets, komt ze
// in het venster net boven het toetsenbord te staan, en ze verdwijnt met het toetsenbord. Dat werkt ook in bladen
// (sheets), want die staan in hetzelfde venster. Wordt één keer ingesteld bij de start van de app (MDKLoggenApp).
import UIKit

@MainActor
enum AfwerkingToetsenbord {
    private static var ingesteld = false
    private static weak var actief: UIResponder?
    private static var balk: AfwerkingKlaarBalk?

    /// Eén keer bij de start: volgt welk veld actief is en waar het toetsenbord staat.
    static func installeer() {
        guard !ingesteld else { return }
        ingesteld = true
        let centrum = NotificationCenter.default
        for naam in [UITextField.textDidBeginEditingNotification, UITextView.textDidBeginEditingNotification] {
            centrum.addObserver(forName: naam, object: nil, queue: .main) { melding in
                let veld = melding.object as? UIResponder
                MainActor.assumeIsolated { actief = veld }
            }
        }
        for naam in [UIResponder.keyboardWillShowNotification, UIResponder.keyboardWillChangeFrameNotification] {
            centrum.addObserver(forName: naam, object: nil, queue: .main) { melding in
                let kader = (melding.userInfo?[UIResponder.keyboardFrameEndUserInfoKey] as? NSValue)?.cgRectValue
                MainActor.assumeIsolated { plaats(kader) }
            }
        }
        centrum.addObserver(forName: UIResponder.keyboardWillHideNotification, object: nil, queue: .main) { _ in
            MainActor.assumeIsolated { verberg() }
        }
    }

    /// Een toetsenbord zonder Return-toets: daar is geen andere manier om het te sluiten.
    static func zonderReturn(_ soort: UIKeyboardType) -> Bool {
        switch soort {
        case .numberPad, .decimalPad, .phonePad, .asciiCapableNumberPad: return true
        default: return false
        }
    }

    /// Hoe hoog de balk met "Klaar" nu is, 0 als ze er niet staat. Een scherm dat zelf boven het toetsenbord blijft, telt
    /// ze erbij.
    static var balkHoogte: CGFloat { balk?.frame.height ?? 0 }

    /// Schuift het veld waarin je typt in beeld, in de lijst waarin het staat (bijvoorbeeld een kaart in de chat).
    static func toonVeld(rustig: Bool) {
        guard let veld = actief as? UIView, veld.isFirstResponder else { return }
        var boven = veld.superview
        while let v = boven, !(v is UIScrollView) { boven = v.superview }
        guard let lijst = boven as? UIScrollView else { return }
        lijst.scrollRectToVisible(veld.convert(veld.bounds, to: lijst).insetBy(dx: 0, dy: -28), animated: !rustig)
    }

    private static func plaats(_ kader: CGRect?) {
        guard let veld = actief, let invoer = veld as? UITextInputTraits, zonderReturn(invoer.keyboardType ?? .default),
              let venster = (veld as? UIView)?.window, let kader, kader.height > 100, kader.minY < venster.screen.bounds.height else { verberg(); return }
        let hoogte: CGFloat = 48
        let boven = venster.convert(kader, from: nil).minY
        let nieuw = balk ?? AfwerkingKlaarBalk(veld: veld)
        nieuw.veld = veld
        nieuw.frame = CGRect(x: 0, y: boven - hoogte, width: venster.bounds.width, height: hoogte)
        if nieuw.superview !== venster { nieuw.removeFromSuperview(); venster.addSubview(nieuw) }
        venster.bringSubviewToFront(nieuw)
        balk = nieuw
    }

    private static func verberg() {
        balk?.removeFromSuperview()
        balk = nil
    }
}

/// De balk boven het toetsenbord: donker, een dunne lijn bovenaan, rechts "Klaar" in het geel van de app.
final class AfwerkingKlaarBalk: UIView {
    weak var veld: UIResponder?

    init(veld: UIResponder) {
        self.veld = veld
        super.init(frame: CGRect(x: 0, y: 0, width: 320, height: 48))
        autoresizingMask = [.flexibleWidth]
        backgroundColor = UIColor(red: 0x16 / 255, green: 0x16 / 255, blue: 0x16 / 255, alpha: 1)

        // Loopt een stukje door achter het toetsenbord: dat laat door, en een gele knop erachter gaf een geel randje.
        let achter = UIView()
        achter.backgroundColor = backgroundColor
        achter.isUserInteractionEnabled = false
        achter.translatesAutoresizingMaskIntoConstraints = false
        addSubview(achter)

        let lijn = UIView()
        lijn.backgroundColor = UIColor(white: 1, alpha: 0.18)
        lijn.translatesAutoresizingMaskIntoConstraints = false
        addSubview(lijn)

        var stijl = UIButton.Configuration.plain()
        var titel = AttributedString(t("Klaar"))
        titel.font = Self.lettertype(17, .semibold)
        titel.foregroundColor = UIColor(red: 0xf9 / 255, green: 0xd4 / 255, blue: 0x41 / 255, alpha: 1)
        stijl.attributedTitle = titel
        stijl.contentInsets = NSDirectionalEdgeInsets(top: 0, leading: 16, bottom: 0, trailing: 16)
        let knop = UIButton(configuration: stijl, primaryAction: UIAction { [weak self] _ in self?.sluit() })
        knop.translatesAutoresizingMaskIntoConstraints = false
        knop.accessibilityLabel = t("Klaar")
        knop.accessibilityHint = t("Sluit het toetsenbord")
        addSubview(knop)

        NSLayoutConstraint.activate([
            achter.topAnchor.constraint(equalTo: bottomAnchor),
            achter.leadingAnchor.constraint(equalTo: leadingAnchor),
            achter.trailingAnchor.constraint(equalTo: trailingAnchor),
            achter.heightAnchor.constraint(equalToConstant: 40),
            lijn.topAnchor.constraint(equalTo: topAnchor),
            lijn.leadingAnchor.constraint(equalTo: leadingAnchor),
            lijn.trailingAnchor.constraint(equalTo: trailingAnchor),
            lijn.heightAnchor.constraint(equalToConstant: 0.5),
            knop.trailingAnchor.constraint(equalTo: safeAreaLayoutGuide.trailingAnchor, constant: -4),
            knop.centerYAnchor.constraint(equalTo: centerYAnchor),
            knop.heightAnchor.constraint(greaterThanOrEqualToConstant: 44),
            knop.widthAnchor.constraint(greaterThanOrEqualToConstant: 64),
        ])
    }

    required init?(coder: NSCoder) { fatalError("niet gebruikt") }

    private func sluit() {
        if let veld { veld.resignFirstResponder() }
        // Voor de zekerheid: wat nog actief is in het venster, sluit mee.
        window?.endEditing(true)
    }

    /// Hanken Grotesk zoals in de rest van de app; lukt dat niet, dan het systeemlettertype.
    static func lettertype(_ maat: CGFloat, _ gewicht: UIFont.Weight) -> UIFont {
        let beschrijving = UIFontDescriptor(fontAttributes: [.family: "Hanken Grotesk", .traits: [UIFontDescriptor.TraitKey.weight: gewicht]])
        let font = UIFont(descriptor: beschrijving, size: maat)
        return font.familyName == "Hanken Grotesk" ? font : .systemFont(ofSize: maat, weight: gewicht)
    }
}
