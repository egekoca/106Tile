# 106 — The Tile Club

A four-seat Turkish Okey game. Draw a tile, make runs or sets, then discard the fifteenth tile to declare a 14-tile hand. Seven pairs also win.

**Build status** — Practice and four-client friend play have been exercised locally. The Solidity state machine has passed a four-account Hardhat test using a transparent test adapter. OkeyTable itself now runs on the local FHEVM mock: a full deck is prepared, dealt to four wallets, each wallet decrypts only its own rack, a foreign decryption is refused, a discard opens to exactly the value its owner had read, a deadline discards one tile and an invalid declaration exposes the claimant's hand without winning. The browser bundle loads the SDK and its WebAssembly, and the standard JSON input an explorer receives rebuilds the same creation bytecode. The deployed relayer and KMS, real latency, Sepolia deployment and the hosted demo remain unverified: no transaction has been sent to a public network. This is a hackathon development build. No real-money game or token is involved.

## Play

Open [106-Play.html](./106-Play.html) directly. Choose **Learn in one turn**, select the yellow 4 and press **Declare Okey**. Choose a practice table for a full hand against three bots. Drag tiles to the rack, group them with Auto meld, or take the previous player's last discard. Double-click a real wildcard to turn it over.

Use Node 22.18+ and npm for development.

```sh
npm ci
npm run dev
```

## Portable friend table

Use `node 106-Club.mjs` with Node 22.18+ to serve the bundled game and room API without installing dependencies. The default address is http://127.0.0.1:4173. This is a loopback address. For a trusted local network, bind to the host's LAN interface with `HOST=0.0.0.0 PORT=4173 node 106-Club.mjs` and open the host's LAN address in your browser before copying the invite. The portable build includes Practice and friend play. The separate Vite build handles the optional Sepolia configuration.

Choose **Play with friends**, create a table and copy the invite link or share the code. Four human players start automatically. The host can also choose **Fill empty seats with bots** to start with one to three people. Bots choose from their own tiles and the last visible discard. Their moves advance when clients poll. Reopen **Play with friends** in the same tab and choose **Resume seat** after a disconnect. The server can see the deal. Each client gets only its own tiles, counts, public discards and any winning hand. This mode uses a single process, seat tokens in sessionStorage, server deadlines, and in-memory rooms that expire after one hour of inactivity. It loses tables on restart. Serve over HTTPS outside localhost. Static hosting alone cannot run the friend service.

## Architecture

| Component | Role |
| --- | --- |
| apps/web | Vite, React and TypeScript lobby, WebGL scene with Canvas fallback, DOM rack, Web Audio, confirmed state adapters |
| packages/rules | Physical IDs, shuffled practice deal, exact meld search, ordered winning witness, multiplayer state and public projections |
| services/rooms.js | Friend table API mounted by Vite dev, preview and the portable Node server |
| packages/contracts | Solidity table, proof-bound winner validation, separate test and Zama implementations |
| packages/contracts/Probe.sol | One encrypted tile and one authorized reader, for the two-wallet privacy check |
| packages/zama | Isolated Zama packages and browser / Node relayer entry points |
| services/keeper.mjs | Public shuffle, proof completion and timeout transactions. No player keys or private decryption |
| scripts | Local compiler, Sepolia deployment record, explorer verification input, two-wallet probe, test-wallet funding, evidence renderer, standalone HTML builder, measured cost model |
| tests/fhevm | The real OkeyTable against the FHEVM mock: deck, deal, ACL, reveals, timeout, invalid claim, and the HCU each transaction spends |

In this version a contract represents one hand with four wallets in join order. The next hand needs another deployment. Practice coins are browser-local. Friend and chain tables have no fees. The friend server plays no role in the Sepolia path.

## Verification

```sh
npm run build
npm test
npm run test:fhevm
npm run cost
npm run compile:local
npm run test:browser
```

With `npm run setup:zama` done, `npm test` adds three checks that need the real
library: OkeyTable builds and fits the code size limit, every call the browser
and keeper make exists on OkeyTable itself rather than only on the test
adapter, and the standard JSON input handed to an explorer compiles with no
further files and reproduces the same creation bytecode. Without the package
those three are skipped rather than failed.

`npm run test:fhevm` runs the real contract against the mock coprocessor from
`@fhevm/hardhat-plugin`, which enforces the same HCU transaction limit and
charges from the same operator price table as the deployed host contracts. It
prints the transactions, gas and HCU each stage spends, and `npm run cost`
computes the same budget from those measurements. The mock is not Sepolia: it
says nothing about relayer latency, KMS availability or real gas prices.

The build checks TypeScript and produces apps/web/dist. npm test rebuilds the standalone HTML and portable server, simulates the UI in JSDOM and runs rule and in-process EVM tests. The DOM tests stub canvas operations. Portable HTTP tests use in-memory requests and responses. The seeded replay compares a complete four-account game in Solidity and JavaScript. TestTable can accept fixture decks only on the local Hardhat chain. The Playwright command needs an available Chrome installation. Set BROWSER_CHANNEL to select another installed Chromium channel. Neither simulated rendering nor the transparent contract establishes browser compatibility or cryptographic security.

## Static Vercel demo

After `npm ci` and `npm run setup:zama`, run `npm run build:vercel`. The output in `dist/106-tile-club` includes Practice and the Sepolia client. The static build hides friend rooms because their state lives in the Node server. Run `node 106-Club.mjs` to host those rooms separately.

With an authenticated Vercel CLI, `npm run publish:vercel` rebuilds the site, checks the file list and local credentials, and tests the entry point in JSDOM. It deploys only the compiled directory and checks that the public URL serves this build's entry script. A missing URL fails the command. A successful site check does not establish that a Sepolia table is deployed.

## Sepolia runbook

For an isolated probe, `npm run probe:wallet` reads the disposable deployer key from `.env.sepolia-probe` under `DEPLOYER_PRIVATE_KEY`. Keep this file private with mode `0600`. Player keys and RPC configuration still come from `.env`. This override applies only to the probe. Funding the isolated wallet does not fund the table deployer or keeper. The probe checks the chain and balance before sending a transaction.

[Türkçe Zama ve Sepolia entegrasyon planı](docs/entegrasyon-plani.md)

1. Run `npm run setup:zama` and `npm run compile`. The isolated package pins the direct Zama versions and its lockfile is committed. The root lockfile covers the local app and test harness only. `@zama-fhe/relayer-sdk` 0.4.1 is deprecated in favour of `@zama-fhe/sdk`; the pinned pair resolves and compiles, so the migration is deliberately left for after submission. Compare the installed contracts and relayer with the [official template](https://github.com/zama-ai/fhevm-hardhat-template) and [Zama protocol documentation](https://docs.zama.org/protocol) before use.
2. Copy .env.example to .env. Set a Sepolia RPC and disposable test keys locally — a deployer, a keeper and four players. Keep deployer and keeper secrets off the web host and out of browser variables. `npm run fund` reports every balance and the live gas price; `npm run fund -- --send` spreads one faucet drip from the deployer to the other five. Funding is not a real constraint: at the gas price observed on 12 December 2026 a whole table costs about a nanoETH, so any faucet drip covers the week.
3. Run `npm run probe:sepolia` before deploying a table. Two wallets and one encrypted tile cost a few hundred thousand gas and answer whether the ACL, the relayer, the KMS proof and the revision guard behave as the deck assumes. Only the deployer spends gas; players A and B merely sign and read. The run classifies every refusal and writes `artifacts/probe-<address>.json` with gas and per-stage latency. A refusal that cannot be attributed to the ACL is reported as inconclusive, not as confidentiality. Do not continue past a failed check.
4. Run `npm run deploy:sepolia`. It compiles only OkeyTable and writes the address, creation transaction, block, gas, bytecode hash, compiler, commit and ABI under deployments, indexing every table in `deployments/11155111.json`. A deployment from a dirty tree is marked `+uncommitted`, because it cannot be rebuilt from the repository. Then `node --env-file=.env scripts/verify.mjs <address>` verifies the source on the explorer, or writes the standard JSON input to upload by hand. The test adapter rejects chains other than 31337.
5. Put the address in TABLE_ADDRESS in .env and VITE_TABLE_ADDRESS in apps/web/.env.local. For a custom relayer use RELAYER_URL server-side and a public endpoint in VITE_RELAYER_URL. Rebuild the app with the SDK installed. Check relayer access, browser WASM loading and any required proxy before seating players. The Sepolia panel also takes a pasted table address, so a finished or stuck table can be replaced without rebuilding the site; a `?table=0x…` link only prefills the field and never connects on its own. A contract that did not ship with the build is labelled as such, because signing against an unknown address is the player's risk.
6. Use a separate funded keeper account and a deliberate KEEPER_MAX_TX budget. `npm run keeper -- --prepare` prepares a fresh empty table and stops at Ready. The sample budget of 12 transactions is a smoke run; the model puts a full preparation near 81. Resume from the on-chain cursor with the same command. Run `npm run keeper` during play to finalize public results and enforce deadlines. Transient failures back off and retry, twelve consecutive failures stop the run, and the exit line reports transactions, total gas and elapsed time. Any wallet can advance the same transitions. Avoid duplicate keepers.
7. Connect four Sepolia wallets. Check the contract address in the explorer. On joining the fourth seat, deal into four racks. Sign the user decryption request separately in each wallet. Use **Check visibility** to read the live permission bits for all 60 slots across four racks at a single block, together with the measured signature, decryption and receipt latencies for that session. Independently test denied decryption of an opponent's still-private handle before recording a claim about confidentiality.
8. Record a stock draw, left pickup, timeout, discard and final declaration. Save receipts, result, gas and timings. `npm run evidence -- --write` renders the deployment and probe records into [docs/sepolia-evidence.md](docs/sepolia-evidence.md); it reports a missing run as missing and never shows a failed check as passing. Deploy the configured client and validate with a fresh browser. Never submit mock transactions as Sepolia evidence.

See [security and performance](docs/architecture.md) and the [competition plan](docs/hackathon-tr.md).
