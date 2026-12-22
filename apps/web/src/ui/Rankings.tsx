import { parseCards } from '@poker/engine';
import { MiniCard } from '../scene/Card.tsx';
import { Dialog } from './bits.tsx';

const HANDS = [
  ['Royal flush', 'As Ks Qs Js Ts', 'Ten to ace, all one suit'],
  ['Straight flush', '9h 8h 7h 6h 5h', 'Five in a row, all one suit'],
  ['Four of a kind', 'Qs Qh Qd Qc 7s', 'Four cards of the same rank'],
  ['Full house', 'Kh Kc Ks 4d 4s', 'Three of a kind and a pair'],
  ['Flush', 'Ad Jd 8d 6d 3d', 'Five cards of one suit'],
  ['Straight', 'Tc 9d 8s 7h 6c', 'Five in a row, any suits'],
  ['Three of a kind', '8s 8d 8c Kh 4c', 'Three cards of the same rank'],
  ['Two pair', 'Jh Jc 5s 5d As', 'Two different pairs'],
  ['Pair', 'Th Ts Ad 7c 2h', 'Two cards of the same rank'],
  ['High card', 'Ah Qd 9c 6s 3h', 'None of the above. The highest card counts'],
] as const;

const ROWS = HANDS.map(([name, cards, meaning]) => ({ name, cards: parseCards(cards), meaning }));

export function RankingsDialog({ onClose }: { onClose: () => void }) {
  return (
    <Dialog title="Which hand wins" onClose={onClose} wide>
      <p className="dialog-intro">Best hand first. You use the best five out of your two cards and the five on the table.</p>
      <ol className="rankings">
        {ROWS.map((row) => (
          <li key={row.name}>
            <div>
              <strong>{row.name}</strong>
              <small>{row.meaning}</small>
            </div>
            <span className="rank-cards">{row.cards.map((card) => <MiniCard key={card} card={card} />)}</span>
          </li>
        ))}
      </ol>
    </Dialog>
  );
}
