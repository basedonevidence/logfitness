// "Privacy": de privacytekst van de web-app (privacy.html), in de app zelf en met een kopie op het toestel, zodat ze
// ook zonder verbinding te lezen is. Een link in de tekst (mail, website) opent buiten de app.
import SwiftUI
import WebKit

struct MeerPrivacyScherm: View {
    @State private var html: String?
    @State private var mislukt = false

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            PaginaKop(titel: t("Privacy")).padding(.horizontal, 20)
            if let html { MeerPrivacyTekst(html: html) }
            else if mislukt {
                PaginaFout(tekst: t("De privacytekst laadt niet. Controleer je verbinding en probeer opnieuw.")) { Task { await laad() } }.padding(.horizontal, 20)
                Spacer(minLength: 0)
            } else { ProgressView().tint(Kleur.accent).frame(maxWidth: .infinity, maxHeight: .infinity) }
        }
        .padding(.top, 8)
        .pagina()
        .task { if html == nil { await laad() } }
    }

    private func laad() async {
        mislukt = false
        // Wie de app in het Engels gebruikt, leest ook het privacybeleid in het Engels, zoals op web.
        if let data = await Statisch.haal(Taal.nu.engels ? "privacy-en.html" : "privacy.html"), let tekst = String(data: data, encoding: .utf8), tekst.contains("<main") { html = tekst }
        else { mislukt = true }
    }
}

/// De tekst zelf: de pagina van de web-app, zonder haar eigen titel en haar link terug, in de letters van de telefoon.
private struct MeerPrivacyTekst: UIViewRepresentable {
    @Environment(\.dynamicTypeSize) private var letters
    let html: String

    private static let stijl = """
    <style>
    html{-webkit-text-size-adjust:100%}
    body{background:transparent;font:-apple-system-body;line-height:1.5;overflow-wrap:break-word;-webkit-hyphens:auto}
    main{max-width:none;padding:0 20px 32px}
    h1,.terug{display:none}
    h2{font-size:1.15em;margin-top:1.6em}
    table{font-size:1em}
    th,td{padding:8px 8px 8px 0}
    .stil{font-size:.9em;color:#b0b0b0;margin-top:0}
    </style>
    """

    final class Hulp: NSObject, WKNavigationDelegate {
        var getoond: DynamicTypeSize?
        func webView(_ webView: WKWebView, decidePolicyFor actie: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            guard actie.navigationType == .linkActivated else { decisionHandler(.allow); return }
            decisionHandler(.cancel)
            if let url = actie.request.url, ["https", "mailto"].contains(url.scheme ?? "") { UIApplication.shared.open(url) }
        }
    }

    func makeCoordinator() -> Hulp { Hulp() }
    func makeUIView(context: Context) -> WKWebView {
        let instellingen = WKWebViewConfiguration()
        instellingen.defaultWebpagePreferences.allowsContentJavaScript = false
        let web = WKWebView(frame: .zero, configuration: instellingen)
        web.isOpaque = false; web.backgroundColor = .clear; web.scrollView.backgroundColor = .clear
        web.scrollView.indicatorStyle = .white
        web.navigationDelegate = context.coordinator
        return web
    }
    /// Opnieuw tonen als de letterinstelling van de telefoon wijzigt; anders blijft de klant op zijn plaats in de tekst.
    func updateUIView(_ web: WKWebView, context: Context) {
        guard context.coordinator.getoond != letters else { return }
        context.coordinator.getoond = letters
        web.loadHTMLString(html.replacingOccurrences(of: "</head>", with: Self.stijl + "</head>"), baseURL: Omgeving.basis)
    }
}
