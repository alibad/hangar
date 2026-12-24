// Bundle this module into the owning app. No iframe, model emulation, or account writes.
async function mount(D, css, zipSync) {
  // An app's own admin can serve its guided copy from its own address. That page
  // sets hqTour: the folder of the app copy, and the one with narration and films.
  // Everywhere else the guide runs only on this computer.
  const hosted = window.hqTour;
  if (
    (!hosted && !["localhost", "127.0.0.1"].includes(location.hostname)) ||
    document.querySelector("hq-app-tour")
  )
    return;
  const id = D.id,
    K = "hq:native:" + id,
    active = "hq:active",
    base = "http://127.0.0.1:3370/",
    media = hosted ? hosted.media : base + "media/" + id + "/";
  const at = (path) => {
    const url = new URL((hosted ? hosted.app : "") + path, location.origin);
    if (hosted) url.pathname = url.pathname.replace(/\/$/, "");
    return url;
  };
  const read = (store, k, d) => {
    try {
      return JSON.parse(store.getItem(k)) ?? d;
    } catch {
      return d;
    }
  };
  const save = (store, k, v) => {
    try {
      store.setItem(k, JSON.stringify(v));
      return true;
    } catch {
      return false;
    }
  };
  const q = new URLSearchParams(location.search),
    fresh = q.get("walkthrough") === id;
  if (!fresh && sessionStorage.getItem(active) !== id) return;
  if (!document.body)
    await new Promise((resolve) =>
      document.addEventListener("DOMContentLoaded", resolve, { once: true }),
    );
  const old = read(sessionStorage, K, null);
  const options = [
    ["Overview|نظرة عامة", D.title, ...D.scenes.map((_, i) => i)],
    ...D.roles.map((r, i) => [...r, i * 2, i * 2 + 1]),
  ];
  const prefs = read(localStorage, K + ":settings", {});
  let state =
    fresh || !old
      ? {
          role: options[+q.get("tour")] ? +q.get("tour") : 0,
          step: 0,
          mode: "home",
          lang:
            q.get("lang") === "ar"
              ? "ar"
              : q.get("lang") === "en"
                ? "en"
                : prefs.lang || "en",
          voice: prefs.voice || "ali",
          cc: prefs.cc !== false,
        }
      : old;
  if (fresh) {
    if (q.get("play") === "live") {
      state.mode = "live";
      state.step = +q.get("chapter") || 0;
    }
    if (q.get("play") === "film") state.mode = "film";
    const clean = new URL(location.href);
    for (const name of ["walkthrough", "lang", "tour", "play", "chapter"])
      clean.searchParams.delete(name);
    history.replaceState(history.state, "", clean);
  }
  const host = document.createElement("hq-app-tour");
  const shadow = host.attachShadow({ mode: "open" });
  shadow.innerHTML =
    "<style>" +
    css +
    '</style><div id="halo" hidden></div><div id="root"></div>';
  const $ = (s) => shadow.querySelector(s),
    root = $("#root"),
    halo = $("#halo");
  document.body.append(host);
  const audio = new Audio();
  let epoch = 0,
    paused = true,
    exploring = false,
    complete = false,
    target = null,
    view = "",
    watcher,
    clip = null,
    afterAction = false,
    deviceVoice,
    lastFocus = document.activeElement;
  const t = (e, a) => (state.lang === "ar" ? a : e),
    tr = (s) => s.split("|")[state.lang === "ar" ? 1 : 0] || s.split("|")[0];
  const escape = (s) =>
    String(s ?? "").replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
  const txt = (s) => escape(tr(s)),
    order = () => options[state.role].slice(2),
    scene = () => D.scenes[order()[state.step]],
    cp = () => K + ":" + state.role;
  const persist = () => {
    sessionStorage.setItem(active, id);
    save(sessionStorage, K, state);
    save(localStorage, K + ":settings", {
      lang: state.lang,
      cc: state.cc,
      voice: state.voice,
    });
  };
  const checkpoint = () =>
    save(localStorage, cp(), {
      step: state.step,
      done: complete,
      scene: scene().label,
    });
  const jumpURL = (i, autoplay = false) => {
    const url = at(D.scenes[order()[i]].path);
    url.searchParams.set("walkthrough", id);
    url.searchParams.set("tour", state.role);
    url.searchParams.set("lang", state.lang);
    if (autoplay) {
      url.searchParams.set("play", "live");
      url.searchParams.set("chapter", i);
    }
    return url.href;
  };
  const btn = (name, label, cls = "", attrs = "") =>
    '<button type="button" data-act="' +
    name +
    '" class="' +
    cls +
    '" ' +
    attrs +
    ">" +
    label +
    "</button>";
  const icon = (name, label, glyph) =>
    btn(name, glyph, "", 'aria-label="' + label + '" title="' + label + '"');
  const langSwitch = () => btn("lang", t("عربي", "EN"));
  const header = () =>
    '<header class="row head"><i></i><b>' +
    escape(D.brand) +
    '</b><div class="g"></div>' +
    langSwitch() +
    icon("fullscreen", t("Fullscreen", "ملء الشاشة"), "⛶") +
    icon("feedback", t("Feedback", "ملاحظات"), "✎") +
    icon("close", t("Close tour", "إغلاق الجولة"), "✕") +
    "</header>";
  const p2 = (x) => String(x).padStart(2, "0");
  const storeMode = (m) => {
    state.mode = m;
    persist();
  };
  const show = (v, html) => {
    view = v;
    host.dataset.view = v;
    root.dir = t("ltr", "rtl");
    root.lang = state.lang;
    root.innerHTML = html;
  };
  const panel = (title, body) =>
    show(
      "panel",
      '<div class="deck" role="dialog" aria-label="' +
        escape(title) +
        '">' +
        header() +
        '<div class="pad"><h2>' +
        escape(title) +
        "</h2>" +
        body +
        '<div class="action">' +
        btn("back", t("← Back", "عودة →")) +
        "</div></div></div>",
    );
  function stop() {
    epoch++;
    paused = true;
    clearInterval(watcher);
    halo.hidden = true;
    audio.pause();
    clip?.pause();
    clip = null;
    target = null;
    if (deviceVoice) {
      speechSynthesis.cancel();
      deviceVoice = null;
    }
  }
  function close() {
    stop();
    sessionStorage.removeItem(active);
    sessionStorage.removeItem(K);
    clearInterval(heartbeat);
    host.remove();
    abort.abort();
    lastFocus?.focus?.({ preventScroll: true });
  }
  function choices() {
    return options
      .map(([role, title], i) =>
        btn(
          "role-" + i,
          "<small>" + txt(role) + "</small>" + txt(title),
          "",
          'aria-pressed="' + (state.role === i) + '"',
        ),
      )
      .join("");
  }
  function steps() {
    return order()
      .map((i, n) =>
        btn("step-" + n, "<b>" + p2(n + 1) + "</b> " + txt(D.scenes[i].label)),
      )
      .join("");
  }
  function home() {
    stop();
    state.hidden = false;
    exploring = complete = false;
    storeMode("home");
    const c = read(localStorage, cp(), {}),
      resume =
        c.step > 0 && !c.done && D.scenes[order()[c.step]]?.label === c.scene;
    show(
      "home",
      '<div class="deck" role="dialog" aria-label="' +
        t("Guided tours", "الجولات") +
        '">' +
        header() +
        '<section class="pad"><div class="cover"><div><div class="eyebrow">' +
        txt(options[state.role][0]) +
        " · " +
        order().length +
        " " +
        t("chapters", "فصول") +
        "</div><h1>" +
        txt(options[state.role][1]) +
        '</h1><div class="row wrap">' +
        btn("start", "▶ &nbsp;" + t("Play live", "تشغيل حيّ"), "primary") +
        btn("film", t("Watch film", "شاهد الفيلم")) +
        (!hosted &&
        [
          "handstand",
          "doit",
          "stack",
          "early",
          "inversion",
          "scribe",
          "leela",
          "yoga",
        ].includes(id)
          ? btn("mobile", t("Open mobile app ↗", "فتح تطبيق الهاتف ↗"))
          : "") +
        (resume
          ? btn(
              "step-" + c.step,
              t("Resume", "متابعة") + " · " + p2(c.step + 1),
            )
          : "") +
        '</div></div><img alt="" src="' +
        media +
        "poster-" +
        (id === "system" && !state.role ? 5 : order()[0]) +
        '.jpg"></div><div class="roles">' +
        choices() +
        "</div><p>" +
        t(
          "The guide uses this app. Touch any control to take over. Resume restarts this chapter here. Rejoin keeps your changes in this tab and opens another.",
          "تعمل الجولة داخل التطبيق. المس أي أداة لتتولّى التحكم. استأنف الفصل هنا أو تابعه في صفحة أخرى للاحتفاظ بتغييراتك.",
        ) +
        '</p><div class="steps">' +
        steps() +
        '</div><div class="row between wrap action">' +
        (hosted
          ? ""
          : '<a href="' +
            base +
            '" target="_blank" rel="noopener">' +
            t("← All apps", "كل التطبيقات →") +
            "</a>") +
        btn("download", t("Downloads", "التنزيلات")) +
        btn("voice", speakerName()) +
        "</div></section></div>",
    );
    if (D.roles.length > 2 && innerWidth > 660)
      $(".roles").style.gridTemplateColumns = "1fr 1fr";
    const img = $("img");
    img.onerror = () => {
      img.remove();
      $(".cover").style.gridTemplateColumns = "1fr";
    };
  }
  function speakerName() {
    return state.voice === "off"
      ? t("Muted", "صامت")
      : state.voice === "device"
        ? t("Device voice", "صوت الجهاز")
        : t("Ali’s voice", "صوت علي");
  }
  const resetControl = () =>
    icon("reset", t("Reset tour", "إعادة ضبط الجولة"), "↺");
  function resetTour() {
    // Only the selected tour owns this checkpoint. Keep app data and preferences.
    stop();
    try {
      localStorage.removeItem(cp());
    } catch {}
    state.hidden = false;
    state.step = 0;
    storeMode("home");
    location.replace(jumpURL(0));
  }
  function dock(msg = "", error = false) {
    if (state.hidden && !error && !paused && !complete && !exploring) {
      mini();
      return;
    }
    if (error || complete) state.hidden = false;
    const s = scene();
    let action = complete
      ? btn("start", t("↻ Replay", "إعادة"), "primary")
      : exploring
        ? btn("rejoin", t("Rejoin ↗", "متابعة ↗"), "primary")
        : btn(
            "pause",
            paused && host.dataset.status !== "loading" ? "▶" : "Ⅱ",
            "primary",
            'aria-label="' +
              (paused && host.dataset.status !== "loading"
                ? t("Play", "تشغيل")
                : t("Pause", "إيقاف مؤقت")) +
              '"',
          );
    show(
      "live",
      '<section class="dock" aria-label="' +
        escape(D.brand) +
        '"><div class="row"><span class="eyebrow">' +
        p2(state.step + 1) +
        " / " +
        p2(order().length) +
        '</span><span class="title">' +
        txt(s.label) +
        '</span><div class="g"></div><span class="muted extra">' +
        txt(options[state.role][0]) +
        "</span>" +
        langSwitch() +
        resetControl() +
        icon("hide", t("Hide guide", "إخفاء"), "−") +
        icon("close", t("Close tour", "إغلاق"), "✕") +
        '</div><div class="progress" dir="ltr">' +
        order()
          .map((i, n) =>
            btn(
              "step-" + n,
              "<i></i>",
              "",
              'aria-label="' + txt(D.scenes[i].label) + '"',
            ),
          )
          .join("") +
        '</div><span class="time" role="progressbar" aria-label="' +
        t("Chapter playback", "تقدم الفصل") +
        '"></span><div role="status" class="copy ' +
        (error ? "error" : "") +
        '">' +
        (msg ? escape(msg) : state.cc ? txt(s.say) : "") +
        '</div><div class="row actions"><div class="row" dir="ltr">' +
        icon("prev", t("Previous", "السابق"), "❮") +
        action +
        icon("next", t("Next", "التالي"), "❯") +
        "</div>" +
        btn("chapters", t("Chapters", "الفصول")) +
        '<div class="g"></div>' +
        btn("voice", speakerName(), "extra") +
        btn("cc", "CC", "", 'aria-pressed="' + state.cc + '"') +
        icon("more", t("More controls", "المزيد"), "•••") +
        "</div></section>",
    );
    $('[data-act="prev"]').disabled = state.step === 0;
    $('[data-act="next"]').disabled = state.step >= order().length - 1;
    paint();
  }
  function paint() {
    const clock = $(".time");
    if (clock) {
      const loaded = target && Number.isFinite(audio.duration);
      const percent = complete
        ? 100
        : loaded
          ? Math.round((100 * audio.currentTime) / audio.duration)
          : 0;
      clock.setAttribute("aria-valuenow", percent);
      clock.setAttribute(
        "aria-valuetext",
        percent +
          "% · " +
          (state.voice === "ali" && audio.muted
            ? t("Muted", "صامت")
            : speakerName()),
      );
    }
    root
      .querySelectorAll(".progress i")
      .forEach((el, i) =>
        el.style.setProperty(
          "--played",
          (complete || i < state.step
            ? 100
            : i === state.step
              ? (audio.currentTime / audio.duration) * 100 || 0
              : 0) + "%",
        ),
      );
    if (
      !target?.isConnected ||
      exploring ||
      complete ||
      !visible(target) ||
      view !== "live"
    ) {
      halo.hidden = true;
      return;
    }
    let b = target.getBoundingClientRect(),
      rect = $(".dock")?.getBoundingClientRect();
    if (!rect) return;
    const width = Math.min(b.width + 12, innerWidth - 14),
      h = Math.min(b.height + 12, innerHeight - 14);
    Object.assign(halo.style, {
      left: Math.min(innerWidth - width - 7, Math.max(7, b.left - 6)) + "px",
      top: Math.min(innerHeight - h - 7, Math.max(7, b.top - 6)) + "px",
      width: width + "px",
      height: h + "px",
    });
    halo.hidden = false;
    $(".dock").classList.toggle(
      "top",
      b.bottom > innerHeight - rect.height - 24 && b.top > rect.height + 26,
    );
  }
  function visible(el) {
    if (
      !el?.isConnected ||
      !el.getClientRects().length ||
      el.closest("[hidden],[inert]")
    )
      return false;
    const r = el.getBoundingClientRect(),
      cs = getComputedStyle(el);
    return (
      r.width > 0 &&
      r.height > 0 &&
      cs.visibility !== "hidden" &&
      (cs.opacity !== "0" || el.localName.startsWith("flt-"))
    );
  }
  const normalize = (x) =>
    String(x || "")
      .replace(/\s+/g, " ")
      .trim();
  const roots = () => {
    const a = [document];
    for (const r of a)
      for (const el of r.querySelectorAll(
        "flt-glass-pane,flt-view,flutter-view,flt-semantics-host,flt-scene-host,flt-canvas-container,flt-semantics",
      ))
        if (el.shadowRoot) a.push(el.shadowRoot);
    return a;
  };
  function locate(key) {
    if (Array.isArray(key)) {
      for (const k of key) {
        const n = locate(k);
        if (n) return n;
      }
      return;
    }
    const text = /^(text|has):/.test(key);
    for (const tree of roots()) {
      if (!text) {
        const el = Array.from(tree.querySelectorAll(key)).find(visible);
        if (el) return el;
        continue;
      }
      const value = normalize(key.slice(key.indexOf(":") + 1));
      let found,
        score = Infinity;
      for (const el of tree.querySelectorAll(
        "button,a,input,h1,h2,h3,h4,h5,h6,label,li,summary,span,p,em,strong,b,small,section,nav,article,option,output,td,th,dt,dd,div,[role],flt-semantics,flt-semantics span",
      )) {
        const str = [
          el.getAttribute("aria-label"),
          el.getAttribute("title"),
          el.textContent,
        ]
          .map(normalize)
          .find((x) =>
            key.startsWith("text:")
              ? x === value
              : x.toLowerCase().includes(value.toLowerCase()),
          );
        const rank = str
          ? str.length +
            (el.matches("button,a,[role=button],[role=tab],flt-semantics")
              ? 0
              : 0.25)
          : Infinity;
        if (rank < score && visible(el)) {
          found = el;
          score = rank;
        }
      }
      if (found)
        return (
          found.closest("button,a,[role=button],[role=tab],flt-semantics") ||
          found
        );
    }
  }
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function find(key, n, ms = id === "rts" ? 90000 : 30000) {
    const end = Date.now() + ms;
    while (n === epoch && Date.now() < end) {
      const el = locate(key);
      if (el && !el.disabled && el.getAttribute("aria-disabled") !== "true")
        return el;
      await wait(180);
    }
    if (n === epoch) throw Error("Missing " + JSON.stringify(key));
  }
  function routeMatches(path) {
    const u = at(path),
      here = new URL(location.href);
    return (
      here.pathname.replace(/\/$/, "") === u.pathname.replace(/\/$/, "") &&
      (!u.hash || here.hash === u.hash) &&
      [...u.searchParams].every(([k, v]) => here.searchParams.get(k) === v)
    );
  }
  function point(el) {
    if (!el) return;
    target = el;
    el.scrollIntoView({
      block:
        el.getBoundingClientRect().height > innerHeight * 0.8
          ? "start"
          : "center",
      inline: "nearest",
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
    paint();
  }
  function click(el) {
    if (!el || (el.matches("button[type=submit]") && el.form))
      throw Error("Unavailable or submitting control");
    if (id === "poly" && el.closest('button[aria-label="ذ"]')) {
      el.dispatchEvent(
        new PointerEvent("pointerdown", {
          pointerType: "mouse",
          isPrimary: true,
          bubbles: true,
          cancelable: true,
        }),
      );
      el.dispatchEvent(
        new PointerEvent("pointerup", {
          pointerType: "mouse",
          isPrimary: true,
          bubbles: true,
        }),
      );
    } else el.click();
  }
  function fail(e) {
    console.warn("Tour paused:", id, state.step, e.message);
    stop();
    host.dataset.status = "error";
    dock(
      audio.error && hosted
        ? t(
            "Narration unavailable. Reload the page, then press Play.",
            "التعليق الصوتي غير متاح. أعد تحميل الصفحة ثم اضغط تشغيل.",
          )
        : audio.error
        ? t(
            "Narration unavailable. Check Hangar Tours and press Play to retry.",
            "التعليق الصوتي غير متاح. تأكد من تشغيل مكتبة الجولات ثم اضغط تشغيل للمحاولة مجددًا.",
          )
        : t(
            "This step is unavailable. Retry or choose another chapter.",
            "هذه الخطوة غير متاحة. أعد المحاولة أو اختر فصلاً آخر.",
          ),
      true,
    );
  }
  function take() {
    if (view !== "live" || exploring || complete) return;
    stop();
    exploring = true;
    storeMode("explore");
    host.dataset.status = "manual";
    manual();
  }
  function rejoin(i) {
    const a = document.createElement("a");
    a.target = "_blank";
    a.rel = "noopener";
    a.href = jumpURL(i, true);
    document.body.append(a);
    a.click();
    a.remove();
  }
  function mini() {
    show(
      "mini",
      '<div class="mini">' +
        btn("restore", "▶ " + t("Tour", "الجولة")) +
        "</div>",
    );
    halo.hidden = true;
  }
  async function play(i, arrived = false, reset = false) {
    if (i < 0 || i >= order().length) return;
    if (exploring && !arrived) {
      rejoin(i);
      return;
    }
    stop();
    const n = epoch;
    state.step = i;
    complete = false;
    exploring = false;
    afterAction = false;
    const s = scene();
    state.mode = "live";
    persist();
    checkpoint();
    host.dataset.status = "loading";
    host.dataset.step = String(order()[i]);
    if (!arrived && (!routeMatches(s.path) || s.reload || reset)) {
      storeMode("arrive");
      const u = at(s.path);
      if (u.pathname === location.pathname && u.search === location.search) {
        history.replaceState(history.state, "", u);
        location.reload();
      } else location.assign(u);
      return;
    }
    dock(t("Opening the next chapter…", "جارٍ فتح الفصل…"));
    try {
      if (arrived && !routeMatches(s.path)) {
        throw Error("Unexpected path " + location.pathname);
      }
      for (const step of s.prepare ||
        (s.ifMissing && !locate(s.target) && !(s.already && locate(s.already))
          ? s.ifMissing
          : [])) {
        let el = await find(step, n);
        if (epoch !== n) return;
        await wait(350);
        if (epoch !== n) return;
        if (!visible(el)) el = await find(step, n);
        if (epoch !== n) return;
        click(el);
        await wait(390);
      }
      let el = await find(s.target, n);
      if (epoch !== n) return;
      await wait(320);
      if (epoch !== n) return;
      if (!visible(el)) el = await find(s.target, n);
      if (epoch !== n) return;
      target = el;
      paused = false;
      dock();
      point(el);
      watcher = setInterval(paint, 100);
      host.dataset.status = "ready";
      const uri = media + s.audio[state.lang] + ".mp3";
      audio.crossOrigin = "anonymous";
      audio.src = uri;
      audio.muted = state.voice !== "ali";
      audio.preload = "auto";
      const speech = () => {
        if (state.voice !== "device") return;
        const voice = speechSynthesis
          .getVoices()
          .find((v) => v.localService && v.lang.startsWith(state.lang));
        if (!voice) return;
        const msg = new SpeechSynthesisUtterance(tr(s.say));
        msg.voice = voice;
        msg.lang = voice.lang;
        deviceVoice = msg;
        msg.onend = msg.onerror = () => {
          if (deviceVoice === msg) deviceVoice = null;
        };
        speechSynthesis.speak(msg);
      };
      // A restarting local media server can briefly reject even a valid MP3.
      // Retry only playback, never the scene's app actions.
      const retryDelays = [400, 1000, 2000, 4000];
      const start = async (attempt = 0) => {
        try {
          await audio.play();
          if (n === epoch && !paused) {
            if (attempt) dock();
            speech();
          }
        } catch (e) {
          if (n !== epoch || paused) return;
          if (e.name === "NotAllowedError") {
            paused = true;
            dock(
              t("Press play to enable narration.", "اضغط تشغيل لسماع التعليق."),
            );
            host.dataset.status = "blocked";
            return;
          }
          if (attempt < retryDelays.length) {
            dock(
              t("Reconnecting to narration…", "جارٍ الاتصال بالتعليق الصوتي…"),
            );
            await wait(retryDelays[attempt]);
            if (n !== epoch || paused) return;
            audio.src = uri;
            return start(attempt + 1);
          }
          throw e;
        }
      };
      await start();
      if (epoch !== n) return;
      let ticks = 0;
      while (n === epoch) {
        await wait(70);
        if (n !== epoch) return;
        if (paused) continue;
        if (audio.error) throw Error(audio.error.message);
        if (
          !afterAction &&
          (audio.currentTime >= audio.duration * 0.52 || audio.ended)
        ) {
          afterAction = true;
          if (s.click) {
            const node = await find(s.target, n, 3000);
            if (n !== epoch) return;
            if (paused) {
              afterAction = false;
              continue;
            }
            click(node);
            await wait(180);
            if (n !== epoch) return;
            if (s.expect) {
              const result = await find(s.expect, n, s.wait || 10000);
              if (n !== epoch) return;
              point(result);
            }
          }
          if (n !== epoch) return;
          host.dataset.status = "verified";
        }
        if (audio.ended && afterAction && !deviceVoice && ++ticks >= 6) {
          if (i + 1 < order().length) {
            play(i + 1);
            return;
          }
          stop();
          complete = true;
          checkpoint();
          storeMode("complete");
          host.dataset.status = "done";
          dock(
            t(
              "Tour complete. Explore the app or choose another perspective.",
              "اكتملت الجولة. استكشف التطبيق أو اختر دوراً آخر.",
            ),
          );
          return;
        }
      }
    } catch (e) {
      if (n === epoch) fail(e);
    }
  }
  const pulse = () =>
    hosted ||
    fetch(base + "pulse/" + id, { cache: "no-store" }).catch(() => {});
  pulse();
  const heartbeat = setInterval(pulse, 120000);
  const abort = new AbortController(),
    listeners = { signal: abort.signal, capture: true };
  const info = () =>
    panel(
      t("Tour controls", "أدوات الجولة"),
      '<div class="row wrap">' +
        btn("reset", t("Reset tour", "إعادة ضبط الجولة")) +
        btn("library", t("All tours", "كل الجولات")) +
        btn("voice", speakerName()) +
        btn("film", t("Watch film", "شاهد الفيلم")) +
        btn("download", t("Downloads", "التنزيلات")) +
        btn("feedback", t("Feedback", "ملاحظات")) +
        btn("fullscreen", t("Fullscreen", "ملء الشاشة")) +
        "</div>",
    );
  const movie = (i) => media + "scene-" + i + "-" + state.lang + ".mp4";
  const film = () => {
    stop();
    storeMode("film");
    panel(
      txt(options[state.role][1]),
      '<video controls crossorigin="anonymous" playsinline autoplay poster="' +
        media +
        "poster-" +
        (id === "system" && !state.role ? 5 : order()[0]) +
        '.jpg" src="' +
        media +
        "tour-" +
        state.role +
        "-" +
        state.lang +
        '.mp4"><track kind="captions" src="' +
        media +
        "tour-" +
        state.role +
        "-" +
        state.lang +
        '.vtt" srclang="' +
        state.lang +
        '" label="' +
        t("English", "العربية") +
        '" ' +
        (state.cc ? "default" : "") +
        '></video><p role="status"></p>' +
        btn("start", t("Play live", "تشغيل حيّ"), "primary") +
        btn("download", t("Downloads", "التنزيلات")),
    );
    clip = $("video");
    clip.onerror = () => {
      $("[role=status]").textContent = t(
        "Film unavailable. You can still play live.",
        "الفيلم غير متاح. يمكنك تشغيل الجولة الحية.",
      );
    };
  };
  function saveFile(name, data) {
    const a = document.createElement("a");
    a.download = name;
    a.href = URL.createObjectURL(data);
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  }
  function pause() {
    paused = true;
    audio.pause();
    if (deviceVoice) speechSynthesis.pause();
  }
  function feedback() {
    panel(
      t("Feedback", "ملاحظات"),
      "<p>" +
        txt(options[state.role][0]) +
        " · " +
        txt(scene().label) +
        '</p><textarea maxlength="3000" aria-label="Feedback" placeholder="' +
        t("What could be clearer?", "ما الذي يحتاج إلى توضيح؟") +
        '"></textarea><p role="status">' +
        t(
          "Notes stay in this browser. Export to share.",
          "تبقى الملاحظات هنا. صدّرها لمشاركتها.",
        ) +
        "</p>" +
        btn("save-note", t("Save note", "حفظ"), "primary") +
        btn("export", t("Export notes", "تصدير")),
    );
    $("textarea").focus();
  }
  function manual() {
    state.hidden = false;
    show(
      "live",
      '<section class="mini row" aria-label="' +
        t("Exploring", "الاستكشاف") +
        '"><span role="status" class="manual">' +
        t("You’re in control", "التحكّم لك") +
        "</span>" +
        btn(
          "resume",
          t("Resume", "استئناف"),
          "primary",
          'title="' + t("Restart this chapter here", "إعادة الفصل هنا") + '"',
        ) +
        btn(
          "rejoin",
          t("Rejoin ↗", "متابعة ↗"),
          "",
          'title="' + t("Resume in a new tab", "المتابعة في صفحة أخرى") + '"',
        ) +
        icon("more", t("More controls", "المزيد"), "•••") +
        icon("close", t("Close tour", "إغلاق الجولة"), "✕") +
        "</section>",
    );
  }
  function back() {
    if (clip) {
      stop();
      home();
      return;
    }
    if (exploring) {
      manual();
      return;
    }
    if (state.mode === "home" || state.mode === "film") {
      home();
      return;
    }
    dock();
  }
  shadow.addEventListener(
    "click",
    async (e) => {
      const b = e.target.closest("button[data-act]");
      if (!b) return;
      const a = b.dataset.act;
      if (a === "mobile") {
        window.open(
          base +
            "?mobile=" +
            id +
            "&lang=" +
            state.lang +
            "&tour=" +
            state.role,
          "_blank",
          "noopener",
        );
        return;
      }
      if (a === "close") {
        close();
        return;
      }
      if (a === "fullscreen") {
        try {
          document.fullscreenElement
            ? await document.exitFullscreen()
            : await document.documentElement.requestFullscreen();
        } catch {}
        return;
      }
      if (a === "reset") {
        resetTour();
        return;
      }
      if (a === "resume") {
        exploring = false;
        play(state.step, false, true);
        return;
      }
      if (a === "rejoin") {
        rejoin(state.step);
        return;
      }
      if (a === "library") {
        if (exploring) window.open(jumpURL(0), "_blank", "noopener");
        else home();
        return;
      }
      if (a === "start") {
        play(0, false, complete || afterAction);
        return;
      }
      if (a.startsWith("step-")) {
        play(+a.slice(5), false, afterAction);
        return;
      }
      if (a === "prev" || a === "next") {
        play(state.step + (a === "prev" ? -1 : 1), false, a === "prev");
        return;
      }
      if (a.startsWith("role-")) {
        state.role = +a.slice(5);
        state.step = 0;
        home();
        $('[data-act="' + a + '"]').focus();
        return;
      }
      if (a === "pause") {
        if (host.dataset.status === "loading") {
          stop();
          host.dataset.status = "paused";
          dock(
            t(
              "Paused. Press play to retry this chapter.",
              "توقفت الجولة. اضغط تشغيل لإعادة الفصل.",
            ),
          );
          return;
        }
        if (!target || audio.error || host.dataset.status === "error") {
          play(state.step, false, true);
          return;
        }
        if (!paused) pause();
        else {
          paused = false;
          try {
            if (!audio.ended) await audio.play();
            if (deviceVoice) speechSynthesis.resume();
            if (host.dataset.status === "blocked")
              host.dataset.status = "ready";
          } catch (err) {
            fail(err);
            return;
          }
        }
        dock();
        return;
      }
      if (a === "cc") {
        state.cc = !state.cc;
        persist();
        dock();
        return;
      }
      if (a === "hide") {
        state.hidden = true;
        persist();
        mini();
        return;
      }
      if (a === "restore" || a === "back") {
        state.hidden = false;
        persist();
        back();
        return;
      }
      if (a === "film") {
        film();
        return;
      }
      if (a === "lang") {
        state.lang = t("ar", "en");
        persist();
        if (clip) film();
        else if (exploring) manual();
        else if (state.mode === "home" || complete) home();
        else play(state.step);
        return;
      }
      pause();
      clip?.pause();
      halo.hidden = true;
      if (a === "chapters")
        panel(
          t("Chapters", "الفصول"),
          '<div class="steps">' +
            steps() +
            "</div>" +
            btn("library", t("All tours", "كل الجولات")),
        );
      if (a === "more") info();
      if (a === "voice") {
        const available = window.speechSynthesis
          ?.getVoices()
          .some((v) => v.localService && v.lang.startsWith(state.lang));
        panel(
          t("Narration", "التعليق الصوتي"),
          '<div class="row wrap">' +
            ["ali", ...(available ? ["device"] : []), "off"]
              .map((v, i) =>
                btn(
                  "set-" + v,
                  v === "ali"
                    ? t("Ali’s voice", "صوت علي")
                    : v === "off"
                      ? t("Muted", "صامت")
                      : t("Device voice", "صوت الجهاز"),
                  state.voice === v ? "primary" : "",
                ),
              )
              .join("") +
            "</div>",
        );
      }
      if (a.startsWith("set-")) {
        state.voice = a.slice(4);
        persist();
        if (state.mode === "live" && !exploring) play(state.step);
        else back();
        return;
      }
      if (a === "feedback") feedback();
      if (a === "save-note") {
        const note = $("textarea").value.trim();
        if (!note) return;
        const entry = {
          id,
          role: state.role,
          chapter: order()[state.step],
          label: tr(scene().label),
          path: scene().path,
          lang: state.lang,
          date: new Date().toISOString(),
          note,
        };
        const ok = save(localStorage, K + ":notes", [
          ...read(localStorage, K + ":notes", []),
          entry,
        ]);
        $("[role=status]").textContent = ok
          ? t("Saved here.", "تم الحفظ.")
          : t("Storage unavailable.", "التخزين غير متاح.");
        if (ok) $("textarea").value = "";
      }
      if (a === "export")
        saveFile(
          id + "-feedback.json",
          new Blob(
            [JSON.stringify(read(localStorage, K + ":notes", []), null, 2)],
            { type: "application/json" },
          ),
        );
      if (a === "download") {
        panel(
          t("Downloads", "التنزيلات"),
          order()
            .map(
              (i) =>
                '<p><label><input type="checkbox" checked value="' +
                i +
                '"> ' +
                txt(D.scenes[i].label) +
                "</label></p>",
            )
            .join("") +
            btn(
              "zip",
              t("Selected chapters · ZIP", "الفصول المحددة · ZIP"),
              "primary",
            ) +
            btn("mp4", t("Full film · MP4", "الفيلم كاملاً · MP4")) +
            '<p role="status"></p>',
        );
      }
      if (a === "zip" || a === "mp4") {
        const status = $("[role=status]");
        b.disabled = true;
        const langs = state.lang;
        try {
          const get = async (url) => {
            const r = await fetch(url);
            if (!r.ok) throw Error();
            return r.blob();
          };
          const file = id + "-" + state.role + "-" + langs;
          if (a === "mp4")
            saveFile(
              file + ".mp4",
              await get(media + "tour-" + state.role + "-" + langs + ".mp4"),
            );
          else {
            const selection = Array.from(
              root.querySelectorAll("input:checked"),
              (n) => +n.value,
            );
            if (!selection.length) {
              status.textContent = t("Select a chapter.", "حدّد فصلاً.");
              return;
            }
            const files = {};
            for (const i of selection)
              files[id + "-" + p2(i + 1) + ".mp4"] = new Uint8Array(
                await (await get(movie(i))).arrayBuffer(),
              );
            saveFile(
              file + ".zip",
              new Blob([zipSync(files, { level: 0 })], {
                type: "application/zip",
              }),
            );
          }
        } catch {
          status.textContent = t("Download unavailable.", "التنزيل غير متاح.");
        } finally {
          b.disabled = false;
        }
      }
    },
    { signal: abort.signal },
  );
  for (const ev of ["pointerdown", "wheel", "touchstart", "keydown"])
    window.addEventListener(
      ev,
      (e) => {
        if (!e.isTrusted) return;
        if (
          e.type === "keydown" &&
          e.key === "Escape" &&
          !document.fullscreenElement
        ) {
          if (view === "panel") back();
          else close();
          return;
        }
        if (e.composedPath().includes(host)) return;
        if (view === "mini" || (view === "panel" && state.mode === "live"))
          view = "live";
        if (view === "live") take();
      },
      listeners,
    );
  document.addEventListener(
    "visibilitychange",
    () => {
      if (!document.hidden || exploring || complete || paused) return;
      if (view === "live" || view === "mini") {
        pause();
        dock(
          t(
            "Paused while you were away. Press play to continue.",
            "توقفت الجولة مؤقتاً. اضغط تشغيل للمتابعة.",
          ),
        );
      }
    },
    { signal: abort.signal },
  );
  window.addEventListener(
    "pagehide",
    () => {
      stop();
    },
    { signal: abort.signal },
  );
  window.addEventListener(
    "pageshow",
    (e) => {
      if (e.persisted && view === "live") {
        exploring = true;
        storeMode("explore");
        manual();
      }
    },
    { signal: abort.signal },
  );
  if (!scene()) state.step = 0;
  persist();
  if (state.mode === "arrive") play(state.step, true);
  else if (fresh && state.mode === "live") play(state.step);
  else if (state.mode === "film") film();
  else if (state.mode === "complete") home();
  else if (["live", "explore"].includes(state.mode)) {
    exploring = true;
    storeMode("explore");
    host.dataset.status = "manual";
    manual();
  } else home();
}
