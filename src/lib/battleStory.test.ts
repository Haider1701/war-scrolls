import { describe, expect, it } from "vitest";
import {
  blockingSegments,
  openCells,
  pointInPolygon,
  sightCells,
  visibilityPolygon,
} from "./battleSight";
import {
  describeRoute,
  elevationLabel,
  formatDistance,
  positionsAt,
  replayLabel,
  routeLength,
  snapshotChanges,
  toggleCondition,
  travelDays,
  type Move,
} from "./battleStory";
import { newTiles } from "./battleTiles";
import { newFog } from "./battleMap";

describe("line of sight", () => {
  it("an open room is fully seen", () => {
    const segs = blockingSegments(6, 4, []);
    const { cells } = sightCells([{ x: 0.5, y: 0.5, range: null }], 6, 4, segs);
    expect(cells.size).toBe(24);
  });

  it("a wall down the middle hides the far side, an open door lets sight through", () => {
    const door = { kind: "door", x: 3, y: 1, x2: 3, y2: 2, state: "closed" };
    const wallTop = { kind: "wall", x: 3, y: 0, x2: 3, y2: 1 };
    const wallBottom = { kind: "wall", x: 3, y: 2, x2: 3, y2: 4 };
    const closed = sightCells(
      [{ x: 1.5, y: 1.5, range: null }],
      6,
      4,
      blockingSegments(6, 4, [door, wallTop, wallBottom]),
    );
    expect(closed.cells.size).toBe(12);
    expect(closed.cells.has(1 * 6 + 4)).toBe(false);
    const open = sightCells(
      [{ x: 1.5, y: 1.5, range: null }],
      6,
      4,
      blockingSegments(6, 4, [{ ...door, state: "open" }, wallTop, wallBottom]),
    );
    expect(open.cells.has(1 * 6 + 4)).toBe(true);
    expect(open.cells.size).toBeGreaterThan(12);
    expect(open.cells.size).toBeLessThan(24);
  });

  it("locked and secret doors block, traps don't", () => {
    const segs = blockingSegments(4, 4, [
      { kind: "secret_door", x: 2, y: 0, x2: 2, y2: 4, state: "closed" },
      { kind: "trap", x: 1, y: 1 },
    ]);
    expect(segs.length).toBe(5);
    const { cells } = sightCells([{ x: 0.5, y: 0.5, range: null }], 4, 4, segs);
    expect(cells.size).toBe(8);
  });

  it("range limits sight in the dark, and lights in view extend it", () => {
    const segs = blockingSegments(10, 1, []);
    const near = sightCells([{ x: 0.5, y: 0.5, range: 2 }], 10, 1, segs);
    expect([...near.cells].sort((a, b) => a - b)).toEqual([0, 1, 2]);
    const lit = sightCells([{ x: 0.5, y: 0.5, range: 2 }], 10, 1, segs, {
      lights: [{ x: 8.5, y: 0.5, r: 1 }],
    });
    expect(lit.cells.has(8) && lit.cells.has(9) && lit.cells.has(7)).toBe(true);
    expect(lit.cells.has(5)).toBe(false);
  });

  it("wall squares of a built map block, and the walls you face are shown", () => {
    const tiles = newTiles(5, 3, 1);
    for (let y = 0; y < 3; y++) tiles[y * 5 + 2] = 2;
    const segs = blockingSegments(5, 3, [], tiles);
    const { cells } = sightCells([{ x: 0.5, y: 1.5, range: null }], 5, 3, segs, { tiles });
    expect(cells.has(1 * 5 + 2)).toBe(true);
    expect(cells.has(1 * 5 + 3)).toBe(false);
    expect(cells.size).toBe(9);
  });

  it("polygon helpers", () => {
    const poly = visibilityPolygon({ x: 1, y: 1 }, blockingSegments(2, 2, []));
    expect(poly.length).toBeGreaterThanOrEqual(4);
    expect(pointInPolygon({ x: 1.9, y: 0.1 }, poly)).toBe(true);
    expect(pointInPolygon({ x: 2.5, y: 1 }, poly)).toBe(false);
    const fog = newFog(4, 4);
    const r = openCells(fog, [0, 5, 5, 15]);
    expect(r.changed).toBe(3);
    expect(fog[0]).toBe(0);
    expect(openCells(r.fog, [0]).changed).toBe(0);
  });
});

describe("tokens and travel", () => {
  it("conditions stay known and at most 8", () => {
    let c: string[] = [];
    for (const id of [
      "prone",
      "poisoned",
      "blinded",
      "charmed",
      "deafened",
      "stunned",
      "hasted",
      "blessed",
      "raging",
    ])
      c = toggleCondition(c, id);
    expect(c.length).toBe(8);
    expect(c).not.toContain("raging");
    expect(toggleCondition(c, "prone")).not.toContain("prone");
    expect(toggleCondition([], "sleepy")).toEqual([]);
    expect(elevationLabel(30)).toBe("30 ft up");
    expect(elevationLabel(-10)).toBe("10 ft down");
    expect(elevationLabel(0)).toBe("");
  });

  it("measures a route and counts travel days", () => {
    const miles = routeLength(
      [
        { x: 0, y: 0 },
        { x: 3, y: 4 },
        { x: 3, y: 8 },
      ],
      6,
    );
    expect(miles).toBe(54);
    expect(travelDays(54, 24)).toBe(2.5);
    expect(travelDays(12, 24)).toBe(0.5);
    expect(travelDays(0, 24)).toBe(0);
    expect(formatDistance(54, "mi")).toBe("54 miles");
    expect(formatDistance(1, "mi")).toBe("1 mile");
    expect(formatDistance(2.25, "mi")).toBe("2.3 miles");
    expect(formatDistance(32.4, "ft")).toBe("32 ft");
    expect(describeRoute(54)).toBe("54 miles: 2.5 days at normal pace (fast 2 days, slow 3 days)");
  });
});

describe("replay and saved moments", () => {
  const tokens = [
    { id: "a", x: 5, y: 5 },
    { id: "b", x: 1, y: 1 },
  ];
  const moves: Move[] = [
    { id: 1, token_id: "a", x0: 1, y0: 1, x1: 3, y1: 3, round: 1, at: "" },
    { id: 2, token_id: "b", x0: 0, y0: 0, x1: 1, y1: 1, round: 1, at: "" },
    { id: 3, token_id: "a", x0: 3, y0: 3, x1: 5, y1: 5, round: 2, at: "" },
    { id: 4, token_id: "gone", x0: 0, y0: 0, x1: 9, y1: 9, round: 2, at: "" },
  ];

  it("works back from now", () => {
    expect(positionsAt(tokens, moves, 4)).toEqual(tokens);
    expect(positionsAt(tokens, moves, 2)).toEqual([
      { id: "a", x: 3, y: 3 },
      { id: "b", x: 1, y: 1 },
    ]);
    expect(positionsAt(tokens, moves, 0)).toEqual([
      { id: "a", x: 1, y: 1 },
      { id: "b", x: 0, y: 0 },
    ]);
    expect(positionsAt(tokens, moves, 4)[1]).toBe(tokens[1]);
    expect(replayLabel(moves, 3)).toBe("Round 2, move 3 of 4");
    expect(replayLabel(moves, 0)).toBe("Before the first move");
    expect(replayLabel([], 0)).toBe("No moves yet");
  });

  it("restores only what changed and still exists", () => {
    const ch = snapshotChanges(
      {
        tokens: [
          { id: "a", x: 1, y: 1, hidden: false },
          { id: "b", x: 1, y: 1, hidden: false },
          { id: "gone", x: 1, y: 1, hidden: false },
        ],
        features: [{ id: "d", state: "closed", revealed: false }],
      },
      {
        tokens: [
          { id: "a", x: 5, y: 5 },
          { id: "b", x: 1, y: 1, hidden: false },
        ],
        features: [{ id: "d", state: "open", revealed: false }],
      },
    );
    expect(ch.tokens.map((t) => t.id)).toEqual(["a"]);
    expect(ch.features).toEqual([{ id: "d", state: "closed", revealed: false }]);
  });
});
