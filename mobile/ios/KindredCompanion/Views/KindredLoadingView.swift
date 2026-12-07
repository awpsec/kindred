import SwiftUI

/// The startup surface from the first native frame until the workspace paints:
/// the plain app background, or the recovery screen when opening fails.
/// It never covers a retained conversation when the app resumes or changes pose.
struct KindredLoadingView: View {
    let canvas: Color
    var failure: String? = nil
    var retry: () -> Void = {}
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    @State private var slow = false

    var body: some View {
        if failure == nil {
            // Cold start is just the app's own background; the last conversation
            // fades in over it. Text appears only if the server is genuinely slow.
            canvas.ignoresSafeArea()
                .overlay {
                    if slow {
                        Text("Connecting to your server…")
                            .font(.footnote)
                            .foregroundStyle(.secondary)
                            .transition(.opacity)
                            .accessibilityIdentifier("kindred-launch-slow")
                    }
                }
                .allowsHitTesting(false)
                .accessibilityElement(children: .combine)
                .accessibilityLabel("Opening Kindred")
                .accessibilityIdentifier("kindred-workspace-loading")
                .task {
                    try? await Task.sleep(for: .seconds(3))
                    withAnimation(reduceMotion ? nil : .easeOut(duration: 0.3)) { slow = true }
                }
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
        .accessibilityIdentifier("kindred-workspace-error")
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
            }
        }
        .frame(maxWidth: 320)
        .padding(.horizontal, 28)
        .padding(.vertical, 32)
    }
}
