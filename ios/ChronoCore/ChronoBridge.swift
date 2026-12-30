// SPDX-FileCopyrightText: 2026 Ruting <ruting2819@gmail.com>
// SPDX-License-Identifier: Apache-2.0

import CoreFoundation
import Foundation
import Security
import SQLite3
import UIKit
import WebKit

private let SQLITE_TRANSIENT_DESTRUCTOR = unsafeBitCast(-1, to: sqlite3_destructor_type.self)

final class ChronoBridge {
    private static let dbName = "chronocore.db"
    private static let keychainService = "com.ruting.chronocore"
    private static let keychainAccount = "llm_api_key_v1"
    private static let maxBackups = 20

    private weak var hostViewController: UIViewController?
    private weak var webView: WKWebView?
    private let dbLock = NSLock()
    private var dbHandle: OpaquePointer?

    init(hostViewController: UIViewController, webView: WKWebView) {
        self.hostViewController = hostViewController
        self.webView = webView
        ensureBackupDirectoryReadme()
    }

    deinit {
        close()
    }

    func close() {
        dbLock.lock()
        defer { dbLock.unlock() }
        if let db = dbHandle {
            sqlite3_close_v2(db)
            dbHandle = nil
        }
    }

    // MARK: - Sync Bridge Dispatcher

    func handleSyncBridgeCall(_ rawPayload: String) -> String {
        guard let data = rawPayload.data(using: .utf8),
              let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let op = obj["op"] as? String else {
            return errorJson("Invalid native bridge payload")
        }
        let args = (obj["args"] as? [Any]) ?? []

        func strArg(_ index: Int) -> String {
            guard index >= 0 && index < args.count else { return "" }
            if args[index] is NSNull { return "" }
            if let s = args[index] as? String { return s }
            return String(describing: args[index])
        }

        func intArg(_ index: Int, default defaultValue: Int) -> Int {
            guard index >= 0 && index < args.count else { return defaultValue }
            if let n = args[index] as? NSNumber { return n.intValue }
            if let s = args[index] as? String, let v = Int(s) { return v }
            return defaultValue
        }

        switch op {
        case "sqlExec":
            return sqlExec(strArg(0))
        case "sqlAll":
            return sqlAll(strArg(0), paramsJson: strArg(1))
        case "sqlRun":
            return sqlRun(strArg(0), paramsJson: strArg(1))
        case "getSecureApiKey":
            return getSecureApiKey()
        case "setSecureApiKey":
            return setSecureApiKey(strArg(0)) ? "true" : "false"
        case "httpPostAsync":
            httpPostAsync(
                reqId: strArg(0),
                urlStr: strArg(1),
                headersJson: strArg(2),
                body: strArg(3),
                timeoutMs: intArg(4, default: 60_000)
            )
            return "true"
        case "shareExportFile":
            return shareExportFile(
                filename: strArg(0),
                mimeType: strArg(1),
                content: strArg(2)
            ) ? "true" : "false"
        case "createBackup":
            return createBackup()
        case "listBackups":
            return listBackups()
        default:
            return errorJson("Unknown native op: \(op)")
        }
    }

    // MARK: - Paths & Backup Exclusion

    private func appSupportDirURL() throws -> URL {
        let base = try FileManager.default.url(
            for: .applicationSupportDirectory,
            in: .userDomainMask,
            appropriateFor: nil,
            create: true
        )
        let dir = base.appendingPathComponent("ChronoCore", isDirectory: true)
        if !FileManager.default.fileExists(atPath: dir.path) {
            try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        }
        excludeFromBackup(dir)
        return dir
    }

    private func liveDbURL() throws -> URL {
        let url = try appSupportDirURL().appendingPathComponent(Self.dbName, isDirectory: false)
        return url
    }

    private func backupDirURL() throws -> URL {
        let docs = try FileManager.default.url(
            for: .documentDirectory,
            in: .userDomainMask,
            appropriateFor: nil,
            create: true
        )
        let dir = docs.appendingPathComponent("Backups", isDirectory: true)
        if !FileManager.default.fileExists(atPath: dir.path) {
            try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        }
        excludeFromBackup(dir)
        return dir
    }

    private func excludeFromBackup(_ url: URL) {
        var mutableURL = url
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        try? mutableURL.setResourceValues(values)
    }

    private func ensureBackupDirectoryReadme() {
        guard let dir = try? backupDirURL() else { return }
        let readme = dir.appendingPathComponent("README.txt")
        if FileManager.default.fileExists(atPath: readme.path) { return }
        let text = """
        ChronoCore 本地备份目录
        ========================
        1. 本目录保存你在应用内点击「立即快照备份」生成的 .db 数据库备份文件（最多保留最新 20 份）。
        2. 即使 7 天免费签名过期无法打开应用，仍可在「文件 App → 我的 iPhone / 我的 iPad → ChronoCore → Backups」直接拷贝备份文件留存。
        3. 本目录默认不自动上传 iCloud，请定期另存到电脑或你信任的存储位置。
        """
        try? text.write(to: readme, atomically: true, encoding: .utf8)
        excludeFromBackup(readme)
    }

    // MARK: - SQLite Engine

    private func openDbLocked() throws -> OpaquePointer {
        if let db = dbHandle {
            return db
        }
        let url = try liveDbURL()
        var db: OpaquePointer?
        let flags = SQLITE_OPEN_READWRITE | SQLITE_OPEN_CREATE | SQLITE_OPEN_FULLMUTEX
        let rc = sqlite3_open_v2(url.path, &db, flags, nil)
        guard rc == SQLITE_OK, let opened = db else {
            let msg = db.flatMap { String(cString: sqlite3_errmsg($0)) } ?? "sqlite3_open_v2 failed (\(rc))"
            if let db = db { sqlite3_close_v2(db) }
            throw NSError(domain: "ChronoSQLite", code: Int(rc), userInfo: [NSLocalizedDescriptionKey: msg])
        }
        excludeFromBackup(url)
        sqlite3_busy_timeout(opened, 5_000)
        _ = sqlite3_exec(opened, "PRAGMA journal_mode = WAL;", nil, nil, nil)
        _ = sqlite3_exec(opened, "PRAGMA synchronous = NORMAL;", nil, nil, nil)
        _ = sqlite3_exec(opened, "PRAGMA foreign_keys = ON;", nil, nil, nil)
        dbHandle = opened
        return opened
    }

    private func lastSqliteError(_ db: OpaquePointer) -> String {
        if let cStr = sqlite3_errmsg(db) {
            return String(cString: cStr)
        }
        return "SQLite execution failed"
    }

    private static func splitSqlStatements(_ sql: String) -> [String] {
        var list: [String] = []
        var cur = ""
        var inSingle = false
        var inDouble = false
        let chars = Array(sql)
        var i = 0
        while i < chars.count {
            let c = chars[i]
            if c == "'" && !inDouble {
                cur.append(c)
                if inSingle && i + 1 < chars.count && chars[i + 1] == "'" {
                    cur.append("'")
                    i += 1
                } else {
                    inSingle.toggle()
                }
            } else if c == "\"" && !inSingle {
                inDouble.toggle()
                cur.append(c)
            } else if c == ";" && !inSingle && !inDouble {
                let stmt = cur.trimmingCharacters(in: .whitespacesAndNewlines)
                if !stmt.isEmpty {
                    list.append(stmt)
                }
                cur = ""
            } else {
                cur.append(c)
            }
            i += 1
        }
        let tail = cur.trimmingCharacters(in: .whitespacesAndNewlines)
        if !tail.isEmpty {
            list.append(tail)
        }
        return list
    }

    private static func parseParams(_ paramsJson: String) -> [Any] {
        let trimmed = paramsJson.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty,
              let data = trimmed.data(using: .utf8),
              let arr = try? JSONSerialization.jsonObject(with: data) as? [Any] else {
            return []
        }
        return arr
    }

    private static func bindParams(_ stmt: OpaquePointer, params: [Any]) throws {
        sqlite3_clear_bindings(stmt)
        for (i, val) in params.enumerated() {
            let idx = Int32(i + 1)
            if val is NSNull {
                sqlite3_bind_null(stmt, idx)
                continue
            }
            if let str = val as? String {
                sqlite3_bind_text(stmt, idx, str, -1, SQLITE_TRANSIENT_DESTRUCTOR)
                continue
            }
            if let num = val as? NSNumber {
                if CFGetTypeID(num) == CFBooleanGetTypeID() {
                    sqlite3_bind_int64(stmt, idx, num.boolValue ? 1 : 0)
                } else {
                    let objCType = String(cString: num.objCType)
                    if objCType == "d" || objCType == "f" {
                        let d = num.doubleValue
                        if d == d.rounded() && d.isFinite && abs(d) < 9e15 {
                            sqlite3_bind_int64(stmt, idx, Int64(d))
                        } else {
                            sqlite3_bind_double(stmt, idx, d)
                        }
                    } else {
                        sqlite3_bind_int64(stmt, idx, num.int64Value)
                    }
                }
                continue
            }
            let fallback = String(describing: val)
            sqlite3_bind_text(stmt, idx, fallback, -1, SQLITE_TRANSIENT_DESTRUCTOR)
        }
    }

    func sqlExec(_ sql: String) -> String {
        dbLock.lock()
        defer { dbLock.unlock() }
        do {
            let db = try openDbLocked()
            let stmts = Self.splitSqlStatements(sql)
            for s in stmts {
                var errPtr: UnsafeMutablePointer<CChar>?
                let rc = sqlite3_exec(db, s, nil, nil, &errPtr)
                if rc != SQLITE_OK {
                    let msg = errPtr.flatMap { String(cString: $0) } ?? lastSqliteError(db)
                    if let errPtr = errPtr { sqlite3_free(errPtr) }
                    return errorJson(msg)
                }
            }
            return "{\"ok\":true}"
        } catch {
            return errorJson(error.localizedDescription)
        }
    }

    func sqlAll(_ sql: String, paramsJson: String) -> String {
        dbLock.lock()
        defer { dbLock.unlock() }
        do {
            let db = try openDbLocked()
            let params = Self.parseParams(paramsJson)
            var stmt: OpaquePointer?
            let prepRc = sqlite3_prepare_v2(db, sql, -1, &stmt, nil)
            guard prepRc == SQLITE_OK, let compiled = stmt else {
                return errorJson(lastSqliteError(db))
            }
            defer { sqlite3_finalize(compiled) }

            try Self.bindParams(compiled, params: params)

            let colCount = sqlite3_column_count(compiled)
            var colNames: [String] = []
            colNames.reserveCapacity(Int(colCount))
            for c in 0..<colCount {
                if let namePtr = sqlite3_column_name(compiled, c) {
                    colNames.append(String(cString: namePtr))
                } else {
                    colNames.append("col_\(c)")
                }
            }

            var rows: [[String: Any]] = []
            while true {
                let stepRc = sqlite3_step(compiled)
                if stepRc == SQLITE_ROW {
                    var row: [String: Any] = [:]
                    row.reserveCapacity(Int(colCount))
                    for c in 0..<colCount {
                        let key = colNames[Int(c)]
                        switch sqlite3_column_type(compiled, c) {
                        case SQLITE_NULL:
                            row[key] = NSNull()
                        case SQLITE_INTEGER:
                            row[key] = sqlite3_column_int64(compiled, c)
                        case SQLITE_FLOAT:
                            row[key] = sqlite3_column_double(compiled, c)
                        case SQLITE_TEXT:
                            if let ptr = sqlite3_column_text(compiled, c) {
                                row[key] = String(cString: ptr)
                            } else {
                                row[key] = ""
                            }
                        default:
                            if let ptr = sqlite3_column_text(compiled, c) {
                                row[key] = String(cString: ptr)
                            } else {
                                row[key] = NSNull()
                            }
                        }
                    }
                    rows.append(row)
                } else if stepRc == SQLITE_DONE {
                    break
                } else {
                    return errorJson(lastSqliteError(db))
                }
            }

            return jsonString(rows) ?? "[]"
        } catch {
            return errorJson(error.localizedDescription)
        }
    }

    func sqlRun(_ sql: String, paramsJson: String) -> String {
        dbLock.lock()
        defer { dbLock.unlock() }
        do {
            let db = try openDbLocked()
            let params = Self.parseParams(paramsJson)
            var stmt: OpaquePointer?
            let prepRc = sqlite3_prepare_v2(db, sql, -1, &stmt, nil)
            guard prepRc == SQLITE_OK, let compiled = stmt else {
                return errorJson(lastSqliteError(db))
            }
            defer { sqlite3_finalize(compiled) }

            try Self.bindParams(compiled, params: params)

            var stepRc = sqlite3_step(compiled)
            while stepRc == SQLITE_ROW {
                stepRc = sqlite3_step(compiled)
            }
            if stepRc != SQLITE_DONE {
                return errorJson(lastSqliteError(db))
            }

            let changes = Int(sqlite3_changes(db))
            let upper = sql.trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
            let lastId: Int64 = (upper.hasPrefix("INSERT") && changes > 0) ? sqlite3_last_insert_rowid(db) : 0
            return jsonString([
                "ok": true,
                "changes": changes,
                "lastInsertRowid": lastId,
            ]) ?? "{\"ok\":true,\"changes\":0,\"lastInsertRowid\":0}"
        } catch {
            return errorJson(error.localizedDescription)
        }
    }

    // MARK: - Keychain Secure Storage

    func setSecureApiKey(_ apiKey: String) -> Bool {
        let trimmed = apiKey.trimmingCharacters(in: .whitespacesAndNewlines)
        let baseQuery: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: Self.keychainService,
            kSecAttrAccount as String: Self.keychainAccount,
        ]
        SecItemDelete(baseQuery as CFDictionary)
        if trimmed.isEmpty {
            return true
        }
        guard let data = trimmed.data(using: .utf8) else { return false }
        var addQuery = baseQuery
        addQuery[kSecValueData as String] = data
        addQuery[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        let status = SecItemAdd(addQuery as CFDictionary, nil)
        return status == errSecSuccess
    }

    func getSecureApiKey() -> String {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: Self.keychainService,
            kSecAttrAccount as String: Self.keychainAccount,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne,
        ]
        var result: AnyObject?
        let status = SecItemCopyMatching(query as CFDictionary, &result)
        guard status == errSecSuccess,
              let data = result as? Data,
              let key = String(data: data, encoding: .utf8) else {
            return ""
        }
        return key
    }

    // MARK: - BYOK HTTP Request Bridge

    private static func isAllowedLlmEndpoint(_ urlStr: String) -> Bool {
        guard let components = URLComponents(string: urlStr),
              let scheme = components.scheme?.lowercased(),
              let rawHost = components.host?.lowercased(),
              !rawHost.isEmpty else {
            return false
        }
        let host = rawHost.trimmingCharacters(in: CharacterSet(charactersIn: "[]"))
        if scheme == "https" {
            return host != "chrono.local" && host != "chrono-app" && host != "local"
        }
        if scheme == "http" {
            if host == "localhost" || host == "127.0.0.1" || host == "::1" { return true }
            if host.hasPrefix("10.") || host.hasPrefix("192.168.") { return true }
            if host.range(of: #"^172\.(1[6-9]|2[0-9]|3[0-1])\..*"#, options: .regularExpression) != nil {
                return true
            }
        }
        return false
    }

    func httpPostAsync(reqId: String, urlStr: String, headersJson: String, body: String, timeoutMs: Int) {
        if !Self.isAllowedLlmEndpoint(urlStr) {
            let payload = jsonString([
                "ok": false,
                "status": 0,
                "body": "",
                "error": "出于隐私与传输安全保护，公网 AI 接口必须使用 https://（仅局域网本地模型允许 http://）",
            ]) ?? "{\"ok\":false,\"status\":0,\"body\":\"\",\"error\":\"Disallowed endpoint\"}"
            deliverHttpCallback(reqId: reqId, payloadJson: payload)
            return
        }

        guard let url = URL(string: urlStr) else {
            let payload = jsonString([
                "ok": false,
                "status": 0,
                "body": "",
                "error": "Invalid URL",
            ]) ?? "{\"ok\":false,\"status\":0,\"body\":\"\",\"error\":\"Invalid URL\"}"
            deliverHttpCallback(reqId: reqId, payloadJson: payload)
            return
        }

        let clampedMs = max(5_000, min(timeoutMs, 120_000))
        let timeoutSec = TimeInterval(clampedMs) / 1000.0

        var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: timeoutSec)
        request.httpMethod = "POST"
        request.httpBody = Data(body.utf8)

        if let hdrData = headersJson.data(using: .utf8),
           let hdrDict = try? JSONSerialization.jsonObject(with: hdrData) as? [String: Any] {
            for (k, v) in hdrDict {
                request.setValue(String(describing: v), forHTTPHeaderField: k)
            }
        }

        let config = URLSessionConfiguration.ephemeral
        config.timeoutIntervalForRequest = timeoutSec
        config.timeoutIntervalForResource = timeoutSec + 15.0
        let session = URLSession(configuration: config)

        let task = session.dataTask(with: request) { [weak self] data, response, error in
            defer { session.finishTasksAndInvalidate() }
            guard let self = self else { return }

            if let error = error {
                let payload = self.jsonString([
                    "ok": false,
                    "status": 0,
                    "body": "",
                    "error": error.localizedDescription,
                ]) ?? "{\"ok\":false,\"status\":0,\"body\":\"\",\"error\":\"Network error\"}"
                self.deliverHttpCallback(reqId: reqId, payloadJson: payload)
                return
            }

            let status = (response as? HTTPURLResponse)?.statusCode ?? 0
            let respBody = data.flatMap { String(data: $0, encoding: .utf8) } ?? ""
            let payload = self.jsonString([
                "ok": status >= 200 && status < 300,
                "status": status,
                "body": respBody,
            ]) ?? "{\"ok\":false,\"status\":0,\"body\":\"\"}"
            self.deliverHttpCallback(reqId: reqId, payloadJson: payload)
        }
        task.resume()
    }

    private func deliverHttpCallback(reqId: String, payloadJson: String) {
        DispatchQueue.main.async { [weak self] in
            guard let webView = self?.webView else { return }
            let jsReq = Self.jsStringLiteral(reqId)
            let jsPayload = Self.jsStringLiteral(payloadJson)
            let js = "window.__CHRONO_HTTP_CB__ && window.__CHRONO_HTTP_CB__(\(jsReq),\(jsPayload));"
            webView.evaluateJavaScript(js, completionHandler: nil)
        }
    }

    // MARK: - Share / Export (iPad Popover-Safe)

    func shareExportFile(filename: String, mimeType: String, content: String) -> Bool {
        let baseName = (filename as NSString).lastPathComponent
        let sanitized = baseName.replacingOccurrences(of: #"[^a-zA-Z0-9._\-\p{Han}]"#, with: "_", options: .regularExpression)
        let safeName = sanitized.isEmpty ? "chronocore_export.txt" : sanitized
        let tempURL = FileManager.default.temporaryDirectory.appendingPathComponent(safeName)

        do {
            try content.write(to: tempURL, atomically: true, encoding: .utf8)
        } catch {
            return false
        }

        DispatchQueue.main.async { [weak self] in
            guard let presenter = self?.topPresenter() else { return }
            let activityVC = UIActivityViewController(activityItems: [tempURL], applicationActivities: nil)
            if let popover = activityVC.popoverPresentationController {
                popover.sourceView = presenter.view
                popover.sourceRect = CGRect(
                    x: presenter.view.bounds.midX,
                    y: presenter.view.bounds.midY,
                    width: 1,
                    height: 1
                )
                popover.permittedArrowDirections = []
            }
            presenter.present(activityVC, animated: true)
        }
        return true
    }

    // MARK: - Local Backup Snapshots (Files App Visible)

    func createBackup() -> String {
        dbLock.lock()
        defer { dbLock.unlock() }
        do {
            let db = try openDbLocked()
            var cpStmt: OpaquePointer?
            if sqlite3_prepare_v2(db, "PRAGMA wal_checkpoint(FULL);", -1, &cpStmt, nil) == SQLITE_OK,
               let compiled = cpStmt {
                while sqlite3_step(compiled) == SQLITE_ROW {}
                sqlite3_finalize(compiled)
            }

            let src = try liveDbURL()
            let dir = try backupDirURL()
            ensureBackupDirectoryReadme()

            let fmt = DateFormatter()
            fmt.locale = Locale(identifier: "en_US_POSIX")
            fmt.dateFormat = "yyyy-MM-dd_HHmmss"
            let fileName = "chronocore_\(fmt.string(from: Date())).db"
            let dst = dir.appendingPathComponent(fileName)

            if FileManager.default.fileExists(atPath: dst.path) {
                try FileManager.default.removeItem(at: dst)
            }
            try FileManager.default.copyItem(at: src, to: dst)
            excludeFromBackup(dst)

            let allFiles = listBackupFileURLs(in: dir)
            var total = allFiles.count
            if allFiles.count > Self.maxBackups {
                let sortedByDate = allFiles.sorted { a, b in
                    let da = (try? a.resourceValues(forKeys: [.contentModificationDateKey]).contentModificationDate) ?? .distantPast
                    let db = (try? b.resourceValues(forKeys: [.contentModificationDateKey]).contentModificationDate) ?? .distantPast
                    return da > db
                }
                for oldFile in sortedByDate.dropFirst(Self.maxBackups) {
                    try? FileManager.default.removeItem(at: oldFile)
                }
                total = Self.maxBackups
            }

            let sizeBytes = ((try? dst.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0)
            let sizeKb = (Double(sizeBytes) / 1024.0 * 10.0).rounded() / 10.0

            return jsonString([
                "ok": true,
                "file": fileName,
                "size_kb": sizeKb,
                "total_backups": total,
            ]) ?? "{\"ok\":true}"
        } catch {
            return errorJson(error.localizedDescription)
        }
    }

    func listBackups() -> String {
        do {
            let dir = try backupDirURL()
            let files = listBackupFileURLs(in: dir).sorted { $0.lastPathComponent > $1.lastPathComponent }
            let iso = DateFormatter()
            iso.locale = Locale(identifier: "en_US_POSIX")
            iso.dateFormat = "yyyy-MM-dd'T'HH:mm:ss"

            var arr: [[String: Any]] = []
            for f in files {
                let vals = try? f.resourceValues(forKeys: [.fileSizeKey, .contentModificationDateKey])
                let sizeBytes = vals?.fileSize ?? 0
                let sizeKb = (Double(sizeBytes) / 1024.0 * 10.0).rounded() / 10.0
                let modDate = vals?.contentModificationDate ?? Date()
                arr.append([
                    "file": f.lastPathComponent,
                    "size_kb": sizeKb,
                    "created_at": iso.string(from: modDate),
                ])
            }
            return jsonString(arr) ?? "[]"
        } catch {
            return errorJson(error.localizedDescription)
        }
    }

    private func listBackupFileURLs(in dir: URL) -> [URL] {
        guard let items = try? FileManager.default.contentsOfDirectory(
            at: dir,
            includingPropertiesForKeys: [.fileSizeKey, .contentModificationDateKey],
            options: [.skipsHiddenFiles]
        ) else {
            return []
        }
        return items.filter {
            let name = $0.lastPathComponent
            return name.hasPrefix("chronocore_") && name.hasSuffix(".db")
        }
    }

    // MARK: - Helpers

    private func topPresenter() -> UIViewController? {
        var top = hostViewController
        while let next = top?.presentedViewController {
            top = next
        }
        return top
    }

    private func jsonString(_ object: Any) -> String? {
        guard let data = try? JSONSerialization.data(withJSONObject: object, options: []) else {
            return nil
        }
        return String(data: data, encoding: .utf8)
    }

    private func errorJson(_ message: String) -> String {
        let msg = message.isEmpty ? "Native execution failed" : message
        return jsonString(["__native_error__": msg]) ?? "{\"__native_error__\":\"Native execution failed\"}"
    }

    private static func jsStringLiteral(_ value: String) -> String {
        guard let data = try? JSONSerialization.data(withJSONObject: [value], options: []),
              let arrStr = String(data: data, encoding: .utf8),
              arrStr.count >= 2 else {
            return "\"\""
        }
        var inner = String(arrStr.dropFirst().dropLast())
        inner = inner.replacingOccurrences(of: "\u{2028}", with: "\\u2028")
        inner = inner.replacingOccurrences(of: "\u{2029}", with: "\\u2029")
        return inner
    }
}
