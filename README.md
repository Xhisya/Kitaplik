# Kitaplık · 3B Kütüphane

PDF'lerini üç boyutlu kitaplara dönüştüren, rafa dizen, sayfa çevirerek okutan ve
kendi kitabını yazdıran bir web sitesi.

---

## Nasıl açılır?

**`Kitaplik-Baslat.bat`** dosyasına çift tıkla. İki pencere açılır:

1. Siyah bir konsol penceresi — yerel sunucu (`sunucu.ps1`). **Açık kalmalı.**
2. Tarayıcı, sunucunun açtığı adreste (`http://localhost:8420/` ya da boştaki ilk port)

Kapatmak için konsol penceresini kapat.

> **Neden sunucu gerekiyor?** PDF okuma motoru (pdf.js) tarayıcıda ES modülü ve
> Web Worker kullanır; bunlar `file://` altında güvenlik nedeniyle engellenir.
> Bu makinede node/python olmadığı için sunucu, Windows'un kendi PowerShell'iyle
> yazıldı. Sunucu yalnızca bu klasörü **okur**, hiçbir şey yazmaz, dışarı bağlanmaz.
>
> Windows zaman zaman rastgele port aralıklarını kendine ayırır; sunucu bu yüzden tek
> bir porta bağlı kalmaz, sırayla 8420 · 8765 · 9130 · 7421 · 8899 · 8181 dener ve ilk
> tutanı kullanıp tarayıcıyı kendisi açar. Belirli bir port istersen:
> `powershell -File sunucu.ps1 8901`

---

## Ne yapabilirsin?

### Kitap Ekle (PDF'ten) — kitap sıfırdan yeniden yazılır

PDF'in sayfaları **görüntü olarak kullanılmaz**. Sistem PDF'i bir işlemden geçirir:
her sayfadaki harfleri konumlarıyla birlikte okur, satırlara ve paragraflara geri
çevirir, sonra boş bir cildin aynı numaralı sayfasına baştan yazar. Okuduğun kitap
taranmış bir görüntü değil, temiz dizilmiş gerçek metindir — seçilebilir, aranabilir,
ekrana göre yeniden dizilir.

Bu sırada metin şu işlemlerden geçer (`js/metin.js`):

- **Satır kurma:** harfler taban çizgisine göre satırlara toplanır, harf aralarındaki
  boşluk kelime aralığından büyükse boşluk konur.
- **Sütun ayrımı:** iki sütunlu sayfalarda ortadaki boş bant bulunur, sütunlar sırayla
  okunur (yoksa metin yatayda karışırdı).
- **Paragraf kurma:** satır aralığının açılması, girinti ve "kısa son satır + cümle
  bitişi + büyük harf" birlikte değerlendirilir.
- **Tireli bölünme:** satır sonunda kalan `duvar-` + `lara` yeniden `duvarlara` olur.
- **Sayfa numarası temizliği:** üst/alt kenarda yalnız sayı olan satırlar atılır —
  yeni kitabın kendi numaralandırması var.

**Sayfa sayısı değişmez.** Kaynak sayfa neyse yeni kitapta da o sayfadadır. Bunun için
kaynak kitabın **sayfa boyutu** hesaba katılır: büyük boy bir kitapta sayfa başına daha
çok harf düşer, o yüzden punto kısılır. Ölçülen örnek: aynı metin 420×595 pt sayfada
11,9 punto, 595×842 pt sayfada 9,5 punto (sayfa başına 1.823 → 2.832 harf).

**Punto neye göre bulunur:** önce sayfa, kaynak PDF'in en/boy oranıyla ekrana
ölçeklenir; sonra metin o sayfaya ne taşacak ne de boş bırakacak biçimde dizilir.
Bunun için **%88'lik dilimdeki sayfa** gizli bir kutuda gerçekten dizilir ve sığdığı en
büyük punto ikili aramayla bulunur. En yoğun sayfa ölçüt alınmıyor: tek bir dizin ya da
tablo sayfası bütün kitabın puntosunu küçültüyordu. Ondan yoğun birkaç sayfa kendi içinde
bir tık küçülür (basılı kitapta dizin de küçük puntoyla dizilir); tabana rağmen sığmayan
aykırı bir sayfa varsa harf kırpmak yerine o sayfa kendi içinde kaydırılabilir olur.
Ölçüm: 40 sayfalık iki kitapta 42 sayfa denetlendi, taşan sayfa yok, ortalama doluluk 1,00.

Yoğun kitaplarda okumayı rahatlatmak için okuma ekranında yakınlaştırma vardır
(`+` / `−` / `0`, Ctrl+tekerlek, yakınken sürükleyerek gezinme). Yakınlaştırma yalnız
`transform` ile yapılır; sayfa düzenine ve sayfa sayısına dokunmaz.

**Yükleme iki aşamalı** ve her ikisinin de kendi ilerleme çubuğu var — uzun kitaplarda
işlem sürebilir:

1. **PDF inceleniyor.** Kitabın yapısı ölçülür (`js/inceleme.js`). Bütün sayfalar
   taranmaz; kitabın uzunluğuna göre **eşit aralıklı en çok 28 sayfa** örneklenir —
   900 sayfalık bir kitapta her sayfanın çizim listesini çıkarmak dakikalar sürer,
   örneklem saniyeler. Her örnek sayfada bakılanlar:
   - metin katmanı var mı (kaç harf),
   - **görsellerin kapladığı alan** — sayfanın %22'sinden çoğunu kaplayan bir görsel
     "büyük" sayılır; köşedeki küçük bir logo eleme sebebi değildir,
   - **çizgi ve kutu yoğunluğu** — tablo ve çerçeve göstergesi; düz metin sayfasında
     bu sayı sıfırdır,
   - **tablo satırı** — aynı taban çizgisinde, sayfa genişliğinin %5,5'inden geniş
     boşluklarla ayrılmış üç ya da daha çok öbek. Normal paragrafta kelimeler bitişik
     akar, bu boşluklar oluşmaz.

2. **Harfler boş kitaba yazılıyor.** Karar "düz metin" çıktıysa bütün sayfalar
   okunup metin yeniden dizilir. Karar "karmaşık" çıktıysa bu adım hiç çalışmaz.

**Karar kuralı:** örneklerin en az **%75'i düz metin sayfası** olmalı ve sayfaların en az
**%55'inde metin katmanı** bulunmalı. Değilse kitap PDF sayfalarından kurulur ve sebebi
ekleme ekranında açıkça yazılır:

| Sebep | Ne demek |
|---|---|
| *Bu PDF taranmış görüntülerden oluşuyor* | Metin katmanı yok |
| *Sayfalarda tablo ve çizim var* | Metne çevirmek düzeni bozardı |
| *Sayfalarda büyük görseller var* | Metne çevirmek görselleri düşürürdü |
| *Kopyalanabilir metin bulunamadı* | Sayfalarda anlamlı metin yok |

Örneklem yanılabilir diye bir emniyet daha var: tam çıkarma bittiğinde sayfaların
%55'inden azında metin çıkmışsa karar orada da görsel yola çevrilir.

Metne çevrilen kitaplarda PDF dosyası **saklanmaz** — kitap artık kendi metninden
okunuyor. Sayfa görüntüsüyle okunan kitaplarda dosya gerekli olduğu için saklanır.
### Ölçüler PDF'ten alınır

- **Kalınlık** sayfa sayısından — 24 sayfalık bir kitap ince, 1200 sayfalık bir kitap tuğla gibi.
- **En/boy oranı** PDF'in **ilk sayfasından** — model kitap tam olarak kapağın oranında kurulur,
  böylece kapak görseli kırpılmadan yüzüne oturur. (A4 bir PDF 0,707 oranında bir cilt verir.)
- **Cilt rengi** kapağın baskın renginden — sırt, arka kapak ve kenarlar kapakla aynı renge boyanır.
  Renk paletinin başına pirinç halkalı bir "kapaktan alınan renk" tuşu gelir; istersen paletten
  başka bir renk seçip bunu ezersin. Açık renkli kapaklarda sırt yazısı kendiliğinden koyulaşır.

Kapak için üç seçenek:

- **PDF'in ilk sayfası** (varsayılan, otomatik çizilir)
- **Görsel yükle** (kendi kapak resmin — rengi ondan alınır)
- **Kitaplık tasarlasın** (palete uygun tipografik kapak)

Ad, yazar ve cilt rengi de burada seçilir; sağdaki önizleme anında güncellenir.

### Kitap Yaz

Boş bir cilt açılır. Kaç sayfayla başlayacağını sen seçersin, sayfaları tek tek
doldurursun. Yazdıkça otomatik kaydedilir (sağ üstteki nokta yeşile döner).
Sayfaya sığmayan metin için **"Taşanı yeni sayfaya aktar"** düğmesi çıkar; metni
kelime ortasından bölmeden sonraki sayfaya taşır.

**Biçim çubuğu** sayfanın hemen üstünde, beş kümeye ayrılmış durur:

| Küme | İçerik |
|---|---|
| Yazı tipi | 16 yazı tipi + kendi fontunu yükle / sil |
| Boy ve stil | − %100 + · **K**alın · *İ*talik |
| Hiza | sola · iki yana · ortaya |
| Renk | *Mürekkep* ve *Kâğıt* açılır palet menüleri |
| Ekle | Resim · Sticker · Metin kutusu (açılır menü) · Tüm sayfalara |

Renk paletleri ve ekleme düğmeleri açılır menülere alındı; etiket yazıları
kaldırıldı — çubuk böylece yarı yarıya kısaldı ve tek satırda kalıyor.

**Boy, kalın ve italik seçime uygulanır.** İmleçle bir parça işaretliyken K/İ
ya da −/+ o parçayı değiştirir; seçim yokken sayfanın geneline işler ve kitabın
kalanına akar. Renk ve yazı tipi de aynı şekilde çalışır.

Biçim **kitap boyunca akar**: bir sayfada değiştirince, kendi biçimi yazılmamış
sonraki sayfalar da onu sürdürür — her sayfada baştan ayarlamak gerekmez. Geriye
dönüp bir sayfayı değiştirirsen yalnız oradan ileriye etki eder. "Tüm sayfalara"
düğmesi biçimi bütün kitaba sabitler.

Çubuk tek satırda kalır ve sığmadığında yatay kayar. Bu yüzden **iki ucunda birer
kaydırma oku** vardır: tek tık bir adım (160 px) gider, basılı tutunca akıcı kayar.
Uca gelen ok kendiliğinden pasifleşir, çubuk hiç taşmıyorsa oklar hiç görünmez.
Çubuğun eni yazı tipi eklendikçe / silindikçe de değiştiği için ölçüsü bir
`ResizeObserver` ile izlenir.

**Resim ekleme.** Çubuktaki *Resim ekle* ile sayfaya görsel koyarsın:

- **Konum** — görseli sürükleyerek istediğin yere taşı. Konum sayfa yüzdesiyle
  tutulur, bu yüzden her ekran boyutunda aynı yere düşer.
- **Boyut** — köşedeki tutamağı sürükle ya da panelin kaydıracını kullan.
- **Solukluk (fade)** — %5 – %100 arası ince ayarlı. Soluk bir görsel sayfanın
  arkasında filigran gibi durur.
- **Metnin önünde / arkasında** — görsel yazının altına ya da üstüne alınır.
- **Siyah eskiz** — fotoğrafın arka planı silinip siyah çizgili bir eskize çevrilir.
  Düğmeye ikinci kez basınca özgün hâline döner; özgün dosya silinmez.

Bunların hepsi okuma ekranında da aynı görünür: kitabı okurken sayfalar kendi yazı
tipiyle, puntosuyla, rengiyle ve görselleriyle gelir — çevrilen yaprakta bile.

**Renkli yazım.** Metnin bir bölümünü imleçle seçip renk düğmelerinden birine (ya da
serbest renk seçicisine) basarsan **yalnız o seçim** boyanır; seçim yokken renk sayfanın
tamamına uygulanır. Renkli parçalar metnin içine gömülmez — karakter aralığı olarak ayrı
tutulur (`[{b, s, renk}]`), böylece taşma aktarımı, kelime sayımı gibi her şey düz metin
üzerinde çalışmayı sürdürür. Yazdıkça aralıklar kayar: eklenen/silinen karakterler
farklanıp aralıklar buna göre ötelenir. Boyalı sayfada görünen metin yazacın arkasındaki
**boyama katmanıdır** (yazacın kendi yazısı saydamlaşır, imleç ve seçim yine yazaca aittir);
ölçüldü: iki kutu birebir aynı yerde, aynı fontta, aynı dolguda.

**Görselin sabitlenmesi.** Eklenen görsel önce düzenleme kipindedir — sürükleyip
yerleştirirsin. Boşluğa tıklayınca (ya da `Esc`) **sabitlenir**: tıklamalar içinden geçer,
altına rahatça yazı yazılır. Yeniden düzenlemek için görselin **üstüne çift tıkla**.

> Düzenleme kipindeki görsel, yazma alanının **üstüne** alınır (`z-index`). Yazaç bütün
> sayfayı kaplayıp görsel katmanının önünde durduğu için tıklamalar hep ona gidiyordu;
> sürükleme bu yüzden çalışmıyordu. Seçim bırakılınca katman geri iner.

#### Siyah eskiz nasıl çıkarılıyor?

`js/gorsel.js` içinde **renk soldurma** (color dodge) yöntemi kullanılır:

```
gri     = görüntünün gri tonu
bulanık = blur(255 - gri)
çizgi   = gri × 255 / (255 - bulanık)
```

Bu işlem düz alanları bembeyaz bırakır, yalnız kenarlarda koyu iz kalır. Ardından
açıklık **saydamlığa** çevrilir: beyaz → tamamen saydam, koyu → siyah. Böylece arka
plan silinir, geriye saydam zeminli siyah bir çizim kalır ve sayfanın kâğıdı
arkasından görünür. Ölçülen örnek: 600×400 bir görselde sonuç %97 saydam, %2 koyu
çizgi, siyah olmayan piksel sayısı sıfır; dosya 210 KB → 15 KB.

### Oku
Kitap iki sayfalık yayılım hâlinde açılır, sayfalar 3B olarak çevrilir.

| İşlem | Yol |
|---|---|
| İleri / geri | Sayfanın sağ veya sol yarısına tıkla · ok tuşları · kenar okları |
| Hızlı gezinme | Alttaki kaydırıcı · `Home` / `End` |
| Tek/çift sayfa | Üstteki kitap simgesi (dar ekranda kendiliğinden tek sayfa olur) |
| Tam ekran | Üstteki genişletme simgesi |
| Çıkış | `Esc` |

Kaldığın sayfa kaydedilir; rafta o kitabın sırtında pirinç bir okuma imi belirir.

### Raf
Kitaplar sırtları dönük durur — gerçek bir rafta olduğu gibi kalınlıkları kadar yer
kaplar. Üzerine gelince kitap raftan çıkar ve kapağını gösterir. Tıklayınca kitap
sahnesine geçersin: orada kitabı **sürükleyerek 360° döndürebilir**, **tıklayarak
kapağını açabilirsin**.

**Kısayollar:** `N` yeni kitap · `/` arama kutusu.

---

## Tasarım

| | |
|---|---|
| Ana renk | Deepsea `#220049` |
| Metin | yumuşak mor-beyaz `#F3ECF7` |
| Vurgu | Strawberry `#ED254E` |
| Ana yazı tipi | Fraunces (serif, değişken) |
| Mikro etiket yazı tipi | Jost |

Yazı tipleri `assets/fonts/` içinde yereldir; site çevrimdışı da aynı görünür.
**Arayüzün ana yazısı artık serif (Fraunces).** Jost yalnız harf aralığı açılmış
küçük BÜYÜK HARF mikro etiketlerde kalır — o boyutta serifin kontrastı kırılıp
okunaksızlaşıyor (`--font-ana` / `--font-etiket`).

Bu palet varsayılandır; Ayarlar'dan beş palet daha ve aydınlık bir tema seçilebilir,
vurgu rengi serbestçe değiştirilebilir. Renk adları değil ROL adları kullanılır
(`--lacivert` = ana zemin, `--krem` = ön plan, `--pirinc` = vurgu); palet değişince
değişken adları durur.

---

## Dosya düzeni

```
Kitaplik/
├─ Kitaplik-Baslat.bat     ← çift tıkla
├─ sunucu.ps1              ← PowerShell statik sunucu (yalnız okur)
├─ index.html
├─ css/
│  ├─ base.css             tasarım değişkenleri, zemin, üst bar, ekran geçişleri
│  ├─ tema.css             altı arayüz paleti + okuma ışığı + ayarlar penceresi
│  ├─ ui.css               düğme, form, kip (modal), bildirim
│  ├─ book3d.css           3B kitap figürü (kapak, sırt, sayfa kesiti, menteşe)
│  ├─ shelf.css            raf ekranı + kitap sahnesi
│  ├─ reader.css           okuma ekranı + sayfa çevirme
│  └─ writer.css           yazma ekranı
├─ js/
│  ├─ ui.js                yardımcılar (kip, bildirim, ölçü, kalınlık eğrisi, renk çözümleme)
│  ├─ ayarlar.js           tema / okuma ışığı / hareket tercihleri (localStorage)
│  ├─ metin.js             PDF metnini satır-paragraf olarak yeniden kurar
│  ├─ gorsel.js            görsel ölçekleme + siyah eskiz dönüşümü
│  ├─ sayfagorsel.js       sayfaya konan görsellerin ortak katmanı
│  ├─ sticker.js           sayfaya konan sticker ve metin kutuları
│  ├─ yazibicim.js         yazma ekranı biçim çubuğu + renk aralıkları
│  ├─ pdfyaz.js            kitabı PDF olarak dışa aktarma (elle PDF kurucu)
│  ├─ ogren.js             seçilen kelimeyi TDK + Vikipedi'de arar (çekim eki çözümü)
│  ├─ inceleme.js          PDF yapısını ölçer: metne mi çevrilsin, sayfa görüntüsü mü
│  ├─ kunye.js             PDF'ten ISBN/künye çıkarır, gerçek baskıyı arar ve tartar
│  ├─ hesap.js             Google girişi, oturum, hesap penceresi, dosya yedeği
│  ├─ api.js               sunucu iletişimi (çerezli fetch, CSRF, 401 ve çevrimdışı)
│  ├─ senk.js              hesap eşitlemesi: gönder, indir, aktar, çevrimdışı kuyruk
│  ├─ store.js             IndexedDB: kitaplar / dosyalar / metinler / görseller / gruplar
│  ├─ pdfyukle.js          pdf.js sarmalayıcı (künye, sayfa çizimi, kapak üretimi)
│  ├─ grup.js              kitap grupları: küme kurma, düzenleme, dağıtma
│  ├─ paylasim.js          kitap paylaşımı: Kitaplık ID, gönder, onayla, engelle
│  ├─ book3d.js            3B kitap kurucusu + döndürme denetimi
│  ├─ shelf.js             raf + kitap sahnesi
│  ├─ ekle.js              "Kitap Ekle" / "Kitap Yaz" sihirbazları
│  ├─ reader.js            okuma mantığı (yayılım, yaprak çevirme, önbellek)
│  ├─ writer.js            yazma mantığı (otomatik kayıt, taşma aktarımı)
│  └─ app.js               yönlendirme (adres çubuğu) ve açılış
├─ vendor/pdfjs/           pdf.js 4.10 (yerel, çevrimdışı çalışır)
├─ assets/fonts/           Fraunces + Jost (woff2, latin + latin-ext)
├─ ornek/                  denemek için örnek PDF'ler (aynı metin, iki sayfa boyunda)
├─ arac/                   geliştirme araçları (sözdizim denetimi, senaryo testleri)
└─ server/                 kimlik doğrulama + eşitleme sunucusu (Node · Express · PostgreSQL)
   ├─ src/config.js        .env okuma ve doğrulama
   ├─ src/app.js           Express katmanları (CORS, CSRF, oturum, yollar)
   ├─ src/index.js         açılış denetimleri ve dinleme
   ├─ src/auth/            Google jetonu doğrulama · oturum yönetimi
   ├─ src/middleware/      hata · kimlik · güvenlik · hız sınırı
   ├─ src/services/        kullanıcılar · kitaplar · paylaşım · dosyalar · depo sürücüleri
   ├─ src/routes/          /api uçları
   └─ src/db/              havuz, göçler, göç çalıştırıcı
```

---

## Teknik notlar

- **Veri nerede?** Her şey tarayıcının **IndexedDB**'sinde durur (`kitaplik` veritabanı, sürüm 2):
  PDF dosyaları, kapak görselleri ve yazdığın metinler. Sunucuya hiçbir şey gitmez.
  Bu yüzden kitaplığın tarayıcıya özeldir — başka bir tarayıcıda açarsan raf boş gelir.
  Tarayıcı verilerini temizlersen kitaplık da silinir.
- **Kalınlık eğrisi:** `10 + sayfa^0.68` piksel, en fazla kapak genişliğinin %62'si
  (`js/ui.js` → `KT.kalinlik`, `js/book3d.js` → tavan). Doğrusal olsaydı ince kitaplar
  görünmez, kalın kitaplar ekrana sığmazdı.
- **Sayfa çevirme:** iki sayfalık yayılım `i` için sol `2i`, sağ `2i+1`. Çevrilen yaprağın
  ön yüzü mevcut sağ sayfa, arka yüzü sonraki sol sayfadır; altta bir sonraki yayılım
  önceden çizilir, böylece yaprak döndükçe yenisi ortaya çıkar.
- **PDF sayfaları** istendikçe çizilir ve önbelleğe alınır; komşu sayfalar arka planda
  hazırlanır. Sekme arka plandayken çizim durur (pdf.js `requestAnimationFrame`
  kullanır), sekmeye dönünce kaldığı yerden sürer.
- **Raf yerleşimi:** kitap sırtı dönük durduğu için 3B kutu (kapak genişliği) negatif
  kenar boşluklarıyla ortalanır; düğmenin yerleşim genişliği cilt kalınlığı kadardır
  (`css/shelf.css` → `.raf-kitap .kitap3d`). Bu olmadan kitaplar arasında kapak
  genişliği kadar boşluk kalırdı.
- **Kapak rengi çıkarımı** (`js/ui.js` → `KT.baskinRenkTuvalden`): piksel ortalaması yerine
  kaba nicemleme (4×4×4 = 64 kova) kullanılır. Beyaz zeminli bir kapak sayfasında ortalama
  her zaman kirli griye kaçar; en dolu kova kapağın gerçekten hangi renk olduğunu verir.

### Akıcılık için yapılanlar

Takılmanın başlıca kaynakları ölçüldü ve kaldırıldı:

| Kaldırılan | Neden |
|---|---|
| Üst çubuktaki `backdrop-filter` | Sabit çubuğun altındaki alan her kaydırma karesinde yeniden bulanıklaştırılıyordu. Yerine tıkız bir geçiş kondu. |
| `mix-blend-mode` katmanları (zemin dokusu, cilt dokusu, sayfa kâğıdı) | Karışım kipi, her boyamada arka planın geri okunmasını zorunlu kılar; kitap başına bir tane vardı. |
| Gölgelerdeki `filter: blur()` | Her kitap için ayrı raster katmanı açıyordu; radyal geçiş zaten yumuşak. |
| `transition: all` | Yerleşim özelliklerini de canlandırıyordu; yalnızca renk/dönüşüm/gölge bırakıldı. |
| Rafta gölgenin `width` geçişi | Her karede yeniden yerleşim tetikliyordu → `transform: scaleX()`. |

Ayrıca: rafta kitap başına 7 yüz yerine **4 yüz** çizilir (arka kapak, alt kenar ve kapak içi
90°–42° arasında hiçbir zaman görünmez — `sade` kipi); görünmeyen ön kenarın ince aralıklı
yinelenen geçişi düz bir tona indirildi; arama/süzgeç sonrası yeniden çizimlerde diziliş
animasyonu koşmaz; diziliş gecikmesi 700 ms'de biter.

**Sayfa çevirme artık beklemez:** eskiden çevirme, çevrilecek sayfanın çizilmesini bekliyordu
(önbellekte yoksa tıklamayla animasyon arasında yarım saniye boşluk oluyordu). Şimdi görünen
yüz ekrandaki sayfadan kopyalanıp animasyon **aynı karede** başlar (ölçülen gecikme 5–10 ms),
öbür yüz dönüş sürerken arka planda dolar. Animasyon sürerken yeni tıklama gelirse mevcut
çevirme anında kapanır, sıra beklemez. Süre 820 → 620 ms'ye indi. Sayfa görselleri artık
data URL yerine **blob URL**; base64 şişmesi yok, ekrandan çıkınca `revokeObjectURL` ile bırakılır.
Komşu sayfalar `requestIdleCallback` ile boşta hazırlanır.

41 kitaplık bir kitaplıkta tam yeniden çizim ölçülen süre: **7–9 ms**.

### Sayfa çevirme

Yaprak tek parça döner (0° → −180°), iki yüzü de ışığa göre kararıp aydınlanır ve
altındaki yayılıma kalkan sayfayı takip eden bir gölge düşer. Üçü de tek bir CSS
zamanlamasına bağlı, yalnız `transform` ve `opacity` kullanıyor — ekran kartında dönüyor,
JavaScript her karede hiçbir şey yapmıyor. Süre 520 ms.

Bir ara kâğıdı gerçekten bükmek için yaprak iki panele bölünüyordu; her çevirmede
sayfanın iki kopyası dizildiği için akıcılığa değmedi, kaldırıldı. Ölçüm: çevirmenin ilk
karesi ortalama **7 ms** (tepe 10,9 ms), yani bir kareden kısa.

Takılmalar için yapılanlar:

- **Çevirmenin ilk karesi hafifletildi.** Görünen yüz ekrandaki sayfadan `cloneNode` ile
  kopyalanıyor (HTML yeniden ayrıştırılmıyor), sayfa dizme işi ise bir sonraki kareye
  erteleniyor — yaprağın arka yüzü dönüşün yarısına kadar zaten görünmüyor.
  Ölçüm: **16,6 ms → 3,2 ms** (tepe 28,7 → 5,7 ms). Bir kareden uzun sürmüyor artık.
- **Bitiş `animationend` ile.** Zamanlayıcı bazen bir kare kayıp eski içeriği gösteriyordu.
  Alttaki sayfalar ile yaprağın gizlenmesi aynı görevde yapılıyor, arada boşluk yok.
- **Güvenlik ağı:** animasyon hiç çalışmıyorsa (ayarlardan hareket kapalı, sekme gizli)
  `animationend` gelmez; bu durum ayrıca ele alınıyor ve süre + 140 ms'de bir yedek
  zamanlayıcı devreye giriyor. Yoksa okuma ekranı kilitleniyordu.
- **Punto ölçümü önbelleğe alındı.** Taşma denetimi sayfa başına bir kez yapılıyor;
  çevirme sırasında yerleşim zorlanmıyor.
- `.sayfa` öğelerine `contain: layout paint` verildi — içerik takası sayfanın dışına taşmıyor.

**İkinci tur (metne çevirme ile birlikte):**

- **Okuma yolunda pdf.js yok.** Kitaplar metne çevrildiği için okurken ne tuval çizimi
  ne sayfa görüntüsü var; sayfa değiştirmek metin yazmak kadar ucuz. Eskiden her sayfa
  1700 pikselden JPEG olarak çiziliyordu.
- **pdf.js tembel yüklenir.** Açılışta indirilmez; yalnız kitap eklerken ya da taranmış
  bir PDF okunurken dinamik `import()` ile getirilir. Açılıştan 650 KB'lık ayrıştırma
  kalktı — ölçülen açılış: DOM 131 ms, tam yükleme 306 ms.
- **Depo küçüldü.** Metne çevrilen kitaplarda PDF dosyası saklanmıyor; 40 sayfalık bir
  kitap 180 KB PDF yerine ~113 KB metin olarak duruyor ve açılışta ayrıştırılması gerekmiyor.
- **Onbellek başlıkları ayrıldı.** Kod dosyaları `no-store` (değişiklik hemen görünür),
  yazı tipleri ve `vendor/` bir hafta önbellekte.
- Paragraflar boş satır yerine girintiyle ayrılıyor: sayfa başına düşen harf arttığı için
  aynı sayfa sayısında punto büyüdü (ölçülen: 4,6 px → 11,9 px).

---

## Ayarlar, temalar ve okuma ışığı

Üst çubuktaki dişli düğmesi **Ayarlar** penceresini açar. Seçilenler tarayıcıda
(`localStorage`) saklanır ve sayfa açılır açılmaz, ilk boyamadan önce uygulanır —
yoksa varsayılan palet bir kare görünüp değişirdi.

### Arayüz rengi

Altı hazır palet: **Derin Deniz** (varsayılan · Deepsea + Strawberry), **Şarap**, **Orman**,
**Mürekkep Moru**, **Kömür** ve aydınlık **Kâğıt**. Bunun yanında istediğin **vurgu rengini**
seçebilirsin; açık tonu kendiliğinden türetilir.

Teknik olarak tema yalnızca değişken devirir, hiçbir bileşen kuralı değişmez. Bunun mümkün
olması için saydamlıkla kullanılan renkler üçlü değişkenlere çevrildi
(`rgba(var(--krem-rgb), .12)` gibi). Değişkenlerin anlamı **rol** üzerinden tanımlı:

| Değişken | Rolü |
|---|---|
| `--krem-rgb` | ön plan (yazı, çizgi, ince dolgu) |
| `--derin-rgb` | içe çökmüş yüzey (girdi kutusu, panel içi) |
| `--pirinc-rgb` | vurgu |
| `--orta-rgb` | ışık/parlaklık katmanı |
| `--golge-rgb` | gölge |
| `--ustbar-rgb` | üst çubuk zemini |

Rol tabanlı olduğu için aydınlık tema da aynı kurallarla çalışıyor: `--krem` mürekkebe,
`--derin-rgb` beyaza dönüyor, geri kalan her şey yerli yerinde kalıyor.

### Okuma ışığı

Okuma ve yazma ekranlarındaki lamba düğmesi üç durum arasında döner:

- **Kapalı** — krem kâğıt.
- **Sıcak** — akşam lambası: kâğıt sararır, yazı sıcak kahveye döner, kitabın üstüne
  yumuşak bir ışık havuzu düşer, ortam koyulaşır.
- **Gece** — koyu kâğıt üstünde açık yazı; PDF sayfa görüntüleri de ters çevrilir.

### Yakınlaştırma

Okuma ve yazma ekranlarında ince adımlı (**%12**) yakınlaştırma düğmeleri vardır.
Klavyeden `+` / `−` / `0`, farede `Ctrl` + tekerlek çalışır; okuma ekranında yakınken
sürükleyerek gezinilir. Yakınlaştırma yalnız `transform` ile yapılır — yerleşim
değişmediği için sayfa düzeni, satır dökümü ve sayfa sayısı etkilenmez.

### Animasyonlar

Ayarlardaki anahtar bütün geçişleri ve süzülmeleri kapatır (`data-motion="off"`).
Sayfa çevirme bu durumda anında tamamlanır; yaprak hiç boyanmaz.

---

## Gerçek baskıyı bulma — **şu an kapalı**

> **Bu mekanizma devre dışı.** PDF yüklendiğinde sistem artık dış servislerde
> kitap aramıyor; kapak eskisi gibi **PDF'in ilk sayfasından** üretiliyor.
> Kod silinmedi: `js/kunye.js` içindeki `ETKIN` bayrağı `true` yapılınca
> aşağıda anlatılan akış olduğu gibi geri gelir. Kapalıyken hiçbir dış
> servise istek gitmez ve sihirbazda arama satırı görünmez.
>
> Kullanıcının **elle eklediği** ön kapak / arka kapak / kitap sırtı görselleri
> bu bayraktan etkilenmez, çalışmayı sürdürür.

PDF yüklendiğinde sistem, dosyanın hangi gerçek kitaba — mümkünse hangi **baskıya** —
ait olduğunu bulmaya çalışır. Bulursa 3B kitap o baskının gerçek kapağıyla kurulur.
Bulamazsa hiçbir şey değişmez: kapak yine PDF'in ilk sayfasından üretilir.

### 1. PDF'ten künye çıkarma (`js/kunye.js`)

PDF'in kendi künyesi ve **ilk 8 + son 4 sayfasının metni** taranır:

- **ISBN** — `ISBN:` etiketli ya da 978/979 ile başlayan diziler. Sağlama toplamı
  (ISBN-10 ve ISBN-13) doğrulanır; bozuk numara baştan elenir.
- **Yayınevi** — "… Yayınları / Yayınevi / Yayıncılık" kalıbı, en çok üç kelime
- **Yayın yılı** — künyedeki en yeni makul yıl (1450 – bugün)
- **Baskı** — "3. Baskı", **Cilt** — "Cilt II"
- Ad ve yazar PDF künyesinden, yoksa ilk sayfadan tahmin edilir

### 2. Arama

| Kaynak | Anahtar | Nereden çağrılıyor |
|---|---|---|
| **Open Library** | gerekmiyor | doğrudan tarayıcıdan (CORS açık) |
| **Google Books** | `GOOGLE_BOOKS_API_KEY` | yalnız sunucudan (`/api/kunye/ara`) |

Google Books'un anahtarsız kotası paylaşımlı ve pratikte tükenmiş durumda (ölçüldü:
HTTP 429), bu yüzden anahtar isteğe bağlı olarak `.env`'de tutuluyor ve **tarayıcıya
hiç inmiyor**. Anahtar yoksa o kaynak atlanır, Open Library ile devam edilir. Sunucu
kapalıysa arama yine çalışır — bu yüzden özellik sunucusuz kurulumda da işler.

### 3. Güven skoru — yanlış baskıyı kullanmamak için

Bulunan her aday, PDF'ten çıkan bilgiyle karşılaştırılır:

| Eşleşme | Güven |
|---|---|
| ISBN birebir | **100** |
| ad + yazar + yayınevi + yıl | 82 |
| ad + yazar + (yıl ya da yayınevi) | 74 |
| ad + yazar | 55 |
| yalnız ad | 25 |

**Eşik 70.** Altında kalan hiçbir sonuç kullanılmaz. Aynı kitabın farklı yayınevi,
farklı yıl ya da farklı ISBN taşıyan başka bir baskısı bulunursa skor eşiğin altında
kalır ve kapak **kullanılmaz** — yanlış baskının kapağını göstermektense PDF'in kendi
ilk sayfası tercih edilir.

Sonuçlar hem tarayıcıda (`localStorage`, 120 kayıt) hem sunucuda
(`book_metadata_cache`, 30 gün) önbelleklenir; aynı kitap tekrar yüklendiğinde
servislere yeniden gidilmez.

### 4. Üç yüzlü 3B kitap

```
[ ARKA KAPAK ]  [ SIRT ]  [ ÖN KAPAK ]
```

| Yüz | Kaynak sırası |
|---|---|
| Ön kapak | kullanıcının kendi görseli → bulunan baskının kapağı → PDF'in ilk sayfası |
| Arka kapak | kullanıcının kendi görseli → **aynı baskının** arka kapağı → mevcut nötr cilt yüzeyi |
| Sırt | kullanıcının kendi görseli → aynı baskının sırtı → mevcut yazılı sırt tasarımı |

**Not:** Ne Google Books ne Open Library arka kapak ya da sırt görseli sunuyor
(ölçüldü). Bu yüzden pratikte bu iki yüz ya kullanıcının kendi eklediği görselden ya
da mevcut tasarımdan geliyor. **Başka bir baskının arka kapağı asla ödünç alınmaz.**

Kapak görselleri projeye kopyalanmaz; yalnız adresleri saklanır ve servisin kendi
sunucusundan gösterilir. Adres açılmazsa `<img>` sessizce kaldırılır ve altındaki
mevcut tasarım görünür — yüz hiçbir zaman boş kalmaz.

### 5. Kullanıcıya gösterilen durum

Yükleme sırasında ayrı bir satırda ilerler (metne çevirmeyle **paralel**, kullanıcıyı
bekletmez):

```
Kitap bilgileri aranıyor…        → ISBN ve künye okunuyor
✓ Kitap baskısı bulundu          → Puffin · 1988 — eşleşme: isbn (%100)
Kitap baskısı bulunamadı         → Kapak PDF'in ilk sayfasından oluşturuluyor
```

---

## Erken erişim duyurusu

Siteye ilk girişte sağ üstte, üst çubuğun hemen altında küçük bir kutu belirir:

> Bu site şu anda erken erişim durumundadır ve güncel olarak geliştirilmektedir.
> Bir hata veya tavsiye için kitaplikiletisim@hotmail.com adresinden bize
> ulaşabilirsiniz.

Kutunun sağ üstündeki **×** ile kapatılır; kapatıldığında tercih
`localStorage['kitaplik.duyuru']`'ya yazılır ve bir daha gösterilmez. Kutu
`index.html`'e gömülü değil, açılışta `js/app.js` tarafından çiziliyor — bu yüzden
kapatmış bir kullanıcıda hiç oluşturulmaz, bir an bile görünüp kaybolmaz.

Metni değiştirirsen `app.js` içindeki `DUYURU_SURUM` değerini de artır: kutu daha
önce kapatmış kullanıcılara yeni metinle bir kez daha görünür.

Dar ekranda tam genişliğe yayılır; her iki düzende de üst çubuğun düğmelerini
kapatmaz.

---

### Kitap dizisi (ızgara)

Raf ekranı bir **ızgara**: kareler referanstaki gibi **bitişik** (aralarında
boşluk yok), her kitap kendi doygun renkli karesinde durur, kapak karenin
ortasında **stüdyo fonu gölgelendirmesiyle** asılıdır — arkada yumuşak bir ışık
havuzu, köşelerde derin düşüş. Afiş dili: kapak ile zemin ayrılsın diye kare,
kapaktan belirgin biçimde daha açık ve daha doygundur.

Kare zemini kitabın **kendi cilt renginden** türetilir (`js/shelf.js` →
`kareZemini`): rengin TONU korunur, doygunluk %66–86 ve açıklık %38–46 bandına
yeniden kurulur. Böylece her kitap kendi rengini getirir ama kareler aynı dili
konuşur. Doğrudan cilt rengi kullanıldığında kapak zeminde eriyip kayboluyordu.

İki ince ayar kareleri bitişikken de okunur tutuyor: **(1)** komşu iki karenin
tonu birbirine 34°'den yakınsa, ikincisi altın açı kadar (137°) kaydırılır —
yoksa yan yana iki yakın renk tek bir blok gibi görünüyor. **(2)** Sarı–yeşil
bandı (50°–175°) aynı HSL açıklığında gözle çok daha parlak durduğu için o
bantta açıklık/doygunluk kısılır, neon yeşil kareler çıkmaz.

Kapağına görsel yüklenmiş kitapta başlık cildin üstünde yazmadığından, kareye
gelince altta bir **künye şeridi** (ad + yazar) belirir.

> Ahşap kitaplık görünümü kaldırıldı (ondan önce de vitrin kaldırılmıştı).
> `rafZemin` ayarı da düştü — kare rengi artık kitabın kendisinden geliyor.

### Kitap grupları

Birden çok kitap tek bir karede toplanabilir. Grup karesi üyelerinin ilk üç
kapağını yelpaze gibi üst üste gösterir, altında grubun adı ve kitap sayısı
yazar; kareye tıklamak gruba **girer** (yalnız o grubun kitapları dizilir),
üstteki şeritten geri dönülür.

- **Kurmak:** raf başlığındaki *Yeni grup* — ad, kare rengi ve kitaplar seçilir.
- **Düzenlemek:** grup karesinin köşesindeki kalem, ya da grubun içindeyken
  *Grubu düzenle*. Aynı pencereden **dağıtılır**: grup silinir, kitaplar kalır.
- **Tek kitaptan:** kitap sahnesindeki *Gruba ekle* / *Grup: …* düğmesi.

Bir kitap aynı anda **tek** gruba girer; başka bir gruba alınınca eskisinden
düşer, boşalan grup kendiliğinden kalkar. Kitap silinince gruptan da düşer
(`js/store.js` → `depo.sil` → `gruptanCikar`).

**Üyelik grubun üstünde durur** (`grup.kitaplar = [kitapId]`), kitabın üstünde
değil. Sebebi somut: `js/senk.js` → `kitabiIndir` sunucudan gelen kitabı alan
alan sıfırdan kuruyor; kitaba yazılan bir `grup` alanı ilk eşitlemede sessizce
silinirdi. Gruplar IndexedDB'de kendi deposunda tutuluyor (şema **v3**; yükseltme
yalnız yeni depoyu ekler, var olan hiçbir kayda dokunmaz).

### Kitap duruşu

Ayarlar → **Kitap duruşu** ile kitabın karesinin içinde nasıl duracağı seçilir:

- **Ön yüzü dönük** (varsayılan) — kapak tam karşıya bakar, eğim yok.
- **Sırtı dönük** — klasik raf duruşu; kitap kendi cilt kalınlığı kadar yer tutar
  ve her kitapta hafif, kendine özgü bir eğim olur.
- **Yatay** — kitap yan yatar. Saat yönünün **tersine** 90° çevrilir; artı yönde
  çevirmek sırt yazısını baş aşağı bırakıyordu.

Üç duruşta da kitaba tıklamak kitap sahnesini açar ve **basılı tutup sürükleyerek
elle sıralama** çalışır. Izgarada taşınan şey kitap düğmesi değil onu saran
**karedir**; hedef, iki boyutlu ızgarada en yakın karenin merkezine göre bulunur
(`surukTasi`).

Kitabın piksel ölçüleri tek yerden gelir: `KT.kitap3d.olcu(kitap, ayar)`. Hem 3B
figürü kuran `yap()` hem de yerleşim hesabı bu işlevi çağırır — iki yerde ayrı
hesaplanırsa kitaplar kayardı.

### Yazma ekranı: yazı tipi ve sayfa rengi

- **16 yazı tipi** (6 eski + 10 yeni). Hepsi sistem yığını; dışarıdan font dosyası
  indirilmez, çevrimdışı çalışır.
- **Kendi fontunu yükle:** biçim çubuğundaki yükleme tuşu. TTF/OTF/WOFF/WOFF2 kabul
  edilir, `FontFace` ile tarayıcıya tanıtılır ve **kitapla birlikte saklanır** — kitap
  yeniden açıldığında geri yüklenir. Dosya hiçbir sunucuya gitmez.
- **Sayfa rengi:** 10 kâğıt tonu + serbest renk. Koyu kâğıt seçilirse yazı rengi
  otomatik olarak açık tona döner. Renk kitapta saklanır ve **okuma ekranında da**
  geçerlidir.

---

## Sticker ve metin kutusu

Sayfaya konan iki yeni öğe var. İkisi de görsellerle **aynı yerleşim modelini**
kullanıyor: sayfada yüzde koordinat, aynı sürükleme, aynı "çift tıkla düzenle"
kuralı. Kayıtlar kitabın metin kaydında sayfa sayfa duruyor
(`metinler[id].stickerlar` ve `.kutular`).

### Sticker — hem okurken hem yazarken

| Boy | Sınır | Nerede |
|---|---|---|
| **Satır** (ince yatay dikdörtgen) | 50 karakter | Yazma çubuğu → *Sticker* · Okuma çubuğu → sticker düğmesi |
| **Kare** (daha büyük) | 100 karakter | aynı |

Sekiz renk seçeneği var. **Yazı ne taşar ne fazla küçük kalır:** punto, karakter
sayısının stickerın kapasitesine oranından seçiliyor — kısa not büyük yazılır, dolu
sticker küçülür ama okunur tabanın (×0,62) altına inmez. Yapıştırdıktan sonra
sürüklenir, **çift tıklayınca** metni/boyu/rengi yeniden düzenlenir, aynı pencereden
silinir.

Okuma ekranında eklenen sticker anında kaydedilir ve sayfa metnine dokunulmaz —
taranmış PDF'lerde de çalışır.

### Metin kutusu

**Her kitap satır satır yazımla başlar** — açılışta sayfa düzeni sorulmaz, çubukta
kip değiştirme düğmesi de yoktur. Metin sayfaya baştan sona akar.

Buna rağmen **Ekle → Metin kutusu** her kitapta durur: sayfanın istediğin yerine bir
kutu koyup sürükleyebilirsin. Kutular görseller gibi **çift tıklamayla** yeniden
düzenlenir (metin, yazı tipi, renk, punto, genişlik, hizalama) ve aynı pencereden
silinir. Her kutunun biçimi yalnız kendisine aittir.

> Daha önce "serbest yerleşim" kipini seçmiş kitaplar bozulmadan çalışmayı sürdürür;
> `writer.js` kip okumasını (`yazimKipi`) bu yüzden koruyor. Yeni kitaplara bu kip
> hiç verilmiyor.

> **Sticker/kutu katmanı tıklamayı yutmamalı.** `.sayfa__kutular` yazacın (`#yazac`,
> z-index 2) üstünde, z-index 3'te durur. Katmanın kendisine `pointer-events: auto`
> verilirse sayfanın her yerini kaplar ve satır satır yazma kipinde sayfaya
> tıklayınca metin imleci hiç açılmaz. Bu yüzden katman `pointer-events: none`'dır;
> tıklamayı yalnız içindeki kutular (`.ksticker`, `.kmetin`) alır.

---

## Kitabın görünen boyutu

Kitap sahnesindeki **Boyut** düğmesi kalınlık ve boy için birer kaydıraç açar; canlı
3B önizleme üstünde değişir.

- **Kalınlık** ×0,40 – ×2,00 · **Boy** ×0,75 – ×1,30
- Sınırlar `js/book3d.js` → `KT.kitap3d.SINIR`'da; rafın düzeni bozulmasın diye dar
  tutuldu ve her iki uçta kırpılıyor.
- **Sayfa sayısına dokunmaz.** 1200 sayfalık bir kitap ince görünebilir; içindeki
  sayfa sayısı, okuma ilerlemesi ve metni aynı kalır. Pencerede bu açıkça yazıyor.
- Kalınlık ayarı raf yerleşimine de yansır, yoksa kitap incelirken eski yerini kaplardı.

Aynı ekrandaki **Arka kapak** ve **Kitap sırtı** düğmeleri, hem PDF'ten gelen hem
elle yazılan kitaplar için kendi görselini eklemene yarar. Kullanıcının kendi görseli
her zaman bulunan baskının adresinden önce gelir.

---

## Rafı sıralama

Raf başlığının yanındaki ikinci düğme sırasıyla kitapların dizilişini belirler.
Seçim Ayarlar'la birlikte saklanır, bir dahaki açılışta aynı düzen gelir.

| Kip | Ne yapar |
|---|---|
| **Elle** | Kendi dizdiğin sıra. Bir kitabı **basılı tutup sürükleyerek** yerini değiştirirsin |
| **Ada göre** | Alfabetik. tr-TR kurallarıyla: *Ada · Çınar · İstanbul · Zebra* — Ç ve İ doğru yerde |
| **Renge göre** | Renk skalası: cilt renginin **tonuna** göre kırmızıdan mora. Doygunluğu düşük (gri, bej) ciltler sona alınır, yoksa renkli sıra bozuluyordu |
| **Boyuta göre** | Kalından inceye (sayfa sayısı) |

Cilt rengi kaydedilmemiş kitaplarda rafta görünen renk kullanılır — yani skala,
gözle görülen diziliş ile birebir uyuşur.

### Elle sürükleme

Kitaba **basılı tut** (0,3 sn), sonra sürükle. Basılı tutma eşiği var: tek tık hâlâ
kitabı açıyor, parmakla kaydırma da sürüklemeyi başlatmıyor. Bıraktığın yer, imlecin
altındaki raftaki **yatayda en yakın** kitaba göre belirlenir — isabet testine değil;
çünkü 3B kitabın gövdesi sırtı dönük dursun diye kendi yerleşim kutusunun dışına taşar
ve `elementFromPoint` kitabın tam ortasında bile komşusunu döndürebiliyor.

Yeni sıra kitaba `sira` alanı olarak yazılır. Otomatik bir kipteyken sürüklersen kip
kendiliğinden **Elle**'ye döner. Hesabın bağlıysa sıra tek küçük bir istekle sunucuya
gider (`PUT /api/books/sira`) — kitap dosyaları yeniden yüklenmez.

---

## Okurken kelime öğrenme

Okuma ekranında sayfa metninin üstünde imleç **metin imlecine** döner. Anlamını
bilmediğin kelimeyi seç: seçimin üstünde **"Öğren"** düğmesi belirir.

### Seçmenin tek yolu: kelimelerin üstünde sürüklemek

Seçim, yalnız metin imlecinin belirdiği yerde ve yalnız **sürükleyerek** yapılır.
Bunun için üç kural konuldu:

- **Çift ve üç tık iptal.** Tarayıcının varsayılanında çift tık kelimeyi, üç tık
  paragrafı seçer; sayfa çevirmek için art arda tıklayan okuyucu bu yüzden istemeden
  koca bir metin bloğunu seçili buluyordu. Çoklu tıkta `mousedown` iptal ediliyor.
- **Yakınken metnin üstünde kaydırma yok.** Yakınlaştırılmış sayfada `pointerdown`
  anında `setPointerCapture` çağrılması tarayıcının seçim düzeneğini devre dışı
  bırakıyordu — tek kelime bile seçilemiyordu. Artık kural şu: fare/kalem metnin
  üstündeyse seçim yapılır, sayfa dışındaysa sahne kaydırılır. Orta tuş ve dokunmatik
  her yerde kaydırır (dokunmatikte seçim zaten uzun basmayla başlar).
- **Sayfa metni dışında hiçbir yer seçilemez.** `.okuma` genelinde seçim kapalı,
  yalnız `.sayfa__metin` açık; sayfa numarası ve kumanda yazıları seçime takılmaz.

Kelime seçiliyken sayfaya tıklamak **sayfayı çevirmez**; seçimi kaldırmak için yapılan
ilk tık da çevirmez.

### Nereden buluyor?

1. **TDK Güncel Türkçe Sözlük** (`sozluk.gov.tr`) — asıl kaynak. Anlamlar, sözcük türü
   (isim, sıfat, mineroloji…), örnek cümle ve yazarı, kökeni, birleşik kullanımlar.
2. **Vikipedi özeti** (`tr.wikipedia.org`) — TDK'da olmayan özel adlar ve terimler için;
   ilk iki cümle alınır.

İkisi de tarayıcıdan doğrudan çağrılıyor (CORS açık), bu yüzden **Kitaplık'ın kendi
sunucusu kapalıyken de çalışır**. Yalnız internet gerekiyor; çevrimdışıyken bunu
söyleyen bir uyarı çıkar.

### Türkçe çekim eki sorunu

Metinde kelime "kitabın", "kitaplardan", "gördüğü" gibi çekimli geçer; sözlükte ise kök
vardır. Bu yüzden kelimenin sonundan kademeli harf düşürülüp aday kökler üretiliyor ve
sırayla deneniyor — ilk bulunanda duruluyor:

- **ünsüz yumuşaması geri alınır**: kitab→**kitap**, ağac→**ağaç**, kitabın→kitap
- **ikizleşme çözülür**: hakk→**hak** (hakkı → hak)
- **fiil kökleri mastarla aranır**: gördüğü → gör → **görmek** (ünlü uyumuna göre
  önce -mek ya da -mak denenir)

Bulunan sonuçlar tarayıcıda önbelleğe alınır (en çok 300 kelime); aynı kelimeye ikinci
kez basınca ağa hiç çıkılmaz.

---

## Kitabı PDF olarak indirme

Kitap sahnesinde **"PDF olarak indir"** düğmesi var. İki kalite sunulur ve her birinin
yaklaşık dosya boyutu sayfa sayısından hesaplanıp gösterilir:

| Kalite | Çözünürlük | Sayfa başına |
|---|---|---|
| Ekran için | 820 px genişlik | ~45 KB |
| Baskı için | 1240 px (150 dpi) | ~87 KB |

Taranmış PDF'lerde (metne çevrilemeyenlerde) özgün dosya zaten duruyor; o doğrudan iniyor.

**Nasıl üretiliyor?** Her sayfa tuvale çizilip JPEG olarak PDF'e gömülüyor; PDF baytları
`js/pdfyaz.js` içinde elle kuruluyor, hazır kütüphane yok. Tuval yolu seçilmesinin sebebi
Türkçe: standart PDF yazı tipleri (Helvetica/Times) **ş, ğ, İ, ı** taşımıyor, metni
doğrudan gömmek bu harfleri bozuyordu. Tuvalde ise yazı tipi, punto, hizalama, imleçle
boyanmış kelimeler, sayfaya konan görseller, solukluk ve eskiz — hepsi birebir çıkıyor.
Doğrulandı: üretilen PDF pdf.js ile geri okundu, sayfa sayısı ve künye doğru, boyanmış
kelimenin şarap rengi pikselleri çıktıda duruyor.

Not: sayfalar görüntü olduğu için çıktıdaki metin seçilebilir değil.

---

## Google ile giriş ve hesapta saklama

Üst çubuktaki kişi simgesi **Hesap** penceresini açar. Giriş yaptığında kitaplığın
hesabına bağlanır: aynı hesapla başka bir bilgisayarda açtığında kitapların orada da
görünür. Kitaplar yine bu tarayıcıda da durur — internet gitse bile kitaplık açılır,
kitaplar okunur ve yazılmaya devam eder.

### Giriş nasıl çalışıyor?

Bu bölüm baştan yazıldı; artık gerçek bir kimlik doğrulaması var:

1. Tarayıcıdaki Google Identity Services bir **kimlik jetonu** (imzalı JWT) verir.
2. Jeton sunucuya gider. **Sunucu, jetonu Google'ın açık anahtarlarıyla doğrular** —
   imza, `iss`, `aud`, süre ve `email_verified` denetlenir.
3. Kullanıcı, jetonun içindeki değişmez `sub` alanıyla eşleştirilir. *E-posta tek
   başına kimlik değildir*: e-posta değişebilir, `sub` değişmez.
4. Sunucu rastgele bir oturum jetonu üretip **HttpOnly çerezle** yollar. Tarayıcıdaki
   JavaScript bu jetonu okuyamaz; `localStorage`'a hiçbir kimlik bilgisi yazılmaz.
   Veritabanında jetonun kendisi değil, `SESSION_SECRET` ile anahtarlanmış özeti durur.
5. Çıkışta satır silinir — oturum gerçekten geçersiz olur.

Kitabın sahibi **her istekte sunucuda** belirlenir. Tarayıcının gönderdiği kullanıcı
kimliğine bakılmaz; sorgular oturumdan gelen kimlikle kısıtlıdır. Başkasının kitap ya
da PDF kimliğini bilmek işe yaramaz, 404 döner.

### Cihazdaki kitaplara ne oluyor?

İlk girişte **"Bu cihazda N kitap bulundu, hesabına aktarmak ister misin?"** diye
sorulur.

- **Evet** → kitaplar hesaba bağlanır ve sunucuya yollanır. Yerelden hiçbir şey
  silinmez. Gönderilemeyen olursa o kitabın bağlantısı geri alınır ve kitap cihazda
  görünmeye devam eder.
- **Hayır** → hiçbir şey olmaz. Kitaplar "yalnız bu cihazda" kalır ve rafta durur.

Rafta, oturumdaki hesabın kitapları **ve** henüz hiçbir hesaba aktarılmamış cihaz
kitapları görünür. Başka bir hesapla giriş yapıldığında öncekinin kitapları görünmez —
ama silinmez; o hesaba dönünce geri gelir.

### Çevrimdışıyken

Sunucu kapalıysa ya da internet yoksa Kitaplık çevrimdışı kipte açılır: raf, okuma ve
yazma tam çalışır. Bu sırada değişen kitaplar bir kuyruğa alınır, bağlantı gelince
kendiliğinden gönderilir. Oturum çerezi düşmüşse ("oturumun sona ermiş") kitaplar
yerinde durur; yalnız eşitleme için yeniden giriş istenir.

### Google hesabını mevcut hesaba bağlama

Hesap penceresindeki **Google Hesabı** satırı, giriş yapmış bir kullanıcının
hesabına **başka bir Google hesabı** bağlamasını sağlar. Bu, "Google ile giriş"ten
ayrı bir akıştır:

| | Google ile giriş | Google hesabını bağlama |
|---|---|---|
| Oturum | yoktur, açılır | zaten vardır |
| Kullanıcı | bulunur ya da **açılır** | **asla açılmaz**, mevcut kullanıcı korunur |
| Uç | `POST /api/auth/google` | `POST /api/auth/google/link` |

İkisi aynı Google düzeneğini (Identity Services) paylaşır ama birbirine karışmaz:
jetonun hangi akışa gideceğini `hesap.js` içindeki tek kullanımlık `gisKipi`
belirler.

**Bağlı değilse** satır şöyle görünür:

```
Google Hesabı
Google hesabı bağlı değil. Google hesabını Kitaplık hesabına bağlayabilirsin.
                                                    [ Google ile devam et ]
```

**Bağlandıktan sonra** (sayfa yenilenmeden, bölüm kendini tazeler):

```
Google Hesabı
✓ Google hesabı bağlı
kullanici@gmail.com          [ Google hesabının bağlantısını kaldır ]
```

E-posta, Google'ın imzaladığı ve **sunucunun doğruladığı** jetondan gelir;
tarayıcının gönderdiği hiçbir e-postaya güvenilmez.

**Çakışma kuralları** (`server/src/services/kullanicilar.js` → `kimlikBagla`):

| Durum | Sonuç |
|---|---|
| Google hesabı hiçbir yere bağlı değil | Bağlanır |
| Zaten bu hesaba bağlı | Yeni kayıt açılmaz, "zaten bağlı" döner |
| Başka bir Kitaplık hesabına bağlı | **Reddedilir** — bağlantı asla taşınmaz |
| E-posta aynı ama `sub` farklı | Yalnız e-posta eşleşmesiyle bağlanmaz |

Benzersiz kimlik `sub` değeridir (`identities.provider_user_id`), e-posta değil.
`UNIQUE (provider, provider_user_id)` kısıtı aynı Google hesabının iki Kitaplık
hesabına bağlanmasını veritabanı düzeyinde de engeller.

**Bağlantıyı kaldırma güvenliği:** Kitaplık'a şu an yalnız Google ile giriliyor.
Son giriş yöntemini kaldırmak kullanıcıyı hesabından kilitler, bu yüzden geriye en
az bir kimlik kalmıyorsa işlem reddedilir ve düğme arayüzde kapalı gösterilir.
Bağlantı kaldırıldığında kitaplar, okuma ilerlemeleri, ayarlar ve kullanıcı kimliği
olduğu gibi kalır — Google yalnız bir giriş yöntemidir, kitapların sahibi değil.

---

## Kitap paylaşımı ve Kitaplık ID

Google ile giriş yapan her kullanıcıya **8 haneli, benzersiz bir Kitaplık ID**
verilir (`users.public_id`, migration 005). Bu numara paylaşımın tek adresidir;
e-posta ya da iç kimlik kimseye gösterilmez. Kendi ID'ni **Hesap (Hesabım)
penceresinde** profil kartının altında bir **kopyala tuşuyla**, ayrıca paylaşım
penceresinin başında görürsün.

Üst çubuktaki **paylaş düğmesi** (bildirim rozetli) paylaşım penceresini açar. İki
sekme vardır:

**Kitap gönder** — alıcının Kitaplık ID'sini yaz, kitabı seç, istersen bir not
bırak ve gönder. İki kip:

| | Kopya | Ortak kullanım |
|---|---|---|
| Ne gider | Gönderildiği andaki **donmuş kopya** | Kitap iki hesapta **ortak** kullanılır |
| Değişiklik | Karşı tarafın değişikliği seni etkilemez | Her kaydetmede değişiklik **iki hesaba da** yansır ve saklanır |

Ortak kullanımda değişiklik yansıması sunucuda yapılır (`paylasim.ortakYansit`):
kitap kaydedildiğinde içeriği bağlı öteki kitaba kopyalanır; öteki hesap sonraki
çekişte indirir. Yansıma çift yönlüdür ve yalnız içerik + gösterim künyesini taşır —
okuma ilerlemesi ve elle sıra her kullanıcıya özeldir.

**Gönderme talepleri** — *Gelen* ve *Gönderdiklerim* alt sekmeleri. Gelen bir talepte
gönderenin Kitaplık ID'si, bıraktığı not, kitap ve kip görünür; seçenekler
**Onayla** / **Reddet**'tir. Onaylanınca kitap yeni bir yerel kitap olarak eklenir
(gönderenin kimliği değil, kendi yeni kimliğin kullanılır). **Üç nokta** menüsünden
göndereni **engelleyebilirsin**.

Biri sana talep gönderdiğinde paylaş düğmesinin üstünde bir **rozet** belirir ve bir
bildirim düşer (45 sn'de bir ve sekmeye dönünce yoklanır).

### Engelleme

Bir kullanıcıyı engellersen sana bir daha kitap gönderemez; bekleyen talepleri de
düşer. Engel denetimi **sunucuda** yapılır (`user_blocks`): engellenen kişi talep
oluşturmayı denese bile `engellendin` hatası alır. Engellediklerini **Hesap**
penceresinden görür, oradan **engeli kaldırırsın**.

### Güvenlik

Bütün paylaşım/engelleme kararları sunucuda, oturumdan gelen kimlikle verilir;
istemciden gelen kullanıcı kimliğine güvenilmez. Hedef yalnız Kitaplık ID ile
bulunur (`kullanicilar.publicIdIleBul`). Ortak kullanımda yansıma yalnız gerçekten
o kullanıcıya ait kitaplar arasında olur (kitap kimlikleri her zaman oturumun
kullanıcı kimliğiyle çözülür). Servis mantığı `arac/paylasim-servisi.js` ile Postgres olmadan sınanır
(`node arac/paylasim-servisi.js`, 29 denetim — paylaşım dosyalarının kapı denetimi dahil).

> **Kitap her şeyiyle aktarılır:** metin, biçim, renkler, sticker'lar ve metin
> kutuları içerikle birlikte gider; sayfa görselleri, kapaklar, PDF ikilisi ve
> kullanıcının yüklediği yazı tipleri ise ikili dosya kanalıyla taşınır. Alıcı bu
> dosyaları yalnız **onayladığı paylaşım** üzerinden, paylaşım kapılı uçtan indirir
> (`GET /api/paylasim/:id/dosya/:fileId`); başkasının dosyasına erişemez. Onaylayınca
> dosyalar alıcının kendi kopyası olur.
>
> Sticker'lar ve metin kutuları bu sürümle **book_contents**'e de eklendi (migration
> 006), böylece artık yalnız paylaşımda değil, cihazlar arası eşitlemede de taşınır.

## Yazım denetimi ve odak modu

**Yazım denetimi** — kitap yazarken yanlış yazılan kelimeler **kırmızı alt çizgi**
ile gösterilir. Bu, tarayıcının kendi sözlüğünü kullanan yerel bir denetimdir
(`#yazac` üzerinde `spellcheck` + `lang="tr"`); ek veri indirmez, çevrimdışı çalışır,
kırmızı çizginin görünmesi kullanıcının tarayıcısında Türkçe sözlüğün kurulu
olmasına bağlıdır. Yazma çubuğundaki onay simgeli düğmeyle açılıp kapatılır; tercih
`localStorage`'da tutulur, varsayılan açık.

**Odak modu** — okuma ve yazma çubuklarındaki hedef simgeli düğme (ya da `Esc`)
dikkat dağıtıcı unsurları gizler: üst çubuk, biçim paneli, alt şerit ve gezinme
okları solar; kutuları yerinde durduğu için imleci o bölgeye götürünce yeniden
belirirler. Sayfa merkezde yalnız kalır.

### Kurulum

> **"Giriş sunucusuna ulaşılamadı" uyarısı alıyorsan** bu bir hata değil: Google
> girişi, `server/` klasöründeki sunucu **çalışırken** yapılabiliyor. Sunucu ayrı bir
> program ve önce kurulması gerekiyor. `sunucu.ps1` yalnız sayfaları servis eder;
> kimlik doğrulaması yapmaz.

Sırasıyla:

1. **Node.js 18.17+** kur — https://nodejs.org (LTS sürümü yeter).
2. **PostgreSQL 13+** kur — https://www.postgresql.org/download/windows/
   (kurulumda verdiğin parolayı not et).
3. **Google Cloud Console**'dan bir istemci kimliği al — ekran ekran anlatım:
   **[server/README.md](server/README.md)** §2.
4. Sonra:

```bash
cd server
npm install
copy .env.example .env
npm run migrate
npm run dev
```

`.env` içinde doldurulacak dört değer var: `GOOGLE_CLIENT_ID`, `DATABASE_URL`,
`SESSION_SECRET`, `ALLOWED_ORIGINS`. **Bunları kendin üretmelisin** — depoda hiçbir
gerçek sır yok ve `.env` dosyaları `.gitignore`'da.

Sunucu açıkken Kitaplık'ı her zamanki gibi `Kitaplik-Baslat.bat` ile aç; hesap
penceresindeki uyarı kaybolur, yerine Google'ın giriş düğmesi gelir.

### Google hesabı olmadan da

Aynı pencerede **"Dosyaya yedekle"** ve **"Dosyadan geri yükle"** duruyor — kitaplığın
tek bir `.json` dosyasına iner, istediğin yere koyarsın. Sunucu da Google da gerekmez.

> **Durum:** Tarayıcı tarafı, backend'in sözleşmesini taklit eden sahte bir sunucuya
> karşı uçtan uca sınandı (`arac/deneme.html`, 33 denetim): giriş, tekrar giriş, çıkış,
> ikinci hesabın ilkinin kitaplarını görememesi, aktarım, çevrimdışı kuyruk, yenilemede
> oturumun geri gelmesi, PDF sahipliği. **Sunucunun kendisi bu makinede çalıştırılamadı**
> — node, npm ve PostgreSQL kurulu değil. Kaynak dosyalarının sözdizimi denetlendi
> (`arac/sozdizim.html`), ancak gerçek Google jetonuyla ve gerçek veritabanıyla ilk
> çalıştırmayı sen yapacaksın.


---

## Panellerin maliyeti

Açılan her panel (kip pencereleri, ayarlar, hesap, kitap ekleme sihirbazı) için:

- **Perdeden `backdrop-filter` kaldırıldı.** Her açılışta tam ekran bulanıklık
  hesaplanıyordu; daha koyu bir perde aynı ayrımı bedavaya veriyor.
- **Panel açıkken arka plandaki süsler duruyor** — zemin ışığı, 3B kitapların süzülmesi
  ve gölge nefesi `animation-play-state: paused` oluyor. Perdenin altında görünmeyen
  şey için kare harcanmıyor.
- **Sihirbazdaki canlı 3B önizleme geciktirildi.** Ad/yazar yazarken her tuş vuruşunda
  kitap baştan kuruluyordu (yaklaşık on öğe + sürükleme bağlantısı); artık 90 ms'lik
  duraklamayı bekliyor.

Ölçülen açılış süreleri: ayarlar **4,1 ms**, hesap **1,0 ms**, kitap ekleme **12,1 ms**.
