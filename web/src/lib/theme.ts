import { useEffect, useState } from 'react';
import { IS_GLOBAL } from './edition';

export type AlphaThemeId = 'obsidian-slate' | 'warm-paper' | 'mist-blue' | 'everforest' | 'warm-charcoal';

export interface AlphaThemeOption {
  id: AlphaThemeId;
  name: string;
  mode: 'dark' | 'light';
  bg: string;
  primary: string;
}

export const ALPHA_THEMES: AlphaThemeOption[] = [
  { id: 'obsidian-slate', name: IS_GLOBAL ? 'Obsidian Slate' : '曜石青灰', mode: 'dark', bg: '#151922', primary: '#7aa2f7' },
  { id: 'warm-paper', name: IS_GLOBAL ? 'Warm Paper' : '暖纸米白', mode: 'light', bg: '#f5f0e6', primary: '#b8662a' },
  { id: 'mist-blue', name: IS_GLOBAL ? 'Mist Blue' : '雾蓝浅境', mode: 'light', bg: '#edf2f8', primary: '#2b6be6' },
  { id: 'everforest', name: IS_GLOBAL ? 'Everforest' : '森绿深林', mode: 'dark', bg: '#1b221e', primary: '#8cc486' },
  { id: 'warm-charcoal', name: IS_GLOBAL ? 'Warm Charcoal' : '暖炭琥珀', mode: 'dark', bg: '#1e1a17', primary: '#e0a458' },
];

const THEME_META: Record<AlphaThemeId, { mode: 'dark' | 'light'; bg: string }> = {
  'obsidian-slate': { mode: 'dark', bg: '#151922' },
  'warm-paper': { mode: 'light', bg: '#f5f0e6' },
  'mist-blue': { mode: 'light', bg: '#edf2f8' },
  'everforest': { mode: 'dark', bg: '#1b221e' },
  'warm-charcoal': { mode: 'dark', bg: '#1e1a17' },
};

interface ThemeState {
  themeId: AlphaThemeId;
  isDark: boolean;
  scale: number;
  borderPct: number;
}

const listeners = new Set<(s: ThemeState) => void>();
let applyingTheme = false;
let themeObserver: MutationObserver | null = null;
let currentState: ThemeState = { themeId: 'obsidian-slate', isDark: true, scale: 1, borderPct: 7 };
let initialized = false;

declare global {
  interface Window {
    __ALPHA_SET_THEME__?: (themeId?: string, scale?: number | string, borderPct?: number | string) => void;
  }
}

function normalizeThemeId(id: string | null | undefined): AlphaThemeId {
  return id && id in THEME_META ? (id as AlphaThemeId) : 'obsidian-slate';
}

export function applyAlphaTheme(themeId?: string | null, scale?: number | string | null, borderPct?: number | string | null) {
  const t = normalizeThemeId(themeId);
  const meta = THEME_META[t];
  const d = document.documentElement;
  applyingTheme = true;
  if (d.getAttribute('data-ext-theme') !== t) {
    d.setAttribute('data-ext-theme', t);
  }
  const wantDark = meta.mode === 'dark';
  if (d.classList.contains('dark') !== wantDark) {
    d.classList.toggle('dark', wantDark);
  }
  if (d.style.colorScheme !== meta.mode) {
    d.style.colorScheme = meta.mode;
  }

  const metaEl = document.querySelector('meta[name="theme-color"]');
  if (metaEl && metaEl.getAttribute('content') !== meta.bg) {
    metaEl.setAttribute('content', meta.bg);
  }

  let nextScale = currentState.scale;
  const parsedScale = Number(scale);
  if (scale !== undefined && scale !== null && scale !== '' && Number.isFinite(parsedScale) && parsedScale >= 0.7 && parsedScale <= 2.0) {
    nextScale = parsedScale;
    const scaleFixed = parsedScale.toFixed(2);
    if (d.style.getPropertyValue('--ext-scale') !== scaleFixed) {
      d.style.setProperty('--ext-scale', scaleFixed);
    }
    const nextFontSize = `${parsedScale * 100}%`;
    if (d.style.fontSize !== nextFontSize) {
      d.style.fontSize = nextFontSize;
    }
    try { localStorage.setItem('cptr_ext_scale', scaleFixed); } catch {}
  }

  let nextBorderPct = currentState.borderPct;
  const parsedBorder = Number(borderPct);
  if (borderPct !== undefined && borderPct !== null && borderPct !== '' && Number.isFinite(parsedBorder) && parsedBorder >= 2 && parsedBorder <= 14) {
    nextBorderPct = Math.round(parsedBorder);
    const borderVal = `${nextBorderPct}%`;
    if (d.style.getPropertyValue('--ext-border-pct') !== borderVal) {
      d.style.setProperty('--ext-border-pct', borderVal);
    }
    try { localStorage.setItem('cptr_ext_border', String(nextBorderPct)); } catch {}
  }

  try { localStorage.setItem('cptr_ext_theme', t); } catch {}
  themeObserver?.takeRecords();
  applyingTheme = false;

  const changed =
    currentState.themeId !== t ||
    currentState.isDark !== (meta.mode === 'dark') ||
    currentState.scale !== nextScale ||
    currentState.borderPct !== nextBorderPct;
  currentState = { themeId: t, isDark: meta.mode === 'dark', scale: nextScale, borderPct: nextBorderPct };
  if (changed) {
    listeners.forEach((fn) => fn(currentState));
  }
}

export function initAlphaTheme() {
  if (initialized) return;
  initialized = true;

  window.__ALPHA_SET_THEME__ = (themeId, scale, borderPct) => applyAlphaTheme(themeId, scale, borderPct);
  window.addEventListener('message', (ev) => {
    const data = ev?.data as { type?: string; theme?: string; scale?: number | string; border?: number | string } | undefined;
    if (data && data.type === 'ALPHA_SET_THEME') {
      applyAlphaTheme(data.theme, data.scale, data.border);
    }
  });

  const params = new URLSearchParams(location.search);
  let savedTheme: string | null = null;
  let savedScale: string | null = null;
  let savedBorder: string | null = null;
  try {
    savedTheme = localStorage.getItem('cptr_ext_theme');
    savedScale = localStorage.getItem('cptr_ext_scale');
    savedBorder = localStorage.getItem('cptr_ext_border');
  } catch {}
  const existingTheme = document.documentElement.getAttribute('data-ext-theme');
  const existingScale = document.documentElement.style.getPropertyValue('--ext-scale');
  applyAlphaTheme(
    params.get('theme') || (existingTheme && existingTheme in THEME_META ? existingTheme : '') || savedTheme || 'obsidian-slate',
    params.get('scale') || existingScale || savedScale || undefined,
    params.get('border') || savedBorder || undefined
  );

  themeObserver = new MutationObserver(() => {
    if (applyingTheme) return;
    const d = document.documentElement;
    const attrTheme = d.getAttribute('data-ext-theme');
    const inlineScale = d.style.getPropertyValue('--ext-scale').trim();
    const inlineBorder = d.style.getPropertyValue('--ext-border-pct').trim().replace(/%$/, '');
    const themeChanged = Boolean(attrTheme && attrTheme in THEME_META && attrTheme !== currentState.themeId);
    const scaleNum = inlineScale ? Number(inlineScale) : NaN;
    const scaleChanged = Number.isFinite(scaleNum) && Math.abs(scaleNum - currentState.scale) > 0.001;
    const borderNum = inlineBorder ? Number(inlineBorder) : NaN;
    const borderChanged = Number.isFinite(borderNum) && Math.round(borderNum) !== currentState.borderPct;
    if (themeChanged || scaleChanged || borderChanged) {
      applyAlphaTheme(
        themeChanged ? attrTheme : currentState.themeId,
        scaleChanged ? scaleNum : undefined,
        borderChanged ? borderNum : undefined
      );
    }
  });
  themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-ext-theme', 'style'] });
}

export function useAlphaTheme(): ThemeState {
  const [state, setState] = useState<ThemeState>(currentState);
  useEffect(() => {
    const cb = (s: ThemeState) => setState(s);
    listeners.add(cb);
    setState(currentState);
    return () => { listeners.delete(cb); };
  }, []);
  return state;
}
