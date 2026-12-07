# 1. Umumiy Tavsif va Birinchi Versiya (MVP) Qamrovi

## 1.1. Loyiha maqsadi

Tizim yuk tashish (trucking) kompaniyasining barcha asosiy biznes jarayonlarini yagona platformada birlashtirish uchun mo'ljallangan:

- Transport parkini (truck va trailer) va haydovchilarni hisobga olish;
- Yuklarni (loads) qabul qilishdan tortib yetkazib berish va to'lov olishgacha boshqarish;
- Dispetcherlar ishini yagona oynada soddalashtirish;
- Har bir yuk va transport bo'yicha aniq moliyaviy foyda/zararni hisoblash;
- Hujjatlarni (RC, BOL, POD, Invoice, W-9, Insurance va h.k.) markazlashtirish;
- Brokerlar bazasi, yonilg'i xarajatlari va qarzdorliklarni nazorat qilish;
- Haydovchilar uchun qulay mobil ilova va rahbariyat uchun tezkor analitik dashboard taqdim etish;
- Keyingi bosqichlarda AI yordamchilar orqali daromadni oshirish va xatolarni kamaytirish.

---

## 1.2. Birinchi versiya (MVP) funksiyalari

[spec.md](../spec.md) bo'yicha birinchi versiyada (v1.0) quyidagi asosiy funksiyalar ishga tushirilishi shart:

1. **Login va xodimlar rollari** — Tizimga kirish va rolga asoslangan ruxsatlar (`Owner`, `Admin`, `Dispatcher`, `Accountant`, `Driver`, `Broker`).
2. **Truck va driver bazasi** — Barcha truck/trailer va haydovchilar ro'yxati, holati va biriktirilishi.
3. **Load boshqaruvi** — Yuklarni yaratish, tahrirlash, broker va manzillarni kiritish.
4. **Dispatcher paneli** — Yuklarni truck/driverga biriktirish va umumiy nazorat oynasi.
5. **Load statuslari** — `Available` → `Booked` → `Picked Up` → `In Transit` → `Delivered` → `Paid` jarayoni.
6. **Xarajat va foyda hisoblash** — Har bir load bo'yicha Gross, xarajatlar va Net Profit hisobi.
7. **RC / BOL / POD hujjatlari** — Asosiy yuk hujjatlarini yuklash va saqlash.
8. **Invoice va to'lov nazorati** — Invoice yaratish (PDF), to'lov holatini belgilash va qarzlar nazorati.
9. **Dashboard va statistika** — Rahbar kirganda asosiy ko'rsatkichlarni birinchi oynada ko'rish.
10. **Driver mobil interfeysi** — Haydovchi yukni ko'rishi, qabul qilishi, status o'zgartirishi va BOL/POD rasmini yuborishi.

---

## 1.3. Bosqichma-bosqich rivojlanish rejasi (Roadmap)

```mermaid
flowchart LR
    V1["1-bosqich: MVP (v1.0)"] --> V2["2-bosqich: Tracking, CRM & Avtomatlashtirish"]
    V2 --> V3["3-bosqich: AI & Kengaytirilgan Analitika"]

    subgraph V1_Details["v1.0 Qamrovi"]
        A1["Auth & RBAC"]
        A2["Truck & Driver Bazasi"]
        A3["Load Management & Statuslar"]
        A4["Dispatcher Paneli"]
        A5["Xarajat va Net Profit"]
        A6["RC / BOL / POD + Invoice PDF"]
        A7["Dashboard + Driver Mobile MVP"]
    end

    subgraph V2_Details["v2.0 Kengaytirish"]
        B1["Real-time GPS & Xarita"]
        B2["Broker CRM & Reyting"]
        B3["Fuel Card & MPG Tahlili"]
        B4["Avtomatik Bildirishnomalar"]
        B5["Factoring & HOS Nazorati"]
        B6["Driver Chat & To'liq Hujjatlar"]
    end

    subgraph V3_Details["v3.0 AI Platforma"]
        C1["AI Document Reader (RC/BOL)"]
        C2["AI Profit Calculator & Alerts"]
        C3["AI Load Finder & Route Planner"]
        C4["AI Broker & Dispatcher Assistant"]
    end
```

### Bosqichlar taqsimoti

| Bosqich | Asosiy modullar | Maqsad |
|---|---|---|
| **1-bosqich (MVP)** | Login/RBAC, Truck/Driver, Load boshqaruvi, Dispatcher paneli, Statuslar, Foyda hisobi, RC/BOL/POD, Invoice, Dashboard, Driver mobil interfeysi | Kompaniyaning kundalik operatsiyalarini raqamlashtirish |
| **2-bosqich** | Real-time GPS & Xarita, ETA, HOS nazorati, To'liq Broker CRM, Fuel card & MPG, Avtomatik bildirishnomalar, Factoring integratsiyasi, Driver-Dispatcher chat, To'liq hujjatlar (W-9, Insurance, Contract) | Jarayonlarni avtomatlashtirish va nazoratni kuchaytirish |
| **3-bosqich (AI)** | AI Load Finder, AI Profit Calculator, AI Route Planner, AI Broker Analysis, AI Document Reader, AI Dispatcher Assistant, AI Alerts | Qaror qabul qilishni tezlashtirish va sof foydani oshirish |
