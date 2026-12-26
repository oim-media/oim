/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { defineConfig } from 'vitest/config';

// Node, not a DOM: the engine must run in a Worker.
// 20 s: drawing whole alphabets passed the default 5 s on GitHub's runner and stopped the 1.52.4 release.
export default defineConfig({ test: { environment: 'node', testTimeout: 20_000 } });
