// Copyright (c) 2026 Xue Studios LLC
// SPDX-License-Identifier: Apache-2.0

import 'package:flutter/material.dart';
import '../ui/i18n.dart';
import '../ui/tokens.dart';
import 'library_client.dart';

/// The pages of an open pack, under the work: a preview of each and an arrow at each end.
class PackStrip extends StatelessWidget {
  const PackStrip({super.key, required this.pages, required this.page, required this.onOpen});

  final List<LibraryPage> pages;
  final int page;
  final ValueChanged<int> onOpen;

  @override
  Widget build(BuildContext context) {
    Widget arrow(int step) => IconButton(
          icon: Icon(step < 0 ? Icons.chevron_left : Icons.chevron_right),
          color: kTextSecondary,
          tooltip: step < 0 ? t('Página anterior', 'Previous page') : t('Página siguiente', 'Next page'),
          onPressed: () => onOpen((page + step) % pages.length),
        );
    return Padding(
      padding: const EdgeInsets.fromLTRB(8, 0, 8, 12),
      child: Row(mainAxisAlignment: MainAxisAlignment.center, children: [
        arrow(-1),
        for (final (i, p) in pages.indexed)
          Flexible(
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 4),
              child: Semantics(
                button: true,
                selected: i == page,
                label: t('Página ${i + 1} de ${pages.length}', 'Page ${i + 1} of ${pages.length}'),
                child: InkWell(
                  onTap: () => onOpen(i),
                  borderRadius: BorderRadius.circular(8),
                  child: Container(
                    height: 64,
                    foregroundDecoration: BoxDecoration(
                      border: Border.all(color: i == page ? Colors.white : kChipBorder, width: 2),
                      borderRadius: BorderRadius.circular(8),
                    ),
                    clipBehavior: Clip.antiAlias,
                    decoration: BoxDecoration(color: kBgCenter, borderRadius: BorderRadius.circular(8)),
                    child: AspectRatio(
                      aspectRatio: p.aspectRatio,
                      child: Image.network(p.thumbnailUrl ?? p.mediaUrl,
                          fit: BoxFit.cover, errorBuilder: (context, error, stack) => const SizedBox()),
                    ),
                  ),
                ),
              ),
            ),
          ),
        arrow(1),
      ]),
    );
  }
}
