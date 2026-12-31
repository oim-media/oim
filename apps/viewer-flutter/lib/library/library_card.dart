// Copyright (c) 2026 Xue Studios LLC
// SPDX-License-Identifier: Apache-2.0

import 'package:flutter/material.dart';
import 'package:oim_flutter/oim_flutter.dart';
import '../ui/tokens.dart';
import '../ui/i18n.dart';
import 'library_client.dart';

/// A library card: the flattened thumbnail, and the work itself only while hovered
/// (downloaded and verified on the first hover). A refused file never shows its layers.
class LibraryCard extends StatefulWidget {
  final LibraryItem item;
  final LibraryClient client;
  final bool live;
  final void Function(LibraryItem item, OimFile file) onOpen;
  const LibraryCard({super.key, required this.item, required this.client, required this.onOpen, this.live = true});

  @override
  State<LibraryCard> createState() => _LibraryCardState();
}

class _LibraryCardState extends State<LibraryCard> {
  OimFile? _file;
  bool _refused = false;
  bool _hovered = false;
  bool _loading = false;

  void _onHover(bool hovered) {
    setState(() => _hovered = hovered);
    // A whole grid of live players costs every file's download and composition; only the hovered one pays it.
    if (hovered && widget.live && _file == null && !_refused && !_loading) {
      _loading = true;
      _load();
    }
  }

  Future<void> _load() async {
    try {
      final file = await widget.client.work(widget.item.mediaUrl);
      if (mounted) setState(() => _file = file);
    } on OimRefusedException {
      if (mounted) setState(() => _refused = true);
    } catch (_) {
      // The thumbnail stays; opening the card retries the download.
    } finally {
      _loading = false;
    }
  }

  Future<void> _open() async {
    if (_refused) return;
    try {
      final file = _file ?? await widget.client.work(widget.item.mediaUrl);
      if (mounted) widget.onOpen(widget.item, file);
    } on OimRefusedException {
      if (mounted) setState(() => _refused = true);
    } catch (_) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(
          content: Text(t('No se pudo abrir la obra. Revisa la conexión.', 'Could not open the work. Check your connection.'))));
    }
  }

  @override
  Widget build(BuildContext context) {
    final thumb = widget.item.thumbnailUrl;
    Widget body;
    if (_file != null && _hovered) {
      body = OimPlayer.file(_file!, isInteractive: false);
    } else if (thumb != null && thumb.isNotEmpty) {
      body = Image.network(thumb, fit: BoxFit.cover, errorBuilder: (context, error, stack) => const SizedBox());
    } else {
      body = const SizedBox();
    }
    return Semantics(
      button: true,
      label: widget.item.title,
      child: MouseRegion(
        cursor: _refused ? SystemMouseCursors.basic : SystemMouseCursors.click,
        onEnter: (_) => _onHover(true),
        onExit: (_) => _onHover(false),
        child: GestureDetector(
          onTap: _open,
          child: Container(
            decoration: BoxDecoration(
              color: kBgCenter,
              borderRadius: BorderRadius.circular(8),
              border: Border.all(color: _hovered ? kChipBorder : kBorder),
            ),
            clipBehavior: Clip.antiAlias,
            child: Stack(fit: StackFit.expand, children: [
              body,
              if (_refused)
                Center(child: Icon(Icons.lock_outline, color: kWarning, size: 28, semanticLabel: t('Archivo alterado', 'File altered'))),
              if (widget.item.pages.isNotEmpty)
                Positioned(
                  top: 8,
                  right: 8,
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 3),
                    decoration: BoxDecoration(color: const Color(0xA6000000), borderRadius: BorderRadius.circular(6)),
                    child: Row(mainAxisSize: MainAxisSize.min, spacing: 4, children: [
                      const Icon(Icons.filter_none, size: 12, color: Colors.white),
                      Text('${widget.item.pages.length}',
                          semanticsLabel: t('Pack de ${widget.item.pages.length} páginas', 'Pack of ${widget.item.pages.length} pages'),
                          style: const TextStyle(color: Colors.white, fontSize: kFontBody, fontWeight: FontWeight.w600)),
                    ]),
                  ),
                ),
              Positioned(
                left: 0,
                right: 0,
                bottom: 0,
                child: AnimatedOpacity(
                  opacity: _hovered ? 1 : 0,
                  duration: const Duration(milliseconds: 150),
                  child: Container(
                    padding: const EdgeInsets.fromLTRB(10, 16, 10, 8),
                    decoration: const BoxDecoration(
                      gradient: LinearGradient(
                        begin: Alignment.topCenter,
                        end: Alignment.bottomCenter,
                        colors: [Color(0x00000000), Color(0xCC000000)],
                      ),
                    ),
                    child: Text(widget.item.title,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(color: kText, fontSize: kFontBody, fontWeight: FontWeight.w600)),
                  ),
                ),
              ),
            ]),
          ),
        ),
      ),
    );
  }
}
