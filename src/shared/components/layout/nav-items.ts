export type NavItem = { href: "/" | "/map" | "/trips" | "/plan"; label: string };

export const NAV_ITEMS: readonly NavItem[] = [
  { href: "/", label: "Overview" },
  { href: "/map", label: "Trip map" },
  { href: "/trips", label: "All trips" },
  { href: "/plan", label: "Travel plan" },
];

export function isActivePath(pathname: string, href: string): boolean {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}
