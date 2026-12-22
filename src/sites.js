const catalog = [
  ['film', 'dizipal1607.com', /dizi[\s-]*pal/i, { links: [
    'https://t.ly/dizipalgiris', 'https://dizipal1606.com/', 'https://dizipal1603.com/',
  ], range: [1590, 1630] }],
  ['spor', 'mikispor17.com', /miki[\s-]*(?:spor|tv)/i, { links: ['https://zupi.cc/mikispor/'], range: [1, 40] }],
  ['spor', 'otobettv99.com', /oto[\s-]*bet/i, { links: ['https://ototv.ltd/'] }],
  ['spor', 'birazcikspor44.xyz', /birazcik[\s-]*spor/i],
  ['spor', 'bosssports1089.com', /boss[\s-]*sports?/i],
];

const sites = catalog.map(([category, domain, title, options = {}]) => {
  const [, site, digits, tld] = /^([a-z]+)(\d+)\.([a-z]+)$/.exec(domain);
  const seed = Number(digits);
  return {
    site, category, title, seed, links: [], range: [seed, seed + 39], ...options,
    hostname: new RegExp(`^(?:www\\.)?${site}(\\d{0,12})\\.${tld}$`),
    domainAt: (number) => `${site}${number}.${tld}`,
  };
});

function fqdn(input) {
  const domain = input.trim().toLowerCase().replace(/\.$/, '');
  const labels = domain.split('.');
  const valid = (label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label);
  if (domain.length > 253 || labels.length < 2 || !labels.every(valid) || !/^[a-z]/.test(labels.at(-1))) {
    throw new Error('Geçersiz alan adı: ' + input);
  }
  return domain;
}

export function selectSites(input = 'all') {
  const key = input.trim().replaceAll('İ', 'i').toLowerCase();
  if (key === 'all') return sites;
  const name = key === 'dizi' ? 'film' : key;
  const matches = sites.filter(({ category, site }) => category === name || site === name);
  if (matches.length) return matches;
  if (!key.includes('.')) throw new Error('Site adı, FQDN veya kategori belirtin (spor, film, all).');

  const domain = fqdn(key);
  const match = sites.find(({ hostname }) => hostname.test(domain));
  if (!match) return [{ site: domain, domain }];
  const number = Number(match.hostname.exec(domain)[1]);
  return [{ ...match, domain, start: number || undefined }];
}

export function candidates({ domain, domainAt, range }, { range: custom, domains = [] }) {
  const names = new Set(domains.map(fqdn));
  if (domain && !custom) return [...names.add(domain)];
  const [from, to] = custom ?? range;
  if (!domainAt || !Number.isSafeInteger(from) || !Number.isSafeInteger(to)
    || from < 1 || to < from || to - from >= 200) {
    throw new Error('Kayıtlı bir site için artan sırayla en fazla 200 pozitif numara belirtin.');
  }
  for (let n = to; n >= from; n--) names.add(domainAt(n));
  if (!custom) names.add(domainAt(''));
  return [...names];
}
