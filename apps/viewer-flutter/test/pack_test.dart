// Copyright (c) 2026 Xue Studios LLC
// SPDX-License-Identifier: Apache-2.0

import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:oim_flutter/oim_flutter.dart';
import 'package:oim_viewer_flutter/library/library_card.dart';
import 'package:oim_viewer_flutter/library/library_client.dart';
import 'package:oim_viewer_flutter/library/pack_strip.dart';
import 'package:oim_viewer_flutter/main.dart';
import 'package:oim_viewer_flutter/ui/i18n.dart';

final _vector = File('../../packages/spec/vectors/basic-text.oim.png').readAsBytesSync();

Map<String, Object?> _work(String id, {int pages = 0}) => {
      'id': id,
      'title': id,
      'media_url': 'https://x/1',
      'aspect_ratio': '1/1',
      if (pages > 0)
        'pages': [
          for (var i = 1; i <= pages; i++) {'media_url': 'https://x/$i', 'thumbnail_url': null, 'aspect_ratio': '4/5'}
        ],
    };

void main() {
  setUp(() => uiSpanish = false);

  for (final size in const [Size(1200, 800), Size(390, 844)]) {
    testWidgets('a pack opened from the library turns its pages at ${size.width}', (t) async {
      t.view.physicalSize = size;
      t.view.devicePixelRatio = 1;
      addTearDown(t.view.reset);
      final asked = <String>[];
      var offline = false;
      Completer<void>? slow;
      final client = LibraryClient(
        fetch: (_, __) async => utf8.encode(jsonEncode({'items': [_work('pack', pages: 3), _work('single')], 'next_cursor': null})),
        work: (url) async {
          asked.add(url);
          if (offline) throw const SocketException('offline');
          await slow?.future;
          return OimFile.read(_vector);
        },
      );
      Future<void> settle() async {
        for (var i = 0; i < 5; i++) {
          await t.pump(const Duration(milliseconds: 200));
        }
      }

      Future<void> openCard(int index) async {
        await t.sendKeyDownEvent(LogicalKeyboardKey.controlLeft);
        await t.sendKeyEvent(LogicalKeyboardKey.keyB);
        await t.sendKeyUpEvent(LogicalKeyboardKey.controlLeft);
        await settle();
        if (index == 0) expect(find.descendant(of: find.byType(LibraryCard), matching: find.text('3')), findsOneWidget);
        await t.tap(find.byType(LibraryCard).at(index));
        await settle();
      }

      int shown() => t.widget<PackStrip>(find.byType(PackStrip)).page;

      await t.pumpWidget(MaterialApp(home: OimViewerScreen(library: client)));
      await openCard(0);
      expect(shown(), 0);
      expect(t.takeException(), isNull);

      await t.tap(find.bySemanticsLabel('Page 2 of 3'));
      await settle();
      expect(shown(), 1);
      // Two quick presses move two pages, even with the first still on its way.
      final quick = slow = Completer<void>();
      await t.sendKeyEvent(LogicalKeyboardKey.arrowRight);
      await t.sendKeyEvent(LogicalKeyboardKey.arrowRight);
      quick.complete();
      slow = null;
      await settle();
      expect(shown(), 0, reason: 'it goes round');
      await t.tap(find.byTooltip('Previous page'));
      await settle();
      expect(shown(), 2);
      expect(asked, ['https://x/1', 'https://x/2', 'https://x/3', 'https://x/1', 'https://x/3']);

      // A page that does not arrive leaves the one on screen marked, and says so.
      offline = true;
      await t.tap(find.byTooltip('Next page'));
      await settle();
      expect(shown(), 2);
      expect(find.textContaining('Could not open the page'), findsOneWidget);
      offline = false;

      // A page still on its way does not replace the work opened after it.
      final late = slow = Completer<void>();
      await t.sendKeyEvent(LogicalKeyboardKey.arrowLeft);
      await t.pump();
      slow = null;
      await openCard(1);
      expect(find.byType(PackStrip), findsNothing);
      late.complete();
      await settle();
      expect(find.byType(PackStrip), findsNothing);
      expect(find.textContaining('single'), findsWidgets);
    });
  }
}
