/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { defineConfig } from 'vitest/config';

// Node, not a DOM: the engine must run in a Worker.
export default defineConfig({ test: { environment: 'node' } });
