const paths = {
  shield: "M12 2 3 6v5q0 7 9 11 9-4 9-11V6zM8 12h8",
  right: "M9 6l6 6-6 6",
  back: "M20 12H4m7 7-7-7 7-7",
  edit: "M12 4H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-7M17 3a2.83 2.83 0 0 1 4 4L11 17l-5 1 1-5Z M15 5l4 4",
  grid: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  chart: "M3 3v18h18M8 16V9m5 7V5m5 11v-5",
  person: "M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21a8 7 0 1 1 16 0",
  flag: "M5 22V4q3-3 7-1t8 0v11q-4 2-8 0t-7 1",
  upload: "M12 16V3M6 9l6-6 6 6M3 15v4q0 2 2 2h14q2 0 2-2v-4",
  more: "M5 12h.01M12 12h.01M19 12h.01",
  share: "M10 14a5 5 0 0 0 7 0l4-4a5 5 0 0 0-7-7l-2 2M14 10a5 5 0 0 0-7 0l-4 4a5 5 0 0 0 7 7l2-2",
  cal: "M3 6q0-2 2-2h14q2 0 2 2v13q0 2-2 2H5q-2 0-2-2ZM7 2v4m10-4v4M3 10h18",
  menu: "M3 6h18M3 12h18M3 18h18",
};

export function Icon({ name, size = 18 }: { name: keyof typeof paths; size?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24"
      fill="none" stroke="currentColor" strokeWidth={name === "more" ? 3.5 : 1.7}
      strokeLinecap="round" strokeLinejoin="round" className="shrink-0">
      <path d={paths[name]} />
    </svg>
  );
}

export function MountainMark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 50 50" width="46" height="46" fill="currentColor">
      <path d="M4 33C-5 10 21-5 36 7 16 0 4 16 7 28L17 16 20 21 32 7 28 17 34 13 47 34 35 23 41 34 27 21 29 28 24 25 18 33 21 25 7 36 17 23ZM10 37Q18 37 27 32L24 36Q33 33 43 36Q31 38 28 42L31 38Q18 46 10 37M43 15Q49 24 45 29Q46 22 43 15"/>
      <circle cx="37" cy="10" r="3" fill="var(--accent)"/>
    </svg>
  );
}
