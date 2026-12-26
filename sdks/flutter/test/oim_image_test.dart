// Copyright (c) 2026 Xue Studios LLC
// SPDX-License-Identifier: Apache-2.0

import 'dart:io';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:oim_flutter/oim_flutter.dart';

void main() {
  final signed = File('../../packages/spec/vectors-2/frame-shapes.oim.png').readAsBytesSync();
  final altered = () {
    final b = Uint8List.fromList(signed);
    // A byte inside the picture data: the seal no longer matches.
    b[String.fromCharCodes(b).indexOf('IDAT') + 40] ^= 1;
    return b;
  }();

  late HttpServer server;
  late Directory dir;
  late String url;
  var hits = 0;
  var status = 200;
  Map<String, String> answer = {};
  String? asked;
  Uint8List body = signed;

  setUpAll(() => HttpOverrides.global = null);
  setUp(() async {
    hits = 0;
    status = 200;
    answer = {};
    asked = null;
    body = signed;
    server = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
    server.listen((r) {
      hits++;
      asked = r.headers.value('if-none-match');
      r.response.statusCode = asked != null && status == 200 ? 304 : status;
      answer.forEach(r.response.headers.set);
      if (r.response.statusCode == 200) r.response.add(body);
      r.response.close();
    });
    url = 'http://127.0.0.1:${server.port}/w.oim.png';
    dir = Directory.systemTemp.createTempSync('oim_cache_test');
    OimCache.instance
      ..clearMemory()
      ..directory = dir;
  });
  tearDown(() async {
    await server.close(force: true);
    try {
      dir.deleteSync(recursive: true);
    } catch (_) {}
  });

  Future<void> written() async {
    for (var i = 0; i < 100; i++) {
      final all = dir.listSync();
      if (all.length == 1 && !all.single.path.split(RegExp(r'[/\\]')).last.contains('.')) return;
      await Future<void>.delayed(const Duration(milliseconds: 20));
    }
    fail('nothing on disk');
  }

  group('OimCache', () {
    test('asks once for a file several widgets want, then answers from memory', () async {
      final all = await Future.wait([for (var i = 0; i < 5; i++) OimCache.instance.network(url)]);
      expect(hits, 1);
      expect(all.toSet().length, 1);
      await OimCache.instance.network(url);
      expect(hits, 1);
    });

    test('a fresh copy on disk needs no network', () async {
      await OimCache.instance.network(url);
      await written();
      OimCache.instance.clearMemory();
      await OimCache.instance.network(url);
      expect(hits, 1);
    });

    test('an old copy is confirmed with its etag and used without a connection', () async {
      answer = {'etag': '"a"', 'cache-control': 'no-cache'};
      await OimCache.instance.network(url);
      await written();
      OimCache.instance.clearMemory();
      await OimCache.instance.network(url);
      expect((hits, asked), (2, '"a"'));
      OimCache.instance.clearMemory();
      status = 500;
      expect((await OimCache.instance.network(url)).status, OimSecurityStatus.verified);
    });

    test('a file the server took down is not shown from disk', () async {
      answer = {'etag': '"a"', 'cache-control': 'max-age=0'};
      await OimCache.instance.network(url);
      await written();
      OimCache.instance.clearMemory();
      status = 410;
      await expectLater(OimCache.instance.network(url), throwsA(isA<HttpException>()));
      expect(dir.listSync(), isEmpty);
    });

    test('nor one it no longer lets us see', () async {
      answer = {'cache-control': 'max-age=0'};
      await OimCache.instance.network(url);
      await written();
      OimCache.instance.clearMemory();
      status = 403;
      await expectLater(OimCache.instance.network(url), throwsA(isA<HttpException>()));
      expect(dir.listSync(), isEmpty);
    });

    test('evict forgets a file asked for with headers, whose key does not show them', () async {
      const headers = {'authorization': 'secret'};
      final key = OimCache.networkKey(url, headers);
      expect('$key', isNot(contains('secret')));
      final file = await OimCache.instance.network(url, headers: headers);
      expect(file.weight, greaterThan(file.bytes.length));
      expect(OimCache.instance.peek(key), isNotNull);
      await OimCache.instance.evict(url);
      expect(OimCache.instance.peek(key), isNull);
    });

    test('a load begun before clear is not kept after it', () async {
      final load = OimCache.instance.network(url);
      await OimCache.instance.clear();
      await load;
      await Future<void>.delayed(const Duration(milliseconds: 200));
      expect(OimCache.instance.peek(OimCache.networkKey(url, null)), isNull);
      expect(dir.listSync(), isEmpty);
    });

    test('no-store and private headers stay off the disk', () async {
      answer = {'cache-control': 'no-store'};
      await OimCache.instance.network(url);
      await OimCache.instance.network(url, headers: {'authorization': 'x'});
      await Future<void>.delayed(const Duration(milliseconds: 200));
      expect(dir.listSync(), isEmpty);
      expect(hits, 2);
    });

    test('an altered file is refused, never kept, and asked for again', () async {
      body = altered;
      await expectLater(OimCache.instance.network(url), throwsA(isA<OimRefusedException>()));
      expect(dir.listSync(), isEmpty);
      body = signed;
      expect((await OimCache.instance.network(url)).status, OimSecurityStatus.verified);
    });

    test('a download over the limit is refused', () async {
      final max = OimCache.instance.maxDownloadBytes;
      addTearDown(() => OimCache.instance.maxDownloadBytes = max);
      OimCache.instance.maxDownloadBytes = 1000;
      await expectLater(OimCache.instance.network(url), throwsA(isA<FormatException>()));
    });
  });

  Future<void> settle(WidgetTester t, bool Function() done) async {
    for (var i = 0; i < 200 && !done(); i++) {
      await t.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 10)));
      await t.pump(const Duration(milliseconds: 16));
    }
    expect(done(), isTrue);
  }

  bool pictured() => find.byType(OimPlayer).evaluate().isEmpty && find.byType(RawImage).evaluate().length == 1;
  Widget host(Widget w) => MaterialApp(home: Center(child: w));

  testWidgets('a still work ends as one picture of its box, and the next one is ready at once', (t) async {
    await t.pumpWidget(host(OimImage.memory(signed, width: 200, height: 200)));
    await settle(t, pictured);
    expect(t.getSize(find.byType(OimImage)), const Size(200, 200));
    await t.pumpWidget(host(const SizedBox()));
    await t.pumpWidget(host(OimImage.memory(signed, width: 200, height: 200)));
    expect(pictured(), isTrue);
  });

  testWidgets('it settles only once it is seen in a list', (t) async {
    final c = ScrollController();
    await t.pumpWidget(MaterialApp(
      home: ListView(controller: c, children: [const SizedBox(height: 700), OimImage.memory(signed, height: 300)]),
    ));
    for (var i = 0; i < 40; i++) {
      await t.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 10)));
      await t.pump(const Duration(milliseconds: 16));
    }
    expect(find.byType(OimPlayer, skipOffstage: false), findsOneWidget);
    c.jumpTo(300);
    await settle(t, pictured);
  });

  testWidgets('fits as Image does', (t) async {
    final file = OimFile.read(signed);
    final ratio = file.width / file.height;
    Future<Size> painted(BoxFit fit) async {
      await t.pumpWidget(host(OimImage.memory(signed, width: 300, height: 100, fit: fit)));
      await settle(t, pictured);
      final r = find.byType(RawImage).evaluate().single.renderObject! as RenderBox;
      return MatrixUtils.transformRect(r.getTransformTo(null), Offset.zero & r.size).size;
    }

    expect((await painted(BoxFit.contain)).width, closeTo(100 * ratio, .1));
    expect((await painted(BoxFit.cover)).height, closeTo(300 / ratio, .1));
    expect(await painted(BoxFit.fill), within(distance: .1, from: const Size(300, 100)));
  });

  testWidgets('interactive keeps the player', (t) async {
    await t.pumpWidget(host(OimImage.memory(signed, width: 200, height: 200, interactive: true)));
    await settle(t, () => find.byType(OimPlayer).evaluate().isNotEmpty);
    await t.pump(const Duration(seconds: 1));
    final p = t.widget<OimPlayer>(find.byType(OimPlayer));
    expect((p.isInteractive, p.disableAnimations), (true, false));
  });

  testWidgets('says what went wrong, and speaks its label', (t) async {
    Object? error;
    await t.pumpWidget(host(OimImage.memory(altered, errorBuilder: (_, e) {
      error = e;
      return const SizedBox();
    })));
    await settle(t, () => error != null);
    expect(error, isA<OimRefusedException>());
    await t.pumpWidget(host(OimImage.memory(signed, width: 100, semanticLabel: 'Offer')));
    await settle(t, pictured);
    expect(find.bySemanticsLabel('Offer'), findsOneWidget);
  });
}
