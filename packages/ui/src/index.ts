/**
 * Reserved for shared UI primitives across web surfaces.
 *
 * The live components currently live in `apps/web/src/components` (shadcn +
 * Base UI). Keeping this module valid means the workspace package and the
 * `transpilePackages` entry in `apps/web/next.config.ts` stay resolvable when
 * shared primitives are extracted here.
 */
export {};
