import fs from 'node:fs';
import path from 'node:path';

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (/\.(ts|tsx|js|mjs|json)$/.test(entry.name)) {
      const text = fs.readFileSync(full, 'utf8');
      if (text.includes('\u00E0\u00B2') || text.includes('\u00E2\u20AC')) {
        try {
          const fixed = text.replace(/[\u0080-\u00FF]{2,}/g, (seq) => {
            try {
              const decoded = Buffer.from(seq, 'latin1').toString('utf8');
              return decoded.includes('\uFFFD') ? seq : decoded;
            } catch {
              return seq;
            }
          });
          if (fixed !== text) {
            fs.writeFileSync(full, fixed, 'utf8');
            console.log('[REPAIRED]', full);
          }
        } catch {}
      }
    }
  }
}
walk('src');