import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const DUAL_PREVIEW_HTML = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>ChronoCore Release · 方屏与窄屏双视口调试台</title>
  <style>
    :root {
      --bg: #111318;
      --surface: #1a1d24;
      --border: #2c313c;
      --fg: #e5e7eb;
      --fg-muted: #9ca3af;
      --accent: #3b82f6;
      --accent-hover: #2563eb;
      --badge-bg: #232833;
    }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      min-height: 100%;
      background: var(--bg);
      color: var(--fg);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
      font-size: 13px;
    }
    .topbar {
      min-height: 44px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 6px 14px;
      background: var(--surface);
      border-bottom: 1px solid var(--border);
      position: sticky;
      top: 0;
      z-index: 20;
      flex-wrap: wrap;
    }
    .brand-group {
      display: flex;
      align-items: center;
      gap: 10px;
      min-width: 0;
    }
    .brand {
      font-weight: 600;
      white-space: nowrap;
    }
    .badge {
      background: var(--badge-bg);
      border: 1px solid var(--border);
      border-radius: 6px;
      padding: 2px 8px;
      font-size: 12px;
      color: var(--fg-muted);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .controls {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
    }
    .btn, .select {
      appearance: none;
      border: 1px solid var(--border);
      background: #232833;
      color: var(--fg);
      border-radius: 6px;
      padding: 4px 10px;
      font-size: 12px;
      line-height: 1.4;
      cursor: pointer;
      white-space: nowrap;
      transition: background 120ms ease, opacity 120ms ease;
    }
    .select {
      padding-right: 12px;
      font-variant-numeric: tabular-nums;
    }
    .btn:hover:not(:disabled), .select:hover { background: #2d3442; }
    .btn:disabled { opacity: 0.55; cursor: not-allowed; }
    .btn-primary {
      background: var(--accent);
      border-color: var(--accent);
      color: #fff;
    }
    .btn-primary:hover:not(:disabled) { background: var(--accent-hover); }
    .btn-danger {
      background: transparent;
      border-color: #7f1d1d;
      color: #fca5a5;
    }
    .btn-danger:hover:not(:disabled) { background: #450a0a; }
    .btn-seg.active {
      background: #334155;
      border-color: #64748b;
      color: #fff;
    }
    .sep {
      width: 1px;
      height: 18px;
      background: var(--border);
      margin: 0 2px;
    }
    .stage-wrap {
      min-height: calc(100vh - 44px);
      overflow: auto;
      padding: 18px 20px 28px;
      display: flex;
      justify-content: center;
      align-items: flex-start;
    }
    .stage {
      display: flex;
      align-items: flex-start;
      gap: 28px;
      flex-wrap: nowrap;
    }
    .device {
      display: flex;
      flex-direction: column;
      gap: 8px;
      flex-shrink: 0;
    }
    .device-head {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 12px;
      padding: 0 4px;
      font-size: 12px;
      color: var(--fg-muted);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .device-head strong {
      color: var(--fg);
      font-weight: 600;
    }
    .frame-shell {
      background: #0b0d11;
      border: 1px solid #374151;
      border-radius: 14px;
      padding: 6px;
      box-shadow: 0 12px 32px rgba(0, 0, 0, 0.45);
    }
    .frame-viewport {
      overflow: hidden;
      border-radius: 9px;
      background: #0f1115;
    }
    .frame-viewport iframe {
      display: block;
      border: 0;
      background: #fff;
      transform-origin: top left;
    }
    .toast {
      position: fixed;
      right: 16px;
      bottom: 16px;
      background: #1f2937;
      border: 1px solid #374151;
      color: #f3f4f6;
      border-radius: 8px;
      padding: 8px 14px;
      font-size: 12px;
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.4);
      opacity: 0;
      transform: translateY(8px);
      pointer-events: none;
      transition: opacity 160ms ease, transform 160ms ease;
      z-index: 50;
    }
    .toast.show { opacity: 1; transform: translateY(0); }
    .toast.ok { border-color: #15803d; }
    .toast.err { border-color: #b91c1c; }
  </style>
</head>
<body>
  <header class="topbar">
    <div class="brand-group">
      <span class="brand">ChronoCore Release · 方屏与窄屏双视口</span>
      <span class="badge" id="statusBadge">沙盒状态读取中…</span>
    </div>
    <div class="controls">
      <button class="btn btn-primary" id="btnSeed">灌入脱敏演示数据</button>
      <button class="btn btn-danger" id="btnReset">清空为空库</button>
      <span class="sep"></span>
      <button class="btn btn-seg active" data-narrow="360x800">360×800</button>
      <button class="btn btn-seg" data-narrow="390x844">390×844</button>
      <span class="sep"></span>
      <button class="btn btn-seg active" data-mode="comfort">等比舒适(1.25×)</button>
      <button class="btn btn-seg" data-mode="physical">真机物理(1:1)</button>
      <button class="btn btn-seg" data-mode="css">等CSS像素(100%)</button>
      <select class="select" id="pcPpiSelect" title="电脑屏幕等效 CSS DPI 校准">
        <option value="96" selected>96 dpi 标准桌面</option>
        <option value="110">110 dpi 便携本</option>
        <option value="125">125 dpi 高分屏</option>
      </select>
      <span class="sep"></span>
      <button class="btn" id="btnReload">刷新双屏</button>
    </div>
  </header>

  <main class="stage-wrap">
    <div class="stage" id="stage">
      <section class="device">
        <div class="device-head">
          <strong>折叠方屏 · 683×637</strong>
          <span id="squareMeta">10.8×10.1cm · 缩放 75%</span>
        </div>
        <div class="frame-shell">
          <div class="frame-viewport" id="viewportSquare">
            <iframe id="frameSquare" title="折叠方屏 683x637" src="/" width="683" height="637"></iframe>
          </div>
        </div>
      </section>

      <section class="device">
        <div class="device-head">
          <strong id="narrowLabel">标准窄屏 · 360×800</strong>
          <span id="narrowMeta">6.9×15.2cm · 缩放 90%</span>
        </div>
        <div class="frame-shell">
          <div class="frame-viewport" id="viewportNarrow">
            <iframe id="frameNarrow" title="标准窄屏" src="/" width="360" height="800"></iframe>
          </div>
        </div>
      </section>
    </div>
  </main>

  <div class="toast" id="toast"></div>

  <script>
    const SQUARE_SPEC = {
      w: 683,
      h: 637,
      deviceCssPpi: 160,
      sizeCm: '10.8×10.1cm',
    };

    const NARROW_SPECS = {
      '360x800': { w: 360, h: 800, deviceCssPpi: 133.33, sizeCm: '6.9×15.2cm' },
      '390x844': { w: 390, h: 844, deviceCssPpi: 153.33, sizeCm: '6.5×14.0cm' },
    };

    const viewportSquare = document.getElementById('viewportSquare');
    const viewportNarrow = document.getElementById('viewportNarrow');
    const frameSquare = document.getElementById('frameSquare');
    const frameNarrow = document.getElementById('frameNarrow');
    const squareMeta = document.getElementById('squareMeta');
    const narrowLabel = document.getElementById('narrowLabel');
    const narrowMeta = document.getElementById('narrowMeta');
    const pcPpiSelect = document.getElementById('pcPpiSelect');
    const statusBadge = document.getElementById('statusBadge');
    const btnSeed = document.getElementById('btnSeed');
    const btnReset = document.getElementById('btnReset');
    const btnReload = document.getElementById('btnReload');
    const toast = document.getElementById('toast');

    let currentNarrowKey = '360x800';
    let currentMode = 'comfort'; // 'comfort' | 'physical' | 'css'
    let toastTimer = null;

    function calcScale(deviceCssPpi, pcCssPpi, mode) {
      if (mode === 'css') return 1;
      const mult = mode === 'comfort' ? 1.25 : 1.0;
      return (pcCssPpi / deviceCssPpi) * mult;
    }

    function applyDeviceFrame(viewportEl, frameEl, metaEl, spec, pcCssPpi, mode) {
      const scale = calcScale(spec.deviceCssPpi, pcCssPpi, mode);
      const visW = Math.round(spec.w * scale);
      const visH = Math.round(spec.h * scale);
      const pct = Math.round(scale * 100);
      frameEl.setAttribute('width', String(spec.w));
      frameEl.setAttribute('height', String(spec.h));
      frameEl.style.width = spec.w + 'px';
      frameEl.style.height = spec.h + 'px';
      frameEl.style.transform = scale === 1 ? 'none' : 'scale(' + scale.toFixed(4) + ')';
      viewportEl.style.width = visW + 'px';
      viewportEl.style.height = visH + 'px';
      metaEl.textContent = spec.sizeCm + ' · 缩放 ' + pct + '%';
    }

    function updateLayout() {
      const pcCssPpi = Number(pcPpiSelect.value) || 96;
      const narrowSpec = NARROW_SPECS[currentNarrowKey] || NARROW_SPECS['360x800'];
      applyDeviceFrame(viewportSquare, frameSquare, squareMeta, SQUARE_SPEC, pcCssPpi, currentMode);
      applyDeviceFrame(viewportNarrow, frameNarrow, narrowMeta, narrowSpec, pcCssPpi, currentMode);
      narrowLabel.textContent = '标准窄屏 · ' + narrowSpec.w + '×' + narrowSpec.h;
    }

    function showToast(msg, kind) {
      toast.textContent = msg;
      toast.className = 'toast show ' + (kind || '');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => { toast.className = 'toast'; }, 2800);
    }

    function reloadFrames() {
      const ts = Date.now();
      frameSquare.src = '/?dual_ts=' + ts;
      frameNarrow.src = '/?dual_ts=' + ts;
    }

    async function refreshStatus() {
      try {
        const res = await fetch('/api/_sandbox/status');
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const data = await res.json();
        const c = data.counts || {};
        statusBadge.textContent =
          data.db_file + ' · 任务 ' + (c.tasks ?? 0) +
          ' / 备忘 ' + (c.memos ?? 0) +
          ' / 倒计时 ' + (c.countdowns ?? 0) +
          ' / 提案 ' + (c.proposals ?? 0);
      } catch (err) {
        statusBadge.textContent = '沙盒接口未就绪';
      }
    }

    async function callSandbox(url, btn, okText) {
      btnSeed.disabled = true;
      btnReset.disabled = true;
      const oldText = btn.textContent;
      btn.textContent = '处理中…';
      try {
        const res = await fetch(url, { method: 'POST' });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || ('HTTP ' + res.status));
        await refreshStatus();
        reloadFrames();
        showToast(okText, 'ok');
      } catch (err) {
        showToast('操作失败：' + (err.message || err), 'err');
      } finally {
        btn.textContent = oldText;
        btnSeed.disabled = false;
        btnReset.disabled = false;
      }
    }

    btnSeed.addEventListener('click', () => {
      callSandbox('/api/_sandbox/seed-demo', btnSeed, '已灌入脱敏演示数据并刷新双屏');
    });

    btnReset.addEventListener('click', () => {
      if (!confirm('确认清空沙盒库 release-dev.db 为纯空库？（不会影响主库 chronocore.db）')) return;
      try { localStorage.removeItem('cc_onboarding_dismissed_v1'); } catch {}
      callSandbox('/api/_sandbox/reset-empty', btnReset, '已清空为纯空库并刷新双屏');
    });

    btnReload.addEventListener('click', () => {
      reloadFrames();
      refreshStatus();
    });

    document.querySelectorAll('[data-narrow]').forEach((el) => {
      el.addEventListener('click', () => {
        document.querySelectorAll('[data-narrow]').forEach((x) => x.classList.remove('active'));
        el.classList.add('active');
        currentNarrowKey = el.getAttribute('data-narrow') || '360x800';
        updateLayout();
      });
    });

    document.querySelectorAll('[data-mode]').forEach((el) => {
      el.addEventListener('click', () => {
        document.querySelectorAll('[data-mode]').forEach((x) => x.classList.remove('active'));
        el.classList.add('active');
        currentMode = el.getAttribute('data-mode') || 'comfort';
        updateLayout();
      });
    });

    pcPpiSelect.addEventListener('change', updateLayout);

    updateLayout();
    refreshStatus();
  </script>
</body>
</html>`;

const DUAL_ROUTES = new Set(['/dual', '/dual/', '/__dual', '/__dual/', '/__dual__', '/__dual__/']);

function editionHtmlPlugin(isGlobal: boolean): Plugin {
  return {
    name: 'chronocore-edition-html',
    transformIndexHtml(html) {
      if (!isGlobal) return html;
      return html
        .replace('<html lang="zh-CN">', '<html lang="en">')
        .replace(
          '<title>ChronoCore · 日历与规划</title>',
          '<title>ChronoCore · Offline Calendar & AI Planner</title>'
        );
    },
  };
}

function dualPreviewPlugin(): Plugin {
  return {
    name: 'chronocore-dual-preview',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const reqPath = (req.url || '').split('?')[0];
        if (DUAL_ROUTES.has(reqPath)) {
          res.statusCode = 200;
          res.setHeader('Content-Type', 'text/html; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store');
          res.end(DUAL_PREVIEW_HTML);
          return;
        }
        next();
      });
    },
  };
}

const port = Number(process.env.VITE_PORT || 5174);
const apiTarget = process.env.VITE_API_TARGET || 'http://127.0.0.1:3890';

export default defineConfig(({ mode }) => {
  const isGlobal = process.env.VITE_EDITION === 'global' || mode === 'global';
  const edition = isGlobal ? 'global' : 'cn';
  return {
    base: '/',
    define: {
      'import.meta.env.VITE_EDITION': JSON.stringify(edition),
    },
    build: {
      outDir: isGlobal ? 'dist-global' : 'dist',
      emptyOutDir: true,
    },
    plugins: [react(), tailwindcss(), editionHtmlPlugin(isGlobal), dualPreviewPlugin()],
    server: {
      host: '127.0.0.1',
      port,
      fs: {
        allow: ['..'],
      },
      proxy: {
        '/api': {
          target: apiTarget,
          changeOrigin: true,
        },
      },
    },
  };
});
