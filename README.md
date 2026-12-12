# 106 — The Tile Club

A four-seat Turkish Okey game. Draw a tile, make runs or sets, then discard the fifteenth tile to declare a 14-tile hand. Seven pairs also win.

**Build status** — Practice and four-client friend play have been exercised locally. The Solidity state machine has passed a four-account Hardhat test using a transparent test adapter. The Zama build, live relayer, ACL denials, Sepolia deployment and hosted demo remain unverified. This is a hackathon development build. No real-money game or token is involved.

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
| packages/zama | Isolated Zama packages and browser / Node relayer entry points |
| services/keeper.mjs | Public shuffle, proof completion and timeout transactions. No player keys or private decryption |
| scripts | Local compiler, Sepolia deployment record, standalone HTML builder, shuffle cost model |

In this version a contract represents one hand with four wallets in join order. The next hand needs another deployment. Practice coins are browser-local. Friend and chain tables have no fees. The friend server plays no role in the Sepolia path.

## Verification

```sh
npm run build
npm test
npm run cost
npm run compile:local
npm run test:browser
```

The build checks TypeScript and produces apps/web/dist. npm test rebuilds the standalone HTML and portable server, simulates the UI in JSDOM and runs rule and in-process EVM tests. The DOM tests stub canvas operations. Portable HTTP tests use in-memory requests and responses. The seeded replay compares a complete four-account game in Solidity and JavaScript. TestTable can accept fixture decks only on the local Hardhat chain. The Playwright command needs an available Chrome installation. Set BROWSER_CHANNEL to select another installed Chromium channel. Neither simulated rendering nor the transparent contract establishes browser compatibility or cryptographic security.

## Sepolia runbook

[Türkçe Zama ve Sepolia entegrasyon planı](docs/entegrasyon-plani.md)

1. Run `npm run setup:zama` and `npm run compile`. The isolated package pins the direct Zama versions. Commit its generated lockfile after resolving dependencies. The root lockfile covers the local app and test harness only. Compare the installed contracts and relayer with the [official template](https://github.com/zama-ai/fhevm-hardhat-template) and [Zama protocol documentation](https://docs.zama.org/protocol) before use.
2. Copy .env.example to .env. Set a Sepolia RPC and a funded disposable test deployer key locally. Keep deployer and keeper secrets off the web host and out of browser variables. Run `npm run deploy:sepolia`. It compiles only OkeyTable and writes the address, creation transaction, block, bytecode hash and ABI under deployments. The test adapter rejects chains other than 31337.
3. Put the address in TABLE_ADDRESS in .env and VITE_TABLE_ADDRESS in apps/web/.env.local. For a custom relayer use RELAYER_URL server-side and a public endpoint in VITE_RELAYER_URL. Rebuild the app with the SDK installed. Check relayer access, browser WASM loading and any required proxy before seating players.
4. Use a separate funded keeper account and a deliberate KEEPER_MAX_TX budget. `npm run keeper -- --prepare` prepares a fresh empty table and stops at Ready. The sample budget of 12 transactions is a smoke run. Resume from the on-chain cursor with the same command. Run `npm run keeper` during play to finalize public results and enforce deadlines. Any wallet can advance the same transitions. Avoid duplicate keepers. Failed calls can be retried from the current revision.
5. Connect four Sepolia wallets. Check the contract address in the explorer. On joining the fourth seat, deal into four racks. Sign the user decryption request separately in each wallet. Use **Check visibility** to read the live permission bits for all 60 slots across four racks at a single block. Independently test denied decryption of an opponent's still-private handle before recording a claim about confidentiality.
6. Record a stock draw, left pickup, timeout, discard and final declaration. Save receipts, result, gas and timings. Verify the contract source on the explorer. Deploy the configured client and validate with a fresh browser. Never submit mock transactions as Sepolia evidence.

See [security and performance](docs/architecture.md) and the [competition plan](docs/hackathon-tr.md).
