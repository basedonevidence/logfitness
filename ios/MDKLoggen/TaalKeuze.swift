// De taalkeuze rechtsboven, NL en EN (nr. 34, 22/12/2026), zoals assets/ui/taalknop.js, taal-besluit.js en
// taal-account.js op web. Een keuze geldt meteen in de hele app en gaat daarna naar het account
// (user_metadata.taal), zodat elk toestel van de klant ze kent. Wat de klant typte in het dagboek, de weekreflectie en
// een training staat al als concept op het toestel en is er na het wisselen nog.
import SwiftUI

/// Welke taal wint, dezelfde drie regels als op web:
///   1. een eigen keuze op dit toestel die nog niet bij het account staat, wint en gaat naar het account;
///   2. anders wint het account als dit toestel geen of een andere taal heeft;
///   3. heeft het account nog geen taal en dit toestel wel, dan gaat die naar het account.
struct TaalBesluit: Equatable {
    var zetToestel: String?
    var bewaarAccount: String?
    var wisWacht = false

    static func neem(toestel: String?, wacht: String?, account: String?) -> TaalBesluit {
        func geldig(_ code: String?) -> String? { code == "nl" || code == "en" ? code : nil }
        let hier = geldig(toestel), daar = geldig(account)
        var uit = TaalBesluit(), eigen = geldig(wacht)
        // Een merkteken zonder de keuze erbij telt niet.
        if wacht != nil, eigen == nil || eigen != hier { eigen = nil; uit.wisWacht = true }
        if let eigen {
            if daar == eigen { uit.wisWacht = true } else { uit.bewaarAccount = eigen }
            return uit
        }
        if let daar {
            if daar != (hier ?? "nl") { uit.zetToestel = daar }
            return uit
        }
        uit.bewaarAccount = hier
        return uit
    }
}

@MainActor
enum TaalKeuze {
    /// Een keuze die de klant hier maakte en die nog niet bij zijn account bewaard is.
    static let wachtSleutel = "mdk2-taal-wacht"

    static func kies(_ code: String, _ sessie: Sessie) {
        guard code != Taal.nu.code else { return }
        UserDefaults.standard.set(code, forKey: wachtSleutel)
        Taal.nu.zet(code)
        if sessie.tokens != nil { Task { await volgAccount(sessie) } }
    }

    /// Bij het openen van de app en na een eigen keuze. Zonder verbinding blijft de taal van dit toestel gelden; een
    /// eigen keuze gaat dan de volgende keer mee.
    static func volgAccount(_ sessie: Sessie) async {
        let opslag = UserDefaults.standard, auth = AccountAuth(sessie: sessie)
        guard let meta = try? await auth.gebruiker()["user_metadata"] else { return }
        let besluit = TaalBesluit.neem(toestel: opslag.string(forKey: Taal.sleutel), wacht: opslag.string(forKey: wachtSleutel), account: meta["taal"].tekst)
        if besluit.wisWacht { opslag.removeObject(forKey: wachtSleutel) }
        if let code = besluit.zetToestel { Taal.nu.zet(code); return }
        guard let code = besluit.bewaarAccount, (try? await auth.bewaarVoorkeur("taal", code)) != nil else { return }
        // Koos de klant intussen iets anders, dan blijft dat nieuwe merkteken staan.
        if opslag.string(forKey: wachtSleutel) == code { opslag.removeObject(forKey: wachtSleutel) }
    }
}

/// NL en EN naast elkaar, de gekozen taal in het geel. De namen van de talen worden nooit vertaald.
struct TaalKnoppen: View {
    @EnvironmentObject private var sessie: Sessie
    @ObservedObject private var taal = Taal.nu

    var body: some View {
        HStack(spacing: 0) {
            ForEach([("nl", "Nederlands"), ("en", "English")], id: \.0) { code, naam in
                let actief = taal.code == code
                Button { TaalKeuze.kies(code, sessie) } label: {
                    Text(verbatim: code.uppercased()).font(.tekst(13, .medium)).foregroundStyle(actief ? Kleur.accent : Kleur.dim)
                        .frame(width: 34, height: 26)
                        .background(Capsule().fill(actief ? Kleur.accent.opacity(0.09) : .clear))
                        .overlay(Capsule().strokeBorder(actief ? Kleur.accent.opacity(0.55) : .clear))
                        .frame(height: 44).contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel(Text(verbatim: "\(code.uppercased()), \(naam)")).accessibilityAddTraits(actief ? .isSelected : [])
            }
        }
        .accessibilityElement(children: .contain).accessibilityLabel(t("Taal"))
    }
}
