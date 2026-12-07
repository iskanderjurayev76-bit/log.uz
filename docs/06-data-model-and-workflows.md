# 6. Ma'lumotlar Modeli va Biznes Jarayonlari

Ushbu hujjat [spec.md](../spec.md) da ko'rsatilgan obyektlar o'rtasidagi mantiqiy bog'liqliklarni hamda asosiy end-to-end ish jarayonlarini aks ettiradi.

---

## 6.1. Asosiy ma'lumotlar modeli (ER Diagramma)

```mermaid
erDiagram
    USER ||--o{ LOAD : manages
    BROKER ||--o{ LOAD : provides
    BROKER ||--o{ INVOICE : billed_via
    TRUCK ||--o{ LOAD : carries
    TRAILER ||--o{ LOAD : attached_to
    DRIVER ||--o{ LOAD : drives
    TRUCK ||--o| DRIVER : assigned_to
    TRUCK ||--o{ FUEL_EXPENSE : consumes
    TRUCK ||--o{ MAINTENANCE : services
    LOAD ||--o{ DOCUMENT : has
    LOAD ||--o{ EXPENSE : incurs
    LOAD ||--o| INVOICE : generates
    INVOICE ||--o{ PAYMENT : receives
    DRIVER ||--o{ SETTLEMENT : paid_by
    DRIVER ||--o{ GPS_LOG : sends

    USER {
        string id
        string name
        string role "Owner | Admin | Dispatcher | Accountant | Driver | Broker"
    }
    TRUCK {
        string id
        string number
        string model
        string status "Available | OnLoad | Maintenance"
        date next_service_date
    }
    TRAILER {
        string id
        string number
        string status
    }
    DRIVER {
        string id
        string name
        string phone
        string cdl_number
        date cdl_expiry
        string hos_status
    }
    BROKER {
        string id
        string company_name
        string mc_number
        string phone
        string email
        string payment_terms "Net 15 | Net 30 | Net 45"
        float rating
    }
    LOAD {
        string load_id
        string pickup_address
        datetime pickup_time
        string delivery_address
        datetime delivery_time
        float rate_gross
        float miles
        string status "Available | Booked | PickedUp | InTransit | Delivered | Paid"
    }
    EXPENSE {
        string id
        string type "Fuel | Toll | Repair | BrokerFee | DispatchFee | DriverPay"
        float amount
    }
    DOCUMENT {
        string id
        string category "RC | BOL | POD | Invoice | CDL | Insurance | W9 | Contract"
        string file_url
        date expiry_date
    }
    INVOICE {
        string id
        float amount
        date due_date
        string status "Unpaid | Factored | Paid | Overdue"
    }
```

---

## 6.2. End-to-End Yuk Tashish va To'lov Jarayoni

Quyidagi ketma-ketlik bitta yukning tizimga kirishidan boshlab brokerdan to'lov olingunigacha bo'lgan to'liq jarayonini ko'rsatadi:

```mermaid
sequenceDiagram
    actor Broker
    actor Dispatcher
    actor Driver
    actor Accountant
    participant System as TMS Tizimi

    Broker->>Dispatcher: Yuk taklifi va Rate Confirmation (RC)
    Dispatcher->>System: Load yaratish (Available) va RC yuklash
    Dispatcher->>System: Truck va Driver biriktirish (Booked)
    System-->>Driver: Mobil ilovada yangi Load ko'rinadi
    Driver->>System: Loadni qabul qilish (Accept)

    Driver->>System: Pickup manzilidan yukni olish (Picked Up) + BOL rasmi
    Driver->>System: Yo'lga chiqish (In Transit) + GPS va xarajatlar
    System-->>Dispatcher: Real-time xarita, ETA va status yangilanishi

    Driver->>System: Manzilga yetkazish (Delivered) + POD rasmi
    System-->>Accountant: Hujjatlar to'liq (RC, BOL, POD) — Invoice tayyor

    Accountant->>System: Invoice yaratish (PDF) va Broker/Factoring ga yuborish
    Broker-->>Accountant: To'lov amalga oshiriladi (Net 15/30/45 yoki Factoring)
    Accountant->>System: To'lovni tasdiqlash (Paid) va Net Profit yakunlash
```

---

## 6.3. Xarajatlar, Foyda va Ogohlantirishlar Bog'liqligi

1. **Xarajatlar yig'ilishi:**
   - Haydovchi mobil ilovadan yo'l xarajatlari (`Toll`, `Fuel`, `Repair`) ni kiritadi.
   - Fuel card hisobotlari va texnik servis xarajatlari truck/loadga bog'lanadi.
   - Dispetcher va haydovchi ulushlari (`Dispatch %`, `Driver Pay`) qo'shiladi.
2. **Sof foyda hisobi:**
   - Tizim har bir load yakunlanganda `Gross - Jami xarajatlar = Net Profit` ni hisoblaydi va Dashboardda truck/driver kesimida ko'rsatadi.
3. **Avtomatik nazorat (Notifications):**
   - Delivery vaqtidan kechikish aniqlansa → Dispetcherga xabar.
   - `Delivered` statusida `POD` yuklanmagan bo'lsa → Hujjat yetishmovchiligi haqida xabar.
   - Invoice muddati (`Net 15/30/45`) yaqinlashsa yoki o'tsa → Buxgalter va Rahbarga xabar.
   - Truck servisi, Insurance yoki CDL muddati tugashiga yaqin → Tegishli xodimlarga ogohlantirish.
