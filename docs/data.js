import {subjectQuestions} from './core/subjects.js';
import {questionPool} from './core/questions.js';

export const subjects = {
  de:{name:'Deutsch',short:'DE',fleet:'Wörterflotte'},
  ma:{name:'Mathematik',short:'MA',fleet:'Zahlenflotte'},
  en:{name:'Englisch',short:'EN',fleet:'Vokabelflotte'}
};
export function uid() { return globalThis.crypto?.randomUUID?.() || Date.now().toString(36)+Math.random().toString(36).slice(2); }

const topics = [
  ['dasdass','de','das oder dass?'],['foreign','de','Fremdwörter'],['spelling','de','Rechtschreibung'],
  ['articles','de','Artikel'],['plural','de','Mehrzahl'],['mental','ma','Kopfrechnen'],
  ['arithmetic','ma','Grundrechenarten'],['fractions','ma','Bruchrechnung'],['animals','en','Tiere'],
  ['school','en','Schule'],['food','en','Essen']
].map(([id,subject,name])=>({id,subject,name}));
const choice = (topic,prompt,answer,options,explanation='',aliases=[])=>({topic,type:'choice',prompt,answer,options,explanation,aliases});
const math = (topic,prompt,answer,explanation='',reduced=false)=>({topic,type:'math',prompt,answer,options:[],explanation,reduced});
const importQuestions = (topic, list) => list.map(q=>({...q,type:q.options.length?'choice':q.type==='math'?'math':'text',topic}));
const vocabulary = (topic,items)=>items.map(([word,answer,example,wrong],i)=>i === 0 ?
  choice(topic,'Was heißt „'+word+'“ auf Englisch?',answer,[answer,...wrong],example) :
  {topic,type:'text',prompt:word.includes('___') ? word : 'Übersetze „'+word+'“ ins Englische.',answer,options:[],explanation:example});
export async function examples(){
  const raw = await fetch(new URL('./data/fremdwoerter.json',import.meta.url)).then(res=>res.json());
  const grammar = subjectQuestions('german',2);
  return {
    topics,
    lessons:[
      {id:'das',title:'das oder dass?',subject:'de',topic:'dasdass',slides:[
        {id:'probe',title:'Die Ersatzprobe',text:'Passt „dieses“, „jenes“ oder „welches“?\nDann schreiben wir „das“.\n\nIch hoffe, ___ du mitspielst.'},
        {id:'aufgabe',title:'Jetzt seid ihr dran!',text:'Entscheidet: „das“ oder „dass“? Begründet eure Wahl.',question:'q-0'}
      ]},
      {id:'fractions-lesson',title:'Brüche kürzen',subject:'ma',topic:'fractions',
        slides:[{id:'bruch',title:'Brüche kürzen',text:'Teile Zähler und Nenner durch dieselbe Zahl.\n\n2/4 = 1/2'}]},
      {id:'animals-lesson',title:'Animals around us',subject:'en',topic:'animals',
        slides:[{id:'animals-slide',title:'Animals around us',text:'What animals do you know?\n\nA dog, a cat, a rabbit …'}]}
    ],
    questions:[
      choice('dasdass','Ich hoffe, ___ du mitspielst.','dass',['das','dass'],'„Dass“ leitet einen Nebensatz ein. Die Ersatzprobe passt hier nicht.'),
      ...importQuestions('dasdass',subjectQuestions('dasdass',1).slice(0,7)),
      ...importQuestions('foreign',questionPool(raw,'classic',2).filter(q=>q.type==='meaning').slice(0,20)),
      ...importQuestions('spelling',questionPool(raw,'spelling',2).filter(q=>q.type==='gap').slice(0,20)),
      ...importQuestions('articles',grammar.filter(q=>q.options.length===3)),
      ...importQuestions('plural',grammar.filter(q=>q.options.length===4)),
      ...importQuestions('mental',subjectQuestions('math',1).slice(0,18)),
      ...importQuestions('arithmetic',subjectQuestions('math',2).slice(0,24)),
      math('fractions','Was ist 1/4 + 1/4?','1/2','Ein Viertel plus ein Viertel ergibt zwei Viertel, also ein Halb.'),
      math('fractions','Kürze 2/4 vollständig.','1/2','Teile Zähler und Nenner durch 2. In 2/4 haben beide noch einen gemeinsamen Teiler.',true),
      math('fractions','Was ist 1/3 + 1/3?','2/3','Die Nenner bleiben gleich. Addiere die beiden Zähler.'),
      math('fractions','Kürze 9/12 vollständig.','3/4','Teile Zähler und Nenner durch 3.',true),
      ...vocabulary('animals',[['Hund','dog','The dog is in the garden.',['cat','rabbit','horse']],['Katze','cat','The cat is sleeping.'],['Look at the ___ (Vogel) in the tree!','bird','Look at the bird in the tree!'],['Pferd','horse','The horse runs fast.']]),
      ...vocabulary('school',[['Tafel','board','Look at the board.',['book','pen','desk']],['Heft','notebook','Write it in your notebook.'],['Open the ___ (Buch).','book','Open the book.']]),
      ...vocabulary('food',[['Apfel','apple','I have an apple.',['bread','water','milk']],['Brot','bread','I eat bread for breakfast.'],['I drink ___ (Wasser).','water','I drink water.']])
    ].map((q,i)=>({...q,id:'q-'+i}))
  };
}
