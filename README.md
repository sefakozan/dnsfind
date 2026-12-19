# dnsfind

Dizipal ve Mikispor için numaralı alan adı adayları üretir ve DNS üzerinden IPv4 (A) ve IPv6 (AAAA) kayıtlarını sorgular. DNS kaydı, sitenin tarayıcıda açıldığını veya siteyi kimin işlettiğini doğrulamaz.

## Komut satırı

Node.js 22 veya üzeri gerekir. Paket harici bağımlılık kullanmaz. Proje klasöründe çalıştırın.

```sh
node src/cli.js
node src/cli.js mikispor --json
node src/cli.js dizipal --from 1620 --to 1660 --dns system
node src/cli.js mikispor --dns kablonet
node src/cli.js dizipal --domain dizipal.bid --server 1.1.1.1
```

Komutu her klasörden kullanmak için proje klasöründe `npm install -g .` çalıştırın. Ardından `dnsfind mikispor --json` ile tarama yapabilir, `dnsfind --help` ile seçenekleri görebilirsiniz.

Varsayılan aralıklar `dizipal1590.com`–`dizipal1630.com` ve `mikispor1.com`–`mikispor40.com` şeklindedir. Numarasız `dizipal.com` ve `mikispor.com` da ilgili taramaya eklenir. `--from N --to N` ile bir sitenin aralığını değiştirebilir, `--domain` seçeneğini tekrarlayarak başka adaylar ekleyebilirsiniz.

Varsayılan `auto` modu önce Kablonet için listelenen `62.248.80.161` ve `62.248.80.162` adresleriyle bir deneme sorgusu yapar. Deneme başarısız olursa sistem DNS’ine geçer ve kullanılan kaynağı bildirir. `--dns kablonet` sistem DNS’ine geçişi kapatır. `--dns system` doğrudan sistem DNS’ini kullanır. [Kablonet DNS adresleri](https://www.hostlar.com.tr/yazi/turk-dns-saglayicilari-ve-ozellikleri-nelerdir/)

## JavaScript

Paketi kendi projenize `npm install /projenin/tam/yolu/dnsfind` ile ekleyebilirsiniz.

```js
import { findSites } from 'dnsfind';

const scan = await findSites({
  site: 'mikispor',
  range: [10, 45],
  dns: 'auto',
});

console.log(scan.source, scan.servers);
console.log(scan.results.filter(({ status }) => status === 'resolved'));
```

`findSites` ve `--json` çıktısında her aday için `domain`, `ipv4`, `ipv6` ve `status` bulunur.

- `resolved` — A veya AAAA kaydı bulundu.
- `no-address` — DNS yanıtında A ve AAAA kayıtları bulunamadı.
- `error` — Adres bilgisi alınamadı ve en az bir sorgu hata verdi.

Sorgu hataları `errors.A` ve `errors.AAAA` alanlarında gösterilir. Otomatik mod sistem DNS’ine geçtiğinde `fallbackReason` alanı Kablonet sorgusunun hata kodunu içerir.
