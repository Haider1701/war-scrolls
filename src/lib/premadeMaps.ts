/**
 * The battle maps that come with the premade campaigns, laid out in code with
 * MapPlan. Each map is made fresh in the DM's campaign when they start it, so
 * they can open it in the Map Builder and change anything.
 *
 * No monsters are painted on: they'd show in the players' picture. The DM
 * adds monster tokens on the Battle Map when the fight starts.
 */
import { G, MapPlan } from "./mapPlan";

export type PremadeMap = {
  name: string;
  /** What the DM reads in the campaign notes about this map. */
  note: string;
  build: () => MapPlan;
};

const TREES = ["pine", "pine", "tree", "oak", "birch"];
const DARK_TREES = ["pine", "spooky_tree", "dead_tree", "pine"];

/** Woods along the edges of an outdoor map. */
function woodsEdge(m: MapPlan, depth: number, kinds: string[], avoid: number[] = []) {
  const { cols, rows } = m;
  m.speckle(0, 0, cols, depth, G.forest, 0.7);
  m.speckle(0, rows - depth, cols, depth, G.forest, 0.7);
  m.speckle(0, 0, depth, rows, G.forest, 0.7);
  m.speckle(cols - depth, 0, depth, rows, G.forest, 0.7);
  m.scatter(kinds, 0, 0, cols, depth, Math.round(cols / 2.2), avoid);
  m.scatter(kinds, 0, rows - depth, cols, depth, Math.round(cols / 2.2), avoid);
  m.scatter(kinds, 0, depth, depth, rows - depth * 2, Math.round(rows / 2.5), avoid);
  m.scatter(kinds, cols - depth, depth, depth, rows - depth * 2, Math.round(rows / 2.5), avoid);
}

// ---------------------------------------------------------------- Hollowshade

export const HOLLOWSHADE_MAPS: PremadeMap[] = [
  {
    name: "Hollowshade village",
    note: "The village square, the Black Pine inn, the chapel and its graves, the mill by the river. The tracks of the missing end at the north treeline.",
    build: () => {
      const m = new MapPlan(40, 30, G.grass, 11);
      m.speckle(0, 0, 40, 30, G.tallgrass, 0.08, G.grass);
      // River down the east side with a bridge.
      m.path(
        [
          [33, 0],
          [31, 9],
          [34, 18],
          [32, 30],
        ],
        4,
        G.water,
        1.2,
      );
      m.path(
        [
          [33, 0],
          [31, 9],
          [34, 18],
          [32, 30],
        ],
        1.6,
        G.deep,
        0.6,
      );
      m.path(
        [
          [0, 16],
          [12, 15],
          [20, 15],
          [36, 15],
          [40, 14],
        ],
        2.2,
        G.road,
        0.8,
      );
      m.path(
        [
          [20, 15],
          [19, 6],
          [18, 0],
        ],
        2,
        G.road,
        0.6,
      );
      m.rect(29, 14, 7, 3, G.bridge);
      m.blob(19, 15, 5.2, 4.2, G.cobble, 0.15);
      woodsEdge(m, 3, TREES, [G.water, G.deep, G.road, G.bridge]);
      // The square.
      m.put("well", 19, 15, { label: "Old well" });
      m.put("lamp_post", 15, 13);
      m.put("lamp_post", 23, 13);
      m.put("lamp_post", 15, 18);
      m.put("market_stall", 16, 11);
      m.put("cart", 23, 16);
      // Buildings.
      m.put("inn", 23, 8, { label: "The Black Pine" });
      m.put("chapel", 9, 3, { label: "Chapel of the Quiet Lamp" });
      m.put("graveyard", 4, 5);
      m.put("graveyard", 4, 8);
      m.put("iron_fence", 3, 4, { rot: 0 });
      m.put("timber_house", 11, 17);
      m.put("cottage", 11, 21);
      m.put("stone_house", 16, 20, { label: "Elder's house" });
      m.put("timber_house", 22, 20);
      m.put("cottage", 26, 18);
      m.put("wood_shack", 6, 19);
      m.put("stone_house", 5, 13);
      m.put("windmill", 27, 22, { label: "Mill" });
      m.put("stable", 25, 4);
      m.put("blacksmith", 10, 10);
      m.put("log_pile", 13, 11);
      m.put("barrel", 22, 12);
      m.put("crates_stack", 27, 12);
      m.put("pumpkin_patch", 4, 23);
      m.put("haystack", 7, 25);
      // The treeline where the tracks stop.
      m.put("blood", 19, 3);
      m.put("bones", 21, 2);
      m.put("spooky_tree", 16, 1);
      m.put("spooky_tree", 22, 0);
      m.scatter(["grass_tufts", "flowers", "bush", "rock"], 3, 3, 26, 24, 22, [
        G.road,
        G.cobble,
        G.water,
        G.deep,
        G.bridge,
      ]);
      return m;
    },
  },
  {
    name: "Silverdeep mine",
    note: "The old silver mine above the village. Tunnels, a flooded gallery, the shaft, and at the far end the Hush's chamber with the ritual circle.",
    build: () => {
      const m = new MapPlan(36, 28, G.wall, 23);
      // Outside: hillside at the bottom edge.
      m.rect(0, 24, 36, 4, G.gravel);
      m.speckle(0, 25, 36, 3, G.tallgrass, 0.2);
      // Tunnels.
      m.path(
        [
          [17, 27],
          [17, 21],
          [12, 17],
          [8, 11],
          [9, 5],
        ],
        3,
        G.cave,
        0.8,
      );
      m.path(
        [
          [12, 17],
          [20, 15],
          [27, 12],
          [29, 5],
        ],
        3,
        G.cave,
        0.8,
      );
      m.path(
        [
          [20, 15],
          [25, 20],
          [30, 21],
        ],
        2.4,
        G.cave,
        0.6,
      );
      // Chambers.
      m.blob(9, 6, 5, 4, G.cave, 0.3);
      m.blob(29, 6, 5.5, 4.5, G.cave, 0.3);
      m.blob(30, 21, 4, 3, G.cave, 0.3);
      m.blob(15, 18, 3.5, 3, G.cave, 0.3);
      // Flooded gallery and the shaft.
      m.blob(8, 7, 2.6, 2, G.shallow, 0.3);
      m.blob(7.5, 7, 1.4, 1, G.water, 0.2);
      m.rect(31, 20, 2, 2, G.pit);
      m.speckle(0, 0, 36, 24, G.rubble, 0.08, G.cave);
      // Entrance.
      m.put("wooden_gate", 16, 23, { label: "Silverdeep" });
      m.put("wall_torch", 15, 21);
      m.put("wall_torch", 19, 21);
      m.put("cart", 13, 16);
      m.put("crates_stack", 16, 17);
      m.put("log_pile", 19, 14);
      m.put("barrel", 22, 14);
      m.put("crystal", 26, 11);
      m.put("crystal", 6, 9);
      m.put("crystal", 11, 4);
      m.put("ladder", 33, 20, { label: "Shaft" });
      m.put("rubble", 24, 18);
      m.put("bones", 28, 21);
      m.put("web", 27, 19);
      m.put("bedroll", 10, 13);
      m.put("campfire", 12, 13);
      // The Hush's chamber.
      m.put("magic_circle", 28, 5, { w: 3, h: 3 });
      m.put("candles", 27, 4);
      m.put("candles", 31, 4);
      m.put("candles", 27, 8);
      m.put("candles", 31, 8);
      m.put("obelisk", 29, 2);
      m.put("bones", 33, 7);
      m.put("treasure", 25, 3);
      return m;
    },
  },
  {
    name: "Chapel crypt",
    note: "Above: the chapel nave with its pews and altar. Below (south rooms): the founders' crypt. The Ledger of Names is hidden in the sealed tomb.",
    build: () => {
      const m = new MapPlan(30, 24, G.grass, 37);
      // Chapel nave.
      m.room(2, 1, 26, 10, G.tiles, [
        [15, 10],
        [14, 10],
        [2, 5],
      ]);
      m.rect(13, 2, 4, 8, G.carpet);
      for (let r = 0; r < 3; r++) {
        m.put("table", 5, 3 + r * 2, { w: 6, h: 1, label: undefined });
        m.put("table", 19, 3 + r * 2, { w: 6, h: 1 });
      }
      m.put("altar", 13, 1, { w: 4, h: 1 });
      m.put("candles", 12, 2);
      m.put("candles", 17, 2);
      m.put("statue", 3, 2);
      m.put("statue", 26, 2);
      m.put("stairs_down", 25, 8, { label: "To the crypt" });
      // Crypt.
      m.room(2, 11, 26, 12, G.stone, [
        [15, 11],
        [14, 11],
      ]);
      m.room(2, 11, 9, 12, G.stone, [[10, 16]]);
      m.room(19, 11, 9, 12, G.stone, [[19, 16]]);
      m.speckle(3, 12, 24, 10, G.rubble, 0.06, G.stone);
      for (let i = 0; i < 3; i++) {
        m.put("sarcophagus", 4, 13 + i * 3, { rot: 90 });
        m.put("sarcophagus", 21, 13 + i * 3, { rot: 90 });
      }
      m.put("coffin_open", 25, 18, { label: "Sealed tomb" });
      m.put("wall_torch", 12, 13);
      m.put("wall_torch", 17, 13);
      m.put("pressure_plate", 14, 16);
      m.put("web", 8, 20);
      m.put("bones", 13, 20);
      m.put("pillar", 12, 18);
      m.put("pillar", 17, 18);
      m.put("treasure", 6, 20);
      return m;
    },
  },
];

// ---------------------------------------------------------------- Crooked Moon Harvest

export const HARVEST_MAPS: PremadeMap[] = [
  {
    name: "Wickham Glen harvest fair",
    note: "The fair on the green: tents, stalls, the bonfire and the judging stand. The Reeve's barn is to the east and the cornfield starts at the south edge.",
    build: () => {
      const m = new MapPlan(40, 30, G.grass, 53);
      m.speckle(0, 0, 40, 30, G.tallgrass, 0.1, G.grass);
      m.path(
        [
          [0, 12],
          [14, 13],
          [26, 12],
          [40, 13],
        ],
        2.2,
        G.road,
        0.8,
      );
      m.path(
        [
          [20, 12],
          [20, 30],
        ],
        2,
        G.road,
        0.5,
      );
      m.rect(0, 23, 40, 7, G.farm);
      m.blob(14, 18, 6, 4, G.dirt, 0.4);
      woodsEdge(m, 2, ["autumn_tree", "oak", "tree", "autumn_tree"], [G.road, G.farm]);
      // Fair.
      m.put("pavilion", 6, 15, { label: "Judging stand" });
      m.put("pavilion", 22, 4);
      m.put("market_stall", 11, 15);
      m.put("market_stall", 11, 20);
      m.put("market_stall", 16, 21);
      m.put("market_stall", 23, 15);
      m.put("campfire", 14, 17, { w: 2, h: 2, label: "Bonfire" });
      m.put("banner", 9, 13);
      m.put("banner", 19, 14);
      m.put("banner", 25, 10);
      m.put("log_pile", 17, 16);
      m.put("haystack", 4, 19);
      m.put("haystack", 26, 16);
      m.put("pumpkin_patch", 8, 19);
      m.put("cart", 22, 17);
      m.put("covered_wagon", 3, 7);
      // Village.
      m.put("cottage", 8, 4);
      m.put("cottage", 12, 6);
      m.put("timber_house", 15, 3, { label: "Reeve's house" });
      m.put("barn", 31, 5, { label: "Reeve's barn" });
      m.put("stone_well", 28, 14);
      m.put("trough", 31, 10);
      m.put("windmill", 34, 15);
      m.put("shrine", 26, 20);
      // Fields at the south edge.
      for (let x = 0; x < 40; x += 3) if (x < 18 || x > 21) m.put("corn_field", x, 24);
      m.put("scarecrow", 10, 27);
      m.put("scarecrow", 29, 27);
      m.scatter(["grass_tufts", "flowers", "bush"], 2, 2, 36, 20, 16, [G.road, G.farm, G.dirt]);
      return m;
    },
  },
  {
    name: "The walking field",
    note: "A cornfield maze. The scarecrows are not where they were yesterday. At the centre, a ring of old stones and the place where the Straw King is crowned.",
    build: () => {
      const m = new MapPlan(36, 36, G.farm, 61);
      // Paths (a simple maze of lanes).
      const lanes: [number, number][][] = [
        [
          [18, 36],
          [18, 28],
          [10, 28],
          [10, 20],
          [16, 20],
        ],
        [
          [18, 28],
          [27, 28],
          [27, 18],
          [20, 18],
        ],
        [
          [10, 20],
          [5, 20],
          [5, 8],
          [14, 8],
          [14, 13],
        ],
        [
          [27, 18],
          [31, 18],
          [31, 6],
          [20, 6],
          [20, 12],
        ],
        [
          [5, 8],
          [5, 2],
          [24, 2],
        ],
        [
          [31, 28],
          [31, 33],
          [4, 33],
          [4, 26],
        ],
      ];
      for (const l of lanes) m.path(l, 2, G.dirt, 0.3);
      m.blob(18, 15, 4.2, 4.2, G.grass, 0.25);
      m.blob(18, 15, 2, 2, G.dirt, 0.3);
      // Corn on everything that isn't a lane.
      for (let y = 0; y < 36; y += 3)
        for (let x = 0; x < 36; x += 3) {
          let clear = true;
          for (let j = y; j < y + 3; j++)
            for (let i = x; i < x + 3; i++) if (m.get(i, j) !== G.farm) clear = false;
          if (clear) m.put("corn_field", x, y);
        }
      m.put("obelisk", 16, 12);
      m.put("obelisk", 20, 12);
      m.put("obelisk", 15, 16);
      m.put("obelisk", 21, 16);
      m.put("mushroom_ring", 17, 14);
      m.put("blood", 18, 17);
      for (const [x, y] of [
        [10, 20],
        [27, 28],
        [5, 8],
        [31, 6],
        [14, 13],
        [27, 18],
      ] as [number, number][])
        m.put("scarecrow", x, y);
      return m;
    },
  },
  {
    name: "The wicker barn",
    note: "The Reeve's great barn, where the Straw King waits on the last night of the fair. Hay loft (ladder), the ritual circle, and the mud yard outside.",
    build: () => {
      const m = new MapPlan(30, 22, G.mud, 71);
      m.speckle(0, 0, 30, 22, G.grass, 0.25, G.mud);
      m.room(3, 3, 24, 16, G.wood, [
        [3, 10],
        [3, 11],
        [26, 10],
        [26, 11],
      ]);
      m.rect(11, 7, 8, 8, G.dirt);
      m.put("magic_circle", 13, 9, { w: 4, h: 4 });
      for (const [x, y] of [
        [12, 8],
        [17, 8],
        [12, 13],
        [17, 13],
      ] as [number, number][])
        m.put("candles", x, y);
      m.put("throne", 14, 4, { label: "The Straw Throne" });
      m.put("haystack", 4, 4);
      m.put("haystack", 4, 14);
      m.put("haystack", 23, 4);
      m.put("sacks", 22, 15);
      m.put("crates_stack", 23, 13);
      m.put("sacks", 6, 9);
      m.put("cart", 8, 15);
      m.put("ladder", 24, 8, { label: "Loft" });
      m.put("log_pile", 7, 5);
      m.put("barrel", 20, 5);
      m.put("barrel", 21, 5);
      m.put("scarecrow", 9, 11);
      m.put("scarecrow", 20, 11);
      m.put("pumpkin_patch", 0, 0);
      m.put("pumpkin_patch", 27, 19, { w: 2, h: 2 });
      m.put("trough", 0, 18);
      return m;
    },
  },
];

// ---------------------------------------------------------------- Mists of Duskmoor

export const DUSKMOOR_MAPS: PremadeMap[] = [
  {
    name: "Morrowvale in the mist",
    note: "The village square under grey mist: the Mayor's hall, the church and its graveyard, the shuttered inn. The road out ends in the mist at the west edge.",
    build: () => {
      const m = new MapPlan(38, 28, G.grass, 83);
      m.speckle(0, 0, 38, 28, G.mud, 0.15, G.grass);
      m.blob(19, 14, 8, 6, G.cobble, 0.15);
      m.path(
        [
          [0, 14],
          [11, 14],
        ],
        2.4,
        G.cobble,
        0.5,
      );
      m.path(
        [
          [27, 14],
          [38, 13],
        ],
        2,
        G.road,
        0.6,
      );
      m.path(
        [
          [19, 20],
          [19, 28],
        ],
        2,
        G.road,
        0.5,
      );
      woodsEdge(m, 2, DARK_TREES, [G.cobble, G.road]);
      m.put("fountain", 18, 13, { label: "Dry fountain" });
      m.put("lamp_post", 14, 10);
      m.put("lamp_post", 24, 10);
      m.put("lamp_post", 14, 18);
      m.put("lamp_post", 24, 18);
      m.put("stocks", 22, 16);
      m.put("manor", 12, 2, { label: "Mayor's hall" });
      m.put("chapel", 29, 3, { label: "Church of the Dawn" });
      m.put("graveyard", 26, 9);
      m.put("graveyard", 30, 10);
      m.put("mausoleum", 33, 10);
      m.put("iron_fence", 26, 8);
      m.put("iron_fence", 30, 8);
      m.put("inn", 4, 17, { label: "The Last Candle" });
      m.put("stone_house", 10, 21);
      m.put("stone_house", 14, 23);
      m.put("timber_house", 23, 21);
      m.put("ruined_house", 28, 19);
      m.put("stone_house", 4, 4);
      m.put("shrine", 9, 12);
      m.put("cart", 25, 14);
      m.scatter(["dead_tree", "grass_tufts", "rock", "bush"], 2, 2, 34, 24, 14, [G.cobble, G.road]);
      return m;
    },
  },
  {
    name: "Castle Duskmoor great hall",
    note: "The Count's hall: the long table, the throne on the dais, his empty coffin behind a curtain, and the stair down to the seals.",
    build: () => {
      const m = new MapPlan(34, 26, G.rock, 97);
      m.room(2, 2, 30, 22, G.marble, [
        [16, 23],
        [17, 23],
      ]);
      m.room(24, 2, 8, 8, G.stone, [[24, 6]]);
      m.path(
        [
          [16.5, 22],
          [16.5, 6],
        ],
        2,
        G.carpet,
        0,
      );
      m.rect(13, 3, 8, 3, G.carpet);
      m.put("throne", 16, 3, { label: "The Count's seat" });
      m.put("rug", 14, 9, { w: 3, h: 2 });
      m.put("table", 6, 8, { w: 2, h: 8, rot: 0 });
      for (let y = 8; y < 16; y += 2) {
        m.put("chair", 5, y);
        m.put("chair", 8, y);
      }
      for (const y of [7, 12, 17]) {
        m.put("pillar", 11, y, { w: 2, h: 2 });
        m.put("pillar", 21, y, { w: 2, h: 2 });
      }
      m.put("fireplace", 2, 18, { rot: 90 });
      m.put("bookshelf", 22, 20, { w: 3, h: 1 });
      m.put("statue", 11, 21);
      m.put("statue", 22, 21);
      m.put("banner", 13, 3);
      m.put("banner", 20, 3);
      m.put("candles", 15, 7);
      m.put("candles", 18, 7);
      m.put("coffin_open", 28, 4, { label: "Coffin" });
      m.put("candles", 26, 4);
      m.put("stairs_down", 29, 7, { label: "To the seals" });
      m.put("portcullis", 16, 23);
      m.put("weapon_rack", 4, 3);
      m.put("treasure", 25, 8);
      return m;
    },
  },
  {
    name: "Sunward Priory",
    note: "The ruined priory on the hill: broken cloister, the bell tower, the nuns' graves and the last unbroken seal under the old well.",
    build: () => {
      const m = new MapPlan(36, 28, G.grass, 109);
      m.speckle(0, 0, 36, 28, G.tallgrass, 0.18, G.grass);
      m.path(
        [
          [0, 20],
          [10, 18],
          [18, 16],
        ],
        2,
        G.gravel,
        0.8,
      );
      m.rect(10, 5, 18, 14, G.stone);
      m.speckle(10, 5, 18, 14, G.rubble, 0.2, G.stone);
      m.speckle(10, 5, 18, 14, G.grass, 0.12, G.stone);
      m.put("broken_wall", 10, 4);
      m.put("stone_wall_long", 15, 4);
      m.put("broken_wall", 21, 4);
      m.put("broken_wall", 10, 18);
      m.put("stone_wall_long", 22, 18);
      m.put("wall_corner", 26, 4);
      m.put("archway", 16, 18, { label: "Cloister gate" });
      m.put("square_tower", 27, 8, { label: "Bell tower" });
      m.put("ruined_house", 11, 6);
      m.put("altar", 18, 6, { w: 3, h: 1 });
      m.put("stone_well", 18, 11, { label: "The old well" });
      m.put("rubble", 23, 13);
      m.put("pillar", 14, 11);
      m.put("pillar", 14, 14);
      m.put("pillar", 23, 10);
      m.put("graveyard", 3, 4);
      m.put("graveyard", 3, 7);
      m.put("graveyard", 6, 10);
      m.put("obelisk", 31, 20);
      m.put("shrine", 30, 23);
      woodsEdge(m, 2, DARK_TREES, [G.gravel, G.stone]);
      m.scatter(["mossy_boulder", "thorn_bush", "grass_patch", "fern"], 2, 2, 32, 24, 12, [
        G.stone,
        G.gravel,
      ]);
      return m;
    },
  },
];
