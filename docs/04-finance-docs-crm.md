# 4. Moliya, Hujjatlar, Broker CRM, Fuel va Analitika

Ushbu bo'limda moliyaviy hisob-kitoblar, invoice va to'lovlar, hujjat aylanishi, brokerlar bazasi, yonilg'i nazorati, dashboard hamda bildirishnomalar spetsifikatsiyasi jamlangan.

---

## 4.1. Moliyaviy hisob-kitob

Har bir **load** bo'yicha daromad va barcha xarajatlarni hisobga olib, **sof foyda (Net Profit)**ni avtomatik hisoblash moduli.

### Har bir load bo'yicha hisob-kitob tarkibi
- **Load narxi (Gross)** — Yuk tashishdan tushadigan umumiy tushum.
- **Driver to'lovi** — Haydovchiga to'lanadigan haq.
- **Fuel xarajati** — Ushbu yukka sarflangan yonilg'i xarajati.
- **Dispatch foizi** — Dispetcher xizmati ulushi (%).
- **Broker to'lovi** — Broker komissiyasi (agar mavjud bo'lsa).
- **Toll (Yo'l to'lovi)** — Pullik yo'llar va ko'priklar xarajati.
- **Repair xarajatlari** — Yuk davomida yoki truckka tegishli ta'mirlash xarajatlari.
- **Net Profit (Sof foyda)** — Barcha xarajatlar chegirilgandan keyingi yakuniy foyda.

### Sof foyda formulasi

```text
Net Profit = Gross - (Driver Pay + Fuel + Dispatch Fee + Broker Fee + Toll + Repair)
```

---

## 4.2. Invoice va Payment

Yuk yetkazib berilgandan (`Delivered`) so'ng hisob-faktura chiqarish va to'lovlarni nazorat qilish moduli.

### Asosiy funksiyalar
- **Avtomatik invoice yaratish:** Load ma'lumotlari va hujjatlari (RC, BOL, POD) asosida brokerga avtomatik invoice shakllantirish.
- **PDF eksport:** Invoiceni standart **PDF** formatida yuklab olish va yuborish.
- **To'lov holatini belgilash:** To'lov kelgan (`Paid`) yoki kelmagan (`Unpaid` / `Overdue`) holatlarini yuritish.
- **Qarzlar ro'yxati:** Muddati o'tgan yoki hali to'lanmagan brokerlar qarzdorligi reyestri.
- **Factoring kompaniyasiga yuborish:** Tezkor to'lov olish uchun invoice va tegishli hujjatlar paketini (RC, BOL, POD, Invoice) factoring kompaniyasiga jo'natish.
- **To'lov tarixi:** Har bir broker va invoice bo'yicha barcha tushumlar tarixini saqlash.

---

## 4.3. Hujjatlar boshqaruvi (Document Management)

Kompaniyaning barcha operatsion, yuridik va moliyaviy hujjatlarini yagona joyda saqlash tizimi.

### Hujjat turlari
| Turkum | Hujjatlar |
|---|---|
| **Yuk hujjatlari** | Rate Confirmation (**RC**), Bill of Lading (**BOL**), Proof of Delivery (**POD**), **Invoice** |
| **Haydovchi hujjatlari** | CDL, tibbiy ma'lumotnoma va boshqa shaxsiy hujjatlar |
| **Transport hujjatlari** | Truck va trailer ro'yxatdan o'tish/texnik hujjatlari |
| **Kompaniya va shartnomalar** | **Insurance** (sug'urta), **W-9**, **Contract** (shartnomalar) |

### Yuklash va kirish imkoniyatlari
- Barcha hujjatlarni yagona markazlashgan omborda saqlash, qidirish va load/driver/truckka bog'lash.
- **Mobil yuklash:** Telefon kamerasi orqali suratga olib yoki **PDF** formatida tizimga yuklash imkoniyati.
- Muddati cheklangan hujjatlar (Insurance, CDL) bo'yicha amal qilish sanasini nazorat qilish.

---

## 4.4. Broker va mijozlar bazasi (CRM)

Hamkor broker kompaniyalari bilan ishlash va ularning to'lov intizomini baholash moduli.

### Asosiy ma'lumotlar va funksiyalar
- **Broker ro'yxati:** Kompaniya nomi, kontakt shaxs, **telefon** va **email**.
- **MC raqami:** Har bir brokerning rasmiy MC raqami.
- **To'lov shartlari:** `Net 15`, `Net 30`, `Net 45` (va boshqa kelishilgan muddatlar).
- **Broker reytingi:** Hamkorlik sifati va to'lov intizomi asosida baholash.
- **Oldingi loadlar tarixi:** Ushbu broker bilan bajarilgan barcha yuklar va tushumlar tarixi.
- **To'lov intizomi tahlili:** Qaysi broker pulni o'z vaqtida to'laydi, qaysi biri kechiktiradi — shuni aniq ko'rsatish.

---

## 4.5. Fuel boshqaruvi

Transportlarning yonilg'i sarfi va xarajatlarini nazorat qilish moduli.

### Asosiy funksiyalar
- **Truck bo'yicha fuel xarajatlari:** Har bir truck kesimida yonilg'i sarfi va summasi.
- **Gallon va narx:** Quyilgan yonilg'i hajmi (gallon) va bir gallon narxi.
- **MPG hisoblash:** Yurilgan mil va sarflangan gallon asosida `MPG = Miles / Gallons` ko'rsatkichini hisoblash.
- **Fuel card hisoboti:** Fuel card tranzaksiyalari va hisobotlarini yuklash/ko'rish.
- **Taxminiy fuel sarfi:** Marshrut masofasi va truckning o'rtacha MPG ko'rsatkichiga qarab kutilayotgan yonilg'i sarfini hisoblash.
- **Fuel narxini taqqoslash:** Turli hudud/zapravkalardagi yonilg'i narxlarini solishtirish.

---

## 4.6. Dashboard va statistika

> **Muhim talab:** Rahbar (`Owner`) tizimga kirganda barcha asosiy biznes ko'rsatkichlarini **birinchi oynada** ko'rishi kerak.

### Asosiy KPI va ko'rsatkichlar
- **Haftalik va oylik daromad** (Gross va Net Profit dinamikasi).
- **Truck boshiga foyda** — Har bir transport vositasining rentabelligi.
- **Driver boshiga foyda** — Har bir haydovchi kesimidagi daromadlilik.
- **Bo'sh yurilgan mile (Deadhead)** — Yuksiz yurilgan masofa va uning ulushi.
- **Load soni** — Bajarilgan va faol yuklar soni.
- **Qarzdor brokerlar** — To'lovi kechikayotgan yoki muddati yaqinlashgan brokerlar va jami qarz summasi.

---

## 4.7. Bildirishnomalar (Notifications)

Tizim muhim voqealar va xavflar haqida mas'ul xodimlarga **avtomatik xabar** yuborishi kerak:

| Voqea | Kimga yuboriladi (tavsiya) |
|---|---|
| **Delivery kechikayotganda** | Dispatcher, Owner |
| **Hujjat yetishmaganda** (masalan, Delivered lekin POD yo'q) | Dispatcher, Accountant, Driver |
| **Broker to'lovi muddati kelganda** (Net 15/30/45) | Accountant, Owner |
| **Truck servis muddati yaqinlashganda** | Admin, Dispatcher, Owner |
| **Insurance yoki CDL muddati tugashiga yaqin** | Admin, Owner, Driver |
| **Driver load statusini o'zgartirganda** | Dispatcher |
