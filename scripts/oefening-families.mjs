// De oefeningen gegroepeerd per soort beweging, met de hand gemaakt (nr. 23 van de werklijst, 22/12/2026). Hieruit
// maakt scripts/maak-oefening-extra.mjs de lijst "lijkt hierop" (gelijk) in data/oefening-extra.json.
//
//   naam    enkel om het hier leesbaar te houden
//   kies    de oefeningen die we voorstellen, de meest gewone eerst; elk met een video. Een coach moet knikken bij deze lijst
//   dan     lijkt er iets minder op: enkel om aan te vullen tot vier
//   video   elke oefening met deze video hoort bij de groep (namen uit data/exercise-video/index.json, zonder "mdk-"). Kreeg
//           een oefening intussen een eigen video, dan telt de video die ze eerst leende (scripts/oefening-leende.json)
//   gedeeld de video's in deze groep dienen voor oefeningen die echt verschillen (rekken, yoga, conditie): dezelfde video
//           wil hier dus niet zeggen dat het dezelfde oefening is
//   ook     losse oefeningen die er ook bij horen: de Workout Guide-oefeningen zonder video, en oefeningen waarvan de video
//           ook voor een andere beweging dient. Dit wint van "video"
//
// De nummers zijn die van data/exercises.json zonder "ex_" en zonder voorloopnullen. Elke kiesbare oefening hoort bij precies
// één groep; het script en de test bewaken dat.
export const FAMILIES=[
 // Borst
 {naam:'borst: duwen',kies:'1 3 110 155 5 2198 3051 10127',
  video:'wg-bench-press wg-dumbbell-bench-press wg-smith-machine-bench-press wg-machine-chest-press alternating-floor-press extended-range-one-arm-kettlebell-floor-press leg-over-floor-press one-arm-kettlebell-floor-press one-arm-floor-press basis-druk-vooruit forward-drag-with-press'},
 {naam:'borst: schuin duwen',kies:'46 2 120 800 562 3999 10129',video:'wg-incline-bench-press wg-incline-dumbbell-press',ook:'120 10140 800'},
 {naam:'borst: naar beneden duwen',kies:'10124 797 619 55 890',video:'wg-decline-bench-press wg-decline-dumbbell-press',ook:'165 175 619 10141 797'},
 {naam:'borst: armen sluiten',kies:'4 49 38 10175',dan:'10133',video:'wg-cable-fly wg-pec-deck wg-dumbbell-fly wg-incline-cable-fly around-the-worlds bodyweight-flyes cable-iron-cross',ook:'10177 10178'},
 {naam:'borst: schuin sluiten',kies:'50 51',dan:'120 2 38',video:'',ook:'50 51 174 563 10168 10173'},
 {naam:'pullover',kies:'154 10392 147 10183 10184 934 10186',video:'basis-pullover wg-dumbbell-skull-crusher wide-grip-decline-barbell-pullover front-raise-and-pullover'},
 {naam:'push-up',kies:'5 54 3 110 10159 52 1178 568',video:'wg-push-up wg-wide-push-up wg-knee-push-up wg-incline-push-up wg-decline-push-up wg-typewriter-push-up wg-hindu-push-up',ook:'166 228 229 232 233 235 238 237'},
 {naam:'push-up: met snelheid',kies:'702 465 566 500 647 5',video:'wg-explosive-push-up plyo-kettlebell-pushups incline-push-up-depth-jump drop-push',ook:'234'},
 {naam:'borst: knijpen',kies:'153 10133 571 4 38',video:'wg-svend-press isometric-chest-squeezes',ook:'10133'},
 {naam:'bal wegduwen',kies:'647 453 455 864 456 720 702',video:'medicine-ball-chest-pass chest-push-from-3-point-stance chest-push-multiple-response chest-push-single-response chest-push-with-run-release supine-chest-throw return-push-from-stance heavy-bag-thrust'},
 {naam:'schouderbladen naar voren',kies:'2595 503 384 792 10754',video:'wg-scapular-push-up',ook:'236 384 503 792'},

 // Schouders
 {naam:'schouder: duwen',kies:'6 7 121 124 3999 73 10195 765',
  video:'wg-overhead-press wg-seated-dumbbell-press wg-machine-shoulder-press wg-standing-dumbbell-press wg-arnold-press alternating-cable-shoulder-press alternating-kettlebell-press two-arm-kettlebell-military-press one-arm-kettlebell-military-press-to-the-side one-arm-kettlebell-para-press kettlebell-seesaw-press see-saw-press-alternating-side-press anti-gravity-press basis-druk-omhoog',ook:'167'},
 {naam:'schouder: schuin duwen met de landmine',kies:'3999 610 10217 7 121 439 2 10195',video:'wg-landmine-press',ook:'176'},
 {naam:'schouder: duwen met de benen erbij',kies:'70 1886 670 495 705 819 625',video:'wg-push-press double-kettlebell-push-press one-arm-kettlebell-push-press double-kettlebell-jerk one-arm-kettlebell-jerk one-arm-kettlebell-split-jerk two-arm-kettlebell-jerk power-jerk split-jerk squat-jerk jerk-balance jerk-dip-squat log-lift circus-bell'},
 {naam:'van de grond tot boven het hoofd',kies:'463 462 665 2531 625 703 1886',video:'clean-and-jerk clean-and-press one-arm-kettlebell-clean-and-jerk'},
 {naam:'thruster',kies:'2531 2701 595 2304 1886 542',video:'kettlebell-thruster',ook:'2531 2701 3606 2304'},
 {naam:'armen zijwaarts heffen',kies:'8 74 122 614 3022 10238',dan:'78 79 839',video:'wg-lateral-raise wg-cable-lateral-raise wg-machine-lateral-raise lying-one-arm-lateral-raise one-arm-incline-lateral-raise basis-zijlig-arm-heffen crucifix'},
 {naam:'armen voorwaarts heffen',kies:'75 76 921 1360 4262 10251 10246',video:'wg-front-raise wg-cable-front-raise wg-plate-front-raise straight-raises-on-incline-bench',ook:'178'},
 {naam:'achterste schouder',kies:'9 40 77 10255 10 10284',video:'wg-rear-delt-fly wg-bent-over-rear-delt-raise wg-cable-rear-delt-fly wg-reverse-pec-deck wg-band-pull-apart wg-prone-t-raise sled-reverse-flye',ook:'179 180 246 292 10256'},
 {naam:'face pull',kies:'10 10261',dan:'40 9 386 77',video:'wg-face-pull',ook:'293 386 628'},
 {naam:'upright row',kies:'78 839 79 806 3512 879 4632',dan:'8 74 122',video:'wg-upright-row kettlebell-sumo-high-pull'},
 {naam:'schouder: naar buiten draaien',kies:'525 524 523 10274 10276 4409',video:'external-rotation external-rotation-with-band external-rotation-with-cable basis-schouder-rotatie-hoog',ook:'4409 10274'},
 {naam:'schouder: naar binnen draaien',kies:'429 569 10279 525 523',video:'cable-internal-rotation internal-rotation-with-band',ook:'10279'},
 {naam:'cuban press',kies:'523 10278 839 73 525',video:'cuban-press'},
 {naam:'armen in Y en W',kies:'10280 2734 1396 10282 10284 10288 10289',video:'wg-prone-y-raise basis-armen-w',ook:'245 248'},
 {naam:'halo',kies:'584 10291 10292 10251 602',video:'kettlebell-halo basis-halo kettlebell-pirate-ships'},
 {naam:'turkish get-up',kies:'596 10665 2719 597 598',video:'basis-opstaan-liggend kettlebell-turkish-get-up-lunge-style kettlebell-turkish-get-up-squat-style'},
 {naam:'windmill',kies:'598 3865 353 497 409 10665',video:'kettlebell-windmill advanced-kettlebell-windmill double-kettlebell-windmill bent-press',ook:'3865'},
 {naam:'handenstand',kies:'10226 7 6 121 10224 10221',video:'wg-handstand-push-up wg-wall-handstand-push-up wg-pike-push-up',ook:'230 231 239 240 241'},

 // Rug
 {naam:'rug: van boven naar je toe trekken',kies:'16 14 10315 373 60 3467 15 4177',
  video:'wg-lat-pulldown wg-wide-grip-lat-pulldown wg-close-grip-lat-pulldown wg-banded-lat-pulldown wg-pull-up wg-neutral-grip-pull-up',ook:'170 171 182 183 251 252 253 254 255 295'},
 {naam:'rug: van boven naar je toe trekken, onderhands',kies:'59 15 3725 14 10315 3467',video:'wg-chin-up wg-assisted-chin-up',ook:'59 184 185'},
 {naam:'muscle-up',kies:'654 599 10298 736 10299',video:'muscle-up kipping-muscle-up'},
 {naam:'touwklimmen',kies:'741 626 10474 14 16',video:'rope-climb london-bridges'},
 {naam:'rug: naar je toe trekken',kies:'19 17 10339 144 67 145 10343 878 146 10351',
  video:'wg-barbell-row wg-pendlay-row wg-dumbbell-bent-over-row wg-seated-row wg-machine-row wg-t-bar-row wg-chest-supported-row wg-inverted-row wg-banded-row alternating-kettlebell-row lying-cambered-barbell-row sled-row',ook:'168 169 243 244 294 3995'},
 {naam:'rug: naar je toe trekken met één arm',kies:'18 148 10340 671 10350 3634 10345',video:'wg-one-arm-dumbbell-row wg-single-arm-cable-row wg-meadows-row',ook:'181 10340 10358 10345 10363 4967 3634'},
 {naam:'rug: hoog naar je toe trekken',kies:'10353 620 10356 4507',dan:'16 144 19',video:'basis-trekken',ook:'620'},
 {naam:'renegade row',kies:'2536 363',dan:'18 10640 671',video:'alternating-renegade-row',ook:'2536'},
 {naam:'rug: met gestrekte armen naar beneden',kies:'147 1326 10392 154 742',video:'wg-straight-arm-pulldown cable-incline-pushdown'},
 {naam:'schouders optrekken',kies:'111 112 113 440 3292 4427 1397',video:'wg-dumbbell-shrug wg-shrug clean-shrug snatch-shrug',ook:'650 2500'},
 {naam:'onderrug strekken',kies:'125 4239 1614 149 138 1307 4676',video:'wg-back-extension wg-superman wg-reverse-hyperextension weighted-ball-hyperextension basis-buik-liggend',ook:'212 213 247'},

 // Benen
 {naam:'squat',kies:'25 119 28 123 41 26',video:'wg-squat wg-front-squat wg-smith-machine-squat barbell-hack-squat zercher-squats jefferson-squats kneeling-squat',ook:'210'},
 {naam:'squat in een toestel',kies:'28 119 123 41 25 115',video:'wg-belt-squat wg-hack-squat wg-leg-press smith-machine-leg-press'},
 {naam:'squat met een gewicht voor je borst',kies:'41 123 28 26 542 514',video:'wg-goblet-squat wg-heel-elevated-goblet-squat dumbbell-squat-to-a-bench front-squats-with-two-kettlebells',ook:'203 514'},
 {naam:'squat met weinig of geen gewicht',kies:'41 1777 826 10491 1787 43',video:'wg-bodyweight-squat wg-banded-squat',ook:'256 286 3107 10899'},
 {naam:'squat met brede stand',kies:'3279 2593 895 10513',dan:'4426 25 41',video:'wg-dumbbell-sumo-squat',ook:'204 2593 895 10513 10518'},
 {naam:'squat met gewicht boven het hoofd',kies:'692 4001 679 808 26 41',video:'overhead-squat one-arm-overhead-kettlebell-squats snatch-balance heaving-snatch-balance',ook:'4001'},
 {naam:'tegen de muur zitten',kies:'1777 1226 10512 10495 41',video:'wg-wall-sit',ook:'216 10495'},
 {naam:'uitvalspas',kies:'27 42 10528 2563 32 43',dan:'3251',video:'wg-split-squat wg-smith-machine-split-squat wg-bulgarian-split-squat wg-reverse-lunge wg-forward-lunge wg-walking-lunge wg-deficit-reverse-lunge lunge-pass-through',ook:'187 200 201 202 206 207 261'},
 {naam:'opstap',kies:'43 393 10549',dan:'27 42 10528',video:'wg-step-up wg-step-down',ook:'266'},
 {naam:'uitvalspas opzij',kies:'3240 3622 1689 10536 4426',dan:'42 27',video:'wg-lateral-lunge wg-cossack-squat',ook:'208 260 262'},
 {naam:'uitvalspas schuin naar achter',kies:'10537 10538 42 27 10528',video:'wg-curtsy-lunge',ook:'209 263 1261'},
 {naam:'squat op één been',kies:'10501 591 776 803 27 43',video:'wg-pistol-squat wg-assisted-pistol-squat wg-single-leg-box-squat',ook:'257 258 259 264 265'},
 {naam:'been strekken',kies:'29 10550 10551 135',dan:'119 28 10552',video:'wg-leg-extension wg-sissy-squat'},
 {naam:'been buigen',kies:'44 137 842 1765 1315 4424 10561 45',video:'wg-leg-curl wg-lying-leg-curl wg-seated-leg-curl standing-leg-curl'},
 {naam:'been buigen met eigen gewicht',kies:'10561 45 10562 10563 44 139',video:'wg-nordic-hamstring-curl wg-stability-ball-hamstring-curl wg-towel-hamstring-curl platform-hamstring-slides',ook:'277 278 279'},
 {naam:'romanian deadlift',kies:'21 857 805 10574 4528 10575 138 125',video:'wg-romanian-deadlift wg-dumbbell-romanian-deadlift wg-kettlebell-romanian-deadlift wg-smith-machine-romanian-deadlift',ook:'193 194 195 211'},
 {naam:'good morning',kies:'138 4494 374 3802',dan:'21 125 857',video:'wg-good-morning'},
 {naam:'romanian deadlift op één been',kies:'10572 10568 10577 3755 10579 21',video:'wg-single-leg-romanian-deadlift wg-landmine-romanian-deadlift',ook:'186 274 3755 10569 10573'},
 {naam:'deadlift',kies:'20 57 1026 56 21 143 2718 1235',video:'wg-deadlift wg-trap-bar-deadlift wg-rack-pull car-deadlift rickshaw-deadlift one-arm-side-deadlift'},
 {naam:'sumo deadlift',kies:'56 3241 57 1026 3279 20',video:'wg-sumo-deadlift wg-dumbbell-sumo-deadlift',ook:'205'},
 {naam:'kettlebell swing',kies:'142 2751',dan:'1372 21 881 675',video:'wg-kettlebell-swing vertical-swing'},
 {naam:'pull-through',kies:'1372 142 4528 138 31',video:'wg-cable-pull-through',ook:'196'},
 {naam:'hip thrust',kies:'31 10599 10604 10600 141 3753 557',video:'wg-hip-thrust wg-dumbbell-hip-thrust wg-barbell-glute-bridge',ook:'189 190 191 192 280 281'},
 {naam:'heupen optillen vanaf de grond',kies:'141 10603 557 10608 2152 10604 31',video:'wg-glute-bridge wg-dumbbell-glute-bridge wg-single-leg-glute-bridge wg-glute-bridge-march physioball-hip-bridge wg-frog-pump basis-heup-liggend',ook:'188 269 270 282 10608'},
 {naam:'been naar achter',kies:'114 555 10610 10611',dan:'31 4239 141',video:'wg-cable-kickback wg-banded-kickback wg-donkey-kick basis-heup-strekken downward-facing-balance',ook:'197 271 287 289'},
 {naam:'been opzij',kies:'116 10614 10615 2671 10613 10087',video:'wg-hip-abduction-machine wg-cable-standing-hip-abduction wg-fire-hydrant basis-been-zijwaarts',ook:'198 272 273 275 276 283 284 285 288 290 291 2671'},
 {naam:'been naar binnen',kies:'117 376 10587 2961 10586 4426',video:'wg-hip-adduction-machine wg-cable-standing-hip-adduction basis-zijlig',ook:'199 312 10586 10587'},
 {naam:'kuiten staand',kies:'33 836 795 443 828 445 4257 10620',video:'wg-calf-raise wg-standing-calf-raise wg-leg-press-calf-raise wg-single-leg-calf-raise calf-raise-on-a-dumbbell',ook:'214 215 267 268'},
 {naam:'kuiten zittend',kies:'126 388 513 443 33',video:'wg-seated-calf-raise'},
 {naam:'voet optrekken',kies:'10626 10627 10628 804',video:'basis-tenen-heffen smith-machine-reverse-calf-raises'},
 {naam:'knie heffen',kies:'4771 556 10589 10590 616 107',video:'hip-flexion-with-band leg-lift basis-zittend-been',ook:'4771 10589'},
 {naam:'evenwicht op de voeten',kies:'10788 10626 10627 10620',video:'balance-board'},

 // Armen
 {naam:'curl',kies:'22 23 85 645 3255 4260 10409 80',video:'wg-bicep-curl wg-ez-bar-curl wg-cable-curl wg-drag-curl overhead-cable-curl lying-cable-curl lying-close-grip-bar-curl-on-high-pulley',ook:'218 10403'},
 {naam:'curl met steun voor de arm',kies:'83 84 130 433 87 156 1825',video:'wg-preacher-curl wg-spider-curl wg-concentration-curl'},
 {naam:'curl met de arm achter het lichaam',kies:'81 10404 380 156 85 23',video:'wg-incline-dumbbell-curl lying-supine-dumbbell-curl',ook:'10404'},
 {naam:'hammer curl',kies:'24 86 1308 10415 88 476',video:'wg-hammer-curl wg-rope-hammer-curl',ook:'82 710'},
 {naam:'curl met de handpalm naar beneden',kies:'88 837 728 1319 24 86',video:'wg-reverse-curl',ook:'727 728 902 903 10418'},
 {naam:'triceps: naar beneden duwen',kies:'158 11 3709 646',dan:'95 90 91',video:'wg-tricep-pushdown wg-rope-tricep-pushdown machine-triceps-extension'},
 {naam:'triceps: boven het hoofd',kies:'13 91 10428 3157 588 10435',dan:'158 12',video:'wg-dumbbell-overhead-tricep-extension wg-overhead-tricep-extension wg-single-arm-dumbbell-tricep-extension kettlebell-overhead-triceps-extension standing-overhead-barbell-triceps-extension sled-overhead-triceps-extension standing-towel-triceps-extension cable-incline-triceps-extension',ook:'220'},
 {naam:'triceps: liggend strekken',kies:'12 90 10450 377 10451 871',dan:'91 158',video:'wg-skull-crusher wg-single-dumbbell-skullcrusher decline-dumbbell-triceps-extension one-arm-pronated-dumbbell-triceps-extension one-arm-supinated-dumbbell-triceps-extension tate-press',ook:'219 484'},
 {naam:'triceps: smal drukken',kies:'89 466 796 96 159 39',video:'wg-close-grip-bench-press',ook:'466 796 5055 10135'},
 {naam:'dips',kies:'39 159 3383 157 89',dan:'736',video:'wg-dip wg-chest-dip wg-assisted-dip wg-bench-dip',ook:'173 177 242'},
 {naam:'triceps: met eigen gewicht',kies:'96 157 412 10156 89',dan:'10438 39',video:'wg-diamond-push-up body-tricep-press body-up basis-strekken-arm',ook:'565 10156'},
 {naam:'triceps: kickback',kies:'95 10455 3328',dan:'158 90 91',video:'wg-tricep-kickback'},
 {naam:'pols buigen',kies:'10458 696 441 1395 898 10460',video:'wg-wrist-curl',ook:'172'},
 {naam:'pols strekken',kies:'10463 10464 10465 10466 88 898',video:'wg-wrist-extension wrist-roller',ook:'221'},
 {naam:'onderarm draaien',kies:'10467 10469 899 10468 10470 10471',video:'basis-onderarm-draaien dumbbell-lying-pronation dumbbell-lying-supination wrist-rotations-with-straight-bar',ook:'10471 10472'},
 {naam:'grijpkracht',kies:'106 10474 700 10475 2488 845',video:'plate-pinch standing-olympic-plate-hand-squeeze wg-dead-hang',ook:'249 250 1649 10473 10475'},

 // Buik en romp
 {naam:'crunch',kies:'160 36 352 520 10652 162 485',video:'wg-crunch wg-cable-crunch ab-crunch-machine exercise-ball-crunch crunch-hands-overhead cocoons frog-sit-ups 3-4-sit-up',ook:'226 301 485'},
 {naam:'sit-up',kies:'162 10661 108 10664 160 36 352',video:'wg-ab-mat-sit-up wg-decline-sit-up otis-up press-sit-up'},
 {naam:'schuine crunch',kies:'109 10654 658 37 104 489',video:'wg-bicycle-crunch side-jackknife bosu-ball-cable-crunch-with-side-bends',ook:'302 489 603 658 659 10654'},
 {naam:'benen heffen: hangend of in steun',kies:'35 107 4008 600',dan:'133 161 434 10670',video:'wg-hanging-leg-raise wg-hanging-knee-raise wg-captains-chair-knee-raise',ook:'225 600'},
 {naam:'benen heffen: op de grond',kies:'133 161 10670 434',dan:'107 4008 100',video:'wg-lying-leg-raise wg-seated-knee-tuck flat-bench-leg-pull-in leg-pull-in wg-flutter-kick wg-v-up',ook:'299 300 309 310 313'},
 {naam:'heupen oprollen',kies:'161 434 799 869 107 133 490',video:'wg-reverse-crunch smith-machine-hip-raise suspended-reverse-crunch butt-ups'},
 {naam:'benen draaien in rug- of hanglig',kies:'10675 10672 109 133 37',video:'',ook:'10672 10675'},
 {naam:'plank',kies:'34 10633 10634 100 98 10636 99',video:'wg-plank wg-hollow-body-hold wg-inchworm wg-bear-plank',ook:'298 303 304 305 308'},
 {naam:'romp stil houden op de grond',kies:'100 164 3249 3242 34',dan:'99 163',video:'wg-dead-bug wg-bird-dog basis-staan',ook:'297'},
 {naam:'uitrollen',kies:'98 378 2243 10684 10685 34',video:'wg-ab-wheel barbell-rollout-from-bench suspended-fallout'},
 {naam:'knieën naar je toe in plank',kies:'163 521 10677 10676 10678 10680',dan:'34 10637',video:'wg-mountain-climber exercise-ball-pull-in',ook:'10679 10680 10681'},
 {naam:'zijplank',kies:'104 101 105 995 34 3926',video:'wg-side-plank',ook:'311'},
 {naam:'romp draaien',kies:'10689 10706 10691 10692 10705 37 10707',video:'wg-cable-woodchop landmine-180s medicine-ball-full-twist seated-barbell-twist spell-caster kettlebell-figure-8 kettlebell-pass-between-the-legs',ook:'222 296 4758 10691 10692 10705 10706 10707'},
 {naam:'russian twist',kies:'37 1563 3499 436 109 10689',video:'wg-weighted-russian-twist cable-russian-twists'},
 {naam:'draaien tegenhouden',kies:'101 102 104 105 10689 34',video:'wg-pallof-press wg-banded-pallof-press wg-half-kneeling-pallof-press',ook:'223 224'},
 {naam:'opzij buigen',kies:'995 390 3502 3091 10702 105',video:'wg-dumbbell-side-bend weighted-ball-side-bend',ook:'227'},
 {naam:'kruipen',kies:'10889 10644 163 10637 10890',video:'wg-bear-crawl',ook:'306 307'},
 {naam:'bal gooien of slaan met de romp',kies:'691 677 1885 854 866 371 649',video:'overhead-slam one-arm-medicine-ball-slam catch-and-overhead-throw standing-two-arm-overhead-throw supine-one-arm-overhead-throw supine-two-arm-overhead-throw backward-medicine-ball-throw medicine-ball-scoop-throw sledgehammer-swings',ook:'1885'},
 {naam:'nek',gedeeld:true,kies:'10724 10725 10726 572 573 756',video:'isometric-neck-exercise-front-and-back isometric-neck-exercise-sides lying-face-down-plate-neck-resistance lying-face-up-plate-neck-resistance seated-head-harness-neck-resistance basis-nek'},

 // Gewichtheffen, strongman, dragen
 {naam:'clean',kies:'703 502 547 586 460 798 664',video:'clean power-clean power-clean-from-blocks clean-from-blocks hang-clean hang-clean-below-the-knees split-clean clean-pull dumbbell-clean kettlebell-dead-clean kettlebell-hang-clean alternating-hang-clean double-kettlebell-alternating-hang-clean one-arm-kettlebell-clean one-arm-open-palm-kettlebell-clean open-palm-kettlebell-clean two-arm-kettlebell-clean bottoms-up-clean-from-the-hang-position smith-machine-hang-power-clean rack-delivery'},
 {naam:'snatch',kies:'707 3126 672 549 810 496 807',video:'snatch power-snatch power-snatch-from-blocks snatch-from-blocks hang-snatch hang-snatch-below-knees split-snatch muscle-snatch snatch-pull double-kettlebell-snatch one-arm-kettlebell-snatch one-arm-kettlebell-split-snatch',ook:'3126'},
 {naam:'zware dingen tillen',kies:'10898 743 580 367 872 20',video:'atlas-stone-trainer atlas-stones keg-load sandbag-load tire-flip basis-tillen'},
 {naam:'dragen',kies:'106 105 2488 2492 10716 10721 900',video:'wg-farmer-carry basis-dragen conans-wheel rickshaw-carry yoke-walk power-stairs'},
 {naam:'slee',kies:'788 10067 785 10592 10591 370 395',video:'sled-push sled-drag-harness backward-drag basis-slee-duwen bear-crawl-sled-drags sled-overhead-backward-walk'},

 // Springen en lopen
 {naam:'springen vanuit de squat',kies:'10505 737 3349 10870 855 3117',video:'wg-jump-squat rocket-jump star-jump kneeling-jump-squat knee-tuck-jump double-leg-butt-kick',ook:'217'},
 {naam:'op of van een box springen',kies:'10870 537 396 3822 10872 737 843',video:'basis-sprong box-jump-multiple-response front-box-jump bench-jump depth-jump-leap linear-depth-jump dumbbell-seated-box-jump quick-leap'},
 {naam:'vooruit springen',kies:'843 2569 538 10877 558 10870',video:'standing-long-jump front-cone-hops-or-hurdle-hops hurdle-hops',ook:'2569 10874'},
 {naam:'springen in spreidstand',kies:'820 10541 744 861 10526 780',video:'split-jump scissors-jump stride-jump-crossover',ook:'10526 10541'},
 {naam:'zijwaarts springen',kies:'611 612 613 769 356 771 778',video:'wg-skater-hop lateral-box-jump lateral-cone-hops single-leg-lateral-hop side-hop-sprint side-standing-long-jump alternate-leg-diagonal-bound side-to-side-box-shuffle',ook:'319'},
 {naam:'springen op één been',kies:'4039 777 783 780 778 420',video:'single-leg-hop-progression single-leg-push-off single-leg-stride-jump box-skip',ook:'4039'},
 {naam:'loopoefeningen',kies:'10880 2565 526 10881 10885 623 10884',video:'fast-skipping linear-3-part-start-technique linear-acceleration-wall-drill moving-claw-series single-leg-butt-kick bench-sprint wg-high-knees',ook:'317 2565 10884 10885'},
 {naam:'snelle voeten en zijwaarts verplaatsen',kies:'10886 10883 10887 771 10880 448',video:'carioca-quick-step wg-lateral-shuffle wg-fast-feet single-cone-sprint-drill',ook:'320 321'},
 {naam:'burpee',gedeeld:true,kies:'10875 10877 163 10879 3348 10876',video:'wg-burpee',ook:'314 315 316 322'},
 {naam:'jumping jack',kies:'855 10880 163 2565 10883',video:'',ook:'318 323'},

 // Conditie
 {naam:'conditie: lopen',gedeeld:true,kies:'10075 10038 10826 10824 10009 10837 10829',video:'wg-running',ook:'338'},
 {naam:'conditie: wandelen',gedeeld:true,kies:'10111 10832 10830 10831 10829 10009',video:'wg-walking',ook:'339 348 349'},
 {naam:'conditie: fietsen',gedeeld:true,kies:'10009 10833 10071 10836 10837 10829 10075',video:'wg-cycling',ook:'340 346'},
 {naam:'conditie: roeien en trekken',gedeeld:true,kies:'10837 10863 10838 10839 10009 10841',video:'wg-rowing wg-skierg',ook:'341 347 10840'},
 {naam:'conditie: trappen en stappen',gedeeld:true,kies:'10829 10845 10111 10009 10852 10837',video:'wg-stair-climber',ook:'342 343 10852 10865'},
 {naam:'conditie: zwemmen',gedeeld:true,kies:'10841 10842 10843 10844 10837',video:'wg-swimming',ook:'344 10844'},
 {naam:'conditie: springen, dansen en boksen',gedeeld:true,kies:'10846 10848 10851 10852 10850 10847 10829',video:'wg-jump-rope wg-jumping-jack basis-stoot basis-trap',ook:'345 10850'},
 {naam:'conditie: balsport en racketsport',gedeeld:true,kies:'10853 10855 10854 10856 10857 10858',video:'',ook:'10853 10854 10855 10856 10857 10858 10859 10860 10861'},
 {naam:'conditie: glijden',gedeeld:true,kies:'4636 10091 10863 10864 10009',video:'',ook:'4636 10091 10864'},
 {naam:'conditie: battle ropes',gedeeld:true,kies:'10866 10867 10868 10869 10837',video:'wg-battle-ropes',ook:'350'},

 // Rekken en losmaken
 {naam:'rek: hamstrings',gedeeld:true,kies:'1201 10050 10102 1783 10096 10082 10819',video:'basis-rek-voorover basis-rek-zittend',ook:'327 332 334 10001 10050 1766 1783 10819'},
 {naam:'rek: voorkant dij en heup',gedeeld:true,kies:'3617 2110 10051 1153 10094 1779 10739',video:'basis-buiklig-been basis-rek-knielend basis-zijlig-knie wg-standing-quad-stretch',ook:'326 331 333 2110 10004 10028 10044 10054'},
 {naam:'rek: kuit en enkel',gedeeld:true,kies:'10095 10101 10743 10011 10744 1675',video:'basis-rek-kuit wg-wall-calf-stretch basis-zittend-voet',ook:'336 1675'},
 {naam:'rek: billen',gedeeld:true,kies:'1420 1700 10006 10810 10729 10039 10059',video:'basis-rek-liggend basis-zittend-heup basis-duif',ook:'1155 1696 10033 10039 10729'},
 {naam:'rek: binnenkant dij',gedeeld:true,kies:'10003 10732 10104 10047 10731 10812',video:'basis-rek-spreid',ook:'337 10027 10047 10088 10731 10812 3686'},
 {naam:'rek: borst en biceps',gedeeld:true,kies:'1583 10023 1571 1584 10079 10077',video:'basis-armen-achter basis-bal-achterover basis-rek-handen-achter',ook:'329 1510'},
 {naam:'rek: rug',gedeeld:true,kies:'4288 10056 10060 1257 10109 1656 10031',video:'wg-childs-pose basis-handen-samen basis-rug-bol basis-rek-zijwaarts basis-zijlig-arm-boven basis-rek-steun basis-stoel-rug',ook:'324 330 3695 10019 10092'},
 {naam:'rek: schouder en triceps',gedeeld:true,kies:'5340 10061 1270 10083 10107 10079',video:'basis-rek-arm basis-rek-triceps',ook:'335 5340 10061 10083'},
 {naam:'rek: nek',gedeeld:true,kies:'1215 3589 10760 10761 10762 10085',video:'basis-rek-nek'},
 {naam:'rek: pols',gedeeld:true,kies:'2018 5341 10041 1703',video:'basis-rek-pols',ook:'1703'},
 {naam:'losmaken: schouders',gedeeld:true,kies:'10752 10757 10753 10754 10755 3501',video:'basis-armen-omhoog basis-muur-leunen basis-schouder-rotatie kneeling-arm-drill',ook:'325'},
 {naam:'losmaken: bovenrug',gedeeld:true,kies:'10745 10746 10747 10748 10749 10815',video:'basis-zijlig-romp',ook:'328 3434 10105 10112 10745 10747 10748 10749 10814 10815'},
 {naam:'losmaken: heupen',gedeeld:true,kies:'10730 10736 10733 10740 2788 10026 10738',video:'basis-heup-cirkel basis-been-heffen',ook:'10032 10040 10730 10733 10734 10740 10738'},

 // Yoga
 {naam:'yoga: staand',gedeeld:true,kies:'10779 10780 10792 10786 10782 10784',video:'basis-uitval',ook:'4287 10783 10784 10785 10789 10795 10796 10797 10798 4289'},
 {naam:'yoga: evenwicht',gedeeld:true,kies:'10788 10781 10787 10790 10791',video:'basis-evenwicht'},
 {naam:'yoga: rug naar achter',gedeeld:true,kies:'10775 10774 10776 10799 10803 2852 10802',video:'basis-cobra basis-rug-op-de-buik basis-rek-achterover',ook:'10799 10809'},
 {naam:'yoga: steunen op de armen',gedeeld:true,kies:'10773 4454 10807 10808 10806 10805',video:'basis-yoga basis-hoofdstand basis-kraai basis-benen-liggend basis-rug-rol',ook:'4326 4327'},
 {naam:'yoga: op de grond',gedeeld:true,kies:'10813 10814 10815 10817 10821 10818 10816',video:'basis-rugligging basis-knielen-op basis-hand-achter-rug basis-v-zit',ook:'10818'},

 // Foamroller en massagebal
 {naam:'foamroller: benen',gedeeld:true,kies:'10069 10029 10012 10763 10034 10002',video:'basis-rollen-been'},
 {naam:'foamroller: bovenlichaam',gedeeld:true,kies:'10764 10042 10072 10045 10767 10768',video:'basis-rollen basis-nek-liggend'},
 {naam:'massagebal',gedeeld:true,kies:'10772 10769 10770 10771 10024',video:'basis-bal-muur',ook:'10024 10772'},
];

// Oefeningen waarvoor de groep niet volstaat: hier staat de lijst zelf.
export const EIGEN={
 83:'84 130 156 87',
 84:'83 130 433 156',
 130:'83 84 433 87',
 100:'164 34 99 3249',
 164:'100 34 99 149',
 55:'39 159 619 797 736',
 105:'106 2488 2492 995 104',
 106:'105 2488 2492 10721 900',
};
