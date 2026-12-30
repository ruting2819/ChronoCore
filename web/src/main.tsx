// SPDX-FileCopyrightText: 2026 Ruting <ruting2819@gmail.com>
// SPDX-License-Identifier: Apache-2.0

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { initAlphaTheme } from './lib/theme';
import './index.css';
import App from './App';

(window as unknown as Record<string, unknown>).__CHRONOCORE_META__ = Object.freeze({
  app: 'ChronoCore',
  version: '2.4.0',
  author: 'Ruting',
  license: 'Apache-2.0',
});

initAlphaTheme();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
