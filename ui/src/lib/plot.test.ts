import { describe, expect, it } from "vitest";
import { curves, headerNames, KEPT_POINTS, parsePoint, PlotPoints, scaleMarks } from "./plot";

describe("parsePoint", () => {
  const read = (line: string) => {
    const p = parsePoint(line);
    return p && Object.fromEntries(p.names.map((n, i) => [n, p.values[i]]));
  };
  it("reads named numbers", () => {
    expect(read("target:150 speed:149 drive:179")).toEqual({ target: 150, speed: 149, drive: 179 });
    expect(read("temp: 25.5C, humidity = 40 %")).toEqual({ temp: 25.5, humidity: 40 });
    expect(read("x:-3\ty:+.5\tz:1e3")).toEqual({ x: -3, y: 0.5, z: 1000 });
    expect(read("level:007")).toEqual({ level: 7 });
    expect(read("acc.x:1 acc[2]:3")).toEqual({ "acc.x": 1, "acc[2]": 3 });
    expect(read("a:1 a:2")).toEqual({ a: 1 });
  });
  it("takes any name without spaces", () => {
    expect(read("3V3:3.1,x/y:3")).toEqual({ "3V3": 3.1, "x/y": 3 });
    expect(read("temp°:20 v$:2 温度:21")).toEqual({ "temp°": 20, v$: 2, 温度: 21 });
    expect(read("[INFO] speed:7")).toEqual({ speed: 7 });
  });
  it("reads plain numbers, named by their place", () => {
    expect(read("512")).toEqual({ 1: 512 });
    expect(read(" 512 130 ")).toEqual({ 1: 512, 2: 130 });
    expect(read("1,2;-3.5\t4")).toEqual({ 1: 1, 2: 2, 3: -3.5, 4: 4 });
  });
  it("skips other lines", () => {
    for (const line of ["", "  ", "Hello from your FPGA board", "Ready in 5 seconds", "at 12:30:05", "12:30", "see http://a.b:80/x", "time: 12:30", "0x1F", "-", "1.2.3"]) {
      expect(read(line), line).toBeNull();
    }
    expect(read("1e999")).toBeNull();
  });
});

describe("PlotPoints", () => {
  const values = (p: PlotPoints) => p.points.map((x) => x.values[0]);
  it("makes a point of each whole line, however it arrives", () => {
    const p = new PlotPoints();
    p.add("\r\n1");
    p.add("2\r");
    p.add("\n13\n14\r15");
    expect(values(p)).toEqual([12, 13, 14]);
    p.add("\n");
    expect(values(p)).toEqual([12, 13, 14, 15]);
  });
  it("skips the first line after the port opens: it may be cut off", () => {
    const p = new PlotPoints();
    p.add("50\n150\n1");
    p.restart();
    p.add("51\n152\n");
    expect(values(p)).toEqual([150, 152]);
  });
  it("skips text among the numbers", () => {
    const p = new PlotPoints();
    p.add("\nHello\n1\n\n2\n");
    expect(values(p)).toEqual([1, 2]);
  });
  const names = (p: PlotPoints) => p.points.map((x) => x.names.join("|"));
  it("names the numbers after a header line", () => {
    const p = new PlotPoints();
    p.add("\ntarget,value\n\n1,2\n3,4\n5\nin,out\n6,7\n");
    expect(names(p)).toEqual(["target|value", "target|value", "1", "in|out"]);
    p.clear();
    p.add("8,9\n");
    expect(names(p)).toEqual(["in|out"]);
    p.restart();
    p.add("\n8,9\n");
    expect(names(p)).toEqual(["in|out", "1|2"]);
  });
  it("a header sent again later names the numbers before it too", () => {
    const p = new PlotPoints();
    p.add("\n5\n1 2\n3 4\ntarget value\n5 6\n");
    expect(names(p)).toEqual(["1", "target|value", "target|value", "target|value"]);
  });
  // The serial-plot example: its names before every 10th line of numbers.
  it("names repeated among the numbers leave no gap and aren't points", () => {
    const p = new PlotPoints();
    // The port opens in the middle of a line, and of a group of 10.
    let text = "0,143\r\n";
    for (let n = 4; n < 40; n++) text += `${n % 10 === 0 ? "target,value\r\n" : ""}200,${n}\r\n`;
    p.add(text);
    const found = curves(p.points);
    expect(found.map((c) => c.name)).toEqual(["target", "value"]);
    expect(found[0].values).toEqual(new Array(36).fill(200));
    expect(found[1].values).toEqual(Array.from({ length: 36 }, (_, i) => i + 4));
  });

  it("other text isn't a header", () => {
    const p = new PlotPoints();
    p.add("\nHello from your board\n1 2\na b\nReady to go\n3 4\na b\nx:1\n5 6\n");
    expect(names(p)).toEqual(["1|2", "1|2", "x", "1|2"]);
  });
  it("keeps the latest points", () => {
    const p = new PlotPoints();
    p.add("\n" + Array.from({ length: 3 * KEPT_POINTS }, (_, i) => `${i}\n`).join(""));
    expect(p.points.length).toBeLessThanOrEqual(KEPT_POINTS * 1.2);
    expect(p.points.at(-1)!.values).toEqual([3 * KEPT_POINTS - 1]);
    p.clear();
    expect(p.points).toEqual([]);
  });
});

it("headerNames: as many different names as numbers", () => {
  expect(headerNames("target value", 2)).toEqual(["target", "value"]);
  expect(headerNames("room temp, humidity %", 2)).toEqual(["room temp", "humidity %"]);
  expect(headerNames("a, b c", 3)).toEqual(["a", "b", "c"]);
  for (const line of ["a b c", "a", "a a", "a 1", "a,"]) expect(headerNames(line, 2), line).toBeNull();
});

it("curves: one per name, with holes where a line has no value", () => {
  const points = ["a:1", "a:2 b:5", "b:6"].map((l) => parsePoint(l)!);
  expect(curves(points)).toEqual([
    { name: "a", values: [1, 2, undefined] },
    { name: "b", values: [undefined, 5, 6] },
  ]);
  expect(curves(points, 1).map((c) => c.name)).toEqual(["a"]);
});

it("scaleMarks: round numbers around the values", () => {
  expect(scaleMarks(14, 246)).toEqual([0, 50, 100, 150, 200, 250]);
  expect(scaleMarks(0, 1)).toEqual([0, 0.2, 0.4, 0.6, 0.8, 1]);
  expect(scaleMarks(-30, 30)).toEqual([-40, -20, 0, 20, 40]);
  expect(scaleMarks(5, 5)).toEqual([2, 3, 4, 5, 6, 7, 8]);
  expect(scaleMarks(0, 0)).toEqual([-1, -0.5, 0, 0.5, 1]);
});
