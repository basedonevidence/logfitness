// De taal van een antwoord van Jouw MDK’tje (19/11/2026).
//
// De regel van Maxime (17/11): schrijft de klant in het Engels of in het Frans, dan is het hele antwoord in die
// taal; anders Nederlands. Die regel staat in de masterprompt, maar het echte model volgt hem niet betrouwbaar:
// op live kreeg op 19/11 één Engelse vraag op drie een Engels antwoord. De regels en de feiten zijn Nederlands en
// trekken het antwoord naar het Nederlands, soms midden in het antwoord.
//
// Daarom kiest de server de taal zelf en legt hij ze op:
//   1. de taal van de laatste vraag van de klant, herkend aan gewone korte woorden (hieronder);
//   2. is die niet te herkennen (een kort bericht zoals "ok" of "200 g?"), dan de recentste vraag in het gesprek
//      waar het wel lukt;
//   3. lukt dat nergens, dan de taal van de app (het veld `taal` van de klant-app, alleen bij Engels meegestuurd).
// Is de uitkomst Engels of Frans, dan komt er één opdracht in die taal helemaal achteraan de regels voor het
// model, en één korte regel onder de laatste vraag. Is de uitkomst Nederlands, dan gaat er niets extra mee: het
// verzoek aan het model is byte voor byte wat het was.
//
// Pure logica, zonder netwerk. Geen woordenboek van een taal, alleen woorden die in één van de drie talen
// thuishoren en niet in de twee andere (geen "is", "in", "je", "de", "en", "of", "pas", "plus", "want", "at", "hier",
// "mes", "ne", "ai", "merci", "day", "meal", "help", "drink", "even", "heel", "change", "question" ...).

export const APP_TALEN=Object.freeze(['nl','en']);
// Zoals validateAiTaal (lib/server/ai-taal.mjs): geen veld is Nederlands, al de rest dan 'nl' of 'en' is fout.
export const geldigeAppTaal=raw=>raw===undefined||(typeof raw==='string'&&APP_TALEN.includes(raw));

const woorden=tekst=>new Set(tekst.split(/\s+/).filter(Boolean));
const KENWOORDEN=Object.freeze({
 en:woorden(`the and i my you your do does did how what when why which who where can could should would with without
  have has this that not much many eat eating today tonight are am it for from there about after before if be will
  need good too enough tomorrow yesterday breakfast dinner any some more less than but by they to so an one two
  three four five seven eight nine make put add give tell please another other each every all during between
  instead because while get got take lose weight days weeks morning evening night now then again
  also just only still really very were been being say see use feel think know going like thank`),
 nl:woorden(`het een ik mijn jij jouw hoe wat wanneer waarom welke wie waar kan kun moet mag zou met zonder heb heeft
  dat niet veel eet eten vandaag vanavond zijn ben voor van als op aan naar nog ook wel maar geen na dan om er bij
  hoeveel morgen gisteren ontbijt avondeten goed slecht genoeg wil nodig uit tot al zo deze kunnen moeten hebben
  twee drie vier vijf zes zeven acht negen tien maak zet geef zeg doe neem graag aub alstublieft bedankt dank
  hallo ja nee nu elke alle onze ander andere omdat terwijl tijdens tussen meer minder maaltijd dag dagen weken
  ochtend avond nacht weer alleen gewoon echt erg eens denk weet voel ga gaat gaan word wordt waren geweest`),
 fr:woorden(`le la un une des du et est suis mon comment combien quand pourquoi quel quelle que quoi qui peux peut puis
  dois faut pour avec sans par avez ce cette beaucoup manger mange aujourd hui soir demain jour jours au aux sur
  si vous tu nous il elle ou où très trop assez bien qu ça repas poids protéines déjeuner dîner oui non bonjour
  fais mets donne montre dis faire être avoir veux voudrais aime prendre perdre aide plaît autre chaque tous tout
  notre parce pendant entre aussi encore seulement vraiment maintenant alors matin nuit semaine semaines deux
  trois quatre cinq sept huit neuf dix`),
});
export const HERKENDE_TALEN=Object.freeze(Object.keys(KENWOORDEN));

// De taal van één tekst, of null als ze niet duidelijk is. Duidelijk = minstens twee verschillende kenwoorden van
// één taal, minstens dubbel zoveel als van elke andere taal en minstens twee meer. Zo blijft een Nederlandse vraag
// met Engelse woorden erin ("meal prep", "leg day", "AI") Nederlands, en beslist één los woord nooit. Elk woord
// telt één keer, hoe vaak het er ook staat.
export function taalVanTekst(tekst){
 const delen=new Set(String(tekst??'').toLowerCase().replace(/[’`]/g,"'").split(/[^a-zà-öø-ÿ]+/).filter(Boolean));
 const telling=HERKENDE_TALEN.map(taal=>[taal,[...delen].filter(deel=>KENWOORDEN[taal].has(deel)).length]).sort((a,b)=>b[1]-a[1]);
 const [[beste,aantal],[,tweede]]=telling;
 return aantal>=2&&aantal>=2*tweede&&aantal-tweede>=2?beste:null;
}

// De taal waarin het antwoord hoort: zie de drie stappen bovenaan. `berichten` is het gesprek zoals de handler het
// naar het model stuurt ({role,content}); `appTaal` is 'nl', 'en' of undefined.
export function antwoordTaal(berichten,appTaal){
 const vragen=(Array.isArray(berichten)?berichten:[]).filter(b=>b?.role==='user'&&typeof b.content==='string');
 for(let i=vragen.length-1;i>=0;i--){const taal=taalVanTekst(vragen[i].content);if(taal)return taal;}
 return appTaal==='en'?'en':'nl';
}

// De opdracht achteraan de regels, in de taal zelf. Ze verandert geen enkele regel, alleen de taal van het
// antwoord. Namen die iemand koos (een schema, een workout, een recept) en wat in een hulpmiddel gaat, blijven
// zoals ze zijn: de server vergelijkt de naam van een oefening letterlijk met de oefenlijst.
export const TAALOPDRACHT=Object.freeze({
 en:`LANGUAGE (this rule comes last and decides the language of your answer): the client writes in English. Write your entire answer in English, from the first word to the last sentence, even though your rules and the client's data above are in Dutch. Never switch to Dutch halfway. Say Dutch words from the data (foods, meals, labels, days) in English where an ordinary English word exists. Keep names that someone chose (a programme, a workout, a recipe, an exercise from the list) exactly as they are, also inside a tool call. All other rules stay the same; where a fixed text exists in English, use the English one.`,
 fr:`LANGUE (cette règle vient en dernier et décide de la langue de ta réponse) : le client écrit en français. Écris toute ta réponse en français, du premier mot à la dernière phrase, même si tes règles et les données du client ci-dessus sont en néerlandais. Ne repasse jamais au néerlandais en cours de réponse. Dis en français les mots néerlandais des données (aliments, repas, libellés, jours) quand un mot français courant existe. Garde tels quels les noms que quelqu'un a choisis (un programme, un entraînement, une recette, un exercice de la liste), aussi dans un appel d'outil. Toutes les autres règles restent les mêmes ; quand un texte fixe existe en français, utilise le texte français.`,
});
// De korte regel onder de laatste vraag: wat het model het laatst leest voor het antwoordt.
export const TAALREGEL=Object.freeze({en:'(Answer in English.)',fr:'(Réponds en français.)'});

// Wat naar het model gaat. Bij Nederlands exact wat binnenkwam (dezelfde tekst, dezelfde lijst). Bij Engels of
// Frans: de opdracht achteraan de regels en de korte regel onder de laatste vraag. De lijst die de handler
// bewaart (de kopie zonder naam, het gesprek van de klant) wordt nooit gewijzigd: dit is een nieuwe lijst.
export function metTaal(taal,systeem,berichten){
 if(!TAALOPDRACHT[taal])return {systeem,berichten};
 const laatste=berichten.findLastIndex(b=>b?.role==='user');
 return {
  systeem:`${systeem}\n\n${TAALOPDRACHT[taal]}`,
  berichten:berichten.map((b,i)=>i===laatste?{...b,content:`${b.content}\n\n${TAALREGEL[taal]}`}:b),
 };
}
