// Copyright (c) 2026 Xue Studios LLC
// SPDX-License-Identifier: Apache-2.0

import 'dart:async';
import 'package:flutter/material.dart';
import 'package:oim_flutter/oim_flutter.dart';
import '../ui/tokens.dart';
import 'library_bench.dart';
import 'library_card.dart';
import 'library_client.dart';
import '../ui/i18n.dart';
import 'library_layout.dart';

final _categories = [
  ('all', t('Todas', 'All')),
  ('ui', 'UI & Dashboards'),
  ('marketing', 'Marketing'),
  ('arte', t('Arte', 'Art')),
  ('tipografia', t('Tipografía', 'Typography')),
];

class LibraryScreen extends StatefulWidget {
  final LibraryClient client;
  final void Function(LibraryItem item, OimFile file) onOpen;

  /// Off in widget tests, where the cards have no network.
  final bool loadCards;
  /// Set by `--library-bench`: scroll the whole library and print frame times.
  final LibraryBench? bench;
  const LibraryScreen({super.key, required this.client, required this.onOpen, this.loadCards = true, this.bench});

  @override
  State<LibraryScreen> createState() => _LibraryScreenState();
}

class _LibraryScreenState extends State<LibraryScreen> {
  List<LibraryItem> _items = const [];
  String _query = '';
  String _category = 'all';
  bool _loading = true;
  String? _error;
  final _scroll = ScrollController();

  @override
  void initState() {
    super.initState();
    widget.bench?.start();
    _fetch().then((_) {
      final bench = widget.bench;
      if (bench != null && mounted) WidgetsBinding.instance.addPostFrameCallback((_) => bench.run(_scroll));
    });
  }

  @override
  void dispose() {
    _debounce?.cancel();
    _scroll.dispose();
    super.dispose();
  }

  Timer? _debounce;
  int _token = 0;

  Future<void> _fetch({bool force = false}) async {
    // Search and category run on the server; only the latest request may render.
    final token = ++_token;
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final items = await widget.client.fetchItems(force: force, category: _category, query: _query);
      if (mounted && token == _token) setState(() => _items = items);
    } on LibraryException catch (e) {
      if (mounted && token == _token) setState(() => _error = e.message);
    } finally {
      if (mounted && token == _token) setState(() => _loading = false);
    }
  }

  bool _loadingMore = false;

  Future<void> _fetchMore() async {
    setState(() => _loadingMore = true);
    try {
      final items = await widget.client.fetchMore();
      if (mounted) setState(() => _items = items);
    } on LibraryException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _loadingMore = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final shown = _items;
    return Scaffold(
      backgroundColor: kBg,
      appBar: AppBar(
        backgroundColor: kBg,
        foregroundColor: kText,
        elevation: 0,
        title: Text(t('Biblioteca', 'Library'), style: const TextStyle(fontSize: kFontTitle, fontWeight: FontWeight.w600)),
        bottom: const PreferredSize(preferredSize: Size.fromHeight(1), child: Divider(height: 1, color: kBorder)),
      ),
      body: Column(children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
          child: Row(children: [
            Expanded(
              child: TextField(
                onChanged: (v) {
                  _query = v;
                  _debounce?.cancel();
                  _debounce = Timer(const Duration(milliseconds: 300), _fetch);
                },
                style: const TextStyle(color: kText, fontSize: kFontBody),
                decoration: InputDecoration(
                  hintText: t('Buscar obra...', 'Search works...'),
                  hintStyle: const TextStyle(color: kTextMuted),
                  prefixIcon: const Icon(Icons.search, size: 18, color: kTextSecondary),
                  isDense: true,
                  filled: true,
                  fillColor: kChipBg,
                  border: OutlineInputBorder(borderRadius: BorderRadius.circular(8), borderSide: const BorderSide(color: kChipBorder)),
                  enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(8), borderSide: const BorderSide(color: kChipBorder)),
                ),
              ),
            ),
            const SizedBox(width: 12),
            Text(t('${shown.length} obras', '${shown.length} works'), style: kMono.copyWith(fontSize: kFontSmall, color: kTextSecondary)),
          ]),
        ),
        SizedBox(
          height: kMinTarget,
          child: ListView(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.symmetric(horizontal: 16),
            children: [
              for (final (id, label) in _categories)
                Padding(
                  padding: const EdgeInsets.only(right: 6),
                  child: ChoiceChip(
                    label: Text(label, style: TextStyle(fontSize: kFontSmall, color: _category == id ? kBg : kTextSecondary)),
                    selected: _category == id,
                    selectedColor: kText,
                    backgroundColor: kChipBg,
                    side: const BorderSide(color: kChipBorder),
                    showCheckmark: false,
                    onSelected: (_) {
                      setState(() => _category = id);
                      _fetch();
                    },
                  ),
                ),
            ],
          ),
        ),
        Expanded(child: _body(shown)),
      ]),
    );
  }

  Widget _body(List<LibraryItem> shown) {
    if (_loading && _items.isEmpty) {
      return Center(child: Text(t('Cargando obras...', 'Loading works...'), style: const TextStyle(color: kTextMuted, fontSize: kFontBody)));
    }
    if (_error != null) {
      return Center(
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          Text(t('No se pudo cargar la biblioteca. Revisa la conexión.', 'Could not load the library. Check your connection.'), style: const TextStyle(color: kTextSecondary, fontSize: kFontBody)),
          const SizedBox(height: 12),
          OutlinedButton(onPressed: () => _fetch(force: true), child: Text(t('Reintentar', 'Retry'))),
        ]),
      );
    }
    if (shown.isEmpty) {
      return Center(child: Text(t('Sin resultados. Intenta buscar con otros términos.', 'No results. Try other search terms.'), style: const TextStyle(color: kTextMuted, fontSize: kFontBody)));
    }
    return LayoutBuilder(builder: (context, box) {
      const pad = 16.0, gap = 8.0;
      final rows = justifiedRows(shown, width: box.maxWidth - pad * 2, gap: gap);
      final more = widget.client.hasMore;
      return ListView.builder(
        controller: _scroll,
        padding: const EdgeInsets.fromLTRB(pad, 8, pad, pad),
        itemCount: rows.length + (more ? 1 : 0),
        itemBuilder: (context, i) {
          if (i == rows.length) {
            return Center(
              child: OutlinedButton(
                onPressed: _loadingMore ? null : _fetchMore,
                child: Text(_loadingMore ? t('Cargando...', 'Loading...') : t('Cargar más', 'Load more')),
              ),
            );
          }
          final row = rows[i];
          return Padding(
            padding: const EdgeInsets.only(bottom: gap),
            child: SizedBox(
              height: row.height,
              child: Row(children: [
                for (var j = 0; j < row.items.length; j++) ...[
                  if (j > 0) const SizedBox(width: gap),
                  SizedBox(
                    width: row.items[j].aspectRatio * row.height,
                    child: LibraryCard(
                      key: ValueKey(row.items[j].id),
                      item: row.items[j],
                      client: widget.client,
                      onOpen: widget.onOpen,
                      live: widget.loadCards,
                    ),
                  ),
                ],
              ]),
            ),
          );
        },
      );
    });
  }
}
