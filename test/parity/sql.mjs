// node sql.mjs <db> "<sql>"  — run SQL; prints rows as JSON lines
import { DatabaseSync } from 'node:sqlite';
const db = new DatabaseSync(process.argv[2]);
for (const s of process.argv[3].split(';').map((x) => x.trim()).filter(Boolean)) {
  const st = db.prepare(s);
  if (/^select/i.test(s)) for (const r of st.all()) console.log(JSON.stringify(r)); else st.run();
}
