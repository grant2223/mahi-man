import SwiftUI

@main
struct MahiManApp: App {
    var body: some Scene {
        WindowGroup { RootView() }
    }
}

/// The five tabs. This is the whole app: nothing here can open a website, admin or the business console.
enum Tab: String, CaseIterable { case help, work, messages, offers, profile }

struct RootView: View {
    @State private var tab: Tab = .help

    var body: some View {
        VStack(spacing: 0) {
            Group {
                switch tab {
                case .help: GetHelpHome()
                default: ComingNative(tab: tab)
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            TabBar(tab: $tab)
        }
        .ignoresSafeArea(edges: .top)
        .preferredColorScheme(.light)
    }
}

struct TabBar: View {
    @Binding var tab: Tab
    private let items: [(Tab, String, String)] = [
        (.help, "house", "Get help"), (.work, "mappin.and.ellipse", "Do work"), (.messages, "message", "Messages"),
        (.offers, "tag", "Offers"), (.profile, "person", "Profile"),
    ]

    var body: some View {
        HStack(spacing: 0) {
            ForEach(items, id: \.0) { item in
                Button { tab = item.0 } label: {
                    VStack(spacing: 6) {
                        Image(systemName: item.1).font(.system(size: 22, weight: .regular))
                        Text(item.2).font(.mm(12, tab == item.0 ? .semibold : .medium))
                    }
                    .foregroundStyle(tab == item.0 ? .white : .white.opacity(0.55))
                    .frame(maxWidth: .infinity)
                    .padding(.top, 12).padding(.bottom, 6)
                }
                .buttonStyle(.plain)
            }
        }
        .background(Brand.tabBar.ignoresSafeArea(edges: .bottom))
    }
}

/// Tabs not rebuilt natively yet show only the brand, never a web page.
struct ComingNative: View {
    let tab: Tab
    var body: some View {
        ZStack { Brand.hero.ignoresSafeArea() ; Image("Mascot").resizable().scaledToFit().frame(height: 220) }
    }
}
