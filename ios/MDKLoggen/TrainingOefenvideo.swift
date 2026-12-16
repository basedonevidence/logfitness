// De eigen video's van de oefeningen (data/exercise-video, zoals assets/features/client/oefenvideo.js in de
// web-app): een korte video van de beweging (vierkant, zwart op wit, zonder geluid, in een lus) en voor de meeste
// oefeningen een uitlegvideo (liggend, met bediening), met daaronder de tekst. Eigen werk van MDK: er hoort geen
// bronvermelding bij. Een oefening die niet in de index staat, houdt haar animatie of tekening (TrainingTekening.swift).
import SwiftUI
import AVKit

struct OefenVideo: Equatable {
    struct Tekst: Equatable {
        var naam = ""
        var intro = ""
        var spieren: [String] = []
        var hulpspieren: [String] = []
        var materiaal = ""
        var cues: [String] = []
        var fouten: [String] = []
        var leeg: Bool { intro.isEmpty && spieren.isEmpty && hulpspieren.isEmpty && materiaal.isEmpty && cues.isEmpty && fouten.isEmpty }
    }
    let video: String
    let uitleg: Bool
    let tekst: Tekst?

    var kortPad: String { "data/exercise-video/\(video).mp4" }
    var uitlegAdres: URL { Omgeving.basis.appendingPathComponent("data/exercise-video/uitleg/\(video).mp4") }
}

@MainActor
enum OefenVideos {
    private static var index: JSON?

    /// De index, één keer per sessie gelezen (en via `Statisch` op het toestel bewaard). Een mislukte poging wordt
    /// niet onthouden.
    private static func laad() async -> JSON? {
        if let index { return index }
        guard let data = await Statisch.haal("data/exercise-video/index.json", wacht: 15), let json = try? JSONDecoder().decode(JSON.self, from: data),
              json["oefeningen"].object != nil, json["videos"].object != nil else { return nil }
        index = json
        return json
    }

    /// Welke video bij deze oefening hoort, of niets.
    static func voor(_ oefeningId: String) async -> OefenVideo? {
        guard !oefeningId.isEmpty, let index = await laad(), let video = index["oefeningen"][oefeningId].tekst,
              video.range(of: #"^[a-z0-9]+(-[a-z0-9]+)*$"#, options: .regularExpression) != nil, index["videos"][video].object != nil else { return nil }
        let v = index["videos"][video], t = v["tekst"]
        func lijst(_ j: JSON) -> [String] { j.lijst.compactMap { $0.tekst?.trimmingCharacters(in: .whitespacesAndNewlines) }.filter { !$0.isEmpty } }
        let tekst = t.object == nil ? nil : OefenVideo.Tekst(
            naam: (t["naam"].tekst ?? "").trimmingCharacters(in: .whitespacesAndNewlines), intro: t["intro"].tekst ?? "",
            spieren: lijst(t["spieren"]), hulpspieren: lijst(t["hulpspieren"]), materiaal: t["materiaal"].tekst ?? "",
            cues: lijst(t["cues"]), fouten: lijst(t["fouten"]))
        return OefenVideo(video: video, uitleg: v["uitleg"].bool == true, tekst: tekst)
    }

    /// De korte video als bestand op het toestel (zo speelt ze ook zonder verbinding en zonder te haperen).
    static func kortBestand(_ video: OefenVideo) async -> URL? { await Statisch.haalBestand(video.kortPad, wacht: 20) }
}

/// De korte video in een lus, zonder geluid en zonder bediening. Speelt alleen als `speelt` waar is.
struct OefenLusVideo: UIViewRepresentable {
    let bestand: URL
    let speelt: Bool

    final class Vlak: UIView {
        override class var layerClass: AnyClass { AVPlayerLayer.self }
        var laag: AVPlayerLayer { layer as! AVPlayerLayer }
        var speler: AVQueuePlayer?
        var lus: AVPlayerLooper?
        var bestand: URL?

        func zet(_ nieuw: URL) {
            guard nieuw != bestand else { return }
            bestand = nieuw
            let speler = AVQueuePlayer()
            speler.isMuted = true
            speler.allowsExternalPlayback = false
            speler.preventsDisplaySleepDuringVideoPlayback = false
            lus = AVPlayerLooper(player: speler, templateItem: AVPlayerItem(url: nieuw))
            self.speler = speler
            laag.player = speler
            laag.videoGravity = .resizeAspect
        }
    }

    func makeUIView(context: Context) -> Vlak {
        let vlak = Vlak()
        vlak.backgroundColor = .white
        vlak.isUserInteractionEnabled = false
        vlak.isAccessibilityElement = false
        return vlak
    }

    func updateUIView(_ vlak: Vlak, context: Context) {
        vlak.zet(bestand)
        if speelt { vlak.speler?.play() } else { vlak.speler?.pause() }
    }

    static func dismantleUIView(_ vlak: Vlak, coordinator: ()) {
        vlak.speler?.pause()
        vlak.lus = nil
        vlak.laag.player = nil
        vlak.speler = nil
    }
}

/// De korte video zoals ze op het oefenblad en in "Uitvoering" staat: in beweging als het scherm in beeld is en het
/// toestel niet om minder beweging vraagt; anders staat het eerste beeld stil.
struct OefenKorteVideo: View {
    @Environment(\.inBeeld) private var inBeeld
    @Environment(\.accessibilityReduceMotion) private var stil
    let bestand: URL

    var body: some View {
        OefenLusVideo(bestand: bestand, speelt: inBeeld && !stil).accessibilityHidden(true)
    }
}

/// De uitlegvideo met de gewone bediening van iOS. Start niet vanzelf en stopt als het blad sluit.
struct OefenUitlegVideo: View {
    let adres: URL
    @State private var speler: AVPlayer?

    var body: some View {
        Group {
            if let speler { VideoPlayer(player: speler) } else { Color.white }
        }
        .aspectRatio(16.0 / 9.0, contentMode: .fit)
        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
        .onAppear { if speler == nil { let nieuw = AVPlayer(url: adres); nieuw.isMuted = true; speler = nieuw } }
        .onDisappear { speler?.pause() }
        .accessibilityLabel("Uitlegvideo")
    }
}

/// De tekst onder de video: intro, spieren, helpen mee, materiaal, de uitvoering in stappen en waar je op let.
/// De naam alleen als die anders is dan de titel die er al boven staat.
struct OefenUitlegTekst: View {
    let tekst: OefenVideo.Tekst
    let titel: String

    private var naam: String? {
        tekst.naam.isEmpty || tekst.naam.lowercased() == titel.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() ? nil : tekst.naam
    }
    private var feiten: [(String, String)] {
        [("Spieren", tekst.spieren.joined(separator: ", ")), ("Helpen mee", tekst.hulpspieren.joined(separator: ", ")), ("Materiaal", tekst.materiaal)].filter { !$0.1.isEmpty }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            if let naam { Text(naam).font(.kop(24)).foregroundStyle(Kleur.tekst).accessibilityAddTraits(.isHeader) }
            if !tekst.intro.isEmpty { Text(tekst.intro).font(.tekst(14.5)).foregroundStyle(Kleur.tekst).lineSpacing(4).fixedSize(horizontal: false, vertical: true) }
            if !feiten.isEmpty {
                VStack(alignment: .leading, spacing: 10) {
                    ForEach(feiten, id: \.0) { feit in
                        VStack(alignment: .leading, spacing: 3) {
                            TrainingLabel(tekst: feit.0, maat: 10.5)
                            Text(feit.1).font(.tekst(14)).foregroundStyle(Kleur.tekst).fixedSize(horizontal: false, vertical: true)
                        }
                        .accessibilityElement(children: .combine)
                    }
                }
            }
            if !tekst.cues.isEmpty { lijst("Uitvoering", tekst.cues, genummerd: true) }
            if !tekst.fouten.isEmpty { lijst("Let op", tekst.fouten, genummerd: false) }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func lijst(_ kop: String, _ regels: [String], genummerd: Bool) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            TrainingLabel(tekst: kop, maat: 10.5)
            ForEach(Array(regels.enumerated()), id: \.offset) { nummer, regel in
                HStack(alignment: .firstTextBaseline, spacing: 10) {
                    Text(genummerd ? "\(nummer + 1)" : "•").font(.tekst(14, .medium)).foregroundStyle(Kleur.accent).frame(width: 16, alignment: .leading)
                    Text(regel).font(.tekst(14)).foregroundStyle(Kleur.tekst).lineSpacing(3).fixedSize(horizontal: false, vertical: true)
                }
                .accessibilityElement(children: .combine)
            }
        }
    }
}
