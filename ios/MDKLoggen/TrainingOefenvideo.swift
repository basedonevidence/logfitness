// De eigen video's van de oefeningen (data/exercise-video, zoals assets/features/client/oefenvideo.js in de
// web-app): een korte video van de beweging (vierkant, zwart op wit, zonder geluid, in een lus) en voor de meeste
// oefeningen een uitlegvideo (met bediening; hoog op de telefoon), met daaronder de tekst. Eigen werk van MDK: er hoort geen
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
    /// De uitlegvideo bestaat ook hoog (9:16). De app staat altijd rechtop, dus is de hoge er, dan speelt ze die; de
    /// brede (16:9) is voor de computer en voor een video die nog geen hoge heeft.
    let hoog: Bool
    let tekst: Tekst?

    var kortPad: String { "data/exercise-video/\(video).mp4" }
    var uitlegAdres: URL { Omgeving.basis.appendingPathComponent("data/exercise-video/uitleg\(hoog ? "-hoog" : "")/\(video).mp4") }
    /// Breedte gedeeld door hoogte van de uitlegvideo.
    var uitlegVorm: CGFloat { hoog ? 9.0 / 16.0 : 16.0 / 9.0 }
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

    static func verwarm() async { _ = await laad() }

    /// De tekst bij de video's in het Engels. Ontbreekt het bestand of een video, dan blijft de tekst Nederlands.
    private static var engels: JSON?
    private static func engelseTekst(_ video: String) async -> JSON? {
        guard Taal.nu.engels else { return nil }
        if engels == nil, let data = await Statisch.haal("data/exercise-video/tekst-en.json", wacht: 10) { engels = try? JSONDecoder().decode(JSON.self, from: data) }
        return engels.map { $0["videos"][video] }.flatMap { $0.object == nil ? nil : $0 }
    }

    /// Of de klant de oefening kan kiezen: ze heeft een eigen video, of ze komt uit Workout Guide (voorlopig, tot daar
    /// video's van zijn). Volgens de index die al geladen is (`verwarm`); zonder index is er niets te kiezen.
    static func teKiezen(_ o: Oefening) -> Bool { index != nil && (naam(o.id) != nil || o.source == "workout-guide") }

    /// De naam van de video van een oefening, volgens de index die al geladen is. Het beeldje draagt dezelfde naam.
    static func naam(_ oefeningId: String) -> String? {
        guard let index, let video = index["oefeningen"][oefeningId].tekst,
              video.range(of: #"^[a-z0-9]+(-[a-z0-9]+)*$"#, options: .regularExpression) != nil, index["videos"][video].object != nil else { return nil }
        return video
    }

    /// Welke video bij deze oefening hoort, of niets.
    static func voor(_ oefeningId: String) async -> OefenVideo? {
        guard !oefeningId.isEmpty, let index = await laad(), let video = naam(oefeningId) else { return nil }
        let v = index["videos"][video], t = await engelseTekst(video) ?? v["tekst"]
        func lijst(_ j: JSON) -> [String] { j.lijst.compactMap { $0.tekst?.trimmingCharacters(in: .whitespacesAndNewlines) }.filter { !$0.isEmpty } }
        let tekst = t.object == nil ? nil : OefenVideo.Tekst(
            naam: (t["naam"].tekst ?? "").trimmingCharacters(in: .whitespacesAndNewlines), intro: t["intro"].tekst ?? "",
            spieren: lijst(t["spieren"]), hulpspieren: lijst(t["hulpspieren"]), materiaal: t["materiaal"].tekst ?? "",
            cues: lijst(t["cues"]), fouten: lijst(t["fouten"]))
        return OefenVideo(video: video, uitleg: v["uitleg"].bool == true, hoog: v["uitleg"].bool == true && v["hoog"].bool == true, tekst: tekst)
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

/// De uitlegvideo met de gewone bediening van iOS. Start niet vanzelf en stopt als het blad sluit. `ruimte` is wat er van
/// het blad vrij is onder de naam: daar past een hoge video in, met de bediening in beeld.
struct OefenUitlegVideo: View {
    let video: OefenVideo
    let ruimte: CGSize
    /// De video laadt niet, bijvoorbeeld zonder verbinding: het blad toont dan iets anders.
    var laadtNiet: () -> Void = {}
    @State private var speler: AVPlayer?

    private var breedte: CGFloat { max(1, min(ruimte.width, max(240, ruimte.height) * video.uitlegVorm)) }

    var body: some View {
        Group {
            if let speler, let film = speler.currentItem {
                VideoPlayer(player: speler).onReceive(film.publisher(for: \.status).receive(on: DispatchQueue.main)) { if $0 == .failed { laadtNiet() } }
            } else { Color.white }
        }
        .frame(width: breedte, height: breedte / video.uitlegVorm)
        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
        .frame(maxWidth: .infinity)
        .onAppear { if speler == nil { let nieuw = AVPlayer(url: video.uitlegAdres); nieuw.isMuted = true; speler = nieuw } }
        .onDisappear { speler?.pause() }
        .accessibilityLabel(t("Uitlegvideo"))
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
        [(t("Spieren"), tekst.spieren.joined(separator: ", ")), (t("Helpen mee"), tekst.hulpspieren.joined(separator: ", ")), (t("Materiaal"), tekst.materiaal)].filter { !$0.1.isEmpty }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            if let naam { Text(naam).font(.tekst(20, .bold)).foregroundStyle(Kleur.tekst).accessibilityAddTraits(.isHeader) }
            if !tekst.intro.isEmpty { Text(tekst.intro).font(.tekst(16)).foregroundStyle(Kleur.tekst).lineSpacing(4).fixedSize(horizontal: false, vertical: true) }
            ForEach(feiten, id: \.0) { feit in
                VStack(alignment: .leading, spacing: 2) {
                    Text(feit.0).font(.tekst(15)).foregroundStyle(Kleur.dim)
                    Text(feit.1).font(.tekst(16)).foregroundStyle(Kleur.tekst).fixedSize(horizontal: false, vertical: true)
                }
                .accessibilityElement(children: .combine)
            }
            if !tekst.cues.isEmpty { lijst(t("Zo doe je het"), tekst.cues, genummerd: true) }
            if !tekst.fouten.isEmpty { lijst(t("Let op"), tekst.fouten, genummerd: false) }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func lijst(_ kop: String, _ regels: [String], genummerd: Bool) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            TrainingLabel(tekst: kop).padding(.top, 4)
            ForEach(Array(regels.enumerated()), id: \.offset) { nummer, regel in
                HStack(alignment: .firstTextBaseline, spacing: 10) {
                    Text(genummerd ? "\(nummer + 1)" : "•").font(.tekst(16, .semibold)).foregroundStyle(Kleur.accent).frame(minWidth: 16, alignment: .leading)
                    Text(regel).font(.tekst(16)).foregroundStyle(Kleur.tekst).lineSpacing(3).fixedSize(horizontal: false, vertical: true)
                }
                .accessibilityElement(children: .combine)
            }
        }
    }
}
