// Renders the QR codes of the install card, one per language, into
// public/pwa/install-qr/{locale}.svg. Run on macOS, from any folder:
//   swift web/scripts/generate-install-qr.swift
// Each code opens the live site on the phone with the install guide up
// (INSTALL_PARAM in lib/pwa/install-link.ts). Add a line per new language.
import CoreImage
import Foundation

let links = [
  "de": "https://wahl.chat/?app=1",
  "de-simple": "https://wahl.chat/einfach?app=1",
  "en": "https://wahl.chat/en?app=1",
  "pl": "https://wahl.chat/pl?app=1",
  "tr": "https://wahl.chat/tr?app=1",
  "uk": "https://wahl.chat/uk?app=1",
  "ar": "https://wahl.chat/ar?app=1",
]
let folder = URL(fileURLWithPath: #filePath)
  .deletingLastPathComponent().deletingLastPathComponent()
  .appendingPathComponent("public/pwa/install-qr").path
try FileManager.default.createDirectory(
  atPath: folder, withIntermediateDirectories: true)

for (locale, link) in links {
  let filter = CIFilter(name: "CIQRCodeGenerator")!
  filter.setValue(link.data(using: .utf8), forKey: "inputMessage")
  filter.setValue("M", forKey: "inputCorrectionLevel")
  let image = filter.outputImage!
  let size = Int(image.extent.width)
  var pixels = [UInt8](repeating: 0, count: size * size * 4)
  CIContext().render(
    image, toBitmap: &pixels, rowBytes: size * 4, bounds: image.extent,
    format: .RGBA8, colorSpace: nil)
  var path = ""
  for y in 0..<size {
    for x in 0..<size where pixels[(y * size + x) * 4] < 128 {
      path += "M\(x) \(y)h1v1h-1z"
    }
  }
  // Scanners need four light modules around the code; CoreImage draws one.
  let svg =
    "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"-3 -3 \(size + 6) \(size + 6)\" shape-rendering=\"crispEdges\"><path fill=\"#fff\" d=\"M-3-3h\(size + 6)v\(size + 6)h-\(size + 6)z\"/><path d=\"\(path)\"/></svg>\n"
  try svg.write(toFile: "\(folder)/\(locale).svg", atomically: true, encoding: .utf8)
}
