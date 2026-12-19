/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
// UI fonts ship with the app: no third-party stylesheet.
import '@fontsource/asap/400.css';
import '@fontsource/asap/500.css';
import '@fontsource/asap/600.css';
import '@fontsource/asap/700.css';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/500.css';
import { createRoot } from 'react-dom/client';
import { applyThemeToDocument, readStoredTheme } from './engine/theme';
import App from './App';
import './index.css';

// Apply persisted theme before first React paint to avoid flash
applyThemeToDocument(readStoredTheme());

createRoot(document.getElementById('root')!).render(<App />);
