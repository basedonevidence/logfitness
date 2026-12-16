// Jouw MDK'tje: een foto nemen met de camera om mee te sturen (naast de keuze uit de fotobibliotheek).
// De toestemmingstekst voor de camera staat in Info.plist; zonder die sleutel of zonder camera toont de chat alleen
// de bibliotheek (FotoKiezer.cameraKan).
import SwiftUI
import UIKit

struct ChatCamera: UIViewControllerRepresentable {
    let klaar: (UIImage?) -> Void

    func makeCoordinator() -> Hulp { Hulp(klaar: klaar) }
    func makeUIViewController(context: Context) -> UIImagePickerController {
        let kiezer = UIImagePickerController()
        kiezer.sourceType = .camera
        kiezer.delegate = context.coordinator
        return kiezer
    }
    func updateUIViewController(_ controller: UIImagePickerController, context: Context) {}

    final class Hulp: NSObject, UIImagePickerControllerDelegate, UINavigationControllerDelegate {
        let klaar: (UIImage?) -> Void
        init(klaar: @escaping (UIImage?) -> Void) { self.klaar = klaar }
        func imagePickerController(_ picker: UIImagePickerController, didFinishPickingMediaWithInfo info: [UIImagePickerController.InfoKey: Any]) {
            klaar(info[.originalImage] as? UIImage)
        }
        func imagePickerControllerDidCancel(_ picker: UIImagePickerController) { klaar(nil) }
    }
}
