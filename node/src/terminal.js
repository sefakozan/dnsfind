import { env, stderr, stdout } from 'node:process';

const groups = [['film', 'Film/Dizi'], ['spor', 'Canlı Maç']];
const reset = '\x1b[0m';
const oscStart = '\x1b]8;;';
const oscEnd = '\x1b\\';
const interactive = stdout.isTTY && env.TERM !== 'dumb';

export async function withSearchStatus(search) {
  if (!interactive || !stderr.isTTY) return search();

  const label = 'Aranıyor';
  const frames = '⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏';
  const color = !env.NO_COLOR;
  let index = 0;
  function draw() {
    const frame = frames[index] + ' ' + label;
    stderr.write('\r' + (color ? '\x1b[90m' + frame + reset : frame));
    index = (index + 1) % frames.length;
  }

  draw();
  const timer = setInterval(draw, 100).unref();
  try {
    return await search();
  } finally {
    clearInterval(timer);
    stderr.write('\r' + ' '.repeat(label.length + 2) + '\r');
  }
}

export function formatResults(results) {
  if (!interactive) {
    return results.map(({ domain }) => domain).join('\n') + '\n';
  }

  const appleTerminal = env.TERM_PROGRAM === 'Apple_Terminal';
  function link(domain) {
    const url = 'https://' + domain;
    // Terminal.app uses its native URL action on the visible address.
    return appleTerminal ? url : oscStart + url + oscEnd + '\x1b[4m' + url + reset + oscStart + oscEnd;
  }

  const sections = [];
  for (const [category, title] of groups) {
    const domains = results.filter((result) => result.category === category);
    if (domains.length) {
      const heading = '\x1b[1m' + title + reset;
      sections.push([heading, ...domains.map(({ domain }) => '- ' + link(domain))].join('\n'));
    }
  }
  const single = results.filter(({ category }) => !category).map(({ domain }) => link(domain));
  if (single.length) sections.push(single.join('\n'));
  return '\n' + sections.join('\n\n') + '\n\n';
}
