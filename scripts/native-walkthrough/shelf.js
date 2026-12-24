const $ = (id) => document.getElementById(id);
const response = await fetch("/catalog.json"),
  list = await response.json();
// Hangar carries this page to the owner's other computers and says where it plays from.
// Phone tours start on that computer's screen, so they are left out here.
const from = decodeURIComponent(response.headers.get("x-tours-from") || "");
if (from) for (const app of list) app.mobile = null;
let lang = localStorage.getItem("language") === "ar" ? "ar" : "en";
const t = (en, ar) => (lang === "ar" ? ar : en),
  local = (x) => x?.split("|")[lang === "ar" ? 1 : 0] || "";
const link = (a, i) => "/open/" + a.id + "?lang=" + lang + "&tour=" + i;
const logo = (a) =>
  a.icon
    ? '<img class="mark" src="/icon/' + a.id + '" alt="">'
    : '<span class="mark">' + a.name[0] + "</span>";
const priority = [
  "system",
  "inner",
  "stack",
  "doit",
  "scribe",
  "leela",
  "yoga",
  "plan",
  "rts",
];
list.sort(
  (a, b) =>
    (priority.indexOf(a.id) + 1 || 99) - (priority.indexOf(b.id) + 1 || 99) ||
    a.name.localeCompare(b.name),
);
const params = new URLSearchParams(location.search);
let mode = params.has("mobile") && !from ? "mobile" : "all";
const chosen = new Map();
for (const app of list)
  if (app.mobile) {
    const initial = params.get("mobile") === app.id;
    chosen.set(app.id, {
      platform: params.get("platform") === "android" ? "android" : "ios",
      role:
        initial && /^[12]$/.test(params.get("tour"))
          ? Number(params.get("tour"))
          : 0,
      message: "",
      busy: false,
    });
  }
function mobileCard(app) {
  const { role, platform, busy, message } = chosen.get(app.id);
  const options = app.mobile[platform];
  const current = options[role];
  const tag =
    platform === "ios"
      ? t("iPhone Simulator", "محاكي آيفون")
      : t("Android Emulator", "محاكي أندرويد");
  return `<article class="mobile-card" data-mobile="${app.id}">
 <div><div class="meta"><h3 class="product">${logo(app)}${app.name}</h3>
 <span>${current.chapters.length} ${t("chapters", "فصول")}</span></div>
 <div class="platform" role="group" aria-label="${t("Device", "الجهاز")}">
 ${["ios", "android"].map((os) => `<button data-os="${os}" aria-pressed="${platform === os}" ${busy ? "disabled" : ""}>${os === "ios" ? "iPhone" : "Android"}</button>`).join("")}</div>
 <div class="roles">${options.map((opt, j) => `<button data-role="${j}" aria-pressed="${role === j}" ${busy ? "disabled" : ""}><span>${local(opt.role)}</span><strong>${local(opt.title)}</strong></button>`).join("")}</div>
 <ol>${current.chapters.map((x) => `<li>${local(x)}</li>`).join("")}</ol>
 <button data-open="${app.id}" class="launch" ${busy ? "disabled" : ""}>${busy ? t("Opening…", "جارٍ الفتح…") : "▶ &nbsp;" + t("Play on ", "تشغيل على ") + tag}</button>
 <div role="status" class="launch-status">${message || ""}</div></div></article>`;
}
function filterMode(next) {
  mode = next;
  $("search").value = "";
  history.replaceState(null, "", next === "mobile" ? "/?mobile=1" : "/");
  render();
}
$("mobile").onclick = () => filterMode("mobile");
$("all").onclick = () => filterMode("all");
$("cards").addEventListener("click", async (e) => {
  const button = e.target.closest("button"),
    card = button?.closest("[data-mobile]");
  if (!card) return;
  const app = list.find((a) => a.id === card.dataset.mobile),
    state = chosen.get(app.id);
  if (state.busy) return;
  function repaint() {
    const node = document.querySelector('[data-mobile="' + app.id + '"]');
    if (node) node.outerHTML = mobileCard(app);
  }
  if (button.hasAttribute("data-open")) {
    state.busy = true;
    state.message = t(
      "Starting the app on a dedicated test device…",
      "جارٍ تشغيل التطبيق على جهاز اختبار مخصّص…",
    );
    repaint();
    try {
      const response = await fetch(
        "/device/" +
          app.id +
          "?platform=" +
          state.platform +
          "&tour=" +
          state.role +
          "&lang=" +
          lang,
        {
          method: "POST",
          headers: { "Content-Type": "text/plain" },
          body: "launch",
        },
      );
      if (!response.ok) throw Error("launch");
      state.message = t(
        "Tour started. Touch the app to take over.",
        "بدأت الجولة. المس التطبيق لتولّي التحكّم.",
      );
    } catch {
      state.message = t(
        "Couldn’t start this tour. Check the simulator and retry.",
        "تعذّر بدء الجولة. تحقّق من المحاكي وأعد المحاولة.",
      );
    }
    state.busy = false;
    repaint();
    return;
  }
  if (button.dataset.os) state.platform = button.dataset.os;
  if (button.hasAttribute("data-role"))
    state.role = Number(button.dataset.role);
  state.message = "";
  repaint();
  const selector = button.dataset.os
    ? '[data-os="' + state.platform + '"]'
    : '[data-role="' + state.role + '"]';
  document
    .querySelector('[data-mobile="' + app.id + '"] ' + selector)
    ?.focus({ preventScroll: true });
});

function render() {
  const mobile = mode === "mobile";
  $("all").textContent = t("All apps", "كل التطبيقات");
  $("mobile").textContent =
    t("Mobile apps", "تطبيقات الهاتف") + " · " + chosen.size;
  for (const name of ["all", "mobile"])
    $(name).setAttribute("aria-pressed", mode === name);
  $("mobile").parentElement.style.display = from ? "none" : "";
  $("mobile-note").hidden = !mobile && !(from && params.has("mobile"));
  $("mobile-note").textContent = from
    ? t(
        "Phone tours play on " + from + ". Open the tour library there.",
        "تعمل جولات الهاتف على " + from + ". افتح مكتبة الجولات هناك.",
      )
    : t(
        "Choose a role and a device. Play restarts the selected app on a dedicated simulator. Touch the app to take over, then press Resume.",
        "اختر الدور والجهاز. يعيد التشغيل فتح التطبيق في محاكي الاختبار. المس التطبيق لتولّي التحكّم ثم اضغط متابعة.",
      );

  const query = $("search").value.trim().toLowerCase();
  const matches = list
    .filter((a) => !mobile || a.mobile)
    .filter((a) =>
      [
        a.name,
        ...(mobile
          ? Object.values(a.mobile).flatMap((rows) =>
              rows.flatMap((r) => [r.title, r.role, ...r.chapters]),
            )
          : []),
        ...a.tours.flatMap((r) => [r.title, r.role, ...r.chapters]),
      ]
        .join(" ")
        .toLowerCase()
        .includes(query),
    );
  const a = matches.find((a) => a.ready),
    i = a?.tours.findIndex((t) => t.role.startsWith("Overview|"));
  $("feature").hidden = !a;
  $("feature").style.display = !a ? "none" : "";
  $("feature").innerHTML = !a
    ? ""
    : `<div><small class="product">${logo(a)}${a.name} &nbsp; / &nbsp; ${t("GUIDED TOUR", "جولة إرشادية")}</small><h1>${local(a.tours[i].title)}</h1><p>${t("Watch the guide run inside the app. Touch a control to take over. Rejoin in a new tab whenever you like.", "شاهد الجولة ثم المس أيّ أداة لتجربتها. يمكنك متابعة الجولة أو العودة إلى تعديلاتك.")}</p><div class="actions"><a class="start" href="${link(a, i)}&play=live">▶ &nbsp; ${t("Play live", "جولة حيّة")}</a><a href="${link(a, i)}&play=film">${t("Watch film", "شاهد الفيلم")}</a></div></div><a class="preview" aria-label="${a.name}" href="${link(a, i)}"><img src="${a.id === "system" ? "/media/system/poster-5.jpg" : "/poster/" + a.id}" alt="${a.name}"><span>▶</span></a>`;
  $("count").textContent = matches.length
    ? t(
        matches.length +
          " apps · " +
          matches.reduce((n, x) => n + x.tours.length, 0) +
          " tours",
        matches.length +
          " تطبيقاً · " +
          matches.reduce((n, x) => n + x.tours.length, 0) +
          " جولة",
      )
    : t("No matching tours", "لا توجد نتائج");
  if (mobile) {
    $("feature").hidden = true;
    $("feature").style.display = "none";
    if (matches.length)
      $("count").textContent =
        t("Mobile tours", "جولات الهاتف") + " · " + matches.length;
    $("cards").innerHTML = matches.map(mobileCard).join("");
    return;
  }
  $("cards").innerHTML = matches
    .map(
      (x) =>
        `<article>${x.ready ? '<button class="card-preview" data-entry="' + x.id + '" aria-label="' + x.name + '"><img loading="lazy" src="' + (x.id === "system" ? "/media/system/poster-5.jpg" : "/poster/" + x.id) + '" alt=""><span>▶</span></button>' : ""}<div><div class="meta"><h3 class="product">${logo(x)}${x.name}</h3><small>${x.ready ? local(x.kind) : t("Preparing", "قيد الإعداد")}</small></div><p>${local(x.tours.find((t) => t.role.startsWith("Overview|"))?.title)}</p><div class="roles">${x.tours
          .map((r, j) => [j, r])
          .sort(
            (a, b) =>
              Number(b[1].role.startsWith("Overview|")) -
              Number(a[1].role.startsWith("Overview|")),
          )
          .map(
            ([j, r]) =>
              `<a href="${link(x, j)}" title="${local(r.title)}">${local(r.role)}<b>${local(r.title)}</b></a>`,
          )
          .join("")}</div></div></article>`,
    )
    .join("");
  document.querySelectorAll("[data-entry]").forEach(
    (btn) =>
      (btn.onclick = () => {
        const a = list.find((x) => x.id === btn.dataset.entry);
        location.href = link(
          a,
          a.tours.findIndex((r) => r.role.startsWith("Overview|")),
        );
      }),
  );
}
function setLanguage(code) {
  lang = code;
  localStorage.setItem("language", code);
  document.documentElement.lang = code;
  document.documentElement.dir = t("ltr", "rtl");
  for (const id of ["en", "ar"])
    $(id).setAttribute("aria-pressed", id === code);
  $("library").textContent =
    t("Tour library", "مكتبة الجولات") +
    (from ? t(" from ", " من ") + from : "");
  $("search").placeholder = t(
    "Find a product, role or chapter…",
    "ابحث عن تطبيق أو دور أو فصل…",
  );
  render();
}
$("search").oninput = render;
$("search").value = new URLSearchParams(location.search).get("q") || "";
for (const code of ["en", "ar"]) $(code).onclick = () => setLanguage(code);
if (chosen.has(params.get("mobile")))
  $("search").value = list.find((app) => app.id === params.get("mobile")).name;
setLanguage(
  params.get("lang") === "ar"
    ? "ar"
    : params.get("lang") === "en"
      ? "en"
      : lang,
);
