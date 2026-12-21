<p align="right">
<a href="https://www.npmjs.com/package/dnsfind"><img src="https://nodei.co/npm/dnsfind.svg?data=d" alt="dnsfind on npm"></a>
</p>

# dnsfind

Dizipal ve Mikispor’un güncel adreslerini terminalden bulun. `dnsfind`, DNS kayıtlarını ve HTTPS yönlendirmelerini kontrol eder. Giriş bağlantısından adres bulamazsa numaralı alan adlarını tarar.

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
