/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { extractOIM } from '../../../core/src/binary.js';
import {
  verifyMetadataSignature,
  validateOimMetadata,
  securityVerdict,
  isRefused,
  ALTERED_FILE_ERROR,
  keyExpiredForFile
} from './security.js';
import { registerTestKeys } from './keys.js';

self.onmessage = async function (e: MessageEvent) {
  const { id, blob, origin, testKeys } = e.data;
  registerTestKeys(testKeys);
  try {
    const extracted = await extractOIM(blob);
    if (!extracted.metadata) {
      self.postMessage({
        id,
        success: true,
        metadata: { layers: [] },
        isSigValid: false,
        security: 'no_metadata'
      });
      return;
    }

    const errs = validateOimMetadata(extracted.metadata);
    if (errs.length > 0) {
      throw new Error('Corrupted or tampered OIM file: ' + errs[0]);
    }

    const isSigned = !!(extracted.metadata.signature && extracted.metadata.key_version);
    const isSigValid = await verifyMetadataSignature(extracted.metadata, origin);
    const keyExpired = isSigned && isSigValid ? await keyExpiredForFile(extracted.metadata) : false;

    // Same verdict as the main thread (security.ts), on the ORIGINAL metadata.
    const security = securityVerdict({ isSigned, isSigValid, keyExpired, metadata: extracted.metadata, imageHash: extracted.imageHash });
    if (isRefused(security)) {
      self.postMessage({ id, success: false, refused: true, security, error: ALTERED_FILE_ERROR + ': ' + security });
      return;
    }

    if (!isSigValid || security === 'unsigned' || security === 'expired_key') {
      extracted.metadata = { layers: [] };
    }

    self.postMessage({
      id,
      success: true,
      metadata: extracted.metadata,
      isSigValid,
      security
    });
  } catch (err: any) {
    self.postMessage({
      id,
      success: false,
      error: err.message || String(err)
    });
  }
};
export {};
