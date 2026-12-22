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

export function selectSites(input) {
  const matches = sites.filter(({ category }) => category === input);
  if (matches.length) return matches;

  const domain = typeof input === 'string' ? input.toLowerCase().replace(/\.$/, '') : '';
  const labels = domain.split('.');
  const validLabel = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
  if (domain.length > 253 || labels.length < 2 ||
      !labels.every((label) => validLabel.test(label)) || !/^[a-z]/.test(labels.at(-1))) {
    throw new Error('dnsfind spor, dnsfind film veya tam bir alan adı girin.');
  }

  const known = sites.find(({ hostname }) => hostname.test(domain));
  if (known) {
    const [, digits] = known.hostname.exec(domain);
    return [{ ...known, domain, start: Number(digits) }];
  }

  const www = labels.length > 2 && labels[0] === 'www' ? 'www.' : '';
  const [label, ...suffixLabels] = domain.slice(www.length).split('.');
  const numbered = /^([a-z0-9-]*[a-z-])(\d{1,12})$/.exec(label);
  const prefix = numbered?.[1] ?? label;
  const digits = numbered?.[2] ?? '';
  const suffix = suffixLabels.join('.');
  const root = suffix.replaceAll('.', '\\.');
  const hostname = new RegExp(`^(?:www\\.)?${prefix}(\\d{0,12})\\.${root}$`);
  const brand = prefix.replace(/[^a-z0-9]/g, '');
  if (!brand) throw new Error('Geçerli bir alan adı girin.');
  return [{
    site: domain, domain, start: Number(digits), links: [], hostname,
    title: new RegExp([...brand].join('[\\s._-]*'), 'i'),
    domainAt: numbered
      ? (number) => {
          const label = prefix + String(number).padStart(digits.length, '0');
          const candidate = `${www}${label}.${suffix}`;
          if (label.length <= 63 && candidate.length <= 253) return candidate;
        }
      : undefined,
  }];
}
