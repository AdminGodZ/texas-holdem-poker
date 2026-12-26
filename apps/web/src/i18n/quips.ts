import type { Temper } from '@poker/engine';
import type { Quip } from '@poker/protocol';
import type { Language } from '../lib/settings.ts';

type Lines = Record<Temper, Record<Quip['moment'], readonly string[]>>;

/** What the bots say. Nothing in here may depend on cards that nobody has seen. */
const lines: Record<Language, Lines> = {
  en: {
    reckless: {
      allIn: ['All of it. Why not?', 'Let’s see who blinks.', 'Life is short.', 'I was getting bored.'],
      win: ['Luck likes me.', 'That was easier than it looked.', 'Again! Again!'],
      lose: ['Worth every chip.', 'I’d do it again.', 'Easy come, easy go.'],
      watch: ['Now we’re talking!', 'Finally, some action.', 'Next time I’m in.'],
      steal: ['Nobody? Come on!', 'Too fast for you?', 'And I was just warming up.'],
      bluff: ['Pure nonsense, look at that!', 'You folded to this!', 'It worked. I’m surprised too.'],
      proof: ['See? Not always crazy.', 'Even I get cards sometimes.'],
    },
    patient: {
      allIn: ['I don’t do this often.', 'Take all the time you need.', 'Well then.'],
      win: ['Patience pays.', 'Good things take time.', 'Slow and steady.'],
      lose: ['Hm. I had a plan.', 'It happens. I can wait.', 'Well played.'],
      watch: ['Glad I stayed out of it.', 'I’ll just watch that.', 'Interesting.'],
      steal: ['Wise of you.', 'Quiet pots are nice too.', 'Thank you kindly.'],
      bluff: ['Even I get bored.', 'Don’t tell anyone.'],
      proof: ['Just so you know: I had it.', 'I only bet when I mean it.'],
    },
    bluffer: {
      allIn: ['Look me in the eyes.', 'Do I have it? Guess.', 'You know you want to call.'],
      win: ['You should have believed me.', 'Sometimes it’s true.', 'I even warned you.'],
      lose: ['You weren’t supposed to call.', 'How did you know?', 'It was a good story.'],
      watch: ['Somebody was lying there.', 'I’d have told a better story.', 'What a poker face.'],
      steal: ['You’ll never know.', 'Want to know what I had?', 'I’ll keep that to myself.'],
      bluff: ['Nothing. I had nothing.', 'And you believed me!', 'All smoke.'],
      proof: ['This time it was true.', 'No trick. For once.'],
    },
  },
  de: {
    reckless: {
      allIn: ['Alles rein. Warum nicht?', 'Mal sehen, wer zuerst blinzelt.', 'Das Leben ist kurz.', 'Mir war langweilig.'],
      win: ['Das Glück mag mich.', 'Das war leichter, als es aussah.', 'Noch mal! Noch mal!'],
      lose: ['Das war es wert.', 'Ich würde es wieder tun.', 'Wie gewonnen, so zerronnen.'],
      watch: ['Jetzt wird es spannend!', 'Endlich ist hier was los.', 'Nächstes Mal bin ich dabei.'],
      steal: ['Niemand? Ach kommt!', 'Zu schnell für euch?', 'Dabei war ich gerade erst warm.'],
      bluff: ['Totaler Unsinn, schaut mal!', 'Dafür habt ihr gepasst!', 'Hat geklappt. Wundert mich auch.'],
      proof: ['Seht ihr? Nicht immer verrückt.', 'Auch ich bekomme mal Karten.'],
    },
    patient: {
      allIn: ['Das mache ich nicht oft.', 'Lasst euch ruhig Zeit.', 'Na dann.'],
      win: ['Geduld zahlt sich aus.', 'Gut Ding will Weile haben.', 'Immer mit der Ruhe.'],
      lose: ['Hm. Ich hatte einen Plan.', 'Kommt vor. Ich kann warten.', 'Gut gespielt.'],
      watch: ['Gut, dass ich draußen war.', 'Das schaue ich mir nur an.', 'Interessant.'],
      steal: ['Klug von euch.', 'Ein leiser Pot ist auch schön.', 'Verbindlichsten Dank.'],
      bluff: ['Auch mir wird mal langweilig.', 'Sagt es nicht weiter.'],
      proof: ['Nur damit ihr es wisst: Ich hatte es.', 'Ich setze nur, wenn ich es ernst meine.'],
    },
    bluffer: {
      allIn: ['Schau mir in die Augen.', 'Habe ich es? Rate mal.', 'Du willst doch mitgehen.'],
      win: ['Du hättest mir glauben sollen.', 'Manchmal stimmt es eben.', 'Ich habe dich noch gewarnt.'],
      lose: ['Du solltest doch passen.', 'Woher wusstest du das?', 'Die Geschichte war gut.'],
      watch: ['Da hat jemand gelogen.', 'Ich hätte es besser erzählt.', 'Was für ein Pokerface.'],
      steal: ['Das werdet ihr nie erfahren.', 'Wollt ihr wissen, was ich hatte?', 'Das behalte ich für mich.'],
      bluff: ['Nichts. Ich hatte nichts.', 'Und ihr habt es geglaubt!', 'Alles nur heiße Luft.'],
      proof: ['Diesmal war es die Wahrheit.', 'Kein Trick. Ausnahmsweise.'],
    },
  },
};

export function quipText({ temper, moment, pick }: Quip, language: Language): string {
  const some = lines[language][temper][moment];
  return some[pick % some.length]!;
}
