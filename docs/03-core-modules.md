# 3. Asosiy Operatsion Modullar

Ushbu bo'limda transport, yuklar, haydovchilar, dispetcher paneli va GPS kuzatuv modullarining funksional talablari keltirilgan.

---

## 3.1. Transport boshqaruvi (Fleet Management)

Kompaniyadagi barcha **truck** va **trailer**larni yagona reyestrda yuritish moduli.

### Asosiy funksiyalar
- **Ro'yxatdan o'tkazish:** Barcha truck va trailerlarni tizimga kiritish.
- **Asosiy rekvizitlar:** Truck raqami, modeli, biriktirilgan haydovchisi va joriy holati.
- **Bandlik holatini ko'rish:** Qaysi truck **bo'sh (Available/Idle)**, qaysi biri **yukda (On Load / In Transit)** yoki **ta'mirda (Maintenance)** ekanini real vaqtda ko'rish.
- **Texnik holat va servis nazorati:** Truck texnik holati, servis muddati va navbatdagi texnik ko'rik sanasini kuzatish (muddat yaqinlashganda avtomatik ogohlantirish).
- **Truck xarajatlari hisobi:** Har bir truck bo'yicha yonilg'i, ta'mirlash (repair), yo'l to'lovlari (toll) va boshqa xarajatlarni jamlash.

---

## 3.2. Yuklarni boshqarish (Load Management)

Yangi yuklarni tizimga kiritishdan tortib to'lov olingunga qadar to'liq hayotiy siklni boshqarish moduli.

### Yuk ma'lumotlari tarkibi
- **Load ID** — Tizimdagi va/yoki broker tomonidan berilgan noyob yuk raqami.
- **Pickup manzili va vaqti** — Yuk olinadigan joy va belgilangan vaqt oralig'i.
- **Delivery manzili va vaqti** — Yuk yetkaziladigan joy va belgilangan vaqt oralig'i.
- **Broker kompaniyasi va ma'lumotlari** — Broker CRM bilan bog'langan kompaniya, kontakt shaxs, telefon/email.
- **Rate (Narx)** — Yuk uchun kelishilgan umumiy summa (Gross).
- **Miles (Masofa)** — Yuk masofasi (loaded miles) va kerak bo'lsa bo'sh yurilgan masofa (deadhead miles).
- **Yuk hujjatlari** — Rate Confirmation (RC), Bill of Lading (BOL), Proof of Delivery (POD) va boshqalar.

### Yuk holati hayotiy sikli (Load Status Lifecycle)

`spec.md` ga muvofiq yuk quyidagi ketma-ket holatlardan o'tadi:

```mermaid
stateDiagram-v2
    [*] --> Available : Yuk tizimga kiritildi
    Available --> Booked : Truck/Driverga biriktirildi
    Booked --> PickedUp : Yuk pickup nuqtasidan olindi
    PickedUp --> InTransit : Yo'lda (yetkazish jarayonida)
    InTransit --> Delivered : Manzilga yetkazildi (POD yuklandi)
    Delivered --> Paid : Broker/Factoring to'lovi keldi
    Paid --> [*]
```

| Holat | Tavsif | Kim o'zgartiradi |
|---|---|---|
| **Available** | Yangi kiritilgan, hali truck/driverga biriktirilmagan yuk | Dispatcher / Admin |
| **Booked** | Truck va haydovchiga biriktirilgan, qabul qilingan yuk | Dispatcher / Driver |
| **Picked Up** | Haydovchi pickup manzilidan yukni olgan (BOL biriktiriladi) | Driver / Dispatcher |
| **In Transit** | Yuk tashish jarayonida | Driver / Dispatcher (yoki GPS) |
| **Delivered** | Yuk yetkazilgan (POD biriktiriladi) | Driver / Dispatcher |
| **Paid** | Invoice bo'yicha to'lov to'liq kelib tushgan | Accountant / Owner |

---

## 3.3. Driver boshqaruvi

Haydovchilar bazasi, hujjatlari, ish vaqti va ish haqi (settlement) hisob-kitob moduli.

### Asosiy funksiyalar
- **Haydovchi ro'yxati:** Barcha faol va nofaol haydovchilar bazasi.
- **Shaxsiy va litsenziya ma'lumotlari:** Telefon raqami, **CDL** (guvohnoma raqami va amal qilish muddati) va boshqa haydovchi hujjatlari.
- **Truck biriktirish:** Qaysi haydovchi qaysi truckda ishlashini belgilash va tarixini saqlash.
- **Ish vaqti va HOS nazorati:** Haydovchining ish vaqti va **HOS (Hours of Service)** limitlarini kuzatish.
- **To'lov va Settlement hisoblash:** Haydovchiga to'lanadigan haq (foiz, mil yoki belgilangan stavka bo'yicha) hamda chegirma/xarajatlarni hisobga olgan holda settlement shakllantirish.
- **Joylashuvni kuzatish:** Haydovchining joriy joylashuvini (mobil ilova yoki truck GPS orqali) ko'rish.

---

## 3.4. Dispetcher paneli (Dispatcher Panel)

Dispetcherning kundalik ishini bitta qulay oynada bajarishga mo'ljallangan asosiy ishchi panel.

### Asosiy imkoniyatlar
- **Yagona oyna boshqaruvi:** Bir nechta driver va truckni bitta ekranda (jadval va xarita ko'rinishida) boshqarish.
- **Yuk biriktirish:** Mavjud yuklarni bo'sh yoki mos keladigan truck va driverlarga biriktirish.
- **Ma'lumot yuborish:** Yuk tafsilotlarini (manzillar, vaqt, RC, izohlar) to'g'ridan-to'g'ri driverning mobil ilovasiga yuborish.
- **Holat kuzatuvi:** Barcha faol yuklar statusini real vaqtda kuzatish.
- **Bo'sh trucklar uchun yuk topish:** Bo'sh turgan yoki yaqinda bo'shaydigan trucklarga yangi yuk biriktirish (AI Load Finder bilan integratsiya imkoniyati).
- **Vaqt nazorati:** Pickup va delivery vaqtlarini kuzatish, kechikish xavfi tug'ilganda darhol chora ko'rish.

---

## 3.5. GPS va Real-Time Tracking

Transport va yuklar harakatini xarita orqali real vaqt rejimida kuzatish moduli.

### Asosiy funksiyalar
- **Real vaqtdagi joylashuv:** Truckning joriy koordinatalari, tezligi va yo'nalishi.
- **Xarita ko'rinishi:** Dispetcher uchun barcha trucklarni bitta xaritada (holati bo'yicha ranglar bilan: bo'sh, yukda, kechikmoqda) ko'rish.
- **Masofa hisobi:** Joriy nuqtadan Pickup va Delivery manzillarigacha qolgan masofani hisoblash.
- **ETA (Yetib borish taxminiy vaqti):** Qolgan masofa va harakat asosida manzilga yetib borish vaqtini hisoblash va kechikish ehtimolini aniqlash.
