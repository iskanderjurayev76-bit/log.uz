/* Shared API client and UI helpers */
const TMS_TOKEN_KEY = "iskandar_tms_token";
const TMS_USER_KEY = "iskandar_tms_user";

function getToken() {
  return localStorage.getItem(TMS_TOKEN_KEY) || "";
}

function getSavedUser() {
  try {
    return JSON.parse(localStorage.getItem(TMS_USER_KEY) || "null");
  } catch {
    return null;
  }
}

function saveAuth(token, user) {
  localStorage.setItem(TMS_TOKEN_KEY, token);
  localStorage.setItem(TMS_USER_KEY, JSON.stringify(user));
  document.cookie = `tms_token=${token}; path=/; SameSite=Lax`;
}

function clearAuth() {
  localStorage.removeItem(TMS_TOKEN_KEY);
  localStorage.removeItem(TMS_USER_KEY);
  document.cookie = "tms_token=; path=/; Max-Age=0";
}

async function apiFetch(url, options = {}) {
  const headers = Object.assign({}, options.headers || {});
  const token = getToken();
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }
  if (options.body && typeof options.body === "object" && !(options.body instanceof FormData)) {
    headers["Content-Type"] = "application/json";
    options.body = JSON.stringify(options.body);
  }
  const resp = await fetch(url, { ...options, headers });
  const text = await resp.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }
  if (!resp.ok) {
    throw new Error(data.error || `Server xatoligi (${resp.status})`);
  }
  return data;
}

function fmtMoney(val) {
  const num = Number(val || 0);
  return "$" + num.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fmtDate(val) {
  if (!val) return "-";
  return String(val).replace("T", " ");
}

function statusBadge(status) {
  const s = String(status || "");
  const cls = "badge-" + s.toLowerCase().replace(/[^a-z0-9]+/g, "");
  return `<span class="badge ${cls}">${escapeHtml(s)}</span>`;
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function showToast(msg, isError = false) {
  let el = document.getElementById("tms-toast");
  if (!el) {
    el = document.createElement("div");
    el.id = "tms-toast";
    el.className = "toast";
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.style.background = isError ? "#b91c1c" : "#0f172a";
  el.classList.remove("hidden");
  clearTimeout(window.__toastTimer);
  window.__toastTimer = setTimeout(() => el.classList.add("hidden"), 3200);
}

function readFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("Faylni o'qib bo'lmadi"));
    reader.readAsDataURL(file);
  });
}
