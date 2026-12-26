// De iPhone-app van MDK Loggen. Een echte app, geen schil rond de website: de schermen zijn hier getekend,
// de cijfers komen van dezelfde server als de web-app (/api/v2/log/...), zodat de regels op één plek staan.
import SwiftUI
import AVFoundation

@main
struct MDKLoggenApp: App {
    @StateObject private var sessie = Sessie()

    init() {
        // Een knop "Klaar" boven elk cijferblok, ook in bladen (AfwerkingToetsenbord.swift).
        AfwerkingToetsenbord.installeer()
        // De muziek van de klant (Spotify, Apple Music) speelt door. Zonder deze regel pauzeert iOS ze zodra een
        // oefenvideo start, ook al hebben die video's geen geluid (melding van een klant, 21/12/2026).
        try? AVAudioSession.sharedInstance().setCategory(.ambient, options: .mixWithOthers)
    }

    var body: some Scene {
        WindowGroup {
            Group {
                switch sessie.stand {
                case .laden: LaadScherm()
                case .uit: InlogScherm()
                // Na een tijdelijk wachtwoord eerst een eigen wachtwoord kiezen, zoals app/login.html.
                case .aan: if sessie.moetWachtwoordKiezen { InlogKiesWachtwoordScherm() } else { Schil() }
                }
            }
            .environmentObject(sessie)
            .preferredColorScheme(.dark)
            .tint(Kleur.accent)
            .task { await sessie.start() }
        }
    }
}

struct LaadScherm: View {
    var body: some View {
        ZStack {
            Kleur.bg.ignoresSafeArea()
            VStack(spacing: 20) {
                Image("Logo").resizable().scaledToFit().frame(width: 120)
                ProgressView().tint(Kleur.accent)
            }
        }
    }
}
