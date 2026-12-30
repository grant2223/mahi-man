import SwiftUI

/// Get help, the home screen: your area and Sign in, the locked line, Post a job now, then How it works.
struct GetHelpHome: View {
    var body: some View {
        ScrollView {
            VStack(spacing: 0) {
                hero
                howItWorks
            }
        }
        .background(Color.white)
        .scrollBounceBehavior(.basedOnSize)
    }

    private var hero: some View {
        ZStack(alignment: .topTrailing) {
            Brand.hero
            Image("Mascot").resizable().scaledToFit().frame(height: 118)
                .offset(x: 22, y: 0).padding(.top, 150)
            VStack(alignment: .leading, spacing: 0) {
                HStack {
                    Button {} label: {
                        HStack(spacing: 8) {
                            Image(systemName: "mappin.circle.fill").font(.system(size: 16))
                            Text("Cairns").font(.mm(17, .medium))
                            Image(systemName: "chevron.down").font(.system(size: 12, weight: .semibold))
                        }
                        .foregroundStyle(.white)
                        .padding(.horizontal, 18).frame(height: 44)
                        .background(.white.opacity(0.14), in: Capsule())
                    }
                    Spacer()
                    Button {} label: {
                        Text("Sign in").font(.mm(17, .semibold)).foregroundStyle(Brand.emerald)
                            .padding(.horizontal, 20).frame(height: 44)
                            .background(.white, in: RoundedRectangle(cornerRadius: 16))
                    }
                }
                Text("Get Help On\nDemand").font(.mm(34, .bold)).foregroundStyle(.white)
                    .lineSpacing(-4).padding(.top, 26)
                Text("Make your life easier").font(.mm(18, .medium)).foregroundStyle(Brand.lime).padding(.top, 8)
                Button {} label: {
                    HStack {
                        Text("Post a job now").font(.mm(24, .heavy))
                        Spacer()
                        Image(systemName: "arrow.right").font(.system(size: 22, weight: .regular))
                    }
                    .foregroundStyle(Brand.limeInk)
                    .padding(.horizontal, 24).frame(height: 64)
                    .background(Brand.lime, in: RoundedRectangle(cornerRadius: 14))
                }
                .padding(.top, 24)
            }
            .padding(.horizontal, 20)
            .padding(.top, 62)
            .padding(.bottom, 22)
        }
        .clipped()
    }

    private var howItWorks: some View {
        VStack(spacing: 18) {
            Text("How it works").font(.mm(22, .bold)).foregroundStyle(Brand.ink)
            HStack(alignment: .top, spacing: 12) {
                step("StepPost", 1, "Show the job")
                step("StepPrice", 2, "Set your price")
                step("StepSelect", 3, "Select who does it")
            }
        }
        .padding(.horizontal, 16).padding(.top, 30).padding(.bottom, 40)
    }

    private func step(_ img: String, _ n: Int, _ title: String) -> some View {
        VStack(spacing: 8) {
            Image(img).resizable().scaledToFill()
                .frame(maxWidth: .infinity).aspectRatio(1, contentMode: .fit)
                .clipShape(RoundedRectangle(cornerRadius: 16))
            Text("STEP \(n)").font(.mm(11, .bold)).tracking(1.2).foregroundStyle(Brand.emerald).padding(.top, 6)
            Text(title).font(.mm(14, .semibold)).foregroundStyle(Brand.ink).multilineTextAlignment(.center)
        }
        .frame(maxWidth: .infinity)
    }
}
