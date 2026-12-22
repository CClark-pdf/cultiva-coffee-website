// Model inputs stay in the shop's database. Only product IDs go to the storefront.
export function pairings(baskets: string[][]) {
  const links = new Map<string, Map<string, number>>();
  for (const basket of baskets) {
    const items = [...new Set(basket.filter(Boolean))];
    for (const a of items) {
      const counts = links.get(a) || new Map<string, number>();
      for (const b of items) if (a !== b) counts.set(b, (counts.get(b) || 0) + 1);
      links.set(a, counts);
    }
  }
  return Object.fromEntries(
    [...links].map(([id, counts]) => [
      id,
      [...counts]
        .filter(([, count]) => count >= 3)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([id]) => id),
    ]),
  );
}

const tokens = (s: string) => s.toLowerCase().match(/[\p{L}\d]{2,}/gu) || [];
// Multinomial Naive Bayes on older, star-labelled reviews. Abstain on weak evidence.
export function reviewModel(history: { stars: number; comment: string }[]) {
  const classes = ['Negative', 'Positive'].map((label) => ({ label, n: 0, terms: new Map<string, number>(), size: 0 }));
  const vocab = new Set<string>();
  for (const r of history) {
    const words = tokens(r.comment);
    if (r.stars === 3 || !words.length) continue;
    const c = classes[Number(r.stars > 3)];
    c.n++;
    for (const w of words) {
      vocab.add(w);
      c.terms.set(w, (c.terms.get(w) || 0) + 1);
      c.size++;
    }
  }
  if (classes.some((c) => c.n < 10)) return null;
  return (text: string) => {
    const words = tokens(text).filter((w) => vocab.has(w));
    if (words.length < 2) return 'Unclear';
    const scores = classes.map((c) =>
      words.reduce((n, w) => n + Math.log(((c.terms.get(w) || 0) + 1) / (c.size + vocab.size)), 0),
    );
    if (Math.abs(scores[0] - scores[1]) < Math.log(3)) return 'Unclear';
    return classes[Number(scores[1] > scores[0])].label;
  };
}

export function answerShopQuestion(questions: string[][], query: string) {
  const ignored = new Set([
    'ang',
    'the',
    'and',
    'are',
    'how',
    'can',
    'you',
    'ako',
    'what',
    'for',
    'do',
    'po',
    'ko',
    'ng',
    'sa',
    'ba',
    'is',
    'my',
    'to',
    'ay',
    'may',
  ]);
  const words = (s: string) => new Set(tokens(s).filter((t) => !ignored.has(t)));
  const docs = questions.map(([title, answer]) => ({ title, answer, head: words(title), body: words(answer) }));
  const terms = [...words(query)].map((t) => ({
    t,
    weight: 1 + Math.log((1 + docs.length) / (1 + docs.filter((d) => d.head.has(t) || d.body.has(t)).length)),
  }));
  return docs
    .map((d) => ({
      title: d.title,
      answer: d.answer,
      score: terms.reduce((n, { t, weight }) => n + weight * (d.head.has(t) ? 3 : d.body.has(t) ? 1 : 0), 0),
    }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);
}
