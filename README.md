# dnsfind

Dizipal ve Mikispor’un açılan güncel giriş adreslerini arar. Bir adresin sonuç olarak gösterilmesi için IPv4 (A) veya IPv6 (AAAA) kaydı bulunmalı ve HTTPS isteği siteye ait bir HTML sayfası açmalı.

## Komut satırı

Node.js 22 veya üzeri gerekir. Paketi npm üzerinden global olarak kurabilirsiniz.

```sh
npm install -g dnsfind
dnsfind --version
dnsfind
dnsfind all
dnsfind mikispor
dnsfind dizipal
dnsfind mikispor --json
```

`dnsfind` kullanım yardımını gösterir. `dnsfind all` kayıtlı tüm siteleri paralel arar ve bulduğu adresleri sırayla bekletmeden yazdırır. Site adı verilirse yalnızca o site aranır.

Paket önce giriş yönlendirmelerini ve hedefin DNS kaydını kontrol eder. Bilinen bir yönlendirme Cloudflare doğrulamasına ulaşırsa adres `browser-check` olarak görünür ve tarayıcıda açılabilir. Tek başına DNS kaydı bulunan veya doğrulama ekranı gösteren tarama adayları sonuç sayılmaz.

Yönlendirmeden adres bulunamazsa paket son bilinen numaradan başlayarak `.com` adreslerini artan sırayla tarar. İlk çalıştırmada Dizipal 1607, Mikispor 16 ile başlar. Bir tarama grubu boş kalırsa arama sonraki numaradan devam eder. Açılan adaylar arasından o gruptaki en yüksek numara seçilir ve sonraki çalışma için kaydedilir. Aramayı `Ctrl+C` ile durdurabilirsiniz.

URL’ler aynı sütunda ve altı çizili görünür. Apple Terminal’de `⌘` tuşuna basılı tutup URL’ye çift tıklayın. OSC 8 destekleyen terminallerde URL, terminalin bağlantı açma hareketiyle açılır. [Apple Terminal klavye kestirmeleri](https://support.apple.com/guide/terminal/trmlshtcts/mac)

`--json` ile bulunan adreslerin HTTP durumunu (`httpStatus`) ve arama yöntemini (`method`) görebilirsiniz.

Varsayılan `auto` ve `--dns kablonet` önce Kablonet DNS’ini dener, yanıt alamazsa sistem DNS’ine geçer. `--dns system` doğrudan sistem DNS’ini kullanır. `--server IP` ile özel DNS sunucusu seçebilirsiniz. [Kablonet DNS adresleri](https://www.hostlar.com.tr/yazi/turk-dns-saglayicilari-ve-ozellikleri-nelerdir/)

## DNS aday taraması

`--scan`, DNS kaydı olan alan adı adaylarını listeler. Varsayılan aralıklar `dizipal1590.com`–`dizipal1630.com` ve `mikispor1.com`–`mikispor40.com` şeklindedir. Numarasız alan adları da taranır. `--from N --to N` bir sitenin numara aralığını değiştirir. `--domain` ek aday belirtir ve tekrarlanabilir. Bu seçenekler aday taramasını açar.

```sh
dnsfind dizipal --scan --from 1620 --to 1660 --dns system
dnsfind mikispor --scan --json
```

## JavaScript

Paketi projenize `npm install dnsfind` ile ekleyebilirsiniz.

```js
import { findCurrentSites, findSites } from 'dnsfind';

const current = await findCurrentSites({ site: 'mikispor' });
console.log(current.results[0].url);

const candidates = await findSites({ site: 'mikispor', range: [10, 45] });
console.log(candidates.results.filter(({ status }) => status === 'resolved'));
```

JavaScript API’si varsayılan olarak bir tarama grubu dener. Sonuca kadar aramak için `keepSearching: true` verilebilir. Her iki işlev de kullanılan DNS kaynağını `source` alanında bildirir. Başarılı sonuçlarda `status` değeri `resolved` olur. `findCurrentSites` açılan bir sayfa bulamazsa `not-found` döndürebilir. DNS yanıtında adres kaydı yoksa `no-address`, sorgu başarısızsa `error` kullanılır. DNS hatalarının ayrıntıları `errors.A` ve `errors.AAAA` alanlarındadır.
