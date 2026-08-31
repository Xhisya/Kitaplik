# Kitaplık · sunucu

Google ile giriş ve kitap eşitlemesi için Node.js + Express + PostgreSQL sunucusu.

Tarayıcı tarafı (kitaplığın kendisi) eskisi gibi statik çalışmayı sürdürür;
bu sunucu **yalnız** kimlik doğrulama ve bulut kopyası içindir. Sunucu kapalıyken
Kitaplık çevrimdışı kipte açılır, kitaplar okunur ve yazılmaya devam eder.

---

## 1. Gereken şeyler

| Ne | Sürüm | Nereden |
|---|---|---|
| Node.js | 18.17 veya üstü | https://nodejs.org |
| PostgreSQL | 13 veya üstü | https://www.postgresql.org/download/ |
| Google hesabı | — | Cloud Console için |

## 2. Google Cloud Console adımları

Bu adımların sonunda elde edeceğin tek şey bir **istemci kimliği (Client ID)**.
Client secret'a gerek yok: tarayıcı Google'dan bir kimlik jetonu alıyor,
sunucu da onu Google'ın açık anahtarlarıyla doğruluyor.

1. https://console.cloud.google.com adresine gir.
2. Üst çubuktaki proje seçicisinden **New project** → ad ver (ör. "Kitaplik") → **Create**.
3. Sol menü → **APIs & Services** → **OAuth consent screen**
   - **User type**: yalnız kendin ve tanıdıkların kullanacaksa *External* seçip
     *Testing* durumunda bırak; kendi Google Workspace'in varsa *Internal*.
   - Uygulama adı: `Kitaplık`, destek e-postası: kendi adresin.
   - **Scopes** ekranında bir şey eklemene gerek yok (yalnız temel profil bilgisi
     kullanılıyor: ad, e-posta, profil fotoğrafı).
   - *Testing* durumundaysan **Test users** listesine giriş yapacak Google
     hesaplarını ekle, yoksa giriş reddedilir.
4. Sol menü → **Credentials** → **Create credentials** → **OAuth client ID**
   - **Application type**: *Web application*
   - **Name**: `Kitaplik web`
   - **Authorized JavaScript origins** — Kitaplık'ın açıldığı adresler:
     ```
     http://localhost:8765
     http://localhost:8420
     ```
     (Üretimde: `https://alanadin.com`)
   - **Authorized redirect URIs** — bu akışta yönlendirme kullanılmıyor,
     boş bırakılabilir. Yine de doldurmak istersen üretim adresini yaz:
     `https://alanadin.com` .
   - **Create** → çıkan **Client ID**'yi kopyala. Yanındaki *Client secret*
     bu akışta kullanılmıyor; kimseyle paylaşma, bir yere de yazma.

> Not: `localhost` üzerinde Google giriş düğmesi çalışır, ancak
> `127.0.0.1` ile `localhost` **ayrı köken** sayılır. Hangisini kullanıyorsan
> onu listeye eklemelisin.

> **Hesap bağlama için ek ayar gerekmiyor.** "Google ile giriş" ve "Google hesabını
> mevcut hesaba bağla" akışları **aynı Client ID**'yi kullanır; ikisi de aynı
> Identity Services düzeneğinden geçer. Yeni bir istemci kimliği oluşturma.
> Yalnız şuna dikkat: Kitaplık hangi adreslerden açılıyorsa **hepsi** *Authorized
> JavaScript origins* listesinde olmalı — bağlama düğmesi de o kökenden çalışır.
> Bu akışta yönlendirme (redirect) kullanılmadığı için *Authorized redirect URIs*
> boş kalabilir; üretim alan adını eklemek istersen `https://alanadin.com` yaz.

## 3. Veritabanı

```bash
# psql ile:
createdb kitaplik
```
İstersen ayrı bir kullanıcı da aç:
```sql
CREATE USER kitaplik WITH PASSWORD 'kendi-parolan';
GRANT ALL PRIVILEGES ON DATABASE kitaplik TO kitaplik;
```
Bağlantı dizesi: `postgres://kitaplik:kendi-parolan@localhost:5432/kitaplik`

## 4. Kurulum

```bash
cd server
npm install
cp .env.example .env        # Windows: copy .env.example .env
```

`.env` içinde doldurulacak dört değer:

| Değişken | Nereden gelir |
|---|---|
| `GOOGLE_CLIENT_ID` | 2. adımda kopyaladığın Client ID |
| `DATABASE_URL` | 3. adımdaki bağlantı dizesi |
| `SESSION_SECRET` | `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"` |
| `ALLOWED_ORIGINS` | Kitaplık'ın açıldığı adres(ler) |

Sonra:

```bash
npm run migrate     # tabloları oluşturur
npm run dev         # sunucuyu açar (http://localhost:8790)
```

Kitaplık'ı her zamanki gibi `sunucu.ps1` ile aç. Tarayıcı, API adresini
`http://localhost:8790` olarak varsayar; başka bir adres kullanacaksan
`index.html` içine `<meta name="kitaplik-api" content="https://api.alanadin.com">`
ekle (ya da tarayıcı konsolunda `KT.api.tabanYaz('...')` çalıştır).

## 5. Uçlar

| Yöntem | Yol | Ne yapar |
|---|---|---|
| GET | `/api/saglik` | Sunucu ve veritabanı ayakta mı |
| GET | `/api/yapilandirma` | Google istemci kimliği gibi açık ayarlar |
| POST | `/api/auth/google` | ID jetonunu doğrular, oturum açar |
| POST | `/api/auth/google/link` | Google hesabını MEVCUT hesaba bağlar (oturum şart) |
| GET | `/api/auth/google/status` | Bağlı mı, hangi e-posta, kaldırılabilir mi |
| POST | `/api/auth/google/unlink` | Bağlantıyı kaldırır (son giriş yöntemiyse reddeder) |
| GET | `/api/kunye/ara` | Kitap künyesi arar (oturum istemez, önbellekli) |
| POST | `/api/auth/cikis` | Oturumu sunucuda siler |
| POST | `/api/auth/cikis-hepsi` | Bütün cihazlardan çıkış |
| GET | `/api/me` | Oturumdaki kullanıcı (yoksa 401) |
| GET | `/api/books` | Kullanıcının kitapları |
| GET | `/api/books/:id` | Tek kitap künyesi |
| GET | `/api/books/:id/icerik` | Sayfa metinleri ve yerleşim |
| POST/PUT | `/api/books[/:id]` | Kitabı yazar/günceller |
| PUT | `/api/books/:id/ilerleme` | Okunan sayfayı günceller |
| DELETE | `/api/books/:id` | Yumuşak siler |
| GET/POST | `/api/books/:id/dosyalar` | Dosya künyeleri / yükleme |
| GET | `/api/files/:id` | Dosyayı indirir |
| GET | `/api/senk/durum` | Silinenler + sunucu saati |

## 6. Üretim notları

- `NODE_ENV=production` yapıldığında oturum çerezi `Secure` olur — yani site
  **HTTPS** üzerinden sunulmalıdır, yoksa tarayıcı çerezi saklamaz.
- Sunucu ters vekil (nginx, Caddy, Cloudflare) arkasındaysa `trust proxy`
  zaten açılır; vekilin `X-Forwarded-Proto` başlığını geçirdiğinden emin ol.
- Frontend ve API aynı alan adından sunuluyorsa `ALLOWED_ORIGINS` tek adres
  olur ve tarayıcı göreli `/api/...` adreslerini kullanır.
- Dosya deposu üretimde S3 uyumlu bir servise alınmalı:
  `STORAGE_DRIVER=s3` + `server/src/services/storage/s3.js` içindeki adımlar.
