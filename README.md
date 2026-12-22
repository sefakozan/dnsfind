<p align="right">
<a href="https://www.npmjs.com/package/dnsfind"><img src="https://nodei.co/npm/dnsfind.svg?data=d" alt="dnsfind on npm"></a>
</p>

# dnsfind

dnsfind, **canlı maç** ve **film/dizi** sitelerinin güncel adreslerini terminalde gösterir. Adresler değiştiğinde aynı komutu tekrar çalıştırmanız yeterli.

## Kurulum

[Node.js](https://nodejs.org/) 22 veya üzeri gerekir. Terminalde şu komutu çalıştırın.

```sh
npm install -g dnsfind
```

## Kullanım

### Canlı maç siteleri

```sh
dnsfind spor
```

### Film ve dizi siteleri

```sh
dnsfind film
```

Sonuçlarda görünen bağlantıyı terminalden açın veya tarayıcınıza kopyalayın.

## Adresler nasıl bulunuyor?

dnsfind seçtiğiniz kategorideki siteleri aynı anda kontrol eder. Her site için son bilinen numarayı ve bir sonrakini dener. İkisi de çalışmazsa sonraki numaralara geçer. Canlı maç sitelerinde bir sonraki adres de çalışıyorsa numarayı artırarak aramaya devam eder.

dnsfind, bulduğu adrese HTTPS ile bağlanıp sayfa başlığını kontrol eder. Daha yeni bir adres bulduğunda numarasını bilgisayarınıza kaydeder ve sonraki aramaya oradan başlar. Arama, site başına en fazla 40 numara ve toplam 10 saniye ile sınırlıdır.
