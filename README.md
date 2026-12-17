# Konferans Bildiri Gönderim ve Hakem Değerlendirme Sistemi

**Öğrenci:** Baran Sural – 2230656058 · **Ders:** BMB315

Yazarların konferanslara bildiri (PDF) gönderebildiği, yöneticinin hakem atadığı, hakemlerin puanlı değerlendirme yaptığı ve nihai kararın verildiği web tabanlı bir yönetim sistemidir.

## İçindekiler
1. [Amaç](#amaç)
2. [Kullanılan Teknolojiler](#kullanılan-teknolojiler)
3. [Kurulum](#kurulum)
4. [Çalıştırma](#çalıştırma)
5. [Örnek Hesaplar](#örnek-hesaplar)
6. [Roller ve Süreç](#roller-ve-süreç)
7. [API Listesi](#api-listesi)
8. [Veritabanı İlişkileri](#veritabanı-ilişkileri)
9. [Redis Cache-Aside](#redis-cache-aside)
10. [Güvenlik](#güvenlik)
11. [Testler](#testler)
12. [Ekran Görüntüleri](#ekran-görüntüleri)
13. [Yapay Zekâ Kullanım Beyanı](#yapay-zekâ-kullanım-beyanı)

## Amaç
Bir konferansın bildiri sürecini tek yerden yönetmek: bildiri gönderme, hakem atama, puanlı değerlendirme, düzeltme isteme ve kabul/ret kararı. Üç rol vardır: **Admin**, **Yazar**, **Hakem**; her rolün yetkileri ve arayüzü farklıdır.

## Kullanılan Teknolojiler
| Katman | Teknoloji |
|---|---|
| Frontend | Saf HTML5, CSS3, JavaScript (ES modülleri; framework yok), responsive |
| Backend | Node.js, Express (REST API) |
| Veritabanı | MySQL 8 (8 tablo, yabancı anahtarlar, `mysql2`) |
| Cache | Redis (Cache-Aside, `ioredis`) |
| Güvenlik | bcrypt, JWT, helmet, CORS, express-rate-limit, multer |
| Yapılandırma | dotenv |
| Test | Jest + Supertest |

## Kurulum

### Gereksinimler
Node.js 18+, MySQL 8, Redis (Windows'ta **Memurai** kullanılabilir), Git.

### 1) Projeyi indirme ve bağımlılıklar
```bash
git clone https://github.com/baransural/conference-system.git
cd conference-system
npm install
```

### 2) MySQL
MySQL'i kurup çalıştırın, sonra şemayı yükleyin (veritabanını ve 8 tabloyu oluşturur):
```bash
mysql -u root -p < database/schema.sql
```
(Alternatif: MySQL Workbench'te `database/schema.sql` dosyasını açıp çalıştırın.) Dosyanın başındaki `SET NAMES utf8mb4;` satırı, Türkçe karakterlerin hangi istemciyle yüklenirse yüklensin bozulmamasını sağlar.

### 3) Redis
- **Windows:** Memurai (Redis uyumlu) kurun; servis otomatik başlar. Kontrol: `memurai-cli ping` → `PONG`
- **Linux/macOS:** `redis-server` (kontrol: `redis-cli ping` → `PONG`)

Redis çalışmazsa uygulama **çökmez**, doğrudan MySQL'e düşer (bkz. [Redis Cache-Aside](#redis-cache-aside)).

### 4) Ortam değişkenleri
```bash
cp .env.example .env        # Windows PowerShell: Copy-Item .env.example .env
```
`.env` içinde `DB_PASSWORD` ve `JWT_SECRET` değerlerini doldurun. `JWT_SECRET` için:
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```
> `.env` dosyası `.gitignore` içindedir; **asla** Git'e eklenmez.

### 5) Örnek verileri yükleme
```bash
npm run db:seed
```

## Çalıştırma
```bash
npm start          # veya geliştirme için: npm run dev
```
Tarayıcıdan: **http://localhost:3000** · Sağlık kontrolü: http://localhost:3000/api/health

## Örnek Hesaplar
| Rol | E-posta | Şifre |
|---|---|---|
| Admin | admin@konferans.local | Admin1234 |
| Yazar | yazar@konferans.local | Yazar1234 |
| Hakem | hakem@konferans.local | Hakem1234 |
| Hakem 2 | hakem2@konferans.local | Hakem1234 |

> Bunlar yalnızca yerel geliştirme için örnek hesaplardır; gerçek bir ortamda değiştirin.

## Roller ve Süreç
| Rol | Yapabildikleri |
|---|---|
| **Yazar** | Kayıt olur, bildiri ekler/düzenler (yalnızca *Taslak* ve *Düzeltme İstendi* durumunda), PDF yükler, kendi bildirilerini ve (karar sonrası) anonim hakem görüşlerini görür |
| **Hakem** | Yalnızca kendisine atanmış bildirileri görür, 5 kriterde puan (1-10), yorum, öneri ve karar (Kabul/Düzeltme/Ret) verir |
| **Admin** | Kullanıcı ve konferans yönetimi, hakem atama, tüm bildirileri görme, nihai durumu belirleme |

**Bildiri durumları:** Taslak → Gönderildi → Hakem Bekliyor → Değerlendiriliyor → Düzeltme İstendi / Kabul Edildi / Reddedildi.
Hakem atanınca bildiri *Hakem Bekliyor* olur; ilk değerlendirme gelince *Değerlendiriliyor* olur; admin nihai kararı verir. Düzeltme sonrası yeniden gönderim *Gönderildi*'ye döner. Hakem kimliği yazardan gizlenir (kör hakemlik).

**Ekranlar (11):** Giriş, Kayıt, Dashboard, Bildiri Listesi, Bildiri Detayı, Bildiri Gönderme, Bildiri Düzenleme, Hakem Değerlendirme, Hakem Atama, Kullanıcı Yönetimi, Profil (ek olarak Konferans Yönetimi ve Hakemin atanmış bildiriler/değerlendirmeler sayfaları).

Arama, filtreleme (başlık, yazar, konferans, durum, tarih) ve sayfalama **backend'de** yapılır.

## API Listesi
Tüm uçlar `/api` altındadır. Kimlik doğrulama: `Authorization: Bearer <token>`.

| Yöntem | Uç | Yetki | Açıklama |
|---|---|---|---|
| GET | `/health` | Herkes | Sağlık kontrolü |
| POST | `/auth/register` | Herkes | Yazar olarak kayıt |
| POST | `/auth/login` | Herkes | Giriş, JWT döner |
| GET | `/auth/me` | Giriş yapmış | Oturumdaki kullanıcı |
| GET | `/users` | Admin | Kullanıcı listesi (arama, sayfalama) |
| GET/PUT | `/users/:id` | Admin veya kendisi | Kullanıcı getir/güncelle (rol değişimi yalnız admin) |
| DELETE | `/users/:id` | Admin | Kullanıcı sil |
| GET | `/conferences`, `/conferences/:id` | Giriş yapmış | Konferans listesi/detay |
| POST/PUT/DELETE | `/conferences[/:id]` | Admin | Konferans yönetimi |
| GET | `/papers` | Giriş yapmış | Role göre kapsamlı liste; `search, author, conferenceId, status, dateFrom, dateTo, page, limit` |
| GET | `/papers/:id` | Yetkili kullanıcı | Bildiri detayı |
| GET | `/papers/:id/file` | Yetkili kullanıcı | PDF indirme |
| POST | `/papers` | Yazar | Bildiri oluştur (multipart, PDF) |
| PUT | `/papers/:id` | Yazar (sahibi) | Düzenle / yeniden gönder |
| PUT | `/papers/:id/status` | Admin | Nihai durum |
| DELETE | `/papers/:id` | Yazar (sahibi) / Admin | Sil |
| GET | `/assignments` | Admin, Hakem | Atamalar (hakem yalnız kendisininkini görür) |
| POST | `/assignments` | Admin | Hakem ata |
| DELETE | `/assignments/:id` | Admin | Atamayı kaldır |
| GET | `/reviews`, `/reviews/:id` | Admin, Hakem | Değerlendirmeler |
| POST/PUT | `/reviews[/:id]` | Hakem | Değerlendirme oluştur/güncelle |
| GET | `/dashboard/stats` | Giriş yapmış | Role göre istatistikler (cache'li) |
| GET | `/cache/stats` | Admin | Redis hit/miss/invalidation sayaçları |

## Veritabanı İlişkileri
```
users 1───1 authors          (users.id → authors.user_id)
users 1───1 reviewers        (users.id → reviewers.user_id)
conferences 1───N papers
authors 1───N papers         (gönderen/oluşturan)
papers N───M authors         (paper_authors ara tablosu: ortak yazarlar)
papers N───M reviewers       (review_assignments: UNIQUE(paper_id, reviewer_id))
review_assignments 1───1 reviews   (UNIQUE(assignment_id); puanlar CHECK 1-10)
```
8 tablo: `users, authors, reviewers, conferences, papers, paper_authors, review_assignments, reviews`. Tüm ilişkiler yabancı anahtarla tanımlıdır (`ON DELETE` kuralları `database/schema.sql` içindedir).

## Redis Cache-Aside
**Mantık:** İstek geldiğinde önce Redis'e bakılır.
1. **HIT:** Veri Redis'te varsa doğrudan döner, MySQL'e gidilmez.
2. **MISS:** Yoksa MySQL'den okunur, sonuç TTL ile Redis'e yazılır ve döner.
3. **Invalidation:** Yazma işlemlerinde (bildiri, konferans, atama, değerlendirme, kullanıcı) ilgili anahtarlar silinir; böylece eski veri gösterilmez.
4. **Fallback:** Redis kapalıysa istek `BYPASS` olarak doğrudan MySQL'den karşılanır; sistem çalışmaya devam eder.

**Önbelleğe alınanlar** (TTL: `CACHE_TTL_SECONDS`, varsayılan 60 sn):
- `papers:list:<rol>:<kullanıcı>:<filtre-özeti>` – bildiri listeleri
- `conferences:list:*` – konferans listeleri
- `dashboard:stats:<rol>:<kullanıcı>` – dashboard istatistikleri

**Gözlemleme:** Sunucu konsolunda `[CACHE] HIT / MISS / BYPASS / INVALIDATE` yazılır, yanıtlarda `X-Cache` başlığı bulunur, admin `GET /api/cache/stats` ile sayaçları görür (dashboard'da da kart olarak gösterilir).

**Gösterim:**
```powershell
# iki kez arka arkaya çağırın: ilki MISS, ikincisi HIT
(Invoke-WebRequest -UseBasicParsing http://localhost:3000/api/conferences -Headers @{Authorization="Bearer $token"}).Headers["X-Cache"]
```
Redis servisini durdurunca başlık `BYPASS` olur ve uygulama çalışmaya devam eder.

## Güvenlik
- **Şifreler:** bcrypt ile hashlenir, düz metin saklanmaz.
- **Kimlik doğrulama:** JWT; her istekte kullanıcı ve güncel rolü veritabanından doğrulanır.
- **Yetkilendirme:** rol middleware'i (403) + kayıt düzeyinde sahiplik/atama kontrolleri (yazar yalnız kendi bildirisini, hakem yalnız atanmış bildiriyi görür).
- **SQL Injection:** tüm sorgular parametrelidir (`pool.execute`); sayfalama değerleri doğrulanmış tamsayıdır.
- **XSS:** sunucu girdileri HTML etiketlerinden arındırır; arayüz yalnız `textContent` ile yazar (`innerHTML` yok); helmet CSP `script-src 'self'`.
- **Dosya yükleme:** yalnız PDF (uzantı + MIME + `%PDF-` imzası), boyut sınırı, tek alan, rastgele dosya adı, hata durumunda silme.
- **Sunucu tarafı doğrulama:** tüm girdiler backend'de doğrulanır.
- **Rate limit:** başarısız girişler ve kayıtlar sınırlandırılır.
- **Diğer:** helmet, CORS beyaz liste, hata yanıtlarında iç ayrıntı yok, `.env` Git dışı, üretim bağımlılıklarında bilinen açık yok (`npm audit --omit=dev`).

## Testler
Testler **ayrı bir veritabanında** (`<DB_NAME>_test`, ya da `.env` içinde `DB_NAME_TEST`) çalışır; gerçek verinize dokunmaz. Redis çalışıyor olmalıdır (çalışmıyorsa cache testleri uyarıyla atlanır).
```bash
npm test
```
`pretest` adımı test veritabanını otomatik oluşturur. Kapsam (44 test): kimlik doğrulama ve yetkilendirme, bildiri CRUD ve yükleme güvenliği, arama/filtre/sayfalama, SQL injection denemesi, atama–değerlendirme akışı, kör hakemlik, **cache HIT/MISS/invalidation/TTL/Redis kapalıyken BYPASS**.

## Ekran Görüntüleri
**Admin dashboard (Redis cache kartı ile)**
![Admin dashboard](docs/screenshots/06-admin-dashboard.png)

**Bildiri listesi (arama ve filtre)**
![Bildiri listesi](docs/screenshots/05-bildiri-listesi.png)

**Bildiri detayı**
![Bildiri detayı](docs/screenshots/04-bildiri-detay.png)

**Hakem değerlendirme formu**
![Hakem değerlendirme](docs/screenshots/09-hakem-degerlendirme.png)

**Mobil görünüm**
![Mobil dashboard](docs/screenshots/10-mobil-dashboard.png)

## Yapay Zekâ Kullanım Beyanı
Bu projenin geliştirilmesinde yapay zekâ asistanı (Anthropic Claude) kod yazımı, mimari önerisi, test yazımı ve dokümantasyon konusunda yardımcı olarak kullanılmıştır. Üretilen kod tarafımdan yerel ortamımda (MySQL + Redis/Memurai) kurulup çalıştırılarak test edilmiş, her aşama ayrı commit olarak Git geçmişine eklenmiştir. Commit geçmişi ve tarihleri gerçektir, değiştirilmemiştir.
