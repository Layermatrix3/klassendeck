import {el, button, row, section} from './ui.js';

export function tutorialPage(finish) {
  let step = 0;
  let feedback = '';
  const content = el('div', {className:'tutorial-content'});
  const progress = el('p', {className:'kicker'});
  const skip = button('Tutorial überspringen', finish, {className:'ghost'});
  const titles = ['Zu zweit oder allein','Eine Aufgabe lösen','Auf die Flotte zielen'];
  const advance = next => {
    step = next;
    feedback = '';
    draw();
  };

  function draw() {
    skip.hidden = step === 3;
    progress.textContent = step === 3 ? 'Übung abgeschlossen' : 'Schritt ' + (step + 1) + ' von 3';
    if (step === 0) {
      content.replaceChildren(el('h3', {}, titles[step]),
        el('p', {}, 'Zu zweit erstellt eine Person eine Lobby. Die andere tritt mit dem Raumcode bei. Beide tippen auf „Bereit“. Allein spielst du gegen den Computer.'),
        el('p', {}, 'Vor dem ersten Zug stellt ihr eure Schiffe auf. Mit „Zufällig“ geht das am schnellsten.'),
        button('Weiter zur Übungsfrage', () => advance(1), {className:'primary'}));
    } else if (step === 1) {
      content.replaceChildren(el('h3', {}, titles[step]),
        el('p', {className:'tutorial-prompt'}, 'Ich hoffe, ___ du mitspielst.'),
        row(button('das', () => { feedback = 'Versuch es noch einmal. Hier wird ein Nebensatz eingeleitet.'; draw(); }),
          button('dass', () => advance(2))),
        el('p', {className:'tutorial-feedback', role:'status'}, feedback));
    } else if (step === 2) {
      content.replaceChildren(el('h3', {}, titles[step]),
        el('p', {}, 'Richtig! „Dass“ leitet hier einen Nebensatz ein. Jetzt darfst du schießen. Tippe auf das markierte Feld B2.'),
        el('div', {className:'tutorial-grid', ariaLabel:'Übungsspielfeld'}, Array.from({length:9}, (_, index) => {
          const label = 'ABC'[Math.floor(index / 3)] + (index % 3 + 1);
          return button(label, () => {
            if (index === 4) advance(3);
            else { feedback = 'Für den Übungstreffer tippe auf B2.'; draw(); }
          }, {className:index === 4 ? 'primary' : ''});
        })),
        el('p', {className:'tutorial-feedback', role:'status'}, feedback));
    } else {
      content.replaceChildren(el('h3', {}, 'Treffer!'),
        el('p', {}, 'Nach einem Treffer bleibst du dran. Bei Wasser, einer falschen Antwort oder Zeitablauf wechselt der Zug. Wer zuerst die ganze gegnerische Flotte versenkt, gewinnt.'),
        button('Zum Hauptmenü', finish, {className:'primary'}));
    }
  }

  draw();
  return section('So spielst du Wörterflotte', progress, content,
    skip);
}
