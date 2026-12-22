export const MAX_NUMBER = 999_999_999_999;

const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

export function parseSeries(input) {
  const domain = input.toLowerCase().replace(/\.$/, '');
  const labels = domain.split('.');
  if (domain.length > 253 || /[^a-z0-9.-]/.test(domain) || labels.length < 2 ||
      !labels.every((label) => LABEL.test(label)) || !/^[a-z]/.test(labels.at(-1))) {
    throw new Error('Tam bir alan adı girin. Örnek dnsfind mynet34.com');
  }

  const www = labels.length > 2 && labels[0] === 'www' ? labels.shift() + '.' : '';
  const [label, ...rest] = labels;
  const suffix = rest.join('.');
  const digits = label.match(/[0-9]+$/)?.[0] ?? '';
  const prefix = label.slice(0, label.length - digits.length);
  const first = digits ? Number(digits) : 1;
  if (digits.length > 12 || prefix.length === 63 || www.length + prefix.length + suffix.length + 2 > 253) {
    throw new Error('Bu alan adından numaralı bir seri oluşturulamıyor.');
  }

  return {
    key: `${www}${prefix}.${suffix}`,
    first,
    domainAt(number) {
      const numbered = prefix + String(number).padStart(digits.length, '0');
      const domain = `${www}${numbered}.${suffix}`;
      if (numbered.length <= 63 && domain.length <= 253) return domain;
    },
  };
}
