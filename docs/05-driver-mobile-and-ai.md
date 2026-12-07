# 5. Haydovchi Mobil Ilovasi va AI Funksiyalari

---

## 5.1. Driver uchun alohida mobil dastur

Haydovchilar yo'lda qulay va tezkor ishlashi uchun alohida mobil ilova (yoki mobil interfeys) taqdim etiladi.

### Funksional imkoniyatlar
1. **Yangi loadni ko'rish:** Dispetcher tomonidan biriktirilgan yoki taklif qilingan yukning barcha tafsilotlarini (pickup/delivery manzili, vaqti, masofa, izohlar) ko'rish.
2. **Loadni qabul qilish:** Yukni tasdiqlash (`Accept`) va ishga kirishish.
3. **Pickup / Delivery statusini belgilash:** Yuk holatini (`Booked` → `Picked Up` → `In Transit` → `Delivered`) bir tugma bilan yangilash.
4. **BOL va POD rasmini yuborish:** Telefon kamerasi orqali **BOL** va **POD** hujjatlarini suratga olib yoki **PDF** sifatida bevosita yukga biriktirib yuborish.
5. **Dispetcher bilan chat:** Yuk yuzasidan tezkor xabar almashish.
6. **GPS location yuborish:** Real vaqt rejimida haydovchi/truck joylashuvini tizimga uzatib turish.
7. **Xarajatlarni kiritish:** Yo'lda qilingan xarajatlar (fuel, toll, repair va h.k.) va chek rasmlarini kiritish.
8. **Load bo'yicha izoh yozish:** Yuk olish yoki topshirishdagi muhim holatlar (kutish vaqti, muammolar va h.k.) haqida izoh qoldirish.

---

## 5.2. AI Funksiyalari

Tizimning keyingi rivojlanish bosqichida dispetcher, buxgalter va rahbarlar ishini avtomatlashtirish hamda foydani oshirish uchun quyidagi **7 ta AI moduli** joriy etiladi:

| AI Moduli | Vazifasi | Kutilayotgan natija |
|---|---|---|
| **AI Load Finder** | Truckning joriy joylashuvi va yo'nalishiga mos keladigan eng qulay yuklarni tavsiya qiladi | Bo'sh yurilgan mile (deadhead) kamayadi |
| **AI Profit Calculator** | Yukni olishdan oldin taxminiy sof foydani (fuel, driver, toll, dispatch va h.k. hisobga olib) hisoblab beradi | Zararli yuklarni oldindan rad etish |
| **AI Route Planner** | Masofa, yo'l xarajatlari va yonilg'i narxlariga qarab eng foydali yo'nalishni tanlashga yordam beradi | Vaqt va yonilg'i tejaladi |
| **AI Broker Analysis** | Brokerning oldingi to'lov tarixi, kechikishlar va reytingiga qarab ishonchliligini tahlil qiladi | To'lanmaydigan qarzlar xavfi kamayadi |
| **AI Document Reader** | **RC** va **BOL** hujjatlaridan (rasm/PDF) ma'lumotlarni avtomatik o'qib, tizim maydonlariga kiritadi | Qo'lda kiritish xatolari va vaqt qisqaradi |
| **AI Dispatcher Assistant** | Dispetcherga qaysi truckga qanday load mos kelishini (HOS, joylashuv, foyda bo'yicha) tavsiya qiladi | Dispetcher qarorlari tezlashadi |
| **AI Alerts** | Zararli, kam foydali yoki yuqori riskli (ishonchsiz broker, qisqa muddat, katta deadhead) loadlar haqida ogohlantiradi | Moliyaviy yo'qotishlarning oldi olinadi |

### AI integratsiya oqimi (Kontseptual)

```mermaid
flowchart LR
    RC["RC / BOL Hujjati"] --> DocAI["AI Document Reader"]
    DocAI --> LoadData["Load Ma'lumotlari"]
    LoadData --> ProfitAI["AI Profit Calculator"]
    LoadData --> BrokerAI["AI Broker Analysis"]
    TruckGPS["Truck Joylashuvi & HOS"] --> FinderAI["AI Load Finder & Dispatcher Assistant"]
    ProfitAI --> AlertsAI["AI Alerts"]
    BrokerAI --> AlertsAI
    FinderAI --> RouteAI["AI Route Planner"]
    AlertsAI --> Decision["Dispetcher / Rahbar Qarori"]
    RouteAI --> Decision
```
