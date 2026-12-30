// SPDX-FileCopyrightText: 2026 Ruting <ruting2819@gmail.com>
// SPDX-License-Identifier: Apache-2.0

import Foundation
import WebKit

final class ChronoSchemeHandler: NSObject, WKURLSchemeHandler {
    static let scheme = "chrono-app"
    static let host = "local"
    static let origin = "\(scheme)://\(host)"

    private static let cspHeader =
        "default-src 'self' chrono-app://local data: blob:; " +
        "style-src 'self' 'unsafe-inline' chrono-app://local; " +
        "script-src 'self' chrono-app://local; " +
        "img-src 'self' chrono-app://local data: blob:; " +
        "connect-src 'self' chrono-app://local;"

    private let wwwRoot: URL?
    private let tasksLock = NSLock()
    private var activeTasks = Set<ObjectIdentifier>()

    override init() {
        self.wwwRoot = Bundle.main.resourceURL?
            .appendingPathComponent("www", isDirectory: true)
            .standardizedFileURL
        super.init()
    }

    func webView(_ webView: WKWebView, start urlSchemeTask: WKURLSchemeTask) {
        let taskId = ObjectIdentifier(urlSchemeTask as AnyObject)
        tasksLock.lock()
        activeTasks.insert(taskId)
        tasksLock.unlock()

        defer {
            tasksLock.lock()
            activeTasks.remove(taskId)
            tasksLock.unlock()
        }

        guard let url = urlSchemeTask.request.url else {
            deliverText(urlSchemeTask, taskId: taskId, url: URL(string: Self.origin)!, status: 403, body: "Forbidden")
            return
        }

        let scheme = url.scheme?.lowercased() ?? ""
        let host = url.host?.lowercased() ?? ""
        guard scheme == Self.scheme, host == Self.host else {
            deliverText(urlSchemeTask, taskId: taskId, url: url, status: 403, body: "Forbidden")
            return
        }

        guard let root = wwwRoot else {
            deliverText(urlSchemeTask, taskId: taskId, url: url, status: 500, body: "Missing web bundle")
            return
        }

        var relPath = url.path
        if relPath.isEmpty || relPath == "/" {
            relPath = "/index.html"
        }
        while relPath.hasPrefix("/") {
            relPath.removeFirst()
        }

        if relPath.contains("..") {
            deliverText(urlSchemeTask, taskId: taskId, url: url, status: 403, body: "Forbidden")
            return
        }

        let candidate = root.appendingPathComponent(relPath).standardizedFileURL
        let rootPrefix = root.path.hasSuffix("/") ? root.path : root.path + "/"
        guard candidate.path == root.path || candidate.path.hasPrefix(rootPrefix) else {
            deliverText(urlSchemeTask, taskId: taskId, url: url, status: 403, body: "Forbidden")
            return
        }

        var resolvedURL = candidate
        var isDir: ObjCBool = false
        let exists = FileManager.default.fileExists(atPath: resolvedURL.path, isDirectory: &isDir)

        if (!exists || isDir.boolValue) && !relPath.contains(".") {
            let spaIndex = root.appendingPathComponent("index.html").standardizedFileURL
            if FileManager.default.fileExists(atPath: spaIndex.path) {
                resolvedURL = spaIndex
                relPath = "index.html"
            }
        }

        guard let data = try? Data(contentsOf: resolvedURL) else {
            deliverText(urlSchemeTask, taskId: taskId, url: url, status: 404, body: "Not Found")
            return
        }

        let mime = Self.guessMimeType(relPath)
        let headers: [String: String] = [
            "Content-Type": Self.contentTypeHeader(mime: mime),
            "Content-Length": String(data.count),
            "Cache-Control": "no-cache",
            "Content-Security-Policy": Self.cspHeader,
        ]
        deliver(urlSchemeTask, taskId: taskId, url: url, status: 200, headers: headers, data: data)
    }

    func webView(_ webView: WKWebView, stop urlSchemeTask: WKURLSchemeTask) {
        let taskId = ObjectIdentifier(urlSchemeTask as AnyObject)
        tasksLock.lock()
        activeTasks.remove(taskId)
        tasksLock.unlock()
    }

    private func isTaskActive(_ taskId: ObjectIdentifier) -> Bool {
        tasksLock.lock()
        defer { tasksLock.unlock() }
        return activeTasks.contains(taskId)
    }

    private func deliverText(
        _ task: WKURLSchemeTask,
        taskId: ObjectIdentifier,
        url: URL,
        status: Int,
        body: String
    ) {
        let data = Data(body.utf8)
        let headers: [String: String] = [
            "Content-Type": "text/plain; charset=utf-8",
            "Content-Length": String(data.count),
        ]
        deliver(task, taskId: taskId, url: url, status: status, headers: headers, data: data)
    }

    private func deliver(
        _ task: WKURLSchemeTask,
        taskId: ObjectIdentifier,
        url: URL,
        status: Int,
        headers: [String: String],
        data: Data
    ) {
        guard isTaskActive(taskId) else { return }
        guard let response = HTTPURLResponse(
            url: url,
            statusCode: status,
            httpVersion: "HTTP/1.1",
            headerFields: headers
        ) else {
            return
        }
        task.didReceive(response)
        guard isTaskActive(taskId) else { return }
        task.didReceive(data)
        guard isTaskActive(taskId) else { return }
        task.didFinish()
    }

    private static func contentTypeHeader(mime: String) -> String {
        if mime.hasPrefix("text/") || mime == "application/json" || mime == "image/svg+xml" {
            return "\(mime); charset=utf-8"
        }
        return mime
    }

    private static func guessMimeType(_ path: String) -> String {
        let lower = path.lowercased()
        if lower.hasSuffix(".html") { return "text/html" }
        if lower.hasSuffix(".js") || lower.hasSuffix(".mjs") { return "text/javascript" }
        if lower.hasSuffix(".css") { return "text/css" }
        if lower.hasSuffix(".json") { return "application/json" }
        if lower.hasSuffix(".svg") { return "image/svg+xml" }
        if lower.hasSuffix(".png") { return "image/png" }
        if lower.hasSuffix(".ico") { return "image/x-icon" }
        if lower.hasSuffix(".woff2") { return "font/woff2" }
        return "application/octet-stream"
    }
}
