import {
  initSDK,
  createInstance,
  SepoliaConfig,
} from "@zama-fhe/relayer-sdk/web";
export async function createRelayer(network, relayerUrl) {
  await initSDK();
  return createInstance({
    ...SepoliaConfig,
    network,
    ...(relayerUrl ? { relayerUrl } : {}),
  });
}
