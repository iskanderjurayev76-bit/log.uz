# 2. Xodimlar va Ruxsatlar (RBAC)

Tizimda har bir foydalanuvchi o'z lavozimi va vazifasiga qarab qat'iy belgilangan ruxsatlar doirasida ishlaydi.

## 2.1. Rollar tavsifi

| Lavozim (Rol) | Asosiy ruxsat doirasi (`spec.md` bo'yicha) | Asosiy vazifalari |
|---|---|---|
| **Owner** | Barcha ma'lumotlar | Biznes ko'rsatkichlari, umumiy moliya, foyda/zarar, barcha bo'limlar ustidan to'liq nazorat |
| **Admin** | Tizim boshqaruvi | Foydalanuvchilarni yaratish, rollar/ruxsatlarni sozlash, tizim sozlamalari, truck/driver ma'lumotlarini boshqarish |
| **Dispatcher** | Load boshqaruvi | Yuklarni kiritish, truck va driverga biriktirish, xaritada kuzatish, driverga ma'lumot yuborish, pickup/delivery nazorati |
| **Accountant** | Moliya va invoice | Xarajatlar, driver settlement, broker invoice yaratish (PDF), factoringga yuborish, to'lovlar va qarzlar nazorati |
| **Driver** | Faqat o'z loadlari | O'ziga biriktirilgan yuklarni ko'rish/qabul qilish, status belgilash, BOL/POD yuklash, xarajat kiritish, chat va GPS yuborish |
| **Broker** | Faqat o'z yuklari | O'zi joylashtirgan yoki o'ziga tegishli yuklarning holati, hujjatlari va invoice ma'lumotlarini ko'rish |

---

## 2.2. Modullar bo'yicha ruxsatlar matritsasi

> **Belgilar:**
> - **To'liq** — Ko'rish, yaratish, tahrirlash, o'chirish
> - **Ko'rish / Cheklangan** — Faqat ko'rish yoki o'ziga tegishli qismini boshqarish
> - **Yo'q** — Kirish taqiqlangan

| Modul / Funksiya | Owner | Admin | Dispatcher | Accountant | Driver | Broker |
|---|---|---|---|---|---|---|
| **Dashboard (Biznes ko'rsatkichlari)** | To'liq | Ko'rish | Operatsion qism | Moliyaviy qism | Yo'q | Yo'q |
| **Xodimlar va rollar boshqaruvi** | To'liq | To'liq | Yo'q | Yo'q | Yo'q | Yo'q |
| **Truck & Trailer bazasi** | To'liq | To'liq | Ko'rish / Holat | Ko'rish | Biriktirilgan truck | Yo'q |
| **Driver bazasi** | To'liq | To'liq | Ko'rish / Biriktirish | Settlement qismi | O'z profili | Yo'q |
| **Load Management (Yuklar)** | To'liq | To'liq | To'liq | Ko'rish | Faqat o'z yuklari (status) | Faqat o'z yuklari (ko'rish) |
| **GPS va Real-Time Tracking** | To'liq | Ko'rish | To'liq | Yo'q | GPS yuborish | Faqat o'z yuklari (ixtiyoriy) |
| **Moliyaviy hisob-kitob (Net Profit)** | To'liq | Ko'rish | Cheklangan (Gross/Rate) | To'liq | O'z to'lovi va xarajatlari | Yo'q |
| **Invoice, Payment & Factoring** | To'liq | Ko'rish | Yo'q | To'liq | Yo'q | O'z invoicelari (ko'rish) |
| **Hujjatlar (RC, BOL, POD, W-9 va h.k.)** | To'liq | To'liq | Yuk hujjatlari (RC/BOL/POD) | Moliya/Contract/W-9 | O'z yuklari (BOL/POD) & shaxsiy | O'z yuklari (RC/BOL/POD) |
| **Broker CRM** | To'liq | To'liq | Ko'rish / Yaratish | To'lov shartlari & reyting | Yo'q | O'z profili |
| **Fuel boshqaruvi** | To'liq | To'liq | Ko'rish | To'liq | Chek/xarajat kiritish | Yo'q |
| **Driver bilan Chat** | Ko'rish | Ko'rish | To'liq | Yo'q | Faqat dispetcher bilan | Yo'q |
| **AI Funksiyalar** | To'liq | To'liq | Load/Route/Assistant | Broker/Document | Yo'q | Yo'q |

---

## 2.3. Xavfsizlik va autentifikatsiya talablari

- Har bir foydalanuvchi login/parol (yoki telefon raqami/token — mobil ilova uchun) orqali tizimga kiradi.
- Foydalanuvchi faqat o'z rolida ruxsat etilgan endpoint va ma'lumotlarga kira olishi kerak (ayniqsa `Driver` va `Broker` rollari uchun ma'lumotlar izolyatsiyasi).
- Moliyaviy ma'lumotlar (`Net Profit`, `Driver settlement`, `Dispatch %`, `Broker qarzlari`) faqat `Owner` va `Accountant` (hamda kerakli darajada `Admin`) uchun ochiq bo'ladi.
- Driver mobil ilovada boshqa haydovchilarning yuklari yoki kompaniya sof foydasini ko'ra olmaydi.
