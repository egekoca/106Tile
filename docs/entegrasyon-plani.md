# 106 — Zama ve Sepolia entegrasyon planı

12 Aralık 2026 · Türkiye saati (UTC+3) · Önerilen çalışma takvimi

**Hedef** dört farklı cüzdanla bir Sepolia elini bitirmek, kapalı taşların gizliliğini göstermek ve jüriye oynanabilir bir masa bırakmak. [Resmî duyuru](https://www.zama.org/post/zama-developer-program-mainnet-season-5-confidential-gaming) ve [başvuru formuna](https://forms.zama.org/zama-developer-program-mainnet-season-5-confidential-gaming) göre son tarih **15 Aralık 2026, 14.59 TSİ**. İç teslim hedefi 15 Aralık 11.00.

## Başlangıç durumu

- Yerelde 20 test ve 100 tam maç geçti. Şeffaf TestTable ile JavaScript motoru 43 hamlelik bir maçta aynı sonucu verdi. Gerçek OkeyTable derlemesi, tarayıcıda yetkili çözme ve Sepolia maçı henüz doğrulanmadı.
- İlk ihtiyaç npm kayıt servisine, Sepolia RPC’ye ve Zama relayer’a erişebilen, Chrome ve HTTP sunucusu çalıştırabilen bir ortam. Mevcut ortamda paket indirme, Chrome başlatma ve port açma engellendi.
- Plan dört oyuncu adresi, bir dağıtım hesabı ve ayrı bir keeper hesabı için Sepolia test ETH’si öngörüyor. Anahtarlar yalnızca yerel gizli ayarlarda tutulacak.
- Öncelik tek el, gizlilik, kanıt ve oynanabilirlik. WebGL sahnesini ve ethers bağlantısını koru. Jeton ekonomisini, yeni 3D motoru ve masa fabrikasını teslim sonrasına bırak.

## Hedef mimari

Tarayıcı cüzdanı → Sepolia RPC → OkeyTable → Zama FHE işlemleri ve erişim izinleri.

Oyuncu kendi elini tarayıcıda imzalı kullanıcı çözmesiyle okur. Keeper yalnızca kamuya açılan sonuçların kanıtlarını alır ve sözleşmeye iletir. Sözleşme kanıtı doğrulamadan sıra ilerlemez. Arkadaş masası sunucusu bu akışa katılmaz.

## İş sırası ve kabul koşulları

Aşağıdaki saatler planlama hedefidir. Gerçek ağ ölçümlerine göre takvimi güncelle.

| TSİ | İş | Tamamlanma kanıtı |
| --- | --- | --- |
| 12 Aralık akşamı | **1. Derleme.** Bağımlılıkları kur. Solidity, ABI, tarayıcı ve Node SDK girişlerini kontrol et. | TestTable ve OkeyTable ayrı ayrı derlenir. Zama kilit dosyası oluşur. Üretim paketinde SDK etkinleşir. |
| 13 Aralık 10.00’a kadar | **2. İki cüzdan, tek taş.** Küçük bir Sepolia sözleşmesiyle izinleri ve açık doğrulamayı dene. | A okuyabilir. B aynı kapalı taşta yetki reddi alır. Değiştirilmiş sonuç reddedilir. Doğru kanıt kabul edilir. |
| 13 Aralık 10.00–15.00 | **3. Deste ve keeper.** İlk masayı kur. İşlemleri ölçerek desteyi önceden hazırla. | Ready durumunda tüm ıstakalar boş. Keeper durup kaldığı yerden devam edebiliyor. İşlem sayısı, gas ve süre kayıtlı. |
| 13 Aralık 15.00–21.00 | **4. Dört cüzdan.** Dört bağımsız tarayıcı profilinde gerçek masaya katıl. | 15/14/14/14 taş, 48 stok ve 1 gösterge. Her hesap kendi elini okuyabiliyor. Rakip ve stok erişimi reddediliyor. |
| 14 Aralık 09.00–15.00 | **5. Tam maç.** Dört oyuncu ve keeper ile canlı eli tamamla. | Kapalı çekim, sol atık, atış, süre aşımı ve bitiş işlemleri kayıtlı. Result olayı, kazanan adresi ve 14 taş arayüzle eşleşiyor. |
| 14 Aralık 15.00–21.00 | **6. Canlı site.** HTTPS sürümünü ve ikinci masayı hazırla. | Kayıt maçına kalıcı explorer bağlantısı var. Yeni kullanıcı ikinci masaya katılabiliyor. Mobil ve masaüstü kontrolü tamamlandı. |
| 15 Aralık 11.00’e kadar | **7. Başvuru.** Proje sahibi videoyu sunar, X paylaşımını yayımlar ve formu gönderir. | Çalışan site, kaynak kod, README, gerçek kişi sunumlu üç dakikalık video, X bağlantısı ve başvuru teyidi mevcut. |

## 1. Sürüm ve ortam kararı

[Zama Quick Start](https://github.com/zama-ai/sdk/blob/main/docs/gitbook/src/tutorials/quick-start.md) yeni projeler için @zama-fhe/sdk öneriyor. [Resmî Hardhat şablonu](https://github.com/zama-ai/fhevm-hardhat-template/blob/main/package.json) projedeki @fhevm/solidity 0.11.1 ve @zama-fhe/relayer-sdk 0.4.1 sürüm ailelerini referans alıyor. Önce sabitlenmiş paketleri dene. Uyum sorunu çıkarsa packages/zama/browser.js, packages/zama/node.js ve apps/web/src/sepolia.ts içindeki imza ve çözme çağrılarını uyumlu hale getir. [Şablon derleyicisi](https://github.com/zama-ai/fhevm-hardhat-template/blob/main/hardhat.config.ts) 0.8.27, proje 0.8.26 kullanıyor. Derleme gerektirirse sürümleri eşleştir ve yerel testleri tekrar çalıştır.

Proje kökünde ilk kontrol sırası şöyledir.

```sh
npm ci
npm run setup:zama
npm run compile:local
npm run compile
npm test
npm run cost
npm run build
npm run test:browser
```

- Kök .env dosyasında SEPOLIA_RPC_URL, DEPLOYER_PRIVATE_KEY, KEEPER_PRIVATE_KEY, KEEPER_MAX_TX ve dağıtımdan sonra TABLE_ADDRESS kullanılır. RELAYER_URL yalnız özel uç nokta gerekiyorsa ayarlanır.
- apps/web/.env.local içinde VITE_TABLE_ADDRESS ve gerekirse herkese açık VITE_RELAYER_URL yer alır. Tarayıcı RPC erişimini bağlı cüzdandan alır. Özel anahtarlar VITE_ alanlarına girmez.
- npm run build SDK olmadan da başarılı olabilir. Sözleşme adresi tanımlandıktan sonra tekrar derle. Sepolia sekmesinde bağlantı düğmesini, ağ kimliğini (11155111), sözleşme kodunu, WASM yüklenmesini ve tarayıcı imzasını doğrula. Mevcut Playwright testi yalnız yerel oyunu kapsıyor.

## 2. Önce tek taşla gizliliği kanıtla

Ayrı bir küçük test sözleşmesi ve iki cüzdanlı kontrol betiği eklenecek. Aynı SDK sürümlerini, ACL ve kanıt çağrılarını kullan. Tam deste sıralamasını beklemeden aşağıdaki kontrolleri bitir.

1. Şifreli rastgele taş üret. Sözleşmeye ve A’ya kalıcı izin ver. B’ye izin verme. A ile başarılı çözme ve B ile yetki reddini aynı kapalı değer üzerinde kaydet. RPC kesintisi veya imza iptali yetki reddi sayılmaz.
2. Taşı kamuya aç. Önce değiştirilmiş açık değerle doğrulamayı dene. İşlem reddedilmeli ve bekleyen durum korunmalı. Ardından doğru sonuç ve kanıtla tamamla. Eski revizyonla tekrar çağrı reddedilmeli.
3. Tam masada aynı kontrolleri tekrarla. Check visibility tüm 60 yuvanın izinlerini gösterir. Ayrı bir negatif çözme testi de gerekir. Stok için test düzeneğinde henüz dağıtılmamış bir şifreli değer kullan. Canlı sözleşmeye gizli değer döndüren bir yol ekleme.

[Zama ACL](https://docs.zama.org/protocol/solidity-guides/smart-contract/acl) ve [açık çözme kılavuzunu](https://docs.zama.org/protocol/solidity-guides/smart-contract/oracle) esas al. Atılan taş tekrar ele alındığında açık kalır. Geçersiz bitiş iddiası da iddia sahibinin elini açar. Bu iki durumu demo ve onay ekranında açıkla.

## 3. Dağıtım ve maliyet kontrolü

Küçük deney geçince `npm run deploy:sepolia` ile OkeyTable dağıt. deployments altındaki adres ve işlem kaydını sakla. Kaynak kodunu explorer’da doğrula. Keeper ve web adreslerini aynı kayıttan ayarla.

| Senaryo | Modeldeki işlem sayısı |
| --- | ---: |
| Dördüncü katılımdan sonra tüm kurulumu yapmak | 1 gösterge doğrulama + 5 anahtar üretimi + 74 sıralama + 3 dağıtım = 83 |
| Boş masayı önceden hazırlamak | 1 hazırlık + 1 gösterge doğrulama + 5 anahtar üretimi + 74 sıralama = 81 |
| Hazır masada dördüncü katılımdan sonra | 3 dağıtım |

Dört katılım ve sözleşme dağıtımı tabloya dahil değildir. Ön hazırlık beklemeyi oyuncular gelmeden önceye taşır. İlk gösterge örneğinin kabul edildiği, işlem gruplarının küçülmediği ve hata olmadığı varsayılmıştır. Bunlar Sepolia ölçümü değildir. [HCU belgesindeki](https://docs.zama.org/protocol/solidity-guides/development-guide/hcu) devnet sınırları Sepolia garantisi sağlamaz.

- `npm run keeper -- --prepare` boş masada çalışır. Örnek KEEPER_MAX_TX=12 tek çalıştırmada 81 işlemi karşılamaz. Önce sınırlı deneme yap. Ölçülen işlem maliyetine göre bütçeyi belirle ve mevcut pozisyondan devam et.
- Dördüncü katılımdan sonra `npm run keeper` normal modda sürdürülür. Aynı masaya birden fazla otomasyon bağlama. Advance ve Verify düğmelerini manuel kurtarma için kullan.
- Her aşamada işlem kimliği, gas, blok, revizyon ve süreyi kaydet. Mevcut keeper işlem sürelerini kaydeder. Cüzdan imzası ve çözme süreleri için ayrı ölçüm eklenecek. RPC arızası ile kapasite aşımını ayır. Küçük örneklemde gerçek süreleri ve örnek sayısını raporla.
- Oyuncunun çekim, çözme ve atış döngüsü 90 saniyeye sığmalı. Gecikme süreyi tüketiyorsa sözleşme ve istemci süresini birlikte güncelleyip yeni masada tekrar test et. Sıralama kapasiteyi aşıyorsa işlem başına karşılaştırma sayısını azalt.

## 4–7. Canlı kanıt ve teslim

- Yanlış ağ, imza reddi, yenileme, cüzdan değişimi, bekleyen kanıt ve yeniden bağlanma senaryolarını dene. Eski el hesap değiştiğinde hemen temizlenmeli. Aynı işlem iki kez uygulanmamalı.
- Süre aşımında çekim gerekiyorsa yalnız bir kapalı taş çekilmeli, sonra bir taş atılmalı. Sonuç kanıtı beklerken kimse yeni hamle yapamamalı.
- Bir sözleşme tek el oynatır. Kayıt için **A**, canlı deneme için **B** kullan. Site B’ye bağlansın. A’nın adresini ve sonuç işlemini README’de tut. B biterse yeniden dağıtıp web adresini güncelleyecek bir sorumlu belirle.
- **106-Play.html** alıştırma, **106-Club.mjs** arkadaş masası içindir. Sepolia için SDK etkin Vite çıktısını (apps/web/dist) HTTPS üzerinde yayımla. Statik yayında arkadaş modu için ayrı /api/table servisi bağla veya bu modu gizle.
- [Kanıt dosyasını](sepolia-evidence.md) gerçek verilerle doldur. Gizli taşlar, oturum imzaları ve özel anahtarlar loglara girmeyecek.
- [Video ve başvuru akışını](hackathon-tr.md) kullan. Yapay zekâ ile üretilmiş video veya ses kabul edilmiyor. Gerçek Sepolia eli tamamlanamazsa bu gereksinimi karşılanmamış olarak işaretle.
