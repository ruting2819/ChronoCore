// SPDX-FileCopyrightText: 2026 Ruting <ruting2819@gmail.com>
// SPDX-License-Identifier: Apache-2.0

package com.ruting.chronocore;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.database.sqlite.SQLiteCursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteProgram;
import android.database.sqlite.SQLiteStatement;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URI;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Date;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

public final class ChronoBridge {
    private static final String DB_NAME = "chronocore.db";
    private static final String PREFS_NAME = "chronocore_secure_prefs";
    private static final String PREF_ENC_KEY = "enc_llm_api_key_v1";
    private static final String KEYSTORE_ALIAS = "chronocore_aes_gcm_v1";

    private final Activity activity;
    private final WebView webView;
    private final Object dbLock = new Object();
    private final ExecutorService httpPool = Executors.newCachedThreadPool();
    private SQLiteDatabase database;

    public ChronoBridge(Activity activity, WebView webView) {
        this.activity = activity;
        this.webView = webView;
    }

    private SQLiteDatabase getDb() {
        synchronized (dbLock) {
            if (database != null && database.isOpen()) {
                return database;
            }
            File dbFile = activity.getDatabasePath(DB_NAME);
            File parent = dbFile.getParentFile();
            if (parent != null && !parent.exists()) {
                parent.mkdirs();
            }
            database = SQLiteDatabase.openOrCreateDatabase(dbFile, null);
            database.enableWriteAheadLogging();
            database.execSQL("PRAGMA foreign_keys = ON;");
            return database;
        }
    }

    public void close() {
        httpPool.shutdownNow();
        synchronized (dbLock) {
            if (database != null && database.isOpen()) {
                database.close();
            }
            database = null;
        }
    }

    private static String errorJson(Throwable t) {
        try {
            JSONObject err = new JSONObject();
            String msg = t.getMessage();
            err.put("__native_error__", (msg != null && !msg.isEmpty()) ? msg : t.getClass().getSimpleName());
            return err.toString();
        } catch (Exception ignored) {
            return "{\"__native_error__\":\"Native execution failed\"}";
        }
    }

    private static List<String> splitSqlStatements(String sql) {
        List<String> list = new ArrayList<>();
        if (sql == null) return list;
        StringBuilder cur = new StringBuilder();
        boolean inSingle = false;
        boolean inDouble = false;
        int len = sql.length();
        for (int i = 0; i < len; i++) {
            char c = sql.charAt(i);
            if (c == '\'' && !inDouble) {
                cur.append(c);
                if (inSingle && i + 1 < len && sql.charAt(i + 1) == '\'') {
                    cur.append('\'');
                    i++;
                } else {
                    inSingle = !inSingle;
                }
            } else if (c == '"' && !inSingle) {
                inDouble = !inDouble;
                cur.append(c);
            } else if (c == ';' && !inSingle && !inDouble) {
                String stmt = cur.toString().trim();
                if (!stmt.isEmpty()) {
                    list.add(stmt);
                }
                cur.setLength(0);
            } else {
                cur.append(c);
            }
        }
        String tail = cur.toString().trim();
        if (!tail.isEmpty()) {
            list.add(tail);
        }
        return list;
    }

    private static void bindProgramParams(SQLiteProgram prog, JSONArray params) throws Exception {
        if (params == null) return;
        prog.clearBindings();
        for (int i = 0; i < params.length(); i++) {
            int idx = i + 1;
            if (params.isNull(i)) {
                prog.bindNull(idx);
                continue;
            }
            Object val = params.get(i);
            if (val instanceof Boolean) {
                prog.bindLong(idx, ((Boolean) val) ? 1L : 0L);
            } else if (val instanceof Integer || val instanceof Long) {
                prog.bindLong(idx, ((Number) val).longValue());
            } else if (val instanceof Number) {
                double d = ((Number) val).doubleValue();
                if (d == Math.rint(d) && !Double.isInfinite(d) && Math.abs(d) < 9e15) {
                    prog.bindLong(idx, (long) d);
                } else {
                    prog.bindDouble(idx, d);
                }
            } else {
                prog.bindString(idx, String.valueOf(val));
            }
        }
    }

    @JavascriptInterface
    public String sqlExec(String sql) {
        synchronized (dbLock) {
            try {
                SQLiteDatabase db = getDb();
                List<String> stmts = splitSqlStatements(sql);
                for (String s : stmts) {
                    String upper = s.trim().toUpperCase(Locale.ROOT);
                    if (upper.equals("BEGIN") || upper.equals("BEGIN TRANSACTION") || upper.equals("BEGIN IMMEDIATE")) {
                        db.beginTransaction();
                    } else if (upper.equals("COMMIT") || upper.equals("END TRANSACTION")) {
                        if (db.inTransaction()) {
                            db.setTransactionSuccessful();
                            db.endTransaction();
                        }
                    } else if (upper.equals("ROLLBACK")) {
                        if (db.inTransaction()) {
                            db.endTransaction();
                        }
                    } else {
                        db.execSQL(s);
                    }
                }
                return "{\"ok\":true}";
            } catch (Throwable t) {
                return errorJson(t);
            }
        }
    }

    @JavascriptInterface
    public String sqlAll(String sql, String paramsJson) {
        synchronized (dbLock) {
            Cursor cursor = null;
            try {
                SQLiteDatabase db = getDb();
                final JSONArray params = (paramsJson != null && !paramsJson.isEmpty())
                        ? new JSONArray(paramsJson)
                        : new JSONArray();
                cursor = db.rawQueryWithFactory((db1, masterQuery, editTable, query) -> {
                    try {
                        bindProgramParams(query, params);
                    } catch (Exception e) {
                        throw new RuntimeException(e);
                    }
                    return new SQLiteCursor(masterQuery, editTable, query);
                }, sql, null, null);

                JSONArray rows = new JSONArray();
                String[] colNames = cursor.getColumnNames();
                while (cursor.moveToNext()) {
                    JSONObject obj = new JSONObject();
                    for (int c = 0; c < colNames.length; c++) {
                        int type = cursor.getType(c);
                        switch (type) {
                            case Cursor.FIELD_TYPE_NULL:
                                obj.put(colNames[c], JSONObject.NULL);
                                break;
                            case Cursor.FIELD_TYPE_INTEGER:
                                obj.put(colNames[c], cursor.getLong(c));
                                break;
                            case Cursor.FIELD_TYPE_FLOAT:
                                obj.put(colNames[c], cursor.getDouble(c));
                                break;
                            case Cursor.FIELD_TYPE_STRING:
                            default:
                                obj.put(colNames[c], cursor.getString(c));
                                break;
                        }
                    }
                    rows.put(obj);
                }
                return rows.toString();
            } catch (Throwable t) {
                return errorJson(t);
            } finally {
                if (cursor != null) {
                    cursor.close();
                }
            }
        }
    }

    @JavascriptInterface
    public String sqlRun(String sql, String paramsJson) {
        synchronized (dbLock) {
            SQLiteStatement stmt = null;
            try {
                SQLiteDatabase db = getDb();
                JSONArray params = (paramsJson != null && !paramsJson.isEmpty())
                        ? new JSONArray(paramsJson)
                        : new JSONArray();
                stmt = db.compileStatement(sql);
                bindProgramParams(stmt, params);

                String upper = sql.trim().toUpperCase(Locale.ROOT);
                long lastId = 0L;
                int changes;
                if (upper.startsWith("INSERT")) {
                    long rowId = stmt.executeInsert();
                    if (rowId != -1L) {
                        lastId = rowId;
                        changes = 1;
                    } else {
                        changes = 0;
                    }
                } else {
                    changes = stmt.executeUpdateDelete();
                }
                JSONObject out = new JSONObject();
                out.put("ok", true);
                out.put("changes", changes);
                out.put("lastInsertRowid", lastId);
                return out.toString();
            } catch (Throwable t) {
                return errorJson(t);
            } finally {
                if (stmt != null) {
                    stmt.close();
                }
            }
        }
    }

    private SecretKey getOrCreateSecretKey() throws Exception {
        KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        if (ks.containsAlias(KEYSTORE_ALIAS)) {
            KeyStore.Entry entry = ks.getEntry(KEYSTORE_ALIAS, null);
            if (entry instanceof KeyStore.SecretKeyEntry) {
                return ((KeyStore.SecretKeyEntry) entry).getSecretKey();
            }
        }
        KeyGenerator kg = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        KeyGenParameterSpec spec = new KeyGenParameterSpec.Builder(
                KEYSTORE_ALIAS,
                KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT
        )
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build();
        kg.init(spec);
        return kg.generateKey();
    }

    @JavascriptInterface
    public boolean setSecureApiKey(String apiKey) {
        try {
            SharedPreferences prefs = activity.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            String trimmed = apiKey == null ? "" : apiKey.trim();
            if (trimmed.isEmpty()) {
                prefs.edit().remove(PREF_ENC_KEY).apply();
                return true;
            }
            SecretKey key = getOrCreateSecretKey();
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, key);
            byte[] iv = cipher.getIV();
            byte[] enc = cipher.doFinal(trimmed.getBytes(StandardCharsets.UTF_8));
            String combined = Base64.encodeToString(iv, Base64.NO_WRAP)
                    + ":"
                    + Base64.encodeToString(enc, Base64.NO_WRAP);
            prefs.edit().putString(PREF_ENC_KEY, combined).apply();
            return true;
        } catch (Throwable ignored) {
            return false;
        }
    }

    @JavascriptInterface
    public String getSecureApiKey() {
        try {
            SharedPreferences prefs = activity.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            String combined = prefs.getString(PREF_ENC_KEY, "");
            if (combined == null || combined.isEmpty() || !combined.contains(":")) {
                return "";
            }
            String[] parts = combined.split(":", 2);
            byte[] iv = Base64.decode(parts[0], Base64.NO_WRAP);
            byte[] enc = Base64.decode(parts[1], Base64.NO_WRAP);
            SecretKey key = getOrCreateSecretKey();
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(128, iv));
            byte[] plain = cipher.doFinal(enc);
            return new String(plain, StandardCharsets.UTF_8);
        } catch (Throwable ignored) {
            return "";
        }
    }

    private static boolean isAllowedLlmEndpoint(String urlStr) {
        try {
            URI uri = new URI(urlStr);
            String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
            String host = uri.getHost() == null ? "" : uri.getHost().toLowerCase(Locale.ROOT);
            if (host.isEmpty()) return false;
            if ("https".equals(scheme)) {
                return !"chrono.local".equals(host);
            }
            if ("http".equals(scheme)) {
                if ("localhost".equals(host) || "127.0.0.1".equals(host) || "::1".equals(host)) return true;
                if (host.startsWith("10.") || host.startsWith("192.168.")) return true;
                if (host.matches("^172\\.(1[6-9]|2[0-9]|3[0-1])\\..*")) return true;
            }
            return false;
        } catch (Exception e) {
            return false;
        }
    }

    @JavascriptInterface
    public void httpPostAsync(final String reqId, final String urlStr, final String headersJson, final String body, final int timeoutMs) {
        httpPool.execute(() -> {
            JSONObject out = new JSONObject();
            HttpURLConnection conn = null;
            try {
                if (!isAllowedLlmEndpoint(urlStr)) {
                    out.put("ok", false);
                    out.put("status", 0);
                    out.put("body", "");
                    out.put("error", "出于隐私与传输安全保护，公网 AI 接口必须使用 https://（仅局域网本地模型允许 http://）");
                    deliverHttpCallback(reqId, out.toString());
                    return;
                }
                URL url = new URL(urlStr);
                conn = (HttpURLConnection) url.openConnection();
                int safeTimeout = Math.max(5000, Math.min(timeoutMs, 120000));
                conn.setConnectTimeout(15000);
                conn.setReadTimeout(safeTimeout);
                conn.setRequestMethod("POST");
                conn.setDoInput(true);
                conn.setDoOutput(true);
                conn.setUseCaches(false);

                if (headersJson != null && !headersJson.isEmpty()) {
                    JSONObject hdrs = new JSONObject(headersJson);
                    Iterator<String> keys = hdrs.keys();
                    while (keys.hasNext()) {
                        String k = keys.next();
                        conn.setRequestProperty(k, hdrs.optString(k, ""));
                    }
                }

                byte[] payload = (body == null ? "" : body).getBytes(StandardCharsets.UTF_8);
                conn.setFixedLengthStreamingMode(payload.length);
                try (OutputStream os = conn.getOutputStream()) {
                    os.write(payload);
                    os.flush();
                }

                int status = conn.getResponseCode();
                InputStream is = (status >= 200 && status < 400) ? conn.getInputStream() : conn.getErrorStream();
                StringBuilder sb = new StringBuilder();
                if (is != null) {
                    try (BufferedReader br = new BufferedReader(new InputStreamReader(is, StandardCharsets.UTF_8))) {
                        char[] buf = new char[4096];
                        int n;
                        while ((n = br.read(buf)) != -1) {
                            sb.append(buf, 0, n);
                        }
                    }
                }
                out.put("ok", status >= 200 && status < 300);
                out.put("status", status);
                out.put("body", sb.toString());
            } catch (Throwable t) {
                try {
                    out.put("ok", false);
                    out.put("status", 0);
                    out.put("body", "");
                    out.put("error", t.getMessage() != null ? t.getMessage() : t.getClass().getSimpleName());
                } catch (Exception ignored) {
                }
            } finally {
                if (conn != null) {
                    conn.disconnect();
                }
            }
            deliverHttpCallback(reqId, out.toString());
        });
    }

    private void deliverHttpCallback(final String reqId, final String payloadJson) {
        webView.post(() -> {
            String js = "window.__CHRONO_HTTP_CB__ && window.__CHRONO_HTTP_CB__("
                    + JSONObject.quote(reqId) + "," + JSONObject.quote(payloadJson) + ");";
            webView.evaluateJavascript(js, null);
        });
    }

    @JavascriptInterface
    public boolean shareExportFile(final String filename, final String mimeType, final String content) {
        activity.runOnUiThread(() -> {
            try {
                Intent send = new Intent(Intent.ACTION_SEND);
                send.setType(mimeType != null && !mimeType.isEmpty() ? mimeType : "text/plain");
                send.putExtra(Intent.EXTRA_TITLE, filename);
                send.putExtra(Intent.EXTRA_SUBJECT, filename);
                send.putExtra(Intent.EXTRA_TEXT, content);
                activity.startActivity(Intent.createChooser(send, "导出 " + filename));
            } catch (Throwable ignored) {
            }
        });
        return true;
    }

    @JavascriptInterface
    public String createBackup() {
        synchronized (dbLock) {
            try {
                SQLiteDatabase db = getDb();
                Cursor c = db.rawQuery("PRAGMA wal_checkpoint(FULL)", null);
                if (c != null) c.close();

                File src = activity.getDatabasePath(DB_NAME);
                File backupDir = new File(activity.getFilesDir(), "backups");
                if (!backupDir.exists()) backupDir.mkdirs();

                String ts = new SimpleDateFormat("yyyy-MM-dd_HHmmss", Locale.US).format(new Date());
                String fileName = "chronocore_" + ts + ".db";
                File dst = new File(backupDir, fileName);

                try (FileInputStream fis = new FileInputStream(src);
                     FileOutputStream fos = new FileOutputStream(dst)) {
                    byte[] buf = new byte[8192];
                    int n;
                    while ((n = fis.read(buf)) != -1) {
                        fos.write(buf, 0, n);
                    }
                }

                File[] files = backupDir.listFiles((dir, name) -> name.startsWith("chronocore_") && name.endsWith(".db"));
                int total = 1;
                if (files != null && files.length > 20) {
                    Arrays.sort(files, (a, b) -> Long.compare(b.lastModified(), a.lastModified()));
                    for (int i = 20; i < files.length; i++) {
                        //noinspection ResultOfMethodCallIgnored
                        files[i].delete();
                    }
                    total = 20;
                } else if (files != null) {
                    total = files.length;
                }

                JSONObject out = new JSONObject();
                out.put("ok", true);
                out.put("file", fileName);
                out.put("size_kb", Math.round((dst.length() / 1024.0) * 10.0) / 10.0);
                out.put("total_backups", total);
                return out.toString();
            } catch (Throwable t) {
                return errorJson(t);
            }
        }
    }

    @JavascriptInterface
    public String listBackups() {
        try {
            File backupDir = new File(activity.getFilesDir(), "backups");
            JSONArray arr = new JSONArray();
            if (!backupDir.exists()) return arr.toString();
            File[] files = backupDir.listFiles((dir, name) -> name.startsWith("chronocore_") && name.endsWith(".db"));
            if (files == null) return arr.toString();
            Arrays.sort(files, (a, b) -> b.getName().compareTo(a.getName()));
            SimpleDateFormat iso = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss", Locale.US);
            for (File f : files) {
                JSONObject item = new JSONObject();
                item.put("file", f.getName());
                item.put("size_kb", Math.round((f.length() / 1024.0) * 10.0) / 10.0);
                item.put("created_at", iso.format(new Date(f.lastModified())));
                arr.put(item);
            }
            return arr.toString();
        } catch (Throwable t) {
            return errorJson(t);
        }
    }
}
