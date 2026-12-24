import os, sys, json, hashlib, subprocess, wave
from pathlib import Path

root = Path(sys.argv[1])
base = Path(__file__).resolve().parents[2]
repos = dict(
    stack="stack_quest",
    early="early_set",
    inversion="inversion-quest",
    scribe="scribe_quest",
    doit="done_os",
    yoga="yoga_quest",
    leela="leela/leela_quest",
)


def script(key):
    g = json.loads((base / "guides" / f"{key}.json").read_text())

    def edit(i, target, label, say):
        g["scenes"][i] = dict(target=target, label=label, say=say, click=True)

    if key == "handstand":
        g = json.loads(Path("handstand.json").read_text())
    if key == "yoga":
        g["title"] = "From a pose to a class|من وضعية إلى حصة"
        g["roles"] = [
            ["Practitioner|ممارس", "Explore the pose atlas|استكشف أطلس الوضعيات"],
            ["Teacher|معلّم", "Find a class plan|اختر خطة حصة"],
        ]
        edit(
            0,
            "Poses",
            "Open the atlas|أطلس الوضعيات",
            "Open Poses to see how movements connect in the pose atlas.|افتح الوضعيات لترى كيف ترتبط الحركات في الأطلس.",
        )
        edit(
            1,
            "Pose families",
            "Explore pose families|عائلات الوضعيات",
            "Switch to pose families to compare movements that share a starting position.|انتقل إلى عائلات الوضعيات لمقارنة حركات تبدأ من الوضعية نفسها.",
        )
        edit(
            2,
            "My classes",
            "Your teaching library|مكتبة الحصص",
            "Open My classes to find the sequences you have saved for teaching.|افتح حصصي للعثور على التسلسلات التي حفظتها للتدريس.",
        )
        edit(
            3,
            "Ready-made",
            "A ready-made class|حصة جاهزة",
            "Switch to Ready-made to explore complete classes you can use as a starting point.|انتقل إلى الحصص الجاهزة لاستكشاف خطط كاملة يمكنك البدء بها.",
        )
    if key == "leela":
        g["title"] = "Read a journey on the board|اقرأ رحلة على اللوحة"
        g["roles"] = [
            ["Reader|قارئ", "Follow the path|تتبّع المسار"],
            ["Facilitator|ميسّر", "Explain a turn|اشرح النقلة"],
        ]
        for i, (target, label, say) in enumerate(
            [
                (
                    "Snakes",
                    "Follow the journey|تتبّع الرحلة",
                    "On this practice board, hide the snakes to see where the arrows can take you.|أخفِ الثعابين على لوحة التدريب لترى إلى أين تأخذك الأسهم.",
                ),
                (
                    "Snakes",
                    "Trace a return|مسار العودة",
                    "Bring the snakes back to compare the routes that lead down the board.|أظهر الثعابين من جديد لمقارنة مسارات الهبوط على اللوحة.",
                ),
                (
                    "Arrows",
                    "Explain a setback|اشرح التراجع",
                    "Hide the arrows to focus the group on the squares connected by snakes.|أخفِ الأسهم للتركيز مع المجموعة على المربعات التي تصل بينها الثعابين.",
                ),
                (
                    "Arrows",
                    "Explore together|استكشاف جماعي",
                    "Restore the arrows. Take over and tap any square to read its story together.|أظهر الأسهم مجدداً. تولّ التحكّم والمس أي مربع لقراءة قصته معاً.",
                ),
            ]
        ):
            edit(i, target, label, say)
    if key == "early":
        # Settings is always on screen here, so try the nearer step first.
        g["scenes"][5]["ifMissing"].reverse()
    if key == "doit":
        for i in (0, 2):
            g["scenes"][i]["ifMissing"] = ["has:Execute Tab 1"]
        g["scenes"][1]["dismissKeyboard"] = True
    if key == "scribe":
        g["scenes"][0][
            "say"
        ] = "Check the device notice before you record a conversation. Your microphone is still off.|راجع إشعار الجهاز قبل تسجيل المحادثة. الميكروفون ما زال مغلقاً."
        g["scenes"][1][
            "say"
        ] = "Return to Conversations to find notes and recordings stored on this device.|عد إلى المحادثات للعثور على الملاحظات والتسجيلات المحفوظة على هذا الجهاز."
    for i, s in enumerate(g["scenes"]):
        if (key in ("yoga", "leela", "scribe") and i % 2 == 1) or (
            key == "doit" and i == 1
        ):
            s["restorePrevious"] = True
        s["audio"] = [
            l + "-" + hashlib.sha256(v.encode()).hexdigest()[:12]
            for l, v in zip(["en", "ar"], s["say"].split("|"))
        ]
    return g


if __name__ == "__main__":
    exec((base / "speech.py").read_text().split("while True:")[0])
    for key in sys.argv[2:] or repos:
        d = root / "mobile" / key
        d.mkdir(exist_ok=True, parents=True)
        (d / "audio").mkdir(exist_ok=True)
        g = script(key)
        for i, s in enumerate(g["scenes"]):
            for j, v in enumerate(s["say"].split("|")):
                dest = d / "audio" / f"{i}-{j}.wav"
                speak(key, v, ["en", "ar"][j])
                sound = root / "media" / key / (s["audio"][j] + ".mp3")
                raw = subprocess.check_output(
                    [
                        "ffmpeg",
                        "-loglevel",
                        "error",
                        "-i",
                        sound,
                        "-ac",
                        "1",
                        "-ar",
                        "24000",
                        "-f",
                        "s16le",
                        "-",
                    ]
                )
                with wave.open(str(dest), "wb") as w:
                    w.setparams((1, 2, 24000, 0, "NONE", "not compressed"))
                    w.writeframes(raw)
        (d / "guide.json").write_text(json.dumps(g, ensure_ascii=False))
