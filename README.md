# dnsfind

Dizipal ve Mikispor’un güncel giriş adreslerini bulur. Giriş bağlantılarındaki HTTPS yönlendirmelerini izler ve son adresin IPv4 (A) veya IPv6 (AAAA) kaydını doğrular.

## Komut satırı

Node.js 22 veya üzeri gerekir. Proje klasöründe `npm install -g .` çalıştırdıktan sonra komutu her klasörden kullanabilirsiniz.

```sh
dnsfind
dnsfind mikispor
dnsfind dizipal
dnsfind mikispor --json
```

`dnsfind` kayıtlı tüm siteleri kontrol eder ve her başarılı sonuç için site adıyla URL’yi yazar. Site adı verilirse yalnızca o sitenin URL’sini yazar. Bir adres doğrulanamazsa komut hata durumuyla çıkar, varsa diğer sitelerin sonuçlarını da gösterir. Yönlendirme hedefi Cloudflare doğrulama sayfası gösteriyorsa DNS kaydı doğrulanan adres listelenebilir. JSON çıktısında hedefin HTTP durumunu `httpStatus` alanında görebilirsiniz.

Varsayılan `auto` modu önce Kablonet DNS’ini dener, yanıt alamazsa sistem DNS’ine geçer. `--dns kablonet` yalnızca Kablonet’i, `--dns system` doğrudan sistem DNS’ini kullanır. `--server IP` ile özel DNS sunucusu seçebilirsiniz. [Kablonet DNS adresleri](https://www.hostlar.com.tr/yazi/turk-dns-saglayicilari-ve-ozellikleri-nelerdir/)

## DNS aday taraması

`--scan`, DNS kaydı olan alan adı adaylarını listeler. Varsayılan aralıklar `dizipal1590.com`–`dizipal1630.com` ve `mikispor1.com`–`mikispor40.com` şeklindedir. Numarasız alan adları da taranır. `--from N --to N` bir sitenin numara aralığını değiştirir. `--domain` ek aday belirtir ve tekrarlanabilir. Bu seçenekler aday taramasını açar.

```sh
dnsfind dizipal --scan --from 1620 --to 1660 --dns system
dnsfind mikispor --scan --json
```

## JavaScript

Paketi projenize `npm install /projenin/tam/yolu/dnsfind` ile ekleyebilirsiniz.

```js
import { findCurrentSites, findSites } from 'dnsfind';

const current = await findCurrentSites({ site: 'mikispor' });
console.log(current.results[0].url);

const candidates = await findSites({ site: 'mikispor', range: [10, 45] });
console.log(candidates.results.filter(({ status }) => status === 'resolved'));
```

Her iki işlev de kullanılan DNS kaynağını `source` alanında bildirir. Başarılı sonuçlarda `status` değeri `resolved` olur. `findCurrentSites` yönlendirme hedefi bulunamazsa `not-found` döndürür. DNS yanıtında adres kaydı yoksa `no-address`, sorgu başarısızsa `error` kullanılır. DNS hatalarının ayrıntıları `errors.A` ve `errors.AAAA` alanlarındadır.
