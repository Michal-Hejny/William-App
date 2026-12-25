/**
 * WILLIAM – KATALOG VETERINÁRNÍCH PŘÍPRAVKŮ PRO PSY V ČR
 * =======================================================
 * Ověřený offline přehled vakcín, odčervení, antiparazitik a častých léků
 * registrovaných a běžně nabízených ve veterinárních ordinacích a lékárnách
 * v České republice (SVS, ÚSKVBL, Bioveta, MSD, Zoetis, Boehringer Ingelheim,
 * Virbac, Elanco, KRKA, Ceva).
 *
 * Použití:
 *   - Napojeno výhradně na rozbalovací tabulky s výběrem v dialogu `#dialog-vet-record`.
 *   - Vždy zůstává možnost zvolit „Jiný přípravek (zadat vlastní název)…“.
 */
(function (root) {
  'use strict';

  const VACCINES = Object.freeze([
    // Kombinované se vzteklinou (komplet v 1 dávce)
    {
      id: 'vac-biocan-novel-dhppil4r',
      group: 'Kombinované se vzteklinou (komplet v 1 dávce)',
      product: 'Biocan Novel DHPPi/L4R',
      title: 'DHPPi + L4 + Vzteklina',
      spectrum: 'Psinka, hepatitida, parvoviróza, parainfluenza, leptospiróza (4 kmeny), vzteklina',
      intervalLabel: '1 rok',
      nextMonths: 12,
      nextDays: 0
    },
    {
      id: 'vac-versican-plus-dhppil4r',
      group: 'Kombinované se vzteklinou (komplet v 1 dávce)',
      product: 'Versican Plus DHPPi/L4R',
      title: 'DHPPi + L4 + Vzteklina',
      spectrum: 'Psinka, adenoviry, parvoviróza, parainfluenza, leptospiróza (4 kmeny), vzteklina',
      intervalLabel: '1 rok',
      nextMonths: 12,
      nextDays: 0
    },
    {
      id: 'vac-eurican-dappi-lr',
      group: 'Kombinované se vzteklinou (komplet v 1 dávce)',
      product: 'Eurican DAPPi-LR',
      title: 'DHPPi + L + Vzteklina',
      spectrum: 'Psinka, hepatitida, parvoviróza, parainfluenza, leptospiróza, vzteklina',
      intervalLabel: '1 rok',
      nextMonths: 12,
      nextDays: 0
    },
    {
      id: 'vac-canigen-dha2ppi-lr',
      group: 'Kombinované se vzteklinou (komplet v 1 dávce)',
      product: 'Canigen DHA2PPi/LR',
      title: 'DHPPi + L + Vzteklina',
      spectrum: 'Psinka, adenoviry, parvoviróza, parainfluenza, leptospiróza, vzteklina',
      intervalLabel: '1 rok',
      nextMonths: 12,
      nextDays: 0
    },
    {
      id: 'vac-biocan-dhppilr',
      group: 'Kombinované se vzteklinou (komplet v 1 dávce)',
      product: 'Biocan DHPPi+LR',
      title: 'DHPPi + L + Vzteklina',
      spectrum: 'Psinka, hepatitida, parvoviróza, parainfluenza, leptospiróza, vzteklina',
      intervalLabel: '1 rok',
      nextMonths: 12,
      nextDays: 0
    },
    {
      id: 'vac-canvac-dhppil-r',
      group: 'Kombinované se vzteklinou (komplet v 1 dávce)',
      product: 'Canvac DHPPiL+R',
      title: 'DHPPi + L + Vzteklina',
      spectrum: 'Psinka, hepatitida, parvoviróza, parainfluenza, leptospiróza, vzteklina',
      intervalLabel: '1 rok',
      nextMonths: 12,
      nextDays: 0
    },
    {
      id: 'vac-nobivac-dhppi-rl',
      group: 'Kombinované se vzteklinou (komplet v 1 dávce)',
      product: 'Nobivac DHPPi + Nobivac RL',
      title: 'DHPPi + L + Vzteklina',
      spectrum: 'Psinka, hepatitida, parvoviróza, parainfluenza, leptospiróza, vzteklina',
      intervalLabel: '1 rok',
      nextMonths: 12,
      nextDays: 0
    },

    // Kombinované infekční s leptospirózou (DHPPi + L4 / L)
    {
      id: 'vac-nobivac-dhppi-l4',
      group: 'Kombinované infekční s leptospirózou (DHPPi + L4 / L)',
      product: 'Nobivac DHPPi + Nobivac L4',
      title: 'DHPPi + L4',
      spectrum: 'Psinka, hepatitida, parvoviróza, parainfluenza, leptospiróza (4 kmeny)',
      intervalLabel: '1 rok',
      nextMonths: 12,
      nextDays: 0
    },
    {
      id: 'vac-biocan-novel-dhppil4',
      group: 'Kombinované infekční s leptospirózou (DHPPi + L4 / L)',
      product: 'Biocan Novel DHPPi/L4',
      title: 'DHPPi + L4',
      spectrum: 'Psinka, adenoviry (CAV-1/2), parvoviróza, parainfluenza, leptospiróza (4 kmeny)',
      intervalLabel: '1 rok',
      nextMonths: 12,
      nextDays: 0
    },
    {
      id: 'vac-versican-plus-dhppil4',
      group: 'Kombinované infekční s leptospirózou (DHPPi + L4 / L)',
      product: 'Versican Plus DHPPi/L4',
      title: 'DHPPi + L4',
      spectrum: 'Psinka, adenoviry, parvoviróza, parainfluenza, leptospiróza (4 kmeny)',
      intervalLabel: '1 rok',
      nextMonths: 12,
      nextDays: 0
    },
    {
      id: 'vac-eurican-dappi-lmulti',
      group: 'Kombinované infekční s leptospirózou (DHPPi + L4 / L)',
      product: 'Eurican DAPPi-Lmulti',
      title: 'DHPPi + L4 (Lmulti)',
      spectrum: 'Psinka, adenoviry, parvoviróza, parainfluenza, leptospiróza (multi)',
      intervalLabel: '1 rok',
      nextMonths: 12,
      nextDays: 0
    },
    {
      id: 'vac-canigen-dhppil',
      group: 'Kombinované infekční s leptospirózou (DHPPi + L4 / L)',
      product: 'Canigen DHPPi/L',
      title: 'DHPPi + L',
      spectrum: 'Psinka, hepatitida, parvoviróza, parainfluenza, leptospiróza',
      intervalLabel: '1 rok',
      nextMonths: 12,
      nextDays: 0
    },
    {
      id: 'vac-vanguard-plus-5l',
      group: 'Kombinované infekční s leptospirózou (DHPPi + L4 / L)',
      product: 'Vanguard Plus 5/L',
      title: 'DHPPi + L',
      spectrum: 'Psinka, hepatitida, adenoviry, parvoviróza, parainfluenza, leptospiróza',
      intervalLabel: '1 rok',
      nextMonths: 12,
      nextDays: 0
    },
    {
      id: 'vac-biocan-dhppil',
      group: 'Kombinované infekční s leptospirózou (DHPPi + L4 / L)',
      product: 'Biocan DHPPi+L',
      title: 'DHPPi + L',
      spectrum: 'Psinka, hepatitida, parvoviróza, parainfluenza, leptospiróza',
      intervalLabel: '1 rok',
      nextMonths: 12,
      nextDays: 0
    },
    {
      id: 'vac-canvac-8',
      group: 'Kombinované infekční s leptospirózou (DHPPi + L4 / L)',
      product: 'Canvac 8 (DHPPiL)',
      title: 'DHPPi + L',
      spectrum: 'Psinka, hepatitida, laryngotracheitida, parvoviróza, parainfluenza, leptospiróza',
      intervalLabel: '1 rok',
      nextMonths: 12,
      nextDays: 0
    },

    // Samostatná vzteklina (R)
    {
      id: 'vac-nobivac-rabies',
      group: 'Samostatná vzteklina (R)',
      product: 'Nobivac Rabies',
      title: 'Vzteklina',
      spectrum: 'Povinná vakcinace proti vzteklině (až 3letá imunita)',
      intervalLabel: '1–3 roky',
      nextMonths: 36,
      nextDays: 0
    },
    {
      id: 'vac-rabisin',
      group: 'Samostatná vzteklina (R)',
      product: 'Rabisin',
      title: 'Vzteklina',
      spectrum: 'Povinná vakcinace proti vzteklině (až 3letá imunita)',
      intervalLabel: '1–3 roky',
      nextMonths: 36,
      nextDays: 0
    },
    {
      id: 'vac-rabigen-mono',
      group: 'Samostatná vzteklina (R)',
      product: 'Rabigen Mono',
      title: 'Vzteklina',
      spectrum: 'Povinná vakcinace proti vzteklině (revakcinace po 3 letech)',
      intervalLabel: 'až 3 roky',
      nextMonths: 36,
      nextDays: 0
    },
    {
      id: 'vac-versiguard-rabies',
      group: 'Samostatná vzteklina (R)',
      product: 'Versiguard Rabies',
      title: 'Vzteklina',
      spectrum: 'Povinná vakcinace proti vzteklině (až 3letá imunita)',
      intervalLabel: '1–3 roky',
      nextMonths: 36,
      nextDays: 0
    },
    {
      id: 'vac-biocan-novel-r',
      group: 'Samostatná vzteklina (R)',
      product: 'Biocan Novel R',
      title: 'Vzteklina',
      spectrum: 'Povinná vakcinace proti vzteklině (až 3letá imunita)',
      intervalLabel: '1–3 roky',
      nextMonths: 36,
      nextDays: 0
    },
    {
      id: 'vac-biocan-r',
      group: 'Samostatná vzteklina (R)',
      product: 'Biocan R',
      title: 'Vzteklina',
      spectrum: 'Povinná vakcinace proti vzteklině (dle schématu výrobce)',
      intervalLabel: '1–3 roky',
      nextMonths: 12,
      nextDays: 0
    },
    {
      id: 'vac-canvac-r',
      group: 'Samostatná vzteklina (R)',
      product: 'Canvac R',
      title: 'Vzteklina',
      spectrum: 'Povinná vakcinace proti vzteklině (každoroční přeočkování)',
      intervalLabel: '1 rok',
      nextMonths: 12,
      nextDays: 0
    },

    // Štěněcí a základní virové vakcíny (Puppy / DHP / DHPPi)
    {
      id: 'vac-nobivac-dp-plus',
      group: 'Štěněcí a základní virové vakcíny (Puppy / DHP / DHPPi)',
      product: 'Nobivac DP Plus',
      title: 'Štěněcí vakcína (DP)',
      spectrum: 'Psinka a parvoviróza (časná štěněcí ochrana)',
      intervalLabel: '3 týdny',
      nextMonths: 0,
      nextDays: 21
    },
    {
      id: 'vac-biocan-novel-puppy',
      group: 'Štěněcí a základní virové vakcíny (Puppy / DHP / DHPPi)',
      product: 'Biocan Novel Puppy',
      title: 'Štěněcí vakcína (DP)',
      spectrum: 'Psinka a parvoviróza u štěňat',
      intervalLabel: '3 týdny',
      nextMonths: 0,
      nextDays: 21
    },
    {
      id: 'vac-biocan-puppy',
      group: 'Štěněcí a základní virové vakcíny (Puppy / DHP / DHPPi)',
      product: 'Biocan Puppy',
      title: 'Štěněcí vakcína (DP)',
      spectrum: 'Psinka a parvoviróza od 5. týdne věku',
      intervalLabel: '3 týdny',
      nextMonths: 0,
      nextDays: 21
    },
    {
      id: 'vac-vanguard-plus-puppy',
      group: 'Štěněcí a základní virové vakcíny (Puppy / DHP / DHPPi)',
      product: 'Vanguard Plus Puppy',
      title: 'Štěněcí vakcína (DHPPi)',
      spectrum: 'Psinka, parvoviróza, adenoviry a parainfluenza od 5 týdnů',
      intervalLabel: '3 týdny',
      nextMonths: 0,
      nextDays: 21
    },
    {
      id: 'vac-nobivac-dhp',
      group: 'Štěněcí a základní virové vakcíny (Puppy / DHP / DHPPi)',
      product: 'Nobivac DHP',
      title: 'DHP (základní virová)',
      spectrum: 'Psinka, infekční hepatitida, parvoviróza',
      intervalLabel: 'až 3 roky',
      nextMonths: 36,
      nextDays: 0
    },
    {
      id: 'vac-nobivac-dhppi',
      group: 'Štěněcí a základní virové vakcíny (Puppy / DHP / DHPPi)',
      product: 'Nobivac DHPPi',
      title: 'DHPPi',
      spectrum: 'Psinka, hepatitida, parvoviróza, parainfluenza',
      intervalLabel: '1 rok',
      nextMonths: 12,
      nextDays: 0
    },
    {
      id: 'vac-biocan-novel-dhppi',
      group: 'Štěněcí a základní virové vakcíny (Puppy / DHP / DHPPi)',
      product: 'Biocan Novel DHPPi',
      title: 'DHPPi',
      spectrum: 'Psinka, adenoviry, parvoviróza, parainfluenza',
      intervalLabel: '1 rok',
      nextMonths: 12,
      nextDays: 0
    },
    {
      id: 'vac-versican-plus-dhppi',
      group: 'Štěněcí a základní virové vakcíny (Puppy / DHP / DHPPi)',
      product: 'Versican Plus DHPPi',
      title: 'DHPPi',
      spectrum: 'Psinka, adenoviry, parvoviróza, parainfluenza',
      intervalLabel: '1 rok',
      nextMonths: 12,
      nextDays: 0
    },
    {
      id: 'vac-canigen-dhppi',
      group: 'Štěněcí a základní virové vakcíny (Puppy / DHP / DHPPi)',
      product: 'Canigen DHPPi',
      title: 'DHPPi',
      spectrum: 'Psinka, parvoviróza, adenoviry, parainfluenza',
      intervalLabel: '1 rok',
      nextMonths: 12,
      nextDays: 0
    },

    // Psincový kašel a leptospiróza (KC / Respi / L4)
    {
      id: 'vac-nobivac-kc',
      group: 'Psincový kašel a leptospiróza (KC / Respi / L4)',
      product: 'Nobivac KC',
      title: 'Psincový kašel (KC)',
      spectrum: 'Bordetella bronchiseptica a parainfluenza (nosní kapky)',
      intervalLabel: '1 rok',
      nextMonths: 12,
      nextDays: 0
    },
    {
      id: 'vac-biocan-novel-respi',
      group: 'Psincový kašel a leptospiróza (KC / Respi / L4)',
      product: 'Biocan Novel Respi',
      title: 'Psincový kašel (Respi)',
      spectrum: 'Bordetella bronchiseptica a parainfluenza (intranazální)',
      intervalLabel: '1 rok',
      nextMonths: 12,
      nextDays: 0
    },
    {
      id: 'vac-versican-plus-bb-oral',
      group: 'Psincový kašel a leptospiróza (KC / Respi / L4)',
      product: 'Versican Plus Bb Oral',
      title: 'Psincový kašel (oral)',
      spectrum: 'Bordetella bronchiseptica (perorální aplikace)',
      intervalLabel: '1 rok',
      nextMonths: 12,
      nextDays: 0
    },
    {
      id: 'vac-eurican-pneumo',
      group: 'Psincový kašel a leptospiróza (KC / Respi / L4)',
      product: 'Eurican Pneumo',
      title: 'Psincový kašel',
      spectrum: 'Bordetella bronchiseptica a parainfluenza (injekční)',
      intervalLabel: '1 rok',
      nextMonths: 12,
      nextDays: 0
    },
    {
      id: 'vac-nobivac-l4',
      group: 'Psincový kašel a leptospiróza (KC / Respi / L4)',
      product: 'Nobivac L4',
      title: 'Leptospiróza (L4)',
      spectrum: 'Samostatná vakcína proti 4 kmenům leptospirózy',
      intervalLabel: '1 rok',
      nextMonths: 12,
      nextDays: 0
    },
    {
      id: 'vac-versican-plus-pil4',
      group: 'Psincový kašel a leptospiróza (KC / Respi / L4)',
      product: 'Versican Plus Pi/L4',
      title: 'Parainfluenza + L4',
      spectrum: 'Parainfluenza a 4 kmeny leptospirózy (roční přeočkování)',
      intervalLabel: '1 rok',
      nextMonths: 12,
      nextDays: 0
    },
    {
      id: 'vac-biocan-novel-pil4',
      group: 'Psincový kašel a leptospiróza (KC / Respi / L4)',
      product: 'Biocan Novel Pi/L4',
      title: 'Parainfluenza + L4',
      spectrum: 'Parainfluenza a 4 kmeny leptospirózy',
      intervalLabel: '1 rok',
      nextMonths: 12,
      nextDays: 0
    },
    {
      id: 'vac-biocan-lr',
      group: 'Psincový kašel a leptospiróza (KC / Respi / L4)',
      product: 'Biocan LR',
      title: 'Leptospiróza + Vzteklina',
      spectrum: 'Leptospiróza a vzteklina v jedné dávce',
      intervalLabel: '1 rok',
      nextMonths: 12,
      nextDays: 0
    },

    // Speciální vakcíny (Borelióza, Tetanus, Plísně, Herpes)
    {
      id: 'vac-biocan-b',
      group: 'Speciální vakcíny (Borelióza, Tetanus, Plísně, Herpes)',
      product: 'Biocan B',
      title: 'Lymská borelióza',
      spectrum: 'Ochrana proti lymské borelióze přenášené klíšťaty',
      intervalLabel: '1 rok',
      nextMonths: 12,
      nextDays: 0
    },
    {
      id: 'vac-merilym-3',
      group: 'Speciální vakcíny (Borelióza, Tetanus, Plísně, Herpes)',
      product: 'Merilym 3',
      title: 'Lymská borelióza',
      spectrum: '3 kmeny Borrelia (afzelii, garinii, burgdorferi)',
      intervalLabel: '1 rok',
      nextMonths: 12,
      nextDays: 0
    },
    {
      id: 'vac-versican-plus-lyme',
      group: 'Speciální vakcíny (Borelióza, Tetanus, Plísně, Herpes)',
      product: 'Versican Plus Lyme',
      title: 'Lymská borelióza',
      spectrum: 'Ochrana proti lymské borelióze',
      intervalLabel: '1 rok',
      nextMonths: 12,
      nextDays: 0
    },
    {
      id: 'vac-biocan-t',
      group: 'Speciální vakcíny (Borelióza, Tetanus, Plísně, Herpes)',
      product: 'Biocan T',
      title: 'Tetanus',
      spectrum: 'Prevence tetanu (doporučeno u psů u koní / na zahradě)',
      intervalLabel: '2 roky',
      nextMonths: 24,
      nextDays: 0
    },
    {
      id: 'vac-cloteid-4',
      group: 'Speciální vakcíny (Borelióza, Tetanus, Plísně, Herpes)',
      product: 'Cloteid 4',
      title: 'Tetanus',
      spectrum: 'Prevence tetanu',
      intervalLabel: '2 roky',
      nextMonths: 24,
      nextDays: 0
    },
    {
      id: 'vac-biocan-m',
      group: 'Speciální vakcíny (Borelióza, Tetanus, Plísně, Herpes)',
      product: 'Biocan M',
      title: 'Dermatofytóza (plísně)',
      spectrum: 'Prevence a léčba kožní plísně Microsporum canis',
      intervalLabel: '1 rok',
      nextMonths: 12,
      nextDays: 0
    },
    {
      id: 'vac-eurican-herpes-205',
      group: 'Speciální vakcíny (Borelióza, Tetanus, Plísně, Herpes)',
      product: 'Eurican Herpes 205',
      title: 'Herpesviróza',
      spectrum: 'Pro březí feny (prevence úhynu štěňat na herpesvirus)',
      intervalLabel: '6 měsíců',
      nextMonths: 6,
      nextDays: 0
    }
  ]);

  const DEWORMERS = Object.freeze([
    // Tablety – širokospektrální (oblí i ploší červi)
    {
      id: 'dew-milbemax-small',
      group: 'Tablety – širokospektrální (oblí i ploší červi)',
      product: 'Milbemax pro malé psy a štěňata (2,5/25 mg)',
      spectrum: 'Hlístice, tasemnice, srdeční červivost (0,5–10 kg)',
      formIntervalLabel: 'Tableta · 3 měs.',
      nextMonths: 3,
      nextDays: 0,
      defaultNote: 'Širokospektrální odčervení (0,5–10 kg)'
    },
    {
      id: 'dew-milbemax-dog',
      group: 'Tablety – širokospektrální (oblí i ploší červi)',
      product: 'Milbemax pro psy (12,5/125 mg)',
      spectrum: 'Hlístice, tasemnice, srdeční červivost (nad 5 kg)',
      formIntervalLabel: 'Tableta · 3 měs.',
      nextMonths: 3,
      nextDays: 0,
      defaultNote: '1 tableta dle hmotnosti psa'
    },
    {
      id: 'dew-milprazon-small',
      group: 'Tablety – širokospektrální (oblí i ploší červi)',
      product: 'Milprazon pro malé psy a štěňata (2,5/25 mg)',
      spectrum: 'Hlístice a tasemnice (od 0,5 kg)',
      formIntervalLabel: 'Tableta · 3 měs.',
      nextMonths: 3,
      nextDays: 0,
      defaultNote: 'Milbemycinoxim + praziquantel (malí psi)'
    },
    {
      id: 'dew-milprazon-dog',
      group: 'Tablety – širokospektrální (oblí i ploší červi)',
      product: 'Milprazon pro psy (12,5/125 mg)',
      spectrum: 'Hlístice a tasemnice (nad 5 kg)',
      formIntervalLabel: 'Tableta · 3 měs.',
      nextMonths: 3,
      nextDays: 0,
      defaultNote: 'Milbemycinoxim + praziquantel'
    },
    {
      id: 'dew-milpro-small',
      group: 'Tablety – širokospektrální (oblí i ploší červi)',
      product: 'Milpro pro malé psy a štěňata',
      spectrum: 'Ochucená tableta na hlístice a tasemnice',
      formIntervalLabel: 'Tableta · 3 měs.',
      nextMonths: 3,
      nextDays: 0,
      defaultNote: 'Ochucená tableta pro malé psy'
    },
    {
      id: 'dew-milpro-dog',
      group: 'Tablety – širokospektrální (oblí i ploší červi)',
      product: 'Milpro pro psy',
      spectrum: 'Ochucená tableta na hlístice a tasemnice (nad 5 kg)',
      formIntervalLabel: 'Tableta · 3 měs.',
      nextMonths: 3,
      nextDays: 0,
      defaultNote: 'Ochucená tableta dle hmotnosti'
    },
    {
      id: 'dew-drontal-dog-flavour',
      group: 'Tablety – širokospektrální (oblí i ploší červi)',
      product: 'Drontal Dog Flavour',
      spectrum: 'Škrkavky, měchovci, tenkohlavci, tasemnice',
      formIntervalLabel: 'Tableta · 3 měs.',
      nextMonths: 3,
      nextDays: 0,
      defaultNote: '1 tableta na 10 kg hmotnosti'
    },
    {
      id: 'dew-dehinel-plus',
      group: 'Tablety – širokospektrální (oblí i ploší červi)',
      product: 'Dehinel Plus Flavour',
      spectrum: 'Oblí a ploší červi, giardie (vícedenní dávka)',
      formIntervalLabel: 'Tableta · 3 měs.',
      nextMonths: 3,
      nextDays: 0,
      defaultNote: '1 tableta na 10 kg hmotnosti'
    },
    {
      id: 'dew-caniverm-mite',
      group: 'Tablety – širokospektrální (oblí i ploší červi)',
      product: 'Caniverm mite (0,175 g)',
      spectrum: 'Oblí a ploší červi (štěňata a malá plemena)',
      formIntervalLabel: 'Tableta · 3 měs.',
      nextMonths: 3,
      nextDays: 0,
      defaultNote: '1 tableta na 2 kg hmotnosti'
    },
    {
      id: 'dew-caniverm-forte',
      group: 'Tablety – širokospektrální (oblí i ploší červi)',
      product: 'Caniverm Forte (0,7 g)',
      spectrum: 'Oblí a ploší červi (střední a velcí psi)',
      formIntervalLabel: 'Tableta · 3 měs.',
      nextMonths: 3,
      nextDays: 0,
      defaultNote: '1 tableta na 10 kg hmotnosti'
    },
    {
      id: 'dew-frontcontrol-wormer',
      group: 'Tablety – širokospektrální (oblí i ploší červi)',
      product: 'Frontcontrol Wormer',
      spectrum: 'Škrkavky a tasemnice (masová příchuť)',
      formIntervalLabel: 'Tableta · 3 měs.',
      nextMonths: 3,
      nextDays: 0,
      defaultNote: '1 tableta na 10 kg hmotnosti'
    },
    {
      id: 'dew-cestal-plus',
      group: 'Tablety – širokospektrální (oblí i ploší červi)',
      product: 'Cestal Plus Flavour',
      spectrum: 'Hlístice a tasemnice (játra příchuť)',
      formIntervalLabel: 'Tableta · 3 měs.',
      nextMonths: 3,
      nextDays: 0,
      defaultNote: '1 tableta na 10 kg hmotnosti'
    },
    {
      id: 'dew-prazitel-plus',
      group: 'Tablety – širokospektrální (oblí i ploší červi)',
      product: 'Prazitel Plus',
      spectrum: 'Škrkavky, měchovci, tenkohlavci, tasemnice',
      formIntervalLabel: 'Tableta · 3 měs.',
      nextMonths: 3,
      nextDays: 0,
      defaultNote: '1 tableta na 10 kg hmotnosti'
    },
    {
      id: 'dew-cazitel-plus',
      group: 'Tablety – širokospektrální (oblí i ploší červi)',
      product: 'Cazitel Plus',
      spectrum: 'Širokospektrální odčervení (včetně tasemnic)',
      formIntervalLabel: 'Tableta · 3 měs.',
      nextMonths: 3,
      nextDays: 0,
      defaultNote: '1 tableta na 10 kg hmotnosti'
    },
    {
      id: 'dew-galces-plus',
      group: 'Tablety – širokospektrální (oblí i ploší červi)',
      product: 'Galces Plus',
      spectrum: 'Oblí a ploší červi',
      formIntervalLabel: 'Tableta · 3 měs.',
      nextMonths: 3,
      nextDays: 0,
      defaultNote: '1 tableta na 10 kg hmotnosti'
    },
    {
      id: 'dew-pratel',
      group: 'Tablety – širokospektrální (oblí i ploší červi)',
      product: 'Pratel',
      spectrum: 'Oblí a ploší červi (praziquantel + pyrantel)',
      formIntervalLabel: 'Tableta · 3 měs.',
      nextMonths: 3,
      nextDays: 0,
      defaultNote: '1 tableta na 10 kg hmotnosti'
    },
    {
      id: 'dew-endogard-plus',
      group: 'Tablety – širokospektrální (oblí i ploší červi)',
      product: 'Endogard Plus',
      spectrum: 'Oblí a ploší červi, giardie',
      formIntervalLabel: 'Tableta · 3 měs.',
      nextMonths: 3,
      nextDays: 0,
      defaultNote: '1 tableta na 10 kg hmotnosti'
    },

    // Pasty a suspenze (štěňata a malá plemena)
    {
      id: 'dew-caniverm-paste',
      group: 'Pasty a suspenze (štěňata a malá plemena)',
      product: 'Caniverm perorální pasta',
      spectrum: 'Škrkavky, měchovci, tasemnice (štěňata i malí psi)',
      formIntervalLabel: 'Pasta · 3 měs.',
      nextMonths: 3,
      nextDays: 0,
      defaultNote: '1 ml pasty na 2 kg hmotnosti'
    },
    {
      id: 'dew-drontal-junior',
      group: 'Pasty a suspenze (štěňata a malá plemena)',
      product: 'Drontal Junior suspenze',
      spectrum: 'Hlístice u štěňat a mladých psů',
      formIntervalLabel: 'Suspenze · 2–4 týdny',
      nextMonths: 0,
      nextDays: 14,
      defaultNote: '1 ml suspenze na 1 kg hmotnosti'
    },
    {
      id: 'dew-welpan',
      group: 'Pasty a suspenze (štěňata a malá plemena)',
      product: 'Welpan perorální suspenze',
      spectrum: 'Hlístice a giardie u štěňat',
      formIntervalLabel: 'Suspenze · 2–4 týdny',
      nextMonths: 0,
      nextDays: 14,
      defaultNote: '1 ml na 1 kg hmotnosti'
    },
    {
      id: 'dew-banminth-paste',
      group: 'Pasty a suspenze (štěňata a malá plemena)',
      product: 'Banminth pasta pro psy',
      spectrum: 'Škrkavky a měchovci (šetrné odčervení štěňat)',
      formIntervalLabel: 'Pasta · 2–4 týdny',
      nextMonths: 0,
      nextDays: 14,
      defaultNote: 'Odčervení dle hmotnosti štěněte'
    },
    {
      id: 'dew-panacur-petpaste',
      group: 'Pasty a suspenze (štěňata a malá plemena)',
      product: 'Panacur PetPaste (fenbendazol)',
      spectrum: 'Škrkavky, měchovci, tasemnice i giardie (3–5 dní)',
      formIntervalLabel: 'Pasta · 3 měs.',
      nextMonths: 3,
      nextDays: 0,
      defaultNote: 'Podávat dle hmotnosti (obvykle 3 dny za sebou)'
    },
    {
      id: 'dew-flubenol-kh',
      group: 'Pasty a suspenze (štěňata a malá plemena)',
      product: 'Flubenol KH pasta',
      spectrum: 'Škrkavky, měchovci, tenkohlavci, tasemnice',
      formIntervalLabel: 'Pasta · 3 měs.',
      nextMonths: 3,
      nextDays: 0,
      defaultNote: '0,5 ml na 1 kg hmotnosti (2–3 dny)'
    },

    // Spot-on s vnitřním odčervením
    {
      id: 'dew-advocate-spoton',
      group: 'Spot-on s vnitřním odčervením',
      product: 'Advocate spot-on pro psy',
      spectrum: 'Hlístice, srdeční červ, svrab, blechy (pipeta za krk)',
      formIntervalLabel: 'Spot-on · 1 měs.',
      nextMonths: 1,
      nextDays: 0,
      defaultNote: 'Pipeta za krk podle hmotnosti psa'
    },
    {
      id: 'dew-stronghold-spoton',
      group: 'Spot-on s vnitřním odčervením',
      product: 'Stronghold spot-on',
      spectrum: 'Škrkavky, srdeční červ, svrab, blechy',
      formIntervalLabel: 'Spot-on · 1 měs.',
      nextMonths: 1,
      nextDays: 0,
      defaultNote: 'Pipeta za krk podle hmotnosti psa'
    }
  ]);

  const ECTOPARASITICS = Object.freeze([
    // Žvýkací tablety (klíšťata a blechy)
    {
      id: 'ecto-simparica',
      group: 'Žvýkací tablety (klíšťata a blechy)',
      product: 'Simparica žvýkací tablety',
      spectrum: 'Klíšťata, blechy, svrab, demodikóza',
      formIntervalLabel: 'Tableta · 5 týdnů',
      nextMonths: 0,
      nextDays: 35,
      defaultNote: '1 žvýkací tableta dle váhy (účinek 5 týdnů)'
    },
    {
      id: 'ecto-bravecto-chew',
      group: 'Žvýkací tablety (klíšťata a blechy)',
      product: 'Bravecto žvýkací tablety',
      spectrum: 'Klíšťata a blechy (dlouhodobý účinek)',
      formIntervalLabel: 'Tableta · 12 týdnů',
      nextMonths: 0,
      nextDays: 84,
      defaultNote: '1 žvýkací tableta dle váhy (účinek 3 měsíce)'
    },
    {
      id: 'ecto-nexgard',
      group: 'Žvýkací tablety (klíšťata a blechy)',
      product: 'NexGard žvýkací tablety',
      spectrum: 'Klíšťata a blechy (chutná hovězí tableta)',
      formIntervalLabel: 'Tableta · 1 měs.',
      nextMonths: 1,
      nextDays: 0,
      defaultNote: '1 žvýkací tableta dle váhy (účinek 1 měsíc)'
    },
    {
      id: 'ecto-credelio',
      group: 'Žvýkací tablety (klíšťata a blechy)',
      product: 'Credelio žvýkací tablety',
      spectrum: 'Klíšťata a blechy (podávat s krmivem)',
      formIntervalLabel: 'Tableta · 1 měs.',
      nextMonths: 1,
      nextDays: 0,
      defaultNote: '1 tableta s krmivem (účinek 1 měsíc)'
    },
    {
      id: 'ecto-adtab',
      group: 'Žvýkací tablety (klíšťata a blechy)',
      product: 'AdTab žvýkací tablety',
      spectrum: 'Klíšťata a blechy (volně prodejná tableta)',
      formIntervalLabel: 'Tableta · 1 měs.',
      nextMonths: 1,
      nextDays: 0,
      defaultNote: '1 tableta s krmivem (účinek 1 měsíc)'
    },
    {
      id: 'ecto-frontpro',
      group: 'Žvýkací tablety (klíšťata a blechy)',
      product: 'Frontpro žvýkací tablety',
      spectrum: 'Klíšťata a blechy (volně prodejná tableta)',
      formIntervalLabel: 'Tableta · 1 měs.',
      nextMonths: 1,
      nextDays: 0,
      defaultNote: '1 žvýkací tableta dle váhy (účinek 1 měsíc)'
    },

    // Kombinované žvýkací tablety (klíšťata, blechy i červi)
    {
      id: 'ecto-simparica-trio',
      group: 'Kombinované žvýkací tablety (klíšťata, blechy i červi)',
      product: 'Simparica Trio',
      spectrum: 'Klíšťata, blechy, hlístice, srdeční červ',
      formIntervalLabel: 'Tableta · 5 týdnů',
      nextMonths: 0,
      nextDays: 35,
      defaultNote: 'Kombinovaná tableta vnější + vnitřní paraziti'
    },
    {
      id: 'ecto-nexgard-spectra',
      group: 'Kombinované žvýkací tablety (klíšťata, blechy i červi)',
      product: 'NexGard Spectra',
      spectrum: 'Klíšťata, blechy, hlístice, srdeční červ',
      formIntervalLabel: 'Tableta · 1 měs.',
      nextMonths: 1,
      nextDays: 0,
      defaultNote: 'Kombinovaná tableta vnější + vnitřní paraziti'
    },
    {
      id: 'ecto-credelio-plus',
      group: 'Kombinované žvýkací tablety (klíšťata, blechy i červi)',
      product: 'Credelio Plus',
      spectrum: 'Klíšťata, blechy, hlístice, srdeční červ',
      formIntervalLabel: 'Tableta · 1 měs.',
      nextMonths: 1,
      nextDays: 0,
      defaultNote: 'Podávat s krmivem (vnější + vnitřní paraziti)'
    },

    // Spot-on pipety (kapky za krk)
    {
      id: 'ecto-advantix',
      group: 'Spot-on pipety (kapky za krk)',
      product: 'Advantix spot-on',
      spectrum: 'Klíšťata, blechy, komáři, bodalky (repelentní)',
      formIntervalLabel: 'Spot-on · 4 týdny',
      nextMonths: 0,
      nextDays: 28,
      defaultNote: '1 pipeta za krk (pozor: toxické pro kočky)'
    },
    {
      id: 'ecto-frontline-tri-act',
      group: 'Spot-on pipety (kapky za krk)',
      product: 'Frontline Tri-Act spot-on',
      spectrum: 'Klíšťata, blechy, létající hmyz (repelentní)',
      formIntervalLabel: 'Spot-on · 4 týdny',
      nextMonths: 0,
      nextDays: 28,
      defaultNote: '1 pipeta za krk (pozor: toxické pro kočky)'
    },
    {
      id: 'ecto-frontline-combo',
      group: 'Spot-on pipety (kapky za krk)',
      product: 'Frontline Combo spot-on',
      spectrum: 'Klíšťata, blechy včetně vajíček a larev, všenky',
      formIntervalLabel: 'Spot-on · 4 týdny',
      nextMonths: 0,
      nextDays: 28,
      defaultNote: '1 pipeta na kůži mezi lopatkami'
    },
    {
      id: 'ecto-frontline-spoton',
      group: 'Spot-on pipety (kapky za krk)',
      product: 'Frontline Spot-On',
      spectrum: 'Klíšťata, blechy, všenky',
      formIntervalLabel: 'Spot-on · 4 týdny',
      nextMonths: 0,
      nextDays: 28,
      defaultNote: '1 pipeta na kůži mezi lopatkami'
    },
    {
      id: 'ecto-vectra-3d',
      group: 'Spot-on pipety (kapky za krk)',
      product: 'Vectra 3D spot-on',
      spectrum: 'Klíšťata, blechy, komáři, flebotomové (repelentní)',
      formIntervalLabel: 'Spot-on · 1 měs.',
      nextMonths: 1,
      nextDays: 0,
      defaultNote: '1 pipeta za krk (pozor: toxické pro kočky)'
    },
    {
      id: 'ecto-bravecto-spoton',
      group: 'Spot-on pipety (kapky za krk)',
      product: 'Bravecto Spot-on pro psy',
      spectrum: 'Klíšťata a blechy (dlouhodobá pipeta)',
      formIntervalLabel: 'Spot-on · 12 týdnů',
      nextMonths: 0,
      nextDays: 84,
      defaultNote: '1 pipeta na kůži (účinek 12 týdnů)'
    },
    {
      id: 'ecto-fypryst-combo',
      group: 'Spot-on pipety (kapky za krk)',
      product: 'Fypryst Combo spot-on',
      spectrum: 'Klíšťata, blechy včetně vývojových stadií, všenky',
      formIntervalLabel: 'Spot-on · 4 týdny',
      nextMonths: 0,
      nextDays: 28,
      defaultNote: '1 pipeta na kůži mezi lopatkami'
    },
    {
      id: 'ecto-fypryst',
      group: 'Spot-on pipety (kapky za krk)',
      product: 'Fypryst spot-on',
      spectrum: 'Klíšťata, blechy, všenky',
      formIntervalLabel: 'Spot-on · 4 týdny',
      nextMonths: 0,
      nextDays: 28,
      defaultNote: '1 pipeta na kůži mezi lopatkami'
    },
    {
      id: 'ecto-ataxxa',
      group: 'Spot-on pipety (kapky za krk)',
      product: 'Ataxxa spot-on',
      spectrum: 'Klíšťata, blechy, komáři (repelentní)',
      formIntervalLabel: 'Spot-on · 4 týdny',
      nextMonths: 0,
      nextDays: 28,
      defaultNote: '1 pipeta za krk (pozor: toxické pro kočky)'
    },
    {
      id: 'ecto-effitix',
      group: 'Spot-on pipety (kapky za krk)',
      product: 'Effitix spot-on',
      spectrum: 'Klíšťata, blechy, komáři (repelentní)',
      formIntervalLabel: 'Spot-on · 4 týdny',
      nextMonths: 0,
      nextDays: 28,
      defaultNote: '1 pipeta za krk (pozor: toxické pro kočky)'
    },
    {
      id: 'ecto-bioveta-top-spoton',
      group: 'Spot-on pipety (kapky za krk)',
      product: 'Bioveta Top Spot-on',
      spectrum: 'Klíšťata a blechy (permetrin, repelentní)',
      formIntervalLabel: 'Spot-on · 4 týdny',
      nextMonths: 0,
      nextDays: 28,
      defaultNote: '1 pipeta za krk (pozor: toxické pro kočky)'
    },

    // Antiparazitní obojky
    {
      id: 'ecto-foresto',
      group: 'Antiparazitní obojky',
      product: 'Foresto obojek',
      spectrum: 'Klíšťata, blechy, larvy blech (voděodolný, bez zápachu)',
      formIntervalLabel: 'Obojek · 8 měs.',
      nextMonths: 8,
      nextDays: 0,
      defaultNote: 'Vyměnit po 8 měsících (utáhnout na 2 prsty)'
    },
    {
      id: 'ecto-scalibor',
      group: 'Antiparazitní obojky',
      product: 'Scalibor Protectorband obojek',
      spectrum: 'Klíšťata, pakomáři (flebotomové), komáři',
      formIntervalLabel: 'Obojek · 6 měs.',
      nextMonths: 6,
      nextDays: 0,
      defaultNote: 'Vhodný i na cesty na jih (účinek 5–6 měsíců)'
    },
    {
      id: 'ecto-kiltix',
      group: 'Antiparazitní obojky',
      product: 'Kiltix obojek',
      spectrum: 'Klíšťata a blechy (dlouhodobý účinek)',
      formIntervalLabel: 'Obojek · 7 měs.',
      nextMonths: 7,
      nextDays: 0,
      defaultNote: 'Účinek až 7 měsíců (před koupáním sundat)'
    },
    {
      id: 'ecto-bolfo',
      group: 'Antiparazitní obojky',
      product: 'Bolfo obojek',
      spectrum: 'Klíšťata a blechy',
      formIntervalLabel: 'Obojek · 10 týdnů',
      nextMonths: 0,
      nextDays: 70,
      defaultNote: 'Účinek cca 10 týdnů proti klíšťatům'
    }
  ]);

  const MEDICATIONS = Object.freeze([
    // Trávení, průjem, zvracení a probiotika
    { id: 'med-probican', group: 'Trávení, průjem, zvracení a probiotika', name: 'Probican pasta', purpose: 'Trávení a obnova střevní mikroflóry', defaultDosage: '1 ml 1× denně', formLabel: 'Pasta' },
    { id: 'med-enterozoo', group: 'Trávení, průjem, zvracení a probiotika', name: 'EnteroZOO detoxikační gel', purpose: 'Průjem, otrava, zvracení (adsorbent)', defaultDosage: 'Dle váhy 1–3× denně', formLabel: 'Gel' },
    { id: 'med-canikur-pro', group: 'Trávení, průjem, zvracení a probiotika', name: 'Canikur Pro pasta', purpose: 'Akutní průjem a probiotika', defaultDosage: 'Dle váhy 2× denně', formLabel: 'Pasta' },
    { id: 'med-fortiflora', group: 'Trávení, průjem, zvracení a probiotika', name: 'Purina Pro Plan FortiFlora Canine', purpose: 'Probiotika pro stabilizaci trávení', defaultDosage: '1 sáček 1× denně', formLabel: 'Prášek' },
    { id: 'med-diadog', group: 'Trávení, průjem, zvracení a probiotika', name: 'DiaDog \'N Cat', purpose: 'Podpora při akutním průjmu', defaultDosage: '½ tbl 2× denně', formLabel: 'Tableta' },
    { id: 'med-aptus-attapectin', group: 'Trávení, průjem, zvracení a probiotika', name: 'Aptus Attapectin', purpose: 'Dočasné zklidnění trávicího traktu', defaultDosage: '1 tbl 2× denně', formLabel: 'Tableta' },
    { id: 'med-smecta', group: 'Trávení, průjem, zvracení a probiotika', name: 'Smecta (diosmektit)', purpose: 'Průjem a ochrana sliznice střev', defaultDosage: 'Dle pokynu veterináře', formLabel: 'Prášek' },
    { id: 'med-cerenia', group: 'Trávení, průjem, zvracení a probiotika', name: 'Cerenia (maropitant)', purpose: 'Nevolnost, zvracení a kinetóza', defaultDosage: 'Dle váhy 1× denně', formLabel: 'Tableta / inj.' },
    { id: 'med-metronidazol', group: 'Trávení, průjem, zvracení a probiotika', name: 'Metronidazol / Entizol', purpose: 'Střevní zánět, giardie, anaerobní infekce', defaultDosage: 'Dle předpisu 2× denně', formLabel: 'Tableta' },
    { id: 'med-famosan', group: 'Trávení, průjem, zvracení a probiotika', name: 'Famosan / Famotidin', purpose: 'Překyselení žaludku a ochrana sliznice', defaultDosage: 'Dle předpisu 1–2× denně', formLabel: 'Tableta' },
    { id: 'med-omeprazol', group: 'Trávení, průjem, zvracení a probiotika', name: 'Omeprazol / Helicid', purpose: 'Snížení tvorby žaludeční kyseliny', defaultDosage: 'Dle předpisu 1× denně', formLabel: 'Kapsle' },

    // Bolest, zánět a pohybový aparát
    { id: 'med-meloxidyl', group: 'Bolest, zánět a pohybový aparát', name: 'Meloxidyl 1,5 mg/ml suspenze', purpose: 'Bolest a zánět (NSAID, meloxikam)', defaultDosage: 'Dle váhy 1× denně s jídlem', formLabel: 'Suspenze' },
    { id: 'med-metacam', group: 'Bolest, zánět a pohybový aparát', name: 'Metacam suspenze / tablety', purpose: 'Bolest a zánět pohybového aparátu', defaultDosage: 'Dle váhy 1× denně s jídlem', formLabel: 'Suspenze / tbl' },
    { id: 'med-rheumocam', group: 'Bolest, zánět a pohybový aparát', name: 'Rheumocam / Loxicom', purpose: 'Bolest a zánět (meloxikam)', defaultDosage: 'Dle váhy 1× denně s jídlem', formLabel: 'Suspenze / tbl' },
    { id: 'med-rimadyl', group: 'Bolest, zánět a pohybový aparát', name: 'Rimadyl žvýkací tablety', purpose: 'Bolest a zánět (karprofen)', defaultDosage: 'Dle předpisu 1–2× denně', formLabel: 'Žvýk. tableta' },
    { id: 'med-rycarfa', group: 'Bolest, zánět a pohybový aparát', name: 'Rycarfa / Carprodyl', purpose: 'Bolest a zánět (karprofen)', defaultDosage: 'Dle předpisu 1–2× denně', formLabel: 'Tableta' },
    { id: 'med-onsior', group: 'Bolest, zánět a pohybový aparát', name: 'Onsior tablety', purpose: 'Pooperační bolest a zánět (robenakoxib)', defaultDosage: 'Dle váhy 1× denně', formLabel: 'Tableta' },
    { id: 'med-previcox', group: 'Bolest, zánět a pohybový aparát', name: 'Previcox', purpose: 'Bolest a zánět při osteoartritidě', defaultDosage: 'Dle váhy 1× denně', formLabel: 'Žvýk. tableta' },
    { id: 'med-cimalgex', group: 'Bolest, zánět a pohybový aparát', name: 'Cimalgex', purpose: 'Bolest a zánět (cimikoxib)', defaultDosage: 'Dle váhy 1× denně', formLabel: 'Žvýk. tableta' },
    { id: 'med-galliprant', group: 'Bolest, zánět a pohybový aparát', name: 'Galliprant', purpose: 'Šetrná dlouhodobá léčba osteoartrózy', defaultDosage: 'Dle váhy 1× denně', formLabel: 'Tableta' },
    { id: 'med-gabapentin', group: 'Bolest, zánět a pohybový aparát', name: 'Gabapentin', purpose: 'Neuropatická bolest / páteř (IVDD) / stres', defaultDosage: 'Dle předpisu 2–3× denně', formLabel: 'Kapsle' },
    { id: 'med-librela', group: 'Bolest, zánět a pohybový aparát', name: 'Librela (injekce)', purpose: 'Bolest při osteoartróze (protilátka)', defaultDosage: '1× měsíčně u veterináře', formLabel: 'Injekce' },
    { id: 'med-vetalgin', group: 'Bolest, zánět a pohybový aparát', name: 'Vetalgin / Metamizol', purpose: 'Akutní bolest a horečka (analgetikum)', defaultDosage: 'Dle předpisu', formLabel: 'Kapky / tbl' },

    // Antibiotika
    { id: 'med-synulox', group: 'Antibiotika', name: 'Synulox', purpose: 'Bakteriální infekce (amoxicilin + klavulanát)', defaultDosage: 'Dle předpisu 2× denně', formLabel: 'Tableta' },
    { id: 'med-clavaseptin', group: 'Antibiotika', name: 'Clavaseptin', purpose: 'Bakteriální infekce kůže, zubů, moč. cest', defaultDosage: 'Dle předpisu 2× denně', formLabel: 'Tableta' },
    { id: 'med-kesium', group: 'Antibiotika', name: 'Kesium', purpose: 'Bakteriální infekce (ochucené tablety)', defaultDosage: 'Dle předpisu 2× denně', formLabel: 'Žvýk. tableta' },
    { id: 'med-clavusan', group: 'Antibiotika', name: 'Clavusan', purpose: 'Bakteriální infekce (amoxicilin + klavulanát)', defaultDosage: 'Dle předpisu 2× denně', formLabel: 'Tableta' },
    { id: 'med-noroclav', group: 'Antibiotika', name: 'Noroclav / Amoksiklav', purpose: 'Bakteriální infekce', defaultDosage: 'Dle předpisu 2× denně', formLabel: 'Tableta' },
    { id: 'med-cefabactin', group: 'Antibiotika', name: 'Cefabactin / Cefaseptin', purpose: 'Kožní, dýchací a močové infekce (cefalexin)', defaultDosage: 'Dle předpisu 2× denně', formLabel: 'Tableta' },
    { id: 'med-convenia', group: 'Antibiotika', name: 'Convenia (depotní injekce)', purpose: 'Infekce kůže a moč. cest (účinek 14 dní)', defaultDosage: 'Injekce u veterináře (14 dní)', formLabel: 'Injekce' },
    { id: 'med-doxybactin', group: 'Antibiotika', name: 'Doxybactin / Ronaxan', purpose: 'Infekce dých. cest a nemoci od klíšťat', defaultDosage: 'Dle předpisu 1–2× denně s jídlem', formLabel: 'Tableta' },
    { id: 'med-enroxil', group: 'Antibiotika', name: 'Enroxil / Baytril / Veraflox', purpose: 'Širokospektrální fluorochinolonové ATB', defaultDosage: 'Dle předpisu 1× denně', formLabel: 'Tableta / susp.' },
    { id: 'med-clindabactin', group: 'Antibiotika', name: 'Clindabactin / Antirobe', purpose: 'Infekce zubů, ran a kostí (klindamycin)', defaultDosage: 'Dle předpisu 1–2× denně', formLabel: 'Tableta' },
    { id: 'med-stomorgyl', group: 'Antibiotika', name: 'Stomorgyl', purpose: 'Záněty dásní a infekce dutiny ústní', defaultDosage: 'Dle předpisu 1× denně', formLabel: 'Tableta' },

    // Alergie, svědění a pokožka
    { id: 'med-apoquel', group: 'Alergie, svědění a pokožka', name: 'Apoquel', purpose: 'Svědění a alergická dermatitida', defaultDosage: 'Dle váhy 1–2× denně', formLabel: 'Tableta' },
    { id: 'med-cytopoint', group: 'Alergie, svědění a pokožka', name: 'Cytopoint (injekce)', purpose: 'Atopická dermatitida a svědění', defaultDosage: 'Injekce 1× za 4–8 týdnů', formLabel: 'Injekce' },
    { id: 'med-atopica', group: 'Alergie, svědění a pokožka', name: 'Atopica / Cyclavance', purpose: 'Chronická atopická dermatitida (cyklosporin)', defaultDosage: 'Dle váhy 1× denně', formLabel: 'Kapsle / roztok' },
    { id: 'med-prednicortone', group: 'Alergie, svědění a pokožka', name: 'Prednicortone / Prednison', purpose: 'Zánět, silná alergická reakce (kortikoid)', defaultDosage: 'Dle schématu veterináře', formLabel: 'Tableta' },
    { id: 'med-cetirizin', group: 'Alergie, svědění a pokožka', name: 'Cetirizin / Zyrtec', purpose: 'Mírné alergické reakce (antihistaminikum)', defaultDosage: 'Dle pokynu veterináře', formLabel: 'Tableta' },
    { id: 'med-malaseb', group: 'Alergie, svědění a pokožka', name: 'Malaseb léčebný šampon', purpose: 'Kvasinkové a bakteriální infekce kůže', defaultDosage: 'Koupel 2× týdně (10 min)', formLabel: 'Šampon' },
    { id: 'med-clorexyderm', group: 'Alergie, svědění a pokožka', name: 'Clorexyderm', purpose: 'Dezinfekce kůže a tlapek (chlorhexidin)', defaultDosage: 'Aplikace 1–2× denně', formLabel: 'Roztok / pěna' },
    { id: 'med-alavis-traumagel', group: 'Alergie, svědění a pokožka', name: 'Alavis Traumagel', purpose: 'Zklidnění namožených svalů a šlach', defaultDosage: 'Mazat lokálně 2–3× denně', formLabel: 'Gel' },

    // Uši a oči
    { id: 'med-surolan', group: 'Uši a oči', name: 'Surolan kapky', purpose: 'Zánět zevního zvukovodu a kůže', defaultDosage: '3–5 kapek 2× denně', formLabel: 'Kapky' },
    { id: 'med-otomax', group: 'Uši a oči', name: 'Otomax ušní kapky', purpose: 'Akutní zánět uší', defaultDosage: '4 kapky 1× denně', formLabel: 'Ušní kapky' },
    { id: 'med-easotic', group: 'Uši a oči', name: 'Easotic ušní sprej', purpose: 'Zánět zevního zvukovodu (dávkovač)', defaultDosage: '1 stisk 1× denně (5 dní)', formLabel: 'Ušní sprej' },
    { id: 'med-osurnia', group: 'Uši a oči', name: 'Osurnia / Neptra ušní gel', purpose: 'Zánět uší (aplikuje veterinář)', defaultDosage: 'Dle veterináře (opakování po týdnu)', formLabel: 'Ušní gel' },
    { id: 'med-otifree', group: 'Uši a oči', name: 'Otifree čistič uší', purpose: 'Pravidelné čištění zvukovodu', defaultDosage: '1–2× týdně dle potřeby', formLabel: 'Roztok' },
    { id: 'med-epiotic', group: 'Uši a oči', name: 'EpiOtic čistič uší', purpose: 'Čištění a vysušení uší', defaultDosage: '1–2× týdně dle potřeby', formLabel: 'Roztok' },
    { id: 'med-maxitrol', group: 'Uši a oči', name: 'Maxitrol oční kapky / mast', purpose: 'Zánět spojivek (na předpis)', defaultDosage: '1–2 kapky 2–4× denně', formLabel: 'Oční kapky' },
    { id: 'med-floxal', group: 'Uši a oči', name: 'Floxal oční kapky', purpose: 'Bakteriální zánět oka (na předpis)', defaultDosage: '1 kapka 3–4× denně', formLabel: 'Oční kapky' },
    { id: 'med-tobrex', group: 'Uši a oči', name: 'Tobrex oční kapky', purpose: 'Bakteriální zánět oka (tobramycin)', defaultDosage: '1 kapka 3–4× denně', formLabel: 'Oční kapky' },
    { id: 'med-ophthalmo-septonex', group: 'Uši a oči', name: 'Ophthalmo-Septonex', purpose: 'Výplach a podráždění očí', defaultDosage: '1–2 kapky 2–3× denně', formLabel: 'Oční kapky' },

    // Srdce, štítná žláza, játra a močové cesty
    { id: 'med-vetmedin', group: 'Srdce, štítná žláza, játra a močové cesty', name: 'Vetmedin', purpose: 'Srdeční selhání / chlopenní vada (pimobendan)', defaultDosage: 'Dle váhy 2× denně (1 h před jídlem)', formLabel: 'Kapsle / tbl' },
    { id: 'med-cardisure', group: 'Srdce, štítná žláza, játra a močové cesty', name: 'Cardisure', purpose: 'Srdeční selhání (pimobendan)', defaultDosage: 'Dle váhy 2× denně (1 h před jídlem)', formLabel: 'Tableta' },
    { id: 'med-fortekor', group: 'Srdce, štítná žláza, játra a močové cesty', name: 'Fortekor / Benakor', purpose: 'Podpora srdce a ledvin (benazepril)', defaultDosage: 'Dle váhy 1× denně', formLabel: 'Tableta' },
    { id: 'med-cardalis', group: 'Srdce, štítná žláza, játra a močové cesty', name: 'Cardalis', purpose: 'Chronické srdeční selhání', defaultDosage: 'Dle váhy 1× denně s jídlem', formLabel: 'Žvýk. tableta' },
    { id: 'med-upcard', group: 'Srdce, štítná žláza, játra a močové cesty', name: 'UpCard / Furosemid', purpose: 'Odvodnění při srdečním selhání (diuretikum)', defaultDosage: 'Dle předpisu 1–2× denně', formLabel: 'Tableta' },
    { id: 'med-forthyron', group: 'Srdce, štítná žláza, játra a močové cesty', name: 'Forthyron', purpose: 'Snížená funkce štítné žlázy (levothyroxin)', defaultDosage: 'Dle předpisu 1–2× denně', formLabel: 'Tableta' },
    { id: 'med-legaphyton', group: 'Srdce, štítná žláza, játra a močové cesty', name: 'Legaphyton / Denamarin / Ostropestřec', purpose: 'Podpora funkce a regenerace jater', defaultDosage: 'Dle váhy 1× denně', formLabel: 'Tableta' },

    // Zklidnění, stres a cestování
    { id: 'med-sileo', group: 'Zklidnění, stres a cestování', name: 'Sileo perorální gel', purpose: 'Akutní strach ze zvuků (Silvestr, bouřka)', defaultDosage: 'Dle váhy na sliznici dásně', formLabel: 'Orální gel' },
    { id: 'med-alavis-calming', group: 'Zklidnění, stres a cestování', name: 'Alavis Calming', purpose: 'Přírodní zklidnění při stresu a cestování', defaultDosage: '1 kostička dle váhy', formLabel: 'Žvýk. tableta' },
    { id: 'med-aptus-relax', group: 'Zklidnění, stres a cestování', name: 'Aptus Relax', purpose: 'Podpora klidného chování ve stresu', defaultDosage: 'Dle váhy 30–60 min předem', formLabel: 'Žvýk. kousek' },
    { id: 'med-trazodon', group: 'Zklidnění, stres a cestování', name: 'Trazodon', purpose: 'Klidový režim po operaci / silný stres', defaultDosage: 'Dle předpisu veterináře', formLabel: 'Tableta' }
  ]);

  /**
   * Přičte kalendářní měsíce a/nebo dny k ISO datu (YYYY-MM-DD) v UTC,
   * včetně ošetření konce měsíce (např. 31. 1. + 1 měsíc -> 28./29. 2.).
   */
  function computeNextIsoDate(baseIsoDate, { nextMonths = 0, nextDays = 0 } = {}) {
    if (typeof baseIsoDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(baseIsoDate)) return '';
    const [y0, m0, d0] = baseIsoDate.split('-').map(n => parseInt(n, 10));
    const check = new Date(Date.UTC(y0, m0 - 1, d0));
    if (check.getUTCFullYear() !== y0 || check.getUTCMonth() !== m0 - 1 || check.getUTCDate() !== d0) {
      return '';
    }

    let y = y0;
    let m = m0 - 1;
    let d = d0;

    if (nextMonths && Number.isFinite(nextMonths)) {
      const totalMonths = y * 12 + m + Math.round(nextMonths);
      y = Math.floor(totalMonths / 12);
      m = ((totalMonths % 12) + 12) % 12;
      const maxDayInMonth = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
      d = Math.min(d, maxDayInMonth);
    }

    const result = new Date(Date.UTC(y, m, d + (Number.isFinite(nextDays) ? Math.round(nextDays) : 0)));
    const ry = result.getUTCFullYear();
    const rm = String(result.getUTCMonth() + 1).padStart(2, '0');
    const rd = String(result.getUTCDate()).padStart(2, '0');
    return `${ry}-${rm}-${rd}`;
  }

  const WilliamVetCatalog = Object.freeze({
    VACCINES,
    DEWORMERS,
    ECTOPARASITICS,
    MEDICATIONS,
    computeNextIsoDate
  });

  root.WilliamVetCatalog = WilliamVetCatalog;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WilliamVetCatalog;
  }
})(typeof window !== 'undefined' ? window : globalThis);
