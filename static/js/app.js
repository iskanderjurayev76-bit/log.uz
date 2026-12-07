/* Main Web Application for Iskandar TMS */
(function () {
  "use strict";

  const ROLE_NAV = {
    Owner: ["dashboard", "dispatcher", "loads", "trucks", "drivers", "gps", "finance", "invoices", "documents", "brokers", "fuel", "ai", "notifications", "users"],
    Admin: ["dashboard", "dispatcher", "loads", "trucks", "drivers", "gps", "finance", "invoices", "documents", "brokers", "fuel", "ai", "notifications", "users"],
    Dispatcher: ["dashboard", "dispatcher", "loads", "trucks", "drivers", "gps", "documents", "brokers", "fuel", "ai", "notifications"],
    Accountant: ["dashboard", "loads", "trucks", "drivers", "finance", "invoices", "documents", "brokers", "fuel", "ai", "notifications"],
    Driver: ["loads", "trucks", "drivers", "documents", "notifications"],
    Broker: ["loads", "invoices", "documents", "brokers", "notifications"],
  };

  const TAB_META = {
    dashboard: { label: "Dashboard & Statistika", title: "Rahbar Dashboardi" },
    dispatcher: { label: "Dispetcher Paneli", title: "Dispetcher Boshqaruv Paneli" },
    loads: { label: "Yuklar (Loads)", title: "Yuklarni Boshqarish (Load Management)" },
    trucks: { label: "Transport (Trucks)", title: "Transport Parki (Truck & Trailer)" },
    drivers: { label: "Haydovchilar (Drivers)", title: "Haydovchilar va HOS Nazorati" },
    gps: { label: "GPS & Xarita", title: "Real-Time GPS Tracking va ETA" },
    finance: { label: "Moliya & Settlement", title: "Moliyaviy Hisob-Kitob va Xarajatlar" },
    invoices: { label: "Invoice & To'lovlar", title: "Invoice, Factoring va Qarzdorlik" },
    documents: { label: "Hujjatlar (RC/BOL/POD)", title: "Hujjatlar Boshqaruvi" },
    brokers: { label: "Broker CRM", title: "Brokerlar Bazasi va Reytingi" },
    fuel: { label: "Fuel Boshqaruvi", title: "Fuel Card, MPG va Narx Taqqoslash" },
    ai: { label: "AI Yordamchi", title: "AI Qaror Qabul Qilish Modullari" },
    notifications: { label: "Bildirishnomalar", title: "Avtomatik Ogohlantirishlar" },
    users: { label: "Xodimlar & RBAC", title: "Xodimlar va Ruxsatlar Boshqaruvi" },
  };

  const LOAD_STATUSES = ["Available", "Booked", "Picked Up", "In Transit", "Delivered", "Paid"];
  const DOC_CATEGORIES = ["RC", "BOL", "POD", "Invoice", "Driver", "Truck", "Insurance", "W-9", "Contract"];
  const US_CITIES = [
    { name: "Seattle, WA", lat: 47.6062, lng: -122.3321 },
    { name: "Denver, CO", lat: 39.7392, lng: -104.9903 },
    { name: "Dallas, TX", lat: 32.7767, lng: -96.7970 },
    { name: "Houston, TX", lat: 29.7604, lng: -95.3698 },
    { name: "Chicago, IL", lat: 41.8781, lng: -87.6298 },
    { name: "Indianapolis, IN", lat: 39.7684, lng: -86.1581 },
    { name: "Atlanta, GA", lat: 33.7490, lng: -84.3880 },
    { name: "Miami, FL", lat: 25.7617, lng: -80.1918 },
    { name: "Baltimore, MD", lat: 39.2904, lng: -76.6122 },
    { name: "Los Angeles, CA", lat: 34.0522, lng: -118.2437 },
  ];

  const state = {
    user: null,
    activeTab: "dashboard",
    alertsCount: 0,
    loadsFilter: "",
    docFilter: "",
    chatDriverId: null,
    cache: {},
  };

  const $ = (id) => document.getElementById(id);

  function canWrite(domain) {
    const r = state.user?.role;
    const map = {
      loads: ["Owner", "Admin", "Dispatcher"],
      assign: ["Owner", "Admin", "Dispatcher"],
      trucks: ["Owner", "Admin", "Dispatcher"],
      drivers: ["Owner", "Admin"],
      finance: ["Owner", "Accountant"],
      invoices: ["Owner", "Accountant"],
      docs: ["Owner", "Admin", "Dispatcher", "Accountant", "Driver"],
      brokers: ["Owner", "Admin", "Dispatcher", "Accountant"],
      fuel: ["Owner", "Admin", "Accountant"],
      users: ["Owner", "Admin"],
      gps: ["Owner", "Admin", "Driver"],
    };
    return (map[domain] || []).includes(r);
  }

  // ---------------- AUTH & SHELL ----------------

  async function init() {
    $("login-form").addEventListener("submit", onLoginSubmit);
    document.querySelectorAll(".demo-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        $("login-username").value = btn.dataset.user;
        $("login-password").value = "123456";
        onLoginSubmit(new Event("submit"));
      });
    });
    $("logout-btn").addEventListener("click", () => {
      clearAuth();
      state.user = null;
      showLogin();
    });
    $("refresh-btn").addEventListener("click", () => renderCurrentTab());
    $("modal-close").addEventListener("click", closeModal);
    $("modal-backdrop").addEventListener("click", (e) => {
      if (e.target === $("modal-backdrop")) closeModal();
    });

    if (getToken()) {
      try {
        const res = await apiFetch("/api/me");
        state.user = res.user;
        enterApp();
        return;
      } catch {
        clearAuth();
      }
    }
    showLogin();
  }

  async function onLoginSubmit(e) {
    e.preventDefault();
    const errEl = $("login-error");
    errEl.classList.add("hidden");
    const username = $("login-username").value.trim();
    const password = $("login-password").value;
    try {
      const res = await apiFetch("/api/login", {
        method: "POST",
        body: { username, password },
      });
      saveAuth(res.token, res.user);
      state.user = res.user;
      enterApp();
    } catch (err) {
      errEl.textContent = err.message;
      errEl.classList.remove("hidden");
    }
  }

  function showLogin() {
    $("login-view").classList.remove("hidden");
    $("app-view").classList.add("hidden");
  }

  function enterApp() {
    $("login-view").classList.add("hidden");
    $("app-view").classList.remove("hidden");
    $("sidebar-role").textContent = state.user.role;
    $("sidebar-user-name").textContent = state.user.full_name;
    $("topbar-user-badge").textContent = `${state.user.full_name} (${state.user.role})`;

    const allowed = ROLE_NAV[state.user.role] || ["loads"];
    if (!allowed.includes(state.activeTab)) {
      state.activeTab = allowed[0];
    }
    renderNav();
    refreshAlertsBadge();
    renderCurrentTab();
  }

  async function refreshAlertsBadge() {
    try {
      const res = await apiFetch("/api/notifications");
      state.alertsCount = (res.notifications || []).filter((n) => n.is_dynamic || !n.is_read).length;
      renderNav();
    } catch {
      // ignore
    }
  }

  function renderNav() {
    const allowed = ROLE_NAV[state.user.role] || ["loads"];
    const nav = $("sidebar-nav");
    nav.innerHTML = allowed
      .map((key) => {
        const meta = TAB_META[key];
        const active = state.activeTab === key ? "active" : "";
        const badge =
          key === "notifications" && state.alertsCount > 0
            ? `<span class="nav-badge">${state.alertsCount}</span>`
            : "";
        return `<button type="button" class="nav-item ${active}" data-tab="${key}">
          <span>${escapeHtml(meta.label)}</span>${badge}
        </button>`;
      })
      .join("");

    nav.querySelectorAll(".nav-item").forEach((el) => {
      el.addEventListener("click", () => {
        state.activeTab = el.dataset.tab;
        renderNav();
        renderCurrentTab();
      });
    });
  }

  function openModal(title, html) {
    $("modal-title").textContent = title;
    $("modal-body").innerHTML = html;
    $("modal-backdrop").classList.remove("hidden");
  }

  function closeModal() {
    $("modal-backdrop").classList.add("hidden");
    $("modal-body").innerHTML = "";
  }

  async function renderCurrentTab() {
    const meta = TAB_META[state.activeTab] || { title: "Iskandar TMS" };
    $("page-title").textContent = meta.title;
    const container = $("main-content");
    container.innerHTML = `<div class="card"><div style="color:var(--text-muted);">Ma'lumotlar yuklanmoqda...</div></div>`;

    try {
      const handlers = {
        dashboard: renderDashboard,
        dispatcher: renderDispatcher,
        loads: renderLoads,
        trucks: renderTrucks,
        drivers: renderDrivers,
        gps: renderGps,
        finance: renderFinance,
        invoices: renderInvoices,
        documents: renderDocuments,
        brokers: renderBrokers,
        fuel: renderFuel,
        ai: renderAi,
        notifications: renderNotifications,
        users: renderUsers,
      };
      await (handlers[state.activeTab] || renderLoads)(container);
    } catch (err) {
      container.innerHTML = `<div class="alert-item danger"><div><strong>Xatolik:</strong> ${escapeHtml(err.message)}</div></div>`;
    }
  }

  // ---------------- 1. DASHBOARD ----------------

  async function renderDashboard(el) {
    const data = await apiFetch("/api/dashboard");
    const k = data.kpis;
    state.alertsCount = k.alerts_count || 0;

    el.innerHTML = `
      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-label">Haftalik Daromad (Gross)</div>
          <div class="kpi-value">${fmtMoney(k.weekly_gross)}</div>
          <div class="kpi-sub">Sof foyda: <strong>${fmtMoney(k.weekly_net)}</strong></div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Oylik Daromad (Gross)</div>
          <div class="kpi-value">${fmtMoney(k.monthly_gross)}</div>
          <div class="kpi-sub">Sof foyda: <strong>${fmtMoney(k.monthly_net)}</strong></div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Umumiy Sof Foyda</div>
          <div class="kpi-value" style="color:var(--success);">${fmtMoney(k.total_net)}</div>
          <div class="kpi-sub">Gross: ${fmtMoney(k.total_gross)} (${k.total_loads} ta yuk)</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Bo'sh Yurilgan Mile (Deadhead)</div>
          <div class="kpi-value">${k.empty_miles} mi</div>
          <div class="kpi-sub">Jami yuk masofasi: ${k.total_miles} mi</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Qarzdor Brokerlar</div>
          <div class="kpi-value" style="color:var(--danger);">${fmtMoney(k.total_debt)}</div>
          <div class="kpi-sub">${data.debtor_brokers.length} ta to'lanmagan broker</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Ogohlantirishlar</div>
          <div class="kpi-value" style="color:var(--warning);">${k.alerts_count}</div>
          <div class="kpi-sub">Servis, hujjat, kechikish, to'lov</div>
        </div>
      </div>

      <div class="grid-2">
        <div class="card">
          <div class="card-header"><h3 class="card-title">Yuklar Statusi Bo'yicha Taqsimot</h3></div>
          <div style="display:flex;flex-wrap:wrap;gap:10px;">
            ${LOAD_STATUSES.map(
              (s) => `<div class="kpi-card" style="flex:1 1 120px;padding:12px;">
                <div style="margin-bottom:6px;">${statusBadge(s)}</div>
                <div style="font-size:20px;font-weight:800;">${data.status_counts[s] || 0}</div>
              </div>`
            ).join("")}
          </div>
          <div style="margin-top:14px;padding-top:12px;border-top:1px solid var(--border);display:flex;gap:14px;flex-wrap:wrap;font-size:13px;">
            <span><strong>Transport holati:</strong></span>
            <span>Bo'sh (Available): <strong>${data.fleet_counts.Available || 0}</strong></span>
            <span>Yukda (On Load): <strong>${data.fleet_counts["On Load"] || 0}</strong></span>
            <span>Servisda (Maintenance): <strong>${data.fleet_counts.Maintenance || 0}</strong></span>
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <h3 class="card-title">Tezkor Ogohlantirishlar</h3>
            <button type="button" class="btn btn-outline btn-sm" id="dash-all-alerts">Barchasi</button>
          </div>
          ${
            data.alerts_preview.length === 0
              ? `<div style="color:var(--text-muted);">Hozircha ogohlantirishlar yo'q.</div>`
              : data.alerts_preview
                  .slice(0, 5)
                  .map(
                    (a) => `<div class="alert-item ${escapeHtml(a.severity)}">
                      <div>
                        <div style="font-weight:700;font-size:13px;">${escapeHtml(a.title)}</div>
                        <div style="font-size:12px;color:var(--text-muted);">${escapeHtml(a.message)}</div>
                      </div>
                    </div>`
                  )
                  .join("")
          }
        </div>
      </div>

      <div class="grid-2">
        <div class="card">
          <div class="card-header"><h3 class="card-title">Truck Boshiga Foyda</h3></div>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Truck</th><th>Yuklar</th><th>Gross</th><th>Sof Foyda</th></tr></thead>
              <tbody>
                ${data.profit_per_truck
                  .map(
                    (t) => `<tr>
                    <td><strong>${escapeHtml(t.unit_number)}</strong></td>
                    <td>${t.loads}</td>
                    <td>${fmtMoney(t.gross)}</td>
                    <td style="color:var(--success);font-weight:700;">${fmtMoney(t.net_profit)}</td>
                  </tr>`
                  )
                  .join("") || `<tr><td colspan="4">Ma'lumot yo'q</td></tr>`}
              </tbody>
            </table>
          </div>
        </div>

        <div class="card">
          <div class="card-header"><h3 class="card-title">Driver Boshiga Foyda</h3></div>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Haydovchi</th><th>Yuklar</th><th>Driver Haqi</th><th>Kompaniya Foydasi</th></tr></thead>
              <tbody>
                ${data.profit_per_driver
                  .map(
                    (d) => `<tr>
                    <td><strong>${escapeHtml(d.driver_name)}</strong></td>
                    <td>${d.loads}</td>
                    <td>${fmtMoney(d.driver_pay)}</td>
                    <td style="color:var(--success);font-weight:700;">${fmtMoney(d.net_profit)}</td>
                  </tr>`
                  )
                  .join("") || `<tr><td colspan="4">Ma'lumot yo'q</td></tr>`}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-header"><h3 class="card-title">Qarzdor Brokerlar</h3></div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Broker</th><th>MC #</th><th>Shartlar</th><th>To'lanmagan Invoice</th><th>Muddati o'tgan</th><th>Qarz summasi</th></tr></thead>
            <tbody>
              ${data.debtor_brokers
                .map(
                  (b) => `<tr>
                  <td><strong>${escapeHtml(b.company_name)}</strong></td>
                  <td>${escapeHtml(b.mc_number)}</td>
                  <td>${escapeHtml(b.payment_terms)}</td>
                  <td>${b.unpaid_invoices}</td>
                  <td>${b.overdue_count > 0 ? statusBadge("Overdue") + " " + b.overdue_count : "0"}</td>
                  <td style="color:var(--danger);font-weight:700;">${fmtMoney(b.total_debt)}</td>
                </tr>`
                )
                .join("") || `<tr><td colspan="6">Qarzdor brokerlar yo'q</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    `;

    const btnAll = $("dash-all-alerts");
    if (btnAll) {
      btnAll.addEventListener("click", () => {
        state.activeTab = "notifications";
        renderNav();
        renderCurrentTab();
      });
    }
  }

  // ---------------- 2. DISPATCHER PANEL ----------------

  async function renderDispatcher(el) {
    const [loadsRes, trucksRes, driversRes] = await Promise.all([
      apiFetch("/api/loads"),
      apiFetch("/api/trucks"),
      apiFetch("/api/drivers"),
    ]);
    const loads = loadsRes.loads || [];
    const trucks = trucksRes.trucks || [];
    const drivers = driversRes.drivers || [];
    state.cache = { loads, trucks, drivers };

    const availLoads = loads.filter((l) => l.status === "Available");
    const activeLoads = loads.filter((l) => ["Booked", "Picked Up", "In Transit"].includes(l.status));
    const availTrucks = trucks.filter((t) => t.status === "Available");

    if (!state.chatDriverId && drivers.length > 0) {
      state.chatDriverId = drivers[0].id;
    }

    el.innerHTML = `
      <div class="grid-2">
        <div class="card">
          <div class="card-header">
            <h3 class="card-title">Bo'sh Trucklar (${availTrucks.length})</h3>
            <span class="badge badge-available">Yukka tayyor</span>
          </div>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Truck</th><th>Trailer</th><th>Haydovchi</th><th>Joylashuv</th><th>MPG</th></tr></thead>
              <tbody>
                ${availTrucks
                  .map(
                    (t) => `<tr>
                    <td><strong>${escapeHtml(t.unit_number)}</strong><div style="font-size:11px;color:var(--text-muted);">${escapeHtml(t.model)}</div></td>
                    <td>${escapeHtml(t.trailer_number)} (${escapeHtml(t.trailer_type)})</td>
                    <td>${escapeHtml(t.driver_name || "Biriktirilmagan")}</td>
                    <td>${escapeHtml(t.current_city || "-")}</td>
                    <td>${t.avg_mpg}</td>
                  </tr>`
                  )
                  .join("") || `<tr><td colspan="5">Hozircha bo'sh truck yo'q</td></tr>`}
              </tbody>
            </table>
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <h3 class="card-title">Yangi (Available) Yuklarni Biriktirish (${availLoads.length})</h3>
            ${canWrite("loads") ? `<button type="button" class="btn btn-primary btn-sm" id="disp-new-load">+ Yangi Yuk</button>` : ""}
          </div>
          ${
            availLoads.length === 0
              ? `<div style="color:var(--text-muted);">Biriktirilmagan Available yuklar yo'q.</div>`
              : availLoads
                  .map(
                    (l) => `<div class="alert-item info" style="flex-direction:column;align-items:stretch;">
                      <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;">
                        <div>
                          <strong>${escapeHtml(l.load_code)}</strong> — ${escapeHtml(l.pickup_city)} → ${escapeHtml(l.delivery_city)}
                          <div style="font-size:12px;color:var(--text-muted);">${escapeHtml(l.broker_name)} | ${l.miles} mi | Gross: <strong>${fmtMoney(l.rate_gross)}</strong> | Pickup: ${fmtDate(l.pickup_time)}</div>
                        </div>
                        <div style="display:flex;gap:6px;">
                          <button type="button" class="btn btn-outline btn-sm disp-ai-match" data-id="${l.id}">AI Tavsiya</button>
                          <button type="button" class="btn btn-primary btn-sm disp-assign-btn" data-id="${l.id}">Biriktirish</button>
                        </div>
                      </div>
                    </div>`
                  )
                  .join("")
          }
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <h3 class="card-title">Faol Yuklar Nazorati (${activeLoads.length})</h3>
          <span style="font-size:12px;color:var(--text-muted);">Pickup / Delivery vaqtlari, masofa, ETA va status</span>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Load ID</th>
                <th>Yo'nalish</th>
                <th>Truck &amp; Driver</th>
                <th>Status</th>
                <th>Pickup / Delivery</th>
                <th>Qolgan masofa &amp; ETA</th>
                <th>Tezkor Amal</th>
              </tr>
            </thead>
            <tbody>
              ${activeLoads
                .map(
                  (l) => `<tr>
                  <td><strong>${escapeHtml(l.load_code)}</strong><div style="font-size:11px;color:var(--text-muted);">${escapeHtml(l.broker_name)}</div></td>
                  <td>${escapeHtml(l.pickup_city)} → ${escapeHtml(l.delivery_city)}<div style="font-size:11px;color:var(--text-muted);">${l.miles} mi | ${fmtMoney(l.rate_gross)}</div></td>
                  <td><strong>${escapeHtml(l.truck_number || "-")}</strong><div style="font-size:11px;">${escapeHtml(l.driver_name || "-")} ${l.driver_hos != null ? `(HOS: ${l.driver_hos}s)` : ""}</div></td>
                  <td>${statusBadge(l.status)} ${l.accepted_by_driver ? `<div style="font-size:11px;color:var(--success);">Qabul qilindi</div>` : `<div style="font-size:11px;color:var(--warning);">Tasdiq kutilmoqda</div>`}</td>
                  <td style="font-size:12px;">P: ${fmtDate(l.pickup_time)}<br>D: ${fmtDate(l.delivery_time)}</td>
                  <td style="font-size:12px;">${l.distance_to_delivery_miles != null ? `${l.distance_to_delivery_miles} mi (~${l.eta_to_delivery_hours} soat)` : "-"}</td>
                  <td>
                    <select class="disp-status-sel" data-id="${l.id}" style="width:auto;padding:4px 8px;font-size:12px;">
                      ${LOAD_STATUSES.map((s) => `<option value="${s}" ${l.status === s ? "selected" : ""}>${s}</option>`).join("")}
                    </select>
                  </td>
                </tr>`
                )
                .join("") || `<tr><td colspan="7">Faol yuklar yo'q</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <h3 class="card-title">Dispetcher — Haydovchi Chat</h3>
          <select id="disp-chat-driver" style="width:240px;">
            ${drivers.map((d) => `<option value="${d.id}" ${Number(state.chatDriverId) === d.id ? "selected" : ""}>${escapeHtml(d.full_name)}</option>`).join("")}
          </select>
        </div>
        <div id="disp-chat-box" class="chat-box"></div>
        <form id="disp-chat-form" style="display:flex;gap:10px;">
          <input id="disp-chat-input" type="text" placeholder="Haydovchiga xabar yozing..." required>
          <button type="submit" class="btn btn-primary">Yuborish</button>
        </form>
      </div>
    `;

    if ($("disp-new-load")) {
      $("disp-new-load").addEventListener("click", () => openCreateLoadModal());
    }
    el.querySelectorAll(".disp-assign-btn").forEach((b) =>
      b.addEventListener("click", () => openAssignModal(Number(b.dataset.id)))
    );
    el.querySelectorAll(".disp-ai-match").forEach((b) =>
      b.addEventListener("click", () => showAiDispatcherMatch(Number(b.dataset.id)))
    );
    el.querySelectorAll(".disp-status-sel").forEach((sel) =>
      sel.addEventListener("change", async () => {
        try {
          await apiFetch(`/api/loads/${sel.dataset.id}/status`, {
            method: "POST",
            body: { status: sel.value },
          });
          showToast("Yuk statusi yangilandi");
          renderCurrentTab();
        } catch (err) {
          showToast(err.message, true);
        }
      })
    );

    $("disp-chat-driver").addEventListener("change", (e) => {
      state.chatDriverId = Number(e.target.value);
      loadDispatcherChat();
    });
    $("disp-chat-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const msg = $("disp-chat-input").value.trim();
      if (!msg) return;
      try {
        await apiFetch("/api/chat", {
          method: "POST",
          body: { driver_id: state.chatDriverId, message: msg },
        });
        $("disp-chat-input").value = "";
        loadDispatcherChat();
      } catch (err) {
        showToast(err.message, true);
      }
    });
    loadDispatcherChat();
  }

  async function loadDispatcherChat() {
    const box = $("disp-chat-box");
    if (!box || !state.chatDriverId) return;
    try {
      const res = await apiFetch(`/api/chat?driver_id=${state.chatDriverId}`);
      const msgs = res.messages || [];
      box.innerHTML =
        msgs.length === 0
          ? `<div style="color:var(--text-muted);font-size:13px;">Xabarlar tarixi bo'sh.</div>`
          : msgs
              .map((m) => {
                const isMe = m.sender_user_id === state.user.id;
                return `<div class="chat-msg ${isMe ? "me" : "other"}">
                  <div style="font-size:11px;opacity:0.8;margin-bottom:2px;"><strong>${escapeHtml(m.sender_name)}</strong> • ${fmtDate(m.created_at)}</div>
                  <div>${escapeHtml(m.message)}</div>
                </div>`;
              })
              .join("");
      box.scrollTop = box.scrollHeight;
    } catch {
      // ignore
    }
  }

  async function showAiDispatcherMatch(loadId) {
    try {
      const res = await apiFetch(`/api/ai/dispatcher-assistant?load_id=${loadId}`);
      openModal(
        `AI Dispatcher Assistant: ${res.load ? res.load.load_code : ""}`,
        `
        <p style="margin-top:0;color:var(--text-muted);">Yo'nalish: <strong>${escapeHtml(res.load?.route || "")}</strong></p>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Ball</th><th>Truck</th><th>Haydovchi</th><th>HOS</th><th>Deadhead</th><th>Sabab</th><th></th></tr></thead>
            <tbody>
              ${(res.matches || [])
                .map(
                  (m) => `<tr>
                  <td><strong>${m.match_score}</strong></td>
                  <td>${escapeHtml(m.unit_number)} (${statusBadge(m.truck_status)})</td>
                  <td>${escapeHtml(m.driver_name)}</td>
                  <td>${m.hos_hours_remaining} soat ${m.hos_sufficient ? "✓" : "⚠"}</td>
                  <td>${m.deadhead_miles} mi</td>
                  <td style="font-size:12px;">${escapeHtml(m.reason)}</td>
                  <td><button type="button" class="btn btn-primary btn-sm ai-pick-truck" data-truck="${m.truck_id}" data-driver="${m.driver_id || ""}">Tanlash</button></td>
                </tr>`
                )
                .join("")}
            </tbody>
          </table>
        </div>
      `
      );
      document.querySelectorAll(".ai-pick-truck").forEach((btn) => {
        btn.addEventListener("click", async () => {
          try {
            await apiFetch(`/api/loads/${loadId}/assign`, {
              method: "POST",
              body: {
                truck_id: Number(btn.dataset.truck),
                driver_id: btn.dataset.driver ? Number(btn.dataset.driver) : null,
              },
            });
            closeModal();
            showToast("Yuk AI tavsiyasi bo'yicha biriktirildi!");
            renderCurrentTab();
          } catch (err) {
            showToast(err.message, true);
          }
        });
      });
    } catch (err) {
      showToast(err.message, true);
    }
  }

  async function openAssignModal(loadId) {
    const [trucksRes, driversRes] = await Promise.all([apiFetch("/api/trucks"), apiFetch("/api/drivers")]);
    const trucks = trucksRes.trucks || [];
    const drivers = driversRes.drivers || [];
    openModal(
      "Yukni Truck va Haydovchiga Biriktirish",
      `
      <form id="assign-form">
        <div class="form-group">
          <label>Truck tanlang</label>
          <select id="assign-truck" required>
            ${trucks
              .map(
                (t) => `<option value="${t.id}" data-driver="${t.driver_id || ""}">${escapeHtml(t.unit_number)} — ${escapeHtml(t.model)} (${escapeHtml(t.status)}, ${escapeHtml(t.current_city || "-")})</option>`
              )
              .join("")}
          </select>
        </div>
        <div class="form-group">
          <label>Haydovchi tanlang</label>
          <select id="assign-driver">
            <option value="">-- Truck haydovchisini olish --</option>
            ${drivers.map((d) => `<option value="${d.id}">${escapeHtml(d.full_name)} (HOS: ${d.hos_hours_remaining} soat)</option>`).join("")}
          </select>
        </div>
        <button type="submit" class="btn btn-primary btn-block">Biriktirish va Yuborish</button>
      </form>
    `
    );
    const trSel = $("assign-truck");
    const drSel = $("assign-driver");
    const syncDriver = () => {
      const opt = trSel.options[trSel.selectedIndex];
      if (opt && opt.dataset.driver) drSel.value = opt.dataset.driver;
    };
    syncDriver();
    trSel.addEventListener("change", syncDriver);

    $("assign-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      try {
        await apiFetch(`/api/loads/${loadId}/assign`, {
          method: "POST",
          body: {
            truck_id: Number(trSel.value),
            driver_id: drSel.value ? Number(drSel.value) : null,
          },
        });
        closeModal();
        showToast("Yuk muvaffaqiyatli biriktirildi!");
        renderCurrentTab();
      } catch (err) {
        showToast(err.message, true);
      }
    });
  }

  // ---------------- 3. LOADS ----------------

  async function renderLoads(el) {
    const qs = state.loadsFilter ? `?status=${encodeURIComponent(state.loadsFilter)}` : "";
    const res = await apiFetch(`/api/loads${qs}`);
    const loads = res.loads || [];

    el.innerHTML = `
      <div class="card">
        <div class="card-header">
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            <button type="button" class="btn btn-sm ${state.loadsFilter === "" ? "btn-primary" : "btn-outline"} load-flt" data-st="">Barchasi</button>
            ${LOAD_STATUSES.map(
              (s) => `<button type="button" class="btn btn-sm ${state.loadsFilter === s ? "btn-primary" : "btn-outline"} load-flt" data-st="${s}">${s}</button>`
            ).join("")}
          </div>
          ${canWrite("loads") ? `<button type="button" class="btn btn-primary btn-sm" id="btn-new-load">+ Yangi Yuk Kiritish</button>` : ""}
        </div>

        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Load ID</th>
                <th>Broker</th>
                <th>Pickup → Delivery</th>
                <th>Truck / Driver</th>
                <th>Gross / Miles</th>
                <th>Sof Foyda</th>
                <th>Status</th>
                <th>Hujjatlar</th>
                <th>Amallar</th>
              </tr>
            </thead>
            <tbody>
              ${loads
                .map(
                  (l) => `<tr>
                  <td><strong>${escapeHtml(l.load_code)}</strong></td>
                  <td>${escapeHtml(l.broker_name || "-")}</td>
                  <td>
                    <div>${escapeHtml(l.pickup_city)} → ${escapeHtml(l.delivery_city)}</div>
                    <div style="font-size:11px;color:var(--text-muted);">${fmtDate(l.pickup_time)} → ${fmtDate(l.delivery_time)}</div>
                  </td>
                  <td>
                    <div>${escapeHtml(l.truck_number || "-")}</div>
                    <div style="font-size:11px;color:var(--text-muted);">${escapeHtml(l.driver_name || "-")}</div>
                  </td>
                  <td>
                    <strong>${fmtMoney(l.gross)}</strong>
                    <div style="font-size:11px;color:var(--text-muted);">${l.miles} mi ($${l.rate_per_mile}/mi)</div>
                  </td>
                  <td style="font-weight:700;color:${l.net_profit >= 0 ? "var(--success)" : "var(--danger)"};">
                    ${fmtMoney(l.net_profit)}
                    <div style="font-size:11px;font-weight:400;color:var(--text-muted);">${l.margin_pct}%</div>
                  </td>
                  <td>${statusBadge(l.status)}</td>
                  <td>${(l.doc_categories || []).map((c) => `<span class="badge badge-info">${escapeHtml(c)}</span>`).join(" ") || "-"}</td>
                  <td>
                    <div style="display:flex;gap:5px;flex-wrap:wrap;">
                      <button type="button" class="btn btn-outline btn-sm load-detail-btn" data-id="${l.id}">Batafsil</button>
                      ${canWrite("assign") && l.status === "Available" ? `<button type="button" class="btn btn-primary btn-sm load-assign-btn" data-id="${l.id}">Biriktirish</button>` : ""}
                    </div>
                  </td>
                </tr>`
                )
                .join("") || `<tr><td colspan="9">Yuklar topilmadi</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    `;

    el.querySelectorAll(".load-flt").forEach((b) =>
      b.addEventListener("click", () => {
        state.loadsFilter = b.dataset.st;
        renderCurrentTab();
      })
    );
    if ($("btn-new-load")) {
      $("btn-new-load").addEventListener("click", () => openCreateLoadModal());
    }
    el.querySelectorAll(".load-assign-btn").forEach((b) =>
      b.addEventListener("click", () => openAssignModal(Number(b.dataset.id)))
    );
    el.querySelectorAll(".load-detail-btn").forEach((b) =>
      b.addEventListener("click", () => {
        const ld = loads.find((x) => x.id === Number(b.dataset.id));
        if (ld) openLoadDetailModal(ld);
      })
    );
  }

  async function openCreateLoadModal(prefill = {}) {
    const [brokersRes, trucksRes, driversRes] = await Promise.all([
      apiFetch("/api/brokers"),
      apiFetch("/api/trucks"),
      apiFetch("/api/drivers"),
    ]);
    const brokers = brokersRes.brokers || [];
    const trucks = trucksRes.trucks || [];
    const drivers = driversRes.drivers || [];

    openModal(
      "Yangi Yuk (Load) Kiritish",
      `
      <div class="alert-item info" style="margin-bottom:14px;">
        <div style="width:100%;">
          <div style="font-weight:700;font-size:12.5px;margin-bottom:6px;">AI Document Reader: RC matnini qo'yib avtomatik to'ldiring</div>
          <textarea id="rc-parse-text" rows="2" placeholder="Masalan: Load ID: LD-2026-2001 | Broker: TQL Logistics | Pickup: 100 Canal St, Chicago, IL | Delivery: 500 Main St, Dallas, TX | $2850 | 920 miles"></textarea>
          <button type="button" id="rc-parse-btn" class="btn btn-outline btn-sm" style="margin-top:6px;">AI bilan o'qib to'ldirish</button>
        </div>
      </div>

      <form id="create-load-form">
        <div class="form-grid">
          <div class="form-group">
            <label>Load ID (bo'sh qolsa avtomatik)</label>
            <input id="ld-code" value="${escapeHtml(prefill.load_code || "")}" placeholder="LD-2026-...">
          </div>
          <div class="form-group">
            <label>Broker</label>
            <select id="ld-broker">
              <option value="">-- Tanlang --</option>
              ${brokers.map((b) => `<option value="${b.id}">${escapeHtml(b.company_name)} (${escapeHtml(b.mc_number)})</option>`).join("")}
            </select>
          </div>
          <div class="form-group">
            <label>Truck (ixtiyoriy)</label>
            <select id="ld-truck">
              <option value="">-- Keyinroq biriktirish --</option>
              ${trucks.map((t) => `<option value="${t.id}">${escapeHtml(t.unit_number)} (${escapeHtml(t.status)})</option>`).join("")}
            </select>
          </div>
          <div class="form-group">
            <label>Haydovchi (ixtiyoriy)</label>
            <select id="ld-driver">
              <option value="">-- Keyinroq biriktirish --</option>
              ${drivers.map((d) => `<option value="${d.id}">${escapeHtml(d.full_name)}</option>`).join("")}
            </select>
          </div>
        </div>

        <div class="form-grid">
          <div class="form-group">
            <label>Pickup Manzili *</label>
            <input id="ld-pickup" required value="${escapeHtml(prefill.pickup_address || "")}" placeholder="1200 W Fulton St, Chicago, IL">
          </div>
          <div class="form-group">
            <label>Pickup Shahar</label>
            <input id="ld-pickup-city" value="${escapeHtml(prefill.pickup_city || "")}" placeholder="Chicago, IL">
          </div>
          <div class="form-group">
            <label>Pickup Vaqti</label>
            <input id="ld-pickup-time" type="datetime-local">
          </div>
        </div>

        <div class="form-grid">
          <div class="form-group">
            <label>Delivery Manzili *</label>
            <input id="ld-delivery" required value="${escapeHtml(prefill.delivery_address || "")}" placeholder="400 N Akard St, Dallas, TX">
          </div>
          <div class="form-group">
            <label>Delivery Shahar</label>
            <input id="ld-delivery-city" value="${escapeHtml(prefill.delivery_city || "")}" placeholder="Dallas, TX">
          </div>
          <div class="form-group">
            <label>Delivery Vaqti</label>
            <input id="ld-delivery-time" type="datetime-local">
          </div>
        </div>

        <div class="form-grid">
          <div class="form-group"><label>Gross Rate ($)</label><input id="ld-rate" type="number" step="0.01" value="${prefill.rate_gross || 2500}"></div>
          <div class="form-group"><label>Miles</label><input id="ld-miles" type="number" step="1" value="${prefill.miles || 800}"></div>
          <div class="form-group"><label>Deadhead Miles</label><input id="ld-deadhead" type="number" step="1" value="25"></div>
          <div class="form-group"><label>Driver Pay ($)</label><input id="ld-driver-pay" type="number" step="0.01" value="0"></div>
          <div class="form-group"><label>Fuel Cost ($)</label><input id="ld-fuel" type="number" step="0.01" value="0"></div>
          <div class="form-group"><label>Dispatch %</label><input id="ld-dispatch" type="number" step="0.1" value="8"></div>
          <div class="form-group"><label>Toll ($)</label><input id="ld-toll" type="number" step="0.01" value="0"></div>
          <div class="form-group"><label>Broker Fee ($)</label><input id="ld-broker-fee" type="number" step="0.01" value="0"></div>
        </div>

        <div class="form-group"><label>Izohlar</label><textarea id="ld-notes" rows="2"></textarea></div>
        <button type="submit" class="btn btn-primary btn-block">Yukni Saqlash</button>
      </form>
    `
    );

    $("rc-parse-btn").addEventListener("click", async () => {
      try {
        const res = await apiFetch("/api/ai/document-reader", {
          method: "POST",
          body: { text: $("rc-parse-text").value },
        });
        if (res.load_code) $("ld-code").value = res.load_code;
        if (res.pickup_address) $("ld-pickup").value = res.pickup_address;
        if (res.delivery_address) $("ld-delivery").value = res.delivery_address;
        if (res.rate_gross) $("ld-rate").value = res.rate_gross;
        if (res.miles) $("ld-miles").value = res.miles;
        showToast("RC ma'lumotlari ajratib olindi!");
      } catch (err) {
        showToast(err.message, true);
      }
    });

    $("create-load-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      try {
        await apiFetch("/api/loads", {
          method: "POST",
          body: {
            load_code: $("ld-code").value.trim(),
            broker_id: $("ld-broker").value ? Number($("ld-broker").value) : null,
            truck_id: $("ld-truck").value ? Number($("ld-truck").value) : null,
            driver_id: $("ld-driver").value ? Number($("ld-driver").value) : null,
            pickup_address: $("ld-pickup").value.trim(),
            pickup_city: $("ld-pickup-city").value.trim(),
            pickup_time: $("ld-pickup-time").value || undefined,
            delivery_address: $("ld-delivery").value.trim(),
            delivery_city: $("ld-delivery-city").value.trim(),
            delivery_time: $("ld-delivery-time").value || undefined,
            rate_gross: Number($("ld-rate").value || 0),
            miles: Number($("ld-miles").value || 0),
            deadhead_miles: Number($("ld-deadhead").value || 0),
            driver_pay: Number($("ld-driver-pay").value || 0),
            fuel_cost: Number($("ld-fuel").value || 0),
            dispatch_percent: Number($("ld-dispatch").value || 8),
            toll_cost: Number($("ld-toll").value || 0),
            broker_fee: Number($("ld-broker-fee").value || 0),
            notes: $("ld-notes").value.trim(),
          },
        });
        closeModal();
        showToast("Yangi yuk yaratildi!");
        renderCurrentTab();
      } catch (err) {
        showToast(err.message, true);
      }
    });
  }

  function openLoadDetailModal(l) {
    openModal(
      `Yuk Tafsilotlari: ${l.load_code}`,
      `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
        <div>${statusBadge(l.status)} <span style="font-size:12px;color:var(--text-muted);margin-left:6px;">Broker: ${escapeHtml(l.broker_name || "-")} (${escapeHtml(l.broker_mc || "-")})</span></div>
        <div style="font-weight:800;font-size:18px;">${fmtMoney(l.gross)}</div>
      </div>

      <div class="grid-2" style="margin-bottom:12px;">
        <div class="kpi-card" style="padding:12px;">
          <div class="kpi-label">Pickup</div>
          <div style="font-weight:700;">${escapeHtml(l.pickup_address)}</div>
          <div style="font-size:12px;color:var(--text-muted);">${fmtDate(l.pickup_time)}</div>
        </div>
        <div class="kpi-card" style="padding:12px;">
          <div class="kpi-label">Delivery</div>
          <div style="font-weight:700;">${escapeHtml(l.delivery_address)}</div>
          <div style="font-size:12px;color:var(--text-muted);">${fmtDate(l.delivery_time)}</div>
        </div>
      </div>

      <div class="card" style="background:var(--surface-alt);margin-bottom:14px;">
        <h4 style="margin:0 0 10px;">Moliyaviy Hisob-Kitob</h4>
        <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:6px;font-size:13px;">
          <div>Gross Rate: <strong>${fmtMoney(l.gross)}</strong></div>
          <div>Driver to'lovi: <strong>${fmtMoney(l.driver_pay)}</strong></div>
          <div>Fuel xarajati: <strong>${fmtMoney(l.fuel_cost)}</strong></div>
          <div>Dispatch (${l.dispatch_percent}%): <strong>${fmtMoney(l.dispatch_fee)}</strong></div>
          <div>Broker fee: <strong>${fmtMoney(l.broker_fee)}</strong></div>
          <div>Toll (yo'l to'lovi): <strong>${fmtMoney(l.toll_cost)}</strong></div>
          <div>Repair xarajati: <strong>${fmtMoney(l.repair_cost)}</strong></div>
          <div>Jami xarajat: <strong>${fmtMoney(l.total_expenses)}</strong></div>
        </div>
        <div style="margin-top:10px;padding-top:8px;border-top:1px solid var(--border);display:flex;justify-content:space-between;font-size:15px;">
          <span>Sof Foyda (Net Profit):</span>
          <strong style="color:${l.net_profit >= 0 ? "var(--success)" : "var(--danger)"};">${fmtMoney(l.net_profit)} (${l.margin_pct}%)</strong>
        </div>
      </div>

      <div style="margin-bottom:14px;">
        <strong>Biriktirilgan hujjatlar:</strong>
        ${
          (l.documents || []).length === 0
            ? `<span style="color:var(--text-muted);font-size:13px;"> Hujjat yuklanmagan</span>`
            : `<ul style="margin:6px 0 0;padding-left:18px;font-size:13px;">
                ${l.documents
                  .map(
                    (d) => `<li>${statusBadge(d.category)} <a href="/api/documents/${d.id}/download" target="_blank">${escapeHtml(d.title)} (${escapeHtml(d.file_name)})</a></li>`
                  )
                  .join("")}
              </ul>`
        }
      </div>

      ${l.notes ? `<div class="alert-item info"><div><strong>Izohlar:</strong><pre style="margin:4px 0 0;white-space:pre-wrap;font-family:inherit;font-size:12.5px;">${escapeHtml(l.notes)}</pre></div></div>` : ""}

      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:14px;">
        ${
          canWrite("loads")
            ? `<select id="det-status" style="width:auto;">
                ${LOAD_STATUSES.map((s) => `<option value="${s}" ${l.status === s ? "selected" : ""}>${s}</option>`).join("")}
              </select>
              <button type="button" id="det-save-status" class="btn btn-primary btn-sm">Statusni Saqlash</button>`
            : ""
        }
        ${canWrite("invoices") ? `<button type="button" id="det-make-inv" class="btn btn-success btn-sm">Invoice Yaratish</button>` : ""}
        ${canWrite("loads") ? `<button type="button" id="det-del-load" class="btn btn-danger btn-sm">O'chirish</button>` : ""}
      </div>
    `
    );

    if ($("det-save-status")) {
      $("det-save-status").addEventListener("click", async () => {
        try {
          await apiFetch(`/api/loads/${l.id}/status`, {
            method: "POST",
            body: { status: $("det-status").value },
          });
          closeModal();
          showToast("Status yangilandi!");
          renderCurrentTab();
        } catch (err) {
          showToast(err.message, true);
        }
      });
    }
    if ($("det-make-inv")) {
      $("det-make-inv").addEventListener("click", async () => {
        try {
          const res = await apiFetch("/api/invoices", {
            method: "POST",
            body: { load_id: l.id },
          });
          closeModal();
          showToast(`Invoice yaratildi: ${res.invoice_number}`);
        } catch (err) {
          showToast(err.message, true);
        }
      });
    }
    if ($("det-del-load")) {
      $("det-del-load").addEventListener("click", async () => {
        if (!confirm(`${l.load_code} yukini o'chirishni tasdiqlaysizmi?`)) return;
        try {
          await apiFetch(`/api/loads/${l.id}`, { method: "DELETE" });
          closeModal();
          showToast("Yuk o'chirildi");
          renderCurrentTab();
        } catch (err) {
          showToast(err.message, true);
        }
      });
    }
  }

  // ---------------- 4. TRUCKS ----------------

  async function renderTrucks(el) {
    const [trucksRes, driversRes] = await Promise.all([apiFetch("/api/trucks"), apiFetch("/api/drivers")]);
    const trucks = trucksRes.trucks || [];
    const drivers = driversRes.drivers || [];

    el.innerHTML = `
      <div class="card">
        <div class="card-header">
          <h3 class="card-title">Ro'yxatdan o'tgan Truck va Trailerlar (${trucks.length})</h3>
          ${canWrite("trucks") ? `<button type="button" id="btn-new-truck" class="btn btn-primary btn-sm">+ Yangi Truck Qo'shish</button>` : ""}
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Truck #</th>
                <th>Model / Yil</th>
                <th>Trailer</th>
                <th>Haydovchi</th>
                <th>Holat</th>
                <th>Texnik holat / Servis</th>
                <th>Insurance</th>
                <th>MPG / Odometer</th>
                <th>Daromad / Xarajat</th>
                ${canWrite("trucks") ? `<th>Amal</th>` : ""}
              </tr>
            </thead>
            <tbody>
              ${trucks
                .map(
                  (t) => `<tr>
                  <td><strong>${escapeHtml(t.unit_number)}</strong><div style="font-size:11px;color:var(--text-muted);">${escapeHtml(t.current_city || "-")}</div></td>
                  <td>${escapeHtml(t.model)} (${t.year})</td>
                  <td>${escapeHtml(t.trailer_number || "-")}<div style="font-size:11px;color:var(--text-muted);">${escapeHtml(t.trailer_type)}</div></td>
                  <td>${escapeHtml(t.driver_name || "Biriktirilmagan")}</td>
                  <td>${statusBadge(t.status)}</td>
                  <td style="font-size:12px;">${escapeHtml(t.condition_note)}<br>Servis: <strong>${escapeHtml(t.next_service_date || "-")}</strong></td>
                  <td style="font-size:12px;">${escapeHtml(t.insurance_expiry || "-")}</td>
                  <td style="font-size:12px;">${t.avg_mpg} MPG<br>${Number(t.odometer || 0).toLocaleString()} mi</td>
                  <td style="font-size:12px;">
                    Daromad: <strong style="color:var(--success);">${fmtMoney(t.total_revenue)}</strong><br>
                    Fuel+Xar: ${fmtMoney((t.total_fuel_cost || 0) + (t.total_other_expenses || 0))}
                  </td>
                  ${
                    canWrite("trucks")
                      ? `<td><button type="button" class="btn btn-outline btn-sm edit-truck-btn" data-id="${t.id}">Tahrirlash</button></td>`
                      : ""
                  }
                </tr>`
                )
                .join("")}
            </tbody>
          </table>
        </div>
      </div>
    `;

    if ($("btn-new-truck")) {
      $("btn-new-truck").addEventListener("click", () => openTruckModal(null, drivers));
    }
    el.querySelectorAll(".edit-truck-btn").forEach((b) => {
      b.addEventListener("click", () => {
        const t = trucks.find((x) => x.id === Number(b.dataset.id));
        if (t) openTruckModal(t, drivers);
      });
    });
  }

  function openTruckModal(truck, drivers) {
    const isEdit = Boolean(truck);
    openModal(
      isEdit ? `Truck Tahrirlash: ${truck.unit_number}` : "Yangi Truck Ro'yxatdan O'tkazish",
      `
      <form id="truck-form">
        <div class="form-grid">
          ${!isEdit ? `<div class="form-group"><label>Unit Raqami *</label><input id="tk-unit" required placeholder="TRK-106"></div>` : ""}
          <div class="form-group"><label>Model *</label><input id="tk-model" required value="${escapeHtml(truck?.model || "")}" placeholder="Freightliner Cascadia"></div>
          ${!isEdit ? `<div class="form-group"><label>Yil</label><input id="tk-year" type="number" value="${truck?.year || 2024}"></div>` : ""}
          <div class="form-group"><label>Trailer Raqami</label><input id="tk-trailer" value="${escapeHtml(truck?.trailer_number || "")}" placeholder="TRL-506"></div>
          <div class="form-group">
            <label>Trailer Turi</label>
            <select id="tk-trtype">
              ${["Dry Van", "Reefer", "Flatbed", "Step Deck"].map((x) => `<option ${truck?.trailer_type === x ? "selected" : ""}>${x}</option>`).join("")}
            </select>
          </div>
          <div class="form-group">
            <label>Haydovchi</label>
            <select id="tk-driver">
              <option value="">-- Biriktirilmagan --</option>
              ${drivers.map((d) => `<option value="${d.id}" ${truck?.driver_id === d.id ? "selected" : ""}>${escapeHtml(d.full_name)}</option>`).join("")}
            </select>
          </div>
          <div class="form-group">
            <label>Holati</label>
            <select id="tk-status">
              ${["Available", "On Load", "Maintenance"].map((s) => `<option ${truck?.status === s ? "selected" : ""}>${s}</option>`).join("")}
            </select>
          </div>
          <div class="form-group"><label>Odometer (mi)</label><input id="tk-odo" type="number" value="${truck?.odometer || 50000}"></div>
          <div class="form-group"><label>O'rtacha MPG</label><input id="tk-mpg" type="number" step="0.1" value="${truck?.avg_mpg || 7.0}"></div>
          <div class="form-group"><label>Keyingi Servis</label><input id="tk-srv" type="date" value="${escapeHtml(truck?.next_service_date || "")}"></div>
          <div class="form-group"><label>Insurance Muddati</label><input id="tk-ins" type="date" value="${escapeHtml(truck?.insurance_expiry || "")}"></div>
        </div>
        <div class="form-group"><label>Texnik holat izohi</label><input id="tk-note" value="${escapeHtml(truck?.condition_note || "Yaxshi holatda")}"></div>
        <button type="submit" class="btn btn-primary btn-block">${isEdit ? "Saqlash" : "Ro'yxatdan O'tkazish"}</button>
      </form>
    `
    );

    $("truck-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const payload = {
        model: $("tk-model").value.trim(),
        trailer_number: $("tk-trailer").value.trim(),
        trailer_type: $("tk-trtype").value,
        driver_id: $("tk-driver").value ? Number($("tk-driver").value) : null,
        status: $("tk-status").value,
        odometer: Number($("tk-odo").value || 0),
        avg_mpg: Number($("tk-mpg").value || 6.8),
        next_service_date: $("tk-srv").value || null,
        insurance_expiry: $("tk-ins").value || null,
        condition_note: $("tk-note").value.trim(),
      };
      try {
        if (isEdit) {
          await apiFetch(`/api/trucks/${truck.id}`, { method: "PATCH", body: payload });
          showToast("Truck ma'lumotlari yangilandi");
        } else {
          payload.unit_number = $("tk-unit").value.trim();
          payload.year = Number($("tk-year").value || 2024);
          await apiFetch("/api/trucks", { method: "POST", body: payload });
          showToast("Yangi truck qo'shildi");
        }
        closeModal();
        renderCurrentTab();
      } catch (err) {
        showToast(err.message, true);
      }
    });
  }

  // ---------------- 5. DRIVERS ----------------

  async function renderDrivers(el) {
    const res = await apiFetch("/api/drivers");
    const drivers = res.drivers || [];

    el.innerHTML = `
      <div class="card">
        <div class="card-header">
          <h3 class="card-title">Haydovchilar Bazasi (${drivers.length})</h3>
          ${canWrite("drivers") ? `<button type="button" id="btn-new-driver" class="btn btn-primary btn-sm">+ Yangi Haydovchi</button>` : ""}
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Ism</th>
                <th>Telefon / Email</th>
                <th>CDL # &amp; Muddat</th>
                <th>Truck</th>
                <th>HOS Nazorati</th>
                <th>Stavka</th>
                <th>Joylashuv</th>
                <th>Yuklar / Haq</th>
                ${canWrite("drivers") ? `<th>Amal</th>` : ""}
              </tr>
            </thead>
            <tbody>
              ${drivers
                .map(
                  (d) => `<tr>
                  <td><strong>${escapeHtml(d.full_name)}</strong></td>
                  <td style="font-size:12px;">${escapeHtml(d.phone)}<br>${escapeHtml(d.email || "-")}</td>
                  <td style="font-size:12px;"><strong>${escapeHtml(d.cdl_number)}</strong><br>Muddat: ${escapeHtml(d.cdl_expiry)}</td>
                  <td>${d.truck ? `<strong>${escapeHtml(d.truck.unit_number)}</strong>` : "-"}</td>
                  <td>${statusBadge(d.hos_status)}<div style="font-size:12px;margin-top:3px;">Qolgan: <strong>${d.hos_hours_remaining} soat</strong></div></td>
                  <td>${d.pay_type === "percent" ? `${d.pay_rate}%` : `$${d.pay_rate}/mi`}</td>
                  <td style="font-size:12px;">${escapeHtml(d.current_city || "-")}<br><span style="color:var(--text-muted);">${fmtDate(d.last_gps_at)}</span></td>
                  <td>${d.load_count} ta<div style="font-weight:700;color:var(--success);">${fmtMoney(d.total_earnings)}</div></td>
                  ${canWrite("drivers") ? `<td><button type="button" class="btn btn-outline btn-sm edit-drv-btn" data-id="${d.id}">Tahrirlash</button></td>` : ""}
                </tr>`
                )
                .join("")}
            </tbody>
          </table>
        </div>
      </div>
    `;

    if ($("btn-new-driver")) {
      $("btn-new-driver").addEventListener("click", () => openDriverModal(null));
    }
    el.querySelectorAll(".edit-drv-btn").forEach((b) =>
      b.addEventListener("click", () => {
        const drv = drivers.find((x) => x.id === Number(b.dataset.id));
        if (drv) openDriverModal(drv);
      })
    );
  }

  function openDriverModal(drv) {
    const isEdit = Boolean(drv);
    openModal(
      isEdit ? `Haydovchini Tahrirlash: ${drv.full_name}` : "Yangi Haydovchi Qo'shish",
      `
      <form id="drv-form">
        <div class="form-grid">
          <div class="form-group"><label>To'liq Ism *</label><input id="dr-name" required value="${escapeHtml(drv?.full_name || "")}"></div>
          <div class="form-group"><label>Telefon *</label><input id="dr-phone" required value="${escapeHtml(drv?.phone || "")}"></div>
          <div class="form-group"><label>Email</label><input id="dr-email" value="${escapeHtml(drv?.email || "")}"></div>
          <div class="form-group"><label>CDL Raqami *</label><input id="dr-cdl" required value="${escapeHtml(drv?.cdl_number || "")}"></div>
          <div class="form-group"><label>CDL Amal Qilish Muddati</label><input id="dr-cdl-exp" type="date" value="${escapeHtml(drv?.cdl_expiry || "")}"></div>
          <div class="form-group">
            <label>HOS Holati</label>
            <select id="dr-hos-st">
              ${["Off Duty", "Sleeper Berth", "Driving", "On Duty"].map((s) => `<option ${drv?.hos_status === s ? "selected" : ""}>${s}</option>`).join("")}
            </select>
          </div>
          <div class="form-group"><label>Qolgan HOS Soatlari</label><input id="dr-hos-hr" type="number" step="0.5" max="14" min="0" value="${drv?.hos_hours_remaining ?? 11}"></div>
          <div class="form-group">
            <label>To'lov Turi</label>
            <select id="dr-pay-type">
              <option value="percent" ${drv?.pay_type === "percent" ? "selected" : ""}>Foiz (%)</option>
              <option value="per_mile" ${drv?.pay_type === "per_mile" ? "selected" : ""}>Mil boshiga ($/mi)</option>
            </select>
          </div>
          <div class="form-group"><label>To'lov Stavkasi</label><input id="dr-pay-rate" type="number" step="0.01" value="${drv?.pay_rate ?? 28}"></div>
        </div>
        <button type="submit" class="btn btn-primary btn-block">${isEdit ? "Yangilash" : "Qo'shish"}</button>
      </form>
    `
    );

    $("drv-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const payload = {
        full_name: $("dr-name").value.trim(),
        phone: $("dr-phone").value.trim(),
        email: $("dr-email").value.trim(),
        cdl_number: $("dr-cdl").value.trim(),
        cdl_expiry: $("dr-cdl-exp").value || undefined,
        hos_status: $("dr-hos-st").value,
        hos_hours_remaining: Number($("dr-hos-hr").value || 0),
        pay_type: $("dr-pay-type").value,
        pay_rate: Number($("dr-pay-rate").value || 28),
      };
      try {
        if (isEdit) {
          await apiFetch(`/api/drivers/${drv.id}`, { method: "PATCH", body: payload });
          showToast("Haydovchi ma'lumoti yangilandi");
        } else {
          await apiFetch("/api/drivers", { method: "POST", body: payload });
          showToast("Yangi haydovchi qo'shildi");
        }
        closeModal();
        renderCurrentTab();
      } catch (err) {
        showToast(err.message, true);
      }
    });
  }

  // ---------------- 6. GPS MAP ----------------

  function projectToSvg(lat, lng) {
    // Project US continental coordinates [lat 24..50, lng -125..-66] onto 900x420 SVG
    const minLat = 24, maxLat = 50, minLng = -126, maxLng = -66;
    const x = ((Number(lng) - minLng) / (maxLng - minLng)) * 820 + 40;
    const y = ((maxLat - Number(lat)) / (maxLat - minLat)) * 360 + 30;
    return { x: Math.max(20, Math.min(880, x)), y: Math.max(20, Math.min(400, y)) };
  }

  async function renderGps(el) {
    const res = await apiFetch("/api/gps/map");
    const trucks = res.trucks || [];
    const activeLoads = res.active_loads || [];

    const routeLines = activeLoads
      .filter((l) => l.pickup_lat && l.delivery_lat)
      .map((l) => {
        const p1 = projectToSvg(l.pickup_lat, l.pickup_lng);
        const p2 = projectToSvg(l.delivery_lat, l.delivery_lng);
        return `
          <line x1="${p1.x}" y1="${p1.y}" x2="${p2.x}" y2="${p2.y}" stroke="#38bdf8" stroke-width="2" stroke-dasharray="6,4" opacity="0.7" />
          <circle cx="${p1.x}" cy="${p1.y}" r="4" fill="#22c55e" />
          <circle cx="${p2.x}" cy="${p2.y}" r="4" fill="#f59e0b" />
          <text x="${p2.x + 6}" y="${p2.y + 4}" fill="#cbd5e1" font-size="10">${escapeHtml(l.load_code)}</text>
        `;
      })
      .join("");

    const cityPins = US_CITIES.map((c) => {
      const p = projectToSvg(c.lat, c.lng);
      return `<circle cx="${p.x}" cy="${p.y}" r="2" fill="#475569" />
              <text x="${p.x + 4}" y="${p.y - 3}" fill="#64748b" font-size="9">${escapeHtml(c.name)}</text>`;
    }).join("");

    const truckPins = trucks
      .filter((t) => t.current_lat && t.current_lng)
      .map((t) => {
        const p = projectToSvg(t.current_lat, t.current_lng);
        const color = t.status === "Available" ? "#22c55e" : t.status === "On Load" ? "#3b82f6" : "#ef4444";
        return `
          <g>
            <circle cx="${p.x}" cy="${p.y}" r="11" fill="${color}" opacity="0.25" />
            <circle cx="${p.x}" cy="${p.y}" r="6" fill="${color}" stroke="#fff" stroke-width="1.5" />
            <text x="${p.x + 9}" y="${p.y + 4}" fill="#ffffff" font-size="11" font-weight="bold">${escapeHtml(t.unit_number)}</text>
          </g>
        `;
      })
      .join("");

    el.innerHTML = `
      <div class="card">
        <div class="card-header">
          <h3 class="card-title">Barcha Trucklarning Real-Time Xaritasi</h3>
          <div style="display:flex;gap:12px;font-size:12px;align-items:center;">
            <span><span style="color:#22c55e;">●</span> Available</span>
            <span><span style="color:#3b82f6;">●</span> On Load</span>
            <span><span style="color:#ef4444;">●</span> Maintenance</span>
            <span><span style="color:#38bdf8;">---</span> Faol Marshrut</span>
          </div>
        </div>
        <div class="map-box">
          <svg class="map-svg" viewBox="0 0 900 420" preserveAspectRatio="xMidYMid meet">
            <rect width="900" height="420" fill="#0b132b" />
            <path d="M50,60 L250,45 L500,55 L740,50 L850,95 L830,200 L770,355 L640,330 L530,380 L430,375 L340,310 L210,335 L95,280 L45,170 Z"
                  fill="#132247" stroke="#253b6e" stroke-width="2" />
            ${cityPins}
            ${routeLines}
            ${truckPins}
          </svg>
        </div>
      </div>

      <div class="grid-2">
        <div class="card">
          <div class="card-header"><h3 class="card-title">Trucklar Joylashuvi va Holati</h3></div>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Truck</th><th>Haydovchi</th><th>Joriy Shahar</th><th>Koordinata</th><th>Oxirgi GPS</th></tr></thead>
              <tbody>
                ${trucks
                  .map(
                    (t) => `<tr>
                    <td><strong>${escapeHtml(t.unit_number)}</strong> ${statusBadge(t.status)}</td>
                    <td>${escapeHtml(t.driver_name || "-")}</td>
                    <td>${escapeHtml(t.current_city || "-")}</td>
                    <td style="font-size:11.5px;">${t.current_lat?.toFixed(3)}, ${t.current_lng?.toFixed(3)}</td>
                    <td style="font-size:11.5px;">${fmtDate(t.last_gps_at)}</td>
                  </tr>`
                  )
                  .join("")}
              </tbody>
            </table>
          </div>
        </div>

        <div class="card">
          <div class="card-header"><h3 class="card-title">Faol Yuklar: Masofa va ETA</h3></div>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Load</th><th>Truck</th><th>Pickup gacha</th><th>Delivery gacha</th><th>ETA</th></tr></thead>
              <tbody>
                ${activeLoads
                  .map(
                    (l) => `<tr>
                    <td><strong>${escapeHtml(l.load_code)}</strong><div style="font-size:11px;">${escapeHtml(l.pickup_city)} → ${escapeHtml(l.delivery_city)}</div></td>
                    <td>${escapeHtml(l.truck_number || "-")}</td>
                    <td>${l.distance_to_pickup_miles ?? "-"} mi</td>
                    <td><strong>${l.distance_to_delivery_miles ?? "-"} mi</strong></td>
                    <td><span class="badge badge-info">${l.eta_to_delivery_hours ?? "-"} soat</span></td>
                  </tr>`
                  )
                  .join("") || `<tr><td colspan="5">Faol yuklar yo'q</td></tr>`}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      ${
        canWrite("gps")
          ? `<div class="card">
              <div class="card-header"><h3 class="card-title">GPS Koordinata Simulyatsiyasi / Yangilash</h3></div>
              <form id="gps-sim-form" class="form-grid" style="align-items:end;">
                <div class="form-group" style="margin:0;">
                  <label>Truck</label>
                  <select id="gps-truck">${trucks.map((t) => `<option value="${t.id}">${escapeHtml(t.unit_number)} (${escapeHtml(t.current_city || "")})</option>`).join("")}</select>
                </div>
                <div class="form-group" style="margin:0;">
                  <label>Shahar Preset</label>
                  <select id="gps-city-preset">
                    ${US_CITIES.map((c) => `<option value="${c.lat}|${c.lng}|${c.name}">${escapeHtml(c.name)}</option>`).join("")}
                  </select>
                </div>
                <button type="submit" class="btn btn-primary">GPS Yangilash</button>
              </form>
            </div>`
          : ""
      }
    `;

    if ($("gps-sim-form")) {
      $("gps-sim-form").addEventListener("submit", async (e) => {
        e.preventDefault();
        const [lat, lng, city] = $("gps-city-preset").value.split("|");
        try {
          await apiFetch("/api/gps/update", {
            method: "POST",
            body: { truck_id: Number($("gps-truck").value), lat: Number(lat), lng: Number(lng), city },
          });
          showToast(`GPS yangilandi: ${city}`);
          renderCurrentTab();
        } catch (err) {
          showToast(err.message, true);
        }
      });
    }
  }

  // ---------------- 7. FINANCE & SETTLEMENTS ----------------

  async function renderFinance(el) {
    const [loadsRes, expRes, setRes, trucksRes, driversRes] = await Promise.all([
      apiFetch("/api/loads"),
      apiFetch("/api/expenses"),
      apiFetch("/api/settlements"),
      apiFetch("/api/trucks"),
      apiFetch("/api/drivers"),
    ]);
    const loads = loadsRes.loads || [];
    const expenses = expRes.expenses || [];
    const settlements = setRes.settlements || [];
    const trucks = trucksRes.trucks || [];
    const drivers = driversRes.drivers || [];

    el.innerHTML = `
      <div class="card">
        <div class="card-header">
          <h3 class="card-title">Har Bir Yuk Bo'yicha Moliyaviy Hisob-Kitob</h3>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Load ID</th>
                <th>Gross</th>
                <th>Driver Pay</th>
                <th>Fuel</th>
                <th>Dispatch</th>
                <th>Broker Fee</th>
                <th>Toll</th>
                <th>Repair</th>
                <th>Sof Foyda</th>
              </tr>
            </thead>
            <tbody>
              ${loads
                .map(
                  (l) => `<tr>
                  <td><strong>${escapeHtml(l.load_code)}</strong><div style="font-size:11px;">${escapeHtml(l.pickup_city)} → ${escapeHtml(l.delivery_city)}</div></td>
                  <td><strong>${fmtMoney(l.gross)}</strong></td>
                  <td>${fmtMoney(l.driver_pay)}</td>
                  <td>${fmtMoney(l.fuel_cost)}</td>
                  <td>${fmtMoney(l.dispatch_fee)}</td>
                  <td>${fmtMoney(l.broker_fee)}</td>
                  <td>${fmtMoney(l.toll_cost)}</td>
                  <td>${fmtMoney(l.repair_cost)}</td>
                  <td style="font-weight:700;color:${l.net_profit >= 0 ? "var(--success)" : "var(--danger)"};">${fmtMoney(l.net_profit)}</td>
                </tr>`
                )
                .join("")}
            </tbody>
          </table>
        </div>
      </div>

      <div class="grid-2">
        <div class="card">
          <div class="card-header">
            <h3 class="card-title">Xarajatlar Jurnali</h3>
            ${canWrite("finance") ? `<button type="button" id="btn-new-exp" class="btn btn-primary btn-sm">+ Xarajat Qo'shish</button>` : ""}
          </div>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Sana</th><th>Turi</th><th>Load / Truck</th><th>Summa</th><th>Izoh</th></tr></thead>
              <tbody>
                ${expenses
                  .map(
                    (e) => `<tr>
                    <td>${escapeHtml(e.expense_date)}</td>
                    <td>${statusBadge(e.category)}</td>
                    <td style="font-size:12px;">${escapeHtml(e.load_code || "-")} / ${escapeHtml(e.unit_number || "-")}</td>
                    <td style="font-weight:700;">${fmtMoney(e.amount)}</td>
                    <td style="font-size:12px;">${escapeHtml(e.description)}</td>
                  </tr>`
                  )
                  .join("") || `<tr><td colspan="5">Xarajatlar kiritilmagan</td></tr>`}
              </tbody>
            </table>
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <h3 class="card-title">Haydovchi To'lovlari (Settlements)</h3>
            ${canWrite("finance") ? `<button type="button" id="btn-new-settle" class="btn btn-primary btn-sm">+ Settlement Yaratish</button>` : ""}
          </div>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Haydovchi</th><th>Davr</th><th>Gross</th><th>Net Payout</th><th>Holat</th><th></th></tr></thead>
              <tbody>
                ${settlements
                  .map(
                    (s) => `<tr>
                    <td><strong>${escapeHtml(s.driver_name)}</strong></td>
                    <td style="font-size:12px;">${escapeHtml(s.period_start)} → ${escapeHtml(s.period_end)}</td>
                    <td>${fmtMoney(s.gross_driver_pay)}</td>
                    <td style="font-weight:700;color:var(--success);">${fmtMoney(s.net_payout)}</td>
                    <td>${statusBadge(s.status)}</td>
                    <td>
                      ${
                        canWrite("finance") && s.status !== "Paid"
                          ? `<button type="button" class="btn btn-success btn-sm settle-pay-btn" data-id="${s.id}">To'landi</button>`
                          : ""
                      }
                    </td>
                  </tr>`
                  )
                  .join("")}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    if ($("btn-new-exp")) {
      $("btn-new-exp").addEventListener("click", () => {
        openModal(
          "Yangi Xarajat Kiritish",
          `
          <form id="exp-form">
            <div class="form-grid">
              <div class="form-group">
                <label>Kategoriya</label>
                <select id="ex-cat">
                  ${["Fuel", "Toll", "Repair", "Broker Fee", "Other"].map((c) => `<option>${c}</option>`).join("")}
                </select>
              </div>
              <div class="form-group"><label>Summa ($)</label><input id="ex-amt" type="number" step="0.01" required></div>
              <div class="form-group">
                <label>Load (ixtiyoriy)</label>
                <select id="ex-load"><option value="">-- Tanlang --</option>${loads.map((l) => `<option value="${l.id}">${escapeHtml(l.load_code)}</option>`).join("")}</select>
              </div>
              <div class="form-group">
                <label>Truck (ixtiyoriy)</label>
                <select id="ex-truck"><option value="">-- Tanlang --</option>${trucks.map((t) => `<option value="${t.id}">${escapeHtml(t.unit_number)}</option>`).join("")}</select>
              </div>
            </div>
            <div class="form-group"><label>Tavsif</label><input id="ex-desc" placeholder="Masalan: Shina almashtirish"></div>
            <button type="submit" class="btn btn-primary btn-block">Saqlash</button>
          </form>
        `
        );
        $("exp-form").addEventListener("submit", async (e) => {
          e.preventDefault();
          try {
            await apiFetch("/api/expenses", {
              method: "POST",
              body: {
                category: $("ex-cat").value,
                amount: Number($("ex-amt").value),
                load_id: $("ex-load").value ? Number($("ex-load").value) : null,
                truck_id: $("ex-truck").value ? Number($("ex-truck").value) : null,
                description: $("ex-desc").value.trim(),
              },
            });
            closeModal();
            showToast("Xarajat qo'shildi va yuk hisobiga kiritildi");
            renderCurrentTab();
          } catch (err) {
            showToast(err.message, true);
          }
        });
      });
    }

    if ($("btn-new-settle")) {
      $("btn-new-settle").addEventListener("click", () => {
        openModal(
          "Haydovchi Settlement Yaratish",
          `
          <form id="settle-form">
            <div class="form-grid">
              <div class="form-group"><label>Haydovchi</label><select id="st-drv">${drivers.map((d) => `<option value="${d.id}">${escapeHtml(d.full_name)}</option>`).join("")}</select></div>
              <div class="form-group"><label>Gross Driver Pay ($)</label><input id="st-gross" type="number" step="0.01" required value="950"></div>
              <div class="form-group"><label>Qo'shimcha / Reimburse ($)</label><input id="st-reimb" type="number" step="0.01" value="0"></div>
              <div class="form-group"><label>Chegirma / Deductions ($)</label><input id="st-ded" type="number" step="0.01" value="0"></div>
              <div class="form-group"><label>Boshlanish sanasi</label><input id="st-start" type="date"></div>
              <div class="form-group"><label>Tugash sanasi</label><input id="st-end" type="date"></div>
            </div>
            <div class="form-group"><label>Izoh</label><input id="st-notes" placeholder="Haftalik hisob-kitob"></div>
            <button type="submit" class="btn btn-primary btn-block">Settlement Yaratish</button>
          </form>
        `
        );
        $("settle-form").addEventListener("submit", async (e) => {
          e.preventDefault();
          try {
            await apiFetch("/api/settlements", {
              method: "POST",
              body: {
                driver_id: Number($("st-drv").value),
                gross_driver_pay: Number($("st-gross").value || 0),
                reimbursements: Number($("st-reimb").value || 0),
                deductions: Number($("st-ded").value || 0),
                period_start: $("st-start").value || undefined,
                period_end: $("st-end").value || undefined,
                notes: $("st-notes").value.trim(),
              },
            });
            closeModal();
            showToast("Settlement yaratildi");
            renderCurrentTab();
          } catch (err) {
            showToast(err.message, true);
          }
        });
      });
    }

    el.querySelectorAll(".settle-pay-btn").forEach((b) =>
      b.addEventListener("click", async () => {
        try {
          await apiFetch(`/api/settlements/${b.dataset.id}/pay`, { method: "POST", body: {} });
          showToast("Settlement to'landi deb belgilandi");
          renderCurrentTab();
        } catch (err) {
          showToast(err.message, true);
        }
      })
    );
  }

  // ---------------- 8. INVOICES ----------------

  async function renderInvoices(el) {
    const [invRes, loadsRes] = await Promise.all([apiFetch("/api/invoices"), apiFetch("/api/loads")]);
    const invoices = invRes.invoices || [];
    const invoicedLoadIds = new Set(invoices.map((i) => i.load_id));
    const readyLoads = (loadsRes.loads || []).filter((l) => !invoicedLoadIds.has(l.id));

    el.innerHTML = `
      <div class="card">
        <div class="card-header">
          <h3 class="card-title">Invoicelar va To'lov Nazorati (${invoices.length})</h3>
          ${
            canWrite("invoices") && readyLoads.length > 0
              ? `<div style="display:flex;gap:8px;align-items:center;">
                  <select id="inv-load-sel" style="width:auto;">
                    ${readyLoads.map((l) => `<option value="${l.id}">${escapeHtml(l.load_code)} (${escapeHtml(l.broker_name || "-")} - ${fmtMoney(l.gross)})</option>`).join("")}
                  </select>
                  <button type="button" id="btn-create-inv" class="btn btn-primary btn-sm">+ Invoice Yaratish</button>
                </div>`
              : ""
          }
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Invoice #</th>
                <th>Load</th>
                <th>Broker</th>
                <th>Summa</th>
                <th>Berilgan / Muddat</th>
                <th>Factoring</th>
                <th>Holat</th>
                <th>Amallar</th>
              </tr>
            </thead>
            <tbody>
              ${invoices
                .map(
                  (i) => `<tr>
                  <td><strong>${escapeHtml(i.invoice_number)}</strong></td>
                  <td>${escapeHtml(i.load_code || "-")}<div style="font-size:11px;color:var(--text-muted);">${escapeHtml(i.pickup_city)} → ${escapeHtml(i.delivery_city)}</div></td>
                  <td>${escapeHtml(i.broker_name || "-")}<div style="font-size:11px;color:var(--text-muted);">${escapeHtml(i.payment_terms || "")}</div></td>
                  <td><strong>${fmtMoney(i.amount)}</strong>${i.paid_amount > 0 ? `<div style="font-size:11px;color:var(--success);">To'landi: ${fmtMoney(i.paid_amount)}</div>` : ""}</td>
                  <td style="font-size:12px;">${escapeHtml(i.issue_date)}<br>Muddat: <strong>${escapeHtml(i.due_date)}</strong></td>
                  <td style="font-size:12px;">${i.sent_to_factoring ? escapeHtml(i.factoring_company) : "-"}</td>
                  <td>${statusBadge(i.status)}</td>
                  <td>
                    <div style="display:flex;gap:5px;flex-wrap:wrap;">
                      <a href="/api/invoices/${i.id}/pdf" target="_blank" class="btn btn-outline btn-sm">PDF</a>
                      ${
                        canWrite("invoices") && i.status !== "Paid"
                          ? `<button type="button" class="btn btn-success btn-sm inv-pay-btn" data-id="${i.id}" data-amt="${i.amount}">To'landi</button>
                             ${!i.sent_to_factoring ? `<button type="button" class="btn btn-warning btn-sm inv-fact-btn" data-id="${i.id}">Factoring</button>` : ""}`
                          : ""
                      }
                    </div>
                  </td>
                </tr>`
                )
                .join("")}
            </tbody>
          </table>
        </div>
      </div>
    `;

    if ($("btn-create-inv")) {
      $("btn-create-inv").addEventListener("click", async () => {
        try {
          const res = await apiFetch("/api/invoices", {
            method: "POST",
            body: { load_id: Number($("inv-load-sel").value) },
          });
          showToast(`Invoice yaratildi: ${res.invoice_number}`);
          renderCurrentTab();
        } catch (err) {
          showToast(err.message, true);
        }
      });
    }

    el.querySelectorAll(".inv-pay-btn").forEach((b) =>
      b.addEventListener("click", async () => {
        try {
          await apiFetch(`/api/invoices/${b.dataset.id}/pay`, {
            method: "POST",
            body: { paid_amount: Number(b.dataset.amt) },
          });
          showToast("To'lov qabul qilindi!");
          renderCurrentTab();
        } catch (err) {
          showToast(err.message, true);
        }
      })
    );

    el.querySelectorAll(".inv-fact-btn").forEach((b) =>
      b.addEventListener("click", async () => {
        const company = prompt("Factoring kompaniyasi nomi:", "Apex Capital Factoring");
        if (!company) return;
        try {
          await apiFetch(`/api/invoices/${b.dataset.id}/factoring`, {
            method: "POST",
            body: { factoring_company: company },
          });
          showToast("Invoice factoring kompaniyasiga yuborildi!");
          renderCurrentTab();
        } catch (err) {
          showToast(err.message, true);
        }
      })
    );
  }

  // ---------------- 9. DOCUMENTS ----------------

  async function renderDocuments(el) {
    const [docsRes, loadsRes, trucksRes, driversRes, brokersRes] = await Promise.all([
      apiFetch("/api/documents"),
      apiFetch("/api/loads"),
      apiFetch("/api/trucks"),
      apiFetch("/api/drivers"),
      apiFetch("/api/brokers").catch(() => ({ brokers: [] })),
    ]);
    const docs = docsRes.documents || [];
    const filtered = state.docFilter ? docs.filter((d) => d.category === state.docFilter) : docs;

    el.innerHTML = `
      <div class="card">
        <div class="card-header">
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button type="button" class="btn btn-sm ${state.docFilter === "" ? "btn-primary" : "btn-outline"} doc-flt" data-cat="">Barchasi</button>
            ${DOC_CATEGORIES.map(
              (c) => `<button type="button" class="btn btn-sm ${state.docFilter === c ? "btn-primary" : "btn-outline"} doc-flt" data-cat="${c}">${c}</button>`
            ).join("")}
          </div>
          ${canWrite("docs") ? `<button type="button" id="btn-upload-doc" class="btn btn-primary btn-sm">+ Hujjat Yuklash</button>` : ""}
        </div>

        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Kategoriya</th>
                <th>Sarlavha</th>
                <th>Fayl</th>
                <th>Bog'langan (Load / Truck / Driver)</th>
                <th>Amal qilish muddati</th>
                <th>Yuklangan sana</th>
                <th>Yuklab olish</th>
              </tr>
            </thead>
            <tbody>
              ${filtered
                .map(
                  (d) => `<tr>
                  <td>${statusBadge(d.category)}</td>
                  <td><strong>${escapeHtml(d.title)}</strong></td>
                  <td style="font-size:12px;">${escapeHtml(d.file_name)}</td>
                  <td style="font-size:12px;">
                    ${d.load_code ? `Load: <strong>${escapeHtml(d.load_code)}</strong> ` : ""}
                    ${d.unit_number ? `Truck: ${escapeHtml(d.unit_number)} ` : ""}
                    ${d.driver_name ? `Driver: ${escapeHtml(d.driver_name)} ` : ""}
                    ${d.broker_name ? `Broker: ${escapeHtml(d.broker_name)}` : ""}
                  </td>
                  <td style="font-size:12px;">${escapeHtml(d.expiry_date || "-")}</td>
                  <td style="font-size:12px;">${fmtDate(d.created_at)}</td>
                  <td><a href="/api/documents/${d.id}/download" target="_blank" class="btn btn-outline btn-sm">Ochish / Yuklash</a></td>
                </tr>`
                )
                .join("") || `<tr><td colspan="7">Hujjatlar topilmadi</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    `;

    el.querySelectorAll(".doc-flt").forEach((b) =>
      b.addEventListener("click", () => {
        state.docFilter = b.dataset.cat;
        renderCurrentTab();
      })
    );

    if ($("btn-upload-doc")) {
      $("btn-upload-doc").addEventListener("click", () => {
        openModal(
          "Yangi Hujjat Yuklash (Rasm, PDF yoki Matn)",
          `
          <form id="doc-upload-form">
            <div class="form-grid">
              <div class="form-group">
                <label>Kategoriya</label>
                <select id="dc-cat">${DOC_CATEGORIES.map((c) => `<option>${c}</option>`).join("")}</select>
              </div>
              <div class="form-group"><label>Sarlavha *</label><input id="dc-title" required placeholder="POD - LD-2026-1003"></div>
              <div class="form-group">
                <label>Load</label>
                <select id="dc-load"><option value="">-- Tanlang --</option>${(loadsRes.loads || []).map((l) => `<option value="${l.id}">${escapeHtml(l.load_code)}</option>`).join("")}</select>
              </div>
              <div class="form-group">
                <label>Truck</label>
                <select id="dc-truck"><option value="">-- Tanlang --</option>${(trucksRes.trucks || []).map((t) => `<option value="${t.id}">${escapeHtml(t.unit_number)}</option>`).join("")}</select>
              </div>
              <div class="form-group">
                <label>Driver</label>
                <select id="dc-driver"><option value="">-- Tanlang --</option>${(driversRes.drivers || []).map((d) => `<option value="${d.id}">${escapeHtml(d.full_name)}</option>`).join("")}</select>
              </div>
              <div class="form-group">
                <label>Broker</label>
                <select id="dc-broker"><option value="">-- Tanlang --</option>${(brokersRes.brokers || []).map((b) => `<option value="${b.id}">${escapeHtml(b.company_name)}</option>`).join("")}</select>
              </div>
              <div class="form-group"><label>Amal qilish muddati</label><input id="dc-exp" type="date"></div>
            </div>
            <div class="form-group">
              <label>Fayl tanlang (Rasm / PDF / Hujjat)</label>
              <input id="dc-file" type="file" accept="image/*,.pdf,.txt,.doc,.docx">
            </div>
            <div class="form-group">
              <label>Yoki matnli izoh (fayl tanlanmasa saqlanadi)</label>
              <textarea id="dc-text" rows="2"></textarea>
            </div>
            <button type="submit" class="btn btn-primary btn-block">Yuklash</button>
          </form>
        `
        );

        $("doc-upload-form").addEventListener("submit", async (e) => {
          e.preventDefault();
          const fileInput = $("dc-file");
          const file = fileInput.files && fileInput.files[0];
          let content_base64 = "";
          let file_name = `${$("dc-cat").value.toLowerCase()}_doc.txt`;
          if (file) {
            file_name = file.name;
            content_base64 = await readFileAsBase64(file);
          }
          try {
            await apiFetch("/api/documents", {
              method: "POST",
              body: {
                category: $("dc-cat").value,
                title: $("dc-title").value.trim(),
                file_name,
                content_base64,
                text_content: $("dc-text").value.trim(),
                load_id: $("dc-load").value ? Number($("dc-load").value) : null,
                truck_id: $("dc-truck").value ? Number($("dc-truck").value) : null,
                driver_id: $("dc-driver").value ? Number($("dc-driver").value) : null,
                broker_id: $("dc-broker").value ? Number($("dc-broker").value) : null,
                expiry_date: $("dc-exp").value || null,
              },
            });
            closeModal();
            showToast("Hujjat muvaffaqiyatli yuklandi");
            renderCurrentTab();
          } catch (err) {
            showToast(err.message, true);
          }
        });
      });
    }
  }

  // ---------------- 10. BROKERS CRM ----------------

  async function renderBrokers(el) {
    const res = await apiFetch("/api/brokers");
    const brokers = res.brokers || [];

    el.innerHTML = `
      <div class="card">
        <div class="card-header">
          <h3 class="card-title">Broker va Mijozlar Bazasi (${brokers.length})</h3>
          ${canWrite("brokers") ? `<button type="button" id="btn-new-broker" class="btn btn-primary btn-sm">+ Yangi Broker</button>` : ""}
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Kompaniya</th>
                <th>MC Raqami</th>
                <th>Kontakt / Telefon / Email</th>
                <th>To'lov Shartlari</th>
                <th>Reyting &amp; Intizom</th>
                <th>Yuklar / Tushum</th>
                <th>Qarzdorlik</th>
              </tr>
            </thead>
            <tbody>
              ${brokers
                .map(
                  (b) => `<tr>
                  <td><strong>${escapeHtml(b.company_name)}</strong><div style="font-size:11px;color:var(--text-muted);">${escapeHtml(b.notes)}</div></td>
                  <td><strong>${escapeHtml(b.mc_number)}</strong></td>
                  <td style="font-size:12px;">${escapeHtml(b.contact_name)}<br>${escapeHtml(b.phone)}<br>${escapeHtml(b.email)}</td>
                  <td>${escapeHtml(b.payment_terms)}<div style="font-size:11px;color:var(--text-muted);">O'rtacha: ${b.avg_days_to_pay} kun</div></td>
                  <td>
                    <strong>★ ${b.rating}</strong>
                    <div>${b.timeliness === "Vaqtida to'laydi" ? statusBadge("Available").replace("Available", "Vaqtida to'laydi") : statusBadge("Overdue").replace("Overdue", "Kechiktiradi")}</div>
                  </td>
                  <td>${b.load_count} ta<div style="font-weight:700;">${fmtMoney(b.total_revenue)}</div></td>
                  <td style="font-weight:700;color:${b.outstanding_debt > 0 ? "var(--danger)" : "var(--success)"};">${fmtMoney(b.outstanding_debt)}</td>
                </tr>`
                )
                .join("")}
            </tbody>
          </table>
        </div>
      </div>
    `;

    if ($("btn-new-broker")) {
      $("btn-new-broker").addEventListener("click", () => {
        openModal(
          "Yangi Broker Qo'shish",
          `
          <form id="broker-form">
            <div class="form-grid">
              <div class="form-group"><label>Kompaniya Nomi *</label><input id="br-name" required></div>
              <div class="form-group"><label>MC Raqami *</label><input id="br-mc" required placeholder="MC-991122"></div>
              <div class="form-group"><label>Kontakt Shaxs</label><input id="br-contact"></div>
              <div class="form-group"><label>Telefon</label><input id="br-phone"></div>
              <div class="form-group"><label>Email</label><input id="br-email"></div>
              <div class="form-group">
                <label>To'lov Shartlari</label>
                <select id="br-terms"><option>Net 15</option><option selected>Net 30</option><option>Net 45</option></select>
              </div>
              <div class="form-group"><label>Reyting (1-5)</label><input id="br-rating" type="number" step="0.1" max="5" min="1" value="4.5"></div>
              <div class="form-group"><label>O'rtacha to'lov (kun)</label><input id="br-days" type="number" value="28"></div>
            </div>
            <div class="form-group"><label>Izoh</label><input id="br-notes"></div>
            <button type="submit" class="btn btn-primary btn-block">Saqlash</button>
          </form>
        `
        );
        $("broker-form").addEventListener("submit", async (e) => {
          e.preventDefault();
          try {
            await apiFetch("/api/brokers", {
              method: "POST",
              body: {
                company_name: $("br-name").value.trim(),
                mc_number: $("br-mc").value.trim(),
                contact_name: $("br-contact").value.trim(),
                phone: $("br-phone").value.trim(),
                email: $("br-email").value.trim(),
                payment_terms: $("br-terms").value,
                rating: Number($("br-rating").value || 4.5),
                avg_days_to_pay: Number($("br-days").value || 30),
                notes: $("br-notes").value.trim(),
              },
            });
            closeModal();
            showToast("Broker qo'shildi");
            renderCurrentTab();
          } catch (err) {
            showToast(err.message, true);
          }
        });
      });
    }
  }

  // ---------------- 11. FUEL ----------------

  async function renderFuel(el) {
    const [fuelRes, trucksRes, loadsRes] = await Promise.all([
      apiFetch("/api/fuel"),
      apiFetch("/api/trucks"),
      apiFetch("/api/loads"),
    ]);
    const logs = fuelRes.fuel_logs || [];
    const comp = fuelRes.price_comparison || [];

    el.innerHTML = `
      <div class="grid-2">
        <div class="card">
          <div class="card-header"><h3 class="card-title">Shtatlar Bo'yicha Fuel Narxini Taqqoslash</h3></div>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Shtat</th><th>Zapravkalar</th><th>O'rtacha $/Gal</th><th>Jami Gallon</th><th>Jami Summa</th></tr></thead>
              <tbody>
                ${comp
                  .map(
                    (c) => `<tr>
                    <td><strong>${escapeHtml(c.state_code)}</strong></td>
                    <td>${c.stops}</td>
                    <td><strong>$${c.avg_price}</strong></td>
                    <td>${c.total_gallons} gal</td>
                    <td>${fmtMoney(c.total_spent)}</td>
                  </tr>`
                  )
                  .join("")}
              </tbody>
            </table>
          </div>
        </div>

        <div class="card">
          <div class="card-header"><h3 class="card-title">Taxminiy Fuel Sarfi Kalkulyatori</h3></div>
          <div class="form-grid">
            <div class="form-group"><label>Masofa (miles)</label><input id="fc-miles" type="number" value="950"></div>
            <div class="form-group"><label>Truck MPG</label><input id="fc-mpg" type="number" step="0.1" value="6.8"></div>
            <div class="form-group"><label>Narx ($/gallon)</label><input id="fc-ppg" type="number" step="0.01" value="3.85"></div>
          </div>
          <div id="fc-result" class="alert-item info"></div>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <h3 class="card-title">Fuel Card Hisobotlari va MPG Nazorati</h3>
          ${canWrite("fuel") ? `<button type="button" id="btn-new-fuel" class="btn btn-primary btn-sm">+ Zapravka Kiritish</button>` : ""}
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Sana</th><th>Truck</th><th>Zapravka &amp; Shtat</th><th>Gallon</th><th>$/Gal</th><th>Jami</th><th>Masofa / MPG</th><th>Fuel Card</th></tr></thead>
            <tbody>
              ${logs
                .map(
                  (f) => `<tr>
                  <td style="font-size:12px;">${fmtDate(f.fueled_at)}</td>
                  <td><strong>${escapeHtml(f.unit_number)}</strong><div style="font-size:11px;">${escapeHtml(f.load_code || "-")}</div></td>
                  <td>${escapeHtml(f.station_name)} (${escapeHtml(f.state_code)})</td>
                  <td>${f.gallons} gal</td>
                  <td>$${f.price_per_gallon}</td>
                  <td style="font-weight:700;">${fmtMoney(f.total_cost)}</td>
                  <td>${f.miles_driven} mi / <strong>${f.mpg} MPG</strong></td>
                  <td style="font-size:12px;">${escapeHtml(f.fuel_card_ref)}</td>
                </tr>`
                )
                .join("")}
            </tbody>
          </table>
        </div>
      </div>
    `;

    const updateCalc = () => {
      const m = Number($("fc-miles").value || 0);
      const mpg = Math.max(1, Number($("fc-mpg").value || 6.8));
      const ppg = Number($("fc-ppg").value || 3.85);
      const gal = m / mpg;
      $("fc-result").innerHTML = `<div>Taxminiy sarf: <strong>${gal.toFixed(1)} gallon</strong> | Taxminiy xarajat: <strong>${fmtMoney(gal * ppg)}</strong></div>`;
    };
    ["fc-miles", "fc-mpg", "fc-ppg"].forEach((id) => $(id).addEventListener("input", updateCalc));
    updateCalc();

    if ($("btn-new-fuel")) {
      $("btn-new-fuel").addEventListener("click", () => {
        openModal(
          "Yangi Fuel / Zapravka Yozuvi",
          `
          <form id="fuel-form">
            <div class="form-grid">
              <div class="form-group"><label>Truck *</label><select id="fl-truck">${(trucksRes.trucks || []).map((t) => `<option value="${t.id}">${escapeHtml(t.unit_number)}</option>`).join("")}</select></div>
              <div class="form-group"><label>Load (ixtiyoriy)</label><select id="fl-load"><option value="">-- Tanlang --</option>${(loadsRes.loads || []).map((l) => `<option value="${l.id}">${escapeHtml(l.load_code)}</option>`).join("")}</select></div>
              <div class="form-group"><label>Zapravka Nomi</label><input id="fl-st" value="Love's Travel Stop" required></div>
              <div class="form-group"><label>Shtat (2 harf)</label><input id="fl-state" maxlength="2" value="TX"></div>
              <div class="form-group"><label>Gallon *</label><input id="fl-gal" type="number" step="0.1" value="110" required></div>
              <div class="form-group"><label>Narx ($/gal) *</label><input id="fl-ppg" type="number" step="0.01" value="3.79" required></div>
              <div class="form-group"><label>Yurilgan Masofa (mi)</label><input id="fl-miles" type="number" value="760"></div>
              <div class="form-group"><label>Fuel Card #</label><input id="fl-card" value="EFS-9010"></div>
            </div>
            <button type="submit" class="btn btn-primary btn-block">Saqlash</button>
          </form>
        `
        );
        $("fuel-form").addEventListener("submit", async (e) => {
          e.preventDefault();
          try {
            const res = await apiFetch("/api/fuel", {
              method: "POST",
              body: {
                truck_id: Number($("fl-truck").value),
                load_id: $("fl-load").value ? Number($("fl-load").value) : null,
                station_name: $("fl-st").value.trim(),
                state_code: $("fl-state").value.trim(),
                gallons: Number($("fl-gal").value),
                price_per_gallon: Number($("fl-ppg").value),
                miles_driven: Number($("fl-miles").value || 0),
                fuel_card_ref: $("fl-card").value.trim(),
              },
            });
            closeModal();
            showToast(`Saqlandi: ${fmtMoney(res.total_cost)} (${res.mpg} MPG)`);
            renderCurrentTab();
          } catch (err) {
            showToast(err.message, true);
          }
        });
      });
    }
  }

  // ---------------- 12. AI MODULES ----------------

  async function renderAi(el) {
    const [trucksRes, loadsRes, brokerAiRes, alertsAiRes] = await Promise.all([
      apiFetch("/api/trucks"),
      apiFetch("/api/loads"),
      apiFetch("/api/ai/brokers"),
      apiFetch("/api/ai/alerts"),
    ]);
    const trucks = trucksRes.trucks || [];
    const loads = loadsRes.loads || [];
    const brokerAi = brokerAiRes.brokers || [];
    const aiAlerts = alertsAiRes.alerts || [];

    el.innerHTML = `
      <div class="card">
        <div class="card-header"><h3 class="card-title">AI Alerts — Zararli va Riskli Yuklar Ogohlantirishi</h3></div>
        ${
          aiAlerts.length === 0
            ? `<div style="color:var(--success);">Barcha faol va mavjud yuklar foydali ko'rinmoqda.</div>`
            : aiAlerts
                .map(
                  (a) => `<div class="alert-item ${escapeHtml(a.severity)}">
                  <div>
                    <strong>${escapeHtml(a.load_code)}</strong> (${escapeHtml(a.route)}) ${statusBadge(a.status)}
                    <ul style="margin:5px 0 0;padding-left:18px;font-size:12.5px;">
                      ${a.reasons.map((r) => `<li>${escapeHtml(r)}</li>`).join("")}
                    </ul>
                  </div>
                </div>`
                )
                .join("")
        }
      </div>

      <div class="grid-2">
        <div class="card">
          <div class="card-header"><h3 class="card-title">AI Profit Calculator (Yuk olishdan oldin)</h3></div>
          <form id="ai-profit-form">
            <div class="form-grid">
              <div class="form-group"><label>Gross Rate ($)</label><input id="aip-rate" type="number" value="2800"></div>
              <div class="form-group"><label>Miles</label><input id="aip-miles" type="number" value="920"></div>
              <div class="form-group"><label>Deadhead Miles</label><input id="aip-dead" type="number" value="40"></div>
              <div class="form-group"><label>Truck MPG</label><input id="aip-mpg" type="number" step="0.1" value="6.8"></div>
              <div class="form-group"><label>Driver %</label><input id="aip-drv" type="number" value="28"></div>
              <div class="form-group"><label>Fuel $/gal</label><input id="aip-fuel" type="number" step="0.01" value="3.85"></div>
            </div>
            <button type="submit" class="btn btn-primary btn-sm">Sof Foydani Hisoblash</button>
          </form>
          <div id="ai-profit-out" style="margin-top:12px;"></div>
        </div>

        <div class="card">
          <div class="card-header"><h3 class="card-title">AI Route Planner (Eng Foydali Yo'nalish)</h3></div>
          <form id="ai-route-form">
            <div class="form-grid">
              <div class="form-group"><label>Boshlanish (Origin)</label><input id="air-orig" value="Chicago, IL"></div>
              <div class="form-group"><label>Manzil (Dest)</label><input id="air-dest" value="Dallas, TX"></div>
              <div class="form-group"><label>Masofa (mi)</label><input id="air-miles" type="number" value="965"></div>
              <div class="form-group"><label>MPG</label><input id="air-mpg" type="number" step="0.1" value="7.0"></div>
            </div>
            <button type="submit" class="btn btn-primary btn-sm">Yo'nalishlarni Taqqoslash</button>
          </form>
          <div id="ai-route-out" style="margin-top:12px;"></div>
        </div>
      </div>

      <div class="grid-2">
        <div class="card">
          <div class="card-header">
            <h3 class="card-title">AI Load Finder (Truck Joylashuviga Mos Yuklar)</h3>
            <div style="display:flex;gap:6px;">
              <select id="ai-finder-truck" style="width:auto;">
                ${trucks.map((t) => `<option value="${t.id}" ${t.status === "Available" ? "selected" : ""}>${escapeHtml(t.unit_number)} (${escapeHtml(t.current_city || "-")})</option>`).join("")}
              </select>
              <button type="button" id="ai-finder-btn" class="btn btn-primary btn-sm">Topish</button>
            </div>
          </div>
          <div id="ai-finder-out"></div>
        </div>

        <div class="card">
          <div class="card-header">
            <h3 class="card-title">AI Dispatcher Assistant (Loadga Mos Truck)</h3>
            <div style="display:flex;gap:6px;">
              <select id="ai-disp-load" style="width:auto;">
                ${loads.map((l) => `<option value="${l.id}" ${l.status === "Available" ? "selected" : ""}>${escapeHtml(l.load_code)} (${escapeHtml(l.pickup_city)})</option>`).join("")}
              </select>
              <button type="button" id="ai-disp-btn" class="btn btn-primary btn-sm">Tavsiya</button>
            </div>
          </div>
          <div id="ai-disp-out"></div>
        </div>
      </div>

      <div class="grid-2">
        <div class="card">
          <div class="card-header"><h3 class="card-title">AI Document Reader (RC / BOL O'qish)</h3></div>
          <textarea id="ai-doc-text" rows="4" placeholder="RC yoki BOL matnini kiriting...">Load ID: LD-2026-3055
Broker: CH Robinson
MC-128117
Pickup: 400 W Randolph St, Chicago, IL
Delivery: 1200 Elm St, Dallas, TX
Rate: $3,150.00
Distance: 960 miles</textarea>
          <div style="display:flex;gap:8px;margin-top:10px;">
            <button type="button" id="ai-doc-btn" class="btn btn-primary btn-sm">Hujjatni Tahlil Qilish</button>
            ${canWrite("loads") ? `<button type="button" id="ai-doc-create" class="btn btn-success btn-sm hidden">Shu Ma'lumotdan Load Yaratish</button>` : ""}
          </div>
          <div id="ai-doc-out" style="margin-top:10px;"></div>
        </div>

        <div class="card">
          <div class="card-header"><h3 class="card-title">AI Broker Analysis (To'lov Ishonchliligi)</h3></div>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Broker</th><th>Reyting</th><th>Shart / Haqiqat</th><th>Holat</th></tr></thead>
              <tbody>
                ${brokerAi
                  .map(
                    (b) => `<tr>
                    <td><strong>${escapeHtml(b.company_name)}</strong><div style="font-size:11px;">${b.total_loads} yuk | ${fmtMoney(b.total_volume)}</div></td>
                    <td>★ ${b.rating}</td>
                    <td style="font-size:12px;">${escapeHtml(b.payment_terms)} / <strong>${b.avg_days_to_pay} kun</strong></td>
                    <td>${statusBadge(b.risk_level)} <div style="font-size:11px;">${escapeHtml(b.reliability_label)}</div></td>
                  </tr>`
                  )
                  .join("")}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    $("ai-profit-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const res = await apiFetch("/api/ai/profit", {
        method: "POST",
        body: {
          rate_gross: Number($("aip-rate").value),
          miles: Number($("aip-miles").value),
          deadhead_miles: Number($("aip-dead").value),
          mpg: Number($("aip-mpg").value),
          driver_pay_pct: Number($("aip-drv").value),
          fuel_price: Number($("aip-fuel").value),
        },
      });
      $("ai-profit-out").innerHTML = `
        <div class="alert-item ${res.risk_level === "high" ? "danger" : res.risk_level === "medium" ? "warning" : "info"}">
          <div>
            <strong>${escapeHtml(res.verdict)}</strong><br>
            Taxminiy sof foyda: <strong>${fmtMoney(res.est_net_profit)}</strong> (${res.margin_pct}%) | RPM: <strong>$${res.effective_rpm}/mi</strong><br>
            <span style="font-size:12px;">Fuel: ${fmtMoney(res.est_fuel_cost)} (${res.est_fuel_gallons} gal) | Driver: ${fmtMoney(res.est_driver_pay)} | Dispatch: ${fmtMoney(res.est_dispatch_fee)} | Toll: ${fmtMoney(res.est_toll_cost)}</span>
          </div>
        </div>
      `;
    });

    $("ai-route-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const res = await apiFetch("/api/ai/route", {
        method: "POST",
        body: {
          pickup_city: $("air-orig").value,
          delivery_city: $("air-dest").value,
          miles: Number($("air-miles").value),
          mpg: Number($("air-mpg").value),
        },
      });
      $("ai-route-out").innerHTML = (res.options || [])
        .map(
          (o) => `<div class="alert-item ${o.recommended ? "info" : ""}">
          <div>
            <strong>${escapeHtml(o.name)}</strong> ${o.recommended ? `<span class="badge badge-available">Tavsiya</span>` : ""}<br>
            <span style="font-size:12.5px;">${o.miles} mi (~${o.est_hours} soat) | Fuel: ${fmtMoney(o.est_fuel_cost)} | Toll: ${fmtMoney(o.est_tolls)} | Jami xarajat: <strong>${fmtMoney(o.total_route_cost)}</strong></span>
          </div>
        </div>`
        )
        .join("");
    });

    const runFinder = async () => {
      const tid = $("ai-finder-truck").value;
      if (!tid) return;
      const res = await apiFetch(`/api/ai/load-finder?truck_id=${tid}`);
      $("ai-finder-out").innerHTML =
        (res.recommendations || []).length === 0
          ? `<div style="color:var(--text-muted);">Hozircha Available yuklar yo'q.</div>`
          : (res.recommendations || [])
              .map(
                (r) => `<div class="alert-item info">
                <div>
                  <strong>${escapeHtml(r.load_code)}</strong> — ${escapeHtml(r.route)} (Ball: <strong>${r.match_score}</strong>)<br>
                  <span style="font-size:12px;">Deadhead: ${r.deadhead_miles} mi | Gross: ${fmtMoney(r.rate_gross)} | Taxminiy Sof Foyda: <strong>${fmtMoney(r.est_net_profit)}</strong> (${r.margin_pct}%)</span>
                </div>
              </div>`
              )
              .join("");
    };
    $("ai-finder-btn").addEventListener("click", runFinder);
    if (trucks.length) runFinder();

    const runDispAi = async () => {
      const lid = $("ai-disp-load").value;
      if (!lid) return;
      const res = await apiFetch(`/api/ai/dispatcher-assistant?load_id=${lid}`);
      $("ai-disp-out").innerHTML = (res.matches || [])
        .slice(0, 4)
        .map(
          (m) => `<div class="alert-item ${m.truck_status === "Available" ? "info" : "warning"}">
          <div>
            <strong>${escapeHtml(m.unit_number)}</strong> — ${escapeHtml(m.driver_name)} (Ball: <strong>${m.match_score}</strong>)<br>
            <span style="font-size:12px;">${escapeHtml(m.reason)}</span>
          </div>
        </div>`
        )
        .join("");
    };
    $("ai-disp-btn").addEventListener("click", runDispAi);
    if (loads.length) runDispAi();

    let lastParsedDoc = null;
    $("ai-doc-btn").addEventListener("click", async () => {
      const res = await apiFetch("/api/ai/document-reader", {
        method: "POST",
        body: { text: $("ai-doc-text").value },
      });
      lastParsedDoc = res;
      $("ai-doc-out").innerHTML = `
        <div class="alert-item info">
          <div style="font-size:12.5px;">
            <strong>Load ID:</strong> ${escapeHtml(res.load_code || "-")} | <strong>Broker:</strong> ${escapeHtml(res.broker_name || "-")} (${escapeHtml(res.mc_number || "-")})<br>
            <strong>Pickup:</strong> ${escapeHtml(res.pickup_address || "-")}<br>
            <strong>Delivery:</strong> ${escapeHtml(res.delivery_address || "-")}<br>
            <strong>Rate:</strong> ${fmtMoney(res.rate_gross)} | <strong>Miles:</strong> ${res.miles}
          </div>
        </div>
      `;
      if ($("ai-doc-create")) $("ai-doc-create").classList.remove("hidden");
    });
    if ($("ai-doc-create")) {
      $("ai-doc-create").addEventListener("click", () => openCreateLoadModal(lastParsedDoc || {}));
    }
  }

  // ---------------- 13. NOTIFICATIONS ----------------

  async function renderNotifications(el) {
    const res = await apiFetch("/api/notifications");
    const list = res.notifications || [];
    state.alertsCount = list.filter((n) => n.is_dynamic || !n.is_read).length;
    renderNav();

    el.innerHTML = `
      <div class="card">
        <div class="card-header">
          <h3 class="card-title">Avtomatik Ogohlantirishlar va Xabarlar (${list.length})</h3>
        </div>
        ${
          list.length === 0
            ? `<div style="color:var(--text-muted);">Hozircha bildirishnoma yo'q.</div>`
            : list
                .map(
                  (n) => `<div class="alert-item ${escapeHtml(n.severity || "info")}">
                  <div>
                    <div style="font-weight:700;">${escapeHtml(n.title)} ${n.is_dynamic ? `<span class="badge badge-info">Jonli Nazorat</span>` : n.is_read ? `<span class="badge badge-low">O'qilgan</span>` : `<span class="badge badge-pending">Yangi</span>`}</div>
                    <div style="font-size:13px;margin-top:3px;">${escapeHtml(n.message)}</div>
                  </div>
                  ${
                    !n.is_dynamic && !n.is_read
                      ? `<button type="button" class="btn btn-outline btn-sm notif-read-btn" data-id="${n.id}">O'qildi</button>`
                      : ""
                  }
                </div>`
                )
                .join("")
        }
      </div>
    `;

    el.querySelectorAll(".notif-read-btn").forEach((b) =>
      b.addEventListener("click", async () => {
        await apiFetch(`/api/notifications/${b.dataset.id}/read`, { method: "POST", body: {} });
        renderCurrentTab();
      })
    );
  }

  // ---------------- 14. USERS & RBAC ----------------

  async function renderUsers(el) {
    const [usersRes, driversRes, brokersRes] = await Promise.all([
      apiFetch("/api/users"),
      apiFetch("/api/drivers"),
      apiFetch("/api/brokers"),
    ]);
    const users = usersRes.users || [];

    el.innerHTML = `
      <div class="card">
        <div class="card-header">
          <h3 class="card-title">Xodimlar va Rollar Ruxsatlari (${users.length})</h3>
          ${canWrite("users") ? `<button type="button" id="btn-new-user" class="btn btn-primary btn-sm">+ Yangi Xodim</button>` : ""}
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Username</th><th>To'liq Ism</th><th>Lavozim (Role)</th><th>Telefon / Email</th><th>Holat</th><th>Amal</th></tr></thead>
            <tbody>
              ${users
                .map(
                  (u) => `<tr>
                  <td><strong>${escapeHtml(u.username)}</strong></td>
                  <td>${escapeHtml(u.full_name)}</td>
                  <td>${statusBadge(u.role)}</td>
                  <td style="font-size:12px;">${escapeHtml(u.phone || "-")}<br>${escapeHtml(u.email || "-")}</td>
                  <td>${u.is_active ? statusBadge("Available").replace("Available", "Faol") : statusBadge("Maintenance").replace("Maintenance", "Bloklangan")}</td>
                  <td>
                    <button type="button" class="btn btn-outline btn-sm toggle-user-btn" data-id="${u.id}" data-active="${u.is_active}">
                      ${u.is_active ? "Bloklash" : "Faollashtirish"}
                    </button>
                  </td>
                </tr>`
                )
                .join("")}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="card-header"><h3 class="card-title">Lavozimlar Ruxsat Matritsasi</h3></div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Lavozim</th><th>Ruxsatlar</th></tr></thead>
            <tbody>
              <tr><td><strong>Owner</strong></td><td>Barcha ma'lumotlar, moliya, invoice, foydalanuvchilar va AI</td></tr>
              <tr><td><strong>Admin</strong></td><td>Tizim boshqaruvi, transport, haydovchilar, yuklar va foydalanuvchilar</td></tr>
              <tr><td><strong>Dispatcher</strong></td><td>Yuklar boshqaruvi, truck/driver biriktirish, GPS, chat va AI</td></tr>
              <tr><td><strong>Accountant</strong></td><td>Moliya, xarajatlar, driver settlement, invoice va factoring</td></tr>
              <tr><td><strong>Driver</strong></td><td>Faqat o'z yuklari, status o'zgartirish, GPS, chat va BOL/POD yuklash</td></tr>
              <tr><td><strong>Broker</strong></td><td>Faqat o'z yuklari, invoicelari va yuk hujjatlari</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    `;

    el.querySelectorAll(".toggle-user-btn").forEach((b) =>
      b.addEventListener("click", async () => {
        const nextActive = b.dataset.active === "1" ? 0 : 1;
        await apiFetch(`/api/users/${b.dataset.id}`, { method: "PATCH", body: { is_active: nextActive } });
        showToast("Foydalanuvchi holati o'zgartirildi");
        renderCurrentTab();
      })
    );

    if ($("btn-new-user")) {
      $("btn-new-user").addEventListener("click", () => {
        openModal(
          "Yangi Xodim / Foydalanuvchi Qo'shish",
          `
          <form id="user-form">
            <div class="form-grid">
              <div class="form-group"><label>Username *</label><input id="us-name" required></div>
              <div class="form-group"><label>Parol *</label><input id="us-pass" type="password" value="123456" required></div>
              <div class="form-group"><label>To'liq Ism *</label><input id="us-full" required></div>
              <div class="form-group">
                <label>Lavozim (Role)</label>
                <select id="us-role">
                  ${["Owner", "Admin", "Dispatcher", "Accountant", "Driver", "Broker"].map((r) => `<option>${r}</option>`).join("")}
                </select>
              </div>
              <div class="form-group"><label>Telefon</label><input id="us-phone"></div>
              <div class="form-group"><label>Email</label><input id="us-email"></div>
              <div class="form-group">
                <label>Bog'langan Driver (agar Driver bo'lsa)</label>
                <select id="us-drv"><option value="">-- Yo'q --</option>${(driversRes.drivers || []).map((d) => `<option value="${d.id}">${escapeHtml(d.full_name)}</option>`).join("")}</select>
              </div>
              <div class="form-group">
                <label>Bog'langan Broker (agar Broker bo'lsa)</label>
                <select id="us-brk"><option value="">-- Yo'q --</option>${(brokersRes.brokers || []).map((b) => `<option value="${b.id}">${escapeHtml(b.company_name)}</option>`).join("")}</select>
              </div>
            </div>
            <button type="submit" class="btn btn-primary btn-block">Foydalanuvchi Yaratish</button>
          </form>
        `
        );
        $("user-form").addEventListener("submit", async (e) => {
          e.preventDefault();
          try {
            await apiFetch("/api/users", {
              method: "POST",
              body: {
                username: $("us-name").value.trim(),
                password: $("us-pass").value,
                full_name: $("us-full").value.trim(),
                role: $("us-role").value,
                phone: $("us-phone").value.trim(),
                email: $("us-email").value.trim(),
                driver_id: $("us-drv").value ? Number($("us-drv").value) : null,
                broker_id: $("us-brk").value ? Number($("us-brk").value) : null,
              },
            });
            closeModal();
            showToast("Yangi foydalanuvchi yaratildi");
            renderCurrentTab();
          } catch (err) {
            showToast(err.message, true);
          }
        });
      });
    }
  }

  document.addEventListener("DOMContentLoaded", init);
})();
