import XCTest
import WebKit
@testable import Kindred

@MainActor
final class NativeGlassControlsTests: XCTestCase {
    private func control(_ id: String = "identity") -> [String: Any] {
        ["id": id, "rect": [100.0,20,160,44], "title": "Piper", "label": "Piper details", "symbol": "", "shape": "cloud", "color": "#2475ff", "fontSize": 15.0, "opacity": 1.0, "titleOpacity": 1.0, "interactive": true]
    }

    func testRejectsInvalidFramesAndUnknownActionIDs() {
        XCTAssertNotNil(NativeGlassControl(control()))
        XCTAssertNil(NativeGlassControl(control("arbitrary-web-action")))
        for rect in [[0.0,0,.infinity,44],[0,0,44,-1],[0,0,2000,44]] {
            var value=control();value["rect"]=rect;XCTAssertNil(NativeGlassControl(value))
        }
        for (key,value) in [("titleRect",[0.0,0,Double.nan,20]),("titleRect",[0.0,0,-1,20]),("avatarCenter",[Double.infinity,19])] {
            var row=control();row[key]=value;XCTAssertNil(NativeGlassControl(row))
        }
    }

    func testChatStatusIsReadOnlyAndClearsWithTheConversation() throws {
        let review = ["tone": "review", "label": "Needs review"]
        XCTAssertNil(NativeChatStatus(["tone": "invalid", "label": "Needs review"]))
        XCTAssertNil(NativeChatStatus(["tone": "working", "label": String(repeating: "x", count: 201)]))
        var row = control("new")
        row["status"] = review
        XCTAssertNil(NativeGlassControl(row))
        let avatar = MeasuredAvatarButton(frame: CGRect(x: 0, y: 0, width: 44, height: 44))
        avatar.apply(collaboration: nil, status: try XCTUnwrap(NativeChatStatus(review))) { _ in XCTFail() }
        XCTAssertEqual(avatar.badgeKind, "review")
        XCTAssertEqual(avatar.accessibilityValue, "Needs review")
        XCTAssertNil(avatar.menu)
        avatar.apply(collaboration: nil) { _ in XCTFail() }
        XCTAssertNil(avatar.badgeKind)
        XCTAssertNil(avatar.accessibilityValue)
    }

    func testIdentityFitsTwoScaledLinesAndKeepsTheSameButton() throws {
        guard #available(iOS 26.0, *) else { throw XCTSkip("Liquid Glass requires iOS 26") }
        let web = WKWebView(frame: CGRect(x: 0, y: 0, width: 951, height: 669))
        let glass = NativeGlassControls(frame: web.bounds), document = UUID().uuidString
        var row = control()
        row["fontSize"] = 17.0
        row["titleRect"] = [46.0, 3, 100, 21]
        row["status"] = ["tone": "review", "label": "Needs review"]
        XCTAssertEqual(glass.update(["document": document, "controls": [row]], in: web), ["identity"])
        let button = try XCTUnwrap(glass.subviews.first as? UIButton)
        let labels = button.subviews.compactMap { $0 as? UILabel }
        let caption = try XCTUnwrap(labels.first { $0.text == "Needs review" })
        let name = try XCTUnwrap(labels.first { $0.text == "Piper" })
        XCTAssertEqual(button.accessibilityValue, "Needs review")
        XCTAssertEqual(name.font.pointSize, 17)
        XCTAssertEqual(caption.font.pointSize, 13)
        XCTAssertFalse(caption.isHidden || caption.frame.isEmpty)
        XCTAssertGreaterThanOrEqual(caption.frame.minY, name.frame.maxY)
        XCTAssertTrue(button.bounds.contains(caption.frame))
        row["fontSize"] = 53.0
        row["rect"] = [100.0, 10, 500, 123]
        row["titleRect"] = [46.0, 3, 440, 66]
        XCTAssertEqual(glass.update(["document": document, "controls": [row]], in: web), ["identity"])
        XCTAssertTrue(button === glass.subviews.first)
        XCTAssertEqual(caption.font.pointSize, 53 * 13 / 17, accuracy: 0.01)
        XCTAssertFalse(caption.isHidden || caption.frame.isEmpty)
        XCTAssertGreaterThanOrEqual(caption.frame.minY, name.frame.maxY)
        XCTAssertTrue(button.bounds.contains(caption.frame))
        row["status"] = nil
        _ = glass.update(["document": document, "controls": [row]], in: web)
        XCTAssertTrue(caption.isHidden)
        XCTAssertNil(button.accessibilityValue)
    }

    func testComposerShowsProviderMarkAndPreservesItAtIconWidth() throws {
        let host = UIView(frame: CGRect(x: 0, y: 0, width: 951, height: 669))
        let web = WKWebView(frame: host.bounds), composer = NativeComposer(frame: host.bounds)
        host.addSubview(web)
        host.addSubview(composer)
        let document = UUID().uuidString
        func show(_ provider: String, _ title: String, width: Double = 160) throws -> UIButton {
            let row: [String: Any] = [
                "id": "same-button", "kind": "button", "rect": [72.0, 580, width, 44],
                "text": "Model settings · " + title, "font": 14.0,
                "symbol": "chevron.down", "provider": provider, "detail": title
            ]
            let model = try XCTUnwrap(NativeComposer.Model([
                "context": "bots:piper|message", "text": "", "placeholder": "Message",
                "rect": [10.0, 510, 500, 130], "editor": [22.0, 525, 450, 40],
                "scroller": [0.0, 0, 520, 669], "radius": 24.0, "font": 16.0, "line": 22.0,
                "inset": [0.0, 0, 0, 0], "dark": provider == "claude-code", "ack": 0, "items": [row]
            ]))
            XCTAssertEqual(model.items.first?.provider, provider)
            composer.prepare(model, document: document, in: web)
            composer.reveal(document: document)
            let button = try XCTUnwrap(composer.material.contentView.subviews.compactMap { $0 as? UIButton }.first)
            button.layoutIfNeeded()
            XCTAssertEqual(button.accessibilityLabel, "Model settings · " + title)
            return button
        }

        let button = try show("claude-code", "Claude Code")
        let mark = try XCTUnwrap(button.subviews.first { $0.accessibilityIdentifier == "kindred-provider-mark" } as? UIImageView)
        let title = try XCTUnwrap(button.subviews.first { $0.accessibilityIdentifier == "kindred-provider-name" } as? UILabel)
        let arrow = try XCTUnwrap(button.subviews.first { $0.accessibilityIdentifier == "kindred-provider-chevron" } as? UIImageView)
        for (id, name, asset) in [("claude-code", "Claude Code", "ComposerClaude"), ("codex", "Codex", "ComposerOpenAI"),
                                  ("kimi-code", "Kimi Code", "ComposerKimi"), ("openrouter", "OpenRouter", "ComposerOpenRouter")] {
            let updated = try show(id, name)
            XCTAssertTrue(updated === button)
            XCTAssertEqual(mark.image, try XCTUnwrap(UIImage(named: asset)))
            XCTAssertEqual(title.text, name)
            XCTAssertNotNil(arrow.image)
            for view: UIView in [mark, title, arrow] {
                XCTAssertFalse(view.isHidden || view.frame.isEmpty)
                XCTAssertTrue(button.bounds.contains(view.frame))
            }
            XCTAssertLessThan(mark.frame.maxX, title.frame.minX)
            XCTAssertLessThan(title.frame.maxX, arrow.frame.minX)
        }
        _ = try show("claude-code", "Claude Code", width: 44)
        XCTAssertEqual(mark.image, try XCTUnwrap(UIImage(named: "ComposerClaude")))
        XCTAssertEqual(mark.center.x, button.bounds.midX, accuracy: 0.5)
        XCTAssertTrue(title.isHidden && arrow.isHidden)
        XCTAssertFalse(mark.isHidden)
    }

    func testLatestBadgeStaysSeparateFromTheIconAndClears() throws {
        guard #available(iOS 26.0, *) else { throw XCTSkip("Liquid Glass requires iOS 26") }
        var row=control("latest");row["rect"]=[100.0,200,44,44];row["title"]="";row["shape"]=nil;row["symbol"]="arrow.down";row["badge"]="3"
        row["label"]="3 new messages. Go to latest messages"
        let web=WKWebView(frame:CGRect(x:0,y:0,width:390,height:700)),glass=NativeGlassControls(frame:web.bounds),document=UUID().uuidString
        _=glass.update(["document":document,"controls":[row]],in:web)
        let button=try XCTUnwrap(glass.subviews.first as? UIButton)
        let badge=try XCTUnwrap(button.subviews.first{$0.accessibilityIdentifier=="kindred-latest-unread-count"} as? UILabel)
        XCTAssertEqual(button.frame.size,CGSize(width:44,height:44));XCTAssertEqual(button.configuration?.attributedTitle?.characters.count,0)
        XCTAssertEqual(badge.text,"3");XCTAssertFalse(badge.isHidden);XCTAssertLessThan(badge.frame.minY,0)
        XCTAssertEqual(button.accessibilityLabel,"3 new messages. Go to latest messages")
        row["badge"]="";_=glass.update(["document":document,"controls":[row]],in:web);XCTAssertTrue(badge.isHidden)
        for invalid in ["0","-1","100","bad"] {row["badge"]=invalid;XCTAssertNil(NativeGlassControl(row))}
        row["badge"]="99+";XCTAssertNotNil(NativeGlassControl(row))
    }

    func testCompactNametagFitsShortNameUsingMeasuredContentSlots() throws {
        guard #available(iOS 26.0, *) else { throw XCTSkip("Liquid Glass requires iOS 26") }
        let web=WKWebView(frame:CGRect(x:0,y:0,width:1000,height:720)),glass=NativeGlassControls(frame:web.bounds),document=UUID().uuidString
        // Actual compact Piper pill, measured in the shipped WebKit layout.
        var row=control();row["rect"]=[556.5,20,97.48,38];row["titleRect"]=[46.0,9,38.48,20];row["avatarCenter"]=[26.0,19]
        XCTAssertEqual(glass.update(["document":document,"controls":[row]],in:web),["identity"])
        let button=try XCTUnwrap(glass.subviews.first as? UIButton),label=try XCTUnwrap(button.subviews.compactMap{$0 as? UILabel}.first)
        XCTAssertEqual(button.frame.width,97.48,accuracy:0.01,"preserve the intended compact pill")
        XCTAssertEqual(label.frame,CGRect(x:46,y:9,width:38.48,height:20))
        XCTAssertLessThanOrEqual(label.sizeThatFits(CGSize(width:800,height:120)).width,label.bounds.width,"Piper must fit without shrinking its measured font or truncating")
        XCTAssertEqual(label.font.pointSize,15)
        let avatar=try XCTUnwrap(button.subviews.compactMap{$0 as? UIImageView}.first)
        XCTAssertEqual(avatar.frame,CGRect(x:11,y:4,width:30,height:30))
        row["interactive"]=false;row["rect"]=[720.0,10,38,38];row["titleRect"]=[34.0,9,0,20];row["avatarCenter"]=[19.0,19];row["titleOpacity"]=0.0
        _=glass.update(["document":document,"controls":[row]],in:web)
        XCTAssertTrue(glass.subviews.first === button)
        XCTAssertEqual(avatar.frame,CGRect(x:4,y:4,width:30,height:30),"the artwork remains fixed while moving into the toolbar")
        XCTAssertEqual(label.frame.width,0);XCTAssertEqual(label.alpha,0)
    }

    func testRetainsControlsThroughGeometryAndRestoresPassThroughOnReset() throws {
        guard #available(iOS 26.0, *) else { throw XCTSkip("Liquid Glass requires iOS 26") }
        let host=UIView(frame:CGRect(x:0,y:0,width:500,height:700)),web=WKWebView(frame:host.bounds),glass=NativeGlassControls(frame:host.bounds)
        host.addSubview(web);host.addSubview(glass)
        let document=UUID().uuidString
        XCTAssertEqual(glass.update(["document":document,"controls":[control()]],in:web),["identity"])
        glass.reveal(document:document)
        let button=try XCTUnwrap(glass.subviews.first as? UIButton)
        XCTAssertEqual(button.accessibilityLabel,"Piper details")
        XCTAssertTrue(button.subviews.compactMap { $0 as? UIImageView }.contains { $0.image != nil })
        XCTAssertNil(glass.hitTest(CGPoint(x:10,y:600),with:nil),"the overlay cannot swallow scrolling or composer touches")
        XCTAssertNotNil(glass.hitTest(CGPoint(x:110,y:30),with:nil))
        var moved=control();moved["rect"]=[150.0,30,180,44]
        _=glass.update(["document":document,"controls":[moved]],in:web)
        XCTAssertTrue(glass.subviews.first === button,"resizing moves the existing system glass control")
        XCTAssertEqual(button.frame,CGRect(x:150,y:30,width:180,height:44))
        var action:String?;glass.activate={id,doc in action=id+doc}
        button.sendActions(for:.primaryActionTriggered);XCTAssertEqual(action,"identity"+document)
        moved["interactive"]=false;moved["rect"]=[150.0,30,38,38];moved["titleOpacity"]=0.0
        _=glass.update(["document":document,"controls":[moved]],in:web)
        XCTAssertFalse(button.isAccessibilityElement);XCTAssertTrue(button.accessibilityElementsHidden)
        XCTAssertTrue(button.subviews.compactMap { $0 as? UIImageView }.contains { $0.frame.size == CGSize(width:30,height:30) },"the avatar cannot shrink or rubber-band during the tag morph")
        XCTAssertTrue(button.point(inside:CGPoint(x:20,y:-2),with:nil),"a small glass pill retains its minimum touch area")
        let oldButton=button;action=nil
        glass.reset();XCTAssertTrue(glass.subviews.isEmpty);XCTAssertNil(glass.document)
        _=glass.update(["document":UUID().uuidString,"controls":[control()]],in:web)
        oldButton.sendActions(for:.primaryActionTriggered);XCTAssertNil(action,"a stale native touch cannot act on a new document")
    }

    func testRejectsDuplicateAndOversizedActionSets() {
        let web=WKWebView(),glass=NativeGlassControls(),document=UUID().uuidString
        XCTAssertNil(glass.update(["document":document,"controls":[control(),control()]],in:web))
        XCTAssertNil(glass.update(["document":document,"controls":Array(repeating:control(),count:21)],in:web))
        XCTAssertNil(glass.update(["document":"not-a-document","controls":[control()]],in:web))
        XCTAssertTrue(glass.subviews.isEmpty)
    }

    func testChromePublishedBeforeHostAttachmentBecomesVisibleAfterLayout() throws {
        guard #available(iOS 26.0, *) else { throw XCTSkip("Liquid Glass requires iOS 26") }
        let web=WKWebView(frame:CGRect(x:0,y:0,width:500,height:700)),glass=NativeGlassControls(),document=UUID().uuidString
        _=glass.update(["document":document,"controls":[control()]],in:web)
        glass.reveal(document:document)
        let button=try XCTUnwrap(glass.subviews.first as? UIButton)
        XCTAssertTrue(button.isHidden)
        glass.frame=web.bounds;glass.setNeedsLayout();glass.layoutIfNeeded()
        XCTAssertFalse(button.isHidden);XCTAssertEqual(button.alpha,1)
    }

    func testGlassFollowsTheFadeIntentInsteadOfTranslucentIntermediateAlpha() throws {
        guard #available(iOS 26.0, *) else { throw XCTSkip("Liquid Glass requires iOS 26") }
        let web=WKWebView(frame:CGRect(x:0,y:0,width:500,height:700)),glass=NativeGlassControls(frame:web.bounds),document=UUID().uuidString
        var row=control()
        _=glass.update(["document":document,"controls":[row]],in:web);glass.reveal(document:document)
        let button=try XCTUnwrap(glass.subviews.first as? UIButton)
        // Small dips keep glass; a real fade-out removes it at once; a fade-in
        // brings it back as soon as it starts; a resting value uses the midpoint.
        for (opacity,alpha) in [(0.95,1.0),(0.7,0.0),(0.3,0.0),(0.0,0.0),(0.05,0.0),(0.2,1.0),(0.6,1.0),(0.6,1.0),(0.4,0.0),(0.4,0.0)] {
            row["opacity"]=opacity;_=glass.update(["document":document,"controls":[row]],in:web)
            XCTAssertEqual(button.alpha,CGFloat(alpha),"page opacity \(opacity) must not leave grey, half-visible glass")
        }
        XCTAssertTrue(NativeGlassControls.shows(0.6) && !NativeGlassControls.shows(0.4),"a first or resting reading uses the midpoint")
        XCTAssertEqual(button.transform,.identity,"motion stays on the presentation layer so measured frames remain exact")
        _=glass.update(["document":document,"controls":[]],in:web)
        XCTAssertTrue(glass.subviews.isEmpty,"off-screen controls leave at once")
    }
}
