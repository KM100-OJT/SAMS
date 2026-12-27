declare module "jsr:@supabase/functions-js/edge-runtime.d.ts" {}

declare namespace Deno {
  export const env: {
    get(key: string): string | undefined;
    toObject(): Record<string, string>;
  };

  export function serve(
    handler: (req: Request) => Response | Promise<Response>
  ): void;
}
