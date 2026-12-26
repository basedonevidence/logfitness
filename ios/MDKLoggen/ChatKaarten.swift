// De kaarten in een antwoord van het MDK'tje (vraag.js, mdktje-overname.js in de web-app):
//   - een voorstel voor de voedingsdoelen of een eigen Kompas-schema, met Toepassen en Niet nu;
//   - een actie: voeding klaargezet (ChatVoeding.swift), een training (ChatTraining.swift), of gegevens uit een
//     schermafbeelding (ChatOvername.swift).
import SwiftUI

private func getalTekst(_ j: JSON) -> String { j.getal.map { Opmaak.getal($0, decimalen: 1) } ?? t("geen") }

struct ChatKaartVak<Inhoud: View>: View {
    let open: Bool
    @ViewBuilder var inhoud: () -> Inhoud
    var body: some View {
        VStack(alignment: .leading, spacing: 8) { inhoud() }
            .padding(12).frame(maxWidth: .infinity, alignment: .leading)
            .background(Kleur.bg).clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(open ? Kleur.accent : Kleur.lijn, lineWidth: 1))
            .padding(.top, 10)
    }
}

struct ChatRegel: View {
    let naam: String
    let waarde: String
    var body: some View {
        ViewThatFits(in: .horizontal) {
            HStack(alignment: .firstTextBaseline, spacing: 12) { Text(naam).foregroundStyle(Kleur.dim); Spacer(minLength: 0); Text(waarde).foregroundStyle(Kleur.tekst).monospacedDigit() }
            VStack(alignment: .leading, spacing: 2) { Text(naam).foregroundStyle(Kleur.dim); Text(waarde).foregroundStyle(Kleur.tekst).monospacedDigit() }
                .fixedSize(horizontal: false, vertical: true)
        }
        .font(.tekst(15)).accessibilityElement(children: .combine)
    }
}

struct ChatKnoppen: View {
    let ja: String
    let bezig: Bool
    let jaActie: () -> Void
    let neeActie: () -> Void
    var body: some View {
        HStack(spacing: 8) {
            Button(action: jaActie) {
                Text(bezig ? t("Bezig…") : ja).font(.tekst(16, .bold)).foregroundStyle(Kleur.opGeel).padding(.horizontal, 8).frame(maxWidth: .infinity, minHeight: 48)
                    .background(Kleur.accent).clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
            }
            .buttonStyle(.plain)
            Button(action: neeActie) {
                Text(t("Niet nu")).font(.tekst(16)).foregroundStyle(Kleur.tekst).padding(.horizontal, 16).frame(minHeight: 48)
                    .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).stroke(Kleur.lijn, lineWidth: 1)).contentShape(Rectangle())
            }
            .buttonStyle(.plain)
        }
        .disabled(bezig).opacity(bezig ? 0.5 : 1).padding(.top, 4)
    }
}

/// De kaart van een voorstel: wat er verandert, waarom, en de knop Toepassen.
struct ChatVoorstelKaart: View {
    let voorstel: JSON
    let sleutel: String
    @ObservedObject var model: ChatModel
    let ja: () -> Void
    let nee: () -> Void

    var body: some View {
        let stand = voorstel["stand"].tekst ?? "open", doelen = voorstel["soort"].tekst == "doelen"
        ChatKaartVak(open: stand == "open") {
            ChatKaartKop(tekst: doelen ? t("Voorstel: voedingsdoelen") : t("Voorstel: {schema}, {training}", ["schema": voorstel["schema"].tekst ?? "", "training": voorstel["workout"].tekst ?? ""]))
            VStack(alignment: .leading, spacing: 6) {
                ForEach(Array(voorstel["regels"].lijst.enumerated()), id: \.offset) { _, regel in
                    if doelen {
                        ChatRegel(naam: regel["label"].tekst ?? "", waarde: "\(getalTekst(regel["van"])) → \(getalTekst(regel["naar"])) \(regel["eenheid"].tekst ?? "")")
                    } else {
                        let door = regel["vervangen_door"].tekst, van = regel["van"].tekst ?? "", naar = regel["naar"].tekst ?? ""
                        ChatRegel(naam: door.map { "\(regel["oefening"].tekst ?? "") → \($0)" } ?? (regel["oefening"].tekst ?? ""), waarde: door != nil && van == naar ? naar : "\(van) → \(naar)")
                    }
                }
            }
            if let reden = voorstel["reden"].tekst, !reden.isEmpty { ChatKaartRegel(tekst: reden) }
            if stand == "open" {
                ChatKnoppen(ja: t("Toepassen"), bezig: model.kaartBezig == sleutel, jaActie: ja, neeActie: nee)
                if let fout = model.kaartFout[sleutel] { Text(fout).font(.tekst(14)).foregroundStyle(Color(hex: 0xffb8ad)).fixedSize(horizontal: false, vertical: true) }
            } else {
                ChatKaartStil(tekst: ["toegepast": t("Toegepast."), "geweigerd": t("Niet toegepast."), "verouderd": t("Niet meer geldig: er is intussen iets gewijzigd. Vraag het opnieuw.")][stand] ?? "")
            }
        }
    }
}

/// De kaart van een actie: voeding, een training of gegevens uit een schermafbeelding.
struct ChatActieKaart: View {
    let sleutel: ChatActieSleutel
    let actie: JSON
    @ObservedObject var model: ChatModel
    /// Het blad met de porties (of de foto) openen voor deze kaart.
    let openVoeding: () -> Void

    var body: some View {
        switch actie["soort"].tekst {
        case "voeding": ChatVoedingKaart(sleutel: sleutel, actie: actie, model: model, openVoeding: openVoeding)
        case "training": ChatTrainingKaart(sleutel: sleutel, actie: actie, model: model)
        default: ChatOvernameKaart(sleutel: sleutel, actie: actie, model: model)
        }
    }
}

/// Voeding klaargezet: "Porties nakijken" opent het blad; na het toevoegen staat hier wat er in de dag kwam.
struct ChatVoedingKaart: View {
    @EnvironmentObject private var sessie: Sessie
    @EnvironmentObject private var navigatie: Navigatie
    let sleutel: ChatActieSleutel
    let actie: JSON
    @ObservedObject var model: ChatModel
    let openVoeding: () -> Void

    var body: some View {
        let stand = actie["stand"].tekst ?? "", r = actie["resultaat"]
        ChatKaartVak(open: stand == "open") {
            if stand == "gelogd" {
                ChatKaartKop(tekst: t("Toegevoegd aan je dag"))
                ChatKaartRegel(tekst: t("{maaltijd}: {naam}, {kcal} kcal, {eiwit} g eiwit", ["maaltijd": ChatRegels.maaltijd[r["maaltijd"].tekst ?? ""] ?? t("Maaltijd"), "naam": r["naam"].tekst ?? "",
                                                                                            "kcal": Opmaak.getal(r["kcal"].getal ?? 0, decimalen: 0), "eiwit": Opmaak.getal(r["eiwit"].getal ?? 0, decimalen: 0)]))
                ChatKaartLink(tekst: t("Bekijk je dag")) { navigatie.ga(.voeding) }
            } else {
                ChatKaartKop(tekst: t("Voeding loggen"))
                let tekst = actie["tekst"].tekst ?? "", foto = actie["foto"].bool == true
                if foto { ChatKaartRegel(tekst: t("Foto van je eten")) } else if !tekst.isEmpty { ChatKaartRegel(tekst: tekst) }
                if stand == "gesloten" { ChatKaartStil(tekst: t("Niet toegevoegd.")) }
                else {
                    ChatKnoppen(ja: foto || !tekst.isEmpty ? t("Porties nakijken") : t("Beschrijven"), bezig: false, jaActie: openVoeding,
                                neeActie: { model.werkBij(sleutel, sessie) { $0["stand"] = "gesloten" } })
                }
            }
        }
    }
}

struct ChatKaartKop: View {
    let tekst: String
    var body: some View { Text(tekst).font(.tekst(15, .semibold)).foregroundStyle(Kleur.tekst).fixedSize(horizontal: false, vertical: true) }
}
struct ChatKaartRegel: View {
    let tekst: String
    var body: some View { Text(tekst).font(.tekst(15)).lineSpacing(3).foregroundStyle(Kleur.dim).fixedSize(horizontal: false, vertical: true) }
}
struct ChatKaartStil: View {
    let tekst: String
    var body: some View { Text(tekst).font(.tekst(14)).foregroundStyle(Kleur.dim).fixedSize(horizontal: false, vertical: true) }
}
struct ChatKaartLink: View {
    let tekst: String
    let actie: () -> Void
    var body: some View {
        Button(action: actie) { Text(tekst).font(.tekst(15)).underline().foregroundStyle(Kleur.dim).multilineTextAlignment(.leading).frame(minHeight: 44).contentShape(Rectangle()) }.buttonStyle(.plain)
    }
}
/// Een knop met een rand ("Niet nu", "Opnieuw proberen").
struct ChatKaartNee: View {
    let tekst: String
    let actie: () -> Void
    var body: some View {
        Button(action: actie) {
            Text(tekst).font(.tekst(16)).foregroundStyle(Kleur.tekst).padding(.horizontal, 16).frame(minHeight: 44)
                .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).stroke(Kleur.lijn, lineWidth: 1)).contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }
}
