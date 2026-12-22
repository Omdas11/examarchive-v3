/** @jest-environment node */
import { readFileSync } from "node:fs";
import { directoryQuery, directoryUser, type Params } from "./directory";

test("pages the whole directory, redacts email, and counts distinct study days in India", () => {
  const { DatabaseSync } = process.getBuiltinModule("node:sqlite");
  const db = new DatabaseSync(":memory:");
  try {
    for (const migration of ["0001_init", "0003_activity", "0009_user_course_prefs", "0018_user_semester"]) {
      db.exec(readFileSync(`migrations/${migration}.sql`, "utf8"));
    }
    const now = Date.parse("2026-12-22T00:01:00+05:30");
    const insert = db.prepare("INSERT INTO users (id,name,email,created_at) VALUES (?,?,?,?)");
    for (let n = 0; n < 101; n++) insert.run(String(n), "Example " + n, n + "@example.invalid", now - n);
    const log = db.prepare("INSERT INTO visit_logs (id,user_id,path,created_at) VALUES (?,?,?,?)");
    log.run("a","0","/paper/one",now - 120000);
    log.run("b","0","/paper/one?query",now);
    log.run("c","0","/syllabus/paper/physics/PHYDSC401T",now);
    log.run("d","1","/login",now);
    log.run("e","2","/notes/old",now - 31 * 86400000);
    function query(params: Params, founder = false) {
      const { sql, binds } = directoryQuery(params, founder, now);
      return db.prepare(sql).all(Object.fromEntries(binds.map((v,i) => ["?" + (i+1),v])));
    }
    const rows = query({});
    expect(rows).toHaveLength(25);
    expect(rows[0]).toMatchObject({ registered:101, active7:1, active30:1, email:"" });
    expect(directoryUser(rows[0])).toMatchObject({ weekDays:2, activeDays:2, syllabi:1, opened:1 });
    expect(query({ page:"5" }, true)[0].email).toBe("100@example.invalid");
    expect(query({ view:"unknown" })[0].matched).toBe(99);
    expect(query({ view:"inactive" })[0].matched).toBe(1);
    expect(query({ q:"no match" })[0]).toMatchObject({ matched:0, registered:101 });
  } finally {
    db.close();
  }
});
