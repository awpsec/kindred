import SwiftUI

/// One startup surface from the first native frame until the workspace paints.
/// It never covers a retained conversation when the app resumes or changes pose.
struct KindredLoadingView: View {
    let canvas: Color
    var failure: String? = nil
    var snapshot: LaunchSnapshot? = nil
    var railSide: String = "none"
    var geometry: LaunchShellGeometry? = nil
    var retry: () -> Void = {}
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        if failure == nil {
            LaunchShellView(canvas: canvas, snapshot: snapshot, railSide: railSide, geometry: geometry)
        } else {
            failureBody
        }
    }

    private var failureBody: some View {
        ViewThatFits(in: .vertical) {
            presentation
            ScrollView { presentation.frame(maxWidth: .infinity) }
                .scrollIndicators(.hidden)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(canvas.ignoresSafeArea())
        .accessibilityIdentifier(failure == nil ? "kindred-workspace-loading" : "kindred-workspace-error")
    }

    private var presentation: some View {
        VStack(spacing: 0) {
            Image("KindredMark")
                .renderingMode(.original)
                .resizable()
                .scaledToFit()
                .frame(width: 84, height: 84)
                .accessibilityHidden(true)
            Text("Kindred")
                .font(.system(size: 29, weight: .semibold, design: .rounded))
                .tracking(-0.8)
                .padding(.top, 14)
            if let failure {
                Text("Your workspace couldn’t open")
                    .font(.headline)
                    .padding(.top, 28)
                Text(failure)
                    .font(.callout)
                    .foregroundStyle(.secondary)
                    .multilineTextAlignment(.center)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.top, 8)
                Button("Try again", action: retry)
                    .font(.body.weight(.semibold))
                    .buttonStyle(.borderedProminent)
                    .tint(Theme.accent)
                    .foregroundStyle(Theme.avatarInk)
                    .controlSize(.large)
                    .padding(.top, 24)
                    .accessibilityIdentifier("kindred-loading-retry")
            } else {
                Text("Opening your workspace")
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
                    .padding(.top, 9)
                TimelineView(.animation(minimumInterval: 1 / 20, paused: reduceMotion)) { context in
                    HStack(spacing: 6) {
                        ForEach(0..<3) { index in
                            Circle().fill(Theme.accent)
                                .frame(width: 5, height: 5)
                                .opacity(reduceMotion ? 0.6 : Self.dotOpacity(index: index, time: context.date.timeIntervalSinceReferenceDate))
                        }
                    }
                }
                .frame(height: 12)
                .padding(.top, 22)
                .accessibilityHidden(true)
            }
        }
        .frame(maxWidth: 320)
        .padding(.horizontal, 28)
        .padding(.vertical, 32)
    }

    static func dotOpacity(index: Int, time: TimeInterval) -> Double {
        let phase = time * 2 * .pi / 1.5 - Double(index) * 0.65
        return 0.25 + 0.65 * (sin(phase) + 1) / 2
    }
}

/// Cold start draws the conversation frame the user last saw (header pill and
/// composer) in the page colour, then the live page fades in over it. Like the
/// ChatGPT and Claude apps: no splash logo, no generic "loading" copy.
struct LaunchShellView: View {
    let canvas: Color
    let snapshot: LaunchSnapshot?
    /// "left"/"right" on the unfolded Duo, where the live chat uses a native
    /// vertical toolbar and a full-width composer instead of a top bar.
    var railSide: String = "none"
    /// Where the live toolbar and composer will be, in window space. Without it the
    /// shell falls back to safe-area placement.
    var geometry: LaunchShellGeometry? = nil
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var slow = false

    private var name: String { snapshot?.title.trimmingCharacters(in: .whitespacesAndNewlines) ?? "" }

    var body: some View {
        Group {
            if vertical, let geometry { measuredVertical(geometry) } else { safeAreaLayout }
        }
        .allowsHitTesting(false)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Opening Kindred")
        .accessibilityIdentifier("kindred-workspace-loading")
        .task {
            // Only mention the connection when it is genuinely slow.
            try? await Task.sleep(for: .seconds(2.5))
            withAnimation(reduceMotion ? nil : .easeOut(duration: 0.3)) { slow = true }
        }
    }

    /// The live Duo toolbar sits in the reserved edge strip, outside the safe area,
    /// and the composer spans the full width, so place both where the host measured them.
    private func measuredVertical(_ geometry: LaunchShellGeometry) -> some View {
        GeometryReader { proxy in
            let frame = proxy.frame(in: .global)
            let composerWidth = max(0, geometry.composerMaxX - geometry.composerMinX)
            ZStack(alignment: .topLeading) {
                canvas
                slowNotice
                    .frame(width: proxy.size.width, height: proxy.size.height)
                verticalRail
                    .offset(x: geometry.railOrigin.x - frame.minX, y: geometry.railOrigin.y - frame.minY)
                composer
                    .frame(width: composerWidth)
                    .offset(x: geometry.composerMinX - frame.minX, y: geometry.composerBottom - frame.minY - 56)
            }
        }
        .ignoresSafeArea()
    }

    @ViewBuilder private var slowNotice: some View {
        if slow {
            Text("Connecting to your server…")
                .font(.footnote)
                .foregroundStyle(.secondary)
                .transition(.opacity)
                .accessibilityIdentifier("kindred-launch-slow")
        }
    }

    private var safeAreaLayout: some View {
        VStack(spacing: 0) {
            if vertical {
                HStack(alignment: .top, spacing: 0) {
                    if railSide == "right" { Spacer(minLength: 0) }
                    verticalRail
                    if railSide == "left" { Spacer(minLength: 0) }
                }
                .padding(.horizontal, 8)
                .padding(.top, 8)
            } else {
                HStack(spacing: 0) {
                    chromeCircle("chevron.left")
                    Spacer(minLength: 12)
                    titlePill
                    Spacer(minLength: 12)
                    chromeCircle("display")
                }
                .padding(.horizontal, 16)
                .padding(.top, 10)
            }
            Spacer(minLength: 0)
            slowNotice
            Spacer(minLength: 0)
            composer
                .padding(.horizontal, 10)
                .padding(.bottom, 8)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(canvas.ignoresSafeArea())
    }

    private var vertical: Bool { railSide == "left" || railSide == "right" }

    /// Mirrors the Duo's glass toolbar capsule: search, the bot, its computer.
    private var verticalRail: some View {
        VStack(spacing: 0) {
            railGlyph("magnifyingglass")
            Group {
                if let snapshot, !snapshot.color.isEmpty {
                    BotToolbarAvatar(shape: snapshot.shape, color: snapshot.color)
                        .scaleEffect(26.0 / 30.0)
                        .frame(width: 26, height: 26)
                } else {
                    Circle().fill(Color.primary.opacity(0.12)).frame(width: 26, height: 26)
                }
            }
            .frame(width: 44, height: 44)
            railGlyph("desktopcomputer")
        }
        .padding(.vertical, 4)
        .frame(width: 52)
        .background(Capsule().fill(Color.primary.opacity(0.05)))
        .overlay(Capsule().strokeBorder(Color.primary.opacity(0.08), lineWidth: 1))
    }

    private func railGlyph(_ symbol: String) -> some View {
        Image(systemName: symbol)
            .font(.system(size: 17, weight: .medium))
            .foregroundStyle(.secondary)
            .frame(width: 44, height: 44)
    }

    private func chromeCircle(_ symbol: String) -> some View {
        Image(systemName: symbol)
            .font(.system(size: 17, weight: .medium))
            .foregroundStyle(.secondary)
            .frame(width: 44, height: 44)
            .background(Circle().fill(Color.primary.opacity(0.05)))
            .overlay(Circle().strokeBorder(Color.primary.opacity(0.08), lineWidth: 1))
    }

    private var titlePill: some View {
        HStack(spacing: 9) {
            if let snapshot, !snapshot.color.isEmpty {
                BotToolbarAvatar(shape: snapshot.shape, color: snapshot.color)
                    .scaleEffect(22.0 / 30.0)
                    .frame(width: 22, height: 22)
            } else {
                Circle().fill(Color.primary.opacity(0.12)).frame(width: 22, height: 22)
            }
            if name.isEmpty {
                Capsule().fill(Color.primary.opacity(0.12)).frame(width: 64, height: 10)
            } else {
                Text(name)
                    .font(.system(size: 17, weight: .semibold))
                    .lineLimit(1)
            }
        }
        .padding(.leading, 12)
        .padding(.trailing, 16)
        .frame(height: 44)
        .background(Capsule().fill(Color.primary.opacity(0.05)))
        .overlay(Capsule().strokeBorder(Color.primary.opacity(0.08), lineWidth: 1))
    }

    private var composer: some View {
        HStack(spacing: 14) {
            Image(systemName: "plus")
                .font(.system(size: 19, weight: .regular))
                .foregroundStyle(.secondary)
                .frame(width: 30)
            Text(name.isEmpty ? "Message" : "Message \(name)")
                .font(.system(size: 17))
                .foregroundStyle(.tertiary)
                .lineLimit(1)
            Spacer(minLength: 8)
            Image(systemName: "mic")
                .font(.system(size: 17, weight: .regular))
                .foregroundStyle(.tertiary)
        }
        .padding(.leading, 18)
        .padding(.trailing, 22)
        .frame(height: 56)
        .background(Capsule().fill(Color.primary.opacity(0.06)))
        .overlay(Capsule().strokeBorder(Color.primary.opacity(0.09), lineWidth: 1))
    }
}
