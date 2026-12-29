import { describe, expect, it } from "vitest";
import { canStep, edited, fileRenamed, moved, NO_PLACES, step, type Place } from "./places";

const at = (file: string, line: number, column = 0): Place => ({ file, line, column });
const visit = (...list: Place[]) => list.reduce((places, p) => moved(places, p), NO_PLACES);
const shown = (places: { list: Place[]; at: number }) => places.list[places.at];

describe("places", () => {
  it("keeps far moves and other files, not small moves", () => {
    const places = visit(at("a.v", 1), at("a.v", 5), at("a.v", 40), at("b.v", 1));
    expect(places.list).toEqual([at("a.v", 5), at("a.v", 40), at("b.v", 1)]);
    expect(shown(places)).toEqual(at("b.v", 1));
  });
  it("keeps a jump, however near", () => {
    const places = moved(visit(at("a.v", 5)), at("a.v", 3), true);
    expect(places.list).toHaveLength(2);
    // Where the cursor is already isn't a new place.
    expect(moved(places, at("a.v", 3), true)).toBe(places);
  });
  it("goes back and forward, and forgets what's ahead after a new place", () => {
    let places = visit(at("a.v", 1), at("a.v", 40), at("b.v", 1));
    expect(canStep(places, 1)).toBe(false);
    expect(step(places, 1)).toBe(places);
    places = step(step(places, -1), -1);
    expect(shown(places)).toEqual(at("a.v", 1));
    expect(canStep(places, -1)).toBe(false);
    places = step(places, 1);
    expect(shown(places)).toEqual(at("a.v", 40));
    // A small move there keeps what's ahead.
    expect(canStep(moved(places, at("a.v", 41)), 1)).toBe(true);
    expect(canStep(moved(places, at("c.v", 1)), 1)).toBe(false);
  });
  it("counts a search's matches as one place", () => {
    const match = (line: number) => ({ ...at("a.v", line), match: true });
    const places = visit(at("a.v", 1), match(40), match(90), { ...match(7), file: "b.v" });
    expect(places.list).toHaveLength(2);
    expect(shown(step(places, -1))).toEqual(at("a.v", 1));
  });
  it("follows renamed and deleted files", () => {
    const places = visit(at("a.v", 1), at("b.v", 1), at("a.v", 1));
    expect(fileRenamed(places, "b.v", "c.v").list[1].file).toBe("c.v");
    const deleted = fileRenamed(places, "b.v", null);
    expect(deleted).toEqual({ list: [at("a.v", 1)], at: 0 });
    expect(fileRenamed(deleted, "a.v", null)).toEqual(NO_PLACES);
  });
  it("follows edits above a place", () => {
    const places = visit(at("a.v", 1), at("a.v", 40), at("b.v", 40));
    const after = edited(places, "a.v", (line) => (line > 10 ? line + 3 : line));
    expect(after.list.map((p) => p.line)).toEqual([1, 43, 40]);
    expect(edited(places, "a.v", (line) => line)).toBe(places);
  });
  it("keeps a limited number", () => {
    const places = visit(...Array.from({ length: 80 }, (_, i) => at("a.v", 1 + i * 20)));
    expect(places.list).toHaveLength(50);
    expect(shown(places).line).toBe(1581);
  });
});
