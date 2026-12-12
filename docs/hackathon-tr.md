# 106 için yarışma planı

[Zama Season 5 duyurusu](https://www.zama.org/post/zama-developer-program-mainnet-season-5-confidential-gaming) ve [başvuru formu](https://forms.zama.org/zama-developer-program-mainnet-season-5-confidential-gaming) 14 Aralık 2026 23.59 AOE son tarihini veriyor. Türkiye’de **15 Aralık 2026 saat 14.59**. Toplam ödül 5.000 cUSDT. Jüri oynanışı, gizliliğin tasarımını, adaleti, çalışan ürünü, demoyu ve kod kalitesini değerlendiriyor. Resmî bir puan ağırlığı varsaymıyoruz.

## Ana fikir

Bir taşın yolculuğunu izlet. Stoktayken değeri kapalı, çekildiğinde yalnızca sahibinin okuyabildiği bir taş, atıldığında herkesin doğrulayabildiği bir sonuç. Sol oyuncu aldığında masa bu bilgiyi unutmuyor. Bu örnek açık blokzincirde Okey oynamanın zorluğunu tek hamlede anlatıyor.

## Yerel deneme

Tek kişilik eğitim için `106-Play.html` dosyasını aç. Arkadaş masası için Node 22.18+ ile `node 106-Club.mjs` çalıştır. Bilgisayarda http://127.0.0.1:4173 adresini aç. Farklı cihazlar için README içindeki yerel ağ ayarlarını kullan. Boş koltukları botlarla doldurabilirsin. Arkadaş masasında sunucu dağıtımı görebilir.

Yerel EVM denemesinde iki motor aynı 43 hamlelik maçta aynı sonuca ulaştı. Şeffaf test sözleşmesini ve arkadaş masasını Sepolia demosundan ayrı göster. Yeni sıralama modelinin tahmini kurulum maliyeti 83 işlem. Gerçek ağ ölçümü bekleniyor.

## Öncelik sırası

1. Gerçek Zama paketlerini kur, kontratı derle. Önce gösterge için zincir RNG ve açık kanıt turunu tamamla. Küçük bir sıralama çağrısında gerçek gas, işlem süresi ve HCU sınırını doğrula.
2. Tam desteyi önceden hazırla. Dört cüzdanla 15/14/14/14 dağıtımı kaydet. İki tarayıcıda aynı bloktaki izinleri göster. Başka bir oyuncunun kapalı taşına erişim denemesinin yetki nedeniyle reddedildiğini doğrula. RPC hatası gizlilik kanıtı sayılmaz.
3. Bir maçta kapalıdan çek, atılanı al, zaman aşımını çalıştır ve geçerli bir bitiş yap. Explorer bağlantılarını kaydet. Arayüz ile kontrat sonucunu karşılaştır.
4. Açık kaynak deposunu, README dosyasını, canlı siteyi, kontrat adresini, gerçek kişi tarafından sunulan üç dakikalık videoyu ve X paylaşımını hazırla. Formu gönder. Video veya ses için yapay zekâ kullanma.

## Üç dakikalık çekim planı

| Süre | Gösterilecek an |
| --- | --- |
| 0–20 sn | Tek hamlelik eğitimde sarı 4’ü at. Ekrana Practice yaz. |
| 20–60 sn | Sepolia’da aynı masayı iki cüzdandan aç. Bir izleyicinin zincirde gördüğü veriyi oyuncunun eliyle karşılaştır. |
| 60–105 sn | Kapalı bir taş çek. Taşı atmadan önce ve attıktan sonra görünürlüğünü göster. Beklemeleri kestiğinde gerçek süreyi ekranda belirt. |
| 105–145 sn | Sol oyuncu taşı alsın. Gösterge, 106 benzersiz fiziksel kimlik ve aynı taşın neden iki kez çekilemediğini kısaca anlat. |
| 145–180 sn | Kazanan eli ve sonuç işlemini göster. Canlı adres ve kaynak kodla bitir. |

## İngilizce açılış önerisi

“Here are two players looking at the same public blockchain. They agree on whose turn it is and how many tiles are left. Can either one read the other player's rack? Let's follow a single tile from the stock to the discard pile.”

## X taslağı

“106 brings Turkish Okey to a four-seat digital table. Follow one tile from a hidden draw to a public discard, and see how the game checks a winning hand. Try the one-turn lesson first.”

Canlı demo, kaynak kodu ve doğrulanmış maç bağlantılarını yayın öncesinde ekle. Gerçek ağ kanıtı olmayan özellikleri geliştirme aşamasında olarak işaretle.
