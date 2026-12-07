// Copyright (c) 2026 Xue Studios LLC
// SPDX-License-Identifier: Apache-2.0

import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';
import 'ui/i18n.dart';
import 'ui/tokens.dart';
import 'update_check.dart';

String _date(DateTime? d) => d == null
    ? ''
    : '${d.year}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';

/// Release notes as GitHub writes them: "- " lines become bullets, "#" lines headings.
Widget _notes(String body) {
  final lines = body.split('\n').map((l) => l.trimRight()).where((l) => l.isNotEmpty);
  return Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      for (final l in lines)
        if (l.startsWith('#'))
          Padding(
            padding: const EdgeInsets.only(top: 10, bottom: 4),
            child: Text(l.replaceFirst(RegExp(r'^#+\s*'), '').toUpperCase(),
                style: const TextStyle(color: kOk, fontSize: 12, fontWeight: FontWeight.w700, letterSpacing: 0.6)),
          )
        else
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 3),
            child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(RegExp(r'^[-*]\s').hasMatch(l) ? '•  ' : '', style: const TextStyle(color: kTextSecondary)),
              Expanded(
                child: Text(l.replaceFirst(RegExp(r'^[-*]\s+'), '').replaceAll('**', '').replaceAll('`', ''),
                    style: const TextStyle(color: kText, fontSize: 14, height: 1.4)),
              ),
            ]),
          ),
    ],
  );
}

Future<void> showUpdateDialog(BuildContext context, AppRelease r, {String current = appVersion}) {
  void open(String url) => launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication);
  return showDialog<void>(
    context: context,
    builder: (ctx) => AlertDialog(
      backgroundColor: kDrawerBg,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14), side: const BorderSide(color: kBorder)),
      title: Text(t('Actualización disponible', 'Update available'),
          style: const TextStyle(color: kText, fontSize: 18, fontWeight: FontWeight.w600)),
      content: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 440, maxHeight: 420),
        child: SingleChildScrollView(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
            Text('$current → ${r.version}', style: kMono.copyWith(color: kTextSecondary, fontSize: 13)),
            const SizedBox(height: 14),
            Text([ 'v${r.version}', _date(r.published)].where((s) => s.isNotEmpty).join('   '),
                style: kMono.copyWith(color: kTextSecondary, fontSize: 12)),
            const SizedBox(height: 4),
            Text(r.title, style: const TextStyle(color: kText, fontSize: 16, fontWeight: FontWeight.w600)),
            const SizedBox(height: 8),
            _notes(r.notes),
          ]),
        ),
      ),
      actions: [
        TextButton(onPressed: () => Navigator.pop(ctx), child: Text(t('Ahora no', 'Not now'))),
        FilledButton(
          onPressed: () {
            Navigator.pop(ctx);
            // The release page, not the asset: a download started from the app hung on some phones.
            open(r.pageUrl);
          },
          child: Text(t('Descargar actualización', 'Download update')),
        ),
      ],
    ),
  );
}
