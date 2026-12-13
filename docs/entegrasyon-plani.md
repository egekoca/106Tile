# 106 — Zama ve Sepolia entegrasyon planı

12 Aralık 2026 · Türkiye saati (UTC+3) · Önerilen çalışma takvimi

**Hedef** dört farklı cüzdanla bir Sepolia elini bitirmek, kapalı taşların gizliliğini göstermek ve jüriye oynanabilir bir masa bırakmak. [Resmî duyuru](https://www.zama.org/post/zama-developer-program-mainnet-season-5-confidential-gaming) ve [başvuru formuna](https://forms.zama.org/zama-developer-program-mainnet-season-5-confidential-gaming) göre son tarih **15 Aralık 2026, 14.59 TSİ**. İç teslim hedefi 15 Aralık 11.00.

## Başlangıç durumu

- Yerelde 23 test ve 100 tam maç geçti. Şeffaf TestTable ile JavaScript motoru 43 hamlelik bir maçta aynı sonucu verdi.
- **12 Aralık akşamı güncellemesi — 1. aşama tamam.** npm erişimi açıldı, `npm run setup:zama` çalıştı ve kilit dosyası commit edildi. Gerçek `@fhevm/solidity` 0.11.1 ile **OkeyTable derlendi** (15.179 bayt, EIP-170 sınırının içinde), Probe 3.930 bayt, TestTable 13.316 bayt. Tarayıcı derlemesi SDK'yı ve WASM'ı (tfhe 4,75 MB, kms_lib 649 KB) dinamik olarak yüklüyor. Explorer'a verilecek standard JSON girdisi başka dosya olmadan derlenip **aynı creation bytecode'u** üretiyor; bu bir testle sabitlendi. `randEuint8` ikinin kuvveti sınır istiyor, gösterge (128) ve süre aşımı (16) örneklemeleri bunu zaten sağlıyor.
- **13 Aralık güncellemesi — gerçek OkeyTable yerel FHEVM mock'unda çalışıyor.** `@fhevm/hardhat-plugin` mock koprosesörü, dağıtılmış host sözleşmeleriyle aynı HCU işlem sınırını uyguluyor ve aynı operatör fiyat tablosundan ücretlendiriyor. `npm run test:fhevm` sekiz testte şunları doğruluyor: deste kimse oturmadan hazırlanıyor ve Ready'de hiçbir cüzdanın ıstakası yok; dağıtım 15/14/14/14 + 48 stok, 57 fiziksel ID'nin hepsi farklı ve gösterge aralarında değil; her cüzdan yalnız kendi ıstakasını çözüyor, başka koltuğun handle'ını isteyen reddediliyor (sahibinin aynı çağrısı kontrol olarak çalışıyor, yani ret ACL'den geliyor); açılan atık, bir an önce yalnız sahibinin okuduğu değere eşit; sol alınan taş yeni ıstakada da kamuya açık kalıyor; süre aşımı tam bir taş atıyor; geçersiz bitiş iddiası iddia sahibinin tüm elini açıyor, atığını tüketiyor ve kazandırmıyor.
- **Hâlâ doğrulanmadı:** dağıtılmış relayer ve KMS, gerçek gecikme, Sepolia dağıtımı ve yayınlanmış site. Henüz hiçbir işlem herkese açık bir ağa gönderilmedi. Mock, KMS'in kendisi değildir.
- `@zama-fhe/relayer-sdk` 0.4.1 "deprecated, use @zama-fhe/sdk" uyarısı veriyor. Sabitlenmiş çift derlendiği için geçiş teslimden sonraya bırakıldı.
- Plan dört oyuncu adresi, bir dağıtım hesabı ve ayrı bir keeper hesabı için Sepolia test ETH’si öngörüyor. Anahtarlar yalnızca yerel gizli ayarlarda tutulacak.
- Öncelik tek el, gizlilik, kanıt ve oynanabilirlik. WebGL sahnesini ve ethers bağlantısını koru. Jeton ekonomisini, yeni 3D motoru ve masa fabrikasını teslim sonrasına bırak.

## Hedef mimari

Tarayıcı cüzdanı → Sepolia RPC → OkeyTable → Zama FHE işlemleri ve erişim izinleri.

Oyuncu kendi elini tarayıcıda imzalı kullanıcı çözmesiyle okur. Keeper yalnızca kamuya açılan sonuçların kanıtlarını alır ve sözleşmeye iletir. Sözleşme kanıtı doğrulamadan sıra ilerlemez. Arkadaş masası sunucusu bu akışa katılmaz.

## İş sırası ve kabul koşulları

Aşağıdaki saatler planlama hedefidir. Gerçek ağ ölçümlerine göre takvimi güncelle.

| TSİ | İş | Tamamlanma kanıtı |
| --- | --- | --- |
| 12 Aralık akşamı | **1. Derleme.** Bağımlılıkları kur. Solidity, ABI, tarayıcı ve Node SDK girişlerini kontrol et. | **Tamam.** TestTable, OkeyTable ve Probe ayrı ayrı derlendi. Zama kilit dosyası commit edildi. Üretim paketinde SDK ve WASM yükleniyor. |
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

**Eklendi:** `packages/contracts/Probe.sol` ve `npm run probe:sepolia`. Sonda, OkeyTable'ın kullandığı FHE çağrılarının birebir aynısını yapıyor (sınırlı örnekleme, sözleşme ACL'i, tek cüzdan ACL'i, kalıcı kamuya açma, KMS imza kontrolü), böylece 1.174 karşılaştırmalık sıralamayı beklemeden aynı soruları yanıtlıyor. Gaz yalnız dağıtım hesabından çıkar; A ve B sadece imzalar ve okur. Her çalıştırma `artifacts/probe-<adres>.json` dosyasına kontrolleri, işlem hash'lerini, gazı ve aşama gecikmelerini yazar.

Her reddin kaynağı ayrı ayrı sınıflandırılıyor; plan bir RPC kesintisini veya iptal edilen imzayı gizlilik kanıtı saymıyor:

- **Zincir üstü ACL.** Sözleşmenin `access()` görünümü ve kanonik Zama ACL kayıt sözleşmesi (`persistAllowed`) ayrı ayrı sorgulanıp karşılaştırılıyor. Herkesin tekrar edebileceği en güçlü kanıt bu.
- **SDK reddi istemci taraflıdır.** `@zama-fhe/relayer-sdk` 0.4.1, `userDecrypt` çağrısında isteği göndermeden önce aynı ACL'i okuyup yerelde reddediyor. Bu kayda "client-side" etiketiyle giriyor, çünkü yalnızca bizim istemcimizin doğru davrandığını gösterir.
- **Protokol reddi ayrıca sınanıyor.** Aynı istek elle de gönderiliyor. Kontrol olarak A'nın birebir aynı isteği kullanılıyor: A da reddedilirse sonuç "inconclusive" yazılıyor, ACL reddi diye sunulmuyor.
- **Kanıt ve sıra bağlama.** Gerçek kanıtla birlikte değiştirilmiş açık değer, eski revizyon ve tekrar oynatma `eth_call` ile reddediliyor; revizyonun ve bekleyen kuyruğun oynamadığı ayrıca okunuyor.
- **Tutarlılık.** Zincirin doğruladığı açık değerin, yalnız A'nın gizli olarak okuduğu değere eşit olması şart.

Aşağıdaki kontrolleri tam deste sıralamasını beklemeden bitir.

1. Şifreli rastgele taş üret. Sözleşmeye ve A’ya kalıcı izin ver. B’ye izin verme. A ile başarılı çözme ve B ile yetki reddini aynı kapalı değer üzerinde kaydet. RPC kesintisi veya imza iptali yetki reddi sayılmaz.
2. Taşı kamuya aç. Önce değiştirilmiş açık değerle doğrulamayı dene. İşlem reddedilmeli ve bekleyen durum korunmalı. Ardından doğru sonuç ve kanıtla tamamla. Eski revizyonla tekrar çağrı reddedilmeli.
3. Tam masada aynı kontrolleri tekrarla. Check visibility tüm 60 yuvanın izinlerini gösterir. Ayrı bir negatif çözme testi de gerekir. Stok için test düzeneğinde henüz dağıtılmamış bir şifreli değer kullan. Canlı sözleşmeye gizli değer döndüren bir yol ekleme.

[Zama ACL](https://docs.zama.org/protocol/solidity-guides/smart-contract/acl) ve [açık çözme kılavuzunu](https://docs.zama.org/protocol/solidity-guides/smart-contract/oracle) esas al. Atılan taş tekrar ele alındığında açık kalır. Geçersiz bitiş iddiası da iddia sahibinin elini açar. Bu iki durumu demo ve onay ekranında açıkla.

## 3. Dağıtım ve maliyet kontrolü

Küçük deney geçince `npm run deploy:sepolia` ile OkeyTable dağıt. deployments altındaki adres ve işlem kaydını sakla. Kaynak kodunu explorer’da doğrula. Keeper ve web adreslerini aynı kayıttan ayarla.

**Ölçüm yapıldı, model tahmin değil artık.** Aşağıdaki sayılar `npm run test:fhevm` ile yerel mock'ta ölçüldü; `npm run cost` aynı bütçeyi bu ölçümlerden hesaplıyor ve ölçülen çalıştırmayla %0,02 içinde örtüşüyor.

| Senaryo | Ölçülen işlem sayısı |
| --- | ---: |
| Boş masayı önceden hazırlamak | 1 hazırlık + 1 gösterge + 1 anahtar üretimi + 37 sıralama = **40** |
| Hazır masada dördüncü katılımdan sonra | **1 dağıtım** |

Önceki model 81 + 3 diyordu. Fark, ölçülen **20.000.000 HCU işlem sınırından** geliyor: 34 karşılaştırma (19.686.000 HCU) kabul ediliyor, 40 karşılaştırma `HCUTransactionLimitExceeded` ile geri dönüyor. Sıralama partisi pay bırakmak için 32. Tohumlama ve dağıtım HCU'yla değil **gazla** sınırlı çıktı ve 12 Aralık 2026'da gözlenen Sepolia blokları 199.804.689 gas limiti taşıyordu, yani 105 anahtar (8,1M gas, 10.395.000 HCU) ve 57 taş birer işleme sığıyor.

| İşlem | HCU | Gas |
| --- | ---: | ---: |
| Bir paketlenmiş 128-bit anahtar | 99.000 | ~77.900 |
| Bir şifreli karşılaştır-değiştir | 579.000 | ~91.500 |
| Bir dağıtılan taş | 32 | ~90.700 |
| Sınırlı gösterge örneklemesi | 23.000 | ~215.900 |

Karşılaştırma başına 579.000 HCU, `docs/architecture.md`'nin modellediği sayının birebir aynısı. Deste hazırlığı toplam 115.961.502 gas ve 690.164.000 HCU.

**Gaz bir kısıt değil.** 12 Aralık 2026'da `eth_gasPrice` 13 wei döndü; tüm bir masa yaklaşık 1,6 nanoETH. Kötümser 1 gwei'de 0,121 ETH. Yani herhangi bir faucet damlası haftayı çıkarır. `npm run fund` bakiyeleri ve canlı gas fiyatını yazıyor, `npm run fund -- --send` tek damlayı diğer beş cüzdana yayıyor.

Dört katılım ve sözleşme dağıtımı tabloya dahil değildir. Ön hazırlık beklemeyi oyuncular gelmeden önceye taşır. İlk gösterge örneğinin kabul edildiği, işlem gruplarının küçülmediği ve hata olmadığı varsayılmıştır. Bunlar Sepolia ölçümü değildir. [HCU belgesindeki](https://docs.zama.org/protocol/solidity-guides/development-guide/hcu) devnet sınırları Sepolia garantisi sağlamaz.

- `npm run keeper -- --prepare` boş masada çalışır. Örnek KEEPER_MAX_TX=12 tek çalıştırmada 40 işlemi karşılamaz. Önce sınırlı deneme yap, sonra bütçeyi 45 civarına çıkar ve mevcut pozisyondan devam et. Bir düğüm bu kadar büyük bir partiyi reddederse keeper tahmin edip partiyi yarılayarak kabul edilen boyutu kendi bulur.
- Dördüncü katılımdan sonra `npm run keeper` normal modda sürdürülür. Aynı masaya birden fazla otomasyon bağlama. Advance ve Verify düğmelerini manuel kurtarma için kullan.
- Her aşamada işlem kimliği, gas, blok, revizyon ve süreyi kaydet. Keeper her işlemi JSON satırı olarak yazıyor, çıkışta toplam işlem, toplam gas, hata sayısı ve geçen süreyi bildiriyor; geçici hatalarda geri çekilip devam ediyor, üst üste on iki hatada duruyor. **Cüzdan imzası, kullanıcı çözmesi, kamuya açık çözme ve makbuz süreleri artık ayrı ayrı ölçülüyor:** Check visibility panelinde her biri için medyan, en yavaş ve örnek sayısı görünüyor, ayrıca her ölçüm JSON satırı olarak konsola yazılıyor. Reddedilen çağrı örnek üretmiyor, böylece iptal edilen bir imza medyanı iyileştiremez. RPC arızası ile kapasite aşımını ayır. Küçük örneklemde gerçek süreleri ve örnek sayısını raporla.
- Oyuncunun çekim, çözme ve atış döngüsü 90 saniyeye sığmalı. Gecikme süreyi tüketiyorsa sözleşme ve istemci süresini birlikte güncelleyip yeni masada tekrar test et. Sıralama kapasiteyi aşıyorsa işlem başına karşılaştırma sayısını azalt.

## 4–7. Canlı kanıt ve teslim

- Yanlış ağ, imza reddi, yenileme, cüzdan değişimi, bekleyen kanıt ve yeniden bağlanma senaryolarını dene. Eski el hesap değiştiğinde hemen temizlenmeli. Aynı işlem iki kez uygulanmamalı.
- Süre aşımında çekim gerekiyorsa yalnız bir kapalı taş çekilmeli, sonra bir taş atılmalı. Sonuç kanıtı beklerken kimse yeni hamle yapamamalı.
- Bir sözleşme tek el oynatır. Kayıt için **A**, canlı deneme için **B** kullan. Site B’ye bağlansın. A’nın adresini ve sonuç işlemini README’de tut. B biterse yeniden dağıtıp web adresini güncelleyecek bir sorumlu belirle.
- **106-Play.html** alıştırma, **106-Club.mjs** arkadaş masası içindir. Sepolia için SDK etkin Vite çıktısını (apps/web/dist) HTTPS üzerinde yayımla. Statik yayında arkadaş modu için ayrı /api/table servisi bağla veya bu modu gizle.
- [Kanıt dosyasını](sepolia-evidence.md) gerçek verilerle doldur. `npm run evidence -- --write` dağıtım kayıtlarını ve sonda çıktılarını dosyadaki üretilen bloğa yazıyor; kaydı olmayan deneyi "kayıt yok" diye bırakıyor, düşen kontrolü geçmiş gibi göstermiyor. Elle doldurulacak tablolar bloğun altında duruyor. Gizli taşlar, oturum imzaları ve özel anahtarlar loglara girmeyecek; sonda kaydı yalnız kamuya açılmış taş değerini tutuyor.
- [Video ve başvuru akışını](hackathon-tr.md) kullan. Yapay zekâ ile üretilmiş video veya ses kabul edilmiyor. Gerçek Sepolia eli tamamlanamazsa bu gereksinimi karşılanmamış olarak işaretle.
