// Intérprete de fórmulas para la calculadora de bandas. No usa eval: solo acepta números, capas,
// operadores y las funciones de esta lista.
const F = {
  sqrt: [1, Math.sqrt], abs: [1, Math.abs], ln: [1, Math.log], log10: [1, Math.log10], exp: [1, Math.exp],
  min: [2, Math.min], max: [2, Math.max], nd: [2, (a, b) => (Math.abs(a + b) < 1e-9 ? NaN : (a - b) / (a + b))],
  si: [3, null],
};
export const FUNCIONES = Object.keys(F);

// Devuelve { usa: [capas], f: valores => número }. nombres: capas válidas, tal como se muestran al usuario.
export function compilar(texto, nombres) {
  const val = new Map(nombres.map(n => [n.toLowerCase(), n])), usa = new Set(), T = [];
  const re = /\s*(?:(\d+\.?\d*(?:e[+-]?\d+)?|\.\d+)|([\p{L}_][\p{L}\p{N}_]*)|(<=|>=|==|!=|\*\*|[-+*/^()<>,;]))/iuy; let p = 0;
  const s = texto.trimEnd(); if (!s.trim()) throw new Error('Escribe una fórmula.');
  while (p < s.length) { re.lastIndex = p; const m = re.exec(s); if (!m) throw new Error(`No entiendo «${s.slice(p).trim()[0]}» en la fórmula.`); p = re.lastIndex; T.push(m[1] !== undefined ? { n: +m[1] } : m[2] ? { id: m[2] } : { o: m[3] === '**' ? '^' : m[3] === ';' ? ',' : m[3] }); }
  let i = 0; const es = (...o) => T[i]?.o !== undefined && o.includes(T[i].o), toma = o => { if (!es(o)) throw new Error(T[i] ? `Falta «${o}» antes de «${T[i].o ?? T[i].id ?? T[i].n}».` : `Falta «${o}» al final.`); i++; };
  const comp = () => { let a = suma(); while (es('<', '>', '<=', '>=', '==', '!=')) { const o = T[i++].o, x = a, y = suma(); a = v => { const q = x(v), r = y(v); if (q !== q || r !== r) return NaN; return +(o === '<' ? q < r : o === '>' ? q > r : o === '<=' ? q <= r : o === '>=' ? q >= r : o === '==' ? q === r : q !== r); }; } return a; };
  const suma = () => { let a = prod(); while (es('+', '-')) { const o = T[i++].o, x = a, y = prod(); a = o === '+' ? v => x(v) + y(v) : v => x(v) - y(v); } return a; };
  const prod = () => { let a = signo(); while (es('*', '/')) { const o = T[i++].o, x = a, y = signo(); a = o === '*' ? v => x(v) * y(v) : v => { const d = y(v); return Math.abs(d) < 1e-12 ? NaN : x(v) / d; }; } return a; };
  const signo = () => { if (es('-')) { i++; const x = signo(); return v => -x(v); } if (es('+')) { i++; return signo(); } return pot(); };
  const pot = () => { const x = atomo(); if (!es('^')) return x; i++; const y = signo(); return v => x(v) ** y(v); };
  const atomo = () => {
    const t = T[i++]; if (!t) throw new Error('La fórmula está incompleta.'); if (t.n !== undefined) return () => t.n;
    if (t.o === '(') { const x = comp(); toma(')'); return x; } if (t.o) throw new Error(`No esperaba «${t.o}» ahí.`);
    if (es('(')) { const k = t.id.toLowerCase(), d = Object.hasOwn(F, k) ? F[k] : null; if (!d) throw new Error(`No existe la función «${t.id}».`); i++; const a = []; do a.push(comp()); while (es(',') && ++i); toma(')');
      if (a.length !== d[0]) throw new Error(`${k} lleva ${d[0]} ${d[0] === 1 ? 'valor' : 'valores separados por coma'}.`); const [x, y, z] = a, g = d[1];
      if (k === 'si') return v => { const c = x(v); return c !== c ? NaN : c ? y(v) : z(v); }; return a.length === 1 ? v => g(x(v)) : v => g(x(v), y(v)); }
    const n = val.get(t.id.toLowerCase()); if (!n) throw new Error(`No hay una capa llamada «${t.id}».`); usa.add(n); return v => v[n];
  };
  const f = comp(); if (i < T.length) throw new Error(`Sobra «${T[i].o ?? T[i].id ?? T[i].n}» o falta un operador antes.`);
  if (!usa.size) throw new Error('La fórmula no usa ninguna capa.'); return { usa: [...usa], f };
}
