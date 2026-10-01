// The few globals that exist in BOTH browsers and Node. Declared here (instead of
// pulling in the DOM lib or Node types) so shared/ can't use anything one-sided.
declare class URL {
  constructor(url: string, base?: string);
  readonly protocol: string;
  readonly hostname: string;
  readonly pathname: string;
}
