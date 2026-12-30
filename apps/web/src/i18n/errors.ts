import { problems } from '@poker/protocol/messages';

const de: Record<keyof typeof problems, string> = {
  shortName: 'Dein Benutzername muss mindestens 3 Zeichen lang sein.',
  longName: 'Dein Benutzername darf höchstens 16 Zeichen lang sein.',
  invalidName: 'Verwende nur A–Z, a–z, Ziffern, Bindestriche und Unterstriche.',
  shortPassword: 'Dein Passwort muss mindestens 8 Zeichen lang sein.',
  longPassword: 'Dein Passwort darf höchstens 128 Zeichen lang sein.',
  easyPassword: 'Dieses Passwort ist zu leicht zu erraten. Wähle ein ungewöhnlicheres.',
  foreignOrigin: 'Diese Anfrage stammt nicht aus dem Spiel.',
  attempts: 'Zu viele Versuche. Warte eine Minute und versuche es erneut.',
  unreadable: 'Die Anfrage konnte nicht gelesen werden.',
  failed: 'Auf dem Server ist ein Fehler aufgetreten. Versuche es erneut.',
  invalidInput: 'Überprüfe deine Eingaben und versuche es erneut.',
  taken: 'Dieser Benutzername ist vergeben. Wähle einen anderen.',
  credentials: 'Benutzername oder Passwort ist falsch.',
  signIn: 'Melde dich zuerst an.',
  password: 'Dein aktuelles Passwort ist falsch.',
  missing: 'Nicht gefunden.',
  queueFull: 'Der Tisch und die Warteliste sind voll.',
  seatEmpty: 'Dieser Platz ist bereits frei.',
  ownSeat: 'Wähle „Tisch verlassen“, um deinen Platz freizugeben.',
  inHand: 'Diese Person spielt die Hand noch mit. Entferne sie, sobald die Hand vorbei ist.',
  seatTaken: 'Dieser Platz ist besetzt.',
  players: 'Ihr müsst mindestens zu zweit sein. Füge einen Bot hinzu oder lade jemanden ein.',
  late: 'Du bist nicht mehr am Zug.',
  paused: 'Das Spiel ist pausiert.',
  tooLate: 'Zu spät. Die Karten sind schon weg.',
  notSeated: 'Du hast keinen Platz an diesem Tisch.',
  notOver: 'Dieses Spiel läuft noch.',
  justMoved: 'Der Schauplatz hat gerade erst gewechselt. Versuche es gleich noch einmal.',
  sit: 'Nimm zuerst Platz.',
  host: 'Das kann nur der Gastgeber.',
  tooMany: 'Du spielst bereits an fünf Tischen. Verlasse zuerst einen davon.',
  busy: 'Alle Tische sind belegt. Versuche es in ein paar Minuten erneut.',
  notYours: 'Das ist noch nicht in deiner Sammlung.',
  notForSale: 'Das kann man nicht kaufen.',
  poor: 'Dafür hast du noch nicht genug Gold.',
  noBot: 'Füge mindestens einen Bot hinzu, um sofort zu starten.',
  slow: 'Warte kurz und versuche es erneut.',
  reload: 'Das hat nicht geklappt. Lade die Seite neu und versuche es erneut.',
  notAtTable: 'Du sitzt an keinem Tisch.',
  gone: 'Diesen Tisch gibt es nicht mehr.',
  removed: 'Der Gastgeber hat dich vom Tisch entfernt.',
  left: 'Du hast diesen Tisch in einem anderen Fenster verlassen.',
  unreachable: 'Der Spielserver ist nicht erreichbar. Überprüfe deine Verbindung und versuche es erneut.',
  noReply: 'Der Spielserver antwortet nicht. Versuche es gleich noch einmal.',
  timeout: 'Der Spielserver antwortet nicht. Überprüfe deine Verbindung.',
  invalidCode: 'Ungültiger Tischcode. Er besteht aus sechs Buchstaben oder Ziffern.',
  unknown: 'Etwas ist schiefgegangen. Versuche es erneut.',
};

const messages = new Map<string, string>(
  (Object.keys(problems) as (keyof typeof problems)[]).map((key) => [problems[key], de[key]]),
);

// The rules engine reports invalid moves independently of the account and table APIs.
messages.set('No action is expected right now', 'Im Moment ist kein Spielzug möglich.');
messages.set('There is a bet to call', 'Du musst mitgehen, um im Spiel zu bleiben.');
messages.set('There is nothing to call', 'Es gibt keinen Einsatz zum Mitgehen.');
messages.set('You cannot raise right now', 'Du kannst gerade nicht erhöhen.');

export function germanError(message: string): string {
  const bounds = /^Raise to between (\d+) and (\d+)$/.exec(message);
  if (bounds) return `Erhöhe auf einen Betrag zwischen ${bounds[1]} und ${bounds[2]}.`;
  return messages.get(message) ?? de.invalidInput;
}
