<p align="right">
<a href="https://www.npmjs.com/package/dnsfind"><img src="https://nodei.co/npm/dnsfind.svg?data=d" alt="dnsfind on npm"></a>
</p>

# dnsfind

Spor, film ve dizi sitelerinin güncel adreslerini terminalden bulun. Bir sitenin adresindeki numara değiştiğinde yeni numarayı bilmeniz gerekmez.

## Kurulum

[Node.js](https://nodejs.org/) 22 veya üzeri gerekir. İndirdiğiniz `.tgz` dosyasının bulunduğu klasörde terminali açıp şu komutları çalıştırın.

```sh
npm install -g ./dnsfind-1.0.4.tgz
dnsfind spor
```

Kaynak kodunu indirdiyseniz ZIP dosyasını açın ve `package.json` dosyasının bulunduğu klasörde `npm install -g .` çalıştırın.

## Hangi komutu kullanmalıyım?

| İstediğiniz sonuç | Komut |
| --- | --- |
| Spor sitelerinin güncel adresleri | `dnsfind spor` |
| Film ve dizi sitelerinin güncel adresleri | `dnsfind film` veya `dnsfind dizi` |
| Tüm kayıtlı siteler | `dnsfind all` |
| Yalnızca Mikispor | `dnsfind mikispor` |
| Yardım ve diğer seçenekler | `dnsfind --help` |

**Spor** kategorisinde Mikispor, Otobet TV, Birazcık Spor ve Boss Sports yer alır. **Film ve dizi** kategorisinde şimdilik Dizipal bulunur.

Tek bir siteyi aramak için kısa adını kullanabilirsiniz.

```sh
dnsfind otobettv
dnsfind birazcikspor
dnsfind bosssports
dnsfind dizipal
```

## Elimde eski bir adres var

Alan adını `https://` ve sonundaki `/` olmadan yazın. Örneğin eski adresiniz `https://mikispor7.com/` ise şu komutu çalıştırın.

```sh
dnsfind mikispor7.com
```

dnsfind bu numaradan başlayarak çalışan adresi arar. Sadece yazdığınız alan adının IP adreslerini görmek için `dnsfind mikispor7.com --scan` kullanın. Kayıtlı olmayan alan adlarında yalnızca DNS sorgusu yapılır.

## Adresler nasıl bulunuyor?

`dnsfind spor` dört siteyi aynı anda kontrol eder. Her site için son bilinen numarayı ve bir sonrakini dener. İkisi de çalışmazsa sonraki numaralara geçer. Bir sonraki spor adresi de çalışıyorsa numarayı artırarak devam eder. Arama, site başına en fazla 40 numara ve toplam 10 saniye ile sınırlıdır.

dnsfind, bulduğu IP adresine HTTPS ile bağlanır ve sayfa başlığını kontrol eder. Kategori veya site adıyla arama yaptığınızda daha yeni bir numara bulursa sonraki aramalar için bilgisayarınıza kaydeder. Numaralı bir adresle yaptığınız arama bu kaydı değiştirmez.

## Sonuçları nasıl okuyabilirim?

- **Bağlantı görünüyorsa** adresi terminalden açabilir veya tarayıcınıza kopyalayabilirsiniz.
- **Adres bulunamadı** mesajı, arama sırasında çalışan bir adresin doğrulanamadığını gösterir.
- **Zaman aşımı** görürseniz bağlantınızı kontrol edip komutu tekrar çalıştırın.

Bir bağlantı tarayıcınızda açılmıyorsa `dnsfind spor --dns system` ile bilgisayarınızın DNS ayarlarını kullanarak tekrar deneyin. Otomatik modda spor sitelerine bağlantı kurulamazsa dnsfind alan adını Google Public DNS’e de sorabilir.

Ayrıntılar için `dnsfind spor --json` kullanın. Sonuçta `browser-check` yazıyorsa site tarayıcı doğrulaması istemiştir ve dnsfind sayfanın içeriğini doğrulayamamıştır.
