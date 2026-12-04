"use strict";

const form = document.getElementById("search");
const query = document.getElementById("query");
const message = document.getElementById("message");

// Keep the form on the same page and report the initial search state.
form.addEventListener("submit", function submitSearch(event) {
  event.preventDefault();
  message.textContent = query.value.trim()
    ? "جست‌وجوی آنلاین در مرحلهٔ بعد اضافه می‌شود."
    : "لطفاً نام شهر را وارد کنید.";
});
