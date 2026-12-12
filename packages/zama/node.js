import { createInstance, SepoliaConfig } from "@zama-fhe/relayer-sdk/node";
// The canonical ACL and relayer addresses travel with the pinned SDK, so
// nothing outside this package needs to hard-code a Zama endpoint.
export { SepoliaConfig };
export function relayer(network, relayerUrl) {
  return createInstance({
    ...SepoliaConfig,
    network,
    ...(relayerUrl ? { relayerUrl } : {}),
  });
}
