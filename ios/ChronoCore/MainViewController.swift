// SPDX-FileCopyrightText: 2026 Ruting <ruting2819@gmail.com>
// SPDX-License-Identifier: Apache-2.0

import Security
import UIKit
import WebKit

final class MainViewController: UIViewController, WKUIDelegate, WKNavigationDelegate {
    private static let syncPromptPrefix = "__CHRONO_SYNC__:"

    private let bridgeToken: String
    private let schemeHandler = ChronoSchemeHandler()
    private var webView: WKWebView!
    private var bridge: ChronoBridge!

    override init(nibName nibNameOrNil: String?, bundle nibBundleOrNil: Bundle?) {
        self.bridgeToken = Self.generateToken()
        super.init(nibName: nibNameOrNil, bundle: nibBundleOrNil)
    }

    required init?(coder: NSCoder) {
        self.bridgeToken = Self.generateToken()
        super.init(coder: coder)
    }

    override var preferredStatusBarStyle: UIStatusBarStyle {
        return .lightContent
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(red: 0x15 / 255.0, green: 0x19 / 255.0, blue: 0x22 / 255.0, alpha: 1.0)

        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(schemeHandler, forURLScheme: ChronoSchemeHandler.scheme)
        config.defaultWebpagePreferences.allowsContentJavaScript = true
        config.mediaTypesRequiringUserActionForPlayback = .all

        let contentController = WKUserContentController()
        let bootstrapSource = Self.makeBridgeBootstrapScript(token: bridgeToken)
        let userScript = WKUserScript(
            source: bootstrapSource,
            injectionTime: .atDocumentStart,
            forMainFrameOnly: true
        )
        contentController.addUserScript(userScript)
        config.userContentController = contentController

        let wv = WKWebView(frame: .zero, configuration: config)
        wv.translatesAutoresizingMaskIntoConstraints = false
        wv.isOpaque = false
        wv.backgroundColor = view.backgroundColor
        wv.scrollView.backgroundColor = view.backgroundColor
        wv.scrollView.contentInsetAdjustmentBehavior = .never
        wv.scrollView.bounces = false
        wv.allowsBackForwardNavigationGestures = false
        wv.uiDelegate = self
        wv.navigationDelegate = self

        view.addSubview(wv)
        NSLayoutConstraint.activate([
            wv.topAnchor.constraint(equalTo: view.topAnchor),
            wv.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            wv.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            wv.trailingAnchor.constraint(equalTo: view.trailingAnchor),
        ])

        self.webView = wv
        self.bridge = ChronoBridge(hostViewController: self, webView: wv)

        if let entryURL = URL(string: "\(ChronoSchemeHandler.origin)/index.html") {
            wv.load(URLRequest(url: entryURL))
        }
    }

    deinit {
        bridge?.close()
    }

    // MARK: - WKUIDelegate (Sync Native Bridge + Alert/Confirm)

    func webView(
        _ webView: WKWebView,
        runJavaScriptTextInputPanelWithPrompt prompt: String,
        defaultText: String?,
        initiatedByFrame frame: WKFrameInfo,
        completionHandler: @escaping (String?) -> Void
    ) {
        let expectedPrompt = Self.syncPromptPrefix + bridgeToken
        if prompt == expectedPrompt,
           frame.isMainFrame,
           frame.securityOrigin.`protocol`.lowercased() == ChronoSchemeHandler.scheme,
           frame.securityOrigin.host.lowercased() == ChronoSchemeHandler.host {
            let reply = bridge.handleSyncBridgeCall(defaultText ?? "{}")
            completionHandler(reply)
            return
        }

        let alert = UIAlertController(title: nil, message: prompt, preferredStyle: .alert)
        alert.addTextField { tf in
            tf.text = defaultText
        }
        alert.addAction(UIAlertAction(title: "取消", style: .cancel) { _ in
            completionHandler(nil)
        })
        alert.addAction(UIAlertAction(title: "确定", style: .default) { _ in
            completionHandler(alert.textFields?.first?.text ?? "")
        })
        presentAlertSafely(alert) { completionHandler(nil) }
    }

    func webView(
        _ webView: WKWebView,
        runJavaScriptAlertPanelWithMessage message: String,
        initiatedByFrame frame: WKFrameInfo,
        completionHandler: @escaping () -> Void
    ) {
        let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "确定", style: .default) { _ in
            completionHandler()
        })
        presentAlertSafely(alert, fallback: completionHandler)
    }

    func webView(
        _ webView: WKWebView,
        runJavaScriptConfirmPanelWithMessage message: String,
        initiatedByFrame frame: WKFrameInfo,
        completionHandler: @escaping (Bool) -> Void
    ) {
        let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "取消", style: .cancel) { _ in
            completionHandler(false)
        })
        alert.addAction(UIAlertAction(title: "确定", style: .default) { _ in
            completionHandler(true)
        })
        presentAlertSafely(alert) { completionHandler(false) }
    }

    private func presentAlertSafely(_ alert: UIAlertController, fallback: () -> Void) {
        guard view.window != nil else {
            fallback()
            return
        }
        var presenter: UIViewController = self
        while let next = presenter.presentedViewController {
            presenter = next
        }
        presenter.present(alert, animated: true)
    }

    // MARK: - WKNavigationDelegate

    func webView(
        _ webView: WKWebView,
        decidePolicyFor navigationAction: WKNavigationAction,
        decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
    ) {
        guard let url = navigationAction.request.url else {
            decisionHandler(.cancel)
            return
        }
        let scheme = url.scheme?.lowercased() ?? ""
        let host = url.host?.lowercased() ?? ""
        if scheme == ChronoSchemeHandler.scheme && host == ChronoSchemeHandler.host {
            decisionHandler(.allow)
            return
        }
        if scheme == "mailto" {
            UIApplication.shared.open(url, options: [:], completionHandler: nil)
            decisionHandler(.cancel)
            return
        }
        decisionHandler(.cancel)
    }

    // MARK: - Token & Bootstrap Script

    private static func generateToken() -> String {
        var bytes = [UInt8](repeating: 0, count: 32)
        let status = SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes)
        if status == errSecSuccess {
            return bytes.map { String(format: "%02x", $0) }.joined()
        }
        return UUID().uuidString.replacingOccurrences(of: "-", with: "") +
            UUID().uuidString.replacingOccurrences(of: "-", with: "")
    }

    private static func makeBridgeBootstrapScript(token: String) -> String {
        let promptTag = syncPromptPrefix + token
        return """
        (function () {
          if (window.ChronoNative) return;
          var origPrompt = window.prompt;
          var tag = "\(promptTag)";
          function call(op, args) {
            return origPrompt.call(window, tag, JSON.stringify({ op: op, args: args || [] }));
          }
          var nativeBridge = Object.freeze({
            sqlExec: function (sql) { return String(call("sqlExec", [String(sql || "")]) || ""); },
            sqlAll: function (sql, paramsJson) { return String(call("sqlAll", [String(sql || ""), String(paramsJson || "[]")]) || "[]"); },
            sqlRun: function (sql, paramsJson) { return String(call("sqlRun", [String(sql || ""), String(paramsJson || "[]")]) || ""); },
            getSecureApiKey: function () { return String(call("getSecureApiKey", []) || ""); },
            setSecureApiKey: function (apiKey) { return call("setSecureApiKey", [String(apiKey || "")]) === "true"; },
            httpPostAsync: function (reqId, url, headersJson, body, timeoutMs) {
              call("httpPostAsync", [String(reqId || ""), String(url || ""), String(headersJson || "{}"), String(body || ""), Number(timeoutMs || 60000)]);
            },
            shareExportFile: function (filename, mimeType, content) {
              return call("shareExportFile", [String(filename || "export.txt"), String(mimeType || "text/plain"), String(content || "")]) === "true";
            },
            createBackup: function () { return String(call("createBackup", []) || ""); },
            listBackups: function () { return String(call("listBackups", []) || "[]"); }
          });
          Object.defineProperty(window, "ChronoNative", {
            value: nativeBridge,
            writable: false,
            configurable: false
          });
        })();
        """
    }
}
