// Specs run in Node (Vitest). The vectors-copy check reads two files and hashes them; these
// minimal typings avoid loading every Node type into the whole spec program. Never used by app code.
declare module 'node:fs' {
  export function readFileSync(path: string): Uint8Array;
  export function existsSync(path: string): boolean;
}

declare module 'node:crypto' {
  interface Hash {
    update(data: Uint8Array): Hash;
    digest(encoding: 'hex'): string;
  }
  export function createHash(algorithm: 'sha256'): Hash;
}
