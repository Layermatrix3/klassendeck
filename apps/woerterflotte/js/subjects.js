const nouns = [
  ['Hund','der'],['Pause','die'],['Buch','das'],['Wolke','die'],['Tisch','der'],
  ['Fenster','das'],['Schule','die'],['Schiff','das'],['Stift','der'],['Tafel','die'],
  ['Zimmer','das'],['Fuchs','der'],['Sonne','die'],['Garten','der'],['Rad','das'],
  ['Karte','die'],['Museum','das'],['Regen','der'],['Geduld','die'],['Lehrling','der'],
  ['Ergebnis','das'],['Abenteuer','das'],['Gedanke','der'],['Entscheidung','die']
];

const plurals = [
  ['Baum','Bäume',['Baums','Baumer','Baumen']],['Buch','Bücher',['Buche','Buchen','Buchs']],
  ['Haus','Häuser',['Hausen','Hause','Hauser']],['Kind','Kinder',['Kinde','Kinds','Kinden']],
  ['Glas','Gläser',['Glase','Glasen','Glaser']],['Nuss','Nüsse',['Nussen','Nusser','Nussens']],
  ['Maus','Mäuse',['Mausen','Mauser','Mauss']],['Fahrrad','Fahrräder',['Fahrraden','Fahrräde','Fahrrads']],
  ['Museum','Museen',['Museums','Museume','Museamer']],['Koffer','Koffer',['Koffern','Koffers','Koffere']],
  ['Stadt','Städte',['Stadten','Stadter','Städten']],['Praktikum','Praktika',['Praktikumme','Praktiker','Praktikume']]
];

const english = [
  ['Apfel','apple'],['Hund','dog'],['Buch','book'],['Wasser','water'],['Tür','door'],['Freund','friend'],
  ['Schule','school'],['Brot','bread'],['Fenster','window'],['Regen','rain'],['Wolke','cloud'],['Insel','island'],
  ['Fluss','river'],['Brücke','bridge'],['Flasche','bottle'],['Tasche','bag'],['Frühstück','breakfast'],
  ['Nachmittag','afternoon'],['Frage','question'],['Antwort','answer'],['Abenteuer','adventure'],
  ['Unterschied','difference'],['Entscheidung','decision'],['Wissenschaft','science'],['Erfahrung','experience'],
  ['Verbesserung','improvement'],['Umwelt','environment'],['Bibliothek','library'],['Erklärung','explanation']
];

const dasDass = [
  ['______ Buch liegt auf dem Tisch.','das'],['Ich hoffe, ______ du morgen kommst.','dass'],
  ['Sie sagt, ______ sie Zeit hat.','dass'],['Wo ist ______ Heft?','das'],
  ['Hier ist ______ Bild, das ich gemalt habe.','das'],['Gut, ______ wir einen Schirm dabeihaben.','dass'],
  ['Kannst du mir ______ Spiel erklären?','das'],['Ich finde, ______ das Spiel Spaß macht.','dass'],
  ['Stimmt es, ______ der Bus später kommt?','dass'],['______ Fahrrad vor der Tür gehört mir.','das'],
  ['Er glaubt, ______ die Aufgabe leicht ist.','dass'],['Morgen beginnt ______ Turnier.','das'],
  ['Das ist das Schiff, ______ wir gesehen haben.','das'],['Sie hat gehört, ______ das Schiff angekommen ist.','dass'],
  ['Ich kenne ein Lied, ______ dir gefallen könnte.','das'],['Wir freuen uns, ______ du mitspielst.','dass'],
  ['Das ist ein Foto, ______ ich gestern gemacht habe.','das'],['Es ist wichtig, ______ alle die Regeln kennen.','dass'],
  ['Hast du das Paket gesehen, ______ heute angekommen ist?','das'],['Leider hat niemand bemerkt, ______ es regnet.','dass'],
  ['Das Wasser, ______ aus dem Hahn kommt, ist kalt.','das'],['Ich weiß, ______ du das schon kannst.','dass'],
  ['______ ist mir schon einmal passiert.','das'],['Es ist schön, ______ du hier bist.','dass'],
  ['Das kleine Boot, ______ am Ufer liegt, ist rot.','das'],['Ich habe erwartet, ______ das Boot rot ist.','dass'],
  ['Meinst du wirklich, ______ das stimmt?','dass'],['Ich erinnere mich an das Wort, ______ du gesucht hast.','das'],
  ['Dass du gewonnen hast, ______ hätte ich nicht gedacht.','das'],['Sie ist so schnell, ______ niemand sie einholen kann.','dass'],
  ['Das Geräusch, ______ wir gehört haben, kam vom Flur.','das'],['Er hat versprochen, ______ er uns anruft.','dass'],
  ['Ob er mitspielt, ______ weiß ich noch nicht.','das'],['Wir haben so lange gespielt, ______ es schon dunkel war.','dass'],
  ['Ich habe das Rätsel gelöst, ______ an der Tafel stand.','das'],['Es überrascht mich, ______ du das Rätsel schon gelöst hast.','dass']
];

export const subjectModes = ['math','german','english','dasdass'];

export function subjectQuestions(mode, level) {
  if (mode === 'dasdass') {
    return dasDass.slice(0,level === 1 ? 12 : level === 2 ? 24 : dasDass.length).map(([sentence,answer]) => ({
      type:'grammar', word:sentence, prompt:sentence, answer, options:['das','dass'],
      explanation:answer === 'das'
        ? '„Das“ ist ein Artikel oder Pronomen. Als Probe passen oft „dieses“, „jenes“ oder „welches“.'
        : '„Dass“ leitet einen Nebensatz ein. Die Ersatzprobe mit „dieses“, „jenes“ oder „welches“ passt hier nicht.'
    }));
  }
  if (mode === 'math') {
    const math = (expression, answer) => ({type:'math',word:expression,prompt:expression + ' = ?',answer:String(answer),options:[]});
    const result = [];
    for (let a = 2; a <= (level === 1 ? 8 : 13); a++) {
      for (let b = 2; b <= (level === 1 ? 8 : 9); b++) {
        result.push(math(a + ' + ' + b,a+b),math((a+b) + ' − ' + b,a));
        if (level >= 2) result.push(math(a + ' × ' + b,a*b),math((a*b) + ' ÷ ' + b,a));
        if (level === 3) result.push(math(a + ' × (' + b + ' + 3)',a*(b+3)));
      }
    }
    return result;
  }
  if (mode === 'german') {
    const articles = nouns.slice(0,level === 1 ? 15 : nouns.length).map(([word,answer]) => ({
      type:'grammar',word,answer,prompt:'Welcher Artikel passt zu „' + word + '“?',options:['der','die','das']
    }));
    const pluralQuestions = plurals.slice(0,level === 1 ? 5 : level === 2 ? 9 : plurals.length)
      .map(([word,answer,wrong]) => ({type:'grammar',word,answer,prompt:'Wie lautet die Mehrzahl von „' + word + '“?',
        options:[answer,...new Set(wrong)]}));
    return [...articles,...pluralQuestions];
  }
  if (mode === 'english') {
    const words = english.slice(0,level === 1 ? 12 : level === 2 ? 20 : english.length);
    return words.flatMap(([word,answer], index) => {
      const distractors = [1,3,7].map(offset => words[(index+offset)%words.length]);
      return [
        {type:'english',word,answer,prompt:'Was heißt „' + word + '“ auf Englisch?',options:[answer,...distractors.map(row => row[1])]},
        {type:'english',word,answer:word,prompt:'Was bedeutet „' + answer + '“ auf Deutsch?',options:[word,...distractors.map(row => row[0])]}
      ];
    });
  }
}
