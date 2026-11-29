const paths = {
  team: "M4 20v-2a5 5 0 0 1 10 0v2 M12 7a3 3 0 1 1-6 0 3 3 0 0 1 6 0 M16 5a3 3 0 0 1 0 6 M16 14a4 4 0 0 1 4 4v2",
  desk: "M3 3h18v18H3z M3 9h18 M9 9v12",
  requests: "M4 4h16v12H9l-5 4z M8 8h8 M8 12h5",
  orders: "M5 5h14v16l-3-2-4 2-4-2-3 2z M9 3h6v4H9z M9 11h6 M9 15h4",
  catalog: "m12 3 9 5v9l-9 5-9-5V8z M3 8l9 5 9-5 M12 13v9 M7 5l9 5",
  voice: "M5 20l4-1L20 8l-4-4L5 15z M13 7l4 4",
  pricing: "M3 4h9l9 9-8 8-10-10z M8 8h.01",
  homepage: "M3 4h18v16H3z M3 9h18 M14 9v11",
  analytics: "M4 3v17h17 M8 15v-4 M13 15V7 M18 15v-6",
  settings: "M3 6h5m4 0h9 M3 12h11m4 0h3 M3 18h3m4 0h11 M8 4h4v4H8z M14 10h4v4h-4z M6 16h4v4H6z",
  exit: "M10 4H4v16h6 M9 12h12 M17 8l4 4-4 4",
  menu: "M3 5h18 M3 12h18 M3 19h18",
  check: "m5 12 4 4L19 6",
  calendar: "M3 5h18v16H3z M7 3v5 M17 3v5 M3 10h18",
  alert: "m12 3 10 18H2z M12 9v5 M12 17h.01",
  history: "M4 11a8 8 0 1 1 1 6 M3 5v6h6 M12 8v5l3 2",
} as const;
export type AdminSymbol = keyof typeof paths;
export function AdminIcon({ name }: { name: AdminSymbol }) {
  return <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]}/></svg>;
}
