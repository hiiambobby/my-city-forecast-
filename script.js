"use strict";

// Retrieve a fixed page element by ID.
function el(id) {
  return document.getElementById(id);
}

let busy = false;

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

// Display the city, with extra regional detail for ambiguous matches.
function cityName(city, withRegion) {
  return [city.name, withRegion && city.admin1, city.country].filter(Boolean).join("، ");
}

// Build a button that selects one location.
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
  // Show the coordinates of the selected result.
  button.addEventListener("click", function selectCity() {
    el("matches").replaceChildren();
    showCity(city);
  });
  return button;
}

// Keep every coordinate digit so nearby places remain distinguishable.
function persianDigit(digit) {
  return "۰۱۲۳۴۵۶۷۸۹"[digit];
}

// Turn HTTP and network failures into the same recoverable request error.
async function getJSON(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error("HTTP " + response.status);
  return await response.json();
}

// Display the selected location and its coordinates.
function showCity(city) {
  el("query").value = city.name;
  el("message").textContent = cityName(city, true) + " (" + city.latitude + "، " + city.longitude + ")";
}

// Resolve a city name and ask for a choice only when needed.
// همون رابط اول که نام شهر رو میگیره و فهرست مکان هایی با این نام رو همراه مختصات جغرافیایی اون برمیگردونه
async function search(query) {
  const data = await getJSON(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query)}&count=5&language=fa`);
  const cities = (data.results || []).filter(validCity);
  if (!cities.length) {
    el("message").textContent = "شهری با این نام پیدا نشد";
  } else if (cities.length === 1) {
    showCity(cities[0]);
  } else {
    el("message").textContent = "شهر موردنظر را انتخاب کنید.";
    for (const city of cities) el("matches").append(cityButton(city, cities));
  }
}

// Serialize searches and selections, restoring controls on every exit path.
async function runRequest(action, input) {
  if (busy) return;
  busy = true;
  el("submit").disabled = true;
  el("matches").replaceChildren();
  el("message").textContent = "در حال دریافت اطلاعات…";
  try {
    await action(input);
  } catch {
    el("message").textContent = "دریافت اطلاعات ممکن نشد. اتصال اینترنت را بررسی کنید و دوباره تلاش کنید.";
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
    el("message").textContent = "لطفاً نام شهر را وارد کنید.";
    el("query").focus();
    return;
  }
  runRequest(search, query);
});
