import UIKit

/// Liquid Glass motion for UIKit chrome that follows the retained web layout.
///
/// Glass must never sit at partial opacity: a translucent glass layer drops
/// its refraction and reads as a grey, see-through disc with bare glyphs on
/// top. So glass appears at full opacity and grows in on a spring, and leaves
/// by shrinking at full opacity, vanishing only on the last frames. Only
/// presentation layers animate here, so the page can keep writing exact frames
/// every display frame without fighting a model transform.
@MainActor
enum GlassMotion {
    static var reduced: Bool { UIAccessibility.isReduceMotionEnabled }

    /// Scale glass starts from when it appears and shrinks to when it leaves.
    static let collapsedScale: CGFloat = 0.6

    /// Spring used when glass moves or resizes between two layouts.
    static func move(_ changes: @escaping () -> Void, completion: ((Bool) -> Void)? = nil) {
        if reduced {
            UIView.animate(withDuration: 0.12, delay: 0, options: [.beginFromCurrentState, .allowUserInteraction],
                           animations: changes, completion: completion)
        } else {
            UIView.animate(springDuration: 0.38, bounce: 0.16, initialSpringVelocity: 0, delay: 0,
                           options: [.beginFromCurrentState, .allowUserInteraction], animations: changes, completion: completion)
        }
    }

    /// Shows or hides a glass control. The model alpha changes at once, so
    /// hit testing and accessibility follow the new state immediately.
    /// `grows` is false for glass that takes over an identical web control
    /// already on screen, which must not shrink inside it first.
    /// `delay` holds an appearing control back, invisible, while glass that
    /// shares its place finishes leaving.
    static func transition(_ view: UIView, shown: Bool, animated: Bool, grows: Bool = true,
                           delay: TimeInterval = 0, completion: (() -> Void)? = nil) {
        let target: CGFloat = shown ? 1 : 0
        let layer = view.layer
        guard view.alpha != target else { completion?(); return }
        let presented = layer.presentation()
        let visible = (presented?.opacity ?? Float(view.alpha)) > 0.5
        let currentScale = (presented?.value(forKeyPath: "transform.scale") as? CGFloat) ?? 1
        view.alpha = target
        guard animated, view.window != nil else {
            layer.removeAnimation(forKey: "glass.opacity"); layer.removeAnimation(forKey: "glass.scale")
            completion?(); return
        }
        CATransaction.begin()
        CATransaction.setCompletionBlock(completion)
        if reduced {
            // Reduced motion: no scaling, a brief cross-fade only.
            layer.removeAnimation(forKey: "glass.scale")
            let fade = CABasicAnimation(keyPath: "opacity")
            fade.fromValue = presented?.opacity ?? Float(1 - target)
            fade.toValue = Float(target)
            fade.duration = 0.12
            layer.add(fade, forKey: "glass.opacity")
        } else if shown && !grows && !visible {
            layer.removeAnimation(forKey: "glass.opacity"); layer.removeAnimation(forKey: "glass.scale")
        } else if shown {
            // Full opacity from the first frame; the glass grows into place.
            layer.removeAnimation(forKey: "glass.opacity")
            let held = !visible && delay > 0
            if held {
                let wait = CABasicAnimation(keyPath: "opacity")
                wait.fromValue = Float(0); wait.toValue = Float(0); wait.duration = delay
                layer.add(wait, forKey: "glass.opacity")
            }
            let scale = CASpringAnimation(perceptualDuration: 0.4, bounce: 0.22)
            if held { scale.beginTime = layer.convertTime(CACurrentMediaTime(), from: nil) + delay; scale.fillMode = .backwards }
            scale.keyPath = "transform.scale"
            scale.fromValue = visible ? currentScale : grows ? collapsedScale : 1
            scale.toValue = 1
            scale.duration = scale.settlingDuration
            layer.add(scale, forKey: "glass.scale")
        } else {
            // Shrink at full opacity and fade only over the final frames, so
            // the leaving page's chrome never hangs over the next one.
            let duration = 0.15
            let scale = CABasicAnimation(keyPath: "transform.scale")
            scale.fromValue = currentScale
            scale.toValue = collapsedScale
            scale.duration = duration
            scale.timingFunction = CAMediaTimingFunction(name: .easeIn)
            let hold = CAKeyframeAnimation(keyPath: "opacity")
            hold.values = [visible ? Float(1) : 0, visible ? Float(1) : 0, Float(0)]
            hold.keyTimes = [0, 0.55, 1]
            hold.duration = duration
            layer.add(scale, forKey: "glass.scale")
            layer.add(hold, forKey: "glass.opacity")
        }
        CATransaction.commit()
    }
}
