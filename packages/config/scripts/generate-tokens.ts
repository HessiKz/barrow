import { colors } from '../src/colors';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const lines: string[] = [':root {'];

for (const [group, scale] of Object.entries(colors)) {
  if (typeof scale === 'string') {
    lines.push(`  --${group}: ${scale};`);
  } else {
    for (const [shade, hex] of Object.entries(scale as Record<string, string>)) {
      lines.push(`  --${group}-${shade}: ${hex};`);
    }
  }
}

lines.push('}');

const css = lines.join('\n') + '\n';
const here = dirname(fileURLToPath(import.meta.url));
writeFileSync(join(here, '..', 'src', 'tokens.css'), css);
console.log('tokens.css generated');
