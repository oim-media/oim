// Copyright (c) 2026 Xue Studios LLC
// SPDX-License-Identifier: Apache-2.0

import 'dart:io';
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart' show rootBundle;

import '../oim_cache.dart';
import '../oim_file.dart';
import 'localized_content.dart';
import 'oim_player.dart';
import 'picture.dart';

/// Shows a `.oim` as [Image] shows a picture: give it where the file is, and it fetches, verifies, keeps and paints it.
///
/// Still by default, and then it costs what a picture costs: once painted, its layers are let go and one image stays.
/// With [interactive] it moves and answers taps.
class OimImage extends StatefulWidget {
  final Object _key;
  final Future<OimFile> Function() _load;

  final double? width, height;

  /// How the work fits its box, as in [Image.fit].
  final BoxFit fit;
  final AlignmentGeometry alignment;

  /// True plays the animations and answers taps, hovers and page states.
  final bool interactive;

  /// The app's language when unset; a file that lacks it shows its own.
  final String? language;
  final String? palette;

  /// Read by screen readers; the file's own description when unset.
  final String? semanticLabel;
  final bool excludeFromSemantics;

  /// Shown while the file arrives. Nothing by default.
  final WidgetBuilder? loadingBuilder;

  /// Shown when it cannot: no connection, not an `.oim`, or altered (`OimRefusedException`). Nothing by default.
  final Widget Function(BuildContext context, Object error)? errorBuilder;

  /// A file on the web. It is kept in memory and on disk; with [headers], only in memory.
  OimImage.network(
    String url, {
    super.key,
    Map<String, String>? headers,
    this.width,
    this.height,
    this.fit = BoxFit.contain,
    this.alignment = Alignment.center,
    this.interactive = false,
    this.language,
    this.palette,
    this.semanticLabel,
    this.excludeFromSemantics = false,
    this.loadingBuilder,
    this.errorBuilder,
  })  : _key = OimCache.networkKey(url, headers),
        _load = (() => OimCache.instance.network(url, headers: headers));

  /// A file declared in the app's `pubspec.yaml`.
  OimImage.asset(
    String name, {
    super.key,
    AssetBundle? bundle,
    String? package,
    this.width,
    this.height,
    this.fit = BoxFit.contain,
    this.alignment = Alignment.center,
    this.interactive = false,
    this.language,
    this.palette,
    this.semanticLabel,
    this.excludeFromSemantics = false,
    this.loadingBuilder,
    this.errorBuilder,
  })  : _key = _assetKey(name, package, bundle),
        _load = (() => OimCache.instance.load(_assetKey(name, package, bundle), () async {
              final data = await (bundle ?? rootBundle).load(package == null ? name : 'packages/$package/$name');
              return data.buffer.asUint8List(data.offsetInBytes, data.lengthInBytes);
            }));

  /// A file on the device.
  OimImage.file(
    File file, {
    super.key,
    this.width,
    this.height,
    this.fit = BoxFit.contain,
    this.alignment = Alignment.center,
    this.interactive = false,
    this.language,
    this.palette,
    this.semanticLabel,
    this.excludeFromSemantics = false,
    this.loadingBuilder,
    this.errorBuilder,
  })  : _key = 'file ${file.path}',
        _load = (() => OimCache.instance.load('file ${file.path}', file.readAsBytes));

  /// Bytes you already have. Pass the same list on every build: another one is read again.
  OimImage.memory(
    Uint8List bytes, {
    super.key,
    this.width,
    this.height,
    this.fit = BoxFit.contain,
    this.alignment = Alignment.center,
    this.interactive = false,
    this.language,
    this.palette,
    this.semanticLabel,
    this.excludeFromSemantics = false,
    this.loadingBuilder,
    this.errorBuilder,
  })  : _key = ObjectKey(bytes),
        _load = (() => OimCache.instance.load(ObjectKey(bytes), () async => bytes));

  static String _assetKey(String name, String? package, AssetBundle? bundle) =>
      'asset ${bundle == null ? '' : identityHashCode(bundle)} ${package ?? ''} $name';

  @override
  State<OimImage> createState() => _OimImageState();
}

class _OimImageState extends State<OimImage> {
  OimFile? _file;
  Object? _error;
  int _turn = 0;

  @override
  void initState() {
    super.initState();
    _start();
  }

  @override
  void didUpdateWidget(OimImage old) {
    super.didUpdateWidget(old);
    if (old._key != widget._key) _start();
  }

  void _start() {
    final turn = ++_turn;
    final key = widget._key;
    _error = null;
    _file = OimCache.instance.peek(key);
    if (_file != null) return;
    WidgetsBinding.instance.addPostFrameCallback((_) => _fetch(turn));
  }

  void _fetch(int turn) {
    if (!mounted || turn != _turn) return;
    // As Image does: in a fast fling the works that fly past are not even asked for.
    if (Scrollable.recommendDeferredLoadingForContext(context)) {
      WidgetsBinding.instance.scheduleFrameCallback((_) => _fetch(turn));
      return;
    }
    widget._load().then((file) {
      if (mounted && turn == _turn) setState(() => _file = file);
    }, onError: (Object e) {
      if (mounted && turn == _turn) setState(() => _error = e);
    });
  }

  @override
  Widget build(BuildContext context) {
    final file = _file, error = _error;
    if (file == null) {
      final child = error != null ? widget.errorBuilder?.call(context, error) : widget.loadingBuilder?.call(context);
      return SizedBox(width: widget.width, height: widget.height, child: child);
    }
    final language = widget.language ?? Localizations.maybeLocaleOf(context)?.languageCode ?? oimDefaultLanguage;
    Widget work = SizedBox(
      width: widget.width,
      height: widget.height,
      child: LayoutBuilder(builder: (context, constraints) => _fitted(context, constraints, file, language)),
    );
    if (widget.excludeFromSemantics) return ExcludeSemantics(child: work);
    final label = widget.semanticLabel ?? _label(file, language);
    // A still work is one picture; a live one also has buttons inside.
    if (!widget.interactive) work = ExcludeSemantics(child: work);
    return Semantics(container: true, image: !widget.interactive, label: label, child: work);
  }

  static String? _label(OimFile file, String language) {
    for (final key in const ['description', 'title']) {
      final text = resolveContent(file.scene[key], language);
      if (text.isNotEmpty) return text;
    }
    return null;
  }

  Widget _fitted(BuildContext context, BoxConstraints constraints, OimFile file, String language) {
    final natural = Size(file.width, file.height);
    final box = constraints.constrainSizeAndAttemptToPreserveAspectRatio(natural);
    if (box.isEmpty) return SizedBox.fromSize(size: box);
    final sizes = applyBoxFit(widget.fit, natural, box);
    final k = sizes.destination.width / sizes.source.width;
    // Stretched is the one fit that is not a scale of the whole work.
    final stretch = widget.fit == BoxFit.fill;
    final size = stretch ? Size(box.width, box.width / natural.aspectRatio) : natural * k;
    Widget work = widget.interactive
        ? RepaintBoundary(child: _player(file, language, live: true))
        : _Still(
            key: ValueKey(widget._key),
            size: size,
            // The signature too: the file under an address may change.
            look: (widget._key, (file.result.imageHash, file.result.metadata['signature'], language, widget.palette, Theme.of(context).brightness)),
            child: _player(file, language, live: false),
          );
    work = SizedBox.fromSize(size: size, child: work);
    if (stretch) return SizedBox.fromSize(size: box, child: FittedBox(fit: BoxFit.fill, child: work));
    return SizedBox.fromSize(
      size: box,
      child: ClipRect(
        child: OverflowBox(
          alignment: widget.alignment,
          minWidth: size.width,
          maxWidth: size.width,
          minHeight: size.height,
          maxHeight: size.height,
          child: work,
        ),
      ),
    );
  }

  Widget _player(OimFile file, String language, {required bool live}) => OimPlayer.file(
        file,
        language: language,
        palette: widget.palette,
        isInteractive: live,
        disableAnimations: !live,
        errorBuilder: widget.errorBuilder,
      );
}

/// Paints [child] until everything in it has arrived, then keeps only a picture of it.
class _Still extends StatefulWidget {
  final Size size;

  /// What tells one picture from another, for the cache; the size is added here.
  final (Object, Object) look;
  final Widget child;
  const _Still({super.key, required this.size, required this.look, required this.child});

  @override
  State<_Still> createState() => _StillState();
}

class _StillState extends State<_Still> {
  // Larger than any phone's screen; a bigger one would weigh more than the layers it replaces.
  static const _maxPixels = 16 << 20;

  final _boundary = GlobalKey();
  ui.Image? _picture;
  StillWork? _work;
  double _ratio = 1;
  bool _capturing = false, _painted = false;

  (Object, Object) get _key =>
      (widget.look.$1, (widget.look.$2, (widget.size.width * _ratio).round(), (widget.size.height * _ratio).round()));

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final ratio = MediaQuery.maybeDevicePixelRatioOf(context) ?? View.of(context).devicePixelRatio;
    if (_work == null && _picture == null || ratio != _ratio) {
      _ratio = ratio;
      _begin();
    }
  }

  @override
  void didUpdateWidget(_Still old) {
    super.didUpdateWidget(old);
    if (old.size != widget.size || old.look != widget.look) _begin();
  }

  void _begin() {
    _end();
    _painted = false;
    _picture = OimCache.instance.picture(_key);
    if (_picture != null) return;
    final work = _work = StillWork(pixelRatio: _ratio, onReady: _settle);
    // What arrives late holds the work while it builds; without any of it, nobody else would say so.
    WidgetsBinding.instance.addPostFrameCallback((_) => work.check());
  }

  void _end() {
    _work?.closed = true;
    _work = null;
    _picture?.dispose();
    _picture = null;
  }

  Future<void> _settle() async {
    final work = _work;
    if (_capturing || work == null || !work.ready) return;
    if (widget.size.width * widget.size.height * _ratio * _ratio > _maxPixels) return;
    _capturing = true;
    ui.Image? image;
    try {
      // One frame to build what just arrived, another to paint what that asked for.
      await WidgetsBinding.instance.endOfFrame;
      await WidgetsBinding.instance.endOfFrame;
      final paint = _boundary.currentContext?.findRenderObject();
      if (work.ready && _painted && paint is RenderRepaintBoundary && paint.hasSize) image = await paint.toImage(pixelRatio: _ratio);
    } catch (_) {
      // It stays painted by its layers.
    } finally {
      _capturing = false;
    }
    if (image == null || !mounted || !work.ready || work != _work) {
      image?.dispose();
      // Something came in between: it says when it is ready, or a new work waits for its turn.
      if (mounted && work != _work) _work?.check();
      return;
    }
    OimCache.instance.putPicture(_key, image.clone());
    setState(() {
      _picture = image;
      work.closed = true;
      _work = null;
    });
    WidgetsBinding.instance.addPostFrameCallback((_) => work.dropPictures());
  }

  // A list builds works it does not paint yet: those are settled when they first come into view.
  void _onPaint() {
    if (_painted) return;
    _painted = true;
    WidgetsBinding.instance.addPostFrameCallback((_) => _work?.check());
  }

  @override
  void dispose() {
    _end();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final picture = _picture, work = _work;
    if (picture != null) return RawImage(image: picture, fit: BoxFit.fill, filterQuality: FilterQuality.medium);
    if (work == null) return const SizedBox.shrink();
    return StillScope(work: work, child: RepaintBoundary(key: _boundary, child: _Painted(onPaint: _onPaint, child: widget.child)));
  }
}

class _Painted extends SingleChildRenderObjectWidget {
  final VoidCallback onPaint;
  const _Painted({required this.onPaint, required super.child});

  @override
  RenderObject createRenderObject(BuildContext context) => _RenderPainted(onPaint);

  @override
  void updateRenderObject(BuildContext context, _RenderPainted renderObject) => renderObject.onPaint = onPaint;
}

class _RenderPainted extends RenderProxyBox {
  VoidCallback onPaint;
  _RenderPainted(this.onPaint);

  @override
  void paint(PaintingContext context, Offset offset) {
    super.paint(context, offset);
    onPaint();
  }
}
