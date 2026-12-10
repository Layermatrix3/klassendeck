import {coordinates} from './board.js';

export function turnDetails(game, mine, names, size) {
  const own = game.turn === mine;
  const player = names[game.turn];
  if (game.phase === 'over') return {title:names[game.winner] + ' gewinnt!', instruction:'Der letzte Treffer hat die Partie entschieden.'};
  if (game.phase === 'question') return own
    ? {title:'Du bist dran', instruction:'Beantworte die Frage, um einen Schuss freizuschalten.'}
    : {title:player + ' beantwortet eine Frage', instruction:'Du kannst mitlesen. Warte auf deinen Zug.'};
  if (game.phase === 'target') return own
    ? {title:'Feuer frei!', instruction:'Wähle ein freies Feld und tippe auf „Schießen“.'}
    : {title:player + ' zielt', instruction:'Behalte deine Flotte im Blick.'};
  const cell = coordinates(game.pending.cell, size);
  if (game.pending.power === 'radar') return own
    ? {title:'Radar scannt ' + cell, instruction:'Der Scan wird ausgewertet.'}
    : {title:player + ' scannt dein Feld', instruction:'Radar über ' + cell + '.'};
  return own
    ? {title:'Schuss auf ' + cell, instruction:'Der Schuss ist unterwegs.'}
    : {title:'Ankommender Schuss auf ' + cell, instruction:player + ' hat auf deine Flotte geschossen.'};
}

export function hullTiles(ships, size) {
  const tiles = new Map();
  for (const ship of ships) {
    if (!ship?.cells?.length) continue;
    const direction = ship.cells[1] - ship.cells[0] === size ? 'vertical' : 'horizontal';
    ship.cells.forEach((cell, index) => {
      const part = index === 0 ? 'stern' : index === ship.cells.length - 1 ? 'bow' : 'middle';
      tiles.set(cell, {direction, part, letter:ship.letters?.[index] || '', name:ship.name,
        cabin:index === Math.floor((ship.cells.length - 1) / 2)});
    });
  }
  return tiles;
}

export function battleNotice(game, mine, names) {
  const event = game.event;
  if (game.phase === 'over') return {
    tone:game.winner === mine ? 'good' : 'bad',
    symbol:game.winner === mine ? '★' : '⚓',
    title:game.winner === mine ? 'Du hast gewonnen!' : names[game.winner] + ' gewinnt!',
    detail:event?.sunk?.join(', ') || '',
    duration:1500
  };
  if (!event) return null;
  const own = event.actor === mine;
  const opponent = names[event.actor];
  const next = game.turn === mine ? 'Du bist dran.' : names[game.turn] + ' ist dran.';
  const solution = event.answer ? 'Richtige Lösung: ' + event.answer + (event.explanation ? ' · ' + event.explanation : '') : '';
  const notices = {
    right:['good','✓',own ? 'Richtig!' : opponent + ' antwortet richtig!',own ? 'Du darfst schießen.' : 'Ein Schuss ist freigeschaltet.'],
    wrong:['bad','×',own ? 'Falsch!' : opponent + ' antwortet falsch!',solution],
    timeout:['bad','◷','Zeit abgelaufen!',solution],
    hit:['shot','✦','Treffer!',next],
    sunk:['shot','✹','Schiff versenkt!',event.sunk?.join(', ') || next],
    miss:['water','≈','Wasser!',next],
    radar:['water','⌖','Radar ausgewertet',next],
    blocked:['water','⬡','Schuss abgewehrt!',next]
  };
  const entry = notices[event.kind];
  if (!entry) return null;
  const [tone,symbol,title,detail] = entry;
  return {tone,symbol,title,detail,duration:event.explanation ? 3600 : solution ? 1550 : 1050};
}
