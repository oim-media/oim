// Copyright (c) 2026 Xue Studios LLC
// SPDX-License-Identifier: Apache-2.0

import 'package:flutter/foundation.dart';

import 'binary/oim_extractor.dart';
import 'security/keys.dart';
import 'security/verify.dart';
import 'ui/embedded_fonts.dart';
import 'v2/v2_adapter.dart';

/// Thrown when an altered file is refused.
class OimRefusedException implements Exception {
  final OimSecurityStatus status;
  const OimRefusedException(this.status);

  @override
  String toString() => 'OIM file refused: ${status.name}';
}

/// A file already read and verified, ready to paint.
class OimFile {
  final OimExtractionResult result;

  /// Null when the signature was not checked.
  final OimSecurityStatus? status;

  /// The metadata as the player paints it.
  final Map<String, dynamic> scene;
  final Map<String, List<Uint8List>> fonts;

  /// About the bytes it holds in memory.
  final int weight;

  const OimFile._(this.result, this.status, this.scene, this.fonts, this.weight);

  // Every value has a cost of its own: a file of many small ones holds far more than its text.
  static int _heldBy(Object? v) => switch (v) {
        String() => 32 + v.length * 2,
        List() => v.fold(64, (n, x) => n + _heldBy(x)),
        Map() => v.entries.fold(64, (n, e) => n + _heldBy(e.key) + _heldBy(e.value)),
        _ => 16,
      };

  Uint8List get bytes => result.imageBytes;

  double get width => _side('natural_width') ?? 800;
  double get height => _side('natural_height') ?? 600;

  double? _side(String key) {
    final canvas = scene['canvas'];
    final v = canvas is Map ? canvas[key] : null;
    return v is num && v > 0 ? v.toDouble() : null;
  }

  /// Reads and verifies [bytes] on this isolate. An altered file throws an [OimRefusedException].
  factory OimFile.read(
    Uint8List bytes, {
    bool verifySignature = true,
    List<OimPublicKey> keys = oimEmbeddedKeys,
    void Function(OimSecurityStatus)? onStatus,
    Set<String>? knownFonts,
  }) {
    final result = extractOIM(bytes);
    OimSecurityStatus? status;
    if (verifySignature) {
      status = verifyOim(result, keys: keys);
      onStatus?.call(status);
      if (isRefused(status)) throw OimRefusedException(status);
    }
    final scene = normalizeV2Metadata(result.metadata);
    final fonts = unwrapFonts(scene['fonts'] as List<dynamic>?, knownFonts ?? loadedFonts);
    final sfnts = fonts.values.expand((faces) => faces).fold(0, (n, f) => n + f.length);
    return OimFile._(result, status, scene, fonts, bytes.length + _heldBy(scene) + sfnts);
  }

  /// As [OimFile.read], away from the interface's isolate: no frame waits for it.
  static Future<OimFile> load(Uint8List bytes, {bool verifySignature = true, List<OimPublicKey> keys = oimEmbeddedKeys}) {
    final known = loadedFonts;
    return compute((b) => OimFile.read(b, verifySignature: verifySignature, keys: keys, knownFonts: known), bytes);
  }
}
