// The FHEVM mock suite runs under `npm run test:fhevm`, which sets this flag.
// The plugin extends the network provider and only initializes inside the
// hardhat test task, so loading it for a `node --test` run would break
// evm_snapshot and evm_revert in tests/evm.test.mjs. It is a test-time tool
// and must share this project's hardhat instance, hence a root devDependency.
const mock = process.env.FHEVM_MOCK === "1";
if (mock) require("@fhevm/hardhat-plugin");
module.exports = {
  solidity: "0.8.26",
  networks: { hardhat: { hardfork: "cancun" } },
  // These contracts are compiled by solc in scripts/compile.mjs with via-IR
  // and the tests deploy that artifact, so hardhat's own sources stay empty.
  paths: { tests: "tests/fhevm" },
  fhevmMock: mock,
};
