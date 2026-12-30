/** Digits and symbols around a word do not make it any harder to guess. */
const wordIn = (text: string): string => text.normalize('NFKC').toLowerCase().replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '');

/** What people try first, in English and German. */
const COMMON = new Set(`
  password passwort passwords passw0rd p@ssword p@ssw0rd kennwort mypassword meinpasswort changeme default secret geheim letmein
  welcome willkommen hello hallo hallohallo admin administrator root user guest login test testtest testing abc abcd abcdef
  qwer qwert qwerty qwertz qwertyuiop qwertzuiop asdf asdfgh asdfasdf asdfghjkl yxcvbnm zxcvbnm qazwsx 1qaz2wsx zaq12wsx 1q2w3e4r q1w2e3r4 a1b2c3d4
  iloveyou ichliebedich loveyou lovely love liebe schatz sunshine sonnenschein princess prinzessin flower blessed forever whatever trustno
  football fussball baseball basketball hockey soccer liverpool chelsea arsenal barcelona bayern schalke dortmund realmadrid juventus
  superman batman spiderman pokemon starwars minecraft fortnite roblox naruto matrix ninja dragon monkey tiger panther phoenix
  shadow master killer hunter ranger freedom diamond computer internet samsung google facebook mustang ferrari porsche mercedes corvette
  michael jennifer jordan charlie daniel thomas andrew michelle jessica ashley alexander sebastian
  summer winter sommer spring autumn january monday switzerland schweiz deutschland germany
  poker pokerface pokerstars holdem texasholdem allin royalflush casino saloon
`.trim().split(/\s+/).map(wordIn));

/** Keys and letters next to each other. */
const RUNS = ['01234567890', 'abcdefghijklmnopqrstuvwxyz', 'qwertyuiop', 'qwertzuiop', 'asdfghjkl', 'zxcvbnm', 'yxcvbnm']
  .flatMap((run) => [run, Array.from(run).reverse().join('')]);

/** Whether a password would be among the first guesses. There is no way to get a lost account back, so these are not accepted. */
export function isEasyToGuess(password: string, username: string): boolean {
  const text = password.normalize('NFKC').toLowerCase();
  const word = wordIn(password);
  return new Set(text).size < 4
    || RUNS.some((run) => run.includes(text))
    || COMMON.has(word)
    || text === username.toLowerCase()
    || (word !== '' && word === wordIn(username));
}
