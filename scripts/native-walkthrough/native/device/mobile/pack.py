"""Package a newly compiled debug Flutter entrypoint in this app's matching simulator/arm64 debug host."""

from mobile import *
from zipfile import ZipFile, ZIP_STORED, ZIP_DEFLATED
import plistlib, shutil

run = subprocess.check_call
r = root / "mobile"
sdk = Path.home() / "Library/Android/sdk/build-tools/36.0.0"
home = Path.home() / "Code/GitHub"


def package(key, platform):
    repo = home / repos[key]
    out = r / key
    kernel = out / (
        "android-arm64"
        if platform == "android" and (out / "android-arm64/kernel_blob.bin").exists()
        else "ios"
    )
    assert (kernel / "kernel_blob.bin").stat().st_size > 1000000
    if platform == "ios":
        base = repo / "build/ios/iphonesimulator/Runner.app"
        dest = out / "Runner.app"
        if not dest.exists():
            run(["cp", "-cR", base, dest])
        folder = dest / "Frameworks/App.framework/flutter_assets"
        assert (folder / "kernel_blob.bin").exists()
        for f in ["kernel_blob.bin", "AssetManifest.bin", "FontManifest.json"]:
            if (kernel / f).exists():
                shutil.copy2(kernel / f, folder / f)
        for sub in ["assets", "packages", "fonts"]:
            if (kernel / sub).exists():
                run(["rsync", "-a", str(kernel / sub) + "/", str(folder / sub) + "/"])
        # The debug host can predate the current pose family schema.
        if key == "yoga":
            shutil.copytree(
                repo / "assets/data", folder / "assets/data", dirs_exist_ok=True
            )
        shutil.copy2(r / "libHQAudio.dylib", dest / "Frameworks/")

        def update(plist, changes):
            data = plistlib.loads(plist.read_bytes())
            data.update(changes)
            plist.write_bytes(plistlib.dumps(data))

        update(
            dest / "Info.plist",
            {
                "FirebaseAnalyticsCollectionEnabled": False,
                "FirebaseCrashlyticsCollectionEnabled": False,
                "FirebaseAutomaticScreenReportingEnabled": False,
            },
        )
        if key == "doit":
            # Match the local Flutter SDK with the debug VM. The existing Doit
            # simulator host was built against a different Dart kernel version.
            reference = r / "early/Runner.app/Frameworks"
            shutil.copytree(
                reference / "Flutter.framework",
                dest / "Frameworks/Flutter.framework",
                dirs_exist_ok=True,
            )
            for snap in ["isolate_snapshot_data", "vm_snapshot_data"]:
                shutil.copy2(
                    reference / "App.framework/flutter_assets" / snap, folder / snap
                )
            run(["codesign", "-f", "-s", "-", dest / "Frameworks/Flutter.framework"])
            update(
                dest / "GoogleService-Info.plist",
                {
                    "PROJECT_ID": "demo-doit-hangar",
                    "GOOGLE_APP_ID": "1:1234567890:ios:0123456789012345678901",
                    "API_KEY": "A" + "0" * 38,
                    "GCM_SENDER_ID": "1234567890",
                    "STORAGE_BUCKET": "demo-doit-hangar.appspot.com",
                },
            )
        run(["codesign", "-f", "-s", "-", dest / "Frameworks/App.framework"])
        run(["codesign", "-f", "-s", "-", dest])
        (out / "ios.id").write_text(
            plistlib.loads((dest / "Info.plist").read_bytes())["CFBundleIdentifier"]
        )
    else:
        host = (
            repo if key != "doit" else r / "host/done_os"
        ) / "build/app/outputs/flutter-apk/app-debug.apk"
        keyfile = r / "test-key.jks"
        if not keyfile.exists():
            run(
                [
                    "keytool",
                    "-genkeypair",
                    "-keystore",
                    keyfile,
                    "-storepass",
                    "android",
                    "-alias",
                    "test",
                    "-keypass",
                    "android",
                    "-keyalg",
                    "RSA",
                    "-validity",
                    "3650",
                    "-dname",
                    "CN=Hangar local emulator",
                ]
            )
        partial = out / "tour.tmp.apk"
        aligned = out / "aligned.apk"
        target = out / "tour.apk"
        with ZipFile(host) as src, ZipFile(partial, "w") as dst:
            assert "assets/flutter_assets/kernel_blob.bin" in src.namelist()
            # Leela's existing Android host predates the current board images.
            # Use the matching app's bundled Flutter assets and manifest.
            replacements = {}
            if key == "leela":
                art = out / "Runner.app/Frameworks/App.framework/flutter_assets"
                for f in [*(art / "assets").rglob("*"), art / "AssetManifest.bin"]:
                    if f.is_file():
                        replacements[
                            "assets/flutter_assets/" + f.relative_to(art).as_posix()
                        ] = f
            if key == "yoga":
                for data in (repo / "assets/data").glob("*.json"):
                    replacements["assets/flutter_assets/assets/data/" + data.name] = (
                        data
                    )
            if key == "early":
                for image in (repo / "assets/previews").glob("*.webp"):
                    replacements[
                        "assets/flutter_assets/assets/previews/" + image.name
                    ] = image
            for f in src.infolist():
                n = f.filename
                if n in replacements:
                    continue
                if n.startswith("META-INF/") and n.endswith(
                    (".SF", ".RSA", ".DSA", "MANIFEST.MF")
                ):
                    continue
                if n.startswith("lib/") and not n.startswith("lib/arm64-v8a/"):
                    continue
                if n.startswith("assets/flutter_assets/"):
                    local = kernel / n[len("assets/flutter_assets/") :]
                    if local.is_file() and n.split("/")[-1] in [
                        "kernel_blob.bin",
                        "AssetManifest.bin",
                        "FontManifest.json",
                    ]:
                        continue
                dst.writestr(f, src.read(f))
            for archive_path, source in replacements.items():
                dst.write(source, archive_path, compress_type=ZIP_STORED)
            for name in ["kernel_blob.bin", "AssetManifest.bin", "FontManifest.json"]:
                if (
                    kernel / name
                ).exists() and "assets/flutter_assets/" + name not in replacements:
                    dst.write(
                        kernel / name,
                        "assets/flutter_assets/" + name,
                        compress_type=ZIP_STORED,
                    )
            dst.write(
                r / "libHQAudio.so",
                "lib/arm64-v8a/libHQAudio.so",
                compress_type=ZIP_STORED,
            )
        run([sdk / "zipalign", "-f", "-P", "16", "4", partial, aligned])
        run(
            [
                sdk / "apksigner",
                "sign",
                "--ks",
                keyfile,
                "--ks-pass",
                "pass:android",
                "--out",
                target,
                aligned,
            ]
        )
        metadata = subprocess.check_output(
            [sdk / "aapt", "dump", "badging", target], stderr=subprocess.DEVNULL
        ).decode()
        (out / "android.id").write_text(
            metadata.split("package: name='")[1].split("'")[0]
        )
        partial.unlink()
        aligned.unlink()
    print("ready", key, platform, flush=True)


if __name__ == "__main__":
    for k in sys.argv[2:]:
        for platform in os.getenv("PLATFORMS", "ios android").split():
            package(k, platform)
