// SPDX-FileCopyrightText: 2026 Ruting <ruting2819@gmail.com>
// SPDX-License-Identifier: Apache-2.0

import UIKit

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
    private static let privacyMaskTag = 99_401

    var window: UIWindow?

    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
    ) -> Bool {
        let win = UIWindow(frame: UIScreen.main.bounds)
        win.backgroundColor = UIColor(red: 0x15 / 255.0, green: 0x19 / 255.0, blue: 0x22 / 255.0, alpha: 1.0)
        win.rootViewController = MainViewController()
        win.makeKeyAndVisible()
        self.window = win
        return true
    }

    func applicationWillResignActive(_ application: UIApplication) {
        guard let win = window, win.viewWithTag(Self.privacyMaskTag) == nil else { return }
        let mask = UIView(frame: win.bounds)
        mask.tag = Self.privacyMaskTag
        mask.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        mask.backgroundColor = UIColor(red: 0x15 / 255.0, green: 0x19 / 255.0, blue: 0x22 / 255.0, alpha: 0.92)

        let blur = UIVisualEffectView(effect: UIBlurEffect(style: .dark))
        blur.frame = mask.bounds
        blur.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        mask.addSubview(blur)

        win.addSubview(mask)
    }

    func applicationDidBecomeActive(_ application: UIApplication) {
        window?.viewWithTag(Self.privacyMaskTag)?.removeFromSuperview()
    }
}
