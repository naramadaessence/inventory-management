// Supabase runs API requests with pg_safeupdate, which refuses any DELETE or
// UPDATE without a WHERE clause — also inside SECURITY DEFINER functions.
// Plain Postgres (and PGlite) allows them, so this checks the SQL itself:
// for the latest definition of every function in migrations/, each DELETE /
// UPDATE statement must have a WHERE. Regression for ISSUE-027
// (submit_return: "DELETE requires a WHERE clause").

import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const DIR = join(process.cwd(), 'migrations');

function latestFunctionBodies() {
  const latest = new Map();
  const files = readdirSync(DIR).filter(f => f.endsWith('.sql')).sort();
  for (const file of files) {
    const sql = readFileSync(join(DIR, file), 'utf8');
    const re = /CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+(?:public\.)?(\w+)\s*\(([\s\S]*?)\$\$([\s\S]*?)\$\$/gi;
    let m;
    while ((m = re.exec(sql))) {
      // Key by name + parameter types so overloads stay separate.
      const params = m[2].slice(0, m[2].indexOf(')')).replace(/\s+DEFAULT[^,]*/gi, '').replace(/\s+/g, ' ').trim();
      latest.set(`${m[1]}(${params})`, { file, body: m[3] });
    }
  }
  return latest;
}

function unguardedWrites(body) {
  const code = body.replace(/--[^\n]*/g, '');
  const found = [];
  const re = /^\s*(DELETE\s+FROM|UPDATE)\s+([\s\S]*?);/gim;
  let m;
  while ((m = re.exec(code))) {
    if (!/\bWHERE\b/i.test(m[2])) found.push(`${m[1]} ${m[2].trim().split('\n')[0]}`);
  }
  return found;
}

describe('migration functions under pg_safeupdate', () => {
  const fns = latestFunctionBodies();

  it('finds the current submit_return definition', () => {
    expect([...fns.keys()].some(k => k.startsWith('submit_return('))).toBe(true);
  });

  it('every DELETE / UPDATE in the latest function definitions has a WHERE clause', () => {
    const bad = [];
    for (const [name, { file, body }] of fns) {
      for (const stmt of unguardedWrites(body)) bad.push(`${file} ${name}: ${stmt}`);
    }
    expect(bad).toEqual([]);
  });
});
