"""Sync only the guide and the test entry point. App-specific gates live in their owning repos."""

from mobile import *
import shutil

home = Path.home() / "Code/GitHub"
for k in sys.argv[2:] or repos:
    repo = home / repos[k]
    target = repo / "tool/hangar"
    target.mkdir(exist_ok=True, parents=True)
    shutil.copyfile("guide.dart", target / "guide.dart")
    name = (
        (repo / "pubspec.yaml").read_text().split("name: ")[1].splitlines()[0].strip()
    )
    (target / "main.dart").write_text(
        f"""// Build only for a separate local test install.
import 'package:{name}/main.dart' as app;
import 'guide.dart';
void main() {{
 if (!const bool.fromEnvironment('HQ_MOBILE_TOUR') || !const bool.fromEnvironment('HQ_LOCAL_TOURS')) {{
   throw StateError('The test entry point requires the mobile tour flags.');
 }}
 TourBinding();
 app.main();
}}
"""
    )
    if k in ["stack", "inversion", "yoga"]:
        router = "core" if k == "inversion" else "app"
        main = target / "main.dart"
        main.write_text(
            main.read_text()
            .replace(
                "import 'guide.dart';",
                f"""import 'guide.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:{name}/{router}/router.dart' show buildAppRouter;

final routes = Provider.autoDispose.family<GoRouter,GlobalKey<NavigatorState>>(
  (ref, key) => buildAppRouter(ref, key),
);

Widget navigation() {{
  final key = GlobalKey<NavigatorState>();
  return Consumer(builder:(context,ref,_) => Router.withConfig(config: ref.watch(routes(key))));
}}""",
            )
            .replace(
                " TourBinding();",
                " TourBinding.navigation = navigation;\n TourBinding();",
            )
        )
