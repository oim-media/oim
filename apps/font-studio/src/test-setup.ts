/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { configure } from '@testing-library/react';

/** The real engine can take longer than the default second of `waitFor` on a busy computer. */
configure({ asyncUtilTimeout: 10_000 });

/** The app asks its own address whether there are agent fonts: in the tests, as in a copy run at home, there are none. */
globalThis.fetch = async () => new Response('', { status: 404, headers: { 'Content-Type': 'text/plain' } });
