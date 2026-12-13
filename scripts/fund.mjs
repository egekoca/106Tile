// Spread one faucet drip across the test wallets.
//
//   node --env-file=.env scripts/fund.mjs            report balances only
//   node --env-file=.env scripts/fund.mjs --send     top the others up
//
// A faucet pays one address. The keeper needs gas to advance a table and the
// four player wallets need gas to join and move, so the deployer forwards a
// little to each. At the gas price observed on Sepolia a whole table costs
// roughly a nanoETH, so these amounts are deliberately generous rather than
// calculated: the point is that no wallet is ever the thing that stalls.
import { JsonRpcProvider, Wallet, formatEther, parseEther } from "ethers";

const { SEPOLIA_RPC_URL } = process.env;
if (!SEPOLIA_RPC_URL) throw Error("Set SEPOLIA_RPC_URL");
const provider = new JsonRpcProvider(SEPOLIA_RPC_URL);
if ((await provider.getNetwork()).chainId !== 11155111n)
  throw Error("Wrong network");

const roles = [
  "DEPLOYER",
  "KEEPER",
  "PLAYER_A",
  "PLAYER_B",
  "PLAYER_C",
  "PLAYER_D",
];
const wallets = roles.map((role) => {
  const key = process.env[role + "_PRIVATE_KEY"];
  if (!key) throw Error("Set " + role + "_PRIVATE_KEY");
  return { role, wallet: new Wallet(key, provider) };
});
const [deployer, ...others] = wallets;
// The keeper sends every shuffle transaction, so it gets the larger share.
const target = { KEEPER: parseEther("0.05"), DEFAULT: parseEther("0.01") };

const balances = [];
for (const { role, wallet } of wallets) {
  const balance = await provider.getBalance(wallet.address);
  balances.push({ role, address: wallet.address, balance });
  console.log(
    role.padEnd(10),
    wallet.address,
    formatEther(balance).padStart(12),
    "ETH",
  );
}
const funded = balances.filter((b) => b.balance > 0n).length;
const price = (await provider.getFeeData()).gasPrice ?? 0n;
console.log(
  "\n" +
    funded +
    "/" +
    balances.length +
    " wallets funded · gas price " +
    price +
    " wei · a whole table costs about " +
    formatEther(price * 121391078n) +
    " ETH at that price",
);
if (!balances[0].balance) {
  console.log(
    "\nThe deployer is empty. Send Sepolia test ETH to\n  " +
      deployer.wallet.address +
      "\nand run this again. Any faucet will do; 0.1 ETH covers everything here.",
  );
  process.exit(1);
}
if (!process.argv.includes("--send")) {
  console.log("\nPass --send to top the other wallets up from the deployer.");
  process.exit(0);
}

for (const { role, wallet } of others) {
  const want = target[role] ?? target.DEFAULT;
  const has = await provider.getBalance(wallet.address);
  if (has >= want) {
    console.log("skip  ", role, "already holds", formatEther(has));
    continue;
  }
  const value = want - has;
  // Keep enough behind to deploy and run the table itself.
  const left = await provider.getBalance(deployer.wallet.address);
  if (left < value + parseEther("0.02")) {
    console.log(
      "stop  ",
      role,
      "would leave the deployer under 0.02 ETH; fund the deployer again first",
    );
    break;
  }
  const tx = await deployer.wallet.sendTransaction({
    to: wallet.address,
    value,
  });
  const receipt = await tx.wait();
  console.log(
    "sent  ",
    role,
    formatEther(value),
    "ETH",
    tx.hash,
    "gas " + receipt.gasUsed,
  );
}
console.log("\nBalances now:");
for (const { role, wallet } of wallets)
  console.log(
    role.padEnd(10),
    formatEther(await provider.getBalance(wallet.address)).padStart(12),
    "ETH",
  );
