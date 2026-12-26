// De camera voor het tabblad Voeding: een streepjescode scannen (live, of uit een gekozen foto). De camera werkt alleen als Info.plist de uitleg `NSCameraUsageDescription` bevat; zonder die
// uitleg biedt de app de camera niet aan (iOS zou de app anders afsluiten) en blijft kiezen uit de foto's over.
import SwiftUI
import UIKit
import AVFoundation
import Vision

enum VoedingCamera {
    /// Is er een camera en mag de app ze vragen?
    @MainActor static var beschikbaar: Bool {
        Bundle.main.object(forInfoDictionaryKey: "NSCameraUsageDescription") != nil && UIImagePickerController.isSourceTypeAvailable(.camera)
    }

    /// De streepjescode op een foto, of niets als er geen leesbare op staat.
    static func streepjescode(in beeld: UIImage) async -> String? {
        guard let cg = beeld.cgImage else { return nil }
        return await Task.detached(priority: .userInitiated) { () -> String? in
            let vraag = VNDetectBarcodesRequest()
            vraag.symbologies = [.ean13, .ean8, .upce, .itf14]
            try? VNImageRequestHandler(cgImage: cg, orientation: .init(beeld.imageOrientation), options: [:]).perform([vraag])
            return vraag.results?.compactMap(\.payloadStringValue).map(VoedingStreepcode.schoon).first(where: VoedingStreepcode.geldig)
        }.value
    }
}

private extension CGImagePropertyOrientation {
    init(_ o: UIImage.Orientation) {
        switch o {
        case .up: self = .up; case .down: self = .down; case .left: self = .left; case .right: self = .right
        case .upMirrored: self = .upMirrored; case .downMirrored: self = .downMirrored; case .leftMirrored: self = .leftMirrored; case .rightMirrored: self = .rightMirrored
        @unknown default: self = .up
        }
    }
}

/// Het scanscherm: de camera zoekt zelf een streepjescode en geeft de cijfers terug.
struct VoedingScanScherm: View {
    let klaar: (String?) -> Void
    @State private var geweigerd = false

    var body: some View {
        ZStack {
            Color.black.ignoresSafeArea()
            if geweigerd {
                VStack(spacing: 14) {
                    Text(t("De app mag de camera niet gebruiken. Geef toegang in Instellingen, of typ de cijfers onder de streepjes over."))
                        .font(.tekst(16)).foregroundStyle(.white).multilineTextAlignment(.center)
                    if let url = URL(string: UIApplication.openSettingsURLString) {
                        Button(t("Open Instellingen")) { UIApplication.shared.open(url) }.buttonStyle(HoofdKnop())
                    }
                }
                .padding(28)
            } else {
                VoedingScanBeeld(gevonden: { klaar($0) }, geweigerd: { geweigerd = true }).ignoresSafeArea()
                VStack {
                    Spacer()
                    RoundedRectangle(cornerRadius: 14).stroke(Kleur.accent, lineWidth: 2).frame(height: 150).padding(.horizontal, 36)
                    Text(t("Hou de streepjescode in het kader.")).font(.tekst(17, .medium)).foregroundStyle(.white).padding(.top, 14)
                    Spacer()
                }
            }
            VStack {
                HStack {
                    Spacer()
                    Button { klaar(nil) } label: {
                        Image(systemName: "xmark").font(.system(size: 17, weight: .semibold)).foregroundStyle(.white).frame(width: 44, height: 44).background(Color.black.opacity(0.55)).clipShape(Circle())
                    }
                    .accessibilityLabel(t("Sluiten"))
                }
                Spacer()
            }
            .padding(16)
        }
        .preferredColorScheme(.dark)
    }
}

private struct VoedingScanBeeld: UIViewControllerRepresentable {
    let gevonden: (String) -> Void
    let geweigerd: () -> Void

    func makeUIViewController(context: Context) -> Scanner { Scanner(gevonden: gevonden, geweigerd: geweigerd) }
    func updateUIViewController(_ controller: Scanner, context: Context) {}

    final class Scanner: UIViewController, AVCaptureMetadataOutputObjectsDelegate {
        private let sessie = AVCaptureSession()
        private var laag: AVCaptureVideoPreviewLayer?
        private let gevonden: (String) -> Void
        private let geweigerd: () -> Void
        private var klaar = false
        private let rij = DispatchQueue(label: "mdk.voeding.scanner")

        init(gevonden: @escaping (String) -> Void, geweigerd: @escaping () -> Void) {
            self.gevonden = gevonden; self.geweigerd = geweigerd
            super.init(nibName: nil, bundle: nil)
        }
        required init?(coder: NSCoder) { fatalError("niet gebruikt") }

        override func viewDidLoad() {
            super.viewDidLoad()
            view.backgroundColor = .black
            AVCaptureDevice.requestAccess(for: .video) { [weak self] mag in
                DispatchQueue.main.async { if mag { self?.start() } else { self?.geweigerd() } }
            }
        }

        private func start() {
            guard let camera = AVCaptureDevice.default(for: .video), let invoer = try? AVCaptureDeviceInput(device: camera), sessie.canAddInput(invoer) else { geweigerd(); return }
            sessie.addInput(invoer)
            let uitvoer = AVCaptureMetadataOutput()
            guard sessie.canAddOutput(uitvoer) else { geweigerd(); return }
            sessie.addOutput(uitvoer)
            uitvoer.setMetadataObjectsDelegate(self, queue: .main)
            let soorten: [AVMetadataObject.ObjectType] = [.ean13, .ean8, .upce, .itf14]
            uitvoer.metadataObjectTypes = soorten.filter { uitvoer.availableMetadataObjectTypes.contains($0) }
            let nieuw = AVCaptureVideoPreviewLayer(session: sessie)
            nieuw.videoGravity = .resizeAspectFill
            nieuw.frame = view.bounds
            view.layer.addSublayer(nieuw)
            laag = nieuw
            let s = sessie
            rij.async { s.startRunning() }
        }

        override func viewDidLayoutSubviews() { super.viewDidLayoutSubviews(); laag?.frame = view.bounds }

        /// Veegde de klant half terug en liet hij los, dan staat dit scherm er weer: de camera ook.
        override func viewWillAppear(_ animated: Bool) {
            super.viewWillAppear(animated)
            guard laag != nil, !klaar else { return }
            let s = sessie
            rij.async { if !s.isRunning { s.startRunning() } }
        }

        override func viewWillDisappear(_ animated: Bool) {
            super.viewWillDisappear(animated)
            let s = sessie
            rij.async { if s.isRunning { s.stopRunning() } }
        }

        func metadataOutput(_ output: AVCaptureMetadataOutput, didOutput objecten: [AVMetadataObject], from connection: AVCaptureConnection) {
            guard !klaar else { return }
            for object in objecten {
                guard let tekst = (object as? AVMetadataMachineReadableCodeObject)?.stringValue else { continue }
                let code = VoedingStreepcode.schoon(tekst)
                guard VoedingStreepcode.geldig(code) else { continue }
                klaar = true
                UINotificationFeedbackGenerator().notificationOccurred(.success)
                gevonden(code)
                return
            }
        }
    }
}
