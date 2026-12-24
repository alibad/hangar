// Debug-only mobile entrypoint. The child is the app's ordinary runApp tree.
import 'dart:async';
import 'dart:convert';
import 'dart:ffi' as ffi;
import 'dart:io';

import 'package:ffi/ffi.dart';
import 'package:flutter/material.dart';
import 'package:flutter/semantics.dart';

final directory = Directory(
  Platform.isAndroid
      ? '${Directory.systemTemp.parent.path}/files/HangarGuide'
      : '${Directory.systemTemp.path}/HangarGuide',
);
final _library = ffi.DynamicLibrary.open(
  Platform.isIOS
      ? '${File(Platform.resolvedExecutable).parent.path}/Frameworks/libHQAudio.dylib'
      : 'libHQAudio.so',
);
final _load = _library
    .lookupFunction<
      ffi.Int32 Function(ffi.Pointer<Utf8>),
      int Function(ffi.Pointer<Utf8>)
    >('guideLoad');
final _play = _library
    .lookupFunction<ffi.Int32 Function(ffi.Int32), int Function(int)>(
      'guidePlay',
    );

class TourBinding extends WidgetsFlutterBinding {
  // Apps with declarative routes supply the same router factory as production.
  static Widget Function()? navigation;
  @override
  Widget wrapWithDefaultView(Widget rootWidget) {
    final file = File('${directory.path}/config.json');
    if (!file.existsSync()) {
      debugPrint('Hangar guide unavailable at ${file.path}');
      return super.wrapWithDefaultView(rootWidget);
    }
    return super.wrapWithDefaultView(
      _Guide(rootWidget, jsonDecode(file.readAsStringSync())),
    );
  }
}

class _Guide extends StatefulWidget {
  final Widget app;
  final Map<dynamic, dynamic> data;
  const _Guide(this.app, this.data);
  @override
  State<_Guide> createState() => _GuideState();
}

class _GuideState extends State<_Guide> with WidgetsBindingObserver {
  final GlobalKey bar = GlobalKey();
  final List<OverlayEntry> screens = [];
  final List<GlobalKey> guides = [];
  bool recovering = false;
  Timer? diagnostics;
  int get depth => screens.length;
  final binding = WidgetsBinding.instance;
  final elapsed = Stopwatch();
  late final SemanticsHandle semantics;
  Timer? timer;
  int index = 0, lang = 0, epoch = 0, length = 0;
  bool awaitingPlay = false;
  bool tapped = false,
      muted = false,
      closed = false,
      manual = false,
      paused = false,
      finished = false,
      loading = true;
  bool get active => mounted && !closed && !manual && !paused && !finished;
  Rect? focus;
  String? failure;
  List<dynamic> get steps => widget.data['scenes'];
  Map<dynamic, dynamic> get scene => steps[index];
  String tr(String s) => s.split('|')[lang];
  String path(String file) => '${directory.path}/$file';
  List<SemanticsNode> nodes() {
    final all = <SemanticsNode>[];
    void visit(SemanticsNode n) {
      if (n.getSemanticsData().flagsCollection.isHidden) return;
      all.add(n);
      n.visitChildren((c) {
        visit(c);
        return true;
      });
    }

    final root =
        binding.renderViews.first.owner?.semanticsOwner?.rootSemanticsNode;
    if (root != null) visit(root);
    return all;
  }

  String describe(SemanticsNode n) {
    final d = n.getSemanticsData();
    return [
      d.label,
      d.tooltip,
      d.hint,
    ].join(' ').replaceAll(RegExp(r'\s+'), ' ').trim();
  }

  bool tappable(SemanticsNode n) =>
      n.getSemanticsData().hasAction(SemanticsAction.tap);
  String normal(String t) =>
      t.toLowerCase().replaceAll(RegExp('[^a-z0-9]+'), ' ').trim();
  SemanticsNode? locate(dynamic key) {
    final all = nodes();
    for (final pattern in (key is List ? key : [key])) {
      final query = normal(
        pattern.toString().replaceAll(
          RegExp(r'^.*aria-label=|^(text:|has:)'),
          '',
        ),
      );
      if (query.isEmpty) continue;
      for (final n in all) {
        final text = normal(describe(n));
        if (text.isEmpty) continue;
        if (text == query ||
            text.startsWith('$query ') ||
            text == '$query $query' ||
            query == '$text $text' ||
            (pattern.toString().startsWith('has:') && text.contains(query))) {
          SemanticsNode? a = n;
          while (a != null && !tappable(a)) {
            a = a.parent;
          }
          if (a != null) return a;
        }
      }
    }
    return null;
  }

  Rect bounds(SemanticsNode n) {
    Rect r = n.rect;
    for (SemanticsNode? a = n; a != null; a = a.parent) {
      if (a.transform != null) r = MatrixUtils.transformRect(a.transform!, r);
    }
    final ratio = View.of(context).devicePixelRatio;
    return Rect.fromLTRB(
      r.left / ratio,
      r.top / ratio,
      r.right / ratio,
      r.bottom / ratio,
    );
  }

  void action(SemanticsNode n) => binding
      .renderViews
      .first
      .owner
      ?.semanticsOwner
      ?.performAction(n.id, SemanticsAction.tap);
  void record(String status) {
    try {
      final file = File(path('state.json'));
      final data = {
        'index': index,
        'status': status,
        'acted': tapped,
        'language': lang,
        'role': widget.data['role'],
        'depth': depth,
        'ms': elapsed.elapsedMilliseconds,
        'duration': length,
        'run': widget.data['run'],
      };
      File(path('state.tmp'))
        ..writeAsStringSync(jsonEncode(data))
        ..renameSync(file.path);
      if (widget.data['check'] == true) {
        File(path('events.jsonl'))
            .writeAsStringSync('${jsonEncode(data)}\n', mode: FileMode.append);
      }
      // Diagnostics only on a dedicated test install. No values from editable fields.
      if (widget.data['check'] == true)
        File(path('controls.txt')).writeAsStringSync(
          nodes()
              .where(tappable)
              .map((n) => '${n.id} ${bounds(n).center} ${describe(n)}')
              .join('\n'),
        );
    } catch (_) {}
  }

  @override
  void initState() {
    super.initState();
    lang = widget.data['lang'];
    index = widget.data['start'] ?? 0;
    awaitingPlay = widget.data['startPaused'] == true;
    semantics = binding.ensureSemantics();
    if (widget.data['check'] == true) {
      diagnostics = Timer.periodic(const Duration(milliseconds: 350), (_) {
        if (!manual && !closed && !finished) return;
        final items = nodes()
            .where(tappable)
            .map((n) => '${n.id} ${bounds(n).center} ${describe(n)}')
            .join('\n');
        File(path('visible.tmp'))
          ..writeAsStringSync(items)
          ..renameSync(path('visible.txt'));
      });
    }
    binding.addObserver(this);
    binding.pointerRouter.addGlobalRoute(pointer);
    binding.addPostFrameCallback((_) {
      if (mounted) begin(index);
    });
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state != AppLifecycleState.resumed && active) pause(false);
  }

  void pointer(PointerEvent e) {
    if (e is! PointerDownEvent || closed || manual || finished) return;
    final box = bar.currentContext?.findRenderObject() as RenderBox?;
    if (box != null &&
        box.hasSize &&
        box.size.contains(box.globalToLocal(e.position)))
      return;
    pause(true);
  }

  void stop() {
    epoch++;
    recovering = false;
    timer?.cancel();
    elapsed.stop();
    if (length > 0) _play(0);
  }

  void pause(bool user) {
    stop();
    setState(() {
      manual = user;
      paused = true;
      focus = null;
    });
    record(user ? 'takeover' : 'paused');
  }

  // Keep every user-owned route mounted, including text fields and sheets.
  // Only the temporary guide navigator receives automatic navigation.
  void parkScreen() {
    NavigatorState? root;
    MaterialApp? owner;
    void find(Element element) {
      if (root != null) return;
      if (element is StatefulElement && element.state is NavigatorState) {
        final app = element.findAncestorWidgetOfExactType<MaterialApp>();
        if (app != null &&
            app.home is! FutureBuilder &&
            (app.routerConfig != null ||
                app.home != null ||
                app.onGenerateRoute != null)) {
          root = element.state as NavigatorState;
          owner = app;
          return;
        }
      }
      element.visitChildElements(find);
    }

    context.visitChildElements(find);
    final app = owner!;
    final scope = GlobalKey();
    final branch =
        TourBinding.navigation?.call() ??
        Navigator(
          onGenerateRoute: (settings) {
            if (settings.name == '/' && app.home != null) {
              return MaterialPageRoute<void>(
                settings: settings,
                builder: (_) => app.home!,
              );
            }
            return app.onGenerateRoute?.call(settings);
          },
        );
    final entry = OverlayEntry(
      maintainState: true,
      builder: (_) => Positioned.fill(
        child: BlockSemantics(
          child: FocusScope(
            autofocus: true,
            child: Material(
              key: scope,
              child: HeroControllerScope.none(child: branch),
            ),
          ),
        ),
      ),
    );
    FocusManager.instance.primaryFocus?.unfocus();
    root!.overlay!.insert(entry);
    screens.add(entry);
    guides.add(scope);
  }

  void unpark() {
    if (screens.isEmpty) return;
    final entry = screens.removeLast();
    guides.removeLast();
    entry.remove();
    entry.dispose();
  }

  void returnToScreen() {
    stop();
    unpark();
    setState(() {
      manual = true;
      paused = true;
      finished = false;
      focus = null;
    });
    record('returned');
  }

  Future<void> resume() async {
    if (recovering) return;
    awaitingPlay = false;
    if (manual) {
      final token = ++epoch;
      bool valid() => mounted && !closed && epoch == token;
      final initialDepth = depth;
      final restart = loading || failure != null;
      setState(() {
        manual = false;
        paused = false;
        recovering = true;
        focus = null;
      });
      try {
        parkScreen();
        record('returning');
        await Future<void>.delayed(const Duration(milliseconds: 520));
        if (!valid()) return;
        // Re-establish only the view transitions required for this chapter.
        // No original route is popped and no user action is replayed.
        Future<SemanticsNode> waitFor(Map<dynamic, dynamic> step) async {
          for (int i = 0; i < 65 && valid(); i++) {
            if (step['dismissKeyboard'] == true && i % 4 == 0)
              FocusManager.instance.primaryFocus?.unfocus();
            final n = locate(step['target']);
            if (n != null) return n;
            if (step['ifMissing'] != null && i % 10 == 4) {
              final pre = locate(step['ifMissing']);
              if (pre != null) action(pre);
            }
            await Future<void>.delayed(const Duration(milliseconds: 160));
          }
          throw StateError('Screen unavailable');
        }

        if (index > 0 && scene['restorePrevious'] == true) {
          final n = await waitFor(steps[index - 1]);
          if (!valid()) return;
          action(n);
          await Future<void>.delayed(const Duration(milliseconds: 570));
        }
        if (!valid()) return;
        if (restart) {
          begin(index);
          return;
        }
        final n = await waitFor(scene);
        if (!valid()) return;
        if (tapped) {
          action(n);
          await Future<void>.delayed(const Duration(milliseconds: 480));
          if (!valid()) return;
        } else {
          focus = bounds(n);
        }
        recovering = false;
      } catch (e) {
        if (!valid()) return;
        if (depth > initialDepth) unpark();
        stop();
        setState(() {
          manual = true;
          paused = true;
        });
        record('recoveryFailed');
        return;
      }
    } else if (finished || failure != null || loading) {
      begin(finished ? 0 : index);
      return;
    } else {
      setState(() {
        paused = false;
      });
      if (!tapped) {
        final n = locate(scene['target']);
        if (n == null) {
          problem();
          return;
        }
        focus = bounds(n);
      }
    }
    if (!muted && elapsed.elapsedMilliseconds < length) _play(1);
    run();
  }

  void run() {
    elapsed.start();
    record('playing');
    final generation = epoch;
    timer = Timer.periodic(const Duration(milliseconds: 90), (t) {
      if (generation != epoch || !active) {
        t.cancel();
        return;
      }
      final ms = elapsed.elapsedMilliseconds;
      if (!tapped && ms >= length * .47) {
        final n = locate(scene['target']);
        if (n == null) {
          problem();
          return;
        }
        tapped = true;
        focus = null;
        action(n);
        record('action');
      }
      if (ms >= length + 680) {
        stop();
        if (index + 1 < steps.length) {
          begin(index + 1);
        } else {
          setState(() {
            finished = true;
          });
          record('complete');
        }
      } else {
        setState(() {});
      }
    });
  }

  void problem() {
    stop();
    setState(() {
      failure = tr(
        'Return to the last screen and retry|عُد إلى الشاشة السابقة وأعد المحاولة',
      );
      loading = false;
      paused = true;
      manual = false;
    });
    record('missing');
  }

  Future<void> begin(int i) async {
    stop();
    final generation = epoch;
    bool valid() => generation == epoch && active;
    elapsed.reset();
    setState(() {
      loading = true;
      paused = false;
      manual = false;
      finished = false;
      failure = null;
      index = i;
      tapped = false;
      focus = null;
      length = 0;
    });
    record('opening');
    await Future<void>.delayed(const Duration(milliseconds: 630));
    if (!valid()) return;
    try {
      if (scene['dismissKeyboard'] == true) {
        FocusManager.instance.primaryFocus?.unfocus();
      }
      // Back out of a guide-opened sheet only during guided navigation.
      if (scene['reload'] == true) {
        for (int k = 0; k < 3 && locate(scene['target']) == null; k++) {
          NavigatorState? nav;
          void find(Element child) {
            if (child is StatefulElement &&
                child.state is NavigatorState &&
                (child.state as NavigatorState).canPop())
              nav = child.state as NavigatorState;
            child.visitChildElements(find);
          }

          if (guides.isEmpty) {
            context.visitChildElements(find);
          } else {
            guides.last.currentContext?.visitChildElements(find);
          }
          if (nav == null) break;
          await nav!.maybePop();
          await Future<void>.delayed(const Duration(milliseconds: 480));
          if (!valid()) return;
        }
      }
      SemanticsNode? n;
      for (int retry = 0; retry < 110; retry++) {
        if (!valid()) return;
        n = locate(scene['target']);
        if (n != null) break;
        if (retry >= 4 && scene['ifMissing'] != null) {
          final pre = locate(scene['ifMissing']);
          if (pre != null && retry % 15 == 4) action(pre);
        }
        if (retry == 20) record('waiting');
        await Future<void>.delayed(const Duration(milliseconds: 230));
      }
      if (!valid()) return;
      if (n == null) {
        problem();
        return;
      }
      final address = path('${scene["number"]}-$lang.wav').toNativeUtf8();
      try {
        length = _load(address);
      } finally {
        malloc.free(address);
      }
      if (length <= 0 || (!awaitingPlay && !muted && _play(1) == 0))
        throw StateError('Audio unavailable');
      setState(() {
        loading = false;
        focus = bounds(n!);
        paused = awaitingPlay;
      });
      // Preparing audio must never advance the first action or playback clock.
      if (awaitingPlay) {
        record('paused');
        return;
      }
      run();
    } catch (e) {
      if (!valid()) return;
      stop();
      setState(() {
        failure = 'Audio · Retry';
        paused = true;
        loading = false;
      });
      debugPrint('Hangar guide $e');
      record('error');
    }
  }

  void close() {
    stop();
    setState(() {
      closed = true;
    });
    if (!manual && depth > 0) unpark();
    record('closed');
    binding.pointerRouter.removeGlobalRoute(pointer);
  }

  @override
  void dispose() {
    stop();
    diagnostics?.cancel();
    if (!closed) binding.pointerRouter.removeGlobalRoute(pointer);
    binding.removeObserver(this);
    semantics.dispose();
    super.dispose();
  }

  Widget button(IconData icon, String label, VoidCallback? onTap) => IconButton(
    icon: Icon(icon, size: 21, semanticLabel: label),
    color: Colors.white,
    disabledColor: Colors.white24,
    constraints: const BoxConstraints(minWidth: 43, minHeight: 44),
    onPressed: onTap,
  );
  @override
  Widget build(BuildContext context) {
    final size = MediaQuery.sizeOf(context);
    final top =
        (manual && MediaQuery.viewInsetsOf(context).bottom > 0) ||
        (focus != null && focus!.center.dy > size.height * .52);
    final mint = const Color(0xff8af0cc);
    final title = recovering
        ? tr('Returning…|جارٍ الرجوع')
        : manual
        ? tr('Your turn|التحكّم لك')
        : finished
        ? tr('Tour complete|انتهت الجولة')
        : tr(scene['label']);
    final running = active && !loading;
    return Directionality(
      textDirection: TextDirection.ltr,
      child: Stack(
        fit: StackFit.expand,
        children: [
          widget.app,
          if (!closed) ...[
            if (focus != null && !manual && !finished)
              Positioned.fromRect(
                rect: focus!.inflate(3),
                child: IgnorePointer(
                  child: DecoratedBox(
                    decoration: BoxDecoration(
                      border: Border.all(color: mint, width: 2.5),
                      borderRadius: BorderRadius.circular(12),
                      boxShadow: [
                        BoxShadow(color: mint.withAlpha(45), blurRadius: 13),
                      ],
                    ),
                  ),
                ),
              ),
            Positioned(
              left: 12,
              right: 12,
              top: top ? MediaQuery.paddingOf(context).top + 6 : null,
              bottom: top
                  ? null
                  : MediaQuery.paddingOf(context).bottom + (manual ? 86 : 10),
              child: Directionality(
                textDirection: lang == 1
                    ? TextDirection.rtl
                    : TextDirection.ltr,
                child: Localizations(
                  locale: const Locale('en'),
                  delegates: const [
                    DefaultWidgetsLocalizations.delegate,
                    DefaultMaterialLocalizations.delegate,
                  ],
                  child: Theme(
                    data: ThemeData.dark(useMaterial3: true),
                    child: Material(
                      key: bar,
                      color: const Color(0xfa101a22),
                      elevation: 12,
                      borderRadius: BorderRadius.circular(20),
                      child: Padding(
                        padding: const EdgeInsets.fromLTRB(13, 3, 9, 2),
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Row(
                              children: [
                                Expanded(
                                  child: Text(
                                    '${index + 1}/${steps.length}   $title',
                                    maxLines: 2,
                                    overflow: TextOverflow.ellipsis,
                                    style: TextStyle(
                                      color: mint,
                                      fontSize: 14,
                                      fontWeight: FontWeight.bold,
                                    ),
                                  ),
                                ),
                                if (depth > 0 && !recovering)
                                  TextButton(
                                    onPressed: returnToScreen,
                                    child: Text(
                                      tr('My screen|شاشتي'),
                                      style: TextStyle(color: mint),
                                    ),
                                  ),
                                if (manual || finished)
                                  TextButton(
                                    onPressed: resume,
                                    child: Text(
                                      finished
                                          ? tr('Replay|إعادة')
                                          : tr('Resume|متابعة'),
                                      style: TextStyle(color: mint),
                                    ),
                                  ),
                                if (!manual && !finished && !recovering)
                                  TextButton(
                                    onPressed: () {
                                      lang = 1 - lang;
                                      begin(index);
                                    },
                                    child: Text(
                                      lang == 1 ? 'EN' : 'عربي',
                                      style: TextStyle(color: mint),
                                    ),
                                  ),
                                button(
                                  Icons.close,
                                  tr('Close tour|إغلاق الجولة'),
                                  close,
                                ),
                              ],
                            ),
                            if (!manual && !finished && !recovering) ...[
                              Align(
                                alignment: AlignmentDirectional.centerStart,
                                child: Text(
                                  failure ?? tr(scene['say']),
                                  maxLines: 4,
                                  overflow: TextOverflow.ellipsis,
                                  style: const TextStyle(
                                    color: Colors.white,
                                    fontSize: 13.5,
                                    height: 1.26,
                                  ),
                                ),
                              ),
                              const SizedBox(height: 7),
                              LinearProgressIndicator(
                                value: loading && !paused
                                    ? null
                                    : (length > 0
                                          ? (elapsed.elapsedMilliseconds /
                                                    length)
                                                .clamp(0.0, 1.0)
                                          : 0),
                                minHeight: 2,
                                color: mint,
                              ),
                              Row(
                                mainAxisAlignment:
                                    MainAxisAlignment.spaceBetween,
                                children: [
                                  button(
                                    Icons.skip_previous,
                                    tr('Previous|السابق'),
                                    index > 0 ? () => begin(index - 1) : null,
                                  ),
                                  if (awaitingPlay && failure == null)
                                    FilledButton.icon(
                                      onPressed: loading ? null : resume,
                                      style: FilledButton.styleFrom(
                                        backgroundColor: mint,
                                        foregroundColor: const Color(
                                          0xff101a22,
                                        ),
                                        minimumSize: const Size(86, 44),
                                        padding: const EdgeInsets.symmetric(
                                          horizontal: 12,
                                        ),
                                      ),
                                      icon: const Icon(Icons.play_arrow),
                                      label: Text(tr('Play|تشغيل')),
                                    )
                                  else
                                    button(
                                      running
                                          ? Icons.pause
                                          : failure != null
                                          ? Icons.refresh
                                          : Icons.play_arrow,
                                      running
                                          ? tr('Pause|إيقاف مؤقت')
                                          : tr('Resume|متابعة'),
                                      running ? () => pause(false) : resume,
                                    ),
                                  button(
                                    Icons.skip_next,
                                    tr('Next|التالي'),
                                    !awaitingPlay && index + 1 < steps.length
                                        ? () => begin(index + 1)
                                        : null,
                                  ),
                                  button(
                                    muted ? Icons.volume_off : Icons.volume_up,
                                    tr('Sound|الصوت'),
                                    () {
                                      setState(() {
                                        muted = !muted;
                                      });
                                      if (running) _play(muted ? 0 : 1);
                                    },
                                  ),
                                  button(
                                    Icons.touch_app_outlined,
                                    tr('Take over|تولّ التحكّم'),
                                    () => pause(true),
                                  ),
                                ],
                              ),
                            ],
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ],
        ],
      ),
    );
  }
}
