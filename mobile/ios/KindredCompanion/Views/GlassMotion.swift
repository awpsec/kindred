import UIKit

/// Liquid Glass motion for UIKit chrome that follows the retained web layout.
///
/// System glass never fades slowly through a grey, half-transparent state. It
/// grows in on a spring with a short opacity ramp and shrinks away the same
/// way. Only presentation layers animate here, so the page can keep writing
/// exact frames every display frame without fighting a model transform.
@MainActor
enum GlassMotion {
    static var reduced: Bool { UIAccessibility.isReduceMotionEnabled }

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
    static func transition(_ view: UIView, shown: Bool, animated: Bool, completion: (() -> Void)? = nil) {
        let target: CGFloat = shown ? 1 : 0
        let layer = view.layer
        guard view.alpha != target else { completion?(); return }
        let presented = layer.presentation()
        let startOpacity = presented?.opacity ?? Float(view.alpha)
        let currentScale = (presented?.value(forKeyPath: "transform.scale") as? CGFloat) ?? 1
        view.alpha = target
        guard animated, view.window != nil else {
            layer.removeAnimation(forKey: "glass.opacity"); layer.removeAnimation(forKey: "glass.scale")
            completion?(); return
        }
        CATransaction.begin()
        CATransaction.setCompletionBlock(completion)
        let fade = CABasicAnimation(keyPath: "opacity")
        fade.fromValue = startOpacity
        fade.toValue = Float(target)
        fade.duration = reduced ? 0.15 : shown ? 0.16 : 0.14
        fade.timingFunction = CAMediaTimingFunction(name: .easeOut)
        layer.add(fade, forKey: "glass.opacity")
        if reduced {
            layer.removeAnimation(forKey: "glass.scale")
        } else {
            let scale = CASpringAnimation(perceptualDuration: shown ? 0.42 : 0.28, bounce: shown ? 0.24 : 0)
            scale.keyPath = "transform.scale"
            scale.fromValue = shown && startOpacity < 0.02 ? 0.72 : currentScale
            scale.toValue = shown ? 1 : 0.82
            scale.duration = shown ? scale.settlingDuration : 0.2
            // Hiding ends invisible, so the scale may snap back once it ends.
            layer.add(scale, forKey: "glass.scale")
        }
        CATransaction.commit()
    }
}
