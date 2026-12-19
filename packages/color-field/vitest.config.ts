/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { defineConfig } from "vitest/config";

export default defineConfig({ test: { environment: "happy-dom", setupFiles: ["src/test-setup.ts"] } });
