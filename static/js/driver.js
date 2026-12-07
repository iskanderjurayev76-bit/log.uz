/* Driver Mobile App for Iskandar TMS */
(function () {
  "use strict";

  const CITIES = [
    { name: "Des Moines, IA", lat: 41.5868, lng: -93.6250 },
    { name: "Chicago, IL", lat: 41.8781, lng: -87.6298 },
    { name: "Denver, CO", lat: 39.7392, lng: -104.9903 },
    { name: "Indianapolis, IN", lat: 39.7684, lng: -86.1581 },
    { name: "Minneapolis, MN", lat: 44.9778, lng: -93.2650 },
    { name: "Dallas, TX", lat: 32.7767, lng: -96.7970 },
    { name: "Atlanta, GA", lat: 33.7490, lng: -84.3880 },
  ];

  const state = {
    user: null,
    tab: "loads",
    loads: [],
    driver: null,
    truck: null,
  };

  const $ = (id) => document.getElementById(id);

  async function init() {
    $("drv-login-form").addEventListener("submit", onLogin);
    document.querySelectorAll(".drv-demo").forEach((b) =>
      b.addEventListener("click", () => {
        $("drv-username").value = b.dataset.user;
        $("drv-password").value = "123456";
        onLogin(new Event("submit"));
      })
    );
    $("drv-logout").addEventListener("click", () => {
      clearAuth();
      state.user = null;
      showLogin();
    });
    document.querySelectorAll(".bnav-btn").forEach((b) =>
      b.addEventListener("click", () => {
        state.tab = b.dataset.tab;
        document.querySelectorAll(".bnav-btn").forEach((x) => x.classList.toggle("active", x === b));
        renderTab();
      })
    );

    if (getToken()) {
      try {
        const me = await apiFetch("/api/me");
        if (me.user && me.user.role === "Driver") {
          state.user = me.user;
          enterApp();
          return;
        }
      } catch {
        clearAuth();
      }
    }
    showLogin();
  }

  async function onLogin(e) {
    e.preventDefault();
    const err = $("drv-login-err");
    err.classList.add("hidden");
    try {
      const res = await apiFetch("/api/login", {
        method: "POST",
        body: {
          username: $("drv-username").value.trim(),
          password: $("drv-password").value,
        },
      });
      if (res.user.role !== "Driver") {
        throw new Error("Bu ilova faqat Driver roli uchun. Iltimos driver1, driver2 yoki driver3 bilan kiring.");
      }
      saveAuth(res.token, res.user);
      state.user = res.user;
      enterApp();
    } catch (ex) {
      err.textContent = ex.message;
      err.classList.remove("hidden");
    }
  }

  function showLogin() {
    $("drv-login-view").classList.remove("hidden");
    $("drv-app-view").classList.add("hidden");
  }

  async function enterApp() {
    $("drv-login-view").classList.add("hidden");
    $("drv-app-view").classList.remove("hidden");
    $("drv-header-name").textContent = state.user.full_name;
    await refreshContext();
    renderTab();
  }

  async function refreshContext() {
    const [drvRes, trkRes, ldRes] = await Promise.all([
      apiFetch("/api/drivers"),
      apiFetch("/api/trucks"),
      apiFetch("/api/loads"),
    ]);
    state.driver = (drvRes.drivers || [])[0] || null;
    state.truck = (trkRes.trucks || [])[0] || null;
    state.loads = ldRes.loads || [];
    $("drv-header-truck").textContent = state.truck
      ? `${state.truck.unit_number} (${state.truck.trailer_number || "-"}) • ${state.driver?.hos_hours_remaining ?? "-"} soat HOS`
      : "Truck biriktirilmagan";
  }

  async function renderTab() {
    const main = $("drv-main");
    main.innerHTML = `<div class="card">Yuklanmoqda...</div>`;
    try {
      await refreshContext();
      if (state.tab === "loads") await renderLoads(main);
      else if (state.tab === "gps") await renderGps(main);
      else if (state.tab === "chat") await renderChat(main);
      else if (state.tab === "expenses") await renderExpensesDocs(main);
    } catch (err) {
      main.innerHTML = `<div class="alert-item danger">${escapeHtml(err.message)}</div>`;
    }
  }

  // ---------------- TAB 1: LOADS ----------------

  async function renderLoads(el) {
    const notifRes = await apiFetch("/api/notifications").catch(() => ({ notifications: [] }));
    const notifs = (notifRes.notifications || []).slice(0, 2);

    const notifHtml = notifs
      .map(
        (n) => `<div class="alert-item ${escapeHtml(n.severity || "info")}" style="margin-bottom:10px;">
        <div style="font-size:12.5px;"><strong>${escapeHtml(n.title)}</strong><div>${escapeHtml(n.message)}</div></div>
      </div>`
      )
      .join("");

    if (state.loads.length === 0) {
      el.innerHTML = `${notifHtml}<div class="card">Hozircha sizga biriktirilgan yuklar yo'q.</div>`;
      return;
    }

    el.innerHTML =
      notifHtml +
      state.loads
        .map((l) => {
          const nextMap = {
            Booked: { status: "Picked Up", label: "Pickup Bajarildi (Picked Up)" },
            "Picked Up": { status: "In Transit", label: "Yo'lga Chiqdim (In Transit)" },
            "In Transit": { status: "Delivered", label: "Yetkazildi (Delivered)" },
          };
          const nextStep = nextMap[l.status];

          return `
            <div class="load-card">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
                <strong style="font-size:15px;">${escapeHtml(l.load_code)}</strong>
                ${statusBadge(l.status)}
              </div>

              <div style="font-size:13px;margin-bottom:8px;">
                <div><strong>Pickup:</strong> ${escapeHtml(l.pickup_address)}</div>
                <div style="font-size:11.5px;color:var(--text-muted);margin-bottom:5px;">Vaqt: ${fmtDate(l.pickup_time)}</div>
                <div><strong>Delivery:</strong> ${escapeHtml(l.delivery_address)}</div>
                <div style="font-size:11.5px;color:var(--text-muted);">Vaqt: ${fmtDate(l.delivery_time)}</div>
              </div>

              <div style="display:flex;gap:12px;font-size:12.5px;background:var(--surface-alt);padding:8px 10px;border-radius:8px;margin-bottom:8px;">
                <span>Masofa: <strong>${l.miles} mi</strong></span>
                <span>Sizning haqingiz: <strong style="color:var(--success);">${fmtMoney(l.driver_pay)}</strong></span>
                <span>ETA: <strong>${l.eta_to_delivery_hours ?? "-"} s</strong></span>
              </div>

              ${l.notes ? `<div style="font-size:12px;color:var(--text-muted);margin-bottom:8px;white-space:pre-wrap;">${escapeHtml(l.notes)}</div>` : ""}

              <div style="font-size:12px;margin-bottom:6px;">
                Hujjatlar: ${(l.doc_categories || []).map((c) => `<span class="badge badge-info">${escapeHtml(c)}</span>`).join(" ") || "Yo'q"}
              </div>

              <div class="action-row">
                ${
                  !l.accepted_by_driver && l.status === "Booked"
                    ? `<button type="button" class="btn btn-success btn-sm drv-accept-btn" data-id="${l.id}">Yukni Qabul Qilish (Accept)</button>`
                    : ""
                }
                ${
                  nextStep
                    ? `<button type="button" class="btn btn-primary btn-sm drv-status-btn" data-id="${l.id}" data-status="${nextStep.status}">${nextStep.label}</button>`
                    : ""
                }
                <button type="button" class="btn btn-outline btn-sm drv-upload-doc-btn" data-id="${l.id}" data-code="${escapeHtml(l.load_code)}">BOL / POD Rasm Yuborish</button>
                <button type="button" class="btn btn-outline btn-sm drv-note-btn" data-id="${l.id}">Izoh Yozish</button>
              </div>
            </div>
          `;
        })
        .join("");

    el.querySelectorAll(".drv-accept-btn").forEach((b) =>
      b.addEventListener("click", async () => {
        try {
          await apiFetch(`/api/loads/${b.dataset.id}/status`, {
            method: "POST",
            body: { accept: true },
          });
          showToast("Yuk qabul qilindi!");
          renderTab();
        } catch (err) {
          showToast(err.message, true);
        }
      })
    );

    el.querySelectorAll(".drv-status-btn").forEach((b) =>
      b.addEventListener("click", async () => {
        try {
          await apiFetch(`/api/loads/${b.dataset.id}/status`, {
            method: "POST",
            body: { status: b.dataset.status, accept: true },
          });
          showToast(`Status yangilandi: ${b.dataset.status}`);
          renderTab();
        } catch (err) {
          showToast(err.message, true);
        }
      })
    );

    el.querySelectorAll(".drv-note-btn").forEach((b) =>
      b.addEventListener("click", async () => {
        const note = prompt("Load bo'yicha izoh yozing (kutish vaqti, muammo va h.k.):");
        if (!note || !note.trim()) return;
        try {
          await apiFetch(`/api/loads/${b.dataset.id}/status`, {
            method: "POST",
            body: { notes: note.trim() },
          });
          showToast("Izoh saqlandi");
          renderTab();
        } catch (err) {
          showToast(err.message, true);
        }
      })
    );

    el.querySelectorAll(".drv-upload-doc-btn").forEach((b) =>
      b.addEventListener("click", () => openQuickDocUpload(Number(b.dataset.id), b.dataset.code))
    );
  }

  function openQuickDocUpload(loadId, loadCode) {
    const main = $("drv-main");
    main.innerHTML = `
      <div class="card">
        <div class="card-header">
          <h3 class="card-title">BOL / POD Yuklash: ${escapeHtml(loadCode)}</h3>
          <button type="button" id="qdoc-back" class="btn btn-outline btn-sm">Orqaga</button>
        </div>
        <form id="qdoc-form">
          <div class="form-group">
            <label>Hujjat Turi</label>
            <select id="qdoc-cat">
              <option value="BOL">BOL (Bill of Lading)</option>
              <option value="POD" selected>POD (Proof of Delivery)</option>
              <option value="RC">RC (Rate Confirmation)</option>
            </select>
          </div>
          <div class="form-group">
            <label>Kamera bilan suratga oling yoki PDF tanlang</label>
            <input id="qdoc-file" type="file" accept="image/*,.pdf" capture="environment">
          </div>
          <div class="form-group">
            <label>Izoh / Imzo nomi (agar rasm bo'lmasa)</label>
            <input id="qdoc-text" placeholder="Masalan: Ombor menejeri imzoladi">
          </div>
          <button type="submit" class="btn btn-primary btn-block">Yuborish</button>
        </form>
      </div>
    `;
    $("qdoc-back").addEventListener("click", renderTab);
    $("qdoc-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const cat = $("qdoc-cat").value;
      const file = $("qdoc-file").files[0];
      let content_base64 = "";
      let file_name = `${cat.toLowerCase()}_${loadCode}.txt`;
      if (file) {
        file_name = file.name;
        content_base64 = await readFileAsBase64(file);
      }
      try {
        await apiFetch("/api/documents", {
          method: "POST",
          body: {
            category: cat,
            title: `${cat} - ${loadCode}`,
            file_name,
            content_base64,
            text_content: $("qdoc-text").value.trim() || `${cat} yuklandi (${loadCode})`,
            load_id: loadId,
            truck_id: state.truck ? state.truck.id : null,
          },
        });
        showToast(`${cat} hujjati muvaffaqiyatli yuborildi!`);
        renderTab();
      } catch (err) {
        showToast(err.message, true);
      }
    });
  }

  // ---------------- TAB 2: GPS & HOS ----------------

  async function renderGps(el) {
    const d = state.driver || {};
    el.innerHTML = `
      <div class="card">
        <div class="card-header"><h3 class="card-title">GPS Joylashuv va HOS Holatini Yuborish</h3></div>
        <div class="alert-item info" style="margin-bottom:14px;">
          <div style="font-size:13px;">
            Hozirgi joylashuv: <strong>${escapeHtml(d.current_city || "-")}</strong><br>
            Oxirgi yangilanish: ${fmtDate(d.last_gps_at)}<br>
            HOS: <strong>${escapeHtml(d.hos_status || "-")}</strong> (${d.hos_hours_remaining ?? "-"} soat qolgan)
          </div>
        </div>

        <button type="button" id="drv-geo-btn" class="btn btn-outline btn-block" style="margin-bottom:12px;">
          Telefon GPS Koordinatasini Olish
        </button>

        <form id="drv-gps-form">
          <div class="form-group">
            <label>Tezkor Shahar Tanlash</label>
            <select id="drv-city-sel">
              <option value="">-- Shahar tanlang --</option>
              ${CITIES.map((c) => `<option value="${c.lat}|${c.lng}|${c.name}">${escapeHtml(c.name)}</option>`).join("")}
            </select>
          </div>
          <div class="form-grid">
            <div class="form-group"><label>Shahar nomi</label><input id="drv-city" value="${escapeHtml(d.current_city || "Chicago, IL")}"></div>
            <div class="form-group"><label>Latitude</label><input id="drv-lat" type="number" step="0.0001" value="${d.current_lat || 41.8781}"></div>
            <div class="form-group"><label>Longitude</label><input id="drv-lng" type="number" step="0.0001" value="${d.current_lng || -87.6298}"></div>
            <div class="form-group">
              <label>HOS Holati</label>
              <select id="drv-hos-st">
                ${["Driving", "On Duty", "Sleeper Berth", "Off Duty"].map((s) => `<option ${d.hos_status === s ? "selected" : ""}>${s}</option>`).join("")}
              </select>
            </div>
            <div class="form-group"><label>Qolgan HOS (soat)</label><input id="drv-hos-hr" type="number" step="0.5" min="0" max="14" value="${d.hos_hours_remaining ?? 8}"></div>
          </div>
          <button type="submit" class="btn btn-primary btn-block">GPS va HOS Yuborish</button>
        </form>
      </div>
    `;

    $("drv-city-sel").addEventListener("change", (e) => {
      if (!e.target.value) return;
      const [lat, lng, city] = e.target.value.split("|");
      $("drv-lat").value = lat;
      $("drv-lng").value = lng;
      $("drv-city").value = city;
    });

    $("drv-geo-btn").addEventListener("click", () => {
      if (!navigator.geolocation) {
        showToast("Brauzer GPS ni qo'llab-quvvatlamaydi", true);
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          $("drv-lat").value = pos.coords.latitude.toFixed(4);
          $("drv-lng").value = pos.coords.longitude.toFixed(4);
          showToast("Koordinatalar olindi!");
        },
        () => showToast("GPS ruxsati berilmadi, qo'lda tanlang", true)
      );
    });

    $("drv-gps-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      try {
        await apiFetch("/api/gps/update", {
          method: "POST",
          body: {
            lat: Number($("drv-lat").value),
            lng: Number($("drv-lng").value),
            city: $("drv-city").value.trim(),
            hos_status: $("drv-hos-st").value,
            hos_hours_remaining: Number($("drv-hos-hr").value),
          },
        });
        showToast("GPS joylashuv va HOS yangilandi!");
        renderTab();
      } catch (err) {
        showToast(err.message, true);
      }
    });
  }

  // ---------------- TAB 3: CHAT ----------------

  async function renderChat(el) {
    const res = await apiFetch("/api/chat");
    const msgs = res.messages || [];

    el.innerHTML = `
      <div class="card">
        <div class="card-header"><h3 class="card-title">Dispetcher Bilan Chat</h3></div>
        <div id="drv-chat-box" class="chat-box" style="height:340px;">
          ${
            msgs.length === 0
              ? `<div style="color:var(--text-muted);font-size:13px;">Xabarlar yo'q. Dispetcherga yozing.</div>`
              : msgs
                  .map((m) => {
                    const isMe = m.sender_user_id === state.user.id;
                    return `<div class="chat-msg ${isMe ? "me" : "other"}">
                      <div style="font-size:11px;opacity:0.8;margin-bottom:2px;"><strong>${escapeHtml(m.sender_name)}</strong> • ${fmtDate(m.created_at)}</div>
                      <div>${escapeHtml(m.message)}</div>
                    </div>`;
                  })
                  .join("")
          }
        </div>
        <form id="drv-chat-form" style="display:flex;gap:8px;">
          <input id="drv-chat-input" type="text" placeholder="Xabar yozing..." required>
          <button type="submit" class="btn btn-primary">Yuborish</button>
        </form>
      </div>
    `;
    const box = $("drv-chat-box");
    box.scrollTop = box.scrollHeight;

    $("drv-chat-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const text = $("drv-chat-input").value.trim();
      if (!text) return;
      try {
        await apiFetch("/api/chat", {
          method: "POST",
          body: {
            message: text,
            load_id: state.loads[0] ? state.loads[0].id : null,
          },
        });
        renderTab();
      } catch (err) {
        showToast(err.message, true);
      }
    });
  }

  // ---------------- TAB 4: EXPENSES, DOCS & SETTLEMENTS ----------------

  async function renderExpensesDocs(el) {
    const [expRes, docRes, setRes] = await Promise.all([
      apiFetch("/api/expenses"),
      apiFetch("/api/documents"),
      apiFetch("/api/settlements"),
    ]);
    const expenses = expRes.expenses || [];
    const docs = docRes.documents || [];
    const settlements = setRes.settlements || [];

    el.innerHTML = `
      <div class="card">
        <div class="card-header"><h3 class="card-title">Yo'l Xarajatini Kiritish</h3></div>
        <form id="drv-exp-form">
          <div class="form-grid">
            <div class="form-group">
              <label>Yuk (Load)</label>
              <select id="de-load">
                <option value="">-- Umumiy --</option>
                ${state.loads.map((l) => `<option value="${l.id}">${escapeHtml(l.load_code)}</option>`).join("")}
              </select>
            </div>
            <div class="form-group">
              <label>Xarajat Turi</label>
              <select id="de-cat">
                <option value="Fuel">Fuel (Yonilg'i)</option>
                <option value="Toll">Toll (Yo'l to'lovi)</option>
                <option value="Repair">Repair (Ta'mirlash)</option>
                <option value="Other">Boshqa</option>
              </select>
            </div>
            <div class="form-group"><label>Summa ($)</label><input id="de-amt" type="number" step="0.01" required></div>
            <div class="form-group"><label>Izoh</label><input id="de-desc" placeholder="Masalan: I-80 Toll yoki shina yamash"></div>
          </div>
          <button type="submit" class="btn btn-primary btn-block">Xarajatni Saqlash</button>
        </form>
      </div>

      <div class="card">
        <div class="card-header"><h3 class="card-title">Mening Xarajatlarim (${expenses.length})</h3></div>
        ${
          expenses.length === 0
            ? `<div style="color:var(--text-muted);font-size:13px;">Xarajatlar kiritilmagan.</div>`
            : expenses
                .map(
                  (e) => `<div style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--border);font-size:13px;">
                  <div><strong>${escapeHtml(e.category)}</strong> (${escapeHtml(e.load_code || "-")})<div style="font-size:11.5px;color:var(--text-muted);">${escapeHtml(e.description)} • ${escapeHtml(e.expense_date)}</div></div>
                  <strong>${fmtMoney(e.amount)}</strong>
                </div>`
                )
                .join("")
        }
      </div>

      <div class="card">
        <div class="card-header"><h3 class="card-title">Ish Haqi (Settlements)</h3></div>
        ${
          settlements.length === 0
            ? `<div style="color:var(--text-muted);font-size:13px;">Settlementlar yo'q.</div>`
            : settlements
                .map(
                  (s) => `<div style="display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-bottom:1px solid var(--border);font-size:13px;">
                  <div><strong>${escapeHtml(s.period_start)} → ${escapeHtml(s.period_end)}</strong><div style="font-size:11.5px;color:var(--text-muted);">${escapeHtml(s.notes)}</div></div>
                  <div style="text-align:right;"><strong>${fmtMoney(s.net_payout)}</strong><div>${statusBadge(s.status)}</div></div>
                </div>`
                )
                .join("")
        }
      </div>

      <div class="card">
        <div class="card-header"><h3 class="card-title">Mening Hujjatlarim (${docs.length})</h3></div>
        ${
          docs.length === 0
            ? `<div style="color:var(--text-muted);font-size:13px;">Hujjatlar yo'q.</div>`
            : docs
                .map(
                  (d) => `<div style="display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-bottom:1px solid var(--border);font-size:13px;">
                  <div>${statusBadge(d.category)} <strong>${escapeHtml(d.title)}</strong></div>
                  <a href="/api/documents/${d.id}/download" target="_blank" class="btn btn-outline btn-sm">Ko'rish</a>
                </div>`
                )
                .join("")
        }
      </div>
    `;

    $("drv-exp-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      try {
        await apiFetch("/api/expenses", {
          method: "POST",
          body: {
            load_id: $("de-load").value ? Number($("de-load").value) : null,
            truck_id: state.truck ? state.truck.id : null,
            category: $("de-cat").value,
            amount: Number($("de-amt").value),
            description: $("de-desc").value.trim(),
          },
        });
        showToast("Xarajat saqlandi!");
        renderTab();
      } catch (err) {
        showToast(err.message, true);
      }
    });
  }

  document.addEventListener("DOMContentLoaded", init);
})();
