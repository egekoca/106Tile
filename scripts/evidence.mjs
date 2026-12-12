// Render the Sepolia record from what actually ran.
//
//   node scripts/evidence.mjs            print the generated block
//   node scripts/evidence.mjs --write    write it into docs/sepolia-evidence.md
//
// Reads deployments/11155111.json and every artifacts/probe-*.json. Nothing
// is invented: a missing record is reported as missing, so an unfinished
// experiment cannot be mistaken for a passing one.
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";

const open = (file) => JSON.parse(readFileSync(file, "utf8"));
const lines = [];
const say = (text = "") => lines.push(text);

const index = "deployments/11155111.json";
say("### Dağıtılan masalar");
say();
if (!existsSync(index)) {
  say("Kayıt yok. `npm run deploy:sepolia` çalıştırılmadı.");
} else {
  const tables = open(index);
  say("| Adres | Dağıtım işlemi | Blok | Commit |");
  say("| --- | --- | --- | --- |");
  for (const t of tables)
    say(
      "| `" +
        t.address +
        "` | [" +
        t.transaction.slice(0, 12) +
        "…](https://sepolia.etherscan.io/tx/" +
        t.transaction +
        ") | " +
        t.block +
        " | `" +
        String(t.commit).slice(0, 12) +
        "` |",
    );
  say();
  say(tables.length + " masa kayıtlı.");
}
say();

const probes = existsSync("artifacts")
  ? readdirSync("artifacts")
      .filter((f) => f.startsWith("probe-") && f.endsWith(".json"))
      .map((f) => open("artifacts/" + f))
      .sort((x, y) => x.recordedAt.localeCompare(y.recordedAt))
  : [];
say("### İki cüzdan, tek şifreli taş");
say();
if (!probes.length) {
  say(
    "Kayıt yok. `npm run probe:sepolia` çalıştırılmadı. Bu deney bitmeden " +
      "gizlilik hakkında bir iddia yazılmayacak.",
  );
} else {
  const last = probes[probes.length - 1];
  say(
    "Son çalıştırma " +
      last.recordedAt +
      " · sözleşme `" +
      last.address +
      "` · commit `" +
      String(last.commit).slice(0, 12) +
      "` · toplam " +
      last.totalGas +
      " gas.",
  );
  say();
  say("| Kontrol | Beklenen | Sonuç | Not |");
  say("| --- | --- | --- | --- |");
  for (const c of last.checks) {
    // The latency numbers belong next to the check that measured them.
    const note = [
      c.error,
      c.refusedBy && "reddeden: " + c.refusedBy,
      c.signatureMs !== undefined && "imza " + c.signatureMs + " ms",
      c.decryptMs !== undefined && "çözme " + c.decryptMs + " ms",
      c.waitedForCiphertextMs
        ? "ciphertext beklemesi " + c.waitedForCiphertextMs + " ms"
        : "",
      c.publicDecryptMs !== undefined && "kanıt " + c.publicDecryptMs + " ms",
      c.status !== undefined && "HTTP " + c.status,
      c.tile !== undefined && "taş " + c.tile,
    ]
      .filter(Boolean)
      .join(", ");
    say(
      "| " +
        c.name +
        " | " +
        c.expectation +
        " | " +
        (c.result === "pass" ? "geçti" : "**DÜŞTÜ**") +
        " | " +
        (note || "—") +
        " |",
    );
  }
  const failed = last.checks.filter((c) => c.result !== "pass").length;
  say();
  say(
    failed
      ? "**" +
          failed +
          " kontrol düştü.** Düşen kontrolün kapsadığı iddia kullanılmayacak."
      : "Bütün kontroller geçti. Bu bir tek taş deneyidir; tam masa ayrıca kaydedilecek.",
  );
  say();
  say("| İşlem | Hash | Gas |");
  say("| --- | --- | --- |");
  for (const t of last.transactions)
    say(
      "| " +
        t.label +
        " | [" +
        t.hash.slice(0, 12) +
        "…](https://sepolia.etherscan.io/tx/" +
        t.hash +
        ") | " +
        t.gas +
        " |",
    );
  if (probes.length > 1) {
    say();
    say(
      "Daha önce " +
        (probes.length - 1) +
        " çalıştırma var: " +
        probes
          .slice(0, -1)
          .map((p) => "`" + p.address + "`")
          .join(", ") +
        ".",
    );
  }
}

const block = lines.join("\n");
const start = "<!-- generated:start -->";
const end = "<!-- generated:end -->";
if (!process.argv.includes("--write")) {
  console.log(block);
  process.exit(0);
}
const file = "docs/sepolia-evidence.md";
const doc = readFileSync(file, "utf8");
const from = doc.indexOf(start);
const to = doc.indexOf(end);
if (from < 0 || to < 0)
  throw Error("Add " + start + " and " + end + " to " + file);
writeFileSync(
  file,
  doc.slice(0, from + start.length) +
    "\n\n" +
    block +
    "\n\n" +
    doc.slice(to),
);
console.log("Wrote the generated block into " + file);
