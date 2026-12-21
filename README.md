<p align="right">
<a href="https://www.npmjs.com/package/dnsfind"><img src="https://nodei.co/npm/dnsfind.svg?data=d" alt="dnsfind on npm"></a>
</p>

# dnsfind

Dizipal ve Mikispor’un güncel adreslerini terminalden bulun. `dnsfind` önce son kayıtlı numarayı ve bir sonrakini DNS ve HTTPS üzerinden kontrol eder.

## Kurulum

Node.js 22 veya üzeri gerekir.

```sh
npm install -g dnsfind
```

Global kurulum yapmadan denemek için `npx dnsfind all` komutunu kullanın.

## Kullanım

```sh
dnsfind all
dnsfind dizipal
dnsfind mikispor
dnsfind mikispor --json
```

`dnsfind all` kayıtlı tüm siteleri arar. Site adı verirseniz arama o siteyle sınırlanır. Terminalde bulunan adresler listelenir. Yardım için `dnsfind`, DNS ve bağlantı ayrıntıları için `--json` kullanın. Devam eden aramayı `Ctrl+C` ile durdurabilirsiniz.

## Arama ve kayıt

Örneğin `dnsfind dizipal` ilk çalıştırmada 1607 ve 1608’i kontrol eder. 1608’i bulursa kaydeder ve sonraki çalıştırmada 1608 ile 1609’u dener. Adres bulunamazsa numaraları atlamadan küçük gruplar halinde ilerler, ardından giriş bağlantılarını dener. Komut site başına en fazla 40 numarayı tarar. Ağ kontrollerinin toplam süre sınırı 10 saniyedir. Sonuç bulunamazsa çıkış kodu 1 olur.

DNS kaydı tek başına yeterli değildir. Site başlığı doğrulanırsa `--json` çıktısında `resolved` görünür. Cloudflare tarayıcı doğrulaması isterse aday adres kaydedilir ve çıktıda `browser-check` görünür. Bu durumda sayfa içeriği doğrulanamamıştır. `--scan` ve özel aralık taramaları kayıtlı numarayı değiştirmez.

Numaralar her site için ayrı dosyada saklanır. Windows’ta `%LOCALAPPDATA%\dnsfind`, macOS’ta `~/Library/Caches/dnsfind` kullanılır. `XDG_CACHE_HOME` tam yol olarak ayarlanmışsa öncelik bu dizinin altındaki `dnsfind` klasöründedir.

## JavaScript kütüphanesi

```sh
npm install dnsfind
```

```js
import { findCurrentSites } from 'dnsfind';

const { results } = await findCurrentSites({ site: 'mikispor' });
console.log(results[0].url ?? 'Adres bulunamadı.');
```

Tüm siteleri aramak için `findCurrentSites()` kullanın. Belirli bir aralıktaki DNS kayıtlarını listelemek için `findSites({ site: 'dizipal', range: [1600, 1620] })` kullanabilirsiniz.
