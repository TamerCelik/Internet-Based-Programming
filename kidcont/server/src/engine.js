// Uyarlanabilir zekâ oyunu motoru: 2-yukarı 1-aşağı merdiven (Leek, 2001)
export const DOMAINS = ['attention', 'memory', 'logic', 'language'];
export const startLevel = (age) => (age <= 5 ? 1 : age <= 7 ? 2 : 3);

export function step({ level, correctRun }, correct, group = 'adaptive') {
  if (group === 'fixed') return { level, correctRun: 0 }; // kontrol grubu
  if (!correct) return { level: Math.max(1, level - 1), correctRun: 0 };
  if (correctRun + 1 >= 2) return { level: Math.min(5, level + 1), correctRun: 0 };
  return { level, correctRun: correctRun + 1 };
}

const rnd = (n, r) => Math.floor(r() * n);
const shuffle = (a, r) => {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = rnd(i + 1, r);
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
};
const pick = (a, r) => a[rnd(a.length, r)];

// Seviye arttıkça hem öğe sayısı hem benzerlik artar
const ODD = {
  1: [['🐧', '🐘'], ['🍎', '🚗']],
  2: [['🍎', '🍌'], ['🐶', '🐱']],
  3: [['🐧', '🐥'], ['🌕', '🌞']],
  4: [['🙂', '🙃'], ['🕐', '🕑']],
  5: [['😀', '😃'], ['🌑', '🌚']],
};
function attention(level, r) {
  const count = [4, 6, 9, 12, 16][level - 1];
  const [base, odd] = pick(ODD[level], r);
  const answer = rnd(count, r);
  const options = Array.from({ length: count }, (_, i) => (i === answer ? odd : base));
  return { title: 'Farklı Olanı Bul!', sub: 'Diğerlerinden farklı olana dokun.', options, answer };
}

const MEM = ['⭐', '🌙', '🐠', '🐘', '🍎', '🚗', '🎈', '🌸', '⚽', '🐱'];
function memory(level, r) {
  const length = level + 1; // 2..6 nesne
  const seq = shuffle(MEM, r).slice(0, length);
  const pos = rnd(length, r);
  const others = shuffle(MEM.filter((x) => !seq.includes(x)), r).slice(0, 2);
  const near = shuffle(seq.filter((_, i) => i !== pos), r).slice(0, level >= 3 ? 3 : 1);
  const options = shuffle([seq[pos], ...near, ...others].slice(0, 4), r);
  return {
    title: 'Sırayı Aklında Tut!',
    sub: `${pos + 1}. sırada hangisi vardı?`,
    preview: seq,
    previewMs: 1200 + length * (900 - level * 100),
    options,
    answer: options.indexOf(seq[pos]),
  };
}

const PATTERNS = { 1: [0, 1], 2: [0, 0, 1], 3: [0, 1, 2], 4: [0, 0, 1, 1], 5: [0, 1, 1, 2] };
const SHAPES = ['🍎', '🍌', '🍇', '🍓', '🍉', '🔵', '🟡', '🔺'];
function logic(level, r) {
  const sym = shuffle(SHAPES, r);
  const p = PATTERNS[level];
  const shown = p.length * 2 + rnd(p.length, r);
  const at = (i) => sym[p[i % p.length]];
  const series = Array.from({ length: shown }, (_, i) => at(i));
  const right = at(shown);
  const options = shuffle([right, ...[sym[0], sym[1], sym[2], sym[3], sym[4]].filter((s) => s !== right).slice(0, 3)], r);
  return { title: 'Örüntüyü Tamamla', sub: `${series.join(' ')} ?`, options, answer: options.indexOf(right) };
}

// [soru, doğru, çeldiriciler]
const WORDS = {
  1: [['"Kedi" hangisi?', '🐱', ['🚗', '🍎']], ['"Top" hangisi?', '⚽', ['🌸', '🐟']], ['"Ev" hangisi?', '🏠', ['🐘', '🍌']]],
  2: [['"Kelebek" hangisi?', '🦋', ['🐝', '🐞', '🐦']], ['"Şemsiye" hangisi?', '☂️', ['🎩', '🧤', '👢']]],
  3: [['Hangisi bir meyvedir?', '🍐', ['🥕', '🥔', '🧀']], ['Hangisi bir taşıttır?', '🚲', ['🪑', '🛏️', '📚']]],
  4: [['"Sıcak" sözcüğünün zıddı?', 'Soğuk', ['Ilık', 'Güneş', 'Ateş']], ['"Büyük" sözcüğünün zıddı?', 'Küçük', ['Uzun', 'Geniş', 'Dev']]],
  5: [['"K" sesiyle başlayan hangisi?', '🐢 Kaplumbağa', ['🐘 Fil', '🦒 Zürafa', '🐍 Yılan']], ['"Masa" ile uyaklı olan?', 'Kasa', ['Sandalye', 'Kapı', 'Halı']]],
};
function language(level, r) {
  const [q, right, wrong] = pick(WORDS[level], r);
  const options = shuffle([right, ...wrong], r);
  return { title: 'Kelime Avcısı', sub: q, speak: q, options, answer: options.indexOf(right) };
}

const MAKE = { attention, memory, logic, language };
export function makeQuestion(domain, level, r = Math.random) {
  if (!MAKE[domain]) throw new Error('unknown domain');
  return MAKE[domain](level, r);
}
