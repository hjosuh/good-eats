const POP = /-pop\.jpg$/;

/** Where a pop-out photo's transparent picture is, or null for a regular photo. See the pop_out_avatars migration. */
export function popPath(path?: string | null) {
  return path && POP.test(path) ? path.replace(POP, '-pop.webp') : null;
}
