# dnsfind

Numaralı alan adı serilerini terminalden DNS ile sorgulayın. Node.js ve .NET sürümlerinde aynı komutlar geçerlidir.

## Kurulum

Node.js 22 veya üzeri ile npm sürümünü global kurun.

```sh
npm install -g dnsfind
```

.NET 10 SDK ile NuGet sürümünü global araç olarak kurun.

```sh
dotnet tool install --global dnsfind
```

Her iki paket de `dnsfind` komutunu kurar. macOS ve Windows’ta kullanmak istediğiniz sürümü seçip ilgili kurulum komutunu çalıştırın.

## Kullanım

| Komut | Yerel kayıt yokken davranış |
| --- | --- |
| `dnsfind` | Spor ve film/dizi dahil katalogdaki tüm kategorilerin alan adı serilerini arar. |
| `dnsfind mynet.com` | Sırasıyla `mynet1.com`, `mynet2.com`, `mynet3.com` ve sonraki adresleri sorgular. |
| `dnsfind mynet34.com` | Sırasıyla `mynet34.com`, `mynet35.com`, `mynet36.com` ve sonraki adresleri sorgular. |

Tek argüman olarak tam alan adı (FQDN) girin. `spor` ve `film` kategori adları ile `https://` içeren adresler geçersizdir. Her seri için aramada DNS kaydı bulunan en yüksek numaralı adres yazdırılır. Arama, seri başına 40 aday ve 10 saniyeyle sınırlıdır.

## Kaldığınız yerden devam etme

`mynet.com` ve `mynet34.com` aynı yerel kaydı kullanır. Son bulunan adres `mynet34.com` ise bir sonraki `dnsfind mynet.com` çağrısı 34’ü tekrar sorgular ve 35, 36 diye devam eder. `dnsfind mynet50.com` derseniz ilk sorgu 50 için yapılır. Kayıt yalnızca daha yüksek bir numara başarıyla çözümlendiğinde güncellenir. Başarısız sorgular ve zaman aşımları kaydı değiştirmez.

Argümansız çalıştırmada her seri kendi kaydından devam eder. Node.js ve .NET sürümleri aynı bilgisayarda aynı yerel kayıtları kullanır.

> Bu proje, DNS protokolünün nasıl çalıştığını ve alan adlarının nasıl çözümlendiğini uygulamalı olarak öğrenmek amacıyla geliştirilmiştir. Bir alan adının DNS üzerinden çözümlenmesi, ilgili sitenin güvenli veya içeriğinin yasal olduğunu garanti etmez. Aracı yürürlükteki mevzuata uygun kullanmak kullanıcının sorumluluğundadır.
