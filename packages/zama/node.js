import { createInstance, SepoliaConfig } from "@zama-fhe/relayer-sdk/node";
export function relayer(network, relayerUrl) {
  return createInstance({
    ...SepoliaConfig,
    network,
    ...(relayerUrl ? { relayerUrl } : {}),
  });
}
