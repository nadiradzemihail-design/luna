import { birthInstants, localDate, moonToday, natalChart } from "./astro.mjs";
import { findCities } from "./cities.mjs";
import { loadState, saveState } from "./storage.mjs";
import { chooseThought } from "./thoughts.mjs";

const $ = id => document.getElementById(id);
const form = $("profile-form");
const field = name => form.elements.namedItem(name);
const editor = $("editor");
const chartDialog = $("chart");
const topics = {
  intent: "Выбор и намерение", action: "Внимание и действие",
  clarity: "Ясность и снижение важности", release: "Отпускание и завершение",
};
const interpretations = [
  "инициатива и прямота", "устойчивость и чувство опоры", "любопытство и обмен идеями",
  "забота и чувство дома", "самовыражение и щедрость", "наблюдательность и практичность",
  "диалог и чувство меры", "глубина и внимание к переменам", "поиск смысла и свобода",
  "выдержка и последовательность", "самостоятельность и новые идеи", "воображение и чуткость",
];
let state;
let editing;
let displayed;
let cityMatches = [];
let selectedCity;
let cityRequest = 0;

function message(element, text) {
  element.textContent = text;
  element.hidden = !text;
}

function commit(next) {
  saveState(next);
  state = next;
}

function drawMoon(illuminated, waxing) {
  const canvas = $("moon");
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#252a3b";
  ctx.strokeStyle = "#a58e6b";
  ctx.beginPath();
  ctx.arc(100, 100, 91, 0, 2 * Math.PI);
  ctx.fill();
  ctx.stroke();
  const side = waxing ? 1 : -1;
  const curve = 1 - 2 * illuminated;
  ctx.beginPath();
  for (let y = -91; y <= 91; y++) {
    ctx.lineTo(100 + side * Math.sqrt(91 ** 2 - y ** 2), 100 + y);
  }
  for (let y = 91; y >= -91; y--) {
    ctx.lineTo(100 + side * curve * Math.sqrt(91 ** 2 - y ** 2), 100 + y);
  }
  ctx.fillStyle = "#eed29b";
  ctx.fill();
}

function refreshToday() {
  const now = new Date();
  const date = localDate(now);
  $("today").dateTime = date;
  $("today").textContent = now.toLocaleDateString("ru-RU", { dateStyle: "long" });
  field("date").max = date;
  try {
    // Choose the day's theme at local noon, independent of the opening time.
    const noon = new Date(now);
    noon.setHours(12, 0, 0, 0);
    const current = moonToday(now);
    const topic = moonToday(noon).topic;
    $("phase").textContent = current.phase;
    $("fraction").textContent = `${(current.illuminated * 100).toLocaleString("ru-RU", { maximumFractionDigits: 1 })} %`;
    $("lunar-day").textContent = current.lunarDay;
    drawMoon(current.illuminated, current.waxing);
    const thought = chooseThought(date, topic, state.history);
    if (!state.history[date]) {
      commit({ ...state, history: { ...state.history, [date]: thought } });
    }
    $("thought").textContent = `«${thought.text}»`;
    $("theme").textContent = topics[thought.topic];
  } catch {
    message($("status"), "Не удалось обновить расчёт или сохранить мысль дня. Проверьте доступность хранилища и перезагрузите страницу.");
  }
}

function renderProfiles() {
  if (state.alena) $("alena-profile").replaceChildren(profileCard(state.alena, "div"));
  $("relatives").replaceChildren(...state.relatives.map(profile => {
    return profileCard(profile, "li");
  }));
}

function birthDetails(profile) {
  const date = new Date(`${profile.date}T12:00Z`).toLocaleDateString("ru-RU", {
    timeZone: "UTC", day: "numeric", month: "long", year: "numeric",
  });
  return `${date} · ${profile.city} · ${profile.time || "время неизвестно"}`;
}

function profileCard(profile, tag) {
  const card = document.createElement(tag);
  card.className = "profile";
  card.id = `profile-${profile.id}`;
  const details = document.createElement("div");
  const name = document.createElement("strong");
  name.textContent = profile.name;
  const birth = document.createElement("p");
  birth.className = "muted";
  birth.textContent = birthDetails(profile);
  details.append(name, birth);

  const open = document.createElement("button");
  open.type = "button";
  open.textContent = "Открыть карту";
  open.setAttribute("aria-label", `Открыть карту: ${profile.name}`);
  open.onclick = () => showChart(profile);
  const edit = document.createElement("button");
  edit.type = "button";
  edit.className = "secondary";
  edit.textContent = "Изменить данные";
  edit.onclick = () => showEditor(profile, profile.id === "alena");
  const actions = document.createElement("div");
  actions.className = "profile-actions";
  actions.append(open, edit);

  try {
    const placements = chartPlacements(natalChart(profile));
    const preview = document.createElement("button");
    preview.type = "button";
    preview.className = "chart-preview";
    preview.setAttribute("aria-label", `Увеличить карту: ${profile.name}`);
    preview.onclick = () => showChart(profile, placements);
    open.onclick = preview.onclick;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 420;
    canvas.setAttribute("aria-hidden", "true");
    drawWheel(canvas, placements, true);
    preview.append(canvas);
    card.append(preview);
  } catch {
    const error = document.createElement("p");
    error.className = "muted preview-error";
    error.textContent = "Миниатюра недоступна.";
    card.append(error);
  }
  card.append(details, actions);
  return card;
}

function syncFields() {
  const known = !field("unknown").checked;
  $("time-field").hidden = !known;
  field("time").disabled = !known;
  field("time").required = known;
  $("occurrence-field").hidden = true;
  if (!known || !field("date").value || !field("time").value) return;
  const zone = selectedCity?.zone;
  if (!zone) return;
  try {
    $("occurrence-field").hidden = birthInstants(field("date").value, field("time").value, zone).length < 2;
  } catch {
    // Invalid zones are reported when the form is submitted.
  }
}

async function searchCities() {
  const request = ++cityRequest;
  const query = field("city-search").value.trim();
  selectedCity = null;
  cityMatches = [];
  $("city-results").hidden = true;
  message($("form-error"), "");
  field("occurrence").value = "";
  syncFields();
  if (query.length < 2) {
    message($("city-status"), query ? "Введите ещё хотя бы одну букву." : "");
    return;
  }
  message($("city-status"), "Ищем город…");
  try {
    const matches = await findCities(query);
    if (request !== cityRequest || !editor.open) return;
    cityMatches = matches;
    field("city-result").replaceChildren(new Option("Выберите город", ""), ...matches.map(
      (place, index) => new Option(place.label, String(index)),
    ));
    $("city-results").hidden = !matches.length;
    message($("city-status"), matches.length ? "" : "Город не найден. Проверьте написание или попробуйте латиницей.");
  } catch {
    if (request === cityRequest && editor.open) {
      message($("city-status"), "Справочник пока недоступен. Откройте приложение при наличии сети и повторите поиск.");
    }
  }
}

function showEditor(profile = null, isAlena = false) {
  editing = { profile, isAlena };
  form.reset();
  $("editor-title").textContent = isAlena ? "Профиль Алёны" : profile ? "Редактировать профиль" : "Добавить человека";
  field("name").value = profile?.name ?? (isAlena ? "Алёна" : "");
  field("date").value = profile?.date ?? "";
  field("time").value = profile?.time ?? "";
  field("unknown").checked = profile?.time === "" && Boolean(profile);
  field("occurrence").value = profile?.occurrence ?? "";
  cityRequest++;
  cityMatches = [];
  field("city-result").replaceChildren();
  $("city-results").hidden = true;
  selectedCity = profile ? { city: profile.city, lat: profile.lat, lon: profile.lon, zone: profile.zone } : null;
  field("city-search").value = profile?.city ?? "";
  message($("city-status"), "");
  syncFields();
  message($("form-error"), "");
  editor.showModal();
}

function readProfile() {
  const name = field("name").value.trim();
  if (!name) throw new Error("Введите имя.");
  if (!selectedCity) throw new Error("Выберите город из результатов поиска.");
  const { city, lat, lon, zone } = selectedCity;
  try {
    new Intl.DateTimeFormat("ru", { timeZone: zone });
  } catch {
    throw new Error("Устройство не распознало часовой пояс этого города. Проверьте обновления iOS.");
  }
  return {
    id: editing.isAlena ? "alena" : editing.profile?.id ?? crypto.randomUUID(),
    name, date: field("date").value, time: field("unknown").checked ? "" : field("time").value,
    occurrence: $("occurrence-field").hidden ? "" : field("occurrence").value,
    city, lat, lon, zone,
  };
}

function chartPlacements(result) {
  return [
    ["Солнце", "тема самовыражения", result.sun, "С", 140],
    ["Луна", "эмоциональные привычки", result.moon, "Л", 111],
    ["Асцендент", "первое впечатление", result.rising, "А", 82],
  ];
}

function showChart(profile, calculated = null) {
  displayed = profile;
  $("chart-name").textContent = profile.name;
  $("chart-details").textContent = birthDetails(profile);
  $("positions").replaceChildren();
  $("chart-figure").hidden = true;
  $("delete").hidden = profile.id === "alena";
  try {
    const placements = calculated ?? chartPlacements(natalChart(profile));
    for (const [label, meaning, value] of placements) {
      const line = document.createElement("p");
      const heading = document.createElement("strong");
      heading.textContent = `${label} · `;
      let description;
      if (!value) {
        description = profile.time ? "в этой точке восходящее пересечение неопределённо." :
          "требуется время рождения. Дома также не определены.";
      } else if (value.signs.length > 1) {
        description = `${value.signs.join(" или ")}. Знак менялся в течение местных суток.`;
      } else {
        const degrees = value.degrees === null ? "" : ` ${(Math.floor((value.degrees % 30) * 10) / 10).toLocaleString("ru-RU")}°`;
        const precision = value.range ? " Точный градус зависит от времени рождения." : "";
        description = `${value.signs[0]}${degrees}.${precision} В трактовке ${meaning} — ${interpretations[value.indices[0]]}.`;
      }
      line.append(heading, description);
      $("positions").append(line);
    }
    if (profile.date < "1970-01-01") {
      const note = document.createElement("p");
      note.className = "muted";
      note.textContent = "До 1970 года сведения о местном времени могут быть неполными.";
      $("positions").append(note);
    }
    drawWheel($("wheel"), placements);
    $("chart-legend").textContent = profile.time
      ? "С — Солнце · Л — Луна" + (placements[2][2] ? " · А — Асцендент" : "")
      : "Дуги показывают диапазоны за сутки · С — Солнце · Л — Луна";
    $("chart-figure").hidden = false;
  } catch (error) {
    $("positions").textContent = error.message || "Не удалось рассчитать карту.";
  }
  chartDialog.showModal();
}

function drawWheel(canvas, placements, thumbnail = false) {
  const ctx = canvas.getContext("2d");
  const center = 210;
  const point = (angle, radius) => [
    center + Math.cos((180 - angle) * Math.PI / 180) * radius,
    center - Math.sin((180 - angle) * Math.PI / 180) * radius,
  ];
  ctx.clearRect(0, 0, 420, 420);
  ctx.strokeStyle = "#9c8b73";
  ctx.lineWidth = thumbnail ? 4 : 2;
  for (const radius of [160, 190]) {
    ctx.beginPath();
    ctx.arc(center, center, radius, 0, 2 * Math.PI);
    ctx.stroke();
  }
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#eed29b";
  ctx.font = thumbnail ? '28px "Segoe UI Symbol", system-ui' : '20px "Segoe UI Symbol", system-ui';
  for (let i = 0; i < 12; i++) {
    ctx.beginPath();
    ctx.moveTo(...point(i * 30, 160));
    ctx.lineTo(...point(i * 30, 190));
    ctx.stroke();
    ctx.fillText("♈♉♊♋♌♍♎♏♐♑♒♓"[i] + "\uFE0E", ...point(i * 30 + 15, 175));
  }
  ctx.font = thumbnail ? "28px system-ui" : "20px system-ui";
  for (const [, , value, symbol, radius] of placements) {
    if (!value) continue;
    ctx.beginPath();
    if (value.range) {
      const [start, end] = value.range;
      const span = (end - start + 360) % 360;
      ctx.strokeStyle = "#eed29b";
      ctx.lineWidth = thumbnail ? 8 : 5;
      ctx.arc(center, center, radius, (start - 180) * Math.PI / 180,
        (start + span - 180) * Math.PI / 180);
      ctx.stroke();
      ctx.fillText(symbol, ...point(start + span / 2, radius - 20));
    } else {
      ctx.strokeStyle = "#eed29b";
      ctx.lineWidth = thumbnail ? 4 : 2;
      ctx.moveTo(...point(value.degrees, radius));
      ctx.lineTo(...point(value.degrees, 157));
      ctx.stroke();
      ctx.fillText(symbol, ...point(value.degrees, radius - 12));
    }
  }
}

function initialize() {
  state = loadState();
  for (const button of document.querySelectorAll("[data-close]")) {
    button.onclick = () => button.closest("dialog").close();
  }
  $("alena").onclick = () => showEditor(null, true);
  $("add").onclick = () => showEditor();
  $("edit").onclick = () => {
    chartDialog.close();
    showEditor(displayed, displayed.id === "alena");
  };
  $("delete").onclick = () => {
    if (!confirm(`Удалить профиль «${displayed.name}»?`)) return;
    try {
      commit({ ...state, relatives: state.relatives.filter(profile => profile.id !== displayed.id) });
      renderProfiles();
      chartDialog.close();
    } catch {
      chartDialog.close();
      message($("status"), "Не удалось удалить профиль. Проверьте доступность хранилища.");
    }
  };
  field("city-search").oninput = searchCities;
  form.onchange = event => {
    if (event.target.name === "city-result") {
      const index = field("city-result").value;
      selectedCity = index === "" ? null : cityMatches[Number(index)];
      field("city-search").value = selectedCity?.city ?? field("city-search").value;
    }
    if (["city-result", "date", "time", "unknown"].includes(event.target.name)) {
      field("occurrence").value = "";
    }
    syncFields();
    message($("form-error"), "");
  };
  form.onsubmit = event => {
    event.preventDefault();
    try {
      const profile = readProfile();
      natalChart(profile);
      const next = editing.isAlena ? { ...state, alena: profile } : {
        ...state, relatives: editing.profile
          ? state.relatives.map(item => item.id === profile.id ? profile : item)
          : [...state.relatives, profile],
      };
      commit(next);
      renderProfiles();
      editor.close();
      $(`profile-${profile.id}`).querySelector("button")?.focus();
    } catch (error) {
      message($("form-error"), error instanceof DOMException
        ? "Не удалось сохранить профиль. Проверьте доступность хранилища."
        : error.message || "Не удалось рассчитать карту.");
    }
  };
  renderProfiles();
  refreshToday();
  setInterval(refreshToday, 30000);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) refreshToday();
  });
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(() =>
      message($("status"), "Подготовить работу без сети не удалось. Попробуйте обновить страницу при наличии подключения."),
    );
  } else {
    message($("status"), "Для работы без сети откройте приложение по HTTPS.");
  }
}

try {
  initialize();
} catch {
  message($("status"), "Не удалось открыть локальные данные. Проверьте, разрешено ли хранилище в браузере.");
}
