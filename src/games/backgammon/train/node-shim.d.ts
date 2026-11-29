// Minimal Node typings for the offline training scripts (the app has no @types/node).
declare module 'node:fs' {
  export function readFileSync(path: string, enc: string): string;
  export function writeFileSync(path: string, data: string): void;
  export function existsSync(path: string): boolean;
}
declare const process: { argv: string[]; env: Record<string, string | undefined> };
