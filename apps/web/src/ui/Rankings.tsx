import { type Card, Category, categoryOf, evaluate, parseCards, rankOf, scoreRanks } from '@poker/engine';
import { useText } from '../i18n/index.ts';
import { MiniCard } from '../scene/Card.tsx';
import { Dialog } from './bits.tsx';

const hands = [
  { cards: 'As Ks Qs Js Ts', en: ['Royal flush', 'Ten to ace, all one suit'], de: ['Royal Flush', 'Zehn bis Ass in einer Farbe'] },
  { cards: '9h 8h 7h 6h 5h', en: ['Straight flush', 'Five in a row, all one suit'], de: ['Straight Flush', 'Fünf aufeinanderfolgende Karten einer Farbe'] },
  { cards: 'Qs Qh Qd Qc 7s', en: ['Four of a kind', 'Four cards of the same rank'], de: ['Vierling', 'Vier Karten desselben Werts'] },
  { cards: 'Kh Kc Ks 4d 4s', en: ['Full house', 'Three of a kind and a pair'], de: ['Full House', 'Ein Drilling und ein Paar'] },
  { cards: 'Ad Jd 8d 6d 3d', en: ['Flush', 'Five cards of one suit'], de: ['Flush', 'Fünf Karten derselben Farbe'] },
  { cards: 'Tc 9d 8s 7h 6c', en: ['Straight', 'Five in a row, any suits'], de: ['Straße', 'Fünf aufeinanderfolgende Karten'] },
  { cards: '8s 8d 8c Kh 4c', en: ['Three of a kind', 'Three cards of the same rank'], de: ['Drilling', 'Drei Karten desselben Werts'] },
  { cards: 'Jh Jc 5s 5d As', en: ['Two pair', 'Two different pairs'], de: ['Zwei Paare', 'Zwei verschiedene Paare'] },
  { cards: 'Th Ts Ad 7c 2h', en: ['Pair', 'Two cards of the same rank'], de: ['Ein Paar', 'Zwei Karten desselben Werts'] },
  { cards: 'Ah Qd 9c 6s 3h', en: ['High card', 'None of the above. The highest card counts'], de: ['Hohe Karte', 'Keine der Kombinationen oben. Die höchste Karte zählt.'] },
] as const;

/** Which row a hand belongs to. Two cards alone can only be a pair or a high card. */
function rowOf(cards: readonly Card[]): number {
  if (cards.length < 5) return rankOf(cards[0]!) === rankOf(cards[1]!) ? 8 : 9;
  const value = evaluate(cards);
  const category = categoryOf(value);
  return category === Category.straightFlush && scoreRanks(value).first === 12 ? 0 : 9 - category;
}

const ROWS = hands.map((row) => ({ ...row, cards: parseCards(row.cards) }));

/** Marks what you are holding if you are in the middle of a hand. */
export function RankingsDialog({ cards, onClose }: { cards?: readonly Card[] | undefined; onClose: () => void }) {
  const t = useText();
  const yours = cards && cards.length >= 2 ? rowOf(cards) : null;
  return (
    <Dialog title={t.rankings} onClose={onClose} wide>
      <p className="dialog-intro">{t.rankIntro}</p>
      <ol className="rankings">
        {ROWS.map((row, i) => (
          <li key={row.en[0]} data-yours={i === yours || undefined}>
            <div>
              <strong>{row[t.lang][0]}</strong>{i === yours && <em>{t.yourHand}</em>}
              <small>{row[t.lang][1]}</small>
            </div>
            <span className="rank-cards">{row.cards.map((card) => <MiniCard key={card} card={card} />)}</span>
          </li>
        ))}
      </ol>
    </Dialog>
  );
}
