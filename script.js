"use strict";

// Retrieve a fixed page element by ID.
function el(id) {
  return document.getElementById(id);
}

// Read saved preferences and weather, tolerating damaged or unavailable storage.
function read(key) {
  try {
    return JSON.parse(localStorage.getItem("my-weather:" + key));
  } catch {
    return null;
  }
}

// Keep the page usable when browser storage is full or disabled.
function save(key, value) {
  try {
    localStorage.setItem("my-weather:" + key, JSON.stringify(value));
  } catch {
    // The current view still works in memory.
  }
}

const freshFor = 30 * 60 * 1000;
const numbers = new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 1 });
const storedRecent = read("recent");
let recent = Array.isArray(storedRecent) ? storedRecent.filter(validCity).slice(0, 5) : [];
let unit = read("unit") === "F" ? "F" : "C";
let shown = null;
let busy = false;
const conditions = [
  [[0], "صاف", "☀️"], [[1, 2], "کمی ابری", "🌤️"], [[3], "ابری", "☁️"],
  [[45, 48], "مه", "🌫️"], [[51, 53, 55, 56, 57], "نم‌نم باران", "🌦️"],
  [[61, 63, 65, 66, 67], "باران", "🌧️"], [[71, 73, 75, 77], "برف", "❄️"],
  [[80, 81, 82], "رگبار باران", "🌧️"], [[85, 86], "رگبار برف", "🌨️"],
  [[95, 96, 99], "رعد و برق", "⛈️"]
]; //these are our weather code s

// Translate a WMO code for either the current or daily reading.
function weather(code, night = false) {
  for (const [codes, description, icon] of conditions) {
    if (codes.includes(code)) return [description, night && code === 0 ? "🌙" : icon];
  }
  return ["نامشخص", "❔"];
}

// Insert API text without interpreting it as HTML.
function element(tag, value, className) {
  const node = document.createElement(tag);
  node.textContent = value;
  if (className) node.className = className;
  return node;
}

// Require usable coordinates before showing a saved or returned city.
function validCity(city) {
  return city && typeof city.name === "string" && Number.isFinite(city.latitude) && Number.isFinite(city.longitude);
}

// Share the forecast between all names for a coordinate pair.
function keyFor(city) {
  return "forecast:" + city.latitude + "," + city.longitude;
}

// Display the city, with extra regional detail for ambiguous matches.
function cityName(city, withRegion) {
  return [city.name, withRegion && city.admin1, city.country].filter(Boolean).join("، ");
}

// Build a button that loads a city's coordinates directly.
function cityButton(city, choices) {
  const name = cityName(city, true);
  let label = name;
  for (const other of choices) {
    if (other !== city && cityName(other, true) === name) {
      const kind = { PPLC: "پایتخت", PPLX: "بخشی از شهر" }[city.feature_code];
      const coordinates = [city.latitude, city.longitude].join("، ").replace(/\d/g, persianDigit);
      label = [name, kind, coordinates].filter(Boolean).join(" · ");
      break;
    }
  }
  const button = element("button", label);
  button.type = "button";
  button.disabled = busy;
  // Skip geocoding when a location has already been resolved.
  button.addEventListener("click", function selectCity() {
    runRequest(loadWeather, city);
  });
  return button;
}

// Keep every coordinate digit so nearby places remain distinguishable.
function persianDigit(digit) {
  return "۰۱۲۳۴۵۶۷۸۹"[digit];
}

// Refresh the five recent-city shortcuts.
function renderHistory() {
  el("recent").replaceChildren();
  for (const city of recent) el("recent").append(cityButton(city, recent));
  el("history").hidden = !recent.length;
}

// Store one history entry per location, most recent first.
function remember(city) {
  const next = [city];
  for (const item of recent) {
    if (keyFor(item) !== keyFor(city) && next.length < 5) next.push(item);
  }
  recent = next;
  save("recent", recent);
  renderHistory();
}

// Localize the measurement from the units supplied by the service.
function measure(value, symbol) {
  if (!Number.isFinite(value)) return "—";

  const number = numbers.format(value);

  if (symbol === "%") return `\u2066${number}٪\u2069`;
  if (symbol === "°C" || symbol === "°F") {
    return `\u2066${number} ${symbol}\u2069`;
  }

  const labels = {
    "km/h": "کیلومتر بر ساعت",
    "m/s": "متر بر ثانیه",
    "mp/h": "مایل بر ساعت"
  };
  return `${number} ${labels[symbol] || symbol || ""}`;
}
// Convert from the source temperature unit without changing the saved forecast.
function temperature(value, source) {
  if (!Number.isFinite(value)) return "—";
  const celsius = source === "°F" ? (value - 32) * 5 / 9 : value;
  return measure(unit === "F" ? celsius * 9 / 5 + 32 : celsius, "°" + unit);
}

// Build one card from the same index in each daily series.
function dayCard(daily, units, i) {
  const date = new Date(daily.time[i] + "T12:00:00Z");
  const weekday = date.toLocaleDateString("fa-IR", { weekday: "long", timeZone: "UTC" });
  const [description, icon] = weather(daily.weather_code[i]);
  const card = element("article", "", "day");
  const symbol = element("span", icon, "icon");
  symbol.setAttribute("aria-label", description);
  card.append(element("h3", i === 0 ? "امروز" : weekday), symbol, element("span", description),
    element("span", "بیشینه " + temperature(daily.temperature_2m_max[i], units.temperature_2m_max)),
    element("span", "کمینه " + temperature(daily.temperature_2m_min[i], units.temperature_2m_min)),
    element("span", "بارش " + measure(daily.precipitation_probability_max[i], units.precipitation_probability_max || "%")));
  return card;
}

// Render both weather sections from the active forecast.
function render() {
  const { city, data } = shown;
  const { current, current_units: units, daily } = data;
  const night = current.is_day === 0;
  const [description, icon] = weather(current.weather_code, night);
  el("current").classList.toggle("night", night);
  const cottage = document.querySelector(".sky");
  cottage.classList.toggle("night", night);
  cottage.classList.toggle("snowing", description === "برف" || description === "رگبار برف");
  el("place").textContent = cityName(city, false);
  el("condition").textContent = icon + " " + description;
  el("temperature").textContent = temperature(current.temperature_2m, units.temperature_2m);
  el("feels").textContent = temperature(current.apparent_temperature, units.apparent_temperature || units.temperature_2m);
  el("humidity").textContent = measure(current.relative_humidity_2m, units.relative_humidity_2m);
  el("wind").textContent = measure(current.wind_speed_10m, units.wind_speed_10m);
  el("unit").textContent = unit === "C" ? "نمایش به فارنهایت🐰" : "نمایش به سلسیوس🦊";
  el("days").replaceChildren();
  for (let i = 0; i < 7; i++) el("days").append(dayCard(daily, data.daily_units || {}, i));
  el("report").hidden = false;
}

// Reject incomplete payloads before putting them in storage or on screen.
function validForecast(data) {
  if (!data?.current || !data.current_units || !data.daily) return false;
  for (const field of ["time", "weather_code", "temperature_2m_max", "temperature_2m_min", "precipitation_probability_max"]) {
    if (!Array.isArray(data.daily[field]) || data.daily[field].length < 7) return false;
  }
  return true;
}

// Turn HTTP and network failures into the same recoverable request error.
async function getJSON(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error("HTTP " + response.status);
  return await response.json();
}

// Load fresh weather, reuse a recent entry, or recover from a failed refresh.
//برای بخش انتهایی فایل که حافظه ی موقت است
async function loadWeather(city) {
  const key = keyFor(city);
  const entry = read(key);
  const cached = Number.isFinite(entry?.time) && validForecast(entry.data);
  const age = cached ? Date.now() - entry.time : Infinity;
  let data;
  let notice = "";
  if (age >= 0 && age < freshFor) {
    data = entry.data;
    notice = "از حافظهٔ محلی، دریافت‌شده در " + numbers.format(Math.floor(age / 60000)) + " دقیقه پیش";
  } else {
    try {
      data = await getJSON(`https://api.open-meteo.com/v1/forecast?latitude=${city.latitude}&longitude=${city.longitude}&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code,is_day&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=7`);
      if (!validForecast(data)) throw new Error("Incomplete forecast");
      save(key, { time: Date.now(), data });
    } catch (error) {
      if (!cached) throw error;
      data = entry.data;
      notice = "دریافت اطلاعات تازه ممکن نشد. داده‌ی قدیمی نمایش داده می‌شود.";
    }
  }
  shown = { city, data };
  render();
  remember(city);
  el("query").value = city.name;
  el("message").textContent = notice;
}

// Resolve a city name and ask for a choice only when needed.
// همون رابط اول که نام شهر رو میگیره و فهرست مکان هایی با این نام رو همراه مختصات جغرافیایی اون برمیگردونه
async function search(query) {
  const data = await getJSON(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query)}&count=5&language=fa`);
  const cities = (data.results || []).filter(validCity);
  if (!cities.length) {
    el("message").textContent = " 💔 شهری با این نام پیدا نکردیم";
  } else if (cities.length === 1) {
    await loadWeather(cities[0]);
  } else {
    el("message").textContent = "کدام شهر؟🦊";
    for (const city of cities) el("matches").append(cityButton(city, cities));
  }
}

// Serialize searches and selections, restoring controls on every exit path.
async function runRequest(action, input) {
  if (busy) return;
  busy = true;
  el("submit").disabled = true;
  el("report").hidden = true;
  el("matches").replaceChildren();
  el("message").textContent = "در حال دریافت اطلاعات⏳";
  for (const button of el("recent").children) button.disabled = true;
  try {
    await action(input);
  } catch {
    el("message").textContent = "دریافت اطلاعات ممکن نشد. اتصال اینترنت را بررسی کنید و دوباره تلاش کنید.🌐";
  } finally {
    busy = false;
    el("submit").disabled = false;
    for (const button of document.querySelectorAll(".choices button")) button.disabled = false;
  }
}

// Validate both keyboard and button submissions without navigating away.
el("search").addEventListener("submit", function submitSearch(event) {
  event.preventDefault();
  if (busy) return;
  const query = el("query").value.trim();
  if (!query) {
    el("matches").replaceChildren();
    el("message").textContent = "هنوز که چیزی وارد نکردی!🐰";
    el("query").focus();
    return;
  }
  runRequest(search, query);
});

// Persist the preferred unit and reuse the already loaded data.
el("unit").addEventListener("click", function switchUnit() {
  unit = unit === "C" ? "F" : "C";
  save("unit", unit);
  render();
});

renderHistory();
