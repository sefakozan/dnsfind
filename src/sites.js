const catalog = [
  ['film', 'dizipal1607.com', /dizi[\s-]*pal/i, [
    'https://t.ly/dizipalgiris', 'https://dizipal1606.com/', 'https://dizipal1603.com/',
  ]],
  ['spor', 'mikispor17.com', /miki[\s-]*(?:spor|tv)/i, ['https://zupi.cc/mikispor/']],
  ['spor', 'otobettv99.com', /oto[\s-]*bet/i, ['https://ototv.ltd/']],
  ['spor', 'birazcikspor44.xyz', /birazcik[\s-]*spor/i],
  ['spor', 'bosssports1089.com', /boss[\s-]*sports?/i],
];

const sites = catalog.map(([category, domain, title, links = []]) => {
  const [, site, digits, tld] = /^([a-z]+)(\d+)\.([a-z]+)$/.exec(domain);
  return {
    site, category, title, seed: Number(digits), links,
    hostname: new RegExp(`^(?:www\\.)?${site}(\\d{0,12})\\.${tld}$`),
    domainAt: (number) => `${site}${number}.${tld}`,
  };
});

export function selectSites(category) {
  const matches = sites.filter((site) => site.category === category);
  if (!matches.length) throw new Error('Geçerli arama komutları dnsfind spor ve dnsfind film.');
  return matches;
}
