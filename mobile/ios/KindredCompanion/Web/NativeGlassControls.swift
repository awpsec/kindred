import UIKit
import WebKit

@MainActor
private final class GlassChromeButton: UIButton {
    // Match --every-live and --every-review in both appearances. The system
    // accent colors are too pale for 13-point text on light glass.
    static let workingText = UIColor { traits in
        traits.userInterfaceStyle == .dark
            ? UIColor(red: 128 / 255, green: 215 / 255, blue: 184 / 255, alpha: 1)
            : UIColor(red: 18 / 255, green: 114 / 255, blue: 86 / 255, alpha: 1)
    }
    static let reviewText = UIColor { traits in
        traits.userInterfaceStyle == .dark
            ? UIColor(red: 243 / 255, green: 183 / 255, blue: 113 / 255, alpha: 1)
            : UIColor(red: 146 / 255, green: 86 / 255, blue: 0, alpha: 1)
    }

    let avatar = UIImageView()
    let name = UILabel()
    let badge = UILabel()
    let status = UILabel()
    var identity = false
    /// The page control this glass currently stands for. A button can be
    /// handed to a new control that takes over its slot.
    var controlID = ""
    var imageInset: CGFloat = 8
    var imageGap: CGFloat = 8
    var titleFrame: CGRect?
    var avatarCenter: CGPoint?
    override init(frame: CGRect) {
        super.init(frame: frame)
        avatar.isUserInteractionEnabled = false; name.isUserInteractionEnabled = false
        avatar.isAccessibilityElement = false; name.isAccessibilityElement = false
        avatar.contentMode = .scaleAspectFit; name.lineBreakMode = .byTruncatingTail
        name.textColor = .label
        addSubview(avatar); addSubview(name)
        status.isUserInteractionEnabled = false; status.isAccessibilityElement = false
        status.textColor = .secondaryLabel; status.lineBreakMode = .byTruncatingTail
        status.font = .systemFont(ofSize: 13); addSubview(status)
        badge.isUserInteractionEnabled = false; badge.isAccessibilityElement = false
        badge.font = .monospacedDigitSystemFont(ofSize: 11, weight: .medium)
        badge.textAlignment = .center; badge.textColor = .white
        badge.backgroundColor = .label; badge.layer.cornerRadius = 9; badge.clipsToBounds = true
        badge.accessibilityIdentifier = "kindred-latest-unread-count"
        badge.isHidden = true; addSubview(badge)
    }
    required init?(coder: NSCoder) { fatalError("init(coder:) is unavailable") }
    override func layoutSubviews() {
        super.layoutSubviews()
        // Follow the retained pill's actual content slots. Its compact layout
        // does not reserve space for a permanently visible trailing chevron.
        // Keep the artwork fixed in size while its slot moves during a morph.
        let center = avatarCenter ?? CGPoint(x: imageInset+15, y: bounds.midY)
        avatar.frame = CGRect(x: center.x-15,y: center.y-15,width:30,height:30)
        let leading = imageInset+30+imageGap
        name.frame = titleFrame ?? CGRect(x: leading,y: 0,width:max(0,bounds.width-leading-imageInset),height:bounds.height)
        status.frame = CGRect(x: name.frame.minX, y: name.frame.maxY,
                              width: max(0, bounds.width - name.frame.minX - imageInset),
                              height: min(status.font.lineHeight, max(0, bounds.height - name.frame.maxY)))
        let badgeWidth = max(18, badge.intrinsicContentSize.width + 8)
        badge.frame = CGRect(x: bounds.width-badgeWidth+6,y: -6,width:badgeWidth,height:18)
    }
    override func point(inside point: CGPoint, with event: UIEvent?) -> Bool {
        bounds.insetBy(dx: -max(0,44-bounds.width)/2,dy: -max(0,44-bounds.height)/2).contains(point)
    }
}

/// Floating chrome and the composer sit above WebKit. The retained page owns
/// their layout and actions, while UIKit owns the glass and native editor.
struct NativeGlassControl {
    static let identifiers: Set<String> = ["identity", "latest", "accounts", "search", "new", "library", "chats", "computer", "bot-settings", "artifact-back", "artifact-more", "artifact-document-more", "artifact-zoom", "artifact-refresh", "artifact-search", "artifact-new"]
    let id: String
    let frame: CGRect
    let title: String
    let label: String
    let symbol: String
    let shape: String?
    let color: String
    let fontSize: CGFloat
    let opacity: CGFloat
    let titleOpacity: CGFloat
    let interactive: Bool
    let imageInset: CGFloat
    let imageGap: CGFloat
    let titleFrame: CGRect?
    let avatarCenter: CGPoint?
    let badge: String
    let collaboration: NativeCollaborationStatus?
    let status: NativeChatStatus?

    init?(_ body: [String: Any]) {
        guard let id = body["id"] as? String, Self.identifiers.contains(id),
              let values = body["rect"] as? [Double], values.count == 4,
              values.allSatisfy(\.isFinite), abs(values[0]) <= 20000, abs(values[1]) <= 20000,
              values[2] >= 1, values[2] <= 800,
              values[3] >= 1, values[3] <= (id == "identity" ? 160 : 120),
              let title = body["title"] as? String, title.count <= 160,
              let label = body["label"] as? String, !label.isEmpty, label.count <= 200,
              let symbol = body["symbol"] as? String, symbol.count <= 64,
              let fontSize = body["fontSize"] as? Double, fontSize.isFinite, (10...64).contains(fontSize),
              let opacity = body["opacity"] as? Double, opacity.isFinite, (0...1).contains(opacity),
              let titleOpacity = body["titleOpacity"] as? Double, titleOpacity.isFinite, (0...1).contains(titleOpacity)
        else { return nil }
        self.id = id; frame = CGRect(x: values[0], y: values[1], width: values[2], height: values[3])
        self.title = title; self.label = label; self.symbol = symbol
        let badge = body["badge"] as? String ?? ""
        guard badge.isEmpty || (id == "latest" && badge.range(of: "^(?:[1-9][0-9]?|99\\+)$", options: .regularExpression) != nil) else { return nil }
        self.badge = badge
        if let value = body["status"] {
            guard id == "identity", let row = value as? [String: Any], let status = NativeChatStatus(row) else { return nil }
            self.status = status
        } else { status = nil }
        if let value = body["collaboration"] {
            guard id == "identity", let row = value as? [String:Any], let status = NativeCollaborationStatus(row) else { return nil }
            collaboration = status
        } else { collaboration = nil }
        shape = (body["shape"] as? String).flatMap { BotToolbarAvatar.supports(shape: $0) ? $0 : nil }
        color = (body["color"] as? String).flatMap { $0.range(of: "^#[0-9a-fA-F]{6}$", options: .regularExpression) != nil ? $0 : nil } ?? "#2475ff"
        self.fontSize = fontSize; self.opacity = opacity; self.titleOpacity = titleOpacity
        interactive = body["interactive"] as? Bool != false
        func spacing(_ key: String) -> CGFloat {
            guard let value = body[key] as? Double, value.isFinite, (0...40).contains(value) else { return 8 }
            return value
        }
        imageInset = spacing("imageInset"); imageGap = spacing("imageGap")
        if let value = body["titleRect"] {
            guard let rect = value as? [Double], rect.count == 4, rect.allSatisfy(\.isFinite),
                  abs(rect[0]) <= 800, abs(rect[1]) <= 120,
                  (0...800).contains(rect[2]), (0...120).contains(rect[3]) else { return nil }
            titleFrame = CGRect(x:rect[0],y:rect[1],width:rect[2],height:rect[3])
        } else { titleFrame = nil }
        if let value = body["avatarCenter"] {
            guard let center = value as? [Double], center.count == 2, center.allSatisfy(\.isFinite),
                  abs(center[0]) <= 800, abs(center[1]) <= 120 else { return nil }
            avatarCenter = CGPoint(x:center[0],y:center[1])
        } else { avatarCenter = nil }
    }
}

@MainActor
final class NativeGlassControls: UIView {
    let composer = NativeComposer()
    private(set) var voiceTray: NativeVoiceTray?
    private var voiceReady = false
    private var buttons: [String: UIButton] = [:]
    private var contentKeys: [String: [String]] = [:]
    private var opacities: [String: CGFloat] = [:]
    /// Whether each control's glass should be on screen, by fade direction.
    private var wanted: [String: Bool] = [:]
    private var ready: Set<String> = []
    /// Controls the page removed, kept on screen only while they shrink away.
    private var leaving: [(id: String, view: UIView)] = []
    private(set) var document: String?
    var activate: ((String, String) -> Void)?
    var activateCollaboration: ((String, String) -> Void)?
    var activateVoice: ((String, String, String) -> Void)?

    override func layoutSubviews() {
        super.layoutSubviews()
        composer.updateGeometry()
        // A retained page can publish its chrome before SwiftUI attaches this
        // host at its final size. Reveal it once the host gains real bounds.
        for button in buttons.values { button.isHidden = !button.frame.intersects(bounds) }
        if let voiceTray { voiceTray.isHidden = !voiceTray.frame.intersects(bounds) }
    }

    override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
        let hit = super.hitTest(point, with: event)
        return hit === self ? nil : hit
    }

    func reset() {
        composer.reset()
        voiceTray?.removeFromSuperview(); voiceTray = nil; voiceReady = false
        document = nil
        buttons.values.forEach { $0.removeFromSuperview() }; buttons.removeAll()
        leaving.forEach { $0.view.removeFromSuperview() }; leaving.removeAll()
        contentKeys.removeAll(); opacities.removeAll(); wanted.removeAll(); ready.removeAll()
    }

    /// The page fades its own controls over a few hundred milliseconds. Glass
    /// follows the intent of that fade instead of every intermediate alpha:
    /// it leaves as soon as a fade-out is under way and arrives as soon as a
    /// fade-in starts, so outgoing chrome never lingers over the next page.
    static func shows(_ opacity: CGFloat, previous: CGFloat? = nil, shown: Bool = false) -> Bool {
        guard let previous else { return opacity >= 0.5 }
        if opacity < previous - 0.005 { return opacity >= 0.9 && shown }
        if opacity > previous + 0.005 { return opacity > 0.1 || shown }
        return opacity >= 0.5
    }

    /// Writes geometry without touching the transform that motion may use.
    private static func place(_ view: UIView, _ frame: CGRect) {
        let size = CGRect(origin: .zero, size: frame.size), center = CGPoint(x: frame.midX, y: frame.midY)
        if view.bounds != size { view.bounds = size }
        if view.center != center { view.center = center }
    }

    func reveal(document: String) {
        guard self.document == document else { return }
        composer.reveal(document: document)
        voiceReady = true
        if let voiceTray { GlassMotion.transition(voiceTray, shown: Self.shows(voiceTray.model?.opacity ?? 0), animated: true) }
        ready = Set(buttons.keys)
        for (id,button) in buttons {
            GlassMotion.transition(button, shown: wanted[id] ?? false, animated: true, grows: id != "identity", delay: crowded(button) ? 0.12 : 0)
        }
    }

    /// Invalid or oversized messages never replace the existing action set.
    func update(_ body: [String: Any], in webView: WKWebView) -> [String]? {
        guard #available(iOS 26.0, *), let document = body["document"] as? String,
              UUID(uuidString: document) != nil,
              let rows = body["controls"] as? [[String: Any]], rows.count <= 20 else { return nil }
        let controls = rows.compactMap(NativeGlassControl.init)
        guard controls.count == rows.count, Set(controls.map(\.id)).count == controls.count else { return nil }
        let composerModel: NativeComposer.Model?
        if let row=body["composer"] { guard let row=row as? [String:Any],let model=NativeComposer.Model(row) else { return nil };composerModel=model }
        else { composerModel=nil }
        let voiceModel: NativeVoiceTray.Model?
        if let row = body["voice"] { guard let row = row as? [String: Any], let model = NativeVoiceTray.Model(row) else { return nil }; voiceModel = model }
        else { voiceModel = nil }
        if self.document != document { reset(); self.document = document }
        if composerModel != nil, composer.superview !== self { insertSubview(composer,at:0) }
        composer.prepare(composerModel,document:document,in:webView)
        if let model = voiceModel {
            if voiceTray?.model?.key != model.key {
                voiceTray?.removeFromSuperview(); voiceReady = false
                let tray = NativeVoiceTray()
                tray.activate = { [weak self, weak tray] action in
                    guard let self, self.document == document, self.voiceTray === tray,
                          self.voiceReady, tray?.model?.key == model.key else { return }
                    self.activateVoice?(action, model.key, document)
                }
                voiceTray = tray; addSubview(tray)
            }
            if let tray = voiceTray {
                Self.place(tray, convert(model.frame, from: webView))
                tray.apply(model)
                GlassMotion.transition(tray, shown: voiceReady && Self.shows(model.opacity), animated: voiceReady)
                tray.isHidden = !convert(model.frame, from: webView).intersects(bounds)
            }
        } else if let tray = voiceTray {
            voiceTray = nil; voiceReady = false
            retire(tray)
        }
        let ids = Set(controls.map(\.id))
        for id in Set(buttons.keys).subtracting(ids) {
            if let button = buttons.removeValue(forKey: id) { retire(button, id: id) }
            contentKeys[id] = nil; opacities[id] = nil; wanted[id] = nil; ready.remove(id)
        }
        for item in controls {
            let button: UIButton
            var carried = false
            if let existing = buttons[item.id] { button = existing }
            else if let adopted = adopt(item, in: webView, taken: ids) {
                // One piece of glass carries over: the glyph changes in place
                // instead of two controls overlapping while one leaves.
                button = adopted
                button.accessibilityIdentifier = "kindred-glass-" + item.id
                (button as? GlassChromeButton)?.controlID = item.id
                button.isUserInteractionEnabled = true; button.accessibilityElementsHidden = false
                buttons[item.id] = button; ready.insert(item.id); carried = true
            } else {
                let fresh = GlassChromeButton(type: .system)
                fresh.controlID = item.id
                // Starts invisible so its first reveal grows in.
                fresh.alpha = 0
                fresh.accessibilityIdentifier = "kindred-glass-" + item.id
                fresh.addAction(UIAction { [weak self, weak fresh] _ in
                    guard let self, let fresh, self.document == document,
                          self.buttons[fresh.controlID] === fresh else { return }
                    self.activate?(fresh.controlID, document)
                }, for: .primaryActionTriggered)
                button = fresh
                buttons[item.id] = button; addSubview(button)
            }
            let key = [item.title,item.symbol,item.shape ?? "",item.color,String(Double(item.fontSize)),item.collaboration?.key ?? "",String(item.collaboration?.canInterrupt ?? false)]
            if contentKeys[item.id] != key {
                var configuration = UIButton.Configuration.glass()
                configuration.symbolContentTransition = UISymbolContentTransition(.replace, options: .speed(2.5))
                configuration.cornerStyle = .capsule
                configuration.baseForegroundColor = .label
                configuration.contentInsets = NSDirectionalEdgeInsets(top: 4, leading: item.id == "identity" ? 8 : 10, bottom: 4, trailing: 10)
                configuration.titleLineBreakMode = .byTruncatingTail
                configuration.imagePadding = 7
                if let shape = item.shape {
                    let image = BotToolbarAvatar(shape: shape, color: item.color).image(scale: traitCollection.displayScale)
                    if let button = button as? GlassChromeButton, item.id == "identity" { button.avatar.image = image }
                    else { configuration.image = image }
                } else {
                    configuration.image = item.symbol.isEmpty ? nil : UIImage(systemName: item.symbol, withConfiguration: UIImage.SymbolConfiguration(pointSize: item.title.isEmpty ? 20 : 15, weight: .regular))
                }
                var title = AttributedString(item.title)
                title.font = .systemFont(ofSize: item.fontSize, weight: item.id == "identity" ? .semibold : .regular)
                configuration.attributedTitle = item.id == "identity" ? AttributedString("") : title
                button.configuration = configuration
                if let button = button as? GlassChromeButton {
                    button.name.text = item.title
                    button.name.font = .systemFont(ofSize: item.fontSize, weight: .semibold)
                }
                button.menu = item.collaboration?.menu { [weak self, weak button] key in
                    guard let self, self.document == document, self.buttons[item.id] === button else { return }
                    self.activateCollaboration?(key, document)
                }
                contentKeys[item.id] = key
            }
            button.accessibilityValue = item.status?.label ?? item.collaboration?.label
            button.accessibilityHint = item.collaboration == nil ? nil : "Touch and hold for collaboration controls"
            button.accessibilityLabel = item.label
            button.isAccessibilityElement = item.interactive
            button.accessibilityElementsHidden = !item.interactive
            button.isUserInteractionEnabled = item.interactive
            let want = Self.shows(item.opacity, previous: opacities[item.id], shown: wanted[item.id] ?? false)
            opacities[item.id] = item.opacity; wanted[item.id] = want
            let frame = convert(item.frame, from: webView)
            if carried { GlassMotion.move { Self.place(button, frame) } } else { Self.place(button, frame) }
            GlassMotion.transition(button, shown: ready.contains(item.id) && want, animated: ready.contains(item.id), grows: item.id != "identity",
                                   delay: crowded(button) ? 0.12 : 0)
            button.isHidden = !button.frame.intersects(bounds)
            if let button = button as? GlassChromeButton {
                button.identity = item.id == "identity"
                button.imageInset = item.imageInset; button.imageGap = item.imageGap
                button.titleFrame = item.titleFrame; button.avatarCenter = item.avatarCenter
                button.avatar.isHidden = !button.identity; button.name.isHidden = !button.identity
                button.name.alpha = item.titleOpacity
                button.status.text = item.status?.label ?? item.collaboration?.label
                button.status.isHidden = !button.identity || button.status.text == nil
                button.status.alpha = item.titleOpacity
                button.status.font = .systemFont(ofSize: item.fontSize * 13 / 17)
                switch item.status?.tone {
                case .working: button.status.textColor = GlassChromeButton.workingText
                case .review: button.status.textColor = GlassChromeButton.reviewText
                default: button.status.textColor = .secondaryLabel
                }
                button.badge.text = item.badge; button.badge.isHidden = item.badge.isEmpty
                let rgb = UInt32(item.color.dropFirst(), radix:16) ?? 0x2475ff
                button.badge.backgroundColor = UIColor(red:CGFloat((rgb >> 16) & 255)/255,green:CGFloat((rgb >> 8) & 255)/255,blue:CGFloat(rgb & 255)/255,alpha:1)
                let brightness = Double((rgb >> 16) & 255)*0.299 + Double((rgb >> 8) & 255)*0.587 + Double(rgb & 255)*0.114
                button.badge.textColor = brightness > 170 ? .black : .white
                button.setNeedsLayout()
            }
            button.layoutIfNeeded()
            button.titleLabel?.alpha = item.titleOpacity
        }
        return controls.map(\.id) + (composerModel == nil ? [] : ["composer"]) + (voiceModel == nil ? [] : ["voice"])
    }

    /// Removes a control without letting it act again, shrinking it away first.
    private func retire(_ view: UIView, id: String = "") {
        view.isUserInteractionEnabled = false
        view.accessibilityElementsHidden = true
        guard view.alpha > 0, view.window != nil, !view.isHidden else { view.removeFromSuperview(); return }
        leaving.append((id, view))
        GlassMotion.transition(view, shown: false, animated: true) { [weak self, weak view] in
            // A control that came back or was adopted while leaving stays.
            guard let self, let view, self.leaving.contains(where: { $0.view === view }) else { return }
            view.removeFromSuperview(); self.leaving.removeAll { $0.view === view }
        }
    }

    /// True while other glass is still shrinking out of this control's place,
    /// so new glass waits instead of drawing over the leaving symbol.
    private func crowded(_ view: UIView) -> Bool {
        guard view.alpha == 0 else { return false }
        let area = view.frame.insetBy(dx: 6, dy: 6)
        let others = leaving.map(\.view) + buttons.values.filter { $0 !== view && $0.alpha == 0 }
        return others.contains { other in
            (other.layer.presentation()?.opacity ?? 0) > 0.01 && other.frame.intersects(area)
        }
    }

    /// Glass that is still leaving comes back when the page shows the same
    /// control again, or is handed to a new control that lands in its slot,
    /// for example a back button replacing a menu button.
    private func adopt(_ item: NativeGlassControl, in webView: WKWebView, taken: Set<String>) -> UIButton? {
        let target = convert(item.frame, from: webView)
        let index = leaving.firstIndex { $0.id == item.id }
            ?? leaving.firstIndex { entry in
                guard !taken.contains(entry.id), entry.view is GlassChromeButton else { return false }
                let frame = CGRect(origin: CGPoint(x: entry.view.center.x - entry.view.bounds.width / 2,
                                                   y: entry.view.center.y - entry.view.bounds.height / 2),
                                   size: entry.view.bounds.size)
                return hypot(frame.midX - target.midX, frame.midY - target.midY) < 14
                    && abs(frame.height - target.height) < 10
            }
        guard let index, let button = leaving[index].view as? UIButton else { return nil }
        let previous = leaving.remove(at: index).id
        if previous != item.id { contentKeys[item.id] = nil; button.menu = nil }
        return button
    }

    func updateVoiceMeter(_ body: [String: Any]) {
        guard body["document"] as? String == document, voiceReady, let tray = voiceTray,
              body["key"] as? String == tray.model?.key,
              let input = NativeVoiceTray.Model.levels(body["input"]),
              let output = NativeVoiceTray.Model.levels(body["output"]) else { return }
        tray.updateMeter(input: input, output: output)
    }
}
