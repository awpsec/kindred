import KindredCore
import SwiftUI

/// Kindred's calm palette: neutral canvas and chrome with the apricot accent
/// from the app mark. Colors live in the asset catalog with light/dark variants.
enum Theme {
    static let accent = Color("AccentColor")
    static let canvas = Color("Canvas")
    static let chrome = Color("Chrome")
    // The pairing checklist keeps dark text on its light accent badges.
    static let avatarInk = Color(red: 0.16, green: 0.13, blue: 0.12)
    static let accentGradient = LinearGradient(
        colors: [Color(red: 1.0, green: 0.82, blue: 0.50), Color(red: 1.0, green: 0.69, blue: 0.36), Color(red: 0.95, green: 0.55, blue: 0.32)],
        startPoint: .topLeading, endPoint: .bottomTrailing)
}

@MainActor
struct AccountAvatar: View {
    let account: Account?
    var size: CGFloat = 32

    var body: some View {
        ZStack {
            Circle().fill(Color(uiColor: .tertiarySystemFill))
            if let account {
                Text(account.initial)
                    .font(.system(size: size * 0.44, weight: .semibold, design: .rounded))
                    .foregroundStyle(.primary)
            } else {
                Image(systemName: "person.fill")
                    .font(.system(size: size * 0.46, weight: .semibold))
                    .foregroundStyle(.primary)
            }
        }
        .frame(width: size, height: size)
        .accessibilityHidden(true)
    }
}

@MainActor
extension View {
    /// Liquid Glass on iOS 26 and later; the closest material before it.
    @ViewBuilder
    func kindredGlass<S: Shape>(in shape: S, interactive: Bool = false) -> some View {
        if #available(iOS 26.0, *) {
            glassEffect(interactive ? .regular.interactive() : .regular, in: shape)
        } else {
            background(.regularMaterial, in: shape)
                .overlay(shape.stroke(Color.primary.opacity(0.08)))
                .shadow(color: .black.opacity(0.12), radius: 12, y: 4)
        }
    }
}

struct BannerView: View {
    let banner: Banner
    let dismiss: () -> Void

    var body: some View {
        Button(action: dismiss) {
            HStack(alignment: .firstTextBaseline, spacing: 10) {
                Image(systemName: banner.isError ? "exclamationmark.triangle.fill" : "info.circle.fill")
                    .foregroundStyle(banner.isError ? Color.red : Theme.accent)
                Text(banner.message)
                    .font(.footnote)
                    .foregroundStyle(.primary)
                    .fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: 0)
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 12)
            .kindredGlass(in: RoundedRectangle(cornerRadius: 20, style: .continuous), interactive: true)
        }
        .buttonStyle(.plain)
        .padding(.horizontal, 12)
        .accessibilityElement(children: .combine)
        .accessibilityHint("Dismiss")
    }
}

/// System share sheet for a finished download (Save to Files, AirDrop, …).
struct ShareSheet: UIViewControllerRepresentable {
    let items: [Any]

    func makeUIViewController(context: Context) -> UIActivityViewController {
        UIActivityViewController(activityItems: items, applicationActivities: nil)
    }

    func updateUIViewController(_ controller: UIActivityViewController, context: Context) {}
}

@MainActor
final class MeasuredAvatarButton: UIButton {
    var frameChanged: ((CGRect) -> Void)?
    /// The waiting/working badge is drawn into the avatar image. The rail's Liquid
    /// Glass recolours separate subviews to the label colour, which turned an
    /// overlaid badge into a solid disc; original-rendering images keep their colours.
    private(set) var badgeKind: String?
    private var avatarImage: UIImage?
    override init(frame: CGRect) {
        super.init(frame: frame)
        registerForTraitChanges([UITraitUserInterfaceStyle.self, UITraitDisplayScale.self]) { (button: MeasuredAvatarButton, _: UITraitCollection) in
            button.refreshImage()
        }
    }
    required init?(coder: NSCoder) { fatalError("init(coder:) is unavailable") }
    private var collaborationState: NativeCollaborationStatus?
    private var chatStatus: NativeChatStatus?
    func setAvatar(_ image: UIImage?) {
        avatarImage = image
        refreshImage()
    }
    func apply(collaboration: NativeCollaborationStatus?, status: NativeChatStatus? = nil, interrupt: @escaping (String) -> Void) {
        guard collaborationState != collaboration || chatStatus != status else { return }
        collaborationState = collaboration
        chatStatus = status
        accessibilityValue = status?.label ?? collaboration?.label
        accessibilityHint = collaboration == nil ? nil : "Touch and hold for collaboration controls"
        menu = collaboration?.menu(interrupt: interrupt)
        switch status?.tone {
        case .working: badgeKind = "running"
        case .review: badgeKind = "review"
        default: badgeKind = collaboration?.kind
        }
        refreshImage()
    }
    private func refreshImage() {
        guard configuration != nil else { return }
        configuration?.image = Self.badged(avatarImage, kind: badgeKind, traits: traitCollection)
    }
    /// Composites a small chip with a readable glyph onto the avatar's bottom-right corner.
    static func badged(_ avatar: UIImage?, kind: String?, traits: UITraitCollection) -> UIImage? {
        guard let avatar, let kind else { return avatar }
        let dark = traits.userInterfaceStyle == .dark
        let size = avatar.size, diameter: CGFloat = 15, ring: CGFloat = 1.5
        let format = UIGraphicsImageRendererFormat()
        format.scale = avatar.scale > 0 ? avatar.scale : traits.displayScale
        return UIGraphicsImageRenderer(size: size, format: format).image { _ in
            avatar.draw(in: CGRect(origin: .zero, size: size))
            let chip = CGRect(x: size.width - diameter, y: size.height - diameter, width: diameter, height: diameter)
            // The ring matches the rail so the chip reads as cut out of the avatar.
            (dark ? UIColor(white: 0.08, alpha: 1) : UIColor(white: 0.97, alpha: 1)).setFill()
            UIBezierPath(ovalIn: chip).fill()
            let symbol: String, fill: UIColor, ink: UIColor
            switch kind {
            case "review":
                symbol = "exclamationmark"; fill = .systemOrange; ink = .black
            case "running":
                symbol = "waveform"; fill = .systemGreen; ink = .black
            default:
                symbol = kind == "working" ? "arrow.triangle.branch" : "hourglass"
                fill = UIColor(white: dark ? 0.30 : 0.82, alpha: 1)
                ink = dark ? .white : .black
            }
            fill.setFill()
            UIBezierPath(ovalIn: chip.insetBy(dx: ring, dy: ring)).fill()
            let glyph = UIImage(systemName: symbol,
                                withConfiguration: UIImage.SymbolConfiguration(pointSize: 7.5, weight: .bold))?
                .withTintColor(ink, renderingMode: .alwaysOriginal)
            if let glyph {
                glyph.draw(in: CGRect(x: chip.midX - glyph.size.width / 2, y: chip.midY - glyph.size.height / 2,
                                      width: glyph.size.width, height: glyph.size.height))
            }
        }.withRenderingMode(.alwaysOriginal)
    }
    private var frameScheduled = false
    private func publishFrame() {
        guard !frameScheduled else { return }
        frameScheduled = true
        // A bar may lay out its label before attaching it to the window and
        // never lay it out again. Measure after both layout and attachment.
        DispatchQueue.main.async { [weak self] in
            guard let self else { return }
            self.frameScheduled = false
            guard let window = self.window else { return }
            self.frameChanged?(self.convert(self.bounds, to: window))
        }
    }
    override func layoutSubviews() {
        super.layoutSubviews()
        publishFrame()
    }
    override func didMoveToWindow() {
        super.didMoveToWindow()
        publishFrame()
    }
}
