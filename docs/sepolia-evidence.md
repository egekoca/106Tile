# Sepolia doğrulama kaydı

**Durum — Gerçek ağ testi henüz yapılmadı.** Bu dosya [entegrasyon planı](entegrasyon-plani.md) için kayıt şablonudur. Yalnız herkese açık kanıtları ekle.

Aşağıdaki bölüm `npm run evidence -- --write` ile üretilir: `deployments/11155111.json` ve `artifacts/probe-*.json` dosyalarını okur, elle yazılan kısımlara dokunmaz. Kaydı olmayan deneyi "kayıt yok" diye yazar; düşen kontrolü geçmiş gibi göstermez. Elle doldurulan tablolar bu bloğun altındadır.

<!-- generated:start -->

### Dağıtılan masalar

Kayıt yok. `npm run deploy:sepolia` çalıştırılmadı.

### İki cüzdan, tek şifreli taş

Kayıt yok. `npm run probe:sepolia` çalıştırılmadı. Bu deney bitmeden gizlilik hakkında bir iddia yazılmayacak.

<!-- generated:end -->

## Elle doldurulacak kayıtlar

| Kayıt | Değer veya bağlantı |
| --- | --- |
| Tarih, kaynak kod sürümü ve ağ kimliği | — |
| Solidity, FHEVM ve SDK sürümleri | — |
| A masası, doğrulanmış kod ve dağıtım işlemi | — |
| B masası, hazır durum ve canlı site | — |
| Masaüstü ve mobil cihaz, tarayıcı sürümü | — |

| Deney | Beklenen sonuç | Durum ve kanıt bağlantısı |
| --- | --- | --- |
| Gösterge ve sıralama | Doğrulanmış normal gösterge, kesintiden sonra devam | — |
| Dört ayrı cüzdan | 15/14/14/14, stok 48 | — |
| Kendi kapalı taşı | Yetkili çözme başarılı | — |
| Aynı kapalı taş, başka cüzdan | Yetki reddi | — |
| Stok ve ara değerler | Yetki reddi | — |
| Kapalı çekim, atış ve sol oyuncudan alma | Açılan taş artık herkese açık | — |
| Bozuk kanıt ve eski revizyon | İkisi de reddedildi, durum değişmedi | — |
| Süre aşımı ve tekrar bağlanma | Tek otomatik atış ve doğru sıra | — |
| Hesap değişimi | Eski el anında temizlendi | — |
| Bitiş | Result olayı ve 14 taş doğrulandı | — |

Her aşama için işlem sayısı, toplam gas, süre ve örnek sayısını ekle. İmza, kullanıcı çözmesi ve kamuya açma gecikmelerini ayrı ölç. Gizli değer veya imza içeren ham çıktıları paylaşma.
