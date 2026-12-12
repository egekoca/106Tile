declare const __ZAMA__: boolean;
declare module "#relayer" {
  export function createRelayer(network: unknown, url?: string): Promise<any>;
}
