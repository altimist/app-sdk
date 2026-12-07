// The CLI's account probe (`--account-probe`), apart from cli.ts so it can be tested. Not a package export.

/** Reads `template` with `{sub}` filled in: 200 is true (exists), 404 false (does not), anything else throws. */
export function accountProbe(template: string): (sub: string) => Promise<boolean> {
  return async (sub) => {
    const status = (await fetch(template.replace("{sub}", encodeURIComponent(sub)), { redirect: "manual" })).status;
    if (status === 200) return true;
    if (status === 404) return false;
    throw new Error(`the account probe answered ${status}; it must answer 200 (exists) or 404 (does not)`);
  };
}
