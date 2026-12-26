import { SEM2_PAPERS } from "./notes-sem2";
import { formatOf, formats } from "./notes-formats";
import { readings } from "./notes-sem2-readings";

test("Semester 2 link inventory retains all external formats", () => {
  const resources = SEM2_PAPERS.flatMap(p => p.resources);
  expect(resources).toHaveLength(198);
  expect(formats.map(k => resources.filter(r => formatOf(r) === k).length))
    .toEqual([87, 24, 75, 12]);
  expect(resources.filter(r => !r.units.length)).toHaveLength(6);
  for (const p of SEM2_PAPERS) {
    for (const r of p.resources) {
      expect(r.units.every(n => p.units.some(u => u.number === n))).toBe(true);
    }
  }
});

test("reading lists resolve to existing Semester 2 papers", () => {
  expect(Object.keys(readings)).toHaveLength(64);
  expect(Object.keys(readings).every(code => SEM2_PAPERS.some(p => p.code === code))).toBe(true);
});
