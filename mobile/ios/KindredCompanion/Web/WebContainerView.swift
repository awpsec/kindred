import SwiftUI
import WebKit

/// A single concentric contour in web-host coordinates. Resolving the native
/// continuous shape avoids CSS's radius normalization on a 60-point avatar row.
enum DisplayCornerContour {
    static func commands(in rect: CGRect, radii: [String: Double], inset: CGFloat = 8) -> [[Double]] {
        guard inset.isFinite, inset >= 0,
              [rect.minX, rect.minY, rect.width, rect.height].allSatisfy(\.isFinite),
              rect.width > inset * 2, rect.height > inset * 2,
              radii.values.allSatisfy(\.isFinite) else { return [] }
        func radius(_ key: String) -> CGFloat { max(0, CGFloat(radii[key] ?? 0) - inset) }
        let shape = UnevenRoundedRectangle(topLeadingRadius: radius("topLeft"),
            bottomLeadingRadius: radius("bottomLeft"), bottomTrailingRadius: radius("bottomRight"),
            topTrailingRadius: radius("topRight"), style: .continuous)
        var commands: [[Double]] = []
        shape.path(in: rect.insetBy(dx: inset, dy: inset)).cgPath.applyWithBlock { pointer in
            let element = pointer.pointee
            let opcode: Double, count: Int
            switch element.type {
            case .moveToPoint: opcode = 0; count = 1
            case .addLineToPoint: opcode = 1; count = 1
            case .addQuadCurveToPoint: opcode = 2; count = 2
            case .addCurveToPoint: opcode = 3; count = 3
            case .closeSubpath: opcode = 4; count = 0
            @unknown default: return
            }
            var command = [opcode]
            for index in 0..<count {
                command.append(Double(element.points[index].x))
                command.append(Double(element.points[index].y))
            }
            commands.append(command)
        }
        return commands
    }
}

enum DuoRailGeometry {
    static func horizontalFrame(in bounds: CGRect, bar: CGRect, width: CGFloat, safeArea: UIEdgeInsets) -> CGRect {
        // The top-bar fitting guide already excludes the hardware status cluster.
        let usable = bar.intersection(bounds)
        let hasGuide = !usable.isNull && usable.width >= 52 && usable.height >= 44
        let lane = hasGuide ? usable : bounds.inset(by: safeArea)
        let length = min(max(0, lane.width - 16), width)
        let x = min(max(bounds.midX - length / 2, lane.minX + 8), lane.maxX - 8 - length)
        let y = hasGuide ? max(0, lane.minY + (min(lane.height, 52) - 52) / 2) : lane.minY + 4
        return CGRect(x: x, y: y, width: length, height: 52)
    }

    /// The compact hardware occlusion and the system controls share a column.
    /// A bar's fitted rectangle can have asymmetric corner padding, so its
    /// midpoint alone is not a reliable anchor for a custom glass capsule.
    static func centerX(in bounds: CGRect, bar: CGRect, onLeft: Bool,
                        edgeInset: CGFloat, occlusions: [CGRect]) -> CGFloat {
        let strip = max(52, edgeInset)
        let candidates = occlusions.filter { rect in
            guard !rect.isNull, [rect.minX, rect.minY, rect.width, rect.height].allSatisfy(\.isFinite),
                  rect.width > 0, rect.height > 0, max(rect.width, rect.height) <= strip,
                  abs(rect.width - rect.height) <= max(rect.width, rect.height) * 0.15,
                  bounds.intersects(rect) else { return false }
            return onLeft ? rect.midX <= bounds.minX + strip : rect.midX >= bounds.maxX - strip
        }
        let fallback = bar.isNull ? (onLeft ? bounds.minX + 42 : bounds.maxX - 42) : bar.midX
        let center = candidates.min { abs($0.midX - fallback) < abs($1.midX - fallback) }?.midX ?? fallback
        return min(bounds.maxX - 26, max(bounds.minX + 26, center.rounded()))
    }
}

/// Hosts an account's existing WKWebView. The web view belongs to its
/// WebSession, not to SwiftUI, so rotation, split view, Stage Manager resizing
/// and account switches move the same view (and its page state) between hosts
/// instead of recreating it.
@MainActor
struct WebContainerView: UIViewRepresentable {
    let session: WebSession
    var navigationBlocked = false

    func makeUIView(context: Context) -> WebHostView {
        let host = WebHostView()
        session.setNativeNavigationBlocked(navigationBlocked)
        session.refreshSystemTextSize()
        host.attach(session)
        return host
    }

    func updateUIView(_ host: WebHostView, context: Context) {
        session.setNativeNavigationBlocked(navigationBlocked)
        session.refreshSystemTextSize()
        host.attach(session)
        host.setNeedsLayout()
    }
}

@MainActor
final class WebHostView: UIView {
    private weak var session: WebSession?
    private var hasDivision = false
    private var railSampleScheduled = false
    private var railOnLeft = false
    private var duoRailController: UIHostingController<AnyView>?
    @objc private func sceneDidActivate(_ notification: Notification) {
        guard let scene = notification.object as? UIWindowScene,
              scene === window?.windowScene else { return }
        setNeedsLayout()
    }

    override func layoutSubviews() {
        super.layoutSubviews()
        session?.glassControls.frame = bounds
        updateEnvironment()
        scheduleRailSample()
    }

    private func scheduleRailSample() {
        guard !railSampleScheduled else { return }; railSampleScheduled = true
        DispatchQueue.main.async { [weak self] in
            guard let self else { return }; self.railSampleScheduled = false
            self.sampleRailControls()
        }
    }

    private func sampleRailControls() {
        guard let session, let window, window.windowScene?.activationState == .foregroundActive else { return }
        let web = session.webView
        if let rail = duoRailController?.view, rail.superview === self, !rail.isHidden {
            session.updateRailFrame(web.convert(rail.bounds, from: rail), identity: session.toolbarIdentityFrame)
            return
        }
        guard session.presentation.usesNativeRail else { session.updateRailFrame(nil); return }
        if session.presentation.isDuoInner {
            let identity = session.toolbarIdentityFrame
            session.updateRailFrame(identity, identity: identity)
            return
        }
        let inset = railOnLeft ? web.safeAreaInsets.left : web.safeAreaInsets.right
        guard web.bounds.height > 0, inset > 0 else { session.updateRailFrame(nil); return }
        var union = CGRect.null
        var identity = session.toolbarIdentityFrame
        var pending: [UIView] = [window]
        // Native bars can route hit testing through the web host. Measure the
        // visible public controls in the reserved edge strip directly instead.
        // Skip the entire web subtree, including its editors and form controls.
        while let view = pending.popLast() {
            guard view !== web, view !== session.glassControls, !view.isHidden, view.alpha > 0.01 else { continue }
            pending.append(contentsOf: view.subviews)
            guard view is UIControl else { continue }
            let frame = web.convert(view.bounds, from: view)
            let inStrip = railOnLeft ? frame.midX <= inset : frame.midX >= web.bounds.maxX-inset
            guard inStrip, frame.width > 0, frame.width <= 100, frame.height > 0, frame.height <= 100,
                  frame.intersects(web.bounds) else { continue }
            if view.accessibilityIdentifier == "kindred-bot-identity" { identity = frame }
            union = union.union(frame)
        }
        session.updateRailFrame(union.isNull ? identity : union, identity: identity)
    }

    override func safeAreaInsetsDidChange() {
        super.safeAreaInsetsDidChange()
        setNeedsLayout()
    }

    private func updateEnvironment() {
        var isDuoInner = false
        var usesNativeRail = false
        var railSide = "none"
        if #available(iOS 27.1, *) {
            isDuoInner = !(window?.reservedRegions(kind: .division, options: .includeInactive).isEmpty ?? true)
            hasDivision = hasDivision || isDuoInner
            usesNativeRail = isDuoInner || traitCollection.verticalBarEdge != .unspecified
            let rightToLeft = effectiveUserInterfaceLayoutDirection == .rightToLeft
            switch traitCollection.verticalBarEdge {
            case .leading: railSide = rightToLeft ? "right" : "left"
            case .trailing: railSide = rightToLeft ? "left" : "right"
            default: break
            }
        }
        railOnLeft = railSide == "left"
        guard let session else { return }
        let keyboardVisible = session.webView.frame.maxY < bounds.maxY - safeAreaInsets.bottom - 1
        var insets = session.webView.safeAreaInsets
        if #available(iOS 27.1, *), usesNativeRail {
            insets = session.webView.edgeInsets(for: .safeArea(cornerAdaptation: .horizontal))
        }
        let ordinaryBottom = session.webView.safeAreaInsets.bottom
        var composerBottom = ordinaryBottom
        if #available(iOS 27.1, *), usesNativeRail, session.composerExtent > 0 {
            composerBottom = nativeComposerBottom(web: session.webView, extent: session.composerExtent + 16, ordinary: ordinaryBottom)
        }
        let windowBounds = window?.bounds ?? bounds
        session.updateLayout(topInset: insets.top, bottomInset: keyboardVisible ? 0 : insets.bottom,
                             leftInset: insets.left, rightInset: insets.right, isDuo: hasDivision || usesNativeRail,
                             isDuoInner: isDuoInner, usesNativeRail: usesNativeRail, railSide: railSide,
                             composerBottomInset: keyboardVisible ? 0 : composerBottom, keyboardVisible: keyboardVisible, isSlab: traitCollection.userInterfaceIdiom == .phone && !isDuoInner,
                             viewportHeight: session.webView.bounds.height,
                             isPortrait: windowBounds.height >= windowBounds.width)
        if #available(iOS 27.1, *), usesNativeRail {
            let vertical = railSide != "none"
            let edge: UIRectEdge = railSide == "left" ? .left : railSide == "right" ? .right : .top
            let fittingInsets = session.webView.edgeInsets(for: .bar(onEdge: edge, extent: 52))
            let area = session.webView.bounds.inset(by: fittingInsets)
            let measured = vertical ? area.height : area.width
            let fallback = vertical ? session.webView.bounds.height - 160 : session.webView.bounds.width - 140
            let available = !area.isNull && measured.isFinite && measured >= 60 ? measured : fallback
            session.updateToolbarLayout(vertical: vertical, length: max(44, available - 16))
            updateDuoRail(session: session, vertical: vertical, insets: insets, area: area)
            updateLaunchGeometry(session: session, vertical: vertical, insets: insets, area: area,
                                 keyboardVisible: keyboardVisible, ordinaryBottom: ordinaryBottom)
        } else {
            duoRailController?.view.isHidden = true
            session.updateLaunchGeometry(nil)
        }
        session.refreshSystemTextSize()
        publishGeometry()
        session.restoreComputerKeyboard()
    }

    @available(iOS 27.1, *)
    private func updateDuoRail(session: WebSession, vertical: Bool, insets: UIEdgeInsets, area: CGRect) {
        guard session.presentation.hasChatInterface, session.loadState.failure == nil else {
            duoRailController?.view.isHidden = true; return
        }
        let controller: UIHostingController<AnyView>
        if let existing = duoRailController { controller = existing }
        else {
            controller = UIHostingController(rootView: AnyView(DuoRailButtons(session: session, manageAccounts: { [weak session] in session?.requestAccountsFromRail() })))
            // This host is already placed inside UIKit's fitted bar region.
            // Applying the parent window's safe area again shifts the visible
            // glass out of its measured frame and into the conversation.
            controller.safeAreaRegions = []
            controller.view.backgroundColor = .clear
            controller.view.isOpaque = false
            duoRailController = controller
        }
        var responder: UIResponder? = self
        while let current = responder, !(current is UIViewController) { responder = current.next }
        if let parent = responder as? UIViewController, controller.parent !== parent {
            controller.willMove(toParent: nil); controller.removeFromParent()
            parent.addChild(controller); controller.didMove(toParent: parent)
        }
        if controller.view.superview !== self { addSubview(controller.view) }
        controller.view.isHidden = false
        let web = session.webView
        // Unbounded along a vertical rail: the top-pinned content fills any
        // height it is offered, so measure the capsule's own length.
        let proposal = vertical ? CGSize(width: 52, height: CGFloat.greatestFiniteMagnitude)
                                : CGSize(width: session.presentation.toolbarLength, height: 52)
        let size = controller.sizeThatFits(in: proposal)
        if !vertical {
            let frame = DuoRailGeometry.horizontalFrame(in: web.bounds, bar: area, width: size.width,
                safeArea: web.safeAreaInsets)
            controller.view.frame = convert(frame, from: web)
            bringSubviewToFront(controller.view)
            return
        }
        let (origin, availableHeight) = verticalRailPlacement(web: web, insets: insets, area: area)
        let height = min(max(44, size.height), max(44, availableHeight))
        controller.view.frame = convert(CGRect(x: origin.x, y: origin.y, width: 52, height: height), from: web)
        bringSubviewToFront(controller.view)
    }

    /// Top-left corner of the vertical capsule in web-view space, and the height it may use.
    @available(iOS 27.1, *)
    private func verticalRailPlacement(web: UIView, insets: UIEdgeInsets, area: CGRect) -> (CGPoint, CGFloat) {
        let fitted = !area.isNull && [area.minX, area.minY, area.width, area.height].allSatisfy(\.isFinite)
            && area.width >= 52 && area.height >= 60 && web.bounds.insetBy(dx: -0.5, dy: -0.5).contains(area)
        let hardwareOcclusions = web.reservedRegions(kind: .occlusion).filter(\.isActive)
            .map { $0.frame.inset(by: $0.margins) }
        let centerX = DuoRailGeometry.centerX(in: web.bounds, bar: fitted ? area : .null,
            onLeft: railOnLeft, edgeInset: railOnLeft ? insets.left : insets.right, occlusions: hardwareOcclusions)
        let top = fitted ? area.minY + 8 : max(8, insets.top)
        let availableHeight = fitted ? area.height - 16 : web.bounds.maxY - top - 8
        return (CGPoint(x: centerX - 26, y: top), availableHeight)
    }

    /// Query the fixed bottom action row, excluding the growing editor.
    /// The whole-view safe area also
    /// contains the vertical bar and can leave unnecessary blank space.
    @available(iOS 27.1, *)
    private func nativeComposerBottom(web: UIView, extent rawExtent: CGFloat, ordinary: CGFloat) -> CGFloat {
        let extent = min(web.bounds.height, rawExtent)
        let rowInsets = web.edgeInsets(for: .bar(onEdge: UIRectEdge.bottom, extent: extent))
        let row = web.bounds.inset(by: rowInsets)
        if [rowInsets.top, rowInsets.left, rowInsets.bottom, rowInsets.right].allSatisfy({ $0.isFinite && $0 >= 0 }),
           !row.isNull, row.width > 0, row.height > 0,
           row.minY >= 0, row.maxY <= web.bounds.maxY + 0.5 {
            // A valid bar row can be displaced upward by system chrome.
            // This is a reduction-only optimization, never extra lift.
            return min(rowInsets.bottom, ordinary)
        }
        return ordinary
    }

    /// Mirrors the live vertical toolbar and the page's full-width Duo composer
    /// (10-pt side margins, 8 pt above its bottom inset) for the launch shell.
    @available(iOS 27.1, *)
    private func updateLaunchGeometry(session: WebSession, vertical: Bool, insets: UIEdgeInsets, area: CGRect,
                                      keyboardVisible: Bool, ordinaryBottom: CGFloat) {
        let web = session.webView
        guard vertical, !keyboardVisible, web.window != nil, web.bounds.width > 0, web.bounds.height > 0 else {
            session.updateLaunchGeometry(nil); return
        }
        let origin = verticalRailPlacement(web: web, insets: insets, area: area).0
        // Before the page reports its composer, use the shell composer's 56-pt height.
        let extent = (session.composerExtent > 0 ? session.composerExtent : 56) + 16
        let bottom = nativeComposerBottom(web: web, extent: extent, ordinary: ordinaryBottom)
        let rail = web.convert(origin, to: nil)
        let composer = web.convert(CGRect(x: 10, y: 0, width: web.bounds.width - 20, height: web.bounds.maxY - bottom - 8), to: nil)
        session.updateLaunchGeometry(LaunchShellGeometry(railOrigin: rail, composerBottom: composer.maxY,
                                                         composerMinX: composer.minX, composerMaxX: composer.maxX))
    }

    @objc private func keyboardDidHide() {
        session?.restoreComputerKeyboard(force: true)
    }

    override func didMoveToWindow() {
        super.didMoveToWindow()
        session?.computerHostAttachmentChanged()
        if window == nil {
            session?.detachVisibleHost()
            duoRailController?.willMove(toParent: nil)
            duoRailController?.removeFromParent()
        }
        setNeedsLayout()
    }

    deinit { NotificationCenter.default.removeObserver(self) }

    private func publishGeometry() {
        guard let window else { return }
        var regions: [[String: Any]] = []
        if #available(iOS 27.1, *), let webView = session?.webView {
            for (kind, name) in [(UIView.ReservedRegion.Kind.division, "division"), (.occlusion, "occlusion")] {
                for region in webView.reservedRegions(kind: kind, options: kind == .division ? .includeInactive : []) {
                    // Inactive folds can be zero-sized markers. Keep their
                    // presence for display classification without reserving space.
                    let rect = kind == .division || !region.isActive ? region.frame : region.frame.intersection(webView.bounds)
                    guard !rect.isNull, [rect.minX, rect.minY, rect.width, rect.height].allSatisfy(\.isFinite),
                          rect.width >= 0, rect.height >= 0 else { continue }
                    regions.append(["kind": name, "active": region.isActive, "x": rect.minX, "y": rect.minY,
                                    "width": rect.width, "height": rect.height])
                }
            }
        }
        var corners: [String: Double] = [:]
        if #available(iOS 26.0, *) {
            corners = ["topLeft": Double(effectiveRadius(corner: .topLeft)),
                       "topRight": Double(effectiveRadius(corner: .topRight)),
                       "bottomLeft": Double(effectiveRadius(corner: .bottomLeft)),
                       "bottomRight": Double(effectiveRadius(corner: .bottomRight))]
        }
        let contour = DisplayCornerContour.commands(in: session?.webView.convert(bounds, from: self) ?? bounds,
                                                     radii: corners)
        session?.updateGeometry(width: session?.webView.bounds.width ?? bounds.width,
            height: session?.webView.bounds.height ?? bounds.height,
            windowWidth: window.bounds.width, windowHeight: window.bounds.height,
            safeArea: session?.webView.safeAreaInsets ?? safeAreaInsets, reservedRegions: regions,
            displayCorners: corners, displayContour: contour)
    }
    override init(frame: CGRect) {
        super.init(frame: frame)
        backgroundColor = UIColor(named: "Canvas")
        keyboardLayoutGuide.usesBottomSafeArea = false
        observeTextSize()
        NotificationCenter.default.addObserver(self, selector: #selector(keyboardDidHide), name: UIResponder.keyboardDidHideNotification, object: nil)
    }

    required init?(coder: NSCoder) {
        super.init(coder: coder)
        backgroundColor = UIColor(named: "Canvas")
        keyboardLayoutGuide.usesBottomSafeArea = false
        observeTextSize()
        NotificationCenter.default.addObserver(self, selector: #selector(keyboardDidHide), name: UIResponder.keyboardDidHideNotification, object: nil)
    }

    private func observeTextSize() {
        if #available(iOS 26.0, *) {
            cornerConfiguration = .corners(radius: .containerConcentric(minimum: 0))
        }
        NotificationCenter.default.addObserver(self, selector: #selector(sceneDidActivate),
            name: UIScene.didActivateNotification, object: nil)
        if #available(iOS 27.1, *) {
            registerForTraitChanges(UITraitCollection.systemTraitsAffectingVerticalBarEdge + [UITraitLayoutDirection.self]) { (view: WebHostView, _: UITraitCollection) in
                view.setNeedsLayout()
            }
        }
        registerForTraitChanges([UITraitPreferredContentSizeCategory.self]) { (view: WebHostView, _: UITraitCollection) in
            view.session?.refreshSystemTextSize()
            view.setNeedsLayout()
        }
    }

    func attach(_ session: WebSession) {
        if self.session !== session {
            duoRailController?.willMove(toParent: nil)
            duoRailController?.view.removeFromSuperview()
            duoRailController?.removeFromParent()
            duoRailController = nil
        }
        self.session = session
        hasDivision = hasDivision || session.presentation.isDuo
        let webView = session.webView
        guard webView.superview !== self else { return }
        let restoreComposerFocus=session.glassControls.composer.editor.isFirstResponder
        subviews.forEach { $0.removeFromSuperview() }
        webView.removeFromSuperview()
        webView.translatesAutoresizingMaskIntoConstraints = false
        addSubview(webView)
        session.glassControls.removeFromSuperview()
        addSubview(session.glassControls)
        session.glassControls.frame = bounds
        if restoreComposerFocus { DispatchQueue.main.async { [weak session] in session?.glassControls.composer.editor.becomeFirstResponder() } }
        NSLayoutConstraint.activate([
            webView.leadingAnchor.constraint(equalTo: leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: trailingAnchor),
            webView.topAnchor.constraint(equalTo: topAnchor),
            // UIKit tracks the real keyboard edge, including focus/rotation
            // animations. WebKit no longer has to subtract its height in CSS.
            webView.bottomAnchor.constraint(equalTo: keyboardLayoutGuide.topAnchor),
        ])
        setNeedsLayout()
    }
}
