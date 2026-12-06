import Observation
import KindredCore
import SwiftUI
import UIKit
import WebKit

/// WebKit forwards its focused editor's accessory view to this public property.
/// Keep the system keyboard and editing tools, without the browser form toolbar.
@MainActor
final class KindredWebView: WKWebView {
    override var inputAccessoryView: UIView? { nil }
}

@MainActor
@Observable
final class WebPresentationState {
    var hasChatInterface = false
    var hasBotCenter = false
    var hasLoadedChats = false
    var canvas = UIColor(named: "Canvas") ?? .systemBackground
    var isDark: Bool?
    var isDuo = false
    var isDuoInner = false
    var usesNativeRail = false
    var toolbarIdentity = false
    var botDetailsAvailable = false
    var botAvatarShape = "round"
    var botAvatarColor = "#2475ff"
    var botSettingsAvailable = false
    var computerExpandAvailable = false
    var computerExpanded = false
    var listToggleAvailable = false
    var route = "chat-list"
    var chatTitle = ""
    var collaboration: NativeCollaborationStatus?
    var listVisible = false
    var artifactLibraryVisible = false
    var artifactControls: DuoArtifactControls?
    var toolbarVertical = false
    var reduceMotion = false
    var toolbarLength: CGFloat = 280
    var launchSnapshot: LaunchSnapshot?
}

@MainActor
protocol WebSessionHost: AnyObject {
    func webSession(_ session: WebSession, didReceive message: SessionMessage)
    func webSessionRequestedAccounts(_ session: WebSession)
    func webSession(_ session: WebSession, show message: String, isError: Bool)
    func webSession(_ session: WebSession, didDownload file: URL)
}

/// One account's web view: the server's own web UI, isolated in that account's
/// persistent data store, and allowed to show only that server's origin.
///
/// Session rotation, account opening and bounded navigation eligibility messages
/// are accepted only from the main frame of the exact origin. There is
/// no arbitrary file, HTTP or native-execution bridge. File delivery accepts only
/// authenticated deliverable IDs and opaque local receipts.
@MainActor
@Observable
final class WebLoadState { var failure: String? }

@MainActor
final class WebSession: NSObject {
    static let sessionHandler = "kindredSession"
    static let accountsHandler = "kindredAccounts"
    static let navigationHandler = "kindredNavigation"
    static let dictationHandler = "kindredDictation"
    static let voiceHandler = "kindredVoice"
    static let filesHandler = "kindredFiles"
    private let chatFiles: NativeChatFiles
    let loadState = WebLoadState()
    private var edgeBack: EdgeBackGesture?
    private var geometry: String?
    private var nativeNavigationBlocked = false
    let dictation = NativeDictation()
    let haptics = InteractionHaptics()
    private var dictationDocumentGeneration: UInt64 = 0
    private var dictationDocumentID: String?
    private var dictationChatID: String?
    private var dictationCommands = DictationCommandQueue()
    // Stop must also invalidate validation replies received before a player exists.
    private var voicePreviewRequestID: String?
    static var downloadsFolder: URL {
        FileManager.default.temporaryDirectory.appendingPathComponent("Downloads", isDirectory: true)
    }

    let accountID: UUID
    let origin: ServerOrigin
    let webView: WKWebView
    let presentation = WebPresentationState()
    private var environmentScheduled = false
    let glassControls = NativeGlassControls()
    private var conversationTarget: ConversationMenuTarget?
    private var contextMenuPreview: UITargetedPreview?
    private weak var nativeMenuAlert: UIAlertController?
    private var layoutTop: CGFloat = 0
    private var layoutBottom: CGFloat = 0
    private var layoutLeft: CGFloat = 0
    private var layoutRight: CGFloat = 0
    private var layoutIsSlab = false
    private var layoutHeight: CGFloat = 0
    private var layoutComposerBottom: CGFloat = 0
    private var layoutKeyboardVisible = false
    private(set) var layoutRailSide = "none"
    /// Side of the native vertical toolbar the live page will use ("left"/"right"), or "none"
    /// when the conversation keeps a horizontal top bar. Known before the page paints.
    var launchRailSide: String { presentation.usesNativeRail ? layoutRailSide : "none" }
    /// Window-space positions of the live vertical toolbar and composer, measured by the
    /// web host before the page paints, so the launch shell draws them in the same places.
    private(set) var launchGeometry: LaunchShellGeometry?
    func updateLaunchGeometry(_ geometry: LaunchShellGeometry?) {
        if launchGeometry != geometry { launchGeometry = geometry }
    }
    private var railLayoutGeneration: UInt64 = 0
    private(set) var railRevision = 0
    private var lastRailFrame: CGRect?
    private var lastIdentityFrame: CGRect?
    private var identityWindowFrame: CGRect?
    private(set) var composerExtent: CGFloat = 0
    private var layoutIsPortrait = true
    private var computerInputWanted = false
    private var computerFocusPending = false
    private var profileID: String?
    private var latestToken: String?
    private var systemTextScale: Double
    private let policy: NavigationPolicy
    private weak var host: WebSessionHost?
    private var downloadDestinations: [ObjectIdentifier: URL] = [:]

    init(account: Account, token: String?, host: WebSessionHost) {
        chatFiles = NativeChatFiles(account: account.id)
        accountID = account.id
        profileID = account.profileID
        latestToken = token
        systemTextScale = SystemTextSize.currentScale
        origin = account.origin
        policy = NavigationPolicy(origin: account.origin)
        self.host = host

        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = WKWebsiteDataStore(forIdentifier: account.id)
        configuration.allowsInlineMediaPlayback = true
        configuration.dataDetectorTypes = []
        configuration.preferences.javaScriptCanOpenWindowsAutomatically = false
        configuration.preferences.isFraudulentWebsiteWarningEnabled = true
        configuration.defaultWebpagePreferences.preferredContentMode = .mobile
        configuration.ignoresViewportScaleLimits = false
        let version = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "0"
        configuration.applicationNameForUserAgent = "KindredMobile/" + version
        webView = KindredWebView(frame: .zero, configuration: configuration)
        super.init()
        glassControls.activate = { [weak self] id, document in
            guard let self, !self.nativeNavigationBlocked, self.origin.matches(self.webView.url),
                  self.glassControls.document == document else { return }
            self.webView.callAsyncJavaScript("window.__kindredGlassControls?.perform(id, document)",
                arguments: ["id": id, "document": document], in: nil, in: .page) { _ in }
        }
        glassControls.activateCollaboration = { [weak self] key, document in
            guard let self, self.glassControls.document == document else { return }
            self.interruptCollaboration(key: key)
        }
        glassControls.activateVoice = { [weak self] action, key, document in
            guard let self, !self.nativeNavigationBlocked, self.origin.matches(self.webView.url),
                  self.glassControls.document == document else { return }
            self.webView.callAsyncJavaScript("window.__kindredGlassControls?.performVoice(action, key, document)",
                arguments: ["action": action, "key": key, "document": document], in: nil, in: .page) { _ in }
        }
        glassControls.composer.command = { [weak self] command in
            guard let self, self.origin.matches(self.webView.url),
                  !self.nativeNavigationBlocked || (command["action"] as? String == "focus" && command["focused"] as? Bool == false),
                  command["document"] as? String == self.glassControls.document else { return }
            self.webView.callAsyncJavaScript("return window.__kindredNativeComposer?.perform(command)",
                arguments:["command":command],in:nil,in:.page) { _ in }
        }
        presentation.launchSnapshot = LaunchSnapshot.load(accountID: account.id)
        // Match a saved explicit appearance before the first web frame arrives.
        if let saved = CachedWebAppearance.load(accountID: account.id), !saved.followsSystem {
            presentation.canvas = saved.color
            presentation.isDark = saved.isDark
        }

        let controller = webView.configuration.userContentController
        let proxy = ScriptMessageProxy(session: self)
        controller.add(proxy, contentWorld: .page, name: WebSession.sessionHandler)
        controller.add(proxy, contentWorld: .page, name: WebSession.accountsHandler)
        controller.add(proxy, contentWorld: .page, name: WebSession.navigationHandler)
        controller.add(proxy, contentWorld: .page, name: WebSession.dictationHandler)
        controller.add(proxy, contentWorld: .page, name: WebSession.voiceHandler)
        controller.add(proxy, contentWorld: .page, name: WebSession.filesHandler)
        dictation.emit = { [weak self] payload in self?.emitDictation(payload) }
        dictation.feedback = { [weak self] feedback in self?.haptics.play(feedback) }
        dictation.availabilityChanged = { [weak self] in self?.publishDictationCapability() }
        edgeBack = EdgeBackGesture(session: self)
        installBootstrap(token: token)
        NotificationCenter.default.addObserver(self, selector: #selector(refreshSystemTextSize),
            name: UIContentSizeCategory.didChangeNotification, object: nil)
        let interaction = UIContextMenuInteraction(delegate: self)
        webView.addInteraction(interaction)
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.allowsBackForwardNavigationGestures = false
        webView.allowsLinkPreview = false
        webView.isOpaque = false
        webView.overrideUserInterfaceStyle = presentation.isDark.map { $0 ? .dark : .light } ?? .unspecified
        webView.backgroundColor = presentation.canvas
        webView.underPageBackgroundColor = presentation.canvas
        // The page handles hardware padding and WebKit's visible viewport.
        // Letting the scroll view add safe-area insets would count them twice.
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        // Only the page's nested reading/editor surfaces scroll. A second
        // elastic viewport would move the page beneath the fixed native rail.
        webView.scrollView.bounces = false
        webView.scrollView.keyboardDismissMode = .interactive
        #if DEBUG
        webView.isInspectable = true
        #endif
        webView.load(URLRequest(url: origin.rootURL))
    }

    func sceneActivityChanged(active: Bool) {
        if active {
            refreshSystemTextSize()
            restoreComputerKeyboard(force: true)
        } else { edgeBack?.cancel(); cancelSidebarResize() }
    }

    enum DuoAction: String {
        case back, computer, botSettings, chats, chatHome, settings, artifacts, marketplace, search, newChat, newBot, newConversation, expandComputer, botDetails
    }

    func requestAccountsFromRail() {
        guard presentation.usesNativeRail, presentation.hasChatInterface, !nativeNavigationBlocked,
              loadState.failure == nil else { return }
        host?.webSessionRequestedAccounts(self)
    }

    func performArtifactControl(_ action:String,snapshot:DuoArtifactControls,filter:String?=nil,value:String?=nil) {
        guard presentation.usesNativeRail,presentation.hasChatInterface,!nativeNavigationBlocked,loadState.failure == nil,
              ["artifacts","artifact"].contains(presentation.route),origin.matches(webView.url),
              let current=presentation.artifactControls,current.root==snapshot.root else{return}
        var command:[String:Any]=["root":snapshot.root,"owner":snapshot.owner ?? "","action":action]
        if action=="filter" {
            guard let filter,let value,presentation.artifactLibraryVisible,
                  let control=current.filters.first(where:{$0.id==filter}),
                  control.options.contains(where:{$0.value==value&&$0.enabled}) else{return}
            command["filter"]=filter;command["value"]=value
        } else {
            guard current.owner==snapshot.owner,snapshot.owner != nil else{return}
            if action=="zoom" {
                guard current.zoom != nil, let value, current.zoomOptions.contains(where: { $0.id == value && $0.enabled }) else { return }
                command["value"] = value
            }
            else {guard current.actions.contains(where:{$0.id==action&&$0.enabled}) else{return}}
        }
        webView.callAsyncJavaScript("return window.__kindredDuoArtifacts?.perform(command)",arguments:["command":command],in:nil,in:.page){_ in}
    }

    func performDuoAction(_ action: DuoAction) {
        guard presentation.usesNativeRail, presentation.hasChatInterface, !nativeNavigationBlocked,
              origin.matches(webView.url), loadState.failure == nil else { return }
        edgeBack?.cancel()
        webView.callAsyncJavaScript("""
        if (window.top !== window.self || location.origin !== expectedOrigin) return;
        window.__kindredNativeSidebar?.cancel();
        window.__kindredDuoActions?.perform(action);
        """, arguments: ["expectedOrigin": origin.serialized, "action": action.rawValue], in: nil, in: .page) { _ in }
    }

    func interruptCollaboration(key: String) {
        guard presentation.hasChatInterface, !nativeNavigationBlocked, origin.matches(webView.url),
              loadState.failure == nil else { return }
        webView.callAsyncJavaScript("return window.__kindredCollaboration?.interrupt(key)",
            arguments: ["key": key], in: nil, in: .page) { _ in }
    }

    func detachVisibleHost() {
        edgeBack?.cancel()
        cancelSidebarResize()
        invalidateDictationContext(reason: "account-changed", preserveVerifiedChat: true)
    }

    func setNativeNavigationBlocked(_ blocked: Bool) {
        if blocked && !nativeNavigationBlocked { cancelSidebarResize() }
        nativeNavigationBlocked = blocked
        if blocked { glassControls.composer.blur() }
        if blocked { edgeBack?.cancel(); invalidateDictationContext(reason: "context-changed", preserveVerifiedChat: true) }
    }

    private func cancelSidebarResize() {
        guard origin.matches(webView.url) else { return }
        webView.callAsyncJavaScript("""
        if (window.top !== window.self || location.origin !== expectedOrigin) return;
        window.__kindredNativeSidebar?.cancel();
        """, arguments: ["expectedOrigin": origin.serialized], in: nil, in: .page) { _ in }
    }

    /// Replaces the document-start script so the next load (reload, crash
    /// recovery, notification route) starts from the latest persisted token.
    func updateToken(_ token: String?) {
        if token != latestToken { invalidateDictationContext(reason: "account-changed") }
        latestToken = token
        installBootstrap(token: token)
    }

    func updateProfile(_ profile: String) {
        if profile != profileID { invalidateDictationContext(reason: "account-changed") }
        profileID = profile
        installBootstrap(token: latestToken)
    }

    private func installBootstrap(token: String?) {
        let controller = webView.configuration.userContentController
        controller.removeAllUserScripts()
        let version = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "—"
        let build = Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion") as? String ?? "—"
        let revision = Bundle.main.object(forInfoDictionaryKey: "KindredSourceRevision") as? String ?? ""
        let versionLabel = "iOS " + version + " (" + build + ")" + (revision.isEmpty ? "" : " · " + String(revision.prefix(8)))
        let hasPushSigning = APNsEnvironment(configurationValue: Bundle.main.object(forInfoDictionaryKey: "KindredAPNsEnvironment") as? String) != nil
        let hasNativeGlass: Bool
        if #available(iOS 26.0, *) { hasNativeGlass = true } else { hasNativeGlass = false }
        let source = WebBootstrap.documentStartScript(origin: origin, token: token, profileID: profileID) + """
        ;(() => {
          if (window.top !== window.self || location.origin !== \(WebBootstrap.javaScriptString(origin.serialized))) return;
          window.__KINDRED_IOS_APP_VERSION = \(WebBootstrap.javaScriptString(versionLabel));
          window.__KINDRED_IOS_PUSH_AVAILABLE = \(hasPushSigning ? "true" : "false");
          window.__KINDRED_NATIVE_GLASS = \(hasNativeGlass ? "true" : "false");
          window.__KINDRED_IOS_DUO_ARTIFACT_CONTROLS = 1;
          const appearance = \(WebBootstrap.javaScriptString(presentation.isDark.map { $0 ? "dark" : "light" } ?? "system"));
          if (appearance !== 'system') document.documentElement.dataset.theme = appearance;
        })();
        """
        let collaboration = Bundle.main.url(forResource: "NativeCollaboration", withExtension: "js")
            .flatMap { try? String(contentsOf: $0, encoding: .utf8) } ?? ""
        let textSize = WebTextSize.script(origin: origin, scale: systemTextScale)
        controller.addUserScript(WKUserScript(source: source + "\n" + textSize + "\n" + WebDictation.bootstrap(origin: origin) + "\nif(window.__KINDRED_IOS_DICTATION)window.__KINDRED_IOS_VOICE={protocolVersion:1,previewPlayback:true,previewStreaming:true,documentID:window.__KINDRED_IOS_DICTATION.documentID};if(window.__KINDRED_IOS_DICTATION)window.__KINDRED_IOS_FILES={protocolVersion:1,documentID:window.__KINDRED_IOS_DICTATION.documentID};", injectionTime: .atDocumentStart, forMainFrameOnly: true, in: .page))
        controller.addUserScript(WKUserScript(source: "if(window.top===window.self && location.origin === \(WebBootstrap.javaScriptString(origin.serialized))) {\n" + collaboration + "\n}", injectionTime: .atDocumentStart, forMainFrameOnly: true, in: .page))
        // Bundle the presentation layer so an older server still fits an iPhone.
        // The same exact-origin check as the session bootstrap scopes this script.
        if let cssURL = Bundle.main.url(forResource: "MobileLayout", withExtension: "css"),
           let jsURL = Bundle.main.url(forResource: "MobileLayout", withExtension: "js"),
           let css = try? String(contentsOf: cssURL, encoding: .utf8),
           let js = try? String(contentsOf: jsURL, encoding: .utf8) {
            let messageGestures = Bundle.main.url(forResource: "mobile-messages", withExtension: "js")
                .flatMap { try? String(contentsOf: $0, encoding: .utf8) } ?? ""
            let composer = Bundle.main.url(forResource: "NativeComposer", withExtension: "js").flatMap { try? String(contentsOf: $0, encoding: .utf8) } ?? ""
            let layout = """
            (function () {
              if (window.top !== window.self || window.location.origin !== \(WebBootstrap.javaScriptString(origin.serialized))) return;
              const style = document.createElement('style');
              style.textContent = \(WebBootstrap.javaScriptString(css));
              document.head.append(style);
              \(messageGestures)
              \(composer)
              \(js)
            })();
            """
            controller.addUserScript(WKUserScript(source: layout, injectionTime: .atDocumentEnd, forMainFrameOnly: true, in: .page))
        }
    }

    /// Presentation values only, delivered to the trusted main frame. The host
    /// extends behind system chrome while WebKit avoids the keyboard.
    func updateLayout(topInset: CGFloat, bottomInset: CGFloat, leftInset: CGFloat = 0, rightInset: CGFloat = 0,
                      isDuo: Bool = false, isDuoInner: Bool = false, usesNativeRail: Bool = false, railSide: String = "none", composerBottomInset: CGFloat? = nil, keyboardVisible: Bool = false, isSlab: Bool, viewportHeight: CGFloat = 0, isPortrait: Bool = true) {
        let composerBottom = composerBottomInset ?? bottomInset
        let side = ["left", "right", "none"].contains(railSide) ? railSide : "none"
        guard layoutRailSide != side || layoutKeyboardVisible != keyboardVisible || layoutComposerBottom != composerBottom || layoutTop != topInset || layoutBottom != bottomInset || layoutLeft != leftInset || layoutRight != rightInset || presentation.isDuo != isDuo || presentation.isDuoInner != isDuoInner || presentation.usesNativeRail != usesNativeRail || layoutIsSlab != isSlab || layoutHeight != viewportHeight || layoutIsPortrait != isPortrait else { return }
        layoutRailSide = side
        layoutComposerBottom = composerBottom
        layoutKeyboardVisible = keyboardVisible
        layoutTop = topInset
        layoutBottom = bottomInset
        layoutLeft = leftInset
        layoutRight = rightInset
        presentation.isDuo = isDuo
        presentation.isDuoInner = isDuoInner
        presentation.usesNativeRail = usesNativeRail
        let toolbarIdentity = usesNativeRail && (!isDuoInner || side == "none")
        if presentation.toolbarIdentity != toolbarIdentity { identityWindowFrame = nil }
        presentation.toolbarIdentity = toolbarIdentity
        layoutIsSlab = isSlab
        layoutHeight = viewportHeight
        layoutIsPortrait = isPortrait
        computerHostAttachmentChanged()
        publishLayout()
        if usesNativeRail { refreshRailLayout() }
    }

    func updateToolbarLayout(vertical: Bool, length: CGFloat) {
        guard length.isFinite else { return }
        let bounded = max(44, min(2048, length.rounded(.down)))
        if presentation.toolbarVertical != vertical { presentation.toolbarVertical = vertical }
        if abs(presentation.toolbarLength - bounded) > 1 { presentation.toolbarLength = bounded }
    }

    private func refreshRailLayout() {
        railLayoutGeneration &+= 1
        let generation = railLayoutGeneration
        // UIKit removes outgoing toolbar items after the SwiftUI transaction.
        // Refresh through that bounded handoff so an intermediate tall menu
        // cannot keep reserving empty space after the phone folds closed.
        for delay in [0.0, 0.32, 0.7] {
            DispatchQueue.main.asyncAfter(deadline: .now() + delay) { [weak self] in
                guard let self, self.railLayoutGeneration == generation,
                      self.presentation.usesNativeRail else { return }
                self.webView.superview?.setNeedsLayout()
            }
        }
    }

    private func publishLayout() {
        guard !environmentScheduled else { return }
        environmentScheduled = true
        // Native safe areas, keyboard bounds and reserved regions can change
        // within the same UIKit layout pass. Publish one complete environment
        // before WebKit animates the retained page to its new pose.
        DispatchQueue.main.async { [weak self] in
            guard let self else { return }
            self.environmentScheduled = false
            self.flushEnvironment()
        }
    }

    private func flushEnvironment() {
        guard origin.matches(webView.url) else { return }
        let script = """
        if (window.top !== window.self || location.origin !== expectedOrigin) return;
        window.__KINDRED_IOS_LAYOUT = {topInset, bottomInset, leftInset, rightInset, isDuo, isDuoInner, usesNativeRail, railSide, composerBottomInset, keyboardVisible, isSlab, viewportHeight, isPortrait};
        const geometryChanged = nativeGeometry && window.__kindredPublishedGeometry !== nativeGeometry;
        if (geometryChanged) {
            window.__KINDRED_NATIVE_GEOMETRY = JSON.parse(nativeGeometry);
            window.__kindredPublishedGeometry = nativeGeometry;
        }
        window.dispatchEvent(new CustomEvent('kindred-ios-layout', {detail: window.__KINDRED_IOS_LAYOUT}));
        if (geometryChanged) window.dispatchEvent(new CustomEvent('kindred-native-geometry', {detail: window.__KINDRED_NATIVE_GEOMETRY}));
        """
        webView.callAsyncJavaScript(script, arguments: ["expectedOrigin": origin.serialized,
            "topInset": Double(layoutTop), "bottomInset": Double(layoutBottom), "isSlab": layoutIsSlab,
            "leftInset": Double(layoutLeft), "rightInset": Double(layoutRight), "isDuo": presentation.isDuo,
            "isDuoInner": presentation.isDuoInner, "usesNativeRail": presentation.usesNativeRail, "railSide": layoutRailSide,
            "composerBottomInset": Double(layoutComposerBottom), "keyboardVisible": layoutKeyboardVisible,
            "viewportHeight": Double(layoutHeight), "isPortrait": layoutIsPortrait,
            "nativeGeometry": geometry ?? ""], in: nil, in: .page) { _ in }
    }

    var toolbarIdentityFrame: CGRect? {
        guard presentation.toolbarIdentity, let frame = identityWindowFrame else { return nil }
        let local = webView.convert(frame, from: nil)
        return webView.bounds.insetBy(dx: -1, dy: -1).contains(local) ? local : nil
    }

    func updateToolbarIdentityFrame(inWindow frame: CGRect) {
        guard presentation.toolbarIdentity,
              [frame.minX,frame.minY,frame.width,frame.height].allSatisfy({ $0.isFinite }),
              frame.width > 0, frame.width <= 100, frame.height > 0, frame.height <= 100 else { return }
        let changed = identityWindowFrame != frame
        identityWindowFrame = frame
        if let local = toolbarIdentityFrame { updateRailFrame(lastRailFrame ?? local, identity: local) }
        if changed { webView.superview?.setNeedsLayout() }
    }

    // Public native layout measurements projected into this retained web view.
    func updateRailFrame(_ frame: CGRect?, identity: CGRect? = nil) {
        guard origin.matches(webView.url) else { return }
        let next = frame
        guard next != lastRailFrame || identity != lastIdentityFrame else { return }
        lastRailFrame = next; lastIdentityFrame = identity
        railRevision += 1
        func rect(_ value: CGRect) -> [String: Double] { ["x": Double(value.minX), "y": Double(value.minY), "width": Double(value.width), "height": Double(value.height)] }
        let value: Any = next.map { frame -> Any in
            var result = rect(frame).mapValues { $0 as Any }
            result["identity"] = identity.map { rect($0) as Any } ?? NSNull()
            return result
        } ?? NSNull()
        webView.callAsyncJavaScript("""
        if (window.top !== window.self || location.origin !== expectedOrigin) return;
        window.__KINDRED_IOS_TOOLBAR = frame;
        window.dispatchEvent(new Event('kindred-ios-toolbar'));
        """, arguments: ["expectedOrigin": origin.serialized, "frame": value], in: nil, in: .page) { _ in }
    }

    func computerHostAttachmentChanged() {
        ComputerOrientation.shared.update(webView: webView, active: computerInputWanted && webView.window != nil,
                                          isSlab: layoutIsSlab, isDuo: presentation.isDuo)
    }

    func restoreComputerKeyboard(force: Bool = false) {
        guard computerInputWanted, (presentation.isDuo || !layoutIsSlab || layoutIsPortrait), webView.window != nil,
              !nativeNavigationBlocked, webView.window?.windowScene?.activationState == .foregroundActive,
              origin.matches(webView.url), !computerFocusPending else { return }
        computerFocusPending = true
        webView.evaluateJavaScript("window.__kindredComputerInput?.focus(\(force ? "true" : "false"))") { [weak self] _, _ in
            self?.computerFocusPending = false
        }
    }

    private func setComputerInput(_ enabled: Bool) {
        computerInputWanted = enabled
        webView.scrollView.keyboardDismissMode = enabled ? .none : .interactive
        computerHostAttachmentChanged()
        if enabled { restoreComputerKeyboard() }
    }

    /// Update an already open page without a reload, and the bootstrap for its
    /// next document. This also catches a cached account becoming visible.
    @objc func refreshSystemTextSize() {
        let scale = webView.window == nil ? SystemTextSize.currentScale : SystemTextSize.scale(for: webView.traitCollection.preferredContentSizeCategory)
        guard scale != systemTextScale else { return }
        systemTextScale = scale
        installBootstrap(token: latestToken)
        applySystemTextSize()
    }

    private func applySystemTextSize() {
        guard origin.matches(webView.url) else { return }
        let script = WebTextSize.script(origin: origin, scale: systemTextScale)
        // The JavaScript guard checks the origin again at execution time; a
        // navigation between this call and execution cannot cross the boundary.
        webView.callAsyncJavaScript(script, arguments: [:], in: nil, in: .page) { _ in }
    }

    func open(_ url: URL) {
        guard origin.matches(url) else { return }
        edgeBack?.setNavigation(nil)
        loadState.failure = nil
        webView.load(URLRequest(url: url))
    }

    func reload() {
        edgeBack?.setNavigation(nil)
        let recovering = loadState.failure != nil
        loadState.failure = nil
        // Retry a failed deep link at the workspace root. Reloading the same
        // missing page would leave recovery stuck on that route again.
        if recovering || !origin.matches(webView.url) {
            webView.load(URLRequest(url: origin.rootURL))
        } else {
            webView.reload()
        }
    }

    /// Reads the page's current session token from an isolated content world,
    /// in the main frame, after checking the page is still on this origin.
    func readSessionToken() async -> String? {
        guard origin.matches(webView.url) else { return nil }
        return await withCheckedContinuation { (continuation: CheckedContinuation<String?, Never>) in
            webView.callAsyncJavaScript(WebBootstrap.readSessionScript, arguments: [:], in: nil, in: .defaultClient) { [origin] result in
                switch result {
                case .success(let value):
                    continuation.resume(returning: WebBootstrap.sessionToken(fromReadResult: value, origin: origin))
                case .failure:
                    continuation.resume(returning: nil)
                }
            }
        }
    }

    func tearDown() {
        glassControls.reset()
        glassControls.removeFromSuperview()
        NativeVoiceCall.shared.end(owner: accountID)
        dictationDocumentGeneration &+= 1
        dictationCommands.invalidate()
        dictation.tearDown()
        presentation.hasChatInterface = false
        edgeBack?.detach()
        NotificationCenter.default.removeObserver(self)
        setComputerInput(false)
        webView.stopLoading()
        let controller = webView.configuration.userContentController
        controller.removeAllScriptMessageHandlers()
        controller.removeAllUserScripts()
        webView.navigationDelegate = nil
        webView.uiDelegate = nil
        webView.removeFromSuperview()
    }

    var canBeginEdgeBack: Bool {
        guard !nativeNavigationBlocked, webView.window != nil, !webView.isLoading, loadState.failure == nil,
              origin.matches(webView.url),
              webView.window?.rootViewController?.presentedViewController == nil else { return false }
        return true
    }

    func updateGeometry(width: CGFloat, height: CGFloat, windowWidth: CGFloat,
                        windowHeight: CGFloat, safeArea: UIEdgeInsets, reservedRegions: [[String: Any]] = [],
                        displayCorners: [String: Double] = [:], displayContour: [[Double]] = []) {
        let values = [width, height, windowWidth, windowHeight]
        guard values.allSatisfy({ $0.isFinite && $0 > 0 }) else { return }
        let insets = [safeArea.top, safeArea.right, safeArea.bottom, safeArea.left]
        guard insets.allSatisfy({ $0.isFinite && $0 >= 0 }) else { return }
        let payload: [String: Any] = ["width": Double(width), "height": Double(height),
            "windowWidth": Double(windowWidth), "windowHeight": Double(windowHeight),
            "safeArea": ["top": Double(safeArea.top), "right": Double(safeArea.right),
                         "bottom": Double(safeArea.bottom), "left": Double(safeArea.left)],
            "reservedRegions": reservedRegions, "displayCorners": displayCorners, "displayContour": displayContour]
        guard let data = try? JSONSerialization.data(withJSONObject: payload, options: [.sortedKeys]),
              let next = String(data: data, encoding: .utf8), next != geometry else { return }
        edgeBack?.cancel()
        geometry = next
        applyGeometry()
    }

    private func applyGeometry() {
        publishLayout()
    }

    // MARK: Bridge

    fileprivate func receive(_ message: WKScriptMessage) {
        guard message.webView === webView,
              message.frameInfo.isMainFrame,
              isTrusted(message.frameInfo.securityOrigin),
              origin.matches(webView.url) else { return }
        switch message.name {
        case WebSession.sessionHandler:
            if let parsed = SessionMessage(body: message.body) {
                switch parsed {
                case .signedOut: invalidateDictationContext(reason: "account-changed")
                case .session(let token, let profile):
                    if token != latestToken || (profile != nil && profile != profileID) {
                        invalidateDictationContext(reason: "account-changed")
                    }
                }
                host?.webSession(self, didReceive: parsed)
            }
        case WebSession.filesHandler:
            if let body = message.body as? [String: Any] { receiveFile(body) }
        case WebSession.voiceHandler:
            if let body = message.body as? [String: Any] { receiveVoice(body) }
        case WebSession.dictationHandler:
            if let command = DictationCommand(body: message.body) { receiveDictation(command) }
        case WebSession.navigationHandler:
            edgeBack?.setNavigation(WebNavigation(body: message.body))
        case WebSession.accountsHandler:
            if let body = message.body as? [String: Any], body["action"] as? String == "haptic-selection" {
                guard !nativeNavigationBlocked, loadState.failure == nil, webView.window != nil,
                      let document = body["document"] as? String, UUID(uuidString: document) != nil,
                      let key = body["key"] as? String, key.count <= 200,
                      key.hasPrefix("bots:") || key.hasPrefix("chats:") else { return }
                webView.callAsyncJavaScript("return window.__kindredHaptics?.acceptsSelection(document, key) === true",
                    arguments: ["document": document, "key": key], in: nil, in: .page) { [weak self] result in
                        guard let self, !self.nativeNavigationBlocked, self.origin.matches(self.webView.url),
                              case .success(let accepted) = result, accepted as? Bool == true else { return }
                        self.haptics.play(.selection)
                    }
                return
            }
            if let body=message.body as? [String:Any],body["action"] as? String == "native-composer-focus",
               let document=body["document"] as? String,document==glassControls.document,
               let context=body["context"] as? String,context==glassControls.composer.model?.context,
               !nativeNavigationBlocked,origin.matches(webView.url) {
                if body["focused"] as? Bool == true { glassControls.composer.focus(document:document,context:context) }
                else { glassControls.composer.blur() }
                return
            }
            if let body = message.body as? [String: Any], body["action"] as? String == "voice-meter" {
                glassControls.updateVoiceMeter(body)
                return
            }
            if let body = message.body as? [String: Any], body["action"] as? String == "glass-controls",
               let sequence = body["sequence"] as? Int, sequence > 0,
               let ids = glassControls.update(body, in: webView), let document = glassControls.document {
                webView.callAsyncJavaScript("return window.__kindredGlassControls?.setActive(document, ids, sequence)",
                    arguments: ["document": document, "ids": ids, "sequence": sequence], in: nil, in: .page) { [weak self] result in
                        if case .success(let accepted) = result, accepted as? Bool == true {
                            self?.glassControls.reveal(document: document)
                        }
                    }
                return
            }
            if let body = message.body as? [String: Any], body["action"] as? String == "duo-navigation",
               let route = body["route"] as? String,
               ["chat-list", "bot-chat", "computer", "details", "artifacts", "artifact", "marketplace"].contains(route),
               let title = body["title"] as? String, title.count <= 160, let listVisible = body["listVisible"] as? Bool {
                let artifactControls:DuoArtifactControls?
                if let row=body["artifactControls"] as? [String:Any] {
                    guard let parsed=DuoArtifactControls(row) else{return};artifactControls=parsed
                } else if body["artifactControls"] == nil || body["artifactControls"] is NSNull {artifactControls=nil}
                else {return}
                // Keep conditional toolbar items in the same native transaction
                // so the glass bar and its controls change together.
                let animate = presentation.hasLoadedChats && presentation.usesNativeRail &&
                    !UIAccessibility.isReduceMotionEnabled && (body["reduceMotion"] as? Bool != true)
                withAnimation(animate ? .smooth(duration: 0.28) : nil) {
                    presentation.reduceMotion = body["reduceMotion"] as? Bool == true
                    presentation.route = route
                    presentation.chatTitle = title
                    presentation.collaboration = route == "bot-chat" ? (body["collaboration"] as? [String: Any]).flatMap(NativeCollaborationStatus.init) : nil
                    presentation.listVisible = listVisible
                    presentation.artifactLibraryVisible = body["artifactLibraryVisible"] as? Bool == true && ["artifacts", "artifact"].contains(route)
                    presentation.artifactControls = artifactControls
                    presentation.botSettingsAvailable = body["botSettingsAvailable"] as? Bool == true
                    presentation.botDetailsAvailable = body["botDetailsAvailable"] as? Bool == true
                    if let shape = body["botAvatarShape"] as? String,
                       BotToolbarAvatar.supports(shape: shape) {
                        presentation.botAvatarShape = shape
                    }
                    if let color = body["botAvatarColor"] as? String,
                       color.range(of: "^#[0-9a-fA-F]{6}$", options: .regularExpression) != nil {
                        presentation.botAvatarColor = color
                    }
                    presentation.hasBotCenter = body["botCenterAvailable"] as? Bool == true
                    presentation.computerExpandAvailable = body["computerExpandAvailable"] as? Bool == true
                    presentation.computerExpanded = body["computerExpanded"] as? Bool == true
                    presentation.listToggleAvailable = body["listToggleAvailable"] as? Bool == true
                }
                if let artifactControls {
                    webView.callAsyncJavaScript("window.__kindredDuoArtifacts?.ack(key)",arguments:["key":artifactControls.root],in:nil,in:.page){_ in}
                }
                refreshRailLayout()
                return
            }
            if let body = message.body as? [String: Any], body["action"] as? String == "composer-extent",
               let height = body["height"] as? Double, height.isFinite, height > 0,
               height <= min(1000, Double(webView.bounds.height)), abs(composerExtent - height) > 0.5 {
                composerExtent = height
                webView.superview?.setNeedsLayout()
                return
            }
            if let body = message.body as? [String: Any], body["action"] as? String == "computer-input",
               let enabled = body["enabled"] as? Bool {
                setComputerInput(enabled)
                return
            }
            if let body = message.body as? [String: Any], body["action"] as? String == "computer-keyboard" {
                restoreComputerKeyboard(force: true)
                return
            }
            if let body = message.body as? [String: Any], body["action"] as? String == "notification-settings" {
                if APNsEnvironment(configurationValue: Bundle.main.object(forInfoDictionaryKey: "KindredAPNsEnvironment") as? String) == nil {
                    host?.webSession(self, show: "Background notifications require Apple Developer Program push signing. This free Personal Team build cannot receive them.", isError: false)
                } else { host?.webSessionRequestedAccounts(self) }
                return
            }
            if let body = message.body as? [String: Any], body["action"] as? String == "native-menu" {
                if let menu = NativeActionMenu(body: body) { presentNativeMenu(menu) }
                return
            }
            if let body = message.body as? [String: Any], body["action"] as? String == "conversation-target" {
                conversationTarget = ConversationMenuTarget(body: body)
                return
            }
            if let body = message.body as? [String: Any], body["action"] as? String == "message-target" {
                conversationTarget = ConversationMenuTarget(body: body, kind: .message)
                return
            }
            if let body = message.body as? [String: Any], body["action"] as? String == "artifact-target" {
                conversationTarget = ConversationMenuTarget(body: body, kind: .artifact)
                return
            }
            if let body = message.body as? [String: Any], body["action"] as? String == "message-target-clear" {
                if conversationTarget?.kind == .message { conversationTarget = nil }
                return
            }
            if let body = message.body as? [String: Any], body["action"] as? String == "conversation-target-clear" {
                conversationTarget = nil
                return
            }
            if let body = message.body as? [String: Any], body["action"] as? String == "launch-snapshot" {
                guard let title = body["title"] as? String, title.count <= 160,
                      let color = body["color"] as? String, color.isEmpty || color.range(of: "^#[0-9a-fA-F]{6}$", options: .regularExpression) != nil,
                      let shape = body["shape"] as? String, shape.count <= 32 else { return }
                LaunchSnapshot(title: title, color: color, shape: BotToolbarAvatar.supports(shape: shape) ? shape : "round").save(accountID: accountID)
                return
            }
            if let body = message.body as? [String: Any], body["action"] as? String == "launch-ready" {
                guard loadState.failure == nil else { return }
                presentation.hasLoadedChats = true
                return
            }
            if let body = message.body as? [String: Any], body["action"] as? String == "startup-failed" {
                presentation.hasChatInterface = false
                presentation.hasLoadedChats = false
                edgeBack?.setNavigation(nil)
                loadState.failure = "Your server didn’t finish loading. Check its connection and try again."
                return
            }
            if let body = message.body as? [String: Any], body["action"] as? String == "interface-ready" {
                // The document can report an earlier startup failure before
                // its remaining presentation script finishes installing.
                guard loadState.failure == nil else { return }
                presentation.hasChatInterface = true
                lastRailFrame = nil
                lastIdentityFrame = nil
                publishLayout()
                webView.superview?.setNeedsLayout()
                return
            }
            if let body = message.body as? [String: Any], body["action"] as? String == "appearance",
               let rgb = body["rgb"] as? [Double], rgb.count == 3,
               rgb.allSatisfy({ $0.isFinite && (0...255).contains($0) }) {
                let color = UIColor(red: rgb[0] / 255, green: rgb[1] / 255, blue: rgb[2] / 255, alpha: 1)
                if body["appearanceKnown"] as? Bool == true {
                    CachedWebAppearance(rgb: rgb, followsSystem: body["followsSystem"] as? Bool == true).save(accountID: accountID)
                }
                presentation.canvas = color
                presentation.isDark = body["followsSystem"] as? Bool == true ? nil : (rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722) < 128
                webView.overrideUserInterfaceStyle = presentation.isDark.map { $0 ? .dark : .light } ?? .unspecified
                webView.backgroundColor = color
                webView.underPageBackgroundColor = color
                webView.superview?.backgroundColor = color
                return
            }
            if AccountsMessage(body: message.body) != nil {
                edgeBack?.cancel()
                host?.webSessionRequestedAccounts(self)
            }
        default:
            break
        }
    }

    private func invalidateDictationContext(reason: String, preserveVerifiedChat: Bool = false) {
        voicePreviewRequestID = nil
        NativeVoicePreview.shared.stop(owner: accountID)
        // Folding/reparenting a visible host keeps the call. Account changes do not.
        if reason == "account-changed", !preserveVerifiedChat {
            NativeVoiceCall.shared.end(owner: accountID)
        }
        dictationDocumentGeneration &+= 1
        dictationCommands.invalidate()
        dictation.cancel(reason: reason)
        // A sheet or host move keeps the same trusted document. JavaScript only
        // re-sends context when its chat changes, so retain the verified chat
        // while still cancelling speech and invalidating queued commands.
        if !preserveVerifiedChat { dictationChatID = nil }
    }

    private func receiveDictation(_ command: DictationCommand) {
        // These operations only stop the already verified local utterance. They
        // must release audio even if the page's JS process is temporarily stalled.
        if command.documentID == dictationDocumentID {
            if command.action == .context, command.chatID != dictationChatID {
                dictation.cancel(reason: "context-changed")
            }
            if let operation = dictation.operation, operation.documentID == command.documentID,
               operation.operationID == command.operationID, operation.chatID == command.chatID {
                if command.action == .cancel { dictation.cancel(); return }
                if command.action == .stop { dictation.stop(operationID: operation.operationID, chatID: operation.chatID); return }
            }
        }
        guard let ticket = dictationCommands.enqueue(command) else { return }
        let generation = dictationDocumentGeneration
        let script = """
        return window.top===window.self && location.origin===\(WebBootstrap.javaScriptString(origin.serialized))
          && window.__KINDRED_IOS_DICTATION?.documentID===documentID;
        """
        let timeout = Task { @MainActor [weak self] in
            do { try await Task.sleep(nanoseconds: 2_000_000_000) } catch { return }
            guard let self, generation == self.dictationDocumentGeneration else { return }
            for command in self.dictationCommands.complete(ticket, valid: false) { self.applyVerifiedDictation(command) }
        }
        webView.callAsyncJavaScript(script, arguments: ["documentID": command.documentID], in: nil, in: .page) { [weak self] result in
            timeout.cancel()
            guard let self, self.dictationDocumentGeneration == generation, self.origin.matches(self.webView.url) else { return }
            let valid: Bool
            if case .success(let value) = result { valid = value as? Bool == true } else { valid = false }
            for command in self.dictationCommands.complete(ticket, valid: valid) { self.applyVerifiedDictation(command) }
        }
    }

    private func applyVerifiedDictation(_ command: DictationCommand) {
        self.dictationDocumentID = command.documentID
        switch command.action {
        case .status:
            self.publishDictationCapability()
        case .context:
            if command.chatID != self.dictationChatID { self.dictation.cancel(reason: "context-changed") }
            self.dictationChatID = command.chatID
            if self.dictation.operation == nil { self.dictation.selectLocale(command.locale) }
            self.publishDictationCapability()
        case .start:
            guard let operationID = command.operationID, let chatID = command.chatID,
                  chatID == self.dictationChatID, !self.nativeNavigationBlocked,
                  self.webView.window != nil, !self.webView.isLoading,
                  UIApplication.shared.applicationState == .active else { return }
            voicePreviewRequestID = nil
            NativeVoicePreview.shared.stop()
            self.dictation.start(documentID: command.documentID, operationID: operationID, chatID: chatID, locale: command.locale)
        case .stop:
            if let operation = self.dictation.operation, operation.documentID == command.documentID,
               operation.operationID == command.operationID, operation.chatID == command.chatID {
                self.dictation.stop(operationID: operation.operationID, chatID: operation.chatID)
            }
        case .cancel:
            if let operation = self.dictation.operation, operation.documentID == command.documentID,
               operation.operationID == command.operationID, operation.chatID == command.chatID {
                self.dictation.cancel()
            }
        case .settings:
            guard self.webView.window != nil, UIApplication.shared.applicationState == .active,
                  let url = URL(string: UIApplication.openSettingsURLString) else { return }
            UIApplication.shared.open(url)
        }
    }

    private func publishDictationCapability() {
        guard let documentID = dictationDocumentID, origin.matches(webView.url) else { return }
        let payload: [String: Any] = ["supported": true, "protocolVersion": 1, "engine": "apple-on-device", "onDeviceOnly": true,
            "onDeviceAvailable": dictation.onDeviceAvailable, "recognizerAvailable": dictation.recognizerAvailable,
            "locale": dictation.locale, "documentID": documentID]
        webView.callAsyncJavaScript(WebDictation.capabilityScript(origin: origin), arguments: ["payload": payload], in: nil, in: .page) { _ in }
    }

    private func emitDictation(_ payload: [String: Any]) {
        guard origin.matches(webView.url), payload["documentID"] as? String == dictationDocumentID else { return }
        webView.callAsyncJavaScript(WebDictation.eventScript(origin: origin), arguments: ["payload": payload], in: nil, in: .page) { _ in }
    }

    private func receiveFile(_ body: [String: Any]) {
        guard let action = body["action"] as? String, ["save", "lookup", "reveal"].contains(action),
              let requestID = body["requestID"] as? String, UUID(uuidString: requestID) != nil,
              let document = body["documentID"] as? String, UUID(uuidString: document) != nil,
              let token = latestToken, !token.isEmpty else { return }
        let scope = NativeChatFiles.scope(origin: origin.serialized, token: token)
        let reply: ([String: Any]) -> Void = { [weak self] data in
            guard let self, self.latestToken == token, self.origin.matches(self.webView.url) else { return }
            var payload = data; payload["requestID"] = requestID; payload["documentID"] = document
            self.webView.callAsyncJavaScript("if(window.__KINDRED_IOS_FILES?.documentID===payload.documentID)window.dispatchEvent(new CustomEvent('kindred-ios-files',{detail:payload}))", arguments:["payload":payload],in:nil,in:.page) { _ in }
        }
        webView.callAsyncJavaScript("return window.__KINDRED_IOS_FILES?.documentID===document",arguments:["document":document],in:nil,in:.page) { [weak self] result in
            guard let self, self.latestToken == token, self.origin.matches(self.webView.url),
                  case .success(let accepted) = result, accepted as? Bool == true else { return }
            if action == "reveal" {
                do { let file = try self.chatFiles.reveal(receipt: body["receipt"] as? String ?? "", scope: scope)
                    self.host?.webSession(self, didDownload: file); reply([:])
                } catch { reply(["error":error.localizedDescription]) }
                return
            }
            guard let id = body["id"] as? String, UUID(uuidString:id) != nil else { reply(["error":"Invalid chat file"]); return }
            if action == "lookup" { reply(["receipt":self.chatFiles.lookup(id:id,scope:scope) as Any? ?? NSNull()]); return }
            guard let url = self.origin.url(path:"/api/deliverables/" + id) else { reply(["error":"Invalid chat file"]); return }
            var request = URLRequest(url:url,cachePolicy:.reloadIgnoringLocalCacheData,timeoutInterval:60)
            request.setValue("Bearer " + token,forHTTPHeaderField:"Authorization")
            self.chatFiles.save(id:id,scope:scope,request:request,webView:self.webView,progress:{ reply(["progress":$0]) }) { result in
                switch result { case .success(let receipt): reply(["receipt":receipt]); case .failure(let error): reply(["error":error.localizedDescription]) }
            }
        }
    }

    private func receiveVoice(_ body: [String: Any]) {
        guard let action = body["action"] as? String,
              let id = body["id"] as? String, UUID(uuidString: id) != nil,
              let document = body["documentID"] as? String, UUID(uuidString: document) != nil else { return }
        if action == "previewStop" {
            if voicePreviewRequestID == id { voicePreviewRequestID = nil }
            NativeVoicePreview.shared.stop(owner: accountID, id: id); return
        }
        if action == "previewStream" {
            guard !nativeNavigationBlocked, webView.window != nil, !webView.isLoading,
                  UIApplication.shared.applicationState == .active,
                  let token = latestToken, !token.isEmpty,
                  let voice = body["voice"] as? String, !voice.isEmpty, voice.utf8.count <= 100,
                  let url = origin.url(path: "/api/voice/preview") else { return }
            voicePreviewRequestID = id
            let generation = dictationDocumentGeneration
            webView.callAsyncJavaScript("return window.__KINDRED_IOS_VOICE?.documentID===documentID && window.__KINDRED_IOS_VOICE?.previewID===id",
                arguments: ["documentID": document, "id": id], in: nil, in: .page) { [weak self] result in
                guard let self, generation == self.dictationDocumentGeneration, self.voicePreviewRequestID == id,
                      self.latestToken == token, !self.nativeNavigationBlocked,
                      self.webView.window != nil, self.origin.matches(self.webView.url),
                      UIApplication.shared.applicationState == .active,
                      case .success(let accepted) = result, accepted as? Bool == true else { return }
                var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 30)
                request.httpMethod = "POST"
                request.setValue("Bearer " + token, forHTTPHeaderField: "Authorization")
                request.setValue("application/json", forHTTPHeaderField: "Content-Type")
                request.httpBody = try? JSONSerialization.data(withJSONObject: ["voice": voice, "stream": true])
                self.dictation.cancel()
                NativeVoicePreview.shared.startStream(id: id, owner: self.accountID, request: request) { [weak self] value in
                    guard self?.latestToken == token else { return }
                    self?.emitVoice(value, document: document)
                }
            }
            return
        }
        if action == "preview" {
            guard !nativeNavigationBlocked, webView.window != nil, !webView.isLoading,
                  UIApplication.shared.applicationState == .active,
                  let encoded = body["audio"] as? String, encoded.utf8.count <= 2_000_000,
                  let data = Data(base64Encoded: encoded) else { return }
            voicePreviewRequestID = id
            let generation = dictationDocumentGeneration
            webView.callAsyncJavaScript("return window.__KINDRED_IOS_VOICE?.documentID===documentID && window.__KINDRED_IOS_VOICE?.previewID===id",
                arguments: ["documentID": document, "id": id], in: nil, in: .page) { [weak self] result in
                guard let self, generation == self.dictationDocumentGeneration, self.voicePreviewRequestID == id,
                      !self.nativeNavigationBlocked,
                      self.webView.window != nil, self.origin.matches(self.webView.url),
                      UIApplication.shared.applicationState == .active,
                      case .success(let accepted) = result, accepted as? Bool == true else { return }
                self.dictation.cancel()
                NativeVoicePreview.shared.start(id: id, owner: self.accountID, data: data) { [weak self] value in
                    self?.emitVoice(value, document: document)
                }
            }
            return
        }
        if action == "status", let snapshot = NativeVoiceCall.shared.snapshot(owner: accountID, id: id) {
            emitVoice(snapshot, document: document); return
        }
        if action == "end", NativeVoiceCall.shared.owns(owner: accountID, id: id) {
            NativeVoiceCall.shared.end(id: id); return
        }
        if action == "mute", NativeVoiceCall.shared.owns(owner: accountID, id: id), let muted = body["muted"] as? Bool {
            NativeVoiceCall.shared.setMuted(id: id, value: muted); return
        }
        guard action == "start", !nativeNavigationBlocked, webView.window != nil, !webView.isLoading,
              let chat = body["chatID"] as? String, chat.hasPrefix("dm-"), chat.count <= 256,
              let ticket = body["ticket"] as? String else { return }
        let generation = dictationDocumentGeneration
        webView.callAsyncJavaScript("return window.__KINDRED_IOS_VOICE?.documentID===documentID", arguments: ["documentID":document], in: nil, in: .page) { [weak self] result in
            guard let self, generation == self.dictationDocumentGeneration,
                  self.origin.matches(self.webView.url), case .success(let accepted) = result, accepted as? Bool == true else { return }
            self.voicePreviewRequestID = nil
            self.dictation.cancel()
            NativeVoiceCall.shared.start(id: id, owner: self.accountID, origin: self.origin.rootURL, ticket: ticket,
                name: body["botName"] as? String ?? "Bot", shape: body["shape"] as? String ?? "round", color: body["color"] as? String ?? "#2475ff") { [weak self] value in
                    self?.emitVoice(value, document: document)
                }
        }
    }
    private func emitVoice(_ value: [String: Any], document: String) {
        guard origin.matches(webView.url) else { return }
        var payload = value; payload["documentID"] = document
        webView.callAsyncJavaScript("if(window.__KINDRED_IOS_VOICE?.documentID===payload.documentID)window.dispatchEvent(new CustomEvent('kindred-ios-voice',{detail:payload}))", arguments: ["payload":payload], in: nil, in: .page) { _ in }
    }

    private func isTrusted(_ securityOrigin: WKSecurityOrigin) -> Bool {
        origin.matches(scheme: securityOrigin.protocol, host: securityOrigin.host, port: securityOrigin.port)
    }

    private func notify(_ message: String) {
        host?.webSession(self, show: message, isError: true)
    }

    private static func trigger(_ type: WKNavigationType) -> NavigationTrigger {
        switch type {
        case .linkActivated: return .userLink
        case .formSubmitted, .formResubmitted: return .formSubmission
        case .backForward: return .backForward
        case .reload: return .reload
        case .other: return .other
        @unknown default: return .other
        }
    }

    private func presenter() -> UIViewController? {
        var controller = webView.window?.rootViewController
        while let presented = controller?.presentedViewController {
            controller = presented
        }
        return controller
    }
}

/// Holds the session weakly; WKUserContentController retains its handlers.
@MainActor
private final class ScriptMessageProxy: NSObject, WKScriptMessageHandler {
    weak var session: WebSession?

    init(session: WebSession) {
        self.session = session
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        session?.receive(message)
    }
}

extension WebSession: WKNavigationDelegate {
    func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
        glassControls.reset()
        NativeVoiceCall.shared.end(owner: accountID)
        dictation.cancel(reason: "navigation")
        dictationDocumentGeneration &+= 1
        dictationCommands.invalidate()
        dictationDocumentID = nil; dictationChatID = nil
        setComputerInput(false)
        // Keep established web navigation in charge while a route/reload starts.
        // Clearing this flag briefly restores the native account toolbar above
        // artifacts. A real page failure still restores recovery controls.
        presentation.hasLoadedChats = false
        edgeBack?.setNavigation(nil)
        loadState.failure = nil
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        // Navigation completion does not mean the workspace started. Keep a
        // failure reported by this document until a fresh navigation/retry.
        refreshSystemTextSize()
        applyGeometry()
        // A setting can change after document-start injection but before this
        // load finishes. Reapply the latest value to that document as well.
        applySystemTextSize()
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        let url = navigationAction.request.url
        if navigationAction.shouldPerformDownload {
            decisionHandler(policy.allowsDownload(from: url) ? .download : .cancel)
            return
        }
        let isMainFrame = navigationAction.targetFrame?.isMainFrame ?? true
        switch policy.decide(url: url, isMainFrame: isMainFrame, trigger: WebSession.trigger(navigationAction.navigationType)) {
        case .allow:
            decisionHandler(.allow)
        case .openExternally(let external):
            decisionHandler(.cancel)
            UIApplication.shared.open(external)
        case .download:
            decisionHandler(.download)
        case .refuse(let reason):
            decisionHandler(.cancel)
            if isMainFrame { notify(reason.message) }
        }
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationResponse: WKNavigationResponse,
                 decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        let url = navigationResponse.response.url
        if navigationResponse.isForMainFrame, !policy.allowsMainFrameResponse(from: url) {
            decisionHandler(.cancel)
            notify(NavigationRefusal.otherOrigin(host: url?.host).message)
            return
        }
        if navigationResponse.isForMainFrame,
           let response = navigationResponse.response as? HTTPURLResponse,
           (400...599).contains(response.statusCode) {
            presentation.hasChatInterface = false
            presentation.hasLoadedChats = false
            edgeBack?.setNavigation(nil)
            loadState.failure = "Your server couldn’t open this page (HTTP \(response.statusCode)). Try again to return to your workspace."
            decisionHandler(.cancel)
            return
        }
        let disposition = (navigationResponse.response as? HTTPURLResponse)?.value(forHTTPHeaderField: "Content-Disposition")
        let attachment = disposition?.trimmingCharacters(in: .whitespaces).lowercased().hasPrefix("attachment") ?? false
        if attachment || !navigationResponse.canShowMIMEType {
            decisionHandler(policy.allowsDownload(from: url) ? .download : .cancel)
            return
        }
        decisionHandler(.allow)
    }

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        download.delegate = self
    }

    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) {
        download.delegate = self
    }

    func webView(_ webView: WKWebView, didReceiveServerRedirectForProvisionalNavigation navigation: WKNavigation!) {
        guard let url = webView.url, !origin.matches(url) else { return }
        webView.stopLoading()
        notify("Kindred stopped a redirect to \(url.host ?? "another site"). Only your Kindred server opens here.")
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        report(error)
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        report(error)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        presentation.hasChatInterface = false
        // Reloading runs the current bootstrap script, i.e. the latest token.
        reload()
    }

    private func report(_ error: Error) {
        let error = error as NSError
        if error.domain == NSURLErrorDomain && error.code == NSURLErrorCancelled { return }
        // WebKitErrorFrameLoadInterruptedByPolicyChange: downloads and refused loads.
        if error.domain == "WebKitErrorDomain" && error.code == 102 { return }
        presentation.hasChatInterface = false
        loadState.failure = KindredAPIClient.describe(error)
        edgeBack?.setNavigation(nil)
        notify(KindredAPIClient.describe(error))
    }
}

extension WebSession: WKUIDelegate {
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        let url = navigationAction.request.url
        switch policy.decideNewWindow(url: url) {
        case .allow:
            if let url { webView.load(URLRequest(url: url)) }
        case .openExternally(let external):
            UIApplication.shared.open(external)
        case .download:
            if let url {
                webView.startDownload(using: URLRequest(url: url)) { [weak self] download in
                    download.delegate = self
                }
            }
        case .refuse(let reason):
            notify(reason.message)
        }
        return nil
    }

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        guard isTrusted(frame.securityOrigin), let presenter = presenter() else {
            completionHandler()
            return
        }
        edgeBack?.cancel()
        let alert = UIAlertController(title: origin.displayName, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler() })
        presenter.present(alert, animated: true)
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        guard isTrusted(frame.securityOrigin), let presenter = presenter() else {
            completionHandler(false)
            return
        }
        edgeBack?.cancel()
        let alert = UIAlertController(title: origin.displayName, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in completionHandler(false) })
        alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler(true) })
        presenter.present(alert, animated: true)
    }

    func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String, defaultText: String?,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (String?) -> Void) {
        guard isTrusted(frame.securityOrigin), let presenter = presenter() else {
            completionHandler(nil)
            return
        }
        edgeBack?.cancel()
        let alert = UIAlertController(title: origin.displayName, message: prompt, preferredStyle: .alert)
        alert.addTextField { $0.text = defaultText }
        alert.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in completionHandler(nil) })
        alert.addAction(UIAlertAction(title: "OK", style: .default) { [weak alert] _ in
            completionHandler(alert?.textFields?.first?.text ?? "")
        })
        presenter.present(alert, animated: true)
    }

    /// Camera and microphone (dictation, calls) for the server's own page only;
    /// iOS still shows its own permission prompt.
    func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin,
                 initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType,
                 decisionHandler: @escaping (WKPermissionDecision) -> Void) {
        decisionHandler(frame.isMainFrame && isTrusted(origin) ? .prompt : .deny)
    }
}

extension WebSession: WKDownloadDelegate {
    func download(_ download: WKDownload, willPerformHTTPRedirection response: HTTPURLResponse,
                  newRequest request: URLRequest,
                  decisionHandler: @escaping (WKDownload.RedirectPolicy) -> Void) {
        decisionHandler(policy.allowsDownload(from: request.url) ? .allow : .cancel)
    }

    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String,
                  completionHandler: @escaping (URL?) -> Void) {
        do {
            let folder = WebSession.downloadsFolder.appendingPathComponent(UUID().uuidString, isDirectory: true)
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            let destination = folder.appendingPathComponent(DownloadNaming.safeFilename(suggestedFilename))
            downloadDestinations[ObjectIdentifier(download)] = destination
            completionHandler(destination)
        } catch {
            completionHandler(nil)
            notify("Kindred couldn't prepare the download.")
        }
    }

    func downloadDidFinish(_ download: WKDownload) {
        guard let file = downloadDestinations.removeValue(forKey: ObjectIdentifier(download)) else { return }
        host?.webSession(self, didDownload: file)
    }

    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        downloadDestinations.removeValue(forKey: ObjectIdentifier(download))
        notify("The download didn't finish: \(KindredAPIClient.describe(error))")
    }
}

/// Presentation-only data from the trusted main frame. Action IDs are opaque;
/// the page retains the existing closures and validates their current context.
struct NativeActionMenu {
    struct Item {
        let title: String
        let id: String?
        let children: [Item]
        let disabled: Bool
        let selected: Bool
        let destructive: Bool

        init?(body: [String: Any], depth: Int = 0) {
            guard depth <= 2, let title = body["title"] as? String,
                  !title.isEmpty, title.count <= 100 else { return nil }
            self.title = title
            disabled = body["disabled"] as? Bool == true
            selected = body["selected"] as? Bool == true
            destructive = body["destructive"] as? Bool == true
            if let values = body["children"] as? [[String: Any]] {
                guard !values.isEmpty, values.count <= 40 else { return nil }
                let parsed = values.compactMap { Item(body: $0, depth: depth + 1) }
                guard parsed.count == values.count else { return nil }
                children = parsed; id = nil
            } else {
                guard let value = body["id"] as? String, !value.isEmpty, value.utf8.count <= 64 else { return nil }
                id = value; children = []
            }
        }
    }
    let key: String
    let title: String
    let rect: CGRect
    let items: [Item]

    init?(body: [String: Any]) {
        guard let target = ConversationMenuTarget(body: body),
              let values = body["items"] as? [[String: Any]], !values.isEmpty, values.count <= 40 else { return nil }
        let parsed = values.compactMap { Item(body: $0) }
        guard parsed.count == values.count else { return nil }
        key = target.key; rect = target.rect; items = parsed
        title = String((body["title"] as? String ?? "").prefix(100))
    }
}

extension WebSession {
    func nativeMenuSheet(_ menu: NativeActionMenu, items: [NativeActionMenu.Item]? = nil,
                         title: String? = nil) -> UIAlertController {
        let heading = title ?? menu.title
        let alert = UIAlertController(title: heading.isEmpty ? nil : heading, message: nil, preferredStyle: .actionSheet)
        alert.overrideUserInterfaceStyle = webView.overrideUserInterfaceStyle
        for item in items ?? menu.items {
            let label = (item.selected ? "✓ " : "") + item.title
            let action = UIAlertAction(title: label, style: item.destructive ? .destructive : .default) { [weak self, weak alert] _ in
                guard let self, self.origin.matches(self.webView.url) else { return }
                // Finish native dismissal before a file picker, submenu, or
                // server dialog opens. Never leave two presentations stacked.
                alert?.dismiss(animated: true) {
                    if !item.children.isEmpty {
                        self.presentNativeMenu(menu, items: item.children, title: item.title)
                    } else if let id = item.id {
                        self.webView.callAsyncJavaScript("window.__kindredNativeMenus?.perform(id);",
                            arguments:["id":id], in:nil, in:.page) { _ in }
                    }
                }
            }
            action.isEnabled = !item.disabled
            alert.addAction(action)
        }
        alert.addAction(UIAlertAction(title: "Cancel", style: .cancel) { [weak self] _ in
            self?.webView.callAsyncJavaScript("window.__kindredNativeMenus?.cancel(key);",
                arguments:["key":menu.key], in:nil, in:.page) { _ in }
        })
        if let popover = alert.popoverPresentationController {
            popover.sourceView = webView
            let anchor = menu.rect.intersection(webView.bounds)
            popover.sourceRect = anchor.isNull ? CGRect(x:webView.bounds.midX, y:webView.bounds.midY, width:1, height:1) : anchor
        }
        return alert
    }

    private func presentNativeMenu(_ menu: NativeActionMenu, items: [NativeActionMenu.Item]? = nil, title: String? = nil) {
        guard origin.matches(webView.url), webView.window != nil else { return }
        if let current = nativeMenuAlert, current.presentingViewController != nil {
            current.dismiss(animated:true) { [weak self] in self?.presentNativeMenu(menu, items:items, title:title) }
            return
        }
        guard let presenter = presenter(), !(presenter is UIAlertController) else { return }
        let alert = nativeMenuSheet(menu, items:items, title:title)
        nativeMenuAlert = alert
        presenter.present(alert, animated:true)
    }
}

/// Bounded presentation data from the trusted main frame; never URLs or code.
struct ConversationMenuTarget {
    enum Kind: String { case conversation, message, artifact }
    let kind: Kind
    let key: String
    let rect: CGRect
    let receivedAt = ProcessInfo.processInfo.systemUptime

    init?(body: [String: Any], kind: Kind = .conversation) {
        guard let key = body["key"] as? String, !key.isEmpty, key.utf8.count <= 200,
              let values = body["rect"] as? [Double], values.count == 4,
              values.allSatisfy({ $0.isFinite && abs($0) <= 10000 }), values[2] > 0, values[3] > 0 else { return nil }
        self.key = key
        self.kind = kind
        rect = CGRect(x: values[0], y: values[1], width: values[2], height: values[3])
    }
}

extension WebSession: UIContextMenuInteractionDelegate {
    func contextMenuInteraction(_ interaction: UIContextMenuInteraction,
                                configurationForMenuAtLocation location: CGPoint) -> UIContextMenuConfiguration? {
        guard origin.matches(webView.url), let target = conversationTarget,
              ProcessInfo.processInfo.systemUptime - target.receivedAt < 2,
              target.rect.contains(location) else { return nil }
        contextMenuPreview = nil
        return UIContextMenuConfiguration(identifier: target.key as NSString, previewProvider: nil) { [weak self] _ in
            let deferred = UIDeferredMenuElement.uncached { completion in
                guard let self, self.origin.matches(self.webView.url) else { completion([]); return }
                self.webView.callAsyncJavaScript("return kind === 'message' ? window.__kindredMobileMessages?.describe(key) : kind === 'artifact' ? window.__kindredNativeMenus?.describeArtifact(key) : window.__kindredConversationMenu?.describe(key);",
                    arguments: ["key": target.key, "kind":target.kind.rawValue], in: nil, in: .page) { [weak self] result in
                    guard let self, self.origin.matches(self.webView.url), case .success(let value) = result,
                          let object = value as? [String: Any], let items = object["items"] as? [[String: Any]] else { completion([]); return }
                    completion(self.conversationMenuElements(items, kind: target.kind))
                }
            }
            return UIMenu(children: [deferred])
        }
    }

    /// Render fixed menu data with UIKit. Selecting an opaque action ID invokes
    /// its existing page button, with no general native-execution bridge.
    func conversationMenuElements(_ items: [[String: Any]], kind: ConversationMenuTarget.Kind = .conversation, depth: Int = 0) -> [UIMenuElement] {
        guard depth <= 1, items.count <= 20 else { return [] }
        return items.compactMap { item in
            guard let title = item["title"] as? String, !title.isEmpty, title.count <= 100 else { return nil }
            if let children = item["children"] as? [[String: Any]], depth == 0 {
                return UIMenu(title: title, image: UIImage(systemName: kind == .message ? "face.smiling" : "bell.slash"), children: conversationMenuElements(children, kind: kind, depth: 1))
            }
            guard let id = item["id"] as? String, id.utf8.count <= 64, !id.isEmpty else { return nil }
            let symbol: String?
            switch title {
            case "Reply": symbol = "arrowshape.turn.up.left"
            case "Copy message": symbol = "doc.on.doc"
            case "Edit queued message": symbol = "pencil"
            case "Pin", "Pin artifact": symbol = "pin"
            case "Unpin", "Unpin artifact": symbol = "pin.slash"
            case "Move to folder": symbol = "folder"
            case "Details": symbol = "info.circle"
            case "Edit bot", "Rename": symbol = "pencil"
            case "Instructions": symbol = "doc.text"
            case "Memory": symbol = "brain"
            case "Chat settings": symbol = "gearshape"
            case "Unmute": symbol = "bell"
            case "Archive bot", "Archive chat": symbol = "archivebox"
            default: symbol = nil
            }
            var attributes: UIMenuElement.Attributes = []
            if item["disabled"] as? Bool == true { attributes.insert(.disabled) }
            if item["destructive"] as? Bool == true { attributes.insert(.destructive) }
            return UIAction(title: title, image: symbol.flatMap(UIImage.init(systemName:)), attributes:attributes, state: item["selected"] as? Bool == true ? .on : .off) { [weak self] _ in
                guard let self, self.origin.matches(self.webView.url) else { return }
                self.webView.callAsyncJavaScript("if (kind === 'message') window.__kindredMobileMessages?.perform(id); else if (kind === 'artifact') window.__kindredNativeMenus?.perform(id); else window.__kindredConversationMenu?.perform(id);",
                    arguments: ["id": id, "kind":kind.rawValue], in: nil, in: .page) { _ in }
            }
        }
    }

    func contextMenuInteraction(_ interaction: UIContextMenuInteraction,
                                previewForHighlightingMenuWithConfiguration configuration: UIContextMenuConfiguration) -> UITargetedPreview? {
        guard let target = conversationTarget,
              configuration.identifier as? String == target.key else { return nil }
        let rect = target.rect.intersection(webView.bounds)
        guard !rect.isNull, rect.width > 0, rect.height > 0,
              let snapshot = webView.resizableSnapshotView(from: rect, afterScreenUpdates: false, withCapInsets: .zero) else { return nil }
        snapshot.frame = CGRect(origin: .zero, size: rect.size)
        let parameters = UIPreviewParameters()
        parameters.backgroundColor = presentation.canvas
        parameters.visiblePath = UIBezierPath(roundedRect: snapshot.bounds, cornerRadius: 12)
        let preview = UITargetedPreview(view: snapshot, parameters: parameters,
            target: UIPreviewTarget(container: webView, center: CGPoint(x: rect.midX, y: rect.midY)))
        contextMenuPreview = preview
        return preview
    }

    func contextMenuInteraction(_ interaction: UIContextMenuInteraction,
                                previewForDismissingMenuWithConfiguration configuration: UIContextMenuConfiguration) -> UITargetedPreview? {
        contextMenuPreview
    }

    func contextMenuInteraction(_ interaction: UIContextMenuInteraction,
                                willEndFor configuration: UIContextMenuConfiguration, animator: UIContextMenuInteractionAnimating?) {
        // UIKit may end its animation before the selected page action runs.
        // Its next describe() replaces old closures; do not clear a pending action.
        conversationTarget = nil
        animator?.addCompletion { [weak self] in self?.contextMenuPreview = nil }
        if animator == nil { contextMenuPreview = nil }
    }
}

/// Public appearance preference only; no credentials or page content. Cache the
/// account's last known theme for cold launch before the server responds.
/// The last conversation header, so a cold start can draw the familiar frame
/// immediately instead of a generic splash. Holds no message content.
struct LaunchShellGeometry: Equatable {
    /// Top-left corner of the 52-pt vertical toolbar capsule.
    var railOrigin: CGPoint
    /// Bottom edge and horizontal extent of the composer capsule.
    var composerBottom: CGFloat
    var composerMinX: CGFloat
    var composerMaxX: CGFloat
}

struct LaunchSnapshot: Codable, Equatable {
    let title: String
    let color: String
    let shape: String
    private static func location(accountID: UUID) -> URL? {
        guard let support = try? FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true) else { return nil }
        return support.appendingPathComponent("Kindred/Launch", isDirectory: true).appendingPathComponent(accountID.uuidString + ".json")
    }
    static func load(accountID: UUID) -> Self? {
        guard let url = location(accountID: accountID), let data = try? Data(contentsOf: url),
              let saved = try? JSONDecoder().decode(Self.self, from: data), saved.title.count <= 160 else { return nil }
        return saved
    }
    static func clear(accountID: UUID) {
        if let url = location(accountID: accountID) { try? FileManager.default.removeItem(at: url) }
    }
    func save(accountID: UUID) {
        guard let url = Self.location(accountID: accountID), let data = try? JSONEncoder().encode(self) else { return }
        try? FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        try? data.write(to: url, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
    }
}

struct CachedWebAppearance: Codable {
    let rgb: [Double]
    let followsSystem: Bool
    var isDark: Bool { (rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722) < 128 }
    var color: UIColor { UIColor(red: rgb[0] / 255, green: rgb[1] / 255, blue: rgb[2] / 255, alpha: 1) }
    private static func location(accountID: UUID) -> URL? {
        guard let support = try? FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true) else { return nil }
        return support.appendingPathComponent("Kindred/Appearance", isDirectory: true).appendingPathComponent(accountID.uuidString + ".json")
    }
    static func load(accountID: UUID) -> Self? {
        guard let url = location(accountID: accountID), let data = try? Data(contentsOf: url),
              let saved = try? JSONDecoder().decode(Self.self, from: data), saved.rgb.count == 3,
              saved.rgb.allSatisfy({ $0.isFinite && (0...255).contains($0) }) else { return nil }
        return saved
    }
    static func clear(accountID: UUID) {
        if let url = location(accountID: accountID) { try? FileManager.default.removeItem(at: url) }
    }
    func save(accountID: UUID) {
        guard let url = Self.location(accountID: accountID), let data = try? JSONEncoder().encode(self) else { return }
        try? FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        try? data.write(to: url, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
    }
}
