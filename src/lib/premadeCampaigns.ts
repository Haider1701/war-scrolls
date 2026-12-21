/**
 * Ready-to-run campaigns a DM can start with one tap: quests, lore, NPCs,
 * handouts, factions, prep notes, random tables, a few new monsters and
 * battle maps built in the Map Builder. Everything starts hidden from players
 * except what the first session needs, so the DM reveals the rest as it happens.
 *
 * All original writing for Ember Chronicle, in the style of classic gothic
 * horror, folk horror and dark-fantasy mystery. No text, names, maps or plots
 * are taken from published adventures.
 */
import { DUSKMOOR_MAPS, HARVEST_MAPS, HOLLOWSHADE_MAPS, type PremadeMap } from "./premadeMaps";

export type PremadeQuest = {
  title: string;
  description: string;
  reward: string;
  visible: boolean;
  objectives: string[];
};
export type PremadeLore = {
  title: string;
  category: "location" | "faction" | "deity" | "history" | "item" | "other";
  visible: boolean;
  content: string;
};
export type PremadeHandout = {
  title: string;
  handout_type: "letter" | "riddle" | "image" | "note";
  content: string;
};
export type PremadeFaction = {
  name: string;
  description: string;
  leader: string;
  standing: number;
  emblem: string;
  visible: boolean;
  secret: string;
};
export type PremadeMonster = {
  name: string;
  size: "Tiny" | "Small" | "Medium" | "Large" | "Huge" | "Gargantuan";
  creature_type: string;
  challenge_rating: string;
  armor_class: number;
  hit_points: number;
  speed: number;
  abilities: { str: number; dex: number; con: number; int: number; wis: number; cha: number };
  traits: string;
  actions: string;
  notes: string;
};

export type PremadeCampaign = {
  id: string;
  name: string;
  /** One line on the card. */
  tagline: string;
  levels: string;
  mood: string;
  icon: string;
  description: string;
  quests: PremadeQuest[];
  lore: PremadeLore[];
  handouts: PremadeHandout[];
  factions: PremadeFaction[];
  prep: string[];
  tables: { name: string; entries: string[] }[];
  monsters: PremadeMonster[];
  maps: PremadeMap[];
};

// ---------------------------------------------------------------- Hollowshade

const HOLLOWSHADE: PremadeCampaign = {
  id: "hollowshade",
  name: "Hollowshade",
  tagline: "People vanish from their beds on moonless nights. Their tracks stop at the trees.",
  levels: "Levels 1 to 4 · 5 to 7 sessions",
  mood: "Dark-fantasy mystery and horror",
  icon: "🌲",
  description:
    "A mystery for 3 to 5 characters of level 1. Hollowshade is a mining village at the end of a pine valley. On each moonless night someone disappears, and the villagers have stopped asking why. The party arrives the morning after the miller's daughter goes missing.",
  quests: [
    {
      title: "The Empty Beds",
      description:
        "Wenna Thorne, the miller's daughter, was gone from her bed this morning. Her window was latched from the inside. Her father, Aldo, will pay anyone who brings her home.",
      reward: "40 gold and the miller's thanks",
      visible: true,
      objectives: [
        "Talk to Aldo Thorne at the mill",
        "Search Wenna's room for clues",
        "Follow her tracks from the mill",
        "Ask at the Black Pine who else has gone missing",
      ],
    },
    {
      title: "Tracks That Stop",
      description:
        "The bare footprints lead north across the frost and stop dead at the treeline, as if the walker stepped into the shadow of the pines and never came out. Something there remembers every name.",
      reward: "A clue to where the missing go",
      visible: false,
      objectives: [
        "Find where the tracks end at the north treeline",
        "Survive the night watch in the woods",
        "Find the silver token Wenna dropped",
      ],
    },
    {
      title: "The Ledger of Names",
      description:
        "Old Tamsin the hermit swears the village elders keep a book with every missing name written in it, years before each person vanished. If it exists, it is hidden under the Chapel of the Quiet Lamp.",
      reward: "The truth about the founders' pact",
      visible: false,
      objectives: [
        "Get into the chapel crypt without the Watch seeing",
        "Get past the founders' tombs",
        "Open the sealed tomb and read the Ledger",
      ],
    },
    {
      title: "Into the Silver Dark",
      description:
        "The Ledger points to Silverdeep, the mine the village closed fifty years ago. The Hush lives in the deepest gallery, and Wenna's name is the next one to be fed to it.",
      reward: "Wenna's life, and maybe the village's freedom",
      visible: false,
      objectives: [
        "Enter Silverdeep mine",
        "Cross the flooded gallery",
        "Break the ritual circle in the Hush's chamber",
        "Choose: burn the Ledger, or write a new name in it",
      ],
    },
    {
      title: "Side job: The Watchman's Lantern",
      description:
        "Captain Bren Hadley lost his grandfather's lantern on patrol. He says it is the only light the shadows in the woods are afraid of.",
      reward: "The Watchman's Lantern (its light can't be put out by magic darkness)",
      visible: false,
      objectives: ["Find the lantern at the old charcoal pits", "Bring it back to Captain Hadley"],
    },
  ],
  lore: [
    {
      title: "Hollowshade",
      category: "location",
      visible: true,
      content:
        "# Hollowshade\nA village of about sixty people at the head of a pine valley, built around a silver mine that closed fifty years ago.\n\n**Places:** the Black Pine (inn), the Chapel of the Quiet Lamp, Thorne's Mill on the river, the old well in the square.\n\nOn moonless nights every door is barred and every lamp is lit. People say it is because of wolves.\n\nSee [[The Night Watch]] and [[Silverdeep Mine]].",
    },
    {
      title: "Silverdeep Mine",
      category: "location",
      visible: false,
      content:
        "# Silverdeep Mine\nClosed after a collapse killed nine miners. The entrance is boarded up but the boards are newer than they look.\n\nDeep inside, a flooded gallery, an old shaft and a chamber where the silver veins glow faintly. That chamber is where [[The Hush]] sleeps.",
    },
    {
      title: "The Hush",
      category: "other",
      visible: false,
      content:
        "# The Hush (DM only)\nA hungry dark that the first miners woke when they broke into a cave no light had ever touched. It can travel through any shadow that touches its own, and the pine woods are one long shadow on a moonless night.\n\nIt can't take anyone whose name it doesn't know. The founders of the village bought their lives by writing other names in [[The Ledger of Names]].\n\n**Weakness:** steady firelight, and names spoken aloud by someone who loves the person.",
    },
    {
      title: "The Ledger of Names",
      category: "item",
      visible: false,
      content:
        "A black book bound in miner's leather. Each page holds a name and a date. Every name written in it is taken by [[The Hush]] on the next moonless night after that date.\n\nIf the Ledger is burned in Silverdeep, the Hush can take no more names and fades. If a name is written in it, that person is safe for a generation.",
    },
    {
      title: "Mother Ysolde",
      category: "other",
      visible: true,
      content:
        "# Mother Ysolde\nThe village elder, kind and tired, with ink-stained fingers. She runs the chapel and teaches the children their letters.\n\n**Secret (DM only):** she keeps [[The Ledger of Names]] and writes the next name each year, choosing travellers and the poor. She believes she is saving the village. Wenna's name was written by mistake.",
    },
    {
      title: "Captain Bren Hadley",
      category: "other",
      visible: true,
      content:
        "Captain of [[The Night Watch]]. Gruff, honest, and frightened of the dark since his brother vanished ten years ago. He suspects the elders know more than they say, but has no proof.",
    },
    {
      title: "Old Tamsin",
      category: "other",
      visible: false,
      content:
        "A hermit who lives in a hut by the charcoal pits. Thrown out of the village for saying the missing were 'paid out like coins'. She is right, and she can read the old miners' marks in Silverdeep.",
    },
    {
      title: "The Night Watch",
      category: "faction",
      visible: true,
      content:
        "Six villagers with lanterns and spears who walk the lanes on moonless nights. Led by [[Captain Bren Hadley]]. They will lend the party lanterns if asked politely.",
    },
    {
      title: "The Founders' Pact",
      category: "history",
      visible: false,
      content:
        "Fifty years ago, nine miners died in Silverdeep and the survivors heard a voice in the dark offering safety for names. The three founders of Hollowshade agreed. [[Mother Ysolde]]'s mother was one of them.",
    },
  ],
  handouts: [
    {
      title: "Notice nailed to the well",
      handout_type: "note",
      content:
        "BY ORDER OF THE ELDERS: Doors barred at dusk on dark-moon nights. Lamps lit in every window. Do not answer anyone who calls your name from outside. — M. Y.",
    },
    {
      title: "Wenna's drawing",
      handout_type: "image",
      content:
        "A child's charcoal drawing: the mill, a row of pine trees, and between them a tall shape with no face, holding out a hand. Underneath, in careful letters: 'He knows my name now.'",
    },
    {
      title: "A torn page of the Ledger",
      handout_type: "letter",
      content:
        "…Pell Ashwick, harvest moon, year 41. Mara the tinker's girl, dark moon, year 44. Dunstan Hadley, dark moon, year 49. Wenna Thorne, dark moon, year 50…",
    },
    {
      title: "Miners' marks at Silverdeep",
      handout_type: "riddle",
      content:
        "Scratched by the mine door: three lines and a circle. Tamsin reads it: 'Keep the fire. Say the name. Never sleep below.'",
    },
  ],
  factions: [
    {
      name: "The Night Watch",
      description: "Villagers who patrol the lanes on moonless nights with lanterns and spears.",
      leader: "Captain Bren Hadley",
      standing: 1,
      emblem: "🏮",
      visible: true,
      secret:
        "Hadley's brother Dunstan's name is in the Ledger. If he learns this, he turns on the elders.",
    },
    {
      name: "The Ledger Keepers",
      description: "The village elders who keep the old customs.",
      leader: "Mother Ysolde",
      standing: 0,
      emblem: "📕",
      visible: false,
      secret:
        "Three elders know of the pact: Ysolde, the reeve Oswin Pratt and the innkeeper Hilde. Pratt will kill to keep it secret; Hilde wants it to end.",
    },
  ],
  prep: [
    "Session 1: Arrive the morning after Wenna vanishes. Mill, Wenna's room, the Black Pine. End with the tracks at the treeline.",
    "Session 2: Night in the woods with the Watch. Shadow wolves (use wolves with darkness flavour). Find the silver token and Tamsin's hut.",
    "Session 3: Tamsin's story. Sneak into the chapel crypt. Founders' tombs, the trapped plate, the sealed tomb.",
    "Session 4: Confront Mother Ysolde or keep the Ledger secret. Pratt sends men after the party.",
    "Session 5: Silverdeep mine. Flooded gallery, the shaft, Hushlings in the dark.",
    "Session 6: The Hush's chamber on the next moonless night. Save Wenna; choose the Ledger's fate.",
    "Reveal quests one at a time from the Quests tab as the party finds them.",
  ],
  tables: [
    {
      name: "Sounds in Hollowshade at night",
      entries: [
        "A child laughing in the woods, then silence",
        "Someone calls a party member's name from outside the window",
        "The chapel bell rings once with no one in the tower",
        "Every lamp on the street gutters at the same moment",
        "Footsteps on the roof, walking toward the north",
        "A wolf howls, and is cut off",
      ],
    },
    {
      name: "Rumours at the Black Pine",
      entries: [
        "The mine was closed because the silver started bleeding",
        "Old Tamsin eats children (false)",
        "Mother Ysolde never sleeps on dark-moon nights (true)",
        "The Watch once caught a stranger with a book of names (true, and he vanished)",
        "Wolves don't come into the valley any more (true: they're afraid)",
        "The missing come back as voices in the well (half true)",
      ],
    },
  ],
  monsters: [
    {
      name: "Hushling",
      size: "Medium",
      creature_type: "Undead",
      challenge_rating: "1/2",
      armor_class: 12,
      hit_points: 16,
      speed: 30,
      abilities: { str: 6, dex: 14, con: 12, int: 6, wis: 10, cha: 8 },
      traits:
        "Shadow Step. As a bonus action while in dim light or darkness, it teleports up to 30 ft to a space it can see that is also in dim light or darkness.\nLight Hatred. While in bright light it has disadvantage on attack rolls.",
      actions:
        "Cold Touch. Melee: +4 to hit, reach 5 ft. Hit: 7 (2d4 + 2) cold damage, and the target can't take reactions until its next turn.",
      notes:
        "What's left of a person whose name was taken. Says its own name over and over. Speaking it back makes it hesitate for a round.",
    },
    {
      name: "The Hush",
      size: "Large",
      creature_type: "Aberration",
      challenge_rating: "4",
      armor_class: 13,
      hit_points: 76,
      speed: 40,
      abilities: { str: 16, dex: 16, con: 14, int: 12, wis: 14, cha: 16 },
      traits:
        "Made of Dark. Resistance to all damage except fire, radiant and force while in dim light or darkness.\nName-Bound. It can't harm a creature that speaks its own true name aloud this turn.",
      actions:
        "Multiattack. Two Grasp attacks.\nGrasp. Melee: +5 to hit, reach 10 ft. Hit: 10 (2d6 + 3) cold damage and the target is grappled (escape DC 13).\nSwallow the Light (Recharge 5-6). Every non-magical flame within 30 ft goes out.",
      notes:
        "Fight it in the Hush's chamber in Silverdeep. Burning the Ledger in its chamber kills it outright at the end of the round.",
    },
  ],
  maps: HOLLOWSHADE_MAPS,
};

// ---------------------------------------------------------------- Crooked Moon Harvest

const HARVEST: PremadeCampaign = {
  id: "crooked-moon-harvest",
  name: "Crooked Moon Harvest",
  tagline:
    "On the last three nights of the harvest fair, the moon hangs crooked and the scarecrows walk.",
  levels: "Levels 2 to 5 · 4 to 6 sessions",
  mood: "Folk horror in a friendly farming village",
  icon: "🌙",
  description:
    "Folk horror for 3 to 5 characters of level 2. The party are welcomed to Wickham Glen's harvest fair as honoured guests. Too honoured. Every year the Glen crowns a stranger as the Straw King, and every year the stranger is never seen again.",
  quests: [
    {
      title: "Guests of the Harvest",
      description:
        "Reeve Hollis Marrow invites the party to stay for the three-night harvest fair, all paid for, and to judge the scarecrow contest. Everyone is very, very kind.",
      reward: "Free room, food and the fair's prize purse (60 gold)",
      visible: true,
      objectives: [
        "Judge the scarecrow contest on the green",
        "Win a game or two at the fair",
        "Find out who won last year's crown",
      ],
    },
    {
      title: "The Walking Field",
      description:
        "A traveller's pack lies half-buried in the cornfield, and the scarecrows standing over it were not there yesterday. The field is bigger on the inside on fair nights.",
      reward: "Last year's Straw King's journal",
      visible: false,
      objectives: [
        "Search the cornfield by night",
        "Find the ring of stones at its heart",
        "Get out before the moon sets",
      ],
    },
    {
      title: "Who Wears the Crown of Straw",
      description:
        "Granny Wort, the hedge witch, says the Glen feeds a stranger to the Old Gleaner each year so the harvest never fails. This year it's one of the party.",
      reward: "The village's secret, and a way to fight it",
      visible: false,
      objectives: [
        "Learn the Old Gleaner's story from Granny Wort",
        "Find which of the party has been chosen",
        "Gather iron, salt and fire before the last night",
      ],
    },
    {
      title: "Burn the Wicker Barn",
      description:
        "On the last night the Straw King is led to the Reeve's barn, crowned and sat on the straw throne. Then the barn doors close.",
      reward: "Freedom for the Glen, or one more good harvest",
      visible: false,
      objectives: [
        "Stop the crowning in the wicker barn",
        "Defeat the Straw Herald",
        "Choose: burn the barn and the Gleaner, or strike a new bargain",
      ],
    },
    {
      title: "Side job: The Pumpkin Witch",
      description:
        "Children dare each other to steal a pumpkin from Granny Wort's patch. One boy, Pip, went in and hasn't come out of her cottage. (He's fine, eating pie.)",
      reward: "Granny Wort's trust and a charm against walking straw",
      visible: false,
      objectives: ["Go to Granny Wort's cottage", "Bring Pip home"],
    },
  ],
  lore: [
    {
      title: "Wickham Glen",
      category: "location",
      visible: true,
      content:
        "# Wickham Glen\nA prosperous farming village in a round green valley. Its harvest has never failed, not once in three hundred years.\n\n**Places:** the green (fair ground), the Reeve's barn, the windmill, the cornfield to the south, Granny Wort's cottage at the edge of the woods.",
    },
    {
      title: "The Old Gleaner",
      category: "deity",
      visible: false,
      content:
        "# The Old Gleaner (DM only)\nAn old harvest spirit, half god and half hunger, sleeping under the cornfield. Each year it is woken by the crooked moon and fed a stranger, and the harvest is good.\n\nIt can't cross iron or salt and it fears fire, but it can wear straw like a body. The scarecrows are its fingers.",
    },
    {
      title: "Reeve Hollis Marrow",
      category: "other",
      visible: true,
      content:
        "The Glen's reeve: round, jolly, generous with ale. He calls everyone 'friend'.\n\n**Secret (DM only):** he chooses the Straw King each year, and he believes he does it for his children's sake.",
    },
    {
      title: "Granny Wort",
      category: "other",
      visible: true,
      content:
        "An old hedge witch with a pumpkin patch and a sharp tongue. The village says she curdles milk. She is the only one in the Glen who has tried to end the bargain.",
    },
    {
      title: "Ned Furrow",
      category: "other",
      visible: false,
      content:
        "The scarecrow-maker. He builds a new scarecrow each year to the size and shape of the Straw King. He hates himself for it, and will help the party if they promise to take his daughter away from the Glen.",
    },
    {
      title: "The Straw King",
      category: "history",
      visible: false,
      content:
        "Every year a stranger is crowned with straw and sat on a throne in the Reeve's barn on the last night of the fair. In the morning the barn is full of fresh straw and the stranger is gone. The harvest is perfect.",
    },
  ],
  handouts: [
    {
      title: "Invitation to the fair",
      handout_type: "letter",
      content:
        "Friends! Wickham Glen bids you welcome to our Harvest Fair. Stay three nights at our cost, and do us the honour of judging the scarecrows. Under the crooked moon all guests are family. — Hollis Marrow, Reeve",
    },
    {
      title: "Last year's journal (water-stained)",
      handout_type: "note",
      content:
        "Day 2. They gave me the best room and the best ale. The scarecrow-maker measured me for 'a costume'. Day 3. I can't find the road out. Every lane leads back to the green. The moon is wrong. Tonight they crown me.",
    },
    {
      title: "Granny Wort's rhyme",
      handout_type: "riddle",
      content:
        "Iron at the door, salt upon the floor, fire for the King of Straw, and he'll walk no more.",
    },
  ],
  factions: [
    {
      name: "The Harvest Council",
      description: "The Reeve and the heads of the oldest farming families, who run the fair.",
      leader: "Reeve Hollis Marrow",
      standing: 1,
      emblem: "🌾",
      visible: true,
      secret:
        "Every council member knows about the bargain. Two of them (the Ashby sisters) would help end it if they thought it could be done safely.",
    },
    {
      name: "The Gleaner's Scarecrows",
      description: "Scarecrows of every size in every field.",
      leader: "The Straw Herald",
      standing: -2,
      emblem: "🎃",
      visible: false,
      secret:
        "They move only under the crooked moon, and only when no one is looking straight at them.",
    },
  ],
  prep: [
    "Session 1: Arrive at the fair. Contests, food, games, the scarecrow judging. Plant the clues: no strangers ever leave, last year's crown.",
    "Session 2: Night in the cornfield. Scarecrows that move. Find the journal and the ring of stones.",
    "Session 3: Granny Wort's cottage and the Pumpkin Witch side job. Learn about the Old Gleaner. Ned Furrow's guilt.",
    "Session 4: The last night. Get to the wicker barn, fight the Straw Herald, decide the Glen's fate.",
    "The road out always leads back to the green until the Gleaner is dealt with.",
  ],
  tables: [
    {
      name: "Harvest fair games",
      entries: [
        "Apple bobbing (Athletics or Con save, DC 12)",
        "Hammer and bell (Strength check, DC 14)",
        "Pie eating contest (three Con saves in a row, DC 10, 12, 14)",
        "Guess the pumpkin's weight (Perception or Investigation, DC 13)",
        "Greased pig chase (Acrobatics, DC 13)",
        "Fortune teller's tent: she sees a crown of straw on one of the party",
      ],
    },
    {
      name: "In the cornfield at night",
      entries: [
        "A scarecrow is facing you. A moment ago it wasn't.",
        "Crows, hundreds, silent, all watching",
        "A lantern bobbing ahead that never gets closer",
        "The corn whispers a party member's name",
        "A path that wasn't there before, lined with straw dolls",
        "The crooked moon slides behind a cloud, and everything stops",
      ],
    },
  ],
  monsters: [
    {
      name: "Walking Scarecrow",
      size: "Medium",
      creature_type: "Construct",
      challenge_rating: "1",
      armor_class: 11,
      hit_points: 30,
      speed: 30,
      abilities: { str: 12, dex: 13, con: 11, int: 5, wis: 10, cha: 12 },
      traits:
        "False Appearance. While still, it looks like an ordinary scarecrow.\nFire Fear. It takes double damage from fire and won't willingly move closer to an open flame.",
      actions:
        "Multiattack. Two Claw attacks.\nClaw. Melee: +3 to hit, reach 5 ft. Hit: 6 (2d4 + 1) slashing damage.\nTerrifying Glare. One creature within 30 ft makes a DC 11 Wisdom save or is frightened until the end of its next turn.",
      notes: "Only moves under the crooked moon, and only when nobody is looking straight at it.",
    },
    {
      name: "The Straw Herald",
      size: "Large",
      creature_type: "Fey",
      challenge_rating: "4",
      armor_class: 13,
      hit_points: 85,
      speed: 40,
      abilities: { str: 18, dex: 12, con: 15, int: 10, wis: 12, cha: 16 },
      traits:
        "Iron Bane. Iron weapons deal an extra 1d6 damage to it.\nFire Fear. It takes double damage from fire.\nCall the Field. Once per fight it raises 1d4 Walking Scarecrows within 30 ft.",
      actions:
        "Multiattack. Two Sickle attacks.\nSickle. Melee: +6 to hit, reach 10 ft. Hit: 11 (2d6 + 4) slashing damage.\nCrown of Straw (Recharge 6). One creature within 30 ft makes a DC 13 Charisma save or is charmed and walks toward the straw throne.",
      notes: "The Old Gleaner's voice and hands. Waits in the wicker barn on the last night.",
    },
  ],
  maps: HARVEST_MAPS,
};

// ---------------------------------------------------------------- Mists of Duskmoor

const DUSKMOOR: PremadeCampaign = {
  id: "mists-of-duskmoor",
  name: "Mists of Duskmoor",
  tagline:
    "A grey mist swallowed the road behind you. A vampire count is waiting for someone to break his last seal.",
  levels: "Levels 3 to 7 · 8 to 12 sessions",
  mood: "Gothic horror, vampires and hard choices",
  icon: "🦇",
  description:
    "Gothic horror for 3 to 5 characters of level 3. A grey mist closes behind the party on a mountain road, and they come out in Morrowvale, a valley where the sun never fully rises. Count Aldric Varne rules from Castle Duskmoor. He is not the valley's master but its prisoner, and he needs outsiders to set him free.",
  quests: [
    {
      title: "Lost in the Grey",
      description:
        "The road behind you is gone, swallowed by mist. Ahead are the lights of a village called Morrowvale, where the people bar their doors at sunset and stare at strangers.",
      reward: "Somewhere safe to sleep",
      visible: true,
      objectives: [
        "Reach Morrowvale before full dark",
        "Find a room at the Last Candle",
        "Try to leave the valley (you can't)",
      ],
    },
    {
      title: "The Mayor's Bargain",
      description:
        "Mayor Anselm Kroll offers a deal: deliver a sealed letter to Castle Duskmoor, and the Count will open the mist for you. The letter is sealed with the Count's own crest.",
      reward: "A way out of the valley, says the Mayor",
      visible: false,
      objectives: [
        "Take the letter to Castle Duskmoor",
        "Survive dinner with the Count",
        "Read the letter before you hand it over (or don't)",
      ],
    },
    {
      title: "The Seven Seals",
      description:
        "The mist is not the Count's prison of the valley. It is the valley's prison for the Count. Seven seals at seven shrines hold it in place, and six are already broken. The last lies under the Sunward Priory.",
      reward: "The choice of who the valley belongs to",
      visible: false,
      objectives: [
        "Find out who broke the first six seals",
        "Reach the ruined Sunward Priory",
        "Protect, or break, the last seal under the old well",
      ],
    },
    {
      title: "Night at Castle Duskmoor",
      description:
        "Whatever the party chose at the priory, the Count knows. On the next night he sends his carriage for them.",
      reward: "Freedom, or a new master for Morrowvale",
      visible: false,
      objectives: [
        "Get into the castle's great hall",
        "Find the Count's coffin before dawn",
        "End Aldric Varne, or make a deal with him",
      ],
    },
    {
      title: "Side job: The Gravedigger's Count",
      description:
        "Ivo the gravedigger counts the graves every night and every night there is one fewer. He wants to know where the bodies are walking to.",
      reward: "Ivo's silver-tipped shovel and his help in the castle crypts",
      visible: false,
      objectives: [
        "Watch the graveyard at midnight",
        "Follow the walking dead",
        "Tell Ivo what you saw",
      ],
    },
  ],
  lore: [
    {
      title: "Morrowvale",
      category: "location",
      visible: true,
      content:
        "# Morrowvale\nA grey village in a deep valley ringed by mist. The sun never climbs past the mountains, so even noon looks like evening.\n\n**Places:** the square and its dry fountain, the Mayor's hall, the Church of the Dawn and its graveyard, the Last Candle (inn).\n\nSee [[Castle Duskmoor]] and [[The Sunward Priory]].",
    },
    {
      title: "Castle Duskmoor",
      category: "location",
      visible: true,
      content:
        "A black castle on a crag above the village. Lights burn in its windows every night. No one from the village has been invited in for twenty years.",
    },
    {
      title: "The Sunward Priory",
      category: "location",
      visible: false,
      content:
        "A ruined priory on the hill across the valley, where the Order of the Sunward Bell once kept the seventh seal. The nuns are long dead. Their graves are always fresh-turned.",
    },
    {
      title: "Count Aldric Varne",
      category: "other",
      visible: true,
      content:
        "# Count Aldric Varne\nThe lord of Morrowvale: courteous, cultured, patient, and very old.\n\n**Secret (DM only):** three hundred years ago his own family and the Order of the Sunward Bell bound him to the valley with seven seals. The mist is the binding. He has spent a century turning villagers against the seals. If the last seal breaks he is free to leave, and to hunt the whole world.",
    },
    {
      title: "Mayor Anselm Kroll",
      category: "other",
      visible: true,
      content:
        "A nervous man in a good coat. He sends the Count a 'tithe' of travellers to keep the village safe, and hates himself for it.",
    },
    {
      title: "Sister Margit",
      category: "other",
      visible: false,
      content:
        "The last sister of the Sunward Bell, now very old and half blind, hiding in the church cellar. She knows what the seals hold and believes the party were sent by the Bell.",
    },
    {
      title: "The Seven Seals",
      category: "history",
      visible: false,
      content:
        "Seven stone seals at seven shrines around the valley. Each was broken by a villager the Count charmed or bribed. The seventh, under the priory well, can only be broken by someone born outside the valley, which is why he needs the party.",
    },
  ],
  handouts: [
    {
      title: "The Count's invitation",
      handout_type: "letter",
      content:
        "To the travellers lately come to Morrowvale: welcome to my valley. I so rarely have guests. My carriage will call for you at sunset. Do come hungry. — Aldric, Count of Duskmoor",
    },
    {
      title: "Mayor Kroll's sealed letter",
      handout_type: "letter",
      content:
        "My lord, these are the ones you asked for. Born beyond the mist, all of them. I beg you, spare my daughter this year. — A. K.",
    },
    {
      title: "Words carved on the priory well",
      handout_type: "riddle",
      content:
        "'Seven locks for one door. Six turned by the valley's hand. The last by a stranger's. Pray the stranger is wiser than the valley.'",
    },
  ],
  factions: [
    {
      name: "The Mayor's Council",
      description:
        "Morrowvale's frightened leaders, who keep the peace by keeping the Count happy.",
      leader: "Mayor Anselm Kroll",
      standing: 0,
      emblem: "🕯️",
      visible: true,
      secret: "Kroll broke the fifth seal himself. He thought it would save his wife.",
    },
    {
      name: "The Count's Household",
      description: "The servants, coachmen and pale guests of Castle Duskmoor.",
      leader: "Count Aldric Varne",
      standing: -1,
      emblem: "🦇",
      visible: true,
      secret:
        "Three vampire spawn, a mute coachman and a maid named Liesl who wants to escape and will help the party.",
    },
    {
      name: "The Order of the Sunward Bell",
      description: "A holy order that once guarded the valley. Thought to be gone.",
      leader: "Sister Margit",
      standing: 2,
      emblem: "☀️",
      visible: false,
      secret:
        "Only Sister Margit is left. She has the priory's last relic: a bell whose ring keeps vampires out of a room for one hour.",
    },
  ],
  prep: [
    "Session 1: The mist on the road, arrival in Morrowvale, the Last Candle. Strange stares. The Count's invitation arrives.",
    "Session 2: The Mayor's bargain and the sealed letter. The graveyard at night (Gravedigger side job).",
    "Session 3-4: Dinner at Castle Duskmoor. The Count is charming. Explore the great hall; spot the coffin.",
    "Session 5-6: Find Sister Margit. Learn about the seals. Visit two broken shrines.",
    "Session 7-8: The Sunward Priory. Undead nuns, the old well, the last seal. The big choice.",
    "Session 9+: The Count's carriage. Final night at Castle Duskmoor.",
    "Keep the mist on the map edges. Leaving the valley loops travellers back to the village.",
  ],
  tables: [
    {
      name: "Things in the mist",
      entries: [
        "A carriage passes with no horses and no driver",
        "Church bells from a church that isn't there",
        "A wolf the size of a pony sits and watches, then leaves",
        "Your own footprints, coming toward you",
        "A child in white asks if you've seen her mother",
        "The mist parts to show the castle, every window lit",
      ],
    },
    {
      name: "Villagers of Morrowvale",
      entries: [
        "Greta the baker: kind, terrified, has garlic for sale",
        "Old Ivo the gravedigger: counts graves, talks to them",
        "Lenka the hunter: wants to kill the Count, can't",
        "Father Bertil: the priest, lost his faith, drinks",
        "Tomas, a boy who claims the Count is his friend",
        "Widow Ilse: sells charms that do nothing (or do they?)",
      ],
    },
  ],
  monsters: [
    {
      name: "Mist Wraith",
      size: "Medium",
      creature_type: "Undead",
      challenge_rating: "2",
      armor_class: 13,
      hit_points: 38,
      speed: 0,
      abilities: { str: 6, dex: 16, con: 14, int: 10, wis: 12, cha: 14 },
      traits:
        "Incorporeal. It can move through creatures and objects.\nOf the Mist. It has a flying speed of 40 ft and can hover, but can't leave the mist.",
      actions:
        "Chilling Grasp. Melee: +5 to hit, reach 5 ft. Hit: 12 (2d8 + 3) necrotic damage.\nLost Voice. A creature within 30 ft makes a DC 12 Wisdom save or moves 15 ft toward the mist edge.",
      notes: "Travellers who tried to leave the valley. They try to bring others with them.",
    },
    {
      name: "Sister of the Broken Seal",
      size: "Medium",
      creature_type: "Undead",
      challenge_rating: "3",
      armor_class: 14,
      hit_points: 52,
      speed: 30,
      abilities: { str: 14, dex: 12, con: 15, int: 10, wis: 14, cha: 12 },
      traits:
        "Holy Ground. She can't be turned while standing on the priory's grounds.\nSorrow. Creatures that start their turn within 10 ft take 3 (1d6) psychic damage.",
      actions:
        "Multiattack. Two Censer attacks.\nCenser. Melee: +4 to hit, reach 10 ft. Hit: 9 (2d6 + 2) bludgeoning damage plus 3 (1d6) fire damage.",
      notes:
        "Dead sisters of the Sunward Bell, still guarding the last seal from everyone, even friends.",
    },
  ],
  maps: DUSKMOOR_MAPS,
};

export const PREMADE_CAMPAIGNS: PremadeCampaign[] = [HOLLOWSHADE, HARVEST, DUSKMOOR];

export function premadeById(id: string): PremadeCampaign | undefined {
  return PREMADE_CAMPAIGNS.find((c) => c.id === id);
}
