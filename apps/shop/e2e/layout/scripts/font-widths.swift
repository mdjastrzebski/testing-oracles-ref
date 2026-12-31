// Writes how wide each character of a font is, so the text-fit rule needs no
// font files and runs on any machine. Only making the table needs a Mac:
//
//   swift scripts/font-widths.swift <font file | system> 15/400 15/600 … > fonts/<name>.json
//
// Give every size/weight in the app's text styles. `system` is San Francisco.
// Its letters are spaced differently at each size, so each size has its own table.
import AppKit

let arguments = CommandLine.arguments
guard arguments.count > 2 else { fatalError("usage: font-widths.swift <font file | system> <size>/<weight>…") }
let source = arguments[1]

func font(_ size: CGFloat, _ weight: Int) -> CTFont {
  if source == "system" {
    let names: [Int: NSFont.Weight] = [400: .regular, 500: .medium, 600: .semibold, 700: .bold, 800: .heavy]
    guard let name = names[weight] else { fatalError("no system weight \(weight)") }
    return NSFont.systemFont(ofSize: size, weight: name) as CTFont
  }
  let url = URL(fileURLWithPath: source) as CFURL
  guard let file = (CTFontManagerCreateFontDescriptorsFromURL(url) as? [CTFontDescriptor])?.first else { fatalError("can't read \(source)") }
  let wght: UInt32 = 0x77676874  // The weight axis of a variable font. A static one ignores it.
  let descriptor = CTFontDescriptorCreateCopyWithVariation(file, wght as CFNumber, CGFloat(weight))
  return CTFontCreateWithFontDescriptor(descriptor, size, nil)
}

// Latin letters, punctuation and currency signs. Text with any other character is not checked.
let characters = [0x20...0x7e, 0xa0...0x17f, 0x2010...0x2026].flatMap { $0 } + [0x2032, 0x203a, 0x20ac, 0x20ba, 0x2212]
var tables: [String] = []
for key in arguments[2...] {
  let parts = key.split(separator: "/")
  let size = Double(parts[0])!
  let face = font(CGFloat(size), Int(parts[1])!)
  var widths: [String] = []
  for code in characters {
    var unit = UniChar(code), glyph = CGGlyph()
    guard CTFontGetGlyphsForCharacters(face, &unit, &glyph, 1) else { continue }
    let text = NSAttributedString(string: String(UnicodeScalar(code)!), attributes: [.font: face])
    let width = CTLineGetTypographicBounds(CTLineCreateWithAttributedString(text), nil, nil, nil)
    widths.append("\"\(code)\":\(String(format: "%.2f", width))")
  }
  tables.append("\"\(key)\":{\(widths.joined(separator: ","))}")
}
print("{\n\(tables.joined(separator: ",\n"))\n}")
