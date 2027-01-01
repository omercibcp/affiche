// Who are you as a viewer? Themes read from each title, and sixteen viewer types.
// Plain browser JavaScript, one global, no remote files. The robot uses Taste.tags() too, so both always agree.
(function (root) {
  'use strict';
  /* ---------- themes: smaller than a genre, read from TMDB's own keywords, or from the story when there are none ---------- */
  // id, name, the big genre it belongs to, the words that give it away
  const THEMES = [
    ['space', 'Space', 'Sci-fi', /\b(outer space|space (travel|mission|opera|station|exploration|colony|war)|spacecraft|spaceship|astronaut|planet|galaxy|mars|moon landing|interstellar|starship)\b/],
    ['time', 'Time travel', 'Sci-fi', /\b(time (travel|loop|machine|traveler|traveller|paradox)|alternate timeline|back in time|same day again)\b/],
    ['dystopia', 'Broken futures', 'Sci-fi', /\b(dystopi\w*|totalitarian|authoritarian|cyberpunk|near future|oppressive (regime|state))\b/],
    ['after', 'After the end', 'Sci-fi', /\b(post-?apocalyp\w*|apocalyp\w*|end of the world|wasteland|pandemic|deadly virus|last survivors?)\b/],
    ['robots', 'Robots and AI', 'Sci-fi', /\b(robots?|androids?|artificial intelligence|a\.i\.|cyborg|mecha|clon(e|es|ing)|virtual reality|simulation)\b/],
    ['aliens', 'Aliens', 'Sci-fi', /\b(aliens?|extraterrestrials?|ufo|first contact)\b/],
    ['magic', 'Magic', 'Fantasy', /\b(magic(al)?|wizards?|witch(es|craft)?|sorcer\w*|spells?|curses?|enchanted)\b/],
    ['swords', 'Swords and dragons', 'Fantasy', /\b(dragons?|sword and sorcery|sword (fight|fighting)|knights?|epic fantasy|high fantasy|kingdoms?|elves|elf|dwar(f|ves)|middle-earth)\b/],
    ['worlds', 'Other worlds', 'Fantasy', /\b(isekai|parallel (world|universe)s?|multiverse|alternate (world|universe|reality)|fantasy world|another world|portal)\b/],
    ['myths', 'Myths and gods', 'Fantasy', /\b(mytholog\w*|greek gods?|norse|gods?|goddess|folklore|legends?|prophecy)\b/],
    ['heist', 'Heists', 'Crime', /\b(heists?|bank robbery|robbery|robbers?|thie(f|ves)|con (artist|man)|theft|jewel)\b/],
    ['whodunit', 'Whodunits', 'Crime', /\b(whodunit|murder mystery|amateur (detective|sleuth)|agatha christie|locked room|suspects?)\b/],
    ['cops', 'Detectives', 'Crime', /\b(detectives?|police (detective|officer|investigation|procedural)?|investigators?|cold case|fbi|homicide|crime scene|murder investigation)\b/],
    ['killers', 'Serial killers', 'Crime', /\b(serial (killer|murder)s?|psychopath|murderer|killer on the loose)\b/],
    ['mob', 'Gangsters', 'Crime', /\b(mafia|mob(ster)?|gangsters?|organi[sz]ed crime|yakuza|crime family|cartel|drug (dealer|trafficking|lord)|gang)\b/],
    ['spies', 'Spies', 'Thriller', /\b(spy|spies|espionage|cia|mi6|secret (agent|service)|undercover|double agent|intelligence agency)\b/],
    ['plots', 'Conspiracies', 'Thriller', /\b(conspirac\w*|cover-?up|paranoia|whistleblower|corruption|secrets? from the past|dark secrets?)\b/],
    ['court', 'Courtrooms', 'Drama', /\b(court(room)?|lawyers?|trial|legal drama|attorney|jury)\b/],
    ['ghosts', 'Ghosts', 'Horror', /\b(ghosts?|haunt(ed|ing)|haunted house|paranormal|spirits?|poltergeist|seance)\b/],
    ['monsters', 'Monsters', 'Horror', /\b(monsters?|creatures?|kaiju|giant monster|werewol(f|ves)|dinosaurs?|beast|sharks?)\b/],
    ['undead', 'Vampires and zombies', 'Horror', /\b(vampires?|zombies?|undead|living dead)\b/],
    ['demons', 'Demons', 'Horror', /\b(demons?|devil|exorcis\w*|possess(ed|ion)|satan\w*|occult|cult)\b/],
    ['slasher', 'Slashers', 'Horror', /\b(slasher|gore|masked killer|final girl|splatter|body horror)\b/],
    ['heroes', 'Superheroes', 'Action', /\b(super-?hero(es|ine)?|super ?powers?|based on comic|marvel|dc (comics|universe)|vigilante|secret identity)\b/],
    ['fists', 'Martial arts', 'Action', /\b(martial arts?|kung fu|karate|samurai|ninja|hand to hand combat|katana)\b/],
    ['hitmen', 'Assassins', 'Action', /\b(assassins?|hitm[ae]n|contract killer|mercenar\w*|bounty hunter)\b/],
    ['revenge', 'Revenge', 'Action', /\b(revenge|vengeance|avenge)\b/],
    ['survival', 'Survival', 'Adventure', /\b(survival|surviv(e|es|ors?|ing)|stranded|shipwreck|deserted island|wilderness|disaster|plane crash)\b/],
    ['quests', 'Quests', 'Adventure', /\b(quest|treasure( hunt)?|expedition|archaeolog\w*|explor(er|ers|ation)|jungle|pirates?|epic journey|voyage)\b/],
    ['roads', 'Road trips', 'Adventure', /\b(road (trip|movie)|on the road|cross-?country|journey)\b/],
    ['west', 'Cowboys', 'Western', /\b(western|cowboys?|wild west|sheriff|gunslinger|outlaws?|ranch)\b/],
    ['war', 'Soldiers', 'War', /\b(world war|war|soldiers?|military|army|vietnam|battlefield|navy)\b/],
    ['true', 'True stories', 'Drama', /\b(based on (a )?true story|biograph\w*|true crime|real events|based on real)\b/],
    ['power', 'Power games', 'Drama', /\b(politic\w*|president|election|government|power struggle|succession|rival famil\w*)\b/],
    ['crowns', 'Kings and queens', 'History', /\b(royal(ty| family)?|queen|king|monarch\w*|court intrigue|emperor|empress|aristocra\w*|throne)\b/],
    ['youth', 'Growing up', 'Drama', /\b(coming[- ]of[- ]age|teen(age|ager|agers)?|high school|adolescen\w*|boarding school|college)\b/],
    ['kin', 'Family ties', 'Drama', /\b(family (relationships?|drama|secrets?)|dysfunctional family|father|mother|siblings?|brothers?|sisters?|parenthood|daughter|son)\b/],
    ['loss', 'Loss and grief', 'Drama', /\b(grief|mourning|loss of (a )?loved one|death of|terminal illness|dying)\b/],
    ['doctors', 'Doctors', 'Drama', /\b(hospital|doctors?|surgeons?|medical|emergency room|nurse)\b/],
    ['rich', 'The very rich', 'Drama', /\b(wealth\w*|billionaire|high society|rich (family|people)|luxury|upper class|class differences)\b/],
    ['town', 'Small towns', 'Drama', /\b(small town|village|rural|remote (town|island)|countryside)\b/],
    ['love', 'Love stories', 'Romance', /\b(love (story|affair|triangle|at first sight)|falling in love|romantic comedy|romcom|soulmates?|forbidden love|in love|first love|wedding)\b/],
    ['dark', 'Dark humour', 'Comedy', /\b(dark comedy|black comedy|gallows humou?r|deadpan)\b/],
    ['satire', 'Satire', 'Comedy', /\b(satir\w*|parody|spoof|mockumentary|absurd\w*)\b/],
    ['office', 'Work life', 'Comedy', /\b(workplace( comedy)?|office|co-?workers?|boss|restaurant|chef|kitchen)\b/],
    ['pals', 'Best friends', 'Comedy', /\b(friendship|best friends?|buddy( comedy)?|friends|misfits?)\b/],
    ['critters', 'Talking animals', 'Animation', /\b(talking (animal|dog|cat|toy)s?|anthropomorphi\w*|living toys?)\b/],
    ['anime', 'Anime', 'Animation', /\b(anime|manga|sh[oō]u?nen|seinen|sh[oō]jo)\b/],
    ['xmas', 'Christmas', 'Family', /\b(christmas|santa claus|holiday season)\b/],
    ['music', 'Music', 'Music', /\b(music(al|ian)?|singer|rock (band|star)|band|concert|pianist|rapper|jazz|dance[rs]?)\b/],
    ['sport', 'Sport', 'Sport', /\b(sports?|football|basketball|boxing|baseball|racing|formula 1|tennis|coach|athlete|olympics)\b/],
    ['lostworld', 'Lost worlds', 'Adventure', /\b(lost (world|city|civili[sz]ation)|ancient ruins|temple|dinosaurs?|hidden treasure)\b/],
    ['sea', 'At sea', 'Adventure', /\b(ocean|submarine|sailors?|sailing|underwater|deep sea|shipwreck|at sea|pirates?|ship captain)\b/],
    ['ice', 'Snow and ice', 'Adventure', /\b(arctic|antarctic\w*|blizzard|snow ?storm|mountain climb\w*|mountaineer\w*|everest|avalanche)\b/],
    ['fairy', 'Fairy tales', 'Fantasy', /\b(fairy ?tales?|fair(y|ies)|princess|enchanted forest|once upon a time)\b/],
    ['gothic', 'Gothic', 'Horror', /\b(gothic\w*|old mansion|dark castle|mad scientist)\b/],
    ['folk', 'Folk horror', 'Horror', /\b(folk horror|pagan\w*|rituals?|human sacrifice|cult)\b/],
    ['tape', 'Found footage', 'Horror', /\b(found footage|cursed video|video ?tapes?)\b/],
    ['bodies', 'Body horror', 'Horror', /\b(body horror|mutations?|parasites?|infection|mutants?)\b/],
    ['noir', 'Noir', 'Crime', /\b((neo-?|film |tech-?)?noir|hard-?boiled|femme fatale|private (eye|detective|investigator))\b/],
    ['prison', 'Prisons', 'Crime', /\b(prison(er)?s?|jail|death row|prison break|inmates?|convicts?)\b/],
    ['missing', 'Missing people', 'Mystery', /\b(missing (persons?|child(ren)?|girl|boy|woman|daughter|son|husband|wife)|kidnap\w*|abduct\w*|disappearance|hostages?)\b/],
    ['memory', 'Memory and identity', 'Mystery', /\b(amnesia|memory loss|lost memor(y|ies)|memor(y|ies)|mistaken identity|identity crisis|double life|doppelg\w*|impostor)\b/],
    ['mind', 'Mind games', 'Thriller', /\b(psychological (thriller|horror|drama)|gaslighting|obsession|stalk(er|ing)|manipulati\w*|unreliable narrator|plot twist|cat and mouse)\b/],
    ['tech', 'Hackers and screens', 'Thriller', /\b(hack(er|ers|ing)|cyber ?crime|surveillance|dark web|social media|internet)\b/],
    ['trapped', 'No way out', 'Thriller', /\b(trapped|one location|single location|claustrophobi\w*|siege|home invasion|death (game|match)|escape)\b/],
    ['wheels', 'Fast cars', 'Action', /\b(car (race|chase|racing)|street racing|racing driver|fast cars?|motorcycles?|getaway driver|formula (1|one))\b/],
    ['ancient', 'Ancient worlds', 'History', /\b(ancient (rome|greece|egypt|china)|roman empire|gladiators?|vikings?|medieval|middle ages|feudal japan|historical japan)\b/],
    ['century', 'Another century', 'Period', /\b(1[5-9]th century|victorian( england)?|regency( era)?|costume drama|edwardian|(18|19)[0-4]0s|period drama)\b/],
    ['ww2', 'Second World War', 'War', /\b(world war (ii|2|two)|ww ?(ii|2)|nazis?|nazi (germany|occupation)|holocaust|french resistance|d-day)\b/],
    ['reporters', 'Newsrooms', 'Drama', /\b(journalis(m|ts?)|newspapers?|reporters?|investigative journalism|news(room| anchor)?)\b/],
    ['artists', 'Artists at work', 'Drama', /\b(artists?|painters?|writers?|novelists?|poets?|film ?mak(er|ing)|actors?|actress(es)?|theat(er|re)|hollywood|show business)\b/],
    ['money', 'Big money', 'Drama', /\b(wall street|stock market|financ\w*|corporate|start-?ups?|entrepreneurs?|gambl\w*|casinos?|poker|business(man|woman)?)\b/],
    ['second', 'Second chances', 'Drama', /\b(redemption|second chance|starting over|new (life|beginning)|comeback|rehab\w*|forgiveness)\b/],
    ['marriage', 'Marriages', 'Romance', /\b(marriage|married (couple|life)|divorce|infidelity|adultery|extramarital affair|husband wife relationship)\b/],
    ['odd', 'Odd couples', 'Comedy', /\b(odd couple|opposites attract|unlikely (friends(hip)?|duo|allies)|fish out of water|culture clash|mismatched)\b/],
    ['chaos', 'Pure chaos', 'Comedy', /\b(slapstick|pranks?|farce|misadventures?|hangover|wild party|one (crazy )?night|screwball)\b/],
    ['food', 'Food and kitchens', 'Comedy', /\b(restaurants?|chefs?|kitchen|cooking|culinary|bak(er|ery|ing))\b/],
    ['shonen', 'Shonen battles', 'Animation', /\b(sh[oō]u?nen|tournament|super ?power training|battle (manga|anime)|demon slayer)\b/],
    ['slice', 'Slice of life', 'Animation', /\b(slice of life|iyashikei|everyday life|daily life)\b/],
    ['motion', 'Stop motion', 'Animation', /\b(stop[- ]motion|claymation|puppet(ry|s)?)\b/],
    ['beasts', 'Animals', 'Family', /\b(dogs?|horses?|wildlife|animals?|pets?|animal (friendship|protagonist)|bears?|wol(f|ves))\b/],
    ['games', 'From video games', 'Action', /\b(based on (a )?video game|video games?|gamer)\b/]
  ].map(([id, name, group, re]) => ({ id, name, group, re: new RegExp(re.source, 'i') }));
  const byId = Object.fromEntries(THEMES.map(t => [t.id, t]));
  // Keywords are precise; the story is a fallback, and there some words are too loose to be trusted.
  const LOOSE = new Set(['kin', 'critters', 'war', 'crowns', 'office', 'pals', 'myths', 'music', 'power', 'dark', 'games', 'roads', 'plots', 'love', 'after', 'survival', 'monsters', 'swords', 'sea', 'ice', 'fairy', 'folk', 'tape', 'bodies', 'memory', 'tech', 'trapped', 'century', 'reporters', 'artists', 'money', 'second', 'marriage', 'odd', 'chaos', 'food', 'slice', 'beasts', 'lostworld', 'prison', 'shonen']);
  const DECOYS = /\b(cult (film|classic|movie)|team spirit|(cold|gang|drug) war|(crime|mob|mafia|gang) boss|(drag|beauty) queen|(basketball|tennis) court|cat and mouse)\b/gi;
  function tags(keywords, story, genres) {
    const k = (keywords || []).join(' | ').replace(DECOYS, ''), out = THEMES.filter(t => k && t.re.test(k)).map(t => t.id);
    if (!k && story) THEMES.forEach(t => { if (t.re.test(story) && (!LOOSE.has(t.id) || (genres || []).some(g => g === t.group || (t.group === 'Animation' && g === 'Family')))) out.push(t.id); });
    if ((genres || []).includes('Heist') && !out.includes('heist')) out.push('heist'); if ((genres || []).includes('Biopic') && !out.includes('true')) out.push('true'); if ((genres || []).includes('Satire') && !out.includes('satire')) out.push('satire');
    if ((genres || []).includes('Western') && !out.includes('west')) out.push('west'); if ((genres || []).includes('War') && !out.includes('war')) out.push('war'); if ((genres || []).includes('Sport') && !out.includes('sport')) out.push('sport');
    return out.slice(0, 14);
  }
  const tagsOf = t => t.tags || (t._tags ||= tags(null, `${t.title}. ${t.synopsis || ''}`, t.genres));

  /* ---------- sixteen viewer types ---------- */
  // what counts: g = genre, m = mood, # = theme, and three habits: old (before 1995), acclaimed, kids
  const TYPES = [
    { id: 'explorer', name: 'The Explorer', line: 'Somewhere past the edge of the map', you: 'You watch films the way other people pack a bag. If someone leaves home and comes back changed, you are in.', also: 'You also want to get out of the house.', not: 'Upside down: you would rather stay where the sofa is.', w: { gAdventure: 1.3, '#quests': 1, '#lostworld': .7, '#sea': .7, '#ice': .5, '#survival': .6, '#roads': .8, mEpic: .4, '#west': .2 } },
    { id: 'stargazer', name: 'The Stargazer', line: 'Best seat in the galaxy', you: 'The bigger the question, the better the evening. Space, time and machines that think: you want to see what happens next to all of us.', also: 'You keep one eye on the sky.', not: 'Upside down: your feet stay on this planet.', w: { 'gSci-fi': 1.3, '#space': 1, '#time': .8, '#robots': .8, '#aliens': .8, '#dystopia': .6, '#after': .5 } },
    { id: 'dreamer', name: 'The Dreamer', line: 'Reality can wait', you: 'You have no trouble believing in dragons for two hours. Give you a world with its own rules and you will move in.', also: 'You leave a little room for magic.', not: 'Upside down: no wands, no dragons, no thank you.', w: { gFantasy: 1.3, '#magic': 1, '#swords': .9, '#worlds': .8, '#myths': .7, mEpic: .2 } },
    { id: 'owl', name: 'The Night Owl', line: 'Something moved. You stayed.', you: 'Lights off, volume up. You like being scared because you know you can take it, and you never look away first.', also: 'You like a good fright now and then.', not: 'Upside down: you sleep with the light on, and that is fine.', w: { gHorror: 1.4, '#ghosts': .8, '#monsters': .7, '#undead': .8, '#demons': .8, '#slasher': .8, '#folk': .6, '#gothic': .6, '#tape': .5, '#bodies': .6 } },
    { id: 'sleuth', name: 'The Sleuth', line: 'You knew it was him', you: 'You have a suspect before the titles are over, and you say so out loud. A good clue is worth more to you than a good explosion.', also: 'You cannot leave a clue alone.', not: 'Upside down: you are happy not knowing who did it.', w: { gMystery: 1, gCrime: .9, '#whodunit': 1, '#cops': .9, '#killers': .8, '#missing': .8, '#court': .5, '#memory': .4, gThriller: .2 } },
    { id: 'mastermind', name: 'The Mastermind', line: 'Everything is going to plan', you: 'Plans, bluffs, double agents. You love watching clever people get away with it, right up to the moment they do not.', also: 'You enjoy a plan with a trapdoor in it.', not: 'Upside down: you want people to say what they mean.', w: { gHeist: 1.2, '#heist': 1.1, '#spies': 1, '#plots': .9, '#mob': .3, '#mind': .5, '#tech': .4, '#money': .3, gThriller: .7, '#hitmen': .4, '#rich': .3, gCrime: .2 } },
    { id: 'stunt', name: 'The Stunt Double', line: 'No second takes', you: 'You came for the car going through the window. Heroes, fists and impossible jumps: you would rather feel a film than discuss it.', also: 'You need something to blow up from time to time.', not: 'Upside down: nobody has to jump off anything.', w: { gAction: 1.2, '#heroes': .9, '#fists': .6, '#wheels': .6, '#hitmen': .7, '#revenge': .6, '#games': .5, gWar: .4, '#war': .3, gSport: .3 } },
    { id: 'soul', name: 'The Old Soul', line: 'They really did make them like this', you: 'Black and white does not scare you. You go back for the films that everyone else is still copying.', also: 'You have a soft spot for the originals.', not: 'Upside down: you look forward, not back.', w: { old: 1.9, gWestern: .3, gPeriod: .3, '#noir': .3, '#motion': .1 } },
    { id: 'romantic', name: 'The Hopeless Romantic', line: 'One seat is never enough', you: 'You will forgive a film almost anything if two people look at each other the right way. You also know where the tissues are.', also: 'Under it all, you want them to end up together.', not: 'Upside down: you skip the wedding scene.', w: { gRomance: 1.4, '#love': 1.1, '#marriage': .6, 'mFeel something': .5, gMusic: .4, '#music': .4, '#youth': .3 } },
    { id: 'clown', name: 'The Class Clown', line: 'Balance is overrated', you: 'Life is serious enough. You are the one quoting the film for the next three weeks, and doing all the voices.', also: 'You never go long without a laugh.', not: 'Upside down: you did not come here to giggle.', w: { gComedy: 1.3, mLaugh: .5, gSatire: .8, '#satire': .8, '#dark': .7, '#office': .6, '#pals': .5, '#odd': .5, '#chaos': .7 } },
    { id: 'kid', name: 'The Big Kid', line: 'Do not touch the tower', you: 'You never grew out of cartoons, and you were right not to. The best ones make grown-ups cry and they know exactly what they are doing.', also: 'Part of you still watches cartoons on the floor.', not: 'Upside down: you grew up, at least on screen.', w: { gAnimation: 1.2, gFamily: 1.1, '#critters': .7, '#motion': .5, '#beasts': .5, '#fairy': .4, '#anime': .1, '#xmas': .5, kids: .6 } },
    { id: 'thinker', name: 'The Deep Thinker', line: 'Most of it is under the surface', you: 'For you a film starts when it ends. You want real people, hard choices and something to argue about on the way home.', also: 'You like a film that stays the night.', not: 'Upside down: you came to switch your brain off.', w: { gDrama: .9, 'mMake me think': .9, '#true': .5, '#power': .8, '#loss': .6, '#kin': .4, '#court': .4, '#artists': .4, '#reporters': .4, gBiopic: .5, gPolitical: .7, acclaimed: .5 } },
    { id: 'chronicler', name: 'The Chronicler', line: 'It happened. You were there.', you: 'Kings, battles and letters by candlelight. You look up the real story as soon as the film ends, and you tell everyone what it got wrong.', also: 'You always check what really happened.', not: 'Upside down: history can stay at school.', w: { gHistory: 1.2, gPeriod: 1, gWar: .7, gBiopic: .5, '#crowns': .9, '#ancient': .8, '#century': .8, '#ww2': .9, '#war': .6, '#true': .4 } },
    { id: 'underdog', name: 'The Underdog', line: 'Nobody bet on you', you: 'Training montages, last minutes, impossible comebacks. You stand up in your own living room when they win, and you go quiet when they lose.', also: 'You can never resist a comeback.', not: 'Upside down: you let the favourite win.', w: { gSport: 1.2, '#sport': 1.1, '#second': .9, '#youth': .7, '#music': .6, gMusic: .6, '#pals': .4, '#wheels': .3 } },
    { id: 'ronin', name: 'The Ronin', line: 'One blade, many seasons', you: 'You read subtitles faster than people talk. Long arcs, old masters and one last fight at sunset: you know the opening song by heart.', also: 'You never skip the opening.', not: 'Upside down: the sword stays in its sheath.', w: { '#anime': 1.5, '#shonen': 1, '#fists': .7, '#slice': .6, '#ancient': .2, '#revenge': .3, gAnimation: .4 } },
    { id: 'outlaw', name: 'The Outlaw', line: 'One last job', you: 'You know they are the bad guys, and you want them to get away with it. Smoky rooms and dusty roads, where a promise counts for more than the law.', also: 'You have a weak spot for the bad guys.', not: 'Upside down: you would have called the police.', w: { '#mob': 1.2, gWestern: .9, '#west': .9, '#noir': .9, '#prison': .9, '#revenge': .6, gCrime: .5, '#hitmen': .4 } }
  ];
  const typeById = Object.fromEntries(TYPES.map(t => [t.id, t]));
  const traits = t => { const o = new Set(); (t.genres || []).forEach(g => o.add('g' + g)); (t.moods || []).forEach(m => o.add('m' + m)); tagsOf(t).forEach(x => o.add('#' + x)); if (t.year && t.year < 1995) o.add('old'); if (t.rt >= 93 || t.imdb >= 8.3) o.add('acclaimed'); if (t.kids) o.add('kids'); return o; };
  /* A trait counts when you have more of it than the catalogue does: loving dramas says little, loving heists says a lot. */
  function sort(mine, all) {
    const n = mine.length, A = mine.map(traits), B = all.map(traits), N = Math.max(1, B.length), have = {}, base = {}; A.forEach(s => s.forEach(k => have[k] = (have[k] || 0) + 1)); B.forEach(s => s.forEach(k => base[k] = (base[k] || 0) + 1));
    const lift = k => { const p = (have[k] || 0) / Math.max(1, n), q = ((base[k] || 0) + 1) / (N + 8); return Math.max(-.6, Math.min(4, (p - q) / Math.sqrt(q * (1 - q) / (n + 3) + .006))); };
    const marks = TYPES.map(t => { let up = 0, all = 0; for (const k in t.w) { const v = lift(k); up += t.w[k] * v; all += t.w[k]; } return { id: t.id, s: n ? up / Math.sqrt(all) : 0 }; }).sort((a, b) => b.s - a.s);
    const every = THEMES.map(t => ({ t, k: '#' + t.id, c: have['#' + t.id] || 0 })).filter(p => p.c).map(p => ({ id: p.t.id, name: p.t.name, group: p.t.group, count: p.c, s: lift(p.k) * Math.sqrt(p.c), titles: mine.filter((_, i) => A[i].has(p.k)) })).sort((a, b) => b.s - a.s), patterns = every.filter(p => p.count > 1);
    const g = {}; A.forEach(s => s.forEach(k => { if (k[0] === 'g') g[k.slice(1)] = (g[k.slice(1)] || 0) + 1; })); const wide = Object.entries(g).map(([name, count]) => ({ name, count, s: count * Math.log(1 + N / ((base['g' + name] || 0) + 1)), subs: every.filter(p => p.group === name).sort((a, b) => b.count - a.count || b.s - a.s).slice(0, 7) })).sort((a, b) => b.s - a.s);
    const near = m => A.filter(s => [...s].some(k => (typeById[m.id].w[k] || 0) >= .9)).length, far = marks.slice(2).sort((a, b) => near(a) - near(b) || a.s - b.s)[0].id;
    return { n, marks, far, patterns, every, genres: wide };
  }
  root.Taste = { THEMES, TYPES, typeById, tags, tagsOf, sort };
})(typeof window !== 'undefined' ? window : globalThis);
