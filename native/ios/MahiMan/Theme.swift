import SwiftUI

// Mahi Man brand, from BRAND.md and the app styles: emerald, lime, ink, Montserrat everywhere.
enum Brand {
    static let emerald = Color(hex: 0x0B6B4F)
    static let emeraldHi = Color(hex: 0x11845F)
    static let heroLight = Color(hex: 0x1A9C72)
    static let heroDark = Color(hex: 0x064230)
    static let lime = Color(hex: 0xD2E34A)
    static let limeInk = Color(hex: 0x0B3D2C)
    static let ink = Color(hex: 0x2A2D32)
    static let muted = Color(hex: 0x6B6960)
    static let tabBar = Color(hex: 0x141C19)

    /// The hero: the same radial gradient as the app's top (lit at the top right, deep emerald at the bottom left).
    static var hero: some View {
        RadialGradient(colors: [heroLight, emerald, heroDark], center: UnitPoint(x: 0.85, y: 0), startRadius: 0, endRadius: 620)
    }
}

extension Font {
    /// Montserrat at a weight; it ships inside the app.
    static func mm(_ size: CGFloat, _ weight: Font.Weight = .regular) -> Font {
        .custom("Montserrat", size: size).weight(weight)
    }
}

extension Color {
    init(hex: UInt32, alpha: Double = 1) {
        self.init(.sRGB, red: Double((hex >> 16) & 0xFF) / 255, green: Double((hex >> 8) & 0xFF) / 255, blue: Double(hex & 0xFF) / 255, opacity: alpha)
    }
}
