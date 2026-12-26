// Copyright (c) 2026 Xue Studios LLC
// SPDX-License-Identifier: Apache-2.0

import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart';

/// A work shown still, as a picture: its images decode at the size they are seen, and it says when
/// everything that arrives late (pictures, fonts, tiles) has been painted.
class StillWork {
  final double pixelRatio;
  final VoidCallback onReady;
  final _providers = <ImageProvider>{};
  int _waiting = 0;
  bool closed = false;

  StillWork({required this.pixelRatio, required this.onReady});

  void hold() => _waiting++;

  void release() {
    _waiting--;
    check();
  }

  bool get ready => _waiting == 0 && !closed;

  /// Tells the host once nothing is on its way.
  void check() {
    if (ready) onReady();
  }

  void waitFor(Future<void> f) {
    hold();
    f.then((_) => release(), onError: (_) => release());
  }

  /// Frees the decoded images: the host has its own picture of the whole work.
  void dropPictures() {
    for (final p in _providers) {
      p.evict();
    }
    _providers.clear();
  }

  static StillWork? of(BuildContext context) => context.getInheritedWidgetOfExactType<StillScope>()?.work;
}

class StillScope extends InheritedWidget {
  final StillWork work;
  const StillScope({super.key, required this.work, required super.child});

  @override
  bool updateShouldNotify(StillScope old) => work != old.work;
}

/// Holds the [StillWork] above it, if any, until [builder]'s `done` is called or it leaves the tree.
class Awaited extends StatefulWidget {
  final Widget Function(BuildContext context, VoidCallback done) builder;
  const Awaited({super.key, required this.builder});

  @override
  State<Awaited> createState() => _AwaitedState();
}

class _AwaitedState extends State<Awaited> {
  StillWork? _work;

  @override
  void initState() {
    super.initState();
    _work = StillWork.of(context)?..hold();
  }

  void _done() {
    final w = _work;
    _work = null;
    w?.release();
  }

  @override
  void dispose() {
    _done();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => widget.builder(context, _done);
}

/// An image of the file. In a still work it decodes at the size it is seen at ([zoom] included);
/// anywhere else whole, because the host may zoom in.
class OimPicture extends StatelessWidget {
  final Uint8List? bytes;
  final String? url;
  final BoxFit fit;
  final Alignment alignment;
  final double zoom;
  final bool gapless;
  final ImageErrorWidgetBuilder? errorBuilder;
  const OimPicture({super.key, this.bytes, this.url, required this.fit, this.alignment = Alignment.center, this.zoom = 1, this.gapless = true, this.errorBuilder});

  @override
  Widget build(BuildContext context) {
    final whole = bytes != null ? MemoryImage(bytes!) as ImageProvider : NetworkImage(url!);
    final still = StillWork.of(context);
    if (still == null) return _image(whole, null);
    return LayoutBuilder(builder: (context, box) {
      final k = still.pixelRatio * zoom;
      final data = bytes;
      final provider = data != null && box.maxWidth.isFinite && box.maxHeight.isFinite
          ? SeenSizeImage(data, _step(box.maxWidth * k), _step(box.maxHeight * k))
          : whole;
      still._providers.add(provider);
      return Awaited(builder: (_, done) => _image(provider, done));
    });
  }

  // In steps, so a box that differs by a pixel does not decode again.
  static int _step(double px) => (px / 64).ceil() * 64;

  Widget _image(ImageProvider provider, VoidCallback? done) => Image(
        image: provider,
        fit: fit,
        alignment: alignment,
        gaplessPlayback: gapless,
        frameBuilder: done == null
            ? null
            : (_, child, frame, sync) {
                if (frame != null || sync) done();
                return child;
              },
        errorBuilder: errorBuilder == null && done == null
            ? null
            : (c, e, s) {
                done?.call();
                return errorBuilder?.call(c, e, s) ?? const SizedBox.shrink();
              },
      );
}

/// [bytes] decoded just large enough to cover [width] by [height] pixels, and never enlarged.
@immutable
class SeenSizeImage extends ImageProvider<SeenSizeImage> {
  final Uint8List bytes;
  final int width, height;
  const SeenSizeImage(this.bytes, this.width, this.height);

  @override
  Future<SeenSizeImage> obtainKey(ImageConfiguration configuration) => SynchronousFuture(this);

  @override
  ImageStreamCompleter loadImage(SeenSizeImage key, ImageDecoderCallback decode) =>
      MultiFrameImageStreamCompleter(codec: _load(decode), scale: 1, debugLabel: 'oim picture');

  Future<ui.Codec> _load(ImageDecoderCallback decode) async => decode(
        await ui.ImmutableBuffer.fromUint8List(bytes),
        getTargetSize: (w, h) {
          final k = math.max(width / w, height / h);
          return k >= 1 ? ui.TargetImageSize(width: w, height: h) : ui.TargetImageSize(width: (w * k).ceil(), height: (h * k).ceil());
        },
      );

  @override
  bool operator ==(Object other) =>
      other is SeenSizeImage && identical(other.bytes, bytes) && other.width == width && other.height == height;

  @override
  int get hashCode => Object.hash(identityHashCode(bytes), width, height);
}
