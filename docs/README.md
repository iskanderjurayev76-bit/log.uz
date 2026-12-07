# Transport va Logistika Boshqaruv Tizimi (TMS) — Hujjatlar

Ushbu hujjatlar to'plami [spec.md](../spec.md) asosida ishlab chiqilgan bo'lib, yuk tashish (trucking), dispetcherlik, haydovchilar, moliya, hujjat aylanishi, mobil ilova va AI funksiyalarini qamrab oluvchi tizimning to'liq funksional spetsifikatsiyasini taqdim etadi.

## Hujjatlar mundarijasi

| Fayl | Tavsif |
|---|---|
| [01-overview-and-mvp.md](./01-overview-and-mvp.md) | Tizim maqsadi, umumiy arxitektura ko'rinishi va **1-versiya (MVP)** qamrovi |
| [02-roles-and-permissions.md](./02-roles-and-permissions.md) | Xodimlar rollari va ruxsatlar matritsasi (**RBAC**) |
| [03-core-modules.md](./03-core-modules.md) | Transport, Yuklar (Load Management), Haydovchilar, Dispetcher paneli va GPS Tracking |
| [04-finance-docs-crm.md](./04-finance-docs-crm.md) | Moliyaviy hisob-kitob, Invoice & Payment, Hujjatlar, Broker CRM, Fuel, Dashboard va Bildirishnomalar |
| [05-driver-mobile-and-ai.md](./05-driver-mobile-and-ai.md) | Haydovchi mobil ilovasi va AI yordamchi funksiyalari |
| [06-data-model-and-workflows.md](./06-data-model-and-workflows.md) | Asosiy ma'lumotlar modeli (ER diagramma) va biznes jarayonlari (Workflow) |

## Modullar xaritasi

```mermaid
flowchart TB
    TMS["Transport Boshqaruv Tizimi (TMS)"]
    TMS --> OPS["Operatsion Boshqaruv"]
    TMS --> FIN["Moliya va Hujjatlar"]
    TMS --> APP["Mobil va AI"]
    TMS --> SEC["Xavfsizlik va Analitika"]

    OPS --> Fleet["Transport (Truck & Trailer)"]
    OPS --> Loads["Yuklar (Load Management)"]
    OPS --> Drivers["Haydovchilar (Driver & HOS)"]
    OPS --> Dispatch["Dispetcher Paneli"]
    OPS --> GPS["GPS va Real-Time Tracking"]

    FIN --> Accounting["Moliyaviy Hisob-Kitob"]
    FIN --> Invoice["Invoice, Payment & Factoring"]
    FIN --> Docs["Hujjatlar Boshqaruvi"]
    FIN --> CRM["Broker CRM"]
    FIN --> Fuel["Fuel Boshqaruvi"]

    APP --> Mobile["Driver Mobil Ilovasi"]
    APP --> AI["AI Funksiyalar"]

    SEC --> RBAC["Xodimlar va Ruxsatlar"]
    SEC --> Dash["Dashboard va Statistika"]
    SEC --> Notif["Bildirishnomalar"]
```

## Qisqacha atamalar lug'ati (Glossary)

- **TMS (Transportation Management System)** — Transport va yuk tashish boshqaruv tizimi.
- **Load** — Tashish uchun buyurtma qilingan yuk birligi (Load ID, rate, miles, pickup/delivery bilan).
- **Rate Confirmation (RC)** — Broker va tashuvchi o'rtasida yuk narxi va shartlarini tasdiqlovchi hujjat.
- **BOL (Bill of Lading)** — Yukni jo'natish va qabul qilish shartlarini tasdiqlovchi asosiy yuk xati.
- **POD (Proof of Delivery)** — Yuk manzilga yetkazilganini tasdiqlovchi hujjat.
- **CDL (Commercial Driver's License)** — Tijorat transportini boshqarish uchun haydovchilik guvohnomasi.
- **HOS (Hours of Service)** — Haydovchining qonuniy ish va dam olish vaqti nazorati.
- **MC raqami (Motor Carrier Number)** — Tashuvchi yoki brokerning rasmiy ro'yxatdan o'tgan raqami.
- **ETA (Estimated Time of Arrival)** — Manzilga yetib borishning taxminiy vaqti.
- **MPG (Miles Per Gallon)** — Bir gallon yonilg'iga to'g'ri keladigan masofa (mil hisobida).
- **Factoring** — Brokerdan to'lovni kutmasdan, invoice asosida mablag'ni factoring kompaniyasi orqali oldindan olish amaliyoti.
- **Deadhead / Bo'sh yurilgan mile** — Truckning yuksiz harakatlangan masofasi.
