<p align="right">
<a href="https://www.npmjs.com/package/dnsfind"><img src="https://nodei.co/npm/dnsfind.svg?data=d" alt="npm üzerinde dnsfind"></a>
</p>

# dnsfind | Dizipal ve Canlı Maç Siteleri İçin Adres Arama

**Dizipal** ve **canlı maç yayını sitelerinin** güncel adreslerini terminalden arayın. `dnsfind` komutu kayıtlı siteleri kontrol eder. Elinizde eski bir adres varsa alan adını yazarak da arayabilirsiniz.

![Terminal Görünüm](https://raw.githubusercontent.com/sefakozan/dnsfind/v3.0.6/docs/cli.png)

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

Kurulu sürümü görmek için `dnsfind -v` veya `dnsfind --version` çalıştırın.

| Komut | İlk aramada ne yapar? |
| --- | --- |
| `dnsfind` | Dizipal ve canlı maç siteleri dahil tüm kayıtlı siteleri kontrol eder. |
| `dnsfind mynet.com` | Sırasıyla `mynet1.com`, `mynet2.com`, `mynet3.com` ve sonraki adresleri sorgular. |
| `dnsfind mynet34.com` | Sırasıyla `mynet34.com`, `mynet35.com`, `mynet36.com` ve sonraki adresleri sorgular. |

Belirli bir adresi aramak için yalnızca alan adını yazın. Örneğin adresiniz `https://mynet34.com/` ise `dnsfind mynet34.com` çalıştırın. Program, denediği adreslerden bulduğu en yüksek numaralı adresi gösterir.

## Sonraki arama nereden başlar?

dnsfind son bulduğu adresi hatırlar. Örneğin daha önce `mynet34.com` bulunduysa, bir sonraki `dnsfind mynet.com` aramasında 34’ü yeniden kontrol eder ve 35, 36 diye ilerler. Aramaya daha ileriden başlamak için `dnsfind mynet50.com` gibi bir adres yazabilirsiniz.

Daha yeni bir adres bulunduğunda sonraki arama o numaradan başlar. Yeni bir adres bulunamazsa önceki kayıt korunur. Node.js ve .NET sürümleri aynı bilgisayarda bu kaydı ortak kullanır.

## Kullanım uyarısı

Bu proje, DNS protokolünün nasıl çalıştığını ve alan adlarının nasıl çözümlendiğini uygulamalı olarak öğrenmek amacıyla geliştirilmiştir. Bir alan adının DNS üzerinden çözümlenmesi, ilgili sitenin güvenli veya içeriğinin yasal olduğunu garanti etmez. Aracı yürürlükteki mevzuata uygun kullanmak kullanıcının sorumluluğundadır.
